'use strict';
// Avisos dos preços-alvo: de tempos a tempos vai buscar os preços dos ativos com alvos e avisa quando um preço
// entra ou sai de um alvo. As definições, o último estado e os avisos ficam em users/<id>/alerts.json e não nas
// definições da página, para o servidor poder gravar sem obrigar as páginas abertas a recarregar.
const path = require('node:path');
const crypto = require('node:crypto');
const Invest = require('../public/invest.js');
const I18n = require('./i18n.js');

const HOURS = [1, 3, 6, 12, 24], MAX_LOG = 50, RETRY_MS = 24 * 3600e3;
const DEF = { on: false, every: 1, buy: true, sell: true, enter: true, leave: true, gap: 1, phone: true, ntfy: { on: false, url: 'https://ntfy.sh', topic: '', token: '' }, discord: { on: false, url: '' } };
const DISCORD_RE = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/;
class AlertError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

// valida o que a página envia; o que falta fica como estava
function clean(b, old = DEF) {
  b = b && typeof b === 'object' ? b : {};
  const bool = (k, s = b, o = old) => typeof s[k] === 'boolean' ? s[k] : !!o[k], str = (v, d, n) => typeof v === 'string' ? v.trim().slice(0, n) : d;
  const n = b.ntfy || {}, on = old.ntfy || DEF.ntfy, d = b.discord || {}, od = old.discord || DEF.discord;
  const c = { on: bool('on'), every: HOURS.includes(+b.every) ? +b.every : old.every, buy: bool('buy'), sell: bool('sell'), enter: bool('enter'), leave: bool('leave'),
    gap: b.gap != null && +b.gap >= 0 && +b.gap <= 20 ? +b.gap : old.gap, phone: bool('phone'),
    ntfy: { on: bool('on', n, on), url: str(n.url, on.url, 200).replace(/\/+$/, '') || DEF.ntfy.url, topic: str(n.topic, on.topic, 64), token: str(n.token, on.token, 200) },
    discord: { on: bool('on', d, od), url: str(d.url, od.url, 300) } };
  let u = null; try { u = new URL(c.ntfy.url); } catch (_) { /* fica null */ }
  if (!u || !/^https?:$/.test(u.protocol) || u.username || u.password || /^169\.254\./.test(u.hostname)) throw new AlertError('O endereço do ntfy não é válido (ex.: https://ntfy.sh)');
  if (c.ntfy.topic && !/^[\w-]{1,64}$/.test(c.ntfy.topic)) throw new AlertError('O tópico do ntfy só pode ter letras, números, - e _');
  if (/[^\x21-\x7e]/.test(c.ntfy.token)) throw new AlertError('A chave do ntfy não é válida');
  if (c.ntfy.on && !c.ntfy.topic) throw new AlertError('Falta o tópico do ntfy');
  if (c.discord.url && !DISCORD_RE.test(c.discord.url)) throw new AlertError('O endereço do Discord tem de ser um webhook (https://discord.com/api/webhooks/…)');
  if (c.discord.on && !c.discord.url) throw new AlertError('Falta o endereço do webhook do Discord');
  return c;
}

const keyOf = (w, t) => t.m ? [w.sym, t.side, t.m, t.x].join('|') : [w.sym, t.side, t.px, t.g || 0, t.date || ''].join('|');
// Compara os preços com os alvos. state: { chave do alvo: atingido } da última vez, ou null à primeira (serve de
// ponto de partida e não avisa). Para sair de um alvo o preço tem de se afastar `gap` %, para não andar a entrar e a sair.
// facts: { símbolo: valores por ação } para os alvos por métrica
function compare(cfg, watchlist, items, state, today, facts = {}) {
  const next = {}, events = [];
  for (const w of watchlist) {
    const it = items[w.sym] || {}, st = !it.error && !it.stale && Invest.watchStats(it.prices, today);
    for (const t of Invest.targetState(w, st && st.last, it.splits, today, facts[w.sym]).list) {
      const k = keyOf(w, t), was = state ? state[k] : undefined;
      if (!st || t.now == null) { if (was !== undefined) next[k] = was; continue; }   // sem preço ou contas fica tudo como estava
      const g = (+cfg.gap || 0) / 100, hit = t.hit || (was === true && (t.side === 'sell' ? st.last >= t.now * (1 - g) : st.last <= t.now * (1 + g)));
      next[k] = hit;
      if (!state || hit === !!was || w.mute || !cfg[t.side] || !cfg[hit ? 'enter' : 'leave']) continue;
      events.push({ sym: w.sym, name: w.name || w.sym, side: t.side, type: hit ? 'enter' : 'leave', px: st.last, target: Math.round(t.now * 1e4) / 1e4, ccy: it.currency || w.ccy || '', ...(t.m ? { rule: Invest.metricRule(t) } : {}) });
    }
  }
  return { state: next, events };
}
const nf = v => Number(v).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(v) < 1 ? 6 : 2 });
const texts = e => ({ title: `${e.name} ${e.type === 'enter' ? 'entrou na' : 'saiu da'} zona de ${e.side === 'sell' ? 'venda' : 'compra'}`, body: `Preço ${nf(e.px)} ${e.ccy}, alvo ${nf(e.target)} ${e.ccy}`.replace(/ +(?=,|$)/g, '') + (e.rule ? ` (${e.rule})` : '') });

function create({ readJson, writeJson, userDir, loadState, watch, facts = async () => null, fetchFn = fetch, now = Date.now }) {
  const file = uid => path.join(userDir(uid), 'alerts.json');
  const load = async uid => { const x = await readJson(file(uid), null) || {}; return { cfg: { ...DEF, ...(x.cfg || {}) }, state: x.state || null, log: x.log || [], last: x.last || null, error: x.error || '' }; };
  // uma alteração de cada vez por utilizador (a página e a verificação automática gravam o mesmo ficheiro)
  const busy = new Map();
  const lock = (uid, fn) => { const p = (busy.get(uid) || Promise.resolve()).then(fn, fn), t = p.catch(() => {}); busy.set(uid, t); t.then(() => { if (busy.get(uid) === t) busy.delete(uid); }); return p; };
  const pub = x => ({ cfg: x.cfg, last: x.last, error: x.error, log: x.log.map(e => ({ id: e.id, at: e.at, sym: e.sym, seen: !!e.seen, failed: e.failed || [], ...texts(e) })) });

  async function post(url, body, headers = {}) {
    let r; try { r = await fetchFn(url, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(10e3) }); }
    catch (e) { throw new Error(e.name === 'TimeoutError' ? 'não respondeu a tempo' : 'não consegui ligar'); }
    if (r.body && r.body.cancel) r.body.cancel().catch(() => {});
    if (!r.ok) throw new Error('respondeu com o erro ' + r.status);
  }
  const SEND = {
    ntfy: (c, m) => post(c.ntfy.url, { topic: c.ntfy.topic, title: m.title, message: m.body }, c.ntfy.token ? { authorization: 'Bearer ' + c.ntfy.token } : {}),
    discord: (c, m) => post(c.discord.url, { content: `**${m.title}**\n${m.body}`, allowed_mentions: { parse: [] } }),
  };
  // envia o que falta; o que falhar tenta-se outra vez nas verificações seguintes, durante um dia
  // l: a língua escolhida na conta
  const langOf = settings => I18n.pick(((settings || {}).ui || {}).lang), said = (m, l) => ({ title: I18n.msg(l, m.title), body: I18n.msg(l, m.body) });
  async function deliver(x, l) {
    for (const e of x.log.slice().reverse()) for (const ch of (e.pending || []).slice()) {
      if (!x.cfg[ch].on || now() - Date.parse(e.at) > RETRY_MS) { e.pending = e.pending.filter(c => c !== ch); continue; }
      try { await SEND[ch](x.cfg, said(texts(e), l)); e.pending = e.pending.filter(c => c !== ch); e.failed = (e.failed || []).filter(c => c !== ch); }
      catch (err) { e.failed = [...new Set([...(e.failed || []), ch])]; x.error = `${ch === 'ntfy' ? 'O ntfy' : 'O Discord'} ${err.message}. Tento outra vez na próxima verificação.`; }
    }
  }
  const check = u => lock(u.id, async () => {
    const x = await load(u.id); if (!x.cfg.on) return pub(x);
    const { settings } = await loadState(u), W = ((settings || {}).watchlist || []).filter(w => w && w.sym && Invest.targetsOf(w).length), items = {};
    x.error = '';
    try { for (let i = 0; i < W.length; i += 80) Object.assign(items, (await watch({ items: W.slice(i, i + 80).map(w => ({ symbol: w.sym })), refresh: true })).items); }
    catch (e) { x.error = 'Não consegui obter os preços: ' + e.message; }
    const bad = W.filter(w => !items[w.sym] || items[w.sym].error || items[w.sym].stale || !(items[w.sym].prices || []).length).map(w => w.sym);
    if (bad.length && !x.error) x.error = 'Sem preço novo para ' + bad.slice(0, 10).join(', ') + '.';
    const V = {}, noFacts = [];
    for (const w of W) if (Invest.targetsOf(w).some(t => t.m) && !bad.includes(w.sym)) { try { V[w.sym] = ((await facts(settings, w.sym, items[w.sym])) || {}).V; } catch (_) { /* fica sem */ } if (!V[w.sym]) noFacts.push(w.sym); }
    if (noFacts.length && !x.error) x.error = 'Sem contas para os alvos de ' + noFacts.slice(0, 10).join(', ') + '.';
    const r = compare(x.cfg, W, items, x.state, new Date(now()).toISOString().slice(0, 10), V), at = new Date(now()).toISOString();
    x.state = r.state; x.last = at;
    x.log = [...r.events.map(e => ({ id: crypto.randomBytes(6).toString('hex'), at, ...e, pending: ['ntfy', 'discord'].filter(c => x.cfg[c].on) })), ...x.log].slice(0, MAX_LOG);
    // grava antes de enviar: se o servidor parar a meio, não repete os avisos todos
    await writeJson(file(u.id), x); await deliver(x, langOf(settings)); await writeJson(file(u.id), x);
    return pub(x);
  });
  const setConfig = (u, b) => lock(u.id, async () => {
    const x = await load(u.id), was = x.cfg.on; x.cfg = clean(b, x.cfg);
    if (x.cfg.on && !was) { x.state = null; x.last = null; }   // ao ligar, parte do ponto em que os preços estão
    await writeJson(file(u.id), x); return pub(x);
  });
  const seen = u => lock(u.id, async () => { const x = await load(u.id); if (x.log.some(e => !e.seen)) { x.log.forEach(e => { e.seen = true; }); await writeJson(file(u.id), x); } return pub(x); });
  async function test(u, b) {
    const ch = b && b.channel; if (!Object.hasOwn(SEND, ch)) throw new AlertError('Canal desconhecido');
    const { cfg } = await load(u.id); if (!(ch === 'ntfy' ? cfg.ntfy.topic : cfg.discord.url)) throw new AlertError('Falta configurar este canal');
    try { await SEND[ch](cfg, said({ title: 'Aviso de teste do Mealheiro', body: 'Os avisos dos preços-alvo chegam aqui.' }, langOf((await loadState(u)).settings))); } catch (e) { throw new AlertError((ch === 'ntfy' ? 'O ntfy ' : 'O Discord ') + e.message, 502); }
    return { ok: true };
  }
  // para a app de telemóvel: os avisos dos últimos 3 dias (ela sabe quais já mostrou)
  async function forPhone(u, settings) {
    const x = await load(u.id); if (!x.cfg.on || !x.cfg.phone) return [];
    return x.log.filter(e => now() - Date.parse(e.at) < 3 * 864e5).map(e => { const t = said(texts(e), langOf(settings)); return { id: e.id, titulo: t.title, texto: t.body }; });
  }
  // o que fica quando o utilizador apaga ou restaura os dados: só as definições
  const keep = async uid => { const x = await readJson(file(uid), null); return x && x.cfg ? () => writeJson(file(uid), { cfg: x.cfg }) : async () => {}; };

  let timer = null, running = false;
  async function tick(users) {
    if (running) return; running = true;
    try { for (const u of users()) try { const x = await load(u.id); if (x.cfg.on && (!x.last || now() - Date.parse(x.last) >= x.cfg.every * 3600e3 - 5 * 60e3)) await check(u); } catch (e) { console.error('[avisos]', u.username, e.message); } }
    finally { running = false; }
  }
  function start(users) { if (timer) return; setTimeout(() => tick(users), 90e3).unref(); timer = setInterval(() => tick(users), 10 * 60e3); timer.unref(); }
  return { status: async u => pub(await load(u.id)), setConfig, check, seen, test, forPhone, keep, tick, start };
}
module.exports = { create, clean, compare, texts, DEF, AlertError };
