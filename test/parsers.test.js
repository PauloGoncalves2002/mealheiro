'use strict';
// Testes dos leitores de extratos, com dados inventados.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../public/parsers.js');

test('formato genérico: CSV com ; e vírgula decimal, colunas por nome', () => {
  const text = 'Extrato Banco Exemplo\nData;Descrição;Montante;Saldo\n02/01/2026;SUPERMERCADO EXEMPLO;-12,34;987,66\n05/01/2026;SALARIO EMPRESA EXEMPLO;1.000,00;1.987,66\n';
  const aoa = P.splitCSV(text, P.guessDelimiter(text));
  const rows = P.parseGeneric(aoa, { id: 'x', name: 'Banco Exemplo', skip: -1, date: 'Data', desc: 'Descrição', amount: 'Montante', balance: 'Saldo', decimal: ',', dateFmt: 'DMY' });
  assert.strictEqual(rows.length, 2);
  assert.deepStrictEqual([rows[0].date, rows[0].amount, rows[0].balance], ['2026-01-02', -12.34, 987.66]);
  assert.strictEqual(rows[1].amount, 1000);
  assert.strictEqual(rows[0].account, 'Banco Exemplo');
  assert.ok(rows[0].id.startsWith('gn-') && rows[0].id !== rows[1].id);
});

test('formato genérico: débito/crédito, colunas por número, sem cabeçalho, decimal ponto', () => {
  const aoa = [['2026-03-01', 'CAFE', '2.50', ''], ['2026-03-02', 'REEMBOLSO', '', '10.00'], ['total', '', '', '']];
  const rows = P.parseGeneric(aoa, { hasHeader: false, date: '1', desc: '2', debit: '3', credit: '4', decimal: '.', dateFmt: 'YMD', account: 'Cartão' });
  assert.deepStrictEqual(rows.map(r => r.amount), [-2.5, 10]);
});

test('formato genérico: inverter sinal e juntar várias colunas na descrição', () => {
  const aoa = [['Date', 'Merchant', 'Ref', 'Amount'], ['03/15/2026', 'SHOP', 'A1', '(5.00)']];
  const rows = P.parseGeneric(aoa, { date: 'Date', desc: 'Merchant + Ref', amount: 'Amount', decimal: '.', dateFmt: 'MDY', invert: true });
  assert.strictEqual(rows[0].date, '2026-03-15');
  assert.strictEqual(rows[0].desc, 'SHOP · A1');
  assert.strictEqual(rows[0].amount, 5);
});

test('formato genérico: o mesmo ficheiro gera os mesmos ids (para ignorar duplicados)', () => {
  const aoa = [['Data', 'Desc', 'Valor'], ['01-02-2026', 'A', '-1,00'], ['01-02-2026', 'A', '-1,00']];
  const pf = { date: 'Data', desc: 'Desc', amount: 'Valor' };
  const a = P.parseGeneric(aoa, pf), b = P.parseGeneric(aoa, pf);
  assert.deepStrictEqual(a.map(r => r.id), b.map(r => r.id));
  assert.notStrictEqual(a[0].id, a[1].id);
});

test('formato genérico: erro claro quando falta a coluna', () => {
  assert.throws(() => P.parseGeneric([['X']], { date: 'Data', desc: 'X', amount: 'X' }), /data/i);
});

test('DEGIRO: lê um CSV de transações', () => {
  const csv = 'Data,Hora,Produto,ISIN,Bolsa de referência,Bolsa,Quantidade,Preços,,Valor local,,Valor,,Taxa de Câmbio,Custos de transação,,Total,,ID da Ordem\n' +
    '10-01-2026,15:30,EXEMPLO ETF,IE0000000001,XET,XETRA,2,"100,00",EUR,"-200,00",EUR,"-200,00",EUR,,"-1,00",EUR,"-201,00",EUR,abc\n';
  const rows = P.parseDegiro(csv);
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].qty, 2);
  assert.strictEqual(rows[0].date, '2026-01-10');
});

test('Crédito Agrícola: usa o nome de conta dado', () => {
  const aoa = [['Data Movimento', 'Data Valor', 'Descrição', 'Montante', 'Saldo'], ['02/01/2026', '02/01/2026', 'COMPRA', '-5,00', '95,00']];
  const rows = P.parseCA(aoa, 'Conta Teste');
  assert.strictEqual(rows[0].account, 'Conta Teste');
  assert.strictEqual(rows[0].amount, -5);
  assert.strictEqual(P.parseCA(aoa)[0].account, 'Crédito Agrícola');
});

test('IA: JSON tirado da resposta do modelo e campos filtrados', () => {
  const AI = require('../server/ai.js');
  assert.deepStrictEqual(AI.extractJson('<think>hmm {x}</think>Claro!\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepStrictEqual(AI.extractJson('resposta: {"b": {"c": 2}} fim'), { b: { c: 2 } });
  assert.throws(() => AI.extractJson('sem json'));
  const f = AI.sanitizeFormat({ date: 'Data', amount: 'Valor', debit: 'D', skip: '3', dateFmt: 'XYZ', decimal: '.', hack: 1 });
  assert.deepStrictEqual([f.skip, f.dateFmt, f.decimal, f.debit, f.hack, f.hasHeader], [3, 'DMY', '.', '', undefined, true]);
});

test('IA: proposta de organização filtrada (categorias, regras e condições válidas)', () => {
  const AI = require('../server/ai.js');
  const o = AI.sanitizeOrganize({
    notes: 'ok',
    categories: [{ name: 'Animais', kind: 'expense', subs: ['Ração', 'Ração', 'Banhos'] }, { name: 'animais', subs: ['Vet'] }, { name: '' }, { name: 'X', kind: 'nada' }],
    rules: [
      { name: 'Ração', conds: [{ f: 'text', op: 'contains', v: ['ZOOPLUS', 'TIENDANIMAL'] }], category: 'Animais', sub: 'Ração', kind: 'expense' },
      { name: 'regex má', conds: [{ f: 'text', op: 'regex', v: ['(('] }], category: 'Animais' },
      { name: 'sentido', conds: [{ f: 'dir', op: 'in', v: ['x'] }, { f: 'amount', op: 'gt', v: 1000 }], category: 'Rendimento', kind: 'banana' },
      { name: 'sem categoria', conds: [{ f: 'text', op: 'contains', v: ['A'] }] },
    ],
  });
  assert.deepStrictEqual(o.categories.map(c => [c.name, c.kind, c.subs]), [['Animais', 'expense', ['Ração', 'Banhos', 'Vet']], ['X', 'expense', []]]);
  assert.strictEqual(o.rules.length, 2);
  assert.deepStrictEqual(o.rules[1].conds, [{ f: 'dir', op: 'in', v: [] }, { f: 'amount', op: 'gt', v: ['1000'] }]);
  assert.strictEqual(o.rules[1].kind, 'expense');
  const p = AI.organizePrompt({ request: 'quero separar o cão', groups: [{ t: 'ZOOPLUS', n: 3, dir: '-', avg: -20, cat: 'Outros › Sem categoria' }], cats: [{ name: 'Outros', kind: 'other', sys: true, subs: ['Sem categoria'] }], rules: ['se x → y'], totalGroups: 1, totalRows: 3 });
  assert.ok(p.includes('quero separar o cão') && p.includes('3× saída ~-20€ «ZOOPLUS»') && p.includes('Outros [other, do sistema]'));
});
