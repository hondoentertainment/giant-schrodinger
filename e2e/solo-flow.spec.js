import { test, expect } from '@playwright/test';
import { dismissOnboarding, startSoloRound, createProfile } from './helpers';

test.describe('Solo game flow', () => {
    test('landing page loads with Create Profile', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('heading', { name: /VENN/i })).toBeVisible();
        await expect(page.getByRole('heading', { name: /Create Profile/i })).toBeVisible();
        await expect(page.getByRole('button', { name: /Playing with friends\? — Join Lobby/i })).toBeVisible();
        await expect(page.getByRole('button', { name: /Play today's pair/i })).toBeVisible();
        await expect(page.getByText(/Today's pair. Same one as everyone/i)).toBeVisible();
        await expect(page.getByText('Media Type')).toHaveCount(0);
    });

    test('can create profile and see lobby', async ({ page }) => {
        await createProfile(page);
        await expect(page.getByRole('button', { name: /Start today's Venn daily puzzle|Start First Round|Start solo session|Solo Session|Start Round/i })).toBeVisible();
    });

    test('#daily starts today\'s pair for a logged-in player', async ({ page }) => {
        await createProfile(page);
        await page.goto('/#daily');
        await dismissOnboarding(page);
        await expect(page.getByPlaceholder(/What connects|e\.g\. a green roommate/i)).toBeVisible({ timeout: 15000 });
    });

    test('can start solo game and see round screen', async ({ page }) => {
        await createProfile(page);
        await startSoloRound(page);
    });

    test('can submit a response and see reveal', async ({ page }) => {
        await createProfile(page);
        const input = await startSoloRound(page);
        await input.fill('both make you happy');
        await input.press('Enter');
        await expect(page.getByText(/YOUR SCORE|HUMAN JUDGE|Preparing|Dreaming up the fusion/i)).toBeVisible({ timeout: 15000 });
    });

    test('a first session is judged from start to summary with no keys or self-scoring', async ({ page }) => {
        await page.goto('/');
        await page.getByPlaceholder(/Enter your name/i).fill('Sam');
        await page.getByRole('button', { name: /Play today's pair/i }).click();

        const lines = ['asdf', 'gone the second you loosen your grip', 'both make you happy'];
        const pairs = [];
        const verdict = page.getByTestId('judge-verdict');
        for (const [index, line] of lines.entries()) {
            const input = page.getByLabel(/Your connecting line/i);
            await expect(input).toBeVisible({ timeout: 15000 });
            await expect(page.getByText(`Round ${index + 1} of 3`)).toBeVisible();
            if (index === 0) await expect(page.getByText(/First round tip/i)).toBeVisible();
            pairs.push(await page.locator('.game-stage-label').allInnerTexts());
            await input.fill(line);
            await input.press('Enter');
            await expect(verdict).toBeVisible({ timeout: 15000 });
            await expect(verdict).toContainText('House Judge');
            await expect(page.getByTestId('round-points')).toContainText(/Daily 1\.5x/);
            if (index === 0) await expect(verdict).toContainText('is a keyboard, not a connection');
            const milestone = page.getByRole('button', { name: 'Awesome' });
            if (await milestone.isVisible()) await milestone.click();
            await page.getByRole('button', { name: /^(Next round|See Results)$/ }).click();
        }

        expect(new Set(pairs.map(String)).size).toBe(3);
        await expect(page.getByText(/First session in the books/i)).toBeVisible();
    });
});
