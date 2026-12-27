import { execFile } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync, statSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const windows = process.platform === 'win32';
const root = windows
  ? process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
  : process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Application Support')
    : process.env.XDG_CONFIG_HOME || join(homedir(), '.config');

function executable(name) {
  if (!['codex', 'agy'].includes(name)) throw Error('Unknown provider.');
  return name + (windows ? '.exe' : '');
}

// A web file input only supplies a copy of a file. Get the actual path from
// the host's picker instead. Never take a command or path from the HTTP body.
async function pick(name, signal) {
  const expected = executable(name);
  const title = 'Inpaint — Choose a trusted ' + expected + ' / 选择可信的 ' + expected;
  const options = { signal, timeout: 180000, windowsHide: true };
  try {
    if (windows) {
      const ps = join(
        process.env.SystemRoot,
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe',
      );
      const script = `
        Add-Type -AssemblyName System.Windows.Forms
        [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
        $picker = New-Object System.Windows.Forms.OpenFileDialog
        $picker.Title = '${title}'
        $picker.Filter = '${expected}|${expected}'
        $picker.CheckFileExists = $true
        if ($picker.ShowDialog() -eq 'OK') { [Console]::Write($picker.FileName) }
      `;
      return (await run(ps, ['-NoProfile', '-NonInteractive', '-STA', '-Command', script], options))
        .stdout;
    }
    const { stdout } =
      process.platform === 'darwin'
        ? await run(
            '/usr/bin/osascript',
            ['-e', `POSIX path of (choose file with prompt "${title}" with invisibles)`],
            options,
          )
        : await run('/usr/bin/zenity', ['--file-selection', '--title=' + title], options);
    return stdout.replace(/\r?\n$/, '');
  } catch (e) {
    if (process.platform === 'darwin' && e.stderr?.includes('(-128)')) return '';
    if (process.platform === 'linux' && e.code === 1) return '';
    throw Error('Could not open the file picker on this computer.');
  }
}

function validate(name, file) {
  const expected = executable(name);
  if (
    typeof file !== 'string' ||
    !isAbsolute(file) ||
    /[\0\r\n]/.test(file) ||
    (windows && !/^[A-Za-z]:\\[^:]+$/.test(file)) ||
    (windows ? basename(file).toLowerCase() : basename(file)) !== expected
  )
    throw Error('Select the matching provider executable.');
  try {
    if (!statSync(file).isFile()) throw Error();
    accessSync(file, constants.X_OK);
  } catch {
    throw Error('The selected program is unavailable. Browse again or reset to automatic.');
  }
  if (windows && existsSync(join(dirname(file), 'resources', 'app.asar')))
    throw Error('Select the command-line helper, not the desktop window.');
  return file;
}

export const appData = join(root, 'Inpaint');

export function providerPaths(folder = appData, choose = pick) {
  const location = (name) => join(folder, executable(name) + '.json');
  function saved(name) {
    try {
      const { path } = JSON.parse(readFileSync(location(name), 'utf8'));
      if (typeof path === 'string' && path) return path;
    } catch (e) {
      if (e.code === 'ENOENT') return '';
    }
    throw Error('Could not read the provider path. Reset to automatic.');
  }
  return {
    saved,
    resolve(name) {
      const file = saved(name);
      return file && validate(name, file);
    },
    async browse(name, signal) {
      const file = await choose(name, signal);
      if (!file) return false;
      validate(name, file);
      await mkdir(folder, { recursive: true, mode: 0o700 });
      const target = location(name),
        temp = target + '.' + randomUUID();
      try {
        await writeFile(temp, JSON.stringify({ path: file }), { mode: 0o600, flag: 'wx' });
        await rename(temp, target);
      } finally {
        await rm(temp, { force: true });
      }
      return true;
    },
    async reset(name) {
      await rm(location(name), { force: true });
    },
  };
}
export const paths = providerPaths();
