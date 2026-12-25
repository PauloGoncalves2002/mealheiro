'use strict';
// Cotações diárias do Yahoo Finance (os mesmos endpoints que a biblioteca Python yfinance usa), com cache
// em DATA_DIR/cache/yahoo. É uma API não oficial: quando falha, devolve o que estiver em cache e diz o erro.
// Os dados de mercado são públicos, por isso a cache é partilhada por todos os utilizadores.

const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const DAY = 864e5;
const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const SYM_RE = /^[A-Za-z0-9.\-=^&]{1,25}$/;
const CCY_RE = /^[A-Z]{3}$/;
// moedas que o Yahoo dá em centésimos
const MINOR = { GBp: ['GBP', 100], GBX: ['GBP', 100], ZAc: ['ZAR', 100], ILA: ['ILS', 100] };
// sufixos do Yahoo para os códigos de bolsa que aparecem no CSV da DEGIRO (bolsa de referência e local de execução)
const EX_SUFFIX = {
  XET: 'DE', XETA: 'DE', XETR: 'DE', GER: 'DE', TDG: 'DE', FRA: 'F', XFRA: 'F',
  EAM: 'AS', XAMS: 'AS', AEB: 'AS', EPA: 'PA', XPAR: 'PA', MIL: 'MI', XMIL: 'MI', ETFP: 'MI',
  LSE: 'L', XLON: 'L', BME: 'MC', MAD: 'MC', XMAD: 'MC', EBR: 'BR', XBRU: 'BR', ELI: 'LS', XLIS: 'LS',
  SWX: 'SW', XSWX: 'SW', VIE: 'VI', XWBO: 'VI', HEL: 'HE', XHEL: 'HE', OMX: 'ST', XSTO: 'ST',
  CSE: 'CO', XCSE: 'CO', OSL: 'OL', XOSL: 'OL', WSE: 'WA', XWAR: 'WA', ISE: 'IR', XDUB: 'IR',
  TSE: 'TO', XTSE: 'TO', ASX: 'AX', XASX: 'AX', HKS: 'HK', XHKG: 'HK', TKS: 'T', XTKS: 'T',
  NDQ: '', NSY: '', NYS: '', XNAS: '', XNYS: '', ARCX: '', BATS: '', NAS: '', NYSE: '',
};
const EUR_SUFFIX = ['DE', 'AS', 'PA', 'MI', 'MC', 'BR', 'LS', 'F', 'VI', 'HE', 'IR'];

function create(opts) {
  const dir = path.join(opts.dataDir, 'cache', 'yahoo');
  const base = (opts.base || '').replace(/\/+$/, '');
  const hosts = base ? { q1: base, q2: base, fc: base + '/fc' } : { q1: 'https://query1.finance.yahoo.com', q2: 'https://query2.finance.yahoo.com', fc: 'https://fc.yahoo.com/' };
  const ttl = (opts.ttlHours > 0 ? opts.ttlHours : 6) * 3600e3;
  const searchTtl = 30 * DAY;
  const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
  const busy = new Map();

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const wait = opts.wait || sleep;
  // ---------- registo (para Definições › Cotações e para os logs do contentor) ----------
  const LOG = [];
  const mask = u => String(u).replace(/([?&]crumb=)[^&]*/, '$1…');
  function note(e) {
    LOG.unshift({ at: new Date().toISOString(), ...e, url: e.url ? mask(e.url) : undefined });
    if (LOG.length > 150) LOG.length = 150;
    if (e.status !== 200 && !opts.quiet) console.warn(`[yahoo] ${e.kind} ${e.status || 'erro'} ${e.ms != null ? e.ms + 'ms ' : ''}${e.url ? mask(e.url) : ''}${e.note ? ' · ' + e.note : ''}`);
  }
  async function snippet(r) { try { return (await r.text()).replace(/\s+/g, ' ').slice(0, 200); } catch (_) { return ''; } }
  const hdrs = r => ['retry-after', 'content-type', 'server'].map(h => r.headers.get(h) ? h + ': ' + r.headers.get(h) : '').filter(Boolean).join(' · ');
  // Maneiras de falar com o Yahoo, por ordem. A que resultar fica a primeira a tentar.
  const PROFILES = [
    // o Yahoo recusa (429) o user-agent completo de browser vindo de um servidor, mas aceita o curto
    { id: 'ua-curto', ua: 'Mozilla/5.0', session: false },
    { id: 'browser+sessao', ua: UA, session: true },
    { id: 'curl', ua: 'curl/8.5.0', session: false },
  ];
  let prof = 0;

  // Sessão como a do yfinance: cookie de fc.yahoo.com e «crumb» de /v1/test/getcrumb.
  let sess = null;
  async function session(renew) {
    if (sess && !renew && Date.now() - sess.at < 6 * 3600e3) return sess;
    const s = { cookie: '', crumb: '', at: Date.now() };
    let t0 = Date.now();
    try {
      const r = await fetch(hosts.fc, { headers: { 'User-Agent': UA }, redirect: 'manual', signal: AbortSignal.timeout(10000) });
      const set = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || ''];
      s.cookie = set.map(c => c.split(';')[0]).filter(c => c.includes('=')).join('; ');
      note({ kind: 'sessão', url: hosts.fc, status: r.status === 404 && s.cookie ? 200 : r.status, ms: Date.now() - t0, note: s.cookie ? 'cookie recebido' : 'sem cookie' });
      if (s.cookie) {
        t0 = Date.now();
        const c = await fetch(hosts.q1 + '/v1/test/getcrumb', { headers: { 'User-Agent': UA, Cookie: s.cookie }, signal: AbortSignal.timeout(10000) });
        const t = (await c.text()).trim();
        if (c.ok && t && t.length < 40 && !/[<{\s]/.test(t)) s.crumb = t;
        note({ kind: 'crumb', url: hosts.q1 + '/v1/test/getcrumb', status: c.status, ms: Date.now() - t0, note: s.crumb ? 'crumb recebido' : t.slice(0, 120) });
      }
    } catch (e) { note({ kind: 'sessão', url: hosts.fc, status: 0, ms: Date.now() - t0, note: String(e.cause && e.cause.code || e.message) }); }
    return (sess = s);
  }
  // Um pedido de cada vez, com um pequeno intervalo (o Yahoo corta rajadas). Depois de um 429 que não passa
  // com novas tentativas, pára uns minutos em vez de insistir (e piorar o bloqueio). «Atualizar cotações»
  // (force) passa por cima da pausa se já passou um minuto.
  let chain = Promise.resolve(), lastAt = 0, blockedUntil = 0, blockedAt = 0;
  const gap = opts.gapMs != null ? opts.gapMs : 400;
  async function attempt(host, pathq, params, p, kind) {
    const since = Date.now() - lastAt; if (since < gap) await wait(gap - since);
    const s = p.session ? await session(false) : { cookie: '', crumb: '' };
    const q = new URLSearchParams(params); if (s.crumb) q.set('crumb', s.crumb);
    const url = host + pathq + '?' + q, t0 = Date.now();
    lastAt = t0;
    try {
      const r = await fetch(url, { headers: { 'User-Agent': p.ua, Accept: 'application/json', ...(s.cookie ? { Cookie: s.cookie } : {}) }, signal: AbortSignal.timeout(15000) });
      const ms = Date.now() - t0;
      if (r.ok) { note({ kind, url, status: r.status, ms, note: p.id }); return { r }; }
      note({ kind, url, status: r.status, ms, note: p.id + ' · ' + [hdrs(r), await snippet(r)].filter(Boolean).join(' · ') });
      return { status: r.status };
    } catch (e) {
      const why = String(e.cause && e.cause.code || e.message);
      note({ kind, url, status: 0, ms: Date.now() - t0, note: p.id + ' · ' + why });
      return { status: 0, why };
    }
  }
  function getJson(pathq, params, force) {
    const job = chain.then(async () => {
      if (Date.now() < blockedUntil && !(force && Date.now() - blockedAt > 60e3)) {
        throw new Error(`O Yahoo está a limitar os pedidos (429); a app volta a tentar às ${new Date(blockedUntil).toISOString().slice(11, 16)} UTC`);
      }
      blockedUntil = 0;
      const delays = opts.retryMs || [0, 2000, 6000];
      const kind = pathq.includes('/chart/') ? 'cotação' : 'pesquisa';
      let last = null;
      for (let i = 0; i < delays.length; i++) {
        if (delays[i]) await wait(delays[i]);
        const pi = (prof + i) % PROFILES.length, host = i % 2 ? hosts.q2 : hosts.q1;
        const a = await attempt(host, pathq, params, PROFILES[pi], kind);
        if (a.r) { prof = pi; return a.r.json(); }
        last = a.status ? new Error('Yahoo respondeu ' + a.status + (a.status === 429 ? ' (demasiados pedidos)' : '')) : new Error('Yahoo inacessível: ' + a.why);
        if (a.status === 404 || a.status === 400 || a.status === 422) throw last;
        if (a.status === 401 || a.status === 403) sess = null;
      }
      if (/ 429/.test(last.message)) { blockedAt = Date.now(); blockedUntil = blockedAt + (opts.blockMs != null ? opts.blockMs : 5 * 60e3); note({ kind: 'pausa', status: 429, note: 'sem pedidos ao Yahoo até ' + new Date(blockedUntil).toISOString() }); }
      throw last;
    });
    chain = job.catch(() => {});
    return job;
  }
  // Teste de ligação: experimenta cada maneira com uma cotação conhecida, ignorando a pausa.
  async function diagnose() {
    const out = [], params = { range: '5d', interval: '1d' };
    sess = null;
    for (const [host, p] of [[hosts.q1, PROFILES[1]], [hosts.q2, PROFILES[1]], [hosts.q1, PROFILES[0]], [hosts.q2, PROFILES[2]], [hosts.q1, { id: 'sem-user-agent', ua: '', session: false }]]) {
      const t0 = Date.now(), a = await attempt(host, '/v8/finance/chart/AAPL', params, p, 'teste');
      let ok = false; if (a.r) { try { const j = await a.r.json(); ok = !!(j && j.chart && j.chart.result); } catch (_) {} }
      out.push({ host: host.replace(/^https?:\/\//, ''), profile: p.id, status: a.r ? a.r.status : a.status, ok, ms: Date.now() - t0, note: a.why || '' });
      if (ok && !blockedUntil) prof = Math.max(0, PROFILES.indexOf(p));
      await wait(1200);
    }
    if (out.some(x => x.ok)) blockedUntil = 0;
    return { results: out, session: { cookie: !!(sess && sess.cookie), crumb: !!(sess && sess.crumb) } };
  }
  function status() {
    return { log: LOG.slice(), blockedUntil: blockedUntil > Date.now() ? new Date(blockedUntil).toISOString() : null, profile: PROFILES[prof].id,
      session: sess ? { cookie: !!sess.cookie, crumb: !!sess.crumb, at: new Date(sess.at).toISOString() } : null };
  }
  const file = (name) => path.join(dir, name);
  const symFile = (s) => file('chart-' + s.replace(/[^A-Za-z0-9.\-]/g, c => '_' + c.charCodeAt(0).toString(16)) + '.json');
  async function readJson(f) { try { return JSON.parse(await fsp.readFile(f, 'utf8')); } catch (_) { return null; } }
  async function writeJson(f, data) {
    await fsp.mkdir(dir, { recursive: true });
    const tmp = f + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(data)); await fsp.rename(tmp, f);
  }
  // um pedido de cada vez para o mesmo recurso (vários utilizadores ou separadores ao mesmo tempo)
  function once(key, fn) { if (busy.has(key)) return busy.get(key); const p = fn().finally(() => busy.delete(key)); busy.set(key, p); return p; }

  // ---------- ISIN → símbolo ----------
  async function search(isin, force) {
    return once('s:' + isin, async () => {
      const cache = (await readJson(file('search.json'))) || {};
      const c = cache[isin];
      if (c && Date.now() - c.at < searchTtl) return c.quotes;
      try {
        const j = await getJson('/v1/finance/search', { q: isin, quotesCount: '10', newsCount: '0', listsCount: '0', enableFuzzyQuery: 'false' }, force);
        const quotes = ((j && j.quotes) || []).filter(q => q && q.symbol && SYM_RE.test(q.symbol)).slice(0, 10)
          .map(q => ({ symbol: q.symbol, name: String(q.longname || q.shortname || '').slice(0, 80), exchange: String(q.exchDisp || q.exchange || '').slice(0, 30), type: String(q.typeDisp || q.quoteType || '').slice(0, 20) }));
        const fresh = (await readJson(file('search.json'))) || {};
        fresh[isin] = { at: Date.now(), quotes }; await writeJson(file('search.json'), fresh);
        return quotes;
      } catch (e) { if (c) return c.quotes; throw e; }
    });
  }
  // escolhe a cotação que mais se parece com a da DEGIRO: a bolsa indicada, depois uma bolsa na mesma moeda
  function pick(quotes, hint = {}) {
    if (!quotes.length) return null;
    const suf = s => { const i = s.lastIndexOf('.'); return i < 0 ? '' : s.slice(i + 1).toUpperCase(); };
    for (const ex of [hint.ex, hint.venue]) {
      const want = EX_SUFFIX[String(ex || '').toUpperCase()];
      if (want !== undefined) { const q = quotes.find(q => suf(q.symbol) === want); if (q) return q; }
    }
    if (hint.ccy === 'EUR') { for (const s of EUR_SUFFIX) { const q = quotes.find(q => suf(q.symbol) === s); if (q) return q; } }
    if (hint.ccy === 'USD') { const q = quotes.find(q => suf(q.symbol) === ''); if (q) return q; }
    if (hint.ccy === 'GBP' || hint.ccy === 'GBX') { const q = quotes.find(q => suf(q.symbol) === 'L'); if (q) return q; }
    return quotes[0];
  }

  // ---------- histórico diário ----------
  async function fetchChart(sym, fromMs, force) {
    const p1 = Math.floor(fromMs / 1000), p2 = Math.floor(Date.now() / 1000) + 86400;
    const j = await getJson(`/v8/finance/chart/${encodeURIComponent(sym)}`, { period1: String(p1), period2: String(p2), interval: '1d', events: 'div,split', includeAdjustedClose: 'false' }, force);
    const res = j && j.chart && j.chart.result && j.chart.result[0];
    if (!res) { const err = j && j.chart && j.chart.error; throw new Error(err ? String(err.description || err.code).slice(0, 160) : 'sem dados'); }
    const meta = res.meta || {}, off = (+meta.gmtoffset || 0) * 1000;
    const ts = res.timestamp || [], Q = ((res.indicators || {}).quote || [])[0] || {}, close = Q.close || [], ok = v => v != null && isFinite(v) && v > 0;
    const prices = {}, bars = {};   // bars: abertura, máximo, mínimo e volume do dia, para as velas
    for (let i = 0; i < ts.length; i++) {
      const v = close[i]; if (!ok(v)) continue;
      const d = new Date(ts[i] * 1000 + off).toISOString().slice(0, 10), b = ['open', 'high', 'low'].map(k => (Q[k] || [])[i]);
      prices[d] = +v; if (b.every(ok)) bars[d] = [...b.map(Number), +(Q.volume || [])[i] || 0];
    }
    const splits = Object.values((res.events || {}).splits || {}).map(s => ({ d: new Date(s.date * 1000 + off).toISOString().slice(0, 10), r: (+s.numerator || 1) / (+s.denominator || 1) }))
      .filter(s => s.r > 0 && isFinite(s.r) && s.r !== 1);
    // dividendos por ação, no primeiro dia sem direito a eles; o Yahoo já os dá ajustados aos desdobramentos
    const divs = Object.fromEntries(Object.values((res.events || {}).dividends || {}).filter(x => ok(x.amount) && x.date).map(x => [new Date(x.date * 1000 + off).toISOString().slice(0, 10), +x.amount]));
    // preço de agora (o fecho de hoje ainda não está na série durante a sessão)
    if (meta.regularMarketPrice > 0 && meta.regularMarketTime) prices[new Date(meta.regularMarketTime * 1000 + off).toISOString().slice(0, 10)] = +meta.regularMarketPrice;
    return { currency: String(meta.currency || ''), name: String(meta.longName || meta.shortName || '').slice(0, 80), prices, bars, splits, divs };
  }
  // devolve o histórico (com cache) a partir de `from` (AAAA-MM-DD)
  // refresh: o utilizador pediu para atualizar (mesmo assim, no máximo uma vez a cada 10 minutos)
  // vol: também são precisos o volume e os dividendos, que as caches antigas não têm (só se pedem outra vez quando se abre o gráfico)
  async function history(sym, from, refresh, vol) {
    if (vol && busy.has('c:' + sym)) await busy.get('c:' + sym).catch(() => {});
    return once('c:' + sym, async () => {
      const f = symFile(sym), c = await readJson(f), now = Date.now();
      const fromMs = Math.max(Date.parse(from) || now - 365 * DAY, Date.parse('1990-01-01'));
      const covers = c && c.from <= from, full = c && c.bars && (!vol || (c.vol && c.divs));
      if (covers && full && now - c.fetched < (refresh ? Math.min(ttl, 10 * 60e3) : ttl)) return { ...c, cached: true };
      try {
        if (covers && c.last && full) {   // sem bars ou sem o volume (cache antiga) vai buscar tudo outra vez
          // só os dias que faltam (com uma margem para correções do Yahoo)
          const n = await fetchChart(sym, Date.parse(c.last) - 10 * DAY, refresh);
          const known = new Set((c.splits || []).map(s => s.d + ':' + s.r));
          // um desdobramento novo muda o histórico todo (o Yahoo ajusta os preços para trás): vai buscar tudo
          if (!n.splits.some(s => !known.has(s.d + ':' + s.r))) {
            const out = { ...c, currency: n.currency || c.currency, name: n.name || c.name, prices: { ...c.prices, ...n.prices }, bars: { ...c.bars, ...n.bars }, ...(c.divs ? { divs: { ...c.divs, ...n.divs } } : {}), fetched: now };
            out.last = Object.keys(out.prices).sort().at(-1) || c.last;
            await writeJson(f, out); return out;
          }
        }
        const start = Math.min(fromMs, c && c.from ? Date.parse(c.from) : Infinity) - 7 * DAY;
        const n = await fetchChart(sym, start, refresh);
        const out = { symbol: sym, currency: n.currency, name: n.name, from: new Date(start).toISOString().slice(0, 10), fetched: now, splits: n.splits, prices: n.prices, bars: n.bars, divs: n.divs, vol: true, last: Object.keys(n.prices).sort().at(-1) || null };
        await writeJson(f, out); return out;
      } catch (e) {
        if (c) return { ...c, stale: true, error: e.message };
        throw e;
      }
    });
  }
  // preços na moeda principal. Por omissão, tal como eram no dia (o Yahoo ajusta os fechos aos desdobramentos
  // posteriores), para multiplicar pela quantidade que se tinha nesse dia. Com `adjusted`, ficam ajustados: é o que
  // serve para comparar preços de datas diferentes.
  function series(h, adjusted) {
    const [ccy, div] = MINOR[h.currency] || [h.currency, 1];
    const splits = (h.splits || []).slice().sort((a, b) => a.d.localeCompare(b.d));
    const out = Object.entries(h.prices || {}).sort((a, b) => a[0].localeCompare(b[0])).map(([d, v]) => {
      let k = 1; if (!adjusted) for (const s of splits) if (s.d > d) k *= s.r;
      return [d, +(v * k / div).toPrecision(10)];
    });
    return { currency: ccy, prices: out, splits: splits.map(s => [s.d, s.r]) };
  }

  // pedido da app: [{isin, symbol?, ex?, venue?, ccy?, from}] → histórico por ISIN e câmbios para EUR
  async function load(body) {
    const items = (Array.isArray(body && body.items) ? body.items : []).slice(0, 80);
    const out = { items: {}, fx: {}, errors: {} }, refresh = !!(body && body.refresh);
    const ccys = new Set((Array.isArray(body && body.fx) ? body.fx : []).map(String).filter(c => CCY_RE.test(c)));
    let minFrom = '9999-12-31';
    const one = async (it) => {
      const isin = String(it && it.isin || '').toUpperCase();
      if (!ISIN_RE.test(isin)) return;
      const from = /^\d{4}-\d{2}-\d{2}$/.test(it.from) ? it.from : new Date(Date.now() - 365 * DAY).toISOString().slice(0, 10);
      const r = out.items[isin] = { symbol: null, auto: true, candidates: [] };
      try {
        let sym = String(it.symbol || '').trim();
        if (sym && !SYM_RE.test(sym)) throw new Error('Símbolo inválido');
        if (sym) r.auto = false;
        else {
          r.candidates = await search(isin, refresh);
          const q = pick(r.candidates, { ex: it.ex, venue: it.venue, ccy: it.ccy });
          if (!q) throw new Error('O Yahoo não encontrou este ISIN: escreve o símbolo à mão');
          sym = q.symbol;
        }
        r.symbol = sym;
        const h = await history(sym, from, refresh), s = series(h);
        Object.assign(r, { name: h.name || '', currency: s.currency, prices: s.prices, splits: s.splits, fetched: h.fetched, stale: !!h.stale });
        if (h.error) r.error = h.error;
        if (s.currency && s.currency !== 'EUR' && CCY_RE.test(s.currency)) ccys.add(s.currency);
        if (from < minFrom) minFrom = from;
      } catch (e) { r.error = e.message; }
    };
    // poucos pedidos em paralelo, para não irritar o Yahoo
    const queue = items.slice();
    await Promise.all([0, 1].map(async () => { while (queue.length) await one(queue.shift()); }));
    if (minFrom === '9999-12-31') minFrom = new Date(Date.now() - 365 * DAY).toISOString().slice(0, 10);
    ccys.delete('EUR');
    for (const c of ccys) {
      try { const h = await history(c + 'EUR=X', minFrom, refresh), s = series(h); out.fx[c] = { prices: s.prices, stale: !!h.stale }; if (h.error) out.errors[c] = h.error; }
      catch (e) { out.errors[c] = e.message; }
    }
    return out;
  }
  // pesquisa livre (símbolo, ISIN ou nome) para acrescentar à watchlist
  async function find(q, force) {
    q = String(q || '').trim();
    if (q.length < 1 || q.length > 40 || /[\u0000-\u001f]/.test(q)) throw new Error('Pesquisa inválida');
    return search(ISIN_RE.test(q.toUpperCase()) ? q.toUpperCase() : q, force);
  }
  // watchlist: [{symbol, from?}] → histórico diário por símbolo (na moeda principal, sem câmbios),
  // ajustado aos desdobramentos: serve para variações e gráficos de preço
  async function watch(body) {
    const refresh = !!(body && body.refresh), out = { items: {} };
    const def = new Date(Date.now() - 5 * 366 * DAY).toISOString().slice(0, 10);
    const seen = new Set(), items = (Array.isArray(body && body.items) ? body.items : []).filter(it => {
      const s = String(it && it.symbol || '').trim(); if (!SYM_RE.test(s) || seen.has(s)) return false; seen.add(s); return true; }).slice(0, 80);
    const one = async (it) => {
      const sym = String(it.symbol).trim(), from = /^\d{4}-\d{2}-\d{2}$/.test(it.from) ? it.from : def;
      const r = out.items[sym] = { symbol: sym };
      try {
        const h = await history(sym, from, refresh), s = series(h, true);
        Object.assign(r, { name: h.name || '', currency: s.currency, prices: s.prices, splits: s.splits, fetched: h.fetched, stale: !!h.stale });
        if (h.error) r.error = h.error;
      } catch (e) { r.error = e.message; }
    };
    const queue = items.slice();
    await Promise.all([0, 1].map(async () => { while (queue.length) await one(queue.shift()); }));
    return out;
  }
  // velas de um símbolo: [[data, abertura, máximo, mínimo, fecho, volume], ...], ajustadas aos desdobramentos: 5 anos, ou
  // mais se já houver mais guardado
  async function candles(sym) {
    sym = String(sym || '').trim(); if (!SYM_RE.test(sym)) throw new Error('Símbolo inválido');
    const from = new Date(Date.now() - 5 * 366 * DAY).toISOString().slice(0, 10), h = await history(sym, from, false, true), s = series(h, true), div = (MINOR[h.currency] || [0, 1])[1];
    const rows = s.prices.map(([d, c]) => {
      const b = (h.bars || {})[d]; if (!b) return [d, c, c, c, c, 0];
      const [o, hi, lo] = b.slice(0, 3).map(v => +(v / div).toPrecision(10)); return [d, o, Math.max(hi, o, c), Math.min(lo, o, c), c, b[3] || 0];
    });
    const divs = Object.entries(h.divs || {}).sort((a, b) => a[0].localeCompare(b[0])).map(([d, v]) => [d, +(v / div).toPrecision(8)]);
    return { symbol: sym, currency: s.currency, rows, divs, splits: s.splits, has: rows.some(([d]) => (h.bars || {})[d]), stale: !!h.stale };
  }
  // dividendos por ação dos últimos 5 anos, na moeda principal: [[data sem direito, valor], ...]. Mudam pouco: servem os que
  // estiverem guardados há menos de um dia
  async function dividends(sym) {
    if (!SYM_RE.test(sym)) throw new Error('Símbolo inválido');
    let h = await readJson(symFile(sym)); if (!h || !h.divs || !h.vol || Date.now() - h.fetched > DAY) h = await history(sym, new Date(Date.now() - 5 * 366 * DAY).toISOString().slice(0, 10), false, true);
    const [currency, div] = MINOR[h.currency] || [h.currency, 1];
    return { currency, divs: Object.entries(h.divs || {}).sort((a, b) => a[0].localeCompare(b[0])).map(([d, v]) => [d, +(v / div).toPrecision(8)]) };
  }
  // ---------- velas de minutos e horas ----------
  // Quanto passado o Yahoo dá em cada tamanho; se recusar o máximo, pede-se menos.
  const INTRA = { '1m': ['1m', '7d', '5d'], '5m': ['5m', '60d', '1mo'], '15m': ['15m', '60d', '1mo'], '30m': ['30m', '60d', '1mo'], '1h': ['60m', '730d', '6mo'] };
  const MINUTES = { '1m': 1, '5m': 5, '15m': 15, '30m': 30, '1h': 60 };
  // res: um resultado do Yahoo → [[segundos, dia na bolsa, abertura, máximo, mínimo, fecho, volume, fase], ...]
  // fase: 0 na sessão, 1 na pré-abertura, 2 no pós-fecho
  function intraRows(res, iv) {
    const meta = res.meta || {}, off = +meta.gmtoffset || 0, step = MINUTES[iv] * 60, div = (MINOR[meta.currency] || [0, 1])[1];
    let local; try { const f = new Intl.DateTimeFormat('en-CA', { timeZone: meta.exchangeTimezoneName || 'x', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); local = t => { const p = {}; for (const x of f.formatToParts(t * 1000)) p[x.type] = x.value; return [`${p.year}-${p.month}-${p.day}`, +p.hour * 60 + +p.minute]; }; f.format(0); }
    catch (_) { local = t => { const s = new Date((t + off) * 1000).toISOString(); return [s.slice(0, 10), +s.slice(11, 13) * 60 + +s.slice(14, 16)]; }; }
    // a sessão de cada dia; nos dias que o Yahoo não traz, a hora da sessão atual
    const days = new Map(), P = meta.tradingPeriods, now = (meta.currentTradingPeriod || {}).regular;
    for (const s of [P && !Array.isArray(P) ? P.regular : P].flat(3)) if (s && s.start && s.end) days.set(local(s.start)[0], s);
    const open = now && now.end > now.start ? local(now.start)[1] : 0, len = now && now.end > now.start ? (now.end - now.start) / 60 : 1440;
    const Q = ((res.indicators || {}).quote || [])[0] || {}, ok = v => v != null && isFinite(v) && v > 0, val = v => +(v / div).toPrecision(10), out = [];
    (res.timestamp || []).forEach((t, i) => {
      const b = ['open', 'high', 'low', 'close'].map(k => (Q[k] || [])[i]); if (!b.every(ok)) return;
      const [d, m] = local(t), s = days.get(d), ph = s ? (t < s.start ? 1 : t >= s.end ? 2 : 0) : m < open ? 1 : m >= open + len ? 2 : 0, [o, h, l, c] = b.map(val), v = +(Q.volume || [])[i] || 0, z = out[out.length - 1];
      if (z && t <= z[0]) return;
      // o último ponto pode ser o preço de agora, a meio de uma vela: entra nela
      if (z && t - z[0] < step && z[7] === ph && z[1] === d) { z[3] = Math.max(z[3], h); z[4] = Math.min(z[4], l); z[5] = c; z[6] += v; return; }
      out.push([t, d, o, Math.max(h, o, c), Math.min(l, o, c), c, v, ph]);
    });
    return out;
  }
  // velas de um símbolo num tamanho de INTRA, com a pré-abertura e o pós-fecho quando o Yahoo os tem
  async function intraday(sym, iv) {
    sym = String(sym || '').trim(); if (!SYM_RE.test(sym)) throw new Error('Símbolo inválido');
    if (!Object.prototype.hasOwnProperty.call(INTRA, iv)) throw new Error('Tamanho de vela inválido');
    return once('i:' + iv + ':' + sym, async () => {
      const f = symFile(sym).replace(/chart-(?=[^/\\]*$)/, `velas-${iv}-`), c = await readJson(f), now = Date.now();
      if (c && now < c.until) return c;
      try {
        const [interval, ...ranges] = INTRA[iv]; let j;
        for (const range of ranges) {
          try { j = await getJson(`/v8/finance/chart/${encodeURIComponent(sym)}`, { range, interval, includePrePost: 'true' }); break; }
          catch (e) { if (range === ranges[ranges.length - 1] || !/respondeu (400|422)/.test(e.message)) throw e; }
        }
        const res = j && j.chart && j.chart.result && j.chart.result[0]; if (!res) throw new Error('sem dados');
        const meta = res.meta || {}, T = meta.currentTradingPeriod || {}, a = ((T.pre || T.regular || {}).start || 0) * 1000, b = ((T.post || T.regular || {}).end || 0) * 1000;
        // com a bolsa fechada não há velas novas: basta voltar a pedir de vez em quando, e assim que ela abrir
        const live = !b || (now >= a && now < b + 120e3), wait = live ? (iv === '1m' ? 50e3 : iv === '5m' ? 110e3 : 230e3) : a > now ? Math.min(15 * 60e3, a - now) : 15 * 60e3;
        const out = { symbol: sym, iv, currency: (MINOR[meta.currency] || [String(meta.currency || '')])[0], tz: String(meta.exchangeTimezoneName || ''), rows: intraRows(res, iv), fetched: now, until: now + wait };
        await writeJson(f, out); return out;
      } catch (e) { if (c) return { ...c, stale: true, error: e.message }; throw e; }
    });
  }
  // câmbio diário de uma moeda para outra, [[data, câmbio], ...] nos últimos 5 anos, ou desde uma data
  async function fx(a, b, from) {
    if (!CCY_RE.test(a) || !CCY_RE.test(b)) throw new Error('Moeda inválida');
    return series(await history(a + b + '=X', /^\d{4}-\d{2}-\d{2}$/.test(from || '') ? from : new Date(Date.now() - 5 * 366 * DAY).toISOString().slice(0, 10)), true).prices;
  }
  return { load, watch, candles, dividends, intraday, fx, find, search, history, series, pick, diagnose, status };
}

module.exports = { create, ISIN_RE, SYM_RE };
