'use strict';
// Testes do servidor MCP: chaves de acesso, protocolo JSON-RPC e as ferramentas de leitura e escrita.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-mcp-'));
process.env.DATA_DIR = dir;
delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.MCP;
const srv = require('../server/server.js');

let base, server;
test.before(async () => {
  await srv.init();
  server = http.createServer(srv.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
});
test.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  return async (method, p, body, headers = {}) => {
    const r = await fetch(base + p, { method, headers: { ...(cookie ? { cookie } : {}), 'content-type': 'application/json', 'x-requested-with': 'mealheiro', ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, headers: r.headers, body: ct.includes('json') ? await r.json() : await r.text() };
  };
}
async function rpc(urlPath, token, msg) {
  const r = await fetch(base + urlPath, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(msg) });
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null };
}
let N = 0;
function tool(token) {
  return async (name, args = {}) => {
    const r = await rpc('mcp', token, { jsonrpc: '2.0', id: ++N, method: 'tools/call', params: { name, arguments: args } });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    const res = r.body.result; const text = res.content[0].text;
    return res.isError ? { error: text } : JSON.parse(text);
  };
}

test('servidor MCP: chaves, protocolo e ferramentas', async () => {
  const a = client();
  assert.strictEqual((await a('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' })).status, 200);
  // sem chave: 401
  let r = await rpc('mcp', null, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.strictEqual(r.status, 401);
  assert.strictEqual((await rpc('mcp', 'mlh_errada', { jsonrpc: '2.0', id: 1, method: 'ping' })).status, 401);
  // criar chave em Definições › Conta
  const k = await a('POST', 'api/mcp/tokens', { name: 'Claude' });
  assert.strictEqual(k.status, 200); assert.ok(k.body.token.startsWith('mlh_'));
  const tok = k.body.token;
  assert.strictEqual((await a('GET', 'api/mcp/tokens')).body.tokens.length, 1);
  assert.ok(!JSON.stringify((await a('GET', 'api/mcp/tokens')).body).includes(tok));
  assert.ok(!fs.readFileSync(path.join(dir, 'users.json'), 'utf8').includes(tok));

  // protocolo
  r = await rpc('mcp', tok, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.result.protocolVersion, '2025-06-18'); assert.ok(r.body.result.capabilities.tools);
  assert.strictEqual((await rpc('mcp', tok, { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  r = await rpc('mcp/' + tok, null, { jsonrpc: '2.0', id: 2, method: 'tools/list' }); // chave no caminho
  assert.strictEqual(r.status, 200);
  const names = r.body.result.tools.map(t => t.name);
  // avisos: lê e muda opções, mas nunca os endereços e as chaves dos canais
  const av = tool(tok); assert.strictEqual((await a('PUT', 'api/alerts', { ntfy: { topic: 'abc', token: 'segredo1' }, discord: { url: 'https://discord.com/api/webhooks/1/abc' } })).status, 200);
  let c = await av('configurar_avisos', { opcoes: { quiet: { from: '22:00' }, kinds: { orc_near: { on: false } }, discord: { url: 'https://discord.com/api/webhooks/2/xyz' }, ntfy: { url: 'https://mau.exemplo' }, email: { to: 'mau@exemplo.pt' }, extra: [{ type: 'email', name: 'x', to: 'mau@exemplo.pt' }] } }); assert.strictEqual(c.opcoes.email.to, ''); assert.deepStrictEqual(c.opcoes.extra, []); assert.strictEqual(c.opcoes.quiet.from, '22:00'); assert.strictEqual(c.opcoes.kinds.orc_near.on, false); assert.strictEqual(c.opcoes.ntfy.url, 'https://ntfy.sh');
  assert.match(JSON.parse(fs.readFileSync(path.join(dir, 'users', fs.readdirSync(path.join(dir, 'users'))[0], 'alerts.json'), 'utf8')).cfg.discord.url, /1\/abc/);
  c = await av('avisos'); assert.deepStrictEqual(c.avisos, []); assert.doesNotMatch(JSON.stringify(c), /segredo1|webhooks/);
  for (const n of ['resumo', 'listar_movimentos', 'importar_extrato', 'exportar_dados', 'criar_regra', 'gerir_categoria', 'alterar_definicoes', 'restaurar_copia']) assert.ok(names.includes(n), n);
  assert.ok(r.body.result.tools.every(t => t.inputSchema && t.inputSchema.type === 'object'));
  assert.strictEqual((await rpc('mcp', tok, { jsonrpc: '2.0', id: 3, method: 'nada' })).body.error.code, -32601);
  assert.strictEqual((await fetch(base + 'mcp', { headers: { authorization: 'Bearer ' + tok } })).status, 405);

  const T = tool(tok);
  // sem definições: escrita pede para abrir a app
  assert.match((await T('classificar_movimentos', { ids: ['x'], categoria: 'Y' })).error, /abre o Mealheiro/);
  // a página guarda as definições (como ao abrir a app)
  const st0 = await a('GET', 'api/state'); const rev0 = st0.body.rev; assert.ok(rev0 > 0);
  const settings = {
    avKey: 'chave-secreta', baseCcy: 'EUR',
    cats: [{ name: 'Alimentação', kind: 'expense', subs: ['Supermercado', 'Restaurantes'] }, { name: 'Salário', kind: 'income', subs: [] }, { name: 'Transferências', kind: 'other', sys: true, subs: ['Internas', 'De terceiros'] }, { name: 'Outros', kind: 'other', subs: ['Sem categoria'] }],
    rules: [{ name: '', on: true, match: 'all', conds: [{ f: 'text', op: 'contains', v: ['continente'] }], category: 'Alimentação', sub: 'Supermercado', kind: 'expense' }],
    overrides: {}, splits: {}, offsets: {}, catAlias: {}, subAlias: {}, catDel: [],
    accounts: [{ id: 'a_banco', name: 'Banco', kind: 'cash', aliases: ['Banco Exemplo'], icon: 'banco', color: 'azul', ccy: 'EUR', open: 100 }],
    formats: [{ id: 'fx1', name: 'Banco Exemplo', account: 'Banco Exemplo', match: 'Extrato Banco Exemplo', ext: 'csv', skip: -1, date: 'Data', desc: 'Descrição', amount: 'Montante', balance: 'Saldo', decimal: ',', dateFmt: 'DMY' }],
  };
  assert.strictEqual((await a('PUT', 'api/settings', settings, { 'x-mealheiro-rev': String(rev0) })).status, 200);

  let res = await T('resumo');
  assert.strictEqual(res.movimentos, 0); assert.strictEqual(res.contas[0].nome, 'Banco');
  // ler definições não mostra a chave da Alpha Vantage
  res = await T('ler_definicoes', {}); assert.ok(!JSON.stringify(res).includes('chave-secreta'));
  assert.strictEqual((await T('ler_definicoes', { caminho: 'accounts.0.name' })).valor, 'Banco');

  // importar um CSV com o formato personalizado; reimportar não duplica
  const csv = 'Extrato Banco Exemplo\nData;Descrição;Montante;Saldo\n02/01/2026;CONTINENTE LISBOA;-12,34;87,66\n05/01/2026;SALARIO EMPRESA;1.000,00;1.087,66\n06/01/2026;RESTAURANTE X;-20,00;1.067,66\n';
  res = await T('importar_extrato', { nome_ficheiro: 'extrato.csv', texto: csv, simular: true });
  assert.strictEqual(res.novos, 3); assert.strictEqual(res.simulacao, true);
  assert.strictEqual((await T('resumo')).importacoes, 0);
  res = await T('importar_extrato', { nome_ficheiro: 'extrato.csv', texto: csv });
  assert.strictEqual(res.novos, 3); assert.strictEqual(res.classificados['Alimentação › Supermercado'], 1);
  assert.strictEqual((await T('importar_extrato', { nome_ficheiro: 'extrato.csv', base64: Buffer.from(csv).toString('base64') })).novos, 0);
  assert.match((await T('importar_extrato', { nome_ficheiro: 'x.pdf', base64: 'AAAA' })).error, /PDF/);
  // Extrato de conta da DEGIRO (CSV): movimentos da conta da DEGIRO, já com categoria
  const dgAcc = 'Data,Hora,Data Valor,Produto,ISIN,Descrição,T.,Mudança,,Saldo,,ID da Ordem\n' +
    '16-01-2026,07:44,15-01-2026,EXAMPLE CORP,US0000000001,Dividendo,,EUR,"9,65",EUR,"19,65",\n' +
    '02-01-2026,09:00,02-01-2026,,,flatex Deposit,,EUR,"10,00",EUR,"10,00",\n';
  res = await T('importar_extrato', { nome_ficheiro: 'Account.csv', texto: dgAcc, simular: true });
  assert.strictEqual(res.origem, 'dgacc'); assert.strictEqual(res.novos, 2);
  assert.deepStrictEqual(res.exemplos.map(r => [r.amount, r.hint.sub]), [[9.65, 'Dividendos'], [10, 'Internas']]);

  // a página tinha dados antigos: ao guardar recebe 409 e recarrega
  assert.strictEqual((await a('PUT', 'api/settings', settings, { 'x-mealheiro-rev': String(rev0) })).status, 409);
  assert.ok((await a('GET', 'api/rev')).body.rev > rev0);
  const rev1 = (await a('GET', 'api/state')).body.rev;
  assert.strictEqual((await a('GET', 'api/state')).body.batches.length, 1);

  // listar, saldo e movimentos à mão
  res = await T('listar_movimentos', { texto: 'salario' });
  assert.strictEqual(res.total, 1); assert.strictEqual(res.movimentos[0].valor, 1000); assert.strictEqual(res.movimentos[0].conta, 'Banco');
  res = await T('listar_contas'); assert.strictEqual(res.contas[0].saldo, 1067.66);
  res = await T('adicionar_movimentos', { conta: 'banco', movimentos: [{ data: '2026-01-07', descricao: 'Café', valor: -1.2, categoria: 'alimentação', subcategoria: 'restaurantes' }, { data: '2026-01-08', descricao: 'Continente', valor: -5 }] });
  assert.strictEqual(res.adicionados.length, 2); assert.strictEqual(res.adicionados[0].categoria, 'Alimentação'); assert.strictEqual(res.adicionados[1].subcategoria, 'Supermercado');
  assert.match((await T('adicionar_movimentos', { conta: 'Nada', movimentos: [{ data: '2026-01-01', descricao: 'x', valor: 1 }] })).error, /não encontrada/);
  const cafe = res.adicionados[0].id;

  // classificar, regras e categorias
  const rest = (await T('listar_movimentos', { texto: 'restaurante' })).movimentos[0];
  assert.strictEqual(rest.categoria, 'Outros');
  assert.match((await T('classificar_movimentos', { ids: [rest.id], categoria: 'Inexistente' })).error, /não existe/);
  res = await T('criar_regra', { regra: { condicoes: [{ campo: 'desc', op: 'starts', valores: ['restaurante'] }], categoria: 'Alimentação', subcategoria: 'Restaurantes', tipo: 'expense' } });
  assert.strictEqual(res.reclassificados, 1); assert.strictEqual(res.indice, 1);
  assert.match((await T('criar_regra', { regra: { condicoes: [{ campo: 'xx', op: 'is', valores: ['a'] }], categoria: 'Alimentação', tipo: 'expense' } })).error, /campo desconhecido/);
  res = await T('listar_regras'); assert.strictEqual(res.regras.length, 2); assert.strictEqual(res.regras[0].movimentos, 2);
  res = await T('classificar_movimentos', { ids: [rest.id], categoria: 'Lazer', subcategoria: 'Jantares', criar_categoria: true });
  assert.strictEqual(res.categoria, 'Lazer');
  // manual: aplicar as regras não lhe mexe
  assert.strictEqual((await T('aplicar_regras', {})).alterados, 0);
  res = await T('gerir_categoria', { acao: 'renomear', categoria: 'Alimentação', novo_nome: 'Comida' });
  assert.ok(res.categorias.some(c => c.nome === 'Comida'));
  assert.strictEqual((await T('listar_regras')).regras[0].categoria, 'Comida');
  assert.strictEqual((await T('listar_movimentos', { ids: [cafe] })).movimentos[0].categoria, 'Comida');
  res = await T('totais', { agrupar_por: 'categoria' });
  assert.strictEqual(res.rendimento, 1000); assert.strictEqual(res.despesa, -38.54);
  assert.strictEqual(res.grupos.find(g => g.categoria === 'Comida').total, -18.54);
  // dividir
  const cont = (await T('listar_movimentos', { texto: 'continente lisboa' })).movimentos[0];
  assert.match((await T('dividir_movimento', { id: cont.id, partes: [{ categoria: 'Comida', valor: 10 }, { categoria: 'Lazer', valor: 1 }] })).error, /somam/);
  assert.strictEqual((await T('dividir_movimento', { id: cont.id, partes: [{ categoria: 'Comida', valor: 10 }, { categoria: 'Lazer', valor: 2.34 }] })).ok, true);
  assert.strictEqual((await T('totais', { agrupar_por: 'categoria' })).grupos.find(g => g.categoria === 'Lazer').total, -22.34);

  // editar, apagar, definições
  assert.strictEqual((await T('editar_movimento', { id: cafe, descricao: 'Café da manhã', valor: -1.5 })).movimento.desc, 'Café da manhã');
  res = await T('apagar_movimentos', { ids: [cafe, 'nao-existe'] });
  assert.strictEqual(res.apagados, 1); assert.deepStrictEqual(res.nao_encontrados, ['nao-existe']);
  assert.strictEqual((await T('ler_definicoes', { caminho: 'overrides.' + cafe })).error !== undefined, true);
  res = await T('alterar_definicoes', { caminho: 'accounts', operacao: 'acrescentar', valor: { id: 'a_casa', name: 'Casa', kind: 'asset', aliases: [], icon: 'casa', color: 'verde', ccy: 'EUR', open: 0 } });
  assert.strictEqual(res.valor.length, 2);
  assert.strictEqual((await T('alterar_definicoes', { caminho: 'fx.USD', operacao: 'definir', valor: { rate: 0.9 } })).valor.rate, 0.9);
  assert.strictEqual((await T('alterar_definicoes', { caminho: 'accounts.1', operacao: 'remover' })).ok, true);
  assert.match((await T('alterar_definicoes', { caminho: 'avKey', operacao: 'definir', valor: 'x' })).error, /Alpha Vantage/);
  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'users', st0.body.user.id, 'settings.json'), 'utf8'));
  assert.strictEqual(raw.avKey, 'chave-secreta'); assert.strictEqual(raw.accounts.length, 1);

  // exportar e restaurar
  const ex = await T('exportar_dados');
  assert.strictEqual(ex.app, 'mealheiro'); assert.ok(!JSON.stringify(ex).includes('chave-secreta'));
  assert.match((await T('restaurar_copia', { copia: ex, confirmar: false })).error, /confirmar=true/);
  assert.strictEqual((await T('apagar_importacao', { id: ex.batches.find(b => b.id !== 'b_manual').id })).ok, true);
  assert.strictEqual((await T('resumo')).importacoes, 1);
  assert.strictEqual((await T('restaurar_copia', { copia: ex, confirmar: true })).importacoes, 2);
  assert.strictEqual((await T('resumo')).importacoes, 2);
  assert.ok((await a('GET', 'api/rev')).body.rev > rev1);

  // apagar a chave corta o acesso
  const id = (await a('GET', 'api/mcp/tokens')).body.tokens[0].id;
  assert.strictEqual((await a('DELETE', 'api/mcp/tokens/' + id)).status, 200);
  assert.strictEqual((await rpc('mcp', tok, { jsonrpc: '2.0', id: 9, method: 'ping' })).status, 401);
});
