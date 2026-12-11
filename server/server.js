'use strict';
// Mealheiro: servidor HTTP sem dependências externas.
// Serve a interface web, trata do login e guarda os dados de cada utilizador em ficheiros JSON em DATA_DIR.

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const AI = require('./ai.js');
const Market = require('./market.js');

const ROOT = path.resolve(__dirname, '..');
// versão da app (fonte única: package.json; antes da 1.0 é 0.MENOR.CORREÇÃO)
const VERSION = (() => { try { return require('../package.json').version || '0.0.0'; } catch (_) { return '0.0.0'; } })();
// commit de onde a imagem Docker foi feita (vem do GitHub Actions): muda em cada imagem publicada
const BUILD = String(process.env.BUILD_SHA || '').replace(/[^0-9a-f]/gi, '').slice(0, 7);
const CFG = {
  port: +(process.env.PORT || 8080),
  host: process.env.HOST || '0.0.0.0',
  dataDir: path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data')),
  publicDir: path.join(ROOT, 'public'),
  vendorDirs: {
    pdfjs: process.env.PDFJS_DIR || path.join(ROOT, 'node_modules', 'pdfjs-dist', 'build'),
    xlsx: process.env.XLSX_DIR || path.join(ROOT, 'node_modules', 'xlsx', 'dist'),
  },
  cookieSecure: /^(1|true|yes)$/i.test(process.env.COOKIE_SECURE || ''),
  sessionDays: +(process.env.SESSION_DAYS || 30),
  trustProxy: /^(1|true|yes)$/i.test(process.env.TRUST_PROXY || ''),
  maxBody: +(process.env.MAX_UPLOAD_MB || 25) * 1024 * 1024,
  avKey: process.env.ALPHA_VANTAGE_KEY || '',
  // cotações do Yahoo Finance: YAHOO=off desliga; YAHOO_TTL_HOURS é de quanto em quanto tempo se pergunta de novo
  yahoo: !/^(0|off|false|no)$/i.test(process.env.YAHOO || ''),
  yahooBase: process.env.YAHOO_BASE || '',
  yahooTtl: +(process.env.YAHOO_TTL_HOURS || 6),
  adminUser: process.env.ADMIN_USERNAME || '',
  adminPass: process.env.ADMIN_PASSWORD || '',
};
const COOKIE = 'mealheiro_sid';

// ---------- armazenamento ----------
async function readJson(file, dflt) {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return dflt; throw e; }
}
async function writeJson(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(data), { mode: 0o600 });
  await fsp.rename(tmp, file);
}
const usersFile = () => path.join(CFG.dataDir, 'users.json');
const sessionsFile = () => path.join(CFG.dataDir, 'sessions.json');
const userDir = (uid) => path.join(CFG.dataDir, 'users', uid);
const aiFile = (uid) => path.join(userDir(uid), 'ai.json');
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

let USERS = [];          // [{id, username, salt, hash, admin, createdAt}]
let SESSIONS = {};       // sha256(token) -> {uid, exp}
let saveSessTimer = null;
const saveSessions = () => { clearTimeout(saveSessTimer); saveSessTimer = setTimeout(() => writeJson(sessionsFile(), SESSIONS).catch(e => console.error('sessions', e)), 200); };
const saveUsers = () => writeJson(usersFile(), USERS);

// ---------- palavras-passe ----------
const scrypt = (pw, salt) => new Promise((res, rej) => crypto.scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => e ? rej(e) : res(k)));
async function hashPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: (await scrypt(pw, salt)).toString('hex') }; }
async function checkPw(u, pw) { const k = await scrypt(String(pw || ''), u.salt); return crypto.timingSafeEqual(k, Buffer.from(u.hash, 'hex')); }
function validUsername(u) { return typeof u === 'string' && /^[\p{L}\p{N}._@-]{2,40}$/u.test(u); }
function validPassword(p) { return typeof p === 'string' && p.length >= 8 && p.length <= 200; }
async function createUser(username, password, admin) {
  if (!validUsername(username)) throw httpErr(400, 'Nome de utilizador inválido (2 a 40 letras, números, . _ @ -)');
  if (!validPassword(password)) throw httpErr(400, 'A palavra-passe tem de ter pelo menos 8 caracteres');
  if (USERS.some(u => u.username.toLowerCase() === username.toLowerCase())) throw httpErr(409, 'Esse utilizador já existe');
  const u = { id: crypto.randomUUID(), username, ...(await hashPw(password)), admin: !!admin, createdAt: new Date().toISOString() };
  USERS.push(u); await saveUsers();
  await fsp.mkdir(path.join(userDir(u.id), 'batches'), { recursive: true });
  return u;
}
const pubUser = (u) => ({ id: u.id, username: u.username, admin: !!u.admin, createdAt: u.createdAt });

// ---------- sessões ----------
const tokHash = (t) => crypto.createHash('sha256').update(t).digest('hex');
function newSession(res, uid) {
  const tok = crypto.randomBytes(32).toString('base64url');
  SESSIONS[tokHash(tok)] = { uid, exp: Date.now() + CFG.sessionDays * 864e5 };
  saveSessions();
  res.setHeader('Set-Cookie', `${COOKIE}=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${CFG.sessionDays * 86400}${CFG.cookieSecure ? '; Secure' : ''}`);
}
function parseCookies(req) {
  const o = {}; for (const p of (req.headers.cookie || '').split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } return o;
}
function currentUser(req) {
  const tok = parseCookies(req)[COOKIE]; if (!tok) return null;
  const h = tokHash(tok), s = SESSIONS[h]; if (!s) return null;
  if (s.exp < Date.now()) { delete SESSIONS[h]; saveSessions(); return null; }
  const u = USERS.find(x => x.id === s.uid); if (!u) { delete SESSIONS[h]; saveSessions(); return null; }
  req.sessHash = h; return u;
}
function endSession(req, res) {
  if (req.sessHash) { delete SESSIONS[req.sessHash]; saveSessions(); }
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${CFG.cookieSecure ? '; Secure' : ''}`);
}

// limite simples de tentativas de login por IP
const FAILS = new Map();
// Atrás de um proxy usa a última entrada de X-Forwarded-For: é a que o proxy acrescentou e o cliente não
// controla. A primeira pode vir inventada pelo cliente (o Cloudflare e o Nginx juntam-lhe o IP real no fim).
const clientIp = (req) => (CFG.trustProxy && (req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean).pop()) || req.socket.remoteAddress || '?';
function tooMany(ip) { const f = FAILS.get(ip); return f && f.n >= 10 && Date.now() - f.t < 15 * 60e3; }
function addFail(ip) { const f = FAILS.get(ip); if (!f || Date.now() - f.t > 15 * 60e3) FAILS.set(ip, { n: 1, t: Date.now() }); else f.n++; }

// ---------- HTTP ----------
function httpErr(status, msg) { const e = new Error(msg); e.status = status; return e; }
function send(res, status, body, headers = {}) {
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, { 'Content-Type': isJson ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(isJson ? JSON.stringify(body) : body);
}
function readBody(req, limit = CFG.maxBody) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(httpErr(413, 'Pedido demasiado grande')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (!size) return resolve({}); try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(httpErr(400, 'JSON inválido')); } });
    req.on('error', reject);
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.map': 'application/json' };
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
};
async function serveFile(res, file, extraHeaders = {}) {
  try {
    const st = await fsp.stat(file); if (!st.isFile()) throw httpErr(404, 'not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache', ...SEC_HEADERS, ...extraHeaders });
    fs.createReadStream(file).pipe(res);
  } catch (e) { send(res, 404, 'Não encontrado'); }
}
function safeJoin(base, rel) { const p = path.resolve(base, '.' + path.posix.normalize('/' + rel)); return p.startsWith(base + path.sep) || p === base ? p : null; }

// ---------- dados por utilizador ----------
async function loadState(u) {
  const dir = userDir(u.id);
  const settings = await readJson(path.join(dir, 'settings.json'), null);
  const batches = [];
  let names = []; try { names = await fsp.readdir(path.join(dir, 'batches')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  for (const n of names) if (n.endsWith('.json')) { const b = await readJson(path.join(dir, 'batches', n), null); if (b) batches.push(b); }
  return { settings, batches };
}
async function wipeUser(uid) {
  // a configuração da IA não é um dado financeiro: fica, como a ligação a um serviço
  const ai = await readJson(aiFile(uid), null);
  await fsp.rm(userDir(uid), { recursive: true, force: true }); await fsp.mkdir(path.join(userDir(uid), 'batches'), { recursive: true });
  if (ai) await writeJson(aiFile(uid), ai);
}
function checkBatch(b, id) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw httpErr(400, 'Importação inválida');
  if (!ID_RE.test(id) || !id.startsWith('b_')) throw httpErr(400, 'Identificador inválido');
  if (!Array.isArray(b.rows)) throw httpErr(400, 'Importação sem movimentos');
  b.id = id; return b;
}

// ---------- cotações (Alpha Vantage) ----------
async function avCall(key, params) {
  const url = 'https://www.alphavantage.co/query?' + new URLSearchParams({ ...params, apikey: key });
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function quotes(u, body) {
  const st = await readJson(path.join(userDir(u.id), 'settings.json'), {}) || {};
  const key = (st.avKey || '').trim() || CFG.avKey;
  if (!key) throw httpErr(400, 'Falta a chave da Alpha Vantage (Investimentos › Cotações)');
  const syms = [...new Set((body.symbols || []).map(s => String(s).trim().toUpperCase()).filter(s => /^[A-Z0-9.\-:^]{1,20}$/.test(s)))].slice(0, 50);
  // pares ORIGEM/DESTINO: cripto (BTC/EUR), metais (XAU/EUR = onça de ouro) e câmbios (USD/EUR).
  // Sem destino, como nas versões anteriores, o destino é o euro.
  const pairs = [...new Set((body.pairs || []).map(s => String(s).trim().toUpperCase()).map(s => s.includes('/') ? s : s + '/EUR')
    .filter(s => /^[A-Z0-9]{2,10}\/[A-Z]{3}$/.test(s)))].slice(0, 25);
  const out = { quotes: {}, rates: {}, errors: {}, eurusd: null };
  if (body.fx) {
    try { const j = await avCall(key, { function: 'CURRENCY_EXCHANGE_RATE', from_currency: 'EUR', to_currency: 'USD' }); const v = parseFloat(j && j['Realtime Currency Exchange Rate'] && j['Realtime Currency Exchange Rate']['5. Exchange Rate']); if (v > 0) out.eurusd = v; } catch (e) { out.errors.EURUSD = e.message; }
  }
  for (const s of pairs) {
    try {
      const [from, to] = s.split('/');
      const j = await avCall(key, { function: 'CURRENCY_EXCHANGE_RATE', from_currency: from, to_currency: to });
      const q = j && j['Realtime Currency Exchange Rate'], v = q && parseFloat(q['5. Exchange Rate']);
      if (v > 0) out.rates[s] = { price: v, date: String(q['6. Last Refreshed'] || '').slice(0, 10) };
      else { out.errors[s] = String((j && (j.Information || j.Note || j['Error Message'])) || 'sem dados').slice(0, 160); if (j && (j.Information || j.Note)) break; }
    } catch (e) { out.errors[s] = e.message; }
  }
  for (const s of syms) {
    try {
      const j = await avCall(key, { function: 'GLOBAL_QUOTE', symbol: s });
      const q = j && j['Global Quote'], v = q && parseFloat(q['05. price']);
      if (v > 0) out.quotes[s] = { price: v, date: q['07. latest trading day'] };
      else { out.errors[s] = String((j && (j.Information || j.Note || j['Error Message'])) || 'sem dados').slice(0, 160); if (j && (j.Information || j.Note)) break; }
    } catch (e) { out.errors[s] = e.message; }
  }
  return out;
}

let MARKET = null;
const market = () => MARKET || (MARKET = Market.create({ dataDir: CFG.dataDir, base: CFG.yahooBase, ttlHours: CFG.yahooTtl }));

// ---------- rotas ----------
async function handleApi(req, res, url) {
  const p = url.pathname.replace(/^\/api\//, ''), m = req.method;
  if (m !== 'GET' && m !== 'HEAD') {
    // proteção CSRF: só aceitamos pedidos JSON feitos pela própria app
    if (req.headers['x-requested-with'] !== 'mealheiro') throw httpErr(403, 'Pedido recusado');
  }
  if (p === 'auth/status' && m === 'GET') { const u = currentUser(req); return send(res, 200, { needsSetup: USERS.length === 0, loggedIn: !!u, version: VERSION, build: BUILD }); }
  if (p === 'version' && m === 'GET') return send(res, 200, { version: VERSION, build: BUILD });
  if (p === 'auth/setup' && m === 'POST') {
    if (USERS.length) throw httpErr(409, 'Já existe uma conta de administrador');
    const b = await readBody(req); const u = await createUser(String(b.username || '').trim(), b.password, true);
    newSession(res, u.id); return send(res, 200, { user: pubUser(u) });
  }
  if (p === 'auth/login' && m === 'POST') {
    const ip = clientIp(req); if (tooMany(ip)) throw httpErr(429, 'Demasiadas tentativas. Tenta de novo daqui a 15 minutos.');
    const b = await readBody(req), name = String(b.username || '').trim().toLowerCase();
    const u = USERS.find(x => x.username.toLowerCase() === name);
    const ok = u ? await checkPw(u, b.password) : (await scrypt('x', 'dummy-salt-to-equalise-timing'), false);
    if (!ok) { addFail(ip); throw httpErr(401, 'Utilizador ou palavra-passe errados'); }
    FAILS.delete(ip); newSession(res, u.id); return send(res, 200, { user: pubUser(u) });
  }
  const u = currentUser(req);
  if (!u) throw httpErr(401, 'Sessão terminada');
  if (p === 'auth/logout' && m === 'POST') { endSession(req, res); return send(res, 200, { ok: true }); }
  if (p === 'auth/me' && m === 'GET') return send(res, 200, { user: pubUser(u) });
  if (p === 'auth/password' && m === 'POST') {
    const b = await readBody(req);
    if (!(await checkPw(u, b.current))) throw httpErr(400, 'A palavra-passe atual está errada');
    if (!validPassword(b.password)) throw httpErr(400, 'A nova palavra-passe tem de ter pelo menos 8 caracteres');
    Object.assign(u, await hashPw(b.password)); await saveUsers();
    for (const [h, s] of Object.entries(SESSIONS)) if (s.uid === u.id && h !== req.sessHash) delete SESSIONS[h];
    saveSessions(); return send(res, 200, { ok: true });
  }
  if (p === 'state' && m === 'GET') return send(res, 200, { user: pubUser(u), version: VERSION, build: BUILD, ...(await loadState(u)) });
  if (p === 'settings' && m === 'PUT') {
    const b = await readBody(req); if (!b || typeof b !== 'object' || Array.isArray(b)) throw httpErr(400, 'Definições inválidas');
    await writeJson(path.join(userDir(u.id), 'settings.json'), b); return send(res, 200, { ok: true });
  }
  let mm = p.match(/^batches\/([^/]+)$/);
  if (mm) {
    const id = decodeURIComponent(mm[1]); if (!ID_RE.test(id)) throw httpErr(400, 'Identificador inválido');
    const file = path.join(userDir(u.id), 'batches', id + '.json');
    if (m === 'PUT') { await writeJson(file, checkBatch(await readBody(req), id)); return send(res, 200, { ok: true }); }
    if (m === 'DELETE') { await fsp.rm(file, { force: true }); return send(res, 200, { ok: true }); }
  }
  // Cópia de todos os dados do utilizador. O formato { app, version, settings, batches } é o mesmo da
  // app "Finanças pessoais" (artefacto do Claude), por isso as cópias passam de uma para a outra.
  if (p === 'export' && m === 'GET') {
    const st = await loadState(u); if (st.settings) delete st.settings.avKey;
    return send(res, 200, { app: 'mealheiro', version: 1, exportedAt: new Date().toISOString(), ...st }, { 'Content-Disposition': 'attachment; filename="mealheiro.json"' });
  }
  if (p === 'restore' && m === 'POST') {
    const b = await readBody(req, CFG.maxBody * 4);
    if (!b || typeof b !== 'object' || !Array.isArray(b.batches)) throw httpErr(400, 'Cópia inválida');
    if (b.settings != null && (typeof b.settings !== 'object' || Array.isArray(b.settings))) throw httpErr(400, 'Cópia inválida');
    const seen = new Set(), batches = [];
    for (const x of b.batches) { const bt = checkBatch(x, String(x && x.id || '')); if (!seen.has(bt.id)) { seen.add(bt.id); batches.push(bt); } }
    const settings = { ...(b.settings || {}) }; delete settings.id;
    const old = await readJson(path.join(userDir(u.id), 'settings.json'), {}) || {};
    await wipeUser(u.id);
    if (b.settings) await writeJson(path.join(userDir(u.id), 'settings.json'), { ...settings, avKey: old.avKey || settings.avKey || '' });
    for (const x of batches) await writeJson(path.join(userDir(u.id), 'batches', x.id + '.json'), x);
    return send(res, 200, { ok: true, batches: batches.length });
  }
  if (p === 'data' && m === 'DELETE') { await wipeUser(u.id); return send(res, 200, { ok: true }); }
  if (p === 'quotes' && m === 'POST') return send(res, 200, await quotes(u, await readBody(req)));
  // histórico diário de cotações (Yahoo Finance, com cache no servidor)
  if (p === 'market/history' && m === 'POST') {
    if (!CFG.yahoo) throw httpErr(503, 'As cotações do Yahoo estão desligadas neste servidor (YAHOO=off)');
    return send(res, 200, await market().load(await readBody(req, 256 * 1024)));
  }
  // diagnóstico das cotações (só administradores: o registo mostra os símbolos de todos os utilizadores)
  if (p === 'market/log' && m === 'GET') { if (!u.admin) throw httpErr(403, 'Só um administrador vê o registo'); return send(res, 200, { enabled: CFG.yahoo, ...market().status() }); }
  if (p === 'market/test' && m === 'POST') { if (!u.admin) throw httpErr(403, 'Só um administrador pode testar'); return send(res, 200, await market().diagnose()); }
  // inteligência artificial (a chave nunca volta para o browser)
  if (p === 'ai' && m === 'GET') {
    const c = await readJson(aiFile(u.id), {}) || {}, env = AI.envConfig();
    return send(res, 200, { provider: c.provider || '', baseUrl: c.baseUrl || '', model: c.model || '', hasKey: !!c.apiKey,
      auto: c.auto !== false, anonymize: c.anonymize !== false,
      server: env ? { provider: env.provider, model: env.model } : null, defaults: AI.DEFAULTS });
  }
  if (p === 'ai' && m === 'PUT') {
    const b = await readBody(req, 64 * 1024), c = await readJson(aiFile(u.id), {}) || {};
    const provider = ['', 'off', ...AI.PROVIDERS].includes(b.provider) ? b.provider : '';
    const out = { provider, baseUrl: b.baseUrl ? AI.cleanUrl(b.baseUrl) : '', model: String(b.model || '').trim().slice(0, 120),
      apiKey: b.apiKey === undefined ? (c.apiKey || '') : String(b.apiKey || '').trim().slice(0, 400), auto: b.auto !== false, anonymize: b.anonymize !== false };
    await writeJson(aiFile(u.id), out); return send(res, 200, { ok: true, hasKey: !!out.apiKey });
  }
  if ((p === 'ai/test' || p === 'ai/format' || p === 'ai/organize') && m === 'POST') {
    const b = await readBody(req, 1024 * 1024), cfg = AI.effective(await readJson(aiFile(u.id), {}));
    if (p === 'ai/test') {
      const t0 = Date.now(), txt = await AI.chat(cfg, 'Responde só com a palavra OK.', 'Teste de ligação.', 20);
      return send(res, 200, { ok: true, reply: String(txt).trim().slice(0, 80), ms: Date.now() - t0, provider: cfg.provider, model: cfg.model });
    }
    if (p === 'ai/organize') return send(res, 200, await AI.organize(cfg, b));
    return send(res, 200, { format: await AI.suggestFormat(cfg, b) });
  }
  // administração de utilizadores
  if (p === 'users' || p.startsWith('users/')) {
    if (!u.admin) throw httpErr(403, 'Só um administrador pode gerir utilizadores');
    if (p === 'users' && m === 'GET') return send(res, 200, { users: USERS.map(pubUser) });
    if (p === 'users' && m === 'POST') { const b = await readBody(req); const n = await createUser(String(b.username || '').trim(), b.password, !!b.admin); return send(res, 200, { user: pubUser(n) }); }
    mm = p.match(/^users\/([^/]+)$/);
    if (mm && m === 'DELETE') {
      const id = decodeURIComponent(mm[1]); if (id === u.id) throw httpErr(400, 'Não podes apagar a tua própria conta');
      const i = USERS.findIndex(x => x.id === id); if (i < 0) throw httpErr(404, 'Utilizador não encontrado');
      USERS.splice(i, 1); await saveUsers();
      for (const [h, s] of Object.entries(SESSIONS)) if (s.uid === id) delete SESSIONS[h];
      saveSessions(); if (ID_RE.test(id)) await fsp.rm(userDir(id), { recursive: true, force: true });
      return send(res, 200, { ok: true });
    }
  }
  throw httpErr(404, 'Rota desconhecida');
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const pth = decodeURIComponent(url.pathname);
  try {
    if (pth === '/healthz') return send(res, 200, 'ok');
    if (pth.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Método não permitido');
    if (pth === '/' || pth === '/index.html') {
      if (!currentUser(req)) { res.writeHead(302, { Location: 'login', 'Cache-Control': 'no-store' }); return res.end(); }
      return serveFile(res, path.join(CFG.publicDir, 'index.html'), { 'Cache-Control': 'no-store' });
    }
    if (pth === '/login' || pth === '/login.html') return serveFile(res, path.join(CFG.publicDir, 'login.html'));
    const vm = pth.match(/^\/vendor\/(pdfjs|xlsx)\/(.+)$/);
    if (vm) { const f = safeJoin(CFG.vendorDirs[vm[1]], vm[2]); return f ? serveFile(res, f, { 'Cache-Control': 'public, max-age=86400' }) : send(res, 404, 'Não encontrado'); }
    const f = safeJoin(CFG.publicDir, pth);
    if (!f) return send(res, 404, 'Não encontrado');
    return serveFile(res, f);
  } catch (e) {
    const st = e.status || 500; if (st >= 500) console.error(e);
    if (!res.headersSent) send(res, st, { error: st >= 500 ? 'Erro interno do servidor' : e.message });
  }
}

// Se o processo arranca como root (no contentor), passa a pasta de dados para PUID:PGID e larga os
// privilégios. Assim funciona mesmo quando o Docker cria a pasta montada como root.
async function dropPrivileges() {
  if (typeof process.getuid !== 'function' || process.getuid() !== 0 || !process.env.PUID) return;
  const uid = +process.env.PUID, gid = +(process.env.PGID || process.env.PUID);
  if (!Number.isInteger(uid) || !Number.isInteger(gid) || uid < 0 || gid < 0) throw new Error('PUID/PGID inválidos');
  if (uid === 0) return;
  await fsp.mkdir(CFG.dataDir, { recursive: true });
  const fix = async p => {
    const st = await fsp.lstat(p);
    if (st.uid !== uid || st.gid !== gid) await fsp.lchown(p, uid, gid);
    if (st.isDirectory()) for (const n of await fsp.readdir(p)) await fix(path.join(p, n));
  };
  await fix(CFG.dataDir);
  process.setgroups([gid]);
  process.setgid(gid);
  process.setuid(uid);
}

async function init() {
  await dropPrivileges();
  await fsp.mkdir(path.join(CFG.dataDir, 'users'), { recursive: true });
  USERS = await readJson(usersFile(), []);
  SESSIONS = await readJson(sessionsFile(), {});
  for (const [h, s] of Object.entries(SESSIONS)) if (s.exp < Date.now()) delete SESSIONS[h];
  if (!USERS.length && CFG.adminUser && CFG.adminPass) {
    await createUser(CFG.adminUser, CFG.adminPass, true);
    console.log(`Conta de administrador "${CFG.adminUser}" criada a partir de ADMIN_USERNAME/ADMIN_PASSWORD.`);
  }
}

if (require.main === module) {
  init().then(() => {
    const srv = http.createServer(handle);
    srv.listen(CFG.port, CFG.host, () => {
      console.log(`Mealheiro a correr em http://${CFG.host}:${CFG.port} (dados em ${CFG.dataDir})`);
      if (!USERS.length) console.log('Ainda não há utilizadores: abre a página para criar a conta de administrador.');
    });
    const stop = () => { srv.close(); writeJson(sessionsFile(), SESSIONS).finally(() => process.exit(0)); };
    process.on('SIGTERM', stop); process.on('SIGINT', stop);
  }).catch(e => {
    if (e.code === 'EACCES' || e.code === 'EPERM') {
      const uid = process.getuid ? process.getuid() : '?', gid = process.getgid ? process.getgid() : '?';
      console.error(`Falha ao arrancar: sem permissão para escrever em ${e.path || CFG.dataDir}.\n` +
        `O servidor corre como ${uid}:${gid}, mas a pasta de dados pertence a outro utilizador.\n` +
        `Tira o --user / user: da configuração e usa PUID e PGID (a imagem corrige o dono sozinha),\n` +
        `ou corrige à mão no anfitrião: chown -R ${uid}:${gid} <pasta montada em ${CFG.dataDir}>`);
    } else console.error('Falha ao arrancar:', e);
    process.exit(1);
  });
}

module.exports = { handle, init, CFG, clientIp };
