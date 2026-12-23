'use strict';
// Carteira de investimentos: o cálculo partilhado (Invest.portfolio, o mesmo da app) e as ferramentas MCP.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Invest = require('../public/invest.js');

// duas compras e uma venda de um ETF em EUR na DEGIRO, uma compra de uma ação em USD
const DG = [
  { id: 'd1', src: 'degiro', date: '2026-01-10', time: '10:00', isin: 'IE00B3RBWM25', product: 'VANGUARD FTSE ALL-WORLD', qty: 10, price: 100, priceCcy: 'EUR', totalEur: -1002, fee: -2 },
  { id: 'd2', src: 'degiro', date: '2026-03-10', time: '10:00', isin: 'IE00B3RBWM25', product: 'VANGUARD FTSE ALL-WORLD', qty: 10, price: 110, priceCcy: 'EUR', totalEur: -1102, fee: -2 },
  { id: 'd3', src: 'degiro', date: '2026-06-10', time: '10:00', isin: 'IE00B3RBWM25', product: 'VANGUARD FTSE ALL-WORLD', qty: -5, price: 120, priceCcy: 'EUR', totalEur: 598, fee: -2 },
  { id: 'd4', src: 'degiro', date: '2026-07-01', time: '10:00', isin: 'US0378331005', product: 'APPLE INC', qty: 2, price: 200, priceCcy: 'USD', totalEur: -370, fee: -2, fx: 1.1 },
];
const ST = {
  accounts: [{ id: 'a_dg', name: 'DEGIRO', kind: 'invest', aliases: ['DEGIRO'] }, { id: 'a_cr', name: 'Carteira cripto', kind: 'invest' }],
  assets: [{ id: 's_btc', cls: 'crypto', name: 'Bitcoin', ccy: 'EUR', sym: 'BTC-EUR', price: 60000, priceDate: '2026-12-01' }],
  trades: [{ id: 't1', acc: 'a_cr', asset: 's_btc', date: '2026-02-01', qty: 0.1, price: 40000, fee: 5 }, { id: 't2', acc: 'a_cr', asset: 's_btc', date: '2026-05-01', qty: -0.05, price: 50000, fee: 5 }],
  prices: { IE00B3RBWM25: 130, US0378331005: 220 }, quotes: { IE00B3RBWM25: { sym: 'VWRL.AS', date: '2026-12-18' } }, eurusd: 1.1,
};

test('TIR e TWR', () => {
  const r = x => Math.round(x * 1e4) / 1e4;
  assert.strictEqual(r(Invest.xirr([['2025-01-01', -1000], ['2026-01-01', 1100]])), 0.1);
  assert.strictEqual(Invest.xirr([['2025-01-01', -1000]]), null);
  // pôr mais dinheiro a meio não muda a TWR: 100 -> 110 (+10%), +100 -> 210 -> 231 (+10%)
  // carteira quase vazia onde entra muito dinheiro: comprar 1000 e fechar a 995 é uma perda de 0,5%, não de 50%
  const q = Invest.twr([{ d: 'a', val: 10 }, { d: 'b', val: 1005 }, { d: 'c', val: 0 }, { d: 'd', val: 500 }], { b: 1000, c: -1005, d: 500 });
  assert.ok(Math.abs(q.total - (1005 / 1010 - 1)) < 1e-9);
  const t = Invest.twr([{ d: 'a', val: 100 }, { d: 'b', val: 110 }, { d: 'c', val: 210 }, { d: 'd', val: 231 }], { c: 100 });
  assert.strictEqual(r(t.total), 0.21);
});

test('carteira: FIFO na DEGIRO, custo médio à mão, câmbio e pesos', () => {
  const P = Invest.portfolio(ST, DG, { today: '2026-12-20' }), by = k => P.positions.find(x => x.key === k);
  const r = x => Math.round(x * 100) / 100;
  const v = by('IE00B3RBWM25');
  assert.strictEqual(v.qty, 15); assert.strictEqual(v.symbol, 'VWRL.AS'); assert.strictEqual(v.acc, 'a_dg');
  // vendeu 5 do primeiro lote (custo 1002/10 cada): 598 - 501 = 97
  assert.strictEqual(r(v.real), 97); assert.strictEqual(r(v.cost), 501 + 1102); assert.strictEqual(v.val, 15 * 130); assert.strictEqual(r(v.unreal), 1950 - 1603);
  const a = by('US0378331005');
  assert.strictEqual(r(a.val), r(2 * 220 / 1.1)); assert.strictEqual(a.cost, 370);
  const b = by('s_btc');
  // custo médio: 4005 por 0,1; vende 0,05 a 50000 - 5 de comissão - 2002,5 de custo
  assert.strictEqual(b.qty, 0.05); assert.strictEqual(r(b.real), 492.5); assert.strictEqual(b.val, 3000); assert.strictEqual(r(b.cost), 2002.5); assert.strictEqual(b.accName, 'Carteira cripto');
  const t = P.totals; assert.strictEqual(t.open, 3); assert.strictEqual(t.unpriced, 0);
  assert.strictEqual(r(t.val), r(1950 + 400 + 3000)); assert.strictEqual(r(P.positions.reduce((s, x) => s + (x.weight || 0), 0)), 1);
  // sem preço: valor por saber, o resto continua
  const Q = Invest.portfolio({ ...ST, prices: {} }, DG, { today: '2026-12-20' });
  assert.strictEqual(Q.totals.unpriced, 2); assert.strictEqual(Q.totals.val, null); assert.strictEqual(Q.totals.valPriced, 3000);
});

test('ETF de mercado monetário contam como dinheiro', () => {
  for (const n of ['INVESCO EURO CASH 3 MONTHS UCITS ETF ACC', 'XTRACKERS II EUR OVERNIGHT RATE SWAP UCITS ETF 1C', 'AMUNDI SMART OVERNIGHT RETURN', 'iShares € Cash UCITS ETF', 'AMUNDI FED FUNDS US DOLLAR CASH', 'Fundo Monetário'])
    assert.strictEqual(Invest.classOf(n), 'cash', n);
  for (const n of ['PACER US CASH COWS 100 ETF', 'FIRSTCASH HOLDINGS INC', 'EURO CASH FLOW LEADERS', 'VANGUARD FTSE ALL-WORLD', 'ALPHABET INC. CLASS C', ''])
    assert.strictEqual(Invest.classOf(n), 'security', n);
  assert.strictEqual(Invest.classOf('Euro cash token', 'crypto'), 'crypto');
  const mm = { id: 'd5', src: 'degiro', date: '2026-07-02', time: '10:00', isin: 'IE00B3BPCH51', product: 'INVESCO EURO CASH 3 MONTHS UCITS ETF ACC', qty: 10, price: 100, priceCcy: 'EUR', totalEur: -1000 };
  const P = Invest.portfolio({ ...ST, prices: { ...ST.prices, IE00B3BPCH51: 110 } }, [...DG, mm], { today: '2026-12-20' });
  assert.strictEqual(Invest.allocation(P.positions).byClass.find(x => x.k === 'cash').val, 1100);
  // por tipo: ações, ETF e dinheiro (o parado na conta mais o mercado monetário); o parado não entra no resto
  const A = Invest.allocation(P.positions, 500), k = Object.fromEntries(A.byClass.map(x => [x.k, Math.round(x.val)]));
  assert.deepStrictEqual(k, { crypto: 3000, etf: 1950, cash: 1600, security: 400 }); assert.ok(Math.abs(A.byClass.reduce((s, x) => s + x.w, 0) - 1) < 1e-9);
  assert.strictEqual(Math.round(A.total), 6450); assert.strictEqual(Invest.allocation(P.positions, -50).byClass.find(x => x.k === 'cash').val, 1100);
  for (const [n, t] of [['XTRACKERS MSCI WORLD EX USA UCITS ETF', 'etf'], ['REALTY INCOME CORPORATION', 'security'], ['S&P GLOBAL INC.', 'security'], ['NETFLIX, INC.', 'security'], ['FUNDING CIRCLE', 'security']]) assert.strictEqual(Invest.typeOf({ name: n, cls: Invest.classOf(n) }), t, n);
  // o widget: conta no total dos investimentos e no património, mas não aparece como posição
  const { summary } = require('../server/widget.js'), st = { ...ST, cats: [], rules: [], overrides: {}, offsets: {} }, b = rows => [{ id: 'b', source: 'degiro', rows }];
  const w = summary({ settings: { ...st, prices: { ...ST.prices, IE00B3BPCH51: 110 } }, batches: b([...DG, mm]), today: '2026-12-20' }), w0 = summary({ settings: st, batches: b(DG), today: '2026-12-20' });
  assert.strictEqual(Math.round((w.investimentos.valor - w0.investimentos.valor) * 100) / 100, 1100); assert.strictEqual(w.investimentos.valor, w.patrimonio); assert.ok(!w.investimentos.posicoes.some(x => /CASH/.test(x.nome)));
  // com o dinheiro a contar como liquidez sai dos investimentos, e o património é o mesmo
  const caixa = { id: 'm1', src: 'dgacc', account: 'DEGIRO', date: '2026-07-01', desc: 'Depósito', amount: 500, balance: 500 };
  const S2 = extra => summary({ settings: { ...st, prices: { ...ST.prices, IE00B3BPCH51: 110 }, ...extra }, batches: [{ id: 'b', source: 'degiro', rows: [...DG, mm] }, { id: 'c', source: 'dgacc', rows: [caixa] }], today: '2026-12-20' });
  const a1 = S2({}), a2 = S2({ invCash: 'liq' });
  assert.strictEqual(a1.patrimonio, a2.patrimonio); assert.strictEqual(Math.round((a1.investimentos.valor - a2.investimentos.valor) * 100) / 100, 1600); assert.deepStrictEqual(a1.contas, a2.contas); assert.ok(!('liquidez' in a2.contas[0])); assert.strictEqual(Math.round((w.patrimonio - w0.patrimonio) * 100) / 100, 1100);
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-pf-'));
let base, server;
test.before(async () => {
  Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off' }); delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.MCP;
  const srv = require('../server/server.js'); await srv.init();
  server = http.createServer(srv.handle); await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
});
test.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('ferramentas MCP da carteira (as mesmas contas que a app)', async () => {
  let cookie = '';
  const a = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, body: await r.json() }; };
  assert.strictEqual((await a('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' })).status, 200);
  assert.strictEqual((await a('PUT', 'api/settings', { ...ST, cats: [{ name: 'Outros', kind: 'other', subs: [] }] })).status, 200);
  assert.strictEqual((await a('PUT', 'api/batches/b_dg_1', { filename: 'Transactions.csv', source: 'degiro', rows: DG })).status, 200);
  const tok = (await a('POST', 'api/mcp/tokens', { name: 'Claude' })).body.token; let N = 0;
  const T = async (name, args = {}) => { const x = await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: ++N, method: 'tools/call', params: { name, arguments: args } }) });
    const res = (await x.json()).result; return res.isError ? { error: res.content[0].text } : JSON.parse(res.content[0].text); };
  const app = Invest.portfolio(ST, DG);
  let p = await T('portfolio');
  assert.strictEqual(p.valor, Math.round(app.totals.val * 100) / 100); assert.strictEqual(p.posicoes_abertas, 3); assert.strictEqual(p.posicoes[0].nome, 'Bitcoin');
  assert.strictEqual(p.lp_realizado, 589.5);
  assert.strictEqual((await T('portfolio', { conta: 'Carteira cripto' })).posicoes.length, 1);
  assert.strictEqual((await T('posicoes', { ordenar: 'nome' })).posicoes[0].nome, 'APPLE INC');
  const v = await T('titulo', { titulo: 'vanguard' });
  assert.strictEqual(v.posicao.quantidade, 15); assert.strictEqual(v.operacoes.length, 3); assert.strictEqual(v.vendas[0].lucro_eur, 97);
  assert.strictEqual((await T('listar_operacoes', { conta: 'Carteira cripto' })).total, 2);
  assert.strictEqual((await T('listar_operacoes', { desde: '2026-06-01' })).total, 2);
  // registar: não na DEGIRO, não vender o que não há, ativo novo criado
  assert.match((await T('registar_operacao', { conta: 'DEGIRO', ativo: 'x', data: '2026-12-01', quantidade: 1, preco: 1 })).error, /DEGIRO/);
  assert.match((await T('registar_operacao', { conta: 'Carteira cripto', ativo: 'Bitcoin', data: '2026-12-01', quantidade: -1, preco: 1 })).error, /Só tens/);
  const o = await T('registar_operacao', { conta: 'Carteira cripto', ativo: 'Ethereum', data: '2026-12-01', quantidade: 2, preco: 3000, classe: 'crypto', moeda: 'EUR', simbolo: 'ETH-EUR' });
  assert.strictEqual(o.ativo_novo, true); assert.strictEqual(o.ativo.sym, 'ETH-EUR');
  assert.strictEqual((await T('portfolio')).posicoes_abertas, 4);
  // símbolo do Yahoo para um ISIN da DEGIRO
  assert.strictEqual((await T('definir_simbolo', { isin: 'US0378331005', simbolo: 'AAPL' })).ok, true);
  assert.strictEqual((await a('GET', 'api/state')).body.settings.yahoo.US0378331005, 'AAPL');
  assert.match((await T('definir_simbolo', { isin: 'US0000000000' })).error, /não aparece/);
  assert.match((await T('atualizar_cotacoes')).error, /desligadas/);
  const r = await T('resumo'); assert.strictEqual(r.carteira.posicoes_abertas, 4);
  // dividendos (extrato de conta da DEGIRO), desempenho e alocação
  const H = { category: 'Investimentos', sub: 'Dividendos', kind: 'income' };
  assert.strictEqual((await a('PUT', 'api/batches/b_dga_1', { filename: 'Account.csv', source: 'dgacc', rows: [
    { id: 'v1', src: 'dgacc', account: 'DEGIRO', date: '2026-06-25', desc: 'Dividendo', product: 'VANGUARD FTSE ALL-WORLD', isin: 'IE00B3RBWM25', amount: 20, hint: H },
    { id: 'v2', src: 'dgacc', account: 'DEGIRO', date: '2026-08-14', desc: 'Dividendo', product: 'APPLE INC', isin: 'US0378331005', amount: 2, hint: H },
    { id: 'v3', src: 'dgacc', account: 'DEGIRO', date: '2026-08-14', desc: 'Imposto sobre dividendo', product: 'APPLE INC', isin: 'US0378331005', amount: -0.3, hint: { category: 'Finanças e Estado', sub: 'Impostos e taxas', kind: 'expense' } }] })).status, 200);
  const dv = await T('dividendos');
  assert.deepStrictEqual(dv.total, { bruto: 22, impostos: -0.3, liquido: 21.7 }); assert.strictEqual(dv.por_titulo[0].titulo, 'VANGUARD FTSE ALL-WORLD'); assert.strictEqual(dv.total_pagamentos, 3);
  assert.strictEqual((await T('dividendos', { conta: 'Carteira cripto' })).total_pagamentos, 0);
  const de = await T('desempenho');
  assert.strictEqual(de.dividendos_liquidos, 21.7); assert.strictEqual(de.mais_valias_realizadas, 589.5); assert.ok(de.tir_anual_pct > 0);
  assert.strictEqual(de.total, Math.round((de.mais_valias_realizadas + de.mais_valias_por_realizar + 21.7) * 100) / 100);
  const al = await T('alocacao');
  assert.strictEqual(al.dinheiro_na_conta, Math.round((al.por_classe.reduce((s, x) => s + x.valor, 0) - al.total) * 100) / 100); assert.deepStrictEqual(al.por_classe.map(x => x.nome).filter(x => x !== 'cash').sort(), ['crypto', 'etf', 'security']); assert.strictEqual(Math.round(al.por_titulo.reduce((s, x) => s + x.peso_pct, 0)), 100); assert.deepStrictEqual(al.por_moeda.map(x => x.nome).sort(), ['EUR', 'USD']);
});
