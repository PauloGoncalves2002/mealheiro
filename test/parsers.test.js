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

// ---------- DEGIRO: Transações e Extrato de conta em CSV, Excel e PDF (dados inventados) ----------
test('DEGIRO: CSV de transações recente, em inglês (ponto decimal, AutoFX e ID da ordem partido)', () => {
  const csv = 'Date,Time,Product,ISIN,Reference exchange,Venue,Quantity,Price,,Local value,,Value EUR,Exchange rate,AutoFX Fee,Transaction and/or third party fees EUR,Total EUR,Order ID,\n' +
    '05-03-2026,15:31,EXAMPLE CORP,US0000000001,NSY,XNYS,10,150.25,USD,-1502.50,USD,-1385.70,1.0843,-3.46,-2.00,-1391.16,aaaa-bbbb-,\n' +
    ',,,,,,,,,,,,,,,,cccc,\n' +
    '06-03-2026,09:00,EXEMPLO ETF,IE0000000002,XET,XETA,-2,"1,234.50",EUR,2469.00,EUR,2469.00,,0.00,-1.00,2468.00,dddd,\n';
  const [a, b] = P.parseDegiro(csv);
  assert.deepStrictEqual([a.qty, a.price, a.priceCcy, a.localValue, a.valueEur, a.fx, a.autofx, a.fee, a.totalEur, a.orderId], [10, 150.25, 'USD', -1502.5, -1385.7, 1.0843, -3.46, -2, -1391.16, 'aaaa-bbbb-cccc']);
  assert.deepStrictEqual([b.qty, b.price, b.totalEur, b.exchange, b.refEx], [-2, 1234.5, 2468, 'XETA', 'XET']);
});

test('DEGIRO: movimentos internos da corretora não são transferências sem par', () => {
  assert.ok(P.degiroAccHint('Venda 10 Pinterest, Inc. Class A@30 USD (US0000000003)', 300, 'x').internal);
  assert.ok(P.degiroAccHint('Compra 10 Pinterest, Inc. Class A@30 USD (US0000000003)', -300, 'x').internal);
  assert.strictEqual(P.degiroAccHint('Flatex Interest', 0.07).sub, 'Juros');
  assert.ok(P.brokerInternal({ src: 'dgacc', kind: 'transfer', hint: { internal: true } }));
  assert.ok(P.brokerInternal({ src: 'dgacc', kind: 'transfer', orderId: 'x', hint: { kind: 'income' } }));
  assert.ok(!P.brokerInternal({ src: 'dgacc', kind: 'transfer', hint: { kind: 'transfer' } }));
  assert.ok(!P.brokerInternal({ src: 'moey', kind: 'transfer' }));
  assert.ok(!P.brokerInternal({ src: 'dgacc', kind: 'expense', orderId: 'x' }));
});

test('Pares de transferências: o mesmo valor a passar por três contas, estornos e datas sem extrato', () => {
  const T = (id, account, date, amount, x) => ({ id, account, date, amount, kind: 'transfer', src: 'x', desc: '', ...x });
  const dg = { src: 'dgacc', desc: 'flatex Deposit' }, wd = { src: 'dgacc', desc: 'Processed Flatex Withdrawal' };
  // Banco A → Banco B → corretora, tudo no mesmo dia; a corretora vem primeiro na lista
  const p = P.pairTransfers([T('c+', 'C', '2025-01-10', 200, dg), T('a-', 'A', '2025-01-10', -200), T('b-', 'B', '2025-01-10', -200), T('b+', 'B', '2025-01-10', 200)]);
  assert.deepStrictEqual([p['a-'].id, p['b+'].id, p['b-'].id, p['c+'].id], ['b+', 'a-', 'c+', 'b-']);
  // a data mais próxima ganha, e a mais de 4 dias não há par
  const q = P.pairTransfers([T('o', 'A', '2025-01-10', -50), T('far', 'B', '2025-01-13', 50), T('near', 'B', '2025-01-11', 50), T('late', 'B', '2025-01-15', 50)]);
  assert.strictEqual(q.o.id, 'near'); assert.ok(!q.far && !q.late);
  // levantamento estornado: fica só a saída verdadeira por emparelhar
  const w = P.pairTransfers([T('1', 'C', '2022-11-17', 100, wd), T('2', 'C', '2022-11-17', -100, wd), T('3', 'C', '2022-11-16', -100, wd)]);
  assert.deepStrictEqual([w['1'].id, w['2'].id, w['3']], ['2', '1', undefined]);
  // dois movimentos opostos na mesma conta não são um par
  assert.deepStrictEqual(P.pairTransfers([T('x', 'A', '2025-01-10', 10), T('y', 'A', '2025-01-10', -10)]), {});
  const first = { A: '2024-12-01', B: '2024-11-01' };
  assert.ok(P.beforeStatements({ account: 'B', date: '2024-11-15' }, first));
  assert.ok(!P.beforeStatements({ account: 'A', date: '2024-11-15' }, first));
  assert.ok(!P.beforeStatements({ account: 'B', date: '2025-01-01' }, first));
});

const ACC_CSV = 'Data,Hora,Data Valor,Produto,ISIN,Descrição,Tx.,Variação,,Saldo,,ID da Ordem\n' +
  '20-03-2026,09:10,20-03-2026,,,Levantamento de divisa,"1,0800",USD,"-10,80",USD,"0,00",\n' +
  '20-03-2026,09:10,20-03-2026,,,Depósito de divisa,,EUR,"10,00",EUR,"510,00",\n' +
  '19-03-2026,07:00,18-03-2026,EXAMPLE CORP,US0000000001,Dividendo,,USD,"12,70",USD,"10,80",\n' +
  '19-03-2026,07:00,18-03-2026,EXAMPLE CORP,US0000000001,Imposto sobre dividendo,,USD,"-1,90",USD,"-1,90",\n' +
  '10-03-2026,15:00,10-03-2026,EXEMPLO ETF,IE0000000002,"Compra 5 EXEMPLO ETF@100 EUR (IE0000000002)",,EUR,"-500,00",EUR,"500,00",abcd-\n' +
  ',,,,,,,,,,,ef01\n' +
  '10-03-2026,15:00,10-03-2026,EXEMPLO ETF,IE0000000002,Comissões de transação DEGIRO e/ou taxas de terceiros,,EUR,"-1,00",EUR,"1.000,00",abcd-ef01\n' +
  '01-03-2026,08:00,01-03-2026,,,Depósito,,EUR,"1.001,00",EUR,"1.001,00",\n';

test('DEGIRO: Extrato de conta em CSV vira movimentos da conta, com categorias e câmbio', () => {
  assert.strictEqual(P.degiroTable(P.splitCSV(ACC_CSV)).kind, 'acc');
  const { rows, home } = P.parseDegiroAccount(P.splitCSV(ACC_CSV), 'DEGIRO');
  assert.strictEqual(home, 'EUR'); assert.strictEqual(rows.length, 7);
  const by = d => rows.find(r => r.desc.startsWith(d));
  const div = by('Dividendo');
  assert.deepStrictEqual([div.amount, div.amountCcy, div.ccyOrig, div.noBal, div.balance], [11.76, 12.7, 'USD', true, undefined]);
  assert.deepStrictEqual([div.hint.category, div.hint.sub, div.hint.kind], ['Investimentos', 'Dividendos', 'income']);
  assert.strictEqual(div.desc, 'Dividendo · EXAMPLE CORP');
  assert.strictEqual(by('Imposto').hint.sub, 'Impostos e taxas');
  assert.ok(by('Compra').hint.internal); assert.strictEqual(by('Compra').orderId, 'abcd-ef01');
  assert.strictEqual(by('Comissões').hint.sub, 'Comissões bancárias');
  assert.ok(by('Levantamento de divisa').hint.internal && by('Depósito de divisa').hint.internal);
  const dep = rows.find(r => r.desc === 'Depósito');
  assert.deepStrictEqual([dep.amount, dep.balance, dep.hint.kind, !!dep.hint.internal], [1001, 1001, 'transfer', false]);
  assert.ok(rows.every(r => r.src === 'dgacc' && r.account === 'DEGIRO' && r.id.startsWith('da-')));
  // do mais antigo para o mais recente pela ordem
  assert.ok(dep.order < by('Depósito de divisa').order);
});

test('DEGIRO: Excel (datas e números como no SheetJS) igual ao CSV', () => {
  const aoa = [['Data', 'Hora', 'Data Valor', 'Produto', 'ISIN', 'Descrição', 'Tx.', 'Variação', null, 'Saldo', null, 'ID da Ordem'],
    [new Date(2026, 2, 1), 8 / 24, new Date(2026, 2, 1), null, null, 'Depósito', null, 'EUR', 1001, 'EUR', 1001, null]];
  const r = P.parseDegiroAccount(aoa, 'DEGIRO').rows[0];
  const c = P.parseDegiroAccount(P.splitCSV(ACC_CSV), 'DEGIRO').rows.find(x => x.desc === 'Depósito');
  assert.deepStrictEqual([r.date, r.time, r.amount, r.balance, r.id], [c.date, c.time, c.amount, c.balance, c.id]);
  const tx = [['Data', 'Hora', 'Produto', 'ISIN', 'Bolsa de referência', 'Local de execução', 'Quantidade', 'Preços', null, 'Valor local', null, 'Valor EUR', 'Taxa de Câmbio', 'Custo AutoFX', 'Custos de transação', 'Total EUR', 'ID da Ordem'],
    [new Date(2026, 2, 10), new Date(1899, 11, 30, 15, 0), 'EXEMPLO ETF', 'IE0000000002', 'XET', 'XETA', 5, 100, 'EUR', -500, 'EUR', -500, null, 0, -1, -501, 'abcd-ef01']];
  const t = P.parseDegiroTable(tx)[0];
  assert.deepStrictEqual([t.date, t.time, t.qty, t.fee, t.totalEur, t.orderId], ['2026-03-10', '15:00', 5, -1, -501, 'abcd-ef01']);
});

test('DEGIRO: PDF de Transações e do Extrato de conta (linhas de texto)', () => {
  const tx = ['Transações de 01-01-2026 para 31-03-2026', 'Data Hora Produto ISIN Bolsa Bolsa Quantidade Preços Valor local Valor',
    '13-03-2026 14:31 EXAMPLE CORP US0000000001 NSY XNYS 10 150,25 USD -1.502,50 USD -1.385,70 EUR 1,0843 -3,46 EUR -2,00 EUR -1.391,16 EUR',
    '10-03-2026 15:00 EXEMPLO ETF - (USD) IE0000000002 XET XETA 5 100,00 EUR -500,00 EUR -500,00 EUR -1,00 EUR -501,00 EUR',
    'ACCUMULATING', 'flatexDEGIRO Bank Dutch Branch www.degiro.pt Página 1 / 1'];
  const t = P.parseDegiroPdf(tx, 'DEGIRO');
  assert.strictEqual(t.kind, 'tx'); assert.strictEqual(t.rows.length, 2);
  assert.deepStrictEqual([t.rows[0].qty, t.rows[0].fx, t.rows[0].autofx, t.rows[0].fee, t.rows[0].totalEur], [10, 1.0843, -3.46, -2, -1391.16]);
  assert.strictEqual(t.rows[1].product, 'EXEMPLO ETF - (USD) ACCUMULATING');
  // a mesma ordem no CSV e no PDF tem a mesma chave (para não a importar duas vezes)
  const csv = P.parseDegiroTable([['Data', 'Hora', 'Produto', 'ISIN', 'Bolsa de referência', 'Local de execução', 'Quantidade', 'Preços', '', 'Valor local', '', 'Valor EUR', 'Taxa de Câmbio', 'Custo AutoFX', 'Custos de transação', 'Total EUR', 'ID da Ordem'],
    ['10-03-2026', '15:00', 'EXEMPLO ETF', 'IE0000000002', 'XET', 'XETA', '5', '100,00', 'EUR', '-500,00', 'EUR', '-500,00', '', '', '-1,00', '-501,00', 'abcd']]);
  assert.strictEqual(P.degiroKey(csv[0]), P.degiroKey(t.rows[1]));

  const acc = ['Extrato de conta de 01-03-2026 a 31-03-2026', 'Data Hora Data valor Produto ISIN Descrição Tx. Variação Saldo',
    '19-03-2026 07:00 18-03-2026 EXAMPLE CORP US0000000001 Dividendo USD 12,70 USD 10,80',
    '10-03-2026 15:00 10-03-2026 EXEMPLO ETF IE0000000002 Compra 5 EXEMPLO ETF@100 EUR EUR -500,00 EUR 500,00',
    '(IE0000000002)',
    '20-03-2026 09:10 20-03-2026 Levantamento de divisa 1,0800 USD -10,80 USD 0,00',
    '01-03-2026 08:00 01-03-2026 Depósito EUR 1.001,00 EUR 1.001,00', 'www.degiro.pt Página 1 / 1'];
  const a = P.parseDegiroPdf(acc, 'DEGIRO');
  assert.strictEqual(a.kind, 'acc'); assert.strictEqual(a.rows.length, 4);
  assert.strictEqual(a.rows[0].amount, 11.76); assert.strictEqual(a.rows[0].hint.sub, 'Dividendos');
  assert.strictEqual(a.rows[1].desc, 'Compra 5 EXEMPLO ETF@100 EUR (IE0000000002) · EXEMPLO ETF'); assert.ok(a.rows[1].hint.internal);
  assert.deepStrictEqual([a.rows[3].amount, a.rows[3].balance], [1001, 1001]);
});

test('DEGIRO: números com vírgula, ponto, apóstrofo e mistos no mesmo ficheiro', () => {
  assert.deepStrictEqual(['-2.214,00', '-1,365.14', "1'152.00", '25\u2019208.25', '1,0706', '96,00', '33.90'].map(s => P.dgNum(s, ',')), [-2214, -1365.14, 1152, 25208.25, 1.0706, 96, 33.9]);
  assert.strictEqual(P.dgNum('1,234', '.'), 1234); assert.strictEqual(P.dgNum('1,234', ','), 1.234);
});

test('DEGIRO: PDF em paisagem lido pelo pdf.js (pedaços separados por 2 espaços, milhares com espaço)', () => {
  const lines = ['Data  Hora  Produto  ISIN  Bolsa  Quantidade  Preços  Valor local  Valor EUR  Total EUR',
    '25-11-2026  21:11  EXAMPLE CORP  US0000000001  NDQ  CDED  -20  147,8600  USD  2 957,20  USD  2 693,28  1,0980  -6,73  -2,00  2 684,54',
    '20-11-2026  15:33  EXEMPLO CASH 3  IE0000000002  TDG  XGAT  -23  109,9720  EUR  2 529,36  EUR  2 529,36  0,0000  0,00  -1,00  2 528,36',
    'MONTHS UCITS ETF ACC'];
  const t = P.parseDegiroPdf(lines, 'DEGIRO');
  assert.deepStrictEqual(t.rows.map(r => [r.qty, r.localValue, r.fx, r.autofx, r.fee, r.totalEur]), [[-20, 2957.2, 1.098, -6.73, -2, 2684.54], [-23, 2529.36, null, 0, -1, 2528.36]]);
  assert.strictEqual(t.rows[1].product, 'EXEMPLO CASH 3 MONTHS UCITS ETF ACC');
  const a = P.parseDegiroPdf(['17-12-2026  09:51  17-12-2026  Depósitos na sua Conta Caixa:  EUR  2 735,10', '18,55 EUR',
    '17-12-2026  06:53  16-12-2026  Crédito de divisa  EUR  18,55  EUR  2 735,10', '17-12-2026  06:53  16-12-2026  Levantamento de divisa  1,0693  USD  -19,84  USD  0,00'], 'DEGIRO');
  assert.deepStrictEqual(a.rows.map(r => [r.amount, r.balance]), [[18.55, 2735.1], [-18.55, undefined]]);
});
