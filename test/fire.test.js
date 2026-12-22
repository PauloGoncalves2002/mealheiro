'use strict';
// Calculadora FIRE: as contas partilhadas (public/fire.js) e a ferramenta MCP.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Fire = require('../public/fire.js');

const T = '2026-12-22', near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const P = (v, o = {}) => Fire.params({ v, ...o }, null, T);

test('versão simples: 25 vezes os gastos, e o tempo bate certo com a fórmula dos juros compostos', () => {
  const p = P({ inv: 50000, monthly: 1000, spend: 1500 }), r = Fire.run(p);
  assert.strictEqual(r.target, 1500 * 12 * 25);
  const g = Math.pow(1.07 / 1.02, 1 / 12) - 1, n = Math.log((450000 * g + 1000) / (50000 * g + 1000)) / Math.log(1 + g);
  assert.strictEqual(r.k, Math.ceil(n)); near(r.progress, 50000 / 450000, 1e-9);
  assert.ok(r.whatIf.every(w => w.k < r.k)); assert.ok(r.whatIf[2].k < Math.min(r.whatIf[0].k, r.whatIf[1].k));
  // os campos da avançada não mexem na simples
  assert.strictEqual(Fire.run(P({ inv: 50000, monthly: 1000, spend: 1500, swr: 3, tax: 50 })).target, 450000);
});

test('já chega, nunca chega e dados em falta', () => {
  assert.strictEqual(Fire.run(P({ inv: 450000, monthly: 0, spend: 1500 })).k, 0);
  const r = Fire.run(P({ inv: 0, monthly: 0, spend: 1500 }, { born: 1990 })); assert.strictEqual(r.k, null); assert.ok(r.monthly67 > 0);
  const f = P({ inv: 100 }); assert.deepStrictEqual(f.missing, ['monthly', 'spend']); assert.strictEqual(Fire.run(f), null);
  // valores estragados nas definições são ignorados
  assert.deepStrictEqual(P({ inv: 'x', monthly: -5, spend: 0 }).missing, ['inv', 'monthly', 'spend']);
});

test('avançada: imposto só sobre o ganho, pensão e outros rendimentos', () => {
  const base = { ...Fire.DEFAULTS, spend: 1000, age: 60 };
  assert.strictEqual(Fire.target({ ...base }, 60, 0), 300000);
  near(Fire.target({ ...base }, 60, 0.5), 300000 / (1 - 0.28 * 0.5));
  assert.strictEqual(Fire.target({ ...base, other: 400 }, 60, 0), 180000);
  // pensão de 600 aos 67: depois faltam 400 por mês; até lá, 7 anos de 600 por mês
  near(Fire.target({ ...base, pension: 600 }, 60, 0), 400 * 12 * 25 + 7 * 600 * 12);
  near(Fire.target({ ...base, pension: 600 }, 70, 0), 400 * 12 * 25);
  // muito longe da pensão nunca pede mais do que sem ela
  assert.strictEqual(Fire.target({ ...base, pension: 600 }, 30, 0), 300000);
});

test('avançada: idade desejada, Coast FIRE e simulações repetíveis', () => {
  const p = P({ inv: 30000, monthly: 800, spend: 1500, goal: 50 }, { adv: true, born: 1995 }), r = Fire.run(p);
  assert.strictEqual(p.age, 31);
  const k = Fire.accumulate({ ...p, monthly: r.goalMonthly }).k; assert.ok(k <= 19 * 12);
  assert.ok(Fire.accumulate({ ...p, monthly: r.goalMonthly - 5 }).k > 19 * 12);
  // com o capital do Coast FIRE e sem pôr mais nada, chega aos 67
  const co = Fire.coast(p), c = Fire.accumulate({ ...p, inv: co, basis: co, monthly: 0 }).k; assert.ok(Math.abs(c - 36 * 12) <= 12, String(c));
  assert.strictEqual(r.success, Fire.run(p).success); assert.ok(r.success > 0 && r.success < 1);
  // gastar menos do capital dá mais segurança
  assert.ok(Fire.run(P({ inv: 30000, monthly: 800, spend: 1500, swr: 3 }, { adv: true, born: 1995 })).success > r.success);
  assert.ok(r.scenarios[0].k > r.scenarios[1].k && r.scenarios[1].k > r.scenarios[2].k);
});

test('médias da conta: só meses completos, sem dividendos nem transferências', () => {
  const m = [];
  for (const k of ['2026-09', '2026-10', '2026-11']) m.push({ date: k + '-01', amount: 2000, kind: 'income', category: 'Salário', sub: 'Ordenado' }, { date: k + '-28', amount: -900, kind: 'expense', category: 'Casa', sub: '' });
  m.push({ date: '2026-12-10', amount: -5000, kind: 'expense', category: 'Casa', sub: '' }, { date: '2026-10-05', amount: 60, kind: 'income', category: 'Investimentos', sub: 'Dividendos' }, { date: '2026-10-05', amount: -500, kind: 'transfer', category: 'Transferências', sub: 'Internas' },
    { date: '2026-11-05', amount: -90, kind: 'expense', category: 'Lazer', sub: '', parts: [{ category: 'Lazer', sub: '', amount: -30 }, { category: 'Transferências', sub: 'De terceiros', amount: -60 }] });
  const a = Fire.averages(m, T); assert.deepStrictEqual([a.n, a.from, a.to], [3, '2026-09', '2026-11']); assert.strictEqual(a.inc, 2000); near(a.exp, 910, 1e-9);
  // extratos parados em outubro: os meses sem dados não baixam a média
  assert.strictEqual(Fire.averages(m.filter(t => t.date < '2026-11'), T).to, '2026-10');
  assert.strictEqual(Fire.averages([], T), null);
  // os dados da conta preenchem; o que se escreve ganha
  const auto = { inv: 10000, basis: 8000, liq: 3000, avg: a };
  assert.deepStrictEqual([Fire.params({}, auto, T).inv, Fire.params({ liq: true }, auto, T).inv, Fire.params({ v: { inv: 5 } }, auto, T).inv], [10000, 13000, 5]);
  assert.strictEqual(Fire.params({ adv: true, v: { inv: 20000 } }, auto, T).basis, 16000);
});

test('lucro anualizado: a TIR da carteira com pelo menos um ano; o que se escreve ganha', () => {
  const f = (ret, v = {}, o = {}) => Fire.params({ v: { inv: 1000, monthly: 100, spend: 1000, ...v }, ...o }, { ret }, T);
  let p = f({ rate: 0.0812, since: '2023-05-01' }); assert.deepStrictEqual([p.ret, p.retFrom], [8.1, 'data']);
  assert.deepStrictEqual([f({ rate: 0.4, since: '2026-06-01' }).ret, f({ rate: 0.4, since: '2026-06-01' }).retFrom], [7, 'short']);
  assert.deepStrictEqual([f({ rate: 0.9, since: '2020-01-01' }).retFrom, f({ rate: null }).retFrom], ['odd', 'none']);
  p = f({ rate: 0.0812, since: '2023-05-01' }, { ret: 5 }); assert.deepStrictEqual([p.ret, p.retFrom, p.retAfter], [5, 'user', 5]);
  // a TIR já traz os custos dos fundos; depois de parar não se conta com mais do que o habitual
  p = f({ rate: 0.2, since: '2023-05-01' }, {}, { adv: true }); assert.deepStrictEqual([p.fee, p.retAfter], [0, 6]);
  const r = Fire.run(f({ rate: 0.2, since: '2023-05-01' })); assert.ok(r.usual > r.k);
  assert.strictEqual(Fire.run(f({ rate: 0.08, since: '2023-05-01' })).usual, undefined);
});

test('tipos de FIRE', () => {
  const v = { inv: 30000, monthly: 800, spend: 1500 }, run = (type, o = {}, x = {}) => Fire.run(P({ ...v, ...x }, { born: 1995, type, ...o })), by = Object.fromEntries(run('fire').types.map(t => [t.type, t]));
  assert.strictEqual(by.lean.target, 450000 * 0.7); assert.strictEqual(by.fat.target, 450000 * 1.5);
  assert.ok(by.coast.k < by.barista.k && by.barista.k < by.fire.k && by.lean.k < by.fire.k && by.fire.k < by.fat.k);
  // escolher um tipo dá o mesmo que a linha dele
  for (const t of Object.keys(Fire.TYPES)) { const r = run(t); assert.deepStrictEqual([r.k, r.target], [by[t].k, by[t].target]); }
  // Coast: aos 67 há pelo menos o capital do FIRE clássico, sem se investir mais nada, e só aí começa a descer
  const c = run('coast'), i67 = (67 - 31) * 12, at = c.after.pts.find(x => x.k === i67); near(at.v, 450000, 1500); assert.strictEqual(c.net, 18000);
  // Barista: ao fim do trabalho a tempo parcial ainda há o suficiente para o resto
  const b = run('barista'), b67 = b.after.pts.find(x => x.k === i67); assert.ok(b67.v >= 449000, String(b67.v)); assert.strictEqual(b.p.part, 750); assert.ok(b.target >= 750 * 12 * 25);
  assert.strictEqual(run('barista', {}, { part: 0 }).target, 450000);
  // sem idade não há Coast, e um tipo desconhecido é o clássico
  assert.ok(!Fire.run(P(v)).types.some(t => t.type === 'coast')); assert.strictEqual(Fire.run(P(v, { type: 'coast' })).p.type, 'fire'); assert.strictEqual(P(v, { type: 'toString' }).type, 'fire');
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-fire-')); let base, server;
test.before(async () => {
  Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off' }); delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.MCP;
  const srv = require('../server/server.js'); await srv.init(); server = http.createServer(srv.handle); await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}/`;
});
test.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('ferramenta MCP calculadora_fire: dados da conta, simulação e o que ficou guardado', async () => {
  let cookie = '', N = 0;
  const a = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; assert.strictEqual(r.status, 200); return r.json(); };
  await a('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' });
  const st = { cats: [{ name: 'Outros', kind: 'other', subs: [] }], accounts: [{ id: 'a_i', name: 'Corretora', kind: 'invest' }], assets: [{ id: 's_e', cls: 'security', name: 'ETF', ccy: 'EUR', price: 150, priceDate: '2026-01-01' }], trades: [{ id: 't', acc: 'a_i', asset: 's_e', date: '2025-01-02', qty: 100, price: 100 }] };
  await a('PUT', 'api/settings', st);
  const tok = (await a('POST', 'api/mcp/tokens', { name: 'x' })).token;
  const call = async (args = {}) => { const x = await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: ++N, method: 'tools/call', params: { name: 'calculadora_fire', arguments: args } }) });
    const r = (await x.json()).result; return r.isError ? { error: r.content[0].text } : JSON.parse(r.content[0].text); };
  assert.match((await call()).error, /investe_por_mes, gasta_por_mes/);
  const r = await call({ investe_por_mes: 500, gasta_por_mes: 1000 });
  assert.strictEqual(r.versao, 'simples'); assert.strictEqual(r.dados.investido, 15000); assert.strictEqual(r.capital_preciso, 300000); assert.match(r.pode_parar_em, /^\d{4}-\d{2}$/);
  const v = await call({ investe_por_mes: 500, gasta_por_mes: 1000, ano_nascimento: 1990, taxa_levantamento: 3.5 });
  assert.strictEqual(v.versao, 'avançada'); assert.ok(v.probabilidade_de_o_dinheiro_durar_pct > 0); assert.ok(v.capital_preciso > 300000);
  // a carteira do teste tem mais de um ano: a rentabilidade é a TIR dela
  const de = Object.fromEntries(r.tipos.map(t => [t.tipo, t])); assert.match(r.dados.rentabilidade_de, /TIR/); assert.ok(r.pressupostos.rentabilidade > 10); assert.match(r.aviso, /otimista/); assert.strictEqual(de.lean.capital_preciso, 210000);
  const bar = await call({ investe_por_mes: 500, gasta_por_mes: 1000, tipo: 'barista', ganho_tempo_parcial_mes: 600, rentabilidade: 6 }); assert.strictEqual(bar.tipo, 'barista'); assert.strictEqual(bar.versao, 'simples'); assert.strictEqual(bar.capital_preciso, 120000);
  assert.match((await call({ tipo: 'x' })).error, /barista/);
  assert.match((await call({ gasta_por_mes: -1 })).error, /gasta_por_mes/);
  // o que está guardado na app vale sem argumentos, e simular não o muda
  await a('PUT', 'api/settings', { ...st, fire: { v: { monthly: 700, spend: 900 } } });
  assert.strictEqual((await call({ gasta_por_mes: 2000 })).dados.investe_por_mes, 700); assert.strictEqual((await call()).dados.gasta_por_mes, 900);
});
