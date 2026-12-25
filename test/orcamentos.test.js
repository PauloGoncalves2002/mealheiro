'use strict';
// Orçamentos: o que conta, o traço de hoje, a previsão a este ritmo, os avisos, as mudanças de nome e as ferramentas MCP.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-orc-'));
process.env.DATA_DIR = dir;
delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.MCP;
const Orc = require('../public/orc.js');
const srv = require('../server/server.js');

const T = '2026-06-15';
const mov = (date, v, category = 'Casa', sub = '', o) => ({ id: date + v, kind: 'expense', date, amount: -v, category, sub, desc: 'x', ...o });
const parts = t => t.parts || [t];
const state = (...L) => { const st = Orc.ensure({ cats: [{ name: 'Casa', kind: 'expense', subs: ['Renda'] }, { name: 'Lazer', kind: 'expense', subs: [] }] }); for (const [p, c, s, v] of L) Orc.set(st, { p, c, s, v }); return st; };
const one = (st, movs, today = T, back) => Orc.info(st, st.budgets.list[0], movs, parts, today, back);

test('períodos: mês, ano, anteriores e fevereiro', () => {
  assert.deepStrictEqual(Orc.span('m', T), { from: '2026-06-01', to: '2026-06-30', days: 30, day: 15, past: false, at: 14.5 / 30 });
  assert.deepStrictEqual([Orc.span('m', '2028-03-31', 1).from, Orc.span('m', '2028-03-31', 1).to], ['2028-02-01', '2028-02-29']);
  assert.deepStrictEqual([Orc.span('m', '2026-01-10', 1).from, Orc.span('y', T, 1).to, Orc.span('y', '2026-12-31').day], ['2025-12-01', '2025-12-31', 365]);
});

test('o que conta: categoria, subcategoria, partes divididas, devoluções e só despesas', () => {
  const M = [mov('2026-06-01', 50, 'Casa', 'Renda'), mov('2026-06-02', 20, 'Lazer'), mov('2026-05-31', 99), mov('2026-06-03', -5, 'Casa'), { ...mov('2026-06-04', 7), kind: 'transfer' },
    mov('2026-06-05', 30, 'Casa', '', { parts: [{ category: 'Casa', sub: '', amount: -10 }, { category: 'Lazer', sub: '', amount: -8 }, { category: 'Transferências', sub: 'De terceiros', amount: -12 }] })];
  assert.strictEqual(one(state(['m', '', '', 500]), M).spent, 83);
  assert.strictEqual(one(state(['m', 'Casa', '', 500]), M).spent, 55);
  assert.strictEqual(one(state(['m', 'Casa', 'Renda', 500]), M).spent, 50);
  assert.strictEqual(one(state(['y', 'Casa', '', 5000]), M).spent, 154);
  assert.strictEqual(one(state(['m', 'Casa', '', 500]), M, T, 1).spent, 99);
});

test('à frente do traço: avisa que a este ritmo passa o limite', () => {
  const M = [1, 4, 7, 10, 13].map(d => mov(`2026-06-${String(d).padStart(2, '0')}`, 30)); let x = one(state(['m', 'Casa', '', 200]), M);
  assert.deepStrictEqual([x.spent, x.ahead, x.proj, x.state], [150, true, 300, 'pace']); assert.strictEqual(x.perDay, 3.13);
  x = one(state(['m', 'Casa', '', 400]), M); assert.deepStrictEqual([x.ahead, x.state], [false, 'ok']);
  assert.strictEqual(one(state(['m', 'Casa', '', 180]), M).state, 'near'); assert.strictEqual(one(state(['m', 'Casa', '', 140]), M).state, 'over');
  // um mês passado não tem ritmo
  x = one(state(['m', 'Casa', '', 160]), M, '2026-07-02', 1); assert.deepStrictEqual([x.ahead, x.proj, x.perDay, x.span.at], [false, null, 0, 1]);
});

test('previsão: a renda paga no início não se multiplica pelos dias', () => {
  const rent = mov('2026-06-01', 700, 'Casa', 'Renda'); let x = one(state(['m', 'Casa', '', 900]), [rent, mov('2026-06-05', 50)]);
  assert.deepStrictEqual([x.ahead, x.proj, x.state], [true, 800, 'near']);
  assert.strictEqual(one(state(['m', 'Casa', '', 900]), [mov('2026-06-01', 40)], '2026-06-02').proj, null); // cedo de mais
  // no ano: a renda deste mês já está paga e não conta a dobrar; o seguro anual conta uma vez
  const R6 = [1, 2, 3, 4, 5, 6].map(m => mov(`2026-0${m}-01`, 700)); assert.strictEqual(one(state(['y', 'Casa', '', 8500]), R6, '2026-06-02').proj, 8400);
  assert.strictEqual(one(state(['y', 'Lazer', '', 900]), [mov('2026-02-01', 400, 'Lazer'), mov('2026-03-01', 50, 'Lazer')], T).proj, 520);
  assert.strictEqual(one(state(['y', 'Casa', '', 8500]), [mov('2027-01-01', 700)], '2027-01-04').proj, 8400);
});

test('sem repetidos; mudar o nome ou apagar a categoria leva o orçamento atrás; gasto habitual', () => {
  const st = state(['m', 'Casa', 'Renda', 700], ['m', 'Casa', '', 900], ['y', '', '', 9000]);
  assert.strictEqual(Orc.set(st, { p: 'm', c: 'Casa', s: '', v: 1 }), null);
  assert.deepStrictEqual(Orc.all(st, 'm', [], parts, T).map(x => x.b.s), ['', 'Renda']);
  Orc.renameCat(st, 'Casa', 'Lar'); Orc.renameSub(st, 'Lar', 'Renda', 'Prestação'); assert.ok(Orc.find(st, 'm', 'Lar', 'Prestação'));
  Orc.renameSub(st, 'Lar', 'Prestação', ''); assert.strictEqual(st.budgets.list.length, 2); Orc.renameCat(st, 'Lar', null); assert.deepStrictEqual(st.budgets.list.map(b => b.p), ['y']);
  assert.deepStrictEqual(Orc.usual({ p: 'm', c: '' }, [mov('2026-04-01', 100), mov('2026-05-09', 50)], parts, T), { v: 75, n: 2 });
  assert.strictEqual(Orc.usual({ p: 'y', c: '' }, [mov('2026-04-01', 100)], parts, T), null);
});

test('ferramentas MCP: criar, ver, mudar o limite e apagar', async () => {
  await srv.init(); const server = http.createServer(srv.handle); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`; let cookie = '';
  const req = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { cookie, 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: JSON.stringify(b) }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; assert.strictEqual(r.status, 200); return r.json(); };
  try {
    await req('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' }); const { token } = await req('POST', 'api/mcp/tokens', { name: 'x' });
    await req('PUT', 'api/settings', { accounts: [{ id: 'a_1', name: 'Banco', kind: 'cash' }], cats: [{ name: 'Casa', kind: 'expense', subs: ['Renda'] }, { name: 'Salário', kind: 'income', subs: [] }, { name: 'Outros', kind: 'other', sys: true, subs: ['Sem categoria'] }] });
    const tool = async (name, args = {}) => { const r = await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json(); const t = r.result.content[0].text; return r.result.isError ? { error: t } : JSON.parse(t); };
    const a = await tool('gerir_orcamentos', { acao: 'definir', periodo: 'mensal', categoria: 'casa', limite: 100 }); assert.ok(a.ok, a.error);
    const hoje = new Date().toISOString().slice(0, 10), add = await tool('adicionar_movimentos', { conta: 'Banco', movimentos: [{ data: hoje, descricao: 'Tintas', valor: -120, categoria: 'Casa' }] }); assert.ok(!add.error, add.error);
    assert.strictEqual((await tool('gerir_orcamentos', { acao: 'definir', periodo: 'mensal', categoria: 'Casa', limite: 110 })).id, a.id);
    let o = await tool('orcamentos'); assert.strictEqual(o.mensais.orcamentos.length, 1); assert.deepStrictEqual([o.mensais.orcamentos[0].gasto, o.mensais.orcamentos[0].estado, o.mensais.orcamentos[0].falta], [120, 'acima_do_limite', -10]);
    assert.match((await tool('gerir_orcamentos', { acao: 'definir', periodo: 'anual', categoria: 'Salário', limite: 5 })).error, /não é uma categoria de despesa/);
    await tool('gerir_categoria', { acao: 'renomear', categoria: 'Casa', novo_nome: 'Lar' }); assert.strictEqual((await tool('orcamentos')).mensais.orcamentos[0].categoria, 'Lar');
    assert.ok((await tool('gerir_orcamentos', { acao: 'apagar', id: a.id })).ok); assert.strictEqual((await tool('orcamentos')).mensais.orcamentos.length, 0);
  } finally { server.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
