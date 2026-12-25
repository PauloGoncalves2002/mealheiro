// Objetivos de poupança, partilhados pela página e pelo servidor MCP: quanto já está de parte, quanto devia estar hoje e quando se
// chega ao valor a este ritmo.
//   st.goals = [{ id, n, v, from, to, acc, keep, s0, add, done }]
//     n = nome; v = valor; from e to = datas de início e de fim
//     acc = contas cujo saldo conta; vazia = o utilizador regista à mão o que põe de parte, em add: [{ d, v }] (v negativo = tirou)
//     s0 = saldo dessas contas no início; keep = parte do saldo que não conta (só com contas)
//     done = { d, v } quando o utilizador o deu por concluído, com o que lá estava nesse dia
(function (root) {
  const G = {}, DAY = 864e5, MONTH = 365.25 / 12;
  const r2 = v => Math.round(v * 100) / 100, gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY), plus = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
  const isDate = d => /^\d{4}-\d\d-\d\d$/.test(d || '') && !isNaN(Date.parse(d)) && new Date(Date.parse(d)).toISOString().slice(0, 10) === d;
  const rid = () => 'g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  G.MIN_DAYS = 14;   // antes disto é cedo para falar de ritmo
  G.isDate = isDate;

  G.ensure = function (st) { if (!Array.isArray(st.goals)) st.goals = []; for (const g of st.goals) if (g) { if (!Array.isArray(g.acc)) g.acc = []; if (!Array.isArray(g.add)) g.add = []; } return st; };
  G.list = st => (Array.isArray(st.goals) ? st.goals : []).filter(g => g && g.v > 0 && isDate(g.from) && isDate(g.to) && g.from < g.to);
  G.find = (st, id) => G.list(st).find(g => g.id === id);

  // balOf(id) = saldo atual de uma conta na moeda base, ou null se a conta já não existe.
  // state: closed (concluído à mão), done (chegou ao valor), late (a data passou), slow (atrás do que devia ter e a este ritmo não chega a
  // tempo) ou ok. Quem poupa uma vez por mês fica sempre um pouco atrás antes de o fazer: até um mês de atraso não é aviso.
  G.info = function (g, balOf, today) {
    const acc = g.acc || [], add = g.add || [], byAcc = acc.length > 0, bals = acc.map(balOf), miss = byAcc && bals.every(v => v == null), keep = byAcc ? +g.keep || 0 : 0;
    const upTo = d => add.reduce((s, x) => s + (x.d <= d ? x.v : 0), 0), saved = g.done ? g.done.v : r2(Math.max(0, byAcc ? bals.reduce((s, v) => s + (v || 0), 0) - keep : upTo(today)));
    const start = Math.max(0, byAcc ? (+g.s0 || 0) - keep : upTo(g.from)), days = gap(g.from, g.to), day = gap(g.from, today), t = Math.min(1, Math.max(0, day / days));
    const need = Math.max(0, g.v - start), line = r2(start + need * t), left = r2(Math.max(0, g.v - saved)), daysLeft = Math.max(0, gap(today, g.to));
    const rate = day >= G.MIN_DAYS ? (saved - start) / day : null, wait = left > 0 && rate > 0 ? Math.ceil(left / rate) : null, when = wait != null && wait < 36525 ? plus(today, wait) : null;
    const slack = need * Math.min(31, days / 4) / days, slow = rate != null && line - saved > slack && (when == null || when > g.to);
    return { g, saved, target: g.v, start: r2(start), pct: saved / g.v, line, at: Math.min(1, line / g.v), left, days, day, daysLeft, rate, when, miss, byAcc,
      perMonth: left > 0 && daysLeft > 0 ? r2(left / Math.max(1, daysLeft / MONTH)) : 0, state: g.done ? 'closed' : saved >= g.v ? 'done' : today > g.to ? 'late' : slow ? 'slow' : 'ok' };
  };
  // por concluir primeiro, pela data; os concluídos no fim, do mais recente para o mais antigo
  G.all = (st, balOf, today) => G.list(st).map(g => G.info(g, balOf, today)).sort((a, b) => !!a.g.done - !!b.g.done || (a.g.done ? b.g.done.d.localeCompare(a.g.done.d) : a.g.to.localeCompare(b.g.to)));
  // outros objetivos por concluir que contam com o saldo das mesmas contas: o mesmo dinheiro aparece nos dois
  G.shared = (st, acc, id) => G.list(st).filter(g => g.id !== id && !g.done && (g.acc || []).some(a => acc.includes(a)));

  // cria ou muda; devolve o objetivo ou uma mensagem de erro
  G.check = x => !String(x.n || '').trim() ? 'Escreve um nome para o objetivo' : !(x.v >= 0.01) ? 'Escreve um valor maior do que zero' : !isDate(x.from) || !isDate(x.to) ? 'Escolhe as datas de início e de fim' : x.from >= x.to ? 'A data de fim tem de ser depois do início' : null;
  G.set = function (st, x, id) {
    G.ensure(st); const i = st.goals.findIndex(g => g && g.id === id), old = i < 0 ? null : st.goals[i], acc = [...new Set(x.acc || [])];
    const n = { id: old ? old.id : rid(), n: String(x.n).trim(), v: r2(x.v), from: x.from, to: x.to, acc, add: (old && old.add) || [] };
    if (acc.length) { n.s0 = r2(+x.s0 || 0); if (x.keep > 0) n.keep = r2(x.keep); } if (old && old.done) n.done = old.done;
    if (old) st.goals[i] = n; else st.goals.push(n); return n;
  };
  G.addTo = function (g, d, v) { g.add = [...(g.add || []), { d, v: r2(v) }].sort((a, b) => a.d.localeCompare(b.d)); };
  G.remove = function (st, id) { G.ensure(st); st.goals = st.goals.filter(g => !g || g.id !== id); };
  // conta apagada, ou junta a outra (into). Um objetivo que fique sem contas guarda o id antigo, para a página avisar
  G.dropAcc = function (st, id, into) {
    for (const g of Array.isArray(st.goals) ? st.goals : []) { if (!g || !(g.acc || []).includes(id)) continue;
      const rest = g.acc.filter(a => a !== id); g.acc = into ? [...new Set([...rest, into])] : rest.length ? rest : g.acc; }
  };

  root.Goals = G;
  if (typeof module !== 'undefined') module.exports = G;
})(typeof window !== 'undefined' ? window : globalThis);
