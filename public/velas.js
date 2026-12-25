// Gráfico de preço, a parte sem página (browser + Node): velas de um minuto a um mês, médias e a árvore de camadas.
// O desenho e os botões estão em grafico.js. Tudo o que se vê no gráfico é uma camada: { id, k (tipo), n (nome), on, op
// (opacidade), ... }; os grupos (k 'g') e os painéis (k 'p') têm as camadas em c. A primeira da lista fica por cima.
(function (root) {
  const X = {};
  X.INTRA = { '1m': '1 minuto', '5m': '5 minutos', '15m': '15 minutos', '30m': '30 minutos', '1h': '1 hora', '4h': '4 horas' };
  X.TF = { ...X.INTRA, D: '1 dia', S: '1 semana', M: '1 mês' };

  // ---------- velas ----------
  // rows: [[data, abertura, máximo, mínimo, fecho, volume], ...] por dia. d0 e d1: primeiro e último dia de cada vela
  X.bars = function (rows, tf) {
    const key = d => { if (tf === 'M') return d.slice(0, 7); if (tf !== 'S') return d; const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - (x.getUTCDay() + 6) % 7); return x.toISOString().slice(0, 10); };
    const out = []; let k = null;
    for (const [d, open, high, low, close, volume] of rows || []) {
      const n = key(d), z = out[out.length - 1];
      if (n !== k) { k = n; out.push({ timestamp: Date.parse(d), d0: d, d1: d, open, high, low, close, volume: volume || 0 }); }
      else { z.high = Math.max(z.high, high); z.low = Math.min(z.low, low); z.close = close; z.volume += volume || 0; z.d1 = d; }
    }
    return out;
  };
  // rows: [[segundos, dia na bolsa, abertura, máximo, mínimo, fecho, volume, fase], ...] (ver intraday em market.js).
  // ext: com a pré-abertura (ph 1) e o pós-fecho (ph 2). As de 4 horas juntam-se das de 1 hora, sem misturar dias nem fases
  X.intra = function (rows, tf, ext) {
    const out = []; let k = null, t0 = 0;
    for (const [t, d, open, high, low, close, volume, ph] of rows || []) {
      if (ph && !ext) continue; const z = out[out.length - 1];
      if (tf === '4h') { if (k === d + ph && t - t0 < 14400) { z.high = Math.max(z.high, high); z.low = Math.min(z.low, low); z.close = close; z.volume += volume; continue; } t0 = k === d + ph ? t0 + Math.floor((t - t0) / 14400) * 14400 : t; k = d + ph; }
      out.push({ timestamp: t * 1000, d0: d, d1: d, ph, open, high, low, close, volume });
    }
    return out;
  };
  // primeira vela do dia da vela i
  X.dayOf = function (B, i) { while (i > 0 && B[i - 1].d0 === B[i].d0) i--; return i; };
  // vela de uma operação, de que só se sabe o dia: a primeira da sessão desse dia que passou pelo preço
  X.trade = function (B, date, price) {
    const z = X.at(B, date); if (z == null) return null; const a = X.dayOf(B, z); if (a === z || B[z].d0 !== date) return z; let first = null;
    for (let i = a; i <= z; i++) { if (B[i].ph) continue; if (first == null) first = i; if (price != null && B[i].low <= price && price <= B[i].high) return i; }
    return first ?? a;
  };
  // variação do preço de agora: fora da sessão, face ao último fecho dela; na sessão, face ao fecho do dia anterior (daily, por dia)
  X.change = function (B, daily) {
    const z = B[B.length - 1]; let base = null; if (!z) return 0;
    if (z.ph) { for (let i = B.length - 1; i >= 0; i--) if (!B[i].ph) { base = B[i].close; break; } } else for (let i = (daily || []).length - 1; i >= 0; i--) if (daily[i][0] < z.d0) { base = daily[i][4]; break; }
    return base ? z.close / base - 1 : 0;
  };
  // quartis e mediana de uma lista com falhas, ou null com menos de 20 valores
  X.stats = function (A) { const V = A.filter(v => v != null).sort((a, b) => a - b), q = p => { const i = (V.length - 1) * p, k = Math.floor(i); return V[k] + (V[Math.min(k + 1, V.length - 1)] - V[k]) * (i - k); }; return V.length < 20 ? null : { lo: q(0.25), med: q(0.5), hi: q(0.75) }; };
  // junta os fechos que se conhecem às velas: antes de haver velas e nos dias que elas ainda não têm
  X.merge = function (rows, prices) {
    rows = rows || []; const f = ([d, p]) => [d, p, p, p, p, 0]; if (!rows.length) return (prices || []).map(f);
    const a = rows[0][0], b = rows[rows.length - 1][0], P = prices || [], now = P.find(p => p[0] === b), out = [...P.filter(p => p[0] < a).map(f), ...rows, ...P.filter(p => p[0] > b).map(f)];
    // o preço do último dia pode ser mais recente do que a vela
    if (now) { const i = out.findIndex(r => r[0] === b), [d, o, h, l, , v] = out[i], c = now[1]; out[i] = [d, o, Math.max(h, c), Math.min(l, c), c, v]; }
    return out;
  };
  // posição da vela que contém o dia d (null se for antes da primeira)
  X.at = function (B, d) { if (!B.length || d < B[0].d0) return null; let a = 0, b = B.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (B[m].d0 <= d) a = m; else b = m - 1; } return a; };
  // fechos de outro ativo (rows: por dia, ou como em X.intra) em cada vela de B: o último que já se sabia no fim da vela, até 10 dias
  // antes. Nas velas curtas, ext: com os preços de fora da sessão
  X.align = function (B, rows, tf, ext) {
    const cur = X.INTRA[tf], span = cur ? parseInt(tf, 10) * (/h/.test(tf) ? 36e5 : 6e4) : 0, R = cur ? (rows || []).filter(r => ext || !r[7]).map(r => [r[0] * 1000, r[5]]) : (rows || []).map(r => [Date.parse(r[0]), r[4]]); let j = -1;
    return B.map(b => { const end = cur ? b.timestamp + span - 1 : Date.parse(b.d1); while (j + 1 < R.length && R[j + 1][0] <= end) j++; return j >= 0 && end - R[j][0] < 864e6 && R[j][1] > 0 ? R[j][1] : null; });
  };
  // comparação a partir da vela i: { j: primeira vela em que há os dois preços, k: por quanto se multiplica o outro para começar no mesmo sítio }
  X.base = function (B, V, i) { for (let j = Math.max(0, i); j < B.length; j++) if (V[j] > 0 && B[j].close > 0) return { j, k: B[j].close / V[j] }; return null; };
  X.sma = (A, n) => { let s = 0; return A.map((v, i) => { s += v; if (i >= n) s -= A[i - n]; return i >= n - 1 ? s / n : null; }); };
  // começa na média simples das primeiras n velas
  X.ema = (A, n) => { let e = null, s = 0; return A.map((v, i) => { if (i < n - 1) { s += v; return null; } e = e == null ? (s + v) / n : e + (v - e) * 2 / (n + 1); return e; }); };

  // ---------- indicadores técnicos ----------
  // Recebem as velas e devolvem listas do mesmo tamanho, com null onde ainda não há valor. As médias de Wilder (RSI, ATR, ADX)
  // começam na média simples dos primeiros n valores
  const cl = B => B.map(b => b.close), typ = b => (b.high + b.low + b.close) / 3;
  // a mesma conta sobre uma lista que começa com falhas
  const after = (A, f) => { const k = A.findIndex(v => v != null); return k < 0 ? A.slice() : [...A.slice(0, k), ...f(A.slice(k))]; };
  X.wilder = (A, n) => { let e = null, s = 0; return A.map((v, i) => { if (i < n - 1) { s += v; return null; } e = e == null ? (s + v) / n : (e * (n - 1) + v) / n; return e; }); };
  X.rsi = function (A, n) {
    const d = A.slice(1).map((v, i) => v - A[i]), u = X.wilder(d.map(v => Math.max(v, 0)), n), w = X.wilder(d.map(v => Math.max(-v, 0)), n);
    return A.length ? [null, ...u.map((v, i) => (v == null ? null : w[i] ? 100 - 100 / (1 + v / w[i]) : v ? 100 : 50))] : [];
  };
  X.macd = function (A, fast, slow, sig) { const f = X.ema(A, fast), s = X.ema(A, slow), m = A.map((_, i) => (f[i] == null || s[i] == null ? null : f[i] - s[i])), g = after(m, L => X.ema(L, sig)); return { m, s: g, h: m.map((v, i) => (g[i] == null ? null : v - g[i])) }; };
  // média com k desvios (da população, como no TradingView) para cada lado
  X.boll = function (A, n, k) { const mid = X.sma(A, n), sd = mid.map((m, i) => (m == null ? null : Math.sqrt(A.slice(i - n + 1, i + 1).reduce((s, v) => s + (v - m) ** 2, 0) / n))); return { mid, up: mid.map((m, i) => (m == null ? null : m + k * sd[i])), lo: mid.map((m, i) => (m == null ? null : m - k * sd[i])) }; };
  const ranges = B => B.map((b, i) => (i ? Math.max(b.high, B[i - 1].close) - Math.min(b.low, B[i - 1].close) : b.high - b.low));
  X.atr = (B, n) => X.wilder(ranges(B), n);
  X.adx = function (B, n) {
    if (!B.length) return { p: [], m: [], x: [] };
    const mv = s => B.slice(1).map((b, i) => { const u = b.high - B[i].high, d = B[i].low - b.low; return s > 0 ? (u > d && u > 0 ? u : 0) : d > u && d > 0 ? d : 0; }), t = X.wilder(ranges(B).slice(1), n), di = s => [null, ...X.wilder(mv(s), n).map((v, i) => (v == null ? null : t[i] ? 100 * v / t[i] : 0))], p = di(1), m = di(-1);
    return { p, m, x: after(p.map((v, i) => (v == null ? null : v + m[i] ? 100 * Math.abs(v - m[i]) / (v + m[i]) : 0)), L => X.wilder(L, n)) };
  };
  // onde fica o fecho entre o mínimo e o máximo das últimas n velas; k: suavização, d: média
  X.stoch = function (B, n, k, d) { const r = B.map((b, i) => { if (i < n - 1) return null; let h = -Infinity, l = Infinity; for (let j = i - n + 1; j <= i; j++) { h = Math.max(h, B[j].high); l = Math.min(l, B[j].low); } return h > l ? 100 * (b.close - l) / (h - l) : 50; }), K = after(r, L => X.sma(L, k)); return { k: K, d: after(K, L => X.sma(L, d)) }; };
  X.obv = B => { let s = 0; return B.some(b => b.volume) ? B.map((b, i) => (s += i ? Math.sign(b.close - B[i - 1].close) * b.volume : 0)) : B.map(() => null); };
  // preço médio ponderado pelo volume desde o início do dia, da semana, do mês ou do ano (anc: D, S, M ou A)
  X.vwap = function (B, anc) { const key = d => (anc === 'A' ? d.slice(0, 4) : anc === 'M' ? d.slice(0, 7) : anc === 'S' ? Math.floor((dn(d) + 3) / 7) : d); let k = null, v = 0, s = 0; return B.map(b => { const q = key(b.d0); if (q !== k) { k = q; v = s = 0; } v += b.volume || 0; s += typ(b) * (b.volume || 0); return v ? s / v : null; }); };
  // SAR parabólico: { v, up } por vela
  X.sar = function (B, step, max) {
    const out = B.map(() => null); if (B.length < 2) return out; let up = B[1].close >= B[0].close, ep = up ? Math.max(B[0].high, B[1].high) : Math.min(B[0].low, B[1].low), v = up ? Math.min(B[0].low, B[1].low) : Math.max(B[0].high, B[1].high), af = step; out[1] = { v, up };
    for (let i = 2; i < B.length; i++) { const a = B[i - 1], c = B[i - 2], b = B[i]; v += af * (ep - v); v = up ? Math.min(v, a.low, c.low) : Math.max(v, a.high, c.high);
      if (up ? b.low < v : b.high > v) { up = !up; v = ep; ep = up ? b.high : b.low; af = step; v = up ? Math.min(v, b.low, a.low) : Math.max(v, b.high, a.high); } else if (up ? b.high > ep : b.low < ep) { ep = up ? b.high : b.low; af = Math.min(max, af + step); }
      out[i] = { v, up }; }
    return out;
  };
  // a e b (a nuvem) são os valores da própria vela: desenham-se n2 - 1 velas à frente, e o fecho as mesmas para trás
  X.ichi = function (B, n1, n2, n3) { const mid = n => B.map((_, i) => { if (i < n - 1) return null; let h = -Infinity, l = Infinity; for (let j = i - n + 1; j <= i; j++) { h = Math.max(h, B[j].high); l = Math.min(l, B[j].low); } return (h + l) / 2; }), t = mid(n1), k = mid(n2); return { t, k, a: t.map((v, i) => (v == null || k[i] == null ? null : (v + k[i]) / 2)), b: mid(n3) }; };
  // Falhas de valor (FVG): a 1.ª e a 3.ª de três velas não se tocam. min: tamanho mínimo, em % do preço; by: o que as fecha, o fecho
  // da vela ('close') ou a sombra ('wick') a passar para o outro lado. { i: 3.ª vela, up, hi, lo, end: vela que a fechou ou null }
  X.fvg = function (B, min, by) {
    const out = [], open = [];
    B.forEach((b, i) => {
      for (let j = open.length - 1; j >= 0; j--) { const z = open[j], v = by === 'wick' ? (z.up ? b.low : b.high) : b.close; if (z.up ? v < z.lo : v > z.hi) { z.end = i; open.splice(j, 1); } }
      const a = B[i - 2]; if (!a) return; const up = b.low > a.high, z = up ? { i, up, hi: b.low, lo: a.high, end: null } : b.high < a.low ? { i, up, hi: a.low, lo: b.high, end: null } : null;
      if (z && (z.hi - z.lo) / b.close * 100 >= min) { out.push(z); open.push(z); }
    });
    return out;
  };

  // ---------- desenhos ----------
  // [nome, pontos]. Cada ponto é { d: dia na bolsa, t: instante (só nas velas de minutos e horas), v: preço }, para o desenho
  // ficar no mesmo sítio em qualquer tamanho de vela
  X.DRAW = { tr: ['Linha de tendência', 2], ray: ['Raio', 2], hl: ['Linha horizontal', 1], vl: ['Linha vertical', 1], ch: ['Canal paralelo', 3], fib: ['Fibonacci', 2], rect: ['Retângulo', 2], tx: ['Texto', 1], me: ['Medir preço', 2] };
  X.FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const dn = d => Math.floor(Date.parse(d + 'T00:00:00Z') / 864e5), ds = n => new Date(n * 864e5).toISOString().slice(0, 10);
  // dias úteis até ao dia n (1970-01-01 foi uma quinta); o fim de semana conta como a sexta-feira
  const work = n => { const k = n + 3, w = Math.floor(k / 7); return w * 5 + Math.min(k - w * 7, 4); }, unwork = k => { const w = Math.floor(k / 5); return w * 7 + (k - w * 5) - 3; };
  const step = tf => ({ m: 6e4, h: 36e5 }[tf.slice(-1)] * parseInt(tf, 10)), month = d => +d.slice(0, 4) * 12 + +d.slice(5, 7) - 1;
  // velas entre dois dias, para o que fica antes da primeira vela ou depois da última. O que se negoceia ao fim de semana conta-o
  const gap = (B, tf) => { if (tf === 'M') return month; if (tf === 'S') return d => Math.floor((dn(d) + 3) / 7); const all = B.slice(-400).some(b => (dn(b.d0) + 3) % 7 > 4); return all ? dn : d => work(dn(d)); };
  const perDay = (B, tf) => (X.INTRA[tf] ? B.length / new Set(B.map(b => b.d0)).size : 1);
  X.pos = function (B, tf, p) {
    const z = B.length - 1; if (z < 0) return 0; const g = gap(B, tf), a = B[0], b = B[z];
    if (X.INTRA[tf] && p.t) { if (p.t > b.timestamp) return z + (p.t - b.timestamp) / step(tf); if (p.t >= a.timestamp) { let l = 0, h = z; while (l < h) { const m = (l + h + 1) >> 1; if (B[m].timestamp <= p.t) l = m; else h = m - 1; } return l; } }
    if (p.d < a.d0) return (g(p.d) - g(a.d0)) * perDay(B, tf); if (p.d > b.d1) return z + (g(p.d) - g(b.d1)) * perDay(B, tf);
    const i = X.at(B, p.d); return X.INTRA[tf] ? X.dayOf(B, i) : i;
  };
  // tempo entre dois pontos, por extenso: com horas e minutos nas velas curtas, em dias nas outras
  X.span = function (p, q) {
    const one = (n, a, b) => `${n.toLocaleString('pt-PT')} ${n === 1 ? a : b}`; if (!p.t || !q.t) return one(Math.round(Math.abs(Date.parse(q.d) - Date.parse(p.d)) / 864e5), 'dia', 'dias');
    const m = Math.round(Math.abs(q.t - p.t) / 6e4), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), k = m % 60; return [d ? one(d, 'dia', 'dias') : '', h ? h + ' h' : '', (k && !d) || !m ? k + ' min' : ''].filter(Boolean).join(' ') || one(d, 'dia', 'dias');
  };
  // volume das velas de uma posição à outra, com as duas
  X.volume = (B, i, j) => { let s = 0; for (let k = Math.max(0, Math.round(Math.min(i, j))), z = Math.min(B.length - 1, Math.round(Math.max(i, j))); k <= z; k++) s += B[k].volume || 0; return s; };
  // o contrário: o ponto da posição i, que pode ficar fora das velas
  X.point = function (B, tf, i, v) {
    i = Math.round(i); const z = B.length - 1, t = X.INTRA[tf], from = i < 0 ? B[0] : B[z];
    if (i >= 0 && i <= z) return { d: B[i].d0, ...(t ? { t: B[i].timestamp } : {}), v };
    if (t && i > z) { const at = B[z].timestamp + (i - z) * step(tf); return { d: ds(Math.floor(at / 864e5)), t: at, v }; }
    const g = gap(B, tf), n = g(i < 0 ? from.d0 : from.d1) + (i < 0 ? i / perDay(B, tf) : i - z);
    return { d: tf === 'M' ? `${Math.floor(n / 12)}-${String(n - Math.floor(n / 12) * 12 + 1).padStart(2, '0')}-01` : tf === 'S' ? ds(n * 7 - 3) : ds(g === dn ? Math.floor(n) : unwork(Math.floor(n))), v };
  };
  // a linha como preço-alvo: o valor na última vela e quanto muda num ano, em %. null se não der um alvo
  X.lineTarget = function (B, tf, n) {
    const [p, q] = n.pts, z = B.length - 1; if (n.t === 'hl') return p.v > 0 ? { px: p.v, g: 0 } : null; const a = X.pos(B, tf, p), b = X.pos(B, tf, q); if (a === b) return null;
    const k = (q.v - p.v) / (b - a), px = p.v + k * (z - a), y = { D: 252, S: 52, M: 12 }[tf] || 252 * perDay(B, tf); return px > 0 ? { px, g: k * y / px * 100 } : null;
  };

  // ---------- camadas ----------
  X.MULT = { pe: 'P/E', pfcf: 'Preço / fluxo livre', ps: 'Preço / vendas' };
  const line = (color, w, dash) => ({ color, w: w || 1.5, dash: dash || 'solid' });
  let uid = 0; X.id = () => 'c' + Date.now().toString(36) + (++uid).toString(36);
  const N = (k, n, x) => ({ id: X.id(), k, n, on: true, op: 1, ...x });
  X.group = (n, c, x) => N('g', n, { open: false, c, ...x });
  X.pane = (n, fam, c) => N('p', n, { open: true, fam, c });
  X.MK = {
    candle: t => N('candle', 'Velas', { t: t || 'candle', up: 'good', down: 'bad' }),
    line: fill => N('line', fill ? 'Área' : 'Linha', { fill: !!fill, ...line('s1', 2) }),
    ma: (per, color, t) => N('ma', (t === 'ema' ? 'Exponencial ' : 'Média ') + per, { t: t || 'sma', per, ...line(color) }),
    vol: () => N('vol', 'Volume', { up: 'good', down: 'bad', op: 0.6 }),
    volma: () => N('volma', 'Média do volume', { per: 20, ...line('amber') }),
    ops: side => N('ops', side === 'buy' ? 'Compras' : 'Vendas', { side, color: side === 'buy' ? 'cv' : 's2', size: 7 }),
    avg: side => N('avg', side === 'buy' ? 'Preço médio de compra' : 'Preço médio de venda', { side, ...line(side === 'buy' ? 'cv' : 's2', 1.5, 'dotted') }),
    tgt: side => N('tgt', side === 'buy' ? 'Alvos de compra' : 'Alvos de venda', { side, ...line(side === 'buy' ? 'cv' : 's2', 1.5, 'dashed') }),
    added: () => N('added', 'Dia em que o começaste a seguir', line('t2', 1, 'dotted')),
    last: () => N('last', 'Preço atual', { up: 'good', down: 'bad', w: 1, dash: 'dotted' }),
    hilo: () => N('hilo', 'Máximo e mínimo', line('t2', 1, 'dotted')),
    grid: dir => N('grid', dir === 'h' ? 'Linhas horizontais' : 'Linhas verticais', { dir, ...line('line', 1) }),
    cross: () => N('cross', 'Mira', { color: 't2' }),
    ax: ax => N('ax', ax === 'y' ? 'Eixo do preço' : 'Eixo do tempo', { ax, color: 't2' }),
    ev: e => N('ev', { res: 'Resultados', div: 'Dividendos', spl: 'Desdobramentos', ins: 'Insiders' }[e], { e, color: { res: 's1', div: 'teal', spl: 'amber', ins: 't2' }[e] }),
    // múltiplo do preço (m, as chaves de Fund.PER); med: linha da mediana do histórico
    mult: (m, color) => N('mult', X.MULT[m], { m, med: true, ...line(color || 's1', 2) }),
    // preço a um múltiplo baixo e a um alto; auto: os do histórico do ativo; gr: crescimento por ano na projeção
    corr: m => N('corr', 'Corredor de ' + X.MULT[m], { m, auto: true, lo: 20, hi: 30, gr: 10, fill: true, up: 's2', down: 'cv', w: 1.5, dash: 'solid' }),
    bb: () => N('bb', 'Bollinger 20, 2', { per: 20, dev: 2, fill: true, ...line('teal', 1.5) }),
    vwap: () => N('vwap', 'VWAP', { anc: 'auto', ...line('pink', 1.5) }),
    sar: () => N('sar', 'SAR parabólico', { stp: 0.02, top: 0.2, up: 'good', down: 'bad', size: 3 }),
    ichi: () => N('ichi', 'Ichimoku 9, 26, 52', { fast: 9, per: 26, slow: 52, color: 's1', color2: 'bad', color3: 't2', up: 'good', down: 'bad', fill: true, w: 1.5, dash: 'solid' }),
    // min: % do preço; max: quantas se mostram; old: também as que já fecharam; mid: linhas a 50% e 61,8%
    fvg: () => N('fvg', 'FVG com Fibonacci', { min: 0.2, by: 'close', max: 10, old: false, mid: true, up: 'good', down: 'bad' }),
    rsi: per => N('rsi', 'RSI ' + (per || 14), { per: per || 14, lo: 30, hi: 70, ...line('cv', 1.5) }),
    macd: () => N('macd', 'MACD 12, 26, 9', { fast: 12, slow: 26, sig: 9, color: 's1', color2: 's2', up: 'good', down: 'bad', w: 1.5, dash: 'solid' }),
    sto: () => N('sto', 'Estocástico 14, 3, 3', { per: 14, sig: 3, dper: 3, lo: 20, hi: 80, color2: 's2', ...line('s1', 1.5) }),
    atr: () => N('atr', 'ATR 14', { per: 14, ...line('amber', 1.5) }),
    adx: () => N('adx', 'ADX 14', { per: 14, up: 'good', down: 'bad', ...line('s1', 2) }),
    obv: () => N('obv', 'OBV', line('teal', 1.5)),
    // outro ativo. sc 'pct': começa no preço da primeira vela à vista, e a distância é a diferença em percentagem; 'own': na escala dele
    cmp: (sym, color, n) => N('cmp', n || sym, { sym, sc: 'pct', ...line(color || 's2', 1.5) }),
    // fórmula em cada vela (Graf.onBars); f: como se mostra (Graf.FORMATS). sc só conta no painel do preço: 'axis' na escala dele, 'own' à parte
    fx: (src, f, color) => N('fx', src.slice(0, 60), { src, f: f || 'n', sc: 'axis', ...line(color || 's1', 1.5) }),
    sess: () => N('sess', 'Pré-abertura e pós-fecho', { color: 't2', op: 0.1 }),
    // desenho feito à mão; t: chave de X.DRAW; ext: para onde a linha continua; at: dia em que foi feito, por causa dos desdobramentos
    des: (t, pts, at) => N('des', X.DRAW[t][0], { t, pts, at: at || '', ...line({ rect: 'teal', me: 't2', tx: 't1', fib: 'amber' }[t] || 's1', { fib: 1, me: 1, rect: 1 }[t] || 2), ...(['tr', 'ray', 'ch', 'fib'].includes(t) ? { ext: { ray: 'r', fib: 'r' }[t] || 'no' } : {}), ...(['ch', 'rect', 'fib'].includes(t) ? { fill: t !== 'fib' } : {}), ...(t === 'tx' ? { txt: 'Texto', size: 14 } : {}) }),
    bg: (color, color2) => N('bg', 'Fundo', { color: color || 'surface', grad: !!color2, color2: color2 || color || 'surface' }),
  };
  // os que têm um painel só deles, e o nome que cada um leva enquanto não se lhe der outro
  X.OSC = { rsi: 'RSI', macd: 'MACD', sto: 'Estocástico', atr: 'ATR', adx: 'ADX', obv: 'OBV' };
  X.auto = n => { if (n.k === 'fx') return n.src.slice(0, 60); const pt = v => String(v).replace('.', ','), L = { ma: ['per'], bb: ['per', 'dev'], ichi: ['fast', 'per', 'slow'], rsi: ['per'], macd: ['fast', 'slow', 'sig'], sto: ['per', 'sig', 'dper'], atr: ['per'], adx: ['per'] }[n.k]; return L ? `${n.k === 'ma' ? (n.t === 'ema' ? 'Exponencial' : 'Média') : { bb: 'Bollinger', ichi: 'Ichimoku' }[n.k] || X.OSC[n.k]} ${L.map(k => pt(n[k])).join(', ')}` : null; };
  X.OPS = 'As minhas operações'; X.EV = 'Acontecimentos'; X.DES = 'Desenhos'; X.TGT = 'Preços-alvo'; X.BG = 'Fundo e grelha';
  const M = X.MK, back = (c, c2, grid) => { const G = d => ({ ...M.grid(d), ...(grid ? { color: grid } : {}) }); return X.group(X.BG, [G('v'), G('h'), M.cross(), M.ax('y'), M.ax('x'), M.sess(), M.bg(c, c2)]); };
  const ops = () => X.group(X.OPS, [M.ops('buy'), M.ops('sell'), M.avg('buy'), M.avg('sell'), M.added()]), tgt = () => X.group(X.TGT, [M.tgt('sell'), M.tgt('buy')]), evs = () => X.group(X.EV, [M.ev('res'), M.ev('div'), M.ev('spl')]), val = L => X.pane('Avaliação', 'val', L), vol = () => X.pane('Volume', 'vol', [M.volma(), M.vol()]);
  // cada fórmula com painel próprio tem o seu, porque não há uma escala que sirva a todas
  X.fxPane = n => X.pane(n.n, 'fx', [n]);
  X.osc = k => X.pane(X.OSC[k], k, [M[k]()]);
  X.TPL = {
    Completo: () => [X.pane('Preço', 'price', [ops(), evs(), tgt(), M.last(), M.candle(), back()]), vol()],
    Simples: () => [X.pane('Preço', 'price', [ops(), tgt(), M.last(), M.line(true), back()])],
    Médias: () => [X.pane('Preço', 'price', [ops(), tgt(), M.ma(50, 'amber'), M.ma(200, 'pink'), M.last(), M.hilo(), M.candle(), back()]), vol()],
    Empresa: () => [X.pane('Preço', 'price', [ops(), evs(), tgt(), M.last(), M.candle(), M.corr('pe'), back()]), val([M.mult('pe')]), vol()],
    Técnico: () => [X.pane('Preço', 'price', [ops(), evs(), tgt(), M.ma(50, 'amber'), M.ma(200, 'pink'), M.bb(), M.last(), M.candle(), back()]), vol(), X.osc('rsi'), X.osc('macd')],
    'Múltiplos e FVG': () => [X.pane('Preço', 'price', [ops(), evs(), tgt(), M.last(), M.hilo(), M.candle(), M.corr('pe'), M.fvg(), back()]), X.pane('Volume', 'vol', [M.mult('pe', 's1'), M.volma(), M.vol()])],
    Noite: () => [X.pane('Preço', 'price', [ops(), evs(), tgt(), M.last(), M.hilo(), M.candle(), back('#0b0f3a', '#2a0a2e', '#2a2350')]), vol()],
  };
  X.VIEW = { mag: false, more: false, log: false, pct: false, all: false, ext: true, exch: false, ohlc: true, chg: true, tags: true };
  X.FAV = ['Média simples', 'Média exponencial', 'Volume', 'P/E', 'Corredor de múltiplos', 'Compras', 'Preço médio de compra'];

  // percorre a árvore; f devolve false para parar
  X.walk = function (L, f, par) { for (const n of L) { if (f(n, par || null, L) === false) return false; if (n.c && X.walk(n.c, f, n) === false) return false; } return true; };
  X.first = function (T, q) { let r = null; X.walk(T, (n, par, L) => { if (q(n)) { r = { n, par, L, i: L.indexOf(n) }; return false; } }); return r; };
  X.find = (T, id) => X.first(T, n => n.id === id);
  // família de uma camada, que diz a escala dela. Um painel (faixa) tem no eixo a escala da família dele ('px': a do preço, sem as velas);
  // as camadas de outras famílias desenham-se lá dentro à parte, cada uma com a sua escala
  X.fam = k => (k === 'vol' || k === 'volma' ? 'vol' : k === 'mult' ? 'val' : X.OSC[k] || k === 'fx' || k === 'cmp' ? k : 'price');
  // os indicadores que podem mudar de painel; o resto só faz sentido por cima das velas
  X.MOVE = new Set(['ma', 'vol', 'volma', 'mult', 'corr', 'bb', 'vwap', 'sar', 'ichi', 'fx', 'cmp', ...Object.keys(X.OSC)]);
  X.fits = (k, fam) => (k === 'des' || fam === 'des' ? k === fam : fam === 'price' || X.MOVE.has(k));
  const paneFam = k => { const f = X.fam(k); return f === 'price' ? 'px' : f; };
  // o eixo de um painel é sempre de alguma das camadas que lá estão
  X.refam = function (T) {
    for (const p of T) { if (p.fam === 'price') continue; const L = []; X.walk(p.c, n => { if (!n.c) L.push(n); }); if (!L.length) continue;
      if (!L.some(n => paneFam(n.k) === p.fam)) { p.fam = paneFam(L[0].k); p.n = L[0].n; }
      const A = L.filter(n => paneFam(n.k) === p.fam); if (A.every(n => n.sc === 'own')) A[0].sc = 'axis'; } return T;
  };
  // muda uma camada para o painel com o id to, ou para um novo ('new') por baixo daquele onde estava
  X.move = function (T, id, to) {
    const f = X.find(T, id), P = X.paneOf(T, id), Z = to === 'new' ? null : T.find(p => p.id === to); if (!f || !X.MOVE.has(f.n.k) || Z === P || (to !== 'new' && !Z)) return false;
    const n = f.n, sc = v => { if ('sc' in n) n.sc = v; }; f.L.splice(f.i, 1);
    if (!Z) { sc('axis'); T.splice(T.indexOf(P) + 1, 0, X.pane(n.n, paneFam(n.k), [n])); }
    else if (Z.fam === 'price') { sc(n.k === 'cmp' ? 'pct' : n.f === 'd' ? 'axis' : 'own'); X.put(T, n); }
    else { sc(Z.fam === n.k ? 'own' : 'axis'); Z.on = true; Z.c.unshift(n); }
    X.prune(T); return true;
  };
  // uma camada, ou um grupo com tudo o que tem dentro, cabe num painel (ou no grupo dos desenhos, 'des')?
  X.can = (n, fam) => (n.des ? fam === 'price' : n.c ? n.c.every(c => X.can(c, fam)) : X.fits(n.k, fam));
  X.paneOf = (T, id) => T.find(p => p.id === id || !!X.find(p.c, id));
  // onde vive o que está dentro da camada id: o painel, ou 'des' dentro do grupo dos desenhos
  X.inside = function (T, id) { for (let f = X.find(T, id); f; f = f.par && X.find(T, f.par.id)) { if (f.n.des) return 'des'; if (f.n.k === 'p') return f.n.fam; } return ''; };
  X.locked = function (T, id) { for (let f = X.find(T, id); f; f = f.par && X.find(T, f.par.id)) if (f.n.lock) return true; return false; };
  X.fresh = n => { const c = JSON.parse(JSON.stringify(n)); X.walk([c], q => { q.id = X.id(); }); return c; };
  // põe uma camada no grupo certo do painel do preço, e cria o grupo se fizer falta
  X.put = function (T, n, G) {
    const L = T.find(p => p.fam === 'price').c, order = [X.OPS, X.EV, X.TGT];
    if (!G) { const i = L.findIndex(q => !order.includes(q.n)); L.splice(i < 0 ? L.length : i, 0, n); return; }
    let q = L.find(c => c.c && c.n === G);
    if (!q) { q = X.group(G, []); if (G === X.BG) L.push(q); else { const o = order.indexOf(G), i = L.findIndex(c => { const z = order.indexOf(c.n); return z < 0 || z > o; }); L.splice(i < 0 ? 0 : i, 0, q); } }
    q.c.unshift(n);
  };
  // O grupo dos desenhos existe sempre, mesmo vazio: a árvore é a mesma em todos os ativos, e o que tem dentro é de cada um
  X.des = T => X.first(T, n => n.des).n;
  X.withDes = function (T, g) { const f = X.first(T, n => n.des); if (f) f.L.splice(f.i, 1, ...(g ? [g] : [f.n])); else T.find(p => p.fam === 'price').c.unshift(g || X.group(X.DES, [], { des: true })); return T; };
  // cópia da árvore sem os desenhos
  X.bare = function (T, keep) { const c = JSON.parse(JSON.stringify(T)), f = X.first(c, n => n.des); if (f) { if (keep) f.n.c = []; else f.L.splice(f.i, 1); } return c; };
  // tira os grupos e os painéis que ficaram vazios (os grupos feitos à mão ficam)
  X.prune = function (T) { const rec = L => { for (let i = L.length - 1; i >= 0; i--) { const n = L[i]; if (!n.c) continue; rec(n.c); if (!n.c.length && !n.user && !n.des && n.fam !== 'price') L.splice(i, 1); } }; rec(T); return X.refam(T); };

  // ---------- o que está guardado ----------
  // só passa o que se conhece, com valores dentro dos limites (as definições também se mudam pelo MCP e por cópias)
  const COLORS = ['good', 'bad', 's1', 's2', 's3', 'cv', 't1', 't2', 'line', 'surface', 'amber', 'pink', 'teal'], num = (a, b) => v => (typeof v === 'number' && v >= a && v <= b ? v : undefined), one = L => v => (L.includes(v) ? v : undefined), bool = v => (typeof v === 'boolean' ? v : undefined);
  const color = v => (typeof v === 'string' && (COLORS.includes(v) || /^#[0-9a-f]{6}$/i.test(v)) ? v : undefined), side = one(['buy', 'sell']);
  const RULE = { sym: v => (typeof v === 'string' && /^[A-Za-z0-9.\-=^&]{1,25}$/.test(v) ? v : undefined), sc: one(['pct', 'own', 'axis']), src: v => (typeof v === 'string' && v.trim() && v.length <= 500 ? v : undefined), f: one(['p', 'x', 'm', 'd', 'n']), op: num(0, 1), color, color2: color, color3: color, up: color, down: color, w: num(0.5, 6), dash: one(['solid', 'dashed', 'dotted']), per: num(2, 400), size: num(3, 40), side, fill: bool, grad: bool, dir: one(['h', 'v']), ax: one(['x', 'y']), e: one(['res', 'div', 'spl', 'ins']), m: one(['pe', 'pfcf', 'ps']), lo: num(0.1, 1000), hi: num(0.1, 1000), gr: num(-50, 100), med: bool, auto: bool, fast: num(1, 400), slow: num(2, 400), sig: num(1, 100), dper: num(1, 100), dev: num(0.1, 10), anc: one(['auto', 'D', 'S', 'M', 'A']), stp: num(0.001, 0.2), top: num(0.01, 1), min: num(0, 20), max: num(1, 60), by: one(['close', 'wick']), old: bool, mid: bool, ext: one(['no', 'r', 'l', 'both']), txt: v => (typeof v === 'string' ? v.slice(0, 300) : undefined), at: v => (/^\d{4}-\d\d-\d\d$/.test(v) ? v : undefined) };
  const point = p => (p && isDay(p.d) && Number.isFinite(p.v) && Math.abs(p.v) < 1e12 ? { d: p.d, ...(Number.isFinite(p.t) && p.t > 0 && p.t < 1e13 ? { t: p.t } : {}), v: p.v } : null), isDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d));
  X.INT = new Set(['per', 'fast', 'slow', 'sig', 'dper', 'max']);
  const TYPE = { candle: ['candle', 'hollow', 'ohlc'], ma: ['sma', 'ema'] }, NEED = { ops: 'side', avg: 'side', tgt: 'side', grid: 'dir', ax: 'ax', ev: 'e', mult: 'm', corr: 'm', cmp: 'sym', fx: 'src' };
  const name = (v, d) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : d);
  // limpa uma camada de cada vez, com um limite de camadas e sem repetir ids
  const cleaner = () => {
    let left = 200, des = false; const ids = new Set(), node = (n, deep, fam) => {
      if (!n || typeof n !== 'object' || left-- <= 0 || deep > 8) return null;
      const base = { id: typeof n.id === 'string' && /^\w{1,40}$/.test(n.id) && !ids.has(n.id) ? n.id : X.id(), k: n.k, on: n.on !== false, ...(n.lock === true ? { lock: true } : {}), ...(Array.isArray(n.tf) ? { tf: n.tf.filter(t => X.TF[t]) } : {}) }; ids.add(base.id);
      const d = n.k === 'g' && n.des === true; if (d) { if (des || fam !== 'price') return null; des = true; }
      if (n.k === 'g') return Array.isArray(n.c) ? { ...base, ...(d ? { des: true } : {}), n: name(n.n, 'Grupo'), op: RULE.op(n.op) ?? 1, open: !!n.open, ...(n.user ? { user: true } : {}), c: n.c.map(c => node(c, deep + 1, d ? 'des' : fam)).filter(Boolean) } : null;
      if (!Object.prototype.hasOwnProperty.call(X.MK, n.k) || !X.fits(n.k, fam)) return null;
      if (NEED[n.k] && RULE[NEED[n.k]](n[NEED[n.k]]) === undefined) return null;
      const pts = n.k === 'des' && Object.prototype.hasOwnProperty.call(X.DRAW, n.t) && Array.isArray(n.pts) ? n.pts.map(point) : null; if (n.k === 'des' && (!pts || pts.length !== X.DRAW[n.t][1] || pts.includes(null))) return null;
      const def = pts ? M.des(n.t, pts) : n.k === 'ma' ? M.ma(50, 's1') : NEED[n.k] ? M[n.k](n[NEED[n.k]]) : M[n.k](), out = { ...def, ...base, n: name(n.n, def.n) };
      for (const k of Object.keys(def)) if (RULE[k]) { const v = RULE[k](n[k]); if (v !== undefined) out[k] = X.INT.has(k) ? Math.round(v) : v; }
      if (TYPE[n.k] && TYPE[n.k].includes(n.t)) out.t = n.t; return out;
    };
    return node;
  };
  X.cleanTree = function (T) {
    if (!Array.isArray(T)) return null; const node = cleaner(), out = [], fams = new Set();
    for (const p of T) { if (!p || p.k !== 'p' || !(['price', 'px', 'vol', 'val', 'fx', 'cmp'].includes(p.fam) || (typeof p.fam === 'string' && Object.prototype.hasOwnProperty.call(X.OSC, p.fam))) || out.length > 20 || (p.fam === 'price' && fams.has('price')) || !Array.isArray(p.c)) continue; fams.add(p.fam);
      out.push({ ...X.pane(name(p.n, 'Painel'), p.fam, []), ...(typeof p.id === 'string' && /^\w{1,40}$/.test(p.id) ? { id: p.id } : {}), on: p.on !== false, op: RULE.op(p.op) ?? 1, open: p.open !== false, ...(p.lock === true ? { lock: true } : {}), c: p.c.map(c => node(c, 1, p.fam)).filter(Boolean) }); }
    const P = out.find(p => p.fam === 'price'); if (!P) return null;
    if (!X.first([P], n => n.k === 'candle' || n.k === 'line')) P.c.push(M.candle());
    return X.refam([P, ...out.filter(p => p !== P && p.c.length)]);
  };
  X.clean = function (o) {
    o = o && typeof o === 'object' ? o : {}; const view = { ...X.VIEW }, mine = {};
    for (const k of Object.keys(view)) if (typeof (o.view || {})[k] === 'boolean') view[k] = o.view[k];
    for (const [k, t] of Object.entries(o.mine && typeof o.mine === 'object' ? o.mine : {}).slice(0, 30)) { const c = X.cleanTree(t), n = name(k); if (c && n) mine[n] = X.bare(c); }
    const tree = X.withDes(X.cleanTree(o.tree) || X.TPL.Completo()), draw = {}, old = o.view && !('ext' in o.view);
    // os desenhos de cada ativo ficam à parte, e não dentro da árvore, que é a mesma em todos
    X.des(tree).c = [];
    for (const [k, L] of Object.entries(o.draw && typeof o.draw === 'object' ? o.draw : {}).slice(0, 500)) { if (!Array.isArray(L) || !/^[^\s]{1,40}$/.test(k) || k === '__proto__') continue; const node = cleaner(), c = L.map(n => node(n, 2, 'des')).filter(Boolean); if (c.length) draw[k] = c; }
    // gráficos guardados antes de haver pré-abertura e pós-fecho: a camada entra por cima do fundo
    if (old) for (const t of [tree, ...Object.values(mine)]) { const b = X.first(t, n => n.k === 'bg'); if (b && !X.first(t, n => n.k === 'sess')) b.L.splice(b.i, 0, M.sess()); }
    // e antes de haver acontecimentos (v 3)
    if (o.tree && !(o.v >= 3) && !X.first(tree, n => n.k === 'ev')) for (const e of ['spl', 'div', 'res']) X.put(tree, M.ev(e), X.EV);
    if (view.pct) view.log = false;
    return { v: 3, tree, view, fav: Array.isArray(o.fav) ? o.fav.filter(f => typeof f === 'string').slice(0, 50) : X.FAV.slice(), mine, draw };
  };

  root.Velas = X;
  if (typeof module !== 'undefined' && module.exports) module.exports = X;
})(typeof window !== 'undefined' ? window : globalThis);
