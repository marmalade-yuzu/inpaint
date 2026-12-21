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

// The model never supplies the base image. Only covered pixels are replaced.
export function composite(original, patch, mask, match = false) {
  if (original.length !== patch.length || mask.length !== patch.length)
    throw Error('Mismatched crop dimensions.');
  const out = original.slice();
  const shift = match ? backgroundShift(original, patch, mask) : [0, 0, 0];
  for (let i = 0; i < out.length; i += 4) {
    if (mask[i + 3] < 128) continue;
    for (let k = 0; k < 3; k++) out[i + k] = patch[i + k] + shift[k];
  }
  return out;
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
