'use strict';
// Central de avisos: cada parte da app diz o que aconteceu e aqui decide-se se avisa, por que canais e a que horas.
//   preços-alvo   vai buscar os preços de tempos a tempos e avisa quando um preço entra ou sai de um alvo
//   orçamentos, bancos e movimentos por rever   vê-se depois de cada alteração aos dados e pelo menos de seis em seis horas
// As definições, o último estado e os avisos ficam em users/<id>/alerts.json e não nas definições da página, para o servidor
// poder gravar sem obrigar as páginas abertas a recarregar.
const path = require('node:path');
const crypto = require('node:crypto');
const Invest = require('../public/invest.js');
const Orc = require('../public/orc.js');
const R = require('./rules.js');
const I18n = require('./i18n.js');
const Envio = require('./envio.js');

const HOURS = [1, 3, 6, 12, 24], MAX_LOG = 200, KEEP_LOG = 90 * 864e5, RETRY_MS = 24 * 3600e3, LOCAL_MS = 6 * 3600e3, JOIN = 3;
const OUT = ['ntfy', 'discord'], CH = ['phone', ...OUT], LEVELS = ['urgent', 'normal', 'quiet'], TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
// tipos de aviso. on dos preços-alvo é cfg.on; level: urgent passa o silêncio, normal espera por ele, quiet fica só na app
const all = () => ({ phone: true, ntfy: true, discord: true });
const KINDS = {
  alvo: { group: 'investimentos', p: '/investimentos/ativos', def: { level: 'urgent', ch: all() } },
  orc_over: { group: 'orcamentos', p: '/resumo/orcamentos', def: { on: true, level: 'normal', ch: all() } },
  orc_near: { group: 'orcamentos', p: '/resumo/orcamentos', def: { on: true, level: 'normal', ch: all() } },
  orc_pace: { group: 'orcamentos', p: '/resumo/orcamentos', def: { on: true, level: 'normal', ch: all() } },
  rever: { group: 'contas', p: '/movimentos/por-rever', def: { on: true, level: 'normal', ch: { phone: true, ntfy: false, discord: false }, min: 1 } },
  banco: { group: 'sistema', p: '/importar/bancos', def: { on: true, level: 'normal', ch: all(), days: 14 } },
  canal: { group: 'sistema', p: '/definicoes/avisos', def: { on: true, level: 'normal', ch: all() } },
};
const DEF = { on: false, every: 1, buy: true, sell: true, enter: true, leave: true, gap: 1, phone: true, ntfy: { on: false, url: 'https://ntfy.sh', topic: '', token: '' }, discord: { on: false, url: '' },
  kinds: Object.fromEntries(Object.entries(KINDS).map(([k, x]) => [k, x.def])), hide: { ntfy: true, discord: true },
  quiet: { on: true, from: '23:00', to: '08:00', we: false, wfrom: '23:00', wto: '10:00' }, pause: { until: null, urgent: true } };
class AlertError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

// junta o que está guardado (que pode ser de uma versão mais antiga) com o que falta
const fill = c => ({ ...DEF, ...c, ntfy: { ...DEF.ntfy, ...c.ntfy }, discord: { ...DEF.discord, ...c.discord }, hide: { ...DEF.hide, ...c.hide }, quiet: { ...DEF.quiet, ...c.quiet }, pause: { ...DEF.pause, ...c.pause },
  kinds: Object.fromEntries(Object.entries(DEF.kinds).map(([k, d]) => { const x = (c.kinds || {})[k] || {}; return [k, { ...d, ...x, ch: { ...d.ch, ...x.ch } }]; })) });
// valida o que a página envia; o que falta fica como estava. A chave do ntfy e o webhook do Discord não voltam para a página:
// se não vierem ficam os que estavam, e null apaga-os
function clean(b, old = DEF, now = Date.now()) {
  b = b && typeof b === 'object' ? b : {}; old = fill(old); const obj = v => (v && typeof v === 'object' ? v : {});
  const bool = (k, s = b, o = old) => typeof s[k] === 'boolean' ? s[k] : !!o[k], str = (v, d, n) => typeof v === 'string' ? v.trim().slice(0, n) : d, int = (v, d, a, z) => (Number.isInteger(v) && v >= a && v <= z ? v : d), secret = (v, d, n) => (v === null ? '' : str(v, '', n) || d);
  const n = obj(b.ntfy), on = old.ntfy, d = obj(b.discord), od = old.discord, q = obj(b.quiet), oq = old.quiet, p = obj(b.pause), time = (k) => (TIME_RE.test(q[k]) ? q[k] : oq[k]);
  const c = { on: bool('on'), every: HOURS.includes(+b.every) ? +b.every : old.every, buy: bool('buy'), sell: bool('sell'), enter: bool('enter'), leave: bool('leave'),
    gap: b.gap != null && +b.gap >= 0 && +b.gap <= 20 ? +b.gap : old.gap, phone: bool('phone'),
    ntfy: { on: bool('on', n, on), url: str(n.url, on.url, 200).replace(/\/+$/, '') || DEF.ntfy.url, topic: str(n.topic, on.topic, 64), token: '' },
    discord: { on: bool('on', d, od), url: secret(d.url, od.url, 300) },
    kinds: Object.fromEntries(Object.keys(KINDS).map(k => { const x = obj(obj(b.kinds)[k]), o = old.kinds[k]; return [k, { ...(k === 'alvo' ? {} : { on: bool('on', x, o) }), level: LEVELS.includes(x.level) ? x.level : o.level, ch: Object.fromEntries(CH.map(h => [h, bool(h, obj(x.ch), o.ch)])),
      ...(o.min ? { min: int(x.min, o.min, 1, 500) } : {}), ...(o.days ? { days: int(x.days, o.days, 1, 14) } : {}) }]; })),
    hide: Object.fromEntries(OUT.map(h => [h, bool(h, obj(b.hide), old.hide)])),
    quiet: { on: bool('on', q, oq), from: time('from'), to: time('to'), we: bool('we', q, oq), wfrom: time('wfrom'), wto: time('wto') },
    pause: { until: p.until === null ? null : typeof p.until === 'string' && Date.parse(p.until) > now && Date.parse(p.until) < now + 31 * 864e5 ? new Date(p.until).toISOString() : old.pause.until, urgent: bool('urgent', p, old.pause) } };
  // a chave guardada só serve para o servidor a que pertence
  c.ntfy.token = secret(n.token, c.ntfy.url === on.url ? on.token : '', 200);
  let u = null; try { u = new URL(c.ntfy.url); } catch (_) { /* fica null */ }
  if (!u || !/^https?:$/.test(u.protocol) || u.username || u.password || /^169\.254\./.test(u.hostname)) throw new AlertError('O endereço do ntfy não é válido (ex.: https://ntfy.sh)');
  if (c.ntfy.topic && !/^[\w-]{1,64}$/.test(c.ntfy.topic)) throw new AlertError('O tópico do ntfy só pode ter letras, números, - e _');
  if (/[^\x21-\x7e]/.test(c.ntfy.token)) throw new AlertError('A chave do ntfy não é válida');
  if (c.ntfy.on && !c.ntfy.topic) throw new AlertError('Falta o tópico do ntfy');
  if (c.discord.url && !Envio.DISCORD_RE.test(c.discord.url)) throw new AlertError('O endereço do Discord tem de ser um webhook (https://discord.com/api/webhooks/…)');
  if (c.discord.on && !c.discord.url) throw new AlertError('Falta o endereço do webhook do Discord');
  return c;
}

// ---------- a que horas ----------
const localDay = t => new Date(t).toLocaleDateString('sv-SE'), pad = v => String(v).padStart(2, '0');
// em silêncio neste momento? A noite de sexta e a de sábado são de fim de semana, até à manhã seguinte
function isQuiet(q, t) {
  if (!q.on) return false; const d = new Date(t), h = pad(d.getHours()) + ':' + pad(d.getMinutes()), day = d.getDay(), prev = (day + 6) % 7;
  const span = n => (q.we && (n === 5 || n === 6) ? [q.wfrom, q.wto] : [q.from, q.to]), [a, z] = span(day), [pa, pz] = span(prev);
  // o silêncio que começou hoje, ou o que vem da noite anterior
  return (a < z ? h >= a && h < z : a > z && h >= a) || (pa > pz && h < pz);
}
const paused = (c, t) => !!c.pause.until && Date.parse(c.pause.until) > t;
// este aviso tem de esperar?
const held = (c, e, t) => { const l = c.kinds[kindOf(e)].level; return l === 'urgent' ? paused(c, t) && !c.pause.urgent : paused(c, t) || isQuiet(c.quiet, t); };
const kindOf = e => (Object.hasOwn(KINDS, e.kind || '') ? e.kind : 'alvo');

// ---------- o que aconteceu ----------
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
const targetText = e => ({ title: `${e.name} ${e.type === 'enter' ? 'entrou na' : 'saiu da'} zona de ${e.side === 'sell' ? 'venda' : 'compra'}`, body: `Preço ${nf(e.px)} ${e.ccy}, alvo ${nf(e.target)} ${e.ccy}`.replace(/ +(?=,|$)/g, '') + (e.rule ? ` (${e.rule})` : '') });

const money = (v, c, dec = 2) => { try { return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: c, minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v); } catch (_) { return v.toFixed(dec) + ' ' + c; } };
// Orçamentos: avisa quando um sobe de estado (a gastar depressa, perto do limite, passou o limite), uma vez cada em cada período.
// state: { id: { from, v, w, rank } }. Um orçamento novo, ou com outro limite, começa do ponto em que está
const RANK = { ok: 0, pace: 1, near: 2, over: 3 };
function budgets(st, movs, state, today) {
  const next = {}, events = [], w = (st.budgets && st.budgets.warn) || Orc.WARN, base = R.baseCcy(st);
  for (const p of ['m', 'y']) for (const x of Orc.all(st, p, movs, t => t.parts || [t], today, 0)) {
    const b = x.b, was = state && state[b.id], same = was && was.v === b.v && was.w === w, from = same && was.from === x.span.from ? was.rank : 0, rank = RANK[x.state];
    next[b.id] = { from: x.span.from, v: b.v, w, rank: same ? Math.max(from, rank) : rank };
    if (!same || rank <= from || b.mute) continue;
    events.push({ kind: 'orc_' + x.state, ref: b.id, per: p, cat: b.c || '', sub: b.s || '', pct: Math.round(x.pct * 100), spent: x.spent, limit: b.v, proj: x.proj, ccy: base });
  }
  return { state: next, events };
}
// Bancos: um aviso quando a ligação está a chegar ao fim, outro quando faltam dois dias e outro quando acaba
function bankEvents(links, state, days) {
  const next = {}, events = [], N = { '': 0, breve: 1, quase: 2, expirou: 3 };
  for (const l of links) {
    const n = l.daysLeft, ph = l.status === 'expired' || (n != null && n < 0) ? 'expirou' : n == null || n > days ? '' : n <= 2 ? 'quase' : 'breve', k = l.aspsp, was = state ? state[k] || '' : ph;
    if (N[ph] >= N[next[k] || '']) next[k] = ph; if (N[ph] > N[was]) events.push({ kind: 'banco', ref: k, bank: k, phase: ph, days: n });
  }
  return { state: next, events };
}
const uncategorized = movs => movs.filter(t => t.category === R.OUT && t.sub === R.NOCAT && t.how !== 'manual').length;
// Movimentos por rever: avisa quando há pelo menos `min` a mais do que da última vez
function review(n, state, min) { if (state == null || n < state) return { state: n, events: [] }; return n - state >= min ? { state: n, events: [{ kind: 'rever', add: n - state, total: n }] } : { state, events: [] }; }

// o texto de um aviso. hide: sem os valores das contas (os preços dos ativos são públicos e ficam)
function texts(e, hide = false) {
  const k = kindOf(e); if (k === 'alvo') return targetText(e);
  if (k === 'rever') return { title: e.add === 1 ? '1 movimento novo por categorizar' : `${e.add} movimentos novos por categorizar`, body: `Ao todo, tens ${e.total} por rever.` };
  if (k === 'banco') return { title: e.phase === 'expirou' ? `A ligação ao ${e.bank} expirou` : e.days === 0 ? `A ligação ao ${e.bank} expira hoje` : e.days === 1 ? `A ligação ao ${e.bank} expira amanhã` : `A ligação ao ${e.bank} expira daqui a ${e.days} dias`, body: 'Volta a ligar o banco para os movimentos continuarem a entrar.' };
  if (k === 'canal') return { title: `${Envio.NAMES[e.ch]} deixou de aceitar os avisos`, body: 'Desliguei esse canal. Vê o endereço em Definições › Avisos.' };
  const name = e.cat ? (e.sub ? `${e.cat} › ${e.sub}` : e.cat) : 'Todas as despesas', end = e.per === 'y' ? 'no fim do ano' : 'no fim do mês', m = v => money(v, e.ccy), sofar = e.per === 'y' ? 'este ano' : 'este mês';
  if (k === 'orc_over') return { title: `${name}: passaste o limite ${e.per === 'y' ? 'do ano' : 'do mês'}`, body: hide ? `Vais em ${e.pct}% do limite.` : `Gastaste ${m(e.spent)} de ${m(e.limit)} ${sofar}.` };
  if (k === 'orc_near') return { title: `${name}: já gastaste ${e.pct}% do limite ${e.per === 'y' ? 'do ano' : 'do mês'}`, body: hide ? 'Estás perto do limite.' : `Gastaste ${m(e.spent)} de ${m(e.limit)} ${sofar}.` };
  return { title: `${name}: a gastar depressa demais`, body: hide ? `A este ritmo passas o limite ${end}.` : `A este ritmo chegas a ${money(e.proj, e.ccy, 0)} ${end}, acima do limite de ${m(e.limit)}.` };
}
// um exemplo inventado de cada tipo, para experimentar
const SAMPLES = {
  alvo: { name: 'Empresa Exemplo', side: 'buy', type: 'enter', px: 95.2, target: 100, ccy: 'EUR' }, orc_over: { per: 'm', cat: 'Restauração', pct: 104, spent: 208, limit: 200, ccy: 'EUR' }, orc_near: { per: 'm', cat: 'Restauração', pct: 82, spent: 164, limit: 200, ccy: 'EUR' },
  orc_pace: { per: 'm', cat: 'Restauração', pct: 60, spent: 120, limit: 200, proj: 260, ccy: 'EUR' }, rever: { add: 3, total: 5 }, banco: { bank: 'Banco Exemplo', phase: 'breve', days: 7 }, canal: { ch: 'discord' },
};

// banks(u): ligações aos bancos [{ aspsp, daysLeft, status }]; prices(): há cotações?; url: endereço da app, para o aviso abrir a página certa
function create({ readJson, writeJson, userDir, loadState, watch, facts = async () => null, banks = async () => [], prices = () => true, url = '', envio, fetchFn = fetch, now = Date.now }) {
  const file = uid => path.join(userDir(uid), 'alerts.json');
  const load = async uid => { const x = await readJson(file(uid), null) || {}; return { cfg: fill(x.cfg || {}), state: x.state || null, seenState: x.seenState || {}, log: x.log || [], last: x.last || null, local: x.local || 0, error: x.error || '', sendError: x.sendError || '' }; };
  // uma alteração de cada vez por utilizador (a página e a verificação automática gravam o mesmo ficheiro)
  const busy = new Map();
  const lock = (uid, fn) => { const p = (busy.get(uid) || Promise.resolve()).then(fn, fn), t = p.catch(() => {}); busy.set(uid, t); t.then(() => { if (busy.get(uid) === t) busy.delete(uid); }); return p; };
  const pubCfg = c => ({ ...c, ntfy: { on: c.ntfy.on, url: c.ntfy.url, topic: c.ntfy.topic, hasToken: !!c.ntfy.token }, discord: { on: c.discord.on, hasUrl: !!c.discord.url }, pause: { ...c.pause, until: paused(c, now()) ? c.pause.until : null } });
  const pub = x => ({ prices: prices(), cfg: pubCfg(x.cfg), last: x.last, error: x.error || x.sendError, log: x.log.map(e => ({ id: e.id, at: e.at, kind: kindOf(e), sym: e.sym, ref: e.ref, seen: !!e.seen, wait: (e.pending || []).length > 0 && held(x.cfg, e, now()), sent: e.sent || [], failed: e.failed || [], ...texts(e) })) });

  const out = envio || Envio.create({ fetchFn });
  const langOf = settings => I18n.pick(((settings || {}).ui || {}).lang);
  // nomes de categorias por omissão também mudam com a língua da conta
  const said = (e, l, hide) => { const D = (I18n.DICTS[l] || {}).names || {}, t = texts({ ...e, ...(e.cat ? { cat: D[e.cat] || e.cat, sub: D[e.sub] || e.sub } : {}) }, hide); return { title: I18n.msg(l, t.title), body: I18n.msg(l, t.body) }; };
  const link = e => (url ? url + '/#' + KINDS[kindOf(e)].p : '');
  const cut = s => (s.length > 1500 ? s.slice(0, 1499) + '…' : s);
  // junta à lista e marca por onde tem de sair
  function add(x, events) {
    const at = new Date(now()).toISOString(), c = x.cfg;
    const L = events.filter(e => { const k = kindOf(e); return k === 'alvo' || c.kinds[k].on; }).map(e => { const k = c.kinds[kindOf(e)]; return { id: crypto.randomBytes(6).toString('hex'), at, ...e, pending: k.level === 'quiet' ? [] : OUT.filter(h => c[h].on && k.ch[h]) }; });
    x.log = [...L, ...x.log].filter(e => now() - Date.parse(e.at) < KEEP_LOG).slice(0, MAX_LOG); return L.length;
  }
  const waiting = x => x.log.some(e => (e.pending || []).length);
  // Envia o que falta e já pode sair. Mais de três de uma vez pelo mesmo canal vão numa só mensagem. O que falhar tenta-se outra
  // vez nas verificações seguintes, durante um dia a contar da primeira tentativa
  async function deliver(x, l) {
    x.sendError = '';
    for (const h of OUT) {
      const drop = e => { e.pending = e.pending.filter(c => c !== h); }, L = [], k = e => x.cfg.kinds[kindOf(e)];
      for (const e of x.log.slice().reverse()) if ((e.pending || []).includes(h)) {
        if (!x.cfg[h].on || (e.tried && now() - e.tried > RETRY_MS)) { drop(e); continue; }
        if (!held(x.cfg, e, now())) L.push(e);
      }
      const M = L.length > JOIN ? [L] : L.map(e => [e]);
      for (const G of M) {
        const T = G.map(e => said(e, l, x.cfg.hide[h])), many = G.length > 1, m = many ? { title: I18n.msg(l, `${G.length} avisos do Mealheiro`), body: cut(T.map(t => `${t.title}. ${t.body}`).join('\n')) } : T[0];
        m.priority = G.some(e => k(e).level === 'urgent') ? 4 : 3; m.click = many ? (url ? url + '/#/definicoes/avisos' : '') : link(G[0]); m.open = I18n.msg(l, 'Abrir no Mealheiro');
        for (const e of G) e.tried = e.tried || now();
        try { await out.send(h, x.cfg[h], m); for (const e of G) { drop(e); e.sent = [...new Set([...(e.sent || []), h])]; e.failed = (e.failed || []).filter(c => c !== h); } }
        catch (err) {
          for (const e of G) e.failed = [...new Set([...(e.failed || []), h])];
          // o webhook foi apagado: insistir não serve de nada, e o Discord pede que se pare
          if (h === 'discord' && (err.code === 404 || err.code === 401)) { x.cfg.discord.on = false; add(x, [{ kind: 'canal', ref: h, ch: h }]); }
          else x.sendError = `${Envio.NAMES[h]} ${err.message}. Tento outra vez na próxima verificação.`;
          break;
        }
      }
    }
  }
  // grava antes de enviar: se o servidor parar a meio, não repete os avisos todos
  async function flush(uid, x, settings) { await writeJson(file(uid), x); if (waiting(x)) { await deliver(x, langOf(settings)); await writeJson(file(uid), x); } }

  async function checkPrices(x, settings) {
    const W = ((settings || {}).watchlist || []).filter(w => w && w.sym && Invest.targetsOf(w).length), items = {};
    x.error = '';
    try { for (let i = 0; i < W.length; i += 80) Object.assign(items, (await watch({ items: W.slice(i, i + 80).map(w => ({ symbol: w.sym })), refresh: true })).items); }
    catch (e) { x.error = 'Não consegui obter os preços: ' + e.message; }
    const bad = W.filter(w => !items[w.sym] || items[w.sym].error || items[w.sym].stale || !(items[w.sym].prices || []).length).map(w => w.sym);
    if (bad.length && !x.error) x.error = 'Sem preço novo para ' + bad.slice(0, 10).join(', ') + '.';
    const V = {}, noFacts = [];
    for (const w of W) if (Invest.targetsOf(w).some(t => t.m) && !bad.includes(w.sym)) { try { V[w.sym] = ((await facts(settings, w.sym, items[w.sym])) || {}).V; } catch (_) { /* fica sem */ } if (!V[w.sym]) noFacts.push(w.sym); }
    if (noFacts.length && !x.error) x.error = 'Sem contas para os alvos de ' + noFacts.slice(0, 10).join(', ') + '.';
    const r = compare(x.cfg, W, items, x.state, new Date(now()).toISOString().slice(0, 10), V);
    x.state = r.state; x.last = new Date(now()).toISOString(); add(x, r.events.map(e => ({ kind: 'alvo', ...e })));
  }
  // orçamentos, movimentos por rever e bancos: contas feitas com o que está guardado, sem pedir nada a ninguém
  async function checkLocal(u, x, s) {
    const S = x.seenState, st = s.settings || {}, movs = s.settings ? R.movements(st, s.batches) : [], ev = [], step = (k, r) => { S[k] = r.state; ev.push(...r.events); };
    if (s.settings) { step('orc', budgets(st, movs, S.orc || null, localDay(now()))); step('rever', review(uncategorized(movs), S.rever, x.cfg.kinds.rever.min)); }
    try { step('banco', bankEvents(await banks(u), S.banco || null, x.cfg.kinds.banco.days)); } catch (e) { console.error('[avisos]', u.username, e.message); }
    x.local = now(); add(x, ev);
  }
  const run = (u, what) => lock(u.id, async () => {
    const x = await load(u.id), s = await loadState(u);
    if (what.prices && x.cfg.on && prices()) await checkPrices(x, s.settings);
    if (what.local) await checkLocal(u, x, s);
    await flush(u.id, x, s.settings); return pub(x);
  });
  const check = u => run(u, { prices: true, local: true });
  const setConfig = (u, b) => lock(u.id, async () => {
    const x = await load(u.id), was = x.cfg.on; x.cfg = clean(b, x.cfg, now());
    if (x.cfg.on && !was) { x.state = null; x.last = null; }   // ao ligar, parte do ponto em que os preços estão
    await writeJson(file(u.id), x); return pub(x);
  });
  const seen = (u, b) => lock(u.id, async () => { const x = await load(u.id), hit = e => !e.seen && (!b || !b.kind || kindOf(e) === b.kind); if (x.log.some(hit)) { x.log.filter(hit).forEach(e => { e.seen = true; }); await writeJson(file(u.id), x); } return pub(x); });
  // { channel } experimenta um canal; { kind } manda um exemplo desse tipo pelos canais que ele usa
  async function test(u, b) {
    const { cfg } = await load(u.id), l = langOf((await loadState(u)).settings), kind = b && b.kind, ch = b && b.channel;
    if (kind != null && !Object.hasOwn(KINDS, String(kind))) throw new AlertError('Tipo de aviso desconhecido');
    if (kind == null && !OUT.includes(ch)) throw new AlertError('Canal desconhecido');
    const L = kind != null ? OUT.filter(h => cfg[h].on && cfg.kinds[kind].ch[h]) : [ch], e = { kind, ...SAMPLES[kind] };
    if (!L.length) throw new AlertError('Este aviso não tem nenhum canal ligado para experimentar');
    if (kind == null && !(ch === 'ntfy' ? cfg.ntfy.topic : cfg.discord.url)) throw new AlertError('Falta configurar este canal');
    for (const h of L) try { const m = kind != null ? said(e, l, cfg.hide[h]) : { title: I18n.msg(l, 'Aviso de teste do Mealheiro'), body: I18n.msg(l, 'Os avisos do Mealheiro chegam aqui.') }; await out.send(h, cfg[h], { ...m, ...(kind != null ? { priority: cfg.kinds[kind].level === 'urgent' ? 4 : 3, click: link(e), open: I18n.msg(l, 'Abrir no Mealheiro') } : {}) }); } catch (x) { throw new AlertError(Envio.NAMES[h] + ' ' + x.message, 502); }
    return { ok: true };
  }
  // para a app de telemóvel: os avisos dos últimos dias que já podem sair (ela sabe quais já mostrou). kind: só os desse tipo
  async function forPhone(u, settings, kind) {
    const x = await load(u.id), c = x.cfg, l = langOf(settings); if (!c.phone) return [];
    return x.log.filter(e => { const k = kindOf(e); return now() - Date.parse(e.at) < 8 * 864e5 && (!kind || k === kind) && (k !== 'alvo' || c.on) && c.kinds[k].level !== 'quiet' && c.kinds[k].ch.phone && !held(c, e, now()); }).slice(0, 50)
      .map(e => { const t = said(e, l), k = kindOf(e); return { id: e.id, titulo: t.title, texto: t.body, grupo: KINDS[k].group, urgente: c.kinds[k].level === 'urgent', p: KINDS[k].p }; });
  }
  // o que fica quando o utilizador apaga ou restaura os dados: só as definições
  const keep = async uid => { const x = await readJson(file(uid), null); return x && x.cfg ? () => writeJson(file(uid), { cfg: x.cfg }) : async () => {}; };

  let timer = null, running = false;
  async function tick(users) {
    if (running) return; running = true;
    try {
      for (const u of users()) try {
        const x = await load(u.id), t = now(), what = { prices: x.cfg.on && prices() && (!x.last || t - Date.parse(x.last) >= x.cfg.every * 3600e3 - 5 * 60e3), local: t - x.local >= LOCAL_MS || localDay(t) !== localDay(x.local) };
        if (what.prices || what.local || waiting(x)) await run(u, what);
      } catch (e) { console.error('[avisos]', u.username, e.message); }
    } finally { running = false; }
  }
  // os dados mudaram: vê os orçamentos e o resto daqui a pouco, quando as alterações pararem
  const poked = new Map();
  function poke(u, wait = 20e3) { if (!timer) return; clearTimeout(poked.get(u.id)); const t = setTimeout(() => { poked.delete(u.id); run(u, { local: true }).catch(e => console.error('[avisos]', u.username, e.message)); }, wait); t.unref(); poked.set(u.id, t); }
  function start(users) { if (timer) return; setTimeout(() => tick(users), 90e3).unref(); timer = setInterval(() => tick(users), 10 * 60e3); timer.unref(); }
  // webhook do Discord dos avisos, para o relatório mensal o poder usar
  const discord = async uid => (await load(uid)).cfg.discord.url;
  return { discord, status: async u => pub(await load(u.id)), setConfig, check, seen, test, forPhone, keep, tick, poke, start };
}
module.exports = { create, clean, compare, budgets, bankEvents, review, isQuiet, uncategorized, texts, KINDS, SAMPLES, DEF, AlertError };
