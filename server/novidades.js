'use strict';
// Novidades de insiders e de grandes investidores nas empresas do utilizador: contas sobre o que server/sec.js leu. A página, os
// avisos (server/avisos-tipos.js) e o MCP partem daqui.
// companies: [{ sym, us, name, held, cik, tx (Insiders.merge), five (Fundos.crossings) }], tx e five a null se ainda
// não se leram. funds: [{ cik, name, period, filed, acc, rows }], com o símbolo do utilizador em rows[].mine
const Ins = require('../public/insiders.js');

const DAY = 864e5, SELL_MIN = 1e6, MONTHS = 6, MAX = 400;
const plus = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10), sum = (L, f) => L.reduce((s, x) => s + (f(x) || 0), 0);
// decisões de comprar ou vender em bolsa. As marcadas com antecedência (plano 10b5-1) não contam
const free = (tx, k) => (tx || []).filter(t => t.k === k && !t.plan);
// uma declaração pode trazer vários dias: conta como uma só. → [{ id, d (entrega), at (último dia), who, role, ids, v, q, share }]
function filings(tx, k) {
  const M = new Map(); for (const t of free(tx, k)) M.set(t.acc, [...(M.get(t.acc) || []), t]);
  return [...M].map(([acc, L]) => {
    const last = L.reduce((a, b) => (b.date >= a.date ? b : a)), q = sum(L, t => t.q), had = last.after == null ? 0 : k === 'P' ? last.after - q : last.after + q;
    return { id: acc, d: last.filed, at: last.date, who: last.who, role: last.role, ids: last.ids.join(), v: L.every(t => t.p == null) ? null : sum(L, Ins.value), q, share: had > 0 ? q / had : null, ...(last.amend ? { amend: true } : {}) };
  });
}
// quantas pessoas diferentes compraram nos `days` dias até esse dia
const buyers = (tx, day, days) => new Set(free(tx, 'P').filter(t => t.date <= day && t.date > plus(day, -days)).map(t => t.ids.join())).size;

// lista por ordem de chegada: { t: 'buy' | 'sell' | 'five' | 'fund', d, sym, name, … }
function feed({ companies, funds }, today) {
  const from = Ins.since(today, MONTHS), out = [];
  for (const c of companies) {
    const x = { sym: c.sym, us: c.us, name: c.name }, five = c.five || [];
    for (const f of filings(c.tx, 'P')) out.push({ t: 'buy', ...x, ...f, n: buyers(c.tx, f.at, 30) });
    for (const f of filings(c.tx, 'S')) if (f.v >= SELL_MIN) out.push({ t: 'sell', ...x, ...f });
    for (const f of five) out.push({ t: 'five', ...x, id: f.acc, d: f.date, who: f.who, more: f.more, pct: f.pct, kind: f.kind });
  }
  for (const f of funds) for (const r of moves(f, companies)) out.push({ t: 'fund', d: f.filed, id: f.cik + r.c, cik: f.cik, fund: f.name, period: f.period, ...r });
  return out.filter(e => e.d >= from).map(({ ids, ...e }) => e).sort((a, b) => (a.d > b.d ? -1 : a.d < b.d ? 1 : 0)).slice(0, MAX);
}
// o que um investidor mudou nas empresas do utilizador, sem as opções, do maior para o mais pequeno
function moves(f, companies) {
  const by = new Map(companies.map(c => [c.us, c]));
  return f.rows.filter(r => r.mine && by.has(r.mine) && !r.o && r.m && r.m !== 'same').sort((a, b) => Math.max(b.v, b.was || 0) - Math.max(a.v, a.was || 0)).map(r => ({ sym: by.get(r.mine).sym, us: r.mine, name: by.get(r.mine).name, c: r.c, m: r.m, chg: r.d }));
}
// valores para as colunas de Ativos: { símbolo: { buy, sell, funds } }. buy e sell: US$ em 12 meses; funds: quantos dos seguidos têm a
// empresa. Falta (null) o que ainda não se leu
function stats({ companies, funds }, today, follows = funds.length) {
  const from = Ins.since(today, 12), o = {}, tot = (tx, k) => (tx ? sum(free(tx, k).filter(t => t.date >= from), Ins.value) : null);
  for (const c of companies) o[c.sym] = { buy: tot(c.tx, 'P'), sell: tot(c.tx, 'S'), funds: follows ? funds.filter(f => f.rows.some(r => r.mine === c.us && r.q > 0 && !r.o)).length : null };
  return o;
}
module.exports = { feed, stats, filings, buyers, moves, SELL_MIN, MONTHS };
