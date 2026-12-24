'use strict';
// Lista dos Ativos: colunas, modelos, zonas, ordem e totais (public/ativos.js), com contas inventadas.
const test = require('node:test');
const assert = require('node:assert');
const Ativos = require('../public/ativos.js');
const Fund = require('../public/fund.js');
const Graf = require('../public/graf.js');
const Invest = require('../public/invest.js');
const { empresa } = require('./sec-falsa.js');

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
// um preço por dia útil, de from a to
const daily = (from, to, f) => { const L = []; let i = 0; for (let t = Date.parse(from); t <= Date.parse(to); t += 864e5) { const d = new Date(t); if (d.getUTCDay() % 6) L.push([d.toISOString().slice(0, 10), f(i++)]); } return L; };
const row = o => { const r = { ops: [], div: null, tech: {}, defs: Graf.defs(), today: '2026-12-24', base: v => v, ...o }; r.st = r.st || (r.it ? Invest.watchStats(r.it.prices, r.today) : null); return r; };
const V = (id, r) => Ativos.col(id, r.defs).v(r);

test('todas as colunas dos modelos existem, e nenhuma falha com uma linha vazia', () => {
  const defs = Graf.defs({ 'O meu rácio': { f: 'x', s: '[Dívida] / [Receitas]' } });
  for (const t of Ativos.TPL) for (const id of [...t.cols, ...(t.mob || [])]) assert.ok(Ativos.col(id, defs), t.name + ': ' + id);
  for (const t of Ativos.TPL) if (t.mob) assert.deepStrictEqual(t.mob.slice().sort(), t.cols.slice().sort());
  const G = Ativos.groups(defs), all = G.flatMap(g => g[1]), ids = all.map(c => c.id);
  assert.strictEqual(new Set(ids).size, ids.length); assert.ok(ids.length > 150); assert.strictEqual(G.at(-1)[0], 'As minhas fórmulas'); assert.ok(!ids.includes('g:Preço'));
  for (const r of [row({ defs, w: { sym: 'A' } }), row({ defs, x: { open: false, qty: 0, acc: { name: 'C' } } })]) for (const c of all) { const v = c.v(r); assert.ok(v == null || typeof v === 'string' || isFinite(v), c.id + ': ' + v); }
  assert.strictEqual(Ativos.col('g:Não existe', defs), null); assert.strictEqual(Ativos.col('nada', defs), null); assert.strictEqual(Ativos.col('constructor', defs), null);
});

test('definições guardadas: limpa o que não serve', () => {
  const c = Ativos.clean({ mod: { pos: ['px', 'px', 'xx', 5, 'g:P/E'], var: [], outro: ['px'] }, my: [{ id: 'm_1', name: 'Meu', cols: ['val'] }, { id: 'mau id', name: 'x', cols: ['px'] }, { id: 'm_2', name: 'Vazio', cols: [] }], flat: 1 });
  assert.deepStrictEqual(c, { mod: { pos: ['px', 'g:P/E'] }, my: [{ id: 'm_1', name: 'Meu', cols: ['val'] }], flat: true, dense: false, plain: false });
  assert.deepStrictEqual(Ativos.clean(null), { mod: {}, my: [], flat: false, dense: false, plain: false });
  const V = Ativos.views(c, true); assert.deepStrictEqual(V[0].cols, ['px', 'g:P/E']); assert.ok(V[0].mod && V.at(-1).own);
  assert.strictEqual(Ativos.views(Ativos.clean({}), true)[0].cols[0], 'val'); assert.strictEqual(Ativos.views(Ativos.clean({}), false)[0].cols[0], 'px');
});

test('zonas: compra, venda e perto de um alvo', () => {
  const Z = (px, L) => Ativos.zone(Invest.targetState({ targets: L.map(([side, p]) => ({ side, px: p })) }, px, [], '2026-12-24')), T = [['buy', 100], ['sell', 200]];
  assert.deepStrictEqual(Z(95, T), { side: 'buy', near: false, dist: 0 }); assert.strictEqual(Z(205, T).side, 'sell'); assert.strictEqual(Z(150, T), null); assert.strictEqual(Ativos.zone(null), null);
  const a = Z(103, T); assert.deepStrictEqual([a.side, a.near], ['buy', true]); near(a.dist, 100 / 103 - 1);
  assert.deepStrictEqual([Z(193, T).side, Z(193, T).near], ['sell', true]); assert.strictEqual(Z(107, T), null);
});

test('variações, médias e risco', () => {
  const P = daily('2021-12-20', '2026-12-24', i => 100 + i), t = Ativos.tech(P, '2026-12-24'), last = P.at(-1)[1];
  near(t.w1, last / (last - 5) - 1); near(t.s50, last / (last - 24.5) - 1); near(t.s200, last / (last - 99.5) - 1); assert.strictEqual(t.rsi, 100); assert.strictEqual(t.dd, 0); assert.strictEqual(t.top, 0); assert.ok(t.y3 > 0 && t.vol >= 0);
  // caiu para metade e recuperou parte
  const Q = daily('2026-01-01', '2026-12-24', i => (i < 100 ? 100 : i < 150 ? 50 : 75)), q = Ativos.tech(Q, '2026-12-24'); near(q.dd, -0.5); near(q.top, -0.25); assert.strictEqual(q.y3, null);
  assert.deepStrictEqual(Ativos.tech([], '2026-12-24'), {}); assert.strictEqual(Ativos.tech(Q.slice(-20), '2026-12-24').s50, null);
});

test('contas da empresa: iguais às da aba «Avaliação», com o câmbio', () => {
  const f = Fund.normalize(empresa({ years: [2019, 2020, 2021, 2022, 2023, 2024, 2025], rev: y => 1000 * 1.1 ** (y - 2019) })), P = daily('2021-12-20', '2026-12-24', i => 40 + i / 100), today = '2026-12-24', T = Fund.ttm(f, []), last = P.at(-1)[1], defs = Graf.defs({ Dobro: { f: 'd', s: '[Preço] * 2' } });
  const c = Ativos.company({ f, splits: [], prices: P, fx: null, rate: 1, own: null, today }), M = Fund.multiples(T, last), r = row({ it: { prices: P, splits: [] }, co: c, defs });
  near(c.get('P/E', defs), M.pe); near(c.get('Valor da empresa / resultado operacional', defs), M.evop); near(c.get('Receitas', defs), T.rev); near(V('g:Retorno do fluxo livre', r), M.fcfy); near(V('g:Margem líquida', r), 0.2, 1e-3); near(V('g:Dobro', r), last * 2);
  const iv = Fund.perShare(f, [], 1, null, P, null).iv; near(c.iv(), iv); near(V('ivd', r), last / iv - 1); assert.ok(c.iv('pes') < iv && iv < c.iv('oti')); near(V('ig', r), Fund.impliedGrowth(T, Fund.assume(f, T, null), last) / 100); assert.ok(Math.abs(V('peu', r)) < 1);
  // cotada noutra moeda, que vale metade: os valores vêm nessa moeda e os múltiplos com o preço convertido
  const e = Ativos.company({ f, splits: [], prices: P, fx: [['2020-01-01', 0.5]], rate: 0.5, own: null, today }); near(e.get('Receitas', defs), T.rev / 2, 1e-3); near(e.get('P/E', defs), M.pe * 2);
  assert.strictEqual(c.get('Inventário', defs), null);
});

test('posição: ganho do dia, dividendos e desde a venda', () => {
  const it = { prices: [['2026-12-23', 100], ['2026-12-24', 110]], splits: [] }, x = { open: true, qty: 2, val: 220, cost: 150, bought: 300, tot: 90, unreal: 70, real: 20, pct: 0.3, acc: { name: 'Conta' } };
  const r = row({ it, x, px: 110, totV: 440, div: { net: 9, y1: 6, last: '2026-10-01' }, trades: { buy: 75, sell: 88, since: '2025-12-24', marks: [{ side: 'buy', price: 75 }, { side: 'sell', price: 88 }] } });
  near(V('dayE', r), 20); near(V('w', r), 0.5); near(V('avg', r), 75); near(V('totd', r), 99); near(V('yoc', r), 0.04); near(V('pxd', r), 110 / 75 - 1); near(V('sold', r), 0.25); near(V('yrs', r), 1, 0.01);
  const s = row({ it, x: { ...x, open: false, qty: 0, val: 0 }, px: 110 }); for (const id of ['dayE', 'w', 'val', 'qty', 'yoc', 'unreal']) assert.strictEqual(V(id, s), null, id);
});

test('ordem e totais: o que falta fica no fim e não entra na soma', () => {
  const c = Ativos.col('unreal'), L = [[5, 50], [null, 10], [-3, 30], [9, 20]].map(([u, k], i) => row({ name: 'N' + i, x: { open: true, unreal: u, cost: k, acc: {} } })), n = A => A.map(r => r.name).join();
  assert.strictEqual(n(Ativos.sort(L, c, -1)), 'N3,N0,N2,N1'); assert.strictEqual(n(Ativos.sort(L, c, 1)), 'N2,N0,N3,N1'); assert.strictEqual(n(Ativos.sort(L, 'name', -1)), 'N3,N2,N1,N0'); assert.strictEqual(n(L), 'N0,N1,N2,N3');
  assert.strictEqual(Ativos.total(L, c), 11); near(Ativos.totalPct(L, c), 0.11); assert.strictEqual(Ativos.total([L[1]], c), null);
});

test('nomes em maiúsculas', () => {
  const N = Ativos.niceName;
  assert.strictEqual(N('ALPHABET INC. CLASS C'), 'Alphabet Inc. Class C'); assert.strictEqual(N("MCDONALD'S CORP"), "McDonald's Corp"); assert.strictEqual(N('XTRACKERS MSCI WORLD EX USA UCITS ETF'), 'Xtrackers MSCI World Ex USA UCITS ETF');
  assert.strictEqual(N('S&P GLOBAL INC.'), 'S&P Global Inc.'); assert.strictEqual(N('NVIDIA Corporation'), 'NVIDIA Corporation'); assert.strictEqual(N('BTC'), 'BTC'); assert.strictEqual(N(''), '');
});
