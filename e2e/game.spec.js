const { test, expect } = require('@playwright/test');
const L = require('../logic.js');

test.beforeEach(async ({ page }) => {
    // The shipped config.js may point at the real leaderboard; tests must never read or write it.
    await page.route('**/config.js', route => route.fulfill({
        contentType: 'text/javascript',
        body: "window.MEMORY_CONFIG = { leaderboardApiUrl: '' };"
    }));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => msg.type() === 'error' && errors.push(msg.text()));
    test.info().errors = errors;
});

test.afterEach(() => {
    expect(test.info().errors).toEqual([]);
});

async function clickCell(page, index, cols, rows) {
    const box = await page.locator('#board').boundingBox();
    const x = box.x + (index % cols + 0.5) / cols * box.width;
    const y = box.y + (Math.floor(index / cols) + 0.5) / rows * box.height;
    await page.mouse.click(x, y);
}

const DECK = [0, 1, 0, 1, 2, 3, 2, 3, 4, 5, 4, 5, 6, 7, 6, 7];

async function seedSave(page, save) {
    await page.addInitScript(value => {
        localStorage.setItem('memory-save', JSON.stringify(value));
    }, save);
}

test('deals a normal board: 16 face-down cards, counters, v1 shell cache', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.tile')).toHaveCount(16);
    await expect(page.locator('.tile.face-up')).toHaveCount(0);
    await expect(page.locator('#movesCount')).toHaveText('0');
    await expect(page.locator('#pairsCount')).toHaveText('0/8');
    await expect(page.locator('#time')).toHaveText('0:00');
    const sw = await page.evaluate(async () => (await fetch('sw.js')).text());
    expect(sw).toContain("'memory-v1'");
    expect(sw).toContain('apple-touch-icon.png');
});

test('flip flow: mismatch flips back, third tap ignored, match stays up', async ({ page }) => {
    await seedSave(page, { version: 1, mode: 'normal', deck: DECK, matched: [], open: [], moves: 0, status: 'playing', elapsed: 0 });
    await page.goto('/');
    await clickCell(page, 0, 4, 4);
    await expect(page.locator('.tile.face-up')).toHaveCount(1);
    await expect(page.locator('#movesCount')).toHaveText('0');
    await clickCell(page, 1, 4, 4); // mismatch with 0
    await expect(page.locator('.tile.face-up')).toHaveCount(2);
    await expect(page.locator('#movesCount')).toHaveText('1');
    await clickCell(page, 2, 4, 4); // third tap during mismatch window: ignored
    await expect(page.locator('.tile.face-up')).toHaveCount(2);
    await expect(page.locator('.tile.face-up')).toHaveCount(0, { timeout: 3000 }); // flips back
    await clickCell(page, 0, 4, 4);
    await clickCell(page, 2, 4, 4); // match
    await expect(page.locator('.tile.matched')).toHaveCount(2);
    await expect(page.locator('#pairsCount')).toHaveText('1/8');
    await expect(page.locator('#movesCount')).toHaveText('2');
});

test('hard mode redeals 6x5 with 15 pairs', async ({ page }) => {
    await page.goto('/');
    await page.locator('.mode-btn[data-mode="hard"]').click();
    await expect(page.locator('.tile')).toHaveCount(30);
    await expect(page.locator('#pairsCount')).toHaveText('0/15');
});

test('seeded save restores, final pair wins, record saves locally', async ({ page }) => {
    const matched = DECK.map((_, i) => i).filter(i => i !== 13 && i !== 15);
    await seedSave(page, { version: 1, mode: 'normal', deck: DECK, matched, open: [], moves: 11, status: 'playing', elapsed: 42 });
    await page.goto('/');
    await expect(page.locator('.tile.matched')).toHaveCount(14);
    await expect(page.locator('#pairsCount')).toHaveText('7/8');
    await expect(page.locator('#movesCount')).toHaveText('11');
    await page.reload(); // save survives reload
    await expect(page.locator('.tile.matched')).toHaveCount(14);
    await clickCell(page, 13, 4, 4);
    await clickCell(page, 15, 4, 4);
    await expect(page.locator('#leaderboardScreen')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#finalMoves')).toHaveText('12');
    await page.locator('#playerName').fill('tester');
    await page.locator('#nameForm button[type="submit"]').click();
    await expect(page.locator('.entry-name')).toHaveText('tester');
    await expect(page.locator('.entry-score')).toContainText('12');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('memory-leaderboard')));
    expect(saved[0]).toMatchObject({ name: 'tester', mode: 'normal', moves: 12 });
});

test('symbol colors contrast with card faces; backs are white on blue', async ({ page }) => {
    const hardDeck = L.dealDeck('hard', L.mulberry32(7));
    await seedSave(page, { version: 1, mode: 'hard', deck: hardDeck, matched: [], open: [], moves: 0, status: 'playing', elapsed: 0 });
    await page.goto('/');
    const check = await page.evaluate(() => {
        const fronts = [...document.querySelectorAll('.card-front')];
        return fronts.map(el => {
            const cs = getComputedStyle(el);
            return { glyph: el.textContent, color: cs.color, bg: cs.backgroundColor };
        });
    });
    expect(check).toHaveLength(30);
    for (const { glyph, color, bg } of check) {
        expect(glyph.length).toBeGreaterThan(0);
        expect(color).not.toBe(bg);
        expect(color).not.toBe('rgb(255, 255, 255)'); // never white-on-white
    }
    const back = await page.evaluate(() => {
        const cs = getComputedStyle(document.querySelector('.card-back'));
        return { color: cs.color, bg: cs.backgroundImage };
    });
    expect(back.color).toBe('rgb(255, 255, 255)');
    expect(back.bg).toContain('gradient');
});

test('records screen, language toggle, how to play', async ({ page }) => {
    await page.goto('/');
    await page.locator('#recordsBtn').click();
    await expect(page.locator('#leaderboardScreen')).toBeVisible();
    await page.locator('#continueBtn').click();
    await expect(page.locator('#gameScreen')).toBeVisible();
    await page.locator('.lang-btn[data-lang="ko"]').first().click();
    await expect(page.locator('#newGameBtn2')).toHaveText('새 게임');
    await page.locator('[data-action="howToPlay"]').first().click();
    await expect(page.locator('#howToPlayDialog')).toBeVisible();
    await page.locator('#howToPlayClose').click();
});
