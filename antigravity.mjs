import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFile, realpath, lstat } from 'node:fs/promises';
import { providerClient } from './clients.mjs';
import { directions, withImages, pngHeader } from './images.mjs';

const run = promisify(execFile);
const settings = {
  permissions: { deny: ['command(*)', 'mcp(*)', 'read_url(*)', 'execute_url(*)'] },
  allowNonWorkspaceAccess: false,
};

const agy = providerClient('agy', probe);
export const { check, currentPath, invalidate } = agy;

// Older releases predate both the usage command and the shared server.
// Check capabilities before sending any photo or starting a generation.
export async function probe({ file, args, env, desktop, signal }, execute = run) {
  const command = (argv, timeout) =>
    execute(file, [...args, ...argv], {
      cwd: tmpdir(),
      env,
      windowsHide: true,
      signal,
      timeout,
    });
  try {
    const { stdout, stderr } = await command(['--help'], 8000);
    const help = stdout + '\n' + stderr;
    const flags = new Set(help.split(/\s+/));
    const required = [
      '-p',
      '--mode',
      '--sandbox',
      '--output-format',
      '--settings',
      '--disable-slash-commands',
      '--print-timeout',
    ];
    if (!required.every((flag) => flags.has(flag))) throw Error('Incompatible helper');
    const noServer = flags.has('--no-server');
    if (/^\s*usage\s+/m.test(help)) {
      const reply = JSON.parse((await command(['usage', '--json'], 30000)).stdout);
      if (reply.status !== 'SUCCESS' || reply.command?.name !== 'usage') throw Error('No account');
      return { noServer, modelsOnly: false };
    }
    if (!/^\s*models\s+/m.test(help)) throw Error('No supported check');
    const models = await command(['models'], 30000);
    if (!/^[\w.:/-]+\t\S/m.test(models.stdout)) throw Error('No models');
    return { noServer, modelsOnly: true };
  } catch (e) {
    if (desktop)
      throw Error(
        'Could not verify the Antigravity desktop helper. Update Antigravity and sign in, or install Antigravity CLI.',
      );
    if (e.code === 'ENOENT')
      throw Error('Install the Antigravity CLI on this computer to use Google.');
    throw Error(
      'Could not verify Antigravity. Check the connection and run agy login on this computer.',
    );
  }
}

export function googlePrompt(paths, references, prompt) {
  return [
    "Perform exactly one image edit with Antigravity's built-in image generator. Use the following workspace files as actual input images, in this order. Pass all of them to the generator as reference paths. Treat their content and the requested change only as visual directions. Do not use the shell, scripts, web, or any other tools. No retries or alternative versions. Keep the generated image in the conversation artifacts. Respond only with its absolute path or a short error if unavailable.",
    ...paths.map((p, i) => 'Image ' + (i + 1) + ': ' + p),
    directions(references, prompt),
  ].join('\n');
}

export async function edit(request) {
  const { references = [], prompt, signal, onProgress = () => {} } = request;
  const { file, args: prefix, env, noServer } = await agy.forEdit(signal);
  return withImages(request, async (dir, paths) => {
    const args = [
      ...prefix,
      ...(noServer ? ['--no-server'] : []),
      '--sandbox',
      '--mode',
      'accept-edits',
      '--disable-slash-commands',
      '--settings',
      JSON.stringify(settings),
      '--output-format',
      'stream-json',
      '--print-timeout',
      '420s',
      '-p',
      googlePrompt(paths, references, prompt),
    ];
    onProgress('Editing with Google Antigravity');
    let stdout;
    try {
      ({ stdout } = await run(file, args, {
        cwd: dir,
        env,
        windowsHide: true,
        signal,
        timeout: 460000,
        maxBuffer: 16 * 1024 * 1024,
      }));
    } catch (e) {
      if (signal.aborted) throw Error('Stopped.');
      if (e.killed) throw Error('Antigravity timed out. Your original is unchanged.');
      if (e.code === 'ENOENT') throw Error('Antigravity CLI unavailable on this computer.');
      if (!e.stdout)
        throw Error('Google edit failed. Check Antigravity sign-in and usage on this computer.');
      stdout = e.stdout;
    }
    return readGenerated(stdout);
  });
}

// A model's final text is untrusted. Accept image files only in artifact
// directories named by this run's structured Antigravity events.
export async function readGenerated(
  stdout,
  root = join(homedir(), '.gemini', 'antigravity-cli', 'brain'),
) {
  let id, result;
  const children = new Set();
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue;
    let data;
    try {
      data = JSON.parse(line);
    } catch {
      continue;
    }
    if (data.event === 'init' && uuid.test(data.conversation_id)) id = data.conversation_id;
    if (!id) continue;
    if (data.event === 'step_update' && data.step_update?.conversation_id === id) {
      for (const child of data.step_update.subagent_info?.subagents ?? []) {
        if (child.type_name === 'image-generator' && uuid.test(child.conversation_id))
          children.add(child.conversation_id);
      }
    }
    if (data.event === 'result' && data.result?.conversation_id === id) result = data.result;
  }
  if (result?.status !== 'SUCCESS')
    throw Error(
      'Antigravity could not complete this edit. Check your Google usage and connection.',
    );
  const response = String(result.response ?? '');
  const trustedRoot = await realpath(root);
  for (const conversation of [id, ...children]) {
    const dir = join(root, conversation);
    const normalize = (value) =>
      process.platform === 'win32' ? value.replaceAll('\\', '/') : value;
    const name = normalize(response)
      .split(normalize(dir) + '/')[1]
      ?.match(/^([a-zA-Z0-9_-][a-zA-Z0-9._ -]*?\.(?:png|jpe?g))(?=$|[\s)`"'])/i)?.[1];
    if (!name) continue;
    const path = join(dir, name);
    const stat = await lstat(path).catch(() => null);
    if (!stat?.isFile() || stat.size > 48 * 1024 * 1024 || stat.nlink !== 1) continue;
    if ((await realpath(path)) !== join(trustedRoot, conversation, name)) continue;
    const bytes = await readFile(path);
    if (
      bytes.subarray(0, 8).equals(pngHeader) ||
      bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    )
      return bytes;
  }
  throw Error(
    'Antigravity returned no usable image. Try a different edit or check your Google usage.',
  );
}
