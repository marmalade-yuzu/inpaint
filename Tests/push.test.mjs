import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { start } from '../server.mjs';

const tailHost = 'host.example.ts.net:8447';
const owner = 'owner@example.com';
const endpoint = 'https://web.push.apple.com/Qexample';
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function device(suffix = '') {
  return {
    endpoint: endpoint + suffix,
    keys: {
      p256dh: createECDH('prime256v1').generateKeys().toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
  };
}

async function setup(t) {
  const jobsDir = await mkdtemp(join(tmpdir(), 'inpaint-push-'));
  const sent = [],
    replies = new Map();
  let server, tail, local;
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network request'));
  t.after(async () => {
    server?.close();
    await rm(jobsDir, { recursive: true, force: true, maxRetries: 3 });
  });

  async function restart(login = owner) {
    server?.close();
    server = await start(
      {
        async edit({ photo, prompt, signal }) {
          if (prompt === 'failure') throw Error('Private provider error');
          if (prompt === 'cancel') await once(signal, 'abort');
          return photo;
        },
      },
      {
        jobsDir,
        tailHost,
        login,
        lanName: 'host.local',
        notify() {},
        async pushFetch(url, options) {
          sent.push({ url: String(url), ...options });
          return new Response(null, { status: replies.get(String(url)) ?? 201 });
        },
      },
    );
    local = { authorization: 'Bearer ' + new URL(server.url).hash.slice(1) };
    tail = {
      host: tailHost,
      'tailscale-user-login': login,
      'x-forwarded-proto': 'https',
      'x-inpaint': '1',
    };
  }
  await restart();

  // Send all requests to the test server on loopback, simulating the proxy's headers.
  async function send(path, body, method = body ? 'POST' : 'GET', auth = tail) {
    const headers = { ...auth };
    let data;
    if (body) {
      const form = body instanceof FormData;
      const response = new Response(form ? body : JSON.stringify(body));
      data = Buffer.from(await response.arrayBuffer());
      headers['content-type'] = form ? response.headers.get('content-type') : 'application/json';
      headers['content-length'] = data.length;
    }
    const req = request(new URL(path, server.url), { headers, method });
    req.end(data);
    const [res] = await once(req, 'response');
    const chunks = [];
    for await (const chunk of res) chunks.push(chunk);
    return { status: res.statusCode, text: Buffer.concat(chunks).toString() };
  }
  async function pair() {
    const { code } = JSON.parse((await send('/devices', null, 'POST', local)).text);
    const host = 'host.local:' + new URL(server.url).port;
    const token = await send('/pair', null, 'POST', { host, 'x-inpaint-code': code });
    assert.equal(token.status, 200);
    return { host, authorization: 'Bearer ' + token.text };
  }
  async function subscribe(subscription) {
    const response = await send('/push/subscription', { subscription, language: 'zh-CN' });
    assert.equal(response.status, 204, response.text);
  }
  async function edit(prompt, auth = tail) {
    const body = new FormData();
    body.set('base', new Blob([Buffer.from(png, 'base64')], { type: 'image/png' }), 'base.png');
    body.set(
      'edit',
      JSON.stringify({
        provider: 'openai',
        photo: png,
        mask: png,
        filename: 'private-photo.png',
        prompt,
        box: { x: 0, y: 0, w: 1, h: 1 },
        whole: true,
        strokes: [],
        notify: false,
      }),
    );
    const response = await send('/jobs', body, 'POST', auth);
    assert.equal(response.status, 202, response.text);
    const path = '/jobs/' + JSON.parse(response.text).id;
    if (prompt === 'cancel') await send(path + '/cancel', null, 'POST', auth);
    const expected =
      prompt === 'failure' ? 'failed' : prompt === 'cancel' ? 'cancelled' : 'completed';
    await t.waitFor(
      async () => {
        const job = await send(path, null, 'GET', auth);
        assert.equal(JSON.parse(job.text).status, expected);
      },
      { interval: 10 },
    );
  }
  return { sent, replies, restart, send, pair, subscribe, edit, local, tail };
}

test('only the authenticated HTTPS editor can register valid Web Push subscriptions', async (t) => {
  const { send, pair, local, tail, sent } = await setup(t);
  const subscription = device();
  for (const auth of [
    local,
    await pair(),
    { ...tail, 'x-inpaint': '' },
    { ...tail, origin: 'https://elsewhere.invalid' },
  ]) {
    assert.equal((await send('/push/key', null, 'GET', auth)).status, 403);
    assert.equal(
      (await send('/push/subscription', { subscription, language: 'en' }, 'POST', auth)).status,
      403,
    );
  }
  for (const bad of [
    { ...subscription, endpoint: 'http://web.push.apple.com/Qexample' },
    { ...subscription, endpoint: 'https://web.push.apple.com.example.org/Qexample' },
    { ...subscription, endpoint: 'https://127.0.0.1/Qexample' },
    { ...subscription, endpoint: 'https://web.push.apple.com:8080/Qexample' },
    { ...subscription, endpoint: 'https://user@web.push.apple.com/Qexample' },
    { ...subscription, keys: { ...subscription.keys, auth: 'invalid' } },
    { ...subscription, keys: { ...subscription.keys, auth: [subscription.keys.auth] } },
    { ...subscription, keys: { ...subscription.keys, p256dh: 'invalid' } },
  ]) {
    assert.equal(
      (await send('/push/subscription', { subscription: bad, language: 'en' })).status,
      400,
    );
  }
  assert.ok((await send('/push/test', { endpoint })).status >= 400);
  assert.equal((await send('/push/subscription', { padding: 'x'.repeat(8192) })).status, 413);
  assert.deepEqual(sent, []);
});

test('push settings survive restart and deliver once per device only for the subscribed owner', async (t) => {
  const { send, subscribe, restart, edit, sent, local, pair } = await setup(t);
  const publicKey = JSON.parse((await send('/push/key')).text).publicKey;
  assert.equal(Buffer.from(publicKey, 'base64url').length, 65);
  const ipad = device(),
    phone = device('Phone');
  await subscribe(ipad);
  await subscribe(ipad);
  await subscribe(phone);
  await edit('local', local);
  await edit('lan', await pair());
  await edit('cancel');
  await restart('different@example.com');
  await edit('other account');
  assert.deepEqual(sent, []);
  await restart();
  assert.equal(JSON.parse((await send('/push/key')).text).publicKey, publicKey);
  await edit('private prompt');
  await t.waitFor(() => assert.equal(sent.length, 2));
  assert.deepEqual(sent.map((push) => push.url).sort(), [ipad.endpoint, phone.endpoint]);
  assert.equal((await send('/push/subscription', { endpoint }, 'DELETE')).status, 204);
  await edit('failure');
  await t.waitFor(() => assert.equal(sent.length, 3));
  assert.equal(sent[2].url, phone.endpoint);
  for (const push of sent) {
    const headers = new Headers(push.headers);
    assert.equal(push.method, 'POST');
    assert.equal(push.redirect, 'error');
    assert.equal(headers.get('content-encoding'), 'aes128gcm');
    assert.match(headers.get('authorization'), /^vapid t=.+,\s*k=/);
    assert.ok(Number(headers.get('ttl')) > 0);
    assert.ok(Buffer.from(push.body).length > 86);
    assert.doesNotMatch(
      Buffer.from(push.body).toString(),
      /private prompt|private-photo|provider error/i,
    );
  }
});

test('test push requires a live subscription and expired destinations are retired', async (t) => {
  const { send, subscribe, edit, replies, sent } = await setup(t);
  await subscribe(device());
  assert.equal((await send('/push/test', { endpoint })).status, 204);
  assert.equal(sent.length, 1);
  replies.set(endpoint, 503);
  await edit('temporary push failure');
  await t.waitFor(() => assert.equal(sent.length, 2));
  replies.set(endpoint, 410);
  await edit('expired subscription');
  await t.waitFor(() => assert.equal(sent.length, 3));
  await edit('another');
  assert.equal(sent.length, 3);
});
