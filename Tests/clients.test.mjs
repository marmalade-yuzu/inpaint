import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientEnv, windowsCommand } from '../clients.mjs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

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
    const proc = spawn(process.execPath, ['server.mjs', '--launcher'], {
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { ...process.env, HOME: process.cwd() },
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
