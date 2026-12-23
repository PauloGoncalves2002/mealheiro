'use strict';
// Transcrições das conferências de resultados, da Alpha Vantage, com a chave de cada utilizador (o plano grátis dá 25 pedidos
// por dia). A licença é de uso pessoal: cada transcrição fica guardada na pasta do utilizador que a pediu, e não é partilhada.
const path = require('node:path');
const fsp = require('node:fs/promises');

const SYM_RE = /^[A-Z0-9][A-Z0-9.-]{0,9}$/, Q_RE = /^(19|20)\d\dQ[1-4]$/;
const NONE = 'A Alpha Vantage ainda não tem a transcrição deste trimestre. A app volta a perguntar daqui a 12 horas, para não gastar pedidos.';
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
    let j; try {
      const r = await fetchFn((base || 'https://www.alphavantage.co') + '/query?' + new URLSearchParams({ function: 'EARNINGS_CALL_TRANSCRIPT', symbol: sym, quarter: q, apikey: key }), { redirect: 'error', signal: AbortSignal.timeout(30e3) });
      if (!r.ok) throw new CallError('A Alpha Vantage respondeu com o erro ' + r.status); j = await r.json();
    } catch (e) { if (e instanceof CallError) throw e; throw new CallError(e.name === 'TimeoutError' ? 'A Alpha Vantage não respondeu a tempo' : 'Não consegui ler a resposta da Alpha Vantage'); }
    // os avisos da Alpha Vantage trazem a chave no texto: não passam para a página
    const warn = String((j && (j.Information || j.Note || j['Error Message'])) || '');
    if (/rate limit|per day|per minute|per second|frequency/i.test(warn)) throw new CallError('Chegaste ao limite de pedidos da Alpha Vantage (25 por dia no plano grátis). As transcrições já guardadas continuam a abrir.', 429);
    if (/premium/i.test(warn)) throw new CallError('A Alpha Vantage só dá esta transcrição nos planos pagos', 402);
    if (warn) throw new CallError('A Alpha Vantage recusou o pedido. Confirma a chave em Definições › Cotações.');
    const parts = (Array.isArray(j && j.transcript) ? j.transcript : []).filter(p => p && p.content).map(p => ({ who: String(p.speaker || ''), role: String(p.title || ''), text: String(p.content) }));
    await fsp.mkdir(dir(uid), { recursive: true });
    if (!parts.length) { await writeJson(f, { none: now() }); throw new CallError(NONE, 404); }
    const o = { symbol: sym, quarter: q, parts }; await writeJson(f, o); return o;
  }
  // restaurar uma cópia apaga a pasta do utilizador: as transcrições voltam ao sítio, porque custaram pedidos
  async function keep(uid) {
    const L = new Map(); try { for (const n of await fsp.readdir(dir(uid))) L.set(n, await fsp.readFile(path.join(dir(uid), n))); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    return async () => { if (!L.size) return; await fsp.mkdir(dir(uid), { recursive: true }); for (const [n, b] of L) await fsp.writeFile(path.join(dir(uid), n), b); };
  }
  return { transcript, saved, keep };
}
module.exports = { create, CallError };
