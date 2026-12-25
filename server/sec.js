'use strict';
// Contas das empresas entregues à SEC (o regulador americano): gratuitas e sem chave. A SEC pede que cada programa diga
// quem é, com um contacto, e no máximo 10 pedidos por segundo. A resposta tem vários MB: guarda-se só o que se usa
// em DATA_DIR/cache/sec, partilhado por todos os utilizadores (são dados públicos).
const path = require('node:path');
const fsp = require('node:fs/promises');
const Fund = require('../public/fund.js');
const Seg = require('./segmentos.js');
const Ins = require('../public/insiders.js');

const V = 5, DV = 1, SV = 2, IV = 1, MAX_FILE = 40e6, DAY = 864e5, TICKER_RE = /^[A-Z0-9][A-Z0-9.-]{0,9}$/;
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
  function get(url, as = 'json') {   // as: json, text ou bin
    const run = async () => {
      const c = await getContact(); if (!c) throw new SecError('Falta o contacto que a SEC pede', 409, { need: 'contact' });
      let r; try { r = await fetchFn(url, { headers: { 'User-Agent': `Mealheiro/${version} ${c}`, Accept: as === 'json' ? 'application/json' : '*/*' }, redirect: 'error', signal: AbortSignal.timeout(30e3) }); }
      catch (e) { throw new SecError(e.name === 'TimeoutError' ? 'A SEC não respondeu a tempo' : 'Não consegui ligar à SEC'); }
      if (r.status === 404) throw new SecError('A SEC não tem contas desta empresa', 404);
      if (r.status === 403 || r.status === 429) throw new SecError(`A SEC recusou o pedido (${r.status}). Espera uns minutos e confirma o contacto.`);
      if (!r.ok) throw new SecError('A SEC respondeu com o erro ' + r.status);
      try { if (as === 'bin') { const b = Buffer.from(await r.arrayBuffer()); if (b.length > MAX_FILE) throw new SecError('Este documento é grande demais para guardar: abre-o no site da SEC'); return b; } return as === 'text' ? await r.text() : await r.json(); } catch (e) { if (e instanceof SecError) throw e; throw new SecError('A SEC deu uma resposta que não percebi'); }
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
        const j = await get(`${data}/submissions/CIK${String(cik).padStart(10, '0')}.json`), L = Ins.filings(j, Ins.from(today())), old = new Map(((c && c.list) || []).map(x => [x.acc, x])), list = L.map(x => old.get(x.acc)).filter(Boolean), todo = L.filter(x => !old.has(x.acc)); job.left = todo.length;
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
  return { company, results, documents, file, segments, insiders, facts, setContact, getContact };
}
module.exports = { create, SecError };
