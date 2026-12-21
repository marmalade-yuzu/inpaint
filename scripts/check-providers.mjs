// Use the same checks as the editor. Never print account data or raw errors.
import * as codex from '../codex.mjs';
import * as agy from '../antigravity.mjs';

const zh = Intl.DateTimeFormat().resolvedOptions().locale.startsWith('zh');
console.log(
  zh ? '正在检查登录状态，不会生成图片。' : 'Checking sign-in. No images will be generated.',
);
for (const [name, provider] of [
  ['Codex', codex],
  ['Antigravity', agy],
]) {
  try {
    const source = (await provider.check()) === 'desktop' ? (zh ? '桌面版' : 'Desktop') : 'CLI';
    console.log(name, '·', source, '·', zh ? '已连接' : 'Connected');
  } catch {
    console.log(
      name,
      '·',
      zh
        ? '未连接。请打开桌面版并登录，或安装并登录 CLI。'
        : 'Unavailable. Open the desktop app and sign in, or install and sign in to the CLI.',
    );
  }
}
