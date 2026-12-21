import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { providerPaths } from '../provider-paths.mjs';
import { start } from '../server.mjs';

test('custom helpers persist per provider, survive cancellation and fail closed if moved', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'inpaint 测试 '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, process.platform === 'win32' ? 'codex.exe' : 'codex');
  await writeFile(file, 'fixture', { mode: 0o700 });
  let choice = file;
  const prefs = providerPaths(dir, async () => choice);
  assert.equal(prefs.resolve('codex'), '');
  await assert.rejects(prefs.browse('agy'), /matching provider/);
  assert.equal(await prefs.browse('codex'), true);
  assert.equal(providerPaths(dir).resolve('codex'), file);
  assert.equal(prefs.saved('agy'), '');
  choice = '';
  assert.equal(await prefs.browse('codex'), false);
  choice = '../codex';
  await assert.rejects(prefs.browse('codex'), /matching provider/);
  await unlink(file);
  assert.equal(prefs.saved('codex'), file);
  assert.throws(() => prefs.resolve('codex'), /unavailable/);
  await prefs.reset('codex');
  assert.equal(prefs.resolve('codex'), '');
});

test('only the local launcher can see or change paths and only the native picker supplies a path', async (t) => {
  let calls = 0;
  const gate = Promise.withResolvers();
  const started = Promise.withResolvers();
  const prefs = {
    saved: () => 'local-only',
    browse: async (...args) => {
      started.resolve();
      calls++;
      assert.equal(args[0], 'codex');
      assert(args[1] instanceof AbortSignal);
      assert.equal(args.length, 2);
      return gate.promise;
    },
  };
  const app = await start(
    { check: async () => true },
    { providerPaths: prefs, tailHost: 'example.ts.net:8447', login: 'owner' },
  );
  t.after(app.close);
  const url = new URL(app.url);
  const headers = { authorization: 'Bearer ' + url.hash.slice(1) };
  const api = url.origin + '/provider/openai/';
  assert.equal((await fetch(api + 'settings')).status, 403);
  assert.equal((await fetch(api + 'browse', { headers })).status, 405);
  const tail = (path, method) =>
    new Promise((resolve, reject) => {
      request(
        url.origin + path,
        {
          method,
          headers: {
            host: 'example.ts.net:8447',
            'x-forwarded-proto': 'https',
            'tailscale-user-login': 'owner',
            'x-inpaint': '1',
          },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      )
        .on('error', reject)
        .end();
    });
  assert.equal(await tail('/ready', 'GET'), 200);
  for (const op of ['settings', 'browse', 'reset'])
    assert.equal(await tail('/provider/openai/' + op, op === 'settings' ? 'GET' : 'POST'), 403);
  assert.equal(calls, 0);
  assert.equal((await (await fetch(api + 'settings', { headers })).json()).manual, 'local-only');
  const pending = fetch(api + 'browse', { headers, method: 'POST', body: '{"path":"arbitrary"}' });
  await started.promise;
  assert.equal((await fetch(api + 'reset', { headers, method: 'POST' })).status, 409);
  assert.equal((await fetch(url.origin + '/ready', { headers })).status, 409);
  gate.resolve(false);
  assert.equal((await pending).status, 204);
  assert.equal(calls, 1);
});
