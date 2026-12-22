'use strict';
// O mesmo utilizador com o Mealheiro aberto em duas páginas: uma não apaga as alterações da outra.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-duas-'));
process.env.DATA_DIR = dir;
delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD;
const srv = require('../server/server.js');

let base, server;
test.before(async () => {
  await srv.init();
  server = http.createServer(srv.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
});
test.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

function page() {
  let cookie = '';
  return async (method, p, body, rev) => {
    const r = await fetch(base + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro', ...(rev ? { 'x-mealheiro-rev': String(rev) } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, body: await r.json() };
  };
}

test('duas páginas do mesmo utilizador não se sobrepõem', async () => {
  const pc = page(), tel = page(), login = { username: 'ana', password: 'palavra-passe-1' };
  assert.strictEqual((await pc('POST', 'api/auth/setup', login)).status, 200);
  assert.strictEqual((await tel('POST', 'api/auth/login', login)).status, 200);
  const revPc = (await pc('GET', 'api/state')).body.rev, revTel = (await tel('GET', 'api/state')).body.rev;

  // o computador grava várias vezes seguidas, sempre com a versão que recebeu
  let r = await pc('PUT', 'api/settings', { de: 'pc' }, revPc);
  assert.strictEqual(r.status, 200); assert.ok(r.body.rev > revPc);
  r = await pc('PUT', 'api/batches/b_1', { rows: [] }, r.body.rev);
  assert.strictEqual(r.status, 200);

  // o telemóvel tem dados antigos: dá por isso, não grava por cima e recarrega
  assert.ok((await tel('GET', 'api/rev')).body.rev > revTel);
  for (const [m, p, b] of [['PUT', 'api/settings', { de: 'tel' }], ['PUT', 'api/batches/b_1', { rows: [1] }], ['DELETE', 'api/batches/b_1'], ['POST', 'api/restore', { batches: [] }], ['DELETE', 'api/data']])
    assert.strictEqual((await tel(m, p, b, revTel)).status, 409, m + ' ' + p);
  const st = (await tel('GET', 'api/state')).body;
  assert.deepStrictEqual(st.settings, { de: 'pc' }); assert.deepStrictEqual(st.batches[0].rows, []);
  assert.strictEqual((await tel('PUT', 'api/settings', { de: 'tel' }, st.rev)).status, 200);
  assert.strictEqual((await pc('PUT', 'api/settings', { de: 'pc' }, r.body.rev)).status, 409);
});

test('gravações ao mesmo tempo com a mesma versão: só uma fica', async () => {
  const a = page(); await a('POST', 'api/auth/login', { username: 'ana', password: 'palavra-passe-1' });
  const rev = (await a('GET', 'api/state')).body.rev;
  const rs = await Promise.all([1, 2, 3, 4].map(n => a('PUT', 'api/settings', { n }, rev)));
  assert.deepStrictEqual(rs.map(r => r.status).sort(), [200, 409, 409, 409]);
  assert.strictEqual((await a('GET', 'api/state')).body.settings.n, rs.findIndex(r => r.status === 200) + 1);
});

test('uma página aberta antes de o servidor reiniciar recarrega antes de gravar', async () => {
  const a = page(); await a('POST', 'api/auth/login', { username: 'ana', password: 'palavra-passe-1' });
  assert.strictEqual((await a('PUT', 'api/settings', {}, 1)).status, 409);
});
