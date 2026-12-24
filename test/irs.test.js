'use strict';
// IRS dos investimentos: as contas partilhadas (public/irs.js) e a ferramenta MCP. Dados inventados.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Irs = require('../public/irs.js');
const Invest = require('../public/invest.js');

const near = (a, b, e = 0.011) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
// linha da DEGIRO: valor sem comissão e comissão positiva; o total já a leva
const dg = (date, isin, product, qty, val, fee = 0, o = {}) => ({ src: 'degiro', date, time: '10:00', isin, product, qty, price: val / Math.abs(qty), priceCcy: 'EUR', fee: -fee, autofx: 0, totalEur: (qty > 0 ? -val : val) - fee, ...o });
const A = ['US0000000001', 'EMPRESA A INC'], E = ['IE0000000002', 'VANGUARD MUNDO UCITS ETF'];
const st = { accounts: [{ id: 'd', name: 'DEGIRO', kind: 'invest', aliases: ['DEGIRO'] }] };
const run = (rows, movs = [], year = 2026, s = {}) => Irs.run(st, rows, movs, year, s);

test('vendas: as compras mais antigas primeiro, com as comissões à parte', () => {
  const r = run([dg('2026-01-10', ...A, 10, 1000, 2), dg('2026-02-10', ...A, 10, 1200, 2), dg('2026-05-10', ...A, -15, 1800, 3)]);
  assert.deepStrictEqual(r.sales.map(x => [x.buy, x.qty, x.buyVal, x.sellVal, x.fees, x.gain]), [['2026-01-10', 10, 1000, 1200, 4, 196], ['2026-02-10', 5, 600, 600, 2, -2]]);
  assert.deepStrictEqual([r.sales[0].code, r.sales[0].country, r.sales[0].annex, r.sales[0].short], ['G01', 'US', 'J', true]);
  near(r.gains, 194); near(r.auto.invest, 194 * 0.28); assert.strictEqual(r.best, r.auto);
  // o lucro é o mesmo da página dos investimentos
  near(r.rawGains, Invest.fifo([dg('2026-01-10', ...A, 10, 1000, 2), dg('2026-02-10', ...A, 10, 1200, 2), dg('2026-05-10', ...A, -15, 1800, 3)]).realized[0].pl);
});

test('tempo de detenção: 10%, 20% e 30%, e o coeficiente só nas ações', () => {
  assert.deepStrictEqual([['2024-05-10', '2026-05-10'], ['2024-05-10', '2026-05-11'], ['2021-05-10', '2026-05-09'], ['2021-05-10', '2026-05-10'], ['2018-05-10', '2026-05-10']].map(x => Irs.exclusion(...x)), [0, 10, 10, 20, 30]);
  const r = run([dg('2022-01-10', ...A, 1, 1000), dg('2022-01-10', ...E, 1, 1000), dg('2026-05-10', ...A, -1, 1500), dg('2026-05-10', ...E, -1, 1500)]);
  const [a, e] = [r.sales.find(x => x.code === 'G01'), r.sales.find(x => x.code === 'G20')];
  assert.deepStrictEqual([a.coef, a.gain, a.exc, a.net], [1.08, 420, 10, 378]); assert.deepStrictEqual([e.coef, e.gain, e.net], [1, 500, 450]);
  // as perdas encolhem na mesma proporção
  assert.strictEqual(run([dg('2022-01-10', ...E, 1, 1000), dg('2026-05-10', ...E, -1, 900)]).sales[0].net, -90);
});

test('desdobramentos, falta da compra e títulos sem custo', () => {
  const r = run([dg('2026-01-10', ...A, 2, 1000), dg('2026-02-10', ...A, -2, 1100), dg('2026-02-10', ...A, 20, 1100), dg('2026-03-10', ...A, -10, 700, 1)]);
  assert.strictEqual(r.sales.length, 1); assert.deepStrictEqual([r.sales[0].buyVal, r.sales[0].sellVal, r.sales[0].buy], [500, 700, '2026-01-10']);
  // vender e recomprar no mesmo dia não é um desdobramento
  assert.strictEqual(run([dg('2026-01-10', ...A, 2, 1000), dg('2026-02-10', ...A, -2, 1100, 1), dg('2026-02-10', ...A, 2, 1099, 1)]).sales.length, 1);
  const u = run([dg('2026-02-10', ...A, -2, 100)]); assert.strictEqual(u.sales[0].buy, null); assert.strictEqual(u.gains, 100); assert.ok(u.warnings.some(w => w.id === 'uncovered'));
  assert.ok(run([dg('2026-01-10', ...A, 2, 0), dg('2026-02-10', ...A, -2, 40)]).warnings.some(w => w.id === 'free'));
});

const mv = (date, isin, product, amount, tax) => ({ date, acc: 'd', isin, product, desc: (tax ? 'Imposto sobre dividendo · ' : 'Dividendo · ') + product, amount, ...(tax ? { category: 'Finanças e Estado', sub: 'Impostos e taxas' } : { category: 'Investimentos', sub: 'Dividendos' }) });
test('dividendos: por país, com o crédito limitado pela convenção e as correções da corretora', () => {
  const M = [mv('2026-03-01', ...A, 100), mv('2026-03-01', ...A, -30, 1), mv('2026-04-01', ...E, 50), mv('2026-05-01', 'PT0000000003', 'EMPRESA P SGPS', 10)];
  const r = run([], M); assert.deepStrictEqual(r.income.filter(x => !x.pt).map(x => [x.code, x.country, x.gross, x.tax, x.credit, x.lost]), [['E11', 'US', 100, 30, 15, 15], ['E22', 'IE', 50, 0, 0, 0]]);
  assert.strictEqual(r.div, 150); near(r.auto.invest, 150 * 0.28 - 15); assert.ok(r.warnings.some(w => w.id === 'lost'));
  // o imposto devolvido desconta: 30 retidos, 30 devolvidos e 15 retidos de novo
  const D = Invest.dividends([mv('2026-03-01', ...A, 100), mv('2026-03-01', ...A, -30, 1), mv('2026-07-01', ...A, 30, 1), mv('2026-07-01', ...A, -15, 1)]); assert.strictEqual(D.tax, -15);
  // Taiwan não tem convenção: conta o que foi retido, até aos 28%
  const tw = run([], [mv('2026-03-01', 'US0000000009', 'ADR ON EMPRESA T', 100), mv('2026-03-01', 'US0000000009', 'ADR ON EMPRESA T', -21, 1)], 2026, { titles: { US0000000009: { c: 'TW' } } }); assert.strictEqual(tw.credit, 21); assert.ok(!tw.warnings.length);
});

test('escalões: a coleta bate certo com as taxas médias da lei', () => {
  // coluna B do artigo 68.º: taxa média no limite de cada escalão
  const med = { 2025: [12.5, 13.68, 15.982, 17.897, 20.794, 25.277, 26.607, 34.929], 2026: [12.2, 13.212, 15.416, 17.277, 20.136, 24.732, 26.103, 34.658] };
  for (const y of [2025, 2026]) { const R = Irs.rules(y); R.br.slice(0, -1).forEach(([hi], i) => near(Irs.coleta(hi, R) - Math.max(0, hi - 80000) * 0.025, hi * med[y][i] / 100, hi * 0.00002)); }
  assert.strictEqual(Irs.rules(2030).exact, false); assert.strictEqual(Irs.rules(2030).from, 2026);
});

test('englobar: compensa nos escalões baixos, não nos altos, e é obrigatório no último para menos de um ano', () => {
  const rows = [dg('2026-01-10', ...A, 1, 1000), dg('2026-05-10', ...A, -1, 2000)], y = v => ({ y: { 2026: v } });
  const lo = run(rows, [], 2026, y({ gross: 18000, ret: 1500 })); assert.strictEqual(lo.best.gE, true); near(lo.best.invest, 207); near(lo.best.balance, lo.best.total - 1500);
  const hi = run(rows, [], 2026, y({ gross: 60000 })); assert.strictEqual(hi.best.gE, false); near(hi.best.invest, 280);
  const top = run(rows, [], 2026, y({ gross: 120000 })); assert.strictEqual(top.auto.must, true); near(top.auto.invest, 1000 * (0.48 + 0.025));
  // perdas de anos anteriores só contam a englobar
  const p = run(rows, [], 2026, y({ gross: 60000, losses: 900 })); assert.strictEqual(p.best.gE, true); near(p.auto.invest, 280);
  // perdas no ano: nada a pagar
  assert.strictEqual(run([dg('2026-01-10', ...A, 1, 1000), dg('2026-05-10', ...A, -1, 500)]).auto.invest, 0);
});

test('IRS Jovem e deduções', () => {
  const y = v => ({ y: { 2026: v } }), n = run([], [], 2026, y({ gross: 20000 })).auto, j = run([], [], 2026, y({ gross: 20000, jovem: 5 })).auto;
  near(j.total, n.total / 2); assert.strictEqual(run([], [], 2026, y({ gross: 20000, jovem: 1 })).auto.total, 0);
  near(run([], [], 2026, y({ gross: 60000, jovem: 1 })).work.exempt, 29542.15);
  const d = Irs.deductions({ geral: 5000, saude: 1000, educ: 1000, renda: 12000, outras: 100 }, 20000, Irs.rules(2026)); assert.deepStrictEqual([d.geral, d.saude, d.educ, d.renda, d.total], [250, 150, 300, 900, 1700]);
  assert.strictEqual(Irs.deductions({ saude: 10000, renda: 12000 }, 90000, Irs.rules(2026)).total, 1000);
});

test('ano por omissão, CSV e operações à mão', () => {
  assert.strictEqual(Irs.defaultYear([2027, 2026], '2027-04-10'), 2026); assert.strictEqual(Irs.defaultYear([2027, 2026], '2027-07-01'), 2027);
  const c = Irs.csv(run([dg('2026-01-10', ...A, 1, 1000, 1), dg('2026-05-10', ...A, -1, 1234.5, 1)])).split('\r\n'); assert.strictEqual(c[2], 'EMPRESA A INC;US0000000001;840;G01;2026;05;10;1234,50;2026;01;10;1000,00;2,00;0,00;276;Sim');
  assert.strictEqual(c[1].split(';').length, c[2].split(';').length);
  const s2 = { accounts: [{ id: 'm', name: 'Outra', kind: 'invest' }], assets: [{ id: 'x', cls: 'security', name: 'ETF X', ccy: 'EUR' }, { id: 'b', cls: 'crypto', name: 'Bitcoin', ccy: 'EUR' }], trades: [{ acc: 'm', asset: 'x', date: '2026-01-02', qty: 2, price: 100, fee: 1 }, { acc: 'm', asset: 'x', date: '2026-02-02', qty: -1, price: 150, fee: 1 }, { acc: 'm', asset: 'b', date: '2026-02-02', qty: -1, price: 9 }] };
  const r = Irs.run(s2, [], [], 2026, {}); assert.strictEqual(r.gains, 48.5); assert.deepStrictEqual(r.warnings.map(w => w.id), ['country', 'crypto']);
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-irs-')); let base, server;
test.before(async () => {
  Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off' }); delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.MCP;
  const srv = require('../server/server.js'); await srv.init(); server = http.createServer(srv.handle); await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}/`;
});
test.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('ferramenta MCP calculadora_irs', async () => {
  let cookie = '';
  const a = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: JSON.stringify(body) }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; assert.strictEqual(r.status, 200); return r.json(); };
  await a('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' });
  await a('PUT', 'api/settings', { cats: [{ name: 'Outros', kind: 'other', subs: [] }], accounts: [{ id: 'm', name: 'Corretora', kind: 'invest' }], assets: [{ id: 'x', cls: 'security', name: 'ETF X', ccy: 'EUR', sym: 'IE0000000002' }], trades: [{ id: 'a', acc: 'm', asset: 'x', date: '2025-01-02', qty: 10, price: 100 }, { id: 'b', acc: 'm', asset: 'x', date: '2025-06-02', qty: -10, price: 200 }] });
  const tok = (await a('POST', 'api/mcp/tokens', { name: 'x' })).token;
  const call = async args => { const x = await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'calculadora_irs', arguments: args } }) }); const r = (await x.json()).result; return r.isError ? { error: r.content[0].text } : JSON.parse(r.content[0].text); };
  const r = await call({ ano: 2025 }); assert.strictEqual(r.melhor_opcao.imposto_dos_investimentos, 280); assert.strictEqual(r.vendas[0].pais_fonte, 372); assert.ok(r.nota_englobamento);
  assert.strictEqual((await call({ ano: 2025, rendimento_bruto: 15000 })).melhor_opcao.englobar_mais_valias, true);
  assert.match((await call({ ano: 2019 })).error, /ano tem de/); assert.match((await call({ ano: 2025, saude: -1 })).error, /saude/);
});
