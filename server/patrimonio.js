'use strict';
// Património numa data passada, para o relatório mensal. Usa as mesmas contas que a página (buildWallet em public/app.js) e que o
// widget (server/widget.js): quem mudar uma, muda as outras.
const R = require('./rules.js');
const Invest = require('../public/invest.js');

const GROUP = { cash: 'liq', invest: 'inv', asset: 'bens', debt: 'div' };
const upTo = (L, d) => { let v = null; for (const p of L) { if (p.d <= d) v = p.v; else break; } return v; };
// o que pedir às cotações: cada título da DEGIRO desde a primeira compra
function marketItems(st, dg) {
  const first = {}, last = {}, ccy = {};
  for (const t of dg.slice().sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))) { if (!t.isin) continue; if (!first[t.isin]) first[t.isin] = t.date; last[t.isin] = t; }
  for (const p of Invest.fifo(dg).pos) ccy[p.isin] = p.ccy;
  return Object.keys(first).map(isin => ({ isin, symbol: (st.yahoo || {})[isin] || '', ex: last[isin].refEx || '', venue: last[isin].exchange || '', ccy: ccy[isin] || '', from: first[isin] }));
}
// Contas à vista, cada uma com at(dia) => { liq, inv, bens, div } na moeda base, ou null se ainda não tinha nada nesse dia.
//   movs: R.movements(); dg: linhas da DEGIRO; mkt: resposta de market().load() ou null (as posições contam então pelo custo)
// missing(dia): posições da DEGIRO sem cotação nesse dia
function history(st, movs, dg, mkt, today) {
  const base = R.baseCcy(st), B = (v, c) => R.toBase(st, v, c || base), liq = Invest.cashIsLiquid(st), per = {};
  for (const t of movs.slice().reverse()) if (t.acc) (per[t.acc] || (per[t.acc] = [])).push(t);
  const dgName = R.accName(st, 'degiro'), dgAcc = dg.length ? R.accFind(st, dgName) : null;
  const tl = dg.length ? Invest.timeline(dg, mkt, today, { by: true }) : [], money = liq ? new Set(Invest.fifo(dg).pos.filter(p => Invest.classOf(p.name) === 'cash').map(p => p.isin)) : new Set();
  const noFx = new Set(), accs = (st.accounts || []).filter(a => !a.hidden).map(a => {
    const kind = GROUP[a.kind] ? a.kind : 'cash', g = GROUP[kind], H = [], ccy = a.ccy || base, put = (group, at) => H.push({ group, at });
    if (ccy !== base && B(1, ccy) == null) noFx.add(a.name);
    if (!['asset', 'debt'].includes(kind) || a.debt === 'card') {
      const P = []; let cur = null;
      for (const t of per[a.id] || []) { if (t.noBal) continue; cur = Math.round((t.balance != null ? t.balance : (cur == null ? +a.open || 0 : cur) + (t.amountOrig ?? t.amount)) * 100) / 100; if (P.length && P.at(-1).d === t.date) P.at(-1).v = cur; else P.push({ d: t.date, v: cur }); }
      if (!P.length && +a.open) P.push({ d: '0000-01-01', v: +a.open });
      // o saldo negativo de uma corretora é margem: conta nas dívidas
      put(v => (kind === 'invest' ? (v < 0 ? 'div' : liq ? 'liq' : 'inv') : g), d => B(upTo(P, d), ccy));
    } else {
      const V = (st.vals || []).filter(v => v.acc === a.id).sort((x, y) => x.date.localeCompare(y.date)).map(v => ({ d: v.date, v: (kind === 'debt' ? -1 : 1) * v.value }));
      put(() => g, d => B(upTo(V, d), ccy));
    }
    if (kind === 'invest') {
      if (dgAcc && dgAcc.id === a.id) {
        const sum = f => { const S = tl.map(x => ({ d: x.d, v: Object.entries(x.by).reduce((s, [k, v]) => s + (f(k) ? v : 0), 0) })); return d => B(upTo(S, d), 'EUR'); };
        put(() => 'inv', sum(k => !money.has(k))); if (money.size) put(() => 'liq', sum(k => money.has(k)));
      }
      const by = {}; for (const t of st.trades || []) if (t.acc === a.id) (by[t.asset] || (by[t.asset] = [])).push(t);
      for (const [id, L] of Object.entries(by)) {
        const as = (st.assets || []).find(x => x.id === id); if (!as) continue; L.sort((x, y) => x.date.localeCompare(y.date));
        put(() => (liq && Invest.classOf(as.name, as.cls) === 'cash' ? 'liq' : 'inv'), d => { const q = L.reduce((s, t) => (t.date <= d ? s + t.qty : s), 0), p = q && Invest.priceAt(as, d, L); return !L.some(t => t.date <= d) ? null : q && p != null ? B(q * p, as.ccy) : 0; });
      }
    }
    return { id: a.id, name: a.name, at: d => { const o = { liq: 0, inv: 0, bens: 0, div: 0 }; let any = false; for (const h of H) { const v = h.at(d); if (v != null) { any = true; o[typeof h.group === 'function' ? h.group(v) : h.group] += v; } } return any ? o : null; } };
  });
  return { accs, noFx: [...noFx], missing: d => { let n = 0; for (const x of tl) { if (x.d <= d) n = x.missing; else break; } return n; } };
}
module.exports = { history, marketItems };
