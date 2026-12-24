'use strict';
// Notas e anexos dos movimentos: dados, rotas, cópia de segurança, MCP e o que acontece quando o movimento desaparece.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const Notas = require('../public/notas.js');
const { typeOf } = require('../server/anexos.js');
const PDF = Buffer.from('%PDF-1.4\nrecibo'), PNG = Buffer.from('\x89PNG\r\n\x1a\nxx', 'latin1'), HTML = Buffer.from('<script>alert(1)</script>');

test('notas: escrever, juntar, tirar e passar para outro movimento', () => {
  const st = {}; assert.deepStrictEqual(Notas.of(st, 'a').files, []);
  Notas.setText(st, 'a', 'garantia até 2028'); Notas.add(st, 'a', { id: 'f1', name: 'fatura.pdf' }); Notas.add(st, 'b', { id: 'f2', name: 'x.png' }); Notas.setText(st, 'b', 'outra');
  assert.strictEqual(Notas.search(st, 'a'), 'garantia até 2028 fatura.pdf'); assert.deepStrictEqual(Notas.files(st).map(f => f.id), ['f1', 'f2']);
  Notas.move(st, 'a', 'b'); assert.deepStrictEqual(Object.keys(st.notas), ['b']); assert.strictEqual(st.notas.b.text, 'outra\ngarantia até 2028'); assert.strictEqual(st.notas.b.files.length, 2);
  Notas.remove(st, 'b', 'f1'); assert.deepStrictEqual(Notas.forget(st, 'b'), ['f2']); assert.deepStrictEqual(st.notas, {});
  Notas.setText(st, 'c', '  '); assert.deepStrictEqual(st.notas, {});   // vazio não fica guardado
});
test('o tipo vem do conteúdo, não do nome', () => { for (const [b, t] of [[PDF, 'application/pdf'], [PNG, 'image/png'], [HTML, 'application/octet-stream'], [Buffer.from('<svg/>'), 'application/octet-stream']]) assert.strictEqual(typeOf(b), t); });

test('rotas, cópia de segurança e MCP', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-anexos-')); Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off', MAX_UPLOAD_MB: '1' }); for (const k of ['ADMIN_USERNAME', 'ADMIN_PASSWORD', 'MCP']) delete process.env[k];
  const srv = require('../server/server.js'); await srv.init(); const s = http.createServer(srv.handle); await new Promise(r => s.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.address().port}/`;
  const client = () => { let cookie = ''; return async (method, p, body, h = {}) => { const raw = Buffer.isBuffer(body), r = await fetch(base + 'api/' + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': raw ? 'application/octet-stream' : 'application/json', 'x-requested-with': 'mealheiro', ...h }, body: raw ? body : body ? JSON.stringify(body) : undefined });
    if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]; const b = Buffer.from(await r.arrayBuffer()); return { status: r.status, headers: r.headers, raw: b, get body() { return JSON.parse(b); } }; }; };
  try {
    const a = client(), b = client(); await a('POST', 'auth/setup', { username: 'ana', password: 'palavra-passe-1' }); await a('POST', 'users', { username: 'rui', password: 'palavra-passe-2' }); await b('POST', 'auth/login', { username: 'rui', password: 'palavra-passe-2' });
    assert.strictEqual((await a('GET', 'state')).body.maxFile, 1048576);
    const f = (await a('POST', 'anexos', PDF)).body, h = (await a('POST', 'anexos', HTML)).body; assert.match(f.id, /^[a-f0-9]{32}$/); assert.strictEqual(f.type, 'application/pdf'); assert.strictEqual(f.size, PDF.length);
    let r = await a('GET', `anexos/${f.id}?nome=${encodeURIComponent("recibo d'água.pdf")}`); assert.ok(r.raw.equals(PDF)); assert.strictEqual(r.headers.get('content-type'), 'application/pdf'); assert.strictEqual(r.headers.get('content-disposition'), "inline; filename*=UTF-8''recibo%20d%27%C3%A1gua.pdf");
    r = await a('GET', `anexos/${h.id}?nome=a.html`); assert.strictEqual(r.headers.get('content-type'), 'application/octet-stream'); assert.match(r.headers.get('content-disposition'), /^attachment/); assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
    // só o dono, só com sessão e só pela página
    assert.strictEqual((await b('GET', 'anexos/' + f.id)).status, 404); await b('DELETE', 'anexos/' + f.id); assert.strictEqual((await a('GET', 'anexos/' + f.id)).status, 200);
    assert.strictEqual((await fetch(base + 'api/anexos/' + f.id)).status, 401); assert.strictEqual((await a('POST', 'anexos', PDF, { 'x-requested-with': '' })).status, 403);
    assert.strictEqual((await a('GET', 'anexos/..%2Fsettings.json')).status, 404); assert.strictEqual((await a('POST', 'anexos')).status, 400);

    const ref = x => ({ id: x.id, name: 'recibo.pdf', type: x.type, size: x.size, at: '2026-12-24' }), st = { cats: [{ name: 'Outros', kind: 'expense', subs: ['Sem categoria'] }], notas: { m1: { text: 'garantia', files: [ref(f)] } } };
    assert.strictEqual((await a('PUT', 'settings', st)).status, 200);
    assert.strictEqual((await a('PUT', 'batches/b_manual', { source: 'manual', rows: ['m1', 'm2'].map(id => ({ id, src: 'manual', date: '2026-12-01', desc: id, amount: -5 })) })).status, 200);
    // a cópia traz os anexos que estão em uso, se forem pedidos; restaurar tira os outros e mantém os que a cópia refere
    assert.strictEqual((await a('GET', 'export')).body.ficheiros, undefined);
    const copy = (await a('GET', 'export?anexos=1')).body; assert.deepStrictEqual(copy.ficheiros, { [f.id]: PDF.toString('base64') }); assert.strictEqual(copy.settings.notas.m1.text, 'garantia');
    const { ficheiros, ...data } = copy; assert.strictEqual((await a('POST', 'restore', data)).status, 200);
    assert.strictEqual((await a('GET', 'anexos/' + f.id)).status, 200); assert.strictEqual((await a('GET', 'anexos/' + h.id)).status, 404);
    // noutra conta: envia primeiro os ficheiros, com o mesmo id
    assert.strictEqual((await b('PUT', 'anexos/' + f.id, Buffer.from(ficheiros[f.id], 'base64'))).status, 200); await b('POST', 'restore', data); assert.ok((await b('GET', 'anexos/' + f.id)).raw.equals(PDF));
    await b('DELETE', 'data'); assert.strictEqual((await b('GET', 'anexos/' + f.id)).status, 404);

    const tok = (await a('POST', 'mcp/tokens', { name: 't' })).body.token, mcp = async (name, args) => { const x = (await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json()).result; return x.isError ? { error: x.content[0].text } : JSON.parse(x.content[0].text); };
    let m = (await mcp('listar_movimentos', { texto: 'garantia' })).movimentos; assert.strictEqual(m.length, 1); assert.strictEqual(m[0].nota_pessoal, 'garantia'); assert.strictEqual(m[0].anexos[0].id, f.id);
    assert.strictEqual((await mcp('editar_movimento', { id: 'm2', nota_pessoal: 'prenda' })).nota_pessoal, 'prenda');
    const j = await mcp('gerir_anexos', { id: 'm2', nome: 'foto.png', base64: PNG.toString('base64') }); assert.strictEqual(j.anexos[0].tipo, 'image/png');
    assert.match((await mcp('gerir_anexos', { id: 'm1', remover: j.anexos[0].id })).error, /não está/); assert.match((await mcp('gerir_anexos', { id: 'm9', nome: 'a', base64: 'YQ==' })).error, /não encontrado/); assert.match((await mcp('gerir_anexos', { id: 'm1', nome: 'g', base64: Buffer.alloc(1048577).toString('base64') })).error, /grande demais/);
    assert.deepStrictEqual((await mcp('gerir_anexos', { id: 'm2', remover: j.anexos[0].id })).anexos, []); assert.strictEqual((await a('GET', 'anexos/' + j.anexos[0].id)).status, 404);
    await mcp('apagar_movimentos', { ids: ['m1'] }); assert.strictEqual((await a('GET', 'anexos/' + f.id)).status, 404); assert.deepStrictEqual((await a('GET', 'state')).body.settings.notas, { m2: { text: 'prenda' } });
  } finally { s.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
