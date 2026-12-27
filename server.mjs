import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { accessPolicy, networkSettings, routeFor } from './network.mjs';
import { appData, paths } from './provider-paths.mjs';
import { openJobs } from './jobs.mjs';
import { notifyCompletion } from './notify.mjs';
import { pngHeader } from './images.mjs';
import { presets, isGuided } from './web/presets.js';
import * as openai from './codex.mjs';
import * as google from './antigravity.mjs';
import * as grok from './grok.mjs';

const files = {
  '/': 'index.html',
  '/style.css': 'style.css',
  '/app.js': 'app.js',
  '/tasks.js': 'tasks.js',
  '/push.js': 'push.js',
  '/sw.js': 'sw.js',
  '/manifest.webmanifest': 'manifest.webmanifest',
  '/apple-touch-icon.png': 'apple-touch-icon.png',
  '/icon-192.png': 'icon-192.png',
  '/icon-512.png': 'icon-512.png',
  '/input.js': 'input.js',
  '/language.js': 'language.js',
  '/presets.js': 'presets.js',
  '/tour.js': 'tour.js',
  '/pixels.js': 'pixels.js',
};
const connecting = {
  openai: 'Connecting to Codex',
  google: 'Connecting to Antigravity',
  grok: 'Connecting to Grok',
};
const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  webmanifest: 'application/manifest+json',
  png: 'image/png',
};
function decode(value) {
  if (typeof value !== 'string') throw Error('Expected a PNG image.');
  return validatePNG(Buffer.from(value, 'base64'));
}

function validatePNG(png) {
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

function editInput(body, legacy = false) {
  const references = decodeReferences(body.references);
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt && !references.some(isGuided))
    throw Error('Describe the edit or choose a reference role.');
  if (prompt.length > 1800) throw Error('Keep the description under 1,801 characters.');
  let photo, mask;
  try {
    photo = decode(body.photo);
    mask = decode(body.mask);
  } catch (e) {
    if (legacy) e.status = 500;
    throw e;
  }
  if (!photo.subarray(16, 24).equals(mask.subarray(16, 24))) throw Error('Crop size mismatch.');
  return { photo, mask, references, prompt };
}

function imageType(image) {
  return image.subarray(0, 8).equals(pngHeader) ? 'image/png' : 'image/jpeg';
}

// Local and Tailscale logins have stable identities. A paired browser needs
// both a current pairing and its own random key to recover past tasks.
function taskOwner(route, req) {
  if (route === 'local') return 'local';
  const key =
    route === 'tail'
      ? req.headers['tailscale-user-login']
      : req.headers['x-inpaint-library'] || req.headers.authorization;
  return route + ':' + createHash('sha256').update(key).digest('hex');
}

async function taskUpload(req) {
  const form = await new Response(req, {
    headers: {
      'Content-Type': req.headers['content-type'],
    },
  }).formData();
  const base = form.get('base'),
    json = form.get('edit');
  if (
    !(base instanceof File) ||
    typeof json !== 'string' ||
    Buffer.byteLength(json) > 48 * 1024 ** 2
  )
    throw Error('Use a smaller mask.');
  const png = validatePNG(Buffer.from(await base.slice(0, 24).arrayBuffer()));
  const width = png.readUInt32BE(16),
    height = png.readUInt32BE(20);
  const input = JSON.parse(json);
  const { box, whole, filename, strokes } = input;
  if (
    !width ||
    !height ||
    width * height > 64e6 ||
    Math.max(width, height) > 16384 ||
    png.toString('ascii', 12, 16) !== 'IHDR' ||
    typeof filename !== 'string' ||
    filename.length > 512 ||
    typeof whole !== 'boolean' ||
    !box ||
    ![box.x, box.y, box.w, box.h].every(Number.isSafeInteger) ||
    box.x < 0 ||
    box.y < 0 ||
    box.w < 1 ||
    box.h < 1 ||
    box.x + box.w > width ||
    box.y + box.h > height ||
    (whole && (box.w !== width || box.h !== height)) ||
    !Array.isArray(strokes) ||
    !strokes.every(
      (s) =>
        typeof s?.erase === 'boolean' &&
        Array.isArray(s.points) &&
        s.points.every(
          (point) =>
            Array.isArray(point) &&
            point.length === 3 &&
            point.every(Number.isFinite) &&
            point[2] > 0,
        ),
    )
  )
    throw Error('Invalid task input.');
  return { base, input };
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
    progress = '',
    legacyOwner;
  let sessions = 0,
    quitTimer,
    watched = false,
    uploads = 0;
  const jobs = await openJobs(config.jobsDir ?? join(appData, 'tasks'), {
    edit: (input, signal, onProgress) => {
      onProgress(connecting[input.provider]);
      return providers.get(input.provider).edit({ ...editInput(input), signal, onProgress });
    },
    notify: config.notify ?? notifyCompletion,
    tailHost: config.tailHost,
    pushFetch: config.pushFetch,
    idle: scheduleQuit,
  });
  const authorize = accessPolicy(config, token);
  const lifetime = new AbortController();
  const servers = [];
  function scheduleQuit() {
    clearTimeout(quitTimer);
    if (watched && !sessions && !uploads && !jobs.isBusy() && !lifetime.signal.aborted)
      quitTimer = setTimeout(close, config.autoQuitMs);
  }
  function close() {
    if (lifetime.signal.aborted) return;
    clearTimeout(quitTimer);
    lifetime.abort();
    active?.abort();
    jobs.close();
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
        watched = true;
        sessions++;
        res.once('close', () => {
          sessions--;
          scheduleQuit();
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
        if (active || uploads || jobs.isBusy() || choosing || checking.size)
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
      const owner = taskOwner(route, req);
      const json = (status, data) => reply(status, JSON.stringify(data), 'application/json');
      if (req.url.startsWith('/push/')) {
        if (route !== 'tail') return reply(403, 'Forbidden');
        const { push } = jobs;
        if (req.url === '/push/key' && req.method === 'GET')
          return json(200, { publicKey: push.publicKey });
        if (!['/push/subscription', '/push/test'].includes(req.url)) return reply(404, 'Not found');
        if (req.method !== 'POST' && !(req.method === 'DELETE' && req.url === '/push/subscription'))
          return reply(405, 'Method not allowed');
        if (Number(req.headers['content-length']) > 8192)
          return reply(413, 'Invalid subscription.');
        if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
          return reply(400, 'Invalid subscription.');
        let body;
        try {
          const chunks = [];
          let bytes = 0;
          for await (const chunk of req.iterator({ destroyOnReturn: false })) {
            bytes += chunk.length;
            if (bytes > 8192) return reply(413, 'Invalid subscription.');
            chunks.push(chunk);
          }
          body = JSON.parse(Buffer.concat(chunks));
        } catch {
          return reply(400, 'Invalid subscription.');
        }
        if (req.method === 'POST' && req.url === '/push/subscription') {
          if (!push.subscribe(owner, body?.subscription, body?.language))
            return reply(400, 'Invalid subscription.');
        } else {
          if (typeof body?.endpoint !== 'string') return reply(400, 'Invalid subscription.');
          if (req.method === 'DELETE') push.unsubscribe(owner, body.endpoint);
          else if (!(await push.test(owner, body.endpoint))) return reply(502, 'Test push failed.');
        }
        return reply(204, '');
      }
      if (req.url === '/jobs' && req.method === 'GET') {
        jobs.recover();
        return json(200, jobs.list(owner));
      }
      if (req.url === '/jobs' && req.method === 'POST') {
        if (choosing || active) return reply(409, 'Wait for the current operation to finish.');
        // Multipart parsing buffers the original image. Bound both concurrent
        // uploads and the number of outstanding provider requests.
        if (uploads >= 2 || jobs.count() + uploads >= 8)
          return reply(429, 'The queue is full. Try again shortly.');
        const length = Number(req.headers['content-length']);
        if (!Number.isSafeInteger(length) || length > 310 * 1024 ** 2)
          return reply(413, 'Use a smaller mask.');
        if (!req.headers['content-type']?.startsWith('multipart/form-data;'))
          return reply(400, 'Invalid task input.');
        clearTimeout(quitTimer);
        uploads++;
        try {
          let upload;
          try {
            upload = await taskUpload(req);
            if (!providers.has(upload.input.provider)) return reply(400, 'Unknown provider.');
            upload.input.prompt = editInput(upload.input).prompt;
          } catch (e) {
            return reply(
              400,
              e instanceof SyntaxError || e instanceof TypeError
                ? 'Invalid task input.'
                : e.message,
            );
          }
          const { base, input } = upload;
          const language =
            route === 'local' && input.notify === true
              ? input.language === 'zh-CN'
                ? 'zh-CN'
                : 'en'
              : null;
          return json(202, await jobs.submit(owner, input, base, language));
        } finally {
          uploads--;
          scheduleQuit();
        }
      }
      const task = /^\/jobs\/([0-9a-f-]{36})(?:\/(base|input|result|cancel|seen))?$/.exec(req.url);
      if (task) {
        const [, id, action] = task;
        const job = jobs.find(owner, id);
        if (!job) return reply(404, 'Task not found.');
        if (req.method === 'DELETE' && !action) {
          if (!(await jobs.remove(owner, id))) return reply(409, 'Cancel this task first.');
          return reply(204, '');
        }
        if (req.method === 'POST' && action === 'cancel') {
          jobs.cancel(owner, id);
          return json(200, jobs.find(owner, id));
        }
        if (req.method === 'POST' && action === 'seen') {
          jobs.seen(owner, id);
          return reply(204, '');
        }
        if (req.method !== 'GET') return reply(405, 'Method not allowed');
        if (!action) return json(200, job);
        if (action === 'result' && job.status === 'completed') {
          const image = await readFile(jobs.path(id, action));
          return reply(200, image, imageType(image));
        }
        if (action === 'base' || action === 'input') {
          res.setHeader('Content-Type', action === 'base' ? 'image/png' : 'application/json');
          return await pipeline(createReadStream(jobs.path(id, action)), res);
        }
        return reply(404, 'Not found');
      }
      if (req.method === 'GET' && req.url === '/status')
        return reply(200, legacyOwner === owner ? progress : '');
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
      let input;
      try {
        input = editInput(body, true);
      } catch (e) {
        return reply(e.status ?? 400, e.message);
      }
      // Preserve the synchronous API for existing clients.
      if (choosing) return reply(409, 'Wait for the current operation to finish.');
      if (active || uploads || jobs.isBusy()) return reply(409, 'An edit is already in progress.');
      legacyOwner = owner;
      const controller = new AbortController();
      active = controller;
      progress = connecting[name];
      res.on('close', () => {
        if (!res.writableEnded) controller.abort();
      });
      try {
        const image = await providers.get(name).edit({
          ...input,
          signal: controller.signal,
          onProgress: (msg) => {
            progress = msg;
          },
        });
        reply(200, image, imageType(image));
      } finally {
        active = null;
        progress = '';
      }
    } catch (e) {
      reply(
        500,
        req.url.startsWith('/jobs') || req.url.startsWith('/push/')
          ? 'Could not process this task.'
          : e.message,
      );
    }
  };
  async function listen(ip, port) {
    const server = createServer(handle);
    await new Promise((resolve, reject) => server.once('error', reject).listen(port, ip, resolve));
    servers.push(server);
    return server.address().port;
  }
  const port = await listen('127.0.0.1', config.port ?? 0).catch((error) => {
    close();
    throw error;
  });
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
          ? '关闭最后一个编辑器标签页后，Inpaint 会等所有任务结束再过 5 秒退出。'
          : 'After the last tab closes, Inpaint quits once all tasks have finished and 5 seconds have passed.',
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
