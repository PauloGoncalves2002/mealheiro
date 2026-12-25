'use strict';
// Central de avisos: preços-alvo, orçamentos, bancos, silêncio e pausa, canais (com um ntfy falso), definições e o que chega à app de telemóvel.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Alerts = require('../server/alerts.js');

const DAY = '2026-12-23', at = px => ({ ACME: { currency: 'USD', prices: [['2026-12-22', 200], [DAY, px]], splits: [] } });
const W = [{ sym: 'ACME', name: 'Acme', targets: [{ side: 'buy', px: 100, date: DAY }, { side: 'sell', px: 300, date: DAY }] }];
const run = (px, state, cfg = {}, w = W) => Alerts.compare({ ...Alerts.DEF, on: true, ...cfg }, w, at(px), state, DAY);
const ev = r => r.events.map(e => e.type + ' ' + e.side);

test('entra e sai dos alvos, sem repetir nem andar a saltar', () => {
  let r = run(90, null); assert.deepStrictEqual(ev(r), []);            // a primeira vez é o ponto de partida
  r = run(150, r.state); assert.deepStrictEqual(ev(r), ['leave buy']);
  r = run(100, r.state); assert.deepStrictEqual(ev(r), ['enter buy']);
  r = run(95, r.state); assert.deepStrictEqual(ev(r), []);
  r = run(100.5, r.state); assert.deepStrictEqual(ev(r), []);          // dentro da folga de 1%
  r = run(101.5, r.state); assert.deepStrictEqual(ev(r), ['leave buy']);
  r = run(310, r.state); assert.deepStrictEqual(ev(r), ['enter sell']);
  r = run(298, r.state); assert.deepStrictEqual(ev(r), []);
  r = run(296, r.state); assert.deepStrictEqual(ev(r), ['leave sell']);
});
test('o que se desliga não avisa, e sem preço novo nada muda', () => {
  const s = run(150, null).state;
  assert.deepStrictEqual(ev(run(90, s, { buy: false })), []); assert.deepStrictEqual(ev(run(90, s, { enter: false })), []);
  assert.deepStrictEqual(ev(run(90, s, {}, [{ ...W[0], mute: true }])), []);
  for (const it of [{ error: 'x' }, { ...at(90).ACME, stale: true }]) { const r = Alerts.compare(Alerts.DEF, W, { ACME: it }, s, DAY); assert.deepStrictEqual(r, { state: s, events: [] }); }
  // um alvo novo que já está atingido avisa; um apagado deixa de contar
  const r = run(150, s, {}, [{ sym: 'ACME', targets: [{ side: 'buy', px: 160, date: DAY }] }]); assert.deepStrictEqual(ev(r), ['enter buy']); assert.strictEqual(Object.keys(r.state).length, 1);
  assert.deepStrictEqual(Alerts.texts({ name: 'Acme', side: 'sell', type: 'leave', px: 296, target: 300, ccy: 'USD' }), { title: 'Acme saiu da zona de venda', body: 'Preço 296,00 USD, alvo 300,00 USD' });
});
test('definições: só aceita canais válidos e guarda o que não veio', () => {
  const c = Alerts.clean({ on: true, every: 6, ntfy: { topic: 'abc', on: true } }); assert.strictEqual(c.every, 6); assert.strictEqual(c.ntfy.url, 'https://ntfy.sh');
  assert.strictEqual(Alerts.clean({ gap: 2 }, c).ntfy.topic, 'abc'); assert.strictEqual(Alerts.clean({ every: 5 }, c).every, 6);
  for (const b of [{ ntfy: { on: true } }, { ntfy: { topic: 'a b' } }, { ntfy: { url: 'file:///etc/passwd' } }, { ntfy: { url: 'http://169.254.169.254' } }, { discord: { on: true } }, { discord: { url: 'https://exemplo.pt/api/webhooks/1/a' } }, { discord: { url: 'https://discord.com.mau.pt/api/webhooks/1/a' } }]) assert.throws(() => Alerts.clean(b), Alerts.AlertError, JSON.stringify(b));
});
test('envia para os canais, volta a tentar o que falhou e respeita o intervalo', async () => {
  const files = {}, sent = []; let px = 150, T = Date.parse(DAY + 'T10:00:00Z'), fail = true, asked = 0;
  const A = Alerts.create({ readJson: async (f, d) => files[f] ? JSON.parse(files[f]) : d, writeJson: async (f, d) => { files[f] = JSON.stringify(d); }, userDir: id => '/' + id, now: () => T,
    loadState: async () => ({ settings: { watchlist: W }, batches: [] }), watch: async () => { asked++; return { items: at(px) }; },
    fetchFn: async (url, o) => { if (fail) return { ok: false, status: 500 }; sent.push([url, JSON.parse(o.body), o.headers.authorization]); return { ok: true, status: 200 }; } });
  const u = { id: 'u1', username: 'ana' };
  await A.tick(() => [u]); assert.strictEqual(asked, 0);   // desligado
  await A.setConfig(u, { on: true, ntfy: { on: true, topic: 'segredo', token: 'tk' }, discord: { on: true, url: 'https://discord.com/api/webhooks/1/abc' } });
  await A.tick(() => [u]); assert.strictEqual(asked, 1); assert.strictEqual((await A.status(u)).log.length, 0);
  px = 90; T += 10 * 60e3; await A.tick(() => [u]); assert.strictEqual(asked, 1);   // ainda não passou uma hora
  T += 3600e3; await A.tick(() => [u]);
  let s = await A.status(u); assert.strictEqual(s.log.length, 1); assert.deepStrictEqual(s.log[0].failed, ['ntfy', 'discord']); assert.match(s.error, /erro 500/);
  fail = false; T += 3600e3; await A.tick(() => [u]); s = await A.status(u);
  assert.strictEqual(s.log.length, 1); assert.deepStrictEqual(s.log[0].failed, []); assert.strictEqual(s.error, ''); assert.strictEqual(sent.length, 2);
  assert.deepStrictEqual(sent[0], ['https://ntfy.sh', { topic: 'segredo', title: 'Acme entrou na zona de compra', message: 'Preço 90,00 USD, alvo 100,00 USD', priority: 4 }, 'Bearer tk']);
  assert.match(sent[1][1].content, /Acme entrou/); assert.deepStrictEqual(sent[1][1].allowed_mentions, { parse: [] });
  T += 3600e3; await A.tick(() => [u]); assert.strictEqual(sent.length, 2);
  // telemóvel: enquanto forem recentes e o canal estiver ligado
  assert.strictEqual((await A.forPhone(u))[0].titulo, 'Acme entrou na zona de compra');
  await A.setConfig(u, { phone: false }); assert.deepStrictEqual(await A.forPhone(u), []);
  assert.strictEqual((await A.seen(u)).log[0].seen, true);
});

// central com ficheiros em memória; o relógio e as falhas mudam-se de fora
function central(st, extra = {}) {
  const files = {}, C = { files, sent: [], T: new Date(2026, 11, 15, 12, 0).getTime(), status: 200, st, rows: [], links: [] }, u = { id: 'u1', username: 'ana' }, D = 'https://discord.com/api/webhooks/1/abc';
  C.A = Alerts.create({ readJson: async (f, d) => files[f] ? JSON.parse(files[f]) : d, writeJson: async (f, d) => { files[f] = JSON.stringify(d); }, userDir: id => '/' + id, now: () => C.T, prices: () => false, banks: async () => C.links, url: 'https://casa.exemplo',
    loadState: async () => ({ settings: C.st, batches: [{ id: 'b_1', rows: C.rows }] }), watch: async () => ({ items: {} }), fetchFn: async (url, o) => { const ok = C.status === 200; if (ok) C.sent.push(JSON.parse(o.body)); return { ok, status: C.status }; }, ...extra });
  C.u = u; C.set = b => C.A.setConfig(u, b); C.go = async (h = 0) => { C.T += h * 3600e3; await C.A.check(u); return (await C.A.status(u)).log; };
  C.spend = (v, day = '2026-12-10') => C.rows.push({ id: 'r' + C.rows.length, src: 'ca', acc: 'a1', date: day, desc: 'LOJA', amount: -v }); C.D = D; return C;
}
const ST = () => ({ cats: [{ name: 'Outros', kind: 'expense', subs: [] }], rules: [], accounts: [{ id: 'a1', name: 'Conta', kind: 'cash' }], budgets: { warn: 80, list: [{ id: 'b1', p: 'm', c: '', s: '', v: 200 }] } });

test('orçamentos: um aviso por estado e por período, e nada quando o limite muda', () => {
  const st = ST(), m = v => [{ kind: 'expense', date: '2026-12-10', category: 'Outros', sub: '', amount: -v }], go = (v, s, day = '2026-12-30') => Alerts.budgets(st, m(v), s, day), k = r => r.events.map(e => e.kind);
  let r = go(170, null); assert.deepStrictEqual(k(r), []);                       // à primeira só toma nota
  r = go(170, go(10, null).state); assert.deepStrictEqual(k(r), ['orc_near']);
  r = go(250, r.state); assert.deepStrictEqual(k(r), ['orc_over']); r = go(170, r.state); assert.deepStrictEqual(k(r), []);
  r = go(250, r.state); assert.deepStrictEqual(k(r), []);                        // desceu e voltou a passar: já avisou neste mês
  st.budgets.list[0].v = 240; r = go(250, r.state); assert.deepStrictEqual(k(r), []);
  r = Alerts.budgets(st, m(250).map(t => ({ ...t, date: '2027-01-05' })), r.state, '2027-01-30'); assert.deepStrictEqual(k(r), ['orc_over']);   // mês novo
  st.budgets.list[0].mute = true; assert.deepStrictEqual(k(Alerts.budgets(st, m(250), null, '2026-12-30')), []);
  assert.deepStrictEqual(k(Alerts.budgets({ ...st, budgets: { list: [{ ...st.budgets.list[0], mute: false }] } }, [...m(45), ...m(45)], { b1: { from: '2026-12-01', v: 240, w: 80, rank: 0 } }, '2026-12-08')), ['orc_pace']);
});
test('bancos e movimentos por rever: avisa ao mudar de fase e a partir de quantos', () => {
  const b = (d, s, n = 14) => Alerts.bankEvents([{ aspsp: 'Banco', daysLeft: d, status: d < 0 ? 'expired' : 'ok' }], s, n), t = r => r.events.map(e => Alerts.texts(e).title);
  let r = b(10, null); assert.deepStrictEqual(t(r), []); r = b(2, r.state); assert.deepStrictEqual(t(r), ['A ligação ao Banco expira daqui a 2 dias']); r = b(1, r.state); assert.deepStrictEqual(t(r), []);
  r = b(-1, r.state); assert.deepStrictEqual(t(r), ['A ligação ao Banco expirou']); assert.deepStrictEqual(t(b(10, {}, 7)), []); assert.deepStrictEqual(t(b(7, {}, 7)), ['A ligação ao Banco expira daqui a 7 dias']);
  assert.deepStrictEqual(Alerts.review(5, undefined, 1), { state: 5, events: [] }); assert.strictEqual(Alerts.review(8, 5, 5).state, 5); assert.strictEqual(Alerts.review(10, 5, 5).events[0].add, 5); assert.strictEqual(Alerts.review(2, 5, 1).state, 2);
});
test('horas de silêncio: atravessam a meia-noite e o fim de semana pode ser diferente', () => {
  const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime(), q = { on: true, from: '23:00', to: '08:00', we: false, wfrom: '23:30', wto: '10:00' };   // 18 de dezembro de 2026 é sexta-feira
  for (const [d, h, m, v] of [[15, 22, 59, false], [15, 23, 0, true], [16, 7, 59, true], [16, 8, 0, false]]) assert.strictEqual(Alerts.isQuiet(q, at(d, h, m)), v, `${d} ${h}:${m}`);
  const w = { ...q, we: true }; for (const [d, h, m, v] of [[18, 7, 0, true], [18, 23, 10, false], [18, 23, 40, true], [19, 9, 0, true], [20, 9, 0, true], [20, 23, 10, true], [21, 9, 0, false]]) assert.strictEqual(Alerts.isQuiet(w, at(d, h, m)), v, `${d} ${h}:${m}`);
  assert.strictEqual(Alerts.isQuiet({ ...q, on: false }, at(16, 3)), false); assert.strictEqual(Alerts.isQuiet({ ...q, from: '13:00', to: '15:00' }, at(16, 14)), true); assert.strictEqual(Alerts.isQuiet({ ...q, from: '13:00', to: '15:00' }, at(16, 3)), false);
});
test('envio: espera pelo silêncio e pela pausa, junta muitos avisos e esconde os valores', async () => {
  const C = central(ST()); C.spend(10); await C.set({ discord: { on: true, url: C.D } }); await C.go(); assert.strictEqual((await C.A.status(C.u)).log.length, 0);
  C.spend(195); let L = await C.go(); assert.strictEqual(L[0].kind, 'orc_over'); assert.match(L[0].body, /205,00/); assert.strictEqual(C.sent.length, 1);
  assert.match(C.sent[0].content, /Todas as despesas: passaste o limite do mês/); assert.doesNotMatch(C.sent[0].content, /205|€/); assert.match(C.sent[0].content, /<https:\/\/casa\.exemplo\/#\/resumo\/orcamentos>/);
  // durante a noite não sai, e o telemóvel também não o recebe; de manhã sai
  C.links = [{ aspsp: 'Banco', daysLeft: 1, status: 'ok' }]; C.T = new Date(2026, 11, 16, 2, 0).getTime(); L = await C.go(); assert.strictEqual(L[0].wait, true); assert.strictEqual(C.sent.length, 1);
  assert.ok(!(await C.A.forPhone(C.u, C.st)).some(x => x.grupo === 'sistema')); L = await C.go(7); assert.deepStrictEqual(L[0].sent, ['discord']); assert.strictEqual(C.sent.length, 2); assert.ok((await C.A.forPhone(C.u, C.st)).some(x => x.grupo === 'sistema' && x.p === '/importar/bancos'));
  // em pausa durante dias: no fim chegam todos, numa só mensagem
  await C.set({ pause: { until: new Date(C.T + 5 * 864e5).toISOString() } }); C.links = ['A', 'B', 'C', 'D'].map(aspsp => ({ aspsp, daysLeft: -1, status: 'expired' })); await C.go(1); await C.go(48); assert.strictEqual(C.sent.length, 2);
  await C.set({ pause: { until: null } }); L = await C.go(1); assert.strictEqual(C.sent.length, 3); assert.match(C.sent[2].content, /4 avisos do Mealheiro/); assert.ok(L.slice(0, 4).every(e => e.sent.length && !e.wait));
  // discreto: só na app
  await C.set({ kinds: { banco: { level: 'quiet' } } }); C.links = [{ aspsp: 'E', daysLeft: 0, status: 'ok' }]; L = await C.go(1); assert.strictEqual(L[0].ref, 'E'); assert.strictEqual(C.sent.length, 3); assert.ok(!(await C.A.forPhone(C.u, C.st)).some(x => /ao E /.test(x.titulo)));
  await assert.rejects(C.A.test(C.u, { kind: '__proto__' }), Alerts.AlertError); await C.A.test(C.u, { kind: 'orc_near' }); assert.match(C.sent[3].content, /82%/);
});
test('um webhook apagado desliga o canal e avisa pelos outros', async () => {
  const C = central(ST()); C.spend(10); await C.set({ discord: { on: true, url: C.D } }); await C.go(); C.status = 404; C.spend(195); const L = await C.go();
  assert.strictEqual(L[0].kind, 'canal'); assert.match(L[0].title, /Discord deixou/); assert.strictEqual((await C.A.status(C.u)).cfg.discord.on, false);
});
test('segredos: não voltam para a página, ficam se não vierem e não passam para outro servidor', async () => {
  const C = central(ST()); const s = await C.set({ ntfy: { on: true, topic: 'abc', token: 'segredo1' }, discord: { url: C.D } }); assert.doesNotMatch(JSON.stringify(s), /segredo1|webhooks/); assert.strictEqual(s.cfg.ntfy.hasToken, true); assert.strictEqual(s.cfg.discord.hasUrl, true);
  const raw = () => JSON.parse(Object.values(C.files)[0]).cfg; await C.set({ ntfy: { topic: 'abc' }, hide: { ntfy: false } }); assert.strictEqual(raw().ntfy.token, 'segredo1'); assert.strictEqual(raw().discord.url, C.D);
  await C.set({ ntfy: { url: 'https://outro.exemplo' } }); assert.strictEqual(raw().ntfy.token, ''); await C.set({ discord: { on: false, url: null } }); assert.strictEqual(raw().discord.url, '');
});
// canais falsos: guarda [tipo, destino, mensagem]
const canais = got => ({ mail: async () => ({ host: 'smtp.exemplo.pt' }), send: async (type, c, m) => { got.push([type, c.to || c.topic || c.url, m]); } });
test('outros destinos: cada um com o seu nome, os seus segredos e os tipos que se escolhem', async () => {
  const got = [], C = central(ST(), { envio: canais(got) }), D2 = 'https://discord.com/api/webhooks/2/segredo2'; C.spend(10); await C.go();
  await assert.rejects(C.set({ extra: [{ type: 'discord' }] }), /nome/); await assert.rejects(C.set({ extra: [{ type: 'phone', name: 'x' }] }), /desconhecido/); await assert.rejects(C.set({ extra: [{ type: 'email', name: 'x', on: true }] }), /email/);
  let s = await C.set({ email: { on: true, to: 'ana@exemplo.pt' }, extra: [{ type: 'discord', name: 'Casa', url: D2, on: true }, { type: 'email', name: 'Rui', to: 'rui@exemplo.pt', on: true }] });
  assert.strictEqual(s.mail, true); assert.doesNotMatch(JSON.stringify(s), /segredo2/); const [a, b] = s.cfg.extra; assert.strictEqual(a.hasUrl, true); assert.strictEqual(a.hide, true); assert.strictEqual(b.hide, false); assert.strictEqual(s.cfg.kinds.orc_over.ch[a.id], false);
  await C.set({ kinds: { orc_over: { ch: { [a.id]: true, naoexiste: true } } }, extra: [{ id: a.id }, { id: b.id, on: false }] }); s = await C.A.status(C.u); assert.strictEqual(s.cfg.extra[0].on, true); assert.strictEqual(s.cfg.extra[1].on, false); assert.ok(!('naoexiste' in s.cfg.kinds.orc_over.ch));
  C.spend(195); const L = await C.go(); assert.deepStrictEqual(L[0].sent, ['email', a.id]); assert.deepStrictEqual(got.map(x => x.slice(0, 2)), [['email', 'ana@exemplo.pt'], ['discord', D2]]); assert.match(got[0][2].body, /205,00/); assert.doesNotMatch(got[1][2].body, /205/);
  s = await C.set({ extra: [{ id: b.id }] }); assert.strictEqual(s.cfg.extra.length, 1); assert.ok(!(a.id in s.cfg.kinds.orc_over.ch)); await C.A.test(C.u, { channel: b.id }); assert.strictEqual(got.at(-1)[1], 'rui@exemplo.pt');
});
test('um destino apagado não deixa avisos presos, e um webhook apagado desliga só o seu', async () => {
  const C = central(ST()); C.spend(10); await C.go(); const s = await C.set({ extra: [{ type: 'discord', name: 'Casa', url: C.D, on: true }] }), id = s.cfg.extra[0].id; await C.set({ kinds: { orc_over: { ch: { [id]: true } } } });
  C.status = 500; C.spend(195); let L = await C.go(); assert.deepStrictEqual(L[0].failed, [id]); C.status = 404; L = await C.go(); assert.match(L[0].title, /«Casa» deixou/); assert.strictEqual((await C.A.status(C.u)).cfg.extra[0].on, false);
  await C.set({ extra: [] }); await C.go(1); assert.ok(JSON.parse(C.files['/u1/alerts.json']).log.every(e => !(e.pending || []).length));
});
test('resumo: junta os discretos à hora marcada, uma vez, e não sai vazio', async () => {
  const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime(), k = { every: 'day', at: '08:30', wd: 1 };
  assert.strictEqual(Alerts.digestSlot(k, at(15, 8, 29)), at(14, 8, 30)); assert.strictEqual(Alerts.digestSlot(k, at(15, 8, 30)), at(15, 8, 30)); assert.strictEqual(Alerts.digestSlot({ ...k, every: 'week' }, at(16, 12)), at(14, 8, 30)); assert.strictEqual(Alerts.digestSlot({ ...k, every: 'week' }, at(14, 8)), at(7, 8, 30));
  const got = [], C = central(ST(), { envio: canais(got) }), ligar = L => { C.links = L.map(aspsp => ({ aspsp, daysLeft: 1, status: 'ok' })); }; await C.go();
  await C.set({ email: { on: true, to: 'ana@exemplo.pt' }, quiet: { from: '20:00', to: '12:00' }, kinds: { banco: { level: 'quiet' }, resumo: { on: true } } });
  ligar(['A', 'B']); await C.go(1); assert.strictEqual(got.length, 0); C.T = at(16, 8, 0); await C.A.tick(() => [C.u]); assert.strictEqual(got.length, 0);
  C.T = at(16, 8, 40); await C.A.tick(() => [C.u]); assert.strictEqual(got.length, 1); assert.strictEqual(got[0][2].title, 'Resumo do dia: 2 avisos'); assert.match(got[0][2].body, /^• A ligação ao [AB] .*\n• A ligação ao [AB] /);
  const e = (await C.A.status(C.u)).log[0]; assert.strictEqual(e.kind, 'resumo'); assert.strictEqual(e.seen, true); assert.strictEqual(e.items.length, 2); assert.deepStrictEqual(await C.A.forPhone(C.u, C.st), []);
  C.T = at(16, 9); await C.A.tick(() => [C.u]); C.T = at(17, 9); await C.A.tick(() => [C.u]); assert.strictEqual(got.length, 1);
  C.st = { ...C.st, ui: { lang: 'en' } }; ligar(['A', 'B', 'C']); await C.go(1); C.T = at(18, 9); await C.A.tick(() => [C.u]); assert.strictEqual(got[1][2].title, 'Daily summary: 1 alert'); assert.match(got[1][2].body, /The connection to C expires tomorrow/);
});
test('lembrar amanhã: o aviso volta às 9h, e pode-se desistir', async () => {
  const got = [], C = central(ST(), { envio: canais(got) }); C.spend(10); await C.go(); await C.set({ ntfy: { on: true, topic: 'abc' } }); C.spend(195); let L = await C.go(); const id = L[0].id; assert.strictEqual(got.length, 1);
  await assert.rejects(C.A.remind(C.u, { id: 'x' }), Alerts.AlertError); L = (await C.A.remind(C.u, { id })).log; assert.strictEqual(L[0].remind, new Date(2026, 11, 16, 9).getTime()); assert.strictEqual(L[0].seen, true);
  assert.strictEqual((await C.A.remind(C.u, { id, off: true })).log[0].remind, null); await C.A.remind(C.u, { id });
  C.T = new Date(2026, 11, 16, 9, 5).getTime(); await C.A.tick(() => [C.u]); assert.strictEqual(got.length, 2); assert.strictEqual(got[1][2].title, 'Lembrete: Todas as despesas: passaste o limite do mês'); L = (await C.A.status(C.u)).log; assert.strictEqual(L[0].seen, false); assert.strictEqual(L[1].remind, null);
  await C.go(1); assert.strictEqual(got.length, 2);
});
test('definições antigas continuam a servir', async () => {
  const C = central({ watchlist: W }); C.files['/u1/alerts.json'] = JSON.stringify({ cfg: { on: true, every: 3, buy: true, sell: false, enter: true, leave: true, gap: 2, phone: true, ntfy: { on: true, url: 'https://ntfy.sh', topic: 't', token: '' }, discord: { on: false, url: '' } }, state: {}, last: null, log: [{ id: 'x', at: new Date(C.T).toISOString(), sym: 'ACME', name: 'Acme', side: 'buy', type: 'enter', px: 90, target: 100, ccy: 'USD', pending: [] }] });
  const s = await C.A.status(C.u); assert.strictEqual(s.cfg.on, true); assert.strictEqual(s.cfg.sell, false); assert.strictEqual(s.cfg.every, 3); assert.strictEqual(s.log[0].kind, 'alvo'); assert.strictEqual((await C.A.forPhone(C.u, {}, 'alvo')).length, 1);
});

test('rotas: ligar, definir, e apagar os dados mantém só as definições', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-av-'));
  Object.assign(process.env, { DATA_DIR: dir, YAHOO_BASE: 'http://127.0.0.1:9' }); for (const k of ['ADMIN_USERNAME', 'ADMIN_PASSWORD', 'YAHOO']) delete process.env[k];
  const srv = require('../server/server.js'); await srv.init(); const s = http.createServer(srv.handle); await new Promise(r => s.listen(0, '127.0.0.1', r));
  try {
    let cookie = ''; const a = async (method, p, body) => { const r = await fetch(`http://127.0.0.1:${s.address().port}/api/${p}`, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body ? JSON.stringify(body) : undefined }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, body: await r.json() }; };
    assert.strictEqual((await a('GET', 'alerts')).status, 401);
    await a('POST', 'auth/setup', { username: 'ana', password: 'palavra-passe-1' });
    let r = await a('GET', 'alerts'); assert.strictEqual(r.body.prices, true); assert.strictEqual(r.body.cfg.on, false);
    r = await a('PUT', 'alerts', { discord: { url: 'https://exemplo.pt' } }); assert.strictEqual(r.status, 400); assert.match(r.body.error, /webhook/);
    assert.strictEqual((await a('POST', 'alerts/test', { channel: 'ntfy' })).status, 400); assert.strictEqual((await a('POST', 'alerts/test', { channel: 'toString' })).status, 400);
    assert.strictEqual((await a('PUT', 'alerts', { on: true, ntfy: { topic: 'xpto' } })).body.cfg.on, true);
    assert.ok((await a('POST', 'alerts/check', {})).body.last);
    assert.strictEqual((await a('DELETE', 'data')).status, 200);
    r = await a('GET', 'alerts'); assert.strictEqual(r.body.cfg.ntfy.topic, 'xpto'); assert.strictEqual(r.body.last, null);
  } finally { s.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
test('alvos por métrica: usam as contas da empresa, e sem elas nada muda', () => {
  const w = [{ sym: 'ACME', name: 'Acme', targets: [{ side: 'buy', m: 'pe', x: 20 }] }], go = (px, state, V) => Alerts.compare({ ...Alerts.DEF, on: true }, w, at(px), state, DAY, V);
  let r = go(150, null, { ACME: { pe: 5 } }); assert.deepStrictEqual(r.state, { 'ACME|buy|pe|20': false });
  assert.deepStrictEqual(go(90, r.state, {}), { state: r.state, events: [] });
  r = go(90, r.state, { ACME: { pe: 5 } }); assert.deepStrictEqual(ev(r), ['enter buy']); assert.strictEqual(Alerts.texts(r.events[0]).body, 'Preço 90,00 USD, alvo 100,00 USD (P/E de 20)');
});
