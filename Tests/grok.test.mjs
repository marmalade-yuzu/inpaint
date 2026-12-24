import test from 'node:test';
import assert from 'node:assert/strict';
import { check, edit } from '../grok.mjs';
import { pngHeader } from '../images.mjs';

const input = { photo: Buffer.from('photo'), mask: Buffer.from('mask'), prompt: 'blue circle' };
const jpeg = Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(30)]);

test('Grok readiness checks only the model list on loopback', async (t) => {
  const models = [];
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: models }));
  await assert.rejects(check(), /unavailable/);
  models.push({ id: 'grok-imagine-image-2.0' });
  assert.deepEqual(await check(), { modelsOnly: true });
  for (const {
    arguments: [url, options],
  } of mock.mock.calls) {
    assert.equal(url, 'http://127.0.0.1:18645/v1/models');
    assert.equal(options.method, 'GET');
    assert.equal(options.body, undefined);
    assert.equal(options.redirect, 'error');
  }
});

test('Grok sends one edit with the photo, mask and ordered references, without credentials', async (t) => {
  const references = [
    { image: Buffer.from('a'), number: 3, role: 'style' },
    { image: Buffer.from('b'), number: 1, role: 'general', instruction: 'Borrow the color' },
    { image: Buffer.from('c'), number: 2, role: 'lighting' },
  ];
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: [{ b64_json: jpeg.toString('base64') }] }),
  );
  assert.deepEqual(await edit({ ...input, references }), jpeg);
  assert.equal(mock.mock.callCount(), 1);
  const [url, options] = mock.mock.calls[0].arguments;
  assert.equal(url, 'http://127.0.0.1:18645/v1/images/edits');
  assert.equal(options.method, 'POST');
  assert.equal(options.redirect, 'error');
  assert.deepEqual(options.headers, { 'Content-Type': 'application/json' });
  const body = JSON.parse(options.body);
  assert.equal(body.model, 'grok-imagine-image-2.0');
  assert.equal(body.n, 1);
  assert.equal(body.response_format, 'b64_json');
  assert.match(body.prompt, /image 4 is Reference 1. Borrow the color/);
  assert.match(body.prompt, /blue circle/);
  assert.deepEqual(
    body.images,
    ['photo', 'mask', 'a', 'b', 'c'].map((name) => ({
      type: 'image_url',
      url: 'data:image/png;base64,' + Buffer.from(name).toString('base64'),
    })),
  );
});

test('Grok rejects links, malformed images and upstream failures without exposing details', async (t) => {
  let response;
  const mock = t.mock.method(globalThis, 'fetch', async () => response);
  for (const item of [{ url: 'https://example.invalid/' }, { b64_json: 'abcd' }]) {
    response = Response.json({ data: [item] });
    await assert.rejects(edit(input), /no usable image/);
  }
  for (const [status, message] of [
    [401, /login/],
    [429, /usage limits/],
    [500, /request failed/],
  ]) {
    response = new Response('private details', { status });
    await assert.rejects(
      edit(input),
      (e) => message.test(e.message) && !e.message.includes('private'),
    );
  }
  assert.equal(mock.mock.callCount(), 5);
  const png = Buffer.concat([pngHeader, Buffer.alloc(40)]);
  response = Response.json({ data: [{ b64_json: png.toString('base64') }] });
  assert.deepEqual(await edit(input), png);
});

test('Grok stops on cancellation without retrying', async (t) => {
  const controller = new AbortController();
  const mock = t.mock.method(globalThis, 'fetch', async (_, { signal }) => {
    controller.abort();
    signal.throwIfAborted();
  });
  await assert.rejects(edit({ ...input, signal: controller.signal }), { name: 'AbortError' });
  assert.equal(mock.mock.callCount(), 1);
});
