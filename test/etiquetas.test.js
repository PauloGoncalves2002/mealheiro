'use strict';
// Etiquetas: quem ganha em cada grupo, divisões, mudanças de nome, e as ferramentas MCP (com as contas da página).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-etq-'));
process.env.DATA_DIR = dir;
delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD; delete process.env.MCP;
const Tags = require('../public/tags.js');
const R = require('../server/rules.js');
const srv = require('../server/server.js');

const rule = (txt, o) => ({ name: '', on: true, match: 'all', conds: [{ f: 'text', op: 'contains', v: [txt] }], category: '', sub: '', kind: 'expense', ...o });
const mov = (o) => ({ id: 'm1', kind: 'expense', category: 'Lazer', sub: 'Streaming', amount: -10, desc: 'FILMES EXEMPLO', date: '2026-01-05', ...o });
const state = (o) => Tags.ensure({ rules: [], cats: [{ name: 'Lazer', kind: 'expense', subs: ['Streaming', 'Videojogos'] }, { name: 'Salário', kind: 'income', subs: [] }], ...o });
const [PRIO, SUB, LIVRE] = ['g-prio', 'g-sub', 'g-livre'];

test('à mão ganha à regra, a regra à subcategoria, e cada grupo decide sozinho', () => {
  const st = state(), g = Tags.group(st, PRIO), t = mov();
  assert.deepStrictEqual(Tags.of(st, t, g), { ids: [], src: '' });
  Tags.setDef(st, 'Lazer', 'Streaming', ['t-extra']); assert.deepStrictEqual(Tags.of(st, t, g), { ids: ['t-extra'], src: 'cat' });
  Tags.setRule(st, 'm1', { [PRIO]: ['t-util'] }); assert.deepStrictEqual(Tags.of(st, t, g), { ids: ['t-util'], src: 'rule' });
  Tags.setHand(st, 'm1', PRIO, ['t-ess']); assert.deepStrictEqual(Tags.of(st, t, g), { ids: ['t-ess'], src: 'hand' });
  Tags.setHand(st, 'm1', PRIO, []); assert.deepStrictEqual(Tags.of(st, t, g), { ids: [], src: 'hand' }); // «sem etiqueta» também é escolha
  assert.deepStrictEqual(Tags.of(st, t, Tags.group(st, SUB)).ids, []);
  Tags.setHand(st, 'm1', PRIO, null); assert.strictEqual(Tags.of(st, t, g).src, 'rule');
  Tags.setRule(st, 'm1', {}); assert.deepStrictEqual(st.tags, {}); // não fica lixo
  assert.deepStrictEqual(Tags.of(st, mov({ kind: 'income' }), g).ids, []); // o grupo é só para despesas
});

test('regras: juntam-se as etiquetas de todas; num grupo de escolha única ganha a primeira', () => {
  const st = state(), a = Tags.addTag(st, Tags.group(st, LIVRE), 'Um'), b = Tags.addTag(st, Tags.group(st, LIVRE), 'Dois');
  st.rules = [rule('filmes', { tags: ['t-util', a.id] }), rule('exemplo', { tags: ['t-ess', b.id] }), rule('filmes', { category: 'Lazer', sub: 'Streaming' })];
  const C = R.compileAll(st);
  assert.deepStrictEqual(Tags.fromRules(st, C, mov()), { [PRIO]: ['t-util'], [LIVRE]: [a.id, b.id] });
  assert.strictEqual(R.byRules(C, mov()).sub, 'Streaming'); // uma regra só com etiquetas não decide a categoria
  assert.strictEqual(R.ruleError(st.rules[0]), null);
  assert.ok(R.ruleError(rule('x', {})));
  // Tags.changes: só conta o que se vê
  assert.strictEqual(Tags.changes(st, mov(), { [PRIO]: ['t-util'] }), true);
  Tags.setHand(st, 'm1', PRIO, ['t-ess']); assert.strictEqual(Tags.changes(st, mov(), { [PRIO]: ['t-util'] }), false);
});

test('divisões: cada parte leva a etiqueta da sua subcategoria; à mão vale para todas', () => {
  const st = state(), g = Tags.group(st, PRIO), parts = [{ category: 'Lazer', sub: 'Streaming', amount: -4 }, { category: 'Lazer', sub: 'Videojogos', amount: -6 }];
  Tags.setDef(st, 'Lazer', 'Streaming', ['t-util']);
  let T = Tags.totals(st, g, [{ t: mov(), parts }]);
  assert.deepStrictEqual(T.map(x => [x.name, x.total]), [['Útil', -4], ['Sem etiqueta', -6]]);
  assert.strictEqual(Tags.ofMov(st, mov(), g, parts).mixed, true);
  Tags.setHand(st, 'm1', PRIO, ['t-ess']); T = Tags.totals(st, g, [{ t: mov(), parts }]);
  assert.deepStrictEqual(T.map(x => [x.name, x.total, x.n]), [['Essencial', -10, 1]]);
});

test('divisões: uma parte pode ter a sua etiqueta, que ganha à do movimento', () => {
  const st = state({ splits: { m1: [{ category: 'Lazer', sub: 'Streaming', amount: 4 }, { category: 'Lazer', sub: 'Videojogos', amount: 6 }] } }), g = Tags.group(st, PRIO), L = st.splits.m1;
  const tot = () => Tags.totals(st, g, [{ t: mov(), parts: L.map(p => ({ ...p, amount: -p.amount })) }]).map(x => [x.id, x.total]);
  Tags.setHand(st, 'm1', PRIO, ['t-ess']); Tags.setPart(st, 'm1', 1, PRIO, ['t-extra']);
  assert.deepStrictEqual(tot(), [['t-extra', -6], ['t-ess', -4]]);
  assert.deepStrictEqual(Tags.usage(st, 't-extra').movs, 1);
  Tags.setPart(st, 'm1', 1, PRIO, []); assert.deepStrictEqual(tot(), [['t-ess', -4], ['', -6]]);
  Tags.setPart(st, 'm1', 1, PRIO, null); assert.deepStrictEqual(tot(), [['t-ess', -10]]); assert.ok(!('tags' in L[1]));
  // escolher para o movimento inteiro (também em massa) apaga as escolhas das partes
  Tags.setPart(st, 'm1', 0, PRIO, ['t-extra']); Tags.setHand(st, 'm1', PRIO, ['t-util']); assert.deepStrictEqual(tot(), [['t-util', -10]]);
  // juntar e apagar etiquetas ou o grupo chega às partes
  Tags.setPart(st, 'm1', 0, PRIO, ['t-extra']); Tags.mergeTag(st, 't-extra', 't-ess'); assert.deepStrictEqual(L[0].tags, { [PRIO]: ['t-ess'] });
  Tags.delTag(st, 't-ess'); assert.ok(!('tags' in L[0]));
  Tags.setPart(st, 'm1', 0, PRIO, ['t-util']); Tags.delGroup(st, PRIO); assert.ok(!('tags' in L[0]));
});

test('mudar o nome, juntar e apagar', () => {
  const st = state(), L = Tags.group(st, LIVRE), a = Tags.addTag(st, L, 'A'), b = Tags.addTag(st, L, 'B');
  Tags.setDef(st, 'Lazer', 'Streaming', ['t-extra', a.id]);
  Tags.renameSub(st, 'Lazer', 'Streaming', 'Séries'); Tags.renameCat(st, 'Lazer', 'Tempo livre');
  assert.deepStrictEqual(st.tagDefs, { 'Tempo livre\tSéries': ['t-extra', a.id] });
  Tags.setHand(st, 'm1', LIVRE, [a.id, b.id]); st.rules = [rule('x', { tags: [a.id] }), rule('y', { category: 'Lazer', tags: [a.id] })];
  assert.deepStrictEqual(Tags.usage(st, a.id), { movs: 1, rules: 2, defs: 1 });
  assert.strictEqual(Tags.mergeTag(st, a.id, 't-ess'), false); // só dentro do mesmo grupo
  assert.strictEqual(Tags.mergeTag(st, a.id, b.id), true);
  assert.deepStrictEqual(st.tags.m1.hand[LIVRE], [b.id]); assert.deepStrictEqual(st.rules.map(r => r.tags), [[b.id], [b.id]]);
  Tags.delTag(st, b.id); assert.deepStrictEqual(st.tags, {}); assert.strictEqual(st.rules.length, 1); assert.deepStrictEqual(st.tagDefs, { 'Tempo livre\tSéries': ['t-extra'] });
  Tags.renameCat(st, 'Tempo livre', null); assert.deepStrictEqual(st.tagDefs, {});
  assert.deepStrictEqual(Tags.suggested(st).map(x => [x.sub, x.tag]), [['Videojogos', 't-extra']]);
  assert.strictEqual(Tags.acceptSuggested(st), 1); assert.strictEqual(st.tagDefsOk, true);
});

test('MCP: etiquetar, regras, totais, ordem das categorias, cópia e reposição', async (T) => {
  await srv.init(); const server = http.createServer(srv.handle); await new Promise(r => server.listen(0, '127.0.0.1', r));
  T.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}/`; let cookie = '';
  const api = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { cookie, 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body && JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return r.json(); };
  await api('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' });
  const tok = (await api('POST', 'api/mcp/tokens', { name: 't' })).token;
  const tool = async (name, args = {}) => { const r = await (await fetch(base + 'mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json(); const x = r.result.content[0].text; return r.result.isError ? { error: x } : JSON.parse(x); };
  // definições sem etiquetas, como as de uma versão anterior
  await api('PUT', 'api/settings', { cats: [{ name: 'Lazer', kind: 'expense', subs: ['Streaming e media', 'Videojogos'] }, { name: 'Casa', kind: 'expense', subs: [] }, { name: 'Transferências', kind: 'other', sys: true, subs: ['Internas', 'De terceiros'] }, { name: 'Outros', kind: 'other', sys: true, subs: ['Sem categoria'] }],
    accounts: [{ id: 'a1', name: 'Conta', kind: 'cash', aliases: [], ccy: 'EUR' }], rules: [rule('filmes', { category: 'Lazer', sub: 'Streaming e media' })] });
  const add = (await tool('adicionar_movimentos', { conta: 'Conta', movimentos: [{ data: '2026-01-05', descricao: 'FILMES EXEMPLO', valor: -10 }, { data: '2026-02-05', descricao: 'FILMES EXEMPLO', valor: -10 }, { data: '2026-02-06', descricao: 'JANTAR', valor: -40, categoria: 'Casa' }] })).adicionados.map(x => x.id);
  let r = await tool('listar_etiquetas'); assert.deepStrictEqual(r.grupos.map(g => g.nome), ['Prioridade', 'Subscrição', 'Livres']); assert.strictEqual(r.sugestoes_por_aceitar.length, 2);
  assert.strictEqual((await tool('gerir_etiquetas', { acao: 'aceitar_sugestoes' })).subcategorias, 2);
  // regra só com etiqueta: não mexe na categoria, e apanha os movimentos antigos
  r = await tool('criar_regra', { regra: { condicoes: [{ campo: 'text', op: 'contains', valores: ['filmes'] }], etiquetas: ['Subscrição: Subscrição'] }, posicao: 'inicio' });
  assert.strictEqual(r.reclassificados, 2, JSON.stringify(r)); assert.strictEqual(r.regra.so_etiquetas, true);
  r = await tool('etiquetar_movimentos', { ids: [add[2]], acrescentar: ['Livres: Férias', 'Útil'], criar: true }); assert.strictEqual(r.movimentos, 1, JSON.stringify(r));
  assert.match((await tool('etiquetar_movimentos', { ids: [add[2]], acrescentar: ['Útil', 'Extra'] })).error, /só leva uma/);
  r = await tool('listar_movimentos', { etiqueta: 'subscrição' }); assert.strictEqual(r.total, 2); assert.deepStrictEqual(r.movimentos[0].etiquetas.map(x => [x.etiqueta, x.origem]), [['Extra', 'subcategoria'], ['Subscrição', 'regra']]); assert.strictEqual(r.movimentos[0].categoria, 'Lazer');
  assert.strictEqual((await tool('listar_movimentos', { sem_etiqueta: 'Subscrição' })).total, 1);
  // abate: 25 € do jantar são de um amigo e não contam na etiqueta
  await tool('dividir_movimento', { id: add[2], partes: [{ categoria: 'Casa', valor: 15 }, { categoria: 'Transferências', subcategoria: 'De terceiros', valor: 25 }] });
  r = await tool('totais', { agrupar_por: 'etiqueta', grupo_etiquetas: 'Prioridade' });
  assert.deepStrictEqual(r.grupos.map(g => [g.etiqueta, g.total]), [['Extra', -20], ['Útil', -15]]);
  // prioridade só numa parte; dividir outra vez sem dizer etiquetas mantém a que a parte tinha
  r = await tool('dividir_movimento', { id: add[2], partes: [{ categoria: 'Casa', valor: 5, etiquetas: ['Essencial'] }, { categoria: 'Lazer', valor: 10 }, { categoria: 'Transferências', subcategoria: 'De terceiros', valor: 25 }] }); assert.strictEqual(r.partes, 3, JSON.stringify(r));
  assert.match((await tool('dividir_movimento', { id: add[2], partes: [{ categoria: 'Casa', valor: 15, etiquetas: ['Útil', 'Extra'] }, { categoria: 'Lazer', valor: 25 }] })).error, /só leva uma/);
  await tool('dividir_movimento', { id: add[2], partes: [{ categoria: 'Casa', valor: 6 }, { categoria: 'Lazer', valor: 9 }, { categoria: 'Transferências', subcategoria: 'De terceiros', valor: 25 }] });
  r = await tool('listar_movimentos', { ids: [add[2]] }); assert.deepStrictEqual(r.movimentos[0].divisao.map(p => (p.etiquetas || []).filter(x => x.startsWith('Prio'))), [['Prioridade: Essencial'], ['Prioridade: Útil'], []]);
  r = await tool('totais', { agrupar_por: 'etiqueta', grupo_etiquetas: 'Prioridade' });
  assert.deepStrictEqual(r.grupos.map(g => [g.etiqueta, g.total]), [['Extra', -20], ['Útil', -9], ['Essencial', -6]]);
  // as mesmas contas da página
  const st = (await api('GET', 'api/state')), rows = R.movements(st.settings, st.batches).map(t => ({ t, parts: (t.parts || [t]).filter(p => p.category !== 'Transferências') }));
  assert.deepStrictEqual(Tags.totals(st.settings, Tags.group(st.settings, PRIO), rows).map(x => [x.name, x.total]), r.grupos.map(g => [g.etiqueta, g.total]));
  // mudar o nome da subcategoria leva as etiquetas por omissão; mudar a ordem
  await tool('gerir_categoria', { acao: 'renomear_sub', categoria: 'Lazer', subcategoria: 'Streaming e media', novo_nome: 'Séries' });
  assert.strictEqual((await tool('listar_movimentos', { etiqueta: 'Extra' })).total, 2);
  r = await tool('gerir_categoria', { acao: 'mover', categoria: 'Casa', posicao: 0 }); assert.deepStrictEqual(r.categorias.map(c => c.nome).slice(0, 2), ['Casa', 'Lazer']);
  r = await tool('gerir_categoria', { acao: 'mover_sub', categoria: 'Lazer', subcategoria: 'Videojogos', posicao: 0 }); assert.deepStrictEqual(r.categorias[1].subcategorias, ['Videojogos', 'Séries']);
  // apagar a regra: fica como estava, ou atualiza se for pedido; o que foi posto à mão não muda
  const copia = await tool('exportar_dados');
  r = await tool('apagar_regra', { indice: 0, aplicar: true }); assert.strictEqual(r.reclassificados, 2);
  assert.strictEqual((await tool('listar_movimentos', { etiqueta: 'Subscrição' })).total, 0); assert.strictEqual((await tool('listar_movimentos', { etiqueta: 'Férias' })).total, 1);
  await tool('apagar_movimentos', { ids: [add[2]] }); assert.ok(!(await api('GET', 'api/state')).settings.tags[add[2]]);
  await tool('restaurar_copia', { copia, confirmar: true });
  assert.strictEqual((await tool('listar_movimentos', { etiqueta: 'Subscrição' })).total, 2); assert.strictEqual((await tool('listar_movimentos', { etiqueta: 'Férias' })).total, 1);
});
