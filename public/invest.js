// Cálculos de investimentos partilhados (browser + Node). Sem dependências.
(function (root) {
  const I = {};
  // último valor de uma série [[data, valor], ...] ordenada, até à data d (com um cursor, para datas crescentes)
  function cursor(series) {
    let i = -1;
    return d => { while (i + 1 < series.length && series[i + 1][0] <= d) i++; return i >= 0 ? series[i][1] : null; };
  }
  // Lucro realizado e não realizado, dia a dia, a partir das transações da DEGIRO (FIFO, como no separador
  // Investimentos) e dos preços diários de mercado.
  //   tx: [{date, time, isin, qty, totalEur}]
  //   mkt: { items: {ISIN: {currency, prices: [[d, p]]}}, fx: {USD: {prices: [[d, taxa para EUR]]}} }
  // Devolve [{d, real, cost, val, unreal, missing}], em euros. Sem preço (ou câmbio) para uma posição nesse dia,
  // essa posição conta pelo custo (não realizado 0) e soma 1 a `missing`. Com `opt.by`, cada dia leva também
  // `by: {ISIN: valor}` (o que a carteira tinha nesse dia, posição a posição).
  I.timeline = function (tx, mkt, to, opt) {
    const withBy = !!(opt && opt.by);
    tx = tx.filter(t => t && t.isin && t.date && isFinite(t.qty) && isFinite(t.totalEur))
      .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    if (!tx.length) return [];
    const items = (mkt && mkt.items) || {}, fx = (mkt && mkt.fx) || {};
    const first = tx[0].date; to = to || new Date().toISOString().slice(0, 10);
    const days = new Set(tx.map(t => t.date)); days.add(to);
    const px = {}, rate = {};
    for (const [isin, it] of Object.entries(items)) {
      if (!it || !Array.isArray(it.prices) || !it.prices.length) continue;
      for (const [d] of it.prices) if (d >= first && d <= to) days.add(d);
      px[isin] = { at: cursor(it.prices), ccy: it.currency || 'EUR' };
    }
    for (const [c, f] of Object.entries(fx)) if (f && Array.isArray(f.prices)) rate[c] = cursor(f.prices);
    const pos = {}; let real = 0, k = 0;
    const out = [];
    for (const d of [...days].filter(d => d >= first && d <= to).sort()) {
      for (; k < tx.length && tx[k].date <= d; k++) {
        const t = tx[k], p = pos[t.isin] || (pos[t.isin] = { qty: 0, lots: [] });
        if (t.qty > 0) { p.lots.push({ qty: t.qty, cost: -t.totalEur }); p.qty += t.qty; }
        else if (t.qty < 0) {
          const q = -t.qty; let rem = q, cost = 0;
          while (rem > 1e-9 && p.lots.length) { const l = p.lots[0], take = Math.min(l.qty, rem), c = l.cost * take / l.qty; cost += c; l.cost -= c; l.qty -= take; rem -= take; if (l.qty < 1e-9) p.lots.shift(); }
          real += t.totalEur * (q - rem) / q - cost; p.qty -= q;
        }
      }
      let cost = 0, val = 0, missing = 0; const by = withBy ? {} : null;
      for (const [isin, p] of Object.entries(pos)) {
        if (p.qty <= 1e-9) continue;
        const c = p.lots.reduce((s, l) => s + l.cost, 0); cost += c;
        const m = px[isin], pr = m ? m.at(d) : null, r = m ? (m.ccy === 'EUR' ? 1 : (rate[m.ccy] ? rate[m.ccy](d) : null)) : null;
        const v = pr != null && r != null ? p.qty * pr * r : c; val += v; if (pr == null || r == null) missing++;
        if (by) by[isin] = v;
      }
      const o = { d, real, cost, val, unreal: val - cost, missing }; if (by) o.by = by; out.push(o);
    }
    return out;
  };
  // preço de hoje de uma posição convertido para a moeda `ccy` (para preencher o preço da posição)
  I.lastIn = function (it, fx, ccy) {
    if (!it || !it.prices || !it.prices.length) return null;
    const [d, p] = it.prices[it.prices.length - 1], toEur = c => c === 'EUR' ? 1 : (fx && fx[c] && fx[c].prices && fx[c].prices.length ? fx[c].prices[fx[c].prices.length - 1][1] : null);
    if (it.currency === ccy) return { date: d, price: p };
    const a = toEur(it.currency), b = toEur(ccy);
    return a != null && b ? { date: d, price: p * a / b } : null;
  };
  // Resumo de um ativo da watchlist a partir da série diária [[data, preço], ...] ordenada:
  // último preço, variação no dia (face ao fecho anterior), num mês, no ano (desde o fecho de 31/12), num ano
  // e em 5 anos (null quando a série não chega lá atrás).
  I.watchStats = function (prices, today) {
    if (!Array.isArray(prices) || !prices.length) return null;
    const [d, last] = prices[prices.length - 1], t = new Date((today || d) + 'T12:00:00Z');
    const back = (y, m, dd) => { const x = new Date(t); x.setUTCFullYear(x.getUTCFullYear() - y, x.getUTCMonth() - m, x.getUTCDate() - (dd || 0)); return x.toISOString().slice(0, 10); };
    const at = day => { let v = null; for (const p of prices) { if (p[0] <= day) v = p[1]; else break; } return v; };
    const ch = ref => ref > 0 ? last / ref - 1 : null;
    const prev = prices.length > 1 ? prices[prices.length - 2][1] : null;
    const first = prices[0][0], has = day => first <= day;
    const ys = (+d.slice(0, 4) - 1) + '-12-31', m1 = back(0, 1), y1 = back(1, 0), y5 = back(5, 0);
    const win = prices.filter(p => p[0] >= y1).map(p => p[1]);
    return { date: d, last, day: ch(prev), m1: has(m1) ? ch(at(m1)) : null, ytd: has(ys) ? ch(at(ys)) : null, y1: has(y1) ? ch(at(y1)) : null, y5: has(y5) ? ch(at(y5)) : null,
      lo: win.length ? Math.min(...win) : null, hi: win.length ? Math.max(...win) : null };
  };
  root.Invest = I;
  if (typeof module !== 'undefined') module.exports = I;
})(typeof window !== 'undefined' ? window : globalThis);
