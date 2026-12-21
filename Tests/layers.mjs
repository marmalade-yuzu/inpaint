import { chromium } from '../.build/node_modules/playwright/index.mjs';
import pngjs from '../.build/node_modules/pngjs/lib/png.js';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { start } from '../server.mjs';

const { PNG } = pngjs;
function solid(width, color) {
  const png = new PNG({ width, height: width });
  for (let i = 0; i < png.data.length; i += 4) png.data.set([...color, 255], i);
  return PNG.sync.write(png);
}
const paper = [180, 180, 180],
  red = [230, 40, 40],
  blue = [20, 80, 220];
const original = solid(640, paper);
const calls = [];
const app = await start({
  check: async () => true,
  edit: async ({ photo, prompt }) => {
    calls.push({ image: PNG.sync.read(photo), prompt });
    return solid(384, calls.length === 1 ? red : blue);
  },
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  page.setDefaultTimeout(4500);
  page.on('dialog', (d) => d.accept());
  await page.goto(app.url);
  await page.waitForSelector('#account.good');
  await page.click('#tourSkip');
  const file = { name: 'photo.png', mimeType: 'image/png', buffer: original };
  await page.setInputFiles('#file', file);
  await page.waitForSelector('#screen');
  const click = (selector) => page.click(selector);
  async function slide(selector, n) {
    await page.locator(selector).evaluate((el, n) => {
      el.value = n;
      el.dispatchEvent(new Event('input'));
      el.dispatchEvent(new Event('change'));
    }, n);
  }
  async function download() {
    const pending = page.waitForEvent('download');
    await click('#save');
    return PNG.sync.read(readFileSync(await (await pending).path()));
  }
  function sample(img, x, y = img.height / 2) {
    const i = 4 * (img.width * y + x);
    return [...img.data.subarray(i, i + 3)];
  }
  const { x, y, width, height } = await page.locator('#screen').boundingBox();
  async function paint(center) {
    await slide('#size', 160);
    await page.mouse.click(x + width / 2 + ((center - 320) * (height - 30)) / 640, y + height / 2);
  }
  async function add(center, prompt) {
    await paint(center);
    await page.fill('#prompt', prompt);
    await click('#generate');
    await page.waitForSelector('#after');
    assert(await page.isDisabled('#layersMode'));
    await page.uncheck('#match');
    await slide('#feather', 0);
    const preview = await download();
    await click('#apply');
    assert.deepEqual((await download()).data, preview.data);
    return preview;
  }
  const first = await add(270, 'Red patch');
  assert.deepEqual(sample(first, 270), red);
  const both = await add(370, 'Blue patch');
  assert.deepEqual(sample(calls[1].image, 92), red, 'second request uses visible composite');
  assert.deepEqual(sample(both, 270), red);
  assert.deepEqual(sample(both, 320), blue);
  assert.deepEqual(sample(both, 370), blue);
  assert.deepEqual(sample(both, 455), paper);
  await page.keyboard.press('Control+z');
  assert.deepEqual((await download()).data, first.data);
  await page.keyboard.press('Control+Shift+z');
  assert.deepEqual((await download()).data, both.data);
  await paint(500);
  await page.fill('#prompt', 'Pending mask');
  await click('#layersMode');
  assert.equal(await page.locator('.layer').count(), 2);
  assert.equal(await page.textContent('#layerPrompt'), 'Blue patch');
  assert(await page.isHidden('#generate'));
  await page.screenshot({ path: '.build/layers.png' });
  await click('#autoBlend');
  assert((await page.inputValue('#feather')) > 0);
  await click('#historyUndo');
  await slide('#opacity', 50);
  assert.deepEqual(sample(await download(), 320), [125, 60, 130]);
  await click('[aria-label="Hide Red patch"]');
  const withoutRed = await download();
  assert.deepEqual(sample(withoutRed, 270), paper);
  assert.deepEqual(sample(withoutRed, 320), [100, 130, 200]);
  await click('#historyUndo');
  await click('#historyUndo');
  assert.deepEqual((await download()).data, both.data);
  await click('#historyRedo');
  await click('#historyUndo');
  await click('#layerDown');
  assert.deepEqual(sample(await download(), 320), red);
  assert(await page.isDisabled('#historyRedo'));
  await click('#layerUp');
  await slide('#feather', 40);
  const edge = sample(await download(), 306);
  assert(edge[0] > blue[0] && edge[0] < red[0]);
  await click('#keepEdge');
  await slide('#edgeSize', 72);
  await page.mouse.click(x + width / 2 - (14 * (height - 30)) / 640, y + height / 2);
  const corrected = await download();
  assert.deepEqual(sample(corrected, 306), blue);
  assert.deepEqual(sample(corrected, 283), red);
  await click('#historyUndo');
  assert.deepEqual(sample(await download(), 306), edge);
  await click('#historyRedo');
  assert.deepEqual((await download()).data, corrected.data);
  await click('#historyUndo');
  await slide('#inset', 30);
  assert.deepEqual(sample(await download(), 306), red);
  await click('#historyUndo');
  assert.deepEqual(sample(await download(), 306), edge);
  await click('#historyUndo');
  await page.fill('#layerName', 'Sky');
  await page.locator('#layerName').blur();
  assert.equal(await page.textContent('.layer.active strong'), 'Sky');
  await click('#layerDelete');
  assert.deepEqual((await download()).data, first.data);
  await click('#historyUndo');
  assert.deepEqual((await download()).data, both.data);
  await click('#before');
  assert.equal(await page.locator('#before').textContent(), 'Original');
  await click('#after');
  await click('#editMode');
  assert.equal(await page.inputValue('#prompt'), 'Pending mask');
  assert(await page.isEnabled('#generate'));
  await click('#undo');
  assert(await page.isEnabled('#generate'));
  assert.equal(await page.textContent('#action'), 'Edit whole photo');
  await page.setViewportSize({ width: 390, height: 844 });
  await click('#layersMode');
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.screenshot({ path: '.build/layers-mobile.png', fullPage: true });
  await click('#layerDelete');
  await click('#layerDelete');
  assert.deepEqual((await download()).data, PNG.sync.read(original).data);
  await click('#historyUndo');
  await page.setInputFiles('#file', file);
  await page.waitForSelector('#painting');
  await click('#layersMode');
  assert.equal(await page.locator('.layer').count(), 0);
  assert(await page.isDisabled('#historyUndo'));
  assert(await page.isDisabled('#historyRedo'));
  assert(await page.isDisabled('#save'));
  assert.equal(calls.length, 2);
  assert.deepEqual(errors, []);
  console.log(
    'Layer composition, history, edge controls, export, mask preservation and reset passed.',
  );
} finally {
  await browser.close();
  app.close();
}
