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
    rd: ['ResearchAndDevelopmentExpense', 'ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost', 'ResearchAndDevelopmentExpenseSoftwareExcludingAcquiredInProcessCost'],
    da: ['DepreciationDepletionAndAmortization', 'DepreciationAmortizationAndAccretionNet', 'DepreciationAndAmortization', 'DepreciationAndAmortisationExpense'],
    sbc: ['ShareBasedCompensation', 'AdjustmentsForSharebasedPayments'],
    ocf: ['NetCashProvidedByUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivitiesContinuingOperations', 'CashFlowsFromUsedInOperatingActivities'],
    cx: ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets', 'PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities'],
    div: ['PaymentsOfDividendsCommonStock', 'PaymentsOfDividends', 'PaymentsOfOrdinaryDividends', 'DividendsPaidClassifiedAsFinancingActivities'],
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
    dbi: ['ProceedsFromIssuanceOfLongTermDebt', 'ProceedsFromIssuanceOfDebt', 'ProceedsFromDebtNetOfIssuanceCosts', 'ProceedsFromIssuanceOfLongTermDebtAndCapitalSecuritiesNet', 'ProceedsFromBorrowingsClassifiedAsFinancingActivities'],
    dbr: ['RepaymentsOfLongTermDebt', 'RepaymentsOfDebt', 'RepaymentsOfDebtAndCapitalLeaseObligations', 'RepaymentsOfLongTermDebtAndCapitalSecurities', 'RepaymentsOfBorrowingsClassifiedAsFinancingActivities'],
    iss: ['ProceedsFromIssuanceOfCommonStock', 'ProceedsFromSaleOfTreasuryStock', 'ProceedsFromIssuanceOfSharesUnderIncentiveAndShareBasedCompensationPlansIncludingStockOptions', 'ProceedsFromStockOptionsExercised', 'ProceedsFromStockPlans', 'ProceedsFromIssuanceOrSaleOfEquity', 'ProceedsFromIssuingShares'],
    intp: ['InterestPaidNet', 'InterestPaid', 'InterestPaidClassifiedAsOperatingActivities'],
    taxp: ['IncomeTaxesPaidNet', 'IncomeTaxesPaid', 'IncomeTaxesPaidRefundClassifiedAsOperatingActivities'],
    nic: ['ProfitLoss'], nci: ['NetIncomeLossAttributableToNoncontrollingInterest', 'ProfitLossAttributableToNoncontrollingInterests'],
    disc: ['IncomeLossFromDiscontinuedOperationsNetOfTax', 'IncomeLossFromDiscontinuedOperationsNetOfTaxAttributableToReportingEntity', 'ProfitLossFromDiscontinuedOperations'], amo: ['AmortizationOfIntangibleAssets'], dtx: ['DeferredIncomeTaxExpenseBenefit', 'DeferredIncomeTaxesAndTaxCredits', 'DeferredTaxExpenseIncome'],
    // variações do fundo de maneio, já com o sinal do efeito no dinheiro (ver NEG). As «outras» vêm repartidas por ativos e passivos
    drec: ['IncreaseDecreaseInAccountsReceivable', 'IncreaseDecreaseInReceivables', 'AdjustmentsForDecreaseIncreaseInTradeAccountReceivable'], dinv: ['IncreaseDecreaseInInventories', 'AdjustmentsForDecreaseIncreaseInInventories'],
    dap: ['IncreaseDecreaseInAccountsPayable', 'IncreaseDecreaseInAccountsPayableTrade', 'IncreaseDecreaseInAccountsPayableAndAccruedLiabilities', 'AdjustmentsForIncreaseDecreaseInTradeAccountPayable'],
    dacc: ['IncreaseDecreaseInAccruedLiabilities', 'IncreaseDecreaseInAccruedLiabilitiesAndOtherOperatingLiabilities', 'IncreaseDecreaseInOtherAccruedLiabilities'], dtax: ['IncreaseDecreaseInAccruedIncomeTaxesPayable', 'IncreaseDecreaseInIncomeTaxes', 'IncreaseDecreaseInAccruedTaxesPayable'],
    ddef: ['IncreaseDecreaseInContractWithCustomerLiability', 'IncreaseDecreaseInDeferredRevenue'],
    doa: ['IncreaseDecreaseInPrepaidDeferredExpenseAndOtherAssets', 'IncreaseDecreaseInOtherOperatingAssets', 'IncreaseDecreaseInOtherOperatingCapitalNet', 'IncreaseDecreaseInOtherCurrentAssets'], dob: ['IncreaseDecreaseInOtherNoncurrentAssets'],
    dol: ['IncreaseDecreaseInOtherOperatingLiabilities', 'IncreaseDecreaseInOtherNoncurrentLiabilities'],
    sppe: ['ProceedsFromSaleOfPropertyPlantAndEquipment', 'ProceedsFromSaleOfProductiveAssets', 'ProceedsFromSalesOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities'],
    pinv: ['PaymentsToAcquireInvestments', 'PaymentsToAcquireMarketableSecurities', 'PaymentsToAcquireAvailableForSaleSecuritiesDebt', 'PaymentsToAcquireAvailableForSaleSecurities', 'PaymentsToAcquireShortTermInvestments'],
    // venda de aplicações: o total ou, sem ele, o que venceu mais o que se vendeu
    sinv: ['ProceedsFromSaleMaturityAndCollectionsOfInvestments', 'ProceedsFromSaleAndMaturityOfMarketableSecurities', 'ProceedsFromSaleAndMaturityOfAvailableForSaleSecurities', 'ProceedsFromSaleMaturityAndCollectionOfShorttermInvestments'],
    sia: ['ProceedsFromMaturitiesPrepaymentsAndCallsOfAvailableForSaleSecurities', 'ProceedsFromMaturitiesPrepaymentsAndCallsOfShorttermInvestments', 'ProceedsFromMaturitiesPrepaymentsAndCallsOfHeldToMaturitySecurities'], sib: ['ProceedsFromSaleOfAvailableForSaleSecuritiesDebt', 'ProceedsFromSaleOfAvailableForSaleSecurities', 'ProceedsFromSaleOfShortTermInvestments'],
    sbus: ['ProceedsFromDivestitureOfBusinesses', 'ProceedsFromDivestitureOfBusinessesNetOfCashDivested'],
    dsn: ['ProceedsFromRepaymentsOfShortTermDebt', 'ProceedsFromRepaymentsOfShortTermDebtMaturingInThreeMonthsOrLess', 'ProceedsFromRepaymentsOfCommercialPaper'], twh: ['PaymentsRelatedToTaxWithholdingForShareBasedCompensation'],
    fxe: ['EffectOfExchangeRateOnCashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents', 'EffectOfExchangeRateOnCashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsIncludingDisposalGroupAndDiscontinuedOperations', 'EffectOfExchangeRateOnCashAndCashEquivalents', 'EffectOfExchangeRateChangesOnCashAndCashEquivalents'],
    dcash: ['CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect', 'CashAndCashEquivalentsPeriodIncreaseDecrease', 'IncreaseDecreaseInCashAndCashEquivalents'],
  };
  // a SEC pede o aumento de um ativo com sinal positivo, mas ele gasta dinheiro
  const NEG = ['drec', 'dinv', 'doa', 'dob'];
  // linhas dos fluxos de caixa que só aparecem quando houve alguma coisa: num trimestre sem elas, o valor é zero
  const SPARSE = ['acq', 'dbi', 'dbr', 'iss', 'div', 'buy', 'sppe', 'pinv', 'sinv', 'sia', 'sib', 'sbus', 'dsn', 'twh'];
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
    ac: ['AssetsCurrent', 'CurrentAssets'], lc: ['LiabilitiesCurrent', 'CurrentLiabilities'], ppe: ['PropertyPlantAndEquipmentNet', 'PropertyPlantAndEquipmentAndFinanceLeaseRightOfUseAssetAfterAccumulatedDepreciationAndAmortization', 'PropertyPlantAndEquipment'],
    gw: ['Goodwill'], intg: ['IntangibleAssetsNetExcludingGoodwill', 'FiniteLivedIntangibleAssetsNet', 'IntangibleAssetsOtherThanGoodwill'],
    lti: ['MarketableSecuritiesNoncurrent', 'LongTermInvestments', 'AvailableForSaleSecuritiesDebtSecuritiesNoncurrent'],
    ap: ['AccountsPayableCurrent', 'AccountsPayableTradeCurrent', 'TradeAndOtherCurrentPayables'], defr: ['ContractWithCustomerLiabilityCurrent', 'DeferredRevenueCurrent', 'CurrentContractLiabilities'], re: ['RetainedEarningsAccumulatedDeficit', 'RetainedEarnings'],
    orec: ['OtherReceivablesNetCurrent', 'NontradeReceivablesCurrent', 'OtherReceivables'], rou: ['OperatingLeaseRightOfUseAsset', 'RightofuseAssets'], acc: ['AccruedLiabilitiesCurrent', 'OtherAccruedLiabilitiesCurrent', 'AccruedLiabilitiesAndOtherLiabilities'],
    lsc: ['OperatingLeaseLiabilityCurrent', 'CurrentLeaseLiabilities'], lsl: ['OperatingLeaseLiabilityNoncurrent', 'NoncurrentLeaseLiabilities'],
    cs: ['CommonStocksIncludingAdditionalPaidInCapital', 'CommonStockValue', 'IssuedCapital'], apic: ['AdditionalPaidInCapital', 'AdditionalPaidInCapitalCommonStock', 'SharePremium'], trs: ['TreasuryStockValue', 'TreasuryStockCommonValue', 'TreasuryShares'],
    aoci: ['AccumulatedOtherComprehensiveIncomeLossNetOfTax', 'OtherReserves'], min: ['MinorityInterest', 'NoncontrollingInterests'], eqt: ['StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest', 'Equity'],
  };
  // valores do balanço que passam tal como vêm
  const AS_IS = ['eq', 'assets', 'liab', 'rec', 'inv', 'ac', 'lc', 'ppe', 'gw', 'intg', 'lti', 'ap', 'defr', 're', 'orec', 'rou', 'acc', 'lsc', 'lsl', 'cs', 'apic', 'trs', 'aoci', 'min', 'eqt'];
  // e os que se calculam a partir de mais do que uma rubrica
  const MADE = ['cce', 'sti', 'dst', 'dlt'];
  const EPS = ['EarningsPerShareDiluted', 'EarningsPerShareBasicAndDiluted', 'DilutedEarningsLossPerShare'];
  const SH = ['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageNumberOfShareOutstandingBasicAndDiluted', 'AdjustedWeightedAverageShares', 'WeightedAverageShares'];
  const EPSB = ['EarningsPerShareBasic', 'EarningsPerShareBasicAndDiluted', 'BasicEarningsLossPerShare'], SHB = ['WeightedAverageNumberOfSharesOutstandingBasic', 'WeightedAverageNumberOfShareOutstandingBasicAndDiluted', 'WeightedAverageShares'];
  const SHO = ['CommonStockSharesOutstanding'];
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
    flow.eps = gather(EPS, ccy + '/shares'); flow.epsb = gather(EPSB, ccy + '/shares'); flow.dps = gather(DPS, ccy + '/shares'); flow.sh = gather(SH, 'shares'); flow.shb = gather(SHB, 'shares'); point.sho = gather(SHO, 'shares').filter(x => !x.s); const cover = (((facts.dei || {}).EntityCommonStockSharesOutstanding || {}).units || {}).shares || [];
    const isYear = x => x.s && days(x.s, x.e) >= 345 && days(x.s, x.e) <= 380;
    // anos fiscais: os períodos de um ano das contas anuais
    const years = new Map(); for (const k of ['ni', 'rev', 'ocf']) for (const x of flow[k]) if (isYear(x) && x.annual) { const y = fyOf(x.e), o = years.get(y); if (!o) years.set(y, { y, s: x.s, end: x.e, n: 1 }); else if (near(o.end, x.e, 7)) o.n++; }
    const Y = [...years.values()].sort((a, b) => a.y - b.y), at = (k, end) => { const x = point[k].find(p => near(p.e, end, 5)); return x ? x.v : null; };
    const finish = r => { const L = k => at(k, r.end);
      if (r.gp == null && r.rev != null && r.cost != null) r.gp = r.rev - r.cost; if (r.cost == null && r.rev != null && r.gp != null) r.cost = r.rev - r.gp;
      for (const k of NEG) if (r[k]) r[k] = -r[k]; if (r.sinv == null && (r.sia != null || r.sib != null)) r.sinv = (r.sia || 0) + (r.sib || 0); delete r.sia; delete r.sib;
      if (r.nic == null && r.ni != null) r.nic = r.ni + (r.nci || 0); if (r.ebt == null && r.nic != null && r.tax != null) r.ebt = r.nic + r.tax - (r.disc || 0);
      if (r.sga == null && r.sm != null && r.ga != null) r.sga = r.sm + r.ga;
      const c = L('cash'), si = L('sti'), n = L('ltd'), cu = L('ltdc'), tot = L('ltdt'), st = L('std'), dc = L('debtc');
      r.cash = c == null ? null : c + (si || 0);
      // dívida: a longo prazo (o total, ou as duas partes) mais a de curto prazo
      // (com o total e só o conjunto da de curto prazo, como na Adobe, o «total» é a parte de longo prazo)
      const some = (...V) => (V.every(v => v == null) ? null : V.reduce((s, v) => s + (v || 0), 0)), short = dc != null ? dc : some(cu, st); r.cce = c; r.sti = si;
      if (n != null) { r.dlt = n; r.dst = short; } else if (tot != null) { const inside = dc == null || tot > (L('liab') == null ? Infinity : L('liab') - (L('lc') || 0)); r.dlt = inside ? tot - (cu || 0) : tot; r.dst = inside ? some(cu, st) : dc; } else { r.dlt = null; r.dst = short; }
      r.debt = some(r.dlt, r.dst); for (const k of AS_IS) r[k] = L(k);
      if (r.trs != null) r.trs = -Math.abs(r.trs); if (r.eqt == null && r.eq != null) r.eqt = r.eq + (r.min || 0); if (r.liab == null && r.assets != null && r.eqt != null) r.liab = r.assets - r.eqt;
      // ações em circulação: as do balanço ou, sem elas, as da capa do relatório
      const so = point.sho.find(p => near(p.e, r.end, 5)) || cover.filter(x => days(r.end, x.end) >= 0 && days(r.end, x.end) <= 75).map(x => ({ v: x.val, filed: x.filed }))[0]; if (r.cs != null && r.cs === r.apic) r.cs = null; r.sho = so ? so.v : null; if (so) r.shoF = so.filed; return r; };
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
        const prev = flow[k].find(o => o.s && near(o.s, x.s, 4) && days(o.e, x.e) >= 80 && days(o.e, x.e) <= 100); if (!prev && n < 300 && SPARSE.includes(k) && flow.ocf.some(o => o.s && near(o.s, x.s, 4) && days(o.e, x.e) >= 80 && days(o.e, x.e) <= 100)) return x; if (prev) return { v: x.v - prev.v, filed: prev.filed < x.filed ? prev.filed : x.filed, first: x.first };
      }
      // sem o acumulado de nove meses, o 4.º trimestre é o ano menos os outros três
      if (!L.length && SPARSE.includes(k) && flow[k].length) { const c = flow.ocf.find(o => o.s && near(o.e, e, 7)); if (c && !flow[k].some(o => o.s && near(o.s, c.s, 4) && o.e < e)) return { v: 0 }; }
      const yr = L.find(isYear), three = yr && flow[k].filter(o => o.s && o.s >= yr.s && days(o.s, o.e) >= 80 && days(o.s, o.e) <= 100 && days(o.e, yr.e) > 60);
      return yr && three.length === 3 ? { v: yr.v - three.reduce((s, o) => s + o.v, 0), filed: yr.filed, first: yr.first } : null; };
    const quarters = ends.map(end => { const r = { end }, yr = Y.find(p => end > p.s && t(end) <= t(p.end) + 7 * DAY);
      // número do trimestre dentro do ano fiscal (no ano ainda por fechar, conta-se a partir do fim do último)
      const lastY = Y.filter(p => p.end < end && !near(p.end, end, 7)).pop(), from = yr ? yr.s : lastY ? lastY.end : null, q = from ? Math.max(1, Math.min(4, Math.round(days(from, end) / 91.3))) : null;
      r.q = q; r.y = yr ? yr.y : lastY ? lastY.y + 1 : fyOf(end); outOf(r, ['ni', 'rev'].map(k => quarter(k, end)));
      for (const k of [...Object.keys(FLOW), ...DATED]) { const x = quarter(k, end); r[k] = x ? x.v : null; if (x && DATED.includes(k)) r[k + 'F'] = x.filed; }
      return finish(r); }).filter(r => r.rev != null || r.ni != null);
    for (const L of [annual, quarters]) fixShares(L);
    let form = '', filed = ''; for (const c of [...FLOW.ni, 'Assets']) { const f = find(c); if (f) for (const L of Object.values(f.units || {})) for (const x of L) if (ANNUAL.test(x.form || '') && (x.filed || '') >= filed) { filed = x.filed; form = x.form.replace(/\/A$/, ''); } }
    return annual.length ? { name: j.entityName || '', ccy, form, annual, quarters } : null;
  };

  // Há empresas (a McDonald's, desde 2021) que entregam o número de ações em milhares ou em milhões, como se fossem unidades. O lucro a
  // dividir pelo lucro por ação diz quantas são: se a diferença for de mil vezes ou mais, acerta-se. Nos períodos em que não dá para
  // saber (sem lucro por ação), compara-se com o período certo mais próximo.
  function fixShares(L) {
    const off = q => (q > 0 ? Math.pow(1000, Math.round(Math.log10(q) / 3)) : 1), sure = r => r.sh > 0 && r.ni * r.eps > 0;
    for (const r of L) if (sure(r)) r.sh *= off(r.ni / r.eps / r.sh);
    L.forEach((r, i) => { if (r.sh > 0 && !sure(r)) { const o = L.filter(sure).sort((a, b) => Math.abs(L.indexOf(a) - i) - Math.abs(L.indexOf(b) - i))[0]; if (o) r.sh *= off(o.sh / r.sh); } for (const k of ['shb', 'sho']) if (r[k] > 0 && r.sh > 0) r[k] *= off(r.sh / r[k]); });
  }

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
    const o = { ...r }; for (const k of PERSH) if (o[k] != null) o[k] /= split(splits, r[k + 'F']); for (const k of SHARES) if (o[k] != null) o[k] *= split(splits, r[k + 'F']); if (o.sho != null) o.sho *= split(splits, r.shoF);
    // sem investimento declarado (há empresas que o juntam a outras linhas) o fluxo livre fica por saber
    o.fcf = sub(o.ocf, o.cx); o.fcfps = div(o.fcf, o.sh); o.net = sub(o.cash, o.debt);
    o.mg = div(o.gp, o.rev); o.mo = div(o.op, o.rev); o.mn = div(o.ni, o.rev); o.mf = div(o.fcf, o.rev);
    o.rps = div(o.rev, o.sh); o.ebitda = o.op == null || o.da == null ? null : o.op + o.da;
    o.roe = o.eq > 0 ? div(o.ni, o.eq) : null; o.de = o.eq > 0 ? div(o.debt, o.eq) : null;
    // o que falta para as somas das contas baterem certo com os totais declarados fica nas linhas «outros»
    const rest = (total, ...L) => (total == null || L.every(v => v == null) ? null : tiny(total - L.reduce((s, v) => s + (v || 0), 0), total)), tiny = (v, t) => (Math.abs(v) <= Math.abs(t) * 5e-5 ? 0 : v), n = v => (v == null ? null : -v), both = (...L) => (L.every(v => v == null) ? null : L.reduce((s, v) => s + (v || 0), 0));
    o.oex = o.op == null ? null : rest(o.gp, o.op, o.rd, o.sga == null ? both(o.sm, o.ga) : o.sga); o.nop = sub(o.ebt, o.op); o.ono = o.nop == null ? null : o.nop + (o.int || 0);
    o.doth = both(o.doa, o.dob, o.dol); o.oadj = rest(o.ocf, o.nic == null ? o.ni : o.nic, o.da, o.sbc, o.drec, o.dinv, o.dap, o.dacc, o.dtax, o.ddef, o.doth);
    o.oinv = rest(o.icf, n(o.cx), o.sppe, n(o.pinv), o.sinv, n(o.acq), o.sbus); o.dnet = both(o.dbi, n(o.dbr), o.dsn); o.snet = both(o.iss, n(o.buy)); o.ofin = rest(o.fif, o.dnet, o.snet, n(o.div));
    // imposto sobre o resultado operacional à taxa que a empresa pagou (nunca negativa)
    const tr = o.ebt > 0 && o.tax > 0 ? Math.min(1, o.tax / o.ebt) : 0; o.nopat = o.op == null ? null : o.op * (1 - tr); o.lfcf = o.fcf == null ? null : o.fcf + (o.dnet || 0); o.ufcf = o.fcf == null ? null : o.fcf + (o.int || 0) * (1 - tr);
    o.oca = rest(o.ac, o.cce, o.sti, o.rec, o.orec, o.inv); o.ola = o.ac == null ? null : rest(o.assets, o.ac, o.ppe, o.rou, o.gw, o.intg, o.lti);
    // há empresas (Amazon, Nvidia) cujas despesas a pagar já incluem as rendas ou as receitas por entregar: tiram-se de lá, para não contarem duas vezes
    o.ocl = rest(o.lc, o.ap, o.acc, o.dst, o.lsc, o.defr); if (o.ocl < 0 && o.acc > 0) { const x = [o.lsc || 0, o.defr || 0, (o.lsc || 0) + (o.defr || 0)].filter(v => v > 0 && v <= o.acc && o.ocl + v > -1e-6 * o.lc).sort((a, b) => a - b)[0]; if (x) { o.acc -= x; o.ocl += x; } }
    o.ll = sub(o.liab, o.lc); o.oll = rest(o.ll, o.dlt, o.lsl); o.oeq = rest(o.eq, o.cs, o.apic, o.trs, o.aoci, o.re); o.le = o.liab == null ? null : both(o.liab, o.eqt);
    return o;
  };
  // últimos 12 meses: a soma dos quatro últimos trimestres seguidos, com o balanço do último. Sem eles, o último ano.
  F.ttm = function (f, splits) { const r = year4(f.quarters.slice(-4), splits), A = f.annual.at(-1); return r && r.end >= A.end ? r : { ...F.derive(A, splits), ttm: false }; };
  function year4(L, splits) {
    const Q = L.map(q => F.derive(q, splits)), l = Q.at(-1);
    if (Q.length !== 4 || days(Q[0].end, l.end) < 260 || days(Q[0].end, l.end) > 290) return null;
    const r = { end: l.end, ...(l.out ? { out: l.out } : {}), ttm: true, cash: l.cash, debt: l.debt, sh: l.sh, shb: l.shb, sho: l.sho }; for (const k of [...AS_IS, ...MADE]) r[k] = l[k];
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
  // e os que a avaliação usa: per, preço a dividir por um valor por ação; ev, valor da empresa (com a dívida e sem o dinheiro) a dividir por um total
  F.MULTS = { pe: { per: 'eps' }, pfcf: { per: 'fcfps' }, evo: { ev: 'op' }, eve: { ev: 'ebitda' }, ps: { per: 'rps' }, evs: { ev: 'rev' }, pb: { bv: 'eq' } };
  // base de um múltiplo (o que fica por baixo da divisão, por ação) e o que a dívida menos o dinheiro pesa em cada ação
  const baseOf = (k, r) => { const m = F.MULTS[k]; return !r ? null : m.per ? r[m.per] : r.sh > 0 && r[m.ev || m.bv] != null ? r[m.ev || m.bv] / r.sh : null; }, owedOf = (k, r) => (F.MULTS[k].ev && r.sh > 0 ? ((r.debt || 0) - (r.cash || 0)) / r.sh : 0);
  // o múltiplo k a um preço px, e o preço a que corresponde um múltiplo x (preços na moeda das contas)
  F.multipleAt = (k, r, px) => { const b = baseOf(k, r), v = px + (r ? owedOf(k, r) : 0); return b > 0 && px > 0 && v > 0 ? v / b : null; };
  F.priceAt = (k, r, x) => { const b = baseOf(k, r); return b > 0 && x > 0 ? x * b - owedOf(k, r) : null; };
  const median = L => { const s = L.slice().sort((a, b) => a - b), n = s.length; return !n ? null : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }, quant = (L, q) => L.slice().sort((a, b) => a - b)[Math.round((L.length - 1) * q)];
  // o múltiplo k mês a mês: o preço do fim do mês (prices, na moeda da cotação) e os 12 meses de contas que já se conheciam.
  // As contas contam a partir do dia em que foram entregues. Sem essa data, 45 dias depois do fim do trimestre (120 nas
  // empresas que só têm contas anuais).
  // fx: quanto vale na moeda da cotação uma unidade da moeda das contas, [[data, câmbio], ...] ou null se for a mesma.
  // Meses com prejuízo não têm múltiplo e ficam de fora da mediana.
  F.multipleHistory = function (f, splits, prices, k, fx) {
    const known = F.known(f, splits);
    const month = {}; for (const p of prices || []) month[p[0].slice(0, 7)] = p;
    const rows = []; for (const [d, p] of Object.values(month)) { const b = lastAt(known, d), x = fx ? lastAt(fx, d) : 1; if (!known.length || d < known[0][0]) continue; rows.push({ d, v: x > 0 ? F.multipleAt(k, b, p / x) : null }); }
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
  // Pressupostos do DCF, em %: g crescimento das receitas por ano nos 5 primeiros anos (depois desce até gt em 5 anos), m margem de
  // fluxo livre daqui a 5 anos (null: fica como está, m0), r retorno exigido, gt crescimento para sempre, tx múltiplo do fluxo livre
  // a que se vende a empresa no 10.º ano (em vez de gt), start fluxo de caixa livre de partida. own: só o que se mudou, em
  // settings.dcf[símbolo]; own.sbc desconta a remuneração em ações do fluxo de partida.
  F.LIMITS = { g: [-50, 100], r: [3, 40], gt: [-5, 5], m: [0.1, 90], tx: [1, 100] };
  const r2 = (v, k) => Math.round(v * k) / k, lim = (k, v) => typeof v === 'number' && v >= F.LIMITS[k][0] && v <= F.LIMITS[k][1], startOf = (r, own) => (own && own.sbc && r.fcf != null ? r.fcf - (r.sbc || 0) : r.fcf);
  F.assume = function (f, T, own) {
    const L = f.annual.slice(-6).map(r => F.derive(r)), c = F.cagr(L, 'rev'), c2 = c != null ? c : F.cagr(L, 'fcf');
    const d = { g: r2(Math.max(0, Math.min(15, (c2 == null ? 0.05 : c2) * 100)), 2), r: 10, gt: 2.5, m: null, tx: null, start: startOf(T, own) }, o = { ...d, def: d };
    for (const k in F.LIMITS) if (own && lim(k, own[k])) o[k] = own[k];
    if (own && own.start > 0) o.start = own.start;
    o.m0 = T.rev > 0 && o.start != null ? o.start / T.rev * 100 : null; return o;
  };
  // Cenários: o pessimista e o otimista partem do base (o que se mudar neles fica em own.pes e own.oti). O retorno exigido é o mesmo.
  F.SCENES = ['pes', 'base', 'oti'];
  F.scene = function (A, own, k) {
    if (k === 'base') return A; const up = k === 'oti', s = up ? 1 : -1, m = A.m != null ? A.m : A.m0, fit = (q, v) => Math.max(F.LIMITS[q][0], Math.min(F.LIMITS[q][1], v)), e = (own && own[k]) || {};
    const d = { ...A, g: fit('g', r2(A.g + s * Math.max(3, Math.abs(A.g) * 0.4), 2)), m: m > 0 ? fit('m', r2(m * (up ? 1.1 : 0.85), 10)) : null, gt: fit('gt', r2(A.gt + s * 0.5, 10)), tx: A.tx == null ? null : fit('tx', r2(A.tx * (up ? 1.2 : 0.8), 2)) }, o = { ...d, def: d };
    for (const q of ['g', 'm', 'gt', ...(A.tx == null ? [] : ['tx'])]) if (lim(q, e[q])) o[q] = e[q]; return o;
  };
  F.dcf = function (T, a) {
    const rev0 = T.rev > 0 ? T.rev : a.start, m0 = a.start / rev0, m1 = a.m != null && T.rev > 0 ? a.m / 100 : m0;
    if (a.start == null || !(rev0 > 0) || !(m1 > 0) || !(T.sh > 0) || !(a.tx > 0 || a.r > a.gt)) return null;
    const r = a.r / 100, gt = a.gt / 100, rows = []; let rev = rev0, pv = 0;
    for (let y = 1; y <= 10; y++) { const g = y <= 5 ? a.g / 100 : a.g / 100 + (gt - a.g / 100) * (y - 5) / 5, m = m0 + (m1 - m0) * Math.min(1, y / 5); rev *= 1 + g; const v = rev * m, p = v / Math.pow(1 + r, y); pv += p; rows.push({ y, g, rev, m, v, pv: p }); }
    const v = rows[9].v, tv = (a.tx > 0 ? v * a.tx : v * (1 + gt) / (r - gt)) / Math.pow(1 + r, 10), eq = pv + tv + (T.cash || 0) - (T.debt || 0);
    return { rows, pv, tv, eq, share: eq / T.sh };
  };
  // DCF ao contrário: que valor tem de ter o pressuposto k para o DCF dar o preço px (na moeda das contas). null fora de lo a hi.
  F.solve = function (T, a, px, k, lo, hi) {
    const at = v => { const x = F.dcf(T, { ...a, [k]: v }); return x ? x.share - px : null; }, a0 = at(lo), b0 = at(hi); if (!(px > 0) || a0 == null || b0 == null || a0 * b0 > 0 || a0 === b0) return null;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (at(m) < 0 === a0 < 0) lo = m; else hi = m; } return (lo + hi) / 2;
  };
  F.impliedGrowth = (T, a, px) => F.solve(T, a, px, 'g', -50, 100);
  F.impliedMargin = (T, a, px) => (T.rev > 0 ? F.solve(T, a, px, 'm', 0.1, 100) : null);
  // o que se ganha por ano comprando a px, se os pressupostos se confirmarem
  F.impliedReturn = (T, a, px) => F.solve(T, a, px, 'r', a.tx > 0 ? -30 : a.gt + 0.2, 100);

  // Valor pelos múltiplos habituais da própria empresa, em preço (moeda das contas): quartil de baixo, mediana e quartil de cima dos
  // últimos own.yrs anos (5) aplicados às contas de hoje. used: os que entram na conta (own.mult, ou os que assentam em lucros e caixa).
  F.relative = function (f, splits, prices, fx, T, own) {
    const yrs = own && [1, 3, 5].includes(own.yrs) ? own.yrs : 5, end = prices && prices.length ? prices.at(-1)[0] : '', from = end && (+end.slice(0, 4) - yrs) + end.slice(4), P = (prices || []).filter(p => p[0] >= from), M = {};
    for (const k in F.MULTS) { const h = F.multipleHistory(f, splits, P, k, fx), at = x => { const v = F.priceAt(k, T, x); return v > 0 ? v : null; }; M[k] = { ...h, pes: at(h.lo), base: at(h.median), oti: at(h.hi) }; }
    const ok = k => M[k] && M[k].base != null, first = ['pe', 'pfcf', 'evo', 'eve'].filter(ok), pick = own && Array.isArray(own.mult) ? own.mult.filter(ok) : first.length ? first : ['ps', 'evs'].filter(ok);
    const o = { M, used: pick, yrs }; for (const s of F.SCENES) o[s] = median(pick.map(k => M[k][s]).filter(v => v != null)); return o;
  };
  // Valor intrínseco nos três cenários, na moeda das contas: média do DCF e dos múltiplos (own.mode: 'dcf' ou 'rel' para usar só um).
  // Se faltar um deles, fica o outro.
  const mixOf = (own, d, m) => { const D = d > 0 ? d : null, w = own && own.mode; return w === 'dcf' ? D : w === 'rel' ? m : D != null && m != null ? (D + m) / 2 : D != null ? D : m; };
  F.intrinsic = function (f, splits, prices, fx, T, own) {
    const A = F.assume(f, T, own), R = F.relative(f, splits, prices, fx, T, own), o = { A, R, mode: own && ['dcf', 'rel'].includes(own.mode) ? own.mode : 'mix' };
    for (const s of F.SCENES) { const a = F.scene(A, own, s), x = F.dcf(T, a); o[s] = { a, dcf: x, d: x ? x.share : null, m: R[s], iv: mixOf(own, x && x.share, R[s]) }; } return o;
  };

  // o que os preços-alvo por métricas precisam (Invest.targetAt): valores por ação na moeda da cotação. rate: câmbio de hoje.
  // Com os preços (e fx, se a moeda for outra) há também iv, o valor intrínseco do cenário base, que só se calcula se alguém o pedir.
  F.perShare = function (f, splits, rate, own, prices, fx) {
    if (!(rate > 0)) return null; const T = F.ttm(f, splits), o = perShareOf(T, rate, F.assume(f, T, own)); if (!prices) return o; let v;
    return Object.defineProperty(o, 'iv', { get() { if (v === undefined) { const x = F.intrinsic(f, splits, prices, fx, T, own).base.iv; v = x > 0 ? x * rate : null; } return v; } });
  };
  const perShareOf = (T, rate, a) => { const x = F.dcf(T, a), o = { dcf: x && x.share > 0 ? x.share * rate : null }; for (const k in F.PER) o[k] = T[F.PER[k]] > 0 ? T[F.PER[k]] * rate : null; return o; };
  // o mesmo em qualquer dia do passado, com as contas que se conheciam nesse dia: devolve uma função dia → valores, ou null antes
  // das primeiras contas. No DCF os pressupostos são os de hoje e só mudam as contas; em iv os múltiplos habituais também são os de hoje.
  F.perShareAt = function (f, splits, fx, own, today, prices) {
    const K = F.known(f, splits, today), T = F.ttm(f, splits), a = F.assume(f, T, own), fixed = own && own.start > 0, R = prices && F.relative(f, splits, prices, fx, T, own);
    return d => { const r = lastAt(K, d), x = fx ? lastAt(fx, d) : 1; if (!r || !(x > 0)) return null; const o = perShareOf(r, x, fixed ? a : { ...a, start: startOf(r, own) });
      if (R) { const m = median(R.used.map(k => F.priceAt(k, r, R.M[k].median)).filter(v => v > 0)), v = mixOf(own, o.dcf == null ? null : o.dcf / x, m); Object.defineProperty(o, 'iv', { value: v > 0 ? v * x : null }); } return o; };
  };
  root.Fund = F;
  if (typeof module !== 'undefined') module.exports = F;
})(typeof window !== 'undefined' ? window : globalThis);
