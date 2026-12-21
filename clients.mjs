import { paths } from './provider-paths.mjs';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { accessSync, constants, existsSync, readdirSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, win32 } from 'node:path';

const windows = process.platform === 'win32';

// Keep provider-specific credentials out of the child environment. Let
// each CLI find its own sign-in using the current user's profile.
export function clientEnv() {
  const home = homedir();
  const env = {
    HOME: home,
    USER: process.env.USER ?? process.env.USERNAME,
    TMPDIR: tmpdir(),
    LANG: 'en_US.UTF-8',
  };
  const dirs = [join(home, '.local', 'bin'), dirname(process.execPath)];
  if (windows) {
    for (const key of [
      'USERPROFILE',
      'USERNAME',
      'APPDATA',
      'LOCALAPPDATA',
      'SystemRoot',
      'ProgramData',
      'ProgramFiles',
      'ComSpec',
      'PATHEXT',
      'TEMP',
      'TMP',
      'WINDIR',
    ]) {
      if (process.env[key]) env[key] = process.env[key];
    }
    if (env.LOCALAPPDATA) dirs.push(join(env.LOCALAPPDATA, 'agy', 'bin'));
    if (env.APPDATA) dirs.push(join(env.APPDATA, 'npm'));
  } else {
    dirs.push('/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin');
  }
  const inherited = (process.env.PATH ?? '').split(delimiter).filter(isAbsolute);
  env.PATH = [...new Set([...dirs, ...inherited])].join(delimiter);
  return env;
}

// npm's .cmd shim needs a shell. Invoke its JS entry point with Node
// directly so user prompts and paths never become shell commands.
export function windowsCommand(name, path, exists = existsSync) {
  for (const dir of path.split(';')) {
    if (!win32.isAbsolute(dir)) continue;
    const exe = win32.join(dir, name + '.exe');
    if (exists(exe)) return [exe];
    if (name === 'codex') {
      const script = win32.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
      if (exists(script)) return [process.execPath, script];
    }
  }
  return [];
}

// Desktop apps can install a private command-line helper outside PATH.
// Only look in the vendor's known runtime directories, never the GUI launcher.
export function windowsDesktopCommands(name, env, fs = { readdirSync, statSync }) {
  const paths = [];
  function candidate(file) {
    try {
      const info = fs.statSync(file);
      if (info.isFile()) paths.push({ file, time: info.mtimeMs });
    } catch {
      // Absent, inaccessible or being replaced during a desktop app update.
    }
  }
  if (name === 'codex' && env.LOCALAPPDATA && win32.isAbsolute(env.LOCALAPPDATA)) {
    const root = win32.join(env.LOCALAPPDATA, 'OpenAI', 'Codex', 'bin');
    candidate(win32.join(root, 'codex.exe'));
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.isSymbolicLink())
          candidate(win32.join(root, entry.name, 'codex.exe'));
      }
    } catch {
      // The app may not have staged a runtime yet.
    }
  }
  if (name === 'agy' && env.USERPROFILE && win32.isAbsolute(env.USERPROFILE)) {
    candidate(win32.join(env.USERPROFILE, '.gemini', 'bin', 'agy.exe'));
  }
  return paths
    .sort((a, b) => b.time - a.time)
    .slice(0, 2)
    .map(({ file }) => file);
}

// The Microsoft Store package can also run directly from its resources.
// Ask Windows for the current install location only when other probes fail.
async function storeCodex(env, signal) {
  if (!env.SystemRoot || !win32.isAbsolute(env.SystemRoot)) return;
  const ps = win32.join(env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try {
    const { stdout } = await promisify(execFile)(
      ps,
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[Console]::OutputEncoding = [Text.Encoding]::UTF8; (Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation',
      ],
      { env, cwd: tmpdir(), windowsHide: true, timeout: 8000, signal },
    );
    const root = stdout.trim();
    if (!win32.isAbsolute(root)) return;
    const file = win32.join(root, 'app', 'resources', 'codex.exe');
    if (existsSync(file)) return file;
  } catch {
    // PowerShell or the Store package may be unavailable on this PC.
  }
}

async function* installedClients(name, signal) {
  const env = clientEnv();
  const custom = paths.resolve(name);
  if (custom) {
    yield { file: custom, args: [], env, desktop: false };
    return;
  }
  if (!windows) {
    for (const directory of env.PATH.split(delimiter)) {
      const file = join(directory, name);
      try {
        accessSync(file, constants.X_OK);
        if (!statSync(file).isFile()) continue;
      } catch {
        continue;
      }
      yield { file, args: [], env, desktop: false };
      return;
    }
    yield { file: name, args: [], env, desktop: false };
    return;
  }
  const [file, ...args] = windowsCommand(name, env.PATH);
  const helpers = windowsDesktopCommands(name, env);
  if (file && !helpers.some((path) => path.toLowerCase() === file.toLowerCase()))
    yield { file, args, env, desktop: false };
  for (const helper of helpers) yield { file: helper, args: [], env, desktop: true };
  if (name === 'codex') {
    const packaged = await storeCodex(env, signal);
    if (packaged && packaged.toLowerCase() !== file?.toLowerCase())
      yield { file: packaged, args: [], env, desktop: true };
  }
}

// Probe sign-in only, before any photo is supplied. An edit always uses one
// checked helper. Never retry a generation with a second executable.
export function providerClient(name, probe, discover = installedClients) {
  let selected, checking;
  async function find(signal) {
    let firstError;
    for await (const candidate of discover(name, signal)) {
      signal?.throwIfAborted();
      try {
        const capabilities = await probe({ ...candidate, signal });
        return { ...candidate, ...capabilities };
      } catch (error) {
        signal?.throwIfAborted();
        firstError ??= error;
      }
    }
    if (firstError) throw firstError;
    throw new Error(
      name === 'codex'
        ? 'Open Codex Desktop and sign in with ChatGPT, then reconnect. If it still fails, install Codex CLI.'
        : 'Open Antigravity and sign in, then reconnect. If it still fails, install Antigravity CLI.',
    );
  }
  function refresh(signal) {
    if (!checking) {
      selected = undefined;
      checking = find(signal)
        .then((helper) => (selected = helper))
        .finally(() => {
          checking = undefined;
        });
    }
    return checking;
  }
  return {
    async check(signal) {
      const { desktop, modelsOnly } = await refresh(signal);
      return { desktop: !!desktop, modelsOnly: !!modelsOnly };
    },
    currentPath() {
      return selected?.args[0] || selected?.file || '';
    },
    invalidate() {
      selected = undefined;
    },
    forEdit(signal) {
      return selected ?? refresh(signal);
    },
  };
}

export function stopCodex(proc) {
  if (!proc.pid || proc.exitCode !== null || proc.signalCode) return;
  if (windows) {
    const taskkill = join(process.env.SystemRoot, 'System32', 'taskkill.exe');
    const killer = spawn(taskkill, ['/PID', String(proc.pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    killer.on('error', () => proc.kill());
    killer.on('exit', (code) => {
      if (code) proc.kill();
    });
    return;
  }
  try {
    process.kill(-proc.pid, 'SIGTERM');
  } catch {}
  setTimeout(() => {
    if (proc.exitCode === null && !proc.signalCode)
      try {
        process.kill(-proc.pid, 'SIGKILL');
      } catch {}
  }, 1500).unref();
}
