import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { GameProvider, useGame } from './GameContext';
import { getDailyChallengeSummary } from '../services/dailyChallenge';

vi.mock('../services/analytics', () => ({
    trackDailyChallenge: vi.fn(),
    trackRoundComplete: vi.fn(),
    trackEvent: vi.fn(),
}));
vi.mock('../lib/telemetry', () => ({ reportAppEvent: vi.fn() }));

const setup = () => renderHook(() => useGame(), { wrapper: ({ children }) => <GameProvider>{children}</GameProvider> }).result;

function playSession(game, scores, daily) {
    act(() => game.current.startSession(scores.length, daily));
    for (const score of scores) {
        act(() => game.current.completeRound({ score }));
        act(() => game.current.nextRound());
    }
}

describe('GameContext scoring', () => {
    beforeEach(() => localStorage.clear());

    it('pays the speed and showdown bonuses in points and keeps scores out of 10', () => {
        const game = setup();
        playSession(game, [8, 8, 8], false);
        expect(game.current.sessionScore).toBe(8 + 12 + 16);
        expect(game.current.sessionResults.map((entry) => entry.score)).toEqual([8, 8, 8]);
    });

    it('records the daily result on the 1-10 scale', () => {
        const game = setup();
        playSession(game, [10, 10, 10], true);
        expect(game.current.sessionScore).toBe(15 + 23 + 30);
        expect(getDailyChallengeSummary().latestScore).toBe(10);
    });

    it('zeroes double-or-nothing below the advertised threshold', () => {
        const game = setup();
        act(() => game.current.startSession(5, false));
        act(() => game.current.completeRound({ score: 8 }));
        act(() => game.current.nextRound());
        act(() => game.current.completeRound({ score: 8 }));
        act(() => game.current.nextRound());
        act(() => game.current.completeRound({ score: 8 }));
        act(() => game.current.nextRound());
        expect(game.current.currentModifier?.id).toBe('doubleOrNothing');
        act(() => game.current.completeRound({ score: 6 }));
        expect(game.current.sessionResults.at(-1).score).toBe(6);
        expect(game.current.sessionResults.at(-1).points).toBe(0);
    });

    it('allows one second chance per round and takes back its points', () => {
        const game = setup();
        act(() => game.current.startSession(3, true));
        act(() => game.current.completeRound({ score: 4 }));
        expect(game.current.secondChanceUsed).toBe(false);
        act(() => game.current.replayCurrentRound());
        expect(game.current.sessionScore).toBe(0);
        expect(game.current.secondChanceUsed).toBe(true);
        act(() => game.current.completeRound({ score: 8 }));
        act(() => game.current.nextRound());
        expect(game.current.sessionScore).toBe(12);
        expect(game.current.secondChanceUsed).toBe(false);
    });
});
