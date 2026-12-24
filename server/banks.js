'use strict';
// Ligação direta aos bancos pelo Enable Banking (agregador PSD2): https://enablebanking.com/docs/api/reference/
//
// Cada utilizador regista a sua aplicação no Enable Banking (modo restrito: grátis, só para as contas que ele
// próprio liga) e guarda aqui o ID da aplicação e a chave privada. A chave nunca volta para o browser.
// Os dados ficam em DATA_DIR/users/<id>/banks.json:
//   { appId, key, links: [ { id (session_id), aspsp, validUntil, status, accounts: [ { uid, iban, name, ccy, accId, on, lastSync, … } ] } ],
//     pending: { state: { aspsp, at } }, lastAuto, notice }
// Os movimentos entram numa importação por conta bancária (b_eb_…), com identificadores estáveis (eb-…), e são
// classificados pelas regras como numa importação de ficheiro.

const path = require('node:path');
const crypto = require('node:crypto');
const R = require('./rules.js');
const Tags = require('../public/tags.js');
const Notas = require('../public/notas.js');

const DAY = 864e5;
const MAX_CONSENT_S = 180 * 86400;   // o máximo que a maioria dos bancos aceita (PSD2)
const WARN_DAYS = 14;                // avisa quando faltam estes dias para o consentimento acabar
const OVERLAP_DAYS = 10;             // cada sincronização volta atrás estes dias (movimentos que chegam atrasados)

const b64u = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const round2 = (v) => Math.round(v * 100) / 100;
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
const addDays = (d, n) => isoDay(Date.parse(d + 'T00:00:00Z') + n * DAY);
const APP_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class BankError extends Error { constructor(msg, status, code) { super(msg); this.status = status; this.code = code || ''; } }

// JWT RS256 assinado com a chave privada da aplicação (kid = ID da aplicação), válido 1 hora
function makeJwt(appId, key, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const head = b64u({ typ: 'JWT', alg: 'RS256', kid: appId }), body = b64u({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat, exp: iat + 3600 });
  const sig = crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), key).toString('base64url');
  return head + '.' + body + '.' + sig;
}
function checkKey(pem) {
  let k; try { k = crypto.createPrivateKey(String(pem || '')); } catch (_) { throw new BankError('A chave privada não é válida: usa o ficheiro .pem que o Enable Banking descarregou ao registar a aplicação', 400); }
  if (k.asymmetricKeyType !== 'rsa') throw new BankError('A chave privada tem de ser RSA (o ficheiro .pem do Enable Banking)', 400);
  return k.export({ type: 'pkcs8', format: 'pem' });
}

// uma conta do banco -> o nome curto do banco e a conta do Mealheiro que lhe corresponde à partida
const KNOWN = [[/caixa geral|\bcgd\b/, 'Caixa Geral de Depósitos'], [/moey/, 'Moey'], [/agricola/, 'Crédito Agrícola']];
function knownName(aspsp) { const n = R.norm(aspsp); const k = KNOWN.find(([re]) => re.test(n)); return k ? k[1] : null; }
// A conta do Mealheiro de uma conta do banco: pelo IBAN guardado; pelo fim do número de conta no nome («Crédito
// Agrícola ·1630»: num IBAN português, o número de conta acaba antes dos 2 dígitos de controlo); ou, quando o banco
// só tem uma conta, pelo nome do banco (igual, ou a única que começa por ele).
function matchAccount(list, iban, short) {
  const L = list || [], digits = String(iban || '').replace(/\s/g, '').slice(0, -2);
  let m = iban && L.find(x => x.iban === iban); if (m) return m;
  if (digits.length > 8) {
    const hit = L.filter(x => [x.name, ...(x.aliases || [])].some(n => { const d = (String(n).match(/[·.\-#\s](\d{4,})\s*$/) || [])[1]; return d && digits.endsWith(d); }));
    if (hit.length === 1) return hit[0];
  }
  if (!short) return null;
  m = L.find(x => x.name === short || (x.aliases || []).includes(short)); if (m) return m;
  const pre = L.filter(x => (x.kind || 'cash') === 'cash' && R.norm(x.name).startsWith(R.norm(short)));
  return pre.length === 1 ? pre[0] : null;
}

// movimento do Enable Banking -> linha de importação do Mealheiro
function toRow(tx, acc, mAcc) {
  const ta = tx.transaction_amount || {}, raw = Math.abs(parseFloat(ta.amount));
  if (!isFinite(raw)) return null;
  const amount = round2(tx.credit_debit_indicator === 'DBIT' ? -raw : raw);
  const date = tx.booking_date || tx.value_date || tx.transaction_date; if (!/^\d{4}-\d{2}-\d{2}/.test(date || '')) return null;
  const party = amount < 0 ? tx.creditor : tx.debtor, cp = party && party.name ? String(party.name).trim() : '';
  const ri = (Array.isArray(tx.remittance_information) ? tx.remittance_information : [tx.remittance_information]).filter(Boolean).map(s => String(s).trim()).join(' ').replace(/\s+/g, ' ').trim();
  const btc = tx.bank_transaction_code && tx.bank_transaction_code.description;
  const desc = ri || cp || btc || tx.note || 'Movimento';
  const bal = tx.balance_after_transaction && tx.balance_after_transaction.balance_amount, balance = bal ? parseFloat(bal.amount) : NaN;
  const key = tx.entry_reference || tx.transaction_id || [date, amount, desc, isFinite(balance) ? balance : ''].join('|');
  const row = { id: 'eb-' + sha(acc.uid + '|' + key).slice(0, 20), src: 'eb', accId: mAcc.id, account: mAcc.name, date: date.slice(0, 10), desc, amount };
  if (tx.value_date && tx.value_date !== row.date) row.valueDate = String(tx.value_date).slice(0, 10);
  if (cp && !R.norm(desc).includes(R.norm(cp))) row.counterparty = cp;
  if (tx.note && tx.note !== desc) row.memo = String(tx.note);
  if (isFinite(balance)) row.balance = round2(balance);
  return row;
}

function create(ctx) {
  const env = ctx.env || {};
  const api = (env.api || 'https://api.enablebanking.com').replace(/\/+$/, '');
  const file = (uid) => path.join(ctx.userDir(uid), 'banks.json');
  const settingsFile = (uid) => path.join(ctx.userDir(uid), 'settings.json');
  const batchFile = (uid, id) => path.join(ctx.userDir(uid), 'batches', id + '.json');
  // aplicação do servidor, que o administrador define na página (ou ENABLE_BANKING_APP_ID + ENABLE_BANKING_KEY)
  const serverFile = () => path.join(ctx.dataDir || '.', 'banks-server.json');
  const ASPSPS = new Map();   // appId|país -> { at, list }
  const RUNNING = new Map();  // utilizador -> sincronização em curso (as seguintes esperam por ela)
  // Escritas no banks.json uma de cada vez por utilizador: o regresso do banco, a sincronização e a página não
  // podem apagar as alterações umas das outras.
  const LOCKS = new Map();
  function locked(uid, fn) {
    const prev = LOCKS.get(uid) || Promise.resolve(), run = prev.catch(() => {}).then(fn);
    const tail = run.catch(() => {}); LOCKS.set(uid, tail); tail.then(() => { if (LOCKS.get(uid) === tail) LOCKS.delete(uid); });
    return run;
  }

  async function load(uid) { return (await ctx.readJson(file(uid), null)) || {}; }
  const save = (uid, c) => ctx.writeJson(file(uid), c);
  // Aplicação do servidor: a que o administrador gravou na página manda; sem ela, a das variáveis de ambiente.
  async function serverApp() {
    const f = await ctx.readJson(serverFile(), null);
    if (f && f.appId && f.key) return { appId: f.appId, key: f.key, app: f.app || null, from: 'page' };
    if (env.appId && env.key) return { appId: env.appId, key: env.key, app: null, from: 'env' };
    return null;
  }
  // Cada utilizador escolhe: a aplicação do servidor ou a sua. Sem escolha, usa a sua se a tiver, senão a do servidor.
  const modeOf = (c) => c.mode === 'server' || c.mode === 'own' ? c.mode : (c.appId && c.key ? 'own' : 'server');
  async function creds(c) {
    if (modeOf(c) === 'own') return c.appId && c.key ? { appId: c.appId, key: c.key, from: 'user' } : null;
    const s = await serverApp(); return s ? { appId: s.appId, key: s.key, from: 'server' } : null;
  }

  async function call(cr, method, p, body) {
    let r;
    try {
      r = await fetch(api + p, { method, headers: { Authorization: 'Bearer ' + makeJwt(cr.appId, cr.key), Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
    } catch (e) { throw new BankError('Não consegui falar com o Enable Banking: ' + (e.cause && e.cause.code || e.message), 502); }
    const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch (_) { j = null; }
    if (!r.ok) {
      const code = String((j && (j.error || j.code)) || ''), detail = j && (j.message || j.detail || j.error_description);
      const msg = (typeof detail === 'string' ? detail : detail ? JSON.stringify(detail) : '') || code || txt.slice(0, 200) || ('HTTP ' + r.status);
      throw new BankError(`Enable Banking (${r.status}${code && !msg.includes(code) ? ' ' + code : ''}): ${msg}`.slice(0, 400), r.status, code);
    }
    return j || {};
  }
  const expiredErr = (e) => /EXPIRED|CLOSED|REVOKED|INVALID_SESSION|SESSION_NOT|ACCESS_DENIED/i.test(e.code + ' ' + e.message) || (e.status === 401 && !/jwt|token|kid|signature/i.test(e.message));

  // ---------- vista para a página ----------
  function pubLink(l, now = Date.now()) {
    const left = l.validUntil ? Math.floor((Date.parse(l.validUntil) - now) / DAY) : null;
    const status = l.status === 'expired' || (left != null && left < 0) ? 'expired' : l.status || 'ok';
    return { id: l.id, aspsp: l.aspsp, validUntil: l.validUntil, daysLeft: left, status, warn: status === 'expired' || (left != null && left <= WARN_DAYS), error: l.error || null, createdAt: l.createdAt,
      accounts: (l.accounts || []).map(a => ({ uid: a.uid, iban: a.iban ? a.iban.replace(/^(.{4}).*(.{4})$/, '$1 •••• $2') : '', name: a.name || '', ccy: a.ccy || '', accId: a.accId || null, on: a.on !== false,
        lastSync: a.lastSync || null, lastNew: a.lastNew ?? null, syncedTo: a.syncedTo || null, error: a.error || null })) };
  }
  async function status(u, redirectUrl) {
    // antes de ler os dados: se acabar a meio da leitura, quem perguntou volta a perguntar em vez de ficar com dados antigos
    const running = RUNNING.has(u.id), c = await load(u.id), cr = await creds(c), sv = await serverApp();
    const notice = c.notice && Date.now() - Date.parse(c.notice.at) < 30 * 60e3 ? c.notice : null;
    const mode = modeOf(c);
    return { enabled: true, configured: !!cr, from: cr ? cr.from : null, mode, appId: c.appId || '', hasKey: !!c.key, serverCreds: !!sv,
      // o ID da aplicação não é segredo (vai em cada pedido ao Enable Banking); a chave nunca sai do servidor
      server: sv ? { from: sv.from, appId: sv.appId, app: sv.app } : null,
      redirectUrl, app: mode === 'own' ? c.app || null : (sv && sv.app) || null, ownApp: c.app || null, syncHour: env.syncHour, lastAuto: c.lastAuto || null, running, notice,
      links: (c.links || []).map(l => pubLink(l)) };
  }

  // ---------- configuração ----------
  async function setConfig(u, b) { return locked(u.id, () => setConfig0(u, b)); }
  async function setConfig0(u, b) {
    const c = await load(u.id);
    if (b.clear) { delete c.appId; delete c.key; delete c.app; delete c.mode; await save(u.id, c); return { ok: true }; }
    // só escolher entre a aplicação do servidor e a sua
    if (b.mode !== undefined && b.appId === undefined && b.key === undefined) {
      if (b.mode !== 'server' && b.mode !== 'own') throw new BankError('Escolhe «server» ou «own»', 400);
      if (b.mode === 'server' && !(await serverApp())) throw new BankError('Este servidor não tem uma aplicação do Enable Banking: pede ao administrador, ou usa a tua', 400);
      c.mode = b.mode; await save(u.id, c); return { ok: true, mode: c.mode };
    }
    const r = await checkApp(b.appId || c.appId, b.key, c.key);
    c.appId = r.appId; c.key = r.key; c.app = r.app; c.mode = 'own'; ASPSPS.clear(); await save(u.id, c);
    return { ok: true, app: r.app, warn: r.warn };
  }
  // confirma no Enable Banking um ID e uma chave (a chave nova, ou a que já estava guardada)
  async function checkApp(appIdIn, keyIn, oldKey) {
    const appId = String(appIdIn || '').trim();
    if (!APP_ID_RE.test(appId)) throw new BankError('O ID da aplicação tem o formato 12345678-1234-1234-1234-123456789012 (vê em enablebanking.com › API applications)', 400);
    const key = keyIn ? checkKey(keyIn) : oldKey;
    if (!key) throw new BankError('Falta a chave privada (o ficheiro .pem)', 400);
    let app = null, warn = null;
    try {
      const j = await call({ appId, key }, 'GET', '/application');
      app = { name: j.name || '', active: j.active !== false, environment: j.environment || '', redirectUrls: Array.isArray(j.redirect_urls) ? j.redirect_urls : [], countries: j.countries || [], checkedAt: new Date().toISOString() };
    } catch (e) {
      if (e.status === 401 || e.status === 403 || e.status === 404) throw new BankError('O Enable Banking não aceitou este ID e esta chave: ' + e.message, 400);
      warn = e.message;
    }
    return { appId, key, app, warn };
  }
  // aplicação do servidor (só o administrador: a rota confirma-o)
  async function setServer(b) {
    if (b.clear) { await require('node:fs/promises').rm(serverFile(), { force: true }); ASPSPS.clear(); return { ok: true }; }
    const old = await ctx.readJson(serverFile(), null) || {};
    const r = await checkApp(b.appId || old.appId, b.key, old.key);
    await ctx.writeJson(serverFile(), { appId: r.appId, key: r.key, app: r.app, savedAt: new Date().toISOString() }); ASPSPS.clear();
    return { ok: true, app: r.app, warn: r.warn };
  }

  async function aspsps(u, country = 'PT') {
    const c = await load(u.id), cr = await creds(c); if (!cr) throw new BankError('Configura primeiro a aplicação do Enable Banking', 400);
    country = /^[A-Z]{2}$/.test(country) ? country : 'PT';
    const k = cr.appId + '|' + country, hit = ASPSPS.get(k); if (hit && Date.now() - hit.at < DAY) return hit.list;
    const j = await call(cr, 'GET', '/aspsps?' + new URLSearchParams({ country, psu_type: 'personal', service: 'AIS' }));
    const list = (j.aspsps || []).map(a => ({ name: a.name, country: a.country, logo: a.logo || '', beta: !!a.beta, maxDays: a.maximum_consent_validity ? Math.floor(a.maximum_consent_validity / 86400) : null }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    ASPSPS.set(k, { at: Date.now(), list }); return list;
  }

  // ---------- ligar um banco ----------
  async function connect(u, b, redirectUrl) {
    const c = await load(u.id), cr = await creds(c); if (!cr) throw new BankError('Configura primeiro a aplicação do Enable Banking', 400);
    const name = String(b.aspsp || '').trim(), country = /^[A-Z]{2}$/.test(b.country || '') ? b.country : 'PT';
    if (!name) throw new BankError('Escolhe o banco', 400);
    const info = (await aspsps(u, country).catch(() => [])).find(a => a.name === name);
    const maxS = Math.min(MAX_CONSENT_S, info && info.maxDays ? info.maxDays * 86400 : MAX_CONSENT_S);
    const validUntil = new Date(Date.now() + maxS * 1000 - 60e3).toISOString();
    const state = crypto.randomBytes(18).toString('base64url');
    const j = await call(cr, 'POST', '/auth', { access: { valid_until: validUntil }, aspsp: { name, country }, state, redirect_url: redirectUrl, psu_type: 'personal', language: 'pt' });
    if (!j.url) throw new BankError('O Enable Banking não devolveu o endereço do banco', 502);
    await locked(u.id, async () => {
      const c2 = await load(u.id), now = Date.now(); c2.pending = Object.fromEntries(Object.entries(c2.pending || {}).filter(([, p]) => now - Date.parse(p.at) < 3600e3));
      c2.pending[state] = { aspsp: { name, country }, at: new Date(now).toISOString(), relink: b.relink || null };
      await save(u.id, c2);
    });
    return { url: j.url };
  }

  // regresso do banco: troca o código por uma sessão e associa as contas às do Mealheiro
  async function callback(u, q) { return locked(u.id, () => callback0(u, q)); }
  async function callback0(u, q) {
    const c = await load(u.id), p = (c.pending || {})[q.state || ''];
    const fail = async (msg) => { c.notice = { ok: false, text: msg, at: new Date().toISOString() }; await save(u.id, c); return { ok: false, text: msg }; };
    if (!p) return fail('A ligação ao banco expirou ou já foi usada. Tenta outra vez em Importar › Bancos.');
    delete c.pending[q.state];
    if (q.error || !q.code) return fail('O banco não autorizou o acesso' + (q.error_description || q.error ? ': ' + (q.error_description || q.error) : '.'));
    const cr = await creds(c); if (!cr) return fail('Falta a configuração do Enable Banking.');
    let s; try { s = await call(cr, 'POST', '/sessions', { code: q.code }); } catch (e) { return fail(e.message); }
    const st = await ctx.readJson(settingsFile(u.id), null);
    if (!st) return fail('Abre o Mealheiro uma vez antes de ligar um banco.');
    st.accounts = st.accounts || [];
    const short = knownName(p.aspsp.name), accs = s.accounts || [];
    if (!accs.length) {
      call(cr, 'DELETE', '/sessions/' + encodeURIComponent(s.session_id)).catch(() => {});
      return fail(`O ${p.aspsp.name} autorizou, mas não devolveu nenhuma conta. Em modo restrito, o Enable Banking só mostra as contas que ligaste no site dele: em enablebanking.com › API applications › a tua aplicação, liga esta conta (no Crédito Agrícola, escolhe aí também o separador da Moey, se for essa) e depois volta a carregar em «Ligar banco».`);
    }
    // Renovação: a ligação escolhida em «Renovar o acesso», ou outra do mesmo banco com as mesmas contas. Uma
    // ligação do mesmo banco com outras contas (outro titular, ou a Moey pelo Crédito Agrícola) fica ao lado.
    const ibans = new Set(accs.map(a => a.account_id && a.account_id.iban).filter(Boolean));
    const old = (c.links || []).find(l => l.id === p.relink) || (c.links || []).find(l => l.aspsp && l.aspsp.name === p.aspsp.name && l.aspsp.country === p.aspsp.country
      && (l.accounts || []).some(a => a.iban && ibans.has(a.iban)));
    const oldAcc = new Map((c.links || []).flatMap(l => l.accounts || []).map(a => [a.iban || a.uid, a]));
    let created = 0;
    const accounts = accs.map(a => {
      const iban = (a.account_id && a.account_id.iban) || '', prev = oldAcc.get(iban || a.uid);
      const o = { uid: a.uid, iban, name: a.name || a.product || '', ccy: a.currency || '', on: prev ? prev.on !== false : true, accId: prev ? prev.accId : null };
      if (prev) for (const k of ['lastSync', 'syncedTo']) if (prev[k]) o[k] = prev[k];
      if (!o.accId || !st.accounts.some(x => x.id === o.accId)) {
        // primeiro uma conta com este IBAN; depois, se o banco só tem uma conta, a conta do Mealheiro com o nome do banco
        let m = matchAccount(st.accounts, iban, accs.length === 1 ? short : null);
        if (!m) {
          const base = (short || p.aspsp.name) + (accs.length > 1 ? ' ' + (o.name || iban.slice(-4)) : '');
          let nm = base; for (let i = 2; st.accounts.some(x => x.name.toLowerCase() === nm.toLowerCase()); i++) nm = base + ' (' + i + ')';
          m = { id: 'a_' + crypto.randomBytes(5).toString('hex'), name: nm, kind: 'cash', aliases: [], icon: 'banco', color: 'azul', ccy: o.ccy || R.baseCcy(st), open: 0, hidden: false, fromBank: true };
          st.accounts.push(m); created++;
        }
        if (iban && !m.iban) m.iban = iban;
        o.accId = m.id;
      }
      return o;
    });
    const link = { id: s.session_id, appId: cr.appId, aspsp: p.aspsp, validUntil: (s.access && s.access.valid_until) || null, createdAt: new Date().toISOString(), status: 'ok', accounts };
    // a mesma conta do banco não fica em duas ligações
    c.links = (c.links || []).filter(l => l !== old).map(l => ({ ...l, accounts: (l.accounts || []).filter(a => !(a.iban && ibans.has(a.iban))) })).filter(l => l.accounts.length || !(l.aspsp && l.aspsp.name === p.aspsp.name));
    c.links.push(link);
    // a sessão antiga do mesmo banco deixa de servir: fecha-a no Enable Banking (se ainda estiver aberta)
    if (old && old.id !== link.id) call(cr, 'DELETE', '/sessions/' + encodeURIComponent(old.id)).catch(() => {});
    await ctx.writeJson(settingsFile(u.id), st); ctx.touched(u.id);
    const text = `${p.aspsp.name} ligado${old ? ' outra vez' : ''}: ${accounts.length} conta${accounts.length === 1 ? '' : 's'}${created ? ` (${created} nova${created === 1 ? '' : 's'} no Mealheiro)` : ''}. A ir buscar os movimentos…`;
    c.notice = { ok: true, text, at: new Date().toISOString() };
    await save(u.id, c);
    return { ok: true, text, link: link.id };
  }

  async function setAccount(u, b) { return locked(u.id, () => setAccount0(u, b)); }
  async function setAccount0(u, b) {
    const c = await load(u.id), state = await ctx.loadState(u), st = state.settings || {};
    const a = (c.links || []).flatMap(l => l.accounts || []).find(x => x.uid === b.uid); if (!a) throw new BankError('Conta do banco não encontrada', 404);
    if (b.on !== undefined) a.on = !!b.on;
    let moved = null;
    if (b.accId !== undefined) {
      const mAcc = (st.accounts || []).find(x => x.id === b.accId); if (!mAcc) throw new BankError('Conta do Mealheiro não encontrada', 400);
      if (a.iban) for (const x of (st.accounts || [])) if (x.iban === a.iban && x.id !== mAcc.id) delete x.iban;
      if (a.iban) mAcc.iban = a.iban;
      a.accId = b.accId;
      // os movimentos que já vieram do banco passam para a conta escolhida (sem repetir os dos extratos dela)
      moved = await reconcile(u.id, st, state.batches, a, mAcc);
      await ctx.writeJson(settingsFile(u.id), st); if (moved.changed) ctx.touched(u.id);
    }
    await save(u.id, c); return { ok: true, ...(moved ? { movidos: moved.moved, repetidos: moved.dropped } : {}) };
  }
  async function unlink(u, id) { return locked(u.id, () => unlink0(u, id)); }
  async function unlink0(u, id) {
    const c = await load(u.id), l = (c.links || []).find(x => x.id === id); if (!l) throw new BankError('Ligação não encontrada', 404);
    const cr = await creds(c); if (cr) await call(cr, 'DELETE', '/sessions/' + encodeURIComponent(id)).catch(() => {});
    c.links = c.links.filter(x => x !== l); await save(u.id, c);
    return { ok: true };
  }

  // ---------- sincronização ----------
  async function fetchTx(cr, uid, q) {
    const out = []; let key = null;
    for (let i = 0; i < 200; i++) {
      const j = await call(cr, 'GET', `/accounts/${encodeURIComponent(uid)}/transactions?` + new URLSearchParams({ ...q, ...(key ? { continuation_key: key } : {}) }));
      out.push(...(j.transactions || [])); key = j.continuation_key; if (!key) break;
    }
    return out;
  }
  async function closingBalance(cr, uid) {
    const j = await call(cr, 'GET', `/accounts/${encodeURIComponent(uid)}/balances`);
    const L = j.balances || [], pick = ['CLBD', 'ITBD', 'XPCD', 'CLAV', 'ITAV'].map(t => L.find(b => b.balance_type === t)).find(Boolean) || L[0];
    const v = pick && pick.balance_amount ? parseFloat(pick.balance_amount.amount) : NaN; return isFinite(v) ? round2(v) : null;
  }

  // uma importação por conta bancária; pelo IBAN, para continuar a mesma quando o banco é ligado outra vez
  const batchId = (acc) => 'b_eb_' + sha(acc.iban || acc.uid).slice(0, 16);
  // movimentos da mesma conta que vieram de ficheiros importados: o banco devolve-os outra vez, com outros
  // identificadores. Até à data do último desses, um movimento do banco só entra se não houver lá um igual
  // (mesma data e valor), contando repetições.
  function filePool(st, batches, mAcc) {
    const fileRows = R.mergedRows(batches).filter(r => r.src !== 'eb' && r.src !== 'degiro' && R.accOfRow(st, r) === mAcc);
    const fileTo = fileRows.reduce((m, r) => r.date > m ? r.date : m, '');
    const pool = new Map(); for (const r of fileRows) { const k = r.date + '|' + round2(r.amount); pool.set(k, [...(pool.get(k) || []), r]); }
    // dup devolve o movimento do ficheiro que é igual, ou null
    return { fileTo, dup: (r) => (r.date > fileTo ? null : (pool.get(r.date + '|' + round2(r.amount)) || []).shift() || null) };
  }
  // Movimentos do banco que estão noutra conta do Mealheiro (a associação mudou): passam para a conta certa e
  // saem os que repetem os extratos dela. Uma conta criada pela ligação que fica vazia desaparece.
  async function reconcile(uid, st, batches, acc, mAcc) {
    const bt = batches.find(b => b.id === batchId(acc)), out = { moved: 0, dropped: 0, changed: false, twins: [] };
    if (!bt || !(bt.rows || []).some(r => r.accId !== mAcc.id)) return out;
    const others = batches.filter(b => b !== bt), fp = filePool(st, others, mAcc), olds = new Set(), keep = [];
    for (const r of bt.rows.slice().sort((x, y) => x.date.localeCompare(y.date))) {
      if (r.accId === mAcc.id) { keep.push(r); continue; }
      olds.add(r.accId);
      const twin = fp.dup(r);
      if (twin) { out.dropped++; out.twins.push([r.id, twin.id]); Notas.move(st, r.id, twin.id); if (st.overrides) delete st.overrides[r.id]; if (st.splits) delete st.splits[r.id]; Tags.forget(st, r.id); continue; }
      r.accId = mAcc.id; r.account = mAcc.name; out.moved++; keep.push(r);
    }
    bt.rows = keep.sort((x, y) => (x.order || 0) - (y.order || 0)); bt.account = mAcc.name; out.changed = true;
    if (bt.rows.length) { const ds = bt.rows.map(r => r.date).sort(); bt.from = ds[0]; bt.to = ds.at(-1); bt.count = bt.rows.length; await ctx.writeJson(batchFile(uid, bt.id), ctx.checkBatch(bt, bt.id)); }
    else { await require('node:fs/promises').rm(batchFile(uid, bt.id), { force: true }); batches.splice(batches.indexOf(bt), 1); }
    const used = new Set(R.mergedRows(batches).map(r => r.accId).filter(Boolean));
    st.accounts = (st.accounts || []).filter(a => !(olds.has(a.id) && a.fromBank && !used.has(a.id)
      && !R.mergedRows(batches).some(r => R.accOfRow(st, r) === a) && !(st.trades || []).some(t => t.acc === a.id) && !(st.vals || []).some(v => v.acc === a.id)));
    return out;
  }

  // uma conta: devolve o número de movimentos novos
  async function syncAccount(uid, cr, st, batches, acc) {
    const mAcc = (st.accounts || []).find(x => x.id === acc.accId); if (!mAcc) throw new BankError('A conta do Mealheiro associada já não existe: escolhe outra', 400);
    const rec = await reconcile(uid, st, batches, acc, mAcc);
    const bid = batchId(acc);
    let bt = batches.find(b => b.id === bid);
    const all = R.mergedRows(batches), have = new Set(all.map(r => r.id));
    const { fileTo, dup } = filePool(st, batches.filter(b => b !== bt), mAcc);
    const mine = bt ? bt.rows || [] : [];
    const last = [acc.syncedTo, ...mine.map(r => r.date)].filter(Boolean).sort().at(-1) || fileTo;
    const q = { transaction_status: 'BOOK' };
    if (last) q.date_from = addDays(last, -OVERLAP_DAYS); else q.strategy = 'longest';
    let txs;
    try { txs = await fetchTx(cr, acc.uid, q); }
    catch (e) { if (q.date_from && /WRONG_TRANSACTIONS_PERIOD|period/i.test(e.code + ' ' + e.message)) { delete q.date_from; q.strategy = 'longest'; txs = await fetchTx(cr, acc.uid, q); } else throw e; }
    const fresh = [];
    for (const tx of txs.filter(t => !t.status || t.status === 'BOOK').reverse()) {
      const r = toRow(tx, acc, mAcc); if (!r || have.has(r.id)) continue;
      if (dup(r)) continue;
      have.add(r.id); fresh.push(r);
    }
    const maxDate = txs.map(t => t.booking_date || t.value_date).filter(Boolean).sort().at(-1);
    if (maxDate) acc.syncedTo = String(maxDate).slice(0, 10);
    if (!fresh.length) return { added: 0, changed: rec.changed, twins: rec.twins };
    fresh.sort((a, b) => a.date.localeCompare(b.date));
    // sem saldo depois de cada movimento: o saldo atual do banco fica no mais recente, para o saldo da conta bater certo
    if (!fresh.some(r => r.balance != null)) { try { const b = await closingBalance(cr, acc.uid); if (b != null) fresh.at(-1).balance = b; } catch (_) { /* fica sem saldo */ } }
    if (!bt) { bt = { id: bid, source: 'eb', account: mAcc.name, filename: 'Enable Banking · ' + (acc.name || mAcc.name) + (acc.iban ? ' (…' + acc.iban.slice(-4) + ')' : ''), month: null, importedAt: new Date().toISOString(), rows: [] }; batches.push(bt); }
    let order = bt.rows.reduce((m, r) => Math.max(m, r.order || 0), 0);
    for (const r of fresh) { r.order = ++order; bt.rows.push(r); }
    const ds = bt.rows.map(r => r.date).sort(); bt.from = ds[0]; bt.to = ds.at(-1); bt.count = bt.rows.length; bt.account = mAcc.name; bt.syncedAt = new Date().toISOString();
    await ctx.writeJson(batchFile(uid, bt.id), ctx.checkBatch(bt, bt.id));
    return { added: fresh.length, ids: fresh.map(r => r.id), batch: bt, changed: true, twins: rec.twins };
  }

  // uma sincronização de cada vez por utilizador: as seguintes esperam pela que está a correr
  // Passa para as definições gravadas agora só o que a sincronização mudou (old → st). Enquanto o banco respondia, a página
  // ou outra ligação podem ter gravado, e pôr as antigas por cima apagava isso (por exemplo, uma conta acabada de criar).
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function mergeSettings(now, old, st, twins) {
    for (const [from, to] of twins) Notas.move(now, from, to);
    for (const k of ['overrides', 'splits', 'tags']) {
      const a = old[k] || {}, b = st[k] || {};
      for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[id], b[id])) { now[k] = now[k] || {}; if (b[id] === undefined) delete now[k][id]; else now[k][id] = b[id]; }
    }
    const gone = new Set((old.accounts || []).map(a => a.id)); for (const a of st.accounts || []) gone.delete(a.id);
    if (gone.size) now.accounts = (now.accounts || []).filter(a => !gone.has(a.id));
    return now;
  }
  function sync(u, opts = {}) {
    const prev = RUNNING.get(u.id) || Promise.resolve(), run = prev.catch(() => {}).then(() => sync0(u, opts));
    const tail = run.catch(() => {}); RUNNING.set(u.id, tail); tail.then(() => { if (RUNNING.get(u.id) === tail) RUNNING.delete(u.id); });
    return run;
  }
  async function sync0(u, opts) {
    {
      const c = await load(u.id), cr = await creds(c); if (!cr) throw new BankError('Configura primeiro a aplicação do Enable Banking', 400);
      const state = await ctx.loadState(u), st = state.settings; if (!st) throw new BankError('Abre o Mealheiro uma vez antes de sincronizar', 400);
      const old = structuredClone(st), batches = state.batches, res = { added: 0, accounts: [], errors: [] }, newIds = new Set(), twins = []; let dirty = false;
      for (const l of (c.links || [])) {
        if (opts.link && l.id !== opts.link) continue;
        // a sessão pertence à aplicação com que foi feita: depois de mudar de aplicação é preciso voltar a ligar
        if (l.appId && l.appId !== cr.appId) { l.error = 'Esta ligação foi feita com outra aplicação do Enable Banking: volta a ligar o banco («Renovar o acesso»).'; res.errors.push(`${l.aspsp.name}: ligação feita com outra aplicação`); continue; }
        const left = l.validUntil ? Date.parse(l.validUntil) - Date.now() : 1;
        if (l.status === 'expired' || left < 0) { l.status = 'expired'; res.errors.push(`${l.aspsp.name}: o acesso expirou, volta a ligar o banco`); continue; }
        for (const a of (l.accounts || [])) {
          if (a.on === false || !a.accId) continue;
          const label = l.aspsp.name + (a.name ? ' · ' + a.name : '');
          try {
            const r = await syncAccount(u.id, cr, st, batches, a);
            a.lastSync = new Date().toISOString(); a.lastNew = r.added; a.error = null; l.error = null; l.status = 'ok';
            if (r.changed) dirty = true; twins.push(...r.twins);
            res.added += r.added; res.accounts.push({ conta: label, novos: r.added }); for (const id of (r.ids || [])) newIds.add(id);
          } catch (e) {
            a.error = e.message; res.errors.push(label + ': ' + e.message);
            if (expiredErr(e)) { l.status = 'expired'; l.error = e.message; break; }
            if (/RATE_LIMIT/i.test(e.code + ' ' + e.message) || e.status === 429) { l.error = 'O banco limita os pedidos (normalmente 4 por dia sem ti presente). Tenta mais tarde.'; break; }
          }
        }
      }
      if (newIds.size || dirty) {
        // classifica os novos com as regras, como numa importação de ficheiro
        const rules = R.compileAll(st); st.overrides = st.overrides || {};
        for (const t of R.movements(st, batches)) if (newIds.has(t.id) && !st.overrides[t.id]) { const r = R.byRules(rules, t); st.overrides[t.id] = { category: r.category, sub: r.sub, kind: r.kind, auto: true }; if (t.ruleTags && Object.keys(t.ruleTags).length) Tags.setRule(Tags.ensure(st), t.id, t.ruleTags); }
        await locked(u.id, async () => { await ctx.writeJson(settingsFile(u.id), mergeSettings((await ctx.readJson(settingsFile(u.id), null)) || st, old, st, twins)); ctx.touched(u.id); });
      }
      // guarda só o estado da sincronização, por cima do que estiver gravado agora (ligações novas ou apagadas entretanto ficam)
      await locked(u.id, async () => {
        const fresh = await load(u.id);
        for (const l of (c.links || [])) {
          const fl = (fresh.links || []).find(x => x.id === l.id); if (!fl) continue;
          fl.status = l.status; fl.error = l.error || null;
          for (const a of (l.accounts || [])) { const fa = (fl.accounts || []).find(x => x.uid === a.uid); if (fa) for (const k of ['lastSync', 'lastNew', 'error', 'syncedTo']) fa[k] = a[k] ?? null; }
        }
        if (opts.auto) fresh.lastAuto = new Date().toISOString();
        if (opts.notice) fresh.notice = { ok: !res.errors.length, text: `${res.added} movimento${res.added === 1 ? '' : 's'} novo${res.added === 1 ? '' : 's'}${res.errors.length ? '. ' + res.errors.join('; ') : '.'}`, at: new Date().toISOString() };
        await save(u.id, fresh);
      });
      return res;
    }
  }

  // aviso de consentimento a acabar ou expirado (para mostrar no Resumo)
  async function warnings(u) {
    const c = await load(u.id);
    return (c.links || []).map(l => pubLink(l)).filter(l => l.warn).map(l => ({ aspsp: l.aspsp.name, daysLeft: l.daysLeft, status: l.status }));
  }

  // ---------- sincronização diária ----------
  const localDay = (t) => new Date(t).toLocaleDateString('sv');
  async function tick(users) {
    const now = Date.now(); if (new Date(now).getHours() < env.syncHour) return;
    for (const u of users()) {
      try {
        const c = await load(u.id); if (!(c.links || []).length || !(await creds(c))) continue;
        if (c.lastAuto && localDay(c.lastAuto) === localDay(now)) continue;
        const r = await sync(u, { auto: true });
        if (r.added || r.errors.length) console.log(`[bancos] ${u.username}: ${r.added} movimentos novos${r.errors.length ? '; ' + r.errors.join('; ') : ''}`);
      } catch (e) { if (e.status !== 409) console.error('[bancos]', u.username, e.message); }
    }
  }
  let timer = null;
  function start(users) {
    if (timer) return;
    setTimeout(() => tick(users).catch(e => console.error('[bancos]', e)), 60e3).unref();
    timer = setInterval(() => tick(users).catch(e => console.error('[bancos]', e)), 30 * 60e3); timer.unref();
  }

  return { status, setConfig, setServer, aspsps, connect, callback, setAccount, unlink, sync, warnings, tick, start };
}

module.exports = { create, makeJwt, toRow, knownName, matchAccount, BankError };
