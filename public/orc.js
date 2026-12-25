// Orçamentos, partilhados pela página e pelo servidor MCP: quanto já se gastou de cada limite, onde vai o tempo e aonde se
// chega a este ritmo.
//   st.budgets = { warn, list: [{ id, p, c, s, v, mute }] }
//     warn = percentagem a partir da qual avisa
//     p = 'm' (mensal) ou 'y' (anual); c = categoria ('' = todas as despesas); s = subcategoria ('' = a categoria toda); v = limite;
//     mute = não enviar avisos deste orçamento (server/alerts.js)
(function (root) {
  const O = {}, DAY = 864e5, TRF = 'Transferências';
  const r2 = v => Math.round(v * 100) / 100, iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
  O.WARN = 80;

  O.ensure = function (st) {
    const b = st.budgets && typeof st.budgets === 'object' && !Array.isArray(st.budgets) ? st.budgets : (st.budgets = {});
    if (!Array.isArray(b.list)) b.list = []; if (!(b.warn > 0 && b.warn <= 100)) b.warn = O.WARN;
    return st;
  };
  O.list = st => ((st.budgets && Array.isArray(st.budgets.list) && st.budgets.list) || []).filter(b => b && b.v > 0 && (b.p === 'm' || b.p === 'y'));
  O.find = (st, p, c, s) => O.list(st).find(b => b.p === p && (b.c || '') === (c || '') && (b.s || '') === (s || ''));

  // mês ou ano de hoje, ou o de há `back` períodos. at = parte do tempo já passada (o dia de hoje conta metade)
  O.span = function (p, today, back) {
    const [y, m, d] = today.split('-').map(Number), n = back || 0, a = p === 'y' ? iso(y - n, 0, 1) : iso(y, m - 1 - n, 1), z = p === 'y' ? iso(y - n, 11, 31) : iso(y, m - n, 0);
    const days = Math.round((Date.parse(z) - Date.parse(a)) / DAY) + 1, day = n > 0 ? days : p === 'y' ? Math.round((Date.parse(today) - Date.parse(a)) / DAY) + 1 : d;
    return { from: a, to: z, days, day, past: n > 0, at: n > 0 ? 1 : (day - 0.5) / days };
  };
  // despesas que contam para um orçamento: [{ t, v }]. Num movimento dividido só entram as partes da categoria, e nunca as de
  // terceiros. Uma devolução (valor positivo numa despesa) desconta. partsOf(t) = partes do movimento
  O.rows = function (b, movs, partsOf, sp) {
    const out = [];
    for (const t of movs) {
      if (t.kind !== 'expense' || t.date < sp.from || t.date > sp.to) continue;
      let v = 0, hit = false; for (const x of partsOf(t)) if (x.category !== TRF && (!b.c || (x.category === b.c && (!b.s || (x.sub || '') === b.s)))) { v -= x.amount; hit = true; }
      if (hit) out.push({ t, v: r2(v) });
    }
    return out;
  };
  const sum = L => L.reduce((s, r) => s + r.v, 0);
  // Total no fim do período se o resto correr como até agora. Um pagamento de um terço do limite ou mais (a renda, o seguro)
  // conta uma só vez: não se repete por cada dia que falta.
  const runOut = (L, limit, day, days) => { const big = sum(L.filter(r => r.v >= limit / 3)); return big + (sum(L) - big) / day * days; };
  function project(b, L, sp) {
    if (b.p === 'm') return sp.day < 3 ? null : runOut(L, b.v, sp.day, sp.days);
    // ano: os meses completos dão o gasto habitual de um mês; em janeiro, só há o próprio mês
    const now = new Date(Date.parse(sp.from) + (sp.day - 1) * DAY).toISOString(), mk = now.slice(0, 7), done = +now.slice(5, 7) - 1, cur = L.filter(r => r.t.date.slice(0, 7) >= mk);
    if (!done) { const d = +now.slice(8, 10); return d < 3 ? null : runOut(cur, b.v / 12, d, 31) * 12; }
    const big = L.filter(r => r.v >= b.v / 3), small = L.filter(r => r.v < b.v / 3), c = sum(small.filter(r => r.t.date.slice(0, 7) >= mk)), before = sum(small) - c, rate = before / done;
    return sum(big) + before + Math.max(c, rate) + rate * (11 - done);
  }
  // state: over (passou o limite), near (chegou à percentagem do aviso), pace (à frente do tempo e, a este ritmo, passa o
  // limite) ou ok. ahead = a barra já passou o traço de hoje
  O.info = function (st, b, movs, partsOf, today, back) {
    const sp = O.span(b.p, today, back), L = O.rows(b, movs, partsOf, sp), spent = r2(sum(L)), pct = spent / b.v, warn = ((st.budgets && st.budgets.warn) || O.WARN) / 100;
    const ahead = !sp.past && pct > sp.at, pr = sp.past ? null : project(b, L, sp), proj = pr == null ? null : r2(Math.max(pr, spent)), fast = ahead && proj != null && proj > b.v;
    const left = r2(b.v - spent), daysLeft = sp.past ? 0 : sp.days - sp.day + 1;
    return { b, span: sp, rows: L, spent, limit: b.v, pct, left, ahead, fast, proj, perDay: left > 0 && daysLeft > 0 ? r2(left / daysLeft) : 0, daysLeft, state: spent > b.v ? 'over' : pct >= warn ? 'near' : fast ? 'pace' : 'ok' };
  };
  // todos os de um período: primeiro o de todas as despesas, depois pela ordem das categorias
  O.all = function (st, p, movs, partsOf, today, back) {
    const C = (st.cats || []).map(c => c.name), S = n => ((st.cats || []).find(c => c.name === n) || { subs: [] }).subs, k = b => !b.c ? -1 : (C.indexOf(b.c) + 1 || 999) * 1000 + (b.s ? S(b.c).indexOf(b.s) + 1 : 0);
    return O.list(st).filter(b => b.p === p).sort((a, b) => k(a) - k(b)).map(b => O.info(st, b, movs, partsOf, today, back));
  };
  // média gasta por período nos últimos completos (até 6 meses, ou o ano passado), para ajudar a escolher o limite
  O.usual = function (b, movs, partsOf, today) {
    const first = movs.reduce((m, t) => t.date < m ? t.date : m, '9999'), V = [];
    for (let n = 1; n <= (b.p === 'y' ? 1 : 6); n++) { const sp = O.span(b.p, today, n); if (sp.from.slice(0, 7) < first.slice(0, 7)) break; V.push(sum(O.rows(b, movs, partsOf, sp))); }
    return V.length ? { v: r2(V.reduce((a, x) => a + x, 0) / V.length), n: V.length } : null;
  };
  // cria ou muda; não há dois para a mesma coisa no mesmo período. Devolve o orçamento, ou null se já existe outro
  O.set = function (st, x, id) {
    O.ensure(st); const o = O.find(st, x.p, x.c, x.s); if (o && o.id !== id) return null;
    const n = { id: id || 'b_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), p: x.p, c: x.c || '', s: x.c ? x.s || '' : '', v: r2(x.v), ...((x.mute ?? (st.budgets.list.find(b => b.id === id) || {}).mute) ? { mute: true } : {}) }, L = st.budgets.list, i = L.findIndex(b => b.id === id);
    if (i < 0) L.push(n); else L[i] = n; return n;
  };
  O.remove = function (st, id) { O.ensure(st); st.budgets.list = st.budgets.list.filter(b => b.id !== id); };
  // categorias com outro nome levam os orçamentos com elas; apagadas (to vazio), os orçamentos também saem
  O.renameCat = function (st, from, to) { if (!st.budgets || !Array.isArray(st.budgets.list)) return; st.budgets.list = st.budgets.list.filter(b => b.c !== from || to); for (const b of st.budgets.list) if (b.c === from) b.c = to; };
  O.renameSub = function (st, c, from, to) { if (!st.budgets || !Array.isArray(st.budgets.list)) return; const hit = b => b.c === c && b.s === from; st.budgets.list = st.budgets.list.filter(b => !hit(b) || to); for (const b of st.budgets.list) if (hit(b)) b.s = to; };

  root.Orc = O;
  if (typeof module !== 'undefined') module.exports = O;
})(typeof window !== 'undefined' ? window : globalThis);
