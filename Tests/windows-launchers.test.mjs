// Exercise the real batch files with inert entry points. Never open a browser
// or run an account check against the user's profile.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, copyFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

test(
  'both Windows launchers can use a Git checkout without Node on PATH',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'Inpaint test '));
    t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
    const scripts = join(root, 'scripts');
    await mkdir(scripts);
    await copyFile('scripts/run-node.cmd', join(scripts, 'run-node.cmd'));
    const ps = join(root, 'Start Inpaint.ps1');
    await copyFile('Start Inpaint.ps1', ps);
    const env = { ...process.env };
    const system = join(process.env.SystemRoot, 'System32');
    const programs = join(root, 'Program Files');
    env.TEST_NODE_PATH = system;
    // Windows can restore ProgramFiles when it creates cmd.exe. Set the fake
    // folders inside that shell so an installed copy cannot affect this test.
    await writeFile(
      join(root, 'test.cmd'),
      [
        '@echo off',
        'set "PATH=%TEST_NODE_PATH%"',
        'set "ProgramFiles=%~dp0Program Files"',
        'set "USERPROFILE=%~dp0"',
        'set "LOCALAPPDATA=%~dp0"',
        'call ".\\%~1"',
        'exit /b %errorlevel%',
        '',
      ].join('\r\n'),
    );
    const installed = join(programs, 'nodejs', 'node.exe');
    await mkdir(dirname(installed), { recursive: true });
    const wrappers = [
      ['Start Inpaint.cmd', 'server.mjs', '--open'],
      ['Check providers.cmd', 'scripts/check-providers.mjs', ''],
    ];
    for (const [cmd, script] of wrappers) {
      await copyFile(cmd, join(root, cmd));
      await writeFile(
        join(root, script),
        "console.log(process.execPath + '|' + process.argv.slice(2).join(' '))",
      );
    }
    function verify(expected) {
      for (const [cmd, , args] of wrappers) {
        const result = spawnSync(
          process.env.ComSpec,
          ['/d', '/c', 'call .\\test.cmd "' + cmd + '"'],
          {
            cwd: root,
            env,
            windowsVerbatimArguments: true,
            input: '\n',
            encoding: 'utf8',
            timeout: 10000,
          },
        );
        assert.equal(result.status, expected ? 0 : 1, result.stderr + result.stdout);
        assert(
          result.stdout.includes(expected ? expected + '|' + args : 'Inpaint-Windows-x64.zip'),
          result.stderr + result.stdout,
        );
      }
    }
    function verifyPowerShell(expected) {
      const powershell = join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      for (const check of [false, true]) {
        const result = spawnSync(
          powershell,
          ['-NoProfile', '-NonInteractive', '-File', ps, ...(check ? ['-CheckProviders'] : [])],
          { cwd: tmpdir(), encoding: 'utf8', timeout: 15000 },
        );
        assert.equal(result.status, 0, result.stderr);
        const output = result.stdout.trim().toLowerCase();
        const [node, args] = output.split('|');
        assert.equal(args, check ? '' : '--open');
        // PowerShell expands Windows short names such as RUNNER~1.
        if (expected) assert.equal(realpathSync.native(node), realpathSync.native(expected));
        else assert(node.endsWith('node.exe'));
      }
    }
    verifyPowerShell();
    verify(null);
    await copyFile(process.execPath, installed);
    verify(installed);
    env.TEST_NODE_PATH = dirname(process.execPath) + ';' + system;
    verify(process.execPath);
    const portable = join(root, 'runtime', 'node.exe');
    await mkdir(dirname(portable));
    await copyFile(process.execPath, portable);
    verify(portable);
    verifyPowerShell(portable);
  },
);
