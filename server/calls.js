'use strict';
// Transcrições das conferências de resultados, da Alpha Vantage, com a chave de cada utilizador (o plano grátis dá 25 pedidos
// por dia). A licença é de uso pessoal: cada transcrição fica guardada na pasta do utilizador que a pediu, e não é partilhada.
const path = require('node:path');
const fsp = require('node:fs/promises');
const Fundos = require('../public/fundos.js');

const SYM_RE = /^[A-Z0-9][A-Z0-9.-]{0,9}$/, Q_RE = /^(19|20)\d\dQ[1-4]$/;
const NONE = 'A Alpha Vantage ainda não tem a transcrição deste trimestre. A app volta a perguntar daqui a 12 horas, para não gastar pedidos.';
const NOLIST = 'A Alpha Vantage não tem a lista de acionistas desta empresa';
class CallError extends Error { constructor(msg, status = 502, extra) { super(msg); this.status = status; Object.assign(this, extra); } }

function create({ readJson, writeJson, userDir, base = '', now = Date.now, fetchFn = fetch }) {
  const dir = uid => path.join(userDir(uid), 'transcripts');
  async function saved(uid, sym) {
    let L = []; try { L = await fsp.readdir(dir(uid)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const out = []; for (const n of L) { const q = n.slice(sym.length + 1, -5); if (n === `${sym}_${q}.json` && Q_RE.test(q) && ((await readJson(path.join(dir(uid), n), null)) || {}).parts) out.push(q); }
    return out;
  }
  const flying = new Map();   // dois pedidos iguais ao mesmo tempo gastam só um
  // → { symbol, quarter, parts: [{ who, role, text }] }
  async function transcript(uid, key, symbol, quarter) {
    const sym = String(symbol || '').trim().toUpperCase(), q = String(quarter || '').trim().toUpperCase();
    if (!SYM_RE.test(sym)) throw new CallError('Símbolo inválido', 400);
    if (!Q_RE.test(q)) throw new CallError('Trimestre inválido', 400);
    const f = path.join(dir(uid), `${sym}_${q}.json`), c = await readJson(f, null), k = uid + f; if (c && c.parts) return c;
    if (c && now() - c.none < 12 * 36e5) throw new CallError(NONE, 404);   // também se guarda o «não há», para não gastar outro pedido
    if (!flying.has(k)) flying.set(k, ask(uid, key, sym, q, f).finally(() => flying.delete(k))); return flying.get(k);
  }
  async function ask(uid, key, sym, q, f) {
    if (!key) throw new CallError('Falta a chave da Alpha Vantage', 409, { need: 'avkey' });
    const j = await query({ function: 'EARNINGS_CALL_TRANSCRIPT', symbol: sym, quarter: q, apikey: key }, 'A Alpha Vantage só dá esta transcrição nos planos pagos', 'As transcrições já guardadas continuam a abrir.');
    const parts = (Array.isArray(j && j.transcript) ? j.transcript : []).filter(p => p && p.content).map(p => ({ who: String(p.speaker || ''), role: String(p.title || ''), text: String(p.content) }));
    await fsp.mkdir(dir(uid), { recursive: true });
    if (!parts.length) { await writeJson(f, { none: now() }); throw new CallError(NONE, 404); }
    const o = { symbol: sym, quarter: q, parts }; await writeJson(f, o); return o;
  }
  async function query(params, paid, kept) {
    let j; try {
      const r = await fetchFn((base || 'https://www.alphavantage.co') + '/query?' + new URLSearchParams(params), { redirect: 'error', signal: AbortSignal.timeout(30e3) });
      if (!r.ok) throw new CallError('A Alpha Vantage respondeu com o erro ' + r.status); j = await r.json();
    } catch (e) { if (e instanceof CallError) throw e; throw new CallError(e.name === 'TimeoutError' ? 'A Alpha Vantage não respondeu a tempo' : 'Não consegui ler a resposta da Alpha Vantage'); }
    // os avisos da Alpha Vantage trazem a chave no texto: não passam para a página
    const warn = String((j && (j.Information || j.Note || j['Error Message'])) || '');
    if (/rate limit|per day|per minute|per second|frequency/i.test(warn)) throw new CallError('Chegaste ao limite de pedidos da Alpha Vantage (25 por dia no plano grátis). ' + kept, 429);
    if (/premium/i.test(warn)) throw new CallError(paid, 402);
    if (warn) throw new CallError('A Alpha Vantage recusou o pedido. Confirma a chave em Definições › Cotações.');
    return j;
  }
  // quem tem mais ações de uma empresa. A lista muda uma vez por trimestre: fica guardada, junto das transcrições, e só se volta a pedir quando
  // passa o prazo de entrega do trimestre seguinte. Sem `ask` devolve só o que já está guardado: { list, old } ou null
  async function holders(uid, key, symbol, ask) {
    const sym = String(symbol || '').trim().toUpperCase(); if (!SYM_RE.test(sym)) throw new CallError('Símbolo inválido', 400);
    const f = path.join(dir(uid), `${sym}_acionistas.json`), c = await readJson(f, null), k = uid + f, due = c && c.list && now() > Date.parse(Fundos.deadline(Fundos.nextQuarter(c.list.period))) + 3 * 864e5;
    // depois do prazo a Alpha Vantage pode ainda não ter o trimestre novo: não se gasta mais do que um pedido por dia
    const kept = c && c.list ? { list: c.list, old: !!due && now() - c.at > 864e5 } : null; if (!ask || kept && !kept.old) return kept;
    if (c && c.none && now() - c.none < 12 * 36e5) throw new CallError(NOLIST, 404); if (!key) throw new CallError('Falta a chave da Alpha Vantage', 409, { need: 'avkey' });
    if (!flying.has(k)) flying.set(k, (async () => {
      const list = Fundos.crowd(await query({ function: 'INSTITUTIONAL_HOLDINGS', symbol: sym, apikey: key }, 'A Alpha Vantage só dá esta lista nos planos pagos', 'As listas já guardadas continuam a abrir.')); await fsp.mkdir(dir(uid), { recursive: true });
      if (!list) { if (!kept) await writeJson(f, { none: now() }); throw new CallError(NOLIST, 404); } await writeJson(f, { at: now(), list }); return { list, old: false };
    })().finally(() => flying.delete(k))); return flying.get(k);
  }
  // restaurar uma cópia apaga a pasta do utilizador: as transcrições voltam ao sítio, porque custaram pedidos
  async function keep(uid) {
    const L = new Map(); try { for (const n of await fsp.readdir(dir(uid))) L.set(n, await fsp.readFile(path.join(dir(uid), n))); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    return async () => { if (!L.size) return; await fsp.mkdir(dir(uid), { recursive: true }); for (const [n, b] of L) await fsp.writeFile(path.join(dir(uid), n), b); };
  }
  return { transcript, saved, holders, keep };
}
module.exports = { create, CallError };
