import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = await readFile(new URL('../web/sw.js', import.meta.url), 'utf8');
const origin = 'https://host.example.ts.net:8447';

function worker(windows = []) {
  const handlers = new Map();
  const notices = [],
    opened = [];
  let closed = 0;
  const self = {
    location: { origin },
    navigator: { language: 'zh-CN' },
    addEventListener: (name, handler) => handlers.set(name, handler),
    registration: {
      async showNotification(title, options) {
        notices.push({ title, ...options });
      },
    },
    clients: {
      async matchAll(options) {
        assert.deepEqual({ ...options }, { type: 'window', includeUncontrolled: true });
        return windows;
      },
      async openWindow(path) {
        opened.push(path);
      },
    },
  };
  runInNewContext(script, { self, URL });
  function dispatch(type, fields) {
    const work = [];
    handlers.get(type)({ ...fields, waitUntil: (promise) => work.push(promise) });
    assert.equal(work.length, 1);
    return work[0];
  }
  return {
    notices,
    opened,
    push: (fields) => dispatch('push', fields),
    async click() {
      await dispatch('notificationclick', {
        notification: { close: () => closed++, data: { url: 'https://elsewhere.invalid/' } },
      });
      assert.equal(closed, 1);
    },
  };
}

test('classic and declarative pushes each display one localized notification offline', async () => {
  const { push, notices } = worker();
  const notification = {
    title: 'Ignore the proposed title',
    lang: 'en',
    body: 'Edit complete. Open Tasks to see the result.',
    navigate: 'https://elsewhere.invalid/',
    icon: 'https://elsewhere.invalid/image',
  };
  const data = { json: () => ({ web_push: 8030, notification }) };
  await push({ data });
  const failed = { lang: 'zh-CN', body: '图片生成失败。打开「任务」查看详情。' };
  await push({ data, notification: failed });
  assert.deepEqual(notices, [
    { title: 'Inpaint', lang: 'en', body: notification.body },
    { title: 'Inpaint', ...failed },
  ]);
});

test('missing or malformed push data still gives a visible alert', async () => {
  const { push, notices } = worker();
  await push({});
  await push({ data: { json: () => JSON.parse('invalid') } });
  assert.equal(notices.length, 2);
  for (const notice of notices) assert.match(notice.body, /任务/);
});

test('clicking a notification reuses the first available editor without reloading', async () => {
  const events = [];
  const editor = {
    url: origin + '/',
    async focus() {
      events.push('focus');
    },
    postMessage(message) {
      events.push(message.type);
    },
  };
  const { click, opened } = worker([
    { ...editor, url: 'https://elsewhere.invalid/', focus: () => events.push('foreign') },
    {
      ...editor,
      focus: async () => {
        throw Error('Tab closed');
      },
    },
    editor,
    editor,
  ]);
  await click();
  assert.deepEqual(events, ['focus', 'open-tasks']);
  assert.deepEqual(opened, []);
});

test('clicking after the editor closes opens the fixed task list URL', async () => {
  const { click, opened } = worker();
  await click();
  assert.deepEqual(opened, ['/#tasks']);
});
