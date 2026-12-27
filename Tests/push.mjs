import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium, webkit } from '../.build/node_modules/playwright/index.mjs';

const origin = 'https://host.example.ts.net:8447';
const publicKey = createECDH('prime256v1').generateKeys().toString('base64url');
const subscription = {
  endpoint: 'https://web.push.apple.com/Qexample',
  keys: {
    p256dh: createECDH('prime256v1').generateKeys().toString('base64url'),
    auth: randomBytes(16).toString('base64url'),
  },
};
const errors = [],
  actions = [];
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch(
  engine === webkit
    ? {}
    : {
        args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'],
      },
);

async function editor(standalone, hash = '') {
  const context = await browser.newContext({
    locale: 'zh-CN',
    viewport: { width: 820, height: 1180 },
    hasTouch: true,
    serviceWorkers: 'block',
    userAgent:
      'Mozilla/5.0 (iPad; CPU OS 18_4 like Mac OS X) AppleWebKit/605.1.15 Version/18.4 Mobile/15E148 Safari/604.1',
  });
  context.setDefaultTimeout(5000);
  context.on('weberror', (e) => errors.push(e.error()));
  await context.addCookies([{ url: origin, name: 'inpaint_tour_seen', value: '1' }]);

  // Fulfill the entire HTTPS site in process. No push provider, DNS or login is needed.
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (url.origin === origin) {
      if (path === '/ready') return route.fulfill({ body: 'Connected' });
      if (path === '/jobs' && request.method() === 'GET') return route.fulfill({ json: [] });
      if (path === '/push/key') return route.fulfill({ json: { publicKey } });
      if (path === '/push/subscription' || path === '/push/test') {
        actions.push([
          request.method(),
          path,
          request.postDataJSON(),
          request.headers()['x-inpaint'],
        ]);
        return route.fulfill({ status: 204 });
      }
      if (path === '/' || /^\/[\w.-]+\.(js|css|png|webmanifest)$/.test(path)) {
        const file = path === '/' ? '/index.html' : path;
        const types = {
          html: 'text/html',
          js: 'text/javascript',
          css: 'text/css',
          png: 'image/png',
          webmanifest: 'application/manifest+json',
        };
        return route.fulfill({
          contentType: types[file.split('.').pop()],
          body: await readFile(new URL('../web' + file, import.meta.url)),
        });
      }
    }
    errors.push('Unexpected request ' + url.href);
    await route.abort();
  });

  await context.addInitScript(
    ({ standalone, subscription }) => {
      Object.defineProperty(navigator, 'standalone', { value: standalone });
      const media = window.matchMedia.bind(window);
      window.matchMedia = (query) =>
        query.includes('display-mode: standalone') ? { matches: standalone } : media(query);
      const calls = (window.pushCalls = { prompts: [], subscriptions: [], unsubscribed: 0 });
      window.Notification = class {
        static permission = 'default';
        static async requestPermission() {
          calls.prompts.push(navigator.userActivation.isActive);
          return (this.permission = 'granted');
        }
        constructor() {
          throw Error('A system notification must not be created by the test page.');
        }
      };
      let current = null;
      window.PushManager = class {
        async getSubscription() {
          return current;
        }
        async subscribe({ applicationServerKey, userVisibleOnly }) {
          calls.subscriptions.push({
            active: navigator.userActivation.isActive,
            key: [...new Uint8Array(applicationServerKey)],
            userVisibleOnly,
          });
          if (calls.deny) {
            Notification.permission = 'denied';
            throw new DOMException('Denied', 'NotAllowedError');
          }
          Notification.permission = 'granted';
          current = {
            endpoint: subscription.endpoint,
            options: { applicationServerKey },
            toJSON: () => subscription,
            async unsubscribe() {
              calls.unsubscribed++;
              current = null;
              return true;
            },
          };
          return current;
        }
      };
      const registration = { pushManager: new PushManager() };
      const worker = Object.assign(new EventTarget(), {
        ready: Promise.resolve(registration),
        async register(path) {
          calls.script = new URL(path, location.href).pathname;
          return registration;
        },
      });
      Object.defineProperty(navigator, 'serviceWorker', { value: worker });
    },
    { standalone, subscription },
  );

  const page = await context.newPage();
  await page.goto(origin + '/' + hash);
  await page.waitForSelector('#account.good');
  return page;
}

try {
  const safari = await editor(false);
  await safari.click('#jobsButton');
  await safari.locator('#notifyHelp').filter({ hasText: '主屏幕' }).waitFor();
  assert(await safari.isDisabled('#taskNotify'));
  assert.deepEqual(await safari.evaluate(() => pushCalls.prompts), []);
  await safari.context().close();

  const app = await editor(true);
  await app.click('#jobsButton');
  await app.waitForSelector('#taskNotify:enabled');
  assert.equal(await app.isChecked('#taskNotify'), false);
  assert.deepEqual(await app.evaluate(() => pushCalls.prompts), []);
  assert.deepEqual(await app.evaluate(() => pushCalls.subscriptions), []);
  assert.deepEqual(actions, []);

  await app.click('#taskNotify');
  await app.waitForSelector('#testPush:enabled');
  assert(await app.isChecked('#taskNotify'));
  const calls = await app.evaluate(() => pushCalls);
  assert.equal(calls.script, '/sw.js');
  assert(calls.prompts.every(Boolean));
  assert.deepEqual(calls.subscriptions, [
    {
      active: true,
      key: [...Buffer.from(publicKey, 'base64url')],
      userVisibleOnly: true,
    },
  ]);
  assert.deepEqual(actions, [
    ['POST', '/push/subscription', { subscription, language: 'zh-CN' }, '1'],
  ]);

  const tested = app.waitForResponse(origin + '/push/test');
  await app.click('#testPush');
  await tested;
  await app.click('#closeJobs');
  const updated = app.waitForResponse(origin + '/push/subscription');
  await app.locator('header .language').selectOption('en');
  await updated;
  await app.click('#jobsButton');
  assert.equal(await app.textContent('#notifyLabel'), 'Push task alerts to this device');
  assert.equal(await app.evaluate(() => pushCalls.subscriptions.length), 1);
  const removed = app.waitForResponse((r) => r.request().method() === 'DELETE');
  await app.click('#taskNotify:enabled');
  await removed;
  await app.waitForFunction(() => pushCalls.unsubscribed === 1);
  await app.waitForSelector('#taskNotify:enabled:not(:checked)');
  assert.deepEqual(actions.slice(1), [
    ['POST', '/push/test', { endpoint: subscription.endpoint }, '1'],
    ['POST', '/push/subscription', { subscription, language: 'en' }, '1'],
    ['DELETE', '/push/subscription', { endpoint: subscription.endpoint }, '1'],
  ]);

  await app.click('#closeJobs');
  await app.fill('#prompt', '保留尚未提交的修改');
  await app.evaluate(() =>
    navigator.serviceWorker.dispatchEvent(
      new MessageEvent('message', { data: { type: 'open-tasks' } }),
    ),
  );
  await app.waitForSelector('#jobsDialog[open]');
  assert.equal(await app.inputValue('#prompt'), '保留尚未提交的修改');
  await app.context().close();

  const cold = await editor(true, '#tasks');
  await cold.waitForSelector('#jobsDialog[open]');
  assert(await cold.isHidden('#tour'));
  assert.deepEqual(await cold.evaluate(() => pushCalls.prompts), []);
  await cold.evaluate(() => (pushCalls.deny = true));
  await cold.click('#taskNotify:enabled');
  await cold.locator('#notifyHelp').filter({ hasText: '系统设置' }).waitFor();
  assert(await cold.isDisabled('#taskNotify'));
  assert(!(await cold.isChecked('#taskNotify')));
  assert(await cold.isHidden('#testPush'));
  assert.equal(actions.length, 4);
  assert.deepEqual(errors, []);
  console.log(
    'iPad install guidance, push opt-in, test, unsubscribe and notification navigation passed.',
  );
} finally {
  await browser.close();
}
