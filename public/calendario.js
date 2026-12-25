// Calendário de investimentos, partilhado pela página, pelo servidor e pelo MCP: próximos dividendos e apresentações de resultados.
// Precisa de invest.js e fund.js. Os dados chegam por símbolo (server/calendar.js):
//   { ccy, divs: [[data sem direito, valor por ação]],            histórico do Yahoo
//     av: [{ ex, pay, amt }],                                      dividendos anunciados (Alpha Vantage)
//     earn: [{ d, end, eps, ccy, time }], past: [data, ...] }      próximos resultados (Alpha Vantage) e os já apresentados (SEC)
// O que ainda não foi anunciado é uma previsão, feita a partir do que a empresa fez no último ano (est: true).
(function (root) {
  const node = typeof module !== 'undefined' && typeof require !== 'undefined';
  const Invest = node ? require('./invest.js') : root.Invest, Fund = node ? require('./fund.js') : root.Fund;
  const C = {}, DAY = 864e5;
  const plus = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10), days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
  const median = L => { const s = L.slice().sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
  C.plus = plus;

  // ativos com calendário: as posições abertas (somadas, se estiverem em várias contas) e depois os da watchlist
  C.titles = function (st, positions) {
    const M = new Map(), has = s => s && Fund.hasAccounts(s);
    for (const x of positions || []) if (x.open && has(x.symbol) && x.cls !== 'crypto' && x.cls !== 'metal') {
      const k = x.symbol.toUpperCase(), t = M.get(k); if (t) { t.qty += x.qty; continue; }
      M.set(k, { sym: x.symbol, us: Fund.symbol(x.symbol, st.secMap), name: x.name, qty: x.qty, held: true });
    }
    for (const w of Array.isArray(st.watchlist) ? st.watchlist : []) if (w && has(w.sym) && !M.has(w.sym.toUpperCase())) M.set(w.sym.toUpperCase(), { sym: w.sym, us: Fund.symbol(w.sym, st.secMap), name: w.name || w.sym, qty: 0, held: false });
    return [...M.values()];
  };

  // histórico do Yahoo com os anunciados. O valor do Yahoo ganha, porque já vem acertado aos desdobramentos
  C.known = function (raw) {
    const L = (raw.divs || []).map(([ex, amt]) => ({ ex, amt })).sort((a, b) => a.ex.localeCompare(b.ex)), end = L.length ? L[L.length - 1].ex : '';
    for (const a of raw.av || []) {
      const same = L.find(x => Math.abs(days(x.ex, a.ex)) <= 5);
      if (same) { if (a.pay) same.pay = a.pay; } else if (a.ex > end && a.amt > 0) L.push({ ex: a.ex, amt: a.amt, ...(a.pay ? { pay: a.pay } : {}) });
    }
    return L.sort((a, b) => a.ex.localeCompare(b.ex));
  };
  // Dividendos que se esperam até à data `to`, a repetir os do último ano (364 dias depois, para calhar no mesmo dia da semana)
  C.project = function (known, today, to) {
    if (!known.length) return [];
    // um valor muito acima do habitual é um dividendo extraordinário: não se repete
    const near = known.filter(x => x.ex > plus(known[known.length - 1].ex, -400)).map(x => x.amt); if (near.length > 3) known = known.filter(x => x.amt <= median(near) * 2.5);
    const last = known[known.length - 1].ex, year = known.filter(x => x.ex > plus(last, -350)), prev = known[known.length - year.length - 1], all = prev && days(prev.ex, year[0].ex) < 400 ? [prev, ...year] : year, gaps = all.slice(1).map((x, i) => days(all[i].ex, x.ex)), max = gaps.length ? Math.max(...gaps) : 365, mid = gaps.length ? median(gaps) : 365;
    if (days(last, today) > max + 45) return [];   // falhou a última data esperada: pode ter deixado de pagar
    const A = year.map(x => x.amt), steady = year.length >= 3 && Math.max(...A) <= Math.min(...A) * 1.5, lags = known.filter(x => x.pay && x.pay >= x.ex).slice(-6).map(x => days(x.ex, x.pay)), lag = lags.length ? Math.round(median(lags)) : null, out = [];
    for (let k = 1; k <= 3; k++) for (const x of year) {
      const ex = plus(x.ex, 364 * k); if (ex <= today || ex > to || days(last, ex) < mid / 2) continue;
      let pay = lag == null ? '' : plus(ex, lag); const wd = pay && new Date(pay).getUTCDay(); if (wd === 6) pay = plus(pay, 2); else if (pay && wd === 0) pay = plus(pay, 1);
      out.push({ ex, ...(pay ? { pay } : {}), amt: steady ? A[A.length - 1] : x.amt, est: true });
    }
    return out.sort((a, b) => a.ex.localeCompare(b.ex));
  };
  // próxima apresentação de resultados: a data publicada ou, sem ela, a do mesmo trimestre do ano passado
  C.nextResults = function (raw, today) {
    const E = (raw.earn || []).filter(e => e.d >= today).sort((a, b) => a.d.localeCompare(b.d)); if (E.length) return E.map(e => ({ ...e, est: false }));
    const P = [...new Set(raw.past || [])].sort(), last = P[P.length - 1]; if (!last || days(last, today) > 220) return [];
    const d = P.filter(x => x > plus(last, -350)).map(x => plus(x, 364)).find(x => x > today && days(last, x) > 45); return d ? [{ d, est: true }] : [];
  };

  // Tudo junto, do dia 1 deste mês até daqui a um ano.
  //   data: { símbolo: dados }; opt: { today, eurusd }
  //   ev: [{ date, type: 'ex' | 'pay' | 'res', sym, name, held, qty, est, amt, ccy, total (na moeda base), div }], por data
  //   divs: um por dividendo, com o mês em que conta (o do pagamento ou, se não se souber, o do dia sem direito)
  C.build = function (st, titles, data, opt) {
    const today = opt.today, from = today.slice(0, 8) + '01', to = plus(today, 365), ev = [], divs = [], base = /^[A-Z]{3}$/.test(st.baseCcy || '') ? st.baseCcy : 'EUR';
    const conv = (v, c) => { const r = Invest.toBase(st, v, c); return r == null && c === 'USD' && base === 'EUR' && opt.eurusd > 0 ? v / opt.eurusd : r; };
    for (const t of titles) {
      const raw = (data || {})[t.sym]; if (!raw) continue;
      const K = C.known(raw), who = { sym: t.sym, name: t.name, held: t.held, qty: t.qty };
      for (const x of [...K.filter(x => (x.pay || x.ex) >= from), ...C.project(K, today, to)]) {
        const d = { ...who, ex: x.ex, pay: x.pay || '', amt: x.amt, ccy: raw.ccy || '', est: !!x.est, total: t.held ? conv(x.amt * t.qty, raw.ccy) : null }; d.month = (d.pay || d.ex).slice(0, 7); divs.push(d);
        for (const [type, date] of [['ex', d.ex], ['pay', d.pay]]) if (date && date >= from && date <= to) ev.push({ ...who, type, date, amt: d.amt, ccy: d.ccy, est: d.est, total: d.total, div: d });
      }
      for (const p of [...new Set(raw.past || [])]) if (p >= from && p < today) ev.push({ ...who, type: 'res', date: p, est: false });
      for (const e of C.nextResults(raw, today)) if (e.d <= to) ev.push({ ...who, type: 'res', date: e.d, est: e.est, end: e.end || '', eps: e.eps == null ? null : e.eps, eccy: e.ccy || '', time: e.time || '' });
    }
    const R = { res: 0, pay: 1, ex: 2 }; ev.sort((a, b) => a.date.localeCompare(b.date) || R[a.type] - R[b.type] || a.name.localeCompare(b.name));
    // dividendos do que se tem, por mês: este e os 11 seguintes. O deste mês inclui o que já foi pago
    const months = [], held = divs.filter(d => d.held); for (let i = 0; i < 12; i++) { const m = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + i, 1)).toISOString().slice(0, 7), L = held.filter(d => d.month === m), s = f => L.filter(f).reduce((a, d) => a + (d.total || 0), 0); months.push({ m, sure: s(d => !d.est), est: s(d => d.est), n: L.length }); }
    return { ev, months, total: months.reduce((s, m) => s + m.sure + m.est, 0), noFx: [...new Set(held.filter(d => d.total == null).map(d => d.ccy))] };
  };
  root.Calendario = C;
  if (node) module.exports = C;
})(typeof window !== 'undefined' ? window : globalThis);
