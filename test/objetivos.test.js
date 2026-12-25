'use strict';
// Objetivos de poupança: o traço de hoje, o ritmo, os estados, as contas apagadas e as ferramentas MCP.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-obj-'));
process.env.DATA_DIR = dir;
delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.MCP;
const Goals = require('../public/objetivos.js');
const srv = require('../server/server.js');

const bal = o => id => (id in o ? o[id] : null);
const goal = o => ({ id: 'g', n: 'Férias', v: 1000, from: '2026-01-01', to: '2026-12-31', acc: ['a'], s0: 0, add: [], ...o });
const T = '2026-07-02'; // a meio: 182 de 364 dias

test('com contas: o traço parte do saldo do início, e parte do saldo pode não contar', () => {
  let x = Goals.info(goal({ s0: 200 }), bal({ a: 700 }), T);
  assert.deepStrictEqual([x.saved, x.line, x.at, x.left, x.state], [700, 600, 0.6, 300, 'ok']); assert.strictEqual(x.when, '2026-10-20');
  x = Goals.info(goal({ s0: 200, keep: 200, acc: ['a', 'b'] }), bal({ a: 700, b: 50 }), T); assert.deepStrictEqual([x.saved, x.start, x.line], [550, 0, 500]);
  assert.strictEqual(Goals.info(goal({ keep: 900 }), bal({ a: 700 }), T).saved, 0);
});

test('à mão: contam os registos até hoje, e os do início não são ritmo', () => {
  const x = Goals.info(goal({ acc: [], add: [{ d: '2026-01-01', v: 400 }, { d: '2026-03-01', v: 200 }, { d: '2026-04-01', v: -50 }, { d: '2026-08-01', v: 999 }] }), bal({}), T);
  assert.deepStrictEqual([x.saved, x.start, x.line, x.miss], [550, 400, 700, false]); assert.strictEqual(x.perMonth, 75.26);
});

test('estados: atrasado só com mais de um mês de atraso; data passada, atingido, concluído e conta apagada', () => {
  const st = (v, o, t = T) => Goals.info(goal(o), bal({ a: v }), t).state;
  assert.deepStrictEqual([st(420), st(410), st(1000), st(300, {}, '2027-01-01'), st(1000, {}, '2027-01-01'), st(0, { done: { d: '2026-06-01', v: 1000 } })], ['ok', 'slow', 'done', 'late', 'done', 'closed']);
  let x = Goals.info(goal(), bal({ a: 0 }), T); assert.deepStrictEqual([x.state, x.when], ['slow', null]);
  x = Goals.info(goal(), bal({ a: 100 }), '2026-01-10'); assert.deepStrictEqual([x.rate, x.when, x.state], [null, null, 'ok']); // cedo de mais
  assert.strictEqual(Goals.info(goal(), bal({}), T).miss, true);
  assert.strictEqual(Goals.info(goal({ done: { d: '2026-06-01', v: 1000 } }), bal({ a: 5 }), T).saved, 1000);
});

test('validação, ordem, contas partilhadas e contas apagadas ou juntas', () => {
  const ok = { n: 'Carro', v: 5000, from: '2026-01-01', to: '2027-01-01', acc: ['a', 'b'], s0: 10 }, st = {};
  assert.strictEqual(Goals.check(ok), null); for (const o of [{ n: ' ' }, { v: 0 }, { v: NaN }, { to: '2026-01-01' }, { to: '2026-02-31' }, { from: '' }]) assert.ok(Goals.check({ ...ok, ...o }), JSON.stringify(o));
  const c = Goals.set(st, ok), f = Goals.set(st, { ...ok, n: 'Férias', to: '2026-06-01', acc: ['b'] }), m = Goals.set(st, { ...ok, n: 'Mota', acc: [] });
  assert.deepStrictEqual(Goals.all(st, bal({}), T).map(x => x.g.n), ['Férias', 'Carro', 'Mota']); assert.deepStrictEqual(Goals.shared(st, ['b'], f.id).map(g => g.n), ['Carro']);
  Goals.addTo(m, '2026-03-01', 5); Goals.addTo(m, '2026-02-01', 7); assert.deepStrictEqual(Goals.set(st, { ...ok, n: 'Mota 2', acc: [] }, m.id).add.map(a => a.v), [7, 5]);
  Goals.dropAcc(st, 'b'); assert.deepStrictEqual([Goals.find(st, c.id).acc, Goals.find(st, f.id).acc], [['a'], ['b']]); Goals.dropAcc(st, 'b', 'a'); assert.deepStrictEqual(Goals.find(st, f.id).acc, ['a']);
  Goals.remove(st, c.id); assert.strictEqual(st.goals.length, 2); Goals.dropAcc({}, 'x');
});

test('ferramentas MCP: criar, ver, registar, concluir e apagar', async () => {
  await srv.init(); const server = http.createServer(srv.handle); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`; let cookie = '';
  const req = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { cookie, 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: JSON.stringify(b) }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; assert.strictEqual(r.status, 200); return r.json(); };
  try {
    await req('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' }); const { token } = await req('POST', 'api/mcp/tokens', { name: 'x' });
    await req('PUT', 'api/settings', { accounts: [{ id: 'a_1', name: 'Poupança', kind: 'cash', open: 300 }, { id: 'a_2', name: 'Casa', kind: 'asset' }], cats: [{ name: 'Outros', kind: 'other', sys: true, subs: ['Sem categoria'] }] });
    const tool = async (name, args = {}) => { const r = await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json(); const t = r.result.content[0].text; return r.result.isError ? { error: t } : JSON.parse(t); };
    const hoje = new Date().toISOString().slice(0, 10), ate = (+hoje.slice(0, 4) + 2) + '-01-01', g = await tool('gerir_objetivos', { acao: 'criar', nome: 'Carro', valor: 1000, ate, contas: ['poupança'] }); assert.ok(g.ok, g.error);
    await tool('adicionar_movimentos', { conta: 'Poupança', movimentos: [{ data: hoje, descricao: 'Reforço', valor: 200 }] });
    let o = (await tool('objetivos')).objetivos[0]; assert.deepStrictEqual([o.junto, o.falta, o.devia_ter_hoje, o.estado, o.contas], [500, 500, 300, 'ok', ['Poupança']]);
    assert.match((await tool('gerir_objetivos', { acao: 'registar', id: g.objetivo.id, valor: 5 })).error, /saldo das contas/); assert.match((await tool('gerir_objetivos', { acao: 'criar', nome: 'X', valor: 5, ate, contas: ['Casa'] })).error, /não é uma conta/);
    assert.strictEqual((await tool('gerir_objetivos', { acao: 'mudar', id: g.objetivo.id, valor: 400 })).objetivo.estado, 'atingido');
    const m = await tool('gerir_objetivos', { acao: 'criar', nome: 'Férias', valor: 800, ate }); assert.strictEqual((await tool('gerir_objetivos', { acao: 'registar', id: m.objetivo.id, valor: 80 })).objetivo.junto, 80);
    assert.strictEqual((await tool('gerir_objetivos', { acao: 'concluir', id: g.objetivo.id })).objetivo.estado, 'concluido'); assert.ok((await tool('gerir_objetivos', { acao: 'apagar', id: m.objetivo.id })).ok);
    o = await tool('objetivos'); assert.deepStrictEqual(o.objetivos.map(x => [x.nome, x.junto]), [['Carro', 500]]);
  } finally { server.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
