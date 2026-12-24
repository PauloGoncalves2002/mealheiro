'use strict';
// Gráficos de empresas: fórmulas sem executar código, valores por ano e por trimestre, e o que se guarda.
const test = require('node:test');
const assert = require('node:assert');
const Fund = require('../public/fund.js');
const G = require('../public/graf.js');
const { empresa } = require('./sec-falsa.js');

const f = Fund.normalize(empresa({ years: [2021, 2022, 2023, 2024], rev: y => 1000 * Math.pow(1.1, y - 2021) - (y === 2021 ? 1 : 0) })), D = G.defs(), r1 = L => L.map(v => v == null ? null : Math.round(v * 10) / 10);
const px = [['2021-12-31', 20], ['2022-12-30', 22], ['2023-12-29', 24.2], ['2024-06-28', 30], ['2024-12-31', 53.24]], A = G.rows(f, [], px, false), fx = (s, own) => r1(G.formula(A, s, null, G.defs(own), false));

test('fórmulas: prioridades, funções e erros que se percebem', () => {
  assert.deepStrictEqual(fx('2 + 3 * 2 ^ 2'), [14, 14, 14, 14]); assert.deepStrictEqual(fx('-(1,5 + 0.5) * 2')[0], -4); assert.deepStrictEqual(fx('2 ^ 3 ^ 0')[0], 2);
  assert.deepStrictEqual(fx('cresc([Receitas])'), [null, 10, 10, 10]); assert.deepStrictEqual(fx('cagr([Receitas]; 3)'), [null, null, null, 10]); assert.deepStrictEqual(fx('CRESC([Receitas]; 2)'), [null, null, 21, 21]);
  assert.deepStrictEqual(fx('média([Receitas]; 2)'), [null, 1050, 1155, 1270.5]); assert.deepStrictEqual(fx('anterior([Receitas])'), [null, 1000, 1100, 1210]);
  assert.deepStrictEqual(fx('se([Receitas] > 1150; 1; 0)'), [0, 0, 1, 1]); assert.deepStrictEqual(fx('max(1; min(5; 3))')[0], 3); assert.deepStrictEqual(fx('1 / 0')[0], null);
  assert.deepStrictEqual(fx('[Meu] * 2', { Meu: { f: 'p', s: '[Margem líquida] + 1' } })[0], 42);
  for (const [s, re] of [['', /Escreve/], ['[Receitas', /fechar um \[/], ['[Nada]', /Não conheço \[Nada\]/], ['alert(1)', /Não conheço «alert»/], ['constructor(1)', /Não conheço/], ['(1 + 2', /parêntesis/], ['1 +', /incompleta/], ['1 2', /Sobra/], ['cagr([Receitas])', /precisa de 2/], ['1 & 2', /Não percebo/], ['[toString]', /Não conheço/], ['1'.repeat(501), /comprida/]]) assert.match(G.check(s, D, 'x'), re);
  assert.match(G.check('[B] + 1', G.defs({ B: { f: 'n', s: '[A]' } }), 'A'), /si própria/); assert.strictEqual(G.check('[Receitas] * 2', D, 'x'), '');
  // duas que se usam uma à outra (dados estragados) não penduram
  assert.deepStrictEqual(fx('[A]', { A: { f: 'n', s: '[B] + [B]' }, B: { f: 'n', s: '[A] + [A]' } })[0], null);
});
test('valores por ano e por trimestre, com o preço e os últimos 12 meses', () => {
  const v = k => r1(G.values(A, k, D, false)); assert.deepStrictEqual(A.map(r => r.k), ['2021', '2022', '2023', '2024']);
  assert.deepStrictEqual(v('Margem de fluxo livre'), [25, 25, 25, 25]); assert.deepStrictEqual(v('P/E'), [10, 10, 10, 20]); assert.deepStrictEqual(v('ROE')[0], 25);
  const Q = G.rows(f, [], px, true), q = k => r1(G.values(Q, k, D, true)), at = k => Q.findIndex(r => r.k === k);
  assert.deepStrictEqual(Q.slice(0, 5).map(r => r.k), ['2021-1', '2021-2', '2021-3', '2021-4', '2022-1']);
  assert.strictEqual(q('P/E')[at('2024-4')], 20); assert.strictEqual(q('P/E')[0], null);   // 12 meses, não um trimestre
  assert.strictEqual(q('Crescimento das receitas')[at('2023-2')], 10); assert.strictEqual(q('Crescimento das receitas')[0], null);
  assert.strictEqual(G.rows(f, [], [['2020-01-01', 5]], false)[0].px, null);   // um preço velho não serve
  // ano fiscal até setembro: o trimestre até setembro é o 3.º do calendário
  const s = G.rows(Fund.normalize(empresa({ years: [2023, 2024], rev: () => 100, month: 9 })), [], [], true); assert.strictEqual(s.find(r => r.end === '2024-09-30').k, '2024-3');
});
test('base 100, variações, estatísticas e câmbio', () => {
  assert.deepStrictEqual(G.base100([null, 50, 75]), [null, 100, 150]); assert.deepStrictEqual(G.base100([-1, 2]), [null, null]);
  const c = G.change([null, 100, 110, 121], 'm', 1); assert.ok(Math.abs(c.tot - 0.21) < 1e-9 && Math.abs(c.cagr - 0.1) < 1e-9); assert.deepStrictEqual(G.change([10, 14], 'p', 1), { pp: 4 }); assert.deepStrictEqual(G.change([null, 3], 'm', 1), {}); assert.strictEqual(G.change([-5, 3], 'm', 1).tot, null);
  assert.deepStrictEqual(['avg', 'med', 'min', 'max'].map(k => G.stat([4, null, 1, 7, 2], k)), [3.5, 3, 1, 7]); assert.strictEqual(G.stat([null], 'med'), null);
  const fx = [['2023-12-28', 2], ['2024-06-28', 4], ['2024-12-30', 6]];
  assert.strictEqual(G.rate(fx, '2024-12-31', 0), 6); assert.strictEqual(G.rate(fx, '2024-12-31', 365), 5); assert.strictEqual(G.rate(fx, '2023-12-31', 365), null); assert.strictEqual(G.rate(fx, '2020-12-31', 0), null); assert.strictEqual(G.rate([], '2020-12-31', 0), null);
});
test('todos os dados têm fórmulas certas e nomes diferentes', () => {
  assert.strictEqual(new Set(G.CAT.map(d => d.k)).size, G.CAT.length); for (const d of G.CAT) { assert.ok(G.FORMATS[d.f], d.k); assert.ok(!/[|\[\]]/.test(d.k)); if (d.s[0] === '=') assert.strictEqual(G.check(d.s.slice(1), D, d.k), '', d.k); }
  assert.strictEqual(G.defs({ EBITDA: { f: 'n', s: '1' } }).EBITDA.own, true);   // uma fórmula antiga com o nome de um dado novo continua a valer
});
test('o que está guardado: limpeza, cores e tabelas de versões antigas', () => {
  assert.deepStrictEqual(G.clean(null), { list: [], own: {}, tpl: [] });
  // versão antiga: séries soltas. O que não existia fica escondido e as cores mantêm-se
  const g = G.clean({ list: [{ id: 1, name: 'x', q: true, n: 7, base: true, cos: ['A'], s: [{ co: 'A', k: 'Receitas', t: 'bar', c: 0 }, { co: 'B', k: 'Receitas', t: 'line', c: 4 }, { co: 'A', k: 'ROE', t: 'line', c: 2, off: true }, { k: 'y' }] }, null], own: { a: { s: '1', f: 'p' }, b: 3 } }), t = g.list[0];
  assert.deepStrictEqual(g.own, { a: { f: 'p', s: '1' } }); assert.deepStrictEqual([t.id, t.per, t.view, t.pan, t.n], ['1', 'q', 'b', 'u', 5]); assert.deepStrictEqual(t.cos, [{ s: 'A' }, { s: 'B' }]); assert.deepStrictEqual(t.mets, [{ k: 'Receitas', t: 'b', lab: false }, { k: 'ROE', t: 'l', lab: false }]);
  assert.deepStrictEqual(t.ov, { 'B|Receitas': { t: 'l' }, 'A|ROE': { off: true }, 'B|ROE': { off: true } }); assert.deepStrictEqual(t.col, { 'A|Receitas': 0, 'B|Receitas': 4, 'A|ROE': 2, 'B|ROE': 1 });
  assert.deepStrictEqual(G.clean(JSON.parse(JSON.stringify(g))), g);   // limpar outra vez não muda nada
  const z = G.sheet({ id: 'z', per: 'x', pan: '__proto__', un: 1, w: ['2020', 'x'], cos: [{ s: 'A' }, { s: 'A' }, 3], mets: [{ k: 'P/E', t: '?', st: ['med', 'nada'] }], ov: { 'A|P/E': { off: 1 }, 'C|P/E': { off: true } } });
  assert.deepStrictEqual([z.per, z.pan, z.un, z.w, z.cos, z.mets, z.ov], ['a', '1', '', undefined, [{ s: 'A' }], [{ k: 'P/E', st: ['med'], t: 'l' }], { 'A|P/E': { off: true } }]);
});
test('o que se desenha: período, últimos 12 meses, % das receitas, variação, moeda e empresas sem dados', () => {
  const base = { id: 'g', n: 3, cos: [{ s: 'A' }, { s: 'B' }], mets: [{ k: 'Receitas', t: 'b' }, { k: 'Dinheiro', t: 'b' }] }, S = x => G.sheet({ ...base, ...x }), d = { A: { rows: A, ccy: 'USD' }, B: { msg: 'sem contas' } }, V = (x, y) => G.view(S(x), y || d, D), one = (x, i = 0) => r1(V(x).L[i].v);
  let v = V({}); assert.deepStrictEqual(v.K, ['2022', '2023', '2024']); assert.deepStrictEqual([v.a, v.b, v.all.length], [1, 3, 4]); assert.deepStrictEqual(v.L.map(s => s.id), ['A|Receitas', 'B|Receitas', 'A|Dinheiro', 'B|Dinheiro']); assert.strictEqual(v.L[1].msg, 'sem contas'); assert.strictEqual(v.L[0].unit, 'm:USD');
  assert.deepStrictEqual(V({ w: ['2021', '2022'] }).K, ['2021', '2022']); assert.deepStrictEqual(V({ w: ['2023', null] }).K, ['2023', '2024']); assert.deepStrictEqual(V({ w: ['2030', null] }).K, ['2022', '2023', '2024']);
  assert.deepStrictEqual(one({ view: 'b' }), [100, 110, 121]); assert.deepStrictEqual(one({ view: 's' }), [100, 100, 100]); assert.deepStrictEqual(one({ view: 's' }, 2), [20, 20, 20]);   // o balanço em % do ativo
  assert.deepStrictEqual(one({ n: 99, ov: { 'A|Receitas': { pc: true } } }), [null, 10, 10, 10]); assert.strictEqual(V({ ov: { 'A|Receitas': { pc: true } } }).L[0].unit, 'p');
  const e = { A: { rows: A, ccy: 'USD', fx: [['2020-12-20', 0.5], ['2024-06-30', 0.5], ['2024-12-30', 1]] } }; v = V({ cur: 'EUR', cos: [{ s: 'A' }] }, e); assert.strictEqual(v.L[0].unit, 'm:EUR'); assert.strictEqual(r1(v.L[1].v)[2], 300); assert.strictEqual(r1(v.L[0].v)[2], r1([1331 * 0.75])[0]);
  const T = { A: { rows: G.rows(f, [], px, 't'), ccy: 'USD' } }; v = V({ per: 't', n: 99, cos: [{ s: 'A' }] }, T); assert.strictEqual(v.K[0], '2021-4'); assert.strictEqual(r1(v.L[0].v)[v.K.indexOf('2024-4')], 1331); assert.strictEqual(v.step, 4);
  const pe = G.values(T.A.rows, 'P/E', D, true); assert.strictEqual(r1(pe)[v.K.indexOf('2024-4')], 20); assert.strictEqual(r1(G.values(T.A.rows, 'Crescimento das receitas', D, true))[v.K.indexOf('2024-4')], 10);
});
test('fórmulas em cada vela: preço, contas conhecidas nesse dia e outro ativo', () => {
  const day = i => new Date(Date.UTC(2023, 0, 1) + i * 864e5).toISOString().slice(0, 10), C = Array.from({ length: 1000 }, (_, i) => ({ d1: day(i), open: i, high: i + 2, low: i, close: i + 1, volume: 10 })), known = G.known(f, [], '2025-12-31'), acc = { known, rate: () => 1, q: true }, B = G.barDefs({ Dobro: { f: 'd', s: '[Preço] * 2' }, A: { f: 'n', s: '[Volta]' }, Volta: { f: 'n', s: '[A] + [Preço]' } });
  const v = (s, a = acc, other = () => null) => G.onBars(s, B, { C, acc: a, other }), row = i => { let r = null; for (const [d, x] of known) if (d <= C[i].d1) r = x; return r; };
  assert.deepStrictEqual(v('[Dobro] - [Mínimo]').slice(0, 2), [2, 3]); assert.deepStrictEqual(v('media([Preço]; 3)').slice(0, 4), [null, null, 2, 3]); assert.deepStrictEqual(v('anterior([Máximo]; 2)').slice(1, 4), [null, 2, 3]);
  // cresc é face ao mesmo dia do ano anterior; media de trimestres quando só há contas
  assert.strictEqual(v('cresc([Preço])')[364], null); assert.ok(Math.abs(v('cresc([Preço])')[365] - (366 / 1 - 1) * 100) < 1e-6);
  const e = v('[Lucro por ação]'), pe = v('[P/E]'); assert.strictEqual(e[900], row(900).eps); assert.ok(Math.abs(pe[900] - 901 / row(900).eps) < 1e-9); assert.ok(Math.abs(v('[Preço] / [Lucro por ação]')[900] - pe[900]) < 1e-9);
  assert.ok(Math.abs(v('cresc([Receitas])')[900] - 10) < 0.01); assert.deepStrictEqual(v('media([Receitas]; 1) - [Receitas]')[900], 0);
  // contas noutra moeda: o dinheiro passa para a do ativo, os rácios ficam na mesma
  const two = { known, rate: () => 2, q: true }; assert.strictEqual(v('[Lucro por ação]', two)[900], e[900] * 2); assert.ok(Math.abs(v('[P/E]', two)[900] - pe[900] / 2) < 1e-9); assert.strictEqual(v('[Margem líquida]', two)[900], v('[Margem líquida]')[900]);
  assert.deepStrictEqual(v('[Preço] / [Preço: ^gspc]', acc, s => (s === '^GSPC' ? C.map(() => 2) : null)).slice(0, 2), [0.5, 1]); assert.strictEqual(v('[Receitas] + 1', null)[900], null); assert.strictEqual(v('[A]')[5], null);
  assert.deepStrictEqual(G.uses('[P/E] + [Preço: msft] + [Dobro]', B), { acc: true, syms: ['MSFT'] }); assert.deepStrictEqual(G.uses('media([Volume]; 20)', B), { acc: false, syms: [] });
  assert.strictEqual(G.check('[Preço: MSFT]', B, '', true), ''); assert.match(G.check('[Preço: MSFT]', D), /Não conheço/); assert.match(G.check('[Preço: a b]', B, '', true), /Não conheço/);
});

test('contas pela ordem do relatório: nada falta nem se repete, e o dinheiro que sai leva sinal negativo', () => {
  const D2 = G.defs(); for (const g in G.STMT) for (const [, L] of G.STMT[g]) for (const k of L) assert.ok(D2[k.replace(/^[*>]/, '')], k);
  for (const g of new Set(G.CAT.map(d => d.g))) { const K = G.layout(g, D2).flatMap(s => s.L.map(r => r.d.k)); assert.strictEqual(new Set(K).size, K.length, g); for (const d of G.CAT) if (d.g === g) assert.ok(K.includes(d.k), d.k); }
  const cx = G.layout('Caixa', D2), of = k => cx.flatMap(s => s.L).find(r => r.d.k === k); assert.deepStrictEqual(cx.map(s => s.t).slice(0, 3), ['Atividades operacionais', 'Atividades de investimento', 'Atividades de financiamento']);
  assert.ok(of('Investimento').neg && of('Compra de ações próprias').neg && !of('Fluxo operacional').neg && of('Fluxo operacional').sum); assert.ok(G.values(A, 'Investimento', D, false)[0] > 0);
});
