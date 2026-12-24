import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { accessPolicy, networkSettings, routeFor } from './network.mjs';
import { paths } from './provider-paths.mjs';
import { pngHeader } from './images.mjs';
import { presets, isGuided } from './web/presets.js';
import * as openai from './codex.mjs';
import * as google from './antigravity.mjs';
import * as grok from './grok.mjs';

const files = {
  '/': 'index.html',
  '/style.css': 'style.css',
  '/app.js': 'app.js',
  '/input.js': 'input.js',
  '/language.js': 'language.js',
  '/presets.js': 'presets.js',
  '/tour.js': 'tour.js',
  '/pixels.js': 'pixels.js',
};
const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
};
function decode(value) {
  if (typeof value !== 'string') throw Error('Expected a PNG image.');
  const png = Buffer.from(value, 'base64');
  if (!png.subarray(0, 8).equals(pngHeader) || png.length < 24)
    throw new Error('Invalid PNG crop.');
  return png;
}

function decodeReferences(items = []) {
  if (!Array.isArray(items) || items.length > 3)
    throw Error('Attach up to three reference photos.');
  const seen = new Set();
  return items.map((item) => {
    const { number, role, image } = item ?? {};
    if (
      ![1, 2, 3].includes(number) ||
      seen.has(number) ||
      typeof role !== 'string' ||
      !Object.hasOwn(presets, role)
    )
      throw Error('Invalid reference number or role.');
    const { instruction } = item;
    if (
      instruction !== undefined &&
      (typeof instruction !== 'string' ||
        !instruction.trim() ||
        instruction.length > 1200 ||
        instruction.includes('\0'))
    )
      throw Error('Enter a preset of 1 to 1,200 characters.');
    seen.add(number);
    const data = decode(image);
    const width = data.readUInt32BE(16),
      height = data.readUInt32BE(20);
    if (
      !width ||
      !height ||
      width > 1024 ||
      height > 1024 ||
      data.length > 5 * 1024 ** 2 ||
      data.toString('ascii', 12, 16) !== 'IHDR'
    )
      throw Error('Invalid reference photo dimensions.');
    const ref = { number, role, image: data };
    if (instruction !== undefined) ref.instruction = instruction.trim();
    return ref;
  });
}

export async function start(
  backend = openai,
  config = {},
  googleBackend = google,
  grokBackend = grok,
) {
  const providers = new Map([
    ['openai', backend],
    ['google', googleBackend],
    ['grok', grokBackend],
  ]);
  const checking = new Map();
  const preferences = config.providerPaths ?? paths;
  let choosing = false;
  const token = randomBytes(32).toString('hex');
  let active = null,
    progress = '';
  const authorize = accessPolicy(config, token);
  const lifetime = new AbortController();
  const servers = [];
  let sessions = 0,
    quitTimer;
  function close() {
    if (lifetime.signal.aborted) return;
    clearTimeout(quitTimer);
    lifetime.abort();
    active?.abort();
    for (const server of servers) {
      server.close();
      server.closeAllConnections();
    }
  }
  const handle = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (config.tailHost) res.setHeader('X-Inpaint-Sharing', 'enabled');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    function reply(code, data, type = 'text/plain') {
      if (!res.destroyed) res.writeHead(code, { 'Content-Type': type }).end(data);
    }
    try {
      const route = routeFor(req, config);
      if (!route) return reply(403, 'Forbidden');
      if (req.method === 'GET' && Object.hasOwn(files, req.url)) {
        const file = files[req.url];
        return reply(
          200,
          await readFile(new URL('web/' + file, import.meta.url)),
          types[file.split('.').pop()],
        );
      }
      if (authorize(route, req, reply) !== true) return;
      // A live response tracks the browser even when background timers are
      // suspended. Only arm the timer after an authenticated editor connects.
      if (req.method === 'GET' && req.url === '/session') {
        if (route !== 'local' || !config.autoQuitMs) return reply(204, '');
        clearTimeout(quitTimer);
        sessions++;
        res.once('close', () => {
          if (--sessions === 0 && !lifetime.signal.aborted)
            quitTimer = setTimeout(close, config.autoQuitMs);
        });
        res.writeHead(200, { 'Content-Type': 'text/plain', Connection: 'close' });
        res.write('open\n');
        return;
      }
      const settings = /^\/provider\/(openai|google)\/(settings|browse|reset)$/.exec(req.url);
      if (settings) {
        if (route !== 'local') return reply(403, 'Forbidden');
        const [, name, action] = settings;
        const provider = providers.get(name);
        const key = name === 'openai' ? 'codex' : 'agy';
        if (action === 'settings' && req.method === 'GET') {
          return reply(
            200,
            JSON.stringify({
              manual: preferences.saved(key),
              detected: provider.currentPath?.() ?? '',
              executable: key + (process.platform === 'win32' ? '.exe' : ''),
            }),
            'application/json',
          );
        }
        if (req.method !== 'POST' || action === 'settings') return reply(405, 'Method not allowed');
        if (active || choosing || checking.size)
          return reply(409, 'Wait for the current operation to finish.');
        choosing = true;
        try {
          if (action === 'browse') {
            if (!(await preferences.browse(key, lifetime.signal))) return reply(204, '');
          } else await preferences.reset(key);
          provider.invalidate?.();
          return reply(200, 'OK');
        } finally {
          choosing = false;
        }
      }
      if (choosing && (req.url.startsWith('/ready') || req.url === '/edit'))
        return reply(409, 'Wait for the current operation to finish.');
      if (req.method === 'GET' && (req.url === '/ready' || req.url.startsWith('/ready?'))) {
        const name = new URL(req.url, 'http://localhost').searchParams.get('provider') ?? 'openai';
        if (!providers.has(name)) return reply(400, 'Unknown provider.');
        if (!checking.has(name))
          checking.set(
            name,
            providers
              .get(name)
              .check(lifetime.signal)
              .finally(() => checking.delete(name)),
          );
        const status = await checking.get(name);
        if (status?.desktop) res.setHeader('X-Inpaint-Helper', 'desktop');
        if (status?.modelsOnly) {
          res.setHeader('X-Inpaint-Check', 'models');
          return reply(200, 'Models available');
        }
        return reply(200, 'Connected');
      }
      if (req.method === 'GET' && req.url === '/status') return reply(200, progress);
      if (
        req.method !== 'POST' ||
        req.url !== '/edit' ||
        req.headers['content-type'] !== 'application/json'
      )
        return reply(404, 'Not found');
      const length = Number(req.headers['content-length']);
      if (!Number.isSafeInteger(length) || length > 40 * 1024 ** 2)
        return reply(413, 'Use a smaller mask.');
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks));
      const name = body.provider === undefined ? 'openai' : body.provider;
      if (!providers.has(name)) return reply(400, 'Unknown provider.');
      let references;
      try {
        references = decodeReferences(body.references);
      } catch (e) {
        return reply(400, e.message);
      }
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt && !references.some(isGuided))
        return reply(400, 'Describe the edit or choose a reference role.');
      if (prompt.length > 1800) return reply(400, 'Keep the description under 1,801 characters.');
      const photo = decode(body.photo),
        mask = decode(body.mask);
      if (!photo.subarray(16, 24).equals(mask.subarray(16, 24)))
        return reply(400, 'Crop size mismatch.');
      // The local picker may have opened while this request was uploading.
      if (choosing) return reply(409, 'Wait for the current operation to finish.');
      if (active) return reply(409, 'An edit is already in progress.');
      const controller = new AbortController();
      active = controller;
      progress = {
        openai: 'Connecting to Codex',
        google: 'Connecting to Antigravity',
        grok: 'Connecting to Grok',
      }[name];
      res.on('close', () => {
        if (!res.writableEnded) controller.abort();
      });
      try {
        const image = await providers.get(name).edit({
          photo,
          mask,
          references,
          prompt,
          signal: controller.signal,
          onProgress: (msg) => {
            progress = msg;
          },
        });
        reply(200, image, image.subarray(0, 8).equals(pngHeader) ? 'image/png' : 'image/jpeg');
      } finally {
        active = null;
        progress = '';
      }
    } catch (e) {
      reply(500, e.message);
    }
  };
  async function listen(ip, port) {
    const server = createServer(handle);
    await new Promise((resolve, reject) => server.once('error', reject).listen(port, ip, resolve));
    servers.push(server);
    return server.address().port;
  }
  const port = await listen('127.0.0.1', config.port ?? 0);
  const base = 'http://127.0.0.1:' + port;
  for (const ip of config.lan ?? []) {
    try {
      await listen(ip, port);
    } catch (e) {
      console.error('Cannot start Inpaint on', ip, e.message);
    }
  }
  config.lan = servers.slice(1).map((s) => s.address().address);
  return {
    url: base + '/#' + token,
    close,
    signal: lifetime.signal,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const launcher = process.argv.includes('--launcher');
  const open = process.argv.includes('--open');
  const autoQuit = process.platform === 'win32' && (launcher || open);
  const config = process.platform === 'darwin' && launcher ? await networkSettings() : {};
  if (autoQuit) config.autoQuitMs = 5000;
  const app = await start(undefined, config);
  const chinese = Intl.DateTimeFormat().resolvedOptions().locale.startsWith('zh');
  if (!launcher) {
    console.log(
      chinese
        ? 'Inpaint 已启动。请保持此窗口打开。按 Ctrl+C 停止。'
        : 'Inpaint is running. Keep this window open and press Ctrl+C to stop.',
    );
    if (autoQuit)
      console.log(
        chinese
          ? '关闭最后一个编辑器标签页后，Inpaint 将在 5 秒后退出。'
          : 'Inpaint quits 5 seconds after you close the last editor tab.',
      );
    console.log(
      chinese ? '请在浏览器中打开下方链接。请勿分享此链接。' : 'Private editor link (do not share)',
    );
  }
  console.log(app.url);
  if (open && process.env.INPAINT_NO_BROWSER !== '1') {
    const [command, ...args] =
      process.platform === 'win32'
        ? [join(process.env.SystemRoot, 'System32', 'rundll32.exe'), 'url.dll,FileProtocolHandler']
        : [process.platform === 'darwin' ? 'open' : 'xdg-open'];
    const browser = spawn(command, [...args, app.url], { stdio: 'ignore', windowsHide: true });
    browser.on('error', () =>
      console.log(chinese ? '请在浏览器中打开上方链接。' : 'Open the link above in your browser.'),
    );
    browser.unref();
  }
  process.once('SIGINT', app.close);
  process.once('SIGTERM', app.close);
  if (launcher) {
    app.signal.addEventListener('abort', () => process.stdin.destroy(), { once: true });
    process.stdin.resume();
    process.stdin.once('end', app.close);
  }
}
