import {
  ECDH,
  createCipheriv,
  createECDH,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign,
} from 'node:crypto';

// The endpoint comes from a browser. Only contact known push services, with
// no custom ports, credentials or redirects to other destinations.
function validEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048 || !URL.canParse(endpoint))
    return false;
  const url = new URL(endpoint);
  return (
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    !url.password &&
    !url.hash &&
    url.pathname !== '/' &&
    (url.hostname.endsWith('.push.apple.com') ||
      url.hostname === 'fcm.googleapis.com' ||
      url.hostname === 'updates.push.services.mozilla.com' ||
      url.hostname.endsWith('.notify.windows.com'))
  );
}

function validKeys(keys) {
  if (typeof keys?.p256dh !== 'string' || typeof keys.auth !== 'string') return false;
  if (!/^[\w-]{87}=?$/.test(keys.p256dh) || !/^[\w-]{22}(?:==)?$/.test(keys.auth)) return false;
  try {
    const point = Buffer.from(keys.p256dh, 'base64url');
    return point[0] === 4 && ECDH.convertKey(point, 'prime256v1').equals(point);
  } catch {
    return false;
  }
}

// RFC 8291, one aes128gcm record. The ephemeral key is distinct from the
// persistent VAPID signing key and is never reused between notifications.
function encrypt({ p256dh, auth }, message) {
  const recipient = Buffer.from(p256dh, 'base64url');
  const ephemeral = createECDH('prime256v1');
  const sender = ephemeral.generateKeys();
  const salt = randomBytes(16);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), recipient, sender]);
  const secret = hkdfSync(
    'sha256',
    ephemeral.computeSecret(recipient),
    Buffer.from(auth, 'base64url'),
    info,
    32,
  );
  const key = hkdfSync('sha256', secret, salt, 'Content-Encoding: aes128gcm\0', 16);
  const nonce = hkdfSync('sha256', secret, salt, 'Content-Encoding: nonce\0', 12);
  const cipher = createCipheriv('aes-128-gcm', key, nonce);
  const header = Buffer.alloc(5);
  header.writeUInt32BE(4096);
  header[4] = sender.length;
  return Buffer.concat([
    salt,
    header,
    sender,
    cipher.update(JSON.stringify(message) + '\x02'),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}

const encoded = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

function vapid(db) {
  // The same key must survive restarts or installed apps must subscribe again.
  const read = db.prepare('SELECT pem FROM push_identity WHERE id = 1');
  if (!read.get()) {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    db.prepare('INSERT OR IGNORE INTO push_identity VALUES (1, ?)').run(
      privateKey.export({ type: 'pkcs8', format: 'pem' }),
    );
  }
  const signer = createPrivateKey(read.get().pem);
  const { x, y } = createPublicKey(signer).export({ format: 'jwk' });
  const publicKey = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(x, 'base64url'),
    Buffer.from(y, 'base64url'),
  ]).toString('base64url');
  const tokens = new Map();
  function authorization(aud) {
    const now = Math.floor(Date.now() / 1000);
    const token = tokens.get(aud);
    if (token && token.exp > now + 3600) return token.value;
    const exp = now + 12 * 3600;
    // Use the public project URL, never the owner's login or private host.
    const sub = 'https://github.com/marmalade-yuzu/inpaint';
    const data = encoded({ typ: 'JWT', alg: 'ES256' }) + '.' + encoded({ aud, exp, sub });
    const signature = sign('sha256', Buffer.from(data), { key: signer, dsaEncoding: 'ieee-p1363' });
    const value = 'vapid t=' + data + '.' + signature.toString('base64url') + ', k=' + publicKey;
    tokens.set(aud, { exp, value });
    return value;
  }
  return { publicKey, authorization };
}

const messages = {
  completed: ['Edit complete. Open Tasks to see the result.', '图片已生成。打开「任务」查看结果。'],
  failed: ['Edit failed. Open Tasks for details.', '图片生成失败。打开「任务」查看详情。'],
  test: ['Test received. Task alerts are enabled.', '测试成功，已开启任务通知。'],
};

export function webPush(db, host, send = fetch) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS push_identity (id INTEGER PRIMARY KEY, pem TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY, host TEXT NOT NULL, owner TEXT NOT NULL,
      p256dh TEXT NOT NULL, auth TEXT NOT NULL, language TEXT NOT NULL
    );
  `);
  const { publicKey, authorization } = vapid(db);
  const devices = db.prepare('SELECT * FROM push_subscriptions WHERE host = ? AND owner = ?');
  const remove = db.prepare(
    'DELETE FROM push_subscriptions WHERE host = ? AND owner = ? AND endpoint = ?',
  );
  const lifetime = new AbortController();

  function subscribe(owner, subscription, language) {
    const { endpoint, keys } = subscription ?? {};
    if (!validEndpoint(endpoint) || !validKeys(keys)) return false;
    const existing = devices.all(host, owner);
    if (existing.length >= 16 && !existing.some((item) => item.endpoint === endpoint)) return false;
    db.prepare(
      `INSERT OR REPLACE INTO push_subscriptions (endpoint, host, owner, p256dh, auth, language)
                VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(endpoint, host, owner, keys.p256dh, keys.auth, language === 'zh-CN' ? 'zh-CN' : 'en');
    return true;
  }

  async function deliver(device, status) {
    const { endpoint, language, owner } = device;
    if (!validEndpoint(endpoint)) return false;
    try {
      // Declarative fallback for newer WebKit. Older browsers use sw.js.
      const body = encrypt(device, {
        web_push: 8030,
        notification: {
          title: 'Inpaint',
          lang: language,
          body: messages[status][language === 'zh-CN' ? 1 : 0],
          navigate: 'https://' + host + '/#tasks',
        },
      });
      const res = await send(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(10000)]),
        headers: {
          Authorization: authorization(new URL(endpoint).origin),
          'Content-Type': 'application/octet-stream',
          'Content-Encoding': 'aes128gcm',
          TTL: status === 'test' ? '60' : '86400',
          Urgency: 'high',
        },
        body,
      });
      await res.body?.cancel();
      if (res.status === 404 || res.status === 410) {
        if (!lifetime.signal.aborted) remove.run(host, owner, endpoint);
        return false;
      }
      return res.ok;
    } catch {
      // Subscription URLs are private. Don't log request errors or fail a job.
      return false;
    }
  }

  return {
    publicKey,
    subscribe,
    unsubscribe(owner, endpoint) {
      remove.run(host, owner, endpoint);
    },
    async test(owner, endpoint) {
      const device = devices.all(host, owner).find((item) => item.endpoint === endpoint);
      return device && (await deliver(device, 'test'));
    },
    notify(owner, status) {
      for (const device of devices.all(host, owner)) void deliver(device, status);
    },
    close() {
      lifetime.abort();
    },
  };
}
