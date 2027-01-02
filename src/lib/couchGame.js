import { CURATED_PAIRS } from '../data/curatedPairs';
import { HOUSE_LINES } from '../data/houseLines';
import { judgeLine } from './houseJudge';

/**
 * Same-room play on one phone, with no account, room or server.
 *
 * Each round everyone writes a line for the same pair. The House adds one of
 * its own, the lines are read out unsigned, and each player votes in secret.
 * A vote for the House is a point for the House, so the table can lose.
 *
 * Every function here is pure: it takes a game and returns the next one.
 */
export const HOUSE_ID = 'house';
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const MAX_NAME_LENGTH = 14;
export const MAX_LINE_LENGTH = 120;
export const COUCH_SECONDS = 45;
export const ROUND_CHOICES = [3, 5, 7];
export const VOTE_POINTS = 2;
export const JUDGE_POINTS = 1;

const STORAGE_KEY = 'vwf_couch_game';
const CREW_KEY = 'vwf_couch_crew';
const VERSION = 1;

export const COUCH_PAIRS = CURATED_PAIRS.filter((pair) => HOUSE_LINES[pair.id]);

function shuffle(items, random) {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

function cleanLine(text) {
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LINE_LENGTH);
}

export function cleanName(name) {
    return String(name || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

/** Why this crew can't start yet, or null when it can. */
export function crewProblem(names = []) {
    const filled = names.map(cleanName).filter(Boolean);
    if (filled.length < MIN_PLAYERS) return `Add at least ${MIN_PLAYERS} names.`;
    if (filled.length > MAX_PLAYERS) return `${MAX_PLAYERS} players is the most one phone can take.`;
    const keys = filled.map((name) => name.toLowerCase());
    if (new Set(keys).size !== keys.length) return 'Two players have the same name. Change one so the votes make sense.';
    if (keys.includes('the house')) return 'The House already has a seat. Pick another name.';
    return null;
}

/** Adds pairs to a crew's history, which runs from longest ago to most recent. */
export function addToHistory(usedPairIds, pairIds) {
    const latest = new Set(pairIds);
    return [...usedPairIds.filter((id) => !latest.has(id)), ...latest];
}

/** Pairs this crew has not seen come first, then the ones they saw longest ago. */
function dealPairs(count, usedPairIds, random) {
    const used = new Set(usedPairIds);
    const fresh = shuffle(COUCH_PAIRS.map(({ id }) => id).filter((id) => !used.has(id)), random);
    const seen = usedPairIds.filter((id) => COUCH_PAIRS.some((pair) => pair.id === id));
    return shuffle([...fresh, ...seen].slice(0, count), random);
}

export function createCouchGame({ names, rounds = 3, usedPairIds = [], random = Math.random }) {
    const problem = crewProblem(names);
    if (problem) throw new Error(problem);
    return {
        version: VERSION,
        players: names.map(cleanName).filter(Boolean).map((name, index) => ({ id: `p${index + 1}`, name })),
        rounds: dealPairs(rounds, usedPairIds, random).map((pairId) => ({ pairId, lines: {}, order: [], votes: {} })),
        usedPairIds: [...usedPairIds],
        roundIndex: 0,
        step: 'write',
        turn: 0,
    };
}

export function currentRound(game) {
    return game.rounds[game.roundIndex];
}

export function getPair(round) {
    return COUCH_PAIRS.find((pair) => pair.id === round.pairId);
}

/** Each round starts with a different player, so nobody always goes first. */
export function turnOrder(game) {
    const { players, roundIndex } = game;
    return players.map((_, index) => players[(index + roundIndex) % players.length]);
}

export function lineFor(round, authorId) {
    return authorId === HOUSE_ID ? HOUSE_LINES[round.pairId] : round.lines[authorId] || '';
}

/** The lines this player may vote for: everything written except their own. */
export function ballotFor(round, voterId) {
    return round.order.filter((authorId) => authorId !== voterId);
}

/** With nothing but the House line left to pick, there is no choice to make. */
function votersFor(game, round) {
    return turnOrder(game).filter((player) => ballotFor(round, player.id).length > 1);
}

/** Whose turn it is to hold the phone, or null on the shared screens. */
export function currentPlayer(game) {
    if (game.step === 'write') return turnOrder(game)[game.turn] || null;
    if (game.step === 'vote') return votersFor(game, currentRound(game))[game.turn] || null;
    return null;
}

function withRound(game, changes, rest) {
    return {
        ...game,
        ...rest,
        rounds: game.rounds.map((round, index) => (index === game.roundIndex ? { ...round, ...changes } : round)),
    };
}

export function submitLine(game, text, random = Math.random) {
    const player = game.step === 'write' ? currentPlayer(game) : null;
    if (!player) return game;
    const lines = { ...currentRound(game).lines, [player.id]: cleanLine(text) };
    if (game.turn + 1 < game.players.length) {
        return withRound(game, { lines }, { turn: game.turn + 1 });
    }
    const authors = game.players.map(({ id }) => id).filter((id) => lines[id]);
    return withRound(
        game,
        { lines, order: shuffle([...authors, HOUSE_ID], random) },
        { step: 'read', turn: 0 },
    );
}

export function startVoting(game) {
    if (game.step !== 'read') return game;
    return { ...game, turn: 0, step: votersFor(game, currentRound(game)).length ? 'vote' : 'results' };
}

export function castVote(game, authorId) {
    const voter = game.step === 'vote' ? currentPlayer(game) : null;
    const round = currentRound(game);
    if (!voter || !ballotFor(round, voter.id).includes(authorId)) return game;
    const isLast = game.turn + 1 >= votersFor(game, round).length;
    return withRound(
        game,
        { votes: { ...round.votes, [voter.id]: authorId } },
        isLast ? { step: 'results', turn: 0 } : { turn: game.turn + 1 },
    );
}

export function nextCouchRound(game) {
    if (game.step !== 'results') return game;
    if (game.roundIndex + 1 >= game.rounds.length) return { ...game, step: 'final' };
    return { ...game, roundIndex: game.roundIndex + 1, step: 'write', turn: 0 };
}

/** Every line of a finished round, most points first. */
export function scoreRound(game, round = currentRound(game)) {
    const pair = getPair(round);
    const entries = round.order.map((authorId) => {
        const line = lineFor(round, authorId);
        const verdict = authorId === HOUSE_ID ? null : judgeLine(line, pair.left, pair.right);
        return {
            authorId,
            line,
            voterIds: Object.keys(round.votes).filter((voterId) => round.votes[voterId] === authorId),
            judgeScore: verdict?.score ?? null,
            commentary: verdict?.commentary ?? '',
        };
    });
    const scores = entries.map((entry) => entry.judgeScore ?? 0);
    const best = Math.max(0, ...scores);
    // One pick or none: a tie is the judge not choosing. Gibberish (1) never wins.
    const hasPick = best > 1 && scores.filter((score) => score === best).length === 1;
    return entries
        .map((entry) => {
            const judgePick = hasPick && entry.judgeScore === best;
            return {
                ...entry,
                judgePick,
                points: entry.voterIds.length * VOTE_POINTS + (judgePick ? JUDGE_POINTS : 0),
            };
        })
        .sort((a, b) => b.points - a.points || (b.judgeScore ?? 0) - (a.judgeScore ?? 0));
}

function finishedRounds(game) {
    return game.rounds.slice(0, game.roundIndex + (['results', 'final'].includes(game.step) ? 1 : 0));
}

/** Running totals with the House at the table. Equal points share a rank. */
export function getStandings(game) {
    const totals = new Map([...game.players.map(({ id }) => [id, 0]), [HOUSE_ID, 0]]);
    finishedRounds(game).forEach((round) => {
        scoreRound(game, round).forEach(({ authorId, points }) => totals.set(authorId, totals.get(authorId) + points));
    });
    const rows = [...totals].map(([id, points]) => ({ id, name: nameOf(game, id), points }));
    rows.sort((a, b) => b.points - a.points);
    return rows.map((row) => ({ ...row, rank: rows.findIndex((other) => other.points === row.points) + 1 }));
}

export function nameOf(game, id) {
    return id === HOUSE_ID ? 'The House' : game.players.find((player) => player.id === id)?.name || 'Someone';
}

export function listNames(names) {
    return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** What the end screen says: who won, the best line, and the House's best customer. */
export function getFinale(game) {
    const standings = getStandings(game);
    const winners = standings.filter((row) => row.rank === 1 && row.points > 0);
    const scored = finishedRounds(game).flatMap((round) => (
        scoreRound(game, round).map((entry) => ({ ...entry, pair: getPair(round) }))
    ));
    const bestLine = scored
        .filter((entry) => entry.authorId !== HOUSE_ID && entry.points > 0)
        .sort((a, b) => b.voterIds.length - a.voterIds.length || b.judgeScore - a.judgeScore)[0] || null;

    const fooled = game.players.map((player) => ({
        name: player.name,
        count: scored.filter((entry) => entry.authorId === HOUSE_ID && entry.voterIds.includes(player.id)).length,
    }));
    const mostFooled = Math.max(...fooled.map(({ count }) => count));
    const customers = mostFooled ? fooled.filter(({ count }) => count === mostFooled).map(({ name }) => name) : [];

    let headline = 'Nobody scored';
    if (winners.length === 1) headline = winners[0].id === HOUSE_ID ? 'The House wins' : `${winners[0].name} wins`;
    else if (winners.length) headline = `${listNames(winners.map(({ name }) => name))} tie`;

    return {
        headline,
        standings,
        houseWon: winners.some(({ id }) => id === HOUSE_ID),
        bestLine: bestLine && { ...bestLine, author: nameOf(game, bestLine.authorId) },
        fooled: customers.length ? { names: listNames(customers), count: mostFooled } : null,
    };
}

export function getShareText(game) {
    const { headline, standings, bestLine } = getFinale(game);
    return [
        `Venn with Friends, same room: ${headline}.`,
        standings.map(({ name, points }) => `${name} ${points}`).join(' · '),
        bestLine && `Line of the night: “${bestLine.line}” (${bestLine.pair.left} × ${bestLine.pair.right}) by ${bestLine.author}`,
    ].filter(Boolean).join('\n');
}

/** A rematch keeps the crew and repeats a pair only once every other has been seen. */
export function rematch(game, random = Math.random) {
    return createCouchGame({
        names: game.players.map(({ name }) => name),
        rounds: game.rounds.length,
        usedPairIds: addToHistory(game.usedPairIds, game.rounds.map(({ pairId }) => pairId)),
        random,
    });
}

function isPlayable(game) {
    return game?.version === VERSION
        && Array.isArray(game.players) && game.players.length >= MIN_PLAYERS
        && Array.isArray(game.rounds) && Array.isArray(game.usedPairIds)
        && game.rounds.every((round) => getPair(round) && round.lines && round.votes && Array.isArray(round.order))
        && Boolean(currentRound(game))
        && ['write', 'read', 'vote', 'results', 'final'].includes(game.step)
        && (!['write', 'vote'].includes(game.step) || Boolean(currentPlayer(game)));
}

/** A locked phone or a refresh must not cost the table its game. */
export function saveCouchGame(game) {
    try {
        if (game) localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
        else localStorage.removeItem(STORAGE_KEY);
    } catch {
        // Storage full or blocked: the game still runs in memory.
    }
}

export function loadCouchGame() {
    try {
        const game = JSON.parse(localStorage.getItem(STORAGE_KEY));
        return isPlayable(game) ? game : null;
    } catch {
        return null;
    }
}

export function saveCrew({ names, usedPairIds }) {
    try {
        localStorage.setItem(CREW_KEY, JSON.stringify({ names, usedPairIds }));
    } catch {
        // See saveCouchGame.
    }
}

export function loadCrew() {
    try {
        const crew = JSON.parse(localStorage.getItem(CREW_KEY));
        const strings = (value) => (Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : []);
        return { names: strings(crew?.names).slice(0, MAX_PLAYERS), usedPairIds: strings(crew?.usedPairIds) };
    } catch {
        return { names: [], usedPairIds: [] };
    }
}
