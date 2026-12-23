'use strict';
// Contas das empresas entregues à SEC (o regulador americano): gratuitas e sem chave. A SEC pede que cada programa diga
// quem é, com um contacto, e no máximo 10 pedidos por segundo. A resposta tem vários MB: guarda-se só o que se usa
// em DATA_DIR/cache/sec, partilhado por todos os utilizadores (são dados públicos).
const path = require('node:path');
const Fund = require('../public/fund.js');

const V = 1, DAY = 864e5, TICKER_RE = /^[A-Z0-9][A-Z0-9.-]{0,9}$/;
class SecError extends Error { constructor(msg, status = 502, extra) { super(msg); this.status = status; Object.assign(this, extra); } }

function create({ readJson, writeJson, dataDir, version = '', contact = '', base = '', now = Date.now, fetchFn = fetch }) {
  const dir = path.join(dataDir, 'cache', 'sec'), cfgFile = path.join(dataDir, 'sec.json'), www = base || 'https://www.sec.gov', data = base || 'https://data.sec.gov';
  const getContact = async () => contact || ((await readJson(cfgFile, null)) || {}).contact || '';
  async function setContact(v) {
    v = String(v || '').trim(); if (v && !/^[\x21-\x7e]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(v)) throw new SecError('Escreve um email válido', 400);
    if (contact) throw new SecError('O contacto está definido em SEC_CONTACT, na configuração do servidor', 400);
    await writeJson(cfgFile, { contact: v }); return { ok: true };
  }
  let chain = Promise.resolve();   // um pedido de cada vez, com um intervalo
  function get(url) {
    const run = async () => {
      const c = await getContact(); if (!c) throw new SecError('Falta o contacto que a SEC pede', 409, { need: 'contact' });
      let r; try { r = await fetchFn(url, { headers: { 'User-Agent': `Mealheiro/${version} ${c}`, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(30e3) }); }
      catch (e) { throw new SecError(e.name === 'TimeoutError' ? 'A SEC não respondeu a tempo' : 'Não consegui ligar à SEC'); }
      if (r.status === 404) throw new SecError('A SEC não tem contas desta empresa', 404);
      if (r.status === 403 || r.status === 429) throw new SecError(`A SEC recusou o pedido (${r.status}). Espera uns minutos e confirma o contacto.`);
      if (!r.ok) throw new SecError('A SEC respondeu com o erro ' + r.status);
      try { return await r.json(); } catch (_) { throw new SecError('A SEC deu uma resposta que não percebi'); }
    };
    const p = chain.then(run, run); chain = p.catch(() => {}).then(() => new Promise(r => setTimeout(r, base ? 0 : 150))); return p;
  }
  const flying = new Map(), once = (k, fn) => { if (flying.has(k)) return flying.get(k); const p = fn().finally(() => flying.delete(k)); flying.set(k, p); return p; };
  // lista de símbolos → número da empresa (CIK), renovada uma vez por semana
  const tickers = () => once('tickers', async () => {
    const f = path.join(dir, 'tickers.json'), c = await readJson(f, null); if (c && now() - c.at < 7 * DAY) return c.map;
    try { const j = await get(www + '/files/company_tickers.json'), map = {}; for (const x of Object.values(j)) if (x && x.ticker && x.cik_str) map[String(x.ticker).toUpperCase()] = +x.cik_str; if (!Object.keys(map).length) throw new SecError('A SEC deu uma lista de empresas vazia'); await writeJson(f, { at: now(), map }); return map; }
    catch (e) { if (c) return c.map; throw e; }
  });
  async function company(ticker) {
    const s = String(ticker || '').trim().toUpperCase(); if (!TICKER_RE.test(s)) throw new SecError('Símbolo inválido', 400);
    const map = await tickers(), cik = map[s] || map[s.replace(/\./g, '-')]; if (!cik) throw new SecError('Esta empresa não está na lista da SEC', 404);
    return once('c' + cik, async () => {
      const f = path.join(dir, cik + '.json'), c = await readJson(f, null), have = c && c.v === V; if (have && now() - c.at < DAY) return { ...c.f, ticker: s, cik, at: c.at };
      try { const n = Fund.normalize(await get(`${data}/api/xbrl/companyfacts/CIK${String(cik).padStart(10, '0')}.json`)); if (!n) throw new SecError('A SEC não tem contas anuais desta empresa', 404); await writeJson(f, { v: V, at: now(), f: n }); return { ...n, ticker: s, cik, at: now() }; }
      catch (e) { if (have) return { ...c.f, ticker: s, cik, at: c.at, stale: true }; throw e; }
    });
  }
  return { company, setContact, getContact };
}
module.exports = { create, SecError };
