'use strict';
// Grandes investidores: leitura das carteiras (13F) e das declarações de 5% (13D/13G), comparação de trimestres, rotas da app e ferramentas
// MCP, com uma SEC e uma Alpha Vantage falsas. Nomes e números inventados.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const F = require('../public/fundos.js');
const { carteira, participacao, zip } = require('./fundos-falsos.js');

test('carteira: soma as linhas do mesmo título, separa opções e dívida, com ou sem prefixo', () => {
  const rows = [['ALFA CORP', '111111111', 1000, 10], ['ALFA CORP', '111111111', 500, 5], ['ALFA CORP', '111111111', 300, 3, 'Put'], ['BETA INC', '222222222', 800, 800, '', 'PRN']];
  for (const ns of ['', 'ns1:']) { const p = F.parse(carteira(rows, { ns })); assert.strictEqual(p.add, false); assert.deepStrictEqual(p.rows.map(r => [r.c, r.o, r.v, r.q]), [['111111111', '', 1500, 15], ['111111111', 'P', 300, 3], ['222222222', 'D', 800, 800]]); }
  assert.strictEqual(F.parse('<html>erro</html>'), null); assert.deepStrictEqual(F.parse(carteira([])).rows, []);
  // quem ainda escreve os valores em milhares
  assert.deepStrictEqual(F.parse(carteira([['A', '111111111', 100, 1000], ['B', '222222222', 50, 1000], ['C', '333333333', 9, 2]])).rows.map(r => r.v), [100000, 50000, 9000]);
});
test('correções: uma completa substitui, a outra só acrescenta', () => {
  const x = (acc, date, rows, add = false) => ({ acc, date, add, rows: rows.map(([c, q]) => ({ c, n: c, t: '', v: q * 10, q, o: '' })) }), q = L => F.combine(L).rows.map(r => [r.c, r.q]);
  assert.deepStrictEqual(q([x('2', '2026-08-20', [['b', 5]], true), x('1', '2026-08-14', [['a', 1]])]), [['a', 1], ['b', 5]]);
  assert.deepStrictEqual(q([x('1', '2026-08-14', [['a', 1]]), x('2', '2026-08-20', [['a', 9]]), x('3', '2026-08-21', [['c', 2]], true)]), [['a', 9], ['c', 2]]);
});
test('o que mudou no trimestre, sem confundir um desdobramento com compras', () => {
  const r = (c, q, p, o = '') => ({ c, n: c, t: '', v: q * p, q, o }), L = F.diff([r('a', 150, 10), r('b', 50, 10), r('c', 10, 10), r('d', 1000, 12), r('e', 7, 10), r('a', 5, 10, 'P')], [r('a', 100, 10), r('b', 100, 10), r('d', 100, 118), r('e', 7, 9), r('f', 3, 10)]), g = (c, o = '') => L.find(x => x.c === c && x.o === o);
  assert.deepStrictEqual(['a', 'b', 'c', 'd', 'e', 'f'].map(c => g(c).m), ['up', 'down', 'new', 'same', 'same', 'out']); assert.ok(Math.abs(g('a').d - .5) < 1e-9); assert.strictEqual(g('f').was, 30);
  assert.strictEqual(g('a', 'P').w, null); assert.ok(Math.abs(L.reduce((s, x) => s + (x.w || 0), 0) - 1) < 1e-9); assert.strictEqual(F.diff([r('a', 1, 1)], null)[0].m, null);
  assert.strictEqual(F.split(100, 100, 50, 100), 1);   // o preço caiu para metade, mas as ações são as mesmas
});
test('prazos, nomes, CUSIP e índice da SEC', () => {
  assert.deepStrictEqual(['2026-09-30', '2026-12-31', '2025-12-31', '2026-06-30'].map(F.deadline), ['2026-11-16', '2027-02-16', '2026-02-17', '2026-08-14']); assert.strictEqual(F.nextQuarter('2026-12-31'), '2027-03-31');
  assert.strictEqual(F.season(Date.parse('2026-12-25')), '2026-09-30'); assert.strictEqual(F.season(Date.parse('2027-02-16T12:00Z')), '2026-09-30'); assert.strictEqual(F.season(Date.parse('2027-02-17')), '2026-12-31');
  assert.strictEqual(F.title('BANCO DO PORTO CORP'), 'Banco Do Porto Corp'); assert.strictEqual(F.title('Alfa LLC'), 'Alfa LLC'); assert.strictEqual(F.norm('Alfa Corp /DE/'), F.norm('ALFA CORPORATION'));
  assert.strictEqual(F.cusip('US1111111119'), '111111111'); assert.strictEqual(F.cusip('NL0010273215'), ''); assert.ok(F.match('cap farol', 'FAROL CAPITAL LLC'));
  assert.deepStrictEqual(F.index('Form Type\n13F-HR           FAROL CAPITAL 3 LLC       77      2026-11-13  edgar/data/77/x.txt\n13F-NT   OUTRO  78  2026-11-13  edgar/data/78/x.txt\n13F-HR/A  SERRA  79  20261113  edgar/data/79/x.txt'), [[77, 'FAROL CAPITAL 3 LLC'], [79, 'SERRA']]);
  assert.deepStrictEqual(F.followed({ fundos: [{ cik: 77, name: 'A' }, { cik: '77' }, null, { cik: -1 }, { cik: 1067983 }] }), [{ cik: 77, name: 'A' }, { cik: 1067983, name: 'Berkshire Hathaway' }]);
});
test('quem tem mais de 5%: a maior pessoa do grupo, a última declaração de cada um e a anterior', () => {
  const g = F.stake(participacao('G', { cik: '0000000042', id: 9, P: [['Fundo A', 10, 6.1], ['Fundo Mãe', 20, 8.4]] }), 42), d = F.stake(participacao('D', { cik: '42', id: 8, P: [['Colina LP', 5, 5.3]] }), 42);
  assert.deepStrictEqual([g.who, g.pct, g.q, g.more, g.id], ['Fundo Mãe', 8.4, 20, 1, 9]); assert.deepStrictEqual([d.who, d.pct, d.event], ['Colina LP', 5.3, '2026-11-02']); assert.strictEqual(F.stake(participacao('G', { cik: '43', id: 9, P: [['X', 1, 6]] }), 42), false); assert.strictEqual(F.stake('nada', 42), null);
  const L = F.holders([{ acc: '2', date: '2026-05-01', kind: 'G', s: g }, { acc: '1', date: '2025-05-01', kind: 'G', s: { ...g, pct: 8 } }, { acc: '3', date: '2026-11-04', kind: 'D', s: d }, { acc: '4', date: '2026-11-05', kind: 'G', s: null }]); assert.deepStrictEqual(L.map(x => [x.who, x.pct, x.was, x.kind]), [['Fundo Mãe', 8.4, 8, 'G'], ['Colina LP', 5.3, null, 'D']]);
  const j = { filings: { recent: { form: ['SCHEDULE 13G/A', 'SC 13G', 'SCHEDULE 13D'], filingDate: ['2026-01-02', '2024-01-02', '2026-01-01'], primaryDocument: ['xslX/primary_doc.xml', 'a.txt', 'primary_doc.xml'], accessionNumber: ['0000000001-26-000001', '0000000001-24-000001', '0000000001-26-000002'] } } }; assert.deepStrictEqual(F.stakes(j).map(x => x.kind), ['G', 'D']);
});

const HOLD = (name, q, c, at = '2026-09-30') => ({ holder_name: name, shares_held: String(q), shares_changed: String(c), last_reported: at });
const CROWD = { symbol: 'ALFA', total_institutional_shares: '700', total_institutional_ownership_percentage: '70%', holdings: [HOLD('ANTIGA GESTORA', 500, 5, '2025-12-31'), HOLD('INDICE GLOBAL', 100, 10), HOLD('PEDRA LLC', 50, 50), HOLD('VENTO', 20, -5), HOLD('RIO', 10, 0), HOLD('SAIU', 0, -9)] };
test('quem tem mais ações: só o trimestre mais recente', () => {
  const c = F.crowd(CROWD); assert.strictEqual(c.period, '2026-09-30'); assert.deepStrictEqual(c.mix, { new: 1, up: 1, same: 1, down: 1, out: 1 }); assert.strictEqual(c.n, 4);
  assert.deepStrictEqual(c.top.map(x => [x.name, x.m]), [['Indice Global', 'up'], ['Pedra LLC', 'new'], ['Vento', 'down'], ['Rio', 'same']]); assert.ok(Math.abs(c.top[0].pct - .1) < 1e-9); assert.ok(Math.abs(c.top[2].d + .2) < 1e-9); assert.strictEqual(F.crowd({}), null);
});

test('rotas e MCP: lê cada entrega uma vez, junta símbolos e respeita os limites', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-fnd-')), got = []; let av = 0, avBody = CROWD;
  const ago = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const ACC = n => `0000000077-26-${String(n).padStart(6, '0')}`, subs = (name, L) => JSON.stringify({ name, filings: { recent: { form: L.map(x => x[0]), filingDate: L.map(x => x[1]), reportDate: L.map(x => x[2]), primaryDocument: L.map(x => x[3]), accessionNumber: L.map(x => x[4]) } } });
  const S = { 77: subs('FAROL CAPITAL LLC', [['13F-HR', ago(20), '2026-09-30', 'p.xml', ACC(3)], ['13F-HR', '2026-08-14', '2026-06-30', 'p.xml', ACC(2)], ['13F-HR', '2026-05-14', '2026-03-31', 'p.xml', ACC(1)]]), 78: subs('Só Avisos', [['13F-NT', '2026-11-13', '2026-09-30', 'p.xml', ACC(9)]]), 42: subs('Alfa Corp', [['SCHEDULE 13D', ago(30), '', 'xslX/primary_doc.xml', ACC(5)]]) };
  const T = { [ACC(3)]: carteira([['ALFA CORP', '111111111', 6000, 60], ['GAMA PLC', 'G33333333', 4000, 40]]), [ACC(2)]: carteira([['ALFA CORP', '111111111', 4000, 40], ['BETA INC', '222222222', 1000, 10]]) };
  const fake = http.createServer((q, s) => { const p = q.url;
    if (p.startsWith('/query')) { av++; return s.end(JSON.stringify(avBody)); } if (p.endsWith('company_tickers.json')) return s.end(JSON.stringify({ 0: { cik_str: 42, ticker: 'ALFA', title: 'Alfa Corp' }, 1: { cik_str: 43, ticker: 'GAMA', title: 'Gama plc' }, 2: { cik_str: 44, ticker: 'BE-B', title: 'Outra' } }));
    const c = /CIK0*(\d+)\.json$/.exec(p); if (c) return S[c[1]] ? s.end(S[c[1]]) : (s.writeHead(404), s.end()); got.push(p);
    if (p.includes('cnsfails')) { if (got.filter(x => x.includes('cnsfails')).length < 3) { s.writeHead(404); return s.end(); } return s.end(zip('SETTLEMENT DATE|CUSIP|SYMBOL|QUANTITY (FAILS)|DESCRIPTION|PRICE\n20261201|222222222|BEB|5|BETA|1.0\n')); }
    if (p.endsWith('form.gz')) return s.end(zlib.gzipSync('13F-HR      FAROL CAPITAL LLC    77    2026-11-13    edgar/data/77/a.txt\n13F-HR      FAROL NORTE LP    79    2026-11-13    edgar/data/79/a.txt\n'));
    const t = Object.keys(T).find(k => p.endsWith('/' + k + '.txt')); if (t) return s.end(T[t]); if (p.endsWith('primary_doc.xml')) return s.end(participacao('D', { cik: 42, id: 8, P: [['Colina LP', 5, 5.3]] })); s.writeHead(404); s.end(); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r)); const at = 'http://127.0.0.1:' + fake.address().port;
  Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off', SEC_BASE: at, ALPHA_VANTAGE_BASE: at, SEC_CONTACT: 'ana@exemplo.pt' }); for (const k of ['ADMIN_USERNAME', 'ADMIN_PASSWORD', 'SEC', 'MCP', 'ALPHA_VANTAGE_KEY']) delete process.env[k];
  const srv = require('../server/server.js'); await srv.init(); const s = http.createServer(srv.handle); await new Promise(r => s.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.address().port}/`;
  try {
    let cookie = ''; const a = async (method, p, body) => { const r = await fetch(base + 'api/' + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body ? JSON.stringify(body) : undefined }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, body: await r.json().catch(() => ({})) }; };
    assert.strictEqual((await a('GET', 'funds')).status, 401); await a('POST', 'auth/setup', { username: 'ana', password: 'palavra-passe-1' });
    assert.deepStrictEqual((await a('GET', 'funds')).body, { left: 0, funds: [] });
    const U = path.join(dir, 'users'), uid = fs.readdirSync(U).find(x => fs.statSync(path.join(U, x)).isDirectory()), put = o => fs.writeFileSync(path.join(U, uid, 'settings.json'), JSON.stringify(o)); put({ fundos: [{ cik: 77, name: 'Farol' }, { cik: 78, name: 'Avisos' }] });
    let r = (await a('GET', 'funds?mine=ALFA:US1111111119,XPTO')).body; assert.deepStrictEqual([r.funds[0].name, r.funds[0].period, r.funds[0].total, r.funds[0].common, r.funds[0].top], ['Farol Capital LLC', '2026-09-30', 10000, 1, 1]); assert.match(r.funds[1].err, /não entrega a carteira/);
    r = (await a('GET', 'funds/one?cik=77&mine=GAMA')).body; assert.deepStrictEqual(r.rows.map(x => [x.sym, x.m, x.mine || '']), [['ALFA', 'up', ''], ['GAMA', 'new', 'GAMA'], ['BE-B', 'out', '']]);   // pelo nome, pelo nome e pela lista de CUSIP
    assert.strictEqual(got.filter(p => p.endsWith('.txt')).length, 2);   // só os dois últimos trimestres, uma vez cada um
    assert.strictEqual((await a('GET', 'funds/one?cik=abc')).status, 400); assert.match((await a('GET', 'funds/one?cik=999')).body.none, /./);
    r = (await a('GET', 'funds/search?q=farol')).body; assert.deepStrictEqual(r.list.map(x => x.cik), [79, 77]); assert.strictEqual((await a('GET', 'funds/search?q=buffett')).body.list[0].cik, 1067983);
    r = (await a('GET', 'company/investors?symbol=ALFA')).body; assert.strictEqual(r.left, 0); assert.strictEqual(r.key, false); assert.strictEqual(r.top, null); assert.deepStrictEqual(r.funds[0].rows.map(x => [x.q, x.m]), [[60, 'up']]); assert.deepStrictEqual(r.five.list.map(x => [x.who, x.pct, x.kind]), [['Colina LP', 5.3, 'D']]);
    assert.strictEqual((await a('GET', 'company/holders?symbol=ALFA')).body.need, 'avkey'); assert.strictEqual(av, 0);
    put({ fundos: [{ cik: 77 }], avKey: 'chave-secreta' }); avBody = { Information: 'limit of 25 requests per day chave-secreta' }; r = await a('GET', 'company/holders?symbol=ALFA'); assert.strictEqual(r.status, 429); assert.ok(!JSON.stringify(r.body).includes('chave'));
    avBody = CROWD; r = (await a('GET', 'company/holders?symbol=ALFA')).body; assert.strictEqual(r.list.top[0].name, 'Indice Global'); await a('GET', 'company/holders?symbol=ALFA'); assert.strictEqual(av, 2); assert.strictEqual((await a('GET', 'company/investors?symbol=ALFA')).body.top.list.n, 4);
    const tok = (await a('POST', 'mcp/tokens', { name: 't' })).body.token, mcp = async (name, args) => JSON.parse((await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json()).result.content[0].text);
    let m = await mcp('carteira_investidor', { investidor: '77', mudancas: true }); assert.deepStrictEqual(m.lista.map(x => [x.simbolo, x.no_trimestre, x.mudanca_pct]), [['ALFA', 'reforçou', 50], ['GAMA', 'posição nova', undefined], ['BE-B', 'vendeu tudo', undefined]]);
    assert.strictEqual((await mcp('carteira_investidor', { investidor: 'farol' })).escolhe_um.length, 2); assert.ok((await mcp('carteira_investidor', {})).sugestoes.length > 5);
    put({ fundos: [{ cik: 77 }], watchlist: [{ sym: 'ALFA', name: 'ALFA CORP' }] }); do { r = (await a('GET', 'funds/news')).body; } while (r.left); assert.deepStrictEqual(r.items.map(x => [x.t, x.name]), [['fund', 'Alfa Corp'], ['five', 'Alfa Corp']]); assert.deepStrictEqual(r.stats.ALFA, { buy: 0, sell: 0, funds: 1 });
    m = await mcp('novidades_investidores', { simbolo: 'alfa' }); assert.deepStrictEqual(m.lista.map(x => x.tipo), ['investidor seguido', 'passou os 5%']); assert.strictEqual(m.lista[0].mudanca_pct, 50);
    m = await mcp('investidores_empresa', { simbolo: 'ALFA' }); assert.strictEqual(m.investidores_seguidos[0].posicoes[0].peso_pct, 60); assert.match(m.mais_de_5_pct[0].tipo, /^13D/); assert.strictEqual(m.quem_tem_mais_acoes.instituicoes, 4);
  } finally { s.close(); fake.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
test('em inglês as contas dão o mesmo', () => {
  const T = require('../server/i18n.js'), m = { exports: {} }; new Function('module', T.js('en', fs.readFileSync(path.join(__dirname, '..', 'public', 'fundos.js'), 'utf8')))(m);
  const r = (c, q) => ({ c, n: c, t: '', v: q * 10, q, o: '' }), A = [r('a', 5), r('b', 2)], B = [r('a', 1), r('c', 2)]; assert.deepStrictEqual(m.exports.diff(A, B), F.diff(A, B)); assert.deepStrictEqual(m.exports.crowd(CROWD), F.crowd(CROWD));
});
