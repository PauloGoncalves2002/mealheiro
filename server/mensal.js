'use strict';
// Relatório mensal automático: definições de cada utilizador (users/<id>/relatorio.json), quando se envia e o envio por email e Discord.
// Tal como os avisos, fica fora das definições da página, para o servidor gravar sem obrigar as páginas abertas a recarregar.
const path = require('node:path');
const R = require('./rules.js');
const I18n = require('./i18n.js');
const Envio = require('./envio.js');
const Rel = require('./relatorio.js');
const Pat = require('./patrimonio.js');

const CH = ['email', 'discord'], RETRY = 3600e3, GIVE_UP = 3 * 864e5, KEEP = 12;
const DEF = { on: false, day: 3, hour: 9, parts: { cats: true, big: true, bud: true, net: true }, email: { on: false, to: '' }, discord: { on: false, url: '' } };
class ReportError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

// valida o que a página envia; o que falta fica como estava
function clean(b, old = DEF) {
  b = b && typeof b === 'object' ? b : {}; const bool = (s, o, k) => (s && typeof s[k] === 'boolean' ? s[k] : !!o[k]), str = (v, d, n) => (typeof v === 'string' ? v.trim().slice(0, n) : d), int = (v, d, a, z) => (Number.isInteger(v) && v >= a && v <= z ? v : d);
  const c = { on: bool(b, old, 'on'), day: int(b.day, old.day, 1, 28), hour: int(b.hour, old.hour, 0, 23), parts: Object.fromEntries(Rel.PARTS.map(k => [k, bool(b.parts, old.parts, k)])),
    email: { on: bool(b.email, old.email, 'on'), to: str((b.email || {}).to, old.email.to, 254) }, discord: { on: bool(b.discord, old.discord, 'on'), url: str((b.discord || {}).url, old.discord.url, 300) } };
  if (c.email.to && !Envio.EMAIL_RE.test(c.email.to)) throw new ReportError('O endereço de email não é válido');
  if (c.email.on && !c.email.to) throw new ReportError('Falta o endereço de email');
  if (c.discord.url && !Envio.DISCORD_RE.test(c.discord.url)) throw new ReportError('O endereço do Discord tem de ser um webhook (https://discord.com/api/webhooks/…)');
  return c;
}
const kOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, dOf = d => `${kOf(d)}-${String(d.getDate()).padStart(2, '0')}`;
const moment = (c, d, n = 0) => new Date(d.getFullYear(), d.getMonth() + n, c.day, c.hour);
// último mês cujo relatório já devia ter saído (na hora do servidor)
const dueMonth = (c, d) => Rel.addM(kOf(d), d >= moment(c, d) ? -1 : -2);
const active = c => c.on && CH.some(k => c[k].on);

// envio: Envio.create(); shared(uid): webhook do Discord dos avisos; market(): cotações, ou null se estiverem desligadas
function create({ readJson, writeJson, userDir, loadState, envio, shared = async () => '', market = () => null, url = '', now = Date.now, wait = 60e3 }) {
  const file = uid => path.join(userDir(uid), 'relatorio.json');
  const load = async uid => { const x = await readJson(file(uid), null) || {}, c = x.cfg || {}; return { cfg: { ...DEF, ...c, parts: { ...DEF.parts, ...c.parts }, email: { ...DEF.email, ...c.email }, discord: { ...DEF.discord, ...c.discord } }, last: x.last || '', pending: x.pending || null, sent: x.sent || [] }; };
  const save = (uid, x) => writeJson(file(uid), x);
  // uma alteração de cada vez por utilizador (a página e o envio automático gravam o mesmo ficheiro)
  const busy = new Map(), lock = (uid, fn) => { const p = (busy.get(uid) || Promise.resolve()).then(fn, fn), t = p.catch(() => {}); busy.set(uid, t); t.then(() => { if (busy.get(uid) === t) busy.delete(uid); }); return p; };

  function next(x) {
    if (!active(x.cfg)) return null; const d = new Date(now()), m = dueMonth(x.cfg, d); if (x.pending || m > x.last) return { now: true, month: x.pending ? x.pending.month : m };
    const n = d >= moment(x.cfg, d) ? moment(x.cfg, d, 1) : moment(x.cfg, d); return { date: dOf(n), hour: x.cfg.hour, month: Rel.addM(kOf(n), -1) };
  }
  // meses completos com movimentos, do mais recente para o mais antigo
  const monthsOf = (st, batches) => { const last = Rel.addM(kOf(new Date(now())), -1), first = R.mergedRows(batches).reduce((m, r) => (r.date && r.date < m ? r.date : m), '9999').slice(0, 7), L = []; for (let k = last; L.length < 24 && (!L.length || k >= first); k = Rel.addM(k, -1)) L.push(k); return L; };
  const pub = async (u, x) => { const s = await loadState(u); return { cfg: x.cfg, next: next(x), pending: x.pending && { month: x.pending.month, channels: x.pending.channels, error: x.pending.error || '' }, sent: x.sent, months: monthsOf(s.settings || {}, s.batches), shared: !!(await shared(u.id)), mail: !!(await envio.mail()) }; };

  async function prices(st, dg) {
    const M = market(); if (!M || !dg.length) return null; let t;
    // sem resposta a tempo segue com o que custaram; o relatório diz quantas ficaram sem cotação
    try { return await Promise.race([M.load({ items: Pat.marketItems(st, dg) }), new Promise(r => { t = setTimeout(r, wait, null); })]); } catch (_) { return null; } finally { clearTimeout(t); }
  }
  async function data(u, month) {
    const today = dOf(new Date(now())); if (!month) month = Rel.addM(today.slice(0, 7), -1);
    if (!Rel.MONTH_RE.test(month) || month >= today.slice(0, 7)) throw new ReportError('Escolhe um mês que já tenha acabado');
    const { settings, batches } = await loadState(u), st = settings || {};
    return { d: Rel.build({ settings: st, batches, mkt: await prices(st, R.mergedRows(batches).filter(r => r.src === 'degiro')), month, today }), lang: I18n.pick((st.ui || {}).lang) };
  }
  async function message(u, month, parts) { const { d, lang } = await data(u, month); return Rel.render(d, { lang, parts, url }); }
  // envia por cada canal; devolve { ok: [canais], failed: { canal: erro } }
  async function deliver(u, x, m, channels) {
    const ok = [], failed = {};
    for (const ch of channels) try {
      const c = ch === 'discord' ? { url: x.cfg.discord.url || await shared(u.id) } : x.cfg[ch]; if (ch === 'discord' && !c.url) throw new ReportError('não tem webhook');
      await envio.send(ch, c, m); ok.push(ch);
    } catch (e) { failed[ch] = `${Envio.NAMES[ch]} ${e.message}`; }
    return { ok, failed };
  }
  const note = (x, month, ok, auto) => { if (ok.length) x.sent = [{ month, at: new Date(now()).toISOString(), channels: ok, auto }, ...x.sent].slice(0, KEEP); };

  const setConfig = (u, b) => lock(u.id, async () => {
    const x = await load(u.id), was = active(x.cfg), due = () => dueMonth(x.cfg, new Date(now())); x.cfg = clean(b, x.cfg);
    if (x.cfg.discord.on && !x.cfg.discord.url && !(await shared(u.id))) throw new ReportError('Falta o endereço do webhook do Discord');
    if (x.cfg.email.on && !(await envio.mail())) throw new ReportError('Falta configurar o servidor de email');
    if (!active(x.cfg)) x.pending = null; else { if (!was && due() > x.last) x.last = due(); if (x.pending) { x.pending.channels = x.pending.channels.filter(c => x.cfg[c].on); if (!x.pending.channels.length) x.pending = null; } }   // ao ligar, começa no próximo envio
    await save(u.id, x); return pub(u, x);
  });
  // envio pedido na página: vai já, pelos canais ligados
  const sendNow = (u, b) => lock(u.id, async () => {
    const x = await load(u.id), channels = CH.filter(c => x.cfg[c].on), month = String((b || {}).month || ''); if (!channels.length) throw new ReportError('Liga primeiro o email ou o Discord');
    const r = await deliver(u, x, await message(u, month, x.cfg.parts), channels); note(x, month || Rel.addM(kOf(new Date(now())), -1), r.ok, false); await save(u.id, x);
    if (!r.ok.length) throw new ReportError(Object.values(r.failed)[0], 502);
    return { ...(await pub(u, x)), failed: Object.values(r.failed).map(error => ({ error })) };
  });
  const check = u => lock(u.id, async () => {
    const x = await load(u.id); if (!active(x.cfg)) return; const t = now(), due = dueMonth(x.cfg, new Date(t));
    if (due > x.last) { x.last = due; x.pending = { month: due, channels: CH.filter(c => x.cfg[c].on), since: t, next: t }; }
    const p = x.pending; if (!p || t < p.next) return;
    // grava antes de enviar: se o servidor parar a meio, só volta a tentar daqui a uma hora
    p.next = t + RETRY; await save(u.id, x);
    let r; try { r = await deliver(u, x, await message(u, p.month, x.cfg.parts), p.channels); }
    catch (e) { console.error('[relatório]', u.username, e.message); r = { ok: [], failed: { x: 'Não consegui preparar o relatório' } }; }
    note(x, p.month, r.ok, true);
    p.channels = p.channels.filter(c => !r.ok.includes(c)); p.error = Object.values(r.failed)[0] || '';
    if (!p.channels.length || t - p.since > GIVE_UP) x.pending = null; await save(u.id, x);
  });
  const keep = async uid => { const x = await readJson(file(uid), null); return x ? () => save(uid, x) : async () => {}; };

  let timer = null, running = false;
  async function tick(users) { if (running) return; running = true; try { for (const u of users()) try { await check(u); } catch (e) { console.error('[relatório]', u.username, e.message); } } finally { running = false; } }
  function start(users) { if (timer) return; setTimeout(() => tick(users), 60e3).unref(); timer = setInterval(() => tick(users), 5 * 60e3); timer.unref(); }
  return { status: async u => pub(u, await load(u.id)), setConfig, sendNow, check, keep, tick, start, data: async (u, month) => (await data(u, month)).d, html: async (u, month) => (await message(u, month, (await load(u.id)).cfg.parts)).html };
}
module.exports = { create, clean, dueMonth, DEF, ReportError };
