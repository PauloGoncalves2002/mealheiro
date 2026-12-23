'use strict';
// Subscrições: juntar pagamentos da mesma empresa, período, subidas de preço, sugestões e as ferramentas MCP.
const test = require('node:test');
const assert = require('node:assert');
const Tags = require('../public/tags.js');
const Subs = require('../public/subs.js');
const R = require('../server/rules.js');

const TODAY = '2026-12-15';
let N = 0;
const mov = (date, desc, amount) => ({ id: 'm' + (++N), kind: 'expense', category: 'Lazer', sub: '', date, desc, amount: -amount, account: 'Conta' });
const months = (desc, day, vals, y = 2026, first = 1) => vals.map((v, i) => { const d = Subs.addMonths(`${y}-${String(first).padStart(2, '0')}-${day}`, i); return mov(d, typeof desc === 'function' ? desc(i) : desc, v); });
const state = () => { const st = Subs.ensure(Tags.ensure({ rules: [], cats: [] })); st.subTag = 't-sub'; st.subs.on = true; return st; };
const none = () => null;
const tagged = (st, L) => { for (const t of L) Tags.setHand(st, t.id, 'g-sub', ['t-sub']); return L; };
const list = (st, L) => Subs.list(st, tagged(st, L), none, TODAY);
const sug = (st, L) => Subs.suggest(st, L, none, TODAY);

test('nome da empresa: PayPal, cartão, referências e nomes cortados', () => {
  assert.strictEqual(Subs.keyOf({ desc: 'COMPRA 1234 PAYPAL *FILMARIA 4029357733' }), 'filmaria');
  assert.strictEqual(Subs.keyOf({ desc: 'WWW.FILMARIA.COM' }), 'filmaria');
  const st = state(), L = list(st, months(i => ['FILMARIA.COM AMST', 'PAYPAL *FILMARIA AMSTERDAM', 'COMPRA 99 FILMARIA.COM AMSTERDA'][i % 3], '07', [9.99, 9.99, 9.99, 9.99, 9.99, 9.99], 2026, 7));
  assert.strictEqual(L.length, 1); assert.strictEqual(L[0].n, 6); assert.strictEqual(L[0].period, 'm'); assert.strictEqual(L[0].next, '2027-01-07'); assert.strictEqual(L[0].ended, '');
});

test('duas subscrições da mesma empresa, câmbio e subida de preço', () => {
  const st = state(), a = months('NUVEM EXEMPLO', '03', [2.99, 2.99, 2.99, 2.99], 2026, 9), b = months('NUVEM EXEMPLO', '03', [21.1, 20.7, 21.3, 20.9], 2026, 9);
  let L = list(st, [...a, ...b]); assert.deepStrictEqual(L.map(x => [x.n, x.amount, x.rise]), [[4, 20.9, null], [4, 2.99, null]]);
  L = list(state(), months('FILMARIA', '07', [9.99, 9.99, 9.99, 12.49], 2026, 9));
  assert.deepStrictEqual(L[0].rise, { from: 9.99, to: 12.49, date: '2026-12-07' });
});

test('anual, mensal que passa a anual, terminada e totais', () => {
  const st = state(), y = [mov('2025-03-10', 'DOMINIO EXEMPLO', 12), mov('2026-03-11', 'DOMINIO EXEMPLO', 12)], c = [...months('EDITOR EXEMPLO', '20', [10, 10, 10, 10], 2026, 5), mov('2026-09-20', 'EDITOR EXEMPLO', 96)], old = months('REVISTA EXEMPLO', '02', [5, 5, 5], 2026, 1), m = months('FILMARIA', '07', [8, 8, 8], 2026, 10);
  const L = list(st, [...y, ...c, ...old, ...m]), by = n => L.find(x => x.name.startsWith(n));
  assert.deepStrictEqual([by('Dominio').period, by('Dominio').monthly, by('Dominio').next], ['y', 1, '2027-03-11']);
  assert.deepStrictEqual([by('Editor').period, by('Editor').monthly, by('Editor').next, by('Editor').ended], ['y', 8, '2027-09-20', '']);
  assert.strictEqual(by('Revista').ended, 'late');
  // total gasto: todos os pagamentos, também com mudança de valor e nas terminadas
  assert.deepStrictEqual([by('Dominio').paid, by('Editor').paid, by('Revista').paid], [24, 136, 15]);
  assert.deepStrictEqual(Subs.totals(L), { month: 17, year: 204, monthly: 8, other: 9, otherYear: 108, n: 3, nMonthly: 1, nOther: 2 });
  // correções: nome, período, terminar (volta com um pagamento novo), juntar
  Subs.setFix(st, 'filmaria@8', { name: 'Filmes', ended: '2026-12-15' }); let x = Subs.list(st, m, none, TODAY)[0]; assert.strictEqual(x.name, 'Filmes'); assert.strictEqual(x.ended, 'hand');
  const nova = tagged(st, [mov('2027-01-07', 'FILMARIA', 8)]); assert.strictEqual(Subs.list(st, [...m, ...nova], none, '2027-01-08')[0].ended, '');
  Subs.setFix(st, 'dominio exemplo@12', { into: 'filmaria@8' }); assert.deepStrictEqual(Subs.list(st, [...y, ...m], none, TODAY).map(z => [z.id, z.n, z.merged]), [['filmaria@8', 5, ['dominio exemplo@12']]]);
  Subs.setFix(st, 'filmaria@8', { name: '', ended: '' }); assert.ok(!st.subs.fix['filmaria@8']);
});

test('sugestões: repetições, sem lojas do dia a dia, e a regra apanha só a subscrição', () => {
  const st = state(), film = months('PAYPAL *FILMARIA 40293', '07', [9.99, 9.99, 10.2, 12.49], 2026, 9), ano = [mov('2024-11-30', 'ANTIVIRUS EXEMPLO', 30), mov('2025-11-30', 'ANTIVIRUS EXEMPLO', 39)].map(t => ({ ...t, date: String(+t.date.slice(0, 4) + 1) + t.date.slice(4) }));
  const loja = []; for (let i = 0; i < 120; i++) loja.push(mov(Subs.addMonths('2026-01-01', Math.floor(i / 10)).slice(0, 8) + String(1 + (i % 10) * 3).padStart(2, '0'), 'SUPER EXEMPLO', 10 + ((i * 7919) % 997) / 20));
  const luz = months('LUZ EXEMPLO', '12', [40, 62, 38, 71], 2026, 9), all = [...film, ...ano, ...loja, ...luz].filter(t => t.date <= TODAY);
  const s = sug(st, all); assert.deepStrictEqual(s.map(x => [x.name, x.period]), [['Filmaria', 'm'], ['Antivirus Exemplo', 'y']]);
  assert.strictEqual(R.ruleError(s[0].rule), null);
  // a mesma empresa com outra cobrança: a regra leva o valor
  const outra = [mov('2026-10-15', 'FILMARIA ALUGUER', 3.5), mov('2026-11-02', 'FILMARIA ALUGUER', 4)], q = sug(st, [...film, ...outra]).find(x => x.n === 4), C = R.compileAll({ rules: [q.rule] });
  assert.ok(film.every(t => C[0].test(t))); assert.ok(!outra.some(t => C[0].test(t))); assert.ok(C[0].test(mov('2027-01-07', 'FILMARIA', 13)));
  // ignorar, desligar e tirar à mão
  Subs.ignore(st, s[0]); assert.deepStrictEqual(sug(st, all).map(x => x.name), ['Antivirus Exemplo']); st.subs.ignored = [];
  for (const t of film) Tags.setHand(st, t.id, 'g-sub', []); assert.ok(!sug(st, all).some(x => x.key === 'filmaria'));
  st.subs.noSug = true; assert.deepStrictEqual(sug(st, all), []);
});

test('sem etiqueta associada não há lista; apagar ou juntar a etiqueta atualiza a associação', () => {
  const st = state(), L = tagged(st, months('FILMARIA', '07', [8, 8, 8], 2026, 10)), nova = Tags.addTag(st, Tags.group(st, 'g-sub'), 'Assinatura');
  Tags.mergeTag(st, 't-sub', nova.id); assert.strictEqual(st.subTag, nova.id); assert.strictEqual(Subs.list(st, L, none, TODAY).length, 1);
  Tags.delTag(st, nova.id); assert.strictEqual(st.subTag, ''); assert.deepStrictEqual(Subs.status(st), { on: true, tag: null, ok: false, suggest: false }); assert.deepStrictEqual(Subs.list(st, L, none, TODAY), []);
});

test('as correções seguem a subscrição: outra da mesma empresa ou um extrato mais antigo não as trocam', () => {
  const st = state(), a = months('NUVEM EXEMPLO', '19', [21, 21, 21], 2026, 10), b = months('NUVEM EXEMPLO', '03', [3, 3, 3, 3], 2026, 9);
  const id = list(st, a)[0].id; Subs.setFix(st, id, { name: 'Trabalho' });
  assert.deepStrictEqual(list(st, [...a, ...b]).map(x => [x.name, x.amount]), [['Trabalho', 21], ['Nuvem Exemplo', 3]]);
  const st2 = state(), f = months('FILMARIA', '07', [12, 12, 12], 2026, 10); Subs.setFix(st2, list(st2, f)[0].id, { name: 'Filmes' });
  assert.strictEqual(list(st2, [...months('FILMARIA', '07', [10, 10], 2026, 8), ...f])[0].name, 'Filmes');
});

test('MCP: ligar, sugestões, aceitar e corrigir', async (T) => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-subs-')); process.env.DATA_DIR = dir; delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.MCP;
  const srv = require('../server/server.js'); await srv.init(); const server = http.createServer(srv.handle); await new Promise(r => server.listen(0, '127.0.0.1', r));
  T.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}/`; let cookie = '';
  const api = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { cookie, 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body && JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return r.json(); };
  await api('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' }); const tok = (await api('POST', 'api/mcp/tokens', { name: 't' })).token;
  const tool = async (name, args = {}) => { const r = await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json(); const x = r.result.content[0].text; return r.result.isError ? { error: x } : JSON.parse(x); };
  await api('PUT', 'api/settings', { cats: [{ name: 'Lazer', kind: 'expense', subs: [] }, { name: 'Outros', kind: 'other', sys: true, subs: ['Sem categoria'] }], accounts: [{ id: 'a1', name: 'Conta', kind: 'cash', aliases: [], ccy: 'EUR' }], rules: [] });
  const hoje = new Date().toISOString().slice(0, 10); // 4 pagamentos, o último há poucos dias
  const ult = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 8) + '10', fim = ult <= hoje ? ult : Subs.addMonths(ult, -1);
  await tool('adicionar_movimentos', { conta: 'Conta', movimentos: [0, 1, 2, 3].map(i => ({ data: Subs.addMonths(fim, -i), descricao: 'FILMARIA.COM', valor: -9.99, categoria: 'Lazer' })) });
  let r = await tool('subscricoes'); assert.strictEqual(r.ligadas, false);
  assert.match((await tool('gerir_subscricoes', { acao: 'ligar' })).error, /etiqueta/);
  await tool('gerir_subscricoes', { acao: 'ligar', etiqueta: 'Subscrição' });
  r = await tool('subscricoes'); assert.deepStrictEqual([r.subscricoes.length, r.sugestoes.length], [0, 1], JSON.stringify(r));
  const id = r.sugestoes[0].id; await tool('gerir_subscricoes', { acao: 'ignorar', id }); assert.strictEqual((await tool('subscricoes')).sugestoes.length, 0);
  await tool('gerir_subscricoes', { acao: 'voltar_a_sugerir', nome: 'Filmaria' }); assert.strictEqual((await tool('gerir_subscricoes', { acao: 'aceitar', id })).movimentos, 4);
  r = await tool('subscricoes'); assert.strictEqual(r.totais.por_mes, 9.99); assert.strictEqual(r.subscricoes[0].total_gasto, 39.96); assert.strictEqual(r.sugestoes.length, 0); assert.strictEqual((await tool('listar_movimentos', { categoria: 'Lazer' })).total, 4);
  await tool('gerir_subscricoes', { acao: 'mudar', id, nome: 'Filmes', periodo: 'anual' }); r = await tool('subscricoes'); assert.deepStrictEqual([r.subscricoes[0].nome, r.subscricoes[0].periodo, r.totais.por_mes], ['Filmes', 'anual', 0.83]);
  await tool('gerir_subscricoes', { acao: 'terminar', id }); assert.strictEqual((await tool('subscricoes')).totais.por_mes, 0);
  // apagar a etiqueta deixa as subscrições ligadas mas a avisar
  await tool('gerir_etiquetas', { acao: 'apagar', etiqueta: 'Subscrição: Subscrição' }); r = await tool('subscricoes'); assert.deepStrictEqual([r.ligadas, r.funciona], [true, false]);
});
