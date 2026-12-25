'use strict';
// Abates sugeridos: que entradas se juntam a que despesas, e quando é melhor não sugerir nada.
const test = require('node:test');
const assert = require('node:assert');
const Abates = require('../public/abates.js');

let N = 0;
const out = (date, desc, v, o) => ({ id: 'd' + (++N), date, desc, amount: -v, kind: 'expense', category: 'Alimentação', sub: 'Restaurantes e cafés', ...o });
const inn = (date, v, o) => ({ id: 'e' + (++N), date, desc: 'TRF MBW DE AMIGO EXEMPLO', amount: v, kind: 'pass', category: 'Transferências', sub: 'De terceiros', ...o });
const sug = (bank, o) => Abates.suggest(bank, { own: t => Math.round((-t.amount - (t.third || 0)) * 100), third: t => Math.round((t.third || 0) * 100), note: t => t.note, ...o });
const pairs = L => L.map(x => [x.b.id, x.a.id, x.why]);

test('mesmo valor, metade e partes iguais', () => {
  const a = out('2026-03-01', 'RESTAURANTE EXEMPLO', 37.4), b = inn('2026-03-02', 18.7), c = inn('2026-04-10', 12.35), d = out('2026-04-02', 'BILHETES EXEMPLO', 12.35);
  assert.deepStrictEqual(pairs(sug([a, b, c, d])), [[c.id, d.id, 'same'], [b.id, a.id, 'part']]);
  // três amigos pagam um quarto cada um: uma transferência sozinha não chegava
  const j = out('2026-05-01', 'JANTAR EXEMPLO', 62), F = [1, 2, 3].map(i => inn('2026-05-0' + i, 15.5));
  assert.strictEqual(sug([j, F[0]]).length, 0);
  const L = sug([j, ...F]); assert.strictEqual(L.length, 3); assert.ok(L.every(x => x.a === j && x.n === 4));
  // depois de abater duas, a terceira continua lá
  F[0].offA = F[1].offA = j.id; j.third = j.offAmt = 31; assert.deepStrictEqual(pairs(sug([j, ...F])), [[F[2].id, j.id, 'part']]);
});

test('uma despesa não recebe mais do que custou', () => {
  const a = out('2026-03-01', 'CAFE EXEMPLO', 8.3), L = [inn('2026-03-01', 8.3), inn('2026-03-02', 8.3)];
  assert.strictEqual(sug([a, ...L]).length, 1);
  // já abatida em metade: a outra metade ainda cabe, o valor inteiro não
  const p = out('2026-03-01', 'PIZARIA EXEMPLO', 30.2, { third: 15.1, offAmt: 15.1 });
  assert.strictEqual(sug([p, inn('2026-03-02', 15.1)]).length, 1); assert.strictEqual(sug([p, inn('2026-03-02', 30.2)]).length, 0);
});

test('devolução da loja e nota pessoal', () => {
  const a = out('2026-01-10', 'COMPRA LOJAEXEMPLO 1234', 80), r = inn('2026-03-20', 23.99, { desc: 'DEVOLUCAO LOJAEXEMPLO', kind: 'income', category: 'Outros', sub: 'Sem categoria' });
  assert.deepStrictEqual(pairs(sug([a, r])), [[r.id, a.id, 'store']]);
  const n = inn('2026-01-12', 11.11, { note: 'parte da encomenda na LojaExemplo' }); assert.deepStrictEqual(pairs(sug([a, n])), [[n.id, a.id, 'note']]);
});

test('o que não se sugere', () => {
  const a = out('2026-03-01', 'RESTAURANTE EXEMPLO', 37.4), none = (b, o) => assert.deepStrictEqual(sug([a, b], o), []);
  none(inn('2026-03-02', 37.4, { kind: 'income', category: 'Salário', sub: 'Ordenado' }));
  none(inn('2026-03-02', 37.4, { kind: 'income', category: 'Estado', sub: 'Reembolso de IRS', desc: 'REEMBOLSO IRS' }));
  none(inn('2026-03-02', 37.4, { kind: 'transfer', sub: 'Internas' })); none(inn('2026-03-02', 37.4, { broker: true }));
  none(inn('2026-03-02', 37.4, { offA: 'x' })); none(inn('2026-06-02', 37.4)); none(inn('2026-02-20', 37.4)); none(inn('2026-03-02', 9.99));
  const b = inn('2026-03-02', 37.4); none(b, { skip: { [b.id]: 1 } }); none(b, { from: '2026-03-03' });
  assert.deepStrictEqual(sug([out('2026-03-01', 'X EXEMPLO', 5), inn('2026-04-01', 5)]), []); // 5 € um mês depois é acaso
});

test('uma parte de terceiros separada à mão já conta: não se abate outra vez', () => {
  const a = out('2026-03-01', 'LOJAEXEMPLO', 60, { third: 20.39 }), z = out('2026-03-02', 'CAFE EXEMPLO', 20.5);
  assert.deepStrictEqual(sug([a, z, inn('2026-03-03', 20.5)]), []);
  assert.deepStrictEqual(sug([a, inn('2026-03-03', 39.61)]), []);
});
