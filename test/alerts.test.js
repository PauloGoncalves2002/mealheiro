'use strict';
// Avisos dos preços-alvo: entradas e saídas, canais (com um ntfy falso), definições e o que chega à app de telemóvel.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Alerts = require('../server/alerts.js');

const DAY = '2026-12-23', at = px => ({ ACME: { currency: 'USD', prices: [['2026-12-22', 200], [DAY, px]], splits: [] } });
const W = [{ sym: 'ACME', name: 'Acme', targets: [{ side: 'buy', px: 100, date: DAY }, { side: 'sell', px: 300, date: DAY }] }];
const run = (px, state, cfg = {}, w = W) => Alerts.compare({ ...Alerts.DEF, on: true, ...cfg }, w, at(px), state, DAY);
const ev = r => r.events.map(e => e.type + ' ' + e.side);

test('entra e sai dos alvos, sem repetir nem andar a saltar', () => {
  let r = run(90, null); assert.deepStrictEqual(ev(r), []);            // a primeira vez é o ponto de partida
  r = run(150, r.state); assert.deepStrictEqual(ev(r), ['leave buy']);
  r = run(100, r.state); assert.deepStrictEqual(ev(r), ['enter buy']);
  r = run(95, r.state); assert.deepStrictEqual(ev(r), []);
  r = run(100.5, r.state); assert.deepStrictEqual(ev(r), []);          // dentro da folga de 1%
  r = run(101.5, r.state); assert.deepStrictEqual(ev(r), ['leave buy']);
  r = run(310, r.state); assert.deepStrictEqual(ev(r), ['enter sell']);
  r = run(298, r.state); assert.deepStrictEqual(ev(r), []);
  r = run(296, r.state); assert.deepStrictEqual(ev(r), ['leave sell']);
});
test('o que se desliga não avisa, e sem preço novo nada muda', () => {
  const s = run(150, null).state;
  assert.deepStrictEqual(ev(run(90, s, { buy: false })), []); assert.deepStrictEqual(ev(run(90, s, { enter: false })), []);
  assert.deepStrictEqual(ev(run(90, s, {}, [{ ...W[0], mute: true }])), []);
  for (const it of [{ error: 'x' }, { ...at(90).ACME, stale: true }]) { const r = Alerts.compare(Alerts.DEF, W, { ACME: it }, s, DAY); assert.deepStrictEqual(r, { state: s, events: [] }); }
  // um alvo novo que já está atingido avisa; um apagado deixa de contar
  const r = run(150, s, {}, [{ sym: 'ACME', targets: [{ side: 'buy', px: 160, date: DAY }] }]); assert.deepStrictEqual(ev(r), ['enter buy']); assert.strictEqual(Object.keys(r.state).length, 1);
  assert.deepStrictEqual(Alerts.texts({ name: 'Acme', side: 'sell', type: 'leave', px: 296, target: 300, ccy: 'USD' }), { title: 'Acme saiu da zona de venda', body: 'Preço 296,00 USD, alvo 300,00 USD' });
});
test('definições: só aceita canais válidos e guarda o que não veio', () => {
  const c = Alerts.clean({ on: true, every: 6, ntfy: { topic: 'abc', on: true } }); assert.strictEqual(c.every, 6); assert.strictEqual(c.ntfy.url, 'https://ntfy.sh');
  assert.strictEqual(Alerts.clean({ gap: 2 }, c).ntfy.topic, 'abc'); assert.strictEqual(Alerts.clean({ every: 5 }, c).every, 6);
  for (const b of [{ ntfy: { on: true } }, { ntfy: { topic: 'a b' } }, { ntfy: { url: 'file:///etc/passwd' } }, { ntfy: { url: 'http://169.254.169.254' } }, { discord: { on: true } }, { discord: { url: 'https://exemplo.pt/api/webhooks/1/a' } }, { discord: { url: 'https://discord.com.mau.pt/api/webhooks/1/a' } }]) assert.throws(() => Alerts.clean(b), Alerts.AlertError, JSON.stringify(b));
});
test('envia para os canais, volta a tentar o que falhou e respeita o intervalo', async () => {
  const files = {}, sent = []; let px = 150, T = Date.parse(DAY + 'T10:00:00Z'), fail = true, asked = 0;
  const A = Alerts.create({ readJson: async (f, d) => files[f] ? JSON.parse(files[f]) : d, writeJson: async (f, d) => { files[f] = JSON.stringify(d); }, userDir: id => '/' + id, now: () => T,
    loadState: async () => ({ settings: { watchlist: W }, batches: [] }), watch: async () => { asked++; return { items: at(px) }; },
    fetchFn: async (url, o) => { if (fail) return { ok: false, status: 500 }; sent.push([url, JSON.parse(o.body), o.headers.authorization]); return { ok: true, status: 200 }; } });
  const u = { id: 'u1', username: 'ana' };
  await A.tick(() => [u]); assert.strictEqual(asked, 0);   // desligado
  await A.setConfig(u, { on: true, ntfy: { on: true, topic: 'segredo', token: 'tk' }, discord: { on: true, url: 'https://discord.com/api/webhooks/1/abc' } });
  await A.tick(() => [u]); assert.strictEqual(asked, 1); assert.strictEqual((await A.status(u)).log.length, 0);
  px = 90; T += 10 * 60e3; await A.tick(() => [u]); assert.strictEqual(asked, 1);   // ainda não passou uma hora
  T += 3600e3; await A.tick(() => [u]);
  let s = await A.status(u); assert.strictEqual(s.log.length, 1); assert.deepStrictEqual(s.log[0].failed, ['ntfy', 'discord']); assert.match(s.error, /erro 500/);
  fail = false; T += 3600e3; await A.tick(() => [u]); s = await A.status(u);
  assert.strictEqual(s.log.length, 1); assert.deepStrictEqual(s.log[0].failed, []); assert.strictEqual(s.error, ''); assert.strictEqual(sent.length, 2);
  assert.deepStrictEqual(sent[0], ['https://ntfy.sh', { topic: 'segredo', title: 'Acme entrou na zona de compra', message: 'Preço 90,00 USD, alvo 100,00 USD' }, 'Bearer tk']);
  assert.match(sent[1][1].content, /Acme entrou/); assert.deepStrictEqual(sent[1][1].allowed_mentions, { parse: [] });
  T += 3600e3; await A.tick(() => [u]); assert.strictEqual(sent.length, 2);
  // telemóvel: enquanto forem recentes e o canal estiver ligado
  assert.strictEqual((await A.forPhone(u))[0].titulo, 'Acme entrou na zona de compra');
  await A.setConfig(u, { phone: false }); assert.deepStrictEqual(await A.forPhone(u), []);
  assert.strictEqual((await A.seen(u)).log[0].seen, true);
});

test('rotas: ligar, definir, e apagar os dados mantém só as definições', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-av-'));
  Object.assign(process.env, { DATA_DIR: dir, YAHOO_BASE: 'http://127.0.0.1:9' }); for (const k of ['ADMIN_USERNAME', 'ADMIN_PASSWORD', 'YAHOO']) delete process.env[k];
  const srv = require('../server/server.js'); await srv.init(); const s = http.createServer(srv.handle); await new Promise(r => s.listen(0, '127.0.0.1', r));
  try {
    let cookie = ''; const a = async (method, p, body) => { const r = await fetch(`http://127.0.0.1:${s.address().port}/api/${p}`, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body ? JSON.stringify(body) : undefined }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, body: await r.json() }; };
    assert.strictEqual((await a('GET', 'alerts')).status, 401);
    await a('POST', 'auth/setup', { username: 'ana', password: 'palavra-passe-1' });
    let r = await a('GET', 'alerts'); assert.strictEqual(r.body.enabled, true); assert.strictEqual(r.body.cfg.on, false);
    r = await a('PUT', 'alerts', { discord: { url: 'https://exemplo.pt' } }); assert.strictEqual(r.status, 400); assert.match(r.body.error, /webhook/);
    assert.strictEqual((await a('POST', 'alerts/test', { channel: 'ntfy' })).status, 400); assert.strictEqual((await a('POST', 'alerts/test', { channel: 'toString' })).status, 400);
    assert.strictEqual((await a('PUT', 'alerts', { on: true, ntfy: { topic: 'xpto' } })).body.cfg.on, true);
    assert.ok((await a('POST', 'alerts/check', {})).body.last);
    assert.strictEqual((await a('DELETE', 'data')).status, 200);
    r = await a('GET', 'alerts'); assert.strictEqual(r.body.cfg.ntfy.topic, 'xpto'); assert.strictEqual(r.body.last, null);
  } finally { s.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
test('alvos por métrica: usam as contas da empresa, e sem elas nada muda', () => {
  const w = [{ sym: 'ACME', name: 'Acme', targets: [{ side: 'buy', m: 'pe', x: 20 }] }], go = (px, state, V) => Alerts.compare({ ...Alerts.DEF, on: true }, w, at(px), state, DAY, V);
  let r = go(150, null, { ACME: { pe: 5 } }); assert.deepStrictEqual(r.state, { 'ACME|buy|pe|20': false });
  assert.deepStrictEqual(go(90, r.state, {}), { state: r.state, events: [] });
  r = go(90, r.state, { ACME: { pe: 5 } }); assert.deepStrictEqual(ev(r), ['enter buy']); assert.strictEqual(Alerts.texts(r.events[0]).body, 'Preço 90,00 USD, alvo 100,00 USD (P/E de 20)');
});
