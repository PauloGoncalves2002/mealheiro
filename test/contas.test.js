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

test('mais rubricas: custos, impostos, corrente, EBITDA e valores por ação com desdobramento', () => {
  const j = empresa({ years: [2023, 2024, 2025], rev: () => 1000 }), g = j.facts['us-gaap'], like = (c, o, k, u = 'USD') => { g[c] = { units: { [u]: Object.values(g[o].units)[0].map(x => ({ ...x, val: x.val * k })) } }; };
  like('SellingAndMarketingExpense', 'OperatingIncomeLoss', 0.2); like('GeneralAndAdministrativeExpense', 'OperatingIncomeLoss', 0.1); like('IncomeTaxExpenseBenefit', 'NetIncomeLoss', 0.25); like('AssetsCurrent', 'Assets', 0.5); like('LiabilitiesCurrent', 'Liabilities', 0.5);
  like('DepreciationDepletionAndAmortization', 'NetCashProvidedByUsedInOperatingActivities', 0.1); like('EarningsPerShareBasic', 'EarningsPerShareDiluted', 1.1, 'USD/shares'); like('CommonStockDividendsPerShareDeclared', 'EarningsPerShareDiluted', 0.5, 'USD/shares');
  const f = Fund.normalize(j), a = Fund.derive(by(f.annual, 2025)); assert.deepStrictEqual([a.cost, a.sm, a.ga, a.sga, a.tax, a.ac, a.lc, a.da, a.ebitda].map(r2), [400, 50, 25, 75, 50, 750, 350, 30, 280]); assert.strictEqual(a.inv, null); assert.strictEqual(a.int, null);
  const s = Fund.derive(by(f.annual, 2025), [['2026-06-01', 10]]); assert.deepStrictEqual([s.epsb, s.dps].map(r2), [0.22, 0.1]);
  const T = Fund.ttm(f); assert.deepStrictEqual([T.cost, T.sga, T.ebitda, T.ac, T.dps].map(r2), [400, 75, 280, 750, 1]);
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

test('múltiplos ao longo do tempo: contas já conhecidas, mediana, câmbio e meses com prejuízo', () => {
  const years = [2022, 2023, 2024, 2025], f = Fund.normalize(empresa({ years, rev: () => 1000 })), prices = [];
  for (let y = 2023; y <= 2025; y++) for (let m = 1; m <= 12; m++) prices.push([`${y}-${String(m).padStart(2, '0')}-15`, y === 2025 ? 60 : 40]);
  // lucro por ação de 2 por ano: P/E 20 em 2023 e 2024, 30 em 2025
  const h = Fund.multipleHistory(f, [], prices, 'pe', null);
  assert.strictEqual(h.rows[0].d, '2023-02-15');   // as contas de 2022 só se conhecem 45 dias depois do fim do ano
  assert.ok(Math.abs(h.median - 20) < 0.01); assert.ok(Math.abs(h.hi - 30) < 0.01);
  assert.ok(Math.abs(Fund.multipleHistory(f, [], prices, 'pe', [['2020-01-01', 0.5]]).median - 40) < 0.02);   // cada dólar de lucro vale meio euro
  const bad = Fund.multipleHistory(Fund.normalize(empresa({ years, rev: () => -10 })), [], prices, 'pe', null);
  assert.strictEqual(bad.median, null); assert.ok(bad.rows.every(r => r.v === null));
});

test('DCF: valor, crescimento que o preço pressupõe e pressupostos por omissão', () => {
  const T = { fcf: 100, sh: 10, cash: 50, debt: 0 };
  // sem crescimento nenhum e 10% de retorno, um fluxo de 100 para sempre vale 1000
  let x = Fund.dcf(T, { start: 100, g: 0, r: 10, gt: 0 }); assert.ok(Math.abs(x.eq - 1050) < 1e-6); assert.ok(Math.abs(x.share - 105) < 1e-6); assert.strictEqual(x.rows.length, 10);
  const a = { start: 100, g: 8, r: 10, gt: 2.5 }; x = Fund.dcf(T, a);
  assert.ok(Math.abs(Fund.impliedGrowth(T, a, x.share) - 8) < 1e-6); assert.strictEqual(Fund.impliedGrowth(T, a, 1e9), null);
  assert.strictEqual(Fund.dcf(T, { ...a, r: 2 }), null); assert.strictEqual(Fund.dcf(T, { ...a, start: -5 }), null);
  const f = Fund.normalize(empresa({ years: [2020, 2021, 2022, 2023, 2024, 2025], rev: y => 1000 * Math.pow(1.08, y - 2020) })), t = Fund.ttm(f, []);
  assert.deepStrictEqual([Fund.assume(f, t).g, Fund.assume(f, t).r, Fund.assume(f, t).start === t.fcf], [8, 10, true]);
  assert.deepStrictEqual([Fund.assume(f, t, { g: 3, r: 99, start: 7 }).g, Fund.assume(f, t, { g: 3, r: 99 }).r, Fund.assume(f, t, { start: 7 }).start], [3, 10, 7]);
  const V = Fund.perShare(f, [], 0.5, { g: 3 }); assert.ok(Math.abs(V.pe - t.eps / 2) < 1e-9); assert.ok(V.dcf > 0); assert.strictEqual(Fund.perShare(f, [], null), null);
  assert.deepStrictEqual([Fund.symbol('APC.DE', { 'APC.DE': 'aapl' }), Fund.symbol('SAP.DE', {}), Fund.symbol('BRK-B'), Fund.hasAccounts('BTC-EUR'), Fund.hasAccounts('BRK-B')], ['AAPL', '', 'BRK-B', false, true]);
});

test('DCF por receitas e margem, múltiplo de saída e DCF ao contrário', () => {
  const T = { fcf: 100, rev: 1000, sh: 10, cash: 0, debt: 0 }, a = { start: 100, g: 0, r: 10, gt: 0 }, near = (x, y, e = 1e-6) => assert.ok(Math.abs(x - y) < e, x + ' ' + y);
  near(Fund.dcf(T, a).share, Fund.dcf({ ...T, rev: null }, a).share);   // sem margem escrita, é o DCF do fluxo livre
  near(Fund.dcf(T, { ...a, m: 10 }).share, 100); assert.ok(Fund.dcf(T, { ...a, m: 20 }).share > 170); near(Fund.dcf(T, { ...a, m: 20 }).rows[9].v, 200);
  assert.ok(Fund.dcf(T, { ...a, start: -50, m: 15 }).share > 0);   // hoje perde dinheiro, mas espera-se margem
  assert.strictEqual(Fund.dcf(T, { ...a, start: -50 }), null);
  near(Fund.dcf(T, { ...a, tx: 10 }).share, 100); assert.ok(Fund.dcf(T, { ...a, r: 3, gt: 5, tx: 10 }));   // 10× a 10% é o mesmo que para sempre sem crescer
  near(Fund.impliedReturn(T, a, 100), 10); near(Fund.impliedMargin(T, a, Fund.dcf(T, { ...a, m: 14 }).share), 14); near(Fund.impliedReturn(T, { ...a, tx: 10 }, 100), 10);
});

test('ações entregues em milhões ou milhares: acertam-se pelo lucro por ação', () => {
  const o = { years: [2021, 2022, 2023, 2024], rev: () => 1000, scale: 1e6 }, f = Fund.normalize(empresa(o)), j = empresa(o), us = j.facts['us-gaap'], S = 'WeightedAverageNumberOfDilutedSharesOutstanding';
  us.WeightedAverageNumberOfSharesOutstandingBasic = { units: { shares: us[S].units.shares.map(x => ({ ...x, val: x.val / 1e6 })) } };
  for (const x of us[S].units.shares) if (x.end > '2022-12-31') x.val /= x.end > '2023-12-31' ? 1e6 : 1e3;
  for (const x of us.EarningsPerShareDiluted.units['USD/shares'].filter(x => x.end === '2023-06-30')) x.val = 0;   // sem lucro por ação que sirva
  const g = Fund.normalize(j); assert.ok(f.annual.every(r => r.sh === 1e8));
  for (const k of ['annual', 'quarters']) assert.ok(g[k].every(r => Math.abs(r.sh / 1e8 - 1) < 1e-9 && Math.abs(r.shb / 1e8 - 1) < 1e-9), k);
  assert.ok(Math.abs(Fund.ttm(g, []).fcfps - Fund.ttm(f, []).fcfps) < 1e-9);
  // um prejuízo também serve, e uma diferença pequena (ações preferenciais, arredondamentos) não mexe em nada
  const n = Fund.normalize(empresa({ ...o, rev: () => -10 })); assert.ok(n.annual.every(r => r.sh === 1e8));
});

test('múltiplos com a dívida: preço e múltiplo são o inverso um do outro', () => {
  const r = { sh: 10, cash: 50, debt: 250, op: 100, eps: 5, fcfps: null, eq: 400 };
  assert.strictEqual(Fund.multipleAt('evo', r, 80), 10); assert.strictEqual(Fund.priceAt('evo', r, 10), 80); assert.strictEqual(Fund.multipleAt('pb', r, 80), 2); assert.strictEqual(Fund.priceAt('pe', r, 20), 100);
  assert.strictEqual(Fund.multipleAt('pfcf', r, 80), null); assert.strictEqual(Fund.multipleAt('evo', { ...r, op: -1 }, 80), null);
});

test('valor intrínseco: cenários por ordem, método, escolha de múltiplos, câmbio e alvo', () => {
  const years = [2020, 2021, 2022, 2023, 2024, 2025], f = Fund.normalize(empresa({ years, rev: y => 1000 * Math.pow(1.08, y - 2020) })), T = Fund.ttm(f, []), prices = [];
  for (let y = 2021; y <= 2025; y++) for (let m = 1; m <= 12; m++) prices.push([`${y}-${String(m).padStart(2, '0')}-15`, 40 + (m % 5) * 3]);
  const I = Fund.intrinsic(f, [], prices, null, T, null), near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ' + b);
  assert.ok(I.pes.iv < I.base.iv && I.base.iv < I.oti.iv); near(I.base.iv, (I.base.d + I.base.m) / 2); assert.deepStrictEqual(I.R.used, ['pe', 'pfcf', 'evo']);
  near(Fund.intrinsic(f, [], prices, null, T, { mode: 'dcf' }).base.iv, I.base.d); near(Fund.intrinsic(f, [], prices, null, T, { mode: 'rel', mult: ['pe'] }).base.iv, I.R.M.pe.base);
  near(Fund.intrinsic(f, [], prices, null, T, { mult: [] }).base.iv, I.base.d);   // sem múltiplos fica o DCF
  assert.strictEqual(Fund.intrinsic(f, [], prices, null, T, { pes: { g: 1, m: 999 } }).pes.a.g, 1); assert.strictEqual(I.pes.a.r, I.base.a.r);
  // cotação noutra moeda: os preços a metade com o câmbio a metade dão o mesmo valor na moeda das contas
  const half = prices.map(([d, p]) => [d, p / 2]), fx = [['2020-01-01', 0.5]]; near(Fund.intrinsic(f, [], half, fx, T, null).base.iv, I.base.iv);
  near(Fund.perShare(f, [], 0.5, null, half, fx).iv, I.base.iv / 2); near(Fund.perShareAt(f, [], fx, null, '2026-06-01', half)('2026-06-01').iv, I.base.iv / 2);
  assert.strictEqual(Fund.perShare(f, [], 1, null).iv, undefined);
});

test('valor por ação em cada dia: acompanha as contas conhecidas, os desdobramentos e o câmbio, e acaba no de hoje', () => {
  const years = [2022, 2023, 2024, 2025], f = Fund.normalize(empresa({ years, rev: y => 1000 * (y - 2021) })), own = { g: 5, r: 10, gt: 2 };
  const at = Fund.perShareAt(f, [], null, own, '2026-03-01'), eps = y => f.annual.find(a => a.y === y).eps;
  assert.strictEqual(at('2022-06-01'), null);   // ainda não havia contas
  assert.ok(Math.abs(at('2023-03-01').pe - eps(2022)) < 0.02); assert.ok(at('2025-03-01').pe > at('2024-03-01').pe);
  assert.deepStrictEqual(at('2026-03-01'), Fund.perShare(f, [], 1, own));   // hoje é o mesmo valor do alvo
  assert.deepStrictEqual(Fund.perShareAt(f, [], null, own, '2026-01-20')('2026-01-20'), Fund.perShare(f, [], 1, own));   // contas que saíram antes dos 45 dias
  const S = [['2026-02-20', 2]];   // depois de um desdobramento, os anos antigos também vêm em ações novas
  assert.ok(Math.abs(Fund.perShareAt(f, S, null, own, '2026-03-01')('2023-03-01').pe - at('2023-03-01').pe / 2) < 1e-9);
  assert.ok(Math.abs(Fund.perShareAt(f, [], [['2020-01-01', 0.5]], own, '2026-03-01')('2024-03-01').pe - at('2024-03-01').pe / 2) < 1e-9);
});

test('data de entrega: a primeira de cada período, e nunca a de uma comparação posterior', () => {
  const j = empresa({ years: [2022, 2023, 2024], rev: () => 1000 }), f = Fund.normalize(j);
  assert.strictEqual(f.annual[0].out, '2023-02-09');   // corrigidas mais de um ano depois, contam desde a primeira entrega
  assert.deepStrictEqual(f.quarters.slice(0, 2).map(q => q.out), ['2022-05-05', '2022-08-04']);
  // sem a entrega original não se sabe a data, e as contas contam 45 dias depois do fim do trimestre
  for (const c of Object.values(j.facts['us-gaap'])) for (const L of Object.values(c.units)) for (const x of L) if (x.end === '2022-12-31') x.filed = '2024-02-10';
  const g = Fund.normalize(j); assert.strictEqual(g.annual[0].out, undefined);
  assert.strictEqual(Fund.known(f, [])[0][0], '2023-02-09'); assert.strictEqual(Fund.known(g, [])[0][0], '2023-02-14');
});

test('caixa e balanço: as partes somam sempre o total declarado, e um trimestre sem uma linha vale zero', () => {
  const j = empresa({ years: [2022, 2023, 2024], rev: () => 1000 }), us = j.facts['us-gaap'], like = (c, from, k) => { us[c] = { units: { USD: us[from].units.USD.map(x => ({ ...x, val: x.val * k })) } }; };
  like('IncreaseDecreaseInAccountsReceivable', 'NetCashProvidedByUsedInOperatingActivities', 0.1); like('ShareBasedCompensation', 'NetCashProvidedByUsedInOperatingActivities', 0.2);
  like('NetCashProvidedByUsedInInvestingActivities', 'PaymentsToAcquirePropertyPlantAndEquipment', -3); like('NetCashProvidedByUsedInFinancingActivities', 'NetCashProvidedByUsedInOperatingActivities', -0.5); like('PaymentsForRepurchaseOfCommonStock', 'NetCashProvidedByUsedInOperatingActivities', 0.3);
  like('AssetsCurrent', 'Assets', 0.4); like('LiabilitiesCurrent', 'Liabilities', 0.5); like('AccountsPayableCurrent', 'Liabilities', 0.1);
  // uma compra de empresa no 2.º trimestre de 2024: só aparece nos acumulados de junho em diante
  const all = us.NetCashProvidedByUsedInOperatingActivities.units.USD; us.PaymentsToAcquireBusinessesNetOfCashAcquired = { units: { USD: all.filter(x => x.start === '2024-01-01' && x.end >= '2024-06-30').map(x => ({ ...x, val: 40 })) } };
  const f = Fund.normalize(j), y = Fund.derive(f.annual.at(-1)), q = f.quarters.filter(r => r.y === 2024).map(r => Fund.derive(r)), T = Fund.window(f.quarters.filter(r => r.y === 2024)), near = (a, b) => assert.ok(Math.abs(a - b) < 0.1, a + ' ' + b);
  near(y.drec, -30); near(y.oadj, 300 - 200 - 60 + 30); near(y.oinv, -150 + 50 + 40); near(y.snet, -90); near(y.ofin, -150 + 90); near(y.lfcf, y.fcf);
  assert.deepStrictEqual(q.map(r => r.acq), [0, 40, 0, 0]); assert.strictEqual(T.acq, 40); near(T.oinv, y.oinv); near(q.reduce((s, r) => s + r.oadj, 0), y.oadj);
  near(y.cce + y.sti + y.oca, y.ac); near(y.ac + y.ola, y.assets); near(y.ap + y.dst + y.ocl, y.lc); near(y.lc + y.dlt + y.oll, y.liab); near(y.dst + y.dlt, y.debt);
  // só o total de longo prazo e o conjunto da dívida de curto prazo: somam-se
  delete us.LongTermDebtNoncurrent; delete us.LongTermDebtCurrent; like('LongTermDebt', 'Assets', 0.1); like('DebtCurrent', 'Assets', 0.02); near(Fund.normalize(j).annual.at(-1).debt, 180);
});
