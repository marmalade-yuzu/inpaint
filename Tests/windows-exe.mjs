// Run the standalone download away from the checkout with no Node on PATH.
// Its self-test starts the same server, fetches editor assets, then exits.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const dir = await mkdtemp(join(tmpdir(), 'Inpaint 单文件 '));
try {
  const exe = join(dir, 'Inpaint.exe');
  await copyFile('.build/dist/Inpaint.exe', exe);
  const env = { ...process.env, TEMP: dir, TMP: dir, INPAINT_NO_BROWSER: '1' };
  for (const key of Object.keys(env)) if (key.toLowerCase() === 'path') delete env[key];
  env.PATH = join(env.SystemRoot, 'System32');
  const result = spawnSync(exe, ['--self-test'], {
    cwd: dir,
    env,
    encoding: 'utf8',
    timeout: 45000,
  });
  assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);
  const leftovers = (await readdir(dir)).filter((name) => name.startsWith('Inpaint-'));
  assert.deepEqual(leftovers, []);
  console.log('Standalone EXE started the editor without Node on PATH and cleaned up.');
} finally {
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
}
