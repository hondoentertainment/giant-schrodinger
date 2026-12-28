import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { markDailyChallengeComplete } from '../services/dailyChallenge';
import { trackDailyChallenge, trackRoundComplete, trackEvent } from '../services/analytics';
import { reportAppEvent } from '../lib/telemetry';
import { getAssetKey } from '../services/assetSelection';
import { normalizeMediaType } from '../lib/mediaType';
import { markProgressDirty } from '../lib/progressEvents';
import { getRoundPoints } from '../lib/roundPoints';

const GameContext = createContext();

// Round modifier definitions that create a session arc
const ROUND_MODIFIERS = {
    normal: {
        id: 'normal',
        label: 'Standard Round',
        description: 'Classic connection challenge',
        timeFactor: 1.0,
        scoreFactor: 1.0,
        icon: '🎯',
    },
    speed: {
        id: 'speed',
        label: 'Speed Round',
        description: 'Half the time, 1.5x the points!',
        timeFactor: 0.5,
        scoreFactor: 1.5,
        icon: '⚡',
    },
    doubleOrNothing: {
        id: 'doubleOrNothing',
        label: 'Double or Nothing',
        description: 'Score 7+ to double your points, or get zero!',
        timeFactor: 1.0,
        scoreFactor: 2.0,
        scoreThreshold: 7,
        icon: '🎲',
    },
    showdown: {
        id: 'showdown',
        label: 'Final Showdown',
        description: 'Last round! 2x points, tighter timer.',
        timeFactor: 0.7,
        scoreFactor: 2.0,
        icon: '🏆',
    },
};

function buildSessionArc(totalRounds) {
    const arc = [];
    for (let i = 1; i <= totalRounds; i++) {
        if (i === totalRounds && totalRounds >= 3) {
            arc.push(ROUND_MODIFIERS.showdown);
        } else if (totalRounds >= 5 && i === Math.ceil(totalRounds * 0.4)) {
            arc.push(ROUND_MODIFIERS.speed);
        } else if (totalRounds >= 5 && i === Math.ceil(totalRounds * 0.7)) {
            arc.push(ROUND_MODIFIERS.doubleOrNothing);
        } else if (totalRounds === 3 && i === 2) {
            arc.push(ROUND_MODIFIERS.speed);
        } else {
            arc.push(ROUND_MODIFIERS.normal);
        }
    }
    return arc;
}

export { ROUND_MODIFIERS };

export function GameProvider({ children }) {
    const [user, setUser] = useState(() => {
        const saved = localStorage.getItem('vwf_user');
        if (saved) {
            const parsed = JSON.parse(saved);
            parsed.mediaType = normalizeMediaType(parsed.mediaType);
            if (parsed.useCustomImages === undefined) parsed.useCustomImages = false;
            return parsed;
        }
        return null;
    });

    const [gameState, setGameState] = useState('LOBBY');
    const [sessionId, setSessionId] = useState(null);
    const [roundNumber, setRoundNumber] = useState(1);
    const [totalRounds, setTotalRounds] = useState(3);
    const [sessionScore, setSessionScore] = useState(0);
    const [roundComplete, setRoundComplete] = useState(false);
    const [sessionResults, setSessionResults] = useState([]);
    const [sessionArc, setSessionArc] = useState([]);
    const [isDailyChallenge, setIsDailyChallenge] = useState(false);
    const [usedAssetIds, setUsedAssetIds] = useState([]);
    const [secondChanceUsed, setSecondChanceUsed] = useState(false);

    const currentModifier = useMemo(() => {
        if (!sessionArc.length || roundNumber < 1) return ROUND_MODIFIERS.normal;
        return sessionArc[roundNumber - 1] || ROUND_MODIFIERS.normal;
    }, [sessionArc, roundNumber]);

    useEffect(() => {
        if (user) {
            localStorage.setItem('vwf_user', JSON.stringify(user));
            markProgressDirty();
        }
    }, [user]);

    const logout = () => {
        setUser(null);
        localStorage.removeItem('vwf_user');
        setGameState('LOBBY');
    };

    const login = (profile) => {
        if (profile == null) {
            logout();
            return;
        }
        setUser({
            ...profile,
            mediaType: normalizeMediaType(profile?.mediaType),
        });
        setGameState('LOBBY');
    };

    const syncProfile = useCallback((profile) => {
        if (!profile?.name) return;
        setUser((current) => ({
            ...(current || {}),
            ...profile,
            name: profile.name,
            avatar: profile.avatar || current?.avatar || '🎯',
            mediaType: normalizeMediaType(profile.mediaType || current?.mediaType),
        }));
    }, []);

    const startSession = (rounds = 3, daily = false) => {
        const arc = buildSessionArc(rounds);
        setSessionId(Date.now().toString());
        setRoundNumber(1);
        setTotalRounds(rounds);
        setSessionScore(0);
        setSessionResults([]);
        setRoundComplete(false);
        setSessionArc(arc);
        setIsDailyChallenge(daily);
        setUsedAssetIds([]);
        setSecondChanceUsed(false);
        setGameState('LOBBY');
    };

    const trackUsedAssets = (assets) => {
        setUsedAssetIds((prev) => [...prev, ...assets.map(getAssetKey).filter(Boolean)]);
    };

    const getUsedAssetIds = () => usedAssetIds;

    const beginRound = () => {
        setRoundComplete(false);
        setGameState('ROUND');
    };

    const completeRound = (result) => {
        const mod = sessionArc[roundNumber - 1] || ROUND_MODIFIERS.normal;
        // `score` stays on the judge's 1-10 scale; bonuses only change `points`.
        const finalScore = result?.score || 0;
        const points = getRoundPoints(finalScore, mod, isDailyChallenge);

        const enrichedResult = {
            ...result,
            score: finalScore,
            points,
            modifier: mod,
            roundNumber,
            isDailyChallenge,
        };
        setSessionResults((prev) => [...prev, enrichedResult]);
        setSessionScore((prev) => prev + points);
        setRoundComplete(true);

        const mode = isDailyChallenge ? 'daily' : 'solo';
        trackRoundComplete(finalScore, mode, null, {
            judgeMode: result?.judgeMode || null,
            roundNumber,
            totalRounds,
            isDailyChallenge,
            modifierId: mod?.id,
        });
        if (roundNumber === 1) {
            trackEvent('first_round_complete', {
                score: finalScore,
                mode,
                judgeMode: result?.judgeMode || null,
            });
        }
    };

    const advanceRound = () => {
        setSecondChanceUsed(false);
        setRoundNumber((prev) => Math.min(prev + 1, totalRounds));
        setRoundComplete(false);
    };

    const replayCurrentRound = () => {
        const last = sessionResults[sessionResults.length - 1];
        if (last?.roundNumber === roundNumber) {
            setSessionResults((prev) => prev.slice(0, -1));
            setSessionScore((prev) => Math.max(0, prev - (Number(last.points) || 0)));
        }
        setSecondChanceUsed(true);
        setRoundComplete(false);
        setGameState('ROUND');
    };

    const nextRound = () => {
        if (roundNumber >= totalRounds) {
            const finalTotal = sessionScore;
            if (isDailyChallenge) {
                const judged = sessionResults.reduce((sum, entry) => sum + (Number(entry.score) || 0), 0);
                const averageScore = totalRounds > 0 ? Math.round(judged / totalRounds) : 0;
                markDailyChallengeComplete(averageScore);
                trackDailyChallenge(true);
            }
            trackEvent('session_complete', {
                totalScore: finalTotal,
                totalRounds,
                isDailyChallenge,
            });
            if (totalRounds >= 3) {
                trackEvent('three_round_session_complete', {
                    totalScore: finalTotal,
                    isDailyChallenge,
                });
            }
            reportAppEvent('session_summary_view', {
                totalRounds,
                totalScore: finalTotal,
                isDailyChallenge,
            });
            setGameState('SESSION_SUMMARY');
            return;
        }
        advanceRound();
        beginRound();
    };

    const endSession = () => {
        setSessionId(null);
        setRoundNumber(1);
        setTotalRounds(3);
        setSessionScore(0);
        setRoundComplete(false);
        setSessionResults([]);
        setSessionArc([]);
        setIsDailyChallenge(false);
        setUsedAssetIds([]);
        setSecondChanceUsed(false);
        setGameState('LOBBY');
    };

    return (
        <GameContext.Provider
            value={{
                user,
                login,
                syncProfile,
                logout,
                gameState,
                setGameState,
                sessionId,
                roundNumber,
                totalRounds,
                sessionScore,
                roundComplete,
                sessionResults,
                sessionArc,
                currentModifier,
                isDailyChallenge,
                startSession,
                beginRound,
                completeRound,
                advanceRound,
                nextRound,
                replayCurrentRound,
                secondChanceUsed,
                endSession,
                trackUsedAssets,
                getUsedAssetIds,
            }}
        >
            {children}
        </GameContext.Provider>
    );
}

export function useGame() {
    return useContext(GameContext);
}
