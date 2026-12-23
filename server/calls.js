'use strict';
// Transcrições das conferências de resultados, da Alpha Vantage, com a chave de cada utilizador (o plano grátis dá 25 pedidos
// por dia). A licença é de uso pessoal: cada transcrição fica guardada na pasta do utilizador que a pediu, e não é partilhada.
const path = require('node:path');
const fsp = require('node:fs/promises');

const SYM_RE = /^[A-Z0-9][A-Z0-9.-]{0,9}$/, Q_RE = /^(19|20)\d\dQ[1-4]$/;
class CallError extends Error { constructor(msg, status = 502, extra) { super(msg); this.status = status; Object.assign(this, extra); } }

function create({ readJson, writeJson, userDir, base = '', fetchFn = fetch }) {
  const dir = uid => path.join(userDir(uid), 'transcripts');
  async function saved(uid, sym) {
    let L = []; try { L = await fsp.readdir(dir(uid)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    return L.filter(n => n.startsWith(sym + '_') && n.endsWith('.json')).map(n => n.slice(sym.length + 1, -5)).filter(q => Q_RE.test(q));
  }
  // → { symbol, quarter, parts: [{ who, role, text }] }
  async function transcript(uid, key, symbol, quarter) {
    const sym = String(symbol || '').trim().toUpperCase(), q = String(quarter || '').trim().toUpperCase();
    if (!SYM_RE.test(sym)) throw new CallError('Símbolo inválido', 400);
    if (!Q_RE.test(q)) throw new CallError('Trimestre inválido', 400);
    const f = path.join(dir(uid), `${sym}_${q}.json`), c = await readJson(f, null); if (c) return c;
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
    if (!parts.length) throw new CallError('A Alpha Vantage não tem a transcrição deste trimestre. Se os resultados saíram há pouco, tenta daqui a uns dias.', 404);
    const o = { symbol: sym, quarter: q, parts }; await fsp.mkdir(dir(uid), { recursive: true }); await writeJson(f, o); return o;
  }
  return { transcript, saved };
}
module.exports = { create, CallError };
