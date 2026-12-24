import assert from 'node:assert/strict';
import { chromium, webkit } from '../.build/node_modules/playwright/index.mjs';
import pngjs from '../.build/node_modules/pngjs/lib/png.js';
import { start } from '../server.mjs';

const { PNG } = pngjs;
const image = new PNG({ width: 512, height: 512 });
image.data.fill(255);
const file = { name: 'white.png', mimeType: 'image/png', buffer: PNG.sync.write(image) };
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const app = await start({
  check: async () => true,
  edit: async ({ photo }) => {
    const result = PNG.sync.read(photo);
    for (let i = 0; i < result.data.length; i += 4) result.data[i] = 0;
    return PNG.sync.write(result);
  },
});
try {
  const page = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    viewport: { width: 1024, height: 768 },
    locale: 'zh-CN',
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(app.url);
  await page.waitForSelector('#account.good');
  await page.click('#tourSkip');
  await page.setInputFiles('#file', file);
  const canvas = page.locator('#screen');
  await canvas.waitFor();
  await page.waitForSelector('#penOptions');
  const box = await canvas.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const slide = (selector, value) =>
    page.locator(selector).evaluate((el, value) => {
      el.value = value;
      el.dispatchEvent(new Event('input'));
    }, value);
  await slide('#size', 60);
  await page.touchscreen.tap(x, y);
  assert(await page.isEnabled('#undo'));
  await page.click('#undo');

  // Synthetic pointers have no browser capture. Real touch is exercised above.
  await canvas.evaluate((el) => {
    el.setPointerCapture = () => {};
  });
  const send = (...events) =>
    canvas.evaluate((el, events) => {
      const rect = el.getBoundingClientRect();
      const at = (x, y, pressure) => ({
        clientX: rect.left + rect.width / 2 + x,
        clientY: rect.top + rect.height / 2 + y,
        pressure,
      });
      for (const [action, id, x, y, force = 0, extra] of events) {
        const e = new PointerEvent('pointer' + action, {
          pointerId: id,
          pointerType: id === 1 ? 'pen' : 'touch',
          bubbles: true,
          ...at(x, y, force),
        });
        if (extra)
          Object.defineProperty(e, 'getCoalescedEvents', {
            value: () => extra.map((p) => at(...p)),
          });
        el.dispatchEvent(e);
      }
    }, events);
  const rgb = (x, y) =>
    canvas.evaluate(
      (el, [x, y]) => {
        const g = el.getContext('2d');
        return [...g.getImageData(el.width / 2 + x * 2, el.height / 2 + y * 2, 1, 1).data].slice(
          0,
          3,
        );
      },
      [x, y],
    );
  const white = [255, 255, 255];
  const painted = async (x, y) => (await rgb(x, y))[1] < 200;

  // The first finger's mark must disappear without consuming Redo.
  await send(
    ['down', 2, -60, 0],
    ['down', 3, 60, 0],
    ['move', 3, 180, 0],
    ['up', 2, -60, 0],
    ['up', 3, 180, 0],
  );
  assert.match(await page.textContent('#fit'), /%/);
  await page.click('#fit');
  assert.deepEqual(await rgb(-60, 0), white);
  assert(await page.isDisabled('#undo'));
  assert(await page.isEnabled('#redo'));

  // A palm before the pen, a palm during the stroke and a coalesced bend.
  await send(
    ['down', 2, 0, 180],
    ['down', 1, -160, 0, 0.04],
    ['move', 2, 30, 120],
    ['down', 3, 0, -170],
    [
      'move',
      1,
      140,
      0,
      1,
      [
        [0, -80, 0.36],
        [140, 0, 1],
      ],
    ],
    ['up', 1, 160, 0],
    ['up', 2, 30, 120],
    ['up', 3, 0, -170],
  );
  assert.equal(await page.isChecked('#finger'), false);
  assert.match(await page.textContent('#touchHint'), /单指/);
  assert.deepEqual(await rgb(0, 180), white);
  assert.deepEqual(await rgb(0, -170), white);
  assert(await painted(-160, 0));
  assert(!(await painted(-160, 25)));
  assert(await painted(160, 25));
  assert(await painted(188, 0));
  assert(await painted(0, -80));
  assert(!(await painted(0, 0)));
  await page.click('#undo');
  assert(await page.isDisabled('#undo'));
  await page.click('#redo');
  assert(await painted(160, 25));
  assert(!(await painted(-160, 25)));

  await send(['down', 2, 0, 140], ['up', 2, 0, 140], ['down', 1, 0, 140, 1], ['cancel', 1, 0, 140]);
  assert.deepEqual(await rgb(0, 140), white);
  await send(['down', 1, 0, 140], ['move', 1, 40, 140, 0.04], ['up', 1, 40, 140]);
  assert(await painted(0, 140));
  assert(!(await painted(0, 165)));
  await page.click('#undo');
  await page.click('#eraser');
  await send(['down', 1, 160, 0, 0.04], ['up', 1, 160, 0]);
  assert(!(await painted(160, 0)));
  assert(await painted(160, 25));
  await page.click('#undo');
  await page.click('#brush');
  await page.uncheck('#pressure');
  await send(['down', 1, 0, 120, 0.04], ['up', 1, 0, 120]);
  assert(await painted(0, 145));
  await page.check('#pressure');
  await send(['down', 1, 0, 210, 0.5], ['up', 1, 0, 210]);
  assert(await painted(0, 235));
  await page.selectOption('header .language', 'en');
  assert.match(await page.textContent('#touchHint'), /Apple Pencil/);
  await page.screenshot({ path: '.build/pencil-' + engine.name() + '.png' });

  await page.fill('#prompt', 'paint');
  await page.click('#generate');
  await page.waitForSelector('#after');
  await page.click('#keepEdge');
  await page.waitForSelector('#edgeOptions #penOptions');
  await slide('#inset', 20);
  await slide('#edgeSize', 60);
  const original = await rgb(160, 25);
  await send(['down', 1, 160, 0, 0.04], ['up', 1, 160, 0]);
  assert.deepEqual(await rgb(160, 25), original);
  await send(['down', 1, 160, 0, 1], ['cancel', 1, 160, 0]);
  assert.deepEqual(await rgb(160, 25), original);
  await send(['down', 1, 160, 0, 1], ['up', 1, 160, 0]);
  const fixed = await rgb(160, 25);
  assert(fixed[0] < original[0]);
  await page.click('#edgeUndo');
  assert.deepEqual(await rgb(160, 25), original);
  await page.click('#edgeRedo');
  assert.deepEqual(await rgb(160, 25), fixed);
  await page.click('#apply');
  await page.click('#layersMode');
  await page.click('#keepEdge');
  await send(['down', 1, 160, 0, 1], ['move', 1, 130, 0, 0.3], ['cancel', 1, 130, 0]);
  assert.deepEqual(await rgb(160, 25), fixed);
  await page.click('#editMode');
  await page.check('#finger');
  await send(['down', 1, 80, 0, 1], ['up', 1, 80, 0], ['down', 2, 0, 180], ['up', 2, 0, 180]);
  assert(await painted(0, 180));
  await page.click('#plus');
  assert(await painted(-30, 243));
  await send(
    ['down', 2, -70, 90],
    ['down', 3, 70, 90],
    ['move', 2, -40, 90],
    ['move', 3, 100, 90],
    ['up', 2, -40, 90],
    ['up', 3, 100, 90],
  );
  assert(await painted(30, 243));
  assert(!(await painted(-30, 243)));
  assert.deepEqual(errors, []);
  console.log(
    engine.name(),
    'Pen pressure, coalesced points, palm rejection, gestures, edge brush and history passed.',
  );
} finally {
  await browser.close();
  app.close();
}
