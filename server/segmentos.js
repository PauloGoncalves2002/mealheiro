'use strict';
// Receitas por segmento, produto e região, lidas do relatório anual (o ficheiro XBRL de cada 10-K). A SEC só dá prontos os
// números da empresa inteira. Só se aceita uma divisão cujas parcelas somem as receitas declaradas em todos os anos do relatório.
const REV = ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'RevenuesNetOfInterestExpense', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet', 'Revenue'];
const GP = ['GrossProfit'], COST = ['CostOfRevenue', 'CostOfGoodsAndServicesSold', 'CostOfGoodsSold', 'CostOfSales'], OI = ['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'], READ = new Set([...REV, ...GP, ...COST, ...OI]);
const AXES = { StatementBusinessSegmentsAxis: 'seg', SegmentsAxis: 'seg', ProductOrServiceAxis: 'prod', ProductsAndServicesAxis: 'prod', StatementGeographicalAxis: 'geo', GeographicalAreasAxis: 'geo' };
const local = s => s.slice(s.indexOf(':') + 1), days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5, fy = end => new Date(Date.parse(end) - 10 * 864e5).getUTCFullYear();
const COUNTRY = { US: 'Estados Unidos', CN: 'China', JP: 'Japão', GB: 'Reino Unido', DE: 'Alemanha', FR: 'França', IE: 'Irlanda', CA: 'Canadá', TW: 'Taiwan', SG: 'Singapura', KR: 'Coreia do Sul', IN: 'Índia', NL: 'Países Baixos', MX: 'México', BR: 'Brasil' };
// «aapl:WearablesHomeandAccessoriesMember» → «Wearables Homeand Accessories»: os nomes da empresa só existem assim, colados
function label(m) { if (m.startsWith('country:')) return COUNTRY[local(m)] || local(m); return local(m).replace(/(Segment)?Member$/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/\bI (Phone|Pad|Mac|Pod)\b/g, 'i$1') || local(m); }

// ficheiro XBRL → { seg: { membro: { ano: valor } }, prod, geo }. Cada divisão só aparece se bater certo.
// segG, prodG, geoG: o lucro bruto dessas mesmas parcelas; segO, prodO, geoO: o resultado operacional (sem os custos que a empresa não reparte)
function parse(xml) {
  xml = String(xml || ''); const ctx = new Map();
  for (const m of xml.matchAll(/<(?:\w+:)?context\s[^>]*?id="([^"]+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?context>/g)) {
    const b = m[2], s = (/startDate>\s*([\d-]{10})/.exec(b) || [])[1], e = (/endDate>\s*([\d-]{10})/.exec(b) || [])[1]; if (!s || !e || days(s, e) < 345 || days(s, e) > 380 || /typedMember/.test(b)) continue;
    let D = [...b.matchAll(/explicitMember\s[^>]*?dimension="([^"]+)"[^>]*>\s*([^<\s]+)\s*</g)].map(d => [local(d[1]), d[2]]); D = D.filter(([a, v]) => !(a === 'ConsolidationItemsAxis' && local(v) === 'OperatingSegmentsMember'));
    if (D.length > 1 || (D.length && !AXES[D[0][0]])) continue; ctx.set(m[1], { y: fy(e), axis: D.length ? AXES[D[0][0]] : '', mem: D.length ? D[0][1] : '' });
  }
  const F = {}; for (const m of xml.matchAll(/<(?:us-gaap|ifrs-full):(\w+)\s([^>]*?contextRef="([^"]+)"[^>]*)>\s*(-?[\d.]+(?:[eE][+-]?\d+)?)\s*</g)) { const c = ctx.get(m[3]); if (!c || !READ.has(m[1])) continue; const v = +m[4], dec = +((/decimals="(-?\d+)"/.exec(m[2]) || [])[1] || 0); (F[m[1]] = F[m[1]] || []).push({ ...c, v, tol: 10 ** -dec }); }
  const out = {};
  for (const ax of ['seg', 'prod', 'geo']) for (const c of REV) {
    const L = F[c] || [], T = {}, V = {}; let tol = 1; for (const x of L) { if (!x.axis) T[x.y] = x.v; else if (x.axis === ax) { (V[x.mem] = V[x.mem] || {})[x.y] = x.v; tol = Math.max(tol, x.tol); } }
    // o total pode estar noutra rubrica de receitas
    for (const k of REV) for (const x of F[k] || []) if (!x.axis && T[x.y] == null) T[x.y] = x.v;
    const M = pickSum(V, T, tol); if (M) { out[ax] = Object.fromEntries(M.map(k => [k, V[k]])); break; }
  }
  for (const ax of ['seg', 'prod', 'geo']) if (out[ax]) {
    const K = Object.keys(out[ax]), all = V => K.filter(k => V[k]).length > 1, of = names => { const V = {}; for (const c of names) for (const x of F[c] || []) if (x.axis === ax && out[ax][x.mem] && (V[x.mem] = V[x.mem] || {})[x.y] == null) V[x.mem][x.y] = x.v; return V; };
    const g = of(GP), c = of(COST), o = of(OI);
    // sem o lucro bruto, as receitas menos o custo de cada parcela
    if (!all(g) && all(c)) for (const k in c) { g[k] = {}; for (const y in c[k]) if (out[ax][k][y] != null) g[k][y] = out[ax][k][y] - c[k][y]; }
    if (all(g)) out[ax + 'G'] = g; if (all(o)) out[ax + 'O'] = o;
  }
  return out;
}
// Os relatórios misturam níveis (os produtos todos juntos e um a um). Procura as parcelas, o maior número possível, que somam
// o total em todos os anos. Com um só ano, muitas parcelas batiam certo por acaso, e não se aceitam.
function pickSum(V, T, tol) {
  let K = Object.keys(V); const Y = [...new Set(K.flatMap(k => Object.keys(V[k])))].filter(y => T[y] > 0); if (K.length < 2 || !Y.length) return null;
  const okAll = S => Y.every(y => { const t = S.reduce((s, k) => s + (V[k][y] || 0), 0); return Math.abs(t - T[y]) <= tol * (S.length / 2 + 1); }); if (okAll(K)) return K;
  if (Y.length < 2 && K.length > 6) return null; if (K.length > 16) return null;
  let best = null; for (let b = 3; b < 1 << K.length; b++) { const S = K.filter((_, i) => b >> i & 1); if (S.length < 2 || (best && S.length <= best.length)) continue; if (okAll(S)) best = S; } return best;
}
// relatórios de vários anos (do mais recente para o mais antigo) → [{ k, n, v: { ano: valor } }] por divisão. Em cada ano vale o mais recente
function merge(reports) {
  const out = {}; for (const ax of ['seg', 'segG', 'segO', 'prod', 'prodG', 'prodO', 'geo', 'geoG', 'geoO']) { const done = new Set(), M = new Map(); for (const r of reports) { const D = r[ax]; if (!D) continue; const Y = [...new Set(Object.values(D).flatMap(v => Object.keys(v)))].filter(y => !done.has(y)); for (const [k, v] of Object.entries(D)) for (const y of Y) if (v[y] != null) { if (!M.has(k)) M.set(k, { k, n: label(k), v: {} }); M.get(k).v[y] = v[y]; } Y.forEach(y => done.add(y)); }
    if (M.size) { const ly = [...done].sort().at(-1); out[ax] = [...M.values()].sort((a, b) => (b.v[ly] || 0) - (a.v[ly] || 0)); } }
  return out;
}
// relatórios anuais de /submissions que têm XBRL dentro do documento (desde 2019, mais ou menos)
function reports(j, max = 5) {
  const r = (j && j.filings && j.filings.recent) || {}; return (r.form || []).map((form, i) => ({ form, acc: r.accessionNumber[i], end: (r.reportDate || [])[i] || '', doc: (r.primaryDocument || [])[i] || '', inl: (r.isInlineXBRL || [])[i] })).filter(x => /^(10-K|20-F)$/.test(x.form) && x.inl && /^\d{10}-\d\d-\d{6}$/.test(x.acc) && /^[\w.-]+\.html?$/i.test(x.doc)).slice(0, max);
}
module.exports = { parse, merge, reports, label, pickSum };
