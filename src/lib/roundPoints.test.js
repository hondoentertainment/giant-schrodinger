import { describe, expect, it } from 'vitest';
import { describeBonuses, getRoundPoints } from './roundPoints';

const speed = { id: 'speed', label: 'Speed Round', scoreFactor: 1.5 };
const showdown = { id: 'showdown', label: 'Final Showdown', scoreFactor: 2 };
const doubleOrNothing = { id: 'doubleOrNothing', label: 'Double or Nothing', scoreFactor: 2, scoreThreshold: 7 };

describe('getRoundPoints', () => {
    it('pays every bonus the round banner advertises', () => {
        expect(getRoundPoints(8, { id: 'normal', scoreFactor: 1 })).toBe(8);
        expect(getRoundPoints(8, speed)).toBe(12);
        expect(getRoundPoints(8, showdown)).toBe(16);
    });

    it('doubles or zeroes on the threshold', () => {
        expect(getRoundPoints(7, doubleOrNothing)).toBe(14);
        expect(getRoundPoints(6, doubleOrNothing)).toBe(0);
    });

    it('stacks the daily bonus', () => {
        expect(getRoundPoints(8, showdown, true)).toBe(24);
        expect(describeBonuses(showdown, true)).toBe('Final Showdown 2x · Daily 1.5x');
        expect(describeBonuses({ id: 'normal' })).toBe('');
    });
});
