'use strict';
// Avisos no browser: a cifra (com o exemplo da RFC 8291), a assinatura e o destino na central.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const Push = require('../server/webpush.js');
const Envio = require('../server/envio.js');
const Alerts = require('../server/alerts.js');

const UA = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, END = 'https://fcm.googleapis.com/fcm/send/exemplo';
const sub = (endpoint = END) => ({ endpoint, keys: UA });

test('cifra: dá o mesmo que o exemplo da RFC 8291', () => {
  const out = Push.encrypt(UA, 'When I grow up, I want to be a watermelon', { eph: Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url').toString('hex'), salt: Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url') });
  assert.strictEqual(out.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
test('assinatura válida, texto dentro do limite e só serviços de browsers', () => {
  const k = Push.newKeys(), [, t, pub] = /^vapid t=(.+), k=(.+)$/.exec(Push.vapid(k, END, 0)), [h, b, s] = t.split('.'), p = Buffer.from(pub, 'base64url'), jwk = { kty: 'EC', crv: 'P-256', x: p.subarray(1, 33).toString('base64url'), y: p.subarray(33).toString('base64url') };
  assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + b), { key: crypto.createPublicKey({ format: 'jwk', key: jwk }), dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))); assert.strictEqual(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://fcm.googleapis.com');
  const big = Push.payload({ title: 'T', body: '€😀'.repeat(3000) }); assert.ok(Buffer.byteLength(big) <= 3000); assert.strictEqual(JSON.parse(big).title, 'T');
  const ok = endpoint => Push.valid({ endpoint, ...UA }); assert.ok(ok(END)); assert.ok(ok('https://updates.push.services.mozilla.com/wpush/v2/x')); assert.ok(ok('https://web.push.apple.com/x')); assert.ok(ok('https://wns2-db5p.notify.windows.com/w/?token=x'));
  for (const x of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.exemplo.pt/x', 'https://exemplo.pt/push.apple.com', 'https://a:b@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', '']) assert.ok(!ok(x), x);
  assert.ok(!Push.valid({ endpoint: END, p256dh: 'abc', auth: UA.auth }));
});
test('central: o browser recebe, não mostra o endereço e desliga-se quando deixa de existir', async () => {
  const files = {}, sent = [], u = { id: 'u1', username: 'ana' }; let status = 201;
  const io = { readJson: async (f, d) => (files[f] ? JSON.parse(files[f]) : d), writeJson: async (f, d) => { files[f] = JSON.stringify(d); } };
  const envio = Envio.create({ ...io, dataDir: '/d', fetchFn: async (url, o) => { sent.push({ url, ...o }); return { ok: status < 300, status }; } });
  const A = Alerts.create({ ...io, userDir: id => '/' + id, now: () => Date.parse('2026-12-15T12:00:00Z'), prices: () => false, loadState: async () => ({ settings: null, batches: [] }), watch: async () => ({ items: {} }), envio });
  await assert.rejects(A.setConfig(u, { extra: [{ type: 'web', name: 'X', on: true, sub: sub('https://exemplo.pt/x') }] }), /serviço de avisos/);
  let s = await A.setConfig(u, { extra: [{ type: 'web', name: 'Chrome', on: true, sub: sub() }] }); const x = s.cfg.extra[0]; assert.deepStrictEqual(x, { id: x.id, type: 'web', name: 'Chrome', hide: false, on: true, fp: Push.finger(END) }); assert.ok(s.pushKey); assert.strictEqual(s.pushKey, (await A.status(u)).pushKey);
  assert.strictEqual(s.cfg.kinds.dispositivo.ch[x.id], true, 'recebe logo o mesmo que o telemóvel'); s = await A.setConfig(u, { extra: [{ id: x.id }, { type: 'web', name: 'Outra vez', on: true, sub: sub() }], kinds: { orc_near: { ch: { [x.id]: false } } } }); assert.strictEqual(s.cfg.extra.length, 1); s = await A.setConfig(u, { extra: [{ id: x.id, hide: true }] }); assert.strictEqual(s.cfg.kinds.orc_near.ch[x.id], false);
  await A.push(u, 'dispositivo', { ref: 'd', name: 'Pixel' }); assert.strictEqual(sent.length, 1); assert.strictEqual(sent[0].url, END); assert.strictEqual(sent[0].headers.urgency, 'high'); assert.ok(Buffer.isBuffer(sent[0].body)); assert.ok(!sent[0].body.includes('Pixel')); await A.test(u, { channel: x.id }); assert.strictEqual(sent.length, 2);
  status = 410; await A.push(u, 'dispositivo', { ref: 'e', name: 'Outro' }); s = await A.status(u); assert.strictEqual(s.cfg.extra[0].on, false); assert.strictEqual(s.log[0].kind, 'canal'); assert.match(s.log[0].title, /«Chrome»/); assert.match(s.log[0].body, /Volta a ligá-lo/);
});
