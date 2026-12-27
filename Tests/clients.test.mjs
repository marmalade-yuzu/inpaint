import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientEnv, windowsCommand, windowsDesktopCommands, providerClient } from '../clients.mjs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('find native Windows binaries or npm Codex without a shell or a relative path', () => {
  const dir = 'C:\\Users\\Test User\\AppData\\Roaming\\npm';
  const codex = dir + '\\node_modules\\@openai\\codex\\bin\\codex.js';
  const agy = 'C:\\Tools\\agy.exe';
  const dirs = '.;relative;' + dir + ';C:\\Tools';
  const exists = (p) => [codex, agy, dir + '\\codex.cmd'].includes(p);
  assert.deepEqual(windowsCommand('codex', dirs, exists), [process.execPath, codex]);
  assert.deepEqual(windowsCommand('agy', dirs, exists), [agy]);
  assert.deepEqual(
    windowsCommand('codex', dirs, () => true),
    [dir + '\\codex.exe'],
  );
  assert.deepEqual(
    windowsCommand('codex', dirs, () => false),
    [],
  );
  const env = clientEnv();
  assert(!env.OPENAI_API_KEY && !env.GEMINI_API_KEY);
  if (process.platform === 'win32') assert(env.USERPROFILE && env.SystemRoot && env.LOCALAPPDATA);
});

test(
  'macOS launcher receives only its URL, then stdin close stops the server',
  { timeout: 15000 },
  async (t) => {
    const home = await mkdtemp(join(tmpdir(), 'inpaint-launcher-'));
    t.after(() => rm(home, { recursive: true, force: true, maxRetries: 3 }));
    const proc = spawn(process.execPath, ['server.mjs', '--launcher'], {
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { ...process.env, HOME: home, XDG_CONFIG_HOME: home, LOCALAPPDATA: home },
    });
    t.after(() => {
      if (proc.exitCode === null) proc.kill();
    });
    const lines = createInterface({ input: proc.stdout });
    const [url] = await once(lines, 'line');
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/#\w+$/);
    const page = await fetch(url);
    assert.equal(page.status, 200);
    await page.text();
    const exit = once(proc, 'exit');
    proc.stdin.end();
    assert.equal((await exit)[0], 0);
  },
);

test('desktop discovery checks user-local helpers and prefers the latest Codex runtime', () => {
  const home = 'C:\\Users\\Test User';
  const env = { USERPROFILE: home, LOCALAPPDATA: home + '\\AppData\\Local' };
  const root = env.LOCALAPPDATA + '\\OpenAI\\Codex\\bin';
  const old = root + '\\older\\codex.exe';
  const current = root + '\\newer\\codex.exe';
  const agy = home + '\\.gemini\\bin\\agy.exe';
  const fs = {
    readdirSync(path) {
      assert.equal(path, root);
      return ['older', 'newer', 'missing', 'link'].map((name) => ({
        name,
        isSymbolicLink: () => name === 'link',
        isDirectory: () => true,
      }));
    },
    statSync(path) {
      if (path.includes('missing')) throw Error('access denied');
      return {
        isFile: () => [old, current, agy].includes(path) || path.includes('link'),
        mtimeMs: path === old ? 1 : 2,
      };
    },
  };
  assert.deepEqual(windowsDesktopCommands('codex', env, fs), [current, old]);
  assert.deepEqual(windowsDesktopCommands('agy', env, fs), [agy]);
  assert.deepEqual(windowsDesktopCommands('codex', { LOCALAPPDATA: '.' }, fs), []);
});

test('only sign-in probes fall back and reconnect discovers a new helper', async () => {
  const attempts = [];
  let working = 'desktop';
  const candidates = [{ file: 'standalone' }, { file: 'desktop', desktop: true }];
  const client = providerClient(
    'codex',
    async ({ file }) => {
      attempts.push(file);
      if (file !== working) throw Error('not ready');
    },
    () => candidates,
  );
  assert.deepEqual(await client.check(), { desktop: true, modelsOnly: false });
  assert.equal((await client.forEdit()).file, 'desktop');
  assert.deepEqual(attempts, ['standalone', 'desktop']);
  working = 'standalone';
  assert.deepEqual(await client.check(), { desktop: false, modelsOnly: false });
  assert.equal((await client.forEdit()).file, 'standalone');
  assert.deepEqual(attempts, ['standalone', 'desktop', 'standalone']);
  working = null;
  await assert.rejects(client.check(), /not ready/);
  await assert.rejects(client.forEdit(), /not ready/);
  await assert.rejects(
    providerClient(
      'agy',
      async () => {},
      () => [],
    ).check(),
    /Open Antigravity/,
  );
});
