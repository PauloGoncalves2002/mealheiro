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
  // Desdobramentos [[data, rácio], ...] depois do dia d: por quanto dividir um preço desse dia para o comparar com os de hoje.
  I.splitsAfter = function (splits, d) { let k = 1; for (const [sd, r] of splits || []) if (sd > d && r > 0) k *= r; return k; };
  // preços tal como eram no dia → ajustados aos desdobramentos (para variações e gráficos de preço)
  I.adjusted = function (prices, splits) { return splits && splits.length ? (prices || []).map(([d, p]) => [d, p / I.splitsAfter(splits, d)]) : prices || []; };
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

  // ---------- compras e vendas no gráfico de preço ----------
  // ops: [{date, qty, price}] de um ativo, com o preço na moeda do gráfico (null se não se souber) → preços e
  // quantidades de hoje (ajustados aos desdobramentos), com:
  //   marks: uma marca por dia e por lado; sell: preço médio de todas as vendas
  //   buy: preço médio do que ainda se tem (ou, se já se vendeu tudo, das compras dessa última vez), desde `since`.
  //   Na DEGIRO saem primeiro as unidades mais antigas (fifo), nas operações à mão conta o custo médio.
  // Sem comissões. Um preço em falta deixa a média desse lado por saber (null).
  I.tradeMarks = function (ops, splits, fifo) {
    let L = (ops || []).filter(o => o.qty).map(o => { const k = I.splitsAfter(splits, o.date); return { date: o.date, q0: o.qty, qty: o.qty * k, price: o.price > 0 ? o.price / k : null }; })
      .sort((a, b) => a.date.localeCompare(b.date) || b.qty - a.qty);
    // a corretora pode registar um desdobramento como uma venda e uma compra: não são operações a sério
    for (const [sd, r] of splits || []) {
      const near = o => { const n = (Date.parse(o.date) - Date.parse(sd)) / 864e5; return n >= 0 && n <= 5; };
      const s = L.find(o => o.q0 < 0 && near(o) && L.some(b => b.q0 > 0 && b.date === o.date && Math.abs(b.q0 / -o.q0 / r - 1) < 0.01));
      if (s) { const b = L.find(b => b.q0 > 0 && b.date === s.date && Math.abs(b.q0 / -s.q0 / r - 1) < 0.01); L = L.filter(o => o !== s && o !== b).map(o => o.date >= sd && o.date < s.date ? { ...o, qty: o.qty * r, price: o.price && o.price / r } : o); }
    }
    const avg = l => { const q = l.reduce((x, o) => x + o.qty, 0); return !l.length || !q || l.some(o => o.price == null) ? null : l.reduce((x, o) => x + o.qty * o.price, 0) / q; };
    const by = {}; for (const o of L) { const k = o.date + (o.qty > 0 ? '+' : '-'); (by[k] || (by[k] = [])).push(o); }
    const marks = Object.values(by).map(l => ({ date: l[0].date, side: l[0].qty > 0 ? 'buy' : 'sell', qty: Math.abs(l.reduce((x, o) => x + o.qty, 0)), price: avg(l), n: l.length }));
    let lots = [], cycle = [], open = 0, since = null;
    for (const o of L) {
      if (o.qty > 0) { if (open <= 1e-9) { lots = []; cycle = []; open = 0; since = o.date; } lots.push({ ...o }); cycle.push(o); open += o.qty; }
      else {
        let rem = Math.min(-o.qty, open), f = open > 0 ? 1 - rem / open : 0; open -= rem;
        if (!fifo) lots.forEach(l => { l.qty *= f; });
        else while (rem > 1e-9 && lots.length) { const t = Math.min(rem, lots[0].qty); lots[0].qty -= t; rem -= t; if (lots[0].qty < 1e-9) lots.shift(); }
      }
    }
    return { marks, open: open > 1e-9, since, buy: avg(open > 1e-9 ? lots : cycle), sell: avg(L.filter(o => o.qty < 0)) };
  };
  // ---------- preços-alvo ----------
  // Cada ativo seguido tem targets: [{side:'buy'|'sell', px, date, g?}]: o preço px no dia date e, com g, a crescer
  // g% por ano a partir daí. As versões antigas guardavam só um preço de compra em `target`.
  // Ou, a partir das contas da empresa: m (a métrica) e x, o múltiplo ou, no dcf e no iv (valor intrínseco), a % acima (ou abaixo, se negativa) do valor.
  I.METRICS = { pe: 'P/E', pfcf: 'Preço / fluxo livre', ps: 'Preço / vendas', dcf: 'DCF', iv: 'Valor intrínseco' };
  // os que se dizem em % face a um valor, e não num múltiplo
  I.isPct = m => m === 'dcf' || m === 'iv';
  I.metricRule = t => { const n = String(Math.abs(t.x)).replace('.', ','); const of = t.m === 'iv' ? 'valor intrínseco' : 'DCF'; return !I.isPct(t.m) ? I.METRICS[t.m] + ' de ' + n : !t.x ? (t.m === 'iv' ? of : 'valor do DCF') : n + '% ' + (t.x < 0 ? 'abaixo' : 'acima') + ' do ' + of; };
  I.cleanTargets = function (L, today) {
    const metric = t => t.m && I.METRICS[t.m] && t.x != null && t.x !== '' && (I.isPct(t.m) ? +t.x >= -90 && +t.x <= 200 : +t.x > 0 && +t.x <= 1000);
    return (Array.isArray(L) ? L : []).filter(t => t && (t.m ? metric(t) : +t.px > 0)).slice(0, 10).map(t => {
      if (t.m) return { side: t.side === 'sell' ? 'sell' : 'buy', m: t.m, x: +t.x };
      const g = Math.max(-90, Math.min(200, +t.g || 0));
      return { side: t.side === 'sell' ? 'sell' : 'buy', px: +t.px, ...(/^\d{4}-\d\d-\d\d$/.test(t.date || '') ? { date: t.date } : today ? { date: today } : {}), ...(g ? { g } : {}) };
    });
  };
  I.targetsOf = w => !w ? [] : Array.isArray(w.targets) ? I.cleanTargets(w.targets) : +w.target > 0 ? [{ side: 'buy', px: +w.target }] : [];
  // preço de um alvo no dia d, já em preços de hoje (os desdobramentos depois do dia do alvo dividem-no)
  // V: os valores por ação de hoje (Fund.perShare), para os alvos por métrica; sem eles, null
  I.targetAt = function (t, d, splits, V) {
    if (t.m) return V && V[t.m] > 0 ? V[t.m] * (I.isPct(t.m) ? 1 + t.x / 100 : t.x) : null;
    const y = t.g && t.date ? (Date.parse(d) - Date.parse(t.date)) / (365.25 * 864e5) : 0;
    return t.px * Math.pow(1 + (t.g || 0) / 100, y) / (t.date ? I.splitsAfter(splits, t.date) : 1);
  };
  // alvos de um ativo face ao último preço: now (preço de hoje do alvo), dist (quanto falta) e hit (atingido).
  // buy e sell são os que ficam mais perto de cada lado: a compra mais alta e a venda mais baixa.
  I.targetState = function (w, last, splits, today, V) {
    const list = I.targetsOf(w).map(t => { const now = I.targetAt(t, today, splits, V); return { ...t, now, dist: last > 0 && now != null ? now / last - 1 : null, hit: last > 0 && now != null && (t.side === 'sell' ? last >= now : last <= now) }; });
    const best = (side, f) => list.filter(t => t.side === side && t.now != null).sort(f)[0] || null, buy = best('buy', (a, b) => b.now - a.now), sell = best('sell', (a, b) => a.now - b.now);
    return { list, buy, sell, hit: sell && sell.hit ? 'sell' : buy && buy.hit ? 'buy' : null };
  };

  // ---------- carteira (a mesma conta na app e no MCP) ----------
  // FIFO das transações da DEGIRO: posições (quantidade, lotes, lucro realizado, comissões), vendas e capital
  // posto por mês. tx: linhas da DEGIRO [{date, time, isin, product, qty, price, priceCcy, totalEur, fee, autofx, fx}]
  I.fifo = function (dg) {
    const tx = (dg || []).slice().sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    const by = {}, realized = [], feeYear = {};
    for (const t of tx) {
      const p = by[t.isin] || (by[t.isin] = { isin: t.isin, name: t.product, ccy: t.priceCcy, lots: [], qty: 0, fees: 0, uncovered: 0, realized: 0, lastFx: null, lastPrice: null });
      p.name = t.product; p.ccy = t.priceCcy; p.lastPrice = t.price; if (t.fx) p.lastFx = t.fx;
      const fee = -((t.fee || 0) + (t.autofx || 0)); p.fees += fee; const y = t.date.slice(0, 4); feeYear[y] = (feeYear[y] || 0) + fee;
      if (t.qty > 0) { p.lots.push({ qty: t.qty, cost: -t.totalEur }); p.qty += t.qty; }
      else if (t.qty < 0) {
        const q = -t.qty; let rem = q, cost = 0;
        while (rem > 1e-9 && p.lots.length) { const l = p.lots[0], take = Math.min(l.qty, rem), c = l.cost * take / l.qty; cost += c; l.cost -= c; l.qty -= take; rem -= take; if (l.qty < 1e-9) p.lots.shift(); }
        const cov = (q - rem) / q, proceeds = t.totalEur * cov; if (rem > 1e-9) p.uncovered += rem;
        p.qty -= q; const pl = proceeds - cost; p.realized += pl;
        realized.push({ proceeds0: proceeds, date: t.date, year: y, isin: t.isin, name: t.product, proceeds, cost, pl, uncovered: rem > 1e-9 });
      }
    }
    const flow = {}; let cum = 0; for (const t of tx) { const k = t.date.slice(0, 7); flow[k] = (flow[k] || 0) - t.totalEur; }
    const series = []; for (const k of Object.keys(flow).sort()) { cum += flow[k]; series.push({ k, v: cum, f: flow[k] }); }
    const lastUsd = tx.slice().reverse().find(t => t.priceCcy === 'USD' && t.fx);
    return { pos: Object.values(by), realized, feeYear, series, n: tx.length, eurusdTx: lastUsd ? lastUsd.fx : null };
  };
  // preço de um ativo registado à mão na data d: o histórico do ativo, o preço das operações e o preço atual
  I.priceAt = function (as, d, trs) {
    let p = null, pd = '';
    for (const h of (as.hist || [])) if (h.date <= d && h.date >= pd && h.price != null) { p = h.price; pd = h.date; }
    for (const t of trs) if (t.price != null && t.date <= d && t.date > pd) { p = t.price; pd = t.date; }
    if (d >= (as.priceDate || '9999') && as.price != null) p = as.price;
    return p;
  };
  // operações à mão de um ativo até à data d, a custo médio (na moeda do ativo). Sem o preço de alguma operação,
  // o custo e o lucro ficam por saber (known = false).
  I.avgCost = function (trs, d) {
    let qty = 0, cost = 0, real = 0, bought = 0, known = true; const ev = [];
    for (const t of trs) {
      if (t.date > d) break; const p = t.price, fee = +t.fee || 0;
      if (t.qty > 0) { if (p == null) known = false; else { cost += t.qty * p + fee; bought += t.qty * p + fee; } qty += t.qty; }
      else if (t.qty < 0 && qty > 0) { const q = Math.min(-t.qty, qty), c = cost * q / qty; if (p == null) known = false; else { const r = q * p - fee - c; real += r; ev.push({ date: t.date, pl: r }); } cost -= c; qty -= q; }
    }
    return { qty: qty > 1e-9 ? qty : 0, open: qty > 1e-9, cost: qty > 1e-9 ? cost : 0, real, bought, known, ev };
  };
  // Fundos e ETF de mercado monetário contam como dinheiro, não como ações. Só se sabe pelo nome (a corretora não
  // diz o tipo), por isso «cash» sozinho não chega: Cash Cows, Free Cash Flow e FirstCash são ações.
  const MONEY = /money ?market|geldmarkt|mon[eé]taire|(mercado|fundo|fundos|etf) monet[aá]ri|\bovernight (rate|return|swap|index|deposit)|€str\b|\bestr\b|\bfed funds\b|(\b(eur|euro|usd|dollar|gbp|sterling|chf|smart)|€|\$|£) cash\b(?! ?(cow|flow))/i;
  I.isMoneyMarket = name => MONEY.test(String(name || ''));
  // classe de uma posição: 'cash' para o mercado monetário, senão a que o ativo tem
  I.classOf = (name, cls) => (!cls || cls === 'security') && I.isMoneyMarket(name) ? 'cash' : cls || 'security';
  // definição do utilizador: o dinheiro das contas de investimento (parado e em mercado monetário) conta como liquidez?
  I.cashIsLiquid = st => !!st && st.invCash === 'liq';
  // ETF e fundos, também só pelo nome: a sigla, ou a marca de uma gestora que só tem fundos
  const FUND = /\b(etfs?|etcs?|etns?|etps?|ucits|ppr|index fund|fundo)\b|\b(ishares|xtrackers|vanguard|spdr|lyxor|vaneck)\b/i;
  // tipo de uma posição na divisão da carteira: 'etf' separa os fundos das ações, o resto é a classe
  I.typeOf = x => x.cls === 'security' && FUND.test(String(x.name || '')) ? 'etf' : x.cls;
  const BASE = st => /^[A-Z]{3}$/.test(st.baseCcy || '') ? st.baseCcy : 'EUR';
  // valor na moeda base com os câmbios das definições (null sem câmbio)
  I.toBase = function (st, v, ccy) { if (v == null) return null; if (!ccy || ccy === BASE(st)) return v; const r = (st.fx || {})[ccy]; return r && r.rate > 0 ? v * r.rate : null; };
  // Todas as posições de todas as contas de investimento (DEGIRO e operações à mão), abertas e fechadas, na
  // moeda base: quantidade, preço (na moeda do título), custo, valor, lucro realizado e não realizado, peso.
  //   st: definições (accounts, assets, trades, prices, quotes, eurusd, fx, baseCcy, accNames, tickers)
  //   dg: linhas da DEGIRO; opt.today: data (por omissão, hoje)
  I.portfolio = function (st, dg, opt) {
    st = st || {}; const td = (opt && opt.today) || new Date().toISOString().slice(0, 10), B = (v, c) => I.toBase(st, v, c), out = [];
    const accs = st.accounts || [], dgName = (st.accNames && st.accNames.degiro) || 'DEGIRO';
    const dgAcc = accs.find(a => (a.aliases || []).includes(dgName)) || accs.find(a => a.name === dgName) || null;
    const F = I.fifo(dg), eurusd = st.eurusd || F.eurusdTx, prices = st.prices || {}, quotes = st.quotes || {}, sym = st.yahoo || {};
    const toEur = (v, c) => v == null ? null : (!c || c === 'EUR') ? v : (c === 'USD' && eurusd ? v / eurusd : (BASE(st) === 'EUR' && st.fx && st.fx[c] && st.fx[c].rate > 0 ? v * st.fx[c].rate : null));
    for (const p of F.pos) {
      const open = p.qty > 1e-6, cost = open ? p.lots.reduce((x, l) => x + l.cost, 0) : 0, pr = open && prices[p.isin] != null ? +prices[p.isin] : null, pe = toEur(pr, p.ccy);
      let bought = 0; for (const t of dg || []) if (t.isin === p.isin && t.qty > 0) bought -= t.totalEur;
      out.push({ key: p.isin, isin: p.isin, symbol: (quotes[p.isin] && quotes[p.isin].sym) || sym[p.isin] || '', name: p.name, cls: I.classOf(p.name), acc: dgAcc ? dgAcc.id : null, accName: dgAcc ? dgAcc.name : dgName,
        open, qty: open ? p.qty : 0, ccy: p.ccy, price: pr, priceDate: open && quotes[p.isin] ? quotes[p.isin].date || null : null,
        cost: B(cost, 'EUR'), val: open ? (pe != null ? B(pe * p.qty, 'EUR') : null) : 0, real: B(p.realized, 'EUR'), bought: B(bought, 'EUR'), fees: B(p.fees, 'EUR'), src: 'degiro', incomplete: p.uncovered > 0 });
    }
    const byAsset = {}; for (const t of st.trades || []) { const k = t.acc + '|' + t.asset; (byAsset[k] || (byAsset[k] = [])).push(t); }
    for (const [k, trs] of Object.entries(byAsset)) {
      const [acc, aid] = k.split('|'), as = (st.assets || []).find(x => x.id === aid), a = accs.find(x => x.id === acc); if (!as) continue;
      trs.sort((x, y) => x.date.localeCompare(y.date));
      const m = I.avgCost(trs, td), pr = m.open ? I.priceAt(as, td, trs) : null, K = v => m.known ? B(v, as.ccy) : null;
      out.push({ key: aid, asset: aid, symbol: as.sym || '', name: as.name, cls: I.classOf(as.name, as.cls), acc, accName: a ? a.name : acc, open: m.open, qty: m.qty, ccy: as.ccy, price: pr, priceDate: m.open ? (as.priceDate || null) : null,
        cost: K(m.cost), val: m.open ? (pr != null ? B(m.qty * pr, as.ccy) : null) : 0, real: K(m.real), bought: K(m.bought), fees: B(trs.reduce((s, t) => s + (+t.fee || 0), 0), as.ccy), src: 'manual', ev: m.ev });
    }
    for (const x of out) { x.unreal = !x.open ? 0 : x.val != null && x.cost != null ? x.val - x.cost : null; x.tot = x.real != null && x.unreal != null ? x.real + x.unreal : null; x.pct = x.tot != null && x.bought > 0 ? x.tot / x.bought : null; }
    const open = out.filter(x => x.open), sumOf = (L, f) => { let t = 0; for (const x of L) { const v = f(x); if (v == null) return null; t += v; } return t; };
    const val = sumOf(open, x => x.val), priced = open.filter(x => x.val != null), pv = priced.reduce((s, x) => s + x.val, 0);
    for (const x of out) x.weight = x.open && x.val != null && pv > 0 ? x.val / pv : null;
    return { base: BASE(st), positions: out, fifo: F, eurusd,
      totals: { val, valPriced: pv, cost: sumOf(open, x => x.cost), unreal: sumOf(open, x => x.unreal), real: sumOf(out, x => x.real), tot: sumOf(out, x => x.tot), bought: out.reduce((s, x) => s + (x.bought || 0), 0), open: open.length, closed: out.length - open.length, unpriced: open.length - priced.length } };
  };

  // ---------- desempenho, dividendos e alocação ----------
  // TIR anual (XIRR) de fluxos [[data, valor]] do ponto de vista do investidor: o que se põe é negativo, o que se
  // recebe (vendas, dividendos e o valor de hoje) é positivo. null quando não há solução.
  I.xirr = function (flows) {
    const F = (flows || []).filter(f => f && isFinite(f[1]) && f[1] !== 0).sort((a, b) => a[0].localeCompare(b[0]));
    if (F.length < 2 || !F.some(f => f[1] < 0) || !F.some(f => f[1] > 0)) return null;
    const t0 = Date.parse(F[0][0]), yrs = F.map(f => (Date.parse(f[0]) - t0) / (365 * 864e5));
    if (yrs[yrs.length - 1] <= 0) return null;
    const npv = r => F.reduce((s, f, i) => s + f[1] / Math.pow(1 + r, yrs[i]), 0);
    let lo = -0.9999, hi = 10, flo = npv(lo), fhi = npv(hi);
    if (flo * fhi > 0) return null;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2, fm = npv(m); if (Math.abs(fm) < 1e-7) return m; if (flo * fm < 0) { hi = m; fhi = fm; } else { lo = m; flo = fm; } }
    return (lo + hi) / 2;
  };
  // rentabilidade ponderada no tempo (TWR) a partir da linha do tempo [{d, val}] e dos fluxos de cada dia
  // {data: dinheiro posto (+) ou tirado (-)}. O que entra conta desde o início do dia: valor / (valor anterior + entrada);
  // o que sai, no fim: (valor + saída) / valor anterior. Assim, uma compra grande numa carteira quase vazia não faz
  // de uns euros de diferença uma perda enorme.
  // Tira o efeito de quando e quanto se pôs; serve para comparar com um índice.
  I.twr = function (P, flows, from) {
    let g = 1, prev = null; const out = [];
    for (const x of P || []) {
      if (from && x.d < from) { prev = x.val; continue; }
      const cf = (flows && flows[x.d]) || 0;
      const base = prev == null ? 0 : prev + Math.max(0, cf);
      if (base > 1e-9) { const h = (x.val - Math.min(0, cf)) / base; if (isFinite(h) && h > 0) g *= h; }
      prev = x.val; out.push({ d: x.d, r: g - 1 });
    }
    return { total: g - 1, series: out };
  };
  const RE_TAX = /imposto|reten[cç]|withholding|dividend ?tax|tax\b|steuer|belasting|ritenuta|retenue/i;
  // dividendos a partir dos movimentos das contas: bruto (Investimentos › Dividendos), impostos retidos (das linhas
  // da corretora com ISIN, menos o que a corretora devolveu em correções) e líquido, por ano, por mês, por título e linha a linha.
  //   movs: [{date, amount, category, sub, desc, isin, product, acc}]
  I.dividends = function (movs, opt) {
    const accs = opt && opt.accs ? new Set(opt.accs) : null, L = [];
    for (const t of movs || []) {
      if (accs && !accs.has(t.acc)) continue;
      const parts = t.parts && t.parts.length ? t.parts : [{ category: t.category, sub: t.sub, amount: t.amount }];
      const div = parts.filter(p => p.sub === 'Dividendos').reduce((s, p) => s + p.amount, 0);
      if (div) L.push({ id: t.id, date: t.date, gross: div, tax: 0, name: t.product || t.desc || '', isin: t.isin || '', acc: t.acc });
      else if (t.isin && t.amount && RE_TAX.test(t.desc || '')) L.push({ id: t.id, date: t.date, gross: 0, tax: t.amount, name: t.product || t.desc || '', isin: t.isin, acc: t.acc });
    }
    L.sort((a, b) => b.date.localeCompare(a.date));
    const byYear = {}, byMonth = {}, byTitle = {};
    for (const x of L) {
      const y = x.date.slice(0, 4), m = x.date.slice(0, 7), k = x.isin || x.name;
      for (const [o, key] of [[byYear, y], [byMonth, m]]) { const e = o[key] || (o[key] = { gross: 0, tax: 0 }); e.gross += x.gross; e.tax += x.tax; }
      const e = byTitle[k] || (byTitle[k] = { key: k, name: x.name, isin: x.isin, gross: 0, tax: 0, n: 0, last: '' }); e.gross += x.gross; e.tax += x.tax; if (x.gross) e.n++; if (x.date > e.last) e.last = x.date; if (x.gross && x.name) e.name = x.name;
    }
    for (const o of [byYear, byMonth, byTitle]) for (const e of Object.values(o)) e.net = e.gross + e.tax;
    const gross = L.reduce((s, x) => s + x.gross, 0), tax = L.reduce((s, x) => s + x.tax, 0);
    return { list: L, byYear, byMonth, byTitle: Object.values(byTitle).sort((a, b) => b.net - a.net), gross, tax, net: gross + tax };
  };
  // fluxos de dinheiro da carteira (do ponto de vista do investidor) para a TIR: compras -, vendas +, dividendos +
  I.flows = function (st, dg, divList, accIds) {
    const F = [], has = id => !accIds || accIds.includes(id), dgName = (st.accNames && st.accNames.degiro) || 'DEGIRO';
    const dgAcc = (st.accounts || []).find(a => (a.aliases || []).includes(dgName)) || (st.accounts || []).find(a => a.name === dgName);
    if (!accIds || (dgAcc && has(dgAcc.id))) for (const t of dg || []) if (isFinite(t.totalEur)) F.push([t.date, I.toBase(st, t.totalEur, 'EUR') || 0]);
    for (const t of st.trades || []) { if (!has(t.acc) || t.price == null) continue; const as = (st.assets || []).find(x => x.id === t.asset); if (!as) continue; F.push([t.date, I.toBase(st, -(t.qty * t.price) - (+t.fee || 0), as.ccy) || 0]); }
    for (const x of divList || []) if (!accIds || has(x.acc)) F.push([x.date, x.gross + x.tax]);
    return F;
  };
  // desempenho: lucro/prejuízo desdobrado (mais-valias realizadas e por realizar, dividendos líquidos, juros da margem, comissões) e TIR
  I.performance = function (st, dg, movs, opt) {
    const td = (opt && opt.today) || new Date().toISOString().slice(0, 10), accIds = opt && opt.accs;
    const P = I.portfolio(st, dg, { today: td }); let pos = P.positions; if (accIds) pos = pos.filter(x => accIds.includes(x.acc));
    const D = I.dividends(movs, { accs: accIds }), sumN = f => pos.reduce((s, x) => s + (f(x) || 0), 0);
    const open = pos.filter(x => x.open), val = sumN(x => x.open ? (x.val != null ? x.val : x.cost) : 0);
    const F = I.flows(st, dg, D.list, accIds); if (val > 0) F.push([td, val]);
    // juros da margem: o que as corretoras cobraram pelo dinheiro emprestado (negativo)
    const inv = new Set((st.accounts || []).filter(a => a.kind === 'invest').map(a => a.id)); let interest = 0;
    for (const t of movs || []) if (inv.has(t.acc) && (!accIds || accIds.includes(t.acc))) for (const p of t.parts && t.parts.length ? t.parts : [t]) if (p.sub === 'Juros da margem') interest += p.amount;
    const real = sumN(x => x.real), unreal = sumN(x => x.unreal), fees = sumN(x => x.fees);
    return { base: P.base, value: val, unpriced: open.filter(x => x.val == null).length, cost: sumN(x => x.open ? x.cost : 0), bought: sumN(x => x.bought),
      real, unreal, dividends: D.net, divGross: D.gross, divTax: D.tax, fees, interest, total: real + unreal + D.net + interest, xirr: I.xirr(F), since: F.reduce((d, f) => (!d || f[0] < d ? f[0] : d), null), flows: F.length, positions: pos, div: D };
  };
  // alocação das posições abertas: por título, tipo, conta e moeda (valor e peso; sem preço conta pelo custo).
  // `cash` é o dinheiro parado nas contas: só entra na divisão por tipo, junto com o mercado monetário
  I.allocation = function (positions, cash) {
    const open = (positions || []).filter(x => x.open), v = x => x.val != null ? x.val : (x.cost || 0), tot = open.reduce((s, x) => s + v(x), 0) || 0;
    const grp = f => { const o = {}; for (const x of open) { const k = f(x) || '—'; o[k] = (o[k] || 0) + v(x); } return Object.entries(o).map(([k, val]) => ({ k, val, w: tot > 0 ? val / tot : null })).sort((a, b) => b.val - a.val); };
    const withCash = L => { if (!(cash > 0)) return L; const t = tot + cash, c = L.find(x => x.k === 'cash'); if (c) c.val += cash; else L.push({ k: 'cash', val: cash }); for (const x of L) x.w = x.val / t; return L.sort((a, b) => b.val - a.val); };
    return { total: tot, byTitle: open.map(x => ({ k: x.name, key: x.key, val: v(x), w: tot > 0 ? v(x) / tot : null })).sort((a, b) => b.val - a.val), byClass: withCash(grp(I.typeOf)), byAccount: grp(x => x.accName), byCcy: grp(x => x.ccy) };
  };
  root.Invest = I;
  if (typeof module !== 'undefined') module.exports = I;
})(typeof window !== 'undefined' ? window : globalThis);
