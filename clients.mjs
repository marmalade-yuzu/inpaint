import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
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

export function client(name) {
  const env = clientEnv();
  const [file, ...args] = windows ? windowsCommand(name, env.PATH) : [name];
  if (!file)
    throw new Error(
      name === 'codex'
        ? 'Install Codex CLI and run codex login with ChatGPT, then restart Inpaint.'
        : 'Install Antigravity CLI and run agy login, then restart Inpaint.',
    );
  return { file, args, env };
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
