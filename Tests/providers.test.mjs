import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp, mkdir, rm, writeFile, symlink, readFile, access } from 'node:fs/promises';
import { start } from '../server.mjs';
import { googlePrompt, readGenerated, probe } from '../antigravity.mjs';
import { pngHeader, withImages } from '../images.mjs';

test('provider checks and requests are separate, with no fallback on failure', async (t) => {
  const seen = [];
  const fake = (name) => ({
    async check() {
      seen.push('check ' + name);
    },
    async edit() {
      seen.push('edit ' + name);
      if (name === 'google') throw Error('unavailable');
      return pngHeader;
    },
  });
  const app = await start(fake('openai'), {}, fake('google'), fake('grok'));
  t.after(app.close);
  const url = new URL(app.url);
  const headers = {
    authorization: 'Bearer ' + url.hash.slice(1),
    'content-type': 'application/json',
  };
  const photo = Buffer.concat([pngHeader, Buffer.alloc(16)]).toString('base64');
  const send = async (provider) =>
    (
      await fetch(url.origin + '/edit', {
        method: 'POST',
        headers,
        body: JSON.stringify({ provider, photo, mask: photo, prompt: 'hello' }),
      })
    ).status;
  const ready = async (query) => (await fetch(url.origin + '/ready' + query, { headers })).status;
  assert.equal(await ready('?provider=google'), 200);
  assert.equal(await ready(''), 200);
  assert.equal(await ready('?provider=other'), 400);
  assert.equal(await ready('?provider=grok'), 200);
  assert.equal(await send('grok'), 200);
  assert.equal(await send('google'), 500);
  assert.equal(await send('other'), 400);
  assert.equal(await send(), 200);
  assert.deepEqual(seen, [
    'check google',
    'check openai',
    'check grok',
    'edit grok',
    'edit google',
    'edit openai',
  ]);
});

test('Antigravity checks advertised commands only and keeps sandboxing mandatory', async () => {
  const helper = { file: 'agy', args: [], env: {} };
  const flags =
    '-p --mode --sandbox --output-format --settings --disable-slash-commands --print-timeout';
  const calls = [];
  function inspect(help, stdout) {
    calls.length = 0;
    return probe(helper, async (_file, args) => {
      calls.push(args);
      return args[0] === '--help' ? { stdout: '', stderr: help } : { stdout };
    });
  }
  const old = flags + '\r\n  models   List available models';
  const current = old + '\n  --no-server  Local server\n  usage   Show usage';
  assert.deepEqual(await inspect(old, 'name-1.2\tModel 1\r\n'), {
    noServer: false,
    modelsOnly: true,
  });
  assert.deepEqual(calls, [['--help'], ['models']]);
  await assert.rejects(inspect(old, 'Please sign in'), /Could not verify/);
  await assert.rejects(inspect(old.replace('--sandbox', ''), 'name\tmodel'), /Could not verify/);
  assert.deepEqual(calls, [['--help']]);
  const ok = JSON.stringify({ status: 'SUCCESS', command: { name: 'usage' } });
  assert.deepEqual(await inspect(current, ok), { noServer: true, modelsOnly: false });
  await assert.rejects(inspect(current, '{"status":"ERROR"}'), /Could not verify/);
  assert.deepEqual(calls, [['--help'], ['usage', '--json']]);
});

test('Antigravity receives a temporary crop, mask and ordered references', async () => {
  let temp;
  const refs = [{ image: Buffer.from('r'), number: 2, role: 'body' }];
  await assert.rejects(
    withImages(
      { photo: Buffer.from('p'), mask: Buffer.from('m'), references: refs },
      async (dir, paths) => {
        temp = dir;
        assert.deepEqual(await Promise.all(paths.map((path) => readFile(path, 'utf8'))), [
          'p',
          'm',
          'r',
        ]);
        const text = googlePrompt(paths, refs, 'Keep the outfit');
        assert.match(text, /Image 1: .*photo.png\nImage 2: .*mask.png\nImage 3: .*reference-2.png/);
        assert.match(text, /Reference 2.*proportions/);
        assert.match(text, /Keep the outfit/);
        throw Error('cancelled');
      },
    ),
    /cancelled/,
  );
  await assert.rejects(access(temp));
});

test('Antigravity reads PNG or JPEG output only from the matching conversation', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'inpaint-artifacts-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const child = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeef';
  const dir = join(root, id);
  await mkdir(dir);
  await mkdir(join(root, child));
  const out = join(dir, 'image_123.jpg');
  const jpeg = Buffer.from([255, 216, 255, 224]);
  await writeFile(out, jpeg);
  const alternative = join(root, child, 'patch.png');
  await writeFile(alternative, pngHeader);
  const read = (response, withChild = false, status = 'SUCCESS') =>
    readGenerated(
      [
        { event: 'init', conversation_id: id },
        {
          event: 'step_update',
          step_update: {
            conversation_id: id,
            subagent_info: {
              subagents: withChild
                ? [{ type_name: 'image-generator', conversation_id: child }]
                : [],
            },
          },
        },
        { event: 'result', result: { status, conversation_id: id, response } },
      ]
        .map((e) => JSON.stringify(e))
        .join('\n'),
      root,
    );
  assert.deepEqual(await read('\n' + out + '\n'), jpeg);
  await assert.rejects(read(out, false, 'ERROR'));
  await assert.rejects(read(alternative));
  assert.deepEqual(await read(alternative, true), pngHeader);
  const link = join(dir, 'link.png');
  if (process.platform === 'win32') assert.deepEqual(await read(out.replaceAll('\\', '/')), jpeg);
  try {
    await symlink(alternative, link);
    await assert.rejects(read(link));
  } catch (e) {
    if (process.platform !== 'win32' || e.code !== 'EPERM') throw e;
    t.diagnostic('Symlink test requires Windows Developer Mode or symlink privileges.');
  }
  await assert.rejects(read(dir + '/../' + child + '/patch.png'));
});
