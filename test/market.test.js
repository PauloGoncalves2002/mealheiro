'use strict';
// Cotações do Yahoo (com um servidor falso no lugar do Yahoo) e lucro não realizado ao longo do tempo.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Market = require('../server/market.js');
const Invest = require('../public/invest.js');

const ts = d => Date.parse(d + 'T08:00:00Z') / 1000;
let calls = [], down = false, crumbs = [], fail429 = 0;
const yahoo = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); calls.push(u.pathname);
  if (u.pathname === '/fc') { res.writeHead(404, { 'set-cookie': 'A3=sessao; Path=/; Domain=.yahoo.com' }); return res.end(); }
  if (u.pathname === '/v1/test/getcrumb') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end(req.headers.cookie === 'A3=sessao' ? 'migalha1' : ''); }
  if (down) { res.writeHead(500); return res.end(); }
  crumbs.push(u.searchParams.get('crumb') + '|' + (req.headers.cookie || ''));
  if (fail429 > 0) { fail429--; res.writeHead(429); return res.end(); }
  res.setHeader('content-type', 'application/json');
  if (u.pathname === '/v1/finance/search') {
    return res.end(JSON.stringify({ quotes: [
      { symbol: 'XMPL', exchDisp: 'NASDAQ', shortname: 'Exemplo', quoteType: 'ETF' },
      { symbol: 'XMPL.DE', exchDisp: 'XETRA', shortname: 'Exemplo', quoteType: 'ETF' },
      { symbol: 'XMPL.L', exchDisp: 'London', shortname: 'Exemplo', quoteType: 'ETF' },
    ] }));
  }
  const m = u.pathname.match(/^\/v8\/finance\/chart\/(.+)$/);
  if (m) {
    const sym = decodeURIComponent(m[1]);
    if (sym === 'USDEUR=X') return res.end(JSON.stringify({ chart: { result: [{ meta: { currency: 'EUR', gmtoffset: 0 },
      timestamp: [ts('2026-01-02'), ts('2026-01-05')], indicators: { quote: [{ close: [0.9, 0.8] }] } }] } }));
    if (sym === 'XMPL.L') return res.end(JSON.stringify({ chart: { result: [{ meta: { currency: 'GBp', gmtoffset: 0 },
      timestamp: [ts('2026-01-02')], indicators: { quote: [{ close: [1234] }] } }] } }));
    if (u.searchParams.get('interval') !== '1d') {
      if (sym === 'POUCO' && u.searchParams.get('range') !== '1mo') { res.writeHead(422); return res.end('{}'); }
      // sessão em Nova Iorque das 9:30 às 16:00: 14:30 UTC no inverno, 13:30 no verão
      const t = s => Date.parse(s + 'Z') / 1000, T = ['2026-01-05T14:00', '2026-01-05T14:30', '2026-01-05T15:00', '2026-01-05T20:30', '2026-01-05T21:00', '2026-07-06T13:30', '2026-07-06T13:42'].map(t);
      return res.end(JSON.stringify({ chart: { result: [{ meta: { currency: sym === 'PENCE.L' ? 'GBp' : 'USD', gmtoffset: -18000, exchangeTimezoneName: 'America/New_York', currentTradingPeriod: { pre: { start: t('2026-01-05T09:00'), end: t('2026-01-05T14:30') }, regular: { start: t('2026-01-05T14:30'), end: t('2026-01-05T21:00') }, post: { start: t('2026-01-05T21:00'), end: t('2026-01-06T01:00') } } },
        timestamp: T, indicators: { quote: [{ open: [10, 11, null, 12, 13, 14, 15], high: [11, 12, 13, 13, 14, 15, 17], low: [9, 10, 11, 11, 12, 13, 14], close: [10, 11, 12, 12, 13, 14, 16], volume: [0, 5, 5, 5, 0, 7, 1] }] } }] } }));
    }
    if (sym === 'VELA.L') { const d = n => Math.floor(Date.now() / 1000) - n * 86400; return res.end(JSON.stringify({ chart: { result: [{ meta: { currency: 'GBp', gmtoffset: 0 },
      timestamp: [d(3), d(2)], events: { dividends: { a: { date: d(2), amount: 25 }, b: { date: d(2) - 9e6 } } }, indicators: { quote: [{ open: [1000, null], high: [1200, 1300], low: [900, 1000], close: [1100, 1150], volume: [5000, 7000] }] } }] } })); }
    // desdobramento 2:1 a 2026-01-05: o Yahoo dá o fecho anterior já dividido por 2
    return res.end(JSON.stringify({ chart: { result: [{ meta: { currency: sym === 'XMPL' ? 'USD' : 'EUR', gmtoffset: 3600, longName: 'Exemplo ETF' },
      timestamp: [ts('2026-01-02'), ts('2026-01-05'), ts('2026-01-06')], events: { splits: { [ts('2026-01-05')]: { date: ts('2026-01-05'), numerator: 2, denominator: 1 } } },
      indicators: { quote: [{ close: [5, 6, null] }] } }] } }));
  }
  res.writeHead(404); res.end('{}');
});
let M, dir;
test.before(async () => {
  await new Promise(r => yahoo.listen(0, '127.0.0.1', r));
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-mkt-'));
  M = Market.create({ dataDir: dir, base: `http://127.0.0.1:${yahoo.address().port}`, gapMs: 0, retryMs: [0, 5, 5], blockMs: 50, wait: () => Promise.resolve(), quiet: true });
});
test.after(() => { yahoo.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('ISIN → símbolo pela bolsa da DEGIRO, histórico desfeito do desdobramento e cache', async () => {
  const isin = 'IE00XMPL0001';
  let r = await M.load({ items: [{ isin, ex: 'XET', ccy: 'EUR', from: '2026-01-01' }] });
  const it = r.items[isin];
  assert.strictEqual(it.symbol, 'XMPL.DE'); assert.strictEqual(it.auto, true); assert.strictEqual(it.currency, 'EUR');
  assert.strictEqual(it.candidates.length, 3);
  // antes do desdobramento o preço real era o dobro do que o Yahoo mostra hoje
  assert.deepStrictEqual(it.prices, [['2026-01-02', 10], ['2026-01-05', 6]]);
  // segundo pedido: tudo da cache, sem ir ao Yahoo
  const n = calls.length;
  r = await M.load({ items: [{ isin, ex: 'XET', ccy: 'EUR', from: '2026-01-01' }] });
  assert.strictEqual(calls.length, n); assert.deepStrictEqual(r.items[isin].prices, it.prices);
  // sem bolsa: escolhe pela moeda; símbolo escrito pelo utilizador ganha; USD traz o câmbio para EUR
  assert.strictEqual(M.pick(it.candidates, { ccy: 'USD' }).symbol, 'XMPL');
  assert.strictEqual(M.pick(it.candidates, { ccy: 'GBP' }).symbol, 'XMPL.L');
  r = await M.load({ items: [{ isin, symbol: 'XMPL', from: '2026-01-01' }] });
  assert.strictEqual(r.items[isin].auto, false); assert.strictEqual(r.items[isin].currency, 'USD');
  assert.deepStrictEqual(r.fx.USD.prices, [['2026-01-02', 0.9], ['2026-01-05', 0.8]]);
  // libras em centésimos (GBp) passam a libras
  r = await M.load({ items: [{ isin, symbol: 'XMPL.L', from: '2026-01-01' }] });
  assert.deepStrictEqual([r.items[isin].currency, r.items[isin].prices], ['GBP', [['2026-01-02', 12.34]]]);
  // entradas inválidas ficam de fora
  r = await M.load({ items: [{ isin: '../../x' }, { isin, symbol: 'a/b' }] });
  assert.deepStrictEqual(Object.keys(r.items), [isin]); assert.ok(r.items[isin].error);
});

test('Yahoo em baixo: usa a cache e avisa; sem cache, devolve o erro', async () => {
  down = true;
  try {
    const r = await M.load({ items: [{ isin: 'IE00XMPL0001', ex: 'XET', from: '2026-01-01' }, { isin: 'US0000000002', from: '2026-01-01' }], refresh: true });
    const a = r.items.IE00XMPL0001, b = r.items.US0000000002;
    assert.strictEqual(a.prices.length, 2);
    assert.ok(b.error); assert.ok(!b.prices);
  } finally { down = false; }
});

test('lucro não realizado dia a dia (FIFO, câmbio e posições sem cotação)', () => {
  const tx = [
    { date: '2026-01-02', time: '09:00', isin: 'A', qty: 10, totalEur: -101 },
    { date: '2026-01-02', time: '10:00', isin: 'B', qty: 1, totalEur: -50 },
    { date: '2026-01-05', time: '09:00', isin: 'A', qty: -4, totalEur: 60 },
  ];
  const mkt = { items: { A: { currency: 'USD', prices: [['2026-01-02', 11], ['2026-01-05', 15], ['2026-01-06', 20]] } },
    fx: { USD: { prices: [['2026-01-01', 1], ['2026-01-05', 0.5]] } } };
  const tl = Invest.timeline(tx, mkt, '2026-01-06');
  assert.deepStrictEqual(tl.map(x => x.d), ['2026-01-02', '2026-01-05', '2026-01-06']);
  const r = x => Math.round(x * 100) / 100;
  // dia 2: A = 10 × 11 × 1 = 110 (custo 101); B sem cotação conta pelo custo
  assert.deepStrictEqual([r(tl[0].val), r(tl[0].unreal), tl[0].real, tl[0].missing], [160, 9, 0, 1]);
  // dia 5: vendeu 4 de A por 60 (custo 40,4) → realizado 19,6; ficam 6 × 15 × 0,5 = 45 (custo 60,6)
  assert.deepStrictEqual([r(tl[1].real), r(tl[1].val), r(tl[1].unreal)], [19.6, 95, -15.6]);
  assert.deepStrictEqual([r(tl[2].val), r(tl[2].unreal)], [110, -0.6]);
  // preço de hoje na moeda da posição
  assert.deepStrictEqual(Invest.lastIn(mkt.items.A, mkt.fx, 'USD'), { date: '2026-01-06', price: 20 });
  assert.deepStrictEqual(Invest.lastIn(mkt.items.A, mkt.fx, 'EUR'), { date: '2026-01-06', price: 10 });
  assert.strictEqual(Invest.timeline([], mkt).length, 0);
  // o que a carteira tinha em cada dia, posição a posição
  const by = Invest.timeline(tx, mkt, '2026-01-06', { by: true }).map(x => Object.fromEntries(Object.entries(x.by).map(([k, v]) => [k, r(v)])));
  assert.deepStrictEqual(by, [{ A: 110, B: 50 }, { A: 45, B: 50 }, { A: 60, B: 50 }]);
  assert.strictEqual(tl[0].by, undefined);
});

test('cookie e crumb como o yfinance; 429 tenta de novo e, se não passar, pára uns minutos', async () => {
  assert.ok(crumbs[0].startsWith('null|'));  // a primeira maneira (UA curto) vai sem sessão
  // um 429 passageiro: a segunda tentativa resulta
  fail429 = 1;
  let r = await M.load({ items: [{ isin: 'US0000000003', symbol: 'NOVO', from: '2026-01-01' }] });
  assert.strictEqual(r.items.US0000000003.prices.length, 2);
  // 429 em todas as tentativas: erro, e os pedidos seguintes nem saem até passar o bloqueio
  fail429 = 3;
  r = await M.load({ items: [{ isin: 'US0000000004', symbol: 'OUTRO', from: '2026-01-01' }, { isin: 'US0000000005', symbol: 'MAIS', from: '2026-01-01' }] });
  assert.match(r.items.US0000000004.error, /429/); assert.match(r.items.US0000000005.error, /429/);
  assert.strictEqual(fail429, 0);
  await new Promise(res => setTimeout(res, 60));
  r = await M.load({ items: [{ isin: 'US0000000005', symbol: 'MAIS', from: '2026-01-01' }] });
  assert.strictEqual(r.items.US0000000005.prices.length, 2);
});

test('registo e teste de ligação', async () => {
  const st = M.status();
  assert.ok(st.log.length > 5); assert.ok(st.log.some(e => e.status === 429));
  assert.ok(st.log.every(e => !e.url || !/crumb=migalha1/.test(e.url)));
  const d = await M.diagnose();
  assert.strictEqual(d.results.length, 5); assert.ok(d.results.every(x => x.ok && x.status === 200));
  assert.deepStrictEqual(d.session, { cookie: true, crumb: true });
});

test('velas: abertura, máximo, mínimo e fecho ajustados, e cache antiga sem velas volta a ser pedida', async () => {
  // libras em centésimos: tudo passa a libras; um dia sem abertura fica só com o fecho
  let r = await M.candles('VELA.L');
  assert.deepStrictEqual([r.currency, r.has, r.rows.length], ['GBP', true, 2]);
  assert.deepStrictEqual(r.rows.map(x => x.slice(1)), [[10, 12, 9, 11, 5000], [11.5, 11.5, 11.5, 11.5, 0]]);
  // uma cache de uma versão anterior não tem velas
  const f = path.join(dir, 'cache', 'yahoo'), file = fs.readdirSync(f).map(x => path.join(f, x)).find(x => JSON.parse(fs.readFileSync(x)).symbol === 'VELA.L');
  const old = JSON.parse(fs.readFileSync(file)); delete old.bars; fs.writeFileSync(file, JSON.stringify(old));
  r = await M.candles('VELA.L'); assert.strictEqual(r.has, true); assert.strictEqual(r.rows[0][2], 12); assert.deepStrictEqual(r.divs, [[r.rows[1][0], 0.25]]);
  // uma cache sem o volume só se pede outra vez para o gráfico, e não para a carteira ou a watchlist
  const mid = JSON.parse(fs.readFileSync(file)); delete mid.vol; mid.bars = Object.fromEntries(Object.entries(mid.bars).map(([d, b]) => [d, b.slice(0, 3)])); fs.writeFileSync(file, JSON.stringify(mid));
  let n = calls.length; await M.watch({ items: [{ symbol: 'VELA.L', from: r.rows[0][0] }] }); assert.strictEqual(calls.length, n);
  r = await M.candles('VELA.L'); assert.strictEqual(calls.length, n + 1); assert.strictEqual(r.rows[0][5], 5000);
  n = calls.length; await M.candles('VELA.L'); assert.strictEqual(calls.length, n);
  await assert.rejects(M.candles('a/b'), /inválido/);
});

test('compras e vendas no gráfico: marcas e preços médios', () => {
  const ops = [{ date: '2026-03-01', qty: -10, price: 30 }, { date: '2026-01-01', qty: 10, price: 10 }, { date: '2026-02-01', qty: 10, price: 20 }];
  let t = Invest.tradeMarks(ops, [], true);
  assert.deepStrictEqual(t.marks.map(m => m.side), ['buy', 'buy', 'sell']);
  assert.deepStrictEqual([t.open, t.buy, t.sell], [true, 20, 30]);            // FIFO: ficam as compradas a 20
  assert.strictEqual(Invest.tradeMarks(ops, [], false).buy, 15);               // custo médio
  // vendeu tudo: fica a média das compras dessa vez; voltar a comprar recomeça a conta
  const all = [...ops, { date: '2026-04-01', qty: -10, price: 50 }];
  t = Invest.tradeMarks(all, [], true); assert.deepStrictEqual([t.open, t.buy, t.sell], [false, 15, 40]);
  t = Invest.tradeMarks([...all, { date: '2026-05-01', qty: 1, price: 100 }], [], true); assert.deepStrictEqual([t.open, t.buy, t.since], [true, 100, '2026-05-01']);
  // desdobramento 2:1: preço a metade e o dobro das unidades, também quando a corretora o regista como venda e compra
  const sp = [['2026-02-15', 2]], one = [{ date: '2026-01-01', qty: 10, price: 100 }];
  t = Invest.tradeMarks(one, sp, true); assert.deepStrictEqual([t.buy, t.marks[0].qty], [50, 20]);
  t = Invest.tradeMarks([...one, { date: '2026-02-16', qty: -10, price: 100 }, { date: '2026-02-16', qty: 20, price: 50 }], sp, true);
  assert.deepStrictEqual([t.marks.length, t.buy, t.sell], [1, 50, null]);
  // duas compras no mesmo dia são uma marca; sem um dos preços não há média
  t = Invest.tradeMarks([{ date: '2026-01-01', qty: 1, price: 10 }, { date: '2026-01-01', qty: 3, price: 20 }], []); assert.deepStrictEqual([t.marks.length, t.marks[0].price, t.marks[0].n], [1, 17.5, 2]);
  assert.strictEqual(Invest.tradeMarks([{ date: '2026-01-01', qty: 1, price: 10 }, { date: '2026-01-02', qty: 1, price: null }], []).buy, null);
});

test('velas de minutos: fase da sessão com hora de verão, vela a meio, centésimos e cache', async () => {
  const r = await M.intraday('NOVA', '30m');
  assert.strictEqual(r.tz, 'America/New_York');
  assert.deepStrictEqual(r.rows.map(x => [x[1], x[5], x[6], x[7]]), [['2026-01-05', 10, 0, 1], ['2026-01-05', 11, 5, 0], ['2026-01-05', 12, 5, 0], ['2026-01-05', 13, 0, 2], ['2026-07-06', 16, 8, 0]]);
  assert.deepStrictEqual(r.rows[4].slice(2, 6), [14, 17, 13, 16]);   // o preço das 9:42 entra na vela das 9:30
  const n = calls.length; await M.intraday('NOVA', '30m'); assert.strictEqual(calls.length, n);
  assert.strictEqual((await M.intraday('PENCE.L', '5m')).rows[0][2], 0.1);
  assert.strictEqual((await M.intraday('POUCO', '15m')).rows.length, 5);   // recusado o máximo, pede menos
  await assert.rejects(M.intraday('NOVA', '2m'), /inválido/); await assert.rejects(M.intraday('a/b', '1m'), /inválido/);
});
