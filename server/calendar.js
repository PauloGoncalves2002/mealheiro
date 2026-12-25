'use strict';
// Dados do calendário de investimentos (public/calendario.js). Datas de resultados e dividendos anunciados: Alpha Vantage, com a
// chave de cada utilizador. O plano grátis dá 25 pedidos por dia, também usados pelas transcrições: a lista de resultados é um só
// pedido por dia para todas as empresas, e os dividendos são poucos por dia, começando pelo que se tem há mais tempo por atualizar.
// A licença é de uso pessoal, por isso fica tudo guardado na pasta do utilizador. O histórico vem do Yahoo e da SEC.
const path = require('node:path');
const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const Cal = require('../public/calendario.js');
const Fund = require('../public/fund.js');

const DAY = 864e5, HOUR = 36e5, MAX_DAY = 8, SYM_RE = /^[A-Z0-9][A-Z0-9.-]{0,9}$/, D_RE = /^\d{4}-\d\d-\d\d$/;
const MSG = {
  limit: 'A Alpha Vantage não aceitou mais pedidos por agora (o plano grátis dá 25 por dia). A app volta a tentar mais tarde.',
  key: 'A Alpha Vantage recusou o pedido. Confirma a chave em Definições › Cotações.',
  net: 'Não consegui ler a resposta da Alpha Vantage. A app volta a tentar mais tarde.',
};
class CalError extends Error { constructor(kind) { super(MSG[kind]); this.kind = kind; } }

// lista de resultados em CSV → { símbolo: [[data, fim do trimestre, lucro por ação esperado, moeda, altura do dia]] }
function parseEarnings(csv) {
  const rows = String(csv).split(/\r?\n/).filter(Boolean).map(l => [...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => (m[1] != null ? m[1].replace(/""/g, '"') : m[2] || '').trim()));
  const H = rows.shift() || [], at = k => H.indexOf(k), s = at('symbol'), d = at('reportDate'), e = at('fiscalDateEnding'), v = at('estimate'), c = at('currency'), h = at('timeOfTheDay'), map = {};
  if (s < 0 || d < 0) return null;
  for (const r of rows) if (r[s] && D_RE.test(r[d])) (map[r[s].toUpperCase()] || (map[r[s].toUpperCase()] = [])).push([r[d], D_RE.test(r[e]) ? r[e] : '', r[v] === '' || !isFinite(r[v]) ? null : +r[v], r[c] || '', r[h] || '']);
  return map;
}
const parseDividends = j => (!j || !Array.isArray(j.data) ? null : j.data.filter(x => x && D_RE.test(x.ex_dividend_date) && +x.amount > 0).map(x => ({ ex: x.ex_dividend_date, pay: D_RE.test(x.payment_date) ? x.payment_date : '', amt: +x.amount })).slice(0, 24));

function create({ readJson, writeJson, userDir, market, sec, base = '', now = Date.now, fetchFn = fetch, gapMs = 1500, waitMs = 2500 }) {
  const dir = uid => path.join(userDir(uid), 'calendario'), file = (uid, n) => path.join(dir(uid), n + '.json'), paused = new Map(), jobs = new Map(), done = new Map();
  const hash = k => crypto.createHash('sha256').update(k).digest('hex').slice(0, 12);
  let chain = Promise.resolve();   // um pedido de cada vez: o plano grátis só aceita um por segundo
  function ask(params, key) {
    const run = async () => {
      let t; try { const r = await fetchFn((base || 'https://www.alphavantage.co') + '/query?' + new URLSearchParams({ ...params, apikey: key }), { redirect: 'error', signal: AbortSignal.timeout(30e3) }); if (!r.ok) throw new Error(); t = await r.text(); } catch (_) { throw new CalError('net'); }
      if (!/^\s*\{/.test(t)) return t;
      let j; try { j = JSON.parse(t); } catch (_) { throw new CalError('net'); }
      // os avisos da Alpha Vantage trazem a chave no texto: não passam para a página
      const w = String(j.Information || j.Note || j['Error Message'] || ''); if (/rate limit|per day|per minute|per second|frequency/i.test(w)) throw new CalError('limit'); if (w) throw new CalError('key');
      return j;
    };
    const p = chain.then(run, run); chain = p.catch(() => {}).then(() => new Promise(r => setTimeout(r, gapMs))); return p;
  }

  async function gather(u, st, key, titles, J) {
    const uid = u.id, k = uid + hash(key || ''), stop = paused.get(k), can = () => key && !(paused.get(k) && paused.get(k).until > now());
    if (key && stop && stop.until > now()) J.warn = stop.msg;
    const failed = e => { if (!(e instanceof CalError)) throw e; J.warn = e.message; paused.set(k, { msg: e.message, until: now() + (e.kind === 'limit' ? 3 : 0.5) * HOUR }); };
    let E = await readJson(file(uid, 'resultados'), null);
    if ((!E || now() - E.at > 20 * HOUR) && can()) try { const map = parseEarnings(await ask({ function: 'EARNINGS_CALENDAR', horizon: '12month' }, key)); if (!map || !Object.keys(map).length) throw new CalError('net'); E = { at: now(), map }; await writeJson(file(uid, 'resultados'), E); } catch (e) { failed(e); }
    const earn = us => (((E || {}).map || {})[us.replace(/\./g, '-')] || ((E || {}).map || {})[us.replace(/-/g, '.')] || []).map(([d, end, eps, ccy, time]) => ({ d, end, eps, ccy, time })), today = new Date(now()).toISOString().slice(0, 10), C = sec(), M = market(), later = [];
    // só se pedem dividendos das cotações americanas: noutras bolsas a moeda e as datas não são as mesmas
    const usOnly = t => t.us && t.us === t.sym.toUpperCase() && SYM_RE.test(t.us);
    for (const t of titles) {
      const o = { ccy: '', divs: [] };
      if (M) try { const h = await M.dividends(t.sym); o.ccy = h.currency; o.divs = h.divs; } catch (_) { J.bad.push(t.sym); }
      if (t.us) o.earn = earn(t.us).filter(e => e.d >= today);
      if (C && t.us && !(o.earn || []).length) try { o.past = (await C.results(t.us)).events.map(e => e.date).slice(0, 12); } catch (e) { if (e.need) J.need = e.need; }
      if (usOnly(t)) {
        const c = await readJson(file(uid, 'div-' + t.us), null); if (c) o.av = c.list;
        if ((!c || now() - c.at > 7 * DAY) && (o.divs.length ? o.divs[o.divs.length - 1][0] > Cal.plus(today, -400) : !M && t.held)) later.push({ t, o, at: c ? c.at : 0 });
        if (!o.ccy && o.av && o.av.length) o.ccy = 'USD';
      }
      J.items[t.sym] = o; J.n++;
    }
    let B = await readJson(file(uid, 'dia'), null); if (!B || B.d !== today) B = { d: today, n: 0 };
    later.sort((a, b) => b.t.held - a.t.held || a.at - b.at); let left = later.length;
    for (const { t, o } of later) {
      if (!can() || B.n >= MAX_DAY) break;
      B.n++; await writeJson(file(uid, 'dia'), B);
      try { const list = parseDividends(await ask({ function: 'DIVIDENDS', symbol: t.us }, key)); if (!list) throw new CalError('net'); o.av = list; if (!o.ccy) o.ccy = 'USD'; await writeJson(file(uid, 'div-' + t.us), { at: now(), list }); left--; } catch (e) { failed(e); }
    }
    J.left = key ? left : 0;
  }
  // Responde com o que já houver. O que demorar continua a ser pedido: busy diz à página para voltar a perguntar.
  async function get(u, st, key, titles) {
    titles = titles.slice(0, 120); const id = u.id, sig = hash(JSON.stringify([key || '', titles.map(t => [t.sym, t.us, t.held])])), d = done.get(id);
    if (d && d.sig === sig && now() - d.at < HOUR / 2) return out(d, false, key);
    let J = jobs.get(id);
    if (!J || J.sig !== sig) {
      J = { sig, items: {}, n: 0, of: titles.length, bad: [], left: 0, warn: '', need: '', before: J ? J.p : null };
      const run = async () => { if (J.before) await J.before; J.before = null; await gather(u, st, key, titles, J); J.at = now(); done.set(id, J); };
      J.p = run().catch(e => { J.warn = MSG.net; console.error('[calendário]', e); }).finally(() => { if (jobs.get(id) === J) jobs.delete(id); }); jobs.set(id, J);
    }
    let t; const end = await Promise.race([J.p.then(() => true), new Promise(r => { t = setTimeout(r, waitMs, false); })]); clearTimeout(t);
    return out(J, !end, key, d);
  }
  const out = (J, busy, key, old) => ({ items: { ...(busy && old ? old.items : {}), ...J.items }, busy, n: J.n, of: J.of, bad: J.bad, left: J.left, warn: J.warn, need: J.need, key: !!key });
  // restaurar uma cópia apaga a pasta do utilizador: isto volta ao sítio, porque custou pedidos
  async function keep(uid) {
    const L = new Map(); try { for (const n of await fsp.readdir(dir(uid))) L.set(n, await fsp.readFile(path.join(dir(uid), n))); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    return async () => { if (!L.size) return; await fsp.mkdir(dir(uid), { recursive: true }); for (const [n, b] of L) await fsp.writeFile(path.join(dir(uid), n), b); };
  }
  return { get, keep };
}
module.exports = { create, parseEarnings, parseDividends, MSG };
