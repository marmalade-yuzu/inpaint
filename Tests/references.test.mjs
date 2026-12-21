import test from 'node:test';
import assert from 'node:assert/strict';
import { editInputs } from '../codex.mjs';
import { googlePrompt } from '../antigravity.mjs';
import { presets } from '../web/presets.js';
import { start } from '../server.mjs';

test('reference numbers stay attached to the right images after removing a reference', () => {
  const paths = ['photo.png', 'mask.png', 'reference-1.png', 'reference-3.png'];
  const [description, ...images] = editInputs(
    paths,
    [
      { number: 1, role: 'face' },
      { number: 3, role: 'body' },
    ],
    'Keep the coat.',
  );
  assert.deepEqual(
    images.map((i) => i.path),
    paths,
  );
  assert.match(description.text, /image 3 is Reference 1.*facial identity/);
  assert.match(description.text, /image 4 is Reference 3.*body proportions/);
  assert.match(description.text, /Keep the coat/);
  assert.doesNotMatch(editInputs(paths.slice(0, 2), [], 'regular')[0].text, /Reference/);
});

test('both providers send the chosen role text once and keep the main description', () => {
  const paths = ['photo.png', 'mask.png', 'reference-1.png', 'reference-2.png'];
  const refs = [
    { number: 1, role: 'face' },
    { number: 2, role: 'makeup', instruction: '只参考眼线。' },
  ];
  for (const text of [
    editInputs(paths, refs, 'Keep the pose.')[0].text,
    googlePrompt(paths, refs, 'Keep the pose.'),
  ]) {
    assert.match(text, /image 3 is Reference 1.*facial identity/);
    assert.match(text, /image 4 is Reference 2. 只参考眼线。/);
    assert.equal(text.split('只参考眼线。').length, 2);
    assert(!text.includes(presets.makeup.en));
    assert.match(text, /Requested change: Keep the pose./);
  }
  for (const [role, preset] of Object.entries(presets)) {
    const refs = [{ number: 1, role }];
    assert(editInputs(paths.slice(0, 3), refs, '')[0].text.includes(preset.en));
    assert(
      googlePrompt(paths.slice(0, 3), [{ ...refs[0], instruction: preset.zh }], '').includes(
        preset.zh,
      ),
    );
  }
});

test('the helper validates references before requesting generation', async (t) => {
  const received = [];
  const local = await start({
    check: async () => true,
    edit: async (data) => {
      received.push(data);
      return data.photo;
    },
  });
  t.after(local.close);
  const url = new URL(local.url);
  const png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const valid = { number: 1, role: 'face', image: png };
  const submit = async (references, prompt = '') =>
    (
      await fetch(url.origin + '/edit', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + url.hash.slice(1),
          'content-type': 'application/json',
        },
        body: JSON.stringify({ photo: png, mask: png, prompt, references }),
      })
    ).status;
  for (const refs of [
    'invalid',
    [null],
    [valid, valid],
    [{ ...valid, role: 'constructor' }],
    ...[null, {}, true, '  ', 'a\0b', 'x'.repeat(1201)].map((instruction) => [
      { ...valid, instruction },
    ]),
    [{ ...valid, number: '../' }],
    [{ ...valid, image: 'broken' }],
    Array(4).fill(valid),
  ]) {
    assert.equal(await submit(refs, 'test'), 400);
  }
  assert.equal(await submit([{ ...valid, role: 'general' }]), 400);
  assert.equal(await submit([{ ...valid, role: 'general', instruction: presets.general.zh }]), 400);
  assert.equal(received.length, 0);
  assert.equal(await submit([valid]), 200);
  assert.deepEqual(received[0].references, [{ ...valid, image: Buffer.from(png, 'base64') }]);
  assert.equal(await submit([], 'regular edit'), 200);
  assert.deepEqual(received[1].references, []);
  assert.equal(await submit([{ ...valid, role: 'makeup', instruction: '  只参考眼线。 ' }]), 200);
  assert.equal(received[2].references[0].instruction, '只参考眼线。');
});
