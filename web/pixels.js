// Coordinates are always in the original photo's pixel grid.
export function cropBounds(alpha, width, height) {
  let x0 = width,
    y0 = height,
    x1 = -1,
    y1 = -1;
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i += 4) {
      if (alpha[i + 3] >= 128) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
  if (x1 < 0) return null;
  const side = Math.max(384, Math.ceil(Math.max(x1 - x0 + 1, y1 - y0 + 1) * 2));
  const w = Math.min(width, side),
    h = Math.min(height, side);
  const x = Math.max(0, Math.min(width - w, Math.floor((x1 + x0 + 1 - w) / 2)));
  const y = Math.max(0, Math.min(height - h, Math.floor((y1 + y0 + 1 - h) / 2)));
  return { x, y, w, h };
}

// Approximate distance to the nearest protected pixel, in eighths of a pixel.
// Photo borders are not mask edges. An erased hole is a protected region.
function insideDistance(mask, w) {
  const n = mask.length / 4,
    d = new Uint16Array(n);
  const far = 65535;
  for (let p = 0; p < n; p++) {
    if (mask[4 * p + 3] < 128) continue;
    const left = p % w > 0;
    let v = left ? d[p - 1] + 8 : far;
    if (p >= w) {
      v = Math.min(v, d[p - w] + 8);
      if (left) v = Math.min(v, d[p - w - 1] + 11);
      if (p % w < w - 1) v = Math.min(v, d[p - w + 1] + 11);
    }
    d[p] = Math.min(v, far);
  }
  let max = 0;
  for (let p = n - 1; p >= 0; p--) {
    if (!d[p]) continue;
    const right = p % w < w - 1;
    let v = d[p];
    if (right) v = Math.min(v, d[p + 1] + 8);
    if (p + w < n) {
      v = Math.min(v, d[p + w] + 8);
      if (right) v = Math.min(v, d[p + w + 1] + 11);
      if (p % w > 0) v = Math.min(v, d[p + w - 1] + 11);
    }
    d[p] = v;
    max = Math.max(max, v);
  }
  return { d, depth: max === far ? 0 : max / 8 };
}

// Estimate slowly varying color differences on a coarse grid. Downweight
// large changes in subject detail, and never sample outside the painted area.
function toneGrid(original, patch, d, w, depth, shift) {
  const step = Math.max(8, Math.min(48, Math.round(depth * 0.15)));
  const stride = Math.ceil(w / step) + 1;
  const grid = new Float32Array(stride * (Math.ceil(d.length / w / step) + 1) * 4);
  const add = (j, weight, r, g, b) => {
    grid[j] += r * weight;
    grid[j + 1] += g * weight;
    grid[j + 2] += b * weight;
    grid[j + 3] += weight;
  };
  for (let p = 0; p < d.length; p++) {
    if (!d[p]) continue;
    const i = 4 * p;
    const r = original[i] - patch[i] - shift[0],
      g = original[i + 1] - patch[i + 1] - shift[1],
      b = original[i + 2] - patch[i + 2] - shift[2];
    const diff = Math.max(Math.abs(r), Math.abs(g), Math.abs(b));
    if (diff >= 80) continue;
    const weight = (1 - diff / 80) ** 2;
    const u = (p % w) / step,
      v = Math.floor(p / w) / step;
    const x = u % 1,
      y = v % 1,
      k = 4 * (Math.floor(u) + stride * Math.floor(v));
    add(k, weight * (1 - x) * (1 - y), r, g, b);
    add(k + 4, weight * x * (1 - y), r, g, b);
    add(k + 4 * stride, weight * (1 - x) * y, r, g, b);
    add(k + 4 * stride + 4, weight * x * y, r, g, b);
  }
  for (let i = 0; i < grid.length; i += 4) {
    const count = Math.max(grid[i + 3], step * step * 0.035);
    for (let k = i; k < i + 3; k++) grid[k] = Math.max(-32, Math.min(32, grid[k] / count));
  }
  return { grid, stride, step };
}
function smooth(x) {
  if (x >= 1) return 1;
  if (x <= 0) return 0;
  return x * x * (3 - 2 * x);
}

// Store brush paths, not full-size bitmaps for every undo step. Rasterize
// their soft coverage only inside the part of the crop being repainted.
// Use distance to each segment so speed and pointer frequency do not
// affect the strength of the brush.
function edgeCoverage(strokes, area) {
  if (!strokes.length) return null;
  const coverage = new Uint8ClampedArray(area.w * area.h);
  for (const { points, radius, erase } of strokes) {
    let [ax, ay, ar = radius] = points[0];
    for (const [bx, by, br = radius] of points) {
      const x0 = Math.max(area.x, Math.floor(Math.min(ax - ar, bx - br)));
      const y0 = Math.max(area.y, Math.floor(Math.min(ay - ar, by - br)));
      const x1 = Math.min(area.x + area.w, Math.ceil(Math.max(ax + ar, bx + br)));
      const y1 = Math.min(area.y + area.h, Math.ceil(Math.max(ay + ar, by + br)));
      // Dividing the vectors to both endpoints by their respective radii
      // turns a tapered segment into a unit-radius distance test.
      const dx = (bx - ax) / br,
        dy = (by - ay) / br,
        taper = 1 - ar / br;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const u = (x + 0.5 - ax) / ar,
            v = (y + 0.5 - ay) / ar;
          const sx = dx + u * taper,
            sy = dy + v * taper;
          const t = Math.min(1, Math.max(0, (u * sx + v * sy) / (sx * sx + sy * sy || 1)));
          const distance = Math.sqrt((u - t * sx) ** 2 + (v - t * sy) ** 2);
          const weight = 255 * smooth((1 - distance) / 0.45);
          const i = (y - area.y) * area.w + x - area.x;
          coverage[i] = erase ? Math.min(coverage[i], 255 - weight) : Math.max(coverage[i], weight);
        }
      }
      ax = bx;
      ay = by;
      ar = br;
    }
  }
  return coverage;
}

// Cache the original and the unblended patch. Each slider change starts
// from those same pixels, including when the user backs out a correction.
export function prepareBlend(original, patch, mask, w) {
  if (
    original.length !== patch.length ||
    mask.length !== patch.length ||
    !w ||
    original.length % (w * 4)
  )
    throw Error('Mismatched crop dimensions.');
  const { d, depth } = insideDistance(mask, w);
  const shift = backgroundShift(original, patch, mask);
  const composite = layerPainter(patch, d, w, shift, toneGrid(original, patch, d, w, depth, shift));
  return {
    depth,
    composite,
    paint(feather, inset, match, strokes) {
      return composite(original.slice(), feather, inset, match, 1, strokes);
    },
  };
}

// A kept layer retains the generated crop and its mask distances and tone
// correction. Its backdrop comes from the currently visible layers below it.
function layerPainter(patch, d, w, shift, { grid, stride, step }) {
  return function composite(
    out,
    feather,
    inset,
    match,
    opacity = 1,
    strokes = [],
    area = { x: 0, y: 0, w, h: d.length / w },
  ) {
    const keep = edgeCoverage(strokes, area);
    for (let row = 0; row < area.h; row++) {
      let p = (row + area.y) * w + area.x;
      for (let col = 0; col < area.w; col++, p++) {
        if (!d[p]) continue;
        const i = 4 * (row * area.w + col),
          src = 4 * p;
        const dist = d[p] / 8 - 0.5 - inset;
        const weight = keep ? keep[i / 4] / 255 : 0;
        if (dist <= 0 && !weight) continue;
        // Crossfade the usual blend with the zero-feather, zero-inset
        // result. Suppress local tone bleed from the old subject as well.
        const soft = dist <= 0 ? 0 : feather ? smooth(dist / feather) : 1;
        const mix = soft * (1 - weight) + weight;
        const alpha = opacity * mix;
        const correction =
          match && feather && dist > 0 && mix
            ? ((1 - smooth(dist / (2 * feather))) * soft * (1 - weight)) / mix
            : 0;
        if (!correction) {
          for (let c = 0; c < 3; c++) {
            const k = i + c;
            out[k] = out[k] + alpha * (patch[src + c] + (match ? shift[c] : 0) - out[k]);
          }
          continue;
        }
        const u = (p % w) / step,
          v = Math.floor(p / w) / step;
        const x = u % 1,
          y = v % 1,
          k = 4 * (Math.floor(u) + stride * Math.floor(v));
        for (let c = 0; c < 3; c++) {
          const top = k + c,
            bottom = top + 4 * stride;
          const local =
            (1 - y) * ((1 - x) * grid[top] + x * grid[top + 4]) +
            y * ((1 - x) * grid[bottom] + x * grid[bottom + 4]);
          out[i + c] += alpha * (patch[src + c] + shift[c] + correction * local - out[i + c]);
        }
      }
    }
    return out;
  };
}

// Estimate a consistent channel offset from protected context. Skip noisy
// comparisons (e.g. a change in framing) rather than guess a correction.
export function backgroundShift(original, patch, mask) {
  const hist = Array.from({ length: 3 }, () => new Uint32Array(511));
  const step = 4 * Math.max(1, Math.floor(original.length / 400000));
  let n = 0;
  for (let i = 0; i < original.length; i += step) {
    if (mask[i + 3] || original[i + 3] !== 255) continue;
    for (let k = 0; k < 3; k++) hist[k][255 + original[i + k] - patch[i + k]]++;
    n++;
  }
  return hist.map((bins) => {
    if (n < 128) return 0;
    let j = 0,
      count = 0;
    while ((count += bins[j]) < n / 2) j++;
    if (Math.abs(j - 255) > 24) return 0;
    const near = bins.slice(j - 6, j + 7).reduce((a, b) => a + b, 0);
    return near >= n * 0.55 ? j - 255 : 0;
  });
}

// A whole-photo layer has no mask boundary. Keep just its pixels and
// support partial redraws when an overlapping layer changes.
export function wholePhotoBlend(patch, width) {
  return {
    whole: true,
    depth: 0,
    paint: () => patch,
    composite(out, feather, inset, match, opacity, strokes, { x, y, w, h }) {
      for (let row = 0; row < h; row++) {
        const start = 4 * ((y + row) * width + x),
          dest = 4 * row * w;
        if (opacity === 1) out.set(patch.subarray(start, start + 4 * w), dest);
        else
          for (let i = 0; i < 4 * w; i++)
            out[dest + i] += opacity * (patch[start + i] - out[dest + i]);
      }
      return out;
    },
  };
}
