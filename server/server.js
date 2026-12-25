'use strict';
// Mealheiro: servidor HTTP sem dependências externas.
// Serve a interface web, trata do login e guarda os dados de cada utilizador em ficheiros JSON em DATA_DIR.

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const Market = require('./market.js');
const MCP = require('./mcp.js');
const Banks = require('./banks.js');
const Widget = require('./widget.js');
const I18n = require('./i18n.js');
const Alerts = require('./alerts.js');
const Envio = require('./envio.js');
const Mensal = require('./mensal.js');
const Sec = require('./sec.js');
const Nov = require('./novidades.js');
const Calls = require('./calls.js');
const Fundos = require('../public/fundos.js');
const Calendar = require('./calendar.js');
const Docs = require('./docs.js');
const Anexos = require('./anexos.js');
const Notas = require('../public/notas.js');
const Invest = require('../public/invest.js');
const Cal = require('../public/calendario.js');
const R = require('./rules.js');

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
    klinecharts: process.env.KLINECHARTS_DIR || path.join(ROOT, 'node_modules', 'klinecharts', 'dist', 'umd'),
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
  // contas das empresas (SEC): SEC=off desliga; SEC_CONTACT é o email que a SEC pede (também se escreve na página)
  sec: !/^(0|off|false|no)$/i.test(process.env.SEC || ''),
  secContact: String(process.env.SEC_CONTACT || '').trim(),
  secBase: process.env.SEC_BASE || '',
  avBase: process.env.ALPHA_VANTAGE_BASE || '',
  adminUser: process.env.ADMIN_USERNAME || '',
  adminPass: process.env.ADMIN_PASSWORD || '',
  // servidor MCP em /mcp (assistentes de IA): MCP=off desliga
  mcp: !/^(0|off|false|no)$/i.test(process.env.MCP || ''),
  // ligação direta aos bancos (Enable Banking): BANKS=off desliga
  banks: !/^(0|off|false|no)$/i.test(process.env.BANKS || ''),
  // endereço público da app (ex.: https://mealheiro.exemplo.pt), para o regresso do banco; sem ele usa o do pedido
  publicUrl: String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, ''),
};
// aplicação do Enable Banking partilhada por todos os utilizadores (opcional: cada um pode pôr a sua)
function ebKey() {
  if (process.env.ENABLE_BANKING_KEY) return process.env.ENABLE_BANKING_KEY.replace(/\\n/g, '\n');
  if (process.env.ENABLE_BANKING_KEY_FILE) { try { return fs.readFileSync(process.env.ENABLE_BANKING_KEY_FILE, 'utf8'); } catch (e) { console.error('ENABLE_BANKING_KEY_FILE:', e.message); } }
  return '';
}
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
const banksFile = (uid) => path.join(userDir(uid), 'banks.json');
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

// Versão dos dados de cada utilizador: sobe com qualquer alteração (outra página, MCP, bancos). A página guarda
// as definições inteiras de cada vez, por isso, se tiver dados antigos, tem de recarregar antes de guardar:
// recebe 409 e volta a ler tudo. Quando a gravação é aceite, recebe a versão nova e continua a partir dela.
const BOOT_REV = Date.now();   // ao reiniciar não se sabe o que mudou antes: as páginas já abertas recarregam
let REV = BOOT_REV;
const DATA_REV = new Map();    // uid -> versão da última alteração
const dataRev = (uid) => DATA_REV.get(uid) || BOOT_REV;
const touched = (uid) => { DATA_REV.set(uid, ++REV); const u = USERS.find(x => x.id === uid); if (u) alerts().poke(u); return REV; };
function checkRev(req, u) {
  const h = req.headers['x-mealheiro-rev']; if (!h) return;
  if (dataRev(u.id) > +h) throw httpErr(409, 'Os dados foram alterados fora desta página. A recarregar…');
}
// Gravações da página, uma de cada vez por utilizador: confirma a versão, grava e devolve a versão nova.
const WRITING = new Map();     // uid -> promessa da última gravação
function pageWrite(req, u, fn) {
  const run = async () => {
    checkRev(req, u);
    const before = dataRev(u.id), out = await fn(), other = dataRev(u.id) !== before, rev = touched(u.id);
    // se o MCP ou os bancos gravaram entretanto, a página fica com a versão antiga e recarrega a seguir
    return { ok: true, ...(out || {}), rev: other ? before : rev };
  };
  const p = (WRITING.get(u.id) || Promise.resolve()).then(run, run), tail = p.catch(() => {});
  WRITING.set(u.id, tail); tail.then(() => { if (WRITING.get(u.id) === tail) WRITING.delete(u.id); });
  return p;
}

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
function newSession(res, uid, dev) {
  const tok = crypto.randomBytes(32).toString('base64url');
  SESSIONS[tokHash(tok)] = { uid, exp: Date.now() + CFG.sessionDays * 864e5, ...(dev ? { dev } : {}) };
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

// ---------- dispositivos (app de telemóvel) ----------
// Cada telemóvel tem a sua chave (guarda-se só o hash), que troca por uma sessão sempre que a app abre.
// Liga-se com um código de uso único, mostrado em QR a quem já tem sessão, ou com utilizador e palavra-passe.
const DEV_PREFIX = 'mld_', PAIR_MS = 5 * 60e3, MAX_DEVICES = 20;
const PAIRS = new Map();       // sha256(código) -> { uid, exp } (só em memória; um por utilizador)
const pubDevice = (d) => ({ id: d.id, name: d.name, platform: d.platform, createdAt: d.createdAt, lastUsedAt: d.lastUsedAt });
function newPair(u) {
  for (const [h, p] of PAIRS) if (p.uid === u.id || p.exp < Date.now()) PAIRS.delete(h);
  const code = crypto.randomBytes(16).toString('base64url'), exp = Date.now() + PAIR_MS;
  PAIRS.set(tokHash(code), { uid: u.id, exp }); return { code, expiresAt: new Date(exp).toISOString() };
}
function takePair(code) {
  const h = tokHash(String(code || '')), p = PAIRS.get(h); if (!p) return null;
  PAIRS.delete(h); return p.exp >= Date.now() ? USERS.find(x => x.id === p.uid) || null : null;
}
async function newDevice(u, b) {
  if ((u.devices || []).length >= MAX_DEVICES) throw httpErr(400, `Já tens ${MAX_DEVICES} dispositivos: desliga um antes de ligar outro`);
  const token = DEV_PREFIX + crypto.randomBytes(32).toString('base64url'), text = (x, n) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const d = { id: crypto.randomBytes(6).toString('hex'), name: text(b.name, 60) || 'Telemóvel', platform: text(b.platform, 20), hash: tokHash(token), createdAt: new Date().toISOString(), lastUsedAt: null };
  u.devices = [...(u.devices || []), d]; await saveUsers();
  alerts().push(u, 'dispositivo', { ref: d.id, name: d.name }).catch(e => console.error('[avisos]', u.username, e.message));
  return { token, device: pubDevice(d), user: pubUser(u) };
}
function deviceOf(req) {
  const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim(); if (!tok.startsWith(DEV_PREFIX)) return null;
  const h = tokHash(tok); for (const u of USERS) { const d = (u.devices || []).find(x => x.hash === h); if (d) return { u, d }; }
  return null;
}
const endDeviceSessions = (id) => { for (const [h, s] of Object.entries(SESSIONS)) if (s.dev === id) delete SESSIONS[h]; saveSessions(); };
async function dropDevice(u, id) {
  const n = (u.devices || []).length; u.devices = (u.devices || []).filter(d => d.id !== id);
  if (u.devices.length === n) return false;
  endDeviceSessions(id); await saveUsers(); return true;
}
// GET /app/entrar com a chave no cabeçalho: abre uma sessão nova e segue para a app
async function deviceEnter(req, res) {
  const ip = clientIp(req); if (tooMany(ip)) throw httpErr(429, 'Demasiadas tentativas. Tenta de novo daqui a 15 minutos.');
  const x = deviceOf(req); if (!x) { addFail(ip); throw httpErr(401, 'Este dispositivo já não está ligado'); }
  endDeviceSessions(x.d.id); newSession(res, x.u.id, x.d.id);
  x.d.lastUsedAt = new Date().toISOString(); await saveUsers();
  res.writeHead(302, { Location: '../', 'Cache-Control': 'no-store' }); res.end();
}

// GET /api/widget com a chave do dispositivo: números para os widgets e os avisos, sem abrir a app
async function deviceWidget(req, res) {
  const ip = clientIp(req); if (tooMany(ip)) throw httpErr(429, 'Demasiadas tentativas. Tenta de novo daqui a 15 minutos.');
  const x = deviceOf(req); if (!x) { addFail(ip); throw httpErr(401, 'Este dispositivo já não está ligado'); }
  if (!x.d.lastUsedAt || Date.now() - Date.parse(x.d.lastUsedAt) > 3600e3) { x.d.lastUsedAt = new Date().toISOString(); await saveUsers(); }
  const { settings, batches } = await loadState(x.u), syms = CFG.yahoo ? Widget.symbols(settings, batches) : []; let quotes = {};
  // as cotações vêm da cache do servidor; se o Yahoo demorar, o widget segue sem as variações do dia
  if (syms.length) { let t; quotes = await Promise.race([market().watch({ items: syms.map(symbol => ({ symbol })) }).then(r => r.items).catch(() => ({})), new Promise(r => { t = setTimeout(r, 8000, {}); })]); clearTimeout(t); }
  const avisos = CFG.banks ? await banks().warnings(x.u) : [];
  return send(res, 200, { ...Widget.summary({ settings, batches, quotes, avisos }), alvos: CFG.yahoo ? await alerts().forPhone(x.u, settings, 'alvo') : [], notificacoes: await alerts().forPhone(x.u, settings), utilizador: x.u.username, versao: VERSION });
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
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body), lang = body && body.batches ? 'pt' : res.lang;
  res.writeHead(status, { 'Content-Type': isJson ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(isJson ? I18n.json(lang, body) : body);
}
function readRaw(req, limit = CFG.maxBody) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(httpErr(413, 'Pedido demasiado grande')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readBody(req, limit) {
  const b = await readRaw(req, limit); if (!b.length) return {};
  try { return JSON.parse(b.toString('utf8')); } catch (e) { throw httpErr(400, 'JSON inválido'); }
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.map': 'application/json' };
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
// As páginas pedem os ficheiros com a impressão do conteúdo (app.js?v=…). Assim uma versão nova chega logo, mesmo
// quando o browser ou um proxy à frente (a Cloudflare, por exemplo) guarda os .js e .css durante horas.
const PRINTS = new Map();      // ficheiro -> { mtime, v }
async function print(file) {
  const mtime = (await fsp.stat(file)).mtimeMs, c = PRINTS.get(file); if (c && c.mtime === mtime) return c.v;
  const v = crypto.createHash('sha256').update(await fsp.readFile(file)).digest('hex').slice(0, 10); PRINTS.set(file, { mtime, v }); return v;
}
// Os ficheiros .js traduzidos (app.js?l=en) ficam em memória até o ficheiro mudar
const JS = new Map();          // língua + ficheiro -> { mtime, body }
async function serveJs(res, file, lang) {
  let mtime; try { mtime = (await fsp.stat(file)).mtimeMs; } catch (_) { return send(res, 404, 'Não encontrado'); }
  const k = lang + file; let c = JS.get(k); if (!c || c.mtime !== mtime) { c = { mtime, body: Buffer.from(I18n.js(lang, await fsp.readFile(file, 'utf8'))) }; JS.set(k, c); }
  res.writeHead(200, { 'Content-Type': MIME['.js'], 'Content-Length': c.body.length, 'Cache-Control': 'no-cache', ...SEC_HEADERS }); res.end(c.body);
}
async function serveHtml(res, name, lang) {
  let html = I18n.html(lang, await fsp.readFile(path.join(CFG.publicDir, name), 'utf8'));
  for (const f of new Set([...html.matchAll(/ (?:src|href)="([\w-]+\.(?:js|css))"/g)].map(m => m[1]))) html = html.replaceAll(`="${f}"`, `="${f}?v=${await print(path.join(CFG.publicDir, f))}${lang !== 'pt' && f.endsWith('.js') ? `-${I18n.print(lang)}&amp;l=${lang}` : ''}"`);
  res.writeHead(200, { 'Content-Type': MIME['.html'], 'Content-Length': Buffer.byteLength(html), 'Cache-Control': 'no-store', ...SEC_HEADERS }); res.end(html);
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
async function wipeUser(uid, keepFiles) {
  // as ligações aos bancos não são dados financeiros: ficam, como a ligação a um serviço
  const bk = await readJson(banksFile(uid), null), keepAlerts = await alerts().keep(uid), keepReport = await mensal().keep(uid);
  let names = []; try { names = await fsp.readdir(userDir(uid)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  for (const n of names) if (!keepFiles || n !== 'anexos') await fsp.rm(path.join(userDir(uid), n), { recursive: true, force: true });
  await fsp.mkdir(path.join(userDir(uid), 'batches'), { recursive: true });
  if (bk) { for (const l of (bk.links || [])) for (const a of (l.accounts || [])) { delete a.syncedTo; delete a.lastNew; } await writeJson(banksFile(uid), bk); }
  await keepAlerts(); await keepReport();
}
function checkBatch(b, id) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw httpErr(400, 'Importação inválida');
  if (!ID_RE.test(id) || !id.startsWith('b_')) throw httpErr(400, 'Identificador inválido');
  if (!Array.isArray(b.rows)) throw httpErr(400, 'Importação sem movimentos');
  b.id = id; return b;
}

// substitui todos os dados do utilizador pelos de uma cópia { settings, batches }. Os anexos que a cópia refere ficam (a página
// envia antes os que vêm no ficheiro); os outros apagam-se.
async function restoreUser(u, b) {
  if (!b || typeof b !== 'object' || !Array.isArray(b.batches)) throw httpErr(400, 'Cópia inválida');
  if (b.settings != null && (typeof b.settings !== 'object' || Array.isArray(b.settings))) throw httpErr(400, 'Cópia inválida');
  const seen = new Set(), batches = [];
  for (const x of b.batches) { const bt = checkBatch(x, String(x && x.id || '')); if (!seen.has(bt.id)) { seen.add(bt.id); batches.push(bt); } }
  const settings = { ...(b.settings || {}) }; delete settings.id;
  const old = await readJson(path.join(userDir(u.id), 'settings.json'), {}) || {};
  const keepCalls = await calls().keep(u.id), keepCal = await calendar().keep(u.id); await wipeUser(u.id, true); await keepCalls(); await keepCal();
  if (b.settings) await writeJson(path.join(userDir(u.id), 'settings.json'), { ...settings, avKey: old.avKey || settings.avKey || '' });
  for (const x of batches) await writeJson(path.join(userDir(u.id), 'batches', x.id + '.json'), x);
  await anexos().only(u.id, Notas.files(settings).map(f => f.id));
  return { batches: batches.length };
}

// ---------- servidor MCP ----------
// Chaves de acesso: cada utilizador cria as suas em Definições › Conta. Guarda-se só o hash (sha256).
const MCP_PREFIX = 'mlh_';
function newMcpToken(u, name) {
  const tok = MCP_PREFIX + crypto.randomBytes(32).toString('base64url');
  const t = { id: crypto.randomBytes(6).toString('hex'), name: String(name || '').trim().slice(0, 60) || 'Assistente', hash: tokHash(tok), createdAt: new Date().toISOString(), lastUsedAt: null };
  u.mcpTokens = [...(u.mcpTokens || []), t];
  return { tok, t };
}
const pubToken = (t) => ({ id: t.id, name: t.name, createdAt: t.createdAt, lastUsedAt: t.lastUsedAt });
function mcpUser(tok) {
  if (!tok || !tok.startsWith(MCP_PREFIX)) return null;
  const h = Buffer.from(tokHash(tok), 'hex');
  for (const u of USERS) for (const t of (u.mcpTokens || [])) if (crypto.timingSafeEqual(h, Buffer.from(t.hash, 'hex'))) {
    // a data do último uso só se grava uma vez por hora, para não escrever o users.json a cada pedido
    const now = Date.now(); if (!t.lastUsedAt || now - Date.parse(t.lastUsedAt) > 3600e3) { t.lastUsedAt = new Date(now).toISOString(); saveUsers().catch(e => console.error('users', e)); }
    return u;
  }
  return null;
}
let MCPS = null;
const loadXlsx = () => { try { return require('xlsx'); } catch (_) { try { return require(path.join(CFG.vendorDirs.xlsx, 'xlsx.full.min.js')); } catch (__) { return null; } } };
const mcp = () => MCPS || (MCPS = MCP.create({ version: VERSION, readJson, writeJson, userDir, loadState, checkBatch, touched, restore: restoreUser, xlsx: loadXlsx, market: () => (CFG.yahoo ? market() : null), sec: () => (CFG.sec ? sec() : null), calls, avKeyOf, calendar: calendarOf, docs, anexos, news: u => (CFG.sec ? newsOf(u, 30e3) : null), report: (u, month) => mensal().data(u, month), alerts }));
// POST /mcp (chave em «Authorization: Bearer …») ou POST /mcp/<chave> (para clientes que só aceitam um URL)
async function handleMcp(req, res, pth) {
  const mh = { 'Cache-Control': 'no-store' };
  if (!CFG.mcp) return send(res, 404, { error: 'O servidor MCP está desligado (MCP=off)' }, mh);
  const ip = clientIp(req);
  if (tooMany(ip)) return send(res, 429, { error: 'Demasiadas tentativas. Tenta de novo daqui a 15 minutos.' }, mh);
  const auth = String(req.headers.authorization || ''), fromPath = pth.startsWith('/mcp/') ? pth.slice(5) : '';
  const tok = /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, '').trim() : fromPath;
  const u = mcpUser(tok);
  if (!u) { if (tok) addFail(ip); return send(res, 401, { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Chave de acesso em falta ou inválida (cria uma em Definições › Conta › Acesso por MCP)' } }, { ...mh, 'WWW-Authenticate': 'Bearer realm="mealheiro"' }); }
  if (req.method === 'GET' || req.method === 'DELETE') return send(res, 405, { error: 'Este servidor MCP só usa POST (sem SSE nem sessões)' }, { ...mh, Allow: 'POST' });
  if (req.method !== 'POST') return send(res, 405, { error: 'Método não permitido' }, { ...mh, Allow: 'POST' });
  let body; try { body = await readBody(req, CFG.maxBody * 4); } catch (e) { return send(res, e.status || 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: e.message } }, mh); }
  const out = await mcp().handleBody(u, body);
  if (!out) { res.writeHead(202, mh); return res.end(); }
  return send(res, 200, out, mh);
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

// ---------- bancos (Enable Banking) ----------
let BANKS = null;
const banks = () => BANKS || (BANKS = Banks.create({ readJson, writeJson, userDir, loadState, checkBatch, touched, dataDir: CFG.dataDir,
  env: { appId: process.env.ENABLE_BANKING_APP_ID || '', key: ebKey(), api: process.env.ENABLE_BANKING_API || '', syncHour: Math.min(23, Math.max(0, +(process.env.BANK_SYNC_HOUR ?? 7) || 0)) } }));
// para onde o banco devolve o utilizador: tem de estar registado, igual, na aplicação do Enable Banking
function bankRedirect(req) {
  if (CFG.publicUrl) return CFG.publicUrl + '/bancos/retorno';
  const fh = (h) => String(req.headers[h] || '').split(',')[0].trim();
  // O esquema vem do proxy mesmo sem TRUST_PROXY (o Cloudflare Tunnel liga ao contentor por HTTP mas o browser usa HTTPS):
  // este endereço só serve para o próprio pedido e tem de estar registado no Enable Banking, por isso não há o que falsificar.
  let cf = ''; try { cf = JSON.parse(fh('cf-visitor') || '{}').scheme || ''; } catch (_) { cf = ''; }
  const p0 = (fh('x-forwarded-proto') || cf).toLowerCase();
  const proto = p0 === 'https' || p0 === 'http' ? p0 : (CFG.cookieSecure ? 'https' : 'http');
  const host = (CFG.trustProxy && fh('x-forwarded-host')) || req.headers.host || 'localhost';
  return proto + '://' + host + '/bancos/retorno';
}
async function handleBanks(req, res, u, p, m) {
  if (!CFG.banks) throw httpErr(404, 'A ligação aos bancos está desligada neste servidor (BANKS=off)');
  const B = banks(), q = new URL(req.url, 'http://x').searchParams;
  try {
    if (p === 'banks' && m === 'GET') return send(res, 200, await B.status(u, bankRedirect(req)));
    if (p === 'banks/warnings' && m === 'GET') return send(res, 200, { warnings: await B.warnings(u) });
    if (p === 'banks/config' && m === 'PUT') return send(res, 200, await B.setConfig(u, await readBody(req, 64 * 1024)));
    // aplicação partilhada por todos os utilizadores: só o administrador a muda
    if (p === 'banks/server' && m === 'PUT') { if (!u.admin) throw httpErr(403, 'Só um administrador muda a aplicação do servidor'); return send(res, 200, await B.setServer(await readBody(req, 64 * 1024))); }
    if (p === 'banks/aspsps' && m === 'GET') return send(res, 200, { aspsps: await B.aspsps(u, q.get('country') || 'PT') });
    if (p === 'banks/connect' && m === 'POST') return send(res, 200, await B.connect(u, await readBody(req, 4096), bankRedirect(req)));
    if (p === 'banks/sync' && m === 'POST') { const b = await readBody(req, 4096); return send(res, 200, await B.sync(u, { link: b.link || null })); }
    if (p === 'banks/account' && m === 'PUT') return send(res, 200, await B.setAccount(u, await readBody(req, 4096)));
    const mm = p.match(/^banks\/links\/(.+)$/);
    if (mm && m === 'DELETE') return send(res, 200, await B.unlink(u, decodeURIComponent(mm[1])));
  } catch (e) { if (e instanceof Banks.BankError) throw httpErr(e.status && e.status < 500 && e.status !== 401 && e.status !== 403 ? e.status : 502, e.message); throw e; }
  throw httpErr(404, 'Rota desconhecida');
}
// regresso do banco depois de o utilizador autorizar (GET /bancos/retorno?code=…&state=…)
async function bankReturn(req, res, url) {
  const u = currentUser(req);
  if (!u) { res.writeHead(302, { Location: 'login', 'Cache-Control': 'no-store' }); return res.end(); }
  if (CFG.banks) {
    const q = Object.fromEntries(url.searchParams), r = await banks().callback(u, q);
    // os movimentos vêm a seguir, sem fazer esperar a página (ela recarrega-se sozinha quando chegarem)
    if (r.ok) banks().sync(u, { link: r.link, notice: true }).catch(e => console.error('[bancos]', e.message));
  }
  res.writeHead(302, { Location: '../#/importar/bancos', 'Cache-Control': 'no-store' }); return res.end();
}

let MARKET = null;
const market = () => MARKET || (MARKET = Market.create({ dataDir: CFG.dataDir, base: CFG.yahooBase, ttlHours: CFG.yahooTtl }));

// central de avisos (só os preços-alvo precisam das cotações do Yahoo)
let ALERTS = null;
const alerts = () => ALERTS || (ALERTS = Alerts.create({ readJson, writeJson, userDir, loadState, watch: b => market().watch(b), facts: (st, sym, it) => CFG.sec && CFG.yahoo ? sec().facts(st, sym, it, market().fx) : null,
  prices: () => CFG.yahoo, banks: u => (CFG.banks ? banks().warnings(u) : []), links: async u => (CFG.banks ? (await banks().status(u)).links || [] : []), calendar: u => (CFG.yahoo ? calendarOf(u) : null), news: u => (CFG.sec ? newsOf(u) : null), sec: async () => CFG.sec && !!(await sec().getContact()), envio: envio(), url: CFG.publicUrl }));
async function handleAlerts(req, res, u, p, m) {
  const A = alerts();
  if (p === 'alerts' && m === 'GET') return send(res, 200, await A.status(u));
  if (p === 'alerts' && m === 'PUT') return send(res, 200, await A.setConfig(u, await readBody(req, 65536)));
  if (p === 'alerts/check' && m === 'POST') return send(res, 200, await A.check(u));
  if (p === 'alerts/seen' && m === 'POST') return send(res, 200, await A.seen(u, await readBody(req, 1024)));
  if (p === 'alerts/remind' && m === 'POST') return send(res, 200, await A.remind(u, await readBody(req, 1024)));
  if (p === 'alerts/mute' && m === 'POST') return send(res, 200, await A.mute(u, await readBody(req, 1024)));
  if (p === 'alerts/test' && m === 'POST') return send(res, 200, await A.test(u, await readBody(req, 1024)));
  throw httpErr(404, 'Rota desconhecida');
}

// envio de mensagens para fora (o servidor de email é partilhado e só o administrador o muda) e relatório mensal
let ENVIO = null, MENSAL = null;
const envio = () => ENVIO || (ENVIO = Envio.create({ readJson, writeJson, dataDir: CFG.dataDir }));
const mensal = () => MENSAL || (MENSAL = Mensal.create({ readJson, writeJson, userDir, loadState, envio: envio(), shared: uid => alerts().discord(uid), market: () => (CFG.yahoo ? market() : null), url: CFG.publicUrl }));
async function handleMail(req, res, u, p, m) {
  if (!u.admin) throw httpErr(403, 'Só um administrador muda o servidor de email');
  if (p === 'mail' && m === 'GET') return send(res, 200, { mail: await envio().mail() });
  if (p === 'mail' && m === 'PUT') return send(res, 200, { mail: await envio().setMail(await readBody(req, 4096)) });
  if (p === 'mail/test' && m === 'POST') {
    const l = I18n.pick(parseCookies(req).mealheiro_lang), to = String((await readBody(req, 1024)).to || '').trim(); if (!Envio.EMAIL_RE.test(to)) throw httpErr(400, 'O endereço de email não é válido');
    try { await envio().send('email', { to }, { title: I18n.msg(l, 'Email de teste do Mealheiro'), body: I18n.msg(l, 'O servidor de email está a funcionar.') }); } catch (e) { throw httpErr(e.status || 502, `${Envio.NAMES.email} ${e.message}`); }
    return send(res, 200, { ok: true });
  }
  throw httpErr(404, 'Rota desconhecida');
}
async function handleReport(req, res, u, p, m, url) {
  const M = mensal();
  if (p === 'report' && m === 'GET') return send(res, 200, await M.status(u));
  if (p === 'report' && m === 'PUT') return send(res, 200, await M.setConfig(u, await readBody(req, 4096)));
  if (p === 'report/send' && m === 'POST') return send(res, 200, await M.sendNow(u, await readBody(req, 1024)));
  if (p === 'report/html' && m === 'GET') {
    const b = Buffer.from(await M.html(u, url.searchParams.get('month') || ''));
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': MIME['.html'], 'Content-Length': b.length, 'Cache-Control': 'no-store', 'Content-Security-Policy': "sandbox allow-same-origin allow-popups; default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'" }); return res.end(b);
  }
  throw httpErr(404, 'Rota desconhecida');
}

// contas das empresas
let SEC = null;
const sec = () => SEC || (SEC = Sec.create({ readJson, writeJson, dataDir: CFG.dataDir, version: VERSION, contact: CFG.secContact, base: CFG.secBase }));
let CALLS = null;
const calls = () => CALLS || (CALLS = Calls.create({ readJson, writeJson, userDir, base: CFG.avBase }));
let CALENDAR = null;
const calendar = () => CALENDAR || (CALENDAR = Calendar.create({ readJson, writeJson, userDir, base: CFG.avBase, market: () => (CFG.yahoo ? market() : null), sec: () => (CFG.sec ? sec() : null) }));
// próximos dividendos e resultados do que o utilizador tem e segue: só os dados, as contas fazem-se em public/calendario.js
async function calendarOf(u) {
  const { settings, batches } = await loadState(u), st = settings || {}, P = Invest.portfolio(st, R.mergedRows(batches).filter(x => x.src === 'degiro'));
  return calendar().get(u, st, await avKeyOf(u), Cal.titles(st, P.positions));
}
// insiders e grandes investidores nas empresas que o utilizador tem e segue
async function newsOf(u, wait) {
  const { settings, batches } = await loadState(u), st = settings || {}, P = Invest.portfolio(st, R.mergedRows(batches).filter(x => x.src === 'degiro')), isin = new Map(P.positions.filter(x => x.dg && x.symbol).map(x => [x.symbol, x.dg.isin]));
  return sec().news(Cal.titles(st, P.positions).filter(t => t.us).map(({ sym, us, name, held }) => ({ sym, us, name, held, isin: isin.get(sym) || '' })), Fundos.followed(st).map(x => x.cik), wait);
}
const avKeyOf = async u => (((await readJson(path.join(userDir(u.id), 'settings.json'), {})) || {}).avKey || '').trim() || CFG.avKey;
// Documento entregue à SEC, dentro da app. É HTML de fora: vai sem scripts, sem formulários e só com imagens deste servidor.
// As imagens do documento têm endereços relativos, por isso o endereço acaba no nome do ficheiro.
const DOC_MIME = { '.htm': MIME['.html'], '.html': MIME['.html'], '.txt': MIME['.txt'], '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif' };
async function sendFiling(res, parts) {
  if (parts.length !== 3) throw httpErr(404, 'Rota desconhecida');
  let sym; try { sym = decodeURIComponent(parts[0]); } catch (_) { throw httpErr(400, 'Símbolo inválido'); }
  let b; try { b = await sec().file(sym, parts[1], parts[2]); } catch (e) { throw httpErr(e.status || 502, e.message); }
  const ext = path.extname(parts[2]).toLowerCase(), H = { ...SEC_HEADERS };
  if (/^\.html?$/.test(ext)) {
    // a SEC põe um cabeçalho próprio antes do <html>; as imagens têm larguras fixas que não cabem num telemóvel
    const s = b.toString('utf8'), i = s.search(/<html[\s>]/i); b = Buffer.from((i > 0 ? s.slice(i) : s) + '<style>img{max-width:100%!important;height:auto!important}body{background:#fff}</style>');
    H['Content-Security-Policy'] = "sandbox allow-same-origin allow-popups; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
  }
  res.writeHead(200, { ...H, 'Content-Type': DOC_MIME[ext], 'Content-Length': b.length, 'Cache-Control': 'private, max-age=604800' }); res.end(b);
}
// anexos dos movimentos. O ficheiro vai e vem tal como é (sem JSON); a página guarda depois a referência nas definições
let ANEXOS = null;
const anexos = () => ANEXOS || (ANEXOS = Anexos.create({ userDir, max: CFG.maxBody }));
async function handleAnexos(req, res, u, id, m, url) {
  try {
    if (!id && m === 'POST') return send(res, 200, await anexos().put(u.id, await readRaw(req)));
    if (id && m === 'PUT') return send(res, 200, await anexos().put(u.id, await readRaw(req), id));
    if (id && m === 'DELETE') { await anexos().del(u.id, id); return send(res, 200, { ok: true }); }
    if (id && m === 'GET') {
      const { b, type } = await anexos().read(u.id, id), name = (url.searchParams.get('nome') || 'anexo').slice(0, 200);
      const cd = `${type === 'application/octet-stream' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name.toWellFormed ? name.toWellFormed() : name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`;
      res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': type, 'Content-Length': b.length, 'Content-Disposition': cd, 'Cache-Control': 'private, no-store' }); return res.end(b);
    }
  } catch (e) { throw e instanceof Anexos.AnexoError ? httpErr(e.status, e.message) : e; }
  throw httpErr(404, 'Rota desconhecida');
}
// Cópia com os anexos: ao JSON de sempre junta-se «ficheiros» ({ id: base64 }), escrito um a um para não os ter todos em memória
async function exportFiles(res, u, copy) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Disposition': 'attachment; filename="mealheiro.json"' });
  const write = s => res.write(s) || res.destroyed ? null : new Promise(r => { const f = () => { res.off('drain', f); res.off('close', f); r(); }; res.on('drain', f); res.on('close', f); });
  await write(JSON.stringify(copy).slice(0, -1) + ',"ficheiros":{'); let sep = '';
  for (const { id } of Notas.files(copy.settings || {})) {
    if (res.destroyed) return; let f; try { f = await anexos().read(u.id, id); } catch (e) { if (e instanceof Anexos.AnexoError) continue; res.destroy(); throw e; }
    await write(`${sep}"${id}":"${f.b.toString('base64')}"`); sep = ',';
  }
  res.end('}}');
}
let DOCS = null;
const docs = () => DOCS || (DOCS = Docs.create({ dataDir: CFG.dataDir, version: VERSION }));
// empresas que o utilizador tem ou segue, como a página as manda: SÍMBOLO ou SÍMBOLO:ISIN, separados por vírgulas
const mineOf = s => { const o = { syms: [], cusips: {} }; for (const x of String(s).toUpperCase().split(',').slice(0, 400)) { const [y, isin] = x.split(':'), c = Fundos.cusip(isin); if (!/^[A-Z0-9][A-Z0-9.-]{0,9}$/.test(y)) continue; o.syms.push(y); if (c) o.cusips[c] = y; } return o; };
async function handleCompany(req, res, u, p, m, url) {
  if (!CFG.sec) throw httpErr(503, 'As contas das empresas estão desligadas neste servidor (SEC=off)');
  if (p === 'company/contact' && m === 'PUT') { if (!u.admin) throw httpErr(403, 'Só um administrador define o contacto'); return send(res, 200, await sec().setContact((await readBody(req, 1024)).contact)); }
  // PDF oficiais: junta-se por ligação ou ficheiro; a página guarda depois a referência nas definições
  if (p === 'company/pdf' && m === 'POST') { const b = await readBody(req, 56e6);
    try { return send(res, 200, typeof b.data === 'string' ? await docs().put(Buffer.from(b.data, 'base64')) : await docs().fetchUrl(b.url)); } catch (e) { throw e instanceof Docs.DocError ? httpErr(e.status, e.message) : e; } }
  if (p.startsWith('company/pdf/') && m === 'GET') { let b; try { b = await docs().read(p.slice(12)); } catch (e) { throw e instanceof Docs.DocError ? httpErr(e.status, e.message) : e; }
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': 'application/pdf', 'Content-Length': b.length, 'Cache-Control': 'private, max-age=31536000, immutable' }); return res.end(b); }
  if (p.startsWith('company/file/') && m === 'GET') return sendFiling(res, p.slice(13).split('/'));
  const G = k => url.searchParams.get(k) || '';
  if (!['company', 'company/results', 'company/documents', 'company/transcript', 'company/segments', 'company/insiders', 'company/investors', 'company/holders', 'funds', 'funds/one', 'funds/search', 'funds/news'].includes(p) || m !== 'GET') throw httpErr(404, 'Rota desconhecida');
  try {
    if (p === 'company/results') { const R = await sec().results(G('symbol')); return send(res, 200, { ...R, saved: await calls().saved(u.id, R.ticker), key: !!(await avKeyOf(u)) }); }
    if (p === 'company/segments') return send(res, 200, await sec().segments(G('symbol')));
    if (p === 'company/insiders') return send(res, 200, await sec().insiders(G('symbol')));
    if (p === 'company/investors') { const st = (await readJson(path.join(userDir(u.id), 'settings.json'), {})) || {}, R = await sec().investors(G('symbol'), Fundos.followed(st).map(x => x.cik), G('isin')); return send(res, 200, { ...R, top: await calls().holders(u.id, '', R.ticker, false), key: !!(await avKeyOf(u)) }); }
    if (p === 'company/holders') return send(res, 200, await calls().holders(u.id, await avKeyOf(u), G('symbol'), true));
    if (p === 'funds/news') { const N = await newsOf(u), day = new Date().toISOString().slice(0, 10), seen = N.companies.filter(c => c.tx).length; return send(res, 200, { left: N.left, err: N.err, total: N.companies.length, seen, items: Nov.feed(N, day), stats: Nov.stats(N, day) }); }
    if (p === 'funds/search') return send(res, 200, await sec().searchFunds(G('q')));
    if (p === 'funds' || p === 'funds/one') {
      const st = (await readJson(path.join(userDir(u.id), 'settings.json'), {})) || {}, mine = mineOf(G('mine')); if (p === 'funds/one') return send(res, 200, await sec().portfolio(G('cik'), mine));
      const L = await sec().portfolios(Fundos.followed(st).map(x => x.cik), mine); return send(res, 200, { left: L.filter(x => x.busy).length, funds: L.map(({ v, ...x }) => (v ? { cik: v.cik, name: v.name, by: v.by, period: v.period, filed: v.filed, total: v.total, top: Fundos.top(v.rows), common: new Set(v.rows.filter(r => r.mine && r.q > 0).map(r => r.mine)).size } : x)) });
    }
    if (p === 'company/documents') return send(res, 200, { docs: await sec().documents(G('symbol'), G('acc')) });
    if (p === 'company/transcript') return send(res, 200, await calls().transcript(u.id, await avKeyOf(u), G('symbol'), G('quarter')));
    return send(res, 200, await sec().company(G('symbol')));
  } catch (e) { if (e.need) return send(res, 200, { need: e.need, admin: !!u.admin }); if (e.status === 404) return send(res, 200, { none: e.message }); throw httpErr(e.status || 502, e.message); }
}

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
  if ((p === 'auth/login' || p === 'devices/login') && m === 'POST') {
    const ip = clientIp(req); if (tooMany(ip)) throw httpErr(429, 'Demasiadas tentativas. Tenta de novo daqui a 15 minutos.');
    const b = await readBody(req), name = String(b.username || '').trim().toLowerCase();
    const u = USERS.find(x => x.username.toLowerCase() === name);
    const ok = u ? await checkPw(u, b.password) : (await scrypt('x', 'dummy-salt-to-equalise-timing'), false);
    if (!ok) { addFail(ip); throw httpErr(401, 'Utilizador ou palavra-passe errados'); }
    FAILS.delete(ip);
    if (p === 'devices/login') return send(res, 200, await newDevice(u, b));   // app de telemóvel, sem QR
    newSession(res, u.id); return send(res, 200, { user: pubUser(u) });
  }
  // app de telemóvel: troca o código do QR pela chave do dispositivo, ou desliga-se com a própria chave
  if (p === 'devices/link' && m === 'POST') {
    const ip = clientIp(req); if (tooMany(ip)) throw httpErr(429, 'Demasiadas tentativas. Tenta de novo daqui a 15 minutos.');
    const b = await readBody(req, 4096), u = takePair(b && b.code);
    if (!u) { addFail(ip); throw httpErr(401, 'O código expirou ou já foi usado. Cria outro em Definições › Dispositivos.'); }
    return send(res, 200, await newDevice(u, b));
  }
  if (p === 'widget' && m === 'GET') return deviceWidget(req, res);
  if (p === 'devices/self' && m === 'DELETE') {
    const x = deviceOf(req); if (!x) throw httpErr(401, 'Este dispositivo já não está ligado');
    await dropDevice(x.u, x.d.id); return send(res, 200, { ok: true });
  }
  const u = currentUser(req);
  if (!u) throw httpErr(401, 'Sessão terminada');
  if (p === 'auth/logout' && m === 'POST') {
    const dev = SESSIONS[req.sessHash] && SESSIONS[req.sessHash].dev; endSession(req, res);
    if (dev) await dropDevice(u, dev);   // terminar a sessão na app desliga o telemóvel
    return send(res, 200, { ok: true });
  }
  if (p === 'auth/me' && m === 'GET') return send(res, 200, { user: pubUser(u) });
  if (p === 'auth/password' && m === 'POST') {
    const b = await readBody(req);
    if (!(await checkPw(u, b.current))) throw httpErr(400, 'A palavra-passe atual está errada');
    if (!validPassword(b.password)) throw httpErr(400, 'A nova palavra-passe tem de ter pelo menos 8 caracteres');
    // desliga também os telemóveis (menos o que está a fazer a mudança)
    const dev = (SESSIONS[req.sessHash] || {}).dev; u.devices = (u.devices || []).filter(d => d.id === dev);
    Object.assign(u, await hashPw(b.password)); await saveUsers();
    for (const [h, s] of Object.entries(SESSIONS)) if (s.uid === u.id && h !== req.sessHash) delete SESSIONS[h];
    saveSessions(); return send(res, 200, { ok: true });
  }
  if (p === 'state' && m === 'GET') return send(res, 200, { user: pubUser(u), version: VERSION, build: BUILD, rev: REV, maxFile: CFG.maxBody, ...(await loadState(u)) });
  if (p === 'rev' && m === 'GET') return send(res, 200, { rev: dataRev(u.id) });
  if (p === 'settings' && m === 'PUT') {
    const b = await readBody(req); if (!b || typeof b !== 'object' || Array.isArray(b)) throw httpErr(400, 'Definições inválidas');
    return send(res, 200, await pageWrite(req, u, () => writeJson(path.join(userDir(u.id), 'settings.json'), b)));
  }
  let mm = p.match(/^batches\/([^/]+)$/);
  if (mm) {
    const id = decodeURIComponent(mm[1]); if (!ID_RE.test(id)) throw httpErr(400, 'Identificador inválido');
    const file = path.join(userDir(u.id), 'batches', id + '.json');
    if (m === 'PUT') { const b = checkBatch(await readBody(req), id); return send(res, 200, await pageWrite(req, u, () => writeJson(file, b))); }
    if (m === 'DELETE') return send(res, 200, await pageWrite(req, u, () => fsp.rm(file, { force: true })));
  }
  // Cópia de todos os dados do utilizador. O formato { app, version, settings, batches } é o mesmo da
  // app "Finanças pessoais" (artefacto do Claude), por isso as cópias passam de uma para a outra.
  if (p === 'export' && m === 'GET') {
    const st = await loadState(u); if (st.settings) delete st.settings.avKey;
    const copy = { app: 'mealheiro', version: 1, exportedAt: new Date().toISOString(), ...st };
    if (url.searchParams.get('anexos') === '1') return exportFiles(res, u, copy);
    return send(res, 200, copy, { 'Content-Disposition': 'attachment; filename="mealheiro.json"' });
  }
  if (p === 'restore' && m === 'POST') { const b = await readBody(req, CFG.maxBody * 4); return send(res, 200, await pageWrite(req, u, () => restoreUser(u, b))); }
  if (p === 'data' && m === 'DELETE') return send(res, 200, await pageWrite(req, u, () => wipeUser(u.id)));
  if (p === 'quotes' && m === 'POST') return send(res, 200, await quotes(u, await readBody(req)));
  // histórico diário de cotações (Yahoo Finance, com cache no servidor)
  if (p === 'market/history' && m === 'POST') {
    if (!CFG.yahoo) throw httpErr(503, 'As cotações do Yahoo estão desligadas neste servidor (YAHOO=off)');
    return send(res, 200, await market().load(await readBody(req, 256 * 1024)));
  }
  // watchlist: ativos que o utilizador segue sem os ter (por símbolo do Yahoo)
  if (p === 'market/watch' && m === 'POST') {
    if (!CFG.yahoo) throw httpErr(503, 'As cotações do Yahoo estão desligadas neste servidor (YAHOO=off)');
    return send(res, 200, await market().watch(await readBody(req, 64 * 1024)));
  }
  if (p === 'market/candles' && m === 'GET') {
    if (!CFG.yahoo) throw httpErr(503, 'As cotações do Yahoo estão desligadas neste servidor (YAHOO=off)');
    try { return send(res, 200, await market().candles(url.searchParams.get('symbol'))); }
    catch (e) { throw httpErr(/inválido/.test(e.message) ? 400 : 502, e.message); }
  }
  if (p === 'market/intraday' && m === 'GET') {
    if (!CFG.yahoo) throw httpErr(503, 'As cotações do Yahoo estão desligadas neste servidor (YAHOO=off)');
    try { return send(res, 200, await market().intraday(url.searchParams.get('symbol'), url.searchParams.get('interval'))); }
    catch (e) { throw httpErr(/inválido/.test(e.message) ? 400 : 502, e.message); }
  }
  if (p === 'market/fx' && m === 'GET') {
    if (!CFG.yahoo) throw httpErr(503, 'As cotações do Yahoo estão desligadas neste servidor (YAHOO=off)');
    try { return send(res, 200, { prices: await market().fx(url.searchParams.get('from') || '', url.searchParams.get('to') || '', url.searchParams.get('since')) }); }
    catch (e) { throw httpErr(/inválida/.test(e.message) ? 400 : 502, e.message); }
  }
  if (p === 'market/search' && m === 'GET') {
    if (!CFG.yahoo) throw httpErr(503, 'As cotações do Yahoo estão desligadas neste servidor (YAHOO=off)');
    try { return send(res, 200, { quotes: await market().find(url.searchParams.get('q')) }); }
    catch (e) { throw httpErr(/inválida/.test(e.message) ? 400 : 502, e.message); }
  }
  // diagnóstico das cotações (só administradores: o registo mostra os símbolos de todos os utilizadores)
  if (p === 'market/log' && m === 'GET') { if (!u.admin) throw httpErr(403, 'Só um administrador vê o registo'); return send(res, 200, { enabled: CFG.yahoo, ...market().status() }); }
  if (p === 'market/test' && m === 'POST') { if (!u.admin) throw httpErr(403, 'Só um administrador pode testar'); return send(res, 200, await market().diagnose()); }
  mm = p.match(/^anexos(?:\/([a-f0-9]{32}))?$/);
  if (mm) return handleAnexos(req, res, u, mm[1], m, url);
  if (p === 'calendar' && m === 'GET') return send(res, 200, await calendarOf(u));
  if (p === 'company' || p === 'funds' || p.startsWith('company/') || p.startsWith('funds/')) return handleCompany(req, res, u, p, m, url);
  if (p === 'alerts' || p.startsWith('alerts/')) return handleAlerts(req, res, u, p, m);
  if (p === 'mail' || p.startsWith('mail/')) return handleMail(req, res, u, p, m);
  if (p === 'report' || p.startsWith('report/')) return handleReport(req, res, u, p, m, url);
  if (p === 'banks' || p.startsWith('banks/')) return handleBanks(req, res, u, p, m);
  // chaves de acesso do servidor MCP (cada utilizador gere as suas)
  if (p === 'mcp/tokens' && m === 'GET') return send(res, 200, { enabled: CFG.mcp, tokens: (u.mcpTokens || []).map(pubToken) });
  if (p === 'mcp/tokens' && m === 'POST') {
    if (!CFG.mcp) throw httpErr(400, 'O servidor MCP está desligado neste servidor (MCP=off)');
    if ((u.mcpTokens || []).length >= 20) throw httpErr(400, 'Já tens 20 chaves: apaga uma antes de criar outra');
    const b = await readBody(req, 4096), { tok, t } = newMcpToken(u, b.name); await saveUsers();
    return send(res, 200, { token: tok, ...pubToken(t) });
  }
  mm = p.match(/^mcp\/tokens\/([0-9a-f]{1,40})$/);
  if (mm && m === 'DELETE') {
    const n = (u.mcpTokens || []).length; u.mcpTokens = (u.mcpTokens || []).filter(t => t.id !== mm[1]);
    if (u.mcpTokens.length === n) throw httpErr(404, 'Chave não encontrada');
    await saveUsers(); return send(res, 200, { ok: true });
  }
  // telemóveis ligados (cada utilizador gere os seus)
  if (p === 'devices' && m === 'GET') return send(res, 200, { devices: (u.devices || []).map(pubDevice), current: (SESSIONS[req.sessHash] || {}).dev || null });
  if (p === 'devices/pair' && m === 'POST') return send(res, 200, newPair(u));
  mm = p.match(/^devices\/([0-9a-f]{12})$/);
  if (mm && m === 'DELETE') { if (!(await dropDevice(u, mm[1]))) throw httpErr(404, 'Dispositivo não encontrado'); return send(res, 200, { ok: true }); }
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
  const pth = decodeURIComponent(url.pathname), lang = I18n.pick(parseCookies(req).mealheiro_lang);
  try {
    if (pth === '/healthz') return send(res, 200, 'ok');
    if (pth.startsWith('/api/')) res.lang = lang;
    if (pth.startsWith('/api/')) return await handleApi(req, res, url);
    if (pth === '/mcp' || pth.startsWith('/mcp/')) return await handleMcp(req, res, pth);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Método não permitido');
    if (pth === '/' || pth === '/index.html') {
      if (!currentUser(req)) { res.writeHead(302, { Location: 'login', 'Cache-Control': 'no-store' }); return res.end(); }
      return await serveHtml(res, 'index.html', lang);
    }
    if (pth === '/app/entrar') return await deviceEnter(req, res);
    if (pth === '/bancos/retorno') return await bankReturn(req, res, url);
    if (pth === '/login' || pth === '/login.html') return await serveHtml(res, 'login.html', lang);
    const vm = pth.match(/^\/vendor\/(pdfjs|xlsx|klinecharts)\/(.+)$/);
    if (vm) { const f = safeJoin(CFG.vendorDirs[vm[1]], vm[2]); return f ? serveFile(res, f, { 'Cache-Control': 'public, max-age=86400' }) : send(res, 404, 'Não encontrado'); }
    const f = safeJoin(CFG.publicDir, pth);
    if (!f) return send(res, 404, 'Não encontrado');
    const l = I18n.pick(url.searchParams.get('l')); if (l !== 'pt' && f.endsWith('.js')) return await serveJs(res, f, l);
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
    if (CFG.banks) banks().start(() => USERS);
    alerts().start(() => USERS);
    mensal().start(() => USERS);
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
