'use strict';
// Línguas (server/i18n.js e server/lang/*.json): nenhum texto por traduzir, código traduzido que funciona e respostas na língua certa.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const I = require('../server/i18n.js');

const ROOT = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), list = (d, re) => fs.readdirSync(path.join(ROOT, d)).filter(f => re.test(f)).map(f => d + '/' + f);
const JS = list('public', /\.js$/), HTML = list('public', /\.html$/), LANGS = Object.keys(I.DICTS), holes = s => [...new Set(s.match(/\{\d+\}/g) || [])].sort().join();
const htmlKeys = s => { const h = s.replace(/<(script|style)\b[^]*?<\/\1>/g, ''); return I.pieces(h).map(([a, b]) => I.keyOf(h.slice(a, b).replace(/\s/g, ' '))); };
const each = (f, fn) => { const s = read(f), T = I.scan(s); for (const t of T) for (const x of I.texts(s, t)) fn(x, s, t, T); };

for (const lang of LANGS) {
  const D = I.DICTS[lang], F = `server/lang/${lang}.json`;
  test(`${lang}: todos os textos da página estão traduzidos`, () => {
    const miss = new Set(), used = new Set(), skip = new Set(D.skip);
    for (const f of JS) each(f, (x, s, t, T) => { const k = I.find(D, x, I.before(s, T, t)); if (k != null) used.add(k); else if (!skip.has(x.key) && !(x.whole && Object.hasOwn(D.names, x.key)) && I.looksText(x.key)) miss.add(`${f}: ${x.key}`); });
    for (const f of HTML) for (const k of htmlKeys(read(f))) { used.add(k); if (!Object.hasOwn(D.text, k) && !skip.has(k) && I.looksText(k)) miss.add(`${f}: ${k}`); }
    assert.deepStrictEqual([...miss], [], `Falta traduzir em ${F}: em «text», ou em «names» se também for um nome guardado nos dados, ou em «skip» se não for para traduzir`);
    assert.deepStrictEqual(Object.keys(D.text).filter(k => !used.has(k)), [], `Textos que a página já não usa: tira-os de «text» em ${F}`);
  });
  test(`${lang}: as mensagens de erro da API estão traduzidas`, () => {
    const miss = [];
    for (const f of list('server', /\.js$/).filter(f => !/\/(mcp|i18n)\.js$/.test(f))) each(f, (x, s, t) => {
      if (!x.whole || !I.looksText(x.key) || !/httpErr\(\d+, ?$/.test(s.slice(0, t.s).slice(-30).replace(/['"`]$/, ''))) return;
      const m = x.key.replace(/\{\d+\}/g, '7'); if (I.msg(lang, m) === m && !/MCP|^not found$/.test(m)) miss.push(`${f}: ${x.key}`);
    });
    assert.deepStrictEqual(miss, [], `Falta traduzir em «server» de ${F}`);
  });
  test(`${lang}: as traduções têm os mesmos valores lá dentro e o código traduzido lê-se`, () => {
    for (const k of ['text', 'server']) for (const [a, b] of Object.entries(D[k])) assert.strictEqual(holes(b), holes(a.replace(/^.*?[^\s]>(?=\S)/, m => (holes(m) ? '' : m))), `${k}: ${a}`);
    for (const f of JS) assert.doesNotThrow(() => new vm.Script(I.js(lang, read(f))), f);
    const o = I.js(lang, read('public/nomes.js')); assert.ok(!/\/\*(nomes|moldes)\*\//.test(o));
  });
}

test('em português a página sai tal como está escrita', () => { for (const f of JS) { const s = read(f); assert.strictEqual(I.js('pt', s), s); assert.strictEqual(I.trJs(s, { text: {}, names: {} }), s, f); } });

test('troca de textos: valores por outra ordem, palavras que são códigos, texto anterior e zonas sem tradução', () => {
  const D = { names: { Casa: 'Home' }, text: { 'Tens {0} de {1}': '{1}: you have {0}', "'mais'": 'more', 'v>Valor': 'Amount', 'Olá': "It's" } }, t = s => I.trJs(s, D);
  assert.strictEqual(t('x=`<b>Tens ${a} de ${f("Olá")}</b>`'), 'x=`<b>${f("It\'s")}: you have ${a}</b>`');
  assert.strictEqual(t("k('mais')"), "k('more')"); assert.strictEqual(t("[['v','Valor'],['x','Valor']]"), "[['v','Amount'],['x','Valor']]");
  assert.strictEqual(t("c='Casa'"), "c='Casa'"); assert.strictEqual(t("a='Olá'"), "a='It\\'s'"); assert.strictEqual(t("// i18n:off\na='Olá'\n// i18n:on\n"), "// i18n:off\na='Olá'\n// i18n:on\n");
});

test('as línguas do seletor são as que o servidor tem', () => {
  const m = /LANGS = (\[\[.*?\]\])/.exec(read('public/theme.js')); assert.deepStrictEqual(vm.runInNewContext(m[1]).map(x => x[0]).sort().join(), I.LANGS.map(x => (Array.isArray(x) ? x[0] : x)).sort().join());
  assert.strictEqual(I.pick('en'), 'en'); assert.strictEqual(I.pick('xx'), 'pt'); assert.strictEqual(I.pick('__proto__'), 'pt'); assert.strictEqual(I.pick(undefined), 'pt');
});

test('página, ficheiros e API seguem o cookie da língua; os dados não mudam', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-i18n-')); Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off' }); delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD;
  const srv = require('../server/server.js'); await srv.init(); const server = http.createServer(srv.handle); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`; let ck = '';
  const req = (p, lang, method = 'GET', body) => fetch(base + p, { method, headers: { cookie: [ck, lang && 'mealheiro_lang=' + lang].filter(Boolean).join('; '), 'content-type': 'application/json', 'x-requested-with': 'mealheiro' }, body: body && JSON.stringify(body) });
  try {
    const html = async l => (await req('login', l)).text(); assert.match(await html(), /<html lang="pt/); assert.match(await html('en'), /<html lang="en/); assert.match(await html('xx'), /<html lang="pt/);
    const r = await req('api/auth/setup', null, 'POST', { username: 'ana', password: 'palavra-passe-1' }); ck = r.headers.get('set-cookie').split(';')[0];
    const page = await (await req('', 'en')).text(), src = /app\.js\?v=[^"]+/.exec(page)[0].replace(/&amp;/g, '&'); assert.match(src, /l=en/);
    assert.match(await (await req(src)).text(), /'Transactions'/); assert.match(await (await req('app.js')).text(), /'Movimentos'/);
    const err = async l => (await (await req('api/settings', l, 'PUT', [])).json()).error; assert.strictEqual(await err(), 'Definições inválidas'); assert.strictEqual(await err('en'), I.DICTS.en.server['Definições inválidas']);
    const set = { accounts: [{ id: 'a_1', name: 'Casa', note: 'Definições inválidas' }] }; assert.strictEqual((await req('api/settings', 'en', 'PUT', set)).status, 200);
    assert.deepStrictEqual((await (await req('api/state', 'en')).json()).settings.accounts, set.accounts);
  } finally { server.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
