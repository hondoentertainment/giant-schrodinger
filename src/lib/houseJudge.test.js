import { describe, expect, it } from 'vitest';
import { judgeLine } from './houseJudge';
import { CURATED_PAIRS } from '../data/curatedPairs';

const LEFT = 'A helium balloon';
const RIGHT = 'A forgotten password';
const score = (line, left = LEFT, right = RIGHT) => judgeLine(line, left, right).score;

describe('judgeLine', () => {
    it('gives the same line the same verdict every time', () => {
        const line = 'gone the second I loosen my grip';
        expect(judgeLine(line, LEFT, RIGHT)).toEqual(judgeLine(line, LEFT, RIGHT));
    });

    it('ranks mashing, naming, cliches and real lines in that order', () => {
        const mash = score('asdf');
        const named = score('balloon password');
        const cliche = score('both make you happy');
        const real = score('the more you let go, the further it drifts away');
        expect(mash).toBe(1);
        expect(named).toBeLessThanOrEqual(4);
        expect(cliche).toBeLessThanOrEqual(4);
        expect(real).toBeGreaterThanOrEqual(8);
    });

    it.each(['asdfgh', 'qwerty', 'sdkfjhsdf', 'aaaaaa', '12345', '!!!', ''])('scores %j as no answer', (line) => {
        expect(score(line)).toBe(1);
    });

    it('does not treat short or unusual real words as mashing', () => {
        for (const line of ['why try', 'my rhythm', 'hmm', 'sky', 'TV', 'se escapa si la sueltas', '風船みたいに消えた']) {
            expect(score(line), line).toBeGreaterThan(1);
        }
    });

    it('names the word that lands on both prompts', () => {
        const verdict = judgeLine('everyone is buzzing and nobody is working', 'A beehive', 'An open-plan office');
        expect(verdict.commentary).toContain('“buzzing”');
        expect(verdict.commentary).toContain('the beehive');
        expect(verdict.commentary).toContain('the open-plan office');
    });

    it('admits when it cannot follow a line instead of failing it', () => {
        const verdict = judgeLine('cereal for a god', "Poseidon's Living Room", 'Saturday Morning Cartoons');
        expect(verdict.commentary).toMatch(/could not trace/);
        expect(verdict.score).toBeGreaterThanOrEqual(5);
    });

    it('holds back the top scores when only one prompt is covered', () => {
        const verdict = judgeLine('the more you let go, the further it drifts away', 'A drive-in movie', 'A buffering stream');
        expect(verdict.commentary).toMatch(/still looking for the drive-in movie/);
        expect(verdict.score).toBeLessThanOrEqual(7);
    });

    it('does not reward a pile of unconnected nouns', () => {
        expect(score('quantum banana purple clock')).toBeLessThanOrEqual(5);
    });

    it('stays in range and has a tip for every curated pair', () => {
        for (const { left, right } of CURATED_PAIRS) {
            const verdict = judgeLine('it only works until somebody looks', left, right);
            expect(verdict.coaching).toBeTruthy();
            for (const value of [verdict.score, ...Object.values(verdict.breakdown)]) {
                expect(value).toBeGreaterThanOrEqual(1);
                expect(value).toBeLessThanOrEqual(10);
            }
        }
    });
});
