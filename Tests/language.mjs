import assert from 'node:assert/strict';
import { chromium } from '../.build/node_modules/playwright/index.mjs';
import pngjs from '../.build/node_modules/pngjs/lib/png.js';
import { start } from '../server.mjs';

let checks = 0,
  edits = 0;
const gate = Promise.withResolvers();
const app = await start(
  {
    async check() {
      checks++;
      return true;
    },
    async edit({ photo, onProgress, prompt, references }) {
      edits++;
      assert.equal(prompt, 'Brush');
      assert.equal(references[0].role, 'face');
      onProgress('Editing with GPT Image');
      await gate.promise;
      return photo;
    },
  },
  {},
  {
    check: async () => {
      throw Error('Install Antigravity CLI and run agy login, then restart Inpaint.');
    },
  },
);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1240, height: 860 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e));
  const choose = (lang) => page.selectOption('header .language', lang);
  const expectText = async (selector, expected) =>
    assert.equal((await page.textContent(selector)).trim(), expected);
  await page.goto(app.url);
  await page.waitForSelector('#account.good');
  await expectText('#account span', '已连接 ChatGPT');
  await expectText('#open', '打开照片');
  await expectText('#empty h1', '把照片拖到这里');
  assert.equal(await page.getAttribute('#undo', 'aria-label'), '撤销笔画');
  assert.equal(await page.getAttribute('html', 'lang'), 'zh-CN');
  await expectText('#tourTitle', '打开照片');
  await page.click('#tourNext');
  await expectText('#tourTitle', '涂出要修改的区域');
  await page.selectOption('#tour .language', 'en');
  await expectText('#tourTitle', 'Paint the area to change');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#tour', { state: 'hidden' });
  await expectText('#open', 'Open photo');
  assert.equal(checks, 1);
  await page.reload();
  await page.waitForSelector('#account.good');
  assert(await page.isHidden('#tour'));
  await expectText('#open', 'Open photo');
  const photo = new pngjs.PNG({ width: 512, height: 512 });
  photo.data.fill(255);
  const file = { name: '中文.png', mimeType: 'image/png', buffer: pngjs.PNG.sync.write(photo) };
  await page.setInputFiles('#file', file);
  await page.waitForSelector('#screen');
  await page.setInputFiles('#referenceFile', file);
  await page.selectOption('#role1', 'face');
  await page.fill('#prompt', 'Brush');
  await page.click('#screen');
  await choose('zh-CN');
  await expectText('#role1 [value=face]', '脸部');
  await expectText('.reference label', '参考图 1');
  assert.equal(await page.inputValue('#role1'), 'face');
  assert.equal(await page.inputValue('#prompt'), 'Brush');
  assert(await page.isEnabled('#generate'));
  await page.click('#generate');
  await page.getByText('GPT Image 正在修改图片').waitFor();
  await choose('en');
  await expectText('#progress', 'Editing with GPT Image');
  gate.resolve();
  await page.waitForSelector('#after');
  await choose('zh-CN');
  await expectText('#maskTitle', '调整边缘');
  await expectText('#keepEdge', '保留生成效果');
  const feather = await page.inputValue('#feather');
  await page.click('#tourButton');
  await expectText('#tourTitle', '对比效果');
  await page.click('#tourNext');
  await expectText('#tourTitle', '柔化接缝');
  await page.click('#tourNext');
  await expectText('#tourTitle', '消除重影');
  await page.click('#tourSkip');
  assert.equal(await page.inputValue('#feather'), feather);
  await page.click('#apply');
  await page.click('#layersMode');
  await expectText('.layer strong', 'Brush');
  await page.click('#tourButton');
  await page.click('#tourNext');
  await expectText('#tourTitle', '调整图层');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.layer').count(), 1);
  await page.fill('#layerName', 'Hidden');
  await page.locator('#layerName').blur();
  await choose('en');
  await expectText('.layer strong', 'Hidden');
  await choose('zh-CN');
  await expectText('.layer strong', 'Hidden');
  assert.equal(await page.getAttribute('.visibility', 'title'), '隐藏Hidden');
  await page.click('#editMode');
  await page.selectOption('#provider', 'google');
  await page.waitForSelector('#account.bad');
  assert.match(await page.textContent('#error'), /请安装 Antigravity CLI/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: '.build/zh-small.png', fullPage: true });
  for (const lang of ['zh-CN', 'en']) {
    await choose(lang);
    for (const width of [320, 390, 610, 768, 960]) {
      await page.setViewportSize({ width, height: 844 });
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        lang + ' overflow at ' + width,
      );
    }
  }
  assert.match(await page.textContent('#error'), /Install Antigravity CLI/);
  assert.equal(checks, 2);
  assert.equal(edits, 1);
  assert.deepEqual(errors, []);
  console.log(
    'English and Chinese UI, quick tour, language switching, layer names and errors passed.',
  );
} finally {
  gate.resolve();
  await browser.close();
  app.close();
}
