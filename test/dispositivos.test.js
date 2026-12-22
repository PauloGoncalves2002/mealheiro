'use strict';
// Telemóveis: ligar por código ou palavra-passe, trocar a chave por sessão e desligar.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-disp-'));
process.env.DATA_DIR = dir;
delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD;
const srv = require('../server/server.js');
const QR = require('../public/qr.js');

let base, server;
test.before(async () => {
  await srv.init();
  server = http.createServer(srv.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
});
test.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  return async (method, p, body, token) => {
    const r = await fetch(base + p, { method, redirect: 'manual', headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, location: r.headers.get('location'), body: ct.includes('json') ? await r.json() : await r.text() };
  };
}
const login = { username: 'ana', password: 'palavra-passe-1' };

test('ligar por código, abrir sessão com a chave e desligar', async () => {
  const pc = client(), tel = client();
  assert.strictEqual((await pc('POST', 'api/auth/setup', login)).status, 200);
  assert.strictEqual((await tel('POST', 'api/devices/pair', {})).status, 401);

  // só o último código serve, e só uma vez
  const old = (await pc('POST', 'api/devices/pair', {})).body.code, code = (await pc('POST', 'api/devices/pair', {})).body.code;
  assert.strictEqual((await tel('POST', 'api/devices/link', { code: old })).status, 401);
  let r = await tel('POST', 'api/devices/link', { code, name: 'Pixel', platform: 'Android' });
  assert.strictEqual(r.status, 200); assert.match(r.body.token, /^mld_/); assert.strictEqual(r.body.user.username, 'ana');
  const { token, device } = r.body;
  assert.strictEqual((await tel('POST', 'api/devices/link', { code })).status, 401);

  // a chave não entra na API: troca-se por uma sessão
  assert.strictEqual((await tel('GET', 'api/state', undefined, token)).status, 401);
  assert.strictEqual((await tel('GET', 'app/entrar', undefined, 'mld_errada')).status, 401);
  r = await tel('GET', 'app/entrar', undefined, token);
  assert.strictEqual(r.status, 302); assert.strictEqual(r.location, '../');
  assert.strictEqual((await tel('GET', 'api/state')).status, 200);
  assert.strictEqual((await tel('GET', 'api/devices')).body.current, device.id);

  // no disco fica só o hash, e a lista não o mostra
  assert.ok(!fs.readFileSync(path.join(dir, 'users.json'), 'utf8').includes(token));
  const L = (await pc('GET', 'api/devices')).body.devices;
  assert.strictEqual(L.length, 1); assert.strictEqual(L[0].name, 'Pixel'); assert.ok(L[0].lastUsedAt); assert.ok(!('hash' in L[0]));

  // desligar no computador corta logo a sessão do telemóvel, e a chave deixa de servir
  assert.strictEqual((await pc('DELETE', 'api/devices/' + device.id)).status, 200);
  assert.strictEqual((await tel('GET', 'api/state')).status, 401);
  assert.strictEqual((await tel('GET', 'app/entrar', undefined, token)).status, 401);
  assert.strictEqual((await pc('DELETE', 'api/devices/' + device.id)).status, 404);
});

test('ligar com palavra-passe, terminar sessão e mudar a palavra-passe', async () => {
  const pc = client(), a = client(), b = client(); await pc('POST', 'api/auth/login', login);
  assert.strictEqual((await a('POST', 'api/devices/login', { ...login, password: 'errada-errada' })).status, 401);
  const ta = (await a('POST', 'api/devices/login', { ...login, name: 'A' })).body.token, tb = (await b('POST', 'api/devices/login', { ...login, name: 'B' })).body.token;
  await a('GET', 'app/entrar', undefined, ta); await b('GET', 'app/entrar', undefined, tb);

  // terminar a sessão dentro da app desliga esse telemóvel
  assert.strictEqual((await a('POST', 'api/auth/logout', {})).status, 200);
  assert.strictEqual((await a('GET', 'app/entrar', undefined, ta)).status, 401);
  // remover o servidor na app usa a própria chave
  const tc = (await a('POST', 'api/devices/login', { ...login, name: 'C' })).body.token;
  assert.strictEqual((await a('DELETE', 'api/devices/self', undefined, tc)).status, 200);
  assert.deepStrictEqual((await pc('GET', 'api/devices')).body.devices.map(d => d.name), ['B']);

  assert.strictEqual((await pc('POST', 'api/auth/password', { current: login.password, password: 'palavra-passe-2' })).status, 200);
  assert.strictEqual((await b('GET', 'api/state')).status, 401);
  assert.strictEqual((await b('GET', 'app/entrar', undefined, tb)).status, 401);
});

test('código QR: tamanho certo para cada comprimento', () => {
  assert.strictEqual(QR.matrix('a').length, 21);
  assert.strictEqual(QR.matrix('a'.repeat(213)).length, 57);
  assert.throws(() => QR.matrix('a'.repeat(214)), /comprido/);
});

test('as páginas pedem os .js e .css pela impressão do conteúdo', async () => {
  const c = client(); const r = await c('GET', 'login'), L = [...r.body.matchAll(/ (?:src|href)="([\w-]+\.(?:js|css))(\?v=[0-9a-f]{10})?"/g)];
  assert.ok(L.length >= 3); for (const m of L) { assert.ok(m[2], m[1]); assert.strictEqual((await c('GET', m[1] + m[2])).status, 200); }
  assert.strictEqual((await c('POST', 'api/auth/login', { ...login, password: 'palavra-passe-2' })).status, 200); const i = await c('GET', ''); assert.match(i.body, /app\.js\?v=[0-9a-f]{10}"/); assert.match(i.body, /style\.css\?v=[0-9a-f]{10}"/);
});
