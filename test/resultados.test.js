'use strict';
// Resultados das empresas: entregas à SEC, documentos e slides, e transcrições da Alpha Vantage (com servidores falsos).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Fund = require('../public/fund.js');
const { empresa } = require('./sec-falsa.js');

const row = (n, desc, file, type) => `<tr><td scope="row">${n}</td><td scope="row">${desc}</td><td scope="row"><a href="/Archives/edgar/data/42/000000004226000001/${file}">${file}</a></td><td scope="row">${type}</td><td scope="row">123</td></tr>`;
const INDEX = `<table class="tableFile" summary="Document Format Files"><tr><th>Seq</th><th>Description</th><th>Document</th><th>Type</th><th>Size</th></tr>
${row(1, '8-K', 'acme.htm', '8-K')}${row(2, 'EX-99.1', 'ex991.htm', 'EX-99.1')}${row(3, 'EX-99.2', 'q3visao.htm', 'EX-99.2')}${row(4, 'Letter &amp; notes', 'ex993.htm', 'EX-99.3')}${[1, 2, 3, 4, 5].map(i => row(4 + i, '', `q3visao00${i}.jpg`, 'GRAPHIC')).join('')}</table>`;
const subs = (fye, L) => ({ name: 'Acme Corp', fiscalYearEnd: fye, filings: { recent: { form: L.map(x => x[0]), filingDate: L.map(x => x[1]), reportDate: L.map(x => x[2]), items: L.map(x => x[3] || ''), accessionNumber: L.map((x, i) => `0000000042-26-${String(i + 1).padStart(6, '0')}`) } } });

test('trimestre fiscal de cada apresentação', () => {
  const q = (d, f) => { const r = Fund.quarterBefore(d, f); return r.y + 'Q' + r.q; };
  assert.strictEqual(q('2026-10-28', '1231'), '2026Q3'); assert.strictEqual(q('2026-01-20', '1231'), '2025Q4');
  assert.strictEqual(q('2026-11-17', '0131'), '2027Q3'); assert.strictEqual(q('2026-02-25', '0131'), '2026Q4');   // o ano fiscal acaba em janeiro
  assert.strictEqual(q('2026-12-09', '1127'), '2026Q4'); assert.strictEqual(q('2026-11-06', '0630'), '2027Q1'); assert.strictEqual(q('2026-10-28', ''), '2026Q3');
});
test('entregas com resultados e documentos', () => {
  const E = Fund.earnings(subs('1231', [['8-K', '2026-10-29', '2026-10-29', '2.02,9.01'], ['8-K', '2026-09-01', '2026-09-01', '5.02'], ['10-Q', '2026-10-30', '2026-09-30']])).events;
  assert.deepStrictEqual(E.map(e => [e.date, e.y, e.q]), [['2026-10-29', 2026, 3]]);
  // empresa estrangeira: só as 6-K feitas pouco depois do fim de um período
  assert.deepStrictEqual(Fund.earnings(subs('1231', [['6-K', '2026-10-14', '2026-09-27'], ['6-K', '2026-04-23', '2026-04-23']])).events.map(e => e.date), ['2026-10-14']);
  assert.deepStrictEqual(Fund.earnings(null).events, []);
  assert.deepStrictEqual(Fund.filingDocs(INDEX).map(d => [d.file, d.kind, d.desc]), [['ex991.htm', 'release', ''], ['q3visao.htm', 'slides', ''], ['ex993.htm', 'letter', 'Letter & notes']]);
  assert.deepStrictEqual(Fund.filingDocs('<p>outra coisa</p>'), []);
});

test('rotas e MCP: documentos, chave, transcrição guardada e limite diário', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-res-')), sec = [], av = []; let limit = false, down = false;
  const fake = http.createServer((q, s) => { const u = new URL(q.url, 'http://x');
    if (u.pathname === '/query') { av.push(u.searchParams.get('quarter')); if (limit) return s.end(JSON.stringify({ Information: 'We have detected your API key as CHAVE-SECRETA and our standard API rate limit is 25 requests per day.' }));
      return s.end(JSON.stringify({ transcript: u.searchParams.get('quarter') === '2026Q3' ? [{ speaker: 'Ana Silva', title: 'CEO', content: 'Bom dia a todos.', sentiment: '0.5' }] : [] })); }
    sec.push(u.pathname); if (u.pathname.endsWith('company_tickers.json')) return s.end(JSON.stringify({ 0: { cik_str: 42, ticker: 'ACME', title: 'Acme' } }));
    if (u.pathname === '/submissions/CIK0000000042.json') return s.end(JSON.stringify(subs('1231', [['8-K', '2026-10-29', '2026-10-29', '2.02,9.01'], ['8-K', '2026-07-30', '2026-07-30', '2.02,9.01']])));
    if (down) { s.writeHead(503); return s.end(); } if (u.pathname.endsWith('q3visao.htm')) return s.end('<DOCUMENT>\n<TYPE>EX-99.2\n<html><body><script>x</script><img src="q3visao001.jpg"></body></html>'); if (u.pathname.endsWith('q3visao001.jpg')) return s.end(Buffer.from([255, 216, 255, 0])); if (u.pathname.endsWith('-index.htm')) return s.end(INDEX); if (u.pathname.includes('companyfacts')) return s.end(JSON.stringify(empresa({ years: [2025], rev: () => 100 }))); s.writeHead(404); s.end(); });
  await new Promise(r => fake.listen(0, '127.0.0.1', r)); const at = 'http://127.0.0.1:' + fake.address().port;
  Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off', SEC_BASE: at, ALPHA_VANTAGE_BASE: at }); for (const k of ['ADMIN_USERNAME', 'ADMIN_PASSWORD', 'SEC', 'SEC_CONTACT', 'MCP', 'ALPHA_VANTAGE_KEY']) delete process.env[k];
  const srv = require('../server/server.js'); await srv.init(); const s = http.createServer(srv.handle); await new Promise(r => s.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.address().port}/`;
  try {
    let cookie = ''; const a = async (method, p, body) => { const r = await fetch(base + 'api/' + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body ? JSON.stringify(body) : undefined }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, body: await r.json() }; };
    await a('POST', 'auth/setup', { username: 'ana', password: 'palavra-passe-1' });
    assert.strictEqual((await a('GET', 'company/results?symbol=ACME')).body.need, 'contact'); assert.strictEqual(sec.length, 0);
    await a('PUT', 'company/contact', { contact: 'ana@exemplo.pt' });
    let r = await a('GET', 'company/results?symbol=acme'); assert.strictEqual(r.body.events.length, 2); assert.strictEqual(r.body.key, false); assert.deepStrictEqual(r.body.saved, []);
    const acc = r.body.events[0].acc; r = await a('GET', 'company/documents?symbol=ACME&acc=' + acc); assert.strictEqual(r.body.docs.length, 3); assert.strictEqual(r.body.docs[1].url, `https://www.sec.gov/Archives/edgar/data/42/${acc.replace(/-/g, '')}/q3visao.htm`);
    const n = sec.length; await a('GET', 'company/documents?symbol=ACME&acc=' + acc); assert.strictEqual(sec.length, n);   // da cache
    assert.match((await a('GET', 'company/documents?symbol=ACME&acc=..%2F..%2Fx')).body.none, /desconhecida/); assert.strictEqual(sec.length, n);
    // documentos dentro da app: sem scripts, com as imagens, guardados, e só os da entrega
    const file = (f, h = { cookie }) => fetch(`${base}api/company/file/ACME/${acc}/${f}`, { headers: h }), d = await file('q3visao.htm'), html = await d.text();
    assert.ok(html.startsWith('<html>')); assert.match(d.headers.get('content-type'), /^text\/html/); assert.match(d.headers.get('content-security-policy'), /^sandbox allow-same-origin allow-popups; default-src 'none'/);
    const pic = await file('q3visao001.jpg'); assert.strictEqual(pic.headers.get('content-type'), 'image/jpeg'); assert.deepStrictEqual([...new Uint8Array(await pic.arrayBuffer())], [255, 216, 255, 0]);
    down = true; assert.strictEqual((await file('q3visao.htm')).status, 200); assert.strictEqual((await file('ex991.htm')).status, 502); down = false;
    const m = sec.length; for (const f of ['outro.htm', '..%2F..%2Fsec.json', '%2e%2e/x.htm']) assert.strictEqual((await file(f)).status, 404); assert.strictEqual((await file('q3visao.htm', {})).status, 401); assert.strictEqual(sec.length, m);
    assert.strictEqual((await a('GET', 'company/transcript?symbol=ACME&quarter=2026Q3')).body.need, 'avkey'); assert.strictEqual(av.length, 0);
    const st = path.join(dir, 'users'), uid = fs.readdirSync(st).find(x => fs.statSync(path.join(st, x)).isDirectory()); fs.writeFileSync(path.join(st, uid, 'settings.json'), JSON.stringify({ avKey: 'CHAVE-SECRETA' }));
    r = await a('GET', 'company/transcript?symbol=ACME&quarter=2026Q3'); assert.deepStrictEqual(r.body.parts, [{ who: 'Ana Silva', role: 'CEO', text: 'Bom dia a todos.' }]);
    assert.match((await a('GET', 'company/transcript?symbol=ACME&quarter=2026Q2')).body.none, /não tem a transcrição/);
    const none = av.length; await a('GET', 'company/transcript?symbol=ACME&quarter=2026Q2'); assert.strictEqual(av.length, none);   // o «não há» também fica guardado
    limit = true; r = await a('GET', 'company/transcript?symbol=ACME&quarter=2026Q1'); assert.strictEqual(r.status, 429); assert.match(r.body.error, /limite/); assert.ok(!JSON.stringify(r.body).includes('CHAVE'));
    const k = av.length; r = await a('GET', 'company/transcript?symbol=ACME&quarter=2026Q3'); assert.strictEqual(r.body.parts.length, 1); assert.strictEqual(av.length, k);   // a guardada não gasta pedidos
    const bk = path.join(st, uid, 'transcripts'), before = fs.readdirSync(bk).sort(); assert.strictEqual((await a('POST', 'restore', { settings: {}, batches: [] })).status, 200); assert.deepStrictEqual(fs.readdirSync(bk).sort(), before);   // restaurar uma cópia não as apaga
    assert.deepStrictEqual((await a('GET', 'company/results?symbol=ACME')).body.saved, ['2026Q3']);
    assert.strictEqual((await a('GET', 'company/transcript?symbol=..%2Fx&quarter=2026Q3')).status, 400); assert.strictEqual((await a('GET', 'company/transcript?symbol=ACME&quarter=..')).status, 400);
    const tok = (await a('POST', 'mcp/tokens', { name: 't' })).body.token, mcp = async args => JSON.parse((await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'resultados_empresa', arguments: args } }) })).json()).result.content[0].text);
    r = await mcp({ simbolo: 'ACME' }); assert.deepStrictEqual(r.trimestres.map(x => [x.trimestre, x.transcricao_guardada]), [['2026Q3', true], ['2026Q2', false]]);
    r = await mcp({ simbolo: 'ACME', trimestre: '2026T3', transcricao: true }); assert.strictEqual(r.documentos[1].tipo, 'slides'); assert.strictEqual(r.transcricao, 'Ana Silva (CEO): Bom dia a todos.');
  } finally { s.close(); fake.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
