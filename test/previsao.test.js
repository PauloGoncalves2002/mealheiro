'use strict';
// Previsão do saldo: ordenado no último dia útil, o que se repete, gastos habituais, subscrições, extratos atrasados, avisos e MCP.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-prev-'));
process.env.DATA_DIR = dir;
delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.MCP;
const V = require('../public/prev.js');
const srv = require('../server/server.js');

const T = '2026-06-15', none = () => null; let seq = 0;
const mov = (date, amount, desc, o) => ({ id: 'm' + ++seq, acc: 'a', account: 'Banco', src: 'csv', date, amount, desc, kind: amount > 0 ? 'income' : 'expense', category: amount > 0 ? 'Salário' : 'Casa', sub: '', ...o });
const run = (st, movs, bal, o = {}) => V.all(st, [{ id: 'a', name: 'Banco', bal }], movs, none, o.today || T, o.months || 0);
const M = ['01', '02', '03', '04', '05', '06'];
const rent = () => M.map(m => mov(`2026-${m}-08`, -500, 'TRF SEPA Senhorio'));
const PAY = ['2026-01-30', '2026-02-27', '2026-03-31', '2026-04-30', '2026-05-29'].map(d => [d, 1200]);
const pay = (L = PAY) => L.map(([d, v]) => mov(d, v, 'Trf crédito empresa'));

test('ordenado no último dia útil, renda já paga e gastos habituais pelos dias que faltam', () => {
  const daily = M.slice(0, 5).flatMap(m => [3, 11, 19, 26].map((d, i) => mov(`2026-${m}-${String(d).padStart(2, '0')}`, -(70 + i * 4), 'Loja ' + 'ABCD'[i] + m)));
  const a = run({}, [...rent(), ...pay(), ...daily, mov('2026-06-14', -20, 'Café')], 300).accs[0];
  assert.deepStrictEqual(a.ev.map(e => [e.date, e.amount, e.pay]), [['2026-06-30', 1200, true]]);
  assert.strictEqual(a.rate, 304); assert.strictEqual(a.use, 150); assert.strictEqual(a.end, 1350); assert.strictEqual(a.short, null);
  assert.strictEqual(a.line.find(p => p.d === T).v, 300); assert.strictEqual(a.line.find(p => p.d === '2026-06-07').v, 820); // antes da renda
  const n = run({}, [...rent(), ...pay()], 300, { months: 1 }).accs[0]; assert.deepStrictEqual(n.ev.map(e => [e.date, e.amount]), [['2026-06-30', 1200], ['2026-07-08', -500], ['2026-07-31', 1200]]);
});

test('o subsídio não passa para o mês seguinte e um ordenado mais baixo não parte a série', () => {
  const L = [...PAY.slice(0, 3), ['2026-04-30', 850], ['2026-05-29', 1200]], a = run({}, pay([...L, ['2026-06-12', 2400]]), 100).accs[0];
  assert.deepStrictEqual(a.ev.map(e => e.amount), [1200]);
});

test('compras numa loja não se repetem; duas vezes só não chega, a não ser no ordenado', () => {
  const shop = ['04-20', '05-02', '05-20', '05-29', '06-10'].map((d, i) => mov('2026-' + d, -30 - i * 3, 'Supermercado'));
  assert.strictEqual(run({}, shop, 100).accs[0].ev.length, 0);
  const coffee = [3, 4, 5].flatMap(m => [2, 9, 16, 23].map(d => mov(`2026-0${m}-${String(d).padStart(2, '0')}`, -10, 'Cantina'))); assert.strictEqual(run({}, coffee, 100).accs[0].ev.length, 0);
  assert.strictEqual(run({}, [mov('2026-04-20', -30, 'Ginásio'), mov('2026-05-20', -30, 'Ginásio')], 100).accs[0].ev.length, 0);
  assert.strictEqual(run({}, pay(PAY.slice(3)), 100).accs[0].ev.length, 1);
});

test('atrasado até uma semana ainda se espera; depois passa ao mês seguinte', () => {
  const gym = d => [2, 3, 4, 5].map(m => mov(`2026-0${m}-${d}`, -30, 'Ginásio')).concat(mov('2026-06-14', -3, 'Café'));
  const a = run({}, gym('12'), 100).accs[0].ev[0]; assert.deepStrictEqual([a.date, a.late, a.was], ['2026-06-16', true, '2026-06-12']);
  assert.deepStrictEqual(run({}, gym('05'), 100, { months: 1 }).accs[0].ev.map(e => e.date), ['2026-07-05']);
});

test('conta curta: dia, quanto falta, mínimo escolhido, desligar o aviso e tirar um pagamento', () => {
  const L = [2, 3, 4, 5].map(m => mov(`2026-0${m}-20`, -300, 'Prestação')), st = {}, a = run(st, L, 250);
  assert.deepStrictEqual(a.accs[0].short, { d: '2026-06-20', v: -50, need: 50, at: '2026-06-20', already: false }); assert.strictEqual(a.warn.length, 1);
  V.setOff(st, 'a', true); assert.strictEqual(run(st, L, 250).warn.length, 0); V.setOff(st, 'a', false);
  assert.strictEqual(run(st, L, 350).warn.length, 0); V.setMin(st, 'a', 100); assert.strictEqual(run(st, L, 350).warn[0].short.need, 50); assert.strictEqual(run(st, L, 90).warn[0].short.already, true); V.setMin(st, 'a', 0);
  V.setSkip(st, a.accs[0].ev[0].id, true); const b = run(st, L, 250); assert.deepStrictEqual([b.warn.length, b.accs[0].skipped.length, b.end], [0, 1, 250]);
});

test('extrato atrasado começa no último movimento; muito velho não se prevê; data futura conta uma vez', () => {
  const day = [1, 2, 3, 4, 5].flatMap(m => [2, 6, 10, 14, 18, 22, 26].map(d => mov(`2026-0${m}-${String(d).padStart(2, '0')}`, -10, `Loja ${m}${d}x`)));
  const a = run({}, day, 100).accs[0]; assert.deepStrictEqual([a.stale, a.known, a.dead], [true, '2026-05-26', false]); assert.strictEqual(a.use, Math.round(70 / 30.4 * 35 * 100) / 100);
  const old = run({}, day, 100, { today: '2026-09-15' }).accs[0]; assert.deepStrictEqual([old.dead, old.end, old.short], [true, 100, null]);
  const f = run({}, [mov('2026-06-14', -5, 'Café'), mov('2026-06-25', -40, 'Prenda', { src: 'manual' })], 60).accs[0]; assert.deepStrictEqual([f.now, f.end, f.ev[0].type], [100, 60, 'mov']);
});

test('subscrições: anual no dia certo, sem contar duas vezes; terminadas ficam de fora', () => {
  const st = { subTag: 't', subs: { on: true, fix: {}, ignored: [] }, tagGroups: [{ id: 'g', name: 'Subscrição', tags: [{ id: 't', name: 'Subscrição' }] }], tags: {}, tagDefs: {}, cats: [] };
  const L = [mov('2025-06-22', -90, 'Seguro Lar'), ...[3, 4, 5].map(m => mov(`2026-0${m}-25`, -8, 'Musica Lda'))]; for (const t of L) st.tags[t.id] = { hand: { g: ['t'] } };
  const ev = () => run(st, L, 500).accs[0].ev.map(e => [e.date, e.amount, e.type]);
  assert.deepStrictEqual(ev(), [['2026-06-22', -90, 'sub'], ['2026-06-25', -8, 'sub']]);
  st.subs.fix['musica@8'] = { ended: '2026-06-01' }; assert.deepStrictEqual(ev().length, 1);
});

test('dinheiro que só muda de conta não conta no que entra e sai', () => {
  const L = [3, 4, 5].flatMap(m => [mov(`2026-0${m}-20`, -150, 'Reforço', { kind: 'transfer' }), mov(`2026-0${m}-20`, 150, 'Reforço', { kind: 'transfer', acc: 'b' })]);
  const r = V.all({}, [{ id: 'a', name: 'A', bal: 500 }, { id: 'b', name: 'B', bal: 0 }], L, none, T, 0); assert.deepStrictEqual([r.in, r.out, r.end, r.accs[0].end, r.accs[1].end], [0, 0, 500, 350, 150]);
});

test('MCP: previsao_saldo com as contas de dinheiro', async () => {
  await srv.init(); const server = http.createServer(srv.handle); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`; let cookie = '';
  const req = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { cookie, 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: JSON.stringify(b) }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; assert.strictEqual(r.status, 200); return r.json(); };
  try {
    await req('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' }); const { token } = await req('POST', 'api/mcp/tokens', { name: 'x' });
    await req('PUT', 'api/settings', { accounts: [{ id: 'a_1', name: 'Banco', kind: 'cash', open: 100 }, { id: 'a_2', name: 'Corretora', kind: 'invest', open: 50 }], cats: [{ name: 'Casa', kind: 'expense', subs: [] }, { name: 'Outros', kind: 'other', sys: true, subs: ['Sem categoria'] }], prev: { min: { a_1: 150 }, off: [], skip: [] } });
    const r = await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'previsao_saldo', arguments: { proximo_mes: true } } }) })).json();
    assert.ok(!r.result.isError, r.result.content[0].text); const o = JSON.parse(r.result.content[0].text);
    assert.deepStrictEqual([o.saldo_agora, o.saldo_previsto, o.contas.length, o.contas[0].fica_curta.falta], [100, 100, 1, 50]);
  } finally { server.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
