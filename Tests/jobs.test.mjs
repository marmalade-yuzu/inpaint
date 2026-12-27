import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { start } from '../server.mjs';

const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const pixels = Buffer.from(png, 'base64');
const input = {
  filename: '测试.png',
  provider: 'openai',
  prompt: 'Edit',
  box: { x: 0, y: 0, w: 1, h: 1 },
  whole: true,
  strokes: [],
  references: [],
  photo: png,
  mask: png,
  notify: true,
  language: 'zh-CN',
};

function upload(changes = {}) {
  const form = new FormData();
  form.set('edit', JSON.stringify({ ...input, ...changes }));
  form.set('base', new Blob([pixels], { type: 'image/png' }), 'base.png');
  return form;
}

// Use the same private library on each restart, but a fresh launcher token.
async function library(t, config = {}) {
  const jobsDir = await mkdtemp(join(tmpdir(), 'inpaint-jobs-'));
  const calls = [],
    notifications = [];
  let server;
  t.after(async () => {
    server?.close();
    await rm(jobsDir, { recursive: true, force: true, maxRetries: 3 });
  });
  async function restart() {
    server?.close();
    server = await start(
      {
        edit({ prompt, signal, onProgress }) {
          const gate = Promise.withResolvers();
          signal.addEventListener('abort', () => gate.reject(signal.reason), { once: true });
          calls.push({ ...gate, prompt, signal });
          onProgress('Editing with GPT Image');
          return gate.promise;
        },
      },
      {
        ...config,
        jobsDir,
        providerPaths: { reset() {} },
        notify: (...args) => notifications.push(args),
      },
    );
    return server;
  }
  await restart();
  function send(path, method = 'GET', body) {
    const url = new URL(server.url);
    const headers = { authorization: 'Bearer ' + url.hash.slice(1) };
    return fetch(url.origin + path, { method, headers, body });
  }
  async function submit(changes) {
    const response = await send('/jobs', 'POST', upload(changes));
    assert.equal(response.status, 202);
    const { id } = await response.json();
    assert(id);
    return '/jobs/' + id;
  }
  const get = async (path) => (await send(path)).json();
  const wait = (path, status) =>
    t.waitFor(async () => assert.equal((await get(path)).status, status), { interval: 10 });
  return { jobsDir, calls, notifications, server, restart, send, get, submit, wait };
}

test('task uploads are authenticated and validated before consuming provider quota', async (t) => {
  const { server, send, get, calls } = await library(t);
  const url = new URL(server.url);
  for (const method of ['GET', 'POST'])
    assert.equal((await fetch(url.origin + '/jobs', { method })).status, 403);
  const foreign = await fetch(url.origin + '/jobs', {
    headers: { authorization: 'Bearer ' + url.hash.slice(1), origin: 'https://example.com' },
  });
  assert.equal(foreign.status, 403);
  const missingBase = upload();
  missingBase.delete('base');
  for (const body of [
    missingBase,
    upload({ provider: 'unknown' }),
    upload({ prompt: '' }),
    upload({ mask: 'bad' }),
    upload({ references: [null] }),
    upload({ strokes: [{ erase: false, points: [[0, 1, -3]] }] }),
    upload({ box: { x: 1, y: 0, w: 1, h: 1 } }),
  ])
    assert.equal((await send('/jobs', 'POST', body)).status, 400);
  assert.deepEqual(await get('/jobs'), []);
  assert.equal(calls.length, 0);
});

test('tasks run serially, cancel explicitly and notify only on requested success or failure', async (t) => {
  const { submit, get, send, wait, calls, notifications } = await library(t);
  const first = await submit();
  await t.waitFor(() => assert.equal(calls.length, 1));
  const skipped = await submit({ prompt: 'Skip' });
  const stopped = await submit({ prompt: 'Stop' });
  const failed = await submit({ prompt: 'Fail', language: 'en' });
  const quiet = await submit({ prompt: 'Quiet', notify: false });
  assert.equal((await get(first)).progress, 'Editing with GPT Image');
  assert.equal((await get(stopped)).status, 'queued');
  assert.equal(calls.length, 1);
  assert.equal((await send(first, 'DELETE')).status, 409);
  assert.equal((await send(first + '/result')).status, 404);
  assert.equal((await send('/provider/openai/reset', 'POST')).status, 409);
  await send(skipped + '/cancel', 'POST');
  assert.equal((await get(skipped)).status, 'cancelled');
  calls[0].resolve(pixels);
  await t.waitFor(() => assert.equal(calls[1]?.prompt, 'Stop'));
  assert.equal((await get(first)).status, 'completed');
  await send(stopped + '/cancel', 'POST');
  assert(calls[1].signal.aborted);
  await t.waitFor(() => assert.equal(calls[2]?.prompt, 'Fail'));
  calls[2].reject(Error('Provider unavailable'));
  await t.waitFor(() => assert.equal(calls[3]?.prompt, 'Quiet'));
  calls[3].resolve(pixels);
  await wait(quiet, 'completed');
  assert.equal((await get(stopped)).status, 'cancelled');
  assert.equal((await get(failed)).status, 'failed');
  assert.equal((await get(failed)).error, 'Provider unavailable');
  assert.equal((await send(failed + '/result')).status, 404);
  assert.deepEqual(notifications, [
    ['completed', 'zh-CN'],
    ['failed', 'en'],
  ]);
});

test(
  'last-tab shutdown waits for the task, then the result survives restart until deletion',
  { timeout: 6000 },
  async (t) => {
    const { server, jobsDir, restart, submit, send, get, calls, notifications } = await library(t, {
      autoQuitMs: 80,
    });
    const tab = await send('/session');
    const path = await submit();
    await tab.body.cancel();
    await t.waitFor(() => assert.equal(calls.length, 1));
    await delay(200);
    assert(!server.signal.aborted);
    assert(!calls[0].signal.aborted);
    const closed = once(server.signal, 'abort');
    calls[0].resolve(pixels);
    await closed;
    await restart();
    const [job] = await get('/jobs');
    assert.equal(job.status, 'completed');
    assert.equal(job.filename, input.filename);
    assert.equal(job.seen, 0);
    assert.equal('/jobs/' + job.id, path);
    assert.deepEqual(await get(path + '/input'), input);
    for (const asset of ['base', 'result']) {
      const response = await send(path + '/' + asset);
      assert.equal(response.headers.get('content-type'), 'image/png');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), pixels);
    }
    assert.equal((await send(path + '/seen', 'POST')).status, 204);
    assert.equal((await get(path)).seen, 1);
    assert.equal(calls.length, 1);
    assert.deepEqual(notifications, [['completed', 'zh-CN']]);
    assert.equal((await send(path, 'DELETE')).status, 204);
    assert.equal((await send(path + '/result')).status, 404);
    await assert.rejects(access(join(jobsDir, job.id)), { code: 'ENOENT' });
    assert.deepEqual(await get('/jobs'), []);
  },
);

test('quitting the server interrupts work without replaying a paid request', async (t) => {
  const { restart, submit, get, calls, notifications } = await library(t);
  const running = await submit();
  const waiting = await submit();
  await t.waitFor(() => assert.equal(calls.length, 1));
  await restart();
  assert(calls[0].signal.aborted);
  for (const path of [running, waiting]) {
    const job = await get(path);
    assert.equal(job.status, 'failed');
    assert.match(job.error, /stopped/);
    assert.equal((await get(path + '/input')).prompt, input.prompt);
  }
  assert.equal(calls.length, 1);
  assert.deepEqual(notifications, []);
});

test('expired tasks and their images are removed on startup', async (t) => {
  const { jobsDir, restart, submit, calls, wait, get } = await library(t);
  const path = await submit();
  await t.waitFor(() => assert.equal(calls.length, 1));
  calls[0].resolve(pixels);
  await wait(path, 'completed');
  const { id } = await get(path);
  const now = Date.now;
  t.mock.method(Date, 'now', () => now() + 8 * 86400000);
  assert.deepEqual(await get('/jobs'), [], 'expired tasks are hidden even before restarting');
  await restart();
  assert.deepEqual(await get('/jobs'), []);
  await assert.rejects(access(join(jobsDir, id)), { code: 'ENOENT' });
});

async function sendRemote(url, headers, path, method = 'GET', form) {
  let data;
  if (form) {
    const body = new Response(form);
    data = Buffer.from(await body.arrayBuffer());
    headers['content-type'] = body.headers.get('content-type');
    headers['content-length'] = data.length;
  }
  const req = request(new URL(path, url), { headers, method });
  req.end(data);
  const [res] = await once(req, 'response');
  const chunks = [];
  for await (const chunk of res) chunks.push(chunk);
  return { status: res.statusCode, text: Buffer.concat(chunks).toString() };
}

test('the signed-in remote editor cannot access local jobs or request host notifications', async (t) => {
  const config = { tailHost: 'host.example.ts.net:8447', login: 'owner@example.com' };
  const { server, submit, send, calls, notifications } = await library(t, config);
  // Simulate the Tailscale Serve headers on loopback with an explicit Host.
  const remote = (path, method, form) =>
    sendRemote(
      server.url,
      {
        host: config.tailHost,
        'tailscale-user-login': config.login,
        'x-forwarded-proto': 'https',
        'x-inpaint': '1',
      },
      path,
      method,
      form,
    );
  const path = await submit({ notify: false });
  await t.waitFor(() => assert.equal(calls.length, 1));
  assert.deepEqual(JSON.parse((await remote('/jobs')).text), []);
  for (const suffix of ['', '/input', '/base', '/result'])
    assert.equal((await remote(path + suffix)).status, 404);
  assert.equal((await remote(path + '/cancel', 'POST')).status, 404);
  assert.equal((await remote(path, 'DELETE')).status, 404);
  calls[0].resolve(pixels);
  const created = await remote('/jobs', 'POST', upload());
  assert.equal(created.status, 202);
  const other = '/jobs/' + JSON.parse(created.text).id;
  assert.equal((await send(other)).status, 404);
  await t.waitFor(() => assert.equal(calls.length, 2));
  calls[1].resolve(pixels);
  await t.waitFor(async () =>
    assert.equal(JSON.parse((await remote(other)).text).status, 'completed'),
  );
  assert.deepEqual(notifications, []);
});

test('a paired browser recovers only its own tasks after pairing again', async (t) => {
  const { server, send, calls } = await library(t, {
    lanName: 'host.local',
    tailHost: 'host.example.ts.net:8447',
    login: 'owner@example.com',
  });
  const host = 'host.local:' + new URL(server.url).port;
  const lan = (library, session) => ({
    host,
    'x-inpaint-library': library,
    authorization: 'Bearer ' + session,
  });
  async function pair() {
    const { code } = await (await send('/devices', 'POST')).json();
    const response = await sendRemote(
      server.url,
      { host, 'x-inpaint-code': code },
      '/pair',
      'POST',
    );
    assert.equal(response.status, 200);
    return response.text;
  }
  const first = lan('first browser', await pair());
  const saved = await sendRemote(server.url, first, '/jobs', 'POST', upload());
  assert.equal(saved.status, 202);
  const path = '/jobs/' + JSON.parse(saved.text).id;
  await t.waitFor(() => assert.equal(calls.length, 1));
  calls[0].resolve(pixels);
  const second = lan('second browser', await pair());
  assert.equal((await sendRemote(server.url, second, path + '/base')).status, 404);
  assert.equal((await sendRemote(server.url, lan('first browser', ''), path)).status, 401);
  const again = lan('first browser', await pair());
  await t.waitFor(async () =>
    assert.equal((await sendRemote(server.url, again, path + '/result')).status, 200),
  );
  assert.equal((await send(path)).status, 404);
});

test('a full queue rejects additional submissions and finished history stays bounded', async (t) => {
  const { submit, send, get, calls } = await library(t);
  const queue = [];
  for (let i = 0; i < 8; i++) queue.push(await submit());
  assert.equal((await send('/jobs', 'POST', upload())).status, 429);
  await t.waitFor(() => assert.equal(calls.length, 1));
  // Keep one task running so cleanup must also work before the queue drains.
  for (let i = 1; i <= 21; i++) {
    const path = queue[i] ?? (await submit());
    await send(path + '/cancel', 'POST');
  }
  await t.waitFor(async () => assert.equal((await get('/jobs')).length, 21));
  assert.equal((await get(queue[0])).status, 'running');
  assert.equal((await send(queue[1])).status, 404);
  assert.equal(calls.length, 1);
});
