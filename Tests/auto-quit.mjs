import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from '../.build/node_modules/playwright/index.mjs';
import { start } from '../server.mjs';

const browser = await chromium.launch();
const grace = 700;
const app = await start({ check: async () => true }, { autoQuitMs: grace });
const context = await browser.newContext();
context.setDefaultTimeout(5000);
const errors = [];
context.on('weberror', (error) => errors.push(error.error()));
const session = (page) =>
  page.waitForResponse((r) => r.url().endsWith('/session') && r.status() === 200);
try {
  const first = await context.newPage();
  const connected = session(first);
  await first.goto(app.url);
  await connected;
  await first.waitForSelector('#account.good');
  const reload = session(first);
  await first.reload();
  await reload;
  await delay(grace * 1.5);
  assert(!app.signal.aborted, 'refresh closed the editor');
  const second = await context.newPage();
  const takeover = session(second);
  await second.goto(app.url);
  await second.waitForSelector('#account.good');
  await first.close();
  await takeover;
  const other = await context.newPage();
  await other.bringToFront();
  await delay(grace * 1.5);
  assert(!app.signal.aborted, 'background editor must stay alive');
  await second.close();
  await delay(100);
  assert(!app.signal.aborted, 'the grace period should allow a quick reopen');
  const reopen = session(other);
  await other.goto(app.url);
  await reopen;
  await delay(grace * 1.5);
  assert(!app.signal.aborted, 'reopen failed');
  const closed = once(app.signal, 'abort', { signal: AbortSignal.timeout(4500) });
  await other.close();
  await closed;
  await assert.rejects(fetch(app.url));
  assert.deepEqual(errors, []);
  console.log('Reload, second tab, background tab, quick reopen and last-tab shutdown passed.');
} finally {
  app.close();
  await browser.close();
}
