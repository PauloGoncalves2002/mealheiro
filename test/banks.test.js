'use strict';
// Testes da ligação aos bancos (Enable Banking), contra um Enable Banking a fingir.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-banks-'));
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' });
const APP = '12345678-1234-1234-1234-123456789012', APP2 = '22222222-1234-1234-1234-123456789012';

// ---------- Enable Banking a fingir ----------
const EB = { calls: [], tx: [], balances: [], validDays: 180, fail: null, accounts: null, byAcc: {} };
function verify(auth) {
  const [h, b, s] = String(auth || '').replace(/^Bearer /, '').split('.');
  if (!s) return false;
  const head = JSON.parse(Buffer.from(h, 'base64url')), body = JSON.parse(Buffer.from(b, 'base64url'));
  return head.alg === 'RS256' && (head.kid === APP || head.kid === APP2) && body.iss === 'enablebanking.com' && body.aud === 'api.enablebanking.com' && body.exp - body.iat <= 86400
    && crypto.verify('RSA-SHA256', Buffer.from(h + '.' + b), publicKey, Buffer.from(s, 'base64url'));
}
const ebServer = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const u = new URL(req.url, 'http://x'), j = (st, o) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  EB.calls.push({ method: req.method, path: u.pathname, q: Object.fromEntries(u.searchParams), body: body ? JSON.parse(body) : null });
  if (!verify(req.headers.authorization)) return j(401, { error: 'UNAUTHORIZED', message: 'bad jwt' });
  if (EB.fail && u.pathname.startsWith('/accounts')) return j(EB.fail.status, EB.fail.body);
  if (u.pathname === '/application') return j(200, { name: 'Mealheiro', active: true, environment: 'PRODUCTION', redirect_urls: [process.env.PUBLIC_URL + '/bancos/retorno'] });
  if (u.pathname === '/aspsps') return j(200, { aspsps: [{ name: 'Caixa Geral de Depositos', country: 'PT', maximum_consent_validity: 15552000 }, { name: 'Banco Teste', country: 'PT', maximum_consent_validity: 7776000 }] });
  if (u.pathname === '/auth') { const b = JSON.parse(body); return j(200, { url: 'https://banco.example/auth?state=' + b.state, authorization_id: 'x' }); }
  if (u.pathname === '/sessions' && req.method === 'POST') return j(200, { session_id: 'sess-' + EB.calls.length, access: { valid_until: new Date(Date.now() + EB.validDays * 864e5).toISOString() },
    aspsp: { name: 'Caixa Geral de Depositos', country: 'PT' }, accounts: EB.accounts || [{ uid: 'acc-1', account_id: { iban: 'PT50000000000000000000001' }, name: 'Conta à ordem', currency: 'EUR' }] });
  if (u.pathname.startsWith('/sessions/') && req.method === 'DELETE') return j(200, { message: 'OK' });
  if (u.pathname === '/accounts/acc-1/transactions') {
    // duas páginas: a primeira devolve uma chave de continuação
    const from = u.searchParams.get('date_from') || '0000';
    const L = EB.tx.filter(t => t.booking_date >= from);
    if (!u.searchParams.get('continuation_key') && L.length > 2) return j(200, { transactions: L.slice(0, 2), continuation_key: 'k2' });
    return j(200, { transactions: u.searchParams.get('continuation_key') ? L.slice(2) : L });
  }
  if (u.pathname === '/accounts/moey/transactions' && EB.hold) { EB.waiting(); await EB.hold; }
  if (/^\/accounts\/(ca|moey)\/transactions$/.test(u.pathname)) return j(200, { transactions: EB.byAcc[u.pathname.split('/')[2]] || [] });
  if (u.pathname === '/accounts/acc-1/balances') return j(200, { balances: EB.balances });
  j(404, { error: 'NOT_FOUND' });
});

let base, server, srv;
test.before(async () => {
  await new Promise(r => ebServer.listen(0, '127.0.0.1', r));
  process.env.DATA_DIR = dir;
  process.env.ENABLE_BANKING_API = `http://127.0.0.1:${ebServer.address().port}`;
  process.env.PUBLIC_URL = 'https://mealheiro.exemplo.pt';
  delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.BANKS;
  delete process.env.ENABLE_BANKING_APP_ID; delete process.env.ENABLE_BANKING_KEY; delete process.env.ENABLE_BANKING_KEY_FILE;
  srv = require('../server/server.js');
  await srv.init();
  server = http.createServer(srv.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
});
test.after(() => { server.close(); ebServer.close(); fs.rmSync(dir, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  return async (method, p, body, extra = {}) => {
    const r = await fetch(base + p, { method, redirect: 'manual', headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro', ...extra }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, headers: r.headers, body: ct.includes('json') ? await r.json() : await r.text() };
  };
}
const tx = (ref, date, amount, dir, text, extra = {}) => ({ entry_reference: ref, booking_date: date, value_date: date, status: 'BOOK', credit_debit_indicator: dir,
  transaction_amount: { amount: String(amount), currency: 'EUR' }, remittance_information: [text], ...extra });

test('Enable Banking: configurar, ligar, sincronizar sem duplicados', async () => {
  const a = client();
  assert.strictEqual((await a('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' })).status, 200);
  // definições como a página as grava: categorias, uma regra e a conta da CGD com um extrato já importado
  const settings = { cats: [{ name: 'Supermercado', kind: 'expense', subs: ['Compras'] }, { name: 'Outros', kind: 'expense', subs: ['Sem categoria'] }],
    rules: [{ name: 'Continente', on: true, match: 'all', conds: [{ f: 'text', op: 'contains', v: ['continente'] }], category: 'Supermercado', sub: 'Compras', kind: 'expense' }],
    overrides: {}, accounts: [{ id: 'a_cgd', name: 'Caixa Geral de Depósitos', kind: 'cash', aliases: ['Caixa Geral de Depósitos'], ccy: 'EUR', open: 0 }] };
  assert.strictEqual((await a('PUT', 'api/settings', settings)).status, 200);
  assert.strictEqual((await a('PUT', 'api/batches/b_cgd_1', { rows: [
    { id: 'cg-1', src: 'cgd', account: 'Caixa Geral de Depósitos', date: '2026-11-28', desc: 'COMPRA CONTINENTE', amount: -12.5 },
    { id: 'cg-2', src: 'cgd', account: 'Caixa Geral de Depósitos', date: '2026-11-30', desc: 'TRF SALARIO', amount: 1500 },
  ] })).status, 200);

  // sem configuração
  let st = await a('GET', 'api/banks');
  assert.strictEqual(st.body.configured, false);
  assert.strictEqual(st.body.redirectUrl, 'https://mealheiro.exemplo.pt/bancos/retorno');
  assert.strictEqual((await a('POST', 'api/banks/connect', { aspsp: 'Banco Teste' })).status, 400);
  // sem PUBLIC_URL: o esquema vem do proxy (Cloudflare Tunnel), mesmo sem TRUST_PROXY
  const pub = srv.CFG.publicUrl; srv.CFG.publicUrl = '';
  assert.match((await a('GET', 'api/banks', undefined, { 'x-forwarded-proto': 'https' })).body.redirectUrl, /^https:\/\/127\.0\.0\.1:\d+\/bancos\/retorno$/);
  assert.match((await a('GET', 'api/banks', undefined, { 'cf-visitor': '{"scheme":"https"}' })).body.redirectUrl, /^https:\/\//);
  assert.match((await a('GET', 'api/banks', undefined, { 'x-forwarded-proto': 'javascript' })).body.redirectUrl, /^http:\/\//);
  assert.match((await a('GET', 'api/banks')).body.redirectUrl, /^http:\/\//);
  srv.CFG.publicUrl = pub;
  // configuração: ID e chave inválidos, depois os certos
  assert.strictEqual((await a('PUT', 'api/banks/config', { appId: 'x', key: PEM })).status, 400);
  assert.strictEqual((await a('PUT', 'api/banks/config', { appId: APP, key: 'lixo' })).status, 400);
  const cfg = await a('PUT', 'api/banks/config', { appId: APP, key: PEM });
  assert.strictEqual(cfg.status, 200, JSON.stringify(cfg.body)); assert.strictEqual(cfg.body.app.name, 'Mealheiro');
  st = await a('GET', 'api/banks');
  assert.strictEqual(st.body.configured, true); assert.strictEqual(st.body.hasKey, true);
  assert.ok(!JSON.stringify(st.body).includes('PRIVATE KEY'), 'a chave nunca volta para o browser');
  assert.ok(!JSON.stringify((await a('GET', 'api/export')).body).includes('PRIVATE KEY'));
  assert.deepStrictEqual((await a('GET', 'api/banks/aspsps')).body.aspsps.map(x => x.name), ['Banco Teste', 'Caixa Geral de Depositos']);

  // ligar: o consentimento pedido respeita o máximo do banco (90 dias no Banco Teste)
  let c = await a('POST', 'api/banks/connect', { aspsp: 'Banco Teste' });
  let auth = EB.calls.filter(x => x.path === '/auth').at(-1).body;
  assert.ok(Date.parse(auth.access.valid_until) - Date.now() < 91 * 864e5);
  c = await a('POST', 'api/banks/connect', { aspsp: 'Caixa Geral de Depositos' });
  assert.strictEqual(c.status, 200); assert.match(c.body.url, /^https:\/\/banco\.example\//);
  auth = EB.calls.filter(x => x.path === '/auth').at(-1).body;
  assert.strictEqual(auth.redirect_url, 'https://mealheiro.exemplo.pt/bancos/retorno'); assert.strictEqual(auth.psu_type, 'personal');
  assert.ok(Date.parse(auth.access.valid_until) - Date.now() > 179 * 864e5);
  // regresso com estado errado: não cria nada
  let r = await a('GET', 'bancos/retorno?code=abc&state=inventado');
  assert.strictEqual(r.status, 302); assert.match((await a('GET', 'api/banks')).body.notice.text, /expirou ou já foi usada/);

  // movimentos no banco: dois repetem o extrato importado (outros ids), um é novo e bate na regra
  EB.tx = [tx('r3', '2026-12-02', 23.4, 'DBIT', 'COMPRA CONTINENTE LISBOA'), tx('r2', '2026-11-30', 1500, 'CRDT', 'SALARIO NOVEMBRO', { debtor: { name: 'Empresa SA' } }),
    tx('r1', '2026-11-28', 12.5, 'DBIT', 'CONTINENTE')];
  EB.balances = [{ balance_type: 'CLBD', balance_amount: { amount: '2000.00', currency: 'EUR' } }];
  r = await a('GET', 'bancos/retorno?code=abc&state=' + new URL(c.body.url).searchParams.get('state'));
  assert.strictEqual(r.status, 302); assert.strictEqual(r.headers.get('location'), '../#/importar/bancos');
  // a primeira sincronização corre sozinha a seguir ao regresso
  for (let i = 0; i < 50 && ((await a('GET', 'api/banks')).body.running || !(await a('GET', 'api/banks')).body.links[0].accounts[0].lastSync); i++) await new Promise(x => setTimeout(x, 50));
  st = await a('GET', 'api/banks');
  const link = st.body.links[0];
  assert.strictEqual(link.aspsp.name, 'Caixa Geral de Depositos'); assert.strictEqual(link.status, 'ok'); assert.ok(link.daysLeft >= 179);
  assert.strictEqual(link.accounts[0].accId, 'a_cgd', 'associa à conta da CGD que já existia');
  assert.strictEqual(link.accounts[0].iban, 'PT50 •••• 0001');
  assert.strictEqual(link.accounts[0].lastNew, 1);
  let state = (await a('GET', 'api/state')).body;
  let eb = state.batches.find(b => b.id.startsWith('b_eb_'));
  assert.strictEqual(eb.rows.length, 1);
  const row = eb.rows[0];
  assert.strictEqual(row.amount, -23.4); assert.strictEqual(row.accId, 'a_cgd'); assert.strictEqual(row.desc, 'COMPRA CONTINENTE LISBOA');
  assert.strictEqual(row.balance, 2000, 'sem saldo por movimento, o mais recente fica com o saldo do banco');
  assert.deepStrictEqual(state.settings.overrides[row.id], { category: 'Supermercado', sub: 'Compras', kind: 'expense', auto: true });
  // o pedido de movimentos voltou 10 dias atrás em relação ao último movimento importado de ficheiro
  const q = EB.calls.filter(x => x.path === '/accounts/acc-1/transactions')[0].q;
  assert.strictEqual(q.date_from, '2026-11-20'); assert.strictEqual(q.transaction_status, 'BOOK');

  // sincronizar outra vez: nada de novo; depois chegam mais (com paginação)
  r = await a('POST', 'api/banks/sync', {});
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.added, 0);
  EB.tx.unshift(tx('r5', '2026-12-10', 7, 'DBIT', 'PADARIA', { creditor: { name: 'Padaria Lda' } }), tx('r4', '2026-12-05', 50, 'CRDT', 'MBWAY'));
  r = await a('POST', 'api/banks/sync', {});
  assert.strictEqual(r.body.added, 2, JSON.stringify(r.body));
  state = (await a('GET', 'api/state')).body; eb = state.batches.find(b => b.id.startsWith('b_eb_'));
  assert.deepStrictEqual(eb.rows.map(x => x.date), ['2026-12-02', '2026-12-05', '2026-12-10']);
  assert.strictEqual(eb.rows[2].counterparty, 'Padaria Lda');
  assert.strictEqual(state.settings.overrides[eb.rows[2].id].sub, 'Sem categoria');

  // consentimento expirado no banco: a ligação fica marcada e aparece o aviso
  EB.fail = { status: 401, body: { error: 'EXPIRED_SESSION', message: 'Session expired' } };
  r = await a('POST', 'api/banks/sync', {});
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.errors.length, 1);
  st = await a('GET', 'api/banks');
  assert.strictEqual(st.body.links[0].status, 'expired');
  assert.deepStrictEqual((await a('GET', 'api/banks/warnings')).body.warnings, [{ aspsp: 'Caixa Geral de Depositos', daysLeft: st.body.links[0].daysLeft, status: 'expired' }]);
  EB.fail = null;

  // voltar a ligar o mesmo banco: substitui a ligação, mantém a conta e a mesma importação (sem duplicados)
  c = await a('POST', 'api/banks/connect', { aspsp: 'Caixa Geral de Depositos', relink: link.id });
  await a('GET', 'bancos/retorno?code=def&state=' + new URL(c.body.url).searchParams.get('state'));
  for (let i = 0; i < 50 && (await a('GET', 'api/banks')).body.running !== false; i++) await new Promise(x => setTimeout(x, 50));
  await new Promise(x => setTimeout(x, 100));
  st = await a('GET', 'api/banks');
  assert.strictEqual(st.body.links.length, 1); assert.strictEqual(st.body.links[0].status, 'ok'); assert.notStrictEqual(st.body.links[0].id, link.id);
  assert.ok(EB.calls.some(x => x.method === 'DELETE' && x.path === '/sessions/' + link.id), 'fecha a sessão antiga');
  state = (await a('GET', 'api/state')).body;
  assert.strictEqual(state.batches.filter(b => b.id.startsWith('b_eb_')).length, 1);
  assert.strictEqual(state.batches.find(b => b.id.startsWith('b_eb_')).rows.length, 3);

  // mudar a conta associada e desligar
  assert.strictEqual((await a('PUT', 'api/banks/account', { uid: 'acc-1', accId: 'nao-existe' })).status, 400);
  assert.strictEqual((await a('PUT', 'api/banks/account', { uid: 'acc-1', on: false })).status, 200);
  assert.strictEqual((await a('GET', 'api/banks')).body.links[0].accounts[0].on, false);
  assert.strictEqual((await a('DELETE', 'api/banks/links/' + encodeURIComponent(st.body.links[0].id))).status, 200);
  assert.strictEqual((await a('GET', 'api/banks')).body.links.length, 0);
});

const stateOf = (q) => new URL(q).searchParams.get('state');
async function waitIdle(a) { for (let i = 0; i < 100; i++) { const r = await a('GET', 'api/banks'); if (!r.body.running) return r.body; await new Promise(x => setTimeout(x, 30)); } throw new Error('não acabou'); }

test('Enable Banking: dois logins no mesmo banco, conta sem contas e mudança de conta', async () => {
  const a = client();
  assert.strictEqual((await a('POST', 'api/auth/login', { username: 'ana', password: 'palavra-passe-1' })).status, 200);
  const st0 = (await a('GET', 'api/state')).body.settings;
  st0.accounts.push({ id: 'a_ca', name: 'Crédito Agrícola ·1630', kind: 'cash', aliases: ['Crédito Agrícola ·1630'], ccy: 'EUR', open: 0 },
    { id: 'a_moey', name: 'Moey', kind: 'cash', aliases: ['Moey'], ccy: 'EUR', open: 0 });
  assert.strictEqual((await a('PUT', 'api/settings', st0)).status, 200);
  assert.strictEqual((await a('PUT', 'api/batches/b_ca_1', { rows: [{ id: 'ca-1', src: 'ca', account: 'Crédito Agrícola ·1630', date: '2026-11-10', desc: 'COMPRA', amount: -5 }] })).status, 200);
  EB.byAcc = { ca: [tx('c2', '2026-12-01', 9, 'DBIT', 'LIDL'), tx('c1', '2026-11-10', 5, 'DBIT', 'COMPRA')], moey: [tx('m1', '2026-12-03', 20, 'CRDT', 'MBWAY'), tx('m0', '2026-11-20', 7, 'DBIT', 'CAFE')] };
  assert.strictEqual((await a('PUT', 'api/batches/b_moey_1', { rows: [{ id: 'moey-1', src: 'moey', account: 'Moey', date: '2026-11-20', desc: 'CAFÉ', amount: -7 }] })).status, 200);

  // login sem contas ligadas no site do Enable Banking: não cria ligação e explica porquê
  EB.accounts = [];
  let c = await a('POST', 'api/banks/connect', { aspsp: 'Banco Teste' });
  await a('GET', 'bancos/retorno?code=x&state=' + stateOf(c.body.url));
  let st = await waitIdle(a);
  assert.strictEqual(st.links.length, 0); assert.match(st.notice.text, /não devolveu nenhuma conta/);

  // Crédito Agrícola: a conta «·1630» é reconhecida pelo número de conta dentro do IBAN (…1630 + 2 dígitos de controlo)
  EB.accounts = [{ uid: 'ca', account_id: { iban: 'PT50004500000000000163006' }, name: 'PAULO', currency: 'EUR' }];
  c = await a('POST', 'api/banks/connect', { aspsp: 'Banco Teste' });
  await a('GET', 'bancos/retorno?code=x&state=' + stateOf(c.body.url));
  // logo a seguir, o segundo login no mesmo banco (a Moey), enquanto a primeira sincronização corre
  EB.accounts = [{ uid: 'moey', account_id: { iban: 'PT50004500000000000999901' }, name: 'MOEY', currency: 'EUR' }];
  c = await a('POST', 'api/banks/connect', { aspsp: 'Banco Teste' });
  await a('GET', 'bancos/retorno?code=y&state=' + stateOf(c.body.url));
  st = await waitIdle(a);
  const ts = st.links.filter(l => l.aspsp.name === 'Banco Teste');
  assert.strictEqual(ts.length, 2, 'as duas ligações do mesmo banco ficam');
  const ca = ts.flatMap(l => l.accounts).find(x => x.uid === 'ca'), mo = ts.flatMap(l => l.accounts).find(x => x.uid === 'moey');
  assert.strictEqual(ca.accId, 'a_ca'); assert.ok(ca.lastSync, 'a sincronização da primeira não se perdeu');
  assert.ok(mo.lastSync);
  let state = (await a('GET', 'api/state')).body;
  const bCa = state.batches.find(b => b.rows.some(r => r.src === 'eb' && r.accId === 'a_ca'));
  assert.deepStrictEqual(bCa.rows.map(r => r.desc), ['LIDL'], 'o movimento do extrato não se repete');

  // a Moey foi para uma conta nova; ao escolher a conta «Moey», os movimentos passam para lá e a conta nova desaparece
  assert.notStrictEqual(mo.accId, 'a_moey');
  const tmp = mo.accId;
  // a nota escrita no movimento do banco que repete o do extrato passa para o do extrato
  const m0 = state.batches.flatMap(b => b.rows).find(x => x.src === 'eb' && x.date === '2026-11-20');
  assert.strictEqual((await a('PUT', 'api/settings', { ...state.settings, notas: { [m0.id]: { text: 'com a Ana' } } })).status, 200);
  const r = await a('PUT', 'api/banks/account', { uid: 'moey', accId: 'a_moey' });
  assert.deepStrictEqual((await a('GET', 'api/state')).body.settings.notas, { 'moey-1': { text: 'com a Ana' } });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.movidos, 1);
  state = (await a('GET', 'api/state')).body;
  assert.ok(state.batches.some(b => b.rows.some(x => x.src === 'eb' && x.accId === 'a_moey' && x.account === 'Moey')));
  assert.ok(!state.settings.accounts.some(x => x.id === tmp), 'a conta criada pela ligação, vazia, sai');

  // o que a página grava enquanto o banco responde não se perde, e os movimentos novos ficam classificados
  let free; const asked = new Promise(x => { EB.waiting = x; }); EB.hold = new Promise(x => { free = x; });
  EB.byAcc.moey.unshift(tx('m2', '2026-12-05', 3, 'DBIT', 'PADARIA'));
  const run = a('POST', 'api/banks/sync', {}); await asked;
  const cur = (await a('GET', 'api/state')).body.settings;
  assert.strictEqual((await a('PUT', 'api/settings', { ...cur, accounts: [...cur.accounts, { id: 'a_nova', name: 'Nova', kind: 'cash' }], notas: { 'ca-1': { text: 'escrita a meio' } } })).status, 200);
  free(); EB.hold = null; assert.strictEqual((await run).body.added, 1);
  const end = (await a('GET', 'api/state')).body, nid = end.batches.flatMap(b => b.rows).find(x => x.desc === 'PADARIA').id;
  assert.ok(end.settings.accounts.some(x => x.id === 'a_nova')); assert.deepStrictEqual(end.settings.notas, { 'ca-1': { text: 'escrita a meio' } }); assert.ok(end.settings.overrides[nid]);
  for (const l of ts) assert.strictEqual((await a('DELETE', 'api/banks/links/' + encodeURIComponent(l.id))).status, 200);
});

test('Enable Banking: aplicação do servidor ou do utilizador', async () => {
  const ana = client(), rui = client();
  assert.strictEqual((await ana('POST', 'api/auth/login', { username: 'ana', password: 'palavra-passe-1' })).status, 200);
  assert.strictEqual((await ana('POST', 'api/users', { username: 'rui', password: 'palavra-passe-3' })).status, 200);
  assert.strictEqual((await rui('POST', 'api/auth/login', { username: 'rui', password: 'palavra-passe-3' })).status, 200);
  await rui('PUT', 'api/settings', { cats: [{ name: 'Outros', kind: 'expense', subs: ['Sem categoria'] }], rules: [], accounts: [] });
  // sem aplicação do servidor: o rui ainda não pode ligar bancos
  let st = (await rui('GET', 'api/banks')).body;
  assert.strictEqual(st.configured, false); assert.strictEqual(st.mode, 'server'); assert.strictEqual(st.server, null);
  assert.strictEqual((await rui('PUT', 'api/banks/config', { mode: 'server' })).status, 400);
  // só o administrador define a aplicação do servidor
  assert.strictEqual((await rui('PUT', 'api/banks/server', { appId: APP, key: PEM })).status, 403);
  const sv = await ana('PUT', 'api/banks/server', { appId: APP, key: PEM });
  assert.strictEqual(sv.status, 200, JSON.stringify(sv.body)); assert.strictEqual(sv.body.app.name, 'Mealheiro');
  st = (await rui('GET', 'api/banks')).body;
  assert.strictEqual(st.configured, true); assert.strictEqual(st.from, 'server'); assert.strictEqual(st.server.appId, APP); assert.strictEqual(st.server.from, 'page');
  assert.ok(!JSON.stringify(st).includes('PRIVATE KEY'));
  // a ana continua com a sua (escolheu-a ao guardá-la)
  assert.strictEqual((await ana('GET', 'api/banks')).body.from, 'user');
  // o rui liga um banco com a aplicação do servidor
  EB.accounts = [{ uid: 'acc-1', account_id: { iban: 'PT50000000000000000000777' }, name: 'Conta', currency: 'EUR' }];
  const c = await rui('POST', 'api/banks/connect', { aspsp: 'Banco Teste' });
  assert.strictEqual(c.status, 200);
  await rui('GET', 'bancos/retorno?code=z&state=' + stateOf(c.body.url));
  st = await waitIdle(rui);
  assert.strictEqual(st.links.length, 1); assert.ok(st.links[0].accounts[0].lastSync);
  // passa a usar a sua própria aplicação: sem ela gravada não fica configurado; com outra aplicação, a ligação antiga pede para voltar a ligar
  assert.strictEqual((await rui('PUT', 'api/banks/config', { mode: 'own' })).status, 200);
  assert.strictEqual((await rui('GET', 'api/banks')).body.configured, false);
  assert.strictEqual((await rui('PUT', 'api/banks/config', { appId: APP2, key: PEM })).status, 200);
  st = (await rui('GET', 'api/banks')).body; assert.strictEqual(st.from, 'user'); assert.strictEqual(st.mode, 'own');
  const r = await rui('POST', 'api/banks/sync', {});
  assert.strictEqual(r.status, 200); assert.match(r.body.errors.join(' '), /outra aplicação/);
  assert.match((await rui('GET', 'api/banks')).body.links[0].error, /outra aplicação/);
  // volta à do servidor: a ligação volta a funcionar
  assert.strictEqual((await rui('PUT', 'api/banks/config', { mode: 'server' })).status, 200);
  assert.deepStrictEqual((await rui('POST', 'api/banks/sync', {})).body.errors, []);
  // apagar a aplicação do servidor
  assert.strictEqual((await ana('PUT', 'api/banks/server', { clear: true })).status, 200);
  assert.strictEqual((await rui('GET', 'api/banks')).body.configured, false);
  EB.accounts = null;
});

test('Enable Banking: conta do Mealheiro pelo IBAN, número de conta ou nome do banco', () => {
  const B = require('../server/banks.js');
  const L = [{ id: '1', name: 'Crédito Agrícola ·1630' }, { id: '2', name: 'Moey', iban: 'PT50X' }, { id: '3', name: 'Caixa Geral de Depósitos' }];
  assert.strictEqual(B.matchAccount(L, 'PT50X', null).id, '2');
  assert.strictEqual(B.matchAccount(L, 'PT50 0045 0000 0000 0001 6300 6', null).id, '1');
  assert.strictEqual(B.matchAccount(L, 'PT50000000000000000000099', 'Caixa Geral de Depósitos').id, '3');
  assert.strictEqual(B.matchAccount(L, 'PT50000000000000000000099', 'Crédito Agrícola').id, '1');
  assert.strictEqual(B.matchAccount(L, 'PT50000000000000000000099', null), null);
});

test('Enable Banking: conversão de um movimento', () => {
  const B = require('../server/banks.js');
  const acc = { uid: 'u1' }, m = { id: 'a1', name: 'Moey' };
  const r = B.toRow({ transaction_id: 't1', booking_date: '2026-12-01', value_date: '2026-12-02', credit_debit_indicator: 'DBIT', transaction_amount: { amount: '-9.99', currency: 'EUR' },
    remittance_information: ['NETFLIX', ' COM'], creditor: { name: 'Netflix' }, balance_after_transaction: { balance_amount: { amount: '100.01' } } }, acc, m);
  assert.strictEqual(r.amount, -9.99); assert.strictEqual(r.desc, 'NETFLIX COM'); assert.strictEqual(r.valueDate, '2026-12-02'); assert.strictEqual(r.balance, 100.01);
  assert.strictEqual(r.counterparty, undefined, 'o nome já está na descrição');
  assert.strictEqual(r.id, B.toRow({ transaction_id: 't1', booking_date: '2026-12-01', credit_debit_indicator: 'DBIT', transaction_amount: { amount: '1' } }, acc, m).id, 'o id vem da referência do banco');
  assert.strictEqual(B.toRow({ booking_date: 'x', transaction_amount: { amount: '1' } }, acc, m), null);
  assert.strictEqual(B.knownName('Caixa Central de Crédito Agrícola Mútuo'), 'Crédito Agrícola');
  assert.strictEqual(B.knownName('Moey!'), 'Moey');
});
