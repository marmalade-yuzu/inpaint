import { chromium } from '../.build/node_modules/playwright/index.mjs';
import pngjs from '../.build/node_modules/pngjs/lib/png.js';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { start } from '../server.mjs';

const { PNG } = pngjs;
function solid(width, height, value) {
  const png = new PNG({ width, height });
  png.data.fill(value);
  for (let i = 3; i < png.data.length; i += 4) png.data[i] = 255;
  return PNG.sync.write(png);
}
const calls = [];
let checks = 0;
const mock = {
  check: async () => {
    checks++;
    return true;
  },
  currentPath: () => '/auto/codex',
  edit: async ({ photo, mask }) => {
    const image = PNG.sync.read(photo);
    const selection = PNG.sync.read(mask);
    calls.push({ image, selection });
    return solid(640, 320, 180);
  },
};
let custom = '',
  choice = '/tools/codex';
const app = await start(
  mock,
  {
    providerPaths: {
      browse: async (name) => {
        assert.equal(name, 'codex');
        if (!choice) return false;
        custom = choice;
        return true;
      },
      saved: (name) => (name === 'codex' ? custom : ''),
      reset: async () => {
        custom = '';
      },
    },
  },
  mock,
  { check: async () => ({ modelsOnly: true }), edit: mock.edit },
);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e));
  page.on('dialog', (d) => d.accept());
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
  async function settings(selector) {
    await click(selector);
    await page.waitForSelector('#testProvider:enabled');
  }
  await page.goto(app.url);
  await page.waitForSelector('#account.good');
  await click('#tourSkip');
  await settings('#settingsButton');
  assert.equal(await page.textContent('#providerPath'), '/auto/codex');
  await settings('#browseProvider');
  assert.equal(await page.textContent('#providerPath'), choice);
  assert.equal(checks, 2);
  choice = '';
  await settings('#browseProvider');
  assert.equal(await page.textContent('#providerPath'), '/tools/codex');
  assert.equal(checks, 2);
  await settings('#testProvider');
  assert.equal(checks, 3);
  await page.locator('#providerSettings').screenshot({ path: '.build/settings-check.png' });
  await click('#closeProvider');
  await page.selectOption('#provider', 'google');
  await settings('#settingsButton');
  assert.match(await page.textContent('#providerAdvice'), /agy/);
  assert(await page.isHidden('#resetProvider'));
  await click('#closeProvider');
  await page.selectOption('#provider', 'grok');
  await page.waitForSelector('#account.good');
  await settings('#settingsButton');
  assert(await page.isHidden('#localProvider'));
  assert(await page.isHidden('#remoteProvider'));
  assert.match(await page.innerText('#grokProvider'), /ProGrok/);
  await settings('#testProvider');
  assert.match(await page.innerText('#providerStatus'), /Model available/);
  await click('#closeProvider');
  await page.reload();
  await page.waitForSelector('#account.good');
  assert.equal(await page.inputValue('#provider'), 'grok');
  assert.match(await page.innerText('#privacy'), /xAI/);
  await page.selectOption('#provider', 'openai');
  await settings('#settingsButton');
  assert.equal(await page.textContent('#providerPath'), '/tools/codex');
  await settings('#resetProvider');
  assert.equal(custom, '');
  assert.equal(await page.textContent('#providerPath'), '/auto/codex');
  await click('#closeProvider');
  assert.equal(calls.length, 0);
  await page.fill('#prompt', 'Change lighting');
  assert(await page.isDisabled('#generate'));
  await page.setInputFiles('#file', {
    name: 'example.png',
    mimeType: 'image/png',
    buffer: solid(2200, 1100, 60),
  });
  await page.waitForSelector('#screen');
  assert(await page.isDisabled('#generate'));
  await page.fill('#prompt', 'Change lighting');
  const action = () => page.textContent('#action');
  assert.equal(await action(), 'Edit whole photo');
  await page.selectOption('header .language', 'zh-CN');
  assert.equal(await action(), '编辑整张照片');
  await page.selectOption('header .language', 'en');
  await click('#generate');
  await page.waitForSelector('#after');
  const { image, selection } = calls[0];
  for (const png of [image, selection]) assert.deepEqual([png.width, png.height], [2048, 1024]);
  assert(selection.data.every((v) => v === 255));
  assert.equal(await action(), 'Edit whole photo again');
  assert(await page.isHidden('#blending'));
  const full = await download();
  assert.deepEqual([full.width, full.height], [2200, 1100]);
  assert(full.data.every((v, i) => v === (i % 4 === 3 ? 255 : 180)));
  await click('#clear');
  await slide('#size', 60);
  await click('#screen');
  assert.equal(await action(), 'Generate edit');
  await click('#eraser');
  await slide('#size', 150);
  await click('#screen');
  assert.equal(await action(), 'Edit whole photo');
  await click('#undo');
  assert.equal(await action(), 'Generate edit');
  await click('#redo');
  assert.equal(await action(), 'Edit whole photo');
  await click('#undo');
  await click('#generate');
  await page.waitForSelector('#after');
  assert(await page.isVisible('#blending'));
  assert.equal(calls[1].selection.width, 384);
  assert.equal(calls[1].selection.data[0], 0);
  assert.equal((await download()).data[0], 60);
  await click('#clear');
  await click('#clear');
  assert.equal(await action(), 'Edit whole photo');
  await click('#generate');
  await page.waitForSelector('#after');
  await click('#apply');
  await click('#layersMode');
  assert(await page.isHidden('#blending'));
  await slide('#opacity', 50);
  const faded = await download();
  assert.equal(faded.data[0], 120);
  assert.equal(faded.data.at(-4), 120);
  await click('[aria-label="Hide Change lighting"]');
  assert.equal((await download()).data[0], 60);
  assert.deepEqual(errors, []);
  console.log(
    'Provider settings, whole photo, erasing, mask recovery, PNG export and layer opacity passed.',
  );
} finally {
  await browser.close();
  app.close();
}
