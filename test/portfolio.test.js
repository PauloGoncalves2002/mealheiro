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
});
