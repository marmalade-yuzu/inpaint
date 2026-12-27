// Exercise the shipped .cmd launcher from a folder containing spaces. Use
// a private dummy profile and npm-style Codex fixture, never a real login.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { providerPaths } from '../provider-paths.mjs';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { resolve, join } from 'node:path';
import { mkdir, writeFile, copyFile, unlink, mkdtemp } from 'node:fs/promises';

const cwd = resolve('.build/portable check/Inpaint');
const profile = await mkdtemp(resolve('.build/Windows User-'));
const npm = join(profile, 'AppData', 'Roaming', 'npm');
const bin = join(npm, 'node_modules', '@openai', 'codex', 'bin');
await mkdir(bin, { recursive: true });
await writeFile(
  join(bin, 'codex.js'),
  `
const fs = require('node:fs');
const path = require('node:path');
const reply = obj => console.log(JSON.stringify(obj));
require('node:readline').createInterface({input:process.stdin}).on('line', line => {
  const {id,params} = JSON.parse(line);
  if(id===1) reply({id,result:{}});
  if(id===2) reply({id,result:{account:{type:'chatgpt'}}});
  if(id===3) reply({id,result:{thread:{id:'test-thread'}}});
  if(id===4) {
    const dir=path.join(require('node:os').homedir(),'.codex','generated_images');
    fs.mkdirSync(dir,{recursive:true});
    const savedPath=path.join(dir,'result.png');
    fs.copyFileSync(params.input[1].path,savedPath);
    reply({id,result:{turn:{id:'test-turn'}}});
    reply({method:'item/completed',params:{threadId:'test-thread',turnId:'test-turn',item:{type:'imageGeneration',savedPath}}});
  }
});
`,
);
const env = {
  ...process.env,
  INPAINT_NO_BROWSER: '1',
  USERPROFILE: profile,
  APPDATA: join(profile, 'AppData', 'Roaming'),
  LOCALAPPDATA: join(profile, 'AppData', 'Local'),
};
for (const key of Object.keys(env)) if (key.toLowerCase() === 'path') delete env[key];
env.PATH = join(process.env.SystemRoot, 'System32');
// Use real .exe files off PATH so this test exercises Windows child processes.
const codexBin = join(env.LOCALAPPDATA, 'OpenAI', 'Codex', 'bin', '8e8bf206e63ac436');
const agyBin = join(profile, '.gemini', 'bin');
await mkdir(codexBin, { recursive: true });
await mkdir(agyBin, { recursive: true });
const helper = join(codexBin, 'codex.exe');
const compiler = join(
  process.env.SystemRoot,
  'Microsoft.NET',
  'Framework64',
  'v4.0.30319',
  'csc.exe',
);
const build = spawnSync(
  compiler,
  [
    '/nologo',
    '/r:System.Web.Extensions.dll',
    '/out:' + helper,
    resolve('Tests', 'windows-helpers.cs'),
  ],
  { stdio: 'inherit' },
);
assert.equal(build.status, 0, build.error?.message);
await copyFile(helper, join(agyBin, 'agy.exe'));
const child = spawn(process.env.ComSpec, ['/d', '/c', 'call "Start Inpaint.cmd"'], {
  cwd,
  env,
  windowsVerbatimArguments: true,
  stdio: ['ignore', 'pipe', 'inherit'],
});
try {
  const lines = createInterface({ input: child.stdout });
  const timeout = setTimeout(() => child.kill(), 30000);
  let url;
  for await (const line of lines) {
    if (line.startsWith('http://127.0.0.1:')) {
      url = new URL(line);
      break;
    }
  }
  clearTimeout(timeout);
  assert(url, 'The launcher did not print a local URL');
  const headers = {
    authorization: 'Bearer ' + url.hash.slice(1),
    'Content-Type': 'application/json',
  };
  const get = (path) => fetch(url.origin + path, { headers, signal: AbortSignal.timeout(15000) });
  assert.match(await (await get('/')).text(), /Inpaint/);
  for (const [file, marker] of [
    ['/presets.js', 'Makeup'],
    ['/tour.js', 'startTour'],
    ['/tasks.js', 'setupTasks'],
    ['/push.js', 'setupPush'],
    ['/sw.js', 'showNotification'],
    ['/manifest.webmanifest', 'standalone'],
    ['/language.js', '新手引导'],
  ]) {
    const response = await get(file);
    assert.equal(response.status, 200);
    assert((await response.text()).includes(marker), file);
  }
  const ready = await get('/ready?provider=openai');
  assert.equal(ready.status, 200, await ready.text());
  assert.equal(ready.headers.get('X-Inpaint-Helper'), null);
  console.log('Standalone Codex still takes priority.');
  const photo =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  async function edit(provider) {
    const res = await fetch(url.origin + '/edit', {
      method: 'POST',
      headers,
      body: JSON.stringify({ provider, photo, mask: photo, prompt: 'smoke test' }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw Error('Edit failed: ' + (await res.text()));
    assert.equal(Buffer.from(await res.arrayBuffer()).toString('base64'), photo);
  }
  await edit('openai');
  const custom = join(profile, 'Custom 工具', 'codex.exe');
  await mkdir(join(profile, 'Custom 工具'));
  await copyFile(helper, custom);
  const prefs = providerPaths(join(env.LOCALAPPDATA, 'Inpaint'), async () => custom);
  await prefs.browse('codex');
  const status = await get('/ready?provider=openai');
  assert.equal(status.status, 200, await status.text());
  const settings = await (await get('/provider/openai/settings')).json();
  assert.equal(settings.detected, custom);
  await edit('openai');
  const reset = await fetch(url.origin + '/provider/openai/reset', { headers, method: 'POST' });
  assert.equal(reset.status, 200);
  assert.equal(prefs.saved('codex'), '');
  assert.equal((await (await get('/provider/openai/settings')).json()).detected, '');
  await unlink(join(bin, 'codex.js'));
  for (const provider of ['openai', 'google']) {
    const status = await get('/ready?provider=' + provider);
    assert.equal(status.status, 200, await status.text());
    assert.equal(status.headers.get('X-Inpaint-Helper'), 'desktop');
    await edit(provider);
    console.log(provider + ' desktop helper sign-in and PNG round trip passed.');
  }
  const diagnostic = spawnSync(process.env.ComSpec, ['/d', '/c', 'call "Check providers.cmd"'], {
    cwd,
    env,
    windowsVerbatimArguments: true,
    input: '\n',
    timeout: 20000,
    encoding: 'utf8',
  });
  assert.match(diagnostic.stdout, /Codex · Desktop · Connected/);
  assert.match(diagnostic.stdout, /Antigravity · Desktop · Connected/);
  const standalone = join(env.LOCALAPPDATA, 'agy', 'bin');
  await mkdir(standalone, { recursive: true });
  await copyFile(helper, join(standalone, 'agy.exe'));
  await writeFile(join(profile, 'legacy-agy.flag'), '');
  const legacy = await get('/ready?provider=google');
  assert.equal(legacy.status, 200, await legacy.text());
  assert.equal(legacy.headers.get('X-Inpaint-Helper'), null);
  assert.equal(legacy.headers.get('X-Inpaint-Check'), 'models');
  await edit('google');
  console.log('Antigravity without usage and --no-server passed.');
  const tab = await get('/session');
  assert.equal(tab.status, 200);
  const exited = once(child, 'exit', { signal: AbortSignal.timeout(15000) });
  await tab.body.cancel();
  assert.equal((await exited)[0], 0);
  console.log('The Windows script launcher quit after the editor disconnected.');
} finally {
  if (child.exitCode === null && !child.signalCode)
    spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'inherit' });
}
