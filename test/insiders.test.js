'use strict';
// Transações de insiders: leitura das declarações (Form 4), totais, rota da app e ferramenta MCP (com uma SEC falsa).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const I = require('../public/insiders.js');

const v = x => `<value>${x}</value>`;
const line = ([date, code, q, p, ad, after, own = 'D', nature = '', title = 'Common Stock']) => `<nonDerivativeTransaction><securityTitle>${v(title)}</securityTitle><transactionDate>${v(date)}</transactionDate><transactionCoding><transactionFormType>4</transactionFormType><transactionCode>${code}</transactionCode><equitySwapInvolved>0</equitySwapInvolved></transactionCoding>
 <transactionAmounts><transactionShares>${v(q)}</transactionShares><transactionPricePerShare>${p == null ? '<footnoteId id="F1"/>' : v(p) + '<footnoteId id="F1"/>'}</transactionPricePerShare><transactionAcquiredDisposedCode>${v(ad)}</transactionAcquiredDisposedCode></transactionAmounts>
 <postTransactionAmounts><sharesOwnedFollowingTransaction>${v(after)}</sharesOwnedFollowingTransaction></postTransactionAmounts><ownershipNature><directOrIndirectOwnership>${v(own)}</directOrIndirectOwnership>${nature ? `<natureOfOwnership>${v(nature)}</natureOfOwnership>` : ''}</ownershipNature></nonDerivativeTransaction>`;
const holding = (after, nature) => `<nonDerivativeHolding><securityTitle>${v('Common Stock')}</securityTitle><postTransactionAmounts><sharesOwnedFollowingTransaction>${v(after)}</sharesOwnedFollowingTransaction></postTransactionAmounts><ownershipNature><directOrIndirectOwnership>${v('I')}</directOrIndirectOwnership><natureOfOwnership>${v(nature)}</natureOfOwnership></ownershipNature></nonDerivativeHolding>`;
const owner = ([name, cik, rel, title]) => `<reportingOwner><reportingOwnerId><rptOwnerCik>${cik}</rptOwnerCik><rptOwnerName>${name}</rptOwnerName></reportingOwnerId><reportingOwnerRelationship><${rel}>1</${rel}>${title ? `<officerTitle>${title}</officerTitle>` : ''}</reportingOwnerRelationship></reportingOwner>`;
const form4 = ({ cik = '0000000042', owners = [['DOE JANE A', '0000000100', 'isOfficer', 'Chief Executive Officer']], plan = 0, tx = [], hold = '' }) => `<?xml version="1.0"?><ownershipDocument><documentType>4</documentType><issuer><issuerCik>${cik}</issuerCik><issuerName>Acme</issuerName></issuer>${owners.map(owner).join('')}<aff10b5One>${plan}</aff10b5One><nonDerivativeTable>${tx.map(line).join('')}${hold}</nonDerivativeTable></ownershipDocument>`;
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

test('nomes: apelido primeiro na SEC, empresas como estão', () => {
  for (const [a, b] of [['DOE JANE A', 'Jane A Doe'], ['Doe John', 'John Doe'], ['VAN DYKE MARY', 'Mary Van Dyke'], ["O'NEIL ANA JR", "Ana O'Neil Jr"], ['Alfa Capital LLC', 'Alfa Capital LLC'], ['SILVA &amp; CO', 'SILVA & CO']]) assert.strictEqual(I.person(a), b);
});
test('declaração: junta as linhas da mesma ordem e sabe com quantas ações a pessoa ficou', () => {
  const L = I.parse(form4({ plan: 1, tx: [['2026-12-01', 'M', 1000, 0, 'A', 11000], ['2026-12-01', 'S', 600, 100, 'D', 10400], ['2026-12-01', 'S', 400, 110, 'D', 10000]], hold: holding(5000, 'By Trust') }), 42);
  assert.deepStrictEqual(L.map(t => [t.k, t.up, t.q, t.p, t.after, t.plan, t.who, t.role]), [['M', true, 1000, null, 16000, false, 'Jane A Doe', 'CEO'], ['S', false, 1000, 104, 15000, true, 'Jane A Doe', 'CEO']]);
  assert.strictEqual(I.share(L[1]), 1000 / 16000); assert.strictEqual(I.value(L[1]), 104000);
  // sem preço (só uma nota), um tipo pouco comum, um administrador e várias pessoas na mesma declaração
  const [a] = I.parse(form4({ owners: [['Silva Rui', 7, 'isDirector'], ['Silva Family Trust', 8, 'isTenPercentOwner']], tx: [['2026-12-02', 'W', 10, null, 'A', 10]] }), '42'); assert.deepStrictEqual([a.k, a.p, a.role, a.who], ['J', null, 'adm', 'Rui Silva +1']);
  assert.strictEqual(I.share({ k: 'P', q: 10, after: 10 }), null);
  // a empresa a declarar ações de outra, e uma página que não é uma declaração
  assert.deepStrictEqual(I.parse(form4({ cik: '99', tx: [['2026-12-01', 'P', 1, 1, 'A', 1]] }), 42), []); assert.strictEqual(I.parse('<html>erro</html>', 42), null);
});
test('correções substituem, o mesmo negócio de um grupo conta uma vez, desdobramentos e totais', () => {
  const f = (acc, date, xml, amend) => ({ acc, date, doc: 'x.xml', amend, tx: I.parse(xml, 42) }), sale = (q, p, cik = 100, name = 'DOE JANE') => form4({ owners: [[name, cik, 'isTenPercentOwner']], tx: [['2026-12-01', 'S', q, p, 'D', 500]] });
  let L = I.merge([f('b', '2026-12-05', sale(120, 10), true), f('a', '2026-12-02', sale(100, 10))]); assert.deepStrictEqual(L.map(t => [t.q, t.acc]), [[120, 'b']]);
  L = I.merge([f('a', '2026-12-02', sale(100, 10)), f('b', '2026-12-02', sale(100, 10, 200, 'Fundo LP'))]); assert.strictEqual(L.length, 1);
  L = I.merge([f('a', '2026-12-02', sale(100, 10)), f('b', '2026-12-02', sale(100, 11, 200))]); assert.strictEqual(L.length, 2); assert.deepStrictEqual(I.totals(L).free, { n: 2, v: 2100, who: 2 });
  assert.deepStrictEqual(I.merge([f('a', '2026-12-02', sale(100, 10))], '2026-12-02'), []);
  const [t] = I.adjust(L, [['2026-12-10', 10]]); assert.deepStrictEqual([t.q, t.after, I.value(t)], [1000, 5000, 1000 * t.p]); assert.strictEqual(I.adjust(L, [['2026-11-10', 10]])[0].q, 100);
  assert.strictEqual(I.since('2026-08-31', 6), '2026-02-28'); assert.strictEqual(I.since('2026-12-25', 12), '2025-12-25');
});

test('rota e MCP: lê cada declaração uma vez, continua depois de uma falha', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-ins-')), got = []; let down = false;
  const F = [['4', day(3), 'xslF345X06/a.xml', form4({ tx: [[day(5), 'P', 100, 50, 'A', 1100]] })], ['4', day(10), 'xslF345X06/b.xml', form4({ plan: 1, tx: [[day(12), 'S', 200, 40, 'D', 800]] })], ['4', day(20), 'c.xml', form4({ tx: [[day(21), 'A', 50, 0, 'A', 1000]] })], ['8-K', day(4), 'd.htm', ''], ['4', day(500), 'xslF345X06/e.xml', form4({ tx: [[day(501), 'P', 1, 1, 'A', 1]] })], ['4', day(30), '../f.xml', '']];
  const subs = { name: 'Acme Corp', filings: { recent: { form: F.map(x => x[0]), filingDate: F.map(x => x[1]), primaryDocument: F.map(x => x[2]), accessionNumber: F.map((x, i) => `0000000042-26-${String(i + 1).padStart(6, '0')}`) } } };
  const fake = http.createServer((q, s) => { const p = q.url; if (p.endsWith('company_tickers.json')) return s.end(JSON.stringify({ 0: { cik_str: 42, ticker: 'ACME', title: 'Acme' } })); if (p.startsWith('/submissions/')) return s.end(JSON.stringify(subs));
    got.push(p); if (down && p.endsWith('b.xml')) { s.writeHead(503); return s.end(); } const x = F.find(x => p.endsWith('/' + x[2].split('/').at(-1))); s.end(x ? x[3] : ''); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r)); const at = 'http://127.0.0.1:' + fake.address().port;
  Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off', SEC_BASE: at }); for (const k of ['ADMIN_USERNAME', 'ADMIN_PASSWORD', 'SEC', 'SEC_CONTACT', 'MCP']) delete process.env[k];
  const srv = require('../server/server.js'); await srv.init(); const s = http.createServer(srv.handle); await new Promise(r => s.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.address().port}/`;
  try {
    let cookie = ''; const a = async (method, p, body) => { const r = await fetch(base + 'api/' + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body ? JSON.stringify(body) : undefined }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, body: await r.json().catch(() => ({})) }; };
    assert.strictEqual((await a('GET', 'company/insiders?symbol=ACME')).status, 401);
    await a('POST', 'auth/setup', { username: 'ana', password: 'palavra-passe-1' });
    assert.strictEqual((await a('GET', 'company/insiders?symbol=ACME')).body.need, 'contact'); await a('PUT', 'company/contact', { contact: 'ana@exemplo.pt' });
    down = true; let r = (await a('GET', 'company/insiders?symbol=acme')).body; assert.strictEqual(r.stale, true); assert.strictEqual(r.left, 2); assert.deepStrictEqual(r.tx.map(t => t.k), ['P']); assert.match(r.err, /503/);
    down = false; r = (await a('GET', 'company/insiders?symbol=ACME')).body; assert.strictEqual(r.left, 0); assert.strictEqual(r.busy, false); assert.deepStrictEqual(r.tx.map(t => [t.k, t.plan]), [['P', false], ['S', true], ['A', false]]); assert.strictEqual(r.name, 'Acme Corp');
    assert.deepStrictEqual(got.map(p => p.split('/').at(-1)), ['a.xml', 'b.xml', 'b.xml', 'c.xml']); assert.ok(got.every(p => !p.includes('xsl')));   // cada uma lida uma vez, sem a pasta da versão para o browser
    await a('GET', 'company/insiders?symbol=ACME'); assert.strictEqual(got.length, 4);
    assert.match((await a('GET', 'company/insiders?symbol=NADA')).body.none, /lista da SEC/);
    const tok = (await a('POST', 'mcp/tokens', { name: 't' })).body.token, mcp = async args => JSON.parse((await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'insiders_empresa', arguments: args } }) })).json()).result.content[0].text);
    const m = await mcp({ simbolo: 'ACME' }); assert.deepStrictEqual([m.compras_em_bolsa.valor, m.vendas_em_bolsa.valor, m.vendas_sem_plano.valor, m.transacoes.length, m.por_ler], [5000, 8000, 0, 2, 0]); assert.strictEqual(m.transacoes[0].parte_do_que_tinha_pct, 10); assert.match(m.transacoes[0].declaracao, /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/42\/\d{18}\/xslF345X06\/a\.xml$/);
    assert.strictEqual((await mcp({ simbolo: 'ACME', tudo: true })).transacoes.length, 3);
  } finally { s.close(); fake.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
test('em inglês as contas dão o mesmo, e as abas do ativo continuam a abrir', () => {
  const T = require('../server/i18n.js'), src = f => T.js('en', fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8')), m = { exports: {} }; new Function('module', src('insiders.js'))(m);
  const L = [{ k: 'S', up: false, plan: false, q: 2, p: 5, ids: [1] }, { k: 'P', up: true, plan: false, q: 1, p: 5, ids: [1] }]; assert.deepStrictEqual(m.exports.totals(L), I.totals(L)); assert.strictEqual(I.totals(L).free.v, 10);
  const [, tabs, paths] = /const ATABS=(\[\[.*?\]\]), ATAB_PATH=(\{.*?\});/.exec(src('app.js')), P = new Function('return ' + paths)(); assert.deepStrictEqual(new Function('return ' + tabs)().slice(1).map(t => t[0]), Object.keys(P));
});
