'use strict';
// Contas das empresas: leitura dos factos da SEC, rácios, rota da app e ferramenta MCP (com uma SEC falsa).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Fund = require('../public/fund.js');
const { empresa } = require('./sec-falsa.js');

const J = empresa({ name: 'Acme Corp', years: [2022, 2023, 2024, 2025], rev: y => 1000 + (y - 2022) * 100 });
const by = (L, y, q) => L.find(r => r.y === y && (q === undefined || r.q === q)), r2 = v => Math.round(v * 100) / 100;

test('anos e trimestres: acumulados, 4.º trimestre e valores corrigidos', () => {
  const f = Fund.normalize(J); assert.strictEqual(f.ccy, 'USD'); assert.strictEqual(f.form, '10-K'); assert.deepStrictEqual(f.annual.map(r => r.y), [2022, 2023, 2024, 2025]);
  const a = by(f.annual, 2025); assert.strictEqual(a.rev, 1300); assert.strictEqual(a.ni, 260); assert.strictEqual(a.ocf, 390); assert.strictEqual(a.end, '2025-12-31');
  assert.strictEqual(a.gp, 780);   // sem lucro bruto declarado: receitas menos custo
  assert.strictEqual(a.cash, 300); assert.strictEqual(a.debt, 250);   // aplicações somam ao dinheiro; dívida corrente à de longo prazo
  assert.strictEqual(by(f.annual, 2022).rev, 1001);   // corrigido numa entrega posterior
  // os trimestres somam o ano, tanto nos valores diretos como nos fluxos de caixa, que vêm acumulados
  for (const k of ['rev', 'ni', 'ocf', 'cx', 'eps']) assert.strictEqual(r2([1, 2, 3, 4].reduce((s, q) => s + by(f.quarters, 2025, q)[k], 0)), r2(a[k]), k);
  assert.ok(by(f.quarters, 2025, 2).ocf > 0 && by(f.quarters, 2025, 2).ocf < 150);
  assert.strictEqual(f.quarters.at(-1).y, 2026); assert.strictEqual(f.quarters.at(-1).q, 1);   // o ano ainda por fechar
});
test('ano fiscal que não acaba em dezembro e moedas', () => {
  assert.deepStrictEqual(Fund.normalize(empresa({ years: [2024, 2025], rev: () => 100, month: 1 })).annual.map(r => [r.y, r.end]), [[2024, '2024-01-31'], [2025, '2025-01-31']]);
  const f = Fund.normalize(empresa({ years: [2024, 2025], rev: () => 100, ccy: 'EUR', form: '20-F' })); assert.strictEqual(f.ccy, 'EUR'); assert.strictEqual(f.form, '20-F');
  assert.strictEqual(Fund.normalize({ facts: {} }), null); assert.strictEqual(Fund.normalize(null), null);
});
test('rácios, desdobramentos, últimos 12 meses e múltiplos', () => {
  const f = Fund.normalize(J), a = by(f.annual, 2025), d = Fund.derive(a); assert.strictEqual(d.fcf, 390 - 65); assert.strictEqual(d.mn, 0.2); assert.strictEqual(d.eps, 2.6); assert.strictEqual(d.sh, 100);
  // um desdobramento de 10 para 1 depois da entrega acerta os dois; um anterior não mexe
  const s = Fund.derive(a, [['2026-06-01', 10]]); assert.strictEqual(r2(s.eps), 0.26); assert.strictEqual(s.sh, 1000); assert.strictEqual(Fund.derive(a, [['2025-01-01', 10]]).eps, 2.6);
  const T = Fund.ttm(f); assert.strictEqual(T.ttm, true); assert.strictEqual(T.end, '2026-03-31'); assert.strictEqual(r2(T.rev), r2(1300 - by(f.quarters, 2025, 1).rev + by(f.quarters, 2026, 1).rev));
  assert.strictEqual(Fund.ttm({ ...f, quarters: [] }).rev, 1300);
  const m = Fund.multiples({ ...d }, 26); assert.strictEqual(m.pe, 10); assert.strictEqual(m.cap, 2600); assert.strictEqual(m.ps, 2); assert.strictEqual(m.pfcf, 8); assert.strictEqual(m.ev, 2550);
  assert.strictEqual(Fund.multiples({ ...d, eps: -1 }, 26).pe, null);   // com prejuízo não há P/E
  assert.strictEqual(r2(Fund.cagr([{ end: '2022-12-31', rev: 100 }, { end: '2024-12-31', rev: 121 }], 'rev')), 0.1); assert.strictEqual(Fund.cagr([{ end: '2022-12-31', rev: -1 }, { end: '2024-12-31', rev: 1 }], 'rev'), null);
  // sem investimento declarado não se inventa o fluxo livre
  assert.strictEqual(Fund.derive({ ocf: 10, cx: null }).fcf, null);
});

test('rota e MCP: pede o contacto, guarda em cache e aguenta falhas da SEC', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-sec-')), asked = []; let down = false;
  const fake = http.createServer((q, s) => { asked.push([q.url, q.headers['user-agent']]); if (down) { s.writeHead(503); return s.end(); }
    if (q.url.endsWith('company_tickers.json')) return s.end(JSON.stringify({ 0: { cik_str: 42, ticker: 'ACME', title: 'Acme' }, 1: { cik_str: 43, ticker: 'FUND', title: 'Um ETF' } }));
    if (q.url.endsWith('/CIK0000000042.json')) return s.end(JSON.stringify(J)); s.writeHead(404); s.end(); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off', SEC_BASE: 'http://127.0.0.1:' + fake.address().port }); for (const k of ['ADMIN_USERNAME', 'ADMIN_PASSWORD', 'SEC', 'SEC_CONTACT', 'MCP']) delete process.env[k];
  const srv = require('../server/server.js'); await srv.init(); const s = http.createServer(srv.handle); await new Promise(r => s.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.address().port}/`;
  try {
    let cookie = ''; const a = async (method, p, body) => { const r = await fetch(base + 'api/' + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body ? JSON.stringify(body) : undefined }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, body: await r.json() }; };
    await a('POST', 'auth/setup', { username: 'ana', password: 'palavra-passe-1' });
    assert.deepStrictEqual((await a('GET', 'company?symbol=ACME')).body, { need: 'contact', admin: true }); assert.strictEqual(asked.length, 0);
    assert.strictEqual((await a('PUT', 'company/contact', { contact: 'isto não é' })).status, 400);
    assert.strictEqual((await a('PUT', 'company/contact', { contact: 'ana@exemplo.pt' })).status, 200);
    let r = await a('GET', 'company?symbol=acme'); assert.strictEqual(r.body.name, 'Acme Corp'); assert.strictEqual(r.body.annual.length, 4); assert.match(asked[0][1], /^Mealheiro\/\S+ ana@exemplo\.pt$/);
    const n = asked.length; await a('GET', 'company?symbol=ACME'); assert.strictEqual(asked.length, n);   // da cache
    assert.match((await a('GET', 'company?symbol=NADA')).body.none, /não está na lista/); assert.match((await a('GET', 'company?symbol=FUND')).body.none, /não tem contas/);
    assert.strictEqual((await a('GET', 'company?symbol=..%2Fx')).status, 400);
    // com a SEC em baixo servem as contas guardadas
    const f = path.join(dir, 'cache/sec/42.json'), c = JSON.parse(fs.readFileSync(f)); c.at = 0; fs.writeFileSync(f, JSON.stringify(c)); down = true;
    r = await a('GET', 'company?symbol=ACME'); assert.strictEqual(r.body.stale, true); assert.strictEqual(r.body.annual.length, 4);
    const tok = (await a('POST', 'mcp/tokens', { name: 't' })).body.token;
    const x = await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'contas_empresa', arguments: { simbolo: 'ACME', periodos: 2 } } }) })).json();
    const o = JSON.parse(x.result.content[0].text); assert.strictEqual(o.periodos.length, 2); assert.strictEqual(o.periodos[1].receitas, 1300); assert.strictEqual(o.periodos[1].margem_liquida_pct, 20); assert.strictEqual(o.multiplos, null);
  } finally { s.close(); fake.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
