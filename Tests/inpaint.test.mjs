import test from 'node:test';
import assert from 'node:assert/strict';
import { cropBounds, composite, backgroundShift } from '../web/pixels.js';
import { start } from '../server.mjs';
import { pngHeader } from '../images.mjs';

test('crop includes context, clamps at each edge, and rejects empty masks', () => {
  const white = new Uint8ClampedArray(800 * 700 * 4);
  assert.equal(cropBounds(white, 800, 700), null);
  white[3] = 255;
  assert.deepEqual(cropBounds(white, 800, 700), { x: 0, y: 0, w: 384, h: 384 });
  white[3] = 0;
  white[white.length - 1] = 255;
  assert.deepEqual(cropBounds(white, 800, 700), { x: 416, y: 316, w: 384, h: 384 });
  white[3] = 255;
  assert.deepEqual(cropBounds(white, 800, 700), { x: 0, y: 0, w: 800, h: 700 });
});

test('preserves all protected pixels and original alpha with or without color matching', () => {
  const photo = new Uint8ClampedArray(4096 * 4);
  const patch = photo.slice(),
    mask = photo.slice();
  for (let i = 0; i < photo.length; i += 4) {
    photo.set([60, 40, 80, 255], i);
    patch.set([70, 38, 85, 255], i);
    if (i % 20 === 0) {
      mask[i + 3] = 255;
      patch.set([3, 240, 200, 255], i);
      photo[i + 3] = 123;
    } else mask[i + 3] = i % 19;
  }
  assert.deepEqual(backgroundShift(photo, patch, mask), [-10, 2, -5]);
  for (const match of [true, false]) {
    const result = composite(photo, patch, mask, match);
    for (let i = 0; i < photo.length; i += 4) {
      if (mask[i + 3] === 255)
        assert.deepEqual(
          [...result.slice(i, i + 4)],
          match ? [0, 242, 195, 123] : [3, 240, 200, 123],
        );
      else assert.deepEqual(result.slice(i, i + 4), photo.slice(i, i + 4));
    }
  }
});

test('the local server rejects missing credentials, foreign origins and malformed crops', async (t) => {
  let count = 0;
  const app = await start({
    check: async () => true,
    edit: async () => {
      count++;
      return pngHeader;
    },
  });
  t.after(app.close);
  const url = new URL(app.url);
  const headers = {
    authorization: 'Bearer ' + url.hash.slice(1),
    'content-type': 'application/json',
  };
  const path = url.origin + '/edit';
  assert.equal((await fetch(url)).status, 200);
  assert.equal((await fetch(path, { method: 'POST' })).status, 403);
  assert.equal(
    (await fetch(path, { method: 'POST', headers: { ...headers, origin: 'https://example.org' } }))
      .status,
    403,
  );
  const png = Buffer.concat([pngHeader, Buffer.alloc(16)]).toString('base64');
  const body = (mask) => JSON.stringify({ photo: png, mask, prompt: 'a small change' });
  assert.equal((await fetch(path, { method: 'POST', headers, body: body('x') })).status, 500);
  assert.equal(count, 0);
  assert.equal((await fetch(path, { method: 'POST', headers, body: body(png) })).status, 200);
  assert.equal(count, 1);
});
