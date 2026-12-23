'use strict';
// Marcos do património (public/marcos.js): datas em que cada patamar foi atingido pela primeira vez.
const test = require('node:test');
const assert = require('node:assert');
const Marcos = require('../public/marcos.js');

// conta com saldos em datas: [[dia, valor], …]
const conta = (name, pts) => ({ name, at: d => { let v = 0; for (const [k, x] of pts) if (k <= d) v = x; return v; } });
const nivel = (r, v) => r.levels.find(l => l.value === v);

test('a data é a do primeiro dia em que o total das contas chega ao marco', () => {
  const r = Marcos.calc([conta('A', [['2024-01-10', 1000], ['2024-03-05', 4000], ['2025-02-01', 30000]]), conta('B', [['2024-01-10', 500], ['2024-06-01', 1000], ['2025-06-01', 13000]])], '2024-01-01', '2025-12-01', 43000);
  assert.strictEqual(r.first, '2024-01-10'); assert.strictEqual(nivel(r, 0).date, '2024-01-10');
  assert.strictEqual(nivel(r, 5000).date, '2024-06-01');
  assert.strictEqual(nivel(r, 10000).date, '2025-02-01'); assert.strictEqual(nivel(r, 25000).date, '2025-02-01');
  assert.strictEqual(nivel(r, 50000).date, null);
  assert.strictEqual(r.levels[r.cur].value, 25000); assert.strictEqual(r.levels[r.next].value, 50000); assert.strictEqual(r.progress, 0.72);
  assert.strictEqual(nivel(r, 10000).fill, 1); assert.strictEqual(nivel(r, 50000).fill, 0);
});

test('uma descida não apaga a data, e voltar a subir não a muda', () => {
  const pts = [['2024-01-01', 100], ['2024-02-01', 6000], ['2024-03-01', 2000]];
  const r = Marcos.calc([conta('A', pts)], '2024-01-01', '2024-04-01', 2000);
  assert.strictEqual(nivel(r, 5000).date, '2024-02-01'); assert.strictEqual(nivel(r, 5000).below, true); assert.strictEqual(r.cur, 0); assert.strictEqual(r.progress, 0.4);
  const s = Marcos.calc([conta('A', [...pts, ['2024-05-01', 7000]])], '2024-01-01', '2024-06-01', 7000);
  assert.strictEqual(nivel(s, 5000).date, '2024-02-01'); assert.strictEqual(nivel(s, 5000).below, false);
});

test('dados que começam a meio: já lá estava, e contas que entram depois', () => {
  const r = Marcos.calc([conta('A', [['2024-01-01', 12000]]), conta('Casa', [['2024-05-01', 100000]])], '2024-01-01', '2024-06-01', 112000);
  assert.ok(nivel(r, 5000).start && nivel(r, 10000).start); assert.deepStrictEqual(nivel(r, 10000).joined, []);
  assert.strictEqual(nivel(r, 100000).date, '2024-05-01'); assert.strictEqual(nivel(r, 100000).start, false); assert.deepStrictEqual(nivel(r, 100000).joined, ['Casa']);
});

test('sem dados, abaixo de zero e no último marco', () => {
  const v = Marcos.calc([], undefined, '2024-06-01', 0); assert.strictEqual(v.first, null); assert.ok(v.levels.every(l => !l.date));
  const n = Marcos.calc([conta('Crédito', [['2024-01-01', -80000]])], '2024-01-01', '2024-06-01', -80000);
  assert.strictEqual(n.cur, -1); assert.strictEqual(n.next, 0); assert.strictEqual(n.progress, 0); assert.strictEqual(n.levels[0].date, null);
  const t = Marcos.calc([conta('A', [['2024-01-01', 4e7]])], '2024-01-01', '2024-06-01', 4e7); assert.strictEqual(t.next, null); assert.strictEqual(t.progress, 1);
  // o valor de hoje manda no último dia
  assert.strictEqual(nivel(Marcos.calc([conta('A', [['2024-01-01', 4999]])], '2024-01-01', '2024-06-01', 5000), 5000).date, '2024-06-01');
});
