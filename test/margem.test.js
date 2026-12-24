'use strict';
// Margem: saldo negativo de uma conta de investimento (dinheiro emprestado pela corretora) e os juros que se pagam por ele.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../public/parsers.js');
const R = require('../server/rules.js');
const Invest = require('../public/invest.js');
const Widget = require('../server/widget.js');

const HOJE = '2026-12-20', AUTO = (category, sub) => ({ category, sub, kind: 'expense', auto: true });
const ST = {
  accounts: [{ id: 'a_b', name: 'Banco', kind: 'cash', open: 1000 }, { id: 'a_x', name: 'Corretora X', kind: 'invest' }, { id: 'a_dg', name: 'DEGIRO', kind: 'invest', aliases: ['DEGIRO'] }],
  assets: [{ id: 's1', name: 'Exemplo SA', cls: 'security', ccy: 'EUR', price: 50, priceDate: '2026-12-01' }],
  trades: [{ id: 't1', acc: 'a_x', asset: 's1', date: '2026-01-10', qty: 100, price: 50 }],
};
const mov = (id, account, desc, amount, x) => ({ id, src: 'manual', account, date: '2026-02-01', desc, amount, ...x });
const lote = rows => [{ id: 'b1', source: 'manual', rows }], cls = (st, rows) => Object.fromEntries(R.movements(st, lote(rows)).map(t => [t.id, t.category + ' › ' + t.sub]));

test('juros da margem: em qualquer corretora, sem mexer no que o utilizador decidiu', () => {
  const dg = { src: 'dgacc', hint: { category: 'Finanças e Estado', sub: 'Comissões bancárias', kind: 'expense' } }, rows = [
    mov('x1', 'Corretora X', 'Margin interest', -3), mov('x2', 'Corretora X', 'Juros', 2), mov('x3', 'Corretora X', 'Imposto sobre juros', -1),
    mov('b1', 'Banco', 'Juros', -4), mov('d1', 'DEGIRO', 'Juros', -2, dg), mov('d2', 'DEGIRO', 'Comissões de transação', -1, dg),
    mov('d3', 'DEGIRO', 'Juros', -2, dg), mov('d4', 'DEGIRO', 'Comissões · INTEREST RATE ETF', -1, { ...dg, isin: 'IE0000000001' }), mov('d5', 'DEGIRO', 'Juros', -2, dg)];
  // d1: importado antes desta versão, já com a classificação automática guardada; d3: posto à mão
  const ov = { d1: AUTO('Finanças e Estado', 'Comissões bancárias'), d3: { ...AUTO('Finanças e Estado', 'Comissões bancárias'), auto: false } };
  assert.deepStrictEqual(cls({ ...ST, overrides: ov }, rows), {
    x1: 'Finanças e Estado › Juros da margem', x2: 'Outros › Sem categoria', x3: 'Outros › Sem categoria', b1: 'Outros › Sem categoria',
    d1: 'Finanças e Estado › Juros da margem', d2: 'Finanças e Estado › Comissões bancárias', d3: 'Finanças e Estado › Comissões bancárias', d4: 'Finanças e Estado › Comissões bancárias', d5: 'Finanças e Estado › Juros da margem' });
  // uma regra do utilizador ganha
  const regra = { conds: [{ f: 'desc', op: 'contains', v: ['interest'] }], category: 'Casa', sub: 'Outra', kind: 'expense' };
  assert.strictEqual(cls({ ...ST, rules: [regra] }, rows).x1, 'Casa › Outra');
  assert.strictEqual(P.degiroAccHint('Juros', -1).sub, 'Juros da margem'); assert.strictEqual(P.degiroAccHint('Juros', 1).sub, 'Juros');
});

test('juros da margem descontados no resultado, só os das contas escolhidas', () => {
  const movs = R.movements(ST, lote([mov('x1', 'Corretora X', 'Margin interest', -3), mov('d1', 'DEGIRO', 'Debit interest', -2), mov('b1', 'Banco', 'Juros', -4)]));
  const a = Invest.performance(ST, [], movs, { today: HOJE }), b = Invest.performance(ST, [], movs, { today: HOJE, accs: ['a_x'] }), z = Invest.performance(ST, [], [], { today: HOJE });
  assert.strictEqual(a.interest, -5); assert.strictEqual(b.interest, -3); assert.strictEqual(a.total, z.total - 5);
});

test('widget: a margem não encolhe os investimentos nem a liquidez, e o património é o mesmo', () => {
  const b = lote([mov('x1', 'Corretora X', 'Compra', -600)]);
  for (const invCash of ['inv', 'liq']) {
    const r = Widget.summary({ settings: { ...ST, invCash }, batches: b, today: HOJE });
    assert.strictEqual(r.patrimonio, 1000 + 5000 - 600); assert.strictEqual(r.investimentos.valor, 5000);
    assert.strictEqual(r.contas.find(c => c.nome === 'Corretora X').valor, 4400); assert.ok(!('margem' in r.contas[0]));
  }
  const V = Widget.accountValues({ ...ST, invCash: 'liq' }, R.movements(ST, b), Invest.portfolio(ST, [], { today: HOJE })).find(c => c.nome === 'Corretora X');
  assert.strictEqual(V.liquidez, 0); assert.strictEqual(V.margem, -600);
});
