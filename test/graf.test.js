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
test('base 100 e limpeza do que está guardado', () => {
  assert.deepStrictEqual(G.base100([null, 50, 75]), [null, 100, 150]); assert.deepStrictEqual(G.base100([-1, 2]), [null, null]);
  const c = G.clean({ list: [{ id: 1, name: 'x', n: 7, s: [{ co: 'A', k: 'Receitas', t: 'zz', c: 99 }, { k: 'y' }] }, null], own: { a: { s: '1', f: 'p' }, b: 3 } });
  assert.deepStrictEqual(c, { list: [{ id: '1', name: 'x', q: false, n: 5, base: false, cos: [], s: [{ co: 'A', k: 'Receitas', t: 'line', c: 0 }] }], own: { a: { f: 'p', s: '1' } } }); assert.deepStrictEqual(G.clean(null), { list: [], own: {} });
});
