'use strict';
// Watchlist de investimentos: resumo das variações, rotas da app e ferramentas MCP (com um Yahoo falso).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Invest = require('../public/invest.js');

const ts = d => Date.parse(d + 'T15:00:00Z') / 1000;
const yahoo = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  res.setHeader('content-type', 'application/json');
  if (u.pathname === '/v1/finance/search') {
    const q = u.searchParams.get('q');
    return res.end(JSON.stringify({ quotes: q === 'nada' ? [] : [{ symbol: 'ACME', exchDisp: 'NASDAQ', shortname: 'Acme Corp', quoteType: 'EQUITY' }, { symbol: 'ACME.DE', exchDisp: 'XETRA', shortname: 'Acme Corp', quoteType: 'EQUITY' }] }));
  }
  const m = u.pathname.match(/^\/v8\/finance\/chart\/(.+)$/);
  if (m && m[1] === 'DESD') {   // desdobrou 10 para 1 em junho de 2024: o Yahoo já dá os preços antigos divididos por 10
    return res.end(JSON.stringify({ chart: { result: [{ meta: { currency: 'USD', gmtoffset: 0, longName: 'Desdobrada' }, events: { splits: { x: { date: ts('2024-06-10'), numerator: 10, denominator: 1 } } },
      timestamp: [ts('2021-12-01'), ts('2024-06-07'), ts('2024-06-10'), ts('2026-12-18')], indicators: { quote: [{ close: [30, 120, 121, 135] }] } }] } }));
  }
  if (m && decodeURIComponent(m[1]) === 'ACME') {
    return res.end(JSON.stringify({ chart: { result: [{ meta: { currency: 'USD', gmtoffset: 0, longName: 'Acme Corp' },
      timestamp: [ts('2025-12-01'), ts('2025-12-31'), ts('2026-11-20'), ts('2026-12-18')], indicators: { quote: [{ close: [80, 100, 110, 120] }] } }] } }));
  }
  res.writeHead(404); res.end(JSON.stringify({ chart: { result: null, error: { code: 'Not Found', description: 'No data found, symbol may be delisted' } } }));
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-watch-'));
let base, server, srv;
test.before(async () => {
  await new Promise(r => yahoo.listen(0, '127.0.0.1', r));
  Object.assign(process.env, { DATA_DIR: dir, YAHOO_BASE: `http://127.0.0.1:${yahoo.address().port}` });
  delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.MCP; delete process.env.YAHOO;
  srv = require('../server/server.js');
  await srv.init();
  server = http.createServer(srv.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
});
test.after(() => { server.close(); yahoo.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('variações da watchlist: dia, mês, ano, 52 semanas', () => {
  const P = [['2021-12-01', 50], ['2025-12-01', 80], ['2025-12-31', 100], ['2026-11-20', 110], ['2026-12-18', 120]];
  const s = Invest.watchStats(P, '2026-12-21');
  const r = x => Math.round(x * 1e4) / 1e4;
  assert.strictEqual(s.last, 120); assert.strictEqual(s.date, '2026-12-18');
  assert.strictEqual(r(s.day), r(120 / 110 - 1));
  assert.strictEqual(r(s.m1), r(120 / 110 - 1));   // a 21/11 o último fecho era o de 20/11
  assert.strictEqual(r(s.ytd), 0.2);               // desde o fecho de 31/12/2025
  assert.strictEqual(r(s.y1), 0.5);                // a 21/12/2025 o último fecho era 80
  assert.strictEqual(r(s.y5), 1.4);
  assert.strictEqual(s.lo, 100); assert.strictEqual(s.hi, 120);
  // série curta: sem o que não chega lá atrás
  const c = Invest.watchStats([['2026-12-01', 10], ['2026-12-18', 11]], '2026-12-21');
  assert.strictEqual(c.y1, null); assert.strictEqual(c.ytd, null); assert.strictEqual(c.m1, null); assert.ok(c.day > 0);
  assert.strictEqual(Invest.watchStats([]), null);
});

test('preços-alvo: fixo, com inclinação, desdobramentos e o formato antigo', () => {
  const r = x => Math.round(x * 100) / 100;
  // 350 a crescer 10% por ano: 385 um ano depois, 423,50 dois anos depois
  const t = { side: 'buy', px: 350, date: '2026-12-23', g: 10 };
  assert.strictEqual(r(Invest.targetAt(t, '2026-12-23')), 350);
  assert.ok(Math.abs(Invest.targetAt(t, '2027-12-23') - 385) < 0.1); assert.ok(Math.abs(Invest.targetAt(t, '2028-12-23') - 423.5) < 0.1);
  // um desdobramento de 10 para 1 depois do alvo divide-o por 10; antes, não mexe
  assert.strictEqual(Invest.targetAt({ px: 350, date: '2026-01-01' }, '2026-12-23', [['2026-06-10', 10]]), 35);
  assert.strictEqual(Invest.targetAt({ px: 350, date: '2026-07-01' }, '2026-12-23', [['2026-06-10', 10]]), 350);
  // o mais perto de cada lado, e o que foi atingido
  const w = { targets: [{ side: 'buy', px: 80 }, { side: 'buy', px: 100 }, { side: 'sell', px: 200 }, { side: 'sell', px: 150 }] };
  let s = Invest.targetState(w, 120, [], '2026-12-23');
  assert.strictEqual(s.buy.now, 100); assert.strictEqual(s.sell.now, 150); assert.strictEqual(s.hit, null); assert.strictEqual(s.sell.dist, 0.25);
  assert.strictEqual(Invest.targetState(w, 100, [], '2026-12-23').hit, 'buy'); assert.strictEqual(Invest.targetState(w, 160, [], '2026-12-23').hit, 'sell');
  // sem preço não há nada atingido; o alvo antigo continua a contar como compra
  assert.strictEqual(Invest.targetState(w, null, [], '2026-12-23').hit, null);
  assert.deepStrictEqual(Invest.targetsOf({ target: 90 }), [{ side: 'buy', px: 90 }]); assert.deepStrictEqual(Invest.targetsOf({}), []);
  assert.deepStrictEqual(Invest.cleanTargets([{ side: 'x', px: '5', g: 0 }, { px: -1 }, null], '2026-12-23'), [{ side: 'buy', px: 5, date: '2026-12-23' }]);
});

test('watchlist: a variação a 5 anos conta com os desdobramentos', async () => {
  const M = require('../server/market.js').create({ dataDir: path.join(dir, 'desd'), base: `http://127.0.0.1:${yahoo.address().port}`, gapMs: 0, quiet: true });
  const it = (await M.watch({ items: [{ symbol: 'DESD', from: '2021-12-01' }] })).items.DESD;
  assert.deepStrictEqual(it.prices.map(p => p[1]), [30, 120, 121, 135]); assert.deepStrictEqual(it.splits, [['2024-06-10', 10]]);
  assert.strictEqual(Invest.watchStats(it.prices, '2026-12-21').y5, 3.5);   // +350%, e não -55%
  // o preço guardado no dia em que se acrescentou é o desse dia: compara-se com os desdobramentos desde então
  assert.strictEqual(Invest.splitsAfter(it.splits, '2024-06-07'), 10); assert.strictEqual(Invest.splitsAfter(it.splits, '2024-06-10'), 1);
  // a carteira continua a receber os preços do dia; o gráfico do título ajusta-os
  const h = await M.history('DESD', '2021-12-01'), raw = M.series(h);
  assert.deepStrictEqual(raw.prices.map(p => p[1]), [300, 1200, 121, 135]);
  assert.deepStrictEqual(Invest.adjusted(raw.prices, raw.splits), it.prices);
});

test('rotas da app e ferramentas MCP da watchlist', async () => {
  let cookie = '';
  const a = async (method, p, body) => {
    const r = await fetch(base + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, body: await r.json() };
  };
  assert.strictEqual((await a('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' })).status, 200);
  // pesquisa
  let r = await a('GET', 'api/market/search?q=acme');
  assert.strictEqual(r.status, 200); assert.deepStrictEqual(r.body.quotes.map(q => q.symbol), ['ACME', 'ACME.DE']);
  assert.strictEqual((await a('GET', 'api/market/search?q=')).status, 400);
  // histórico por símbolo (o inválido é ignorado, o que o Yahoo não conhece leva erro)
  r = await a('POST', 'api/market/watch', { items: [{ symbol: 'ACME' }, { symbol: 'NAO.EXISTE' }, { symbol: 'mau símbolo' }] });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.items.ACME.currency, 'USD'); assert.strictEqual(r.body.items.ACME.prices.at(-1)[1], 120);
  assert.match(r.body.items['NAO.EXISTE'].error, /404|delisted/); assert.strictEqual(r.body.items['mau símbolo'], undefined);

  // a página guarda as definições (como ao abrir a app pela primeira vez)
  assert.strictEqual((await a('PUT', 'api/settings', { cats: [{ name: 'Outros', kind: 'other', subs: [] }] })).status, 200);
  // MCP
  const tok = (await a('POST', 'api/mcp/tokens', { name: 'Claude' })).body.token;
  let N = 0;
  const T = async (name, args = {}) => {
    const x = await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: ++N, method: 'tools/call', params: { name, arguments: args } }) });
    const res = (await x.json()).result; return res.isError ? { error: res.content[0].text } : JSON.parse(res.content[0].text);
  };
  assert.deepStrictEqual((await T('watchlist')).ativos, []);
  assert.strictEqual((await T('gerir_watchlist', { acao: 'pesquisar', simbolo: 'Acme' })).resultados[0].symbol, 'ACME');
  assert.match((await T('gerir_watchlist', { acao: 'adicionar', simbolo: 'NAO.EXISTE' })).error, /não tem cotações/);
  let w = await T('gerir_watchlist', { acao: 'adicionar', simbolo: 'ACME', alvo: 100, nota: 'esperar correção' });
  assert.strictEqual(w.ativo.name, 'Acme Corp'); assert.strictEqual(w.ativo.addedPx, 120); assert.deepStrictEqual(w.ativo.targets.map(t => [t.side, t.px]), [['buy', 100]]);
  assert.match((await T('gerir_watchlist', { acao: 'adicionar', simbolo: 'ACME' })).error, /Já está/);
  const L = await T('watchlist');
  assert.strictEqual(L.ativos.length, 1);
  assert.strictEqual(L.ativos[0].preco, 120); assert.strictEqual(L.ativos[0].moeda, 'USD'); assert.strictEqual(L.ativos[0].variacao_pct.ytd, 20);
  assert.strictEqual(L.ativos[0].distancia_alvo_pct, -16.67); assert.strictEqual(L.ativos[0].desde_que_acrescentado_pct, 0);
  // alvos de compra e de venda, um deles a crescer; `alvo` só troca os de compra
  assert.match((await T('gerir_watchlist', { acao: 'editar', simbolo: 'ACME', alvos: [{ tipo: 'outro', preco: 1 }] })).error, /compra ou venda/);
  await T('gerir_watchlist', { acao: 'editar', simbolo: 'ACME', alvos: [{ tipo: 'compra', preco: 90 }, { tipo: 'venda', preco: 115, cresce_pct_ano: 10 }] });
  let k = (await T('watchlist')).ativos[0];
  assert.strictEqual(k.zona, 'venda'); assert.strictEqual(k.alvo, 90); assert.strictEqual(k.alvos.length, 2); assert.strictEqual(k.alvos[1].cresce_pct_ano, 10); assert.strictEqual(k.alvos[1].atingido, true);
  await T('gerir_watchlist', { acao: 'editar', simbolo: 'ACME', alvo: 125 });
  k = (await T('watchlist')).ativos[0]; assert.deepStrictEqual(k.alvos.map(t => [t.tipo, t.preco]), [['venda', 115], ['compra', 125]]);
  // por métrica: sem contas, o preço do alvo fica por saber
  assert.match((await T('gerir_watchlist', { acao: 'editar', simbolo: 'ACME', alvos: [{ tipo: 'compra', metrica: 'pe', valor: 0 }] })).error, /metrica e valor/);
  await T('gerir_watchlist', { acao: 'editar', simbolo: 'ACME', alvos: [{ tipo: 'venda', preco: 115 }, { tipo: 'compra', metrica: 'dcf', valor: -20 }] });
  k = (await T('watchlist')).ativos[0]; assert.deepStrictEqual([k.zona, k.alvos[1].regra, k.alvos[1].preco_hoje, k.alvos[1].atingido], ['venda', '20% abaixo do DCF', null, false]);
  // a app vê o mesmo nas definições
  const st = await a('GET', 'api/state'); assert.strictEqual(st.body.settings.watchlist[0].sym, 'ACME');
  w = await T('gerir_watchlist', { acao: 'editar', simbolo: 'acme', alvo: 0 });
  assert.deepStrictEqual(w.ativo.targets.map(t => t.side), ['sell']); assert.strictEqual(w.ativo.note, 'esperar correção');
  assert.strictEqual((await T('gerir_watchlist', { acao: 'remover', simbolo: 'ACME' })).removido.sym, 'ACME');
  assert.match((await T('gerir_watchlist', { acao: 'remover', simbolo: 'ACME' })).error, /Não está/);
});

test('preços-alvo por métrica: múltiplos e DCF', () => {
  assert.deepStrictEqual(Invest.cleanTargets([{ side: 'buy', m: 'pe', x: '20', px: 9 }, { m: 'dcf', x: -20 }, { m: 'pe', x: 0 }, { m: 'xx', x: 5 }, { m: 'dcf', x: -95 }], '2026-12-23'), [{ side: 'buy', m: 'pe', x: 20 }, { side: 'buy', m: 'dcf', x: -20 }]);
  const V = { pe: 5, dcf: 200, ps: null }, w = { targets: [{ side: 'buy', m: 'pe', x: 20 }, { side: 'sell', m: 'dcf', x: 10 }, { side: 'buy', m: 'ps', x: 3 }] };
  let s = Invest.targetState(w, 90, [], '2026-12-23', V);
  assert.deepStrictEqual(s.list.map(t => t.now == null ? null : Math.round(t.now)), [100, 220, null]); assert.strictEqual(s.hit, 'buy'); assert.strictEqual(s.list[2].hit, false);
  s = Invest.targetState(w, 90, [], '2026-12-23'); assert.deepStrictEqual([s.hit, s.buy, s.sell], [null, null, null]);   // sem contas não há zona
  assert.deepStrictEqual(s.list.map(Invest.metricRule), ['P/E de 20', '10% acima do DCF', 'Preço / vendas de 3']);
  const iv = Invest.cleanTargets([{ side: 'buy', m: 'iv', x: -20 }], '2026-12-23'); assert.strictEqual(Invest.metricRule(iv[0]), '20% abaixo do valor intrínseco');
  assert.strictEqual(Invest.targetAt(iv[0], '2026-12-23', null, { iv: 200 }), 160); assert.strictEqual(Invest.targetAt(iv[0], '2026-12-23', null, { iv: null }), null);
});
