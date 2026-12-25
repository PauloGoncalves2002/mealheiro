// Gráfico de preço de um ativo (só no browser). O KLineChart trata do zoom, dos eixos, dos painéis e da mira; as velas, as
// linhas e a grelha são pintadas aqui, camada a camada, pela ordem da árvore (a biblioteca tem uma ordem fixa).
// Há um só gráfico na página. A app volta a desenhar-se inteira muitas vezes, por isso o elemento guarda-se e é reposto.
(function () {
  'use strict';
  const X = window.Velas, Graf = window.Graf, $ = q => root.querySelector('[data-p="' + q + '"]'), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
  const IC = {
    eye: '<path d="M2 12s3.500-6.500 10-6.500S22 12 22 12s-3.500 6.500-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="2.800"/>', no: '<path d="M4 4l16 16M9.500 5.900A10 10 0 0 1 12 5.500C18.500 5.500 22 12 22 12a17 17 0 0 1-3 3.700M6 7.800A17 17 0 0 0 2 12s3.500 6.500 10 6.500a10 10 0 0 0 4-.9"/>',
    del: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>', fx: '<path d="M3 17l5-6 4 4 8-10M4 21h16"/>', alvo: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="4.500"/><path d="M12 12h.01"/>',
    undo: '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6"/>', redo: '<path d="M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6"/>',
    tpl: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100"/>', lay: '<path d="M12 4l9 5-9 5-9-5zM3 14l9 5 9-5"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', star: '<path d="M12 4l2.500 5.200 5.500.8-4 4 1 5.600-5-2.700-5 2.700 1-5.600-4-4 5.500-.8z"/>',
    open: '<path d="M6 9l6 6 6-6"/>', shut: '<path d="M9 6l6 6-6 6"/>', up: '<path d="M6 15l6-6 6 6"/>', grip: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    grp: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', dup: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
    candle: '<path d="M8 3v4M8 16v5M16 4v5M16 16v4"/><rect x="5.500" y="7" width="5" height="9"/><rect x="13.500" y="9" width="5" height="7" fill="currentColor"/>', hollow: '<path d="M8 3v4M8 16v5M16 4v5M16 16v4"/><rect x="5.500" y="7" width="5" height="9"/><rect x="13.500" y="9" width="5" height="7"/>',
    ohlc: '<path d="M8 4v15M5 8h3M8 16h3M16 5v15M13 17h3M16 9h3"/>', line: '<path d="M3 17l5-6 4 4 8-10"/>', area: '<path d="M3 17l5-6 4 4 8-10v15H3z"/>',
    cross: '<path d="M12 3v18M3 12h18"/>', tr: '<path d="M6.500 17.500l11-11"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/>', ray: '<path d="M6.500 17.500L21 3"/><circle cx="5" cy="19" r="2"/><circle cx="12.500" cy="11.500" r="1.500"/>', hl: '<path d="M3 12h6M15 12h6"/><circle cx="12" cy="12" r="2.500"/>', vl: '<path d="M12 3v6M12 15v6"/><circle cx="12" cy="12" r="2.500"/>',
    ch: '<path d="M3 15L17 4M7 20L21 9"/>', fib: '<path d="M3 5h18M3 10h18M3 14h18M3 19h18"/>', rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>', tx: '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>', me: '<path d="M3 16L16 3l5 5L8 21z"/><path d="M7 12l2 2M10 9l2 2M13 6l2 2"/>',
    move: '<path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4"/>', plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>', mag: '<path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4"/>', pen: '<path d="M4 20l1-4L15 6l3 3L8 19z"/><path d="M14 20h6"/>',
  }, svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
  const LOCAL = 'mealheiro_grafico', FT = 'Inter,system-ui,sans-serif', NONE = 'rgba(0,0,0,0)', DASH = { solid: [], dashed: [6, 4], dotted: [1.5, 4] }, MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const RANGES = { '1D': 1, '5D': 5, '1M': 31, '3M': 92, '6M': 183, YTD: 0, '1A': 366, '5A': 1827, Tudo: 1e5 }, narrow = () => root.clientWidth < 700;

  let root, dlg, chart, K, H = null;            // H: o que a app dá em cada desenho (ver show)
  let St = null, saved = '', timer = 0;         // camadas, vista, favoritos e modelos; o que está guardado na conta
  let C = [], memo = new Map(), sel = null, hist = [], fut = [], hover = null, side = false, rev = 0, view = { tf: 'D', rg: '1A' }, legOpen = null, sig = '', push = null, want = null;
  let axes = null, tool = null, draft = null, own = '', railOn = false, quick = null;   // desenhos: escalas do preço, ferramenta, desenho a meio e ativo dos que estão na árvore; quick: a medição de Shift + clique, { a, b, done }
  const live = new Map();
  try { const v = JSON.parse(localStorage.getItem(LOCAL) || '{}'); if (X.TF[v.tf]) view.tf = v.tf; if (v.rg === '' || v.rg in RANGES) view.rg = v.rg; if (X.INTRA[view.tf]) { want = { ...view }; view = { tf: 'D', rg: '1A' }; } if (typeof v.leg === 'boolean') legOpen = v.leg; } catch (_) {}
  const keepLocal = () => { try { localStorage.setItem(LOCAL, JSON.stringify({ ...(want || view), leg: legOpen })); } catch (_) {} };

  // ---------- velas de minutos e horas ----------
  // Pedem-se quando se escolhem. raw: o que o servidor deu para o ativo H.sym, por tamanho
  const raw = new Map(), intra = tf => !!X.INTRA[tf || view.tf], rawOf = tf => (tf === '4h' ? '1h' : tf), ohlc = () => H.candles || intra(), PH = ['', 'pré-abertura', 'pós-fecho'];
  const outside = () => intra() && (raw.get(rawOf(view.tf)) || { rows: [] }).rows.some(r => r[7]);
  const get = async tf => { const iv = rawOf(tf), sym = H.sym, v = await H.intraday(iv); if (sym !== H.sym) return null; if (!v.rows.length) throw new Error('o Yahoo não as tem para este ativo'); raw.set(iv, v); return v; };
  // com o gráfico à vista, as velas novas entram de minuto a minuto, sem mexer no zoom
  setInterval(async () => {
    if (!H || !intra() || document.hidden || !root.isConnected || !push || !C.length) return; const tf = view.tf, sym = H.sym;
    try { if (!await get(tf)) return; } catch (_) { return; } if (tf !== view.tf || sym !== H.sym || !push) return;
    const last = C[C.length - 1].timestamp, L = X.intra(raw.get(rawOf(tf)).rows, tf, St.view.ext).filter(b => b.timestamp >= last); if (!L.length) return;
    C = [...C.filter(b => b.timestamp < last), ...L]; memo = new Map(); for (const b of L) push(feed(b)); draw();
  }, 60e3);
  const feed = ({ d0, d1, ph, ...b }) => b, zone = () => (St.view.exch && (raw.get(rawOf(view.tf)) || {}).tz) || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const Z = new Map(), parts = t => { const z = zone(); if (!Z.has(z)) Z.set(z, new Intl.DateTimeFormat('en-GB', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })); const p = {}; for (const x of Z.get(z).formatToParts(t)) p[x.type] = x.value; return p; };

  // ---------- números e cores ----------
  const num = (v, d) => v.toLocaleString('pt-PT', { minimumFractionDigits: d, maximumFractionDigits: d }), dec = () => { const p = C.length ? C[C.length - 1].close : 1; return p < 0.01 ? 8 : p < 1 ? 4 : 2; };
  const price = v => (v == null ? '–' : num(v, dec())), big = v => (v == null ? '–' : v >= 1e9 ? num(v / 1e9, 2) + ' mil M' : v >= 1e6 ? num(v / 1e6, 2) + ' M' : v >= 1e4 ? num(v / 1e3, 1) + ' mil' : num(v, 0));
  const pct = v => (v == null || !isFinite(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v) * 100, 2) + '%');
  // cor do tema (nome da variável) ou #hex → #hex, pintando um ponto: o browser pode devolver color-mix noutro formato
  let CC = {}; const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const hex = c => { if (!c) return '#888888'; if (c[0] === '#') return c; if (CC[c]) return CC[c];
    const e = document.createElement('i'); e.style.color = `var(--${c})`; root.append(e); const v = getComputedStyle(e).color; e.remove();
    probe.clearRect(0, 0, 1, 1); probe.fillStyle = v; probe.fillRect(0, 0, 1, 1); return (CC[c] = '#' + [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join('')); };
  const dark = h => [1, 3, 5].reduce((s, i, j) => s + parseInt(h.slice(i, i + 2), 16) * [0.3, 0.59, 0.11][j], 0) < 115;

  // ---------- camadas ----------
  const T = () => St.tree, first = q => X.first(T(), q), find = id => X.find(T(), id), locked = id => X.locked(T(), id), main = () => T().find(p => p.fam === 'price');
  const vis = n => n.on && (!n.tf || n.tf.includes(view.tf)), isPrice = n => n.k === 'candle' || n.k === 'line';
  const hasVol = () => C.some(b => b.volume), drawn = P => P.fam === 'price' || (vis(P) && flat(P).some(({ n }) => (X.fam(n.k) === 'vol' ? hasVol() : extent(n).some(V => V.some(v => v != null)))));
  // a escala de uma camada num painel: a do eixo (axisOf) ou, com outra chave, uma à parte. As médias e as bandas partilham a mesma
  const axisOf = P => (P.fam === 'px' ? 'price' : P.fam), scaleOf = (n, P) => { const f = X.fam(n.k), ax = axisOf(P); return n.sc === 'own' ? n.id : f === ax || (P.fam === 'price' && (n.k === 'cmp' || n.k === 'fx')) ? ax : ['val', 'fx', 'cmp'].includes(f) ? n.id : f; };
  // listas de valores que têm de caber na escala de uma camada
  const extent = n => (n.k === 'avg' ? [C.map(() => avgOf(n))] : n.k === 'tgt' ? targets(n.side).map(t => t.v) : n.k === 'corr' ? [bandOf(n, 0), bandOf(n, 1)] : n.k === 'sar' ? [tech(n).map(v => v && v.v)] : n.k === 'cmp' && same(n.sym) ? [] : LINED.has(n.k) ? [...lines(n).map(l => l[0]), ...(n.k === 'macd' ? [tech(n).h, C.map(() => 0)] : 'lo' in n ? [C.map(() => n.lo), C.map(() => n.hi)] : [])] : [series(n)]).filter(Boolean);
  const flat = P => { const out = [], rec = (L, op) => { for (const n of L) if (vis(n)) { if (n.c) rec(n.c, op * n.op); else out.push({ n, op: op * n.op }); } }; if (P && vis(P)) rec(P.c, P.op); return out; };
  const once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); }, closes = () => once('c', () => C.map(b => b.close));
  const targets = sd => once('t' + sd, () => (H.targets || []).filter(t => t.side === sd).map(t => ({ name: t.name, step: t.step, v: C.reduce((A, b, i) => { const now = i === C.length - 1; A.push(i && !now && C[i - 1].d1 === b.d1 ? A[i - 1] : t.at(b.d1, now)); return A; }, []) })).filter(t => t.v.some(v => v != null)));
  const series = n => ({ ma: () => once(n.t + n.per, () => (n.t === 'ema' ? X.ema : X.sma)(closes(), n.per)), line: closes, vol: () => once('v', () => C.map(b => b.volume)), cmp: () => closeOf(n.sym), fx: () => fxOf(n.src), mult: () => multOf(n.m), volma: () => once('vm' + n.per, () => X.sma(C.map(b => b.volume), n.per)) }[n.k] || (() => null))();
  // outros ativos (comparações e fórmulas): as velas pedem-se quando fazem falta e ficam guardadas por símbolo e tamanho
  const oth = new Map(), otherOf = sym => { const iv = intra() ? rawOf(view.tf) : 'D', k = sym + '|' + iv, now = Date.now(); let e = oth.get(k); if (!e) oth.set(k, e = { err: '' });
    if (!e.busy && !(e.at && now - e.at < (iv !== 'D' || e.err ? 55e3 : 9e5))) { e.busy = true; Promise.resolve().then(() => H.other(sym, iv)).then(v => { if (!v.rows.length) throw new Error('sem velas deste tamanho'); e.rows = v.rows; e.err = ''; }).catch(x => { e.err = x.message; }).finally(() => { e.busy = false; e.at = Date.now(); if (!H) return; memo = new Map(); draw(); if (win && win.x) fxSay(win.x); }); } return e; };
  const same = sym => sym.toUpperCase() === H.sym.toUpperCase(), closeOf = sym => (same(sym) ? closes() : once('o' + sym, () => { const e = otherOf(sym); return e.rows ? X.align(C, e.rows, view.tf, St.view.ext) : null; })), othMsg = sym => { if (same(sym)) return ''; const e = otherOf(sym); return e.rows ? '' : e.err || 'a pedir as velas…'; };
  // a primeira vela que se vê, de onde partem as percentagens, e a comparação a partir dela
  const seen0 = () => { const R = chart.getVisibleRange(); return Math.min(C.length - 1, Math.max(0, Math.ceil(R.realFrom ?? R.from))); }, baseOf = n => { const V = series(n); return V && X.base(C, V, seen0()); };
  // fórmulas: os valores em cada vela, ou o que falta para os haver
  const defs = () => once('defs', () => Graf.barDefs(H.own ? H.own() : {})), fxOf = src => once('f' + src, () => { try { return Graf.onBars(src, defs(), { C, acc: Graf.uses(src, defs()).acc && co().known ? co() : null, other: closeOf }); } catch (_) { return null; } });
  const fxMsg = src => { const bad = Graf.check(src, defs(), '', true); if (bad) return bad; const u = Graf.uses(src, defs()), o = u.syms.find(othMsg); return o ? `${o}: ${othMsg(o)}` : u.acc && !co().known ? co().msg || 'a pedir as contas…' : 'sem valor nestas velas'; };
  const small = v => { const a = Math.abs(v); return !a || a >= 0.1 ? 2 : a >= 0.001 ? 4 : 8; }, signed = v => (v < 0 ? '−' : '') + big(Math.abs(v)), fxNum = (f, v) => (v == null ? '–' : f === 'p' ? num(v, 1) + '%' : f === 'x' ? num(v, 1) + '×' : f === 'd' ? price(v) : f === 'm' || Math.abs(v) >= 1e4 ? signed(v) : num(v, small(v)));
  // indicadores técnicos: as contas, uma vez por conjunto de números, e as linhas de cada um: [valores, cor]
  const tech = n => once('k' + n.k + [n.per, n.fast, n.slow, n.sig, n.dper, n.dev, n.anc, n.stp, n.top, n.min, n.by], () => ({ bb: () => X.boll(closes(), n.per, n.dev), rsi: () => X.rsi(closes(), n.per), macd: () => X.macd(closes(), n.fast, n.slow, n.sig), sto: () => X.stoch(C, n.per, n.sig, n.dper), atr: () => X.atr(C, n.per), adx: () => X.adx(C, n.per), obv: () => X.obv(C), vwap: () => X.vwap(C, n.anc !== 'auto' ? n.anc : intra() ? 'D' : 'A'), sar: () => X.sar(C, n.stp, n.top), ichi: () => X.ichi(C, n.fast, n.per, n.slow), fvg: () => X.fvg(C, n.min, n.by) })[n.k]());
  const lines = n => { const V = LINED.has(n.k) && tech(n), c = n.color; return !V ? [] : { bb: () => [[V.up, c], [V.mid, c], [V.lo, c]], macd: () => [[V.m, c], [V.s, n.color2]], sto: () => [[V.k, c], [V.d, n.color2]], adx: () => [[V.x, c], [V.p, n.up], [V.m, n.down]], ichi: () => [[V.t, c], [V.k, n.color2]] }[n.k]?.() || [[V, c]]; }, LINED = new Set(['bb', 'vwap', 'ichi', ...Object.keys(X.OSC)]);
  const zones = n => { const Z = tech(n); return (n.old ? Z : Z.filter(z => z.end == null)).slice(-n.max); }, unit = (n, v) => (v == null ? '–' : ['rsi', 'sto', 'adx'].includes(n.k) ? num(v, 1) : n.k === 'obv' ? (v < 0 ? '−' : '') + big(Math.abs(v)) : price(v));
  // contas da empresa: { per: dia → valores por ação ou null, res: [...] }, ou { msg } enquanto não há. Só se pedem se houver uma
  // camada que precise delas
  const co = () => once('co', () => (H.company ? H.company() : null) || { msg: '' }), perOf = (d, m) => { const p = co().per && co().per(d); return (p && p[m]) || null; };
  const multOf = m => once('x' + m, () => { let d = '', p = null; return C.map(b => { if (b.d1 !== d) { d = b.d1; p = perOf(d, m); } return p ? b.close / p : null; }); });
  // os múltiplos típicos vêm de todo o histórico por dia, e não só das velas que estão no gráfico
  const usual = m => once('u' + m, () => X.stats(H.rows.map(r => { const p = perOf(r[0], m); return p ? r[4] / p : null; })));
  const lims = n => { const u = n.auto && usual(n.m); return u ? [u.lo, u.hi] : [Math.min(n.lo, n.hi), Math.max(n.lo, n.hi)]; }, bandOf = (n, j) => once('b' + n.id + n.m + lims(n)[j], () => { let d = '', p = null; const x = lims(n)[j]; return C.map(b => { if (b.d1 !== d) { d = b.d1; p = perOf(d, n.m); } return p ? p * x : null; }); });
  const events = e => once('e' + e, () => ((e === 'res' ? co().res : (H.events || {})[e]) || []).map(v => { let i = C.length && v.date <= C[C.length - 1].d1 ? X.at(C, v.date) : null; if (i != null && intra()) i = X.dayOf(C, i); return { ...v, i }; }).filter(v => v.i != null));
  const avgOf = n => (H.trades ? H.trades[n.side] : null), marks = sd => once('m' + sd, () => ((H.trades && H.trades.marks) || []).filter(m => m.side === sd).map(m => ({ ...m, i: X.trade(C, m.date, m.price) })).filter(m => m.i != null));

  // ---------- pintura ----------
  function paint({ ctx: x, chart: ch, bounding: B, xAxis, yAxis }, P) {
    const R = ch.getVisibleRange(), a = Math.max(0, R.from - 1), b = Math.min(C.length, R.to + 1), v0 = Math.min(C.length - 1, Math.max(0, Math.ceil(R.realFrom ?? a))), W = B.width, Ht = B.height, top = P.fam === 'price', tags = [], pins = [];
    const PX = i => xAxis.convertToPixel(i), hb = Math.max(0.5, ch.getBarSpace().halfGapBar || 1), list = flat(P).reverse();
    if (!top) list.unshift(...flat(main()).filter(({ n }) => n.k === 'grid' || n.k === 'sess').reverse());   // a grelha continua nos painéis de baixo
    if (top) { axes = { PX, Y: v => yAxis.convertToPixel(v), V: y => yAxis.convertFromPixel(y), W, Ht }; if (draft) list.push({ n: pending(), op: 1 }); }
    for (const { n, op } of list) {
      x.save(); x.globalAlpha = op;
      let Y = v => yAxis.convertToPixel(v); const S = series(n), pen = c => { x.strokeStyle = hex(c || n.color); x.lineWidth = n.w || 1; x.setLineDash(DASH[n.dash] || []); };
      const hline = y => { x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }, vline = q => { x.beginPath(); x.moveTo(q, 0); x.lineTo(q, Ht); x.stroke(); }, tag = (v, t, c, secret, s) => { if (St.view.tags && top && v != null) tags.push({ y: Y(v), v, t: window.Nome(t ?? n.n), c: hex(c || n.color), secret, s }); };
      // fora da escala do eixo: o volume parte do fundo (por cima do preço, só no quarto de baixo), o resto vai do mínimo ao máximo do que se vê
      if (X.MOVE.has(n.k) && scaleOf(n, P) !== axisOf(P)) {
        const k = scaleOf(n, P); let l = Infinity, h = -Infinity; for (const { n: m } of list) if (X.MOVE.has(m.k) && scaleOf(m, P) === k) for (const V of extent(m)) for (let i = a; i < b; i++) if (V[i] != null) { l = Math.min(l, V[i]); h = Math.max(h, V[i]); }
        Y = k === 'vol' ? v => Ht - v / (h > 0 ? h : 1) * Ht * (top ? 0.25 : 0.85) : v => Ht * 0.92 - (h > l ? (v - l) / (h - l) : 0.5) * Ht * 0.8;
      }
      const trace = V => { x.beginPath(); let up = true; for (let i = a; i < b; i++) { if (V[i] == null) { up = true; continue; } x[up ? 'moveTo' : 'lineTo'](PX(i), Y(V[i])); up = false; } x.stroke(); };
      const each = () => { for (const [V, c] of lines(n)) { pen(c); trace(V); } };
      const between = (A, Z, c, k, sh = 0, from = a) => { x.globalAlpha = op * k; for (let i = from; i < b - 1; i++) { if (A[i] == null || Z[i] == null || A[i + 1] == null || Z[i + 1] == null) continue; const q = PX(i + sh), e = PX(i + sh + 1) + 0.3; x.fillStyle = hex(c(i)); x.beginPath(); x.moveTo(q, Y(A[i])); x.lineTo(e, Y(A[i + 1])); x.lineTo(e, Y(Z[i + 1])); x.lineTo(q, Y(Z[i])); x.fill(); } x.globalAlpha = op; };
      const band = () => { const y = Y(n.hi), z = Y(n.lo); x.fillStyle = hex(n.color); x.globalAlpha = op * 0.06; x.fillRect(0, y, W, z - y); x.globalAlpha = op * 0.7; x.strokeStyle = hex('t2'); x.lineWidth = 1; x.setLineDash(DASH.dashed); hline(Math.round(y) + 0.5); hline(Math.round(z) + 0.5); x.globalAlpha = op; };
      const kind = {
        bg() {}, cross() {}, ax() {},
        sess() { if (!intra()) return; x.fillStyle = hex(n.color); const w = ch.getBarSpace().bar; for (let i = a; i < b; i++) if (C[i].ph) { let j = i; while (j + 1 < b && C[j + 1].ph) j++; x.fillRect(PX(i) - w / 2, 0, (j - i + 1) * w, Ht); i = j; } },
        grid() { pen(); for (const t of (n.dir === 'h' ? yAxis : xAxis).getTicks()) (n.dir === 'h' ? hline : vline)(Math.round(t.coord) + 0.5); },
        candle() {
          // sem abertura, máximo e mínimo não há velas: fica a linha dos fechos
          if (!ohlc()) { x.strokeStyle = hex('s1'); x.lineWidth = 2; return trace(closes()); }
          for (let i = a; i < b; i++) { const d = C[i], u = d.close >= d.open, q = Math.round(PX(i)) + 0.5; x.strokeStyle = x.fillStyle = hex(u ? n.up : n.down);
            if (n.t === 'ohlc') { x.beginPath(); x.moveTo(q, Y(d.high)); x.lineTo(q, Y(d.low)); x.moveTo(q - hb, Y(d.open)); x.lineTo(q, Y(d.open)); x.moveTo(q, Y(d.close)); x.lineTo(q + hb, Y(d.close)); x.stroke(); continue; }
            const o = Y(Math.max(d.open, d.close)), h = Math.max(1, Y(Math.min(d.open, d.close)) - o); x.beginPath(); x.moveTo(q, Y(d.high)); x.lineTo(q, o); x.moveTo(q, o + h); x.lineTo(q, Y(d.low)); x.stroke();
            if (n.t === 'hollow' && u && hb > 1.5) x.strokeRect(q - hb, o, hb * 2, h); else x.fillRect(q - hb, o, hb * 2, h); }
        },
        line() { pen(); trace(S); if (n.fill) { x.setLineDash([]); x.lineTo(PX(b - 1), Ht); x.lineTo(PX(a), Ht); x.globalAlpha = op * 0.12; x.fillStyle = hex(n.color); x.fill(); } },
        ma() { pen(); trace(S); }, fx() { if (S) { pen(); trace(S); } },
        cmp() { const z = S && !same(n.sym) && baseOf(n); if (!z) return; if (top && n.sc !== 'own') Y = v => yAxis.convertToPixel(v * z.k); pen(); trace(S); const v = S[C.length - 1]; tag(v, null, null, false, v == null ? '' : pct(v / S[z.j] - 1)); }, volma() { pen(); trace(S); },
        vol() { const z = Y(0); for (let i = a; i < b; i++) { x.fillStyle = hex(C[i].close >= C[i].open ? n.up : n.down); const y = Y(S[i]); if (S[i]) x.fillRect(PX(i) - hb, y, hb * 2, Math.max(1, z - y)); } },
        ops() { const k = n.side === 'buy' ? 1 : -1, z = n.size; x.fillStyle = hex(n.color); x.strokeStyle = hex('surface'); x.lineWidth = 2;
          for (const m of marks(n.side)) { if (m.i < a || m.i >= b) continue; const q = PX(m.i), y = Y(k > 0 ? C[m.i].low : C[m.i].high); x.beginPath(); x.moveTo(q, y + k * 4); x.lineTo(q + z, y + k * (4 + z * 1.7)); x.lineTo(q - z, y + k * (4 + z * 1.7)); x.closePath(); x.stroke(); x.fill(); } },
        avg() { const v = avgOf(n); if (v == null) return; pen(); hline(Y(v)); tag(v, null, null, true); },
        tgt() { pen(); for (const t of targets(n.side)) {
          // os alvos pelas contas mudam em degraus; os outros são uma reta
          x.beginPath(); let o = null; for (let i = a; i < b; i++) { const v = t.v[i]; if (v == null) { o = null; continue; } const y = Y(v), q = PX(i); if (o == null) x.moveTo(q, y); else if (t.step) { x.lineTo(q, o); x.lineTo(q, y); } else x.lineTo(q, y); o = y; }
          if (o != null && b >= C.length) x.lineTo(W, o); x.stroke(); tag(t.v[C.length - 1], t.name); } },
        mult() { pen(); trace(S); const u = n.med && usual(n.m); if (u && scaleOf(n, P) === axisOf(P)) { x.lineWidth = 1; x.setLineDash(DASH.dashed); x.globalAlpha = op * 0.7; hline(Y(u.med)); } },
        corr() {
          // depois da última vela, os dois preços crescem gr % por ano
          const L = [bandOf(n, 0), bandOf(n, 1)], z = C.length - 1, day = { D: 252, S: 52, M: 12 }[view.tf], k = q => (1 + n.gr / 100) ** ((q - z) / day), end = day ? Math.max(z, R.realTo + 1) : z, at = (V, i) => (i <= z ? V[i] : V[z] == null ? null : V[z] * k(i));
          if (n.fill) { x.fillStyle = hex(n.up); x.globalAlpha = op * 0.08; for (let i = a; i < end; i++) { const q = [at(L[0], i), at(L[1], i), at(L[1], i + 1), at(L[0], i + 1)]; if (q.some(v => v == null)) continue; x.fillRect(PX(i), Y(q[1]), PX(i + 1) - PX(i) + 0.3, Y(q[0]) - Y(q[1])); } x.globalAlpha = op; }
          L.forEach((V, j) => { pen(j ? n.up : n.down); trace(V); if (end > z && V[z] != null && b > z) { x.setLineDash(DASH.dotted); x.beginPath(); x.moveTo(PX(z), Y(V[z])); for (let i = z + 1; i <= end; i++) x.lineTo(PX(i), Y(at(V, i))); x.stroke(); } tag(V[z], num(lims(n)[j], 1) + '×', j ? n.up : n.down); });
        },
        ev() { const r = narrow() ? 7 : 8, ch = { res: 'R', div: 'D', spl: 'S', ins: 'I' }[n.e]; x.font = `600 ${r + 3}px ${FT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.setLineDash([]);
          for (const v of events(n.e)) { if (v.i < a || v.i >= b) continue; const q = PX(v.i); let up = 0; while (pins.some(p => p.up === up && Math.abs(p.q - q) < r * 2)) up++; pins.push({ q, up }); const y = Ht - r - 4 - up * (r * 2 + 3); x.beginPath(); x.arc(q, y, r, 0, 7); x.fillStyle = hex('surface'); x.fill(); x.strokeStyle = x.fillStyle = hex(v.color || n.color); x.lineWidth = 1.5; x.stroke(); x.fillText(ch, q, y + 0.5); } },
        bb() { const [[u], , [l]] = lines(n); if (n.fill) between(u, l, () => n.color, 0.07); each(); },
        vwap() { each(); }, atr() { each(); }, obv() { each(); }, adx() { each(); }, rsi() { band(); each(); }, sto() { band(); each(); },
        macd() { const h = tech(n).h, z = Y(0); for (let i = a; i < b; i++) { if (h[i] == null) continue; const y = Y(h[i]); x.globalAlpha = op * (Math.abs(h[i]) < Math.abs(h[i - 1] ?? 0) ? 0.4 : 0.75); x.fillStyle = hex(h[i] >= 0 ? n.up : n.down); x.fillRect(PX(i) - hb, Math.min(y, z), hb * 2, Math.max(1, Math.abs(z - y))); } x.globalAlpha = op; each(); },
        sar() { const V = tech(n), z = n.size; for (let i = a; i < b; i++) if (V[i]) { x.fillStyle = hex(V[i].up ? n.up : n.down); x.beginPath(); x.arc(PX(i), Y(V[i].v), Math.min(z / 2, hb + 0.6), 0, 7); x.fill(); } },
        ichi() {
          // a nuvem fica à frente das velas, e a linha dos fechos atrás delas
          const V = tech(n), sh = n.per - 1, a0 = Math.max(0, a - sh), at = (L, k, from, to, c) => { pen(c); x.beginPath(); let up = true; for (let i = from; i < to; i++) { if (L[i] == null) { up = true; continue; } x[up ? 'moveTo' : 'lineTo'](PX(i + k), Y(L[i])); up = false; } x.stroke(); };
          if (n.fill) between(V.a, V.b, i => (V.a[i] >= V.b[i] ? n.up : n.down), 0.12, sh, a0); x.globalAlpha = op * 0.6; at(V.a, sh, a0, b, n.up); at(V.b, sh, a0, b, n.down); at(closes(), -sh, a, Math.min(C.length, b + sh), n.color3); x.globalAlpha = op; each();
        },
        fvg() { for (const z of zones(n)) { const q = PX(z.i - 1), e = z.end == null ? W : PX(z.end), y = Y(z.hi), h = Y(z.lo) - y; if (e < 0 || q > W) continue; const c = x.fillStyle = x.strokeStyle = hex(z.up ? n.up : n.down); x.globalAlpha = op * 0.16; x.fillRect(q, y, e - q, Math.max(1, h)); if (!n.mid) continue; x.fillStyle = c; x.lineWidth = 1;
          for (const [f, d] of [[0.5, 'solid'], [0.618, 'dashed']]) { const v = z.up ? z.hi - (z.hi - z.lo) * f : z.lo + (z.hi - z.lo) * f, k = Math.round(Y(v)) + 0.5; x.globalAlpha = op * 0.7; x.setLineDash(DASH[d]); x.beginPath(); x.moveTo(q, k); x.lineTo(e, k); x.stroke(); if (h > 26 && e - q > 60) { x.font = `10px ${FT}`; x.textBaseline = 'bottom'; x.fillText(num(f * 100, f === 0.5 ? 0 : 1) + '%', Math.max(q, 0) + 4, k - 1); } } } },
        des() { sketch(x, n, op, pen, tag); },
        added() { let i = H.added ? X.at(C, H.added) : null; if (i == null) return; i = X.dayOf(C, i); pen(); vline(Math.round(PX(i)) + 0.5); },
        last() { pen(dayUp() ? n.up : n.down); hline(Y(C[C.length - 1].close)); },
        hilo() { let h = v0, l = v0; for (let i = v0; i < b; i++) { if (C[i].high > C[h].high) h = i; if (C[i].low < C[l].low) l = i; } if (!C[h]) return; pen(); hline(Y(C[h].high)); hline(Y(C[l].low)); tag(C[h].high, 'Máximo'); tag(C[l].low, 'Mínimo'); },
      }; kind[n.k](); x.restore();
    }
    // etiquetas à direita, sem se taparem; as que estão fora da escala ficam na ponta, com uma seta (no telemóvel e nas velas de minutos e horas ficam só na legenda, para não taparem o preço)
    x.save(); x.font = '600 11px ' + FT; x.textBaseline = 'middle'; const L = tags.filter(t => (W >= 500 && !intra()) || (t.y >= 0 && t.y <= Ht)).sort((p, q) => p.y - q.y); // por baixo fica o lugar dos acontecimentos
    const low = Ht - (pins.length ? 22 * (1 + Math.max(...pins.map(p => p.up))) : 0); let y0 = 2, m = low - 16;
    for (const t of L) { t.z = Math.max(y0, Math.min(low - 34, t.y - 9)); y0 = t.z + 19; const val = t.s || price(t.v); t.s = (narrow() ? [t.secret && H.hidden() ? t.t : val] : t.secret && H.hidden() ? [t.t] : [t.t, val].filter(Boolean)).join('  ') + (t.y < 0 ? ' ↑' : t.y > Ht ? ' ↓' : ''); }
    for (const t of L.slice().reverse()) { t.z = Math.min(t.z, m - 18); m = t.z - 1; }
    for (const t of L) { const w = x.measureText(t.s).width + 12; x.globalAlpha = 0.92; x.fillStyle = hex('surface'); x.fillRect(W - w - 3, t.z, w, 17); x.globalAlpha = 1; x.fillStyle = t.c; x.fillRect(W - 3, t.z, 3, 17); x.fillText(t.s, W - w + 3, t.z + 9); }
    x.restore();
    // a medição rápida fica por cima de tudo, também das etiquetas
    if (top && quick) { const n = { ...X.MK.des('me', [quick.a, quick.b]), id: 'medir' }; x.save(); sketch(x, n, 1, () => { x.strokeStyle = hex(n.color); x.lineWidth = n.w; x.setLineDash([]); }, () => {}); x.restore(); }
    return true;
  }

  // ---------- desenhos ----------
  // Os desenhos do ativo vivem no grupo X.des da árvore enquanto o ativo está no gráfico; ao mudar de ativo ou guardar passam para
  // St.draw. São pintados aqui como as outras camadas, e é também aqui que se vê em qual deles se carregou
  const isDes = id => { const f = id && find(id); return f && f.n.k === 'des' ? f.n : null; }, EXT = { no: [0, 0], r: [0, 1], l: [1, 0], both: [1, 1] };
  const pending = () => { const n = draft.n, P = [...draft.pts, ...(draft.cur && draft.pts.length < X.DRAW[n.t][1] ? [draft.cur] : [])]; while (P.length < X.DRAW[n.t][1]) P.push(P[P.length - 1]); return { ...n, pts: P }; };
  // o desenho em píxeis. L: linhas, A: áreas (x, y, largura, altura ou os 4 cantos), S: textos, box: o retângulo todo
  function shape(n) {
    const { PX, Y, W, Ht } = axes, P = n.pts.map(p => [PX(X.pos(C, view.tf, p)), Y(p.v)]), [a, b, c] = P, L = [], S = [], o = { P, L, S }, [el, er] = EXT[n.ext] || EXT.no;
    // uma linha que continua: até à margem do lado para onde vai
    const run = (p, q) => { let [x1, y1] = p, [x2, y2] = q; const dx = x2 - x1, dy = y2 - y1, to = (x0, y0, k) => { if (!dx && !dy) return [x0, y0]; if (Math.abs(dx) < 0.5) return [x0, dy * k > 0 ? Ht + 9 : -9]; const e = dx * k > 0 ? Math.max(W + 9, x0) : Math.min(-9, x0); return [e, y0 + (e - x0) * dy / dx]; }; if (el) [x1, y1] = to(...p, -1); if (er) [x2, y2] = to(...q, 1); L.push([x1, y1, x2, y2]); return [x1, y1, x2, y2]; };
    if (n.t === 'tr' || n.t === 'ray') run(a, b);
    if (n.t === 'hl') L.push([0, a[1], W, a[1]]); if (n.t === 'vl') L.push([a[0], 0, a[0], Ht]);
    if (n.t === 'ch') { const dx = b[0] - a[0], off = Math.abs(dx) < 0.5 ? [c[0] - a[0], 0] : [0, c[1] - a[1] - (b[1] - a[1]) / dx * (c[0] - a[0])], u = run(a, b), v = run([a[0] + off[0], a[1] + off[1]], [b[0] + off[0], b[1] + off[1]]); o.A = [[u[0], u[1]], [u[2], u[3]], [v[2], v[3]], [v[0], v[1]]]; }
    if (n.t === 'rect' || n.t === 'me') { const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); o.A = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; o.box = [x0, y0, x1, y1]; o.A.forEach((p, i) => L.push([...p, ...o.A[(i + 1) % 4]])); }
    if (n.t === 'fib') { const x0 = el ? 0 : Math.min(a[0], b[0]), x1 = er ? W : Math.max(a[0], b[0]); for (const f of X.FIB) { const v = n.pts[1].v + (n.pts[0].v - n.pts[1].v) * f, y = Y(v); L.push([x0, y, x1, y]); S.push([`${num(f * 100, 1)}%  ${price(v)}`, x0 + 4, y - 7]); } }
    return o;
  }
  function sketch(x, n, op, pen, tag) {
    const o = shape(n), ink = hex(n.color), me = n.t === 'me', on = sel === n.id || (draft && draft.n.id === n.id), { Ht, W } = axes; x.textAlign = 'left'; x.textBaseline = 'middle'; pen();
    if (o.A && (n.fill || me)) { x.beginPath(); o.A.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p)); x.closePath(); x.globalAlpha = op * 0.12; x.fillStyle = me ? hex(n.pts[1].v >= n.pts[0].v ? 'good' : 'bad') : ink; x.fill(); x.globalAlpha = op; }
    for (const [x1, y1, x2, y2] of o.L) { x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke(); }
    if (n.t === 'fib') { x.globalAlpha = op * 0.5; x.setLineDash(DASH.dashed); x.beginPath(); x.moveTo(...o.P[0]); x.lineTo(...o.P[1]); x.stroke(); x.globalAlpha = op; }
    x.setLineDash([]); x.fillStyle = ink; x.font = `11px ${FT}`; for (const [t, q, y] of o.S) x.fillText(t, Math.max(4, q), y);
    if (n.t === 'hl') tag(n.pts[0].v, n.n === X.DRAW.hl[0] ? '' : n.n);
    if (n.t === 'tx') { const [q, y] = o.P[0]; x.font = `${n.size}px ${FT}`; const T = n.txt.split('\n'); n.txt.trim() ? T.forEach((t, i) => x.fillText(t, q + 4, y + (i + 0.5) * n.size * 1.25)) : 0; }
    if (me && o.box[2] > 0 && o.box[0] < W) {
      const [p, q] = n.pts, up = q.v >= p.v, i = X.pos(C, view.tf, p), j = X.pos(C, view.tf, q), k = Math.round(Math.abs(j - i)), vol = X.volume(C, i, j), T = [`${q.v < p.v ? '−' : '+'}${price(Math.abs(q.v - p.v))}  (${pct(p.v ? q.v / p.v - 1 : null)})`, `${j < i ? '−' : ''}${num(k, 0)} ${k === 1 ? 'vela' : 'velas'}, ${j < i ? '−' : ''}${X.span(p, q)}`, ...(vol ? ['Volume ' + big(vol)] : [])], h = T.length * 17 + 6, ink2 = hex(up ? 'good' : 'bad');
      // as setas do meio dizem o sentido em que se mediu
      const [[x1, y1], [x2, y2]] = o.P, mx = (x1 + x2) / 2, my = (y1 + y2) / 2, arrow = (a, b, c, d, dx, dy) => { x.moveTo(a, b); x.lineTo(c, d); if (Math.abs(c - a) + Math.abs(d - b) > 12) { x.moveTo(c - dx * 5 - dy * 4, d - dy * 5 - dx * 4); x.lineTo(c, d); x.lineTo(c - dx * 5 + dy * 4, d - dy * 5 + dx * 4); } };
      x.strokeStyle = ink2; x.lineWidth = 1.5; x.beginPath(); arrow(x1, my, x2, my, Math.sign(x2 - x1), 0); arrow(mx, y1, mx, y2, 0, Math.sign(y2 - y1)); x.stroke();
      x.font = `600 12px ${FT}`; const w = Math.max(...T.map(t => x.measureText(t).width)) + 16, bx = Math.max(2, Math.min(W - w - 2, (o.box[0] + o.box[2]) / 2 - w / 2)), by = Math.max(2, Math.min(Ht - h - 2, up ? o.box[1] - h - 6 : o.box[3] + 6));
      x.fillStyle = ink2; x.fillRect(bx, by, w, h); x.fillStyle = dark(x.fillStyle) ? '#ffffff' : '#0b0c0e'; x.textAlign = 'center'; T.forEach((t, i) => x.fillText(t, bx + w / 2, by + 12 + i * 17));
    }
    if (on) { x.lineWidth = 2; x.strokeStyle = hex('s1'); x.fillStyle = hex('surface'); for (const [q, y] of o.P) { x.beginPath(); x.arc(q, y, 5, 0, 7); x.fill(); x.stroke(); } }
  }
  const area = document.createElement('canvas').getContext('2d'), wide1 = n => { area.font = `${n.size}px ${FT}`; return Math.max(24, ...n.txt.split('\n').map(t => area.measureText(t).width)) + 8; };
  // o desenho debaixo do ponto: { n, i } (i: o ponto dele em que se carregou, ou null). in0: conta também o interior
  function hit(q, y, tol, in0) {
    const near = ([x1, y1, x2, y2]) => { const dx = x2 - x1, dy = y2 - y1, k = Math.max(0, Math.min(1, ((q - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(q - x1 - k * dx, y - y1 - k * dy) <= tol; };
    const L = flat(main()).filter(({ n }) => n.k === 'des').map(({ n }) => ({ n, o: shape(n) })), s = L.find(v => v.n.id === sel);
    if (s) { const i = s.o.P.findIndex(p => Math.hypot(p[0] - q, p[1] - y) <= tol + 4); if (i >= 0) return { n: s.n, i }; }
    const f = L.find(({ n, o }) => o.L.some(near) || (n.t === 'tx' && q > o.P[0][0] - tol && q < o.P[0][0] + wide1(n) + tol && y > o.P[0][1] - tol && y < o.P[0][1] + n.txt.split('\n').length * n.size * 1.25 + tol) || ((in0 || n.id === sel) && o.box && q > o.box[0] && q < o.box[2] && y > o.box[1] && y < o.box[3])); return f ? { n: f.n, i: null } : null;
  }
  const barAt = q => Math.round((q - axes.PX(0)) / chart.getBarSpace().bar), tidy = v => +v.toFixed(Math.abs(v) < 1 ? 8 : dec() + 1);
  // ponto do gráfico; com o íman, no preço da vela que estiver mais perto
  const spot = (q, y) => { const i = barAt(q), b = C[i]; let v = axes.V(y); if (St.view.mag && b) { const N = (ohlc() ? [b.open, b.high, b.low, b.close] : [b.close]).sort((m, n) => Math.abs(axes.Y(m) - y) - Math.abs(axes.Y(n) - y))[0]; if (Math.abs(axes.Y(N) - y) < 36) v = N; } return X.point(C, view.tf, i, tidy(v)); };
  // volta a pintar sem refazer contas nem barras: chega para seguir o dedo ou o rato
  let raf2 = 0; const repaint = () => { cancelAnimationFrame(raf2); raf2 = requestAnimationFrame(() => chart.resize()); };
  const pick = id => { if (sel === id) return; sel = id; layers(); legend(); dbar(); repaint(); };
  const unmeasure = () => { if (!quick) return false; quick = null; root.classList.remove('mede'); repaint(); return true; };
  function setTool(t) { tool = t; draft = null; unmeasure(); if (t) { if (isDes(sel)) sel = null; const n = X.DRAW[t][1]; say(n > 1 ? `${X.DRAW[t][0]}: marca ${n} pontos no gráfico.${t === 'me' && !narrow() ? ' Para uma medição que não fica guardada, usa Shift + clique.' : ''}` : `${X.DRAW[t][0]}: carrega no gráfico.`); } else $('say').hidden = true; root.classList.toggle('desenha', !!t); layers(); bars(); dbar(); repaint(); }
  const today = () => new Date().toISOString().slice(0, 10);
  function put(p) {
    draft = draft || { n: X.MK.des(tool, [], today()), pts: [] }; draft.pts.push(p); draft.cur = null; if (draft.pts.length < X.DRAW[tool][1]) return repaint();
    const n = { ...draft.n, pts: draft.pts }, t = tool, G = X.des(T()); draft = null; change(() => { G.on = true; main().on = true; G.c.unshift(n); sel = n.id; }); if (!St.view.more) { setTool(null); } if (t === 'tx') edit(n.id);
  }
  const clearAll = () => { const G = X.des(T()); if (!G.c.length) return; if (locked(G.id)) return say('Os desenhos estão bloqueados.'); change(() => { G.c = []; if (sel && !find(sel)) sel = null; }); say('Desenhos apagados. Podes desfazer, em cima.'); };
  function gestures() {
    const k = $('k'); let g = null, stop = false;
    const xy = e => { const b = k.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }, inside = ([q, y]) => axes && C.length && q >= 0 && y >= 0 && q < axes.W && y < axes.Ht;
    // a biblioteca ouve o rato e o dedo depois disto: quando o gesto é de um desenho, não o recebe
    const mute = e => { if (!stop) return; e.stopImmediatePropagation(); if (e.type === 'touchstart' || e.shiftKey) e.preventDefault(); };
    k.addEventListener('mousedown', mute, true); k.addEventListener('touchstart', mute, { capture: true, passive: false });
    k.addEventListener('pointerdown', e => {
      stop = false; if (!e.isPrimary) { g = null; return; } if (e.button || !H) return; const p = xy(e), touch = e.pointerType !== 'mouse'; if (!inside(p)) return;
      // medição rápida: Shift + clique marca o início, outro clique o fim (ou arrasta-se), e o seguinte apaga-a
      if (quick && !quick.done) { quick.b = spot(...p); quick.done = true; stop = true; g = null; root.classList.remove('mede'); return repaint(); }
      unmeasure(); if (e.shiftKey && !tool && !touch) { const a = spot(...p); quick = { a, b: a }; stop = true; g = { p, quick }; root.classList.add('mede'); return repaint(); }
      if (tool) { stop = true; g = { p, tool }; return put(spot(...p)); }
      const h = hit(...p, touch ? 14 : 6, touch); if (h && !locked(h.n.id) && (!touch || h.n.id === sel)) { stop = true; g = { p, id: h.n.id, i: h.i, pts: h.n.pts, px: shape(h.n).P }; pick(h.n.id); } else g = { p, tap: h ? h.n.id : '' };
    }, true);
    const move = e => {
      if (!e.isPrimary || !H || !axes || !root.isConnected) return;
      // uma janela que se abre por baixo do rato deixava a mira esquecida no gráfico
      if (hover != null && e.pointerType === 'mouse' && !g && !e.buttons && !k.contains(e.target)) { chart.executeAction('onCrosshairChange', null); hover = null; legend(); tip(0); }
      const p = xy(e), far = g && Math.hypot(p[0] - g.p[0], p[1] - g.p[1]) > 4;
      if (quick && !quick.done) { if (inside(p)) { quick.b = spot(...p); repaint(); } return; }
      if (tool) { if (draft && inside(p)) { draft.cur = spot(...p); repaint(); } return; }
      if (!g) { if (e.pointerType === 'mouse') root.classList.toggle('sobre', k.contains(e.target) && inside(p) && !!hit(...p, 6)); return; }
      if (far) g.moved = true; if (!g.id || !g.moved) return; const n = isDes(g.id); if (!n) { g = null; return; }
      if (!g.kept) { g.kept = true; keep(); }
      if (g.i != null) n.pts = g.pts.map((q, i) => (i === g.i ? spot(...p) : q));
      else { const d = barAt(p[0]) - barAt(g.p[0]), dy = p[1] - g.p[1]; n.pts = g.pts.map((q, i) => { const v = dy ? tidy(axes.V(g.px[i][1] + dy)) : q.v; return d ? X.point(C, view.tf, X.pos(C, view.tf, q) + d, v) : { ...q, v }; }); }
      repaint();
    };
    addEventListener('pointermove', move); addEventListener('pointercancel', () => { g = null; });
    addEventListener('pointerup', e => { const f = g; g = null; if (!f || !e.isPrimary) return; const p = xy(e);
      // arrastar de um ponto ao outro também serve para desenhar
      if (f.quick) { if (quick === f.quick && Math.hypot(p[0] - f.p[0], p[1] - f.p[1]) > 12) { quick.done = true; root.classList.remove('mede'); } return; }
      if (f.tool) { if (tool && draft && Math.hypot(p[0] - f.p[0], p[1] - f.p[1]) > 12 && inside(p)) put(spot(...p)); return; }
      if (f.kept) { store(); return all(); } if (f.tap != null && !f.moved) { if (f.tap) pick(f.tap); else if (isDes(sel)) pick(null); } });
    k.addEventListener('dblclick', e => { const p = xy(e), h = !tool && !e.shiftKey && inside(p) && hit(...p, 6); if (h) { e.stopImmediatePropagation(); edit(h.n.id); } }, true);
  }
  // barra pequena do desenho escolhido
  function dbar() {
    const q = $('dbar'), n = isDes(sel); q.hidden = !n || !!tool || !vis(n); if (q.hidden) return; const lk = locked(n.id), dis = lk ? 'disabled' : '', h = `<input type="color" data-n="${n.id}" data-f="color" value="${hex(n.color)}" aria-label="Cor" title="Cor" ${dis}>${n.t === 'tx' ? '' : `<select data-n="${n.id}" data-f="w" aria-label="Espessura" title="Espessura" ${dis}>${[...new Set([1, 1.5, 2, 3, 4, n.w])].sort((a, b) => a - b).map(w => `<option value="${w}" ${n.w === w ? 'selected' : ''}>${num(w, w % 1 ? 1 : 0)} px</option>`).join('')}</select>`}${['hl', 'tr', 'ray'].includes(n.t) ? iconBtn('alvo', 'alvo', 'Usar como preço-alvo') : ''}${iconBtn('edit', 'gear', 'Definições de ' + n.n)}<button type="button" data-a="lock" aria-pressed="${lk}" aria-label="${lk ? 'Desbloquear' : 'Bloquear'}" title="${lk ? 'Desbloquear' : 'Bloquear'}">${svg('lock')}</button>${iconBtn('del', 'del', 'Apagar')}`;
    if (q.h !== h) { q.h = h; const f = q.contains(document.activeElement) && document.activeElement.dataset; q.innerHTML = h; if (f) { const e = q.querySelector(f.a ? `[data-a="${f.a}"]` : `[data-f="${f.f}"]`); if (e) e.focus(); } }
  }
  function toTarget(n) {
    const t = X.lineTarget(C, view.tf, n), last = C[C.length - 1].close; if (!t) return say('Esta linha não dá um preço: é vertical, ou já chegou a zero.');
    const ok = t.g >= -90 && t.g <= 200; H.newTarget({ side: t.px <= last ? 'buy' : 'sell', px: +t.px.toFixed(dec()), g: ok ? Math.round(t.g * 10) / 10 : 0 }); if (!ok) say('A linha é demasiado inclinada para um alvo: ficou o preço de hoje, sem inclinação.');
  }
  // põe na árvore os desenhos do ativo, e tira os do anterior
  const stash = () => { if (!own) return; const c = X.des(T()).c; if (c.length) St.draw[own] = c; else delete St.draw[own]; };
  function bring(sym) { own = sym; const G = X.des(T()); G.c = St.draw[sym] || []; }
  // um desenho feito antes de um desdobramento passa para os preços de agora
  const adjust = () => { if (H.splitsAfter) X.walk(X.des(T()).c, n => { if (n.k !== 'des' || !n.at) return; const f = H.splitsAfter(n.at); if (f !== 1) { n.pts = n.pts.map(p => ({ ...p, v: p.v / f })); n.at = today(); } }); };

  // variação do último dia, e não da última vela, para bater certo com o resto da página
  const dayChg = () => { if (intra()) return X.change(C, H.rows); const R = H.rows, n = R.length; return n > 1 ? R[n - 1][4] / R[n - 2][4] - 1 : 0; }, dayUp = () => dayChg() >= 0;

  // ---------- KLineChart ----------
  const nameOf = P => 'MEALHEIRO_' + (P.fam === 'price' ? P.fam : P.id);
  const scene = P => ({
    name: nameOf(P), series: 'price', precision: ['price', 'px', 'atr', 'macd'].includes(P.fam) ? dec() : ['fx', 'cmp'].includes(P.fam) ? Math.max(2, ...flat(P).filter(({ n }) => scaleOf(n, P) === P.fam).map(({ n }) => { const V = series(n), v = V && V[V.length - 1]; return v == null ? 2 : small(v); })) : ['val', 'rsi', 'sto', 'adx'].includes(P.fam) ? 1 : 0, calcParams: [++rev], figures: [{ key: 'lo', type: 'line' }, { key: 'hi', type: 'line' }],
    // valores que entram na escala, além das velas: nenhum, a não ser que se peça (um alvo distante esmagava o preço)
    calc: L => { const p = T().find(q => q.id === P.id) || P, vol = p.fam === 'vol', own = p.fam !== 'price', F = !own && !St.view.all ? [] : flat(p).filter(({ n }) => scaleOf(n, p) === axisOf(p) && (own || ['avg', 'tgt', 'corr', 'ma', 'fx'].includes(n.k) || LINED.has(n.k))).flatMap(({ n }) => extent(n));
      return L.map((_, i) => { const v = F.map(A => A[i]).filter(q => q != null); return v.length ? { lo: vol ? 0 : Math.min(...v), hi: Math.max(...v) } : {}; }); },
    draw: q => { const p = T().find(z => z.id === P.id); return p && C.length ? paint(q, p) : true; },
  });
  // Eixos do preço: normal, logarítmico e em percentagem desde a primeira vela à vista. São os da biblioteca com a escala alargada às
  // comparações, que mudam com o que se vê
  function axesOf() {
    const wide = ({ chart: ch, defaultRange: q }) => { const R = ch.getVisibleRange(); let { from, to } = q; if (H && C.length && ch === chart) for (const { n } of flat(main())) { if (n.k !== 'cmp' || n.sc === 'own' || same(n.sym)) continue; const z = baseOf(n), V = z && series(n); if (z) for (let i = Math.max(0, R.from); i < Math.min(C.length, R.to); i++) if (V[i] != null) { from = Math.min(from, V[i] * z.k); to = Math.max(to, V[i] * z.k); } } return [from, to]; };
    const range = (a, b, f, g) => ({ from: a, to: b, range: b - a, realFrom: f(a), realTo: f(b), realRange: f(b) - f(a), displayFrom: g(a), displayTo: g(b), displayRange: g(b) - g(a) }), id = v => v, lg = v => (v < 0 ? -Math.log10(1 - v) : Math.log10(1 + v)), ex = v => (v < 0 ? 1 - 10 ** -v : 10 ** v - 1);
    K.registerYAxis({ name: 'preco', createRange: q => range(...wide(q), id, id) });
    K.registerYAxis({ name: 'preco_log', minSpan: d => 0.05 * 10 ** -d, valueToRealValue: lg, realValueToDisplayValue: ex, displayValueToRealValue: lg, realValueToValue: ex, createRange: q => range(...wide(q), lg, id) });
    const at = () => { const c = C.length ? C[seen0()].close : 1; return c > 0 ? c : 1; }, on = r => (r.realRange ? r.range / r.realRange : 1);
    K.registerYAxis({ name: 'preco_pct', minSpan: () => 0.01, displayValueToText: v => pct(v / 100), valueToRealValue: (v, { range: r }) => r.realFrom + (v - r.from) / on(r), realValueToValue: (v, { range: r }) => r.from + (v - r.realFrom) * on(r), createRange: q => { const c = at(), f = v => (v / c - 1) * 100; return range(...wide(q), f, f); } });
  }
  const setAxis = () => { if (chart) chart.overrideYAxis({ paneId: 'candle_pane', name: St.view.pct ? 'preco_pct' : St.view.log ? 'preco_log' : 'preco' }); };
  // com a primeira comparação o eixo passa a percentagem, e volta ao preço quando sai a última
  let nCmp = null; const cmps = () => { const L = []; X.walk(T(), n => { if (n.k === 'cmp') L.push(n); }); return L; }, autoPct = () => { const k = !!X.first(main().c, n => n.k === 'cmp' && n.sc !== 'own'); if (nCmp != null && k !== nCmp && St.view.pct !== k) { St.view.pct = k; if (k) St.view.log = false; setAxis(); } nCmp = k; };
  const paneId = P => (P.fam === 'price' ? 'candle_pane' : (chart.getIndicators({ id: live.get(P.id) })[0] || {}).paneId);
  function sync() {
    const need = T().filter(drawn), low = need.slice(1); let fresh = false; for (const [id, o] of live) if (!need.some(p => p.id === id)) { chart.removeIndicator({ id: o }); live.delete(id); }
    need.forEach((P, i) => { const id = 's' + P.id, pr = P.fam === 'price';
      if (live.has(P.id)) chart.overrideIndicator({ ...scene(P), id });
      else { K.registerIndicator(scene(P)); chart.createIndicator({ name: nameOf(P), id, ...(pr ? { paneId: 'candle_pane' } : {}) }, pr); live.set(P.id, id); if (!pr) { fresh = true; chart.setPaneOptions({ id: paneId(P), height: narrow() ? 90 : 120, minHeight: 50 }); } }
      if (!pr) chart.setPaneOptions({ id: paneId(P), order: i }); });
    // com muitos painéis, o preço fica com metade da altura
    const h = $('k').clientHeight / 2, sum = low.reduce((s, P) => s + ((chart.getSize(paneId(P)) || {}).height || 0), 0); if (fresh && h && sum > h) for (const P of low) chart.setPaneOptions({ id: paneId(P), height: Math.max(50, Math.floor(h / low.length)) });
  }
  // botão «auto» no fundo do eixo de cada painel: a escala segue o que se vê, ou fica como se deixou ao arrastar o eixo
  const yOf = P => chart.getYAxes({ paneId: paneId(P) })[0];
  function autos() {
    if (!chart || !root.isConnected || !C.length) return; const box = $('wrap').getBoundingClientRect(), h = T().filter(drawn).map(P => { const d = chart.getDom(paneId(P), 'main'), y = yOf(P); if (!d || !y) return ''; const b = d.getBoundingClientRect(), on = y.getAutoCalcTickFlag(), t = on ? 'Escala automática: segue o que se vê' : 'Escala parada: carrega para voltar à automática'; return `<button type="button" data-au="${P.id}" style="left:${(b.right - box.left + 3).toFixed(0)}px;top:${(b.bottom - box.top).toFixed(0)}px;width:${Math.max(36, box.right - b.right - 6).toFixed(0)}px" aria-pressed="${on}" title="${t}" aria-label="Escala automática: ${esc(label(P))}">auto</button>`; }).join('');
    if (autos.h !== h) { autos.h = h; $('autos').innerHTML = h; }
  }
  const label = P => { if (P.fam === 'price') return 'Preço'; const L = flat(P).map(({ n }) => n.n), t = (L.length ? L : [P.n]).join(', '); return t.length > 44 ? t.slice(0, 43) + '…' : t; };
  function look() {
    const on = q => { let r = null; X.walk(T(), (n, par) => { if (!r && q(n)) r = vis(n) && (!par || vis(par)) ? n : null; }); return r; }, bg = on(n => n.k === 'bg'), cs = bg && bg.color[0] === '#' ? (dark(bg.color) ? 'dark' : 'light') : '';
    // um fundo escolhido à mão muda também as cores das barras, para se lerem
    if ((root.dataset.fundo || '') !== cs) { if (cs) root.dataset.fundo = cs; else delete root.dataset.fundo; CC = {}; }
    const cr = on(n => n.k === 'cross'), ay = on(n => n.ax === 'y'), ax = on(n => n.ax === 'x'), la = on(n => n.k === 'last'), l = hex('line'), lc = la ? hex(dayUp() ? la.up : la.down) : NONE, axis = n => ({ show: !!n, axisLine: { color: l }, tickLine: { color: l }, tickText: { color: hex(n ? n.color : 't2'), family: FT, size: 12 } });
    $('k').style.background = !bg ? 'none' : bg.grad ? `linear-gradient(${hex(bg.color)},${hex(bg.color2)})` : hex(bg.color);
    const no = {}; for (const k of ['Color', 'BorderColor', 'WickColor']) for (const s of ['up', 'down', 'noChange']) no[s + k] = NONE;
    const cl = { color: cr ? hex(cr.color) : NONE }, tx = { family: FT, backgroundColor: hex('t2'), borderColor: hex('t2'), color: hex('surface') }, ink = dark(la ? lc : '#000000') ? '#ffffff' : '#0b0c0e';
    chart.setStyles({ grid: { show: false }, candle: { type: 'candle_solid', bar: no, tooltip: { showRule: 'none' }, priceMark: { high: { show: false }, low: { show: false }, last: { show: !!la, upColor: lc, downColor: lc, noChangeColor: lc, line: { show: false }, text: { family: FT, color: ink }, extendTexts: la ? [{ show: true, position: 'below_price', updateInterval: 0, color: ink, backgroundColor: lc, size: 11, family: FT, weight: 'normal', paddingLeft: 4, paddingRight: 4, paddingTop: 2, paddingBottom: 2, borderRadius: 0, borderSize: 0, borderStyle: 'solid', borderColor: NONE, borderDashedValue: [2, 2] }] : [] } } },
      indicator: { tooltip: { showRule: 'none' }, lastValueMark: { show: false } }, xAxis: axis(ax), yAxis: { ...axis(ay), size: axisW() }, separator: { color: l, activeBackgroundColor: hex('s1') + '33' }, crosshair: { show: !!cr, horizontal: { line: cl, text: tx }, vertical: { line: cl, text: tx } } });
  }
  function formatDate({ timestamp: t, template, type }) {
    if (intra()) { const p = parts(t), day = +p.day + ' ' + MES[p.month - 1], hm = p.hour + ':' + p.minute; return type !== 'xAxis' ? `${day} ${p.year} ${hm}` : template === 'YYYY' ? p.year : /DD/.test(template) ? day : /HH/.test(template) ? hm : MES[p.month - 1] + ' ' + p.year.slice(2); }
    const d = new Date(t), D = d.getUTCDate(), m = MES[d.getUTCMonth()], y = d.getUTCFullYear();
    if (type === 'xAxis') return template === 'YYYY' ? String(y) : /DD/.test(template) ? D + ' ' + m : m + ' ' + String(y).slice(2);
    return view.tf === 'M' ? m + ' ' + y : `${view.tf === 'S' ? 'semana de ' : ''}${D} ${m} ${y}`;
  }
  function init() {
    K = window.klinecharts; K.registerLocale('pt-PT', { time: '', open: '', high: '', low: '', close: '', volume: '', turnover: '', change: '', second: '', minute: '', hour: '', day: '', week: '', month: '', year: '' });
    axesOf(); chart = K.init($('k'), { locale: 'pt-PT', timezone: 'UTC', formatter: { formatDate, formatExtendText: () => (H ? (intra() && C.length ? ['', 'Pré ', 'Pós '][C[C.length - 1].ph] : '') + pct(dayChg()) : '') }, thousandsSeparator: { sign: ' ', format: v => { const n = +v, d = (String(v).split('.')[1] || '').length; return !isFinite(n) ? String(v) : Math.abs(n) >= 1e9 ? num(n / 1e9, 1) + ' mM' : Math.abs(n) >= 1e6 ? num(n / 1e6, 1) + ' M' : Math.abs(n) >= 1e5 ? num(n / 1e3, 0) + ' mil' : num(n, d); } } });
    chart.setDataLoader({ getBars: ({ type, callback }) => callback(type === 'init' ? C.map(feed) : [], false), subscribeBar: ({ callback }) => { push = callback; }, unsubscribeBar: () => { push = null; } });
    chart.subscribeAction('onCrosshairChange', e => { const p = e && e.x != null ? chart.convertFromPixel([{ x: e.x, y: 0 }], { paneId: 'candle_pane' })[0] : null, i = p ? p.dataIndex : null, h = i != null && i >= 0 && i < C.length ? i : null; if (h === hover) return; hover = h; legend(); tip(e.x); });
    chart.subscribeAction('onPaneDrag', () => legend()); chart.subscribeAction('onVisibleRangeChange', () => { if (gone || !$('k').clientWidth) return; where(); legend(); });
    // no telemóvel, um dedo a deslizar na vertical por cima do gráfico desce a página (a biblioteca ficava com o gesto). Os eixos,
    // o separador dos painéis e a mira, que aparece com o dedo parado, continuam a ser do gráfico
    let g = null; addEventListener('touchstart', e => { const t = e.touches[0]; g = e.touches.length === 1 && $('k').contains(e.target) && !root.classList.contains('cheio') ? { x: t.clientX, y: t.clientY, at: Date.now() } : null; if (!g) return;
      const m = chart.getSize('candle_pane', 'main'), b = $('k').getBoundingClientRect(), low = T().filter(drawn).slice(1).map(P => chart.getDom(paneId(P), 'main')).filter(Boolean); if (!m || g.x - b.left > m.width || low.some(d => Math.abs(d.getBoundingClientRect().top - g.y) < 14)) g = null; }, { capture: true, passive: true });
    addEventListener('touchmove', e => { if (!g) return; const t = e.touches[0], dx = Math.abs(t.clientX - g.x), dy = Math.abs(t.clientY - g.y); if (!g.page) { if (e.touches.length > 1 || Date.now() - g.at > 300 || dx > dy) { g = null; return; } if (dy > 3) g.page = true; } e.stopImmediatePropagation(); }, { capture: true, passive: true });
    // sem isto, a biblioteca tomava o gesto por um toque e deixava a mira no gráfico
    addEventListener('touchend', () => { if (g && g.page) setTimeout(() => { chart.executeAction('onCrosshairChange', null); hover = null; legend(); }, 0); g = null; }, { passive: true });
    // fora da página a largura é zero e a biblioteca perde a posição: guarda-se antes de sair e repõe-se ao voltar
    let w0 = 0; new ResizeObserver(() => { const w = $('k').clientWidth; if (!w) { gone = true; return; } chart.resize(); if (Math.abs(w - w0) > 2) { w0 = w; bars(); fit(); } else if (gone && at) { requestAnimationFrame(() => setTimeout(() => { if (!$('k').clientWidth) return; place(at); gone = false; legend(); })); return; } gone = false; where(); legend(); }).observe($('k'));
    const theme = () => { if (!H) return; CC = {}; draw(); layers(); }; new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode', 'data-estilo', 'data-oled', 'style'] });
  }
  // o zoom e a última vela à vista, para repor quando o gráfico sai da página e volta
  let at = null, gone = false; const wide = () => (chart.getSize('candle_pane', 'main') || {}).width || 1;   // guarda-se quantas velas cabem: a largura do eixo pode mudar
  const where = () => { if (!gone && C.length && $('k').clientWidth) at = { n: wide() / chart.getBarSpace().bar, last: chart.getVisibleRange().realTo - 1.5, sym: H.sym, tf: view.tf }; };
  const place = p => { if (p.sym !== H.sym || p.tf !== view.tf) return; chart.setBarSpace(wide() / p.n); chart.scrollToDataIndex(p.last); chart.resize(); };
  // põe o período escolhido a ocupar a largura toda
  function fit() {
    const s = chart.getSize('candle_pane', 'main'), w = s && s.width; if (!w || !C.length) return; const off = Math.min(90, w * 0.1); chart.setOffsetRightDistance(off); let n = 0;
    if (view.rg === '1D' || view.rg === '5D') { const d = [...new Set(C.map(b => b.d1))].slice(-RANGES[view.rg])[0]; n = C.filter(b => b.d1 >= d).length; }
    else if (view.rg) { const e = C[C.length - 1].d1, from = view.rg === 'YTD' ? e.slice(0, 4) + '-01-01' : new Date(Date.parse(e) - RANGES[view.rg] * 864e5).toISOString().slice(0, 10); n = C.filter(b => b.d1 >= from).length; }
    chart.setBarSpace(n ? Math.max(1, Math.min(50, (w - off) / n)) : 8); chart.scrollToRealTime(); setTimeout(legend, 30);
  }
  // largura fixa do eixo do preço: a que a biblioteca mede muda de um desenho para o outro, e com ela o zoom
  const axisW = () => { area.font = '12px ' + FT; const m = C.reduce((s, b) => Math.max(s, b.high), 0) * 1.2; return Math.ceil(Math.max(...[num(m, dec()), '888,8 M', '+888,88%', intra() ? 'Pré +88,88%' : ''].map(t => area.measureText(t).width))) + 14; };
  const load = () => { C = intra() ? X.intra(raw.get(rawOf(view.tf)).rows, view.tf, St.view.ext) : X.bars(H.rows, view.tf); chart.setTimezone(intra() ? zone() : 'UTC'); chart.setStyles({ yAxis: { size: axisW() } }); memo = new Map(); hover = null; chart.setSymbol({ ticker: H.sym, pricePrecision: dec(), volumePrecision: 0 }); chart.setPeriod(intra() ? { type: /h/.test(view.tf) ? 'hour' : 'minute', span: parseInt(view.tf, 10) } : { type: { D: 'day', S: 'week', M: 'month' }[view.tf], span: 1 }); chart.resetData(); };
  let ask = 0;
  async function setTf(tf, rg) {
    const me = ++ask, sym = H.sym; want = null; unmeasure();
    // enquanto as velas não chegam fica o que lá estava
    if (intra(tf)) {
      const old = raw.get(rawOf(tf)); if (!old || Date.now() - old.fetched > 60e3) { say(`A pedir as velas de ${X.TF[tf]}…`);
        try { await get(tf); } catch (e) { if (me === ask && sym === H.sym) say(`Não há velas de ${X.TF[tf]}: ${e.message}.`); return; } if (me !== ask || sym !== H.sym) return; $('say').hidden = true; if (raw.get(rawOf(tf)).stale) say('O Yahoo não respondeu: estas são as últimas velas guardadas.'); }
    }
    view = { tf, rg: rg || '' }; keepLocal(); load(); all(); setTimeout(fit, 0);
  }
  function setRange(rg) {
    // o tamanho da vela acompanha o período, para caberem todas no ecrã
    if (rg === '1D') return setTf(narrow() ? '5m' : '1m', rg); if (rg === '5D') return setTf(narrow() ? '30m' : '5m', rg);
    const e = Date.parse(H.rows[H.rows.length - 1][0]), days = Math.min(RANGES[rg] || (e - Date.parse(new Date(e).getUTCFullYear() + '-01-01')) / 864e5, (e - Date.parse(H.rows[0][0])) / 864e5), w = $('k').clientWidth || 800, room = w / 2.2;
    setTf(days * 5 / 7 <= room ? 'D' : days / 7 <= room ? 'S' : 'M', rg);
  }

  // ---------- legenda ----------
  const inLeg = n => ['ma', 'vol', 'volma', 'mult', 'corr', 'sar', 'fvg', 'cmp', 'fx'].includes(n.k) || LINED.has(n.k) || (n.k === 'avg' && avgOf(n) != null) || (n.k === 'tgt' && targets(n.side).length > 0);
  const units = (L, dim, out) => { for (const n of L) { const d = dim || !vis(n); if (n.c) units(n.c, d, out); else if (inLeg(n)) out.push([n, d]); } return out; };
  function values(n, i) {
    const c = C[i].close, say = v => `${price(v)} <small>${pct(v / c - 1)}</small>`;
    if (n.k === 'avg') return `<span class="sec" style="color:${hex(n.color)}">${say(avgOf(n))}</span>`;
    if (n.k === 'tgt') return targets(n.side).map(t => (t.v[i] == null ? '' : `<span style="color:${hex(n.color)}">${say(t.v[i])}</span>`)).join('');
    if (n.k === 'cmp') { if (same(n.sym)) return '<small>é o ativo deste gráfico</small>'; const V = series(n), z = V && baseOf(n); if (!z) return `<small>${esc(othMsg(n.sym) || 'sem preços nestas datas')}</small>`; const v = V[i]; return `<span style="color:${hex(n.color)}">${v == null ? '–' : `${pct(v / V[z.j] - 1)} <small>${num(v, v < 1 ? 4 : 2)}</small>`}</span>`; }
    if (n.k === 'fx') { const V = series(n); return V && V.some(v => v != null) ? `<span style="color:${hex(n.color)}">${fxNum(n.f, V[i])}</span>` : `<small>${esc(fxMsg(n.src))}</small>`; }
    if (n.k === 'mult' || n.k === 'corr') {
      if (!co().per) return `<small>${esc(co().msg || 'sem contas')}</small>`; const cr = (v, t, c) => `<span style="color:${hex(c)}">${v}${t ? ` <small>${t}</small>` : ''}</span>`;
      if (n.k === 'corr') return [0, 1].map(j => { const v = bandOf(n, j)[i]; return v == null ? '' : cr(price(v), num(lims(n)[j], 1) + '×', j ? n.up : n.down); }).join('') || '<small>sem valor positivo nas contas</small>';
      const v = series(n)[i], u = n.med && usual(n.m); return cr(v == null ? '–' : num(v, 1) + '×', u ? 'mediana ' + num(u.med, 1) + '×' : '', n.color);
    }
    if (LINED.has(n.k)) return [...lines(n), ...(n.k === 'macd' ? [[tech(n).h, tech(n).h[i] >= 0 ? n.up : n.down]] : [])].map(([V, k]) => `<span style="color:${hex(k)}">${unit(n, V[i])}</span>`).join('');
    if (n.k === 'sar') { const v = tech(n)[i]; return v ? `<span style="color:${hex(v.up ? n.up : n.down)}">${price(v.v)}</span>` : ''; }
    if (n.k === 'fvg') { const k = tech(n).filter(z => z.end == null).length; return `<small>${k === 1 ? '1 em aberto' : k + ' em aberto'}</small>`; }
    const v = series(n)[i]; return `<span style="color:${hex(n.color || (C[i].close >= C[i].open ? n.up : n.down))}">${X.fam(n.k) === 'vol' ? big(v) : price(v)}</span>`;
  }
  const iconBtn = (a, ic, t, c) => `<button type="button" data-a="${a}" class="${c || ''}" aria-label="${esc(t)}" title="${esc(t)}">${svg(ic)}</button>`;
  function legend() {
    if (!C.length || !chart || !root.isConnected) return; const i = Math.min(hover ?? C.length - 1, C.length - 1), d = C[i], box = $('wrap').getBoundingClientRect(), open = legOpen ?? !narrow(), out = [];
    for (const P of T()) {
      if (!drawn(P)) continue; const dom = chart.getDom(paneId(P), 'main'); if (!dom) continue; const pr = P.fam === 'price', U = units(P.c, !vis(P), []), one = view.tf === 'D' && i === C.length - 1, ch = one ? dayChg() : i ? d.close / C[i - 1].close - 1 : null, cc = ch < 0 ? 'bad' : 'good', V = St.view, q = v => `<span style="color:var(--${cc})">${price(v)}</span>`, r = chart.getVisibleRange(), f = C[Math.min(C.length - 1, Math.max(0, Math.ceil(r.realFrom ?? r.from)))];
      const head = pr ? `<div class="h"><b>${esc(H.name)}</b><span class="xw">${X.TF[view.tf]}${d.ph ? ', ' + PH[d.ph] : ''}</span>${V.ohlc ? (ohlc() ? `<span class="xw">A ${q(d.open)}</span><span class="xw">Máx ${q(d.high)}</span><span class="xw">Mín ${q(d.low)}</span>` : '') + `<span>F ${q(d.close)}</span>` : ''}${V.chg && ch != null ? `<span style="color:var(--${cc})">${pct(ch)}</span>` : ''}${V.chg && f && f !== d ? `<span class="xw" title="Desde a primeira vela que se vê">no período ${pct(d.close / f.close - 1)}</span>` : ''}</div>` : '';
      const rows = pr && !open ? '' : U.map(([n, off]) => `<div class="pli${off ? ' off' : ''}${sel === n.id ? ' sel' : ''}" data-id="${n.id}"><span>${esc(n.n)}</span>${off ? '' : values(n, i)}<div class="a">${iconBtn('eye', n.on ? 'eye' : 'no', (n.on ? 'Ocultar ' : 'Mostrar ') + n.n)}${X.MOVE.has(n.k) ? iconBtn('move', 'move', 'Mudar de faixa: ' + n.n) : ''}${iconBtn('edit', 'gear', 'Definições de ' + n.n)}${iconBtn('del', 'x', 'Tirar ' + n.n)}</div></div>`).join('');
      out.push(`<div class="pleg" style="top:${(dom.getBoundingClientRect().top - box.top + 4).toFixed(0)}px">${head}${rows}${pr && U.length ? `<button type="button" class="cl" data-a="leg" aria-expanded="${open}" aria-label="${open ? 'Encolher' : 'Abrir'} a legenda">${svg(open ? 'up' : 'open')}${open ? '' : U.length}</button>` : ''}</div>`);
    }
    const h = out.join(''); if (legend.h !== h) { legend.h = h; $('legs').innerHTML = h; } autos();
  }
  // compras, vendas e acontecimentos da vela debaixo da mira, ou de uma encostada a ela
  function tip(x) {
    const q = $('tip'), A = hover == null ? [] : flat(main()).flatMap(({ n }) => (n.k === 'ops' ? marks(n.side).map(m => ({ i: m.i, t: () => H.trade(m) })) : n.k === 'ev' ? events(n.e).map(v => ({ i: v.i, t: () => v.text })) : [])), far = A.reduce((s, m) => Math.min(s, Math.abs(m.i - hover)), 1e9), L = far * chart.getBarSpace().bar <= 7 ? A.filter(m => Math.abs(m.i - hover) === far) : []; q.hidden = !L.length; if (!L.length) return;
    q.innerHTML = L.slice(-6).map(m => esc(m.t())).join('<br><br>').replace(/\n/g, '<br>'); const w = q.offsetWidth, W = $('wrap').clientWidth; q.style.left = Math.max(4, x + 16 + w > W - 60 ? x - w - 16 : x + 16) + 'px';
  }

  // ---------- guardar, desfazer ----------
  const snap = () => JSON.stringify([own, T()]), keep = () => { hist.push(snap()); if (hist.length > 80) hist.shift(); fut = []; };
  function store() { clearTimeout(timer); timer = setTimeout(flush, 900); }
  function flush() { clearTimeout(timer); timer = 0; stash(); const o = JSON.parse(JSON.stringify({ ...St, tree: X.bare(T(), true) })), s = JSON.stringify(o); if (s === saved || !H) return; saved = s; H.save(o); }
  function back(a, b) { if (!a.length) return; b.push(snap()); const [sym, t] = JSON.parse(a.pop()), G = X.des(T());
    // o que se desfaz noutro ativo não mexe nos desenhos deste
    St.tree = t; if (sym !== own) X.des(t).c = G.c; if (sel && !find(sel)) sel = null; all(); store(); }
  let raf = 0; const draw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (!chart || !H) return; look(); sync(); legend(); requestAnimationFrame(legend); }); };
  const all = () => { autoPct(); layers(); bars(); dbar(); draw(); }, change = f => { keep(); f(); all(); store(); };
  let sayT = 0; const say = t => { const q = $('say'); q.textContent = t; q.hidden = false; clearTimeout(sayT); sayT = setTimeout(() => { q.hidden = true; }, 4000); };
  function del(id) {
    const f = find(id); if (!f) return; if (locked(id)) return say('Esta camada está bloqueada.');
    if (f.n.fam === 'price' || isPrice(f.n) || (f.n.c && X.first(f.n.c, isPrice))) return say('O preço não se apaga. Podes ocultá-lo ou mudar o tipo de gráfico, em cima.');
    if (f.n.des) return clearAll(); if (f.n.c && X.first(f.n.c, n => n.des)) return say('Este grupo tem os desenhos lá dentro: tira-os primeiro.');
    change(() => { f.L.splice(f.i, 1); X.prune(T()); if (sel === id) sel = null; }); say(`«${f.n.n}» saiu do gráfico. Podes desfazer, em cima.`);
  }
  function act(a, id) { const f = find(id); if (!f) return; if (a === 'edit') return edit(id); if (a === 'del') return del(id); if (a === 'open') { f.n.open = !f.n.open; layers(); return store(); } change(() => { if (a === 'eye') f.n.on = !f.n.on; if (a === 'lock') f.n.lock = !f.n.lock; }); }

  // ---------- painel de camadas ----------
  function layers() {
    root.classList.toggle('comlado', side); $('side').hidden = !side; if (!side || !H) return; const out = [];
    const rec = (L, lv, dim) => { for (const n of L) { if (n.des && !n.c.length) continue; const off = dim || !vis(n), on = n.on ? 'Ocultar ' : 'Mostrar ';
      out.push(`<div class="prow${n.c ? ' g' : ''}${n.id === sel ? ' sel' : ''}${off ? ' off' : ''}" role="treeitem" tabindex="0" aria-level="${lv + 1}" aria-selected="${n.id === sel}" ${n.c ? `aria-expanded="${!!n.open}"` : ''} data-id="${n.id}" style="padding-left:${lv * 15 + 4}px">${iconBtn('eye', n.on ? 'eye' : 'no', on + n.n)}${n.c ? iconBtn('open', n.open ? 'open' : 'shut', (n.open ? 'Fechar ' : 'Abrir ') + n.n) : `<i class="psw" style="background:${hex(n.color || n.up)}"></i>`}<span class="nm">${esc(n.n)}</span>${iconBtn('edit', 'gear', 'Definições de ' + n.n, 'hv')}${iconBtn('lock', 'lock', (n.lock ? 'Desbloquear ' : 'Bloquear ') + n.n, 'hv' + (n.lock ? ' on' : ''))}${n.fam === 'price' ? '' : `<span class="grip" title="Arrastar">${svg('grip')}</span>`}</div>`);
      if (n.c && n.open) rec(n.c, lv + 1, off); } };
    rec(T(), 0, false); const t = $('tree'), y = t.scrollTop, foc = t.contains(document.activeElement) && document.activeElement.dataset.id; t.innerHTML = out.join(''); t.scrollTop = y; if (foc) { const r = t.querySelector(`[data-id="${foc}"]`); if (r) r.focus(); }
    const f = sel && find(sel), no = !f || f.n.k === 'p' || locked(sel); for (const b of ['grp', 'dup', 'del']) $('side').querySelector(`[data-l="${b}"]`).disabled = no;
  }
  function layerTool(k) {
    if (k === 'x') { side = false; return all(); } const f = sel && find(sel); if (!f) return; if (k === 'del') return del(sel);
    if (k === 'dup' && X.first([f.n], n => isPrice(n) || n.des)) return say(X.first([f.n], isPrice) ? 'Só pode haver um gráfico do preço.' : 'Só pode haver um grupo de desenhos. Podes duplicar cada desenho.');
    change(() => { if (k === 'dup') { const c = X.fresh(f.n); c.n = (c.n + ' (cópia)').slice(0, 60); f.L.splice(f.i, 0, c); sel = c.id; } else { const g = X.group('Grupo novo', [f.n], { open: true, user: true }); f.L.splice(f.i, 1, g); sel = g.id; } });
  }
  function rename(row) {
    const id = row.dataset.id; if (locked(id)) return; const f = find(id), i = document.createElement('input'); i.value = f.n.n; i.maxLength = 60; i.setAttribute('aria-label', 'Nome da camada'); row.querySelector('.nm').replaceWith(i); i.focus(); i.select(); let done = false;
    const end = ok => { if (done) return; done = true; const v = i.value.trim(); if (ok && v && v !== f.n.n) change(() => { f.n.n = v; }); else layers(); };
    i.onblur = () => end(true); i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); };
  }
  function drag(e) {
    const g = e.target.closest('.grip'); if (!g) return; e.preventDefault(); const row = g.closest('.prow'), id = row.dataset.id, t = $('tree'); if (locked(id)) return say('Esta camada está bloqueada.'); row.classList.add('drag'); let to = null;
    const clr = () => t.querySelectorAll('.pre,.pos,.into').forEach(r => r.classList.remove('pre', 'pos', 'into'));
    const move = v => { clr(); to = null; const b = t.getBoundingClientRect(); if (v.clientY < b.top + 24) t.scrollTop -= 10; if (v.clientY > b.bottom - 24) t.scrollTop += 10;
      const el = document.elementFromPoint(v.clientX, v.clientY), r = el && el.closest('.prow'); if (!r || !t.contains(r)) return; const A = find(id).n, Z = find(r.dataset.id).n; if (X.find([A], Z.id)) return;
      const z = r.getBoundingClientRect(), y = (v.clientY - z.top) / z.height, pa = A.k === 'p', pz = Z.k === 'p', w = Z.c && !pa && (pz || (y > 0.25 && y < 0.75)) ? 'into' : y < 0.5 ? 'pre' : 'pos';
      if ((pa !== pz && w !== 'into') || (pa && Z.fam === 'price' && w === 'pre')) return; if (!pa && (!X.can(A, w !== 'into' && Z.des ? 'price' : X.inside(T(), Z.id)) || locked(Z.id))) return; r.classList.add(w); to = { id: Z.id, w }; };
    const evs = [['pointermove', move], ['pointerup', up], ['pointercancel', up]];
    function up() { evs.forEach(([n, f]) => removeEventListener(n, f)); clr(); if (!to) return layers(); sel = id; change(() => { const A = find(id); A.L.splice(A.i, 1); const Z = find(to.id); if (to.w === 'into') { Z.n.c.unshift(A.n); Z.n.open = true; } else Z.L.splice(Z.i + (to.w === 'pos' ? 1 : 0), 0, A.n); X.prune(T()); }); }
    evs.forEach(([n, f]) => addEventListener(n, f));
  }

  // ---------- janelas: definições de uma camada, indicadores e definições do gráfico ----------
  const COL = [['color', 'Cor', 'color']], LINE = [['w', 'Espessura', 'number', 0.5, 6, 0.5], ['dash', 'Traço', 'select', { solid: 'Contínuo', dashed: 'Tracejado', dotted: 'Pontos' }]], UD = [['up', 'Cor a subir', 'color'], ['down', 'Cor a descer', 'color']], PER = ['per', 'Período (velas)', 'number', 2, 400, 1];
  const nr = (k, t, a, b, c) => [k, t, 'number', a, b, c || 1], LEV = [nr('hi', 'Nível de cima', 1, 100), nr('lo', 'Nível de baixo', 1, 100)];
  const DATA = { cmp: [['sc', 'Mostrar', 'select', { pct: 'A partir do mesmo ponto', own: 'Na escala dele' }]], bb: [PER, nr('dev', 'Desvios', 0.1, 10, 0.1)], vwap: [['anc', 'Recomeça', 'select', { auto: 'Automático (dia ou ano)', D: 'Em cada dia', S: 'Em cada semana', M: 'Em cada mês', A: 'Em cada ano' }]], sar: [nr('stp', 'Passo', 0.001, 0.2, 0.001), nr('top', 'Máximo', 0.01, 1, 0.01)], ichi: [nr('fast', 'Linha rápida (velas)', 1, 400), nr('per', 'Linha base e deslocamento (velas)', 2, 400), nr('slow', 'Nuvem (velas)', 2, 400)],
    fvg: [nr('min', 'Tamanho mínimo (% do preço)', 0, 20, 0.05), nr('max', 'Quantas mostrar, das mais recentes', 1, 60), ['by', 'Dá-se por fechada com', 'select', { close: 'O fecho da vela', wick: 'Só a sombra' }], ['old', 'Mostrar também as que já fecharam', 'check'], ['mid', 'Linhas a 50% e 61,8%', 'check']],
    rsi: [PER, ...LEV], macd: [nr('fast', 'Média rápida (velas)', 1, 400), nr('slow', 'Média lenta (velas)', 2, 400), nr('sig', 'Sinal (velas)', 1, 100)], sto: [PER, nr('sig', 'Suavização', 1, 100), nr('dper', 'Média do sinal', 1, 100), ...LEV], atr: [PER], adx: [PER], candle: [['t', 'Tipo', 'select', { candle: 'Velas', hollow: 'Velas ocas', ohlc: 'Barras' }]], ma: [['t', 'Tipo', 'select', { sma: 'Simples', ema: 'Exponencial' }], PER], volma: [PER], mult: [['m', 'Múltiplo', 'select', X.MULT], ['med', 'Mediana do histórico', 'check']], corr: [['m', 'Múltiplo', 'select', X.MULT], ['auto', 'Usar os múltiplos habituais deste ativo', 'check'], ['lo', 'Múltiplo baixo, sem os habituais', 'number', 0.1, 1000, 0.1], ['hi', 'Múltiplo alto, sem os habituais', 'number', 0.1, 1000, 0.1], ['gr', 'Crescimento na projeção (% por ano)', 'number', -50, 100, 0.5]] };
  const EXTS = ['ext', 'Continua', 'select', { no: 'Não', r: 'Para a direita', l: 'Para a esquerda', both: 'Para os dois lados' }], FILL = ['fill', 'Preencher', 'check'];
  const dataOf = n => (n.k === 'cmp' && X.inside(T(), n.id) !== 'price' ? [] : n.k !== 'des' ? DATA[n.k] || [] : [...(n.t === 'tx' ? [['txt', 'Texto', 'area']] : []), ...(n.ext ? [EXTS] : []), ...n.pts.flatMap((p, i) => { const w = n.pts.length > 1 ? ` do ${i + 1}.º ponto` : ''; return [...(n.t === 'vl' ? [] : [['v' + i, 'Preço' + w, 'number', '', '', 'any']]), ...(n.t === 'hl' ? [] : [['d' + i, 'Dia' + w, 'date']])]; })]), styleOf = n => (n.k !== 'des' ? STYLE[n.k] || (n.color ? [...COL, ...LINE] : []) : n.t === 'tx' ? [...COL, ['size', 'Tamanho', 'number', 8, 40, 1]] : [...COL, ...LINE, ...('fill' in n && n.t !== 'fib' ? [FILL] : [])]);
  const ptOf = k => /^([vd])(\d)$/.exec(k);
  const C2 = ['color2', 'Cor do sinal', 'color'];
  const STYLE = { bb: [...COL, ...LINE, FILL], sar: [...UD, ['size', 'Tamanho', 'number', 3, 40, 1]], fvg: UD, macd: [['color', 'Cor do MACD', 'color'], C2, ...UD, ...LINE], sto: [...COL, C2, ...LINE], adx: [['color', 'Cor do ADX', 'color'], ['up', 'Cor do +DI', 'color'], ['down', 'Cor do −DI', 'color'], ...LINE], ichi: [['color', 'Cor da linha rápida', 'color'], ['color2', 'Cor da linha base', 'color'], ['color3', 'Cor dos fechos', 'color'], ['up', 'Cor da nuvem a subir', 'color'], ['down', 'Cor da nuvem a descer', 'color'], ...LINE, FILL], candle: UD, vol: UD, last: [...UD, ...LINE], line: [...COL, ...LINE, ['fill', 'Preencher por baixo', 'check']], ops: [...COL, ['size', 'Tamanho', 'number', 3, 40, 1]], corr: [['up', 'Cor de cima', 'color'], ['down', 'Cor de baixo', 'color'], ...LINE, ['fill', 'Preencher', 'check']], ev: COL, cross: COL, ax: COL, bg: [...COL, ['grad', 'Degradê', 'check'], ['color2', 'Cor em baixo', 'color']] };
  const field = (n, [k, t, ty, a, b, c], dis) => { const at = `data-n="${n.id}" data-f="${k}" ${dis || ''}`, pt = n.k === 'des' && ptOf(k); if (ty === 'area') return `<label class="ar"><span>${t}</span><textarea ${at} rows="3" maxlength="300">${esc(n[k])}</textarea></label>`; if (pt) return `<label><span>${t}</span><input type="${ty}" ${at} value="${n.pts[pt[2]][pt[1]]}" step="any" ${ty === 'date' ? 'required' : ''}></label>`; return `<label><span>${t}</span>${ty === 'select' ? `<select ${at}>${Object.entries(a).map(([v, l]) => `<option value="${v}" ${n[k] === v ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ty === 'check' ? `<input type="checkbox" ${at} ${n[k] ? 'checked' : ''}>` : ty === 'color' ? `<input type="color" ${at} value="${hex(n[k])}">` : `<input type="${ty}" ${at} value="${n[k]}" min="${a}" max="${b}" step="${c}">`}</label>`; };
  function onField(e) {
    const t = e.target, k = t.dataset.f, f = t.dataset.n && find(t.dataset.n); if (!k || !f || locked(f.n.id)) return; const v = t.type === 'checkbox' ? t.checked : /number|range/.test(t.type) ? +t.value : t.value; if (t.type === 'number' && (!t.value || (t.min && v < +t.min) || (t.max && v > +t.max))) return; const pt = f.n.k === 'des' && ptOf(k); if (t.type === 'date' && (!t.value || t.value < '1900' || t.value > '2200')) return;
    if (!t.dataset.u) { keep(); t.dataset.u = 1; } const n = f.n; if (pt) { n.pts = n.pts.map((p, i) => (i !== +pt[2] ? p : pt[1] === 'v' ? { ...p, v } : { d: v, v: p.v })); layers(); repaint(); return store(); } const auto = X.auto(n) && n.n === X.auto(n); if (k === 'm' && n.n.endsWith(X.MULT[n.m])) n.n = n.n.slice(0, -X.MULT[n.m].length) + X.MULT[v]; n[k] = X.INT.has(k) ? Math.round(v) : k === 'w' ? +v : v; if (auto) n.n = X.auto(n); memo.delete('co'); layers(); draw(); if (!e.target.closest('.pdbar')) dbar(); store();
  }
  let win = null; const head = t => `<header><b>${esc(t)}</b>${iconBtn('fechar', 'x', 'Fechar')}</header>`, tabs = (L, cur, a) => L.map(([k, t]) => `<button type="button" data-${a}="${esc(k)}" aria-pressed="${k === cur}">${esc(t)}</button>`).join('');
  const show = (cls, h) => { dlg.className = 'pgd ' + cls; dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); };
  function edit(id, tab) {
    const f = find(id); if (!f) return; const n = f.n, dis = locked(id) ? 'disabled' : '', st = styleOf(n);
    const L = [['dados', 'Dados', n.k === 'fx' ? fxBody({ ...n, at: placeOf(n) }, dis) : dataOf(n).map(q => field(n, q, dis)).join('') + (X.MOVE.has(n.k) ? `<label><span>Faixa</span><select data-mv="${id}" ${dis}><option value="">${esc(label(X.paneOf(T(), id)))}</option>${places(id).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></label>` : '')], ['estilo', 'Estilo', (['ax', 'cross', 'bg'].includes(n.k) ? '' : field(n, ['op', 'Opacidade', 'range', 0.05, 1, 0.05], dis)) + st.map(q => field(n, q, dis)).join('')], ['vis', 'Visibilidade', `<h2>Mostrar nas velas de</h2><div class="chips">${Object.entries(X.TF).map(([k, t]) => `<button type="button" data-tf="${k}" aria-pressed="${!n.tf || n.tf.includes(k)}" ${dis}>${t}</button>`).join('')}</div>`]].filter(t => t[2]);
    const cur = L.find(t => t[0] === tab) || L[0]; win = { id }; if (n.k === 'fx' && cur[0] === 'dados') win.x = { ...n, at: placeOf(n) }; show('sm', head(n.n + (dis ? ' (bloqueada)' : '')) + `<div class="ptabs">${tabs(L, cur[0], 'tab')}</div><div class="fm">${cur[2]}</div>`);
    if (n.t === 'tx' && n.k === 'des' && !tab) { const q = dlg.querySelector('textarea'); if (q) q.select(); } if (win.x) fxSay(win.x);
  }
  const M = X.MK, addTo = (mk, G) => () => change(() => { X.put(T(), mk(), G); sel = null; }), has = q => () => !!first(q);
  // [nome, categoria, explicação, juntar, já está no gráfico]
  const LIB = [
    ['Média simples', 'Técnicos', 'Média dos fechos, com o período que quiseres', addTo(() => M.ma(50, 'amber')), has(n => n.k === 'ma' && n.t === 'sma')], ['Média exponencial', 'Técnicos', 'Dá mais peso às velas recentes', addTo(() => M.ma(21, 'teal', 'ema')), has(n => n.k === 'ma' && n.t === 'ema')],
    ['Volume', 'Técnicos', 'Numa faixa por baixo, com a média de 20', () => change(() => { const p = T().find(q => q.fam === 'vol'); if (p) { p.on = true; p.c.unshift(M.volma(), M.vol()); } else T().push(X.pane('Volume', 'vol', [M.volma(), M.vol()])); }), () => T().some(p => p.fam === 'vol')], ['Volume por cima do preço', 'Técnicos', 'No fundo do gráfico do preço', addTo(() => ({ ...M.vol(), op: 0.35 })), () => !!X.first(main().c, n => n.k === 'vol')],
    ...[['FVG com Fibonacci', 'Falhas entre três velas, com linhas a 50% e 61,8%', 'fvg'], ['Bollinger', 'Média de 20 e dois desvios para cada lado', 'bb'], ['VWAP', 'Preço médio ponderado pelo volume', 'vwap']].map(([t, d, k]) => [t, 'Técnicos', d, addTo(M[k]), has(n => n.k === k)]),
    ...[['RSI', 'Força das subidas face às descidas, de 0 a 100', 'rsi'], ['MACD', 'Diferença entre duas médias, com sinal', 'macd'], ['Estocástico', 'Onde está o fecho entre o mínimo e o máximo recentes', 'sto'], ['ATR', 'Quanto o preço costuma mexer em cada vela', 'atr'], ['ADX', 'Força da tendência, com +DI e −DI', 'adx'], ['OBV', 'Volume somado nas subidas e tirado nas descidas', 'obv']].map(([t, d, k]) => [t, 'Técnicos', d + ', numa faixa por baixo', () => change(() => { const p = T().find(q => q.fam === k); if (p) { p.on = true; p.c.unshift(M[k]()); } else T().push(X.osc(k)); }), () => T().some(p => p.fam === k)]),
    ...[['SAR parabólico', 'Pontos que seguem a tendência e mudam de lado com ela', 'sar'], ['Ichimoku', 'Nuvem, linha rápida, linha base e fechos', 'ichi']].map(([t, d, k]) => [t, 'Técnicos', d, addTo(M[k]), has(n => n.k === k)]),
    ['Máximo e mínimo', 'Técnicos', 'Do período que se vê', addTo(M.hilo), has(n => n.k === 'hilo')], ['Pré-abertura e pós-fecho', 'Técnicos', 'Fundo mais escuro fora da sessão, nas velas de minutos e horas', addTo(M.sess, X.BG), has(n => n.k === 'sess')],
    ...[['pe', 'Preço a dividir pelo lucro por ação dos últimos 12 meses'], ['pfcf', 'Preço a dividir pelo fluxo de caixa livre por ação'], ['ps', 'Preço a dividir pelas vendas por ação']].map(([m, t]) => [X.MULT[m], 'Empresa', t + ', numa faixa por baixo', () => change(() => { const p = T().find(q => q.fam === 'val'), c = p ? { pe: 's1', pfcf: 'teal', ps: 'pink' }[m] : 's1'; if (p) { p.on = true; p.c.unshift(M.mult(m, c)); } else T().splice(1, 0, X.pane('Avaliação', 'val', [M.mult(m, c)])); }), () => T().some(p => p.fam === 'val' && X.first(p.c, n => n.m === m))]),
    ['P/E na faixa do volume', 'Empresa', 'Com a sua própria escala', () => change(() => { const p = T().find(q => q.fam === 'vol'); if (p) { p.on = true; p.c.unshift(M.mult('pe', 's1')); } else T().push(X.pane('Volume', 'vol', [M.mult('pe', 's1'), M.volma(), M.vol()])); }), () => T().some(p => p.fam === 'vol' && X.first(p.c, n => n.k === 'mult'))],
    ['Corredor de múltiplos', 'Empresa', 'O preço a um múltiplo baixo e a um alto, com projeção', addTo(() => M.corr('pe')), has(n => n.k === 'corr')],
    ...[['Resultados', 'Dia em que as contas foram entregues', 'res'], ['Dividendos', 'Por ação, no primeiro dia sem direito a eles', 'div'], ['Desdobramentos', 'Divisões das ações', 'spl'], ['Insiders', 'Compras e vendas em bolsa de quem dirige a empresa, no último ano', 'ins']].map(([n, t, e]) => [n, 'Empresa', t, addTo(() => M.ev(e), X.EV), has(q => q.k === 'ev' && q.e === e)]),
    ...[['Compras', 'As tuas compras deste ativo', 'ops', 'buy'], ['Vendas', 'As tuas vendas deste ativo', 'ops', 'sell'], ['Preço médio de compra', 'Das unidades que ainda tens', 'avg', 'buy'], ['Preço médio de venda', 'De todas as vendas', 'avg', 'sell']].map(([n, t, k, s]) => [n, 'A minha carteira', t, addTo(() => M[k](s), X.OPS), has(q => q.k === k && q.side === s)]),
    ['Dia em que o começaste a seguir', 'A minha carteira', 'Linha vertical, nos ativos da watchlist', addTo(M.added, X.OPS), has(n => n.k === 'added')], ['Alvos de compra', 'A minha carteira', 'Os preços-alvo de compra que definiste', addTo(() => M.tgt('buy'), X.TGT), has(n => n.k === 'tgt' && n.side === 'buy')], ['Alvos de venda', 'A minha carteira', 'Os preços-alvo de venda que definiste', addTo(() => M.tgt('sell'), X.TGT), has(n => n.k === 'tgt' && n.side === 'sell')],
  ];
  // fórmulas prontas a mudar: [nome, explicação, fórmula, formato, sítio]
  for (const [t, d, src, f, at] of [['Fórmula nova', 'Junta preço, volume, contas da empresa e outros ativos', '', 'n', 'pane'], ['Preço face ao S&P 500', 'Sobe quando o ativo rende mais do que o índice', '[Preço] / [Preço: ^GSPC] * 100', 'n', 'pane'], ['Variação do preço num ano', 'Em cada vela, face ao mesmo dia do ano anterior', 'cresc([Preço])', 'p', 'pane'], ['Volume face ao habitual', 'A dividir pela média de 20 velas', '[Volume] / media([Volume]; 20)', 'x', 'pane'],
    ['P/E a dividir pelo crescimento', 'Com o crescimento do lucro por ação num ano', '[P/E] / max(0; cresc([Lucro por ação]))', 'n', 'pane'], ['Margem líquida', 'Dos 12 meses de contas que se conheciam em cada dia', '[Margem líquida]', 'p', 'pane'], ['Preço a 20 vezes o lucro', 'Por cima do preço, com os lucros que se conheciam em cada dia', '[Lucro por ação] * 20', 'd', 'axis']]) LIB.push([t, 'Fórmulas', d, () => newFx({ n: src ? t : '', src, f, at }), () => false]);
  // as da Super Tabela também servem aqui
  const lib = () => [...LIB, ...Object.entries((H && H.own && H.own()) || {}).map(([k, d]) => [k, 'Fórmulas', 'Tua, da Super Tabela: ' + d.s, () => newFx({ n: k, src: `[${k}]`, f: Graf.FORMATS[d.f] ? d.f : 'n', at: 'pane' }), () => false])];
  const many = n => /^Média /.test(n);   // as médias podem repetir-se, com outros períodos
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); let cat = 'Favoritos', find0 = '';
  const indList = () => lib().filter(i => (find0 ? norm(i[0] + ' ' + i[2]).includes(norm(find0)) : cat === 'Favoritos' ? St.fav.includes(i[0]) : i[1] === cat)).map(i => { const h = i[4](), dis = h && !many(i[0]); return `<div class="ind"><button type="button" class="st" data-st="${esc(i[0])}" aria-pressed="${St.fav.includes(i[0])}" aria-label="Favorito: ${esc(i[0])}">${svg('star')}</button><button type="button" class="ad" data-ad="${lib().findIndex(q => q[0] === i[0] && q[2] === i[2])}" ${dis ? 'disabled' : ''}>${esc(i[0])}<small>${esc(i[2])}</small></button>${h ? '<em>No gráfico</em>' : ''}</div>`; }).join('') || `<p class="mut">${find0 ? 'Nada com esse nome.' : 'Marca com a estrela os que usas mais.'}</p>`;
  const list = () => { dlg.querySelector('.list').innerHTML = indList(); };
  function indicators() {
    find0 = ''; win = { ind: true }; show('', head('Indicadores') + `<input class="psrch" type="search" placeholder="Procurar" aria-label="Procurar indicadores"><div class="two"><div class="cats">${tabs(['Favoritos', 'Técnicos', 'Empresa', 'Fórmulas', 'A minha carteira'].map(c => [c, c]), cat, 'cat')}</div><div class="list">${indList()}</div></div>`); if (!narrow()) dlg.querySelector('.psrch').focus();
  }
  // ---------- fórmulas ----------
  const placeOf = n => (X.inside(T(), n.id) !== 'price' ? 'pane' : n.sc === 'own' ? 'own' : 'axis'), AT = { pane: 'Numa faixa por baixo', axis: 'Com o preço, na mesma escala', own: 'Com o preço, noutra escala' };
  const refList = q => { const D = defs(), a = [...new Set(['Preço', ...Graf.BARS.map(b => b.k), ...[...new Set(['^GSPC', ...cmps().map(n => n.sym)])].map(s => 'Preço: ' + s), ...Object.keys(D).filter(k => D[k].own), ...Object.keys(D)])]; return a.filter(k => norm(k).includes(norm(q || ''))).map(k => `<button type="button" class="b" data-ref="${esc(k)}">${esc(k)}</button>`).join('') || '<span class="mut">Nenhum dado com esse nome.</span>'; };
  const sel1 = (k, t, L, v, dis) => `<label><span>${t}</span><select data-x="${k}" ${dis}>${Object.entries(L).map(([a, l]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const fxBody = (x, dis = '') => `<label class="ar"><span>Fórmula</span><textarea data-x="src" rows="3" maxlength="500" spellcheck="false" placeholder="ex.: [Preço] / media([Preço]; 200)" ${dis}>${esc(x.src)}</textarea></label><p class="fxs" data-fxs aria-live="polite"></p>${sel1('f', 'Mostrar como', Graf.FORMATS, x.f, dis)}${sel1('at', 'Onde', AT, x.at, dis)}<label><span>Nome</span><input type="text" data-x="n" maxlength="60" value="${esc(x.n === x.src.slice(0, 60) ? '' : x.n)}" placeholder="A própria fórmula" ${dis}></label>${dis ? '' : `<input type="search" class="psrch" data-xq placeholder="Procurar um dado para juntar" aria-label="Procurar um dado para juntar à fórmula"><div class="chips fxl" translate="no">${refList()}</div>`}<details><summary>O que posso escrever</summary><p class="mut">Os dados vão entre [ ], com + − * / ^, parêntesis e < >. Para outro ativo escreve [Preço: SÍMBOLO], com o símbolo do Yahoo, na moeda dele. As funções separam os valores com «;»:<br>${Object.values(Graf.FN).map(f => esc(f[2])).join('<br>')}</p><p class="mut">«media» e «anterior» contam velas. Só com dados das contas lá dentro, contam trimestres. As contas são as dos 12 meses que já se conheciam em cada dia.</p></details>`;
  const fxSay = x => { const q = dlg.querySelector('[data-fxs]'); if (!q) return; const bad = x.src.trim() ? Graf.check(x.src, defs(), '', true) : '', V = !bad && x.src.trim() ? fxOf(x.src) : null, v = V && V[V.length - 1]; q.className = 'fxs' + (bad ? ' neg' : ''); q.textContent = bad ? bad + '.' : !x.src.trim() ? '' : v != null ? 'Na última vela: ' + fxNum(x.f, v) : 'Bem escrita, mas sem valor na última vela' + (V && V.some(z => z != null) ? '.' : ': ' + fxMsg(x.src) + '.'); };
  const newFx = o => { const x = { n: '', src: '', f: 'n', at: 'pane', ...o }; win = { x }; show('sm', head('Fórmula') + `<form class="fm" data-fxf>${fxBody(x)}<button type="submit" class="b pri">Juntar ao gráfico</button></form>`); fxSay(x); if (!narrow()) dlg.querySelector('textarea').focus(); };
  const setPlace = (n, at) => { const f = find(n.id); if (f) f.L.splice(f.i, 1); if (at === 'pane') { n.sc = 'axis'; T().push(X.fxPane(n)); } else { n.sc = at; X.put(T(), n); } X.prune(T()); };
  // uma fórmula nova espera pelo botão; numa que já lá está, cada mudança bem escrita entra logo no gráfico
  function fxApply(x) {
    if (win && win.x === x) fxSay(x); const f = x.id && find(x.id); if (!f || locked(x.id) || Graf.check(x.src, defs(), '', true)) return; const n = f.n, name = x.n.trim() || x.src.slice(0, 60); if (n.src === x.src && n.f === x.f && n.n === name && placeOf(n) === x.at) return;
    if (!x.kept) { keep(); x.kept = true; } const P = f.par; if (P && P.fam === 'fx' && P.n === n.n) P.n = name; Object.assign(n, { src: x.src, f: x.f, n: name }); if (placeOf(n) !== x.at) setPlace(n, x.at); all(); store();
  }
  let fxT = 0; const fxIn = t => { const x = win && win.x; if (!x) return; if (t.dataset.xq != null) { dlg.querySelector('.fxl').innerHTML = refList(t.value.trim()); return; } const auto = x.n === x.src.slice(0, 60); x[t.dataset.x] = t.value; if (t.dataset.x === 'src' && auto) x.n = ''; clearTimeout(fxT); fxT = setTimeout(() => fxApply(x), t.tagName === 'SELECT' ? 0 : 450); };
  const fxRef = k => { const t = dlg.querySelector('[data-x=src]'), a = t.selectionStart, s = '[' + k + ']'; t.value = t.value.slice(0, a) + s + t.value.slice(t.selectionEnd); t.focus(); t.setSelectionRange(a + s.length, a + s.length); fxIn(t); };
  function fxAdd() { const x = win.x, bad = Graf.check(x.src, defs(), '', true); if (bad) return fxSay(x); const n = M.fx(x.src.trim(), x.f, ['s1', 'teal', 'pink', 'amber', 'cv', 's2'].find((c, i, L) => !first(q => q.k === 'fx' && q.color === c) || i === L.length - 1)); if (x.n.trim()) n.n = x.n.trim(); change(() => { setPlace(n, x.at); sel = null; }); dlg.close(); const V = series(n); say(V && V.some(v => v != null) ? `«${n.n}» está no gráfico.` : `«${n.n}» foi juntada: ${fxMsg(n.src)}.`); }

  // ---------- comparar ----------
  const IDX = [['^GSPC', 'S&P 500'], ['^NDX', 'Nasdaq 100'], ['^STOXX', 'STOXX Europe 600'], ['^GDAXI', 'DAX'], ['URTH', 'MSCI World (ETF em dólares)'], ['BTC-USD', 'Bitcoin']], MAXCMP = 8; let cq = { t: '' };
  function cmpList() {
    const on = cmps(), t = norm(cq.t), ok = ([s, n]) => !same(s) && !on.some(c => c.sym.toUpperCase() === s.toUpperCase()) && (!t || norm(s + ' ' + n).includes(t)), row = ([s, n, e]) => `<div class="ind"><button type="button" class="ad" data-cmp="${esc(s)}" data-nm="${esc(n)}" ${on.length >= MAXCMP ? 'disabled' : ''}>${esc(n)}<small>${esc(s + (e ? ', ' + e : ''))}</small></button></div>`;
    const part = (h, L) => (L.length ? `<h2>${h}</h2>${L.join('')}` : ''), mine = (H.peers ? H.peers() : []).filter(p => !IDX.some(i => i[0] === p[0]));
    return part('No gráfico', on.map(n => `<div class="ind on"><i class="psw" style="background:${hex(n.color)}"></i><span class="ad">${esc(n.n)}<small>${esc(n.sym)}</small></span>${`<button type="button" data-cx="${n.id}" aria-label="Tirar ${esc(n.n)}" title="Tirar">${svg('x')}</button>`}</div>`)) + (on.length >= MAXCMP ? `<p class="mut">No máximo ${MAXCMP} comparações.</p>` : '')
      + (cq.busy ? '<p class="mut">A procurar no Yahoo…</p>' : cq.R ? part('No Yahoo', cq.R.map(x => [x.symbol, x.name, x.exchange]).filter(x => !same(x[0]) && !on.some(c => c.sym === x[0])).map(row)) || `<p class="mut">${esc(cq.err || 'O Yahoo não encontrou mais nada com esse texto.')}</p>` : '') + part('Índices e outros', IDX.filter(ok).map(row)) + part('Os teus ativos', mine.filter(ok).map(row)) + (cq.t && !cq.R && !cq.busy ? '<p class="mut">Carrega em Enter para procurar no Yahoo.</p>' : '');
  }
  const cmpDraw = () => { const q = dlg.querySelector('.cmpl'); if (q) q.innerHTML = cmpList(); };
  function compare() { cq = { t: '' }; win = { cmp: true }; show('sm', head('Comparar') + `<form data-cq><input class="psrch" type="search" placeholder="Nome ou símbolo" aria-label="Procurar um ativo ou índice" enterkeyhint="search" autocomplete="off"></form><div class="list cmpl">${cmpList()}</div><p class="mut cmpn">Todas partem do mesmo ponto, na primeira vela à vista. Cada ativo conta na moeda dele, sem dividendos.</p>`); if (!narrow()) dlg.querySelector('.psrch').focus(); }
  async function cmpFind() { const t = cq.t; if (!t) return; const me = cq = { t, busy: true }; cmpDraw(); try { me.R = await H.find(t); } catch (e) { me.R = []; me.err = e.message; } me.busy = false; if (cq === me) cmpDraw(); }
  const cmpAdd = (sym, name) => { const L = ['s2', 'amber', 'pink', 'teal', 'cv', 's1', 'good', 'bad'], had = cmps(); change(() => { X.put(T(), M.cmp(sym, L.find(c => !had.some(n => n.color === c)) || 's2', name.slice(0, 60))); sel = null; }); cmpDraw(); };
  const PARTS = [['Linha do preço atual', M.last, '', n => n.k === 'last'], ['Máximo e mínimo do que se vê', M.hilo, '', n => n.k === 'hilo'], ['Eixo do preço', () => M.ax('y'), X.BG, n => n.ax === 'y'], ['Eixo do tempo', () => M.ax('x'), X.BG, n => n.ax === 'x'], ['Linhas horizontais', () => M.grid('h'), X.BG, n => n.dir === 'h'], ['Linhas verticais', () => M.grid('v'), X.BG, n => n.dir === 'v'], ['Mira', M.cross, X.BG, n => n.k === 'cross']];
  function config(tab) {
    tab = tab || 'Preço'; const sw = (k, t) => `<label><span>${t}</span><input type="checkbox" data-v="${k}" ${St.view[k] ? 'checked' : ''}></label>`, part = t => { const i = PARTS.findIndex(p => p[0] === t), f = first(PARTS[i][3]); return `<label><span>${t}</span><input type="checkbox" data-part="${i}" ${f && f.n.on ? 'checked' : ''}></label>`; }, of = (q, L) => { const f = first(q); return f ? L.map(z => field(f.n, z, locked(f.n.id) ? 'disabled' : '')).join('') : ''; }, m = first(isPrice);
    const S = { Preço: () => of(isPrice, [...(DATA[m.n.k] || []), ...STYLE[m.n.k]]), Sessão: () => sw('ext', 'Mostrar a pré-abertura e o pós-fecho') + sw('exch', 'Horas da bolsa, em vez das de cá') + of(n => n.k === 'sess', [['color', 'Cor do fundo fora da sessão', 'color'], ['op', 'Opacidade', 'range', 0.05, 1, 0.05]]) + '<p class="mut">Só nas velas de minutos e horas. Nem todos os ativos têm preços fora da sessão.</p>', Legenda: () => sw('ohlc', 'Abertura, máximo, mínimo e fecho') + sw('chg', 'Variação') + sw('tags', 'Etiquetas à direita'), Escalas: () => sw('log', 'Escala logarítmica') + sw('pct', 'Eixo em percentagem') + sw('all', 'Ajustar a escala também às médias e aos alvos') + ['Linha do preço atual', 'Máximo e mínimo do que se vê', 'Eixo do preço', 'Eixo do tempo'].map(part).join(''), Fundo: () => of(n => n.k === 'bg', STYLE.bg) + '<h2>Grelha e mira</h2>' + part('Linhas horizontais') + of(n => n.dir === 'h', [['color', 'Cor das horizontais', 'color']]) + part('Linhas verticais') + of(n => n.dir === 'v', [['color', 'Cor das verticais', 'color']]) + part('Mira') };
    win = { cfg: tab }; show('', head('Definições do gráfico') + `<div class="two"><div class="cats">${tabs(Object.keys(S).map(k => [k, k]), tab, 'cfg')}</div><div class="fm">${S[tab]()}</div></div>`);
  }
  const setView = (k, v) => { St.view[k] = v; if (k === 'log' || k === 'pct') { if (v) St.view[k === 'log' ? 'pct' : 'log'] = false; setAxis(); } if ((k === 'ext' || k === 'exch') && intra()) { load(); setTimeout(fit, 0); } all(); store(); };
  function dialogEvents() {
    dlg = document.createElement('dialog'); document.body.append(dlg); dlg.addEventListener('close', () => { win = null; if (H) all(); }); addEventListener('hashchange', () => dlg.close());
    dlg.addEventListener('input', e => { if (e.target.dataset.x || e.target.dataset.xq != null) return fxIn(e.target); if (win && win.cmp) { cq = { t: e.target.value.trim() }; return cmpDraw(); } if (e.target.matches('.psrch')) { find0 = e.target.value.trim(); list(); } else onField(e); });
    dlg.addEventListener('change', e => { const d = e.target.dataset; if (d.mv && e.target.value) { moveTo(d.mv, e.target.value); return edit(d.mv, 'dados'); } if (d.v) { setView(d.v, e.target.checked); for (const k of ['log', 'pct']) { const q = dlg.querySelector(`[data-v=${k}]`); if (q) q.checked = St.view[k]; } } if (d.part != null) { const p = PARTS[+d.part], f = first(p[3]); change(() => { if (f) f.n.on = e.target.checked; else X.put(T(), p[1](), p[2]); }); } });
    dlg.addEventListener('submit', e => { e.preventDefault(); if (e.target.dataset.cq != null) return cmpFind(); if (e.target.dataset.fxf != null) return fxAdd(); const v = dlg.querySelector('[name=nome]').value.trim().slice(0, 60); if (!v) return; St.mine[v] = X.bare(T()); store(); dlg.close(); say(`Modelo «${v}» guardado.`); });
    dlg.addEventListener('click', e => { if (e.target === dlg) return dlg.close(); const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.a === 'fechar') dlg.close(); if (d.ref) fxRef(d.ref); if (d.cmp) cmpAdd(d.cmp, d.nm); if (d.cx) { del(d.cx); cmpDraw(); } if (d.tab) edit(win.id, d.tab); if (d.cfg) config(d.cfg);
      if (d.tf) { const n = find(win.id).n; change(() => { const A = new Set(n.tf || Object.keys(X.TF)); if (A.has(d.tf)) A.delete(d.tf); else A.add(d.tf); if (A.size === Object.keys(X.TF).length) delete n.tf; else n.tf = [...A]; }); edit(win.id, 'vis'); }
      if (d.cat) { cat = d.cat; find0 = ''; dlg.querySelector('.psrch').value = ''; for (const c of b.parentNode.children) c.setAttribute('aria-pressed', c === b); list(); }
      if (d.st) { St.fav = St.fav.includes(d.st) ? St.fav.filter(f => f !== d.st) : [...St.fav, d.st]; list(); store(); }
      if (d.ad) { const I = lib()[+d.ad]; I[3](); if (I[1] === 'Fórmulas') return; list(); say(I[1] === 'Empresa' && !/^(D|Insiders)/.test(I[0]) && !co().per ? `«${I[0]}» foi juntado. ${co().msg || 'A pedir as contas…'}` : `«${I[0]}» está no gráfico.`); } });
  }

  // ---------- barras e menus ----------
  const TYPES = [['Velas', 'candle'], ['Velas ocas', 'hollow'], ['Barras', 'ohlc'], ['Linha', 'line'], ['Área', 'area']], typeNow = () => { const f = first(isPrice); return f.n.k === 'candle' ? f.n.t : f.n.fill ? 'area' : 'line'; };
  const setType = t => change(() => { const f = first(isPrice), n = t === 'line' || t === 'area' ? M.line(t === 'area') : M.candle(t); if (f.n.k === n.k) { f.n.t = n.t; if (n.k === 'line') f.n.fill = n.fill; if (['Linha', 'Área'].includes(f.n.n)) f.n.n = n.n; f.n.on = true; } else f.L.splice(f.i, 1, n); });
  const apply = (name, f) => { change(() => { St.tree = X.withDes(f(), X.des(T())); sel = null; }); say(`Modelo «${name}» aplicado. Podes desfazer, em cima.`); };
  // para onde uma camada pode ir: [id do painel ou 'new', nome]. Sozinha no painel dela, uma faixa nova não mudava nada
  const places = id => { const P = X.paneOf(T(), id); let k = 0; X.walk(P.c, n => { if (!n.c) k++; }); return [...T().filter(p => p !== P).map(p => [p.id, label(p)]), ...(P.fam !== 'price' && k < 2 ? [] : [['new', 'Faixa nova']])]; };
  function moveTo(id, to) { if (locked(id)) return say('Esta camada está bloqueada.'); const n = find(id).n; change(() => { X.move(T(), id, to); }); say(`«${n.n}» mudou de faixa. Podes desfazer, em cima.`); }
  const moveMenu = (b, id) => pop(b, [{ t: 'Mudar para a faixa' }, ...places(id).map(([k, t]) => ({ t, ic: k === 'new' ? 'plus' : 'line', act: () => moveTo(id, k) }))]);
  let popBtn = null; const shut = () => { $('pop').hidden = true; if (popBtn) popBtn.setAttribute('aria-expanded', 'false'); popBtn = null; };
  function pop(b, L, side) {
    if (popBtn === b) return shut(); shut(); popBtn = b; b.setAttribute('aria-expanded', 'true'); const q = $('pop');
    q.innerHTML = L.map((i, j) => (i.act ? `<div class="pi"><button type="button" role="menuitem" data-j="${j}">${i.ic ? svg(i.ic) : ''}<span>${esc(i.t)}</span></button>${i.del ? `<button type="button" data-d="${j}" aria-label="Apagar o modelo ${esc(i.t)}">${svg('del')}</button>` : ''}</div>` : `<p>${esc(i.t)}</p>`)).join(''); q.hidden = false;
    const c = root.getBoundingClientRect(), r = b.getBoundingClientRect(); q.style.left = Math.max(6, Math.min(c.width - q.offsetWidth - 8, r.left - c.left)) + 'px'; q.style.top = r.bottom - c.top + 6 + 'px'; if (side) { q.style.left = r.right - c.left + 6 + 'px'; q.style.top = Math.max(6, Math.min(c.height - q.offsetHeight - 8, r.top - c.top)) + 'px'; }
    q.onclick = e => { const go = e.target.closest('[data-j]'), rm = e.target.closest('[data-d]'); if (go) { shut(); L[+go.dataset.j].act(); } else if (rm) { shut(); L[+rm.dataset.d].del(); } };
  }
  const models = b => pop(b, [{ t: 'Prontos' }, ...Object.keys(X.TPL).map(k => ({ t: k, act: () => apply(k, X.TPL[k]) })), ...(Object.keys(St.mine).length ? [{ t: 'Os teus' }] : []), ...Object.keys(St.mine).map(k => ({ t: k, act: () => apply(k, () => St.mine[k].map(X.fresh)), del: () => { if (!confirm(`Apagar o modelo «${k}»?`)) return; delete St.mine[k]; store(); } })), { t: 'Guardar' }, { t: 'Guardar este gráfico como modelo', act: () => { win = { mod: true }; show('sm', head('Guardar modelo') + '<form class="fm"><label><span>Nome</span><input type="text" name="nome" maxlength="60" required></label><p class="mut">Guarda as camadas, as cores e os indicadores. Um nome que já existe é substituído.</p><button type="submit" class="b pri">Guardar</button></form>'); dlg.querySelector('[name=nome]').focus(); } }]);
  const RAIL = [['tr', 'ray', 'hl', 'vl'], ['ch'], ['fib'], ['rect'], ['tx'], ['me']], last = RAIL.map(L => L[0]), KEY = { tr: 'T', hl: 'H', vl: 'V', fib: 'F' };
  function railGo(b) {
    const k = b.dataset.r, G = X.des(T()); if (k === 'cur') return setTool(null); if (k === 'clear') return clearAll(); if (k === 'mag' || k === 'more') return setView(k, !St.view[k]); if (k === 'lock' || k === 'hide') return change(() => { if (k === 'lock') G.lock = !G.lock; else G.on = !G.on; });
    const L = RAIL[+k[1]]; if (L.length === 1) return setTool(tool === L[0] ? null : L[0]); pop(b, L.map(t => ({ t: X.DRAW[t][0] + (KEY[t] ? `  (Alt+${KEY[t]})` : ''), ic: t, act: () => { last[+k[1]] = t; setTool(t); } })), true);
  }
  function bars() {
    if (!H || !St) return; const n = narrow(), b = (id, ic, t, x, l) => `<button type="button" data-t="${id}" title="${t}" aria-label="${t}" ${x || ''}>${svg(ic)}${l && !n ? `<span>${l}</span>` : ''}</button>`;
    const top = `<b class="sym">${esc(H.sym)}</b>${b('cmp', 'plus', 'Comparar com outros ativos', 'aria-haspopup="dialog"')}<i></i><button type="button" data-t="tf" class="car" title="Velas de minutos e horas" aria-label="Velas de minutos e horas${intra() ? ': ' + X.TF[view.tf] : ''}" aria-haspopup="menu" aria-pressed="${intra()}">${intra() ? view.tf : 'min'}${svg('open')}</button>${['D', 'S', 'M'].map(k => `<button type="button" data-tf="${k}" aria-pressed="${k === view.tf}" aria-label="Velas de ${X.TF[k]}">${k === 'S' ? 'S' : k}</button>`).join('')}<i></i>${b('type', typeNow(), 'Tipo de gráfico', 'aria-haspopup="menu"')}<i></i>${b('ind', 'fx', 'Indicadores', '', 'Indicadores')}${b('tpl', 'tpl', 'Modelos', 'aria-haspopup="menu"')}${b('tgt', 'alvo', 'Preços-alvo', '', 'Preços-alvo')}<i></i>${b('undo', 'undo', 'Desfazer', hist.length ? '' : 'disabled')}${b('redo', 'redo', 'Refazer', fut.length ? '' : 'disabled')}${n ? b('pen', 'pen', 'Desenhar', `aria-pressed="${railOn}"`) : ''}<span class="sp"></span>${b('lay', 'lay', 'Camadas', `aria-pressed="${side}"`)}${b('cfg', 'gear', 'Definições do gráfico')}${b('full', 'full', root.classList.contains('cheio') ? 'Sair do ecrã inteiro' : 'Ecrã inteiro', `aria-pressed="${root.classList.contains('cheio')}"`)}`;
    const bot = Object.keys(RANGES).map(k => `<button type="button" data-rg="${k}" aria-pressed="${k === view.rg}">${k}</button>`).join('') + `<span class="sp"></span>${outside() ? `<button type="button" data-v="ext" aria-pressed="${St.view.ext}" title="Mostrar a pré-abertura e o pós-fecho">Pré/pós</button>` : ''}<button type="button" data-v="all" aria-pressed="${!St.view.all}" title="A escala segue só o preço, e não as médias e os alvos">Só preço</button><button type="button" data-v="pct" aria-pressed="${St.view.pct}" title="Eixo em percentagem, desde a primeira vela que se vê" aria-label="Eixo em percentagem">%</button><button type="button" data-v="log" aria-pressed="${St.view.log}" title="Escala logarítmica">log</button>`;
    const G = X.des(T()), R = (k, ic, t, on, x) => `<button type="button" data-r="${k}" title="${t}" aria-label="${t}" aria-pressed="${!!on}" ${x || ''}>${svg(ic)}</button>`, none = G.c.length ? '' : 'disabled';
    const rail = R('cur', 'cross', 'Mira', !tool) + RAIL.map((L, i) => { const t = L.includes(tool) ? tool : last[i]; return R('g' + i, t, L.length > 1 ? 'Linhas: ' + X.DRAW[t][0] : X.DRAW[t][0] + (KEY[t] ? ` (Alt+${KEY[t]})` : t === 'me' ? ' (medição rápida: Shift + clique)' : ''), L.includes(tool), L.length > 1 ? 'class="mo" aria-haspopup="menu"' : ''); }).join('') + '<i></i>' + R('mag', 'mag', 'Íman: prende os desenhos às velas', St.view.mag) + R('more', 'pen', 'Continuar a desenhar', St.view.more) + R('lock', 'lock', G.lock ? 'Desbloquear os desenhos' : 'Bloquear os desenhos', G.lock, none) + R('hide', G.on ? 'eye' : 'no', G.on ? 'Ocultar os desenhos' : 'Mostrar os desenhos', !G.on, none) + '<i></i>' + R('clear', 'del', 'Apagar os desenhos deste ativo', false, none);
    $('rail').hidden = n && !railOn;
    for (const [k, h] of [['top', top], ['bot', bot], ['rail', rail]]) { const q = $(k); if (q.h === h) continue; q.h = h; const x = q.scrollLeft, f = q.contains(document.activeElement) && Object.entries(document.activeElement.dataset)[0]; q.innerHTML = h; q.scrollLeft = x; if (f) { const e = q.querySelector(`[data-${f[0]}="${f[1]}"]`); if (e) e.focus(); } }
  }
  const full = v => { root.classList.toggle('cheio', v); bars(); };
  function build() {
    root = document.createElement('div'); root.className = 'pg';
    root.innerHTML = `<div class="pbar" data-p="top" role="toolbar" aria-label="Gráfico"></div><div class="prail" data-p="rail" role="toolbar" aria-label="Desenhos" aria-orientation="vertical"></div><div class="pwrap" data-p="wrap"><div class="pk" data-p="k"></div><div class="pdbar" data-p="dbar" role="toolbar" aria-label="Desenho escolhido" hidden></div><div data-p="legs"></div><div class="pautos" data-p="autos"></div><div class="ptip" data-p="tip" hidden></div><div class="psay" data-p="say" role="status" hidden></div></div>
      <div class="pside" data-p="side" hidden><header><b>Camadas</b>${[['grp', 'Agrupar'], ['dup', 'Duplicar'], ['del', 'Apagar'], ['x', 'Fechar']].map(([k, t]) => `<button type="button" data-l="${k}" title="${t}" aria-label="${t}">${svg(k)}</button>`).join('')}</header><div class="ptree" data-p="tree" role="tree" aria-label="Camadas"></div></div><div class="pbar bot" data-p="bot" role="toolbar" aria-label="Período e escala"></div><div class="ppop" data-p="pop" role="menu" hidden></div>`;
    $('top').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tf) return setTf(b.dataset.tf);
      ({ tf: () => pop(b, Object.entries(X.INTRA).map(([k, t]) => ({ t, act: () => setTf(k) }))), type: () => pop(b, TYPES.map(([t, k]) => ({ t, ic: k, act: () => setType(k) }))), ind: indicators, cmp: compare, tpl: () => models(b), tgt: () => H.editTargets(), pen: () => { railOn = !railOn; if (!railOn && tool) setTool(null); bars(); }, undo: () => back(hist, fut), redo: () => back(fut, hist), lay: () => { side = !side; all(); }, cfg: () => config(), full: () => full(!root.classList.contains('cheio')) })[b.dataset.t](); };
    $('rail').onclick = e => { const b = e.target.closest('button'); if (b) railGo(b); };
    $('dbar').addEventListener('input', onField); $('dbar').onclick = e => { const b = e.target.closest('[data-a]'), n = isDes(sel); if (!b || !n) return; if (b.dataset.a === 'alvo') return toTarget(n); if (b.dataset.a === 'lock' && !n.lock && locked(n.id)) return say('Todos os desenhos estão bloqueados. Desbloqueia-os na barra da esquerda.'); act(b.dataset.a, n.id); };
    $('bot').onclick = e => { const d = e.target.dataset; if (d.rg) setRange(d.rg); if (d.v) setView(d.v, !St.view[d.v]); };
    $('legs').onclick = e => { const b = e.target.closest('[data-a]'), r = e.target.closest('.pli'); if (b && b.dataset.a === 'leg') { legOpen = !(legOpen ?? !narrow()); keepLocal(); return legend(); } if (!r) return; if (b && b.dataset.a === 'move') return moveMenu(b, r.dataset.id); if (b) return act(b.dataset.a, r.dataset.id); sel = sel === r.dataset.id ? null : r.dataset.id; layers(); legend(); dbar(); repaint(); };
    $('autos').onclick = e => { const b = e.target.closest('button'), P = b && T().find(p => p.id === b.dataset.au), y = P && yOf(P); if (!y) return; y.setAutoCalcTickFlag(!y.getAutoCalcTickFlag()); chart.resize(); autos(); };
    // arrastar o eixo pára a escala, e dois cliques nele voltam à automática
    for (const t of ['pointerup', 'pointermove', 'wheel', 'dblclick']) $('k').addEventListener(t, e => { if (t !== 'pointermove' || e.buttons) setTimeout(autos, 0); }, { passive: true });
    $('legs').ondblclick = e => { const r = e.target.closest('.pli'); if (r && !e.target.closest('button')) edit(r.dataset.id); };
    $('side').querySelector('header').onclick = e => { const b = e.target.closest('[data-l]'); if (b) layerTool(b.dataset.l); };
    const t = $('tree'); t.onclick = e => { const r = e.target.closest('.prow'), b = e.target.closest('[data-a]'); if (!r || e.target.tagName === 'INPUT') return; if (b) return act(b.dataset.a, r.dataset.id); if (sel !== r.dataset.id) pick(r.dataset.id); };
    t.ondblclick = e => { const r = e.target.closest('.prow'); if (r && e.target.classList.contains('nm')) rename(r); }; t.addEventListener('pointerdown', drag);
    t.onkeydown = e => { const r = e.target; if (!r.classList.contains('prow')) return; const id = r.dataset.id, near = { ArrowDown: r.nextElementSibling, ArrowUp: r.previousElementSibling }[e.key]; if (near) near.focus(); else if (e.key === 'Enter') edit(id); else if (e.key === ' ') act('eye', id); else if (e.key === 'F2') rename(r); else if (e.key === 'Delete') del(id); else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && find(id).n.c && !!find(id).n.open === (e.key === 'ArrowLeft')) act('open', id); else return; e.preventDefault(); };
    document.addEventListener('pointerdown', e => { if (popBtn && !e.target.closest('.ppop') && !popBtn.contains(e.target)) shut(); });
    document.addEventListener('keydown', e => { if (!root.isConnected || dlg.open || document.querySelector('.modal') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) back(fut, hist); else back(hist, fut); } const key = e.altKey && !e.ctrlKey && !e.metaKey && Object.keys(KEY).find(t => e.code === 'Key' + KEY[t]); if (key) { e.preventDefault(); return setTool(key); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && isDes(sel) && !e.target.closest('.prow')) { e.preventDefault(); return del(sel); }
      if (e.key === 'Escape') { if (popBtn) shut(); else if (unmeasure()) return; else if (tool) setTool(null); else if (isDes(sel)) pick(null); else if (root.classList.contains('cheio')) full(false); } });
    addEventListener('pagehide', () => { if (timer) flush(); }); gestures(); dialogEvents();
  }

  window.Grafico = {
    // Põe o gráfico no elemento host. o: { sym, name, rows (por dia, ver Velas.bars), candles (há abertura, máximo e mínimo),
    // trades (Invest.tradeMarks), trade(m) → texto, targets: [{ side, name, step, at(dia, último) }], added,
    // events: { div, spl, ins } e company() → { per(dia), res } ou { msg }, com acontecimentos { date, text, color? }, intraday(tamanho) → promessa com { rows, tz, fetched }, other(símbolo, tamanho ou 'D') → promessa com { rows }, peers() → [[símbolo, nome], ...], find(texto) → promessa com o que o Yahoo encontrou,
    // own() → as fórmulas da Super Tabela, saved (settings.chart), save(o), editTargets(), hidden(),
    // newTarget({ side, px, g }): abre os alvos com mais um, splitsAfter(dia): por quanto se dividiram as ações desde esse dia }
    show(host, o) {
      if (!root) build(); const other = !H || H.sym !== o.sym, was = H; if (St) { stash(); if (other) unmeasure(); if (other && tool) setTool(null); } H = o; const s = JSON.stringify(o.saved || null);
      // as definições mudaram noutra página (ou é a primeira vez)
      if (!St || (!timer && s !== saved)) { St = X.clean(o.saved); own = ''; saved = s; hist = []; fut = []; sel = null; nCmp = null; setAxis(); }
      if (own !== o.sym) { bring(o.sym); if (sel && !find(sel)) sel = null; } adjust();
      if (other) { raw.clear(); ask++; if (intra()) { want = { ...view }; view = { tf: 'D', rg: '1A' }; } }
      if (other && was) { full(false); shut(); hover = null; $('tip').hidden = true; } host.replaceChildren(root); if (!chart) { init(); setAxis(); }
      // só volta a carregar as velas se mudaram, para não perder o zoom
      const z = o.rows[o.rows.length - 1], k = JSON.stringify([o.sym, o.rows.length, o.rows[0], z, o.candles]), first0 = !was, w = want;
      if (k !== sig) { sig = k; if (first0 && view.rg) setRange(view.rg); else if (other || !intra()) { load(); all(); if (other || view.rg) setTimeout(fit, 0); } else { memo = new Map(); all(); } } else { memo = new Map(); all(); }
      // as últimas velas usadas eram de minutos ou horas
      if (w && other) setTf(w.tf, w.rg);
    },
    // botão «voltar» da app de telemóvel: fecha o que estiver aberto por cima
    back() { if (dlg && dlg.open) { dlg.close(); return true; } if (!root || !root.isConnected) return false; if (popBtn) { shut(); return true; } if (unmeasure()) return true; if (tool) { setTool(null); return true; } if (side && narrow()) { side = false; all(); return true; } if (root.classList.contains('cheio')) { full(false); return true; } return false; },
  };
})();
