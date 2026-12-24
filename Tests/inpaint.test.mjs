import test from 'node:test';
import assert from 'node:assert/strict';
import { cropBounds, prepareBlend, backgroundShift } from '../web/pixels.js';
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
    const result = prepareBlend(photo, patch, mask, 64).paint(0, 0, match);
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

test('edge adjustments stay inside the mask, preserve the center and can be reversed', () => {
  const w = 101;
  const base = new Uint8ClampedArray(w * w * 4),
    patch = base.slice(),
    mask = base.slice();
  const at = (x, y = 50) => (x + y * w) * 4;
  for (let p = 0; p < w * w; p++) {
    const x = p % w,
      y = Math.floor(p / w);
    base.set([100, 140, 180, 255], 4 * p);
    patch.set([200, 170, 115, 255], 4 * p);
    if (x >= 10 && x <= 90 && y >= 10 && y <= 90) mask[p * 4 + 3] = 255;
  }
  mask[at(70) + 3] = 0;
  const blend = prepareBlend(base, patch, mask, w);
  const hard = blend.paint(0, 0, false).slice();
  assert.equal(hard[at(10)], 200);
  const soft = blend.paint(14, 0, false);
  assert.equal(soft[at(10)], 100);
  assert.equal(soft[at(50)], 200);
  assert.equal(soft[at(70)], 100);
  assert.equal(soft[at(71)], 100);
  for (let x = 10; x <= 24; x++) {
    assert(soft[at(x)] >= soft[at(x - 1)]);
    assert(soft[at(x)] - soft[at(x - 1)] <= 11);
  }
  const inset = blend.paint(4, 8, true);
  assert.equal(inset[at(17)], 100);
  assert.equal(inset[at(26)], 200);
  for (let i = 0; i < base.length; i += 4)
    if (!mask[i + 3]) assert.deepEqual(inset.slice(i, i + 4), base.slice(i, i + 4));
  assert.deepEqual(blend.paint(0, 0, false), hard);
});

test('local tone compensation reduces opposite color seams without fading the central detail', () => {
  const w = 240,
    h = 240;
  const base = new Uint8ClampedArray(w * h * 4),
    patch = base.slice(),
    mask = base.slice();
  for (let i = 0; i < base.length; i += 4) {
    const x = (i / 4) % w,
      y = Math.floor(i / 4 / w);
    const tone = x < 120 ? 80 : 170;
    const selected = x >= 20 && x < 220 && y >= 20 && y < 220;
    base.set([tone, tone, tone, 255], i);
    const delta = selected ? (x < 120 ? 30 : -30) : 0;
    patch.set([tone + delta, tone + delta, tone + delta, 255], i);
    if (selected) mask[i + 3] = 255;
  }
  const blend = prepareBlend(base, patch, mask, w);
  const plain = blend.paint(32, 0, false).slice();
  const fixed = blend.paint(32, 0, true);
  for (const x of [56, 180]) {
    const edge = 4 * (40 * w + x),
      center = 4 * (120 * w + (x < 120 ? 94 : 146));
    assert(Math.abs(fixed[edge] - base[edge]) < Math.abs(plain[edge] - base[edge]) / 2);
    assert.equal(fixed[center], patch[center]);
  }
});

test('a selection covering the full photo has no artificial border', () => {
  const base = new Uint8ClampedArray(40 * 40 * 4);
  const mask = base.slice().fill(255),
    patch = base.slice().fill(222);
  const blend = prepareBlend(base, patch, mask, 40);
  assert.equal(blend.depth, 0);
  const out = blend.paint(30, 0, true);
  assert.equal(out[0], 222);
  assert.equal(out.at(-1), 0);
});

test('local feather overrides the old silhouette without changing the rest of the blend', () => {
  const w = 400,
    h = 360;
  const source = new Uint8ClampedArray(w * h * 4),
    patch = source.slice(),
    mask = source.slice();
  const at = (x, y) => (y * w + x) * 4;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = at(x, y);
      const arm = x >= 322 && x < 364 && y >= 120 && y < 225;
      source.set(arm ? [160, 127, 100, 255] : [88, 85, 80, 255], i);
      patch.set([82, 82, 80, 255], i);
      if (x > 10 && x < 380 && y > 10 && y < 350) mask[i + 3] = 255;
    }
  mask[at(350, 165) + 3] = 0;
  const blend = prepareBlend(source, patch, mask, w);
  const hard = blend.paint(0, 0, true);
  const soft = blend.paint(137, 0, true);
  const path = {
    points: [
      [343, 120],
      [343, 225],
    ],
    radius: 41,
  };
  const fixed = blend.paint(137, 0, true, [path]);
  assert(soft[at(343, 180)] > hard[at(343, 180)] + 40);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = at(x, y);
      if (!mask[i + 3]) assert.equal(fixed[i], source[i]);
      if (x >= 322 && x < 364 && y >= 120 && y < 225) assert.equal(fixed[i], hard[i]);
      if (x < 300 || y < 77 || y > 268) assert.equal(fixed[i], soft[i]);
    }
  const erased = blend.paint(137, 0, true, [path, { ...path, erase: true, radius: 82 }]);
  assert.deepEqual(erased, soft);
  const area = { x: 300, y: 70, w: 100, h: 201 };
  const tile = new Uint8ClampedArray(area.w * area.h * 4);
  for (let y = 0; y < area.h; y++) {
    const i = at(area.x, area.y + y);
    tile.set(source.subarray(i, i + 4 * area.w), 4 * y * area.w);
  }
  blend.composite(tile, 137, 0, true, 1, [path], area);
  for (let y = 0; y < area.h; y++) {
    const i = at(area.x, area.y + y);
    assert.deepEqual(
      tile.subarray(4 * y * area.w, 4 * (y + 1) * area.w),
      fixed.subarray(i, i + 4 * area.w),
    );
  }
});

test('pressure tapers local feather continuously and survives partial redraws', () => {
  const w = 100;
  const original = new Uint8ClampedArray(w * w * 4);
  const patch = original.slice().fill(255);
  const mask = patch.slice();
  mask[3] = 0;
  const blend = prepareBlend(original, patch, mask, w);
  const path = {
    points: [
      [20, 50, 4],
      [80, 50, 16],
    ],
  };
  const paint = (points) => blend.paint(0, 200, false, [{ points }]);
  const full = paint(path.points);
  const at = (x, y) => full[4 * (y * w + x)];
  assert.equal(at(20, 57), 0);
  assert(at(50, 57) > 0 && at(50, 57) < 255);
  assert.equal(at(80, 57), 255);
  for (let x = 20; x <= 80; x++) assert.equal(at(x, 50), 255);
  assert.deepEqual(full, paint([...path.points].reverse()));
  assert.deepEqual(full, paint([path.points[0], [50, 50, 10], path.points[1]]));
  const area = { x: 35, y: 44, w: 35, h: 16 };
  const tile = new Uint8ClampedArray(area.w * area.h * 4);
  blend.composite(tile, 0, 200, false, 1, [path], area);
  for (let y = 0; y < area.h; y++) {
    const start = 4 * ((y + area.y) * w + area.x);
    const row = 4 * area.w;
    assert.deepEqual(tile.slice(y * row, (y + 1) * row), full.slice(start, start + row));
  }
});
