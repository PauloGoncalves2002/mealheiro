'use strict';
// Regras automáticas e classificação dos movimentos, do lado do servidor (para o servidor MCP).
// É uma cópia da lógica de public/app.js (condTest, compile, classify, accOfRow): quem mudar uma, muda a outra.

const Tags = require('../public/tags.js');
const P = require('../public/parsers.js');

const SEP = '\t', OUT = 'Outros', NOCAT = 'Sem categoria';
const KINDS = { income: 'Rendimento', expense: 'Despesa', transfer: 'Transf. própria', pass: 'Terceiros (neutro)' };
const RULE_KINDS = [...Object.keys(KINDS), 'sign'];
const DEF_ACC = { degiro: 'DEGIRO', ca: 'Crédito Agrícola', moey: 'Moey', cgd: 'Caixa Geral de Depósitos' };

const norm = x => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const num = x => { const v = parseFloat(String(x).replace(/\s/g, '').replace(',', '.')); return isNaN(v) ? null : v; };
const FIELDS = { text: 't', desc: 't', cp: 't', account: 'a', amount: 'n', abs: 'n', dir: 'd', date: 'dt', day: 'n' };
const OPS = {
  t: ['contains', 'ncontains', 'is', 'nis', 'starts', 'ends', 'regex'],
  a: ['is', 'nis'], n: ['gt', 'lt', 'eq', 'between'], d: ['in', 'out'], dt: ['after', 'before', 'between'],
};
const txText = t => [t.desc, t.counterparty, t.memo].filter(Boolean).join(' ');
const fval = (f, t) => f === 'text' ? txText(t) : f === 'desc' ? t.desc : f === 'cp' ? [t.counterparty, t.memo].filter(Boolean).join(' ')
  : f === 'account' ? t.account : f === 'amount' ? t.amount : f === 'abs' ? Math.abs(t.amount) : f === 'day' ? +String(t.date).slice(8, 10) : t.date;

function condTest(c) {
  const ty = FIELDS[c.f] || FIELDS.text, v = (c.v || []).filter(x => String(x).trim() !== '');
  if (ty === 'd') return t => c.op === 'in' ? t.amount > 0 : t.amount < 0;
  if (ty === 'n') {
    const a = num(v[0]), b = num(v[1]); if (a == null) return null;
    return t => { const x = fval(c.f, t); return c.op === 'gt' ? x > a : c.op === 'lt' ? x < a : c.op === 'eq' ? Math.abs(x - a) < 0.005 : (b != null && x >= Math.min(a, b) && x <= Math.max(a, b)); };
  }
  if (ty === 'dt') { const a = v[0], b = v[1]; if (!a) return null; return t => { const x = t.date; return c.op === 'after' ? x >= a : c.op === 'before' ? x <= a : (!!b && x >= (a < b ? a : b) && x <= (a < b ? b : a)); }; }
  if (ty === 'a') { if (!v.length) return null; return t => (c.op === 'is') === (v.includes(t.account) || (t.rawAccount != null && v.includes(t.rawAccount))); }
  if (!v.length) return null;
  if (c.op === 'regex') { let re; try { re = new RegExp(v[0], 'i'); } catch (e) { return null; } return t => re.test(fval(c.f, t)); }
  const vs = v.map(norm), neg = c.op === 'ncontains' || c.op === 'nis';
  const m = x => vs.some(q => c.op === 'contains' || c.op === 'ncontains' ? x.includes(q) : c.op === 'is' || c.op === 'nis' ? x === q : c.op === 'starts' ? x.startsWith(q) : x.endsWith(q));
  return t => { const r = m(norm(fval(c.f, t))); return neg ? !r : r; };
}
function compile(r, idx) {
  if (!r || r.on === false) return null; const ts = (r.conds || []).map(condTest); if (!ts.length || ts.some(x => !x)) return null;
  const all = r.match !== 'any'; return { ...r, idx, test: t => all ? ts.every(f => f(t)) : ts.some(f => f(t)) };
}
// erro em português se a regra não for válida, ou null
function ruleError(r) {
  if (!r || typeof r !== 'object') return 'regra inválida';
  if (!Array.isArray(r.conds) || !r.conds.length) return 'a regra precisa de pelo menos uma condição';
  for (const c of r.conds) {
    const ty = FIELDS[c && c.f]; if (!ty) return `campo desconhecido «${c && c.f}» (usa ${Object.keys(FIELDS).join(', ')})`;
    if (!OPS[ty].includes(c.op)) return `operação «${c.op}» não serve para o campo ${c.f} (usa ${OPS[ty].join(', ')})`;
    if (!condTest(c)) return `condição incompleta ou inválida: ${JSON.stringify(c)}`;
  }
  // uma regra pode só pôr etiquetas (sem categoria)
  if (!r.category && !(r.tags || []).length) return 'falta a categoria ou uma etiqueta';
  if (r.category && !RULE_KINDS.includes(r.kind)) return `tipo inválido (usa ${RULE_KINDS.join(', ')})`;
  return null;
}
const ruleRes = (r, t) => ({ category: r.category, sub: r.sub || '', kind: r.kind === 'sign' ? (t.amount > 0 ? 'income' : 'expense') : r.kind });
const compileAll = st => (st.rules || []).map((r, i) => compile(r, i)).filter(Boolean);
function byRules(rules, t) {
  // categoria sugerida pelo leitor (Extrato de conta da DEGIRO): ganha às regras, como na app
  if (t.hint) return P.marginClass(t, { category: t.hint.category, sub: t.hint.sub || '', kind: t.hint.kind, rule: null });
  const r = rules.find(x => x.category && x.test(t));
  return r ? { ...ruleRes(r, t), rule: r.idx } : P.marginClass(t, { category: OUT, sub: NOCAT, kind: t.amount > 0 ? 'income' : 'expense', rule: null });
}

// contas
const accName = (st, k) => (st.accNames && st.accNames[k]) || DEF_ACC[k];
function accFind(st, raw) { const L = st.accounts || []; return L.find(a => (a.aliases || []).includes(raw)) || L.find(a => a.name === raw) || null; }
function accOfRow(st, r) { return (r.accId && (st.accounts || []).find(a => a.id === r.accId)) || accFind(st, r.src === 'degiro' ? accName(st, 'degiro') : r.account); }

function mergedRows(batches) {
  const seen = new Set(), out = [];
  for (const b of batches.slice().sort((a, b) => (a.importedAt || '').localeCompare(b.importedAt || '')))
    for (const r of (b.rows || [])) { if (seen.has(r.id)) continue; seen.add(r.id); out.push({ ...r, batch: b.id }); }
  return out;
}
const baseCcy = st => /^[A-Z]{3}$/.test(st.baseCcy || '') ? st.baseCcy : 'EUR';
function toBase(st, v, ccy) { if (v == null) return null; if (!ccy || ccy === baseCcy(st)) return v; const r = (st.fx || {})[ccy]; return r && r.rate > 0 ? v * r.rate : null; }

// movimentos de dinheiro (sem as operações da DEGIRO) com conta e classificação.
// `amount` fica na moeda base, como na app; `amountOrig` e `ccy` quando a conta é noutra moeda.
function movements(st, batches) {
  const rules = compileAll(st), ov = st.overrides || {}, sp = st.splits || {};
  return mergedRows(batches).filter(r => r.src !== 'degiro').map(r0 => {
    const a = accOfRow(st, r0), r = a ? { ...r0, rawAccount: r0.account, account: a.name, acc: a.id } : { ...r0 };
    if (r.needFx) { const v = toBase(st, r.amountCcy, r.ccyOrig); if (v != null) r.amount = Math.round(v * 100) / 100; }
    if (a && a.ccy && a.ccy !== baseCcy(st)) { const k = toBase(st, 1, a.ccy) ?? 1; r.ccy = a.ccy; r.amountOrig = r.amount; r.amount = Math.round(r.amount * k * 100) / 100; }
    if (a && a.kind === 'invest') r.broker = true;
    const o0 = ov[r.id], o = o0 && o0.auto ? P.marginClass(r, { ...o0, sub: o0.sub || '' }) : o0;
    const c = o ? { category: o.category, sub: o.sub || '', kind: o.kind, how: o.auto ? 'auto' : 'manual' } : { ...byRules(rules, r), how: 'pending' };
    const t = { ...r, category: c.category, sub: c.sub, kind: c.kind, how: c.how };
    if (!o) t.ruleTags = Tags.fromRules(st, rules, r);
    if (sp[r.id] && (t.kind === 'expense' || t.kind === 'income')) { const sg = t.amount < 0 ? -1 : 1; t.parts = sp[r.id].map(x => ({ category: x.category, sub: x.sub || '', amount: Math.round(sg * x.amount * 100) / 100, ...(x.tags ? { tags: x.tags } : {}) })); }
    return t;
  }).sort((a, b) => b.date.localeCompare(a.date) || (b.order || 0) - (a.order || 0));
}

// referências a categorias (regras, classificações, divisões)
function eachRef(st, fn) { (st.rules || []).forEach(fn); Object.values(st.overrides || {}).forEach(fn); Object.values(st.splits || {}).forEach(a => a.forEach(fn)); }
const origCats = (st, n) => [n, ...Object.keys(st.catAlias || {}).filter(o => st.catAlias[o] === n)];

module.exports = { SEP, OUT, NOCAT, KINDS, RULE_KINDS, FIELDS, OPS, condTest, compile, compileAll, ruleError, byRules, accName, accFind, accOfRow, mergedRows, movements, baseCcy, toBase, eachRef, origCats, norm };
