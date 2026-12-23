'use strict';
// PDF oficiais dos resultados: endereços permitidos, transferência, rotas e ferramenta MCP.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Docs = require('../server/docs.js');
const PDF = Buffer.from('%PDF-1.4\nteste');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-pdf-')), rm = d => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

test('só endereços públicos por https', async () => {
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.ok(Docs.isPublic(ip), ip);
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.64', '172.20.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fe80::1', 'fd00::1', '::ffff:192.168.1.1', '2002:c0a8:0101::1', '2001::1', '2001:0000:1::1', 'x']) assert.ok(!Docs.isPublic(ip), ip);
  for (const u of ['http://exemplo.pt/a.pdf', 'https://192.168.1.64/a.pdf', 'https://[::1]/a.pdf', 'https://exemplo.pt:8443/a.pdf', 'https://a:b@exemplo.pt/', 'https://2130706433/', 'file:///etc/passwd', '']) assert.throws(() => Docs.checkUrl(u), /público|https|inválido/, u);
  assert.strictEqual(Docs.checkUrl(' https://exemplo.pt/a.pdf ').hostname, 'exemplo.pt');
  const dir = tmp(); try { await assert.rejects(Docs.create({ dataDir: dir }).fetchUrl('https://localhost/a.pdf'), /público/); } finally { rm(dir); }   // um nome que aponta para a rede local
});
test('transferência: redirecionamentos, recusas, limites e o que não é PDF', async () => {
  const dir = tmp(), srv = http.createServer((q, s) => { if (q.url === '/r') { s.writeHead(302, { location: '/a.pdf' }); return s.end(); } if (q.url === '/dentro') { s.writeHead(302, { location: 'https://127.0.0.1/a.pdf' }); return s.end(); } if (q.url === '/volta') { s.writeHead(302, { location: '/volta' }); return s.end(); }
    if (q.url === '/403') { s.writeHead(403); return s.end(); } if (q.url === '/html') return s.end('<html>'); if (q.url === '/grande') return s.end(Buffer.alloc(5000)); s.end(PDF); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const D = Docs.create({ dataDir: dir, max: 2000, request: (u, o, cb) => http.get({ host: '127.0.0.1', port, path: u.pathname, signal: o.signal, headers: o.headers }, cb) }), at = 'https://empresa.exemplo';
  try {
    const r = await D.fetchUrl(at + '/r'); assert.strictEqual(r.url, at + '/a.pdf'); assert.ok((await D.read(r.id)).equals(PDF));
    await assert.rejects(D.fetchUrl(at + '/dentro'), /público/); await assert.rejects(D.fetchUrl(at + '/volta'), /voltas/); await assert.rejects(D.fetchUrl(at + '/403'), /recusou/);
    await assert.rejects(D.fetchUrl(at + '/html'), /não abre um PDF/); await assert.rejects(D.fetchUrl(at + '/grande'), /grande demais/); await assert.rejects(D.read('../x'), /desconhecido/); await assert.rejects(D.read('0'.repeat(32)), /já não está/);
    assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'cache/documentos')), [r.id + '.pdf']);
  } finally { srv.close(); rm(dir); }
});
test('rotas e MCP', async () => {
  const dir = tmp(); Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off' }); for (const k of ['ADMIN_USERNAME', 'ADMIN_PASSWORD', 'SEC', 'SEC_CONTACT', 'MCP']) delete process.env[k];
  const srv = require('../server/server.js'); await srv.init(); const s = http.createServer(srv.handle); await new Promise(r => s.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.address().port}/`;
  try {
    let cookie = ''; const a = async (method, p, body) => { const r = await fetch(base + 'api/' + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body ? JSON.stringify(body) : undefined }); if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; return { status: r.status, body: await r.json() }; };
    await a('POST', 'auth/setup', { username: 'ana', password: 'palavra-passe-1' });
    const r = await a('POST', 'company/pdf', { data: PDF.toString('base64') }); assert.match(r.body.id, /^[a-f0-9]{32}$/);
    const g = await fetch(base + 'api/company/pdf/' + r.body.id, { headers: { cookie } }); assert.strictEqual(g.headers.get('content-type'), 'application/pdf'); assert.ok(Buffer.from(await g.arrayBuffer()).equals(PDF));
    assert.strictEqual((await fetch(base + 'api/company/pdf/' + r.body.id)).status, 401);
    assert.strictEqual((await a('POST', 'company/pdf', { data: 'YWJj' })).status, 400); assert.strictEqual((await a('POST', 'company/pdf', { url: 'https://127.0.0.1/x' })).status, 400); assert.strictEqual((await a('GET', 'company/pdf/..%2Fx')).status, 404);
    const st = path.join(dir, 'users'), uid = fs.readdirSync(st).find(x => fs.statSync(path.join(st, x)).isDirectory()), sf = path.join(st, uid, 'settings.json'); fs.writeFileSync(sf, JSON.stringify({ cats: [{ n: 'Outros', s: [] }], irDocs: { ACME: [{ id: r.body.id, q: '2026Q3', kind: 'call' }] } }));
    const tok = (await a('POST', 'mcp/tokens', { name: 't' })).body.token, mcp = async args => (await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'juntar_pdf_resultados', arguments: args } }) })).json()).result;
    let x = await mcp({ simbolo: 'ACME', trimestre: '2026Q3', tipo: 'slides', endereco: 'https://192.168.1.1/x.pdf' }); assert.ok(x.isError); assert.match(x.content[0].text, /público/);
    x = await mcp({ simbolo: 'ACME', remover: r.body.id }); assert.ok(!x.isError, x.content[0].text); assert.deepStrictEqual(JSON.parse(fs.readFileSync(sf)).irDocs, {});
  } finally { s.close(); rm(dir); }
});
