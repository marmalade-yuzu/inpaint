import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { start } from '../server.mjs';

function request(app, path = '/session') {
  const url = new URL(app.url);
  return fetch(url.origin + path, { headers: { authorization: 'Bearer ' + url.hash.slice(1) } });
}

test('ordinary servers stay running and unauthorized requests cannot arm automatic shutdown', async (t) => {
  const persistent = await start();
  const app = await start(undefined, { autoQuitMs: 60 });
  t.after(persistent.close);
  t.after(app.close);
  assert.equal((await request(persistent)).status, 204);
  assert.equal((await fetch(new URL('/session', app.url))).status, 403);
  await delay(150);
  assert(!app.signal.aborted);
  assert(!persistent.signal.aborted);
});

test(
  'last browser disconnect stops the server and cancels any pending sign-in check',
  { timeout: 5000 },
  async (t) => {
    const started = Promise.withResolvers();
    const app = await start(
      {
        async check(signal) {
          started.resolve(signal);
          await once(signal, 'abort');
        },
      },
      { autoQuitMs: 120 },
    );
    t.after(app.close);
    const first = await request(app);
    const second = await request(app);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    await first.body.cancel();
    await delay(250);
    assert(!app.signal.aborted);
    const checking = request(app, '/ready').catch(() => null);
    const checkSignal = await started.promise;
    const closed = once(app.signal, 'abort');
    await second.body.cancel();
    await closed;
    assert(checkSignal.aborted);
    await checking;
    await assert.rejects(fetch(app.url));
    app.close();
  },
);
