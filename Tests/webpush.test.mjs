import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { webcrypto } from 'node:crypto';
import { webPush } from '../webpush.mjs';

const { subtle } = webcrypto;
const bytes = (s) => Buffer.from(s, 'base64url');
const decode = (s) => JSON.parse(bytes(s));
const curve = { name: 'ECDH', namedCurve: 'P-256' };

// Model a subscribed user agent using Web Crypto, independently of the sender.
async function receive(body, receiver, subscription) {
  const salt = body.subarray(0, 16);
  assert.equal(body.readUInt32BE(16), 4096);
  assert.equal(body[20], 65);
  assert(body.length <= 4096);
  const sender = body.subarray(21, 86);
  const key = await subtle.importKey('raw', sender, curve, false, []);
  const shared = await subtle.deriveBits({ name: 'ECDH', public: key }, receiver.privateKey, 256);
  async function derive(secret, salt, info, length) {
    const input = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
    return subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, input, length);
  }
  const { auth, p256dh } = subscription.keys;
  const context = Buffer.concat([Buffer.from('WebPush: info\0'), bytes(p256dh), sender]);
  const ikm = await derive(shared, bytes(auth), context, 256);
  const cek = await derive(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 128);
  const iv = await derive(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 96);
  const cipher = await subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = Buffer.from(
    await subtle.decrypt({ name: 'AES-GCM', iv }, cipher, body.subarray(86)),
  );
  assert.equal(plain.at(-1), 2);
  return JSON.parse(plain.subarray(0, -1));
}

test('the subscribed device can read the payload and the service can verify the VAPID identity', async (t) => {
  const db = new DatabaseSync(':memory:');
  const host = 'example.test.ts.net:8447';
  const sent = [];
  const push = webPush(db, host, async (url, options) => {
    sent.push({ url, ...options });
    return new Response(null, { status: 201 });
  });
  t.after(() => {
    push.close();
    db.close();
  });
  const receiver = await subtle.generateKey(curve, true, ['deriveBits']);
  const subscription = {
    endpoint: 'https://web.push.apple.com/test',
    keys: {
      p256dh: Buffer.from(await subtle.exportKey('raw', receiver.publicKey)).toString('base64url'),
      auth: Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
    },
  };
  assert(push.subscribe('owner', subscription, 'zh-CN'));
  push.notify('owner', 'completed');
  push.notify('owner', 'failed');
  assert.equal(sent.length, 2);
  const [success, failure] = sent;
  assert.equal(success.redirect, 'error');
  assert.notDeepEqual(success.body.subarray(0, 86), failure.body.subarray(0, 86));
  const authorization = new Headers(success.headers).get('authorization');
  assert.equal(authorization, new Headers(failure.headers).get('authorization'));
  const [, jwt, publicKey] = /^vapid t=(\S+), k=(\S+)$/.exec(authorization);
  assert.equal(publicKey, push.publicKey);
  const [header, claims, signature] = jwt.split('.');
  assert.equal(decode(header).alg, 'ES256');
  const { aud, exp, sub } = decode(claims);
  assert.equal(aud, 'https://web.push.apple.com');
  assert.equal(new URL(sub).protocol, 'https:');
  assert(!sub.includes(host));
  const now = Date.now() / 1000;
  assert(exp > now && exp <= now + 86400);
  const signer = await subtle.importKey(
    'raw',
    bytes(publicKey),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  assert(
    await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      signer,
      bytes(signature),
      Buffer.from(header + '.' + claims),
    ),
  );
  const payload = await receive(success.body, receiver, subscription);
  assert.deepEqual(payload, {
    web_push: 8030,
    notification: {
      title: 'Inpaint',
      lang: 'zh-CN',
      body: '图片已生成。打开「任务」查看结果。',
      navigate: 'https://' + host + '/#tasks',
    },
  });
  const other = await receive(failure.body, receiver, subscription);
  assert.match(other.notification.body, /失败/);
});
