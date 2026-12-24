'use strict';
// Resumo pequeno para os widgets e os avisos da app de telemóvel (GET /api/widget, com a chave do dispositivo).
// O património usa as mesmas contas que o Resumo da página (buildWallet em public/app.js): quem mudar uma, muda a outra.
const R = require('./rules.js');
const Invest = require('../public/invest.js');

const r2 = v => (v == null ? null : Math.round(v * 100) / 100), pc = v => (v == null ? null : Math.round(v * 1e4) / 100);

// dinheiro parado em cada conta que vive de movimentos, na moeda base (null quando falta o câmbio)
function accountCash(st, movs) {
  const rows = {}, out = {}, base = R.baseCcy(st); for (const t of movs.slice().reverse()) if (t.acc) (rows[t.acc] || (rows[t.acc] = [])).push(t);
  for (const a of st.accounts || []) {
    if (['asset', 'debt'].includes(a.kind) && a.debt !== 'card') continue;
    let cur = null;
    for (const t of rows[a.id] || []) { if (t.noBal) continue; cur = t.balance != null ? t.balance : r2((cur == null ? +a.open || 0 : cur) + (t.amountOrig ?? t.amount)); }
    out[a.id] = R.toBase(st, cur == null ? +a.open || 0 : cur, a.ccy || base);
  }
  return out;
}
// valor de cada conta na moeda base, ou null quando falta o câmbio; `liquidez` é a parte que conta como liquidez (nas contas
// de investimento, só se o utilizador o escolheu em Definições › Investimentos)
function accountValues(st, movs, P) {
  const cash = accountCash(st, movs), base = R.baseCcy(st), B = (v, c) => R.toBase(st, v, c || base);
  return (st.accounts || []).map(a => {
    const kind = ['cash', 'invest', 'asset', 'debt'].includes(a.kind) ? a.kind : 'cash', parts = [];
    if (a.id in cash) parts.push(cash[a.id]);
    else {
      const v = (st.vals || []).filter(x => x.acc === a.id).sort((x, y) => x.date.localeCompare(y.date)).at(-1);
      if (v) parts.push(B((kind === 'debt' ? -1 : 1) * v.value, a.ccy));
    }
    // sem cotação, uma posição da DEGIRO conta pelo custo, como na página
    if (kind === 'invest') for (const x of P.positions) if (x.open && x.acc === a.id) parts.push(x.val == null && x.src === 'degiro' ? x.cost : x.val);
    const valor = r2(parts.reduce((s, v) => s + (v || 0), 0));
    const liquidez = kind === 'cash' ? valor : kind === 'invest' && Invest.cashIsLiquid(st) ? r2(Math.max(0, cash[a.id] || 0) + P.positions.reduce((s, x) => s + (x.open && x.acc === a.id && x.cls === 'cash' ? x.val ?? (x.src === 'degiro' ? x.cost : 0) : 0), 0)) : 0;
    // saldo negativo numa corretora: dinheiro emprestado, que conta nas dívidas e não nos investimentos
    const margem = kind === 'invest' ? r2(Math.min(0, cash[a.id] || 0)) : 0;
    return { id: a.id, nome: a.name, tipo: kind, valor, liquidez, margem, escondida: !!a.hidden };
  });
}

// quotes: { símbolo: { prices: [[data, preço]] } } do Yahoo, para as variações do dia (pode faltar)
function summary({ settings, batches, quotes = {}, avisos = [], today }) {
  const st = settings || {}, hoje = today || new Date().toLocaleDateString('sv-SE'), mes = hoje.slice(0, 7);
  const movs = R.movements(st, batches), P = Invest.portfolio(st, R.mergedRows(batches).filter(x => x.src === 'degiro'), { today: hoje });
  const contas = accountValues(st, movs, P).filter(a => !a.escondida), soma = (L, f) => r2(L.reduce((s, x) => s + (f(x) || 0), 0));
  const doMes = movs.filter(t => t.date.slice(0, 7) === mes && t.date <= hoje), cat = {};
  for (const t of doMes) if (t.kind === 'expense') for (const p of t.parts || [t]) cat[p.category] = (cat[p.category] || 0) - p.amount;
  const day = s => { const w = s && quotes[s] && Invest.watchStats(quotes[s].prices); return w && w.day != null ? w : null; };
  // variação do dia: só das posições com cotação, em relação ao valor que tinham na véspera
  // investimentos: o valor das contas, com ou sem o dinheiro conforme a definição, como no quadro da página; os ETF de mercado monetário são dinheiro
  // e por isso não aparecem na lista de posições
  const ids = new Set(contas.map(a => a.id)), abertas = P.positions.filter(x => x.open && x.cls !== 'cash' && (x.acc == null || ids.has(x.acc)));
  let ganho = 0, antes = 0; for (const x of abertas) { const w = day(x.symbol); if (w && x.val != null) { const y = x.val / (1 + w.day); ganho += x.val - y; antes += y; } }
  const W = Array.isArray(st.watchlist) ? st.watchlist : [];
  return {
    moeda: R.baseCcy(st), data: hoje, atualizado: new Date().toISOString(),
    patrimonio: soma(contas, a => a.valor), contas: contas.map(({ escondida, liquidez, margem, ...a }) => a),
    mes: { mes, despesas: soma(doMes.filter(t => t.kind === 'expense'), t => -t.amount), rendimentos: soma(doMes.filter(t => t.kind === 'income'), t => t.amount),
      categorias: Object.entries(cat).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([nome, v]) => ({ nome, valor: r2(v) })) },
    investimentos: abertas.length ? { valor: r2((soma(contas.filter(a => a.tipo === 'invest'), a => a.valor - a.liquidez - a.margem) || 0) + (soma(P.positions.filter(x => x.open && x.acc == null && !(x.cls === 'cash' && Invest.cashIsLiquid(st))), x => x.val ?? x.cost) || 0)), dia: antes > 0 ? r2(ganho) : null, dia_pct: antes > 0 ? pc(ganho / antes) : null,
      posicoes: abertas.slice().sort((a, b) => (b.val || 0) - (a.val || 0)).slice(0, 6).map(x => ({ nome: x.name, simbolo: x.symbol || '', valor: r2(x.val), dia_pct: day(x.symbol) ? pc(day(x.symbol).day) : null })) } : null,
    watchlist: W.slice(0, 8).map(w => { const d = quotes[w.sym] && Invest.watchStats(quotes[w.sym].prices); return { simbolo: w.sym, nome: w.name || w.sym, moeda: (quotes[w.sym] || {}).currency || w.ccy || '', preco: d ? d.last : null, dia_pct: d ? pc(d.day) : null }; }),
    sem_categoria: movs.filter(t => t.category === R.OUT && t.sub === R.NOCAT && t.how !== 'manual').length,
    avisos,
  };
}
// símbolos de que a summary precisa de cotações
function symbols(st, batches) {
  const P = Invest.portfolio(st || {}, R.mergedRows(batches).filter(x => x.src === 'degiro'));
  return [...new Set([...P.positions.filter(x => x.open && x.src === 'degiro' && x.symbol).map(x => x.symbol), ...((st && st.watchlist) || []).slice(0, 8).map(w => w.sym)])];
}
module.exports = { summary, symbols, accountValues, accountCash };
