import { describe, it, expect } from 'vitest';
import { getScoreCoach } from './scoreCoach';

const breakdown = { wit: 8, logic: 3, originality: 7, clarity: 6 };

describe('getScoreCoach', () => {
    it('names the weakest axis', () => {
        const coach = getScoreCoach({ score: 6, breakdown });
        expect(coach.weakAxis).toBe('logic');
        expect(coach.reason).toBe('Logic held it back: 3/10.');
        expect(coach.hint).toMatch(/both prompts/i);
    });

    it('only offers a rewrite when a live judge wrote one', () => {
        expect(getScoreCoach({ breakdown, coaching: 'Start with waiting.' })).toMatchObject({
            hint: 'Start with waiting.',
            rewrite: '',
        });
        expect(getScoreCoach({ breakdown, coaching: 'x', rewrite: 'They both wait up.' })).toMatchObject({
            hint: 'They both wait up.',
            rewrite: 'They both wait up.',
        });
    });

    it('still calls out a low score with no breakdown', () => {
        expect(getScoreCoach({ score: 2 }).reason).toMatch(/too safe/i);
    });
});
