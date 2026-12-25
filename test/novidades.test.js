'use strict';
// Novidades de insiders e grandes investidores: a lista, os valores das colunas, a leitura em segundo plano e a rota. Dados inventados.
const test = require('node:test');
const assert = require('node:assert');
const N = require('../server/novidades.js');
const F = require('../public/fundos.js');
const Sec = require('../server/sec.js');
const Alerts = require('../server/alerts.js');
const { carteira, participacao } = require('./fundos-falsos.js');

test('passar os 5%: só quem entra, não quem já lá estava', () => {
  const f = (acc, date, id, pct, x = {}) => ({ acc, date, kind: 'G', s: { id, who: 'P' + id, pct }, ...x });
  assert.deepStrictEqual(F.crossings([f('1', '2026-01-01', 1, 6), f('2', '2026-02-01', 1, 7), f('3', '2026-03-01', 1, 4), f('4', '2026-04-01', 1, 5), f('5', '2026-01-01', 2, 8, { amend: true }), f('6', '2026-02-01', 3, 4.9), { acc: '7', date: '2026-01-01', s: null }]).map(x => x.acc), ['1', '4']);
  assert.deepStrictEqual(F.stakes({ filings: { recent: { form: ['SCHEDULE 13G/A', 'SCHEDULE 13D'], accessionNumber: ['0000000001-26-000001', '0000000001-26-000002'], filingDate: ['2026-01-01', '2026-01-02'], primaryDocument: ['a.xml', 'b.xml'] } } }).map(x => [x.kind, !!x.amend]), [['G', true], ['D', false]]);
});
test('lista e colunas: junta por declaração, por ordem, sem o que não interessa', () => {
  const t = (acc, id, filed, v, k = 'P', x = {}) => ({ acc, k, up: k === 'P', plan: false, date: filed, filed, q: v / 10, p: 10, after: null, who: 'P' + id, ids: [id], role: 'CEO', ...x });
  const A = { sym: 'ALFA.X', us: 'ALFA', name: 'Alfa', tx: [t('a', 1, '2026-12-01', 1e5), t('a', 1, '2026-12-01', 2e5), t('b', 2, '2026-12-05', 1e4), t('c', 3, '2026-12-06', 2e6, 'S'), t('d', 3, '2026-12-07', 9e5, 'S'), t('e', 3, '2026-12-08', 5e6, 'S', { plan: true }), t('f', 4, '2026-03-01', 7e4), t('g', 4, '2025-03-01', 9e9)], five: [{ acc: 'h', date: '2026-12-10', who: 'Colina', pct: 5.3, kind: 'D' }] }, B = { sym: 'BETA', us: 'BETA', name: 'Beta', tx: null, five: null };
  const fund = { cik: 7, name: 'Farol', filed: '2026-11-13', period: '2026-09-30', rows: [{ c: '1', mine: 'ALFA', o: '', m: 'same', v: 5, q: 1, d: 0 }, { c: '2', mine: 'BETA', o: '', m: 'out', v: 0, q: 0, was: 9, d: -1 }] }, D = { companies: [A, B], funds: [fund] }, L = N.feed(D, '2026-12-15');
  assert.deepStrictEqual(L.map(e => [e.t, e.sym, e.d]), [['five', 'ALFA.X', '2026-12-10'], ['sell', 'ALFA.X', '2026-12-06'], ['buy', 'ALFA.X', '2026-12-05'], ['buy', 'ALFA.X', '2026-12-01'], ['fund', 'BETA', '2026-11-13']]); assert.strictEqual(L[2].n, 2); assert.strictEqual(L[3].v, 3e5);
  assert.deepStrictEqual(N.stats(D, '2026-12-15'), { 'ALFA.X': { buy: 3.8e5, sell: 2.9e6, funds: 1 }, BETA: { buy: null, sell: null, funds: 0 } }); assert.strictEqual(N.stats({ companies: [B], funds: [] }, '2026-12-15').BETA.funds, null);
});
test('leitura em segundo plano: uma empresa de cada vez, sem insistir quando a SEC recusa, e um aviso no fim', async () => {
  const files = {}, readJson = async (f, d) => (files[f] ? JSON.parse(files[f]) : d), writeJson = async (f, d) => { files[f] = JSON.stringify(d); }; let T = Date.parse('2026-12-15T12:00:00Z'), n = 0, down = false;
  const form4 = (id, v) => `<ownershipDocument><issuer><issuerCik>42</issuerCik></issuer><reportingOwner><rptOwnerCik>${id}</rptOwnerCik><rptOwnerName>SILVA RUI</rptOwnerName><isDirector>1</isDirector></reportingOwner><nonDerivativeTable><nonDerivativeTransaction><transactionDate><value>2026-12-10</value></transactionDate><transactionCode>P</transactionCode><transactionShares><value>${v}</value></transactionShares><transactionPricePerShare><value>10</value></transactionPricePerShare><transactionAcquiredDisposedCode><value>A</value></transactionAcquiredDisposedCode></nonDerivativeTransaction></nonDerivativeTable></ownershipDocument>`;
  const acc = i => `0000000042-26-${String(i).padStart(6, '0')}`, R = [['4', '2026-12-10', 'a.xml', acc(1), form4(5, 5000)], ['SCHEDULE 13D', '2026-12-11', 'b.xml', acc(2), participacao('D', { cik: 42, id: 8, P: [['Colina LP', 5, 5.3]] })]], sub = (name, L) => ({ name, filings: { recent: { form: L.map(x => x[0]), filingDate: L.map(x => x[1]), reportDate: L.map(x => x[5] || ''), primaryDocument: L.map(x => x[2]), accessionNumber: L.map(x => x[3]) } } });
  const G = [['13F-HR', '2026-11-13', 'p.xml', '0000000077-26-000001', carteira([['ALFA CORP', '111111111', 6000, 60]]), '2026-09-30']];
  const fetchFn = async url => { n++; if (down) return { ok: false, status: 403 }; const ok = b => ({ ok: true, status: 200, json: async () => b, text: async () => b }); if (url.endsWith('company_tickers.json')) return ok({ 0: { cik_str: 42, ticker: 'ALFA', title: 'Alfa Corp' }, 1: { cik_str: 43, ticker: 'BETA', title: 'Beta' } }); if (/CIK0*42\.json/.test(url)) return ok(sub('Alfa', R)); if (/CIK0*43\.json/.test(url)) return ok(sub('Beta', [])); if (/CIK0*77\.json/.test(url)) return ok(sub('Farol', G)); const x = [...R, ...G].find(r => url.includes(r[3].replace(/-/g, ''))); return x ? ok(x[4]) : { ok: false, status: 404 }; };
  const S = Sec.create({ readJson, writeJson, dataDir: '/d', contact: 'ana@exemplo.pt', base: 'http://x', now: () => T, fetchFn }), L = [{ sym: 'ALFA', us: 'ALFA', name: 'Alfa', held: true, isin: 'US1111111119' }, { sym: 'BETA', us: 'BETA', name: 'Beta', held: false }, { sym: 'NADA', us: 'NADA', name: 'Fora dos EUA', held: true }];
  const all = async () => { for (let i = 0; i < 200; i++) { const r = await S.news(L, [77]); if (!r.left) return r; await new Promise(r => setTimeout(r, 5)); } throw new Error('não acabou'); };
  await assert.rejects(Sec.create({ readJson, writeJson, dataDir: '/e', now: () => T, fetchFn }).news(L, []), e => e.need === 'contact');
  assert.strictEqual((await S.news(L, [77], 0)).companies[0].tx, null); let r = await all(); assert.deepStrictEqual(r.companies.map(c => [c.sym, c.tx.length, c.five.length]), [['ALFA', 1, 1], ['BETA', 0, 0]]); assert.strictEqual(r.funds[0].rows[0].mine, 'ALFA'); assert.strictEqual(r.err, '');
  let k = n; await all(); assert.strictEqual(n, k, 'na mesma hora não se pede nada');
  // os avisos: a primeira passagem é o ponto de partida; depois só o que chegou
  const St = { settings: { cats: [], rules: [], accounts: [] }, batches: [] }, A = Alerts.create({ readJson, writeJson, userDir: id => '/u/' + id, now: () => T, prices: () => false, loadState: async () => St, news: () => S.news(L, [77]) }), u = { id: 'u1', username: 'ana' };
  assert.deepStrictEqual((await A.check(u)).log, []); R.unshift(['4', '2026-12-15', 'c.xml', acc(3), form4(6, 7000)]); T += 4 * 36e5; await A.check(u); await all(); const s = await A.check(u);   // a primeira chamada pede a leitura; a segunda já a encontra feita
  assert.deepStrictEqual(s.log.map(e => e.kind).sort(), ['ins_compra', 'ins_varios']); assert.strictEqual(s.log.find(e => e.kind === 'ins_compra').title, 'Um insider comprou Alfa'); T += 4 * 36e5; await A.check(u); await all(); assert.strictEqual((await A.check(u)).log.length, 2);
  down = true; T += 2 * 36e5; k = n; r = await all(); assert.match(r.err, /recusou/); assert.strictEqual(r.companies[0].tx.length, 2, 'fica o que estava guardado'); const tries = n - k; await all(); assert.ok(n - k - tries <= 1 && tries <= 3, 'não insiste');
});
