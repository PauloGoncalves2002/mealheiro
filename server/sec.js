'use strict';
// Contas das empresas entregues à SEC (o regulador americano): gratuitas e sem chave. A SEC pede que cada programa diga
// quem é, com um contacto, e no máximo 10 pedidos por segundo. A resposta tem vários MB: guarda-se só o que se usa
// em DATA_DIR/cache/sec, partilhado por todos os utilizadores (são dados públicos).
const path = require('node:path');
const zlib = require('node:zlib');
const fsp = require('node:fs/promises');
const Fund = require('../public/fund.js');
const Seg = require('./segmentos.js');
const Ins = require('../public/insiders.js');
const Fnd = require('../public/fundos.js');

const V = 5, DV = 1, SV = 2, IV = 1, FV = 1, MAX_FILE = 40e6, DAY = 864e5, TICKER_RE = /^[A-Z0-9][A-Z0-9.-]{0,9}$/;
const FILE_RE = /^\w[\w.-]*\.(html?|txt|pdf|jpe?g|png|gif)$/i;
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
  function get(url, as = 'json', big = false) {   // as: json, text ou bin; big: ficheiros que podem demorar
    const run = async () => {
      const c = await getContact(); if (!c) throw new SecError('Falta o contacto que a SEC pede', 409, { need: 'contact' });
      let r; try { r = await fetchFn(url, { headers: { 'User-Agent': `Mealheiro/${version} ${c}`, Accept: as === 'json' ? 'application/json' : '*/*' }, redirect: 'error', signal: AbortSignal.timeout(big ? 120e3 : 30e3) }); }
      catch (e) { throw new SecError(e.name === 'TimeoutError' ? 'A SEC não respondeu a tempo' : 'Não consegui ligar à SEC'); }
      if (r.status === 404) throw new SecError('A SEC não tem contas desta empresa', 404);
      if (r.status === 403 || r.status === 429) throw new SecError(`A SEC recusou o pedido (${r.status}). Espera uns minutos e confirma o contacto.`);
      if (!r.ok) throw new SecError('A SEC respondeu com o erro ' + r.status);
      try { if (as === 'bin') { const b = Buffer.from(await r.arrayBuffer()); if (b.length > MAX_FILE) throw new SecError('Este documento é grande demais para guardar: abre-o no site da SEC'); return b; } return as === 'text' ? await r.text() : await r.json(); } catch (e) { if (e instanceof SecError) throw e; throw new SecError('A SEC deu uma resposta que não percebi'); }
    };
    const p = chain.then(run, run); chain = p.catch(() => {}).then(() => new Promise(r => setTimeout(r, base ? 0 : 150))); return p;
  }
  // a lista de entregas de uma empresa tem vários MB: os insiders e os mais de 5% leem-se a seguir um ao outro e aproveitam a mesma
  let lastSub = null;
  const submissions = async cik => { if (lastSub && lastSub.cik === cik && now() - lastSub.at < 60e3) return lastSub.j; const at = now(), j = await get(`${data}/submissions/CIK${String(cik).padStart(10, '0')}.json`); lastSub = { cik, at, j }; return j; };
  const flying = new Map(), once = (k, fn) => { if (flying.has(k)) return flying.get(k); const p = fn().finally(() => flying.delete(k)); flying.set(k, p); return p; };
  // lista de símbolos → número da empresa (CIK), renovada uma vez por semana
  const tickers = () => once('tickers', async () => {
    const f = path.join(dir, 'tickers.json'), c = await readJson(f, null); if (c && c.names && now() - c.at < 7 * DAY) return c.map;
    try { const j = await get(www + '/files/company_tickers.json'), map = {}, names = {}; for (const x of Object.values(j)) if (x && x.ticker && x.cik_str) { map[String(x.ticker).toUpperCase()] = +x.cik_str; const n = Fnd.norm(x.title); if (n && !names[n]) names[n] = String(x.ticker).toUpperCase(); } if (!Object.keys(map).length) throw new SecError('A SEC deu uma lista de empresas vazia'); await writeJson(f, { at: now(), map, names }); return map; }
    catch (e) { if (c) return c.map; throw e; }
  });
  async function find(ticker) {
    const s = String(ticker || '').trim().toUpperCase(); if (!TICKER_RE.test(s)) throw new SecError('Símbolo inválido', 400);
    const map = await tickers(), cik = map[s] || map[s.replace(/\./g, '-')]; if (!cik) throw new SecError('Esta empresa não está na lista da SEC', 404);
    return { s, cik };
  }
  async function company(ticker) {
    const { s, cik } = await find(ticker);
    return once('c' + cik, async () => {
      const f = path.join(dir, cik + '.json'), c = await readJson(f, null), have = c && c.v === V; if (have && now() - c.at < DAY) return { ...c.f, ticker: s, cik, at: c.at };
      try { const n = Fund.normalize(await get(`${data}/api/xbrl/companyfacts/CIK${String(cik).padStart(10, '0')}.json`)); if (!n) throw new SecError('A SEC não tem contas anuais desta empresa', 404); await writeJson(f, { v: V, at: now(), f: n }); return { ...n, ticker: s, cik, at: now() }; }
      catch (e) { if (have) return { ...c.f, ticker: s, cik, at: c.at, stale: true }; throw e; }
    });
  }
  // contas de um ativo do Yahoo (it: a cotação) e os valores por ação na moeda da cotação, para os preços-alvo por métrica.
  // st: definições do utilizador (secMap, dcf); fx(a, b): câmbios. Falha se faltar alguma coisa.
  async function facts(st, sym, it, fx) {
    const us = Fund.hasAccounts(sym) ? Fund.symbol(sym, st.secMap) : ''; if (!us) throw new SecError('Sem contas para ' + sym, 404);
    const f = await company(us), ccy = it && it.currency, L = ccy && ccy !== f.ccy ? await fx(f.ccy, ccy) : null, rate = ccy === f.ccy ? 1 : L && L.length ? L.at(-1)[1] : null;
    if (!rate) throw new SecError('Sem câmbio de ' + f.ccy + ' para a moeda da cotação');
    return { f, us, rate, fx: L, own: (st.dcf || {})[us], V: Fund.perShare(f, it.splits, rate, (st.dcf || {})[us], it.prices, L) };
  }
  // apresentações de resultados: as entregas 8-K com o ponto 2.02 ou, nas empresas estrangeiras, as 6-K feitas pouco depois do
  // fim de um trimestre. Do mais recente para o mais antigo: [{ acc, date, form, y, q, end }]
  async function results(ticker) {
    const { s, cik } = await find(ticker);
    return once('r' + cik, async () => {
      const f = path.join(dir, cik + '-resultados.json'), c = await readJson(f, null), have = c && c.v === DV; if (have && now() - c.at < 6 * 36e5) return { ...c.f, ticker: s, cik };
      try { const n = Fund.earnings(await get(`${data}/submissions/CIK${String(cik).padStart(10, '0')}.json`)); await writeJson(f, { v: DV, at: now(), f: n }); return { ...n, ticker: s, cik }; }
      catch (e) { if (have) return { ...c.f, ticker: s, cik, stale: true }; throw e; }
    });
  }
  // documentos de uma entrega da lista acima. Uma entrega nunca muda: fica guardada para sempre
  async function filing(ticker, acc) {
    const R = await results(ticker); if (!R.events.some(e => e.acc === acc)) throw new SecError('Entrega desconhecida', 404);
    return once('d' + acc, async () => {
      const f = path.join(dir, 'entregas', acc + '.json'), c = await readJson(f, null); if (c && c.v === DV) return c;
      const p = `/Archives/edgar/data/${R.cik}/${acc.replace(/-/g, '')}/`, html = await get(www + p + acc + '-index.htm', 'text'), docs = Fund.filingDocs(html).map(d => ({ ...d, url: 'https://www.sec.gov' + p + encodeURIComponent(d.file) }));
      if (!docs.length) throw new SecError('Não encontrei documentos nesta entrega'); const o = { v: DV, cik: R.cik, docs, files: Fund.filingFiles(html) }; await writeJson(f, o); return o;
    });
  }
  // receitas por segmento (ensaio): os últimos relatórios anuais, um a um. Cada relatório lido fica guardado
  async function segments(ticker) {
    const { s, cik } = await find(ticker);
    return once('s' + cik, async () => {
      const f = path.join(dir, cik + '-segmentos.json'), c = await readJson(f, null), have = c && c.v === SV; if (have && now() - c.at < DAY) return { ...Seg.merge(c.list.map(x => x.d)), n: c.list.length, ticker: s };
      try {
        const old = new Map(have ? c.list.map(x => [x.acc, x]) : []), list = [], R = Seg.reports(await get(`${data}/submissions/CIK${String(cik).padStart(10, '0')}.json`)); if (!R.length) throw new SecError('A SEC não tem relatórios anuais desta empresa que se consigam ler', 404);
        for (const r of R) { if (old.has(r.acc)) { list.push(old.get(r.acc)); continue; } let xml = ''; try { xml = await get(`${www}/Archives/edgar/data/${cik}/${r.acc.replace(/-/g, '')}/${r.doc.replace(/\.html?$/i, '_htm.xml')}`, 'text'); } catch (e) { if (e.status !== 404) throw e; } list.push({ acc: r.acc, end: r.end, d: Seg.parse(xml) }); }
        await writeJson(f, { v: SV, at: now(), list }); return { ...Seg.merge(list.map(x => x.d)), n: list.length, ticker: s };
      } catch (e) { if (have) return { ...Seg.merge(c.list.map(x => x.d)), n: c.list.length, ticker: s, stale: true }; throw e; }
    });
  }
  // transações de insiders do último ano. Cada declaração é um pedido e nunca muda: fica guardada. Uma empresa pode ter perto de
  // 200 por ano, por isso leem-se em segundo plano, uma a uma, para os outros pedidos passarem no meio; a resposta espera até
  // `wait` ms e diz quantas faltam (left), e quem pediu volta a perguntar
  const jobs = new Map();   // cik → { p, left, err }
  async function insiders(ticker, wait = 4000) {
    const { s, cik } = await find(ticker), f = path.join(dir, cik + '-insiders.json'), today = () => new Date(now()).toISOString().slice(0, 10);
    const read = async () => { const c = await readJson(f, null); return c && c.v === IV ? c : null; };
    let c = await read(), stale = false;
    if (!jobs.has(cik) && (!c || now() - c.at > 36e5 || c.miss)) {
      const job = { left: null, err: null }; jobs.set(cik, job);
      job.p = (async () => {
        const j = await submissions(cik), L = Ins.filings(j, Ins.from(today())), old = new Map(((c && c.list) || []).map(x => [x.acc, x])), list = L.map(x => old.get(x.acc)).filter(Boolean), todo = L.filter(x => !old.has(x.acc)); job.left = todo.length;
        // o que já se leu grava-se de vez em quando, para não se perder se o servidor parar
        const save = miss => writeJson(f, c = { v: IV, at: now(), name: (j && j.name) || '', miss, list });
        try {
          for (const [i, x] of todo.entries()) {
            let xml = ''; try { xml = await get(`${www}/Archives/edgar/data/${cik}/${x.acc.replace(/-/g, '')}/${x.doc.split('/').at(-1)}`, 'text'); } catch (e) { if (e.status !== 404) throw e; }
            const tx = Ins.parse(xml, cik); list.push({ ...x, tx: tx || [], ...(tx ? {} : { bad: true }) }); job.left--; if (i % 20 === 19) await save(job.left);
          }
        } finally { if (list.length || !todo.length) await save(job.left); }
      })().catch(e => { job.err = e; }).finally(() => jobs.delete(cik));
    }
    const job = jobs.get(cik); if (job) { let t; await Promise.race([job.p, new Promise(r => { t = setTimeout(r, wait); })]); clearTimeout(t); c = (await read()) || c; if (job.err) { if (!c) throw job.err; stale = true; } }
    const live = jobs.get(cik), list = (c && c.list) || [];
    return { ticker: s, cik, name: (c && c.name) || '', at: c ? c.at : null, tx: Ins.merge(list, Ins.from(today())), read: list.length, bad: list.filter(x => x.bad).length, left: live ? live.left ?? 1 : (c && c.miss) || 0, busy: !!live, ...(stale ? { stale: true, err: job.err instanceof SecError ? job.err.message : 'Não consegui ler as declarações' } : {}) };
  }
  // ---------- grandes investidores ----------
  // CUSIP → símbolo. As carteiras só trazem o CUSIP; a SEC publica duas vezes por mês uma lista com os dois (a das entregas falhadas,
  // que apanha quase todas as ações com movimento). Guarda-se o que já se juntou; sem ela, procura-se pelo nome da empresa
  const unzip = b => {
    let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new SecError('A SEC deu um ficheiro que não percebi');
    const d = b.readUInt32LE(e + 16), at = b.readUInt32LE(d + 42), z = b.subarray(at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28) + b.readUInt32LE(d + 20));
    return (b.readUInt16LE(d + 10) === 0 ? z : zlib.inflateRawSync(z, { maxOutputLength: 80e6 })).toString('latin1');
  };
  const halves = () => { const L = [], d = new Date(now()); let y = d.getUTCFullYear(), m = d.getUTCMonth() + 1; for (let i = 0; i < 5; i++) { const k = `${y}${String(m).padStart(2, '0')}`; L.push(k + 'b', k + 'a'); if (--m === 0) { m = 12; y--; } } return L; };
  const cusips = () => once('cusips', async () => {
    const f = path.join(dir, 'cusips.json'), c = (await readJson(f, null)) || { at: 0, done: [], map: {} }; if (now() - c.at < (c.done.length ? 5 : 1) * DAY) return c.map;
    let got = 0, err = null; const fresh = [];
    try { for (const h of halves()) { if (c.done.includes(h) || got === 4) break; try { fresh.push(Fnd.pairs(unzip(await get(`${www}/files/data/fails-deliver-data/cnsfails${h}.zip`, 'bin', true)))); c.done.unshift(h); got++; } catch (e) { if (e.status !== 404) throw e; } } } catch (e) { err = e; }
    if (err && err.need) throw err;
    for (const L of fresh.reverse()) for (const [k, s] of L) c.map[k] = s;   // a mais recente fica por cima: há símbolos que mudam
    c.done = [...new Set(c.done)].sort().reverse().slice(0, 12); c.at = now(); await writeJson(f, c); return c.map;
  });
  // → função que diz a empresa de uma linha: { sym, cik } ou null
  async function namer() {
    const map = await tickers(), names = (await readJson(path.join(dir, 'tickers.json'), {})).names || {}, C = await cusips(), flat = new Map(Object.keys(map).map(k => [k.replace(/[^A-Z0-9]/g, ''), k]));
    return r => { const s = C[r.c] && flat.get(C[r.c].replace(/[^A-Z0-9]/g, '')) || names[Fnd.norm(r.n)]; return s ? { sym: s, cik: map[s] } : null; };
  }
  // as duas últimas carteiras de um investidor: { cik, name, period, filed, acc, prev, total, rows }. Uma entrega nunca muda: só se lê uma vez
  function fund(cik) {
    cik = +cik; if (!Number.isInteger(cik) || cik <= 0 || cik > 9999999999) return Promise.reject(new SecError('Investidor inválido', 400));
    return once('g' + cik, async () => {
      const f = path.join(dir, 'fundos', cik + '.json'), c = await readJson(f, null), have = c && c.v === FV; let L = have ? c.list : [], name = have ? c.name : '', stale = false;
      if (!have || now() - c.at > 6 * 36e5) {
        try {
          const j = await get(`${data}/submissions/CIK${String(cik).padStart(10, '0')}.json`), all = Fnd.filings(j), P = [...new Set(all.map(x => x.period))].sort().reverse().slice(0, 2), old = new Map(L.map(x => [x.acc, x])), list = [];
          if (!all.length) throw new SecError('Este investidor não entrega a carteira à SEC', 404);
          for (const x of all.filter(x => P.includes(x.period))) {
            if (old.has(x.acc)) { list.push(old.get(x.acc)); continue; }
            const d = Fnd.parse(await get(`${www}/Archives/edgar/data/${cik}/${x.acc.replace(/-/g, '')}/${x.acc}.txt`, 'text', true)); if (!d) throw new SecError('A SEC deu uma carteira que não percebi'); list.push({ ...x, ...d });
          }
          L = list; name = String(j.name || ''); await writeJson(f, { v: FV, at: now(), name, list });
        } catch (e) { if (!have) throw e; stale = true; }
      }
      const P = [...new Set(L.map(x => x.period))].sort().reverse(), cur = Fnd.combine(L.filter(x => x.period === P[0])), prev = P[1] === undefined || Fnd.nextQuarter(P[1]) !== P[0] ? null : Fnd.combine(L.filter(x => x.period === P[1])), k = Fnd.known(cik);
      return { cik, name: k ? k.name : Fnd.title(name), by: k ? k.by : '', period: P[0], filed: cur.filed, acc: cur.acc, prev: prev ? P[1] : null, total: Fnd.total(cur.rows), rows: Fnd.diff(cur.rows, prev && prev.rows), ...(stale ? { stale: true } : {}) };
    });
  }
  // carteira de um investidor, com o símbolo de cada empresa. mine: { syms, cusips } do utilizador → cada linha traz em `mine` o símbolo dele
  async function portfolio(cik, mine) {
    const o = await fund(cik), N = await namer(), map = await tickers(), own = new Map(((mine && mine.syms) || []).map(s => [map[s] || map[s.replace(/\./g, '-')], s]).filter(x => x[0])), cu = (mine && mine.cusips) || {};
    return { ...o, rows: o.rows.map(r => { const n = N(r), m = cu[r.c] || (n && own.get(n.cik)); return { ...r, sym: n ? n.sym : '', cik: n ? n.cik : 0, ...(m ? { mine: m } : {}) }; }) };
  }
  // espera por várias leituras até `wait` ms → [{ v } | { err } | { busy }]. As que não acabam a tempo continuam, e quem pediu volta a perguntar
  async function settle(P, wait) {
    const R = P.map(() => ({ busy: true })); let t; const all = Promise.all(P.map((p, i) => p.then(v => { R[i] = { v }; }, e => { if (e.need) R.need = e; R[i] = { err: e instanceof SecError ? e.message : 'Não consegui ler esta carteira' }; })));
    await Promise.race([all, new Promise(r => { t = setTimeout(r, wait); })]); clearTimeout(t); if (R.need) throw R.need; return R.slice();
  }
  const portfolios = async (ciks, mine, wait = 4000) => (await settle(ciks.map(c => portfolio(c, mine)), wait)).map((x, i) => ({ cik: ciks[i], ...x }));
  // quem declarou ter mais de 5% de uma empresa. Cada declaração é um pedido e fica guardada
  async function stakes(ticker) {
    const { s, cik } = await find(ticker);
    return once('k' + cik, async () => {
      const f = path.join(dir, cik + '-5pct.json'), c = await readJson(f, null), have = c && c.v === FV; if (have && now() - c.at < 6 * 36e5) return { ticker: s, cik, list: Fnd.holders(c.list) };
      try {
        const old = new Map((have ? c.list : []).map(x => [x.acc, x])), list = []; let bad = 0;
        for (const x of Fnd.stakes(await submissions(cik)).slice(0, 60)) {
          if (old.has(x.acc)) { list.push({ ...old.get(x.acc), ...x }); continue; }
          let xml = ''; try { xml = await get(`${www}/Archives/edgar/data/${cik}/${x.acc.replace(/-/g, '')}/${x.doc.split('/').at(-1)}`, 'text'); } catch (e) { if (e.status !== 404) throw e; }
          const d = Fnd.stake(xml, cik); if (d === null) bad++; list.push({ ...x, s: d || null });
        }
        await writeJson(f, { v: FV, at: now(), list }); return { ticker: s, cik, list: Fnd.holders(list), ...(bad ? { bad } : {}) };
      } catch (e) { if (have) return { ticker: s, cik, list: Fnd.holders(c.list), stale: true }; throw e; }
    });
  }
  // ---------- novidades das empresas do utilizador ----------
  // Lê os insiders e os mais de 5% de muitas empresas, uma de cada vez e em segundo plano: a primeira leitura são centenas de pedidos
  // por empresa. Cada uma volta a ver-se de hora a hora; se falhar, daqui a um quarto de hora. Se a SEC recusar, pára-se logo
  const line = new Set(), tried = new Map(); let working = false;   // tried: símbolo → { at, err }
  function warm(syms) {
    for (const s of syms) { const t = tried.get(s); if (!line.has(s) && !(t && now() - t.at < (t.err ? 15 * 60e3 : 36e5))) line.add(s); }
    if (working || !line.size) return; working = true;
    (async () => {
      while (line.size) {
        const [s] = line; let err = null; const bad = m => { err = new SecError(m || 'A SEC não respondeu'); };
        try { const a = await insiders(s, 36e5), b = await stakes(s); if (a.stale) bad(a.err); else if (b.stale) bad(); } catch (e) { err = e; }
        for (const k of err && err.status !== 404 ? [...line] : [s]) { tried.set(k, { at: now(), err: err && err.status !== 404 ? err.message : '' }); line.delete(k); }
      }
    })().catch(e => console.error('[sec]', e.message)).finally(() => { working = false; });
  }
  // T: [{ sym, us, isin, name, held }] → { left, err, companies, funds } para server/novidades.js. Responde já com o que está guardado;
  // left diz quantas leituras ainda correm, e quem pediu volta a perguntar
  async function news(T, ciks, wait = 1500) {
    if (!(await getContact())) throw new SecError('Falta o contacto que a SEC pede', 409, { need: 'contact' });
    const map = await tickers(), C = new Map(), from = Ins.from(new Date(now()).toISOString().slice(0, 10)), mine = { syms: [], cusips: {} };
    for (const t of T) { const cik = map[t.us] || map[t.us.replace(/\./g, '-')]; if (cik && !C.has(cik)) C.set(cik, { ...t, name: Fnd.title(t.name || t.us), cik }); }
    const L = [...C.values()].slice(0, 100); for (const t of L) { mine.syms.push(t.us); const c = Fnd.cusip(t.isin); if (c) mine.cusips[c] = t.us; }
    warm(L.map(t => t.us)); const R = await settle(ciks.map(c => portfolio(c, mine)), wait), companies = [];
    for (const { isin, ...t } of L) {
      const a = await readJson(path.join(dir, t.cik + '-insiders.json'), null), b = await readJson(path.join(dir, t.cik + '-5pct.json'), null);
      companies.push({ ...t, tx: a && a.v === IV && !a.miss ? Ins.merge(a.list, from) : null, five: b && b.v === FV ? Fnd.crossings(b.list) : null });
    }
    const err = L.map(t => tried.get(t.us)).find(t => t && t.err);
    return { left: L.filter(t => line.has(t.us)).length + R.filter(x => x.busy).length, err: err ? err.err : (R.find(x => x.err) || {}).err || '', companies, funds: R.filter(x => x.v).map(x => x.v) };
  }
  // investidores que seguem uma empresa: { funds: [{ cik, name, by, period, filed, rows } | { cik, err }], left, five }
  async function investors(ticker, ciks, isin = '', wait = 4000) {
    const { s, cik } = await find(ticker), own = Fnd.cusip(isin), R = await settle([stakes(s), ...ciks.map(c => portfolio(c))], wait), five = R.shift();
    return { ticker: s, cik, left: R.filter(x => x.busy).length + (five.busy ? 1 : 0), five: five.v || (five.err ? { err: five.err } : { busy: true }),
      funds: R.map((x, i) => (x.v ? (({ rows, ...o }) => ({ ...o, rows: rows.filter(r => r.cik === cik || own && r.c === own) }))(x.v) : { cik: ciks[i], ...x })) };
  }
  // quem entregou carteiras nos dois últimos trimestres, para procurar pelo nome
  const managers = () => once('gestoras', async () => {
    const f = path.join(dir, 'gestoras.json'), c = await readJson(f, null); if (c && now() - c.at < 14 * DAY) return c.list;
    try {
      const d = new Date(now()), M = new Map(); let y = d.getUTCFullYear(), q = Math.floor(d.getUTCMonth() / 3) + 1;
      for (let i = 0; i < 2; i++) { try { const b = await get(`${www}/Archives/edgar/full-index/${y}/QTR${q}/form.gz`, 'bin', true); for (const [k, n] of Fnd.index((b[0] === 0x1f && b[1] === 0x8b ? zlib.gunzipSync(b, { maxOutputLength: 200e6 }) : b).toString('latin1'))) if (!M.has(k)) M.set(k, n); } catch (e) { if (e.status !== 404) throw e; } if (--q === 0) { q = 4; y--; } }
      if (!M.size) throw new SecError('A SEC deu uma lista de investidores vazia'); await writeJson(f, { at: now(), list: [...M] }); return [...M];
    } catch (e) { if (c) return c.list; throw e; }
  });
  async function searchFunds(q) {
    q = String(q || '').trim().slice(0, 80); if (q.length < 2) throw new SecError('Escreve pelo menos duas letras', 400);
    const K = Fnd.KNOWN.filter(k => Fnd.match(q, k[1] + ' ' + k[2])).map(k => ({ cik: k[0], name: k[1], by: k[2] })), seen = new Set(K.map(x => x.cik)), L = (await managers()).filter(([c, n]) => !seen.has(c) && Fnd.match(q, n)).sort((a, b) => a[1].length - b[1].length);
    return { list: [...K, ...L.map(([cik, name]) => ({ cik, name: Fnd.title(name), by: '' }))].slice(0, 20), more: Math.max(0, K.length + L.length - 20) };
  }
  const documents = async (ticker, acc) => (await filing(ticker, acc)).docs;
  // um ficheiro dessa entrega (o anexo ou uma imagem dele). Guarda-se da primeira vez que se abre e deixa de precisar da SEC
  async function file(ticker, acc, name) {
    const F = await filing(ticker, acc); if (!F.files.includes(name) || !FILE_RE.test(name)) throw new SecError('Ficheiro desconhecido', 404);
    const f = path.join(dir, 'ficheiros', acc, name); try { return await fsp.readFile(f); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    return once('f' + acc + name, async () => {
      const b = await get(`${www}/Archives/edgar/data/${F.cik}/${acc.replace(/-/g, '')}/${encodeURIComponent(name)}`, 'bin'), tmp = f + '.tmp';
      await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(tmp, b); await fsp.rename(tmp, f); return b;
    });
  }
  return { company, results, documents, file, segments, insiders, portfolio, portfolios, stakes, investors, news, searchFunds, facts, setContact, getContact };
}
module.exports = { create, SecError };
