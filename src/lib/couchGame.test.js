import { beforeEach, describe, expect, it } from 'vitest';
import { HOUSE_LINES } from '../data/houseLines';
import { getCuratedPairById } from '../data/curatedPairs';
import {
    ballotFor, castVote, COUCH_PAIRS, createCouchGame, crewProblem, currentPlayer, currentRound, getFinale,
    getShareText, getStandings, HOUSE_ID, loadCouchGame, loadCrew, nextCouchRound, rematch, saveCouchGame,
    saveCrew, scoreRound, startVoting, submitLine, turnOrder,
} from './couchGame';

/** Deterministic stand-in for Math.random. */
function seeded(seed = 1) {
    let state = seed;
    return () => {
        state = (state * 16807) % 2147483647;
        return state / 2147483647;
    };
}

const start = (names = ['Ana', 'Ben', 'Cy'], options = {}) => createCouchGame({ names, random: seeded(), ...options });
const idOf = (game, name) => game.players.find((player) => player.name === name).id;

/** Plays one round: `lines` and `votes` are keyed by player name; a vote names an author or "house". */
function playRound(game, lines, votes) {
    let next = game;
    while (next.step === 'write') next = submitLine(next, lines[currentPlayer(next).name], seeded(7));
    next = startVoting(next);
    while (next.step === 'vote') {
        const choice = votes[currentPlayer(next).name];
        next = castVote(next, choice === 'house' ? HOUSE_ID : idOf(next, choice));
    }
    return next;
}

describe('crewProblem', () => {
    it('wants two distinct names and room for the House', () => {
        expect(crewProblem(['Ana', ' '])).toMatch(/at least 2/);
        expect(crewProblem(['Ana', ' ana '])).toMatch(/same name/);
        expect(crewProblem(['Ana', 'The House'])).toMatch(/House/);
        expect(crewProblem(Array.from({ length: 9 }, (_, i) => `P${i}`))).toMatch(/8 players/);
        expect(crewProblem(['Ana', '', 'Ben'])).toBeNull();
    });
});

describe('house lines', () => {
    it('belong to real pairs and read like a typed line', () => {
        Object.entries(HOUSE_LINES).forEach(([id, line]) => {
            expect(getCuratedPairById(id), id).toBeTruthy();
            expect(line.length, line).toBeLessThanOrEqual(70);
            expect(line, line).not.toMatch(/[.!—–]$/);
        });
        expect(new Set(Object.values(HOUSE_LINES)).size).toBe(COUCH_PAIRS.length);
    });
});

describe('a round', () => {
    it('collects every line, hides the House among them, and rotates who goes first', () => {
        let game = start();
        expect(turnOrder(game).map(({ name }) => name)).toEqual(['Ana', 'Ben', 'Cy']);
        game = submitLine(submitLine(submitLine(game, '  one   line '), 'two'), 'three');
        expect(game.step).toBe('read');
        expect(currentRound(game).lines.p1).toBe('one line');
        expect([...currentRound(game).order].sort()).toEqual(['house', 'p1', 'p2', 'p3']);

        game = nextCouchRound(playRound(start(), { Ana: 'a b', Ben: 'c d', Cy: 'e f' }, { Ana: 'Ben', Ben: 'Ana', Cy: 'Ana' }));
        expect(turnOrder(game).map(({ name }) => name)).toEqual(['Ben', 'Cy', 'Ana']);
    });

    it('never offers a player their own line and refuses a vote for it', () => {
        let game = start();
        ['x', 'y', 'z'].forEach((line) => { game = submitLine(game, line); });
        game = startVoting(game);
        expect(ballotFor(currentRound(game), 'p1')).not.toContain('p1');
        expect(castVote(game, 'p1')).toBe(game);
    });

    it('pays two points a vote, pays the House for votes it wins, and gives the judge one pick', () => {
        const game = playRound(
            start(),
            { Ana: 'gone the second you loosen your grip', Ben: 'asdf', Cy: 'both make you happy' },
            { Ana: 'house', Ben: 'Ana', Cy: 'house' },
        );
        const byAuthor = Object.fromEntries(scoreRound(game).map((entry) => [entry.authorId, entry]));
        expect(byAuthor.house.points).toBe(4);
        expect(byAuthor.p1).toMatchObject({ points: 3, judgePick: true });
        expect(byAuthor.p2.points).toBe(0);
        expect(getStandings(game)[0]).toMatchObject({ name: 'The House', points: 4, rank: 1 });
    });

    it('gives no judge point when the top lines tie', () => {
        const game = playRound(start(), { Ana: 'same words here', Ben: 'same words here', Cy: 'asdf' }, { Ana: 'Ben', Ben: 'Ana', Cy: 'Ana' });
        expect(scoreRound(game).some(({ judgePick }) => judgePick)).toBe(false);
    });

    it('leaves out blank lines and skips voters with no real choice', () => {
        const blank = { Ana: 'a real line here', Ben: '', Cy: undefined };
        let game = start();
        while (game.step === 'write') game = submitLine(game, blank[currentPlayer(game).name]);
        expect(currentRound(game).order).toHaveLength(2);
        game = startVoting(game);
        // Ana would only see the House line, so the phone goes straight to Ben.
        expect(currentPlayer(game).name).toBe('Ben');

        let empty = start();
        while (empty.step === 'write') empty = submitLine(empty, '');
        empty = startVoting(empty);
        expect(empty.step).toBe('results');
        expect(scoreRound(empty).map(({ points }) => points)).toEqual([0]);
    });
});

describe('the finale', () => {
    const lines = { Ana: 'gone the second you loosen your grip', Ben: 'asdf', Cy: 'qwer' };
    const finish = (game) => (game.step === 'final' ? game : finish(nextCouchRound(game)));

    it('can go to the House, and names who kept voting for it', () => {
        const game = finish(playRound(start(undefined, { rounds: 1 }), lines, { Ana: 'house', Ben: 'house', Cy: 'Ana' }));
        const finale = getFinale(game);
        expect(finale).toMatchObject({ headline: 'The House wins', houseWon: true, fooled: { names: 'Ana and Ben', count: 1 } });
        expect(finale.bestLine).toMatchObject({ author: 'Ana', line: lines.Ana });
        expect(getShareText(game)).toContain('Line of the night: “gone the second you loosen your grip”');
    });

    it('calls a tie a tie', () => {
        const game = finish(playRound(start(undefined, { rounds: 1 }), { Ana: 'asdf', Ben: 'qwer', Cy: 'zxcv' }, { Ana: 'Ben', Ben: 'Ana', Cy: 'house' }));
        expect(getFinale(game).headline).toBe('Ana, Ben and The House tie');
    });
});

describe('rematch', () => {
    it('keeps the crew, uses up every pair, then repeats the ones seen longest ago', () => {
        const idsOf = (game) => game.rounds.map(({ pairId }) => pairId);
        let game = start(undefined, { rounds: 7 });
        const games = [idsOf(game)];
        const needed = Math.ceil(COUCH_PAIRS.length / 7);
        for (let i = 1; i < needed; i += 1) {
            game = rematch(game, seeded(i + 1));
            games.push(idsOf(game));
        }
        expect(new Set(games.flat()).size).toBe(COUCH_PAIRS.length);
        expect(game.players).toEqual(start().players);

        const repeats = games.at(-1).filter((id) => games.slice(0, -1).flat().includes(id));
        expect(repeats).toHaveLength(needed * 7 - COUCH_PAIRS.length);
        repeats.forEach((id) => expect(games[0]).toContain(id));

        const next = idsOf(rematch(game, seeded(99)));
        expect(new Set(next).size).toBe(7);
        next.forEach((id) => expect([...games[0], ...games[1]]).toContain(id));
    });
});

describe('saving', () => {
    beforeEach(() => localStorage.clear());

    it('brings back a game mid-round and ignores anything it cannot play', () => {
        const game = submitLine(start(), 'hello there');
        saveCouchGame(game);
        expect(loadCouchGame()).toEqual(game);
        localStorage.setItem('vwf_couch_game', JSON.stringify({ ...game, rounds: [{ pairId: 'gone' }] }));
        expect(loadCouchGame()).toBeNull();
        localStorage.setItem('vwf_couch_game', '{nope');
        expect(loadCouchGame()).toBeNull();
    });

    it('remembers the crew and survives junk', () => {
        saveCrew({ names: ['Ana', 'Ben'], usedPairIds: ['coffee-robot'] });
        expect(loadCrew()).toEqual({ names: ['Ana', 'Ben'], usedPairIds: ['coffee-robot'] });
        localStorage.setItem('vwf_couch_crew', '{"names":[1,"Ana"],"usedPairIds":5}');
        expect(loadCrew()).toEqual({ names: ['Ana'], usedPairIds: [] });
    });
});
