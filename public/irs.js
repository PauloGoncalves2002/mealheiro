// Calculadora de IRS dos investimentos, partilhada pela página e pelo servidor MCP. Só depende de invest.js.
// Regras de Portugal continental, para quem entrega sozinho e sem dependentes. Fontes (Código do IRS):
//   mais-valias: art. 10.º, 43.º (FIFO por corretora, exclusão por tempo de detenção), 50.º (coeficientes), 51.º (despesas)
//   taxas: art. 68.º, 68.º-A e 72.º (28%, englobamento); perdas: 55.º; imposto pago lá fora: 81.º; deduções: 78.º e seguintes
//   quadros e códigos: Modelo 3, anexos G e J (Portaria 104/2026/1)
(function (root) {
  const Invest = root.Invest || (typeof require !== 'undefined' ? require('./invest.js') : null);
  const T = {};
  // coeficientes de desvalorização da moeda, por ano de compra; os anos em falta valem 1
  const coef = (s, from) => Object.fromEntries(s.split(' ').map((v, i) => [from + i, +v]));
  // Por ano dos rendimentos. br: [limite do escalão, taxa]; ded: dedução específica do trabalho; jovem: máximo isento no
  // IRS Jovem (55 IAS); rent: limite da dedução das rendas; min: mínimo de existência
  T.RULES = {
    // Lei 55-A/2025; Portaria 382/2025/1
    2025: { br: [[8059, 12.5], [12160, 16], [17233, 21.5], [22306, 24.4], [28400, 31.4], [41629, 34.9], [44987, 43.1], [83696, 44.6], [Infinity, 48]],
      ded: 4462.15, jovem: 28737.5, rent: 700, min: 12180, coef: coef('1.84 1.80 1.77 1.72 1.70 1.67 1.55 1.49 1.45 1.43 1.40 1.34 1.32 1.28 1.30 1.28 1.24 1.20 1.20 1.20 1.20 1.19 1.18 1.17 1.17 1.17 1.16 1.06 1.02', 1995) },
    // Decreto-Lei 212/2026 (escalões, com efeitos desde 1 de janeiro de 2026); Portaria 457/2026/1
    2026: { br: [[8342, 12.2], [12587, 15.2], [17838, 20.7], [23089, 23.6], [29397, 30.6], [43090, 34.6], [46566, 43.1], [86634, 44.6], [Infinity, 48]],
      ded: 4587.09, jovem: 29542.15, rent: 900, min: 12880, coef: coef('1.88 1.84 1.81 1.76 1.74 1.71 1.58 1.52 1.48 1.46 1.43 1.37 1.35 1.31 1.33 1.31 1.27 1.23 1.23 1.23 1.23 1.22 1.21 1.20 1.20 1.20 1.19 1.08 1.04 1.02', 1995) },
  };
  T.RATE = 28;
  // parte isenta por ano de IRS Jovem (regime de 2025 em diante)
  T.JOVEM = [0, 100, 75, 75, 75, 50, 50, 50, 25, 25, 25];
  T.LIMITS = { gross: [0, 1e8], ss: [0, 1e8], ret: [0, 1e8], jovem: [0, 10], losses: [0, 1e9], geral: [0, 1e8], saude: [0, 1e8], educ: [0, 1e8], renda: [0, 1e8], outras: [0, 1e6] };
  const years = Object.keys(T.RULES).map(Number), LAST = Math.max(...years);
  // regras de um ano; depois do último conhecido usa as desse, com exact = false
  T.rules = y => ({ ...T.RULES[T.RULES[y] ? y : LAST], from: T.RULES[y] ? +y : LAST, exact: !!T.RULES[y] });
  T.FIRST = Math.min(...years);

  // código numérico (tabela X do anexo J, ISO 3166) e nome dos países mais comuns nos ISIN
  T.COUNTRIES = { PT: [620, 'Portugal'], US: [840, 'Estados Unidos'], IE: [372, 'Irlanda'], LU: [442, 'Luxemburgo'], DE: [276, 'Alemanha'], FR: [250, 'França'], NL: [528, 'Países Baixos'], ES: [724, 'Espanha'], IT: [380, 'Itália'],
    BE: [56, 'Bélgica'], AT: [40, 'Áustria'], CH: [756, 'Suíça'], GB: [826, 'Reino Unido'], SE: [752, 'Suécia'], NO: [578, 'Noruega'], DK: [208, 'Dinamarca'], FI: [246, 'Finlândia'], PL: [616, 'Polónia'], CZ: [203, 'Chéquia'], GR: [300, 'Grécia'],
    HU: [348, 'Hungria'], CA: [124, 'Canadá'], AU: [36, 'Austrália'], JP: [392, 'Japão'], CN: [156, 'China'], HK: [344, 'Hong Kong'], TW: [158, 'Taiwan'], KR: [410, 'Coreia do Sul'], IN: [356, 'Índia'], SG: [702, 'Singapura'], IL: [376, 'Israel'],
    BR: [76, 'Brasil'], MX: [484, 'México'], AR: [32, 'Argentina'], CL: [152, 'Chile'], ZA: [710, 'África do Sul'], MT: [470, 'Malta'], CY: [196, 'Chipre'], KY: [136, 'Ilhas Caimão'], BM: [60, 'Bermudas'], VG: [92, 'Ilhas Virgens Britânicas'], JE: [832, 'Jersey'], GG: [831, 'Guernsey'], IM: [833, 'Ilha de Man'], NZ: [554, 'Nova Zelândia'], ID: [360, 'Indonésia'], TR: [792, 'Turquia'] };
  // imposto máximo sobre dividendos na convenção com cada país: 15%, menos nestes. Sem convenção em vigor (0), o limite
  // do crédito é só o imposto português.
  const TREATY = { NL: 10, DK: 10, CN: 10, CY: 10, ID: 10, MX: 10, SG: 10, JP: 10, HK: 10, TW: 0, SE: 0, FI: 0, AU: 0, NZ: 0, AR: 0, KY: 0, BM: 0, VG: 0, JE: 0, GG: 0, IM: 0 };
  T.treaty = c => c in TREATY ? TREATY[c] : 15;
  // regimes fiscais mais favoráveis (Portaria 150/2004): 35% e perdas que não contam. A app só avisa.
  const HAVEN = new Set(['KY', 'BM', 'VG', 'JE', 'GG', 'IM']);
  // certificados de matérias-primas são títulos de dívida, não ações
  const ETC = /\bet[cn]s?\b|xetra-?gold|boerse commodit|physical (gold|silver|metal)/i;
  T.CODES = { G01: 'Ações', G10: 'Obrigações e certificados (ETC)', G20: 'ETF e fundos', G90: 'Outros valores mobiliários' };
  T.codeOf = name => ETC.test(name || '') ? 'G10' : Invest.typeOf({ cls: 'security', name }) === 'etf' || Invest.isMoneyMarket(name) ? 'G20' : 'G01';

  const r2 = v => Math.round((v + Number.EPSILON * Math.sign(v)) * 100) / 100, sum = (L, f) => L.reduce((s, x) => s + f(x), 0);
  const addY = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCFullYear(x.getUTCFullYear() + n); return x.toISOString().slice(0, 10); };
  T.days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  // parte do rendimento que não paga imposto, pelo tempo de detenção (art. 43.º, n.º 5)
  T.exclusion = (a, b) => !a ? 0 : b >= addY(a, 8) ? 30 : b >= addY(a, 5) ? 20 : b > addY(a, 2) ? 10 : 0;

  // Todas as vendas, cada uma ligada às compras mais antigas da mesma corretora: uma linha por par compra-venda, em euros,
  // com os valores sem comissões (que vão na coluna das despesas).
  T.matches = function (st, dg) {
    st = st || {}; const accs = st.accounts || [], dgName = (st.accNames && st.accNames.degiro) || 'DEGIRO';
    const dgAcc = accs.find(a => (a.aliases || []).includes(dgName)) || accs.find(a => a.name === dgName), by = {}, skipped = {};
    const put = (k, o) => (by[k] || (by[k] = [])).push(o);
    for (const t of dg || []) { if (!t.isin || !t.qty || !isFinite(t.totalEur)) continue; const fee = -((t.fee || 0) + (t.autofx || 0));
      put('dg|' + t.isin, { key: t.isin, isin: t.isin, name: t.product, acc: dgAcc ? dgAcc.name : dgName, date: t.date, time: t.time || '', qty: t.qty, fee, val: Math.abs(t.totalEur + fee) }); }
    for (const t of st.trades || []) {
      const as = (st.assets || []).find(a => a.id === t.asset), a = accs.find(x => x.id === t.acc); if (!as || !t.qty) continue;
      if (as.cls === 'crypto' || as.cls === 'metal') { if (t.qty < 0) (skipped[t.date.slice(0, 4)] || (skipped[t.date.slice(0, 4)] = new Set())).add(as.name); continue; }
      const eur = v => v == null ? null : !as.ccy || as.ccy === 'EUR' ? v : Invest.toBase(st, v, as.ccy), v = eur(t.price == null ? null : Math.abs(t.qty) * t.price), isin = as.isin || (/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(as.sym || '') ? as.sym : '');
      put(t.acc + '|' + t.asset, { key: as.id, isin, name: as.name, acc: a ? a.name : '', date: t.date, time: '', qty: t.qty, fee: eur(+t.fee || 0) || 0, val: v, bad: v == null, fx: !!as.ccy && as.ccy !== 'EUR' });
    }
    const out = [];
    for (const L of Object.values(by)) {
      L.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)); const lots = [], done = new Set();
      L.forEach((t, i) => {
        if (done.has(i)) return;
        // desdobramento registado como venda e compra do mesmo valor, sem custos: muda a quantidade, não é uma venda
        const j = Math.abs(t.fee) > 0.001 ? -1 : L.findIndex((o, k) => k > i && !done.has(k) && o.date === t.date && o.time === t.time && o.qty * t.qty < 0 && Math.abs(o.fee) < 0.001 && Math.abs(o.qty + t.qty) > 1e-6 && t.val > 0 && Math.abs(o.val / t.val - 1) < 0.005);
        if (j >= 0) { const s = t.qty < 0 ? t : L[j], b = t.qty < 0 ? L[j] : t, k = b.qty / -s.qty; for (const l of lots) l.qty *= k; done.add(j); return; }
        if (t.qty > 0) { lots.push({ qty: t.qty, val: t.val, fee: t.fee, date: t.date, bad: t.bad, fx: t.fx }); return; }
        const q = -t.qty; let rem = q;
        const line = (n, l, share) => out.push({ key: t.key, isin: t.isin, name: t.name, acc: t.acc, qty: n, buy: l ? l.date : null, sell: t.date, buyVal: l ? l.val * share : 0, sellVal: t.val * n / q, fees: (l ? l.fee * share : 0) + t.fee * n / q, bad: !!(t.bad || (l && l.bad)), fx: !!(t.fx || (l && l.fx)) });
        while (rem > 1e-9 && lots.length) { const l = lots[0], n = Math.min(l.qty, rem), share = n / l.qty; line(n, l, share); l.val -= l.val * share; l.fee -= l.fee * share; l.qty -= n; rem -= n; if (l.qty < 1e-9) lots.shift(); }
        if (rem > 1e-6) line(rem, null, 0);
      });
    }
    return { lines: out, skipped };
  };

  // Vendas de um ano, prontas para o quadro 9.2 A do anexo J (ou o 9 do anexo G, nas empresas portuguesas).
  //   titles: { chave: { c: país, k: código } }, o que a pessoa corrigiu
  T.sales = function (M, year, titles) {
    const R = T.rules(year), g = {};
    for (const x of M.lines) { if (x.sell.slice(0, 4) !== String(year)) continue;
      const k = [x.key, x.acc, x.buy, x.sell].join('|'), o = g[k] || (g[k] = { ...x, qty: 0, buyVal: 0, sellVal: 0, fees: 0 });
      for (const f of ['qty', 'buyVal', 'sellVal', 'fees']) o[f] += x[f]; o.bad = o.bad || x.bad; o.fx = o.fx || x.fx; }
    return Object.values(g).map(x => {
      const t = (titles || {})[x.key] || {}, o = { ...x, country: t.c || (x.isin || '').slice(0, 2), code: t.k || T.codeOf(x.name), annex: '' };
      for (const f of ['buyVal', 'sellVal', 'fees']) o[f] = r2(o[f]);
      o.annex = o.country === 'PT' ? 'G' : 'J'; o.days = o.buy ? T.days(o.buy, o.sell) : null;
      // o coeficiente só vale para partes sociais (ações) com mais de 24 meses, não para ETF
      o.coef = o.code === 'G01' && o.buy && o.sell > addY(o.buy, 2) ? R.coef[o.buy.slice(0, 4)] || 1 : 1;
      o.gain = r2(o.sellVal - o.buyVal * o.coef - o.fees); o.exc = T.exclusion(o.buy, o.sell); o.net = r2(o.gain * (1 - o.exc / 100)); o.short = o.days != null && o.days < 365;
      return o;
    }).sort((a, b) => a.sell.localeCompare(b.sell) || a.name.localeCompare(b.name) || String(a.buy).localeCompare(String(b.buy)));
  };

  // Dividendos e juros de um ano, por país e código (quadro 8 A do anexo J), com o imposto que se recupera
  T.income = function (st, movs, year, titles) {
    const inv = new Set((st.accounts || []).filter(a => a.kind === 'invest').map(a => a.id)), D = Invest.dividends((movs || []).filter(t => t.date.slice(0, 4) === String(year)));
    const by = {}, ti = {}, add = (key, name, country, code, gross, tax) => { const o = by[country + code] || (by[country + code] = { country, code, gross: 0, tax: 0, titles: [] }); o.gross += gross; o.tax += tax; if (!o.titles.includes(name)) o.titles.push(name); const x = ti[key] || (ti[key] = { key, name, country, code, gross: 0, tax: 0 }); x.gross += gross; x.tax += tax; };
    for (const x of D.byTitle) { const t = (titles || {})[x.key] || {}, k = t.k || T.codeOf(x.name); add(x.key, x.name, t.c || (x.isin || '').slice(0, 2), k === 'G20' ? 'E22' : k === 'G10' ? 'E21' : 'E11', x.gross, -x.tax); }
    for (const t of movs || []) if (inv.has(t.acc) && t.date.slice(0, 4) === String(year)) for (const p of t.parts && t.parts.length ? t.parts : [t]) if (p.sub === 'Juros' && p.amount > 0) { const o = by.jE21 || (by.jE21 = { country: '', code: 'E21', gross: 0, tax: 0, titles: ['Juros da corretora'], interest: true }); o.gross += p.amount; }
    const rows = Object.values(by).map(o => {
      const x = { ...o, gross: r2(o.gross), tax: r2(Math.max(0, o.tax)) }; x.pt = x.country === 'PT';
      const lim = T.treaty(x.country), g = Math.max(0, x.gross);
      // crédito: o menor entre o que se pagou, o máximo da convenção e o imposto português sobre o mesmo dividendo
      x.max = lim ? r2(g * lim / 100) : null; x.credit = x.pt ? 0 : r2(Math.min(x.tax, x.max == null ? Infinity : x.max, g * T.RATE / 100)); x.lost = x.pt ? 0 : r2(x.tax - x.credit); return x;
    }).filter(x => x.gross || x.tax).sort((a, b) => b.gross - a.gross);
    return { rows, titles: Object.values(ti).map(x => ({ ...x, gross: r2(x.gross), tax: r2(x.tax) })) };
  };

  // coleta pelos escalões, com a taxa adicional de solidariedade
  T.coleta = function (v, R) {
    if (!(v > 0)) return 0; let t = 0, lo = 0;
    for (const [hi, r] of R.br) { t += (Math.min(v, hi) - lo) * r / 100; if (v <= hi) break; lo = hi; }
    return t + (v > 80000 ? (Math.min(v, 250000) - 80000) * 0.025 : 0) + (v > 250000 ? (v - 250000) * 0.05 : 0);
  };
  // deduções à coleta das despesas: as gerais ficam fora do limite global, que desce com o rendimento
  T.deductions = function (v, taxable, R) {
    const m = (x, p, l) => Math.min((x || 0) * p / 100, l), o = { geral: m(v.geral, 35, 250), saude: m(v.saude, 15, 1000), educ: m(v.educ, 30, 800), renda: m(v.renda, 15, R.rent), outras: v.outras || 0 }, lo = R.br[0][0];
    const cap = taxable <= lo ? Infinity : taxable >= 80000 ? 1000 : 1000 + 1500 * (80000 - taxable) / (80000 - lo), rest = o.saude + o.educ + o.renda + o.outras;
    return { ...o, cap, total: o.geral + Math.min(rest, cap), capped: rest > cap };
  };

  // Declaração completa. s: o que a pessoa escreveu, { cp, titles, y: { ano: { campo: valor } } }
  T.run = function (st, dg, movs, year, s) {
    s = s || {}; const R = T.rules(year), v = { ...((s.y || {})[year] || {}) }, M = T.matches(st, dg);
    for (const k of Object.keys(v)) { const l = T.LIMITS[k]; if (!l || v[k] == null || !isFinite(v[k]) || +v[k] < l[0] || +v[k] > l[1]) delete v[k]; else v[k] = +v[k]; }
    const sales = T.sales(M, year, s.titles), I = T.income(st, movs, year, s.titles), foreign = I.rows.filter(x => !x.pt);
    const gains = r2(sum(sales, x => x.net)), shortNet = r2(sum(sales.filter(x => x.short), x => x.net)), div = Math.max(0, r2(sum(foreign, x => x.gross))), credit = r2(sum(foreign, x => x.credit));
    // rendimento do trabalho
    const has = v.gross != null, gross = v.gross || 0, ss = v.ss != null ? v.ss : r2(gross * 0.11), ded = Math.min(gross, Math.max(R.ded, ss)), work = gross - ded;
    // no IRS Jovem, a parte isenta não paga mas conta para a taxa do resto
    const exempt = gross > 0 ? Math.min(gross * T.JOVEM[Math.round(v.jovem || 0)] / 100, R.jovem) : 0, part = gross > 0 ? 1 - exempt / gross : 1, exNet = work * (1 - part);
    const top = R.br[R.br.length - 2][0];
    const base = x => { const all = work + x, t = T.coleta(all, R), rate = all > 0 ? t / all : 0; return { tax: gross <= R.min && !x ? 0 : t * (all > 0 ? (all - exNet) / all : 0), rate }; };
    // gE: englobar as mais-valias; dE: englobar os dividendos
    const option = (gE, dE) => {
      // com rendimento no último escalão, o saldo do que se teve menos de 365 dias engloba-se sempre
      const must = !gE && shortNet > 0 && work + shortNet + (dE ? div : 0) >= top, losses = gE ? Math.min(v.losses || 0, Math.max(0, gains)) : 0;
      const gX = gE ? Math.max(0, gains) - losses : must ? shortNet : 0, gA = gE ? 0 : Math.max(0, must ? gains - shortNet : gains), extra = gX + (dE ? div : 0), b0 = base(0), b1 = base(extra);
      // englobado, o crédito não passa da parte da coleta que cabe a cada país
      const cr = dE ? sum(foreign, x => Math.min(x.credit, Math.max(0, x.gross) * b1.rate)) : credit;
      const d = T.deductions(v, work - exNet + extra, R), special = gA * T.RATE / 100 + (dE ? 0 : div * T.RATE / 100), coleta = b1.tax + special - cr, final = Math.max(0, coleta - d.total);
      return { gE, dE, must, losses, base: b0.tax, invest: r2(b1.tax - b0.tax + special - cr), credit: r2(cr), coleta: r2(coleta), ded: d, total: r2(final), balance: r2(final - (v.ret || 0)) };
    };
    const options = [option(false, false), option(true, false), option(false, true), option(true, true)];
    // sem o rendimento do trabalho não dá para saber se englobar compensa
    const best = !has ? options[0] : options.reduce((a, b) => b.total < a.total - 0.005 || (Math.abs(b.total - a.total) <= 0.005 && b.invest < a.invest - 0.005) ? b : a);
    const W = [], names = L => [...new Set(L.map(x => x.name))], warn = (id, L) => { if (L.length) W.push({ id, names: names(L) }); };
    if (!R.exact) W.push({ id: 'rules', year: R.from });
    const T1 = s.titles || {}, all = [...sales, ...I.titles.filter(x => x.gross || x.tax)];
    warn('uncovered', sales.filter(x => !x.buy)); warn('noprice', sales.filter(x => x.bad)); warn('free', sales.filter(x => x.buy && !x.bad && !x.buyVal)); warn('fx', sales.filter(x => x.fx && !x.bad));
    warn('adr', all.filter(x => /\b(adr|ads|gdr)\b/i.test(x.name) && !(T1[x.key] || {}).c)); warn('country', all.filter(x => !T.COUNTRIES[x.country])); warn('haven', all.filter(x => HAVEN.has(x.country)));
    warn('lost', I.titles.filter(x => { const l = T.treaty(x.country); return x.country !== 'PT' && l && x.tax > Math.max(0, x.gross) * l / 100 + 0.5; }));
    if ((M.skipped[year] || new Set()).size) W.push({ id: 'crypto', names: [...M.skipped[year]] });
    return { year, rules: R, v, has, sales, income: I.rows, titles: all, gains, shortNet, rawGains: r2(sum(sales, x => x.gain)), div, credit, foreignTax: r2(sum(foreign, x => x.tax)), lost: r2(sum(foreign, x => x.lost)),
      work: { gross, ss, ded, net: work, exempt }, options, best, auto: options[0], warnings: W, cp: s.cp || 276 };
  };
  // anos com alguma coisa para declarar, do mais recente para o mais antigo; o de hoje aparece sempre
  T.years = function (st, dg, movs, today) {
    const Y = new Set([+today.slice(0, 4)]); for (const x of T.matches(st, dg).lines) Y.add(+x.sell.slice(0, 4)); for (const x of Invest.dividends(movs || []).list) Y.add(+x.date.slice(0, 4));
    return [...Y].filter(y => y >= T.FIRST && y <= +today.slice(0, 4)).sort((a, b) => b - a);
  };
  // até 30 de junho o que interessa é o ano anterior, que é o que se está a declarar
  T.defaultYear = (Y, today) => today.slice(5) <= '06-30' && Y.includes(+today.slice(0, 4) - 1) ? +today.slice(0, 4) - 1 : Y[0];
  // despesas do ano que já estão nos movimentos, para sugerir (o que conta é o que está no e-Fatura)
  T.spent = function (movs, year) {
    const o = { saude: 0, educ: 0, renda: 0 };
    for (const t of movs || []) if (t.date.slice(0, 4) === String(year)) for (const p of t.parts && t.parts.length ? t.parts : [t]) { const k = p.category === 'Saúde' ? 'saude' : p.sub === 'Educação' ? 'educ' : p.sub === 'Renda ou prestação' ? 'renda' : ''; if (k) o[k] -= p.amount; }
    for (const k in o) o[k] = Math.max(0, r2(o[k])); return o;
  };
  // CSV para abrir no Excel ao lado do Portal das Finanças (ponto e vírgula e vírgula decimal)
  T.csv = function (r) {
    const n = v => v.toFixed(2).replace('.', ','), q = v => /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v, c = x => (T.COUNTRIES[x] || [''])[0], d = x => x ? x.split('-').join(';') : ';;';
    const L = [['Quadro 9.2 A do anexo J (vendas)'], ['Título', 'ISIN', 'País da fonte', 'Código', 'Venda: ano;mês;dia', 'Valor de realização', 'Compra: ano;mês;dia', 'Valor de aquisição', 'Despesas e encargos', 'Imposto pago no estrangeiro', 'País da contraparte', 'Admitido à negociação'].join(';')];
    for (const x of r.sales) if (x.annex === 'J') L.push([q(x.name), x.isin, c(x.country), x.code, d(x.sell), n(x.sellVal), d(x.buy), n(x.buyVal), n(x.fees), n(0), r.cp, 'Sim'].join(';'));
    const G = r.sales.filter(x => x.annex === 'G'); if (G.length) { L.push('', 'Quadro 9 do anexo G (empresas portuguesas)', 'Título;ISIN;Código;Venda: ano;mês;dia;Valor de realização;Compra: ano;mês;dia;Valor de aquisição;Despesas e encargos'); for (const x of G) L.push([q(x.name), x.isin, x.code, d(x.sell), n(x.sellVal), d(x.buy), n(x.buyVal), n(x.fees)].join(';')); }
    L.push('', 'Quadro 8 A do anexo J (dividendos e juros)', 'Código;País da fonte;Rendimento bruto;Imposto pago no estrangeiro;Títulos'); for (const x of r.income) if (!x.pt) L.push([x.code, c(x.country), n(x.gross), n(x.tax), q(x.titles.join(', '))].join(';'));
    return '\ufeff' + L.map(x => Array.isArray(x) ? x.join(';') : x).join('\r\n') + '\r\n';
  };
  root.Irs = T;
  if (typeof module !== 'undefined') module.exports = T;
})(typeof window !== 'undefined' ? window : globalThis);
