import { chromium } from '../.build/node_modules/playwright/index.mjs';
import { start } from '../server.mjs';
import assert from 'node:assert/strict';

let edits = 0;
const provider = {
  check: async () => true,
  edit: async () => {
    edits++;
    throw Error('Unexpected generation');
  },
};
const app = await start(provider);
const second = await start(provider);
const browser = await chromium.launch();
const targets = ['#open', '#brush', '#addReference', '#prompt', '#generate', '#save'];
try {
  for (const [width, height] of [
    [1280, 820],
    [390, 844],
    [320, 568],
    [844, 390],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'en-US' });
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e));
    await page.goto(app.url);
    await page.waitForSelector('#tour[open]');
    await page.waitForSelector('#account.good');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.textContent('#tourCount'), '2 / 6');
    await page.click('#tourBack');
    for (const [i, target] of targets.entries()) {
      assert.equal(await page.textContent('#tourCount'), i + 1 + ' / 6');
      const [box, spot, card] = await Promise.all(
        [target, '#spotlight', '#tourCard'].map((el) => page.locator(el).boundingBox()),
      );
      if (width === 390 || width === 1280)
        await page.screenshot({ path: '.build/tour-' + width + '-' + i + '.png' });
      const label = [width, target, JSON.stringify({ box, spot, card })].join(' ');
      assert(
        box.x >= spot.x &&
          box.y >= spot.y &&
          box.x + box.width <= spot.x + spot.width + 1 &&
          box.y + box.height <= spot.y + spot.height + 1,
        label,
      );
      assert(box.y >= 0 && box.y + box.height <= height + 1, label);
      assert(
        card.x >= 0 &&
          card.y >= 0 &&
          card.x + card.width <= width &&
          card.y + card.height <= height,
        label,
      );
      assert(
        card.y + card.height <= spot.y ||
          card.x + card.width <= spot.x ||
          card.y >= spot.y + spot.height,
        label,
      );
      await page.click('#tourNext');
    }
    await page.waitForSelector('#tour', { state: 'hidden' });
    await page.waitForFunction(() => document.cookie.includes('inpaint_tour_seen=1'));
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    await page.reload();
    await page.waitForSelector('#account.good');
    assert(await page.isHidden('#tour'));
    await page.goto(second.url);
    await page.waitForSelector('#account.good');
    assert(await page.isHidden('#tour'));
    await page.click('#tourButton');
    await page.click('#tourSkip');
    await page.waitForSelector('#tour', { state: 'hidden' });
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, height, 'tour passed');
  }
  assert.equal(edits, 0);
} finally {
  await browser.close();
  app.close();
  second.close();
}
