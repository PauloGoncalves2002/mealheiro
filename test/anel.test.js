'use strict';
// Gráficos em anel (public/anel.js): que fatias aparecem, o que se junta em «Outros» e as cores.
const test = require('node:test');
const assert = require('node:assert');
const Anel = require('../public/anel.js');
const it = (vals, extra) => vals.map((v, i) => ({ id: 'i' + i, name: 'N' + i, v, ...(extra ? extra(i) : {}) }));

test('seis fatias, o resto junto, e a soma dá a volta inteira', () => {
  const D = Anel.split(it([10, 50, 40, 30, 20, 15, 12, 8]), 'Outros');
  assert.deepStrictEqual(D.L.map(x => x.name), ['N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'Outros']);
  assert.strictEqual(D.L.at(-1).v, 18); assert.strictEqual(D.tot, 185); assert.ok(Math.abs(D.L.reduce((s, x) => s + x.w, 0) - 1) < 1e-9);
  assert.strictEqual(new Set(D.L.map(x => x.fill)).size, 7);
  assert.strictEqual(D.tone('i1').fill, D.L[0].fill); assert.strictEqual(D.tone('i7').fill, D.L.at(-1).fill);
});
test('fatias mínimas juntam-se; uma só fica com o seu nome; zeros e negativos não entram', () => {
  assert.deepStrictEqual(Anel.split(it([1000, 5, 4, 0, -30]), 'Outros').L.map(x => [x.name, x.v]), [['N0', 1000], ['Outros', 9]]);
  assert.deepStrictEqual(Anel.split(it([1000, 5]), 'Outros').L.map(x => x.name), ['N0', 'N1']);
  assert.deepStrictEqual(Anel.split(it([0, -1]), 'Outros').L, []); assert.strictEqual(Anel.svg(Anel.split([], 'Outros'), {}), '');
});
test('a cor não muda com a ordem, e nunca há duas iguais', () => {
  const a = Anel.split(it([9, 5, 3], i => ({ pref: i })), 'O'), b = Anel.split(it([3, 5, 9], i => ({ pref: i })), 'O');
  for (const id of ['i0', 'i1', 'i2']) assert.strictEqual(a.tone(id).fill, b.tone(id).fill);
  assert.strictEqual(new Set(Anel.split(it([9, 5, 3], i => ({ pref: i * 6 })), 'O').L.map(x => x.fill)).size, 3);
  // cores das contas: só se forem todas diferentes
  assert.deepStrictEqual(Anel.split(it([9, 5], i => ({ cor: ['azul', 'roxo'][i] })), 'O').L.map(x => x.cls), ['c-azul', 'c-roxo']);
  assert.deepStrictEqual(Anel.split(it([9, 5], () => ({ cor: 'azul' })), 'O').L.map(x => x.fill), ['var(--g0)', 'var(--g1)']);
});
test('o desenho aguenta uma só fatia e escapa os nomes', () => {
  assert.strictEqual((Anel.path(0, 1).match(/A/g) || []).length, 4); assert.doesNotMatch(Anel.path(0, 0.3), /NaN/);
  const s = Anel.svg(Anel.split([{ id: 'a', name: '<b>"', v: 1 }], 'O'), { mid: '1 €', aria: '<i>', tip: x => x.name });
  assert.match(s, /data-tip="&lt;b&gt;&quot;"/); assert.doesNotMatch(s, /<b>|<i>/);
});
