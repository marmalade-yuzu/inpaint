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
const local = await start({
  check: async () => true,
  edit: async (data) => {
    calls++;
    sentMask = PNG.sync.read(data.mask);
    assert.equal(data.prompt, 'blue circle');
    return output;
  },
});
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
  await page.click('#apply');
  await page.click('#plus');
  await page.click('#fit');
  await page.setViewportSize({ width: 390, height: 840 });
  await page.screenshot({ path: '.build/small.png', fullPage: true });
} finally {
  await browser.close();
  local.close();
}
