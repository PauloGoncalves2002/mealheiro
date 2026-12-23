'use strict';
// Contas inventadas no formato de /api/xbrl/companyfacts da SEC, com o que lá aparece: trimestres diretos nos resultados,
// acumulados nos fluxos de caixa, o mesmo período repetido em várias entregas e um valor corrigido mais tarde.
const iso = (y, m) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10), next = d => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10), plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const W = [0.22, 0.24, 0.25, 0.29], round = v => Math.round(v * 1e4) / 1e4;

// month: mês em que acaba o ano fiscal; rev(ano): receitas; scale: multiplica tudo menos os valores por ação
function empresa({ name = 'Empresa', years, rev, month = 12, ccy = 'USD', form = '10-K', shares = 100, scale = 1 }) {
  const facts = {}, put = (c, unit, x) => { const f = facts[c] || (facts[c] = { label: c, units: {} }); (f.units[unit] || (f.units[unit] = [])).push(x); };
  const flows = { RevenueFromContractWithCustomerExcludingAssessedTax: 1, CostOfRevenue: 0.4, OperatingIncomeLoss: 0.25, NetIncomeLoss: 0.2 }, cash = { NetCashProvidedByUsedInOperatingActivities: 0.3, PaymentsToAcquirePropertyPlantAndEquipment: 0.05 };
  const last = years.at(-1);
  for (const y of [...years, last + 1]) {
    const R = rev(y), s = next(iso(y - 1, month)), end = iso(y, month), open = y > last, ends = [3, 6, 9, 12].map(n => iso(y, month - 12 + n)); let from = s, acc = 0;
    ends.forEach((e, i) => { if (open && i > 0) return; const filed = plus(e, 35), q = { end: e, form: i < 3 ? '10-Q' : form, filed }; acc += W[i];
      if (i < 3) for (const [c, k] of Object.entries(flows)) { put(c, ccy, { ...q, start: from, val: round(R * k * W[i] * scale) }); if (i) put(c, ccy, { ...q, start: s, val: round(R * k * acc * scale) }); }
      if (i < 3) { for (const [c, k] of Object.entries(cash)) put(c, ccy, { ...q, start: s, val: round(R * k * acc * scale) });
        put('EarningsPerShareDiluted', ccy + '/shares', { ...q, start: from, val: round(R * 0.2 * W[i] / shares) }); put('WeightedAverageNumberOfDilutedSharesOutstanding', 'shares', { ...q, start: from, val: shares * scale }); }
      const p = { end: e, form: q.form, filed }; for (const [c, v] of [['CashAndCashEquivalentsAtCarryingValue', 200], ['ShortTermInvestments', 100], ['LongTermDebtNoncurrent', 220], ['LongTermDebtCurrent', 30], ['StockholdersEquity', 800], ['Assets', 1500], ['Liabilities', 700]]) put(c, ccy, { ...p, val: v * scale });
      from = next(e); });
    if (open) continue;
    const a = { start: s, end, form, filed: plus(end, 40) };
    for (const [c, k] of [...Object.entries(flows), ...Object.entries(cash)]) put(c, ccy, { ...a, val: round(R * k * scale) });
    put('EarningsPerShareDiluted', ccy + '/shares', { ...a, val: round(R * 0.2 / shares) }); put('WeightedAverageNumberOfDilutedSharesOutstanding', 'shares', { ...a, val: shares * scale });
    if (y === years[0]) put('RevenueFromContractWithCustomerExcludingAssessedTax', ccy, { ...a, val: (R + 1) * scale, filed: plus(end, 400) });
  }
  return { cik: 42, entityName: name, facts: { 'us-gaap': facts } };
}
module.exports = { empresa };
