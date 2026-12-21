import test from 'node:test';
import assert from 'node:assert/strict';
import { routeFor, accessPolicy } from '../network.mjs';

const config = {
  lan: ['192.168.5.10'],
  lanName: 'host.local',
  lanPrefix: '192.168.5.',
  login: 'owner@example.com',
  tailHost: 'host.example.ts.net:8447',
};
const lanSocket = { localAddress: '192.168.5.10', remoteAddress: '192.168.5.11', localPort: 8098 };
const localSocket = { localAddress: '127.0.0.1', remoteAddress: '127.0.0.1', localPort: 8098 };
const tailHeaders = {
  host: config.tailHost,
  'x-forwarded-proto': 'https',
  'tailscale-user-login': config.login,
};

test('forwarded identity is only trusted on loopback for the configured HTTPS host', () => {
  const route = (headers, socket = localSocket) => routeFor({ headers, socket }, config);
  assert.equal(route(tailHeaders), 'tail');
  assert.equal(route({ ...tailHeaders, 'tailscale-user-login': 'guest@example.com' }), null);
  assert.equal(route({ ...tailHeaders, 'tailscale-user-login': undefined }), null);
  assert.equal(route({ ...tailHeaders, 'x-forwarded-proto': 'http' }), null);
  assert.equal(route({ ...tailHeaders, origin: 'https://untrusted.example' }), null);
  assert.equal(route(tailHeaders, lanSocket), null);
  assert.equal(route({ ...tailHeaders, host: '192.168.5.10:8098' }, lanSocket), 'lan');
  assert.equal(route({ host: 'host.local:8098' }, lanSocket), 'lan');
  assert.equal(route({ host: 'host.local:8098' }, localSocket), 'lan');
  assert.equal(route({ host: '127.0.0.1:8098' }, lanSocket), null);
  assert.equal(
    route({ host: 'host.local:8098' }, { ...lanSocket, remoteAddress: '192.168.6.10' }),
    null,
  );
});

test('pairing requires the local owner, allows one use and expires', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  const auth = accessPolicy(config, 'local-key');
  const call = (route, url, headers = {}) =>
    auth(route, { url, headers, method: 'POST', socket: localSocket }, (status, data) => ({
      status,
      data,
    }));
  const create = () =>
    JSON.parse(call('local', '/devices', { authorization: 'Bearer local-key' }).data).code;
  const pair = (code) => call('lan', '/pair', { 'x-inpaint-code': code });
  assert.equal(call('lan', '/devices', { authorization: 'Bearer local-key' }).status, 401);
  assert.equal(call('local', '/devices').status, 403);
  assert.equal(call('tail', '/edit').status, 403);
  assert.equal(call('tail', '/edit', { 'x-inpaint': '1' }), true);
  const code = create();
  const session = pair(code);
  assert.equal(session.status, 200);
  assert.equal(pair(code).status, 401);
  const headers = { authorization: 'Bearer ' + session.data };
  assert.equal(call('lan', '/edit', headers), true);
  assert.equal(call('local', '/devices', headers).status, 403);
  const stale = create();
  t.mock.timers.tick(300001);
  assert.equal(pair(stale).status, 401);
  const limited = create();
  for (let i = 0; i < 5; i++) assert.equal(pair('invalid').status, 401);
  assert.equal(pair(limited).status, 401);
  t.mock.timers.tick(12 * 3600000);
  assert.equal(call('lan', '/edit', headers).status, 401);
});
