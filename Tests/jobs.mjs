import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, webkit } from '../.build/node_modules/playwright/index.mjs';
import pngjs from '../.build/node_modules/pngjs/lib/png.js';
import { start } from '../server.mjs';

const { PNG } = pngjs;
function solid(width, height, value) {
  const png = new PNG({ width, height });
  png.data.fill(value);
  for (let i = 3; i < png.data.length; i += 4) png.data[i] = 255;
  return PNG.sync.write(png);
}

const directory = await mkdtemp(join(tmpdir(), 'inpaint-jobs-'));
const calls = [],
  notifications = [];
const mock = {
  check: async () => true,
  async edit({ onProgress, signal, photo }) {
    const gate = Promise.withResolvers();
    calls.push({ signal, photo, finish: gate.resolve, fail: gate.reject });
    signal.addEventListener('abort', () => gate.reject(signal.reason), { once: true });
    onProgress('Editing with GPT Image');
    await gate.promise;
    return solid(384, 384, 180);
  },
};
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch();
const app = await start(mock, {
  jobsDir: directory,
  notify: (...args) => notifications.push(args),
});
try {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 1280, height: 900 },
  });
  context.setDefaultTimeout(7000);
  const errors = [];
  context.on('weberror', (e) => errors.push(e.error()));
  context.on('dialog', (d) => d.accept());
  async function editor() {
    const page = await context.newPage();
    await page.goto(app.url);
    await page.waitForSelector('#account.good');
    return page;
  }
  const first = await editor();
  await first.click('#tourSkip');
  const photo = { name: 'wide.png', mimeType: 'image/png', buffer: solid(2200, 736, 60) };
  await first.setInputFiles('#file', photo);
  await first.waitForSelector('#screen');
  await first.setInputFiles('#referenceFile', { ...photo, name: 'style.png' });
  await first.selectOption('#role1', 'style');
  await first.fill('#prompt', 'Brighten the center');
  await first.click('#screen');
  await first.click('#generate');
  await first.locator('#progress').filter({ hasText: 'Editing with GPT Image' }).waitFor();
  await first.close();
  assert.equal(notifications.length, 0);

  // The new tab has no session storage or canvas from the submitting tab.
  const page = await editor();
  const jobs = page.locator('#jobsDialog');
  const rows = page.locator('#jobList .jobRow');
  const running = page.locator('.jobRow[data-status="running"]');
  const completed = page.locator('.jobRow[data-status="completed"]');
  await page.click('#jobsButton');
  await running.getByText('Editing with GPT Image', { exact: false }).waitFor();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].signal.aborted, false);
  assert.equal(PNG.sync.read(calls[0].photo).width, 384);
  calls[0].finish();
  await completed.waitFor();
  assert.deepEqual(notifications, [['completed', 'en']]);
  await completed.locator('.openJob').click();
  await page.waitForSelector('#blending');
  assert.equal(await page.inputValue('#prompt'), 'Brighten the center');
  assert.equal(await page.inputValue('#role1'), 'style');
  await page.uncheck('#match');
  const saving = page.waitForEvent('download');
  await page.click('#save');
  const saved = PNG.sync.read(await readFile(await (await saving).path()));
  assert.deepEqual([saved.width, saved.height], [2200, 736]);
  const pixel = (x, y) => saved.data[4 * (y * saved.width + x)];
  assert.equal(pixel(1100, 368), 180);
  assert.equal(pixel(1200, 368), 60, 'protected pixels inside the crop must survive');
  assert.equal(pixel(0, 0), 60, 'the original outside the crop must survive');
  assert.equal(calls.length, 1, 'opening a result must not regenerate it');

  await page.click('#jobsButton');
  await page.uncheck('#taskNotify');
  await completed.locator('.deleteJob').click();
  await rows.waitFor({ state: 'detached' });
  await page.keyboard.press('Escape');
  await jobs.waitFor({ state: 'hidden' });
  await page.click('#clear');
  await page.click('#generate');
  await page.click('#background');
  await page.fill('#prompt', 'A new draft');
  await page.click('#jobsButton');
  await running.waitFor();
  calls[1].finish();
  await completed.waitFor();
  await page.keyboard.press('Escape');
  await jobs.waitFor({ state: 'hidden' });
  assert.equal(await page.inputValue('#prompt'), 'A new draft');
  assert(await page.isHidden('#after'), 'a background result replaced the new draft');

  await page.click('#generate');
  await page.click('#background');
  await page.click('#jobsButton');
  await running.locator('.cancelJob').click();
  await page.waitForSelector('.jobRow[data-status="cancelled"]');
  assert.equal(calls.length, 3);
  assert(calls[2].signal.aborted);
  assert.equal(notifications.length, 1, 'disabled notifications should be respected');

  await page.keyboard.press('Escape');
  await page.selectOption('header .language', 'zh-CN');
  await page.setViewportSize({ width: 320, height: 680 });
  await page.click('#generate');
  await page.click('#background');
  await page.click('#jobsButton');
  await running.waitFor();
  assert.equal(await page.isChecked('#taskNotify'), false);
  await page.check('#taskNotify');
  await page.keyboard.press('Escape');
  calls[3].fail(Error('No image was returned. Try another description.'));
  await page.locator('#jobNotice').filter({ hasText: '生成失败' }).waitFor();
  await page.click('#jobNotice');
  const failed = page.locator('.jobRow[data-status="failed"]');
  await failed.filter({ hasText: '没有收到图片' }).waitFor();
  assert(await jobs.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await page.screenshot({ path: '.build/tasks-mobile.png' });
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.screenshot({ path: '.build/tasks-desktop.png' });
  await failed.locator('.openJob').click();
  await jobs.waitFor({ state: 'hidden' });
  assert.equal(await page.inputValue('#prompt'), 'A new draft');
  assert(await page.isHidden('#after'));
  assert.equal(calls.length, 4, 'restoring a failed task must wait for explicit resubmission');
  assert.equal(notifications.length, 1);
  assert.deepEqual(errors, []);
  console.log(
    'Closed-tab recovery, masked preview, deletion, background edits and cancellation passed.',
  );
} finally {
  for (const call of calls) call.finish();
  await browser.close();
  app.close();
  await rm(directory, { recursive: true, force: true });
}
