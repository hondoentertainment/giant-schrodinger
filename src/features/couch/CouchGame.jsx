import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useGame } from '../../context/GameContext';
import { VennDiagram } from '../round/VennDiagram';
import { MuteToggle } from '../../components/MuteToggle';
import Confetti from '../../components/Confetti';
import { getThemeById } from '../../data/themes';
import { selectRoundAssets } from '../../services/assetSelection';
import { trackEvent } from '../../services/analytics';
import { playClick, playConfetti, playDrumroll, playSubmitSound, playTickSound, playUrgentTick } from '../../services/sounds';
import { haptic } from '../../lib/haptics';
import { scrollMainToTop } from '../../lib/scroll';
import { shareOrCopy } from '../../lib/shareOrCopy';
import { preloadImages } from '../../lib/offlineReady';
import { CANONICAL_ORIGIN } from '../../lib/siteIdentity';
import {
    addToHistory,
    ballotFor,
    castVote,
    COUCH_SECONDS,
    createCouchGame,
    crewProblem,
    currentPlayer,
    currentRound,
    getFinale,
    getPair,
    getShareText,
    getStandings,
    HOUSE_ID,
    JUDGE_POINTS,
    lineFor,
    listNames,
    loadCouchGame,
    loadCrew,
    MAX_LINE_LENGTH,
    MAX_NAME_LENGTH,
    MAX_PLAYERS,
    nameOf,
    nextCouchRound,
    rematch,
    ROUND_CHOICES,
    saveCouchGame,
    saveCrew,
    scoreRound,
    startVoting,
    submitLine,
    VOTE_POINTS,
} from '../../lib/couchGame';

const PRIMARY = 'wordle-button wordle-primary w-full min-h-[52px] text-base disabled:opacity-50';

function assetsFor(pair) {
    const [left, right] = selectRoundAssets({
        theme: getThemeById(),
        mediaType: 'image',
        seed: 1,
        curatedPair: pair,
    });
    return { left, right };
}

function plural(count, word) {
    return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** Every screen change lands focus on its heading, so it is read out and never lost. */
function ScreenTitle({ children, className = '' }) {
    const ref = useRef(null);
    useEffect(() => {
        ref.current?.focus({ preventScroll: true });
    }, []);
    return (
        <h2 ref={ref} tabIndex={-1} className={`font-display text-[28px] font-semibold leading-tight tracking-tight text-[var(--game-text)] outline-none break-words ${className}`}>
            {children}
        </h2>
    );
}

function PairLabel({ pair }) {
    return <p className="text-[15px] font-semibold text-white/70">{pair.left} × {pair.right}</p>;
}

function Setup({ onStart, onBack, userName }) {
    const crew = useMemo(loadCrew, []);
    const [names, setNames] = useState(() => (crew.names.length >= 2 ? crew.names : [userName || '', '', '']));
    const [rounds, setRounds] = useState(ROUND_CHOICES[0]);
    const problem = crewProblem(names);
    const hasTwo = names.filter((name) => name.trim()).length >= 2;
    const lastInputRef = useRef(null);
    const justAdded = useRef(false);

    useEffect(() => {
        if (justAdded.current) lastInputRef.current?.focus();
        justAdded.current = false;
    }, [names.length]);

    const start = (event) => {
        event.preventDefault();
        if (problem) return;
        onStart(createCouchGame({ names, rounds, usedPairIds: crew.usedPairIds }));
    };

    return (
        <form onSubmit={start} className="game-play-col space-y-5 text-left">
            <div>
                <ScreenTitle>One phone. One liar.</ScreenTitle>
                <p className="mt-2 text-[15px] text-white/60">
                    Everyone writes a line for the same pair. The House sneaks in one of its own. Vote in secret for the best line, and hope it isn&apos;t the House&apos;s.
                </p>
            </div>

            <fieldset className="space-y-2">
                <legend className="game-section-label mb-2">Who&apos;s in the room?</legend>
                {names.map((name, index) => (
                    <div key={index} className="flex items-center gap-2">
                        <input
                            ref={index === names.length - 1 ? lastInputRef : undefined}
                            type="text"
                            value={name}
                            maxLength={MAX_NAME_LENGTH}
                            autoComplete="off"
                            aria-label={`Player ${index + 1}`}
                            placeholder={`Player ${index + 1}`}
                            onChange={(event) => setNames(names.map((old, i) => (i === index ? event.target.value : old)))}
                            className="game-input min-w-0 flex-1"
                        />
                        {names.length > 2 && (
                            <button
                                type="button"
                                onClick={() => setNames(names.filter((_, i) => i !== index))}
                                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-white/50 hover:text-white"
                                aria-label={`Remove ${name.trim() || `player ${index + 1}`}`}
                            >
                                <X className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                ))}
                {names.length < MAX_PLAYERS && (
                    <button
                        type="button"
                        onClick={() => {
                            justAdded.current = true;
                            setNames([...names, '']);
                        }}
                        className="flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-white/70 hover:text-white"
                    >
                        <Plus className="h-4 w-4" /> Add a player
                    </button>
                )}
            </fieldset>

            <div className="flex items-center gap-2" role="group" aria-label="Number of rounds">
                <span className="text-sm text-white/55">Rounds</span>
                {ROUND_CHOICES.map((count) => (
                    <button
                        key={count}
                        type="button"
                        onClick={() => setRounds(count)}
                        aria-pressed={rounds === count}
                        className={`game-segment ${rounds === count ? 'game-segment-selected' : ''}`}
                    >
                        {count}
                    </button>
                ))}
            </div>

            <div className="space-y-3">
                {problem && hasTwo && <p role="alert" className="text-sm text-amber-200">{problem}</p>}
                <button type="submit" disabled={Boolean(problem)} className={PRIMARY}>Start</button>
                <button type="button" onClick={onBack} className="wordle-button w-full min-h-[49px] text-base">Back</button>
                <p className="text-center text-xs text-white/50">No accounts and no signal needed. Nothing anyone writes leaves this phone.</p>
            </div>
        </form>
    );
}

function Resume({ game, onResume, onNew, onBack }) {
    return (
        <div className="game-play-col space-y-5 text-left">
            <div>
                <ScreenTitle>You left a game running</ScreenTitle>
                <p className="mt-2 text-[15px] text-white/60">
                    Round {game.roundIndex + 1} of {game.rounds.length} with {game.players.map(({ name }) => name).join(', ')}.
                </p>
            </div>
            <div className="space-y-3">
                <button type="button" onClick={onResume} className={PRIMARY}>Keep playing</button>
                <button type="button" onClick={onNew} className="wordle-button w-full min-h-[49px] text-base">Start a new game</button>
                <button type="button" onClick={onBack} className="min-h-[44px] w-full text-sm text-white/55 underline hover:text-white">Back</button>
            </div>
        </div>
    );
}

function Handoff({ name, task, onReady }) {
    return (
        <div className="game-play-col text-center">
            <div className="wordle-card p-8">
                <p className="game-section-label mb-3">Pass the phone</p>
                <ScreenTitle className="!text-4xl">{name}, you&apos;re up</ScreenTitle>
                <p className="mt-4 text-[15px] text-white/60">{task}</p>
            </div>
            <button type="button" onClick={onReady} className={`${PRIMARY} mt-5`}>I&apos;m {name}</button>
        </div>
    );
}

function WriteTurn({ player, assets, onSubmit }) {
    const [text, setText] = useState('');
    const [seconds, setSeconds] = useState(COUCH_SECONDS);
    const inputRef = useRef(null);
    const doneRef = useRef(false);

    const submit = () => {
        if (doneRef.current) return;
        doneRef.current = true;
        playSubmitSound();
        haptic('success');
        onSubmit(text);
    };

    useEffect(() => {
        inputRef.current?.focus({ preventScroll: true });
    }, []);

    useEffect(() => {
        if (seconds <= 0) {
            submit();
            return undefined;
        }
        if (seconds <= 5) playUrgentTick();
        else if (seconds <= 10) playTickSound();
        const tick = setTimeout(() => setSeconds(seconds - 1), 1000);
        return () => clearTimeout(tick);
        // Only the clock drives this; `submit` reads the latest text on the last tick.
    }, [seconds]);

    return (
        <div className="flex w-full flex-col items-center">
            <div className="game-play-col--wide mb-2 flex items-center justify-between gap-3">
                <h2 className="min-w-0 truncate text-lg font-semibold text-white">{player.name}&apos;s line</h2>
                <div className={`game-timer game-timer--compact ${seconds <= 10 ? 'game-timer--urgent' : ''}`} role="timer" aria-label={`${seconds} seconds left`}>
                    0:{String(seconds).padStart(2, '0')}
                </div>
            </div>
            <VennDiagram leftAsset={assets.left} rightAsset={assets.right} />
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    if (text.trim()) submit();
                }}
                className="game-play-col--wide relative z-20 mt-6"
            >
                <label htmlFor="couch-line" className="mb-3 block text-center text-[15px] text-white/60">One phrase that fits both</label>
                <input
                    ref={inputRef}
                    id="couch-line"
                    type="text"
                    value={text}
                    maxLength={MAX_LINE_LENGTH}
                    autoComplete="off"
                    enterKeyHint="done"
                    onChange={(event) => setText(event.target.value)}
                    onFocus={(event) => event.target.scrollIntoView?.({ block: 'center', behavior: 'smooth' })}
                    placeholder="What connects these two?"
                    className="game-input-hero w-full"
                />
                <button type="submit" disabled={!text.trim()} className={`${PRIMARY} mt-4`}>Lock it in</button>
                <button type="button" onClick={() => { doneRef.current = true; onSubmit(''); }} className="min-h-[44px] w-full text-sm text-white/55 underline hover:text-white">
                    Skip this one
                </button>
            </form>
        </div>
    );
}

function ReadAloud({ round, pair, onVote, hasVote }) {
    return (
        <div className="game-play-col space-y-4 text-left">
            <div>
                <ScreenTitle>Read them out loud</ScreenTitle>
                <p className="mt-1 text-[15px] text-white/60">One of these is the House&apos;s. Keep a straight face.</p>
                <div className="mt-2"><PairLabel pair={pair} /></div>
            </div>
            <ol className="space-y-2">
                {round.order.map((authorId) => (
                    <li key={authorId} className="wordle-card p-4 text-lg font-semibold text-white break-words">“{lineFor(round, authorId)}”</li>
                ))}
            </ol>
            <button type="button" onClick={onVote} className={PRIMARY}>{hasVote ? 'Vote in secret' : 'See who wrote what'}</button>
        </div>
    );
}

function VoteTurn({ round, pair, player, onVote }) {
    const [pick, setPick] = useState(null);
    return (
        <div className="game-play-col space-y-4 text-left">
            <div>
                <ScreenTitle>{player.name}, pick the best line</ScreenTitle>
                <p className="mt-1 text-[15px] text-white/60">Yours isn&apos;t listed. If you pick the House&apos;s, the House gets the points.</p>
                <div className="mt-2"><PairLabel pair={pair} /></div>
            </div>
            <div className="space-y-2" role="group" aria-label="Lines to vote for">
                {ballotFor(round, player.id).map((authorId) => (
                    <button
                        key={authorId}
                        type="button"
                        aria-pressed={pick === authorId}
                        onClick={() => {
                            playClick();
                            setPick(authorId);
                        }}
                        className={`game-choice w-full px-4 text-left !text-lg break-words ${pick === authorId ? 'game-choice-selected' : ''}`}
                    >
                        “{lineFor(round, authorId)}”
                    </button>
                ))}
            </div>
            <button type="button" disabled={!pick} onClick={() => onVote(pick)} className={PRIMARY}>Cast my vote</button>
        </div>
    );
}

function Standings({ standings }) {
    return (
        <ol className="space-y-1.5" aria-label="Scores">
            {standings.map((row) => (
                <li key={row.id} className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 ${row.id === HOUSE_ID ? 'border-amber-300/30 bg-amber-300/10' : 'border-white/10 bg-white/[0.05]'}`}>
                    <span className="min-w-0 truncate font-semibold text-white">
                        <span className="mr-2 text-white/50 tabular-nums">{row.rank}</span>{row.name}
                    </span>
                    <span className="font-semibold tabular-nums text-white">{row.points}</span>
                </li>
            ))}
        </ol>
    );
}

function Results({ game, onNext }) {
    const round = currentRound(game);
    const entries = scoreRound(game, round);
    const fooled = entries.find(({ authorId }) => authorId === HOUSE_ID).voterIds.map((id) => nameOf(game, id));
    const voted = Object.keys(round.votes).length > 0;
    const judged = entries.find(({ judgePick }) => judgePick);
    const isLast = game.roundIndex + 1 >= game.rounds.length;

    let title = 'Nobody fell for the House';
    if (!voted) title = 'No votes this round';
    else if (fooled.length) title = `The House fooled ${fooled.length > 2 ? `${fooled.length} of you` : listNames(fooled)}`;

    useEffect(() => {
        playDrumroll();
        haptic('medium');
    }, []);

    return (
        <div className="game-play-col space-y-5 text-left">
            <div>
                <ScreenTitle>{title}</ScreenTitle>
                <div className="mt-1"><PairLabel pair={getPair(round)} /></div>
            </div>
            <ol className="space-y-2" aria-label="Lines and who wrote them">
                {entries.map((entry) => (
                    <li key={entry.authorId} className={`wordle-card p-4 ${entry.authorId === HOUSE_ID ? '!border-amber-300/40' : ''}`}>
                        <div className="flex items-start justify-between gap-3">
                            <p className="min-w-0 text-lg font-semibold text-white break-words">“{entry.line}”</p>
                            <span className="shrink-0 font-semibold tabular-nums text-white">+{entry.points}</span>
                        </div>
                        <p className={`mt-1 text-sm font-semibold ${entry.authorId === HOUSE_ID ? 'text-amber-200' : 'text-white/80'}`}>{nameOf(game, entry.authorId)}</p>
                        <p className="mt-0.5 text-sm text-white/55">
                            {entry.voterIds.length ? `Votes: ${entry.voterIds.map((id) => nameOf(game, id)).join(', ')}` : 'No votes'}
                            {entry.judgePick && ` · Judge's pick, +${JUDGE_POINTS}`}
                        </p>
                    </li>
                ))}
            </ol>
            {judged && <p className="text-sm text-white/60"><span className="font-semibold text-white/80">House Judge:</span> {judged.commentary}</p>}
            <div>
                <h3 className="game-section-label mb-2">After round {game.roundIndex + 1} of {game.rounds.length}</h3>
                <Standings standings={getStandings(game)} />
                <p className="mt-2 text-xs text-white/50">{VOTE_POINTS} points a vote, {JUDGE_POINTS} for the judge&apos;s pick.</p>
            </div>
            <button type="button" onClick={onNext} className={PRIMARY}>{isLast ? 'See who won' : 'Next round'}</button>
        </div>
    );
}

function Finale({ game, onRematch, onNewCrew, onBack }) {
    const finale = getFinale(game);
    const [shareLabel, setShareLabel] = useState('Share the result');

    useEffect(() => {
        playConfetti();
        haptic('success');
    }, []);

    const share = async () => {
        const { copied, method } = await shareOrCopy({ text: getShareText(game), url: CANONICAL_ORIGIN });
        if (copied) setShareLabel('Copied');
        else if (method === 'failed') setShareLabel('Could not share');
    };

    return (
        <div className="game-play-col space-y-5 text-left">
            {!finale.houseWon && <Confetti active duration={4000} particleCount={60} />}
            <div>
                <ScreenTitle className="!text-4xl">{finale.headline}</ScreenTitle>
                {finale.houseWon && <p className="mt-2 text-[15px] text-white/60">You voted for it. Ask for a rematch.</p>}
            </div>
            <Standings standings={finale.standings} />
            {finale.bestLine && (
                <div className="wordle-card p-4">
                    <h3 className="game-section-label mb-2">Line of the night</h3>
                    <p className="text-xl font-semibold text-white break-words">“{finale.bestLine.line}”</p>
                    <p className="mt-2 text-sm text-white/60">{finale.bestLine.author}, on {finale.bestLine.pair.left} × {finale.bestLine.pair.right}</p>
                </div>
            )}
            {finale.fooled && (
                <p className="text-sm text-white/60">
                    The House&apos;s best customer: <span className="font-semibold text-white">{finale.fooled.names}</span>, fooled {plural(finale.fooled.count, 'time')}.
                </p>
            )}
            <div className="space-y-3">
                <button type="button" onClick={onRematch} className={PRIMARY}>Rematch, new pairs</button>
                <button type="button" onClick={share} className="wordle-button w-full min-h-[49px] text-base" aria-live="polite">{shareLabel}</button>
                <div className="flex justify-center gap-6">
                    <button type="button" onClick={onNewCrew} className="min-h-[44px] text-sm text-white/55 underline hover:text-white">Change players</button>
                    <button type="button" onClick={onBack} className="min-h-[44px] text-sm text-white/55 underline hover:text-white">Done</button>
                </div>
            </div>
        </div>
    );
}

export function CouchGame({ onBack }) {
    const { user } = useGame();
    const [saved, setSaved] = useState(() => {
        const found = loadCouchGame();
        return found && found.step !== 'final' ? found : null;
    });
    const [game, setGame] = useState(null);
    const [readyKey, setReadyKey] = useState(null);

    const player = game && currentPlayer(game);
    const turnKey = game ? [game.rounds[0].pairId, game.roundIndex, game.step, game.turn].join(':') : 'setup';
    const isReady = readyKey === turnKey;
    const pair = game && getPair(currentRound(game));
    const assets = useMemo(() => pair && assetsFor(pair), [pair]);

    useEffect(() => {
        scrollMainToTop();
    }, [turnKey, isReady]);

    const play = (next) => {
        saveCouchGame(next);
        setGame(next);
    };

    const begin = (next) => {
        setReadyKey(null);
        saveCrew({
            names: next.players.map(({ name }) => name),
            usedPairIds: addToHistory(next.usedPairIds, next.rounds.map(({ pairId }) => pairId)),
        });
        // Fetch every picture now, so losing signal mid-game changes nothing.
        preloadImages(next.rounds.flatMap((round) => Object.values(assetsFor(getPair(round))).map(({ url }) => url)));
        trackEvent('couch_game_start', { players: next.players.length, rounds: next.rounds.length });
        play(next);
    };

    const advance = () => {
        const next = nextCouchRound(game);
        if (next.step === 'final') {
            trackEvent('couch_game_complete', { players: next.players.length, rounds: next.rounds.length, houseWon: getFinale(next).houseWon });
        }
        play(next);
    };

    const newCrew = () => {
        saveCouchGame(null);
        setSaved(null);
        setGame(null);
    };

    if (!game) {
        return saved
            ? <Resume key="resume" game={saved} onResume={() => setGame(saved)} onNew={newCrew} onBack={onBack} />
            : <Setup key="setup" onStart={begin} onBack={onBack} userName={user?.name} />;
    }

    const round = currentRound(game);
    let screen;
    if (game.step === 'final') {
        screen = <Finale game={game} onRematch={() => begin(rematch(game))} onNewCrew={newCrew} onBack={onBack} />;
    } else if (game.step === 'results') {
        screen = <Results key={turnKey} game={game} onNext={advance} />;
    } else if (game.step === 'read') {
        const voting = startVoting(game);
        screen = <ReadAloud key={turnKey} round={round} pair={pair} hasVote={voting.step === 'vote'} onVote={() => play(voting)} />;
    } else if (!isReady) {
        screen = (
            <Handoff
                key={`handoff:${turnKey}`}
                name={player.name}
                task={game.step === 'write' ? `You get ${COUCH_SECONDS} seconds and nobody looks.` : 'Your vote is secret until everyone is in.'}
                onReady={() => setReadyKey(turnKey)}
            />
        );
    } else if (game.step === 'write') {
        screen = <WriteTurn key={turnKey} player={player} assets={assets} onSubmit={(text) => play(submitLine(game, text))} />;
    } else {
        screen = <VoteTurn key={turnKey} round={round} pair={pair} player={player} onVote={(authorId) => play(castVote(game, authorId))} />;
    }

    return (
        <div className="flex w-full max-w-6xl flex-col items-center">
            {game.step !== 'final' && (
                <div className="game-play-col--wide mb-4 flex items-center justify-between gap-3">
                    <button type="button" onClick={onBack} className="min-h-[44px] rounded-full border border-white/10 bg-white/[0.08] px-4 text-sm font-semibold text-white/75 hover:bg-white/[0.12]">
                        Leave
                    </button>
                    <span className="text-sm font-semibold text-white/60">Round {game.roundIndex + 1} of {game.rounds.length}</span>
                    <MuteToggle compact />
                </div>
            )}
            {screen}
        </div>
    );
}
