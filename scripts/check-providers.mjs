// Use the same checks as the editor. Never print account data or raw errors.
import * as codex from '../codex.mjs';
import * as grok from '../grok.mjs';
import * as agy from '../antigravity.mjs';

const zh = Intl.DateTimeFormat().resolvedOptions().locale.startsWith('zh');
console.log(
  zh ? '正在检查登录状态，不会生成图片。' : 'Checking sign-in. No images will be generated.',
);
for (const [name, provider] of [
  ['Codex', codex],
  ['Antigravity', agy],
  ['Grok Imagine 2.0', grok],
]) {
  try {
    const { desktop, modelsOnly } = await provider.check();
    const source = provider === grok ? 'ProGrok' : desktop ? (zh ? '桌面版' : 'Desktop') : 'CLI';
    const status = modelsOnly
      ? zh
        ? '已获取模型列表，登录状态未确认'
        : 'Models available, sign-in unverified'
      : zh
        ? '已连接'
        : 'Connected';
    console.log(name, '·', source, '·', status);
  } catch {
    if (provider === grok) {
      console.log(
        name,
        zh
          ? '请检查本机 ProGrok 服务和账号权限。'
          : 'Check the local ProGrok proxy and account access.',
      );
      continue;
    }
    console.log(
      name,
      '·',
      zh
        ? '未连接。请打开桌面版并登录，或安装并登录 CLI。'
        : 'Unavailable. Open the desktop app and sign in, or install and sign in to the CLI.',
    );
  }
}
