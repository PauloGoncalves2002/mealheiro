'use strict';
// Relatório mensal: contas do mês, património em datas passadas, textos, calendário do envio, SMTP (com um servidor falso) e rotas.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const http = require('node:http');
const Rel = require('../server/relatorio.js');
const Mensal = require('../server/mensal.js');
const Envio = require('../server/envio.js');
const I18n = require('../server/i18n.js');

const HOJE = '2026-12-10', ISIN = 'IE00B3RBWM25';
const ST = {
  accounts: [{ id: 'a_cc', name: 'Conta à ordem', kind: 'cash', open: 100, aliases: ['Banco'] }, { id: 'a_dg', name: 'DEGIRO', kind: 'invest', aliases: ['DEGIRO'] }, { id: 'a_casa', name: 'Casa', kind: 'asset' },
    { id: 'a_cred', name: 'Crédito', kind: 'debt' }, { id: 'a_x', name: 'Corretora X', kind: 'invest' }, { id: 'a_esc', name: 'Escondida', kind: 'cash', open: 999, hidden: true }],
  vals: [{ acc: 'a_casa', date: '2026-11-15', value: 120000 }, { acc: 'a_cred', date: '2026-01-01', value: 80000 }],
  cats: [{ name: 'Casa', kind: 'expense', subs: [] }, { name: 'Alimentação', kind: 'expense', subs: ['Supermercado'] }],
  overrides: { r1: { category: 'Casa', sub: '', kind: 'expense' }, s1: { category: 'Alimentação', sub: 'Supermercado', kind: 'expense' }, s0: { category: 'Alimentação', sub: 'Supermercado', kind: 'expense' }, j1: { category: 'Alimentação', sub: '', kind: 'expense' },
    o1: { category: 'Salário', sub: '', kind: 'income' }, o0: { category: 'Salário', sub: '', kind: 'income' }, tr: { category: 'Transferências', sub: 'Internas', kind: 'transfer' }, mg: { category: 'Transferências', sub: 'Internas', kind: 'transfer' } },
  splits: { j1: [{ category: 'Alimentação', sub: '', amount: 20 }, { category: 'Transferências', sub: 'De terceiros', amount: 60 }] },
  budgets: { warn: 80, list: [{ id: 'b1', p: 'm', c: 'Alimentação', s: '', v: 200 }] },
};
const mov = (id, date, desc, amount, x) => ({ id, src: 'manual', account: 'Banco', date, desc, amount, ...x });
const ROWS = [mov('o0', '2026-10-01', 'ORDENADO', 1000), mov('s0', '2026-10-05', 'SUPER', -100), mov('o1', '2026-11-02', 'ORDENADO', 1000), mov('r1', '2026-11-03', 'RENDA', -400), mov('s1', '2026-11-05', 'SUPER <b>&', -230),
  mov('j1', '2026-11-06', 'JANTAR', -80), mov('tr', '2026-11-20', 'PARA A CORRETORA', -50), mov('z1', '2026-12-02', 'JÁ É DEZEMBRO', -999), mov('mg', '2026-11-21', 'COMPRA', -300, { account: 'Corretora X' })];
const BATCHES = [{ id: 'b_1', source: 'manual', rows: ROWS }, { id: 'b_2', source: 'degiro', rows: [{ id: 'd1', src: 'degiro', date: '2026-10-10', time: '10:00', isin: ISIN, product: 'VANGUARD FTSE ALL-WORLD', qty: 10, price: 100, priceCcy: 'EUR', totalEur: -1002, fee: -2 }] }];
const MKT = { items: { [ISIN]: { currency: 'EUR', prices: [['2026-10-30', 110], ['2026-11-30', 120], ['2026-12-09', 500]] } }, fx: {} };
const build = (x = {}) => Rel.build({ settings: ST, batches: BATCHES, mkt: MKT, month: '2026-11', today: HOJE, ...x });

test('o mês: rendimento, despesas sem a parte dos outros, categorias, maiores e orçamentos', () => {
  const d = build();
  assert.strictEqual(d.rendimento.valor, 1000); assert.strictEqual(d.despesas.valor, 650); assert.strictEqual(d.despesas.mes_anterior, 100); assert.strictEqual(d.meses_da_media, 1);
  assert.deepStrictEqual(d.poupanca, { valor: 350, taxa_pct: 35, mes_anterior: 900 });
  assert.deepStrictEqual(d.categorias.map(c => [c.nome, c.valor, c.media]), [['Casa', 400, 0], ['Alimentação', 250, 100]]);
  assert.deepStrictEqual(d.maiores.map(b => b.valor), [400, 230, 20]);
  assert.deepStrictEqual(d.orcamentos.map(b => [b.categoria, b.gasto, b.limite, b.estado]), [['Alimentação', 250, 200, 'over']]);
});

test('património no fim do mês: cotação desse dia, margem nas dívidas, contas novas e sem as escondidas', () => {
  const p = build().patrimonio, g = Object.fromEntries(p.grupos.map(x => [x.id, x.valor]));
  // conta: 100 + 1000 - 100 + 1000 - 400 - 230 - 80 - 50 = 1240
  assert.deepStrictEqual(g, { liq: 1240, inv: 1200, bens: 120000, div: -80300 }); assert.strictEqual(p.valor, 42140);
  assert.strictEqual(p.mes_anterior, 1000 + 1100 - 80000); assert.strictEqual(p.variacao, 42140 + 77900); assert.strictEqual(p.variacao_pct, null);
  assert.deepStrictEqual(p.contas_novas, ['Casa', 'Corretora X']); assert.strictEqual(p.sem_cotacao, 0);
  assert.strictEqual(p.serie.at(-1).mes, '2026-11'); assert.strictEqual(p.serie[0].mes, '2026-01');
  // sem cotações conta o que custou, e o relatório avisa
  const s = build({ mkt: null }); assert.strictEqual(s.patrimonio.grupos.find(x => x.id === 'inv').valor, 1002); assert.strictEqual(s.patrimonio.sem_cotacao, 1); assert.match(Rel.render(s).body, /Sem cotação para 1 posi/);
  const liq = build({ settings: { ...ST, invCash: 'liq' } }).patrimonio; assert.strictEqual(liq.valor, 42140);
});

test('o património dos meses passados é o mesmo da página (buildWallet em public/app.js)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8'), a = src.indexOf('const partG='), b = src.indexOf('// contas de um grupo do património com o valor'), Invest = require('../public/invest.js'), R = require('../server/rules.js');
  for (const invCash of ['inv', 'liq']) {
    const st = { ...ST, invCash, accounts: [...ST.accounts, { id: 'a_t', name: 'Cripto', kind: 'invest' }, { id: 'a_v', name: 'Cartão', kind: 'debt', debt: 'card' }], assets: [{ id: 's1', name: 'Bitcoin', cls: 'crypto', ccy: 'EUR', price: 60000, priceDate: '2026-12-01' }],
      trades: [{ id: 't1', acc: 'a_t', asset: 's1', date: '2026-08-02', qty: 0.1, price: 40000 }, { id: 't2', acc: 'a_t', asset: 's1', date: '2026-11-10', qty: -0.05, price: 50000 }] };
    const batches = [...BATCHES, { id: 'b_3', source: 'manual', rows: [mov('c1', '2026-09-09', 'LOJA', -45.5, { account: 'Cartão' }), mov('k1', '2026-09-30', 'SALDO', 5, { balance: 700 })] },
      { id: 'b_4', source: 'degiro', rows: [{ id: 'd2', src: 'degiro', date: '2026-09-10', time: '10:00', isin: 'LU0290358497', product: 'XTRACKERS II EUR OVERNIGHT RATE SWAP UCITS ETF 1C', qty: 2, price: 140, priceCcy: 'EUR', totalEur: -281, fee: -1 }] }];
    const bank = R.movements(st, batches), dg = R.mergedRows(batches).filter(r => r.src === 'degiro'), tl = Invest.timeline(dg, MKT, HOJE, { by: true }), G = { cash: { g: 'liq' }, invest: { g: 'inv' }, asset: { g: 'bens' }, debt: { g: 'div' } };
    const env = { S: { settings: st }, Invest, today: () => HOJE, BASE: () => 'EUR', toBase: (v, c) => Invest.toBase(st, v, c), accKind: x => x.kind, KINDS_ACC: G, isCard: x => x.debt === 'card', movBased: x => !['asset', 'debt'].includes(x.kind) || x.debt === 'card',
      isDegiroAcc: x => (x.aliases || []).includes('DEGIRO'), posSummary: () => ({ val: 0, n: 1 }), priceAt: Invest.priceAt, assetById: id => st.assets.find(x => x.id === id) };
    const W = new Function(...Object.keys(env), src.slice(a, b) + '\nreturn buildWallet;')(...Object.values(env))({ bank, dg, tl, inv: { n: dg.length, pos: Invest.fifo(dg).pos, series: [] } }).filter(w => !w.a.hidden);
    const H = require('../server/patrimonio.js').history(st, bank, dg, MKT, HOJE), r = o => Object.fromEntries(Object.entries(o || { liq: 0, inv: 0, bens: 0, div: 0 }).map(([k, v]) => [k, Math.round(v * 100) / 100 + 0]));
    for (const d of ['2025-12-31', '2026-01-31', '2026-08-31', '2026-09-30', '2026-10-31', '2026-11-30']) for (const w of W) assert.deepStrictEqual(r(H.accs.find(x => x.id === w.a.id).at(d)), r(w.at(d)), `${invCash} ${d} ${w.a.name}`);
  }
});

test('texto: as secções escolhidas, HTML seguro, limites do Discord e inglês completo', () => {
  const d = build(), r = Rel.render(d, { url: 'https://exemplo.pt' }); assert.match(r.title, /novembro de 2026/); assert.match(r.body, /Poupaste 350/);
  assert.ok(r.html.includes('SUPER &lt;b&gt;&amp;') && !r.html.includes('SUPER <b>')); assert.ok(r.html.includes('href="https://exemplo.pt"'));
  const s = Rel.render(d, { parts: { cats: false, big: false, bud: false, net: false } }); for (const x of ['Alimentação', 'RENDA', 'Orçamentos', 'Património', 'Corretora X']) assert.ok(!s.body.includes(x) && !s.html.includes(x) && !JSON.stringify(s.embeds).includes(x), x);
  const big = Rel.render({ ...d, maiores: Array(5).fill({ data: '2026-11-01', descricao: '*_@everyone_* '.repeat(30), categoria: 'Casa', valor: 1 }), orcamentos: Array(60).fill({ categoria: 'Categoria com um nome bastante comprido', subcategoria: 'E uma subcategoria', limite: 100, gasto: 10, pct: 10, estado: 'ok' }), categorias: Array(30).fill({ nome: 'N'.repeat(80), valor: 100, pct: 3, media: 900 }) }).embeds[0];
  assert.ok(big.fields.every(f => f.value.length <= 1024 && f.name.length <= 256) && big.title.length + big.description.length + big.fields.reduce((n, f) => n + f.name.length + f.value.length, 0) <= 6000); assert.ok(!JSON.stringify(big).includes('@everyone'));
  const src = fs.readFileSync(path.join(__dirname, '../server/relatorio.js'), 'utf8'), keys = new Set([...[...src.matchAll(/\bt\('([^']*)'/g)].map(m => m[1]), 'Liquidez', 'Investimentos', 'Bens', 'Dívidas']), H = s => (s.match(/\{\d\}/g) || []).sort().join();
  for (const [l, D] of Object.entries(I18n.DICTS)) { assert.deepStrictEqual(Object.keys(D.report).sort(), [...keys].sort(), `«report» de server/lang/${l}.json`); for (const [a, b] of Object.entries(D.report)) assert.strictEqual(H(a), H(b), a); }
  const en = Rel.render(d, { lang: 'en' }); assert.match(en.title, /November 2026/); assert.match(en.body, /You saved 350/); assert.match(en.body, /Food/); assert.ok(!/despesa|Poupa|Dívidas/.test(en.body + en.html));
  // mês sem nada e utilizador novo
  assert.match(Rel.render(build({ month: '2026-02' })).body, /Não há movimentos deste mês/); const n = Rel.build({ settings: null, batches: [], month: '2026-11', today: HOJE }); assert.strictEqual(n.patrimonio, null); assert.ok(Rel.render(n).html);
});

// servidor de email falso: guarda o que recebe
async function smtpFalso(fn, { bad = false } = {}) {
  const got = [], srv = net.createServer(s => {
    let buf = '', data = false; s.on('error', () => {}); s.write('220 ola\r\n');
    s.on('data', x => { buf += x; let i; while ((i = buf.indexOf(data ? '\r\n.\r\n' : '\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + (data ? 5 : 2)); got.push(l);
      if (data) { data = false; s.write('250 ok\r\n'); } else if (/^EHLO/.test(l)) { s.write('250-falso\r\n250-AUTH PLA'); s.write('IN LOGIN\r\n250 8BITMIME\r\n'); } else if (/^AUTH/.test(l)) s.write(bad ? '535 nao\r\n' : '235 ok\r\n'); else if (l === 'DATA') { data = true; s.write('354 manda\r\n'); } else s.write('250 ok\r\n'); } });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); try { await fn(srv.address().port, got); } finally { srv.close(); }
}
const CFG = port => ({ host: '127.0.0.1', port, secure: 'none', user: 'ana@exemplo.pt', pass: 'segredo', from: 'ana@exemplo.pt' });
const decode = raw => [...raw.matchAll(/base64\r\n\r\n([\s\S]*?)\r\n(?:--|$)/g)].map(m => Buffer.from(m[1], 'base64').toString('utf8'));

test('SMTP: entrega texto e HTML, com acentos no assunto, e explica os erros', async () => {
  await smtpFalso(async (port, got) => {
    const m = { title: 'O teu mês de março e uma frase comprida com acentuação', body: 'Olá\n.ponto', html: '<p>Olá</p>' };
    await Envio.smtp(CFG(port), { to: 'rui@exemplo.pt', data: Envio.mime({ from: 'ana@exemplo.pt', to: 'rui@exemplo.pt', m }) });
    assert.strictEqual(Buffer.from(got[1].slice(11), 'base64').toString(), '\0ana@exemplo.pt\0segredo'); assert.deepStrictEqual(got.slice(2, 5), ['MAIL FROM:<ana@exemplo.pt>', 'RCPT TO:<rui@exemplo.pt>', 'DATA']);
    assert.deepStrictEqual(decode(got[5]), ['Olá\n.ponto', '<p>Olá</p>']); assert.ok(got[5].split('\r\n').every(l => l.length <= 100));
    const sub = /Subject: ([\s\S]*?)\r\n(?! )/.exec(got[5])[1]; assert.strictEqual(sub.split('\r\n ').map(w => Buffer.from(w.slice(10, -2), 'base64').toString('utf8')).join(''), m.title);
  });
  await smtpFalso(async port => { await assert.rejects(Envio.smtp(CFG(port), { to: 'a@b.pt', data: '' }), /recusou o utilizador/); }, { bad: true });
  await smtpFalso(async port => { await assert.rejects(Envio.smtp({ ...CFG(port), secure: 'starttls' }, { to: 'a@b.pt', data: '' }), /STARTTLS/); await assert.rejects(Envio.smtp({ ...CFG(port), secure: 'tls' }, { to: 'a@b.pt', data: '' }), /não aceitou esta segurança/); });
  await assert.rejects(Envio.smtp(CFG(1), { to: 'a@b.pt', data: '' }), /não consegui ligar/);
  const mudo = net.createServer(() => {}); await new Promise(r => mudo.listen(0, '127.0.0.1', r)); await assert.rejects(Envio.smtp(CFG(mudo.address().port), { to: 'a@b.pt', data: '' }, { timeout: 80 }), /a tempo/); mudo.close();
  assert.ok(!Envio.EMAIL_RE.test('a@b.pt\r\nRCPT TO:<x@y.pt>') && !Envio.EMAIL_RE.test('a@b.pt>') && Envio.EMAIL_RE.test('ana.maria+x@exemplo.co.uk'));
});

test('calendário: começa no próximo envio, não repete, recupera o que falhou e desiste ao fim de três dias', async () => {
  const c = Mensal.clean({ on: true, day: 3, hour: 9 }), at = (m, d, h = 12) => new Date(2026, m - 1, d, h); assert.strictEqual(Mensal.dueMonth(c, at(12, 3, 8)), '2026-10'); assert.strictEqual(Mensal.dueMonth(c, at(12, 3, 9)), '2026-11'); assert.strictEqual(Mensal.dueMonth(c, new Date(2027, 0, 5)), '2026-12');
  assert.throws(() => Mensal.clean({ email: { to: 'nada' } }), /email/); assert.throws(() => Mensal.clean({ discord: { url: 'http://192.168.1.1/' } }), /webhook/); assert.strictEqual(Mensal.clean({ day: 31 }).day, 3);
  let t = +at(12, 10), falha = false; const files = {}, sent = [], u = { id: 'u', username: 'ana' };
  const M = Mensal.create({ readJson: async (f, d) => (files[f] ? JSON.parse(files[f]) : d), writeJson: async (f, x) => { files[f] = JSON.stringify(x); }, userDir: x => x, loadState: async () => ({ settings: ST, batches: BATCHES }), now: () => t,
    envio: { mail: async () => ({ host: 'x' }), send: async (ch, cfg, m) => { if (falha) throw new Error('não consegui ligar'); sent.push([ch, cfg.to || cfg.url, m.title]); } }, shared: async () => 'https://discord.com/api/webhooks/1/abc' });
  let s = await M.setConfig(u, { on: true, email: { on: true, to: 'ana@exemplo.pt' }, discord: { on: true } }); assert.deepStrictEqual(s.next, { date: '2027-01-03', hour: 9, month: '2026-12' });
  await M.tick(() => [u]); assert.strictEqual(sent.length, 0);
  t = +new Date(2027, 0, 3, 9, 1); falha = true; await M.tick(() => [u]); s = await M.status(u); assert.deepStrictEqual(s.pending.channels, ['email', 'discord']); assert.match(s.pending.error, /O servidor de email não consegui ligar/);
  falha = false; await M.tick(() => [u]); assert.strictEqual(sent.length, 0); t += 3601e3; await M.tick(() => [u]); await M.tick(() => [u]);
  assert.deepStrictEqual(sent.map(x => x.slice(0, 2)), [['email', 'ana@exemplo.pt'], ['discord', 'https://discord.com/api/webhooks/1/abc']]); assert.match(sent[0][2], /dezembro de 2026/);
  s = await M.status(u); assert.strictEqual(s.pending, null); assert.strictEqual(s.next.month, '2027-01'); assert.strictEqual(s.sent.length, 1);
  await M.sendNow(u, { month: '2026-11' }); assert.strictEqual(sent.length, 4); await assert.rejects(M.sendNow(u, { month: '2027-01' }), /já tenha acabado/); await assert.rejects(M.data(u, '../x'), /já tenha acabado/);
  // o servidor esteve parado no dia do envio: sai quando volta
  t = +new Date(2027, 1, 20, 3); falha = true; await M.tick(() => [u]); assert.strictEqual((await M.status(u)).pending.month, '2027-01'); t += 4 * 864e5; await M.tick(() => [u]); assert.strictEqual((await M.status(u)).pending, null);
});

test('rotas: só o administrador vê o servidor de email, a palavra-passe não volta e o relatório chega', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mealheiro-rel-')); Object.assign(process.env, { DATA_DIR: dir, YAHOO: 'off' }); delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD;
  const srv = require('../server/server.js'); await srv.init(); const server = http.createServer(srv.handle); await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${server.address().port}/`;
  const req = async (method, p, body, cookie = '', h = {}) => { const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'mealheiro', cookie, ...h }, body: body ? JSON.stringify(body) : undefined }), x = await r.text(); let j = x; try { j = JSON.parse(x); } catch (_) { /* é HTML */ } return { status: r.status, body: j, h: r.headers, cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
  try {
    const ana = (await req('POST', 'api/auth/setup', { username: 'ana', password: 'palavra-passe-1' })).cookie; await req('POST', 'api/users', { username: 'rui', password: 'palavra-passe-2' }, ana);
    const rui = (await req('POST', 'api/auth/login', { username: 'rui', password: 'palavra-passe-2' })).cookie;
    for (const [m, p] of [['GET', 'api/mail'], ['PUT', 'api/mail'], ['POST', 'api/mail/test']]) assert.strictEqual((await req(m, p, m === 'GET' ? null : { host: 'x' }, rui)).status, 403); assert.strictEqual((await req('GET', 'api/report')).status, 401);
    assert.strictEqual((await req('PUT', 'api/report', { email: { on: true, to: 'ana@exemplo.pt' } }, ana)).status, 400);
    await smtpFalso(async (port, got) => {
      let r = await req('PUT', 'api/mail', CFG(port), ana); assert.strictEqual(r.status, 200); assert.ok(!JSON.stringify(r.body).includes('segredo')); assert.strictEqual(r.body.mail.hasPass, true);
      assert.strictEqual((await req('PUT', 'api/mail', { ...CFG(port), pass: '' }, ana)).status, 200); assert.strictEqual((await req('PUT', 'api/mail', { ...CFG(port), host: 'outro.exemplo.pt', pass: '' }, ana)).status, 400);
      assert.strictEqual((await req('POST', 'api/mail/test', { to: 'ana@exemplo.pt' }, ana)).status, 200); got.length = 0;
      await req('PUT', 'api/report', { email: { on: true, to: 'ana@exemplo.pt' } }, ana); r = await req('POST', 'api/report/send', {}, ana); assert.strictEqual(r.status, 200, JSON.stringify(r.body)); assert.strictEqual(r.body.sent.length, 1); assert.match(decode(got[5])[1], /<h1/);
    });
    const h = await req('GET', 'api/report/html', null, ana); assert.match(h.h.get('content-security-policy'), /sandbox/); assert.match(h.body, /Não há movimentos deste mês/); assert.strictEqual((await req('GET', 'api/report/html?month=2999-01', null, ana)).status, 400);
    // apagar os dados não apaga as definições do envio, como nos avisos
    await req('DELETE', 'api/data', null, ana); assert.strictEqual((await req('GET', 'api/report', null, ana)).body.cfg.email.to, 'ana@exemplo.pt');
    const tok = (await req('POST', 'api/mcp/tokens', { name: 't' }, ana)).body.token, call = a => req('POST', 'mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'relatorio_mensal', arguments: a } }, '', { authorization: 'Bearer ' + tok });
    assert.strictEqual(JSON.parse((await call({})).body.result.content[0].text).rendimento.valor, 0); assert.strictEqual((await call({ mes: 'x' })).body.result.isError, true);
  } finally { server.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
