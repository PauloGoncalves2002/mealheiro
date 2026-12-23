// Contas das empresas (browser + Node), a partir dos factos que elas entregam à SEC. Sem dependências.
(function (root) {
  const F = {}, DAY = 864e5, G = ['us-gaap', 'ifrs-full'];
  // conceitos de cada rubrica, por ordem de preferência: as empresas não usam todas o mesmo, e mudam com os anos
  const FLOW = {
    rev: ['Revenues', 'RevenuesNetOfInterestExpense', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueGoodsNet', 'Revenue'],
    cost: ['CostOfRevenue', 'CostOfGoodsAndServicesSold', 'CostOfGoodsSold', 'CostOfSales'],
    gp: ['GrossProfit'],
    op: ['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'],
    ni: ['NetIncomeLoss', 'ProfitLossAttributableToOwnersOfParent', 'NetIncomeLossAvailableToCommonStockholdersBasic', 'ProfitLoss'],
    rd: ['ResearchAndDevelopmentExpense', 'ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost'],
    da: ['DepreciationDepletionAndAmortization', 'DepreciationAmortizationAndAccretionNet', 'DepreciationAndAmortization', 'DepreciationAndAmortisationExpense'],
    sbc: ['ShareBasedCompensation', 'AdjustmentsForSharebasedPayments'],
    ocf: ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations', 'CashFlowsFromUsedInOperatingActivities'],
    cx: ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets', 'PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities'],
    div: ['PaymentsOfDividendsCommonStock', 'PaymentsOfDividends', 'DividendsPaidClassifiedAsFinancingActivities'],
    buy: ['PaymentsForRepurchaseOfCommonStock', 'PaymentsToAcquireOrRedeemEntitysShares'],
  };
  const POINT = {
    cash: ['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents', 'CashAndCashEquivalents'],
    sti: ['ShortTermInvestments', 'MarketableSecuritiesCurrent', 'AvailableForSaleSecuritiesDebtSecuritiesCurrent', 'AvailableForSaleSecuritiesCurrent'],
    ltd: ['LongTermDebtNoncurrent', 'LongTermDebtAndCapitalLeaseObligations', 'NoncurrentPortionOfNoncurrentBorrowings', 'LongtermBorrowings'],
    ltdc: ['LongTermDebtCurrent', 'LongTermDebtAndCapitalLeaseObligationsCurrent', 'CurrentPortionOfNoncurrentBorrowings'],
    ltdt: ['LongTermDebt', 'Borrowings'],
    std: ['CommercialPaper', 'ShortTermBorrowings', 'ShorttermBorrowings'],
    debtc: ['DebtCurrent'],
    eq: ['StockholdersEquity', 'EquityAttributableToOwnersOfParent', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest', 'Equity'],
    assets: ['Assets'], liab: ['Liabilities'],
  };
  const EPS = ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted', 'DilutedEarningsLossPerShare'];
  const SH = ['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageNumberOfShareOutstandingBasicAndDiluted', 'AdjustedWeightedAverageShares', 'WeightedAverageShares'];
  const ANNUAL = /^(10-K|20-F|40-F)/, t = d => Date.parse(d), days = (a, b) => Math.round((t(b) - t(a)) / DAY);
  const near = (a, b, n) => Math.abs(days(a, b)) <= n;
  // o ano fiscal é o ano em que acaba; os que acabam nos primeiros dias de janeiro contam para o anterior
  const fyOf = end => new Date(t(end) - 10 * DAY).getUTCFullYear();

  // resposta de /api/xbrl/companyfacts → { name, ccy, form, annual: [...], quarters: [...] }, do mais antigo para o mais recente.
  // Em cada linha, epsF e shF dizem quando o lucro por ação e as ações foram entregues, para se acertarem desdobramentos.
  F.normalize = function (j) {
    const facts = (j && j.facts) || {}, find = c => { for (const g of G) if (facts[g] && facts[g][c]) return facts[g][c]; return null; };
    // moeda: a que tem o facto mais recente nas receitas, nos lucros ou no ativo
    const last = {}; for (const c of [...FLOW.rev, ...FLOW.ni, 'Assets']) { const f = find(c); if (f) for (const [u, L] of Object.entries(f.units || {})) if (/^[A-Z]{3}$/.test(u)) for (const x of L) if (!last[u] || x.end > last[u].d) last[u] = { d: x.end, n: L.length }; else if (x.end === last[u].d) last[u].n = Math.max(last[u].n, L.length); }
    const ccy = Object.keys(last).sort((a, b) => last[b].d.localeCompare(last[a].d) || last[b].n - last[a].n)[0]; if (!ccy) return null;
    // valores de uma rubrica por período; o mesmo período aparece em várias entregas e fica o da última
    const gather = (names, unit) => { const out = new Map();
      for (const c of names) { const f = find(c), mine = new Map(); if (!f) continue;
        for (const x of (f.units || {})[unit] || []) { if (typeof x.val !== 'number' || !x.end) continue; const k = (x.start || '') + '|' + x.end, o = mine.get(k); if (!o || x.filed >= o.filed) mine.set(k, { s: x.start, e: x.end, v: x.val, filed: x.filed || '', annual: ANNUAL.test(x.form || '') || !!(o && o.annual) }); else if (ANNUAL.test(x.form || '')) o.annual = true; }
        for (const [k, x] of mine) if (!out.has(k)) out.set(k, x); }
      return [...out.values()]; };
    const flow = {}, point = {};
    for (const k in FLOW) flow[k] = gather(FLOW[k], ccy); for (const k in POINT) point[k] = gather(POINT[k], ccy).filter(x => !x.s);
    flow.eps = gather(EPS, ccy + '/shares'); flow.sh = gather(SH, 'shares');
    const isYear = x => x.s && days(x.s, x.e) >= 345 && days(x.s, x.e) <= 380;
    // anos fiscais: os períodos de um ano das contas anuais
    const years = new Map(); for (const k of ['ni', 'rev', 'ocf']) for (const x of flow[k]) if (isYear(x) && x.annual) { const y = fyOf(x.e), o = years.get(y); if (!o) years.set(y, { y, s: x.s, end: x.e, n: 1 }); else if (near(o.end, x.e, 7)) o.n++; }
    const Y = [...years.values()].sort((a, b) => a.y - b.y), at = (k, end) => { const x = point[k].find(p => near(p.e, end, 5)); return x ? x.v : null; };
    const finish = r => { const L = k => at(k, r.end);
      if (r.gp == null && r.rev != null && r.cost != null) r.gp = r.rev - r.cost; delete r.cost;
      const c = L('cash'), si = L('sti'), n = L('ltd'), cu = L('ltdc'), tot = L('ltdt'), st = L('std'), dc = L('debtc');
      r.cash = c == null ? null : c + (si || 0);
      // dívida: a longo prazo (o total, ou as duas partes) mais a de curto prazo
      const long = n != null ? n + (dc != null ? dc : (cu || 0) + (st || 0)) : tot != null ? tot + (st || 0) : dc != null ? dc : cu != null || st != null ? (cu || 0) + (st || 0) : null;
      r.debt = long; r.eq = L('eq'); r.assets = L('assets'); r.liab = L('liab'); return r; };
    const annual = Y.map(p => { const r = { y: p.y, end: p.end };
      for (const k of [...Object.keys(FLOW), 'eps', 'sh']) { const x = flow[k].find(f => isYear(f) && near(f.e, p.end, 7)); r[k] = x ? x.v : null; if (x && (k === 'eps' || k === 'sh')) r[k + 'F'] = x.filed; }
      return finish(r); });
    // trimestres: o valor direto ou, como nos fluxos de caixa, a diferença entre os acumulados do mesmo ano
    const ends = [], add = e => { if (!ends.some(o => near(o, e, 7))) ends.push(e); };
    for (const k of ['ni', 'rev']) for (const x of flow[k]) if (x.s && days(x.s, x.e) >= 80 && days(x.s, x.e) <= 100) add(x.e);
    if (ends.length) for (const p of Y) add(p.end);
    ends.sort();
    const quarter = (k, e) => { const L = flow[k].filter(x => x.s && near(x.e, e, 7)), d = L.find(x => days(x.s, x.e) >= 80 && days(x.s, x.e) <= 100); if (d) return d;
      if (k === 'sh') return L.find(isYear) || null;   // médias não se subtraem: no 4.º trimestre fica a do ano
      for (const x of L) { const n = days(x.s, x.e); if (n < 165 || n > 380) continue;
        const prev = flow[k].find(o => o.s && near(o.s, x.s, 4) && days(o.e, x.e) >= 80 && days(o.e, x.e) <= 100); if (prev) return { v: x.v - prev.v, filed: prev.filed < x.filed ? prev.filed : x.filed };
      }
      // sem o acumulado de nove meses, o 4.º trimestre é o ano menos os outros três
      const yr = L.find(isYear), three = yr && flow[k].filter(o => o.s && o.s >= yr.s && days(o.s, o.e) >= 80 && days(o.s, o.e) <= 100 && days(o.e, yr.e) > 60);
      return yr && three.length === 3 ? { v: yr.v - three.reduce((s, o) => s + o.v, 0), filed: yr.filed } : null; };
    const quarters = ends.map(end => { const r = { end }, yr = Y.find(p => end > p.s && t(end) <= t(p.end) + 7 * DAY);
      // número do trimestre dentro do ano fiscal (no ano ainda por fechar, conta-se a partir do fim do último)
      const lastY = Y.filter(p => p.end < end && !near(p.end, end, 7)).pop(), from = yr ? yr.s : lastY ? lastY.end : null, q = from ? Math.max(1, Math.min(4, Math.round(days(from, end) / 91.3))) : null;
      r.q = q; r.y = yr ? yr.y : lastY ? lastY.y + 1 : fyOf(end);
      for (const k of [...Object.keys(FLOW), 'eps', 'sh']) { const x = quarter(k, end); r[k] = x ? x.v : null; if (x && (k === 'eps' || k === 'sh')) r[k + 'F'] = x.filed; }
      return finish(r); }).filter(r => r.rev != null || r.ni != null);
    let form = '', filed = ''; for (const c of [...FLOW.ni, 'Assets']) { const f = find(c); if (f) for (const L of Object.values(f.units || {})) for (const x of L) if (ANNUAL.test(x.form || '') && (x.filed || '') >= filed) { filed = x.filed; form = x.form.replace(/\/A$/, ''); } }
    return annual.length ? { name: j.entityName || '', ccy, form, annual, quarters } : null;
  };

  // acerta o lucro por ação e as ações aos desdobramentos feitos depois da entrega, e junta o que se calcula
  const split = (S, d) => { let k = 1; for (const [sd, r] of S || []) if (d && sd > d && r > 0) k *= r; return k; };
  const div = (a, b) => (a == null || b == null || !b ? null : a / b), sub = (a, b) => (a == null || b == null ? null : a - b);
  F.derive = function (r, splits) {
    const o = { ...r }; if (o.eps != null) o.eps /= split(splits, r.epsF); if (o.sh != null) o.sh *= split(splits, r.shF);
    // sem investimento declarado (há empresas que o juntam a outras linhas) o fluxo livre fica por saber
    o.fcf = sub(o.ocf, o.cx); o.fcfps = div(o.fcf, o.sh); o.net = sub(o.cash, o.debt);
    o.mg = div(o.gp, o.rev); o.mo = div(o.op, o.rev); o.mn = div(o.ni, o.rev); o.mf = div(o.fcf, o.rev);
    o.roe = o.eq > 0 ? div(o.ni, o.eq) : null; o.de = o.eq > 0 ? div(o.debt, o.eq) : null;
    return o;
  };
  // últimos 12 meses: a soma dos quatro últimos trimestres seguidos, com o balanço do último. Sem eles, o último ano.
  F.ttm = function (f, splits) {
    const Q = f.quarters.slice(-4).map(q => F.derive(q, splits)), A = f.annual.at(-1), l = Q.at(-1);
    const ok = Q.length === 4 && days(Q[0].end, l.end) >= 260 && days(Q[0].end, l.end) <= 290 && l.end >= A.end;
    if (!ok) return { ...F.derive(A, splits), ttm: false };
    const r = { end: l.end, ttm: true, cash: l.cash, debt: l.debt, eq: l.eq, assets: l.assets, liab: l.liab, sh: l.sh };
    for (const k of [...Object.keys(FLOW).filter(k => k !== 'cost'), 'eps']) r[k] = Q.every(q => q[k] != null) ? Q.reduce((s, q) => s + q[k], 0) : null;
    return F.derive(r);
  };
  // múltiplos com o preço de uma ação (na moeda das contas)
  F.multiples = function (r, px) {
    const cap = r.sh > 0 && px > 0 ? px * r.sh : null, ev = cap == null ? null : cap + (r.debt || 0) - (r.cash || 0), pos = (a, b) => (b > 0 ? div(a, b) : null);
    return { cap, ev, pe: pos(px, r.eps), ps: pos(cap, r.rev), pfcf: pos(cap, r.fcf), evop: pos(ev, r.op), fcfy: cap ? div(r.fcf, cap) : null, dy: cap ? div(r.div, cap) : null };
  };
  // crescimento médio por ano entre a primeira e a última linha com valor positivo nas duas
  F.cagr = function (rows, k) { const a = rows[0], b = rows.at(-1); if (!a || a === b || !(a[k] > 0) || !(b[k] > 0)) return null; const y = days(a.end, b.end) / 365.25; return y > 0.9 ? Math.pow(b[k] / a[k], 1 / y) - 1 : null; };
  root.Fund = F;
  if (typeof module !== 'undefined') module.exports = F;
})(typeof window !== 'undefined' ? window : globalThis);
