import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { notifyCompletion } from '../notify.mjs';

test('completion alerts use fixed localized text and do not keep the server running', () => {
  const calls = [];
  let released = 0;
  function launch(command, args, options) {
    calls.push({ command, args, options });
    const child = new EventEmitter();
    child.unref = () => released++;
    return child;
  }
  const systemRoot = 'C:\\Windows';
  for (const platform of ['darwin', 'win32', 'linux']) {
    const host = { launch, platform, systemRoot };
    notifyCompletion('cancelled', 'en', host);
    notifyCompletion('completed', 'zh-CN', host);
    notifyCompletion('failed', 'not-a-language', host);
  }
  assert.equal(calls.length, 6);
  assert.equal(released, 6);
  for (const [i, { args, options }] of calls.entries()) {
    assert.match(args.at(-1), i % 2 ? /Edit failed/ : /图片已生成/);
    assert(!args.at(-1).includes('not-a-language'));
    assert.equal(options.stdio, 'ignore');
    assert(!options.shell);
  }
  assert.equal(calls[0].command, '/usr/bin/osascript');
  assert.match(calls[0].args[1], /display notification/);
  assert.equal(calls[2].command, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(calls[2].options.cwd, systemRoot);
  assert(calls[2].options.windowsHide);
  assert.match(calls[2].args.at(-1), /ShowBalloonTip/);
  assert.equal(calls[4].command, '/usr/bin/notify-send');
});

test('unavailable notification helpers do not throw', () => {
  const child = new EventEmitter();
  child.unref = () => {};
  notifyCompletion('completed', 'en', { platform: 'linux', launch: () => child });
  child.emit('error', Error('ENOENT'));
  notifyCompletion('failed', 'zh-CN', {
    platform: 'darwin',
    launch() {
      throw Error('Unable to spawn');
    },
  });
});
