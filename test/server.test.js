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

// IA: um servidor falso faz de modelo (compatível com OpenAI e Anthropic) para testar sem rede
test('inteligência artificial: configuração, teste e proposta de formato', async () => {
  const seen = [];
  const reply = JSON.stringify({ name: 'Banco Teste', account: 'Banco Teste · à ordem', match: 'Data Mov.', hasHeader: true, skip: 1, date: 'Data Mov.', dateFmt: 'DMY',
    desc: 'Descritivo', amount: 'Valor', debit: 'x', decimal: ',', balance: 'Saldo', invert: 'sim', extra: 'ignorado' });
  const fake = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      seen.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/messages') res.end(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'Aqui está:\n```json\n' + reply + '\n```' }] }));
      else res.end(JSON.stringify({ choices: [{ message: { content: reply } }] }));
    });
  });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  const fakeUrl = `http://127.0.0.1:${fake.address().port}`;
  try {
    const c = client();
    assert.strictEqual((await c('POST', 'api/auth/login', { username: 'ana', password: 'palavra-passe-1' })).status, 200);
    let g = await c('GET', 'api/ai');
    assert.strictEqual(g.body.provider, ''); assert.strictEqual(g.body.server, null); assert.strictEqual(g.body.hasKey, false);
    // sem configuração, pedir um formato dá erro claro
    assert.strictEqual((await c('POST', 'api/ai/format', { rows: [['a']] })).status, 400);
    assert.strictEqual((await c('PUT', 'api/ai', { provider: 'openai', baseUrl: 'ftp://x' })).status, 400);
    // compatível com OpenAI (ex.: Ollama), com chave
    assert.strictEqual((await c('PUT', 'api/ai', { provider: 'openai', baseUrl: fakeUrl + '/v1/', model: 'modelo-local', apiKey: 'segredo-1' })).status, 200);
    g = await c('GET', 'api/ai');
    assert.strictEqual(g.body.hasKey, true); assert.strictEqual(g.body.baseUrl, fakeUrl + '/v1'); assert.ok(!JSON.stringify(g.body).includes('segredo-1'));
    const rows = [['Extrato'], ['Data Mov.', 'Descritivo', 'Valor', 'Saldo'], ['02/01/2026', 'xxxx', '-1,00', '9,00']];
    let f = await c('POST', 'api/ai/format', { filename: 'extrato.csv', ext: 'csv', rows, total: 3 });
    assert.strictEqual(f.status, 200);
    assert.deepStrictEqual([f.body.format.date, f.body.format.amount, f.body.format.debit, f.body.format.invert, f.body.format.extra], ['Data Mov.', 'Valor', '', false, undefined]);
    const last = seen.at(-1);
    assert.strictEqual(last.url, '/v1/chat/completions'); assert.strictEqual(last.headers.authorization, 'Bearer segredo-1'); assert.strictEqual(last.body.model, 'modelo-local');
    assert.ok(last.body.messages[1].content.includes('Data Mov.'));
    // guardar sem chave mantém a chave; a cópia de segurança não a leva e o restauro não a apaga
    assert.strictEqual((await c('PUT', 'api/ai', { provider: 'openai', baseUrl: fakeUrl + '/v1', model: 'outro' })).status, 200);
    assert.strictEqual((await c('GET', 'api/ai')).body.hasKey, true);
    const ex = await c('GET', 'api/export'); assert.ok(!JSON.stringify(ex.body).includes('segredo-1'));
    assert.strictEqual((await c('POST', 'api/restore', ex.body)).status, 200);
    assert.strictEqual((await c('GET', 'api/ai')).body.hasKey, true);
    // Anthropic: cabeçalhos próprios e só o texto da resposta conta
    assert.strictEqual((await c('PUT', 'api/ai', { provider: 'anthropic', baseUrl: fakeUrl, model: 'claude-teste', apiKey: 'segredo-2' })).status, 200);
    f = await c('POST', 'api/ai/format', { filename: 'extrato.xlsx', ext: 'xlsx', rows, total: 3 });
    assert.strictEqual(f.status, 200); assert.strictEqual(f.body.format.name, 'Banco Teste');
    assert.strictEqual(seen.at(-1).url, '/v1/messages'); assert.strictEqual(seen.at(-1).headers['x-api-key'], 'segredo-2'); assert.ok(seen.at(-1).headers['anthropic-version']);
    const t = await c('POST', 'api/ai/test', {}); assert.strictEqual(t.status, 200); assert.strictEqual(t.body.model, 'claude-teste');
    // organizar: o modelo devolve categorias e regras, o servidor filtra
    const org = await c('POST', 'api/ai/organize', { request: 'x', groups: [{ t: 'ZOOPLUS', n: 2, dir: '-', cat: 'Outros' }], cats: [], rules: [] });
    assert.strictEqual(org.status, 200); assert.ok(Array.isArray(org.body.rules) && Array.isArray(org.body.categories));
    assert.strictEqual((await c('POST', 'api/ai/organize', { request: 'x', groups: [] })).status, 400);
    // desligada
    assert.strictEqual((await c('PUT', 'api/ai', { provider: 'off' })).status, 200);
    assert.strictEqual((await c('POST', 'api/ai/test', {})).status, 400);
  } finally { fake.close(); }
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
