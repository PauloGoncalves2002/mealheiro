'use strict';
// Tipos de aviso descritos em server/avisos-tipos.js: quando avisam, os textos nas duas línguas, as opções e calar uma coisa só.
const test = require('node:test');
const assert = require('node:assert');
const Alerts = require('../server/alerts.js');
const T = require('../server/avisos-tipos.js');
const I = require('../server/i18n.js');
const Tags = require('../public/tags.js');
const Subs = require('../public/subs.js');

const base = (o = {}) => ({ st: { accounts: [{ id: 'a1', name: 'Conta' }] }, movs: [], today: '2026-12-15', now: Date.parse('2026-12-15T12:00:00Z'), base: 'EUR', parts: t => t.parts || null, values: () => [], P: { positions: [] }, ...o });
const go = (k, c, s, o = {}) => T[k].run(c, s, { ...T[k].def, ...o }), said = (k, r, hide) => r.events.map(e => T[k].say(e, hide, (v, d = 2) => v.toFixed(d) + ' EUR').title);
const mov = (id, amount, x = {}) => ({ id, amount, date: '2026-12-10', kind: amount < 0 ? 'expense' : 'income', category: 'Outros', sub: '', desc: 'LOJA ' + id, acc: 'a1', ...x });

test('cada tipo está completo, com exemplo e com tradução', () => {
  const en = (s, w) => { assert.ok(s, w); assert.notStrictEqual(I.msg('en', s), s, `Falta traduzir em «server» de server/lang/en.json: ${s}`); }, m = v => v + ' €';
  for (const [k, t] of Object.entries(T)) {
    en(t.title, k); en(t.text, k); assert.ok(['contas', 'subs', 'pat', 'inv', 'sis'].includes(t.sec), k); assert.ok(['contas', 'orcamentos', 'investimentos', 'sistema'].includes(t.group), k); assert.match(t.p, /^\//);
    for (const o of t.opts || []) { en(o.text, k); assert.ok(o.k in t.def, `${k}: falta o valor de origem de ${o.k}`); for (const v of o.vals || []) en(v[1], k); }
    for (const h of [false, true]) { const x = t.say(t.sample, h, m); en(x.title, k); en(x.body, k); if (h) assert.doesNotMatch(x.title + x.body, /€/, k); }
  }
});
test('movimentos grandes e ordenado: só os novos, recentes, e fora as transferências', () => {
  const c = base({ movs: [mov('1', -800)] }); let r = go('grande', c, null); assert.deepStrictEqual(r.events, []);
  c.movs.push(mov('2', -500), mov('3', -499), mov('4', 900, { kind: 'transfer' }), mov('5', -900, { date: '2026-09-01' }), mov('6', 700)); const s = r.state; r = go('grande', c, s); assert.deepStrictEqual(said('grande', r), ['Saída grande: LOJA 2', 'Entrada grande: LOJA 6']);
  assert.deepStrictEqual(go('grande', c, r.state).events, []); assert.deepStrictEqual(go('grande', c, s, { min: 100 }).events, [], 'mudar o valor parte do que já há');
  const w = base(); r = go('ordenado', w, null); w.movs.push(mov('1', 1500, { category: 'Salário' }), mov('2', 20)); r = go('ordenado', w, r.state); assert.strictEqual(r.events.length, 1); assert.strictEqual(r.events[0].v, 1500);
});
test('subscrições: pagamento a chegar e subida de preço, uma vez cada', () => {
  const st = Subs.ensure(Tags.ensure({ rules: [], cats: [], accounts: [{ id: 'a1', name: 'Conta' }] })), pay = (d, v) => { Tags.setHand(st, d, 'g-sub', ['t-sub']); return mov(d, -v, { date: d, desc: 'STREAMING' }); }; st.subTag = 't-sub'; st.subs.on = true;
  const L = [pay('2026-09-18', 10), pay('2026-10-18', 10), pay('2026-11-18', 10)], c = base({ st, movs: L, today: '2026-12-10' });
  let r = go('sub_chega', c, null); c.today = '2026-12-16'; r = go('sub_chega', c, r.state); assert.deepStrictEqual(said('sub_chega', r), ['Streaming: pagamento daqui a 2 dias']); c.today = '2026-12-17'; assert.deepStrictEqual(go('sub_chega', c, r.state).events, []);
  let p = go('sub_sobe', c, null); c.movs = [...L, pay('2026-12-18', 12)]; c.today = '2026-12-19'; p = go('sub_sobe', c, p.state); assert.deepStrictEqual(said('sub_sobe', p), ['Streaming: subiu de preço']); assert.deepStrictEqual(go('sub_sobe', c, p.state).events, []); assert.deepStrictEqual(go('sub_sobe', c, {}, { pct: 25 }).events, []);
});
test('objetivos, marcos e margem: avisam ao mudar de estado', () => {
  let v = 100; const st = { goals: [{ id: 'g1', n: 'Férias', v: 1000, from: '2026-01-01', to: '2027-01-01', acc: ['a1'], add: [], s0: 0 }] }, c = base({ st, values: () => [{ id: 'a1', nome: 'Conta', tipo: 'cash', valor: v, margem: 0 }] });
  let r = go('objetivo', c, null); assert.deepStrictEqual(r.events, []); v = 950; r = go('objetivo', c, r.state); assert.deepStrictEqual(r.events, []); v = 100; r = go('objetivo', c, r.state); assert.deepStrictEqual(r.events, [], 'já estava atrasado neste mês'); v = 1000; r = go('objetivo', c, r.state); assert.deepStrictEqual(said('objetivo', r), ['Objetivo atingido: Férias']);
  v = 9000; let m = go('marco', c, null); v = 10500; m = go('marco', c, m.state); assert.deepStrictEqual(said('marco', m), ['Marco atingido: Clube dos cinco dígitos']); v = 9000; m = go('marco', c, m.state); v = 10500; assert.deepStrictEqual(go('marco', c, m.state).events, []);
  let k = 500; const d = base({ values: () => [{ id: 'x', nome: 'Corretora', tipo: 'invest', valor: 1, margem: -k }] }); let q = go('margem', d, null); k = 1100; q = go('margem', d, q.state); assert.strictEqual(q.events.length, 1); k = 980; q = go('margem', d, q.state); k = 1010; q = go('margem', d, q.state); assert.deepStrictEqual(q.events, []); k = 900; q = go('margem', d, q.state); k = 1200; assert.strictEqual(go('margem', d, q.state).events.length, 1);
});
test('investimentos e bancos: variação do dia, datas do calendário e ligação parada', () => {
  const q = (a, b, d = '2026-12-15') => ({ ACME: { currency: 'USD', prices: [['2026-12-14', a], [d, b]] } }), c = base({ P: { positions: [{ open: true, symbol: 'ACME', name: 'Acme', cls: 'stock' }] }, st: { watchlist: [{ sym: 'XPTO' }] }, quotes: q(100, 101) });
  assert.deepStrictEqual(T.variacao.symbols(c, { watch: true }), ['ACME', 'XPTO']); let r = go('variacao', c, null); c.quotes = q(100, 93); r = go('variacao', c, r.state); assert.deepStrictEqual(said('variacao', r), ['Acme: desceu 7% num dia']); c.quotes = q(100, 92); r = go('variacao', c, r.state); assert.deepStrictEqual(r.events, []);
  c.quotes = q(100, 107); assert.strictEqual(go('variacao', c, r.state).events.length, 1); c.quotes = { ACME: { error: 'x' } }; assert.deepStrictEqual(go('variacao', c, r.state), { state: r.state, events: [] });
  const e = (type, date, held = true) => ({ type, date, held, sym: 'ACME', name: 'Acme', total: 5 }); c.cal = [e('pay', '2026-12-17'), e('ex', '2026-12-16'), e('res', '2026-12-16'), e('res', '2026-12-16', false), e('pay', '2026-12-30')];
  r = go('dividendo', c, {}); assert.deepStrictEqual(said('dividendo', r), ['Dividendo de Acme: daqui a 2 dias']); assert.deepStrictEqual(go('dividendo', c, r.state).events, []); assert.deepStrictEqual(said('resultados', go('resultados', c, {})), ['Resultados de Acme: amanhã']);
  const link = d => [{ id: 'l1', status: 'ok', aspsp: { name: 'Banco' }, createdAt: '2026-01-01', accounts: [{ on: true, accId: 'a1', lastSync: d }, { on: false, accId: null, lastSync: null }] }]; c.links = link('2026-12-15T08:00:00Z'); r = go('sinc', c, null); c.links = link('2026-12-13T08:00:00Z'); assert.deepStrictEqual(said('sinc', go('sinc', c, r.state)), ['Banco: não sincroniza há 2 dias']);
});
test('central: opções validadas, desligar esquece o ponto de partida, calar uma coisa só e avisos de fora', async () => {
  const files = {}, u = { id: 'u1', username: 'ana' }, S = { settings: { cats: [{ name: 'Outros', kind: 'expense', subs: [] }], rules: [], accounts: [{ id: 'a1', name: 'Conta', kind: 'cash' }] }, batches: [{ id: 'b', rows: [] }] }, links = [{ id: 'l1', status: 'ok', aspsp: { name: 'Banco' }, accounts: [{ on: true, accId: 'a1', lastSync: '2026-12-15T10:00:00Z' }] }]; let t = Date.parse('2026-12-15T12:00:00Z'), cal = 0;
  const A = Alerts.create({ readJson: async (f, d) => files[f] ? JSON.parse(files[f]) : d, writeJson: async (f, d) => { files[f] = JSON.stringify(d); }, userDir: id => '/' + id, now: () => t, prices: () => false, loadState: async () => S, watch: async () => ({ items: {} }), links: async () => links, calendar: async () => { cal++; return { items: {}, busy: false }; } });
  let s = await A.setConfig(u, { kinds: { grande: { on: true, min: 200, dir: 'nada' }, sinc: { days: 1.5 } } }); assert.strictEqual(s.cfg.kinds.grande.min, 200); assert.strictEqual(s.cfg.kinds.grande.dir, 'all'); assert.strictEqual(s.cfg.kinds.sinc.days, 2); s = await A.setConfig(u, { kinds: { grande: { min: -5 } } }); assert.strictEqual(s.cfg.kinds.grande.min, 200); assert.ok(s.tipos.some(x => x.k === 'grande' && x.opts.length === 2));
  const spend = v => S.batches[0].rows.push({ id: 'r' + S.batches[0].rows.length, src: 'ca', acc: 'a1', date: '2026-12-14', desc: 'LOJA', amount: -v });
  await A.setConfig(u, { kinds: { rever: { on: false }, curta: { on: false } } }); await A.check(u); spend(300); s = await A.check(u); assert.deepStrictEqual(s.log.map(e => e.kind), ['grande']); assert.strictEqual(s.log[0].can, false); assert.strictEqual(s.log[0].p, '/movimentos/lista');
  await A.setConfig(u, { kinds: { grande: { on: false } } }); spend(400); await A.check(u); await A.setConfig(u, { kinds: { grande: { on: true } } }); assert.strictEqual((await A.check(u)).log.length, 1);
  await A.setConfig(u, { kinds: { resultados: { on: true } } }); await A.check(u); await A.check(u); assert.strictEqual(cal, 1, 'o calendário só se pede uma vez por dia');
  t += 3 * 864e5; s = await A.check(u); assert.strictEqual(s.log[0].kind, 'sinc'); s = await A.mute(u, { id: s.log[0].id }); assert.deepStrictEqual(s.cfg.mute, [{ kind: 'sinc', ref: 'l1', name: 'Banco' }]); assert.strictEqual(s.log[0].seen, true);
  links[0].accounts[0].lastSync = new Date(t).toISOString(); await A.check(u); t += 3 * 864e5; const n = s.log.length; assert.strictEqual((await A.check(u)).log.length, n); s = await A.setConfig(u, { mute: [] }); assert.strictEqual(s.cfg.mute.length, 1); s = await A.mute(u, { kind: 'sinc', ref: 'l1', off: true }); assert.deepStrictEqual(s.cfg.mute, []);
  await A.push(u, 'dispositivo', { ref: 'd1', name: 'Pixel' }); s = await A.status(u); assert.strictEqual(s.log[0].title, 'Novo dispositivo na tua conta: Pixel'); assert.strictEqual((await A.forPhone(u, S.settings))[0].urgente, true);
});
