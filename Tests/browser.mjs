import { chromium } from '../.build/node_modules/playwright/index.mjs';
import pngjs from '../.build/node_modules/pngjs/lib/png.js';
const { PNG } = pngjs;
import { readFileSync as read } from 'node:fs';
import { start } from '../server.mjs';
import assert from 'node:assert/strict';
function disk(fill, back) {
  const png = new PNG({ width: 512, height: 512 });
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      const rgb = Math.hypot(x - 256, y - 256) < 110 ? fill : back;
      png.data.set([...rgb, 255], 4 * (y * 512 + x));
    }
  return png;
}
const original = disk([210, 40, 25], [230, 225, 211]);
const output = process.argv[2]
  ? read(process.argv[2])
  : PNG.sync.write(disk([10, 54, 151], [239, 233, 219]));
let sentMask,
  calls = 0;
let googleCalls = 0;
const google = {
  check: async () => true,
  edit: async (data) => {
    googleCalls++;
    assert.equal(data.references.length, 1);
    sentMask = PNG.sync.read(data.mask);
    return process.argv[3] ? read(process.argv[3]) : output;
  },
};
const local = await start(
  {
    check: async () => true,
    edit: async (data) => {
      calls++;
      sentMask = PNG.sync.read(data.mask);
      if (calls === 1) {
        assert.equal(data.prompt, 'blue circle');
        assert.deepEqual(data.references, []);
      } else {
        assert.equal(data.prompt, '');
        assert.deepEqual(
          data.references.map((r) => [r.number, r.role]),
          [
            [1, 'face'],
            [3, 'body'],
          ],
        );
        const samples = data.references.map((r) => PNG.sync.read(r.image));
        assert.equal(samples[0].data[0], 230);
        assert.equal(samples[1].data[0], 97);
        assert.equal(samples[1].width, 1024);
      }
      return output;
    },
  },
  {},
  google,
);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1240, height: 820 } });
  page.setDefaultTimeout(4500);
  page.on('pageerror', (err) => console.error(err));
  await page.goto(local.url);
  await page.waitForSelector('#account.good');
  await page.screenshot({ path: '.build/home.png' });
  await page.setInputFiles('#file', {
    name: 'circle.png',
    mimeType: 'image/png',
    buffer: PNG.sync.write(original),
  });
  await page.waitForSelector('#screen', { state: 'visible' });
  const { x, y, width, height } = await page.locator('#screen').boundingBox();
  await page.locator('#size').evaluate((el) => {
    el.value = 266;
    el.dispatchEvent(new Event('input'));
  });
  await page.mouse.click(x + width / 2, y + height / 2);
  await page.click('#undo');
  await page.click('#redo');
  await page.click('#eraser');
  await page.mouse.click(x + width / 2, y + height / 2);
  await page.click('#undo');
  await page.fill('#prompt', 'blue circle');
  await page.screenshot({ path: '.build/paint.png' });
  await page.click('#generate');
  await page.waitForSelector('#after');
  await page.click('#before');
  await page.click('#after');
  await page.screenshot({ path: '.build/after.png' });
  const download = page.waitForEvent('download');
  await page.click('#save');
  const final = PNG.sync.read(read(await (await download).path()));
  assert.equal(calls, 1);
  assert.equal(final.width, 512);
  assert.equal(final.height, 512);
  let outside = 0,
    inside = 0,
    changed = 0;
  for (let i = 0; i < final.data.length; i += 4) {
    const eq = original.data.readUInt32BE(i) === final.data.readUInt32BE(i);
    if (sentMask.data[i] === 0) {
      outside++;
      assert(eq, 'outside mask pixel changed at ' + i);
    } else {
      inside++;
      if (!eq) changed++;
    }
  }
  assert(changed > 10000 && outside > 150000);
  assert(final.data[4 * (256 * 512 + 256) + 2] > 130);
  console.log({ outside, inside, changed });
  await page.click('#clear');
  await page.selectOption('#provider', 'google');
  await page.waitForSelector('#account.good');
  assert.match(await page.textContent('#privacy'), /Google through Antigravity/);
  await page.setInputFiles('#referenceFile', {
    name: 'reference.png',
    mimeType: 'image/png',
    buffer: process.argv[4] ? read(process.argv[4]) : PNG.sync.write(original),
  });
  await page.waitForSelector('#role1');
  await page.fill('#prompt', 'Match Reference 1');
  await page.click('#generate');
  await page.waitForSelector('#after');
  await page.screenshot({ path: '.build/google-preview.png' });
  const googleDownload = page.waitForEvent('download');
  await page.click('#save');
  const file = await googleDownload;
  await file.saveAs('.build/google-verified.png');
  const edited = PNG.sync.read(read(await file.path()));
  let protectedPixels = 0;
  let changedPixels = 0;
  for (let i = 0; i < original.data.length; i += 4) {
    const same = original.data.readUInt32BE(i) === edited.data.readUInt32BE(i);
    if (!sentMask.data[i]) {
      assert(same);
      protectedPixels++;
    } else if (!same) changedPixels++;
  }
  assert(changedPixels > 10000 && protectedPixels === outside);
  assert.equal(googleCalls, 1);
  assert.equal(calls, 1);
  console.log('Google output', { protectedPixels, changedPixels });
  await page.click('#clear');
  await page.click('[aria-label="Remove reference 1"]');
  await page.selectOption('#provider', 'openai');
  await page.waitForSelector('#account.good');
  await page.fill('#prompt', '');
  const ref = { name: 'private.png', mimeType: 'image/png', buffer: PNG.sync.write(original) };
  const large = new PNG({ width: 1600, height: 900 });
  for (let i = 0; i < large.data.length; i += 4) large.data.set([97, 180, 92, 255], i);
  await page.setInputFiles('#referenceFile', [ref, ref, { ...ref, buffer: PNG.sync.write(large) }]);
  await page.waitForSelector('#role3');
  assert(await page.isDisabled('#addReference'));
  assert(await page.isDisabled('#generate'));
  await page.click('[aria-label="Remove reference 2"]');
  await page.selectOption('#role1', 'face');
  await page.selectOption('#role3', 'body');
  assert(await page.isEnabled('#generate'));
  await page.screenshot({ path: '.build/references.png' });
  await page.click('#generate');
  await page.waitForSelector('#after');
  assert.equal(calls, 2);
  await page.click('#apply');
  await page.click('#plus');
  await page.click('#fit');
  await page.setViewportSize({ width: 390, height: 840 });
  await page.screenshot({ path: '.build/small.png', fullPage: true });
  page.on('dialog', (dialog) => dialog.accept());
  await page.setInputFiles('#file', ref);
  await page.waitForSelector('#role1', { state: 'detached' });
  assert.equal(await page.locator('.reference').count(), 0);
  console.log('Role-only generation, stable labels, resize and new-photo reset passed');
} finally {
  await browser.close();
  local.close();
}
