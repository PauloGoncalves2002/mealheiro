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
    sga: ['SellingGeneralAndAdministrativeExpense'],
    sm: ['SellingAndMarketingExpense', 'DistributionCosts', 'SellingExpense'],
    ga: ['GeneralAndAdministrativeExpense', 'AdministrativeExpense'],
    int: ['InterestExpense', 'InterestExpenseNonoperating', 'InterestExpenseDebt', 'FinanceCosts'],
    inti: ['InvestmentIncomeInterest', 'InvestmentIncomeInterestAndDividend', 'FinanceIncome'],
    ebt: ['IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest', 'IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments', 'ProfitLossBeforeTax'],
    tax: ['IncomeTaxExpenseBenefit', 'IncomeTaxExpenseContinuingOperations'],
    icf: ['NetCashProvidedByUsedInInvestingActivities', 'NetCashProvidedByUsedInInvestingActivitiesContinuingOperations', 'CashFlowsFromUsedInInvestingActivities'],
    fif: ['NetCashProvidedByUsedInFinancingActivities', 'NetCashProvidedByUsedInFinancingActivitiesContinuingOperations', 'CashFlowsFromUsedInFinancingActivities'],
    acq: ['PaymentsToAcquireBusinessesNetOfCashAcquired', 'CashFlowsUsedInObtainingControlOfSubsidiariesOrOtherBusinessesClassifiedAsInvestingActivities'],
    dbi: ['ProceedsFromIssuanceOfLongTermDebt', 'ProceedsFromIssuanceOfDebt', 'ProceedsFromBorrowingsClassifiedAsFinancingActivities'],
    dbr: ['RepaymentsOfLongTermDebt', 'RepaymentsOfDebt', 'RepaymentsOfBorrowingsClassifiedAsFinancingActivities'],
    iss: ['ProceedsFromIssuanceOfCommonStock', 'ProceedsFromIssuingShares'],
    intp: ['InterestPaidNet', 'InterestPaid', 'InterestPaidClassifiedAsOperatingActivities'],
    taxp: ['IncomeTaxesPaidNet', 'IncomeTaxesPaid', 'IncomeTaxesPaidRefundClassifiedAsOperatingActivities'],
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
    rec: ['AccountsReceivableNetCurrent', 'ReceivablesNetCurrent', 'TradeAndOtherCurrentReceivables', 'CurrentTradeReceivables'], inv: ['InventoryNet', 'Inventories'],
    ac: ['AssetsCurrent', 'CurrentAssets'], lc: ['LiabilitiesCurrent', 'CurrentLiabilities'], ppe: ['PropertyPlantAndEquipmentNet', 'PropertyPlantAndEquipment'],
    gw: ['Goodwill'], intg: ['IntangibleAssetsNetExcludingGoodwill', 'FiniteLivedIntangibleAssetsNet', 'IntangibleAssetsOtherThanGoodwill'],
    lti: ['MarketableSecuritiesNoncurrent', 'LongTermInvestments', 'AvailableForSaleSecuritiesDebtSecuritiesNoncurrent'],
    ap: ['AccountsPayableCurrent', 'AccountsPayableTradeCurrent', 'TradeAndOtherCurrentPayables'], defr: ['ContractWithCustomerLiabilityCurrent', 'DeferredRevenueCurrent', 'CurrentContractLiabilities'], re: ['RetainedEarningsAccumulatedDeficit', 'RetainedEarnings'],
  };
  // valores do balanço que passam tal como vêm
  const AS_IS = ['eq', 'assets', 'liab', 'rec', 'inv', 'ac', 'lc', 'ppe', 'gw', 'intg', 'lti', 'ap', 'defr', 're'];
  const EPS = ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted', 'DilutedEarningsLossPerShare'];
  const SH = ['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageNumberOfShareOutstandingBasicAndDiluted', 'AdjustedWeightedAverageShares', 'WeightedAverageShares'];
  const EPSB = ['EarningsPerShareBasic', 'EarningsPerShareBasicAndDiluted', 'BasicEarningsLossPerShare'], SHB = ['WeightedAverageNumberOfSharesOutstandingBasic', 'WeightedAverageNumberOfShareOutstandingBasicAndDiluted', 'WeightedAverageShares'];
  const DPS = ['CommonStockDividendsPerShareDeclared', 'CommonStockDividendsPerShareCashPaid', 'DividendsRecognisedAsDistributionsToOwnersPerShare'];
  // por ação e número de ações: guardam a data de entrega (campo + F), para se acertarem desdobramentos
  const PERSH = ['eps', 'epsb', 'dps'], SHARES = ['sh', 'shb'], DATED = [...PERSH, ...SHARES];
  const ANNUAL = /^(10-K|20-F|40-F)/, t = d => Date.parse(d), days = (a, b) => Math.round((t(b) - t(a)) / DAY);
  const near = (a, b, n) => Math.abs(days(a, b)) <= n;
  // o ano fiscal é o ano em que acaba; os que acabam nos primeiros dias de janeiro contam para o anterior
  const fyOf = end => new Date(t(end) - 10 * DAY).getUTCFullYear();

  // resposta de /api/xbrl/companyfacts → { name, ccy, form, annual: [...], quarters: [...] }, do mais antigo para o mais recente.
  // Em cada linha, out é o dia em que as contas desse período foram entregues pela primeira vez, e os campos acabados em F (epsF, shF, ...) dizem quando os valores por ação e as ações foram entregues, para se acertarem desdobramentos.
  F.normalize = function (j) {
    const facts = (j && j.facts) || {}, find = c => { for (const g of G) if (facts[g] && facts[g][c]) return facts[g][c]; return null; };
    // moeda: a que tem o facto mais recente nas receitas, nos lucros ou no ativo
    const last = {}; for (const c of [...FLOW.rev, ...FLOW.ni, 'Assets']) { const f = find(c); if (f) for (const [u, L] of Object.entries(f.units || {})) if (/^[A-Z]{3}$/.test(u)) for (const x of L) if (!last[u] || x.end > last[u].d) last[u] = { d: x.end, n: L.length }; else if (x.end === last[u].d) last[u].n = Math.max(last[u].n, L.length); }
    const ccy = Object.keys(last).sort((a, b) => last[b].d.localeCompare(last[a].d) || last[b].n - last[a].n)[0]; if (!ccy) return null;
    // valores de uma rubrica por período; o mesmo período aparece em várias entregas e fica o da última
    const gather = (names, unit) => { const out = new Map();
      for (const c of names) { const f = find(c), mine = new Map(); if (!f) continue;
        for (const x of (f.units || {})[unit] || []) { if (typeof x.val !== 'number' || !x.end) continue; const k = (x.start || '') + '|' + x.end, o = mine.get(k); if (!o || x.filed >= o.filed) mine.set(k, { s: x.start, e: x.end, v: x.val, filed: x.filed || '', first: o ? o.first : x.filed || '', annual: ANNUAL.test(x.form || '') || !!(o && o.annual) }); else if (ANNUAL.test(x.form || '')) o.annual = true; const m = mine.get(k); if (x.filed && (!m.first || x.filed < m.first)) m.first = x.filed; }
        for (const [k, x] of mine) if (!out.has(k)) out.set(k, x); }
      return [...out.values()]; };
    const flow = {}, point = {};
    for (const k in FLOW) flow[k] = gather(FLOW[k], ccy); for (const k in POINT) point[k] = gather(POINT[k], ccy).filter(x => !x.s);
    flow.eps = gather(EPS, ccy + '/shares'); flow.epsb = gather(EPSB, ccy + '/shares'); flow.dps = gather(DPS, ccy + '/shares'); flow.sh = gather(SH, 'shares'); flow.shb = gather(SHB, 'shares');
    const isYear = x => x.s && days(x.s, x.e) >= 345 && days(x.s, x.e) <= 380;
    // anos fiscais: os períodos de um ano das contas anuais
    const years = new Map(); for (const k of ['ni', 'rev', 'ocf']) for (const x of flow[k]) if (isYear(x) && x.annual) { const y = fyOf(x.e), o = years.get(y); if (!o) years.set(y, { y, s: x.s, end: x.e, n: 1 }); else if (near(o.end, x.e, 7)) o.n++; }
    const Y = [...years.values()].sort((a, b) => a.y - b.y), at = (k, end) => { const x = point[k].find(p => near(p.e, end, 5)); return x ? x.v : null; };
    const finish = r => { const L = k => at(k, r.end);
      if (r.gp == null && r.rev != null && r.cost != null) r.gp = r.rev - r.cost; if (r.cost == null && r.rev != null && r.gp != null) r.cost = r.rev - r.gp;
      if (r.sga == null && r.sm != null && r.ga != null) r.sga = r.sm + r.ga;
      const c = L('cash'), si = L('sti'), n = L('ltd'), cu = L('ltdc'), tot = L('ltdt'), st = L('std'), dc = L('debtc');
      r.cash = c == null ? null : c + (si || 0);
      // dívida: a longo prazo (o total, ou as duas partes) mais a de curto prazo
      const long = n != null ? n + (dc != null ? dc : (cu || 0) + (st || 0)) : tot != null ? tot + (st || 0) : dc != null ? dc : cu != null || st != null ? (cu || 0) + (st || 0) : null;
      r.debt = long; for (const k of AS_IS) r[k] = L(k); return r; };
    // uma data muito depois do fim do período é de uma comparação numa entrega posterior, e não a das contas
    const outOf = (r, L) => { const D = L.filter(x => x && x.first && days(r.end, x.first) > 0 && days(r.end, x.first) <= 150).map(x => x.first).sort(); if (D.length) r.out = D[0]; };
    const annual = Y.map(p => { const r = { y: p.y, end: p.end }; outOf(r, ['ni', 'rev'].map(k => flow[k].find(f => isYear(f) && near(f.e, p.end, 7))));
      for (const k of [...Object.keys(FLOW), ...DATED]) { const x = flow[k].find(f => isYear(f) && near(f.e, p.end, 7)); r[k] = x ? x.v : null; if (x && DATED.includes(k)) r[k + 'F'] = x.filed; }
      return finish(r); });
    // trimestres: o valor direto ou, como nos fluxos de caixa, a diferença entre os acumulados do mesmo ano
    const ends = [], add = e => { if (!ends.some(o => near(o, e, 7))) ends.push(e); };
    for (const k of ['ni', 'rev']) for (const x of flow[k]) if (x.s && days(x.s, x.e) >= 80 && days(x.s, x.e) <= 100) add(x.e);
    if (ends.length) for (const p of Y) add(p.end);
    ends.sort();
    const quarter = (k, e) => { const L = flow[k].filter(x => x.s && near(x.e, e, 7)), d = L.find(x => days(x.s, x.e) >= 80 && days(x.s, x.e) <= 100); if (d) return d;
      if (SHARES.includes(k)) return L.find(isYear) || null;   // médias não se subtraem: no 4.º trimestre fica a do ano
      for (const x of L) { const n = days(x.s, x.e); if (n < 165 || n > 380) continue;
        const prev = flow[k].find(o => o.s && near(o.s, x.s, 4) && days(o.e, x.e) >= 80 && days(o.e, x.e) <= 100); if (prev) return { v: x.v - prev.v, filed: prev.filed < x.filed ? prev.filed : x.filed, first: x.first };
      }
      // sem o acumulado de nove meses, o 4.º trimestre é o ano menos os outros três
      const yr = L.find(isYear), three = yr && flow[k].filter(o => o.s && o.s >= yr.s && days(o.s, o.e) >= 80 && days(o.s, o.e) <= 100 && days(o.e, yr.e) > 60);
      return yr && three.length === 3 ? { v: yr.v - three.reduce((s, o) => s + o.v, 0), filed: yr.filed, first: yr.first } : null; };
    const quarters = ends.map(end => { const r = { end }, yr = Y.find(p => end > p.s && t(end) <= t(p.end) + 7 * DAY);
      // número do trimestre dentro do ano fiscal (no ano ainda por fechar, conta-se a partir do fim do último)
      const lastY = Y.filter(p => p.end < end && !near(p.end, end, 7)).pop(), from = yr ? yr.s : lastY ? lastY.end : null, q = from ? Math.max(1, Math.min(4, Math.round(days(from, end) / 91.3))) : null;
      r.q = q; r.y = yr ? yr.y : lastY ? lastY.y + 1 : fyOf(end); outOf(r, ['ni', 'rev'].map(k => quarter(k, end)));
      for (const k of [...Object.keys(FLOW), ...DATED]) { const x = quarter(k, end); r[k] = x ? x.v : null; if (x && DATED.includes(k)) r[k + 'F'] = x.filed; }
      return finish(r); }).filter(r => r.rev != null || r.ni != null);
    let form = '', filed = ''; for (const c of [...FLOW.ni, 'Assets']) { const f = find(c); if (f) for (const L of Object.values(f.units || {})) for (const x of L) if (ANNUAL.test(x.form || '') && (x.filed || '') >= filed) { filed = x.filed; form = x.form.replace(/\/A$/, ''); } }
    return annual.length ? { name: j.entityName || '', ccy, form, annual, quarters } : null;
  };

  // trimestre fiscal que acabou antes de uma data. fye: último dia do ano fiscal, «MMDD», como a SEC o dá
  F.quarterBefore = function (date, fye) {
    const mm = +String(fye || '').slice(0, 2) || 12, dd = +String(fye || '').slice(2) || 31, y0 = +date.slice(0, 4), lim = new Date(t(date) - 5 * DAY).toISOString().slice(0, 10); let best = null;
    for (let y = y0 - 1; y <= y0 + 1; y++) for (let q = 1; q <= 4; q++) {
      const m = mm - 1 - (4 - q) * 3, last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), at = (yy, mo, d) => new Date(Date.UTC(yy, mo, d)).toISOString().slice(0, 10), end = at(y, m, Math.min(dd, last));
      if (end <= lim && (!best || end > best.end)) best = { y: fyOf(at(y, mm - 1, Math.min(dd, new Date(Date.UTC(y, mm, 0)).getUTCDate()))), q, end };
    }
    return best;
  };
  // resposta de /submissions da SEC → entregas com resultados, das mais recentes para as mais antigas (cerca de 5 anos)
  F.earnings = function (j) {
    const r = (j && j.filings && j.filings.recent) || {}, L = (r.form || []).map((form, i) => ({ form, acc: r.accessionNumber[i], date: r.filingDate[i], rep: r.reportDate[i] || '', items: (r.items && r.items[i]) || '' })), fye = j && j.fiscalYearEnd;
    let E = L.filter(x => x.form === '8-K' && /\b2\.02\b/.test(x.items)); if (!E.length) E = L.filter(x => x.form === '6-K' && x.rep && days(x.rep, x.date) >= 5 && days(x.rep, x.date) <= 100);
    return { name: (j && j.name) || '', events: E.filter(x => /^\d{10}-\d\d-\d{6}$/.test(x.acc)).slice(0, 40).map(x => ({ acc: x.acc, date: x.date, form: x.form, ...F.quarterBefore(x.date, fye) })) };
  };
  // PDF que o utilizador juntou a um trimestre (settings.irDocs)
  F.irDocs = (M, sym, q) => { const L = (M || {})[sym]; return (Array.isArray(L) ? L : []).filter(x => x && x.q === q && /^[a-f0-9]{32}$/.test(x.id)); };
  // página de índice de uma entrega → os anexos que interessam: comunicado, carta, apresentação
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" }, plain = s => s.replace(/<[^>]*>/g, ' ').replace(/&(#39|\w+);/g, (m, k) => ENT[k] || ' ').replace(/\s+/g, ' ').trim();
  const filingRows = html => [...String(html || '').matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(m => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(c => c[1])).filter(c => c.length >= 5)
      .map(c => ({ desc: plain(c[1]), file: ((/href="[^"]*\/([^"\/?#]+)"/i.exec(c[2]) || [])[1] || ''), type: plain(c[3]).toUpperCase() })).filter(d => /^\w[\w.-]*$/.test(d.file));
  F.filingFiles = html => [...new Set(filingRows(html).map(d => d.file))];
  F.filingDocs = function (html) {
    const rows = filingRows(html), pics = rows.filter(d => d.type === 'GRAPHIC').map(d => d.file.toLowerCase());
    return rows.filter(d => /^EX-99/.test(d.type) && /\.(htm|html|pdf|txt)$/i.test(d.file)).map(d => {
      // os slides são entregues como uma imagem por página, com o nome do anexo e um número
      const stem = d.file.toLowerCase().replace(/\.\w+$/, ''), n = pics.filter(p => p.startsWith(stem) && /^[_-]?\d+\.\w+$/.test(p.slice(stem.length))).length, s = d.desc + ' ' + d.file;
      const kind = n >= 4 || /present|slide|deck/i.test(s) ? 'slides' : /letter|shareholder/i.test(s) ? 'letter' : /^EX-99(\.0?1)?$/.test(d.type) ? 'release' : 'other';
      return { file: d.file, type: d.type, desc: /^EX-/i.test(d.desc) ? '' : d.desc, kind }; });
  };

  // acerta o lucro por ação e as ações aos desdobramentos feitos depois da entrega, e junta o que se calcula
  const split = (S, d) => { let k = 1; for (const [sd, r] of S || []) if (d && sd > d && r > 0) k *= r; return k; };
  const div = (a, b) => (a == null || b == null || !b ? null : a / b), sub = (a, b) => (a == null || b == null ? null : a - b);
  F.derive = function (r, splits) {
    const o = { ...r }; for (const k of PERSH) if (o[k] != null) o[k] /= split(splits, r[k + 'F']); for (const k of SHARES) if (o[k] != null) o[k] *= split(splits, r[k + 'F']);
    // sem investimento declarado (há empresas que o juntam a outras linhas) o fluxo livre fica por saber
    o.fcf = sub(o.ocf, o.cx); o.fcfps = div(o.fcf, o.sh); o.net = sub(o.cash, o.debt);
    o.mg = div(o.gp, o.rev); o.mo = div(o.op, o.rev); o.mn = div(o.ni, o.rev); o.mf = div(o.fcf, o.rev);
    o.rps = div(o.rev, o.sh); o.ebitda = o.op == null || o.da == null ? null : o.op + o.da;
    o.roe = o.eq > 0 ? div(o.ni, o.eq) : null; o.de = o.eq > 0 ? div(o.debt, o.eq) : null;
    return o;
  };
  // últimos 12 meses: a soma dos quatro últimos trimestres seguidos, com o balanço do último. Sem eles, o último ano.
  F.ttm = function (f, splits) { const r = year4(f.quarters.slice(-4), splits), A = f.annual.at(-1); return r && r.end >= A.end ? r : { ...F.derive(A, splits), ttm: false }; };
  function year4(L, splits) {
    const Q = L.map(q => F.derive(q, splits)), l = Q.at(-1);
    if (Q.length !== 4 || days(Q[0].end, l.end) < 260 || days(Q[0].end, l.end) > 290) return null;
    const r = { end: l.end, ...(l.out ? { out: l.out } : {}), ttm: true, cash: l.cash, debt: l.debt, sh: l.sh, shb: l.shb }; for (const k of AS_IS) r[k] = l[k];
    for (const k of [...Object.keys(FLOW), ...PERSH]) r[k] = Q.every(q => q[k] != null) ? Q.reduce((s, q) => s + q[k], 0) : null;
    return F.derive(r);
  }
  F.window = year4;   // os 12 meses que quatro trimestres seguidos fazem, ou null
  // múltiplos com o preço de uma ação (na moeda das contas)
  F.multiples = function (r, px) {
    const cap = r.sh > 0 && px > 0 ? px * r.sh : null, ev = cap == null ? null : cap + (r.debt || 0) - (r.cash || 0), pos = (a, b) => (b > 0 ? div(a, b) : null);
    return { cap, ev, pe: pos(px, r.eps), ps: pos(cap, r.rev), pfcf: pos(cap, r.fcf), evop: pos(ev, r.op), fcfy: cap ? div(r.fcf, cap) : null, dy: cap ? div(r.div, cap) : null };
  };
  // crescimento médio por ano entre a primeira e a última linha com valor positivo nas duas
  F.cagr = function (rows, k) { const a = rows[0], b = rows.at(-1); if (!a || a === b || !(a[k] > 0) || !(b[k] > 0)) return null; const y = days(a.end, b.end) / 365.25; return y > 0.9 ? Math.pow(b[k] / a[k], 1 / y) - 1 : null; };

  // ---------- avaliação ----------
  // cripto, câmbios, índices e futuros não têm contas
  F.hasAccounts = sym => !!sym && !/[=^]|-(EUR|USD|GBP|USDT)$/i.test(sym);
  // símbolo nos EUA de um ativo do Yahoo: o próprio, ou o que se escreveu (map) para um comprado noutra bolsa
  F.symbol = (sym, map) => String((map || {})[sym] || (/\.[A-Z]{1,3}$/i.test(sym) ? '' : sym)).toUpperCase();
  // múltiplos que servem para avaliar: preço a dividir por este valor por ação
  F.PER = { pe: 'eps', pfcf: 'fcfps', ps: 'rps' };
  const median = L => { const s = L.slice().sort((a, b) => a - b), n = s.length; return !n ? null : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }, quant = (L, q) => L.slice().sort((a, b) => a - b)[Math.round((L.length - 1) * q)];
  // o múltiplo k mês a mês: o preço do fim do mês (prices, na moeda da cotação) e os 12 meses de contas que já se conheciam.
  // As contas contam a partir do dia em que foram entregues. Sem essa data, 45 dias depois do fim do trimestre (120 nas
  // empresas que só têm contas anuais).
  // fx: quanto vale na moeda da cotação uma unidade da moeda das contas, [[data, câmbio], ...] ou null se for a mesma.
  // Meses com prejuízo não têm múltiplo e ficam de fora da mediana.
  F.multipleHistory = function (f, splits, prices, k, fx) {
    const known = F.known(f, splits).map(([d, r]) => [d, r[F.PER[k]]]);
    const month = {}; for (const p of prices || []) month[p[0].slice(0, 7)] = p;
    const rows = []; for (const [d, p] of Object.values(month)) { const b = lastAt(known, d), x = fx ? lastAt(fx, d) : 1; if (!known.length || d < known[0][0]) continue; rows.push({ d, v: b > 0 && x > 0 ? p / (b * x) : null }); }
    const V = rows.map(r => r.v).filter(v => v != null); return { rows, median: V.length >= 6 ? median(V) : null, lo: V.length >= 6 ? quant(V, 0.25) : null, hi: V.length >= 6 ? quant(V, 0.75) : null, n: V.length };
  };
  const lastAt = (L, d) => { let v = null; for (const x of L) { if (x[0] > d) break; v = x[1]; } return v; };
  // os 12 meses de contas conhecidos a partir de cada dia: [[dia, linha], ...]. Com today, as últimas contam já hoje: se as temos, saíram.
  F.known = function (f, splits, today) {
    const S = []; f.quarters.forEach((q, i) => { const r = i >= 3 && year4(f.quarters.slice(i - 3, i + 1), splits); if (r) S.push([r.end, 45, r]); });
    for (const a of f.annual) if (!S.some(s => near(s[0], a.end, 7))) S.push([a.end, f.quarters.length ? 45 : 120, F.derive(a, splits)]);
    const L = S.map(([e, lag, r]) => [r.out || new Date(t(e) + lag * DAY).toISOString().slice(0, 10), r]).sort((a, b) => a[0].localeCompare(b[0]));
    return today ? L.map(([d, r]) => [d > today ? today : d, r]) : L;
  };
  // Pressupostos do DCF, em % por ano: g crescimento do fluxo livre nos 5 primeiros anos (depois desce até gt em 5 anos),
  // r retorno exigido, gt crescimento para sempre, start fluxo de caixa livre de partida. own: só o que se mudou.
  F.LIMITS = { g: [-50, 100], r: [3, 40], gt: [-5, 5] };
  F.assume = function (f, T, own) {
    const L = f.annual.slice(-6).map(r => F.derive(r)), c = F.cagr(L, 'fcf'), c2 = c != null ? c : F.cagr(L, 'rev');
    const d = { g: Math.round(Math.max(0, Math.min(15, (c2 == null ? 0.05 : c2) * 100)) * 2) / 2, r: 10, gt: 2.5, start: T.fcf }, o = { ...d, def: d };
    for (const k in F.LIMITS) { const v = own && own[k]; if (typeof v === 'number' && v >= F.LIMITS[k][0] && v <= F.LIMITS[k][1]) o[k] = v; }
    if (own && own.start > 0) o.start = own.start;
    return o;
  };
  F.dcf = function (T, a) {
    if (!(a.start > 0) || !(T.sh > 0) || !(a.r > a.gt)) return null;
    const r = a.r / 100, gt = a.gt / 100, rows = []; let v = a.start, pv = 0;
    for (let y = 1; y <= 10; y++) { const g = y <= 5 ? a.g / 100 : a.g / 100 + (gt - a.g / 100) * (y - 5) / 5; v *= 1 + g; const p = v / Math.pow(1 + r, y); pv += p; rows.push({ y, g, v, pv: p }); }
    const tv = v * (1 + gt) / (r - gt) / Math.pow(1 + r, 10), eq = pv + tv + (T.cash || 0) - (T.debt || 0);
    return { rows, pv, tv, eq, share: eq / T.sh };
  };
  // DCF ao contrário: o crescimento que o preço px (na moeda das contas) já pressupõe. null se ficar fora de -50% a 100%.
  F.impliedGrowth = function (T, a, px) {
    const at = g => { const x = F.dcf(T, { ...a, g }); return x ? x.share - px : null; }; let lo = -50, hi = 100; if (!(px > 0) || at(lo) == null || at(lo) > 0 || at(hi) < 0) return null;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (at(m) < 0) lo = m; else hi = m; } return (lo + hi) / 2;
  };
  // o que os preços-alvo por métricas precisam (Invest.targetAt): valores por ação na moeda da cotação. rate: câmbio de hoje.
  F.perShare = function (f, splits, rate, own) {
    if (!(rate > 0)) return null; const T = F.ttm(f, splits); return perShareOf(T, rate, F.assume(f, T, own));
  };
  const perShareOf = (T, rate, a) => { const x = F.dcf(T, a), o = { dcf: x && x.share > 0 ? x.share * rate : null }; for (const k in F.PER) o[k] = T[F.PER[k]] > 0 ? T[F.PER[k]] * rate : null; return o; };
  // o mesmo em qualquer dia do passado, com as contas que se conheciam nesse dia: devolve uma função dia → valores, ou null antes
  // das primeiras contas. No DCF os pressupostos são os de hoje e só mudam as contas. fx como em multipleHistory.
  F.perShareAt = function (f, splits, fx, own, today) {
    const K = F.known(f, splits, today), a = F.assume(f, F.ttm(f, splits), own), fixed = own && own.start > 0;
    return d => { const r = lastAt(K, d), x = fx ? lastAt(fx, d) : 1; return r && x > 0 ? perShareOf(r, x, fixed ? a : { ...a, start: r.fcf }) : null; };
  };
  root.Fund = F;
  if (typeof module !== 'undefined') module.exports = F;
})(typeof window !== 'undefined' ? window : globalThis);
