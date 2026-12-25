'use strict';
// Calendário de investimentos: previsões de dividendos e resultados, leitura da Alpha Vantage, pedidos poupados e a ferramenta MCP.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const C = require('../public/calendario.js');
const Calendar = require('../server/calendar.js');

const T = '2026-12-25', Y = '2027-12-25', ex = L => L.map(x => x.ex);
test('dividendos previstos: trimestrais, mensais, anuais, extraordinários e interrompidos', () => {
  const q = [['2025-11-10', 1.0], ['2026-02-10', 1.0], ['2026-05-11', 1.05], ['2026-08-10', 1.05], ['2026-11-10', 1.05]];
  // quatro por ano, com o último valor; o de novembro do ano passado não se junta ao que já houve
  let P = C.project(C.known({ divs: q }), T, Y);
  assert.deepStrictEqual(ex(P), ['2027-02-09', '2027-05-10', '2027-08-09', '2027-11-09']); assert.ok(P.every(x => x.amt === 1.05 && x.est && !x.pay));
  // um anunciado toma o lugar da previsão e diz quantos dias demora o pagamento (31, que cai num domingo e passa para segunda)
  const K = C.known({ divs: q, av: [{ ex: '2027-02-12', pay: '2027-03-12', amt: 1.1 }, { ex: '2026-11-10', pay: '2026-12-10', amt: 1.05 }, { ex: '2020-01-02', pay: '', amt: 9 }] });
  assert.strictEqual(K.length, 6); assert.strictEqual(K[4].pay, '2026-12-10');
  P = C.project(K, T, Y); assert.deepStrictEqual(ex(P), ['2027-05-10', '2027-08-09', '2027-11-09']); assert.strictEqual(P[0].amt, 1.1); assert.strictEqual(P[0].pay, '2027-06-08');
  // extraordinário: não se repete, mesmo sendo o mais recente
  P = C.project(C.known({ divs: [...q, ['2026-12-15', 15]] }), T, Y); assert.strictEqual(P.length, 4); assert.ok(P.every(x => x.amt === 1.05));
  // intercalar e final: cada um com o seu valor; anual
  P = C.project(C.known({ divs: [['2025-05-05', 2], ['2025-11-04', 1], ['2026-05-04', 2.2], ['2026-11-03', 1.1]] }), T, Y); assert.deepStrictEqual(P.map(x => x.amt), [2.2, 1.1]);
  assert.deepStrictEqual(ex(C.project(C.known({ divs: [['2025-05-05', 2], ['2026-05-04', 2.2]] }), T, Y)), ['2027-05-03']);
  // mensal
  const m = Array.from({ length: 14 }, (_, i) => [new Date(Date.UTC(2025, 10 + i, 1)).toISOString().slice(0, 10), 0.25]); P = C.project(C.known({ divs: m }), T, Y); assert.strictEqual(P.length, 12); assert.strictEqual(new Set(P.map(x => x.ex.slice(0, 7))).size, 12);
  // deixou de pagar
  assert.deepStrictEqual(C.project(C.known({ divs: q.slice(0, 3) }), T, Y), []); assert.deepStrictEqual(C.project([], T, Y), []);
});

test('resultados: a data publicada ganha; sem ela, a do ano passado', () => {
  assert.deepStrictEqual(C.nextResults({ earn: [{ d: '2027-01-28' }, { d: '2026-12-01' }], past: ['2026-01-29'] }, T).map(x => [x.d, x.est]), [['2027-01-28', false]]);
  assert.deepStrictEqual(C.nextResults({ past: ['2026-10-29', '2026-07-30', '2026-04-30', '2026-01-29', '2025-10-30'] }, T), [{ d: '2027-01-28', est: true }]);
  assert.deepStrictEqual(C.nextResults({ past: ['2024-10-29'] }, T), []); assert.deepStrictEqual(C.nextResults({}, T), []);
});

test('ativos e totais: soma contas, junta a watchlist e converte', () => {
  const st = { watchlist: [{ sym: 'acme' }, { sym: 'NOVA', name: 'Nova' }, { sym: 'BTC-EUR' }], fx: { USD: { rate: 0.5 } }, secMap: { 'BOLSA.AS': 'BLS' } };
  const L = C.titles(st, [{ symbol: 'ACME', name: 'Acme', open: true, qty: 2, cls: 'security' }, { symbol: 'ACME', name: 'Acme', open: true, qty: 3, cls: 'security' }, { symbol: 'BOLSA.AS', name: 'Bolsa', open: true, qty: 1, cls: 'security' }, { symbol: 'FOI', name: 'Foi', open: false, qty: 0 }, { symbol: '', name: 'Sem', open: true, qty: 1 }]);
  assert.deepStrictEqual(L.map(t => [t.sym, t.us, t.qty, t.held]), [['ACME', 'ACME', 5, true], ['BOLSA.AS', 'BLS', 1, true], ['NOVA', 'NOVA', 0, false]]);
  const data = { ACME: { ccy: 'USD', divs: [['2026-12-02', 1]], av: [{ ex: '2026-12-02', pay: '2026-12-30', amt: 1 }], earn: [{ d: '2027-01-28', eps: 2, ccy: 'USD' }] }, 'BOLSA.AS': { ccy: 'SEK', divs: [['2026-05-04', 3]] }, NOVA: { ccy: 'USD', divs: [['2026-06-01', 1]] } };
  const B = C.build(st, L, data, { today: T });
  assert.deepStrictEqual(B.ev.slice(0, 3).map(e => [e.date, e.type, e.sym, e.total]), [['2026-12-02', 'ex', 'ACME', 2.5], ['2026-12-30', 'pay', 'ACME', 2.5], ['2027-01-28', 'res', 'ACME', undefined]]);
  assert.strictEqual(B.months.length, 12); assert.deepStrictEqual(B.months[0], { m: '2026-12', sure: 2.5, est: 0, n: 1 }); assert.strictEqual(B.total, 2.5);
  assert.deepStrictEqual(B.noFx, ['SEK']); assert.ok(B.ev.some(e => e.sym === 'NOVA' && e.est && e.total == null));
  assert.strictEqual(C.build({ ...st, fx: {} }, L, data, { today: T, eurusd: 1.25 }).months[0].sure, 4);   // o câmbio da corretora, na falta de outro
});

test('leitura da Alpha Vantage', () => {
  const m = Calendar.parseEarnings('symbol,name,reportDate,fiscalDateEnding,estimate,currency,timeOfTheDay\r\nACME,"ACME, INC.",2027-01-28,2026-12-31,1.5,USD,post-market\r\nNOVA,NOVA,2027-02-01,2026-12-31,,USD,\r\n');
  assert.deepStrictEqual(m, { ACME: [['2027-01-28', '2026-12-31', 1.5, 'USD', 'post-market']], NOVA: [['2027-02-01', '2026-12-31', null, 'USD', '']] });
  assert.strictEqual(Calendar.parseEarnings('<html>erro</html>'), null);
  assert.deepStrictEqual(Calendar.parseDividends({ data: [{ ex_dividend_date: '2027-02-12', payment_date: 'None', amount: '1.1' }, { ex_dividend_date: 'None', amount: '1' }] }), [{ ex: '2027-02-12', pay: '', amt: 1.1 }]);
  assert.strictEqual(Calendar.parseDividends({}), null);
});

test('pedidos: um por dia para os resultados, poucos para os dividendos, e pausa no limite', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-cal-')), asked = []; let clock = Date.parse(T + 'T10:00:00Z'), limit = false;
  const readJson = async (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } }, writeJson = async (f, x) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(x)); };
  const fetchFn = async url => { const q = new URL(url).searchParams; asked.push(q.get('symbol') || q.get('function')); return new Response(limit ? JSON.stringify({ Information: 'API key as CHAVE-SECRETA and our standard API rate limit is 25 requests per day.' }) : q.get('symbol') ? JSON.stringify({ data: [] }) : 'symbol,reportDate\nT0,2027-01-28\n'); };
  const make = () => Calendar.create({ readJson, writeJson, userDir: id => path.join(dir, id), now: () => clock, fetchFn, gapMs: 0, waitMs: 5000, sec: () => null, market: () => ({ dividends: async s => ({ currency: 'USD', divs: s === 'SEM' ? [] : [['2026-11-10', 1]] }) }) });
  const titles = [...Array.from({ length: 11 }, (_, i) => ({ sym: 'T' + i, us: 'T' + i, held: i === 10 })), { sym: 'SEM', us: 'SEM', held: true }, { sym: 'T.AS', us: '', held: true }];
  try {
    let cal = make(), r = await cal.get({ id: 'u' }, {}, 'k', titles);
    assert.strictEqual(r.busy, false); assert.deepStrictEqual(asked.slice(0, 2), ['EARNINGS_CALENDAR', 'T10']); assert.strictEqual(asked.length, 9); assert.strictEqual(r.left, 3); assert.strictEqual(r.items.T0.earn[0].d, '2027-01-28');
    await cal.get({ id: 'u' }, {}, 'k', titles); assert.strictEqual(asked.length, 9);
    cal = make(); await cal.get({ id: 'u' }, {}, 'k', titles); assert.strictEqual(asked.length, 9);   // o limite do dia sobrevive a um reinício
    clock += 864e5; r = await make().get({ id: 'u' }, {}, 'k', titles); assert.strictEqual(asked.length, 13); assert.strictEqual(r.left, 0);
    clock += 864e5; limit = true; cal = make(); r = await cal.get({ id: 'u' }, {}, 'k', titles); assert.strictEqual(asked.length, 14); assert.match(r.warn, /25 por dia/); assert.ok(!JSON.stringify(r).includes('CHAVE')); assert.strictEqual(r.items.T0.earn.length, 1);   // fica o que já havia
    clock += 36e5; await cal.get({ id: 'u' }, {}, 'k', titles); assert.strictEqual(asked.length, 14);
    const n = asked.length; r = await make().get({ id: 'sem' }, {}, '', titles); assert.strictEqual(asked.length, n); assert.strictEqual(r.key, false); assert.strictEqual(r.left, 0);
    const back = await cal.keep('u'); fs.rmSync(path.join(dir, 'u'), { recursive: true }); await back(); assert.ok(fs.existsSync(path.join(dir, 'u', 'calendario', 'resultados.json')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('rota e ferramenta MCP', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-cal-')), DAY = 864e5, day = n => new Date(Date.now() + n * DAY).toISOString().slice(0, 10), ts = n => Math.floor((Date.now() + n * DAY) / 1000);
  const fake = http.createServer((q, s) => { const u = new URL(q.url, 'http://x'); s.setHeader('content-type', 'application/json');
    if (u.pathname === '/query') return s.end(u.searchParams.get('symbol') ? JSON.stringify({ data: [{ ex_dividend_date: day(5), payment_date: day(20), amount: '0.5' }] }) : `symbol,reportDate,fiscalDateEnding,estimate,currency,timeOfTheDay\nACME,${day(10)},${day(-20)},1.5,USD,pre-market\n`);
    s.end(JSON.stringify({ chart: { result: [{ meta: { currency: 'USD', gmtoffset: 0 }, timestamp: [ts(-1)], indicators: { quote: [{ close: [100], open: [100], high: [100], low: [100], volume: [1] }] }, events: { dividends: Object.fromEntries([-270, -180, -90].map(n => [n, { date: ts(n), amount: 0.5 }])) } }] } })); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r)); const at = 'http://127.0.0.1:' + fake.address().port;
  Object.assign(process.env, { DATA_DIR: dir, SEC: 'off', YAHOO_BASE: at, ALPHA_VANTAGE_BASE: at, ALPHA_VANTAGE_KEY: 'k' }); for (const k of ['ADMIN_USERNAME', 'ADMIN_PASSWORD', 'YAHOO', 'MCP']) delete process.env[k];
  const srv = require('../server/server.js'); await srv.init(); const s = http.createServer(srv.handle); await new Promise(r => s.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.address().port}/`;
  try {
    assert.strictEqual((await fetch(base + 'api/calendar')).status, 401);
    let cookie = ''; const a = async (method, p, body) => { const r = await fetch(base + 'api/' + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body ? JSON.stringify(body) : undefined }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; return r.json(); };
    await a('POST', 'auth/setup', { username: 'ana', password: 'palavra-passe-1' });
    await a('PUT', 'settings', { cats: [{ name: 'X', kind: 'expense', subs: [] }], accounts: [{ id: 'c1', name: 'Corretora', kind: 'invest' }], assets: [{ id: 's1', cls: 'security', name: 'Acme', ccy: 'USD', sym: 'ACME' }], trades: [{ id: 't1', acc: 'c1', asset: 's1', date: '2025-01-02', qty: 10, price: 50 }], fx: { USD: { rate: 0.8 } } });
    let r; for (let i = 0; i < 20; i++) { r = await a('GET', 'calendar'); if (!r.busy) break; await new Promise(z => setTimeout(z, 300)); }
    assert.strictEqual(r.busy, false); assert.strictEqual(r.items.ACME.divs.length, 3); assert.strictEqual(r.items.ACME.av[0].ex, day(5));
    const tok = (await a('POST', 'mcp/tokens', { name: 't' })).token, m = await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'calendario_investimentos', arguments: { ate: day(30) } } }) })).json(), o = JSON.parse(m.result.content[0].text);
    assert.deepStrictEqual(o.eventos.map(e => [e.data, e.tipo, e.prevista, e.total]), [[day(5), 'dia sem direito ao dividendo', false, 4], [day(10), 'resultados', false, undefined], [day(20), 'pagamento de dividendo', false, 4]]);
  } finally { s.close(); fake.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
