'use strict';
// Gráfico de preço: velas de dia, semana e mês, médias, e a árvore de camadas guardada nas definições.
const test = require('node:test');
const assert = require('node:assert');
const Velas = require('../public/velas.js');
const day = i => new Date(Date.parse('2024-01-01') + i * 864e5).toISOString().slice(0, 10), days = n => Array.from({ length: n }, (_, i) => [day(i), i + 1, i + 3, i, i + 2, 10]);

test('velas por dia, semana e mês, com o volume somado', () => {
  assert.strictEqual(Velas.bars(days(30), 'D').length, 30);
  const w = Velas.bars(days(140), 'S'); assert.strictEqual(w.length, 20);
  assert.deepStrictEqual(w[0], { timestamp: Date.parse('2024-01-01'), d0: '2024-01-01', d1: '2024-01-07', open: 1, high: 9, low: 0, close: 8, volume: 70 });
  const m = Velas.bars(days(60), 'M'); assert.deepStrictEqual([m.length, m[1].d0, m[1].d1], [2, '2024-02-01', '2024-02-29']);
  assert.deepStrictEqual(Velas.bars([], 'D'), []);
  // um dia cai na vela que o contém; antes da primeira, em nenhuma
  assert.deepStrictEqual(['2023-12-31', '2024-01-01', '2024-01-10', '2030-01-01'].map(d => Velas.at(w, d)), [null, 0, 1, 19]);
});

test('os fechos completam as velas, e o preço mais recente entra na última', () => {
  const rows = [['2024-01-03', 10, 12, 9, 11, 5], ['2024-01-04', 11, 13, 10, 12, 6]];
  const L = Velas.merge(rows, [['2024-01-02', 8], ['2024-01-03', 11], ['2024-01-04', 14], ['2024-01-05', 15]]);
  assert.deepStrictEqual(L, [['2024-01-02', 8, 8, 8, 8, 0], rows[0], ['2024-01-04', 11, 14, 10, 14, 6], ['2024-01-05', 15, 15, 15, 15, 0]]);
  assert.deepStrictEqual(Velas.merge([], [['2024-01-02', 8]]), [['2024-01-02', 8, 8, 8, 8, 0]]); assert.deepStrictEqual(Velas.merge(null, null), []);
});

test('média simples e exponencial', () => {
  assert.deepStrictEqual(Velas.sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
  assert.deepStrictEqual(Velas.ema([1, 2, 3, 8], 3), [null, null, 2, 5]);
  assert.deepStrictEqual(Velas.sma([1, 2], 3), [null, null]);
});

test('os modelos guardam-se e voltam iguais', () => {
  for (const [k, f] of Object.entries(Velas.TPL)) { const t = f(); assert.deepStrictEqual(Velas.cleanTree(JSON.parse(JSON.stringify(t))), t, k); }
  const a = Velas.clean(null); assert.strictEqual(a.tree[0].fam, 'price'); assert.deepStrictEqual(a.mine, {});
});

test('definições estragadas não entram no gráfico', () => {
  const bad = { v: 3, tree: [{ k: 'p', fam: 'price', n: 'Preço', c: [{ k: 'ma', per: 9999, color: 'red;background:url(x)', n: '<b>', id: '"x' }, { k: 'inventado' }, { k: 'grid', dir: 'z' }, { k: 'constructor' }, { k: 'g', n: 'G', c: [{ k: 'ops', side: 'sell', op: 5 }] }, null] }, { k: 'p', fam: 'vol', c: [{ k: 'candle' }, { k: 'vol' }] }, { k: 'p', fam: 'vol', c: [] }], view: { log: 'sim', all: true }, mine: { a: [], b: 3 }, fav: 'x' };
  const o = Velas.clean(bad), P = o.tree[0], des = P.c.shift(), kinds = P.c.map(n => n.k);
  assert.deepStrictEqual([des.des, des.c], [true, []]);   // o grupo dos desenhos existe sempre
  assert.deepStrictEqual(kinds, ['ma', 'g', 'candle']);   // sem preço, junta-se as velas
  assert.deepStrictEqual([P.c[0].per, P.c[0].color, /^\w+$/.test(P.c[0].id), P.c[1].c[0].op], [50, 's1', true, 1]);
  assert.deepStrictEqual([o.tree.length, o.tree[1].c.map(n => n.k)], [2, ['vol']]);
  assert.deepStrictEqual([o.view.log, o.view.all, o.mine, o.fav], [false, true, {}, Velas.FAV]);
  assert.strictEqual(Velas.cleanTree([{ k: 'p', fam: 'vol', c: [] }]), null); assert.strictEqual(Velas.cleanTree('x'), null);
});

test('juntar, encontrar, bloquear e arrumar camadas', () => {
  const T = Velas.TPL.Simples(), L = T[0].c, ma = Velas.MK.ma(20, 's1'); Velas.put(T, ma);
  assert.strictEqual(L[2], ma);   // por baixo das operações e dos alvos, por cima do preço
  L.splice(0, 1); Velas.put(T, Velas.MK.ops('buy'), Velas.OPS); assert.deepStrictEqual([L[0].n, L[0].c.length], [Velas.OPS, 1]);
  const id = L[0].c[0].id; assert.strictEqual(Velas.locked(T, id), false); L[0].lock = true; assert.strictEqual(Velas.locked(T, id), true);
  assert.strictEqual(Velas.paneOf(T, id), T[0]);
  const c = Velas.fresh(L[0]); assert.notStrictEqual(c.c[0].id, id);
  L[0].c = []; L.push(Velas.group('Meu', [], { user: true })); Velas.prune(T); assert.deepStrictEqual([Velas.first(T, n => n.n === Velas.OPS), !!Velas.first(T, n => n.n === 'Meu')], [null, true]);
});

// 2 dias: uma vela antes da abertura, seis de sessão e uma depois do fecho, de hora a hora
const hours = ['2026-01-05', '2026-01-06'].flatMap((d, k) => Array.from({ length: 8 }, (_, i) => { const p = 100 + k * 10 + i; return [Date.parse(d + 'T13:00:00Z') / 1000 + i * 3600, d, p, p + 1, p - 1, p + 0.5, 10, i === 0 ? 1 : i === 7 ? 2 : 0]; }));
test('velas de horas, com e sem a pré-abertura e o pós-fecho', () => {
  assert.strictEqual(Velas.intra(hours, '1h', true).length, 16); assert.ok(Velas.intra(hours, '1h', false).every(b => !b.ph));
  const f = Velas.intra(hours, '4h', true); assert.deepStrictEqual(f.map(b => [b.d0, b.ph, b.volume]).slice(0, 4), [['2026-01-05', 1, 10], ['2026-01-05', 0, 40], ['2026-01-05', 0, 20], ['2026-01-05', 2, 10]]);
  assert.deepStrictEqual([f[1].open, f[1].high, f[1].low, f[1].close], [101, 105, 100, 104.5]); assert.deepStrictEqual(Velas.intra(null, '1h', true), []);
});
test('uma operação fica na vela do dia que passou pelo preço', () => {
  const B = Velas.intra(hours, '1h', true);
  assert.strictEqual(Velas.trade(B, '2026-01-06', 113.4), 11); assert.strictEqual(Velas.trade(B, '2026-01-06', 500), 9); assert.strictEqual(Velas.trade(B, '2026-01-06', null), 9);
  assert.strictEqual(Velas.trade(B, '2026-01-02', 100), null); assert.strictEqual(Velas.trade(Velas.bars(days(30), 'S'), '2024-01-10', 5), 1);
});
test('variação de agora: na sessão face ao dia anterior, fora dela face ao fecho', () => {
  const B = Velas.intra(hours, '1h', true), daily = [['2026-01-05', 0, 0, 0, 100, 0], ['2026-01-06', 0, 0, 0, 110, 0]];
  assert.strictEqual(Velas.change(B, daily), 117.5 / 116.5 - 1); assert.ok(Math.abs(Velas.change(B.slice(0, -1), daily) - 0.165) < 1e-9); assert.strictEqual(Velas.change([], daily), 0);
});
test('os gráficos já guardados ganham a camada da pré-abertura e do pós-fecho, uma só vez', () => {
  const t = Velas.TPL.Completo(); Velas.walk(t, n => { if (n.c) n.c = n.c.filter(c => c.k !== 'sess'); }); const n = o => { let c = 0; Velas.walk(o.tree, q => { if (q.k === 'sess') c++; }); return c; };
  const a = Velas.clean({ tree: t, view: { log: true } }); assert.strictEqual(n(a), 1); assert.strictEqual(n(Velas.clean(JSON.parse(JSON.stringify(a)))), 1);
  assert.strictEqual(n(Velas.clean({ tree: t, view: a.view })), 0);   // quem a apagou não a volta a ver
});

test('os gráficos já guardados ganham os acontecimentos, uma só vez', () => {
  const ev = o => { const L = []; Velas.walk(o.tree, n => { if (n.k === 'ev') L.push(n.e); }); return L; }, t = Velas.TPL.Completo(); t[0].c = t[0].c.filter(n => n.n !== Velas.EV);
  const a = Velas.clean({ tree: t, view: { ext: true } }); assert.deepStrictEqual(ev(a), ['res', 'div', 'spl']); assert.deepStrictEqual(ev(Velas.clean(JSON.parse(JSON.stringify(a)))), ['res', 'div', 'spl']);
  assert.deepStrictEqual(ev(Velas.clean({ v: 3, tree: t })), []);   // quem os apagou não os volta a ver
});
test('os indicadores cabem em qualquer painel, e o que só faz sentido com as velas fica no do preço', () => {
  const t = Velas.TPL.Empresa(); t[1].c.push(Velas.MK.ma(50, 's1'), Velas.MK.fvg()); t[2].c.push(Velas.MK.mult('ps'), Velas.MK.hilo(), Velas.MK.tgt('buy'));
  const o = Velas.cleanTree(t); assert.deepStrictEqual(o.map(p => [p.fam, p.c.map(n => n.k)]).slice(1), [['val', ['mult', 'ma']], ['vol', ['volma', 'vol', 'mult']]]);
  assert.strictEqual(Velas.cleanTree([Velas.pane('Preço', 'price', [{ k: 'mult', m: 'x' }, { k: 'corr', m: 'pfcf', lo: -1 }])])[0].c[0].lo, 20);
});
test('quartis e mediana, sem as falhas', () => {
  assert.deepStrictEqual(Velas.stats([null, ...Array.from({ length: 21 }, (_, i) => i)]), { lo: 5, med: 10, hi: 15 }); assert.strictEqual(Velas.stats([1, 2, null]), null);
});

const cal = (n, all) => Array.from({ length: n }, (_, i) => new Date(Date.parse('2024-01-01') + i * 864e5)).filter(d => all || d.getUTCDay() % 6).map((d, i) => [d.toISOString().slice(0, 10), i + 1, i + 1, i + 1, i + 1, 1]);
test('um ponto de um desenho volta à mesma vela, também antes da primeira e depois da última', () => {
  for (const all of [false, true]) for (const tf of ['D', 'S', 'M']) { const B = Velas.bars(cal(400, all), tf); for (let i = -40; i < B.length + 40; i++) assert.strictEqual(Velas.pos(B, tf, Velas.point(B, tf, i, 5)), i, tf + i); }
  const B = Velas.intra(hours, '1h', true); for (let i = 0; i < B.length + 30; i++) assert.strictEqual(Velas.pos(B, '1h', Velas.point(B, '1h', i, 5)), i);
  // sexta e segunda são velas seguidas; no que se negoceia todos os dias, não
  assert.strictEqual(Velas.point(Velas.bars(cal(5), 'D'), 'D', 5, 1).d, '2024-01-08'); assert.strictEqual(Velas.point(Velas.bars(cal(12, true), 'D'), 'D', 12, 1).d, '2024-01-13');
});
test('um desenho feito nas velas de dia fica no mesmo dia nas outras', () => {
  const p = { d: '2026-01-06', v: 1 }, q = { d: '2026-01-06', t: Date.parse('2026-01-06T15:00:00Z'), v: 1 }, H = Velas.intra(hours, '1h', true), W = Velas.bars(cal(30), 'S');
  assert.deepStrictEqual([Velas.pos(H, '1h', p), Velas.pos(H, '1h', q)], [8, 10]); assert.strictEqual(Velas.pos(W, 'S', { d: '2024-01-10', v: 1 }), 1); assert.strictEqual(Velas.pos(W, 'S', { ...q, d: '2024-01-10' }), 1);
});
test('uma linha passa a preço-alvo com o valor de hoje e o que cresce num ano', () => {
  const B = Velas.bars(cal(100), 'D'), n = (t, a, b) => Velas.MK.des(t, [Velas.point(B, 'D', a[0], a[1]), ...(b ? [Velas.point(B, 'D', b[0], b[1])] : [])]);
  assert.deepStrictEqual(Velas.lineTarget(B, 'D', n('hl', [3, 50])), { px: 50, g: 0 });
  const z = B.length - 1, r = Velas.lineTarget(B, 'D', n('tr', [z - 10, 90], [z - 5, 95])); assert.ok(Math.abs(r.px - 100) < 1e-9 && Math.abs(r.g - 252) < 1e-9);
  assert.strictEqual(Velas.lineTarget(B, 'D', n('tr', [z - 10, 90], [z - 5, 1])), null); assert.strictEqual(Velas.lineTarget(B, 'D', n('tr', [4, 90], [4, 1])), null);
});
test('os desenhos guardam-se por ativo, fora da árvore, e só os que estão inteiros', () => {
  const ok = Velas.MK.des('tr', [{ d: '2024-01-01', v: 1 }, { d: '2024-02-01', v: 2 }], '2024-03-01'), a = Velas.clean({ v: 3, draw: { AAA: [ok, { k: 'des', t: 'tr', pts: [ok.pts[0]] }, { k: 'des', t: 'constructor', pts: [] }, { k: 'ma' }, Velas.group('Meus', [Velas.MK.des('tx', [{ d: '2024-01-01', v: 1 }])]), { ...ok, pts: [{ d: '2024-99-01', v: 1 }, ok.pts[1]] }], 'com espaço': [ok], BBB: [{ k: 'vol' }] } });
  assert.deepStrictEqual(Object.keys(a.draw), ['AAA']); assert.deepStrictEqual(a.draw.AAA.map(n => n.k), ['des', 'g']); assert.deepStrictEqual([a.draw.AAA[0].pts, a.draw.AAA[0].at, a.draw.AAA[1].c[0].txt], [ok.pts, '2024-03-01', 'Texto']);
  // um desenho não vive fora do grupo dele, nem outra camada lá dentro; os modelos não levam desenhos
  const g = Velas.group('Desenhos', [ok, Velas.MK.vol()], { des: true }), T = [Velas.pane('Preço', 'price', [g, Velas.fresh(ok), Velas.MK.candle()])]; assert.deepStrictEqual(Velas.cleanTree(T)[0].c.map(n => [n.k, n.c && n.c.length]), [['g', 1], ['candle', undefined]]);
  assert.deepStrictEqual(Velas.clean({ mine: { x: T } }).mine.x[0].c.map(n => n.k), ['candle']); assert.strictEqual(Velas.inside(T, g.id), 'des'); assert.deepStrictEqual([Velas.can(g, 'price'), Velas.can(g, 'des'), Velas.can(ok, 'price'), Velas.can(ok, 'des')], [true, false, false, true]);
  const N = Velas.withDes(Velas.TPL.Simples(), g); assert.strictEqual(Velas.des(N), g); assert.strictEqual(Velas.des(Velas.bare(N, true)).c.length, 0); assert.strictEqual(Velas.prune(Velas.bare(N, true))[0].c[0].des, true);
});

// série de exemplo da StockCharts para o RSI de 14
const RSI = [44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931, 46.0328, 45.614, 46.282, 46.282, 46.0028, 46.0328, 46.4116, 46.2222, 45.6439];
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} em vez de ${b}`), ohlcv = L => L.map(([high, low, close, volume = 1, d0 = '2026-01-05'], i) => ({ timestamp: i, d0, d1: d0, open: close, high, low, close, volume }));
test('RSI, MACD e Bollinger', () => {
  const r = Velas.rsi(RSI, 14); assert.deepStrictEqual([r.length, r[13]], [RSI.length, null]); [70.53, 66.32, 66.55, 69.41, 66.36, 57.97].forEach((v, i) => near(r[14 + i], v, 0.06));
  assert.deepStrictEqual([Velas.rsi([1, 2, 3], 2)[2], Velas.rsi([1, 1, 1], 2)[2], Velas.rsi([3, 2, 1], 2)[2], Velas.rsi([], 2)], [100, 50, 0, []]);
  const A = Array.from({ length: 60 }, (_, i) => i), m = Velas.macd(A, 12, 26, 9); assert.deepStrictEqual([m.m[24], m.s[32]], [null, null]); near(m.m[25], 7); near(m.s[33], 7); near(m.h[40], 0);   // numa reta, cada média anda atrasada (n - 1) / 2
  const b = Velas.boll([1, 2, 3, 4, 5], 5, 2); assert.strictEqual(b.mid[4], 3); near(b.up[4], 3 + 2 * Math.sqrt(2)); near(b.lo[4], 3 - 2 * Math.sqrt(2)); assert.strictEqual(b.up[3], null);
});
test('ATR, ADX, estocástico, OBV e VWAP', () => {
  const B = ohlcv([[10, 8, 9, 10], [12, 9, 11, 20], [11, 10, 10, 30], [15, 12, 14, 40]]);
  // amplitudes: 2, 3, 1 e 5 (a última conta desde o fecho anterior)
  const a = Velas.atr(B, 2); assert.strictEqual(a[0], null); near(a[1], 2.5); near(a[2], 1.75); near(a[3], 3.375);
  const s = Velas.stoch(B, 2, 1, 2); near(s.k[1], 75); near(s.k[2], 100 / 3); near(s.k[3], 80); near(s.d[2], (75 + 100 / 3) / 2); assert.strictEqual(s.d[1], null);
  assert.deepStrictEqual(Velas.obv(B), [0, 20, -10, 30]); assert.deepStrictEqual(Velas.obv(ohlcv([[1, 1, 1, 0]])), [null]);
  const up = Velas.adx(ohlcv(Array.from({ length: 40 }, (_, i) => [i + 2, i, i + 1])), 14); assert.strictEqual(up.x[26], null); near(up.x[27], 100); near(up.p[14], 50); near(up.m[14], 0);
  const V = Velas.vwap(ohlcv([[3, 3, 3, 1, '2026-01-05'], [6, 6, 6, 2, '2026-01-05'], [9, 9, 9, 1, '2026-01-06'], [9, 9, 9, 0, '2026-01-12']]), 'D'); assert.deepStrictEqual(V, [3, 5, 9, null]);
  assert.deepStrictEqual(Velas.vwap(ohlcv([[3, 3, 3, 1, '2026-01-05'], [6, 6, 6, 2, '2026-01-09'], [9, 9, 9, 1, '2026-01-12']]), 'S'), [3, 5, 9]);
});
test('SAR muda de lado quando o preço o atravessa, e a nuvem do Ichimoku é o meio dos extremos', () => {
  const B = ohlcv([...Array.from({ length: 10 }, (_, i) => [i + 11, i + 9, i + 10]), [12, 5, 6], [7, 3, 4]]), s = Velas.sar(B, 0.02, 0.2); assert.strictEqual(s[0], null); assert.ok(s.slice(1, 10).every((v, i) => v.up && v.v <= B[i + 1].low)); assert.deepStrictEqual([s[10].up, s[10].v], [false, 20]); assert.ok(s[11].v >= 12);
  const k = Velas.ichi(B, 2, 3, 4); assert.deepStrictEqual([k.t[1], k.k[2], k.a[2], k.b[3], k.b[2]], [10.5, 11, 11.25, 11.5, null]);
});
test('FVG: a falha entre a 1.ª e a 3.ª vela, até o preço a atravessar', () => {
  const B = ohlcv([[10, 9, 9.5], [13, 10, 12.5], [14, 12, 13], [13, 9.5, 11], [12, 9, 9.2]]), [z, ...more] = Velas.fvg(B, 0, 'close');
  assert.deepStrictEqual(z, { i: 2, up: true, hi: 12, lo: 10, end: 4 }); assert.strictEqual(more.length, 0); assert.strictEqual(Velas.fvg(B, 0, 'wick')[0].end, 3); assert.strictEqual(Velas.fvg(B, 20, 'close').length, 0);
  assert.deepStrictEqual(Velas.fvg(ohlcv([[10, 9, 9], [8, 6, 6], [7, 5, 5]]), 0, 'close'), [{ i: 2, up: false, hi: 9, lo: 7, end: null }]);
});
test('painéis desconhecidos saem, e o nome dos indicadores acompanha os números', () => {
  const T = [Velas.pane('Preço', 'price', [Velas.MK.candle(), Velas.MK.rsi(), Velas.MK.bb()]), Velas.pane('RSI', 'rsi', [Velas.MK.rsi(7.4), Velas.MK.vol(), Velas.MK.macd()]), Velas.pane('X', 'constructor', [])], o = Velas.cleanTree(T);
  assert.deepStrictEqual(o.map(p => [p.fam, p.c.map(n => n.k)]), [['price', ['candle', 'rsi', 'bb']], ['rsi', ['rsi', 'vol', 'macd']]]); assert.strictEqual(o[1].c[0].per, 7);
  assert.deepStrictEqual([Velas.auto({ ...Velas.MK.bb(), dev: 2.5 }), Velas.auto(Velas.MK.ma(21, 's1', 'ema')), Velas.auto(Velas.MK.vwap())], ['Bollinger 20, 2,5', 'Exponencial 21', null]);
  for (const k of Object.keys(Velas.TPL)) { const t = Velas.TPL[k](); assert.deepStrictEqual(Velas.cleanTree(t), t, k); Velas.walk(t, n => { if (Velas.auto(n)) assert.strictEqual(n.n, Velas.auto(n)); }); }
});
test('comparar: os fechos do outro ativo em cada vela, e onde começa a comparação', () => {
  const B = Velas.bars([['2026-01-05', 1, 1, 1, 10, 0], ['2026-01-06', 1, 1, 1, 11, 0], ['2026-01-07', 1, 1, 1, 12, 0], ['2026-01-30', 1, 1, 1, 13, 0]], 'D'), V = Velas.align(B, [['2026-01-06', 0, 0, 0, 50, 0]], 'D');
  // sem negociar num dia fica o último fecho; ao fim de 10 dias deixa de valer
  assert.deepStrictEqual(V, [null, 50, 50, null]); assert.deepStrictEqual(Velas.base(B, V, 0), { j: 1, k: 11 / 50 }); assert.strictEqual(Velas.base(B, V, 3), null);
  assert.deepStrictEqual(Velas.align(Velas.bars([['2026-01-05', 1, 1, 1, 1, 0], ['2026-01-09', 1, 1, 1, 1, 0]], 'S'), [['2026-01-05', 0, 0, 0, 5, 0], ['2026-01-08', 0, 0, 0, 6, 0]], 'S'), [6]);
  const t = Date.parse('2026-01-05T15:00:00Z') / 1000, I = Velas.intra([[t, '2026-01-05', 1, 1, 1, 1, 0, 0], [t + 300, '2026-01-05', 1, 1, 1, 1, 0, 0]], '5m', true), O = [[t - 60, '2026-01-05', 0, 0, 0, 7, 0, 1], [t + 240, '2026-01-05', 0, 0, 0, 8, 0, 0], [t + 300, '2026-01-05', 0, 0, 0, 9, 0, 0]];
  assert.deepStrictEqual(Velas.align(I, O, '5m', true), [8, 9]); assert.deepStrictEqual(Velas.align(I, O.slice(0, 1), '5m', false), [null, null]);
});
test('comparações e fórmulas guardadas: onde podem viver e o que se rejeita', () => {
  const M = Velas.MK, T = [Velas.pane('Preço', 'price', [M.candle(), M.cmp('^GSPC', 's2', 'S&P 500'), { ...M.cmp('X'), sym: 'a b' }, { ...M.fx('[Preço] * 2'), src: '' }, M.fx('media([Preço]; 50)', 'd')]), Velas.pane('Um', 'fx', [M.fx('[P/E]', 'x'), M.vol()]), Velas.pane('Dois', 'fx', [M.fx('[Margem líquida]', 'p')]), Velas.pane('Volume', 'vol', [M.vol(), M.fx('1'), M.cmp('X')])], o = Velas.cleanTree(T);
  assert.deepStrictEqual(o.map(p => [p.fam, p.c.map(n => n.k)]), [['price', ['candle', 'cmp', 'fx']], ['fx', ['fx', 'vol']], ['fx', ['fx']], ['vol', ['vol', 'fx', 'cmp']]]); assert.deepStrictEqual([o[0].c[1].sym, o[0].c[1].n, o[0].c[1].sc, o[1].c[0].f], ['^GSPC', 'S&P 500', 'pct', 'x']);
  assert.ok(Velas.fits('fx', 'fx') && Velas.fits('fx', 'price') && Velas.fits('cmp', 'fx') && !Velas.fits('fvg', 'fx') && !Velas.fits('candle', 'px') && !Velas.fits('rsi', 'des') && !Velas.fits('des', 'fx')); assert.deepStrictEqual(Velas.clean({ view: { pct: true, log: true } }).view.log, false);
});
test('medir: tempo por extenso e volume entre dois pontos', () => {
  const t = Date.UTC(2026, 0, 5, 15), P = (m, d) => ({ d: d || '2026-01-05', t: t + m * 6e4 });
  assert.deepStrictEqual([Velas.span(P(0), P(35)), Velas.span(P(125), P(0)), Velas.span(P(0), P(1440 + 185)), Velas.span(P(0), P(0)), Velas.span(P(0), P(2880))], ['35 min', '2 h 5 min', '1 dia 3 h', '0 min', '2 dias']);
  assert.deepStrictEqual([Velas.span({ d: '2026-01-05' }, { d: '2026-01-06' }), Velas.span({ d: '2026-02-05' }, { d: '2026-01-05' })], ['1 dia', '31 dias']);
  const B = [1, 2, 3].map(volume => ({ volume })); assert.deepStrictEqual([Velas.volume(B, 2, 1), Velas.volume(B, 0, 9), Velas.volume(B, 5, 7)], [5, 6, 0]);
});
test('mudar um indicador de painel: para outro, para um novo, e de volta', () => {
  const M = Velas.MK, rsi = M.rsi(), ma = M.ma(50, 's1'), fx = M.fx('[P/E]', 'x'), cmp = M.cmp('^GSPC'), hilo = M.hilo(), T = [Velas.pane('Preço', 'price', [ma, cmp, hilo, M.candle()]), Velas.pane('RSI', 'rsi', [rsi]), Velas.pane('F', 'fx', [fx])], see = () => T.map(p => [p.fam, p.c.map(n => n.k)]);
  // sai o último RSI do painel: o painel vazio desaparece
  assert.ok(Velas.move(T, rsi.id, T[2].id)); assert.deepStrictEqual(see(), [['price', ['ma', 'cmp', 'hilo', 'candle']], ['fx', ['rsi', 'fx']]]);
  assert.ok(Velas.move(T, ma.id, 'new')); assert.deepStrictEqual(see()[1], ['px', ['ma']]); assert.strictEqual(T[1].n, 'Média 50');
  // quando a fórmula sai, o eixo passa a ser o do RSI que ficou
  assert.ok(Velas.move(T, fx.id, T[0].id)); assert.strictEqual(fx.sc, 'own'); assert.deepStrictEqual([T[2].fam, T[2].n], ['rsi', 'RSI 14']);
  assert.ok(Velas.move(T, cmp.id, 'new')); assert.deepStrictEqual([see()[1], cmp.sc], [['cmp', ['cmp']], 'axis']); assert.ok(Velas.move(T, cmp.id, T[0].id)); assert.strictEqual(cmp.sc, 'pct');
  assert.ok(!Velas.move(T, hilo.id, 'new') && !Velas.move(T, ma.id, 'nada') && !Velas.move(T, 'x', 'new')); assert.deepStrictEqual(Velas.cleanTree(T), T);
  // duas fórmulas no mesmo painel: a segunda fica à parte, e fica com o eixo se a primeira sair
  const a = M.fx('1'), b = M.fx('2'), U = [Velas.pane('Preço', 'price', [M.candle()]), Velas.fxPane(a), Velas.fxPane(b)]; Velas.move(U, b.id, U[1].id); assert.deepStrictEqual([b.sc, a.sc], ['own', 'axis']); Velas.move(U, a.id, 'new'); assert.strictEqual(b.sc, 'axis');
});
