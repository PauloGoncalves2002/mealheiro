// Previsão do saldo, partilhada pela página e pelo servidor MCP: a cada conta de dinheiro junta o que ainda deve entrar e sair
// até ao fim do mês. Precisa de subs.js.
//   fixo     = subscrições (se estiverem ligadas) e tudo o que se repete todos os meses: ordenado, renda, transferências…
//   habitual = o resto das despesas: o mês do meio dos últimos 6 completos, repartido pelos dias que faltam
//   marcado  = movimentos já escritos com data futura
//   st.prev = { min: { conta: valor }, off: [contas sem aviso], skip: [ids do que não se repete] }
(function (root) {
  const SB = typeof require !== 'undefined' && typeof module !== 'undefined' ? require('./subs.js') : root.Subs;
  const V = {}, DAY = 864e5, r2 = v => Math.round(v * 100) / 100;
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY), plus = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
  const sum = (L, f) => L.reduce((s, x) => s + f(x), 0), median = L => { const s = L.slice().sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
  const norm = x => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  V.LATE = 7;       // um pagamento atrasado até 7 dias ainda se espera; depois disso, este mês já não conta
  V.DEAD = 62;      // sem movimentos novos há mais do que isto, o extrato está velho de mais para prever

  V.ensure = function (st) {
    const p = st.prev && typeof st.prev === 'object' && !Array.isArray(st.prev) ? st.prev : (st.prev = {});
    if (!p.min || typeof p.min !== 'object' || Array.isArray(p.min)) p.min = {}; if (!Array.isArray(p.off)) p.off = []; if (!Array.isArray(p.skip)) p.skip = [];
    return st;
  };
  const cfg = st => { const p = st.prev || {}; return { min: p.min || {}, off: p.off || [], skip: p.skip || [] }; };
  V.setMin = function (st, acc, v) { V.ensure(st); if (v > 0) st.prev.min[acc] = r2(v); else delete st.prev.min[acc]; };
  const toggle = (L, x, on) => { const i = L.indexOf(x); if (on && i < 0) L.push(x); else if (!on && i >= 0) L.splice(i, 1); };
  V.setOff = function (st, acc, off) { V.ensure(st); toggle(st.prev.off, acc, off); };
  V.setSkip = function (st, id, skip) { V.ensure(st); toggle(st.prev.skip, id, skip); };

  // último dia do mês de hoje, ou do que vem daqui a n meses
  V.endOf = function (today, n) { const [y, m] = today.split('-').map(Number); return new Date(Date.UTC(y, m + (n || 0), 0)).toISOString().slice(0, 10); };
  const lastWork = d => { let e = V.endOf(d); while ([0, 6].includes(new Date(e).getUTCDay())) e = plus(e, -1); return e; };

  // ---------- o que se repete ----------
  // palavras que os bancos põem nas transferências e que não dizem de quem são
  const BANK = /\b(trf|transf|transferencia|transferencias|credito|cred|debito|intrab|interb|benef|beneficiarios?|diferentes|iguais|imediata|imed|sepa|mbway|mb|way|ordem|ips|fornecedor)\b/g;
  const keyOf = t => { const f = x => norm(x).replace(/\b(ips\/)?r\d+-?/g, ' ').replace(BANK, ' '); return SB.keyOf({ desc: f(t.desc), counterparty: f(t.counterparty), memo: f(t.memo) }) || norm(t.desc).slice(0, 24); };
  const near = (a, b) => Math.abs(a - b) <= Math.max(1, Math.max(a, b) * 0.35);
  // dia do mês habitual. Quem paga no fim do mês às vezes paga no dia 1: esses dias contam como 31, 32…
  function usualDay(L) { let D = L.map(r => +r.date.slice(8)); if (Math.max(...D) - Math.min(...D) > 15) D = D.map(d => d <= 15 ? d + 31 : d); return { day: Math.round(median(D)), spread: Math.max(...D) - Math.min(...D) }; }
  // a data mais próxima de `d` que calha no dia habitual
  function onDay(d, day) {
    const [y, m] = d.split('-').map(Number), C = [-1, 0, 1].map(k => { const over = day > 31, e = new Date(Date.UTC(y, m - 1 + k + 1, 0)); return over ? plus(e.toISOString().slice(0, 10), day - 31) : new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), Math.min(day, e.getUTCDate()))).toISOString().slice(0, 10); });
    return C.sort((a, b) => Math.abs(days(a, d)) - Math.abs(days(b, d)))[0];
  }
  // séries mensais de uma conta: [{ id, name, amount (com sinal), next(k), last, ids, alive }]
  function monthly(st, acc, rows, known) {
    const sal = (st.catAlias || {})['Salário'] || 'Salário', G = {}, out = [];
    for (const t of rows) { const pay = t.kind === 'income' && t.category === sal, k = [t.amount < 0 ? '-' : '+', pay ? 'income' : t.kind, pay ? '' : keyOf(t)].join('|'); (G[k] || (G[k] = [])).push(t); }
    for (const [k, all] of Object.entries(G)) {
      const pay = k === '+|income|', S = [];
      for (const t of all) { 
        // continua a série de valor mais parecido; as que já pararam só servem se não houver outra
        const v = Math.abs(t.amount), off = s => Math.abs(Math.abs(s.at(-1).amount) - v), gap = s => days(s.at(-1).date, t.date), old = s => (gap(s) > 45 ? 1 : 0);
        const s = S.filter(s => gap(s) >= 20 && near(Math.abs(s.at(-1).amount), v)).sort((a, b) => old(a) - old(b) || off(a) - off(b))[0]; if (s) s.push(t); else S.push([t]);
      }
      const seen = {};
      for (const s of S) {
        // só conta desde a última vez que falhou um mês
        let i = s.length - 1; while (i > 0 && days(s[i - 1].date, s[i].date) <= 40) i--; const L = s.slice(i), T = L.slice(-6);
        if (L.length < (pay ? 2 : 3)) continue;
        const u = usualDay(T.slice(-4)), A = T.map(t => Math.abs(t.amount)), m = median(A), same = v => Math.abs(v - m) <= Math.max(0.05, m * 0.015), since = all.filter(t => t.date >= L[0].date), alone = L.length >= since.length * 0.6;
        // uma loja onde se vai muitas vezes também dá pagamentos com um mês de intervalo: aí o valor tem de ser sempre o mesmo, e só uma
        // vez por mês
        if (u.spread > (pay ? 9 : 6) || (!alone && !pay && (!A.every(same) || since.filter(t => same(Math.abs(t.amount))).length > L.length * 1.3))) continue;
        const last = L.at(-1), a = `${acc}|${k}@${Math.round(Math.abs(s[0].amount))}`, n = seen[a] = (seen[a] || 0) + 1, work = T.length >= 3 && T.slice(-4).every(t => t.date === lastWork(t.date));
        const next = j => { const e = onDay(SB.addMonths(last.date, j), work ? 31 : u.day); return work ? lastWork(e) : e; };
        // o valor que se repete: o do meio dos últimos três (o subsídio ou um acerto não passam para o mês seguinte)
        out.push({ id: n > 1 ? a + '.' + n : a, type: 'fix', kind: last.kind, pay, name: last.desc || '', amount: r2(Math.sign(last.amount) * median(A.slice(-3))), next, last: last.date, ids: L.map(t => t.id), alive: days(next(1), known) <= 20 });
      }
    }
    return out;
  }

  // ---------- previsão ----------
  // accs = [{ id, name, bal }], com o saldo de agora na moeda base; movs = movimentos na moeda base, com `acc`;
  // partsOf(t) = partes de um movimento dividido, ou null; months = 0 (fim deste mês) ou 1 (fim do próximo)
  V.all = function (st, accs, movs, partsOf, today, months) {
    const c = cfg(st), to = V.endOf(today, months), q = SB.status(st), subs = q.ok ? SB.list(st, movs, partsOf, today) : [], where = new Map(movs.map(t => [t.id, t.acc])), by = {};
    for (const t of movs) if (t.acc && !t.noBal) (by[t.acc] || (by[t.acc] = [])).push(t);
    const L = accs.filter(a => a.bal != null).map(a => one(a, (by[a.id] || []).slice().sort((x, y) => x.date.localeCompare(y.date) || (x.order || 0) - (y.order || 0))));
    const D = []; for (let d = today.slice(0, 8) + '01'; d <= to; d = plus(d, 1)) D.push(d);
    const line = D.map((d, i) => ({ d, v: r2(sum(L, a => a.line[i].v)) }));
    // dinheiro que só muda de conta: sai de uma e entra noutra, por isso não conta no total do que entra e sai
    const own = L.flatMap(a => a.ev.filter(e => e.kind === 'transfer').map(e => ({ e, a: a.id }))), used = new Set(); let moved = 0;
    for (const o of own.filter(x => x.e.amount < 0)) { const m = own.find(x => x.e.amount > 0 && x.a !== o.a && !used.has(x) && Math.abs(x.e.amount + o.e.amount) < 0.01 && Math.abs(days(x.e.date, o.e.date)) <= 4); if (m) { used.add(m); moved += m.e.amount; } }
    return { to, today, accs: L, now: r2(sum(L, a => a.now)), end: r2(sum(L, a => a.end)), in: r2(sum(L, a => a.in) - moved), out: r2(sum(L, a => a.out) + moved), use: r2(sum(L, a => a.use)), line, warn: L.filter(a => a.short && !a.off) };

    function one(a, all) {
      const past = all.filter(t => t.date <= today), future = all.filter(t => t.date > today), now = r2(a.bal - sum(future, t => t.amount)), lastD = past.length ? past.at(-1).date : null;
      // extrato por atualizar: há mais tempo sem movimentos do que é costume nesta conta. A previsão começa no último dia que se conhece
      const imp = past.filter(t => t.src !== 'manual'), ref = plus(lastD || today, -180), gaps = imp.filter(t => t.date >= ref).map((t, i, R) => i ? days(R[i - 1].date, t.date) : 0), idle = lastD ? days(lastD, today) : 0;
      const stale = imp.length > 3 && idle > Math.max(7, ...gaps), dead = stale && idle > V.DEAD, known = stale ? lastD : today, ev = [], skipped = [];
      const mine = subs.filter(s => where.get(s.ids.at(-1)) === a.id), inSub = new Set(subs.flatMap(s => s.ids)), fix = monthly(st, a.id, past.filter(t => !inSub.has(t.id)), known);
      const push = (s, d, x) => { const late = d <= known; if (late && (days(d, known) > V.LATE || known >= to)) return; const e = late ? plus(known, 1) : d; if (e > to) return; const o = { ...x, date: e, late, was: d }; (c.skip.includes(x.id) ? skipped : ev).push(o); };
      if (!dead) {
        for (const s of mine) { const n = SB.PERIODS[s.period][1]; if (s.ended === 'hand' || days(s.next, known) > (n === 1 ? 20 : 45)) continue; for (let k = 1, d; (d = SB.addMonths(s.last, n * k)) <= to; k++) push(s, d, { id: 'sub:' + s.id, type: 'sub', sub: s.id, name: s.name, amount: -s.amount, ids: s.ids }); }
        for (const s of fix) if (s.alive) for (let k = 1, d; (d = s.next(k)) <= to; k++) push(s, d, { id: s.id, type: 'fix', kind: s.kind, pay: s.pay, name: s.name, amount: s.amount, ids: s.ids });
      }
      for (const t of future) if (t.date <= to) ev.push({ id: t.id, type: 'mov', kind: t.kind, name: t.desc || '', amount: t.amount, date: t.date, ids: [t.id] });
      ev.sort((x, y) => x.date.localeCompare(y.date) || x.amount - y.amount);
      // gastos habituais: despesas que não são fixas, já com as devoluções descontadas
      const rep = new Set([...inSub, ...fix.flatMap(s => s.ids)]), M = []; let rate = 0;
      if (past.length && !dead) {
        const m0 = known.slice(0, 7), first = past[0].date;
        for (let n = 1; n <= 6; n++) { const k = SB.addMonths(m0 + '-01', -n).slice(0, 7); if (k + '-05' < first) break; M.push(Math.max(0, -sum(past.filter(t => t.date.startsWith(k) && t.kind === 'expense' && !rep.has(t.id)), t => t.amount))); }
        if (M.length) rate = median(M) / 30.4;
      }
      const left = Math.max(0, days(known, to)), use = r2(rate * left), end = r2(now + sum(ev, e => e.amount) - use);
      // saldo no fim de cada dia, desde o primeiro dia do mês: o que já se passou e o que se prevê
      const line = []; let min = null;
      for (let d = today.slice(0, 8) + '01'; d <= to; d = plus(d, 1)) {
        const v = d <= known ? now - sum(past.filter(t => t.date > d), t => t.amount) : now + sum(ev.filter(e => e.date <= d), e => e.amount) - rate * days(known, d);
        line.push({ d, v: r2(v) }); if (d >= today && (!min || v < min.v - 0.005)) min = { d, v: r2(v) };
      }
      const floor = c.min[a.id] > 0 ? c.min[a.id] : 0, hit = dead ? null : line.find(p => p.d >= today && p.v < floor - 0.005);
      return { id: a.id, name: a.name, now, end, known, stale, dead, lastD, ev, skipped, rate: r2(rate * 30.4), use, months: M.length, in: r2(sum(ev.filter(e => e.amount > 0), e => e.amount)), out: r2(sum(ev.filter(e => e.amount < 0), e => e.amount)), line, min, floor, off: c.off.includes(a.id),
        short: hit ? { d: hit.d, v: hit.v, need: r2(floor - min.v), at: min.d, already: hit.d === today } : null };
    }
  };

  root.Prev = V;
  if (typeof module !== 'undefined') module.exports = V;
})(typeof window !== 'undefined' ? window : globalThis);
