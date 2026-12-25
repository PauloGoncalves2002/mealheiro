'use strict';
// Avisos no browser, mesmo com a página fechada (Web Push). Está feito aqui porque o servidor não tem dependências externas.
//   cifra da mensagem: RFC 8291 e RFC 8188 (só o browser a consegue abrir, o serviço por onde passa não)
//   identificação do servidor: VAPID, RFC 8292, com um par de chaves em DATA_DIR/push.json
const crypto = require('node:crypto');

// serviços de avisos dos browsers. O endereço vem da página, por isso só se aceitam estes
const HOSTS = /^(?:fcm\.googleapis\.com|(?:[\w-]+\.)*push\.services\.mozilla\.com|(?:[\w-]+\.)+notify\.windows\.com|(?:[\w-]+\.)*push\.apple\.com)$/;
const SUB = 'https://github.com/PauloGoncalves2002/mealheiro', u8 = s => Buffer.from(String(s || ''), 'base64url');
function valid(c) {
  let u; try { u = new URL(c.endpoint); } catch (_) { return false; }
  const k = u8(c.p256dh); return u.protocol === 'https:' && !u.port && !u.username && !u.password && HOSTS.test(u.hostname) && c.endpoint.length <= 1000 && k.length === 65 && k[0] === 4 && u8(c.auth).length === 16;
}
const finger = endpoint => crypto.createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 16);
function newKeys() { const e = crypto.createECDH('prime256v1'); e.generateKeys(); return { pub: e.getPublicKey('base64url'), priv: e.getPrivateKey().toString('hex').padStart(64, '0') }; }
const hkdf = (key, salt, info, n) => Buffer.from(crypto.hkdfSync('sha256', key, salt, info, n));
// eph e salt só vêm de fora nos testes
function encrypt(c, text, { eph = newKeys().priv, salt = crypto.randomBytes(16) } = {}) {
  const e = crypto.createECDH('prime256v1'); e.setPrivateKey(eph, 'hex'); const ua = u8(c.p256dh), as = e.getPublicKey();
  const ikm = hkdf(e.computeSecret(ua), u8(c.auth), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32), z = s => Buffer.from(`Content-Encoding: ${s}\0`);
  const g = crypto.createCipheriv('aes-128-gcm', hkdf(ikm, salt, z('aes128gcm'), 16), hkdf(ikm, salt, z('nonce'), 12)), head = Buffer.alloc(5); head.writeUInt32BE(4096); head[4] = as.length;
  return Buffer.concat([salt, head, as, g.update(Buffer.concat([Buffer.from(text, 'utf8'), Buffer.from([2])])), g.final(), g.getAuthTag()]);
}
function vapid(keys, endpoint, now = Date.now()) {
  const p = u8(keys.pub), key = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: p.subarray(1, 33).toString('base64url'), y: p.subarray(33).toString('base64url'), d: Buffer.from(keys.priv, 'hex').toString('base64url') } });
  const j = o => Buffer.from(JSON.stringify(o)).toString('base64url'), t = `${j({ typ: 'JWT', alg: 'ES256' })}.${j({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SUB })}`;
  return `vapid t=${t}.${crypto.sign('sha256', Buffer.from(t), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}, k=${keys.pub}`;
}
// a mensagem cifrada não pode passar de 4096 bytes: corta-se o texto, sem partir letras a meio
const payload = m => { let body = m.body || ''; const j = () => JSON.stringify({ title: m.title, body, path: m.path || '', tag: m.tag || '' }); while (Buffer.byteLength(j()) > 3000) body = [...body].slice(0, Math.floor([...body].length * 0.8)).join('') + '…'; return j(); };
const request = (keys, c, m) => ({ headers: { authorization: vapid(keys, c.endpoint), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: m.priority >= 4 ? 'high' : 'normal' }, body: encrypt(c, payload(m)) });
module.exports = { valid, finger, newKeys, encrypt, vapid, payload, request };
