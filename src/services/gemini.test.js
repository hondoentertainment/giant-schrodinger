import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { scoreSubmission } from './gemini';
import { scoreViaServer } from './serverScoring';
import { isBackendEnabled } from '../lib/supabase';

vi.mock('./serverScoring', () => ({ scoreViaServer: vi.fn(async () => null) }));
vi.mock('../lib/supabase', () => ({ supabase: null, isBackendEnabled: vi.fn(() => false) }));

describe('gemini service', () => {
    const asset1 = { label: 'Cat', url: 'http://x' };
    const asset2 = { label: 'Dog', url: 'http://y' };

    describe('scoreSubmission', () => {
        it('returns mock score when submission is missing', async () => {
            const mockA = { label: 'Test Concept A' };
            const mockB = { label: 'Test Concept B' };
            const result = await scoreSubmission('', mockA, mockB);
            expect(result.isMock).toBe(true);
            expect(result.score).toBeGreaterThanOrEqual(1);
            expect(result.score).toBeLessThanOrEqual(10);
            expect(result.breakdown).toHaveProperty('wit');
            expect(result.breakdown).toHaveProperty('logic');
            expect(result.breakdown).toHaveProperty('originality');
            expect(result.breakdown).toHaveProperty('clarity');
            expect(result.commentary).toContain('Test Concept A');
            expect(result.commentary).toContain('Test Concept B');
        });

        it('returns mock when submission is missing with valid assets', async () => {
            const result = await scoreSubmission('', asset1, asset2);
            expect(result.isMock).toBe(true);
            expect(result.score).toBeGreaterThanOrEqual(1);
        });

        it('returns valid structure with submission text in commentary', async () => {
            const result = await scoreSubmission('both make you smile', asset1, asset2);
            expect(result).toHaveProperty('baseScore');
            expect(result).toHaveProperty('score');
            expect(result).toHaveProperty('relevance');
            expect(['Highly Logical', 'Absurdly Creative']).toContain(result.relevance);
        });

        it('returns mock score when assets are provided but API is absent', async () => {
            const mockA = { label: 'Test Concept A' };
            const mockB = { label: 'Test Concept B' };
            const result = await scoreSubmission('some answer', mockA, mockB);
            expect(result.isMock).toBe(true);
            expect(result.score).toBeGreaterThanOrEqual(1);
            expect(result.score).toBeLessThanOrEqual(10);
            expect(result.commentary).toContain('Test Concept A');
            expect(result.commentary).toContain('Test Concept B');
        });

        it('returns mock score with safe labels when prompt assets are null', async () => {
            const result = await scoreSubmission('some answer', null, undefined);
            expect(result.isMock).toBe(true);
            expect(result.errorReason).toMatch(/Missing prompt assets/);
            expect(result.commentary).toContain('the first concept');
            expect(result.commentary).toContain('the second concept');
        });

        it('returns mock score when prompt assets have no usable label', async () => {
            const result = await scoreSubmission('some answer', {}, { label: '   ' });
            expect(result.isMock).toBe(true);
            expect(result.errorReason).toMatch(/Missing prompt assets/);
            expect(result.score).toBeGreaterThanOrEqual(1);
            expect(result.score).toBeLessThanOrEqual(10);
        });

        it('handles submission with special characters', async () => {
            const result = await scoreSubmission('He said "hello" & <tag>', asset1, asset2);
            expect(result).toBeDefined();
            expect(result.commentary).toBeDefined();
        });
    });

    describe('live scoring', () => {
        beforeEach(() => isBackendEnabled.mockReturnValue(true));
        afterEach(() => {
            isBackendEnabled.mockReturnValue(false);
            scoreViaServer.mockReset().mockResolvedValue(null);
        });

        it('asks the server first when the backend is configured', async () => {
            scoreViaServer.mockResolvedValue({ score: 9, breakdown: {}, commentary: 'Toast.' });
            const result = await scoreSubmission('nine lives, one leash', asset1, asset2);
            expect(scoreViaServer).toHaveBeenCalledWith('nine lives, one leash', asset1, asset2);
            expect(result).toMatchObject({ score: 9, isMock: false, isServerScored: true });
        });

        it.each([[null], [{ error: 'Rate limit exceeded' }]])('falls back to the House Judge on %j', async (response) => {
            scoreViaServer.mockResolvedValue(response);
            const first = await scoreSubmission('nine lives, one leash', asset1, asset2);
            const second = await scoreSubmission('nine lives, one leash', asset1, asset2);
            expect(first.isMock).toBe(true);
            expect(second.score).toBe(first.score);
        });

        it('does not spend a server call on an empty line', async () => {
            await scoreSubmission('   ', asset1, asset2);
            expect(scoreViaServer).not.toHaveBeenCalled();
        });
    });
});
