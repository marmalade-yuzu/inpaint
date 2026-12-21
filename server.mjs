import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { accessPolicy, networkSettings, routeFor } from './network.mjs';
import { check, edit, pngHeader } from './codex.mjs';

const files = {
  '/': 'index.html',
  '/style.css': 'style.css',
  '/app.js': 'app.js',
  '/pixels.js': 'pixels.js',
};
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
function decode(value) {
  const png = Buffer.from(value, 'base64');
  if (!png.subarray(0, 8).equals(pngHeader) || png.length < 24)
    throw new Error('Invalid PNG crop.');
  return png;
}

export async function start(backend = { check, edit }, config = {}) {
  const token = randomBytes(32).toString('hex');
  let active = null,
    progress = '',
    checking;
  const authorize = accessPolicy(config, token);
  const handle = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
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
      if (req.method === 'GET' && req.url === '/ready') {
        checking ??= backend.check().finally(() => (checking = null));
        await checking;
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
      const prompt = body.prompt?.trim();
      if (!prompt || prompt.length > 1800) return reply(400, 'Enter an edit description.');
      const photo = decode(body.photo),
        mask = decode(body.mask);
      if (!photo.subarray(16, 24).equals(mask.subarray(16, 24)))
        return reply(400, 'Crop size mismatch.');
      if (active) return reply(409, 'An edit is already in progress.');
      const controller = new AbortController();
      active = controller;
      progress = 'Connecting to Codex';
      res.on('close', () => {
        if (!res.writableEnded) controller.abort();
      });
      try {
        const image = await backend.edit({
          photo,
          mask,
          prompt,
          signal: controller.signal,
          onProgress: (msg) => {
            progress = msg;
          },
        });
        reply(200, image, 'image/png');
      } finally {
        active = null;
        progress = '';
      }
    } catch (e) {
      reply(500, e.message);
    }
  };
  const servers = [];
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
    close: () => {
      active?.abort();
      for (const server of servers) {
        server.close();
        server.closeAllConnections();
      }
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = await start(
    undefined,
    process.argv.includes('--launcher') ? await networkSettings() : {},
  );
  console.log(app.url);
  process.once('SIGINT', app.close);
  process.once('SIGTERM', app.close);
  if (process.argv.includes('--launcher')) {
    process.stdin.resume();
    process.stdin.once('end', app.close);
  }
}
