'use strict';
// Central de avisos: cada parte da app diz o que aconteceu e aqui decide-se se avisa, por que canais e a que horas.
//   preços-alvo   vai buscar os preços de tempos a tempos e avisa quando um preço entra ou sai de um alvo
//   os outros     os que estão neste ficheiro (orçamentos, bancos e movimentos por rever) e os de server/avisos-tipos.js: vê-se depois de cada alteração aos dados e pelo menos de seis em seis horas
// As definições, o último estado e os avisos ficam em users/<id>/alerts.json e não nas definições da página, para o servidor
// poder gravar sem obrigar as páginas abertas a recarregar.
const path = require('node:path');
const crypto = require('node:crypto');
const Invest = require('../public/invest.js');
const Orc = require('../public/orc.js');
const R = require('./rules.js');
const I18n = require('./i18n.js');
const Envio = require('./envio.js');
const Cal = require('../public/calendario.js');
const Widget = require('./widget.js');
const Push = require('./webpush.js');
const TIPOS = require('./avisos-tipos.js');

const HOURS = [1, 3, 6, 12, 24], MAX_LOG = 200, KEEP_LOG = 90 * 864e5, RETRY_MS = 24 * 3600e3, LOCAL_MS = 6 * 3600e3, JOIN = 3, MAX_EXTRA = 12, MAX_ITEMS = 60;
// os três canais de sempre; os outros destinos podem ser desses tipos ou um browser (web)
const OUT = ['ntfy', 'discord', 'email'], TYPES = [...OUT, 'web'], CH = ['phone', ...OUT], LEVELS = ['urgent', 'normal', 'quiet'], TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
// tipos de aviso. on dos preços-alvo é cfg.on; level: urgent passa o silêncio, normal espera por ele, quiet fica só na app
const all = () => ({ phone: true, ntfy: true, discord: true, email: true });
const KINDS = {
  alvo: { group: 'investimentos', p: '/investimentos/ativos', def: { level: 'urgent', ch: all() } },
  orc_over: { group: 'orcamentos', p: '/resumo/orcamentos', def: { on: true, level: 'normal', ch: all() } },
  orc_near: { group: 'orcamentos', p: '/resumo/orcamentos', def: { on: true, level: 'normal', ch: all() } },
  orc_pace: { group: 'orcamentos', p: '/resumo/orcamentos', def: { on: true, level: 'normal', ch: all() } },
  rever: { group: 'contas', p: '/movimentos/por-rever', def: { on: true, level: 'normal', ch: { phone: true, ntfy: false, discord: false, email: false }, min: 1 } },
  banco: { group: 'sistema', p: '/importar/bancos', def: { on: true, level: 'normal', ch: all(), days: 14 } },
  canal: { group: 'sistema', p: '/definicoes/avisos', def: { on: true, level: 'normal', ch: all() } },
  // o resumo junta os avisos discretos (ou todos) e sai à hora marcada, por isso não espera pelo fim do silêncio
  resumo: { group: 'sistema', p: '/definicoes/avisos', def: { on: false, level: 'normal', ch: { phone: false, ntfy: false, discord: false, email: true }, every: 'day', at: '08:30', wd: 1, all: false } },
};
for (const [k, t] of Object.entries(TIPOS)) KINDS[k] = { group: t.group, p: t.p, def: { ...t.def, ch: all() }, opts: t.opts || [] };
const DEF = { on: false, every: 1, buy: true, sell: true, enter: true, leave: true, gap: 1, phone: true, ntfy: { on: false, url: 'https://ntfy.sh', topic: '', token: '' }, discord: { on: false, url: '' }, email: { on: false, to: '' },
  // outros destinos: [{ id, type, name, on, hide, … }], com os campos do canal a que pertencem
  extra: [],
  // calados: [{ kind, ref, name }], avisos sobre uma coisa só (um orçamento, um ativo) que não se querem
  mute: [],
  kinds: Object.fromEntries(Object.entries(KINDS).map(([k, x]) => [k, x.def])), hide: { ntfy: true, discord: true, email: false },
  quiet: { on: true, from: '23:00', to: '08:00', we: false, wfrom: '23:00', wto: '10:00' }, pause: { until: null, urgent: true } };
class AlertError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

// junta o que está guardado (que pode ser de uma versão mais antiga) com o que falta
const fill = c => ({ ...DEF, ...c, ntfy: { ...DEF.ntfy, ...c.ntfy }, discord: { ...DEF.discord, ...c.discord }, email: { ...DEF.email, ...c.email }, extra: c.extra || [], mute: c.mute || [], hide: { ...DEF.hide, ...c.hide }, quiet: { ...DEF.quiet, ...c.quiet }, pause: { ...DEF.pause, ...c.pause },
  kinds: Object.fromEntries(Object.entries(DEF.kinds).map(([k, d]) => { const x = (c.kinds || {})[k] || {}; return [k, { ...d, ...x, ch: { ...d.ch, ...x.ch } }]; })) });
const obj = v => (v && typeof v === 'object' ? v : {}), flag = (k, s, o) => (typeof s[k] === 'boolean' ? s[k] : !!o[k]);
const str = (v, d, n) => (typeof v === 'string' ? v.trim().slice(0, n) : d), secret = (v, d, n) => (v === null ? '' : str(v, '', n) || d);
// os campos de cada canal, validados. b: o que veio; o: o que estava
const FIELDS = {
  ntfy(b, o) {
    const c = { on: flag('on', b, o), url: str(b.url, o.url || '', 200).replace(/\/+$/, '') || DEF.ntfy.url, topic: str(b.topic, o.topic || '', 64) };
    // a chave guardada só serve para o servidor a que pertence
    c.token = secret(b.token, c.url === o.url ? o.token || '' : '', 200);
    let u = null; try { u = new URL(c.url); } catch (_) { /* fica null */ }
    if (!u || !/^https?:$/.test(u.protocol) || u.username || u.password || /^169\.254\./.test(u.hostname)) throw new AlertError('O endereço do ntfy não é válido (ex.: https://ntfy.sh)');
    if (c.topic && !/^[\w-]{1,64}$/.test(c.topic)) throw new AlertError('O tópico do ntfy só pode ter letras, números, - e _');
    if (/[^\x21-\x7e]/.test(c.token)) throw new AlertError('A chave do ntfy não é válida');
    if (c.on && !c.topic) throw new AlertError('Falta o tópico do ntfy');
    return c;
  },
  discord(b, o) {
    const c = { on: flag('on', b, o), url: secret(b.url, o.url || '', 300) };
    if (c.url && !Envio.DISCORD_RE.test(c.url)) throw new AlertError('O endereço do Discord tem de ser um webhook (https://discord.com/api/webhooks/…)');
    if (c.on && !c.url) throw new AlertError('Falta o endereço do webhook do Discord');
    return c;
  },
  email(b, o) {
    const c = { on: flag('on', b, o), to: str(b.to, o.to || '', 254) };
    if (c.to && !Envio.EMAIL_RE.test(c.to)) throw new AlertError('O endereço de email não é válido');
    if (c.on && !c.to) throw new AlertError('Falta o endereço de email');
    return c;
  },
  // o endereço vem do browser, quando a pessoa aceita os avisos, e depois já não muda
  web(b, o) {
    const s = o.endpoint ? o : obj(b.sub), k = o.endpoint ? o : obj(s.keys), c = { on: flag('on', b, o), endpoint: str(s.endpoint, '', 1000), p256dh: str(k.p256dh, '', 100), auth: str(k.auth, '', 40) };
    if (!Push.valid(c)) throw new AlertError('Este browser usa um serviço de avisos que não conheço');
    return c;
  },
};
const ready = (type, c) => !!(type === 'ntfy' ? c.topic : type === 'email' ? c.to : type === 'web' ? c.endpoint : c.url);
// a lista nova diz que destinos ficam; { id } sozinho deixa esse como estava
function extras(L, old) {
  if (!Array.isArray(L)) return old; if (L.length > MAX_EXTRA) throw new AlertError('Já tens o número máximo de destinos');
  return L.map(obj).map(b => {
    const o = old.find(x => x.id === b.id) || { type: b.type, hide: b.type !== 'email' && b.type !== 'web' }; if (!TYPES.includes(o.type)) throw new AlertError('Canal desconhecido');
    const name = str(b.name, o.name || '', 30); if (!name) throw new AlertError('Dá um nome a este destino');
    return { id: o.id || 'x' + crypto.randomBytes(5).toString('hex'), type: o.type, name, hide: flag('hide', b, o), ...FIELDS[o.type](b, o) };
  }).filter((x, i, A) => A.findIndex(y => y.id === x.id || (x.endpoint && y.endpoint === x.endpoint)) === i);
}
// todos os destinos para onde se envia: os três canais e os outros
const dests = c => [...OUT.map(h => ({ id: h, type: h, name: '', c: c[h], hide: c.hide[h] })), ...c.extra.map(x => ({ id: x.id, type: x.type, name: x.name, c: x, hide: x.hide }))];

// opções de um tipo de aviso, conforme a sua descrição
const option = (o, v, old) => (o.type === 'rules' ? (Array.isArray(v) ? o.clean(v) : old) : o.type === 'flag' ? (typeof v === 'boolean' ? v : old) : o.type === 'sel' ? (o.vals.some(x => x[0] === v) ? v : old) : o.type === 'cat' ? str(v, '', 80) || old
  : typeof v === 'number' && v >= o.min && v <= o.max && (!o.int || Number.isInteger(v)) ? v : old);

// valida o que a página envia; o que falta fica como estava. A chave do ntfy e o webhook do Discord não voltam para a página:
// se não vierem ficam os que estavam, e null apaga-os
function clean(b, old = DEF, now = Date.now()) {
  b = obj(b); old = fill(old); const bool = (k, s = b, o = old) => flag(k, s, o), int = (v, d, a, z) => (Number.isInteger(v) && v >= a && v <= z ? v : d), time = (k, s, o) => (TIME_RE.test(s[k]) ? s[k] : o[k]);
  const q = obj(b.quiet), oq = old.quiet, p = obj(b.pause), extra = extras(b.extra, old.extra), ids = [...CH, ...extra.map(x => x.id)];
  // um browser acabado de ligar recebe o mesmo que o telemóvel; os outros destinos começam sem nada
  const fresh = new Set(extra.filter(x => x.type === 'web' && !old.extra.some(o => o.id === x.id)).map(x => x.id));
  return { on: bool('on'), every: HOURS.includes(+b.every) ? +b.every : old.every, buy: bool('buy'), sell: bool('sell'), enter: bool('enter'), leave: bool('leave'),
    gap: b.gap != null && +b.gap >= 0 && +b.gap <= 20 ? +b.gap : old.gap, phone: bool('phone'), mute: old.mute, ...Object.fromEntries(OUT.map(h => [h, FIELDS[h](obj(b[h]), old[h])])), extra,
    kinds: Object.fromEntries(Object.keys(KINDS).map(k => { const x = obj(obj(b.kinds)[k]), o = old.kinds[k]; return [k, { ...(k === 'alvo' ? {} : { on: bool('on', x, o) }), level: k !== 'resumo' && LEVELS.includes(x.level) ? x.level : o.level, ch: Object.fromEntries(ids.map(h => [h, bool(h, obj(x.ch), fresh.has(h) ? { [h]: o.ch.phone } : o.ch)])),
      ...(o.min ? { min: int(x.min, o.min, 1, 500) } : {}), ...(o.days ? { days: int(x.days, o.days, 1, 14) } : {}),
      ...Object.fromEntries((KINDS[k].opts || []).map(op => [op.k, option(op, x[op.k], o[op.k])])),
      ...(k === 'resumo' ? { every: ['day', 'week'].includes(x.every) ? x.every : o.every, at: time('at', x, o), wd: int(x.wd, o.wd, 0, 6), all: bool('all', x, o) } : {}) }]; })),
    hide: Object.fromEntries(OUT.map(h => [h, bool(h, obj(b.hide), old.hide)])),
    quiet: { on: bool('on', q, oq), from: time('from', q, oq), to: time('to', q, oq), we: bool('we', q, oq), wfrom: time('wfrom', q, oq), wto: time('wto', q, oq) },
    pause: { until: p.until === null ? null : typeof p.until === 'string' && Date.parse(p.until) > now && Date.parse(p.until) < now + 31 * 864e5 ? new Date(p.until).toISOString() : old.pause.until, urgent: bool('urgent', p, old.pause) } };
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
const held = (c, e, t) => { if (e.kind === 'resumo') return paused(c, t); const l = c.kinds[kindOf(e)].level; return l === 'urgent' ? paused(c, t) && !c.pause.urgent : paused(c, t) || isQuiet(c.quiet, t); };
// a última hora marcada para o resumo, que já passou
function digestSlot(k, t) { const [h, m] = k.at.split(':').map(Number), d = new Date(t), w = k.every === 'week'; d.setHours(h, m, 0, 0); if (w) d.setDate(d.getDate() - (d.getDay() - k.wd + 7) % 7); if (+d > t) d.setDate(d.getDate() - (w ? 7 : 1)); return +d; }
const refOf = e => String((kindOf(e) === 'alvo' ? e.sym : e.ref) || '');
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
  if (e.again) { const t = texts({ ...e, again: false }, hide); return { title: 'Lembrete: ' + t.title, body: t.body }; }
  const k = kindOf(e); if (k === 'alvo') return targetText(e);
  if (k === 'rever') return { title: e.add === 1 ? '1 movimento novo por categorizar' : `${e.add} movimentos novos por categorizar`, body: `Ao todo, tens ${e.total} por rever.` };
  if (k === 'banco') return { title: e.phase === 'expirou' ? `A ligação ao ${e.bank} expirou` : e.days === 0 ? `A ligação ao ${e.bank} expira hoje` : e.days === 1 ? `A ligação ao ${e.bank} expira amanhã` : `A ligação ao ${e.bank} expira daqui a ${e.days} dias`, body: 'Volta a ligar o banco para os movimentos continuarem a entrar.' };
  if (k === 'canal') return { title: `${e.name ? `«${e.name}»` : Envio.NAMES[e.ch]} deixou de aceitar os avisos`, body: e.ch === 'web' ? 'Desliguei esse canal. Volta a ligá-lo em Definições › Avisos.' : 'Desliguei esse canal. Vê o endereço em Definições › Avisos.' };
  if (k === 'resumo') return { title: `Resumo ${e.per === 'week' ? 'da semana' : 'do dia'}: ${e.n === 1 ? '1 aviso' : `${e.n} avisos`}`, body: '' };   // as linhas são os avisos de e.items
  if (Object.hasOwn(TIPOS, k)) return TIPOS[k].say(e, hide, (v, dec) => money(v, e.ccy, dec));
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
for (const [k, t] of Object.entries(TIPOS)) SAMPLES[k] = t.sample;
SAMPLES.resumo = { per: 'day', n: 2, items: [{ kind: 'orc_near', ...SAMPLES.orc_near }, { kind: 'rever', ...SAMPLES.rever }] };

// banks(u): ligações aos bancos [{ aspsp, daysLeft, status }]; prices(): há cotações?; url: endereço da app, para o aviso abrir a página certa
function create({ readJson, writeJson, userDir, loadState, watch, facts = async () => null, banks = async () => [], links = async () => [], calendar = async () => null, news = async () => null, sec = async () => true, prices = () => true, url = '', envio, fetchFn = fetch, now = Date.now }) {
  const file = uid => path.join(userDir(uid), 'alerts.json');
  const load = async uid => { const x = await readJson(file(uid), null) || {}; return { cfg: fill(x.cfg || {}), state: x.state || null, seenState: x.seenState || {}, log: x.log || [], last: x.last || null, local: x.local || 0, digest: x.digest || 0, asked: x.asked || {}, error: x.error || '', sendError: x.sendError || '' }; };
  // uma alteração de cada vez por utilizador (a página e a verificação automática gravam o mesmo ficheiro)
  const busy = new Map();
  const lock = (uid, fn) => { const p = (busy.get(uid) || Promise.resolve()).then(fn, fn), t = p.catch(() => {}); busy.set(uid, t); t.then(() => { if (busy.get(uid) === t) busy.delete(uid); }); return p; };
  const pubCfg = c => ({ ...c, ntfy: { on: c.ntfy.on, url: c.ntfy.url, topic: c.ntfy.topic, hasToken: !!c.ntfy.token }, discord: { on: c.discord.on, hasUrl: !!c.discord.url }, extra: c.extra.map(({ token, url, endpoint, p256dh, auth, ...x }) => ({ ...x, ...(x.type === 'ntfy' ? { url, hasToken: !!token } : x.type === 'discord' ? { hasUrl: !!url } : x.type === 'web' ? { fp: Push.finger(endpoint) } : {}) })), pause: { ...c.pause, until: paused(c, now()) ? c.pause.until : null } });
  // a descrição dos tipos, para a página os desenhar
  const catalog = Object.entries(TIPOS).map(([k, t]) => ({ k, sec: t.sec, p: t.p, title: t.title, text: t.text, off: { quotes: 'prices', news: 'sec' }[t.needs] || '', opts: (t.opts || []).map(({ clean: _, ...o }) => ({ ...o, ...(o.vals ? { vals: o.vals.map(([v, text]) => ({ v, text })) } : {}) })) }));
  const pub = x => ({ prices: prices(), tipos: catalog, cfg: pubCfg(x.cfg), last: x.last, error: x.error || x.sendError, log: x.log.map(e => ({ id: e.id, at: e.at, kind: kindOf(e), sym: e.sym, ref: e.ref, p: KINDS[kindOf(e)].p, can: !!refOf(e), seen: !!e.seen, wait: (e.pending || []).length > 0 && held(x.cfg, e, now()), sent: e.sent || [], failed: e.failed || [], remind: e.remind || null, ...(e.items ? { items: e.items.map(i => ({ title: texts(i).title })) } : {}), ...texts(e) })) });

  const out = envio || Envio.create({ fetchFn });
  // mail: o administrador já configurou o servidor de email?
  const show = async x => ({ ...pub(x), mail: !!(envio && await envio.mail()), sec: await sec(), pushKey: envio && envio.pushKey ? await envio.pushKey() : '' });
  const langOf = settings => I18n.pick(((settings || {}).ui || {}).lang);
  // nomes de categorias por omissão também mudam com a língua da conta
  const said = (e, l, hide) => { const D = (I18n.DICTS[l] || {}).names || {}; if (e.items) return { title: I18n.msg(l, texts(e).title), body: e.items.map(i => { const t = said(i, l, hide); return `• ${t.title}. ${t.body}`; }).join('\n') + (e.n > e.items.length ? '\n…' : '') };
    const t = texts({ ...e, ...(e.cat ? { cat: D[e.cat] || e.cat, sub: D[e.sub] || e.sub } : {}) }, hide); return { title: I18n.msg(l, t.title), body: I18n.msg(l, t.body) }; };
  // a que é que o aviso pertence, para se poder calar só isso
  const muted = (c, e) => { const r = refOf(e); return !!r && c.mute.some(m => m.kind === kindOf(e) && m.ref === r); };
  const link = e => (url ? url + '/#' + KINDS[kindOf(e)].p : '');
  const cut = s => (s.length > 1500 ? s.slice(0, 1499) + '…' : s);
  // junta à lista e marca por onde tem de sair
  function add(x, events) {
    const at = new Date(now()).toISOString(), c = x.cfg;
    const L = events.filter(e => { const k = kindOf(e); return (k === 'alvo' || c.kinds[k].on) && !muted(c, e); }).map(e => { const k = c.kinds[kindOf(e)]; return { id: crypto.randomBytes(6).toString('hex'), at, ...e, pending: k.level === 'quiet' ? [] : dests(c).filter(d => d.c.on && k.ch[d.id]).map(d => d.id) }; });
    x.log = [...L, ...x.log].filter(e => now() - Date.parse(e.at) < KEEP_LOG).slice(0, MAX_LOG); return L.length;
  }
  const bare = ({ id, at, pending, seen, sent, failed, tried, remind, again, ...e }) => e;
  const digestDue = x => { const k = x.cfg.kinds.resumo; return k.on && x.digest < digestSlot(k, now()); }, remindDue = x => x.log.some(e => e.remind && e.remind <= now());
  // o resumo: o que ficou na lista desde o anterior. Se não houver nada, não sai
  function digest(x) {
    const k = x.cfg.kinds.resumo, L = x.log.filter(e => Date.parse(e.at) > x.digest && kindOf(e) !== 'resumo' && (k.all || x.cfg.kinds[kindOf(e)].level === 'quiet')); x.digest = now();
    if (L.length) add(x, [{ kind: 'resumo', per: k.every, n: L.length, items: L.slice(0, MAX_ITEMS).map(bare), seen: true }]);
  }
  const reminders = x => { const L = x.log.filter(e => e.remind && e.remind <= now()); for (const e of L) delete e.remind; add(x, L.map(e => ({ ...bare(e), again: true }))); };
  const waiting = x => x.log.some(e => (e.pending || []).length);
  // Envia o que falta e já pode sair. Mais de três de uma vez pelo mesmo canal vão numa só mensagem. O que falhar tenta-se outra
  // vez nas verificações seguintes, durante um dia a contar da primeira tentativa
  async function deliver(x, l) {
    x.sendError = ''; const D = dests(x.cfg); for (const e of x.log) if ((e.pending || []).length) e.pending = e.pending.filter(h => D.some(d => d.id === h));   // destinos apagados
    for (const { id: h, type, name, c, hide } of D) {
      const drop = e => { e.pending = e.pending.filter(i => i !== h); }, L = [], k = e => x.cfg.kinds[kindOf(e)];
      for (const e of x.log.slice().reverse()) if ((e.pending || []).includes(h)) {
        if (!c.on || (e.tried && now() - e.tried > RETRY_MS)) { drop(e); continue; }
        if (!held(x.cfg, e, now())) L.push(e);
      }
      const one = L.filter(e => e.items), some = L.filter(e => !e.items), M = [...(some.length > JOIN ? [some] : some.map(e => [e])), ...one.map(e => [e])], fit = type === 'email' ? v => v : cut;
      for (const G of M) {
        const T = G.map(e => said(e, l, hide)), many = G.length > 1, m = many ? { title: I18n.msg(l, `${G.length} avisos do Mealheiro`), body: fit(T.map(t => `${t.title}. ${t.body}`).join('\n')) } : { title: T[0].title, body: fit(T[0].body) };
        m.priority = G.some(e => k(e).level === 'urgent') ? 4 : 3; m.click = many ? (url ? url + '/#/definicoes/avisos' : '') : link(G[0]); m.open = I18n.msg(l, 'Abrir no Mealheiro'); m.path = many ? '/definicoes/avisos' : KINDS[kindOf(G[0])].p; m.tag = G[0].id;
        for (const e of G) e.tried = e.tried || now();
        try { await out.send(type, c, m); for (const e of G) { drop(e); e.sent = [...new Set([...(e.sent || []), h])]; e.failed = (e.failed || []).filter(i => i !== h); } }
        catch (err) {
          for (const e of G) e.failed = [...new Set([...(e.failed || []), h])];
          // o webhook foi apagado, ou o browser deixou de aceitar avisos: insistir não serve de nada, e o Discord pede que se pare
          if ((type === 'discord' && (err.code === 404 || err.code === 401)) || (type === 'web' && (err.code === 404 || err.code === 410))) { c.on = false; add(x, [{ kind: 'canal', ref: h, ch: type, ...(name ? { name } : {}) }]); }
          else x.sendError = `${Envio.NAMES[type]} ${err.message}. Tento outra vez na próxima verificação.`;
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
    if (s.settings) ev.push(...await checkTypes(u, x, s, st, movs));
    x.local = now(); add(x, ev);
  }
  const HOUR = 3600e3, uses = (c, need) => Object.keys(TIPOS).filter(k => TIPOS[k].needs === need && c.kinds[k].on);
  const quotesDue = x => prices() && uses(x.cfg, 'quotes').length > 0 && now() - (x.asked.quotes || 0) >= HOUR - 5 * 60e3;
  const newsDue = x => uses(x.cfg, 'news').length > 0 && now() - (x.asked.news || 0) >= 3 * HOUR - 5 * 60e3;
  // os tipos de server/avisos-tipos.js. Um que falhe não estraga os outros; desligado esquece o estado, para ao ligar partir do que há
  async function checkTypes(u, x, s, st, movs) {
    const S = x.seenState, c = x.cfg.kinds, today = localDay(now()), ev = []; let vals = null;
    const P = Invest.portfolio(st, R.mergedRows(s.batches).filter(r => r.src === 'degiro'), { today }), C = { st, movs, P, today, now: now(), base: R.baseCcy(st), values: () => vals || (vals = Widget.accountValues(st, movs, P)), parts: t => { const L = (t.parts || []).filter(p => p.category !== 'Transferências'); return L.length ? L : null; } };
    const got = {
      quotes: async () => { if (!quotesDue(x)) return false; x.asked.quotes = now(); C.quotes = {}; const L = [...new Set(uses(x.cfg, 'quotes').flatMap(k => TIPOS[k].symbols(C, c[k])))]; for (let i = 0; i < L.length; i += 80) Object.assign(C.quotes, (await watch({ items: L.slice(i, i + 80).map(symbol => ({ symbol })), refresh: true })).items); return true; },
      cal: async () => { if (x.asked.cal === today) return false; const d = await calendar(u); if (!d) return false; if (!d.busy) x.asked.cal = today; C.cal = Cal.build(st, Cal.titles(st, P.positions), d.items, { today, eurusd: st.eurusd }).ev; return true; },
      // enquanto faltar ler alguma coisa volta-se cá na passagem seguinte, sem esperar pelas três horas
      news: async () => { if (!newsDue(x)) return false; const d = await news(u).catch(e => { if (e.need) return null; throw e; }); if (!d) { x.asked.news = now(); return false; } if (!d.left) x.asked.news = now(); C.news = d; return true; },
      links: async () => { C.links = await links(u); return true; },
    }, have = {};
    for (const [k, t] of Object.entries(TIPOS)) {
      if (!t.run) continue; if (!c[k].on) { delete S[k]; continue; }
      try { if (t.needs && !(await (have[t.needs] = have[t.needs] || got[t.needs]()))) continue; const r = t.run(C, S[k] || null, c[k]); S[k] = r.state; ev.push(...r.events.map(e => ({ ...e, kind: k }))); }
      catch (e) { console.error('[avisos]', u.username, k, e.message); }
    }
    return ev;
  }
  // um aviso que vem de outra parte do servidor
  const push = (u, kind, e) => lock(u.id, async () => { const x = await load(u.id); add(x, [{ ...e, kind }]); await flush(u.id, x, (await loadState(u)).settings); });
  const run = (u, what) => lock(u.id, async () => {
    const x = await load(u.id), s = await loadState(u);
    if (what.prices && x.cfg.on && prices()) await checkPrices(x, s.settings);
    if (what.local) await checkLocal(u, x, s);
    reminders(x); if (digestDue(x)) digest(x);
    await flush(u.id, x, s.settings); return show(x);
  });
  const check = u => run(u, { prices: true, local: true });
  const setConfig = (u, b) => lock(u.id, async () => {
    const x = await load(u.id), was = x.cfg.on, dig = x.cfg.kinds.resumo.on; x.cfg = clean(b, x.cfg, now());
    if (x.cfg.on && !was) { x.state = null; x.last = null; }   // ao ligar, parte do ponto em que os preços estão
    if (x.cfg.kinds.resumo.on && !dig) x.digest = now();   // o primeiro resumo só leva o que vier a partir daqui
    await writeJson(file(u.id), x); poke(u, 5e3); return show(x);   // o que se ligou agora fica já com o seu ponto de partida
  });
  const seen = (u, b) => lock(u.id, async () => { const x = await load(u.id), hit = e => !e.seen && (!b || !b.kind || kindOf(e) === b.kind); if (x.log.some(hit)) { x.log.filter(hit).forEach(e => { e.seen = true; }); await writeJson(file(u.id), x); } return show(x); });
  // «lembrar amanhã»: o aviso volta a sair amanhã às 9h. { id, off } desiste
  const remind = (u, b) => lock(u.id, async () => {
    const x = await load(u.id), e = x.log.find(e => e.id === (b && b.id)); if (!e || e.items) throw new AlertError('Esse aviso já não existe', 404);
    if (b.off) delete e.remind; else { const d = new Date(now()); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); e.remind = +d; e.seen = true; }
    await writeJson(file(u.id), x); return show(x);
  });
  // «não avisar mais disto»: { id } de um aviso da lista, ou { kind, ref, off } para voltar a avisar
  const mute = (u, b) => lock(u.id, async () => {
    const x = await load(u.id), M = x.cfg.mute, e = b && b.id ? x.log.find(e => e.id === b.id) : null; if (b && b.id && (!e || !refOf(e))) throw new AlertError('Esse aviso já não existe', 404);
    if (e) { const k = kindOf(e), ref = refOf(e); if (!M.some(m => m.kind === k && m.ref === ref)) M.push({ kind: k, ref, name: String(e.name || e.bank || (e.cat ? e.sub || e.cat : 'Todas as despesas')).slice(0, 60) }); x.log.filter(y => kindOf(y) === k && refOf(y) === ref).forEach(y => { y.seen = true; y.pending = []; delete y.remind; }); if (M.length > 200) M.shift(); }
    else x.cfg.mute = M.filter(m => !(b && m.kind === b.kind && m.ref === b.ref));
    await writeJson(file(u.id), x); return show(x);
  });
  // { channel } experimenta um canal; { kind } manda um exemplo desse tipo pelos canais que ele usa
  async function test(u, b) {
    const { cfg } = await load(u.id), l = langOf((await loadState(u)).settings), kind = b && b.kind, D = dests(cfg), ch = D.find(d => d.id === (b && b.channel));
    if (kind != null && !Object.hasOwn(KINDS, String(kind))) throw new AlertError('Tipo de aviso desconhecido');
    if (kind == null && !ch) throw new AlertError('Canal desconhecido');
    const L = kind != null ? D.filter(d => d.c.on && cfg.kinds[kind].ch[d.id]) : [ch], e = { kind, ...SAMPLES[kind] };
    if (!L.length) throw new AlertError('Este aviso não tem nenhum canal ligado para experimentar');
    if (kind == null && !ready(ch.type, ch.c)) throw new AlertError('Falta configurar este canal');
    for (const d of L) try { const m = kind != null ? said(e, l, d.hide) : { title: I18n.msg(l, 'Aviso de teste do Mealheiro'), body: I18n.msg(l, 'Os avisos do Mealheiro chegam aqui.') }; await out.send(d.type, d.c, { ...m, ...(kind != null ? { priority: cfg.kinds[kind].level === 'urgent' ? 4 : 3, click: link(e), path: KINDS[kind].p, open: I18n.msg(l, 'Abrir no Mealheiro') } : {}) }); } catch (x) { throw new AlertError(Envio.NAMES[d.type] + ' ' + x.message, 502); }
    return { ok: true };
  }
  // para a app de telemóvel: os avisos dos últimos dias que já podem sair (ela sabe quais já mostrou). kind: só os desse tipo
  async function forPhone(u, settings, kind) {
    const x = await load(u.id), c = x.cfg, l = langOf(settings); if (!c.phone) return [];
    return x.log.filter(e => { const k = kindOf(e); return now() - Date.parse(e.at) < 8 * 864e5 && (!kind || k === kind) && (k !== 'alvo' || c.on) && c.kinds[k].level !== 'quiet' && c.kinds[k].ch.phone && !held(c, e, now()); }).slice(0, 50)
      .map(e => { const t = said(e, l), k = kindOf(e); return { id: e.id, titulo: t.title, texto: cut(t.body), grupo: KINDS[k].group, urgente: c.kinds[k].level === 'urgent', p: KINDS[k].p }; });
  }
  // o que fica quando o utilizador apaga ou restaura os dados: só as definições
  const keep = async uid => { const x = await readJson(file(uid), null); return x && x.cfg ? () => writeJson(file(uid), { cfg: x.cfg }) : async () => {}; };

  let timer = null, running = false;
  async function tick(users) {
    if (running) return; running = true;
    try {
      for (const u of users()) try {
        const x = await load(u.id), t = now(), what = { prices: x.cfg.on && prices() && (!x.last || t - Date.parse(x.last) >= x.cfg.every * 3600e3 - 5 * 60e3), local: quotesDue(x) || newsDue(x) || t - x.local >= LOCAL_MS || localDay(t) !== localDay(x.local) };
        if (what.prices || what.local || waiting(x) || remindDue(x) || digestDue(x)) await run(u, what);
      } catch (e) { console.error('[avisos]', u.username, e.message); }
    } finally { running = false; }
  }
  // os dados mudaram: vê os orçamentos e o resto daqui a pouco, quando as alterações pararem
  const poked = new Map();
  function poke(u, wait = 20e3) { if (!timer) return; clearTimeout(poked.get(u.id)); const t = setTimeout(() => { poked.delete(u.id); run(u, { local: true }).catch(e => console.error('[avisos]', u.username, e.message)); }, wait); t.unref(); poked.set(u.id, t); }
  function start(users) { if (timer) return; setTimeout(() => tick(users), 90e3).unref(); timer = setInterval(() => tick(users), 10 * 60e3); timer.unref(); }
  // webhook do Discord dos avisos, para o relatório mensal o poder usar
  const discord = async uid => (await load(uid)).cfg.discord.url;
  return { discord, status: async u => show(await load(u.id)), setConfig, check, seen, remind, mute, push, test, forPhone, keep, tick, poke, start };
}
module.exports = { create, clean, compare, budgets, bankEvents, review, isQuiet, digestSlot, uncategorized, texts, KINDS, SAMPLES, DEF, AlertError };
