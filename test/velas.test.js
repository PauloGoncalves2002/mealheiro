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
test('os múltiplos cabem no painel da avaliação, no do volume e no do preço', () => {
  const t = Velas.TPL.Empresa(); t[1].c.push(Velas.MK.ma(50, 's1'), Velas.MK.vol()); t[2].c.push(Velas.MK.mult('ps'), Velas.MK.corr('pe'));
  const o = Velas.cleanTree(t); assert.deepStrictEqual(o.map(p => [p.fam, p.c.map(n => n.k)]).slice(1), [['val', ['mult']], ['vol', ['volma', 'vol', 'mult']]]);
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
