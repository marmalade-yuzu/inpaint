import assert from 'node:assert/strict';
import { chromium } from '../.build/node_modules/playwright/index.mjs';
import pngjs from '../.build/node_modules/pngjs/lib/png.js';
import { start } from '../server.mjs';
import { presets } from '../web/presets.js';

const requests = [];
const backend = {
  check: async () => ({ desktop: true }),
  edit: async ({ photo, references, prompt }) => {
    requests.push({ references, prompt });
    return photo;
  },
};
const app = await start(backend, {}, { ...backend, check: async () => ({ modelsOnly: true }) });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1240, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(app.url);
  await page.click('#tourSkip');
  await page.waitForSelector('#account.good');
  assert.equal(await page.textContent('#account span'), 'ChatGPT · 桌面版');
  const photo = new pngjs.PNG({ width: 512, height: 512 });
  photo.data.fill(255);
  const file = { name: 'photo.png', mimeType: 'image/png', buffer: pngjs.PNG.sync.write(photo) };
  await page.setInputFiles('#file', file);
  await page.click('#screen');
  await page.setInputFiles('#referenceFile', [file, file]);
  const edit = (i) =>
    page
      .locator('.preset')
      .nth(i - 1)
      .click();
  const preset = () => page.inputValue('#presetText');
  const lang = (value) => page.selectOption('header .language', value);
  await page.waitForSelector('#role2');
  assert.equal(await page.locator('#role1 option').count(), Object.keys(presets).length);
  assert(await page.isDisabled('#generate'));
  await edit(1);
  await page.fill('#presetText', '仅参考眼影');
  await page.click('#presetDone');
  assert(await page.isEnabled('#generate'));
  await edit(1);
  await page.click('#presetReset');
  await page.click('#presetDone');
  assert(await page.isDisabled('#generate'));
  for (const key of [
    'contacts',
    'hairstyle',
    'hairColor',
    'accessories',
    'lighting',
    'grading',
    'makeup',
  ]) {
    await page.selectOption('#role1', key);
    await edit(1);
    assert.equal(await preset(), presets[key].zh);
    assert(await page.isDisabled('#presetReset'));
    await page.keyboard.press('Escape');
  }
  await page.selectOption('#role2', 'makeup');
  await edit(1);
  await page.fill('#presetText', '   ');
  assert(await page.isDisabled('#presetDone'));
  const change = '只模仿眼线，保留眼影。';
  await page.fill('#presetText', change);
  await page.click('#presetDone');
  await page.selectOption('#role1', 'hairColor');
  assert.equal(await page.locator('.custom').count(), 0);
  await page.selectOption('#role1', 'makeup');
  assert.equal(await page.locator('.custom').count(), 1);
  await page.locator('#references').screenshot({ path: '.build/presets-zh.png' });
  await lang('en');
  assert.equal(await page.textContent('#account span'), 'ChatGPT · Desktop');
  await edit(1);
  assert.equal(await preset(), change);
  await page.click('#presetReset');
  assert.equal(await preset(), presets.makeup.en);
  await page.click('#presetCancel');
  await edit(2);
  assert.equal(await preset(), presets.makeup.en);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.screenshot({ path: '.build/presets-phone.png' });
  assert(await page.locator('#presetEditor').evaluate((el) => el.scrollWidth <= el.clientWidth));
  await page.click('#presetCancel');
  await page.setViewportSize({ width: 1240, height: 840 });
  assert.equal(requests.length, 0);
  await page.click('#generate');
  await page.waitForSelector('#after');
  assert.deepEqual(
    requests[0].references.map((r) => r.instruction),
    [change, presets.makeup.en],
  );
  assert.equal(requests[0].prompt, '');
  await page.click('#apply');
  await page.click('#layersMode');
  assert.match(await page.textContent('.layer strong'), /Reference 1 · Makeup/);
  await lang('zh-CN');
  assert.match(await page.textContent('.layer strong'), /参考图 1 · 妆容/);
  await page.click('#editMode');
  await edit(1);
  await page.click('#presetReset');
  await page.click('#presetDone');
  assert.equal(await page.locator('.custom').count(), 0);
  await page.click('#screen');
  await page.selectOption('#provider', 'google');
  await page.waitForSelector('#account.good');
  assert.equal(await page.textContent('#account span'), 'Google · 已获取模型');
  assert.match(await page.textContent('#privacy'), /登录状态尚未确认/);
  await page.fill('#prompt', '保留光线');
  await page.click('#generate');
  await page.waitForSelector('#after');
  assert.deepEqual(
    requests[1].references.map((r) => r.instruction),
    [presets.makeup.zh, presets.makeup.zh],
  );
  assert.equal(requests[1].prompt, '保留光线');
  assert.deepEqual(errors, []);
  console.log(
    'Bilingual presets, per-photo overrides, reset, cancel, layers and providers passed.',
  );
} finally {
  await browser.close();
  app.close();
}
