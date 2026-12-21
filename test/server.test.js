'use strict';
// Testes da API: primeira conta, login, dados separados por utilizador, cópias de segurança.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-test-'));
process.env.DATA_DIR = dir;
delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.BUILD_SHA;
const srv = require('../server/server.js');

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
  return async (method, p, body, headers = {}) => {
    const r = await fetch(base + p, {
      method, redirect: 'manual',
      headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), 'x-requested-with': 'mealheiro', ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, headers: r.headers, body: ct.includes('json') ? await r.json() : await r.text() };
  };
}

test('fluxo completo', async () => {
  const a = client(), b = client(), anon = client();
  // sem sessão: página redireciona para o login e a API recusa
  assert.strictEqual((await anon('GET', '')).status, 302);
  assert.strictEqual((await anon('GET', 'api/state')).status, 401);
  const ver = require('../package.json').version;
  assert.match(ver, /^\d+\.\d+\.\d+$/);
  assert.deepStrictEqual((await anon('GET', 'api/auth/status')).body, { needsSetup: true, loggedIn: false, version: ver, build: '' });
  assert.deepStrictEqual((await anon('GET', 'api/version')).body, { version: ver, build: '' });
  // primeira conta = administrador
  assert.strictEqual((await a('POST', 'api/auth/setup', { username: 'ana', password: 'curta' })).status, 400);
  const s = await a('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' });
  assert.strictEqual(s.status, 200); assert.strictEqual(s.body.user.admin, true);
  assert.strictEqual((await anon('POST', 'api/auth/setup', { username: 'x', password: 'palavra-passe-2' })).status, 409);
  assert.strictEqual((await a('GET', '')).status, 200);
  // sem o cabeçalho da app, pedidos que alteram dados são recusados (CSRF)
  assert.strictEqual((await a('PUT', 'api/settings', { a: 1 }, { 'x-requested-with': '' })).status, 403);
  // guardar definições e uma importação
  assert.strictEqual((await a('PUT', 'api/settings', { rules: [], cats: [{ name: 'X', kind: 'expense', subs: [] }] })).status, 200);
  // cotações do Yahoo: pedido vazio responde sem ir à rede
  assert.deepStrictEqual((await a('POST', 'api/market/history', { items: [] })).body, { items: {}, fx: {}, errors: {} });
  assert.strictEqual((await a('PUT', 'api/batches/b_gen_1', { rows: [{ id: 'gn-1', date: '2026-01-01', amount: -1, desc: 'a' }] })).status, 200);
  assert.strictEqual((await a('PUT', 'api/batches/..%2F..%2Fusers', { rows: [] })).status, 400);
  let st = await a('GET', 'api/state');
  assert.strictEqual(st.body.batches.length, 1); assert.strictEqual(st.body.settings.cats[0].name, 'X');
  // criar outro utilizador; os dados dele são separados
  assert.strictEqual((await a('POST', 'api/users', { username: 'rui', password: 'palavra-passe-3' })).status, 200);
  assert.strictEqual((await b('POST', 'api/auth/login', { username: 'rui', password: 'errada-errada' })).status, 401);
  assert.strictEqual((await b('POST', 'api/auth/login', { username: 'RUI', password: 'palavra-passe-3' })).status, 200);
  st = await b('GET', 'api/state');
  assert.strictEqual(st.body.batches.length, 0); assert.strictEqual(st.body.settings, null);
  assert.strictEqual((await b('GET', 'api/users')).status, 403);
  // cópia e restauro
  const ex = await a('GET', 'api/export');
  assert.strictEqual(ex.body.batches.length, 1);
  assert.strictEqual((await b('POST', 'api/restore', ex.body)).status, 200);
  assert.strictEqual((await b('GET', 'api/state')).body.batches.length, 1);
  // cópia de um utilizador sem definições (settings: null) também se restaura
  const ex2 = await b('GET', 'api/export');
  assert.strictEqual((await b('POST', 'api/restore', { ...ex2.body, settings: null })).status, 200);
  // cópia feita na app "Finanças pessoais" (artefacto): mesmo formato, com id nas definições
  const art = { app: 'mealheiro', version: 1, source: 'artifact', settings: { id: 'settings', rules: [], cats: [{ name: 'Y', kind: 'expense', subs: [] }], colors: {} },
    batches: [{ id: 'b_ca_x1', source: 'ca', account: 'CA', rows: [{ id: 'ca-1', src: 'ca', date: '2025-01-02', desc: 'x', amount: -1 }] }] };
  assert.strictEqual((await b('POST', 'api/restore', art)).status, 200);
  st = await b('GET', 'api/state');
  assert.strictEqual(st.body.batches[0].id, 'b_ca_x1'); assert.strictEqual(st.body.settings.cats[0].name, 'Y'); assert.strictEqual(st.body.settings.id, undefined);
  assert.strictEqual((await b('POST', 'api/restore', { settings: [], batches: [] })).status, 400);
  assert.strictEqual((await b('DELETE', 'api/data')).status, 200);
  assert.strictEqual((await b('GET', 'api/state')).body.batches.length, 0);
  // mudar palavra-passe e terminar sessão
  assert.strictEqual((await b('POST', 'api/auth/password', { current: 'palavra-passe-3', password: 'nova-palavra-4' })).status, 200);
  assert.strictEqual((await b('POST', 'api/auth/logout', {})).status, 200);
  assert.strictEqual((await b('GET', 'api/state')).status, 401);
  assert.strictEqual((await b('POST', 'api/auth/login', { username: 'rui', password: 'nova-palavra-4' })).status, 200);
  // ficheiros estáticos e caminhos fora da pasta pública
  assert.strictEqual((await anon('GET', 'app.js')).status, 200);
  assert.strictEqual((await anon('GET', '..%2fserver%2fserver.js')).status, 404);
  assert.strictEqual((await anon('GET', 'vendor/pdfjs/..%2f..%2f..%2fpackage.json')).status, 404);
  // o ficheiro de utilizadores não guarda a palavra-passe em claro
  const raw = fs.readFileSync(path.join(dir, 'users.json'), 'utf8');
  assert.ok(!raw.includes('palavra-passe-1'));
});

// a IA antiga (formatos e organização) saiu: o servidor MCP faz o mesmo a partir de um assistente
test('as rotas da IA antiga já não existem', async () => {
  const c = client();
  assert.strictEqual((await c('POST', 'api/auth/login', { username: 'ana', password: 'palavra-passe-1' })).status, 200);
  for (const [m, p] of [['GET', 'api/ai'], ['PUT', 'api/ai'], ['POST', 'api/ai/format'], ['POST', 'api/ai/organize'], ['POST', 'api/ai/test']])
    assert.strictEqual((await c(m, p, m === 'GET' ? undefined : {})).status, 404, m + ' ' + p);
});

test('IP do cliente atrás de proxy usa a última entrada de X-Forwarded-For', () => {
  const req = (xff) => ({ headers: xff ? { 'x-forwarded-for': xff } : {}, socket: { remoteAddress: '172.17.0.1' } });
  const old = srv.CFG.trustProxy;
  try {
    srv.CFG.trustProxy = false;
    assert.strictEqual(srv.clientIp(req('1.2.3.4')), '172.17.0.1');
    srv.CFG.trustProxy = true;
    assert.strictEqual(srv.clientIp(req('6.6.6.6, 94.61.1.1')), '94.61.1.1');
    assert.strictEqual(srv.clientIp(req('94.61.1.1')), '94.61.1.1');
    assert.strictEqual(srv.clientIp(req('')), '172.17.0.1');
  } finally { srv.CFG.trustProxy = old; }
});
