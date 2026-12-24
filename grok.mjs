import { directions, pngHeader } from './images.mjs';

const model = 'grok-imagine-image-2.0';
// Only the local ProGrok process handles OAuth. Never accept an endpoint from the editor.
const proxy = 'http://127.0.0.1:18645/v1';
const invalid = 'Grok returned no usable image. Try a different edit.';

async function request(path, signal, body) {
  const timeout = AbortSignal.timeout(body ? 300000 : 20000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response;
  try {
    response = await fetch(proxy + path, {
      signal: combined,
      redirect: 'error',
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body && JSON.stringify(body),
    });
    if (response.ok) return await response.json();
  } catch {
    signal?.throwIfAborted();
    if (timeout.aborted) throw Error('Grok timed out. Your original is unchanged.');
    if (response) throw Error(body ? invalid : 'Could not read the Grok model list.');
    throw Error('Start ProGrok on this computer at 127.0.0.1:18645, then reconnect.');
  }
  // Upstream messages can contain account details or parts of the request.
  await response.body?.cancel().catch(() => {});
  if (response.status === 401 || response.status === 403)
    throw Error('Check your ProGrok login and Grok Imagine access.');
  if (response.status === 429 || response.status === 402)
    throw Error('Check your Grok usage limits and try again later.');
  if (response.status === 413) throw Error('Use a smaller mask.');
  throw Error('Grok request failed. Check ProGrok and your connection.');
}

export async function check(signal) {
  const result = await request('/models', signal);
  if (!Array.isArray(result?.data) || !result.data.some((entry) => entry?.id === model))
    throw Error('Grok Imagine 2.0 is unavailable for this account.');
  return { modelsOnly: true };
}

export async function edit({ photo, mask, references = [], prompt, signal, onProgress }) {
  onProgress?.('Editing with Grok Imagine');
  const result = await request('/images/edits', signal, {
    model,
    n: 1,
    response_format: 'b64_json',
    resolution: '1k',
    prompt: directions(references, prompt),
    images: [photo, mask, ...references.map((ref) => ref.image)].map((data) => ({
      type: 'image_url',
      url: 'data:image/png;base64,' + data.toString('base64'),
    })),
  });
  const encoded = result?.data?.[0]?.b64_json;
  if (typeof encoded !== 'string' || encoded.length > 32 * 1024 * 1024) throw Error(invalid);
  const image = Buffer.from(encoded, 'base64');
  if (
    image.length < 24 ||
    (!image.subarray(0, 8).equals(pngHeader) &&
      !image.subarray(0, 3).equals(Buffer.from([255, 216, 255])))
  )
    throw Error(invalid);
  return image;
}
