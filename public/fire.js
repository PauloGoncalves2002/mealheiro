// Calculadora FIRE (independência financeira), partilhada pela página e pelo servidor MCP. Sem dependências.
// Tudo é calculado mês a mês em dinheiro de hoje: as rentabilidades levam logo o desconto da inflação, e por isso
// os valores a 20 ou 30 anos comparam-se diretamente com os preços atuais.
(function (root) {
  const F = {};
  // pressupostos; a versão simples usa sempre os de SIMPLE. As percentagens estão em pontos (7 = 7%).
  F.DEFAULTS = { ret: 7, retAfter: 6, fee: 0.2, infl: 2, swr: 4, tax: 28, growth: 0, other: 0, pension: 0, pensionAge: 67, endAge: 95, vol: 12 };
  F.SIMPLE = { ret: 7, retAfter: 7, fee: 0, infl: 2, swr: 4, tax: 0, growth: 0, other: 0, pension: 0, pensionAge: 67, endAge: 95, vol: 12 };
  F.HIGH = 10; // acima disto, a página avisa
  // Tipos de FIRE. mult: parte dos gastos de hoje. No Barista há um trabalho a tempo parcial até à idade da pensão; no
  // Coast deixa-se de investir quando o capital já cresce sozinho até lá, e continua-se a trabalhar para as despesas.
  F.TYPES = { fire: { mult: 1 }, lean: { mult: 0.7 }, fat: { mult: 1.5 }, barista: { mult: 1, part: true }, coast: { mult: 1, coast: true } };
  // limites de cada campo: [mínimo, máximo]
  F.LIMITS = { born: [1900, 2100], inv: [0, 1e12], basis: [0, 1e12], monthly: [0, 1e9], spend: [1, 1e9], other: [0, 1e9], part: [0, 1e9], pension: [0, 1e9], goal: [1, 100], pensionAge: [40, 100], endAge: [50, 120],
    ret: [-10, 30], retAfter: [-10, 30], fee: [0, 10], infl: [0, 30], swr: [0.5, 20], tax: [0, 60], growth: [-20, 30], vol: [0, 60] };
  const MAXM = 840; // 70 anos
  const nextM = k => { let [y, m] = k.split('-').map(Number); if (++m > 12) { m = 1; y++; } return y + '-' + String(m).padStart(2, '0'); };
  const prevM = k => { let [y, m] = k.split('-').map(Number); if (--m < 1) { m = 12; y--; } return y + '-' + String(m).padStart(2, '0'); };

  // Médias por mês do rendimento e das despesas, nos últimos 12 meses completos com movimentos.
  //   movs: [{date, amount, kind, category, sub, parts}]
  // Os dividendos ficam fora do rendimento, porque já contam na rentabilidade. As partes em Transferências são neutras.
  F.averages = function (movs, today) {
    const M = {}; let first = null, last = null;
    for (const t of movs || []) {
      if ((t.kind !== 'income' && t.kind !== 'expense') || t.date > today) continue;
      if (!first || t.date < first) first = t.date; if (!last || t.date > last) last = t.date;
      const m = M[t.date.slice(0, 7)] || (M[t.date.slice(0, 7)] = { inc: 0, exp: 0 });
      for (const p of t.parts && t.parts.length ? t.parts : [t]) {
        if (p.category === 'Transferências') continue;
        if (t.kind === 'expense') m.exp -= p.amount; else if (p.sub !== 'Dividendos') m.inc += p.amount;
      }
    }
    if (!first) return null;
    // o primeiro e o último mês só contam se estiverem (quase) completos; o mês em curso nunca conta
    let from = first.slice(0, 7), to = last.slice(0, 7);
    if (+first.slice(8) > 7) from = nextM(from);
    if (to === today.slice(0, 7) || +last.slice(8) < 24) to = prevM(to);
    if (from > to) return null;
    const ks = []; for (let k = to; k >= from && ks.length < 12; k = prevM(k)) ks.push(k);
    const n = ks.length, s = q => ks.reduce((x, k) => x + (M[k] ? M[k][q] : 0), 0) / n, inc = s('inc'), exp = s('exp');
    return { n, from: ks[n - 1], to, inc, exp, sav: inc - exp };
  };

  // Junta o que a pessoa escreveu (saved.v), os dados da conta e os pressupostos.
  //   saved: { adv, born, liq, type, v: {campo: valor} }   auto: { inv, basis, liq, avg, ret: { rate, since } }
  F.params = function (saved, auto, today) {
    const s = saved || {}, v = {}, okv = (k, x) => { const l = F.LIMITS[k]; return l && x != null && x !== '' && isFinite(x) && +x >= l[0] && +x <= l[1]; };
    for (const k of Object.keys(s.v || {})) if (okv(k, s.v[k])) v[k] = +s.v[k];
    const a = auto || {}, adv = !!s.adv, D = adv ? F.DEFAULTS : F.SIMPLE, p = { adv };
    for (const k of Object.keys(D)) p[k] = adv && v[k] != null ? +v[k] : D[k];
    const liq = s.liq ? Math.max(0, a.liq || 0) : 0, aInv = a.inv == null ? null : Math.max(0, a.inv) + liq, aBasis = a.inv == null ? null : Math.max(0, a.basis == null ? a.inv : a.basis) + liq;
    const avg = a.avg || null;
    p.auto = { inv: aInv, basis: aBasis, monthly: avg ? Math.max(0, avg.sav) : null, spend: avg && avg.exp > 0 ? avg.exp : null };
    p.inv = v.inv != null ? +v.inv : aInv; p.monthly = v.monthly != null ? +v.monthly : p.auto.monthly; p.spend = v.spend != null ? +v.spend : p.auto.spend;
    // sem o custo escrito, um valor investido escrito à mão fica com a mesma parte de ganho que a carteira
    const autoBasis = v.inv == null ? aBasis : +v.inv * (aInv > 0 ? Math.min(1, aBasis / aInv) : 1);
    p.auto.basis = autoBasis; p.basis = adv && v.basis != null ? +v.basis : autoBasis;
    p.age = okv('born', s.born) ? Math.max(0, +today.slice(0, 4) - +s.born) : null;
    // rentabilidade: a TIR da carteira, quando há pelo menos um ano de história; senão, o pressuposto
    const r = a.ret, okRet = r && r.rate != null && okv('ret', r.rate * 100), long = r && r.since && Date.parse(today) - Date.parse(r.since) >= 365 * 864e5;
    const data = okRet && long ? Math.round(r.rate * 1000) / 10 : null;
    p.auto.ret = data != null ? data : D.ret; p.ret = v.ret != null ? v.ret : p.auto.ret;
    p.retFrom = v.ret != null ? 'user' : data != null ? 'data' : !r || r.rate == null ? 'none' : !long ? 'short' : 'odd'; p.retData = data != null;
    // a TIR já vem sem os custos dos fundos; depois de parar, nunca se conta com mais do que antes
    p.auto.fee = data != null && v.ret == null ? 0 : D.fee; p.auto.retAfter = Math.min(D.retAfter, p.ret);
    for (const k of ['fee', 'retAfter']) p[k] = adv && v[k] != null ? v[k] : p.auto[k];
    p.type = Object.hasOwn(F.TYPES, s.type || '') ? s.type : 'fire';
    p.auto.part = p.spend != null ? p.spend / 2 : null; p.partIn = v.part != null ? v.part : p.auto.part;
    p.goal = adv && v.goal != null ? +v.goal : null;
    p.missing = ['inv', 'monthly', 'spend'].filter(k => p[k] == null);
    return p;
  };

  const real = (nominal, infl) => (1 + nominal / 100) / (1 + infl / 100) - 1, perM = r => Math.pow(1 + r, 1 / 12) - 1;
  const gross = (net, tax, gain) => net > 0 ? net / (1 - tax / 100 * gain) : 0;
  const gainOf = (v, b) => v > 0 ? Math.min(1, Math.max(0, 1 - b / v)) : 0;
  // quanto falta tirar da carteira por ano, já sem outros rendimentos e, a partir da idade dela, sem a pensão
  const need = (p, age) => {
    const old = age != null && age >= p.pensionAge; if (p.coast && !old) return 0;
    return Math.max(0, 12 * (p.spend - p.other - (old ? p.pension : p.part || 0)));
  };
  // os dados com um tipo de FIRE aplicado
  F.typed = function (p, type) { const T = F.TYPES[type]; return { ...p, type, spend: p.spend * T.mult, part: T.part ? p.partIn : 0, coast: !!T.coast && p.age != null && p.age < p.pensionAge }; };
  // Capital preciso para parar com a idade `age`: o que se levanta por ano (com o imposto) a dividir pela taxa de
  // levantamento. A parte que a pensão vai pagar mais tarde só tem de durar até lá: conta os anos que faltam, sem
  // rentabilidade, e nunca mais do que se fosse para sempre.
  F.target = function (p, age, gain) {
    const now = gross(need(p, age), p.tax, gain), s = p.swr / 100, wait = age != null && age < p.pensionAge ? p.pensionAge - age : 0;
    // Coast e Barista: chegar à idade da pensão com o necessário para o resto da vida. Até lá o capital cresce e, no
    // Barista, paga o que o trabalho a tempo parcial não chega para pagar.
    if (wait && p.coast) return F.coast({ ...p, coast: false, age, gain });
    if (wait && p.part > 0) {
      const g = perM(real(p.retAfter - p.fee, p.infl)), n = wait * 12, up = Math.pow(1 + g, n), end = gross(need(p, p.pensionAge), p.tax, gain) / s;
      return Math.min(F.target({ ...p, part: 0 }, age, gain), Math.max(now / s, end / up + now / 12 * (Math.abs(g) < 1e-9 ? n : (1 - 1 / up) / g * (1 + g))));
    }
    if (age == null || !(p.pension > 0) || age >= p.pensionAge) return now / s;
    const later = gross(need(p, p.pensionAge), p.tax, gain);
    return later / s + (now - later) * Math.min(p.pensionAge - age, 1 / s);
  };

  // Acumulação até haver capital que chegue. k = meses a partir de hoje (null se não chega em 70 anos).
  F.accumulate = function (p) {
    const g = perM(real(p.ret - p.fee, p.infl)), di = Math.pow(1 + p.infl / 100, 1 / 12), pts = [];
    let v = p.inv, b = p.basis;
    for (let k = 0; k <= MAXM; k++) {
      const gain = gainOf(v, b), t = F.target(p, p.age == null ? null : p.age + k / 12, gain);
      pts.push({ k, v, t });
      if (v >= t) return { k, v, b, gain, target: t, pts };
      const c = p.monthly * Math.pow(1 + p.growth / 100, Math.floor(k / 12));
      v = v * (1 + g) + c; b = b / di + c;
    }
    return { k: null, v, b, gain: gainOf(v, b), target: pts[pts.length - 1].t, pts };
  };
  // Depois de parar: levanta todos os meses o que falta (mais o imposto do ganho) até à idade final.
  //   rnd: opcional, dá um número normal por mês para simular mercados aos altos e baixos
  function drawdown(p, st, rnd, keep) {
    const lg = r => Math.log(1 + real(r - p.fee, p.infl)) / 12, muA = lg(p.retAfter), muB = p.coast ? lg(p.ret) : muA, sd = rnd ? p.vol / 100 / Math.sqrt(12) : 0, di = Math.pow(1 + p.infl / 100, 1 / 12);
    const n = Math.max(0, Math.round((p.endAge - p.age) * 12) - st.k), pts = []; let v = st.v, b = st.b;
    for (let i = 0; i < n; i++) {
      const age = p.age + (st.k + i) / 12, w = gross(need(p, age) / 12, p.tax, gainOf(v, b));
      if (w > v + 1e-6) { if (keep) pts.push({ k: st.k + i, v: 0 }); return { end: 0, out: age, pts }; }
      if (v > 0) b *= 1 - w / v; v -= w;
      v *= Math.exp((age < p.pensionAge ? muB : muA) + (rnd ? sd * rnd() : 0)); b /= di;
      if (keep) pts.push({ k: st.k + i + 1, v });
    }
    return { end: v, out: null, pts };
  }
  // normais com semente fixa: a mesma pergunta dá sempre a mesma resposta
  function normals(seed) {
    let a = seed >>> 0, spare = null;
    const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return () => { if (spare != null) { const s = spare; spare = null; return s; } const r = Math.sqrt(-2 * Math.log(1 - u())), q = 2 * Math.PI * u(); spare = r * Math.sin(q); return r * Math.cos(q); };
  }
  F.success = function (p, st, runs) {
    const rnd = normals(20261222); let ok = 0; runs = runs || 1000;
    for (let i = 0; i < runs; i++) if (drawdown(p, st, rnd).out == null) ok++;
    return ok / runs;
  };
  // Coast FIRE: o capital que, sem pôr mais nada, chega sozinho ao necessário na idade da reforma
  F.coast = function (p) {
    if (p.age == null || p.age >= p.pensionAge) return null;
    const y = p.pensionAge - p.age, up = Math.pow(1 + real(p.ret - p.fee, p.infl), y), share = p.gain != null ? 1 - p.gain : p.inv > 0 ? p.basis / p.inv : 1;
    return F.target(p, p.pensionAge, gainOf(up, share / Math.pow(1 + p.infl / 100, y))) / up;
  };
  // quanto investir por mês para parar com a idade `age` (null se nem assim dá, 0 se já lá chega sem pôr mais)
  F.monthlyFor = function (p, age) {
    if (p.age == null || age <= p.age) return null;
    const lim = Math.round((age - p.age) * 12), ok = m => { const k = F.accumulate({ ...p, monthly: m }).k; return k != null && k <= lim; };
    if (ok(0)) return 0; let lo = 0, hi = 1000; while (!ok(hi)) { hi *= 2; if (hi > 1e9) return null; }
    for (let i = 0; i < 40 && hi - lo > 0.5; i++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
    return hi;
  };

  // Resultado completo. null enquanto faltar o investido, o que se investe ou o que se gasta.
  F.run = function (p) {
    if (p.missing.length || !(p.spend > 0)) return null;
    // cada tipo com os mesmos dados; o Coast precisa da idade
    const types = Object.keys(F.TYPES).filter(t => t !== 'coast' || (p.age != null && p.age < p.pensionAge)).map(t => { const a = F.accumulate(F.typed(p, t)); return { type: t, k: a.k, target: a.target }; });
    p = F.typed(p, types.some(t => t.type === p.type) ? p.type : 'fire');
    const A = F.accumulate(p), R = { p, types, k: A.k, target: A.target, value: A.v, gain: A.gain, pts: A.pts };
    // progresso: o que já há face ao capital preciso no dia em que se para
    R.progress = A.target > 0 ? Math.min(1, p.inv / A.target) : 1;
    R.age = A.k != null && p.age != null ? p.age + A.k / 12 : null;
    const net = need(p, p.coast ? p.pensionAge : R.age); R.net = net; R.gross = gross(net, p.tax, A.gain); R.taxYear = R.gross - net;
    const months = o => F.accumulate({ ...p, ...o }).k;
    R.whatIf = [
      { id: 'more', k: months({ monthly: p.monthly + 100 }) },
      { id: 'less', k: p.spend > 100 ? months({ spend: p.spend - 100 }) : null },
      { id: 'both', k: p.spend > 100 ? months({ spend: p.spend - 100, monthly: p.monthly + 100 }) : null },
    ];
    if (p.adv) {
      R.scenarios = [['Pessimista', -2], ['Base', 0], ['Otimista', 2]].map(([l, d]) => { const a = F.accumulate({ ...p, ret: p.ret + d }); return { l, ret: p.ret + d, k: a.k, target: a.target }; });
      if (p.goal != null) R.goalMonthly = F.monthlyFor(p, p.goal);
    }
    if (A.k != null && p.age != null && p.endAge > R.age) {
      const d = drawdown(p, A, null, true); R.after = { end: d.end, out: d.out, pts: d.pts };
      if (p.adv) R.success = F.success(p, A);
    }
    // uma rentabilidade alta demais para durar décadas: mostra também a data com o valor habitual
    if (p.ret > F.HIGH) R.usual = F.accumulate({ ...p, ret: F.SIMPLE.ret, retAfter: Math.min(p.retAfter, F.SIMPLE.ret) }).k;
    if (A.k == null) R.monthly67 = F.monthlyFor(p, p.pensionAge);
    return R;
  };
  // mês do calendário daqui a k meses (AAAA-MM)
  F.monthAt = function (today, k) { const n = +today.slice(0, 4) * 12 + +today.slice(5, 7) - 1 + k; return Math.floor(n / 12) + '-' + String(n % 12 + 1).padStart(2, '0'); };
  root.Fire = F;
  if (typeof module !== 'undefined') module.exports = F;
})(typeof window !== 'undefined' ? window : globalThis);
