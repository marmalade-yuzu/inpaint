import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { presets } from './web/presets.js';

export const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function directions(references, prompt) {
  const guide = references.map(
    ({ number, role, instruction }, i) =>
      `Attached image ${i + 3} is Reference ${number}. ${instruction ?? presets[role].en}`,
  );
  return [
    'Edit the first attached photo. The second image is a spatial guide only: white indicates editable pixels, black is protected.',
    ...guide,
    ...(references.length
      ? [
          'Supply the attached target, mask and reference images together to the image tool. Reference numbers in the request refer to the labels above. Borrow only the requested features. When combining references, an explicit role takes precedence over another role’s preservation defaults. Follow any more specific user directions within the mask. Preserve the target scene and do not output a collage.',
        ]
      : []),
    'Return a complete, opaque photo with exactly the same framing, scale, orientation, and aspect ratio as the first. Preserve all surrounding details and alignment. The app will composite the result through the exact mask. Do not draw the mask.',
    prompt && `Requested change: ${prompt}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function withImages({ photo, mask, references = [] }, run) {
  const dir = await mkdtemp(join(tmpdir(), 'inpaint-'));
  try {
    const paths = ['photo', 'mask', ...references.map((r) => 'reference-' + r.number)].map((name) =>
      join(dir, name + '.png'),
    );
    const files = [photo, mask, ...references.map((r) => r.image)];
    for (const [i, data] of files.entries()) await writeFile(paths[i], data, { mode: 0o600 });
    return await run(dir, paths);
  } finally {
    // Windows can briefly hold the workspace open as the CLI exits.
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
}
