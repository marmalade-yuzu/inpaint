import { randomBytes, randomInt } from 'node:crypto';
import { networkInterfaces, homedir } from 'node:os';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function networkSettings() {
  const file = join(homedir(), 'Library', 'Application Support', 'Inpaint', 'network.json');
  let config;
  try {
    config = JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw e;
  }
  if (
    !/^192\.168\.\d{1,3}\.$/.test(config.lanPrefix) ||
    !/^[a-z0-9.-]+\.ts\.net:\d+$/.test(config.tailHost) ||
    !config.login ||
    !Number.isInteger(config.port) ||
    config.port < 1024 ||
    config.port > 65535
  )
    throw Error('Invalid Inpaint network settings.');
  const lan = Object.entries(networkInterfaces())
    .filter(([name]) => /^en\d+$/.test(name))
    .flatMap(([, items]) =>
      items
        .filter((i) => i.family === 'IPv4' && i.address.startsWith(config.lanPrefix))
        .map((i) => i.address),
    );
  return { ...config, lan: [...new Set(lan)] };
}

// Determine the route from the actual listening socket before consulting headers.
// Tailscale Serve terminates TLS and supplies identity only over loopback.
export function routeFor(req, config) {
  const { localAddress, remoteAddress, localPort } = req.socket;
  const { host, origin } = req.headers;
  const direct = host === localAddress + ':' + localPort;
  const loopback = localAddress === '127.0.0.1' && remoteAddress === '127.0.0.1';
  if (loopback && config.tailHost && host === config.tailHost) {
    if (
      !config.login ||
      req.headers['tailscale-user-login'] !== config.login ||
      req.headers['x-forwarded-proto'] !== 'https' ||
      (origin && origin !== 'https://' + host)
    )
      return null;
    return 'tail';
  }
  if (origin && origin !== 'http://' + host) return null;
  if (loopback && direct) return 'local';
  // Bonjour can resolve this Mac's own .local name to 127.0.0.1.
  const lanAlias = config.lanName && host === config.lanName + ':' + localPort;
  if (loopback && lanAlias) return 'lan';
  if (
    config.lan?.includes(localAddress) &&
    remoteAddress.startsWith(config.lanPrefix) &&
    (direct || lanAlias)
  )
    return 'lan';
  return null;
}

export function accessPolicy(config, token) {
  let code,
    expires = 0,
    attempts = 0;
  const sessions = new Map();
  return function authorize(route, req, reply) {
    const { url, method, headers, socket } = req;
    if (route === 'lan' && method === 'POST' && url === '/pair') {
      if (!code || Date.now() >= expires || attempts >= 5)
        return reply(401, 'Request a new code from Devices on the Mac.');
      attempts++;
      if (headers['x-inpaint-code'] !== code)
        return reply(401, 'Incorrect code. Please try again.');
      code = null;
      const session = randomBytes(32).toString('hex');
      for (const [key, until] of sessions) if (until <= Date.now()) sessions.delete(key);
      sessions.set('Bearer ' + session, Date.now() + 12 * 60 * 60 * 1000);
      return reply(200, session);
    }
    if (route === 'lan' && !(sessions.get(headers.authorization) > Date.now()))
      return reply(401, 'Pair this device.');
    if (route === 'local' && headers.authorization !== 'Bearer ' + token)
      return reply(403, 'Open this page from the Inpaint launcher.');
    // Cross-origin pages cannot send a custom header without a successful preflight.
    if (route === 'tail' && headers['x-inpaint'] !== '1')
      return reply(403, 'Use the Inpaint editor.');
    if (route === 'local' && method === 'POST' && url === '/devices') {
      if (!config.tailHost) return reply(404, 'Network sharing is disabled.');
      code = String(randomInt(100000000)).padStart(8, '0');
      attempts = 0;
      expires = Date.now() + 300000;
      return reply(
        200,
        JSON.stringify({
          code,
          tail: 'https://' + config.tailHost + '/',
          lan: config.lan.map((ip) => 'http://' + ip + ':' + socket.localPort + '/'),
        }),
        'application/json',
      );
    }
    return true;
  };
}
