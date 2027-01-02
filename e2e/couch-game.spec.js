import { test, expect } from '@playwright/test';

const LINES = {
    Ana: 'gone the second you loosen your grip',
    Ben: 'we both pretended it was fine',
    Cy: 'my mother warned me about this',
};

async function startGame(page, names = Object.keys(LINES)) {
    await page.getByRole('button', { name: 'Same room, one phone' }).click();
    for (const [index, name] of names.entries()) {
        await page.getByLabel(`Player ${index + 1}`, { exact: true }).fill(name);
    }
    await page.getByRole('button', { name: 'Start', exact: true }).click();
}

async function playRound(page, names, pick) {
    for (let turn = 0; turn < names.length; turn += 1) {
        const ready = page.getByRole('button', { name: /^I'm / });
        const name = (await ready.innerText()).replace("I'm ", '');
        await ready.click();
        await page.getByLabel('One phrase that fits both').fill(LINES[name]);
        await page.getByRole('button', { name: 'Lock it in' }).click();
    }
    await expect(page.getByRole('heading', { name: 'Read them out loud' })).toBeVisible();
    await expect(page.getByRole('listitem')).toHaveCount(names.length + 1);
    await page.getByRole('button', { name: 'Vote in secret' }).click();
    for (let turn = 0; turn < names.length; turn += 1) {
        const ready = page.getByRole('button', { name: /^I'm / });
        const name = (await ready.innerText()).replace("I'm ", '');
        await ready.click();
        const ballot = page.getByRole('group', { name: 'Lines to vote for' });
        await expect(ballot.getByRole('button')).toHaveCount(names.length);
        await expect(ballot.getByText(LINES[name])).toHaveCount(0);
        await ballot.getByText(LINES[pick(name)]).click();
        await page.getByRole('button', { name: 'Cast my vote' }).click();
    }
}

test.describe('Same room, one phone', () => {
    test('a full game needs no profile, and keeps going with no signal', async ({ page, context }) => {
        test.setTimeout(60000);
        await page.goto('./');
        // Cached by the worker once it has the same-room files.
        await expect.poll(() => page.evaluate(async () => {
            const urls = (await Promise.all((await caches.keys()).map(async (key) => (await caches.open(key)).keys()))).flat();
            return urls.some(({ url }) => /CouchGame/.test(url));
        }), { timeout: 25000 }).toBe(true);
        await page.waitForLoadState('networkidle');
        await context.setOffline(true);
        await page.reload();

        const names = Object.keys(LINES);
        await startGame(page, names);
        for (let round = 1; round <= 3; round += 1) {
            await expect(page.getByText(`Round ${round} of 3`, { exact: true })).toBeVisible();
            await playRound(page, names, (voter) => (voter === 'Ana' ? 'Ben' : 'Ana'));
            await expect(page.getByRole('heading', { name: 'Nobody fell for the House' })).toBeVisible();
            await page.getByRole('button', { name: /^(Next round|See who won)$/ }).click();
        }
        await expect(page.getByRole('heading', { name: 'Ana wins' })).toBeVisible();
        await expect(page.getByText('Line of the night')).toBeVisible();
        await page.getByRole('button', { name: 'Rematch, new pairs' }).click();
        await expect(page.getByText('Round 1 of 3', { exact: true })).toBeVisible();
    });

    test('a refresh mid-round picks up at the same player without showing a line', async ({ page }) => {
        await page.goto('./');
        await startGame(page, ['Ana', 'Ben']);
        await page.getByRole('button', { name: "I'm Ana" }).click();
        await page.getByLabel('One phrase that fits both').fill(LINES.Ana);
        await page.getByRole('button', { name: 'Lock it in' }).click();
        await page.reload();
        await page.getByRole('button', { name: 'Same room, one phone' }).click();
        await page.getByRole('button', { name: 'Keep playing' }).click();
        await expect(page.getByRole('button', { name: "I'm Ben" })).toBeVisible();
        await expect(page.getByText(LINES.Ana)).toHaveCount(0);
    });
});
