import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';

export const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export function clientEnv() {
  const home = homedir();
  return {
    HOME: home,
    USER: process.env.USER,
    TMPDIR: tmpdir(),
    LANG: 'en_US.UTF-8',
    PATH: [
      home + '/.local/bin',
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/usr/bin',
      '/bin',
      '/usr/sbin',
      '/sbin',
    ].join(':'),
  };
}

export const roles = {
  general: 'Use as visual guidance for the requested change.',
  face: 'Match the facial identity and features of the reference. Keep the target head angle, expression, hairstyle and lighting unless asked otherwise.',
  body: 'Match the reference body proportions and silhouette. Keep the original pose, face, outfit and camera angle unless asked otherwise. Adapt the garment fit naturally.',
  outfit:
    'Use the reference clothing, fitted to the target person. Keep their identity and body proportions.',
  pose: 'Use the reference pose while preserving the target identity and clothing.',
  style: 'Use the visual style and materials of the reference for the masked region.',
};

export function directions(references, prompt) {
  const guide = references.map(
    ({ number, role }, i) => `Attached image ${i + 3} is Reference ${number}. ${roles[role]}`,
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
    await rm(dir, { recursive: true, force: true });
  }
}
