'use strict';
// Resumo para os widgets da app de telemóvel (server/widget.js e GET /api/widget).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Widget = require('../server/widget.js');

const HOJE = '2026-12-20';
const ST = {
  accounts: [
    { id: 'a_cc', name: 'Conta à ordem', kind: 'cash', open: 100, aliases: ['Banco'] }, { id: 'a_dg', name: 'DEGIRO', kind: 'invest', aliases: ['DEGIRO'] },
    { id: 'a_casa', name: 'Casa', kind: 'asset' }, { id: 'a_cred', name: 'Crédito', kind: 'debt' }, { id: 'a_esc', name: 'Escondida', kind: 'cash', open: 999, hidden: true },
  ],
  vals: [{ acc: 'a_casa', date: '2025-01-01', value: 100000 }, { acc: 'a_casa', date: '2026-01-01', value: 120000 }, { acc: 'a_cred', date: '2026-01-01', value: 80000 }],
  prices: { IE00B3RBWM25: 130 }, quotes: { IE00B3RBWM25: { sym: 'VWRL.AS', date: '2026-12-18' } }, eurusd: 1.1,
  watchlist: [{ sym: 'ASML.AS', name: 'ASML', ccy: 'EUR' }, { sym: 'NADA', name: 'Sem cotação', ccy: 'USD' }],
};
const BATCHES = [
  { id: 'b_ca_1', source: 'ca', rows: [
    { id: 'm1', src: 'manual', account: 'Banco', date: '2026-12-01', desc: 'ORDENADO', amount: 1500, cat: 'Salário', sub: 'Salário' },
    { id: 'm2', src: 'manual', account: 'Banco', date: '2026-12-05', desc: 'QUALQUER COISA XPTO', amount: -40.5 },
    { id: 'm3', src: 'manual', account: 'Banco', date: '2026-11-05', desc: 'MES PASSADO XPTO', amount: -10 },
  ] },
  { id: 'b_dg_1', source: 'degiro', rows: [{ id: 'd1', src: 'degiro', date: '2026-01-10', time: '10:00', isin: 'IE00B3RBWM25', product: 'VANGUARD FTSE ALL-WORLD', qty: 10, price: 100, priceCcy: 'EUR', totalEur: -1002, fee: -2 }] },
];
const quotes = { 'VWRL.AS': { currency: 'EUR', prices: [['2026-12-17', 100], ['2026-12-18', 125]] }, 'ASML.AS': { currency: 'EUR', prices: [['2026-12-17', 800], ['2026-12-18', 792]] } };

test('resumo: património, mês, investimentos com variação do dia e watchlist', () => {
  const r = Widget.summary({ settings: ST, batches: BATCHES, quotes, today: HOJE }), v = Object.fromEntries(r.contas.map(a => [a.nome, a.valor]));
  assert.deepStrictEqual(v, { 'Conta à ordem': 1549.5, DEGIRO: 1300, Casa: 120000, 'Crédito': -80000 });
  assert.strictEqual(r.patrimonio, 42849.5);
  assert.strictEqual(r.mes.mes, '2026-12'); assert.strictEqual(r.mes.despesas, 40.5); assert.strictEqual(r.mes.categorias.length, 1);
  assert.strictEqual(r.investimentos.valor, 1300); assert.strictEqual(r.investimentos.dia_pct, 25); assert.strictEqual(r.investimentos.dia, 260);
  assert.deepStrictEqual(r.watchlist, [{ simbolo: 'ASML.AS', nome: 'ASML', moeda: 'EUR', preco: 792, dia_pct: -1 }, { simbolo: 'NADA', nome: 'Sem cotação', moeda: 'USD', preco: null, dia_pct: null }]);
  assert.deepStrictEqual(Widget.symbols(ST, BATCHES).sort(), ['ASML.AS', 'NADA', 'VWRL.AS']);
  // sem cotações do dia, os valores continuam
  const s = Widget.summary({ settings: ST, batches: BATCHES, today: HOJE }); assert.strictEqual(s.patrimonio, 42849.5); assert.strictEqual(s.investimentos.dia, null);
  // utilizador novo, sem nada
  const n = Widget.summary({ settings: null, batches: [], today: HOJE }); assert.strictEqual(n.patrimonio, 0); assert.strictEqual(n.investimentos, null); assert.deepStrictEqual(n.watchlist, []);
});

test('GET /api/widget: só com a chave do dispositivo, e só os dados desse utilizador', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-wid-'));
  Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off' }); delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD;
  const srv = require('../server/server.js'); await srv.init();
  const server = http.createServer(srv.handle); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`; let cookie = '';
  const req = async (method, p, body, h = {}) => {
    const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'mealheiro', ...h }, body: body ? JSON.stringify(body) : undefined });
    const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return { status: r.status, body: await r.json() };
  };
  try {
    await req('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' }); const s = { cookie };
    assert.strictEqual((await req('PUT', 'api/settings', { accounts: [{ id: 'a_1', name: 'Carteira', kind: 'cash', open: 25 }] }, s)).status, 200);
    const { token } = (await req('POST', 'api/devices/login', { username: 'ana', password: 'palavra-passe-1', name: 'Pixel' })).body, k = { authorization: 'Bearer ' + token };
    const r = await req('GET', 'api/widget', null, k); assert.strictEqual(r.status, 200); assert.strictEqual(r.body.patrimonio, 25); assert.strictEqual(r.body.utilizador, 'ana');
    assert.strictEqual((await req('GET', 'api/widget')).status, 401); assert.strictEqual((await req('GET', 'api/widget', null, { authorization: 'Bearer mld_errada' })).status, 401);
    // a chave do dispositivo não dá acesso direto ao resto da API
    assert.strictEqual((await req('GET', 'api/data', null, k)).status, 401);
    await req('DELETE', 'api/devices/self', null, k); assert.strictEqual((await req('GET', 'api/widget', null, k)).status, 401);
  } finally { server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
