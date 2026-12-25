'use strict';
// Regras sugeridas ao mudar uma categoria à mão: que texto procuram, que movimentos apanham e quando não aparecem.
const test = require('node:test');
const assert = require('node:assert');
const Sugerir = require('../public/sugerir.js');
const R = require('../server/rules.js');

let N = 0;
const mov = (desc, o) => ({ id: 'm' + (++N), date: '2026-01-05', desc, amount: -10, category: 'Outros', sub: 'Sem categoria', kind: 'expense', ...o });
const state = o => Sugerir.ensure({ rules: [], overrides: {}, ...o });
// muda t para a categoria, à mão, e pede a sugestão
const put = (st, t, category, sub) => { Object.assign(t, { category, sub: sub || '' }); st.overrides[t.id] = { category, sub: sub || '', kind: t.kind }; return t; };
const find = (st, movs, src) => Sugerir.find(st, movs, [].concat(src), { compile: R.compile, rules: R.compileAll(st), by: R.byRules });
const texts = x => x && x.opts.map(o => [o.text, o.rows.length]);

test('texto a procurar: sem o que o banco junta, sem referências, e nas transferências nunca só o primeiro nome', () => {
  const T = d => Sugerir.texts({ desc: d });
  assert.deepStrictEqual(T('COMPRA 1234 PADARIA CENTRAL PORTO 99812'), ['padaria', 'padaria central', 'padaria central porto']);
  assert.deepStrictEqual(T('PAYPAL *FILMARIA 4029357733'), ['filmaria']);
  assert.deepStrictEqual(T('TRF MB WAY P/ MARIA EXEMPLO'), ['maria exemplo']);
  assert.deepStrictEqual(T('TRANSFERENCIA SEPA'), []);
  assert.deepStrictEqual(Sugerir.texts({ desc: 'PAGAMENTO 123456', counterparty: 'Ginásio Exemplo' }), ['ginasio', 'ginasio exemplo']);
});

test('propõe do texto mais apertado para o mais largo, e a regra é válida e apanha só esses', () => {
  const st = state(), a = mov('PADARIA CENTRAL 111222'), L = [a, mov('PADARIA CENTRAL 333444'), mov('Padaria Norte'), mov('PADARIA CENTRAL', { amount: 5, kind: 'income' }), mov('CINEMA')];
  put(st, a, 'Alimentação', 'Restaurantes e cafés'); const x = find(st, L, a);
  assert.deepStrictEqual(texts(x), [['padaria central', 1], ['padaria', 2]]);
  assert.strictEqual(R.ruleError(x.opts[0].rule), null); assert.strictEqual(x.opts[0].rule.name, 'Padaria Central');
  assert.deepStrictEqual(R.byRules([R.compile(x.opts[0].rule, 0)], L[1]), { category: 'Alimentação', sub: 'Restaurantes e cafés', kind: 'expense', rule: 0 });
});

test('não propõe: sem parecidos, para «Sem categoria», desligada, ignorada, ou se uma regra já faz isso', () => {
  const st = state(), a = mov('PADARIA CENTRAL'), b = mov('PADARIA CENTRAL');
  put(st, a, 'Alimentação'); assert.strictEqual(find(st, [a, mov('CINEMA')], a), null); assert.ok(find(st, [a, b], a));
  st.ruleSug.off = true; assert.strictEqual(find(st, [a, b], a), null); st.ruleSug.off = false;
  const x = find(st, [a, b], a); Sugerir.ignore(st, x.opts[0].text); assert.strictEqual(find(st, [a, b], a), null); st.ruleSug.ignored = [];
  st.rules = [x.opts[0].rule]; assert.strictEqual(find(st, [a, b], a), null); st.rules = [];
  put(st, a, 'Outros', 'Sem categoria'); assert.strictEqual(find(st, [a, b], a), null);
});

test('respeita o que foi posto à mão, os abates e as categorias do extrato', () => {
  const st = state(), a = mov('LOJA EXEMPLO'), b = mov('LOJA EXEMPLO'), c = mov('LOJA EXEMPLO');
  put(st, b, 'Compras', 'Livros'); put(st, a, 'Compras', 'Roupa'); assert.strictEqual(find(st, [a, b, c], a), null); // uma vez cada: não há regra que sirva
  put(st, c, 'Compras', 'Roupa'); assert.strictEqual(find(st, [a, b, c], a).opts[0].other, 1);
  const d = mov('JUROS EXEMPLO', { hint: { category: 'X' } }), e = mov('JUROS EXEMPLO'); put(st, d, 'Finanças'); assert.strictEqual(find(st, [d, e], d), null);
  const f = mov('TALHO EXEMPLO'), g = mov('TALHO EXEMPLO'); st.offsets = { [g.id]: { a: 'z' } }; put(st, f, 'Alimentação'); assert.strictEqual(find(st, [f, g], f), null);
});

test('vários de uma vez: só se tiverem um texto em comum', () => {
  const st = state(), a = mov('PADARIA CENTRAL'), b = mov('PADARIA NORTE'), c = mov('PADARIA SUL'), d = mov('CINEMA'), L = [a, b, c, d];
  for (const t of [a, b, d]) put(st, t, 'Alimentação');
  assert.deepStrictEqual(texts(find(st, L, [a, b])), [['padaria', 1]]); assert.strictEqual(find(st, L, [a, d]), null);
});

test('um texto muito curto só serve como palavra inteira', () => {
  const st = state(), a = mov('NOS'), b = mov('NOS'), c = mov('MENOS EXEMPLO'); put(st, a, 'Casa');
  assert.deepStrictEqual(texts(find(st, [a, b], a)), [['nos', 1]]); assert.strictEqual(find(st, [a, b, c], a), null);
});
