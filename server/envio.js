'use strict';
// Envio de mensagens para fora da app: um canal, uma função que recebe a configuração do canal e a mensagem.
//   mensagem: { title, body, html?, embeds?, priority?, click?, open? }. body é o texto simples e serve para todos; html só vai no email
//   e embeds no Discord. click é o endereço que o aviso abre, open o texto dessa ligação e priority a do ntfy (1 a 5)
//   e path a página, para o browser. tag: avisos com a mesma substituem-se no browser
//   configuração: ntfy { url, topic, token }, discord { url }, email { to }, web { endpoint, p256dh, auth }
// O servidor de email é um só para toda a app (DATA_DIR/mail.json) e só o administrador o muda.
// O SMTP está feito aqui porque o servidor não tem dependências externas.
const net = require('node:net');
const tls = require('node:tls');
const path = require('node:path');
const crypto = require('node:crypto');
const Push = require('./webpush.js');

const DISCORD_RE = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/;
const EMAIL_RE = /^[\w.!#$%&'*+/=?^`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,250}[A-Za-z0-9])?$/;
const SECURE = ['tls', 'starttls', 'none'], TIMEOUT = 30e3;
const NAMES = { ntfy: 'O ntfy', discord: 'O Discord', email: 'O servidor de email', web: 'O browser' };
class SendError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

// ---------- mensagem de email ----------
const b64 = s => Buffer.from(s, 'utf8').toString('base64'), lines76 = s => s.replace(/.{76}/g, '$&\r\n').replace(/\r\n$/, '');
// cabeçalho com acentos: em blocos, porque cada um não pode passar de 75 letras
function word(s) {
  s = String(s).replace(/[\r\n]+/g, ' '); if (/^[\x20-\x7e]*$/.test(s)) return s; const out = []; let cur = '';
  for (const c of s) { if (Buffer.byteLength(cur + c) > 42) { out.push(cur); cur = ''; } cur += c; } out.push(cur);
  return out.map(x => `=?UTF-8?B?${b64(x)}?=`).join('\r\n ');
}
function mime({ from, to, m, now = Date.now() }) {
  const id = crypto.randomBytes(12).toString('hex'), part = (type, s) => `Content-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${lines76(b64(s))}\r\n`;
  const head = [`From: Mealheiro <${from}>`, `To: <${to}>`, `Subject: ${word(m.title)}`, `Date: ${new Date(now).toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${id}@${from.split('@')[1]}>`, 'MIME-Version: 1.0', 'Auto-Submitted: auto-generated'].join('\r\n') + '\r\n';
  return head + (m.html ? `Content-Type: multipart/alternative; boundary="m${id}"\r\n\r\n--m${id}\r\n${part('text/plain', m.body)}--m${id}\r\n${part('text/html', m.html)}--m${id}--\r\n` : part('text/plain', m.body));
}

// ---------- SMTP ----------
const CERT_RE = /CERT|SELF_SIGNED|UNABLE_TO_|ALTNAME/;
const netErr = e => (e instanceof SendError ? e : new SendError(CERT_RE.test(e.code || '') ? 'tem um certificado que não é válido' : /^ERR_SSL|EPROTO/.test(e.code || '') ? 'não aceitou esta segurança: confirma a porta' : 'não consegui ligar', 502));
async function smtp(cfg, mail, { tlsOpts = {}, timeout = TIMEOUT } = {}) {
  let sock, buf = '', wait = null, dead = null, timer;
  const fail = e => { dead = dead || netErr(e); if (wait) { const w = wait; wait = null; w.reject(dead); } };
  const take = () => { if (!wait) return; const m = /^(?:\d{3}-[^\n]*\n)*(\d{3})(?: [^\n]*)?\r?\n/.exec(buf); if (!m) { if (buf.length > 65536) fail(new SendError('deu uma resposta que não percebi', 502)); return; } buf = buf.slice(m[0].length); const w = wait; wait = null; w.resolve({ code: +m[1], text: m[0].trim() }); };
  const attach = s => { sock = s; s.setEncoding('utf8'); s.on('data', d => { buf += d; take(); }); s.on('error', fail); s.on('close', () => fail(new SendError('fechou a ligação', 502))); };
  const reply = () => new Promise((resolve, reject) => { if (dead) return reject(dead); wait = { resolve, reject }; take(); });
  const said = r => 'respondeu: ' + r.text.replace(/\s+/g, ' ').replace(/[^\x20-\x7e]/g, '').slice(0, 160);
  const cmd = async (line, ok, err) => { if (line != null) sock.write(line + '\r\n'); const r = await reply(); if (!ok.includes(r.code)) throw new SendError(err || said(r), 502); return r; };
  const names = net.isIP(cfg.host) ? {} : { servername: cfg.host }, up = (o, ev) => new Promise((res, rej) => { const s = ev === 'connect' ? net.connect(o) : tls.connect({ ...names, ...tlsOpts, ...o }); sock = s; s.once('error', rej); s.once(ev, () => { s.off('error', rej); res(s); }); });
  const ehlo = async () => (await cmd('EHLO mealheiro.local', [250])).text.toUpperCase();
  const run = async () => {
    attach(await up({ host: cfg.host, port: cfg.port }, cfg.secure === 'tls' ? 'secureConnect' : 'connect'));
    await cmd(null, [220]); let caps = await ehlo();
    if (cfg.secure === 'starttls') {
      if (!/^250[ -]STARTTLS\b/m.test(caps)) throw new SendError('não oferece STARTTLS: experimenta a porta 465 com TLS', 502);
      await cmd('STARTTLS', [220]);
      // o que chegou antes da cifra não conta: podia ter sido metido por alguém no caminho
      const raw = sock; raw.removeAllListeners('data'); raw.removeAllListeners('close'); raw.removeAllListeners('error'); raw.on('error', () => {}); buf = '';
      attach(await up({ socket: raw }, 'secureConnect')); caps = await ehlo();
    }
    if (cfg.user) {
      const bad = 'recusou o utilizador ou a palavra-passe', auth = (caps.match(/^250[ -]AUTH[ =](.*)$/m) || [])[1] || '';
      if (/\bLOGIN\b/.test(auth) && !/\bPLAIN\b/.test(auth)) { await cmd('AUTH LOGIN', [334]); await cmd(b64(cfg.user), [334], bad); await cmd(b64(cfg.pass), [235], bad); }
      else await cmd('AUTH PLAIN ' + b64(`\0${cfg.user}\0${cfg.pass}`), [235], bad);
    }
    await cmd(`MAIL FROM:<${cfg.from}>`, [250]); await cmd(`RCPT TO:<${mail.to}>`, [250, 251]); await cmd('DATA', [354]);
    await cmd(mail.data.replace(/^\./gm, '..').replace(/\r\n$/, '') + '\r\n.', [250]);
    sock.write('QUIT\r\n');   // já foi aceite: o que vier a seguir não interessa
  };
  try { await Promise.race([run(), new Promise((_, rej) => { timer = setTimeout(() => rej(new SendError('não respondeu a tempo', 502)), timeout); })]); }
  catch (e) { throw netErr(e); }
  finally { clearTimeout(timer); wait = null; if (sock) { sock.on('error', () => {}); setTimeout(() => sock.destroy(), 200).unref(); } }
}

// ---------- canais ----------
function create({ readJson, writeJson, dataDir, fetchFn = fetch, tlsOpts, timeout }) {
  const post = (url, body, headers = {}) => raw(url, JSON.stringify(body), { 'content-type': 'application/json', ...headers });
  async function raw(url, body, headers) {
    let r; try { r = await fetchFn(url, { method: 'POST', redirect: 'manual', headers, body, signal: AbortSignal.timeout(10e3) }); }
    catch (e) { throw new SendError(e.name === 'TimeoutError' ? 'não respondeu a tempo' : 'não consegui ligar', 502); }
    if (r.body && r.body.cancel) r.body.cancel().catch(() => {});
    if (!r.ok) throw Object.assign(new SendError('respondeu com o erro ' + r.status, 502), { code: r.status });
  }
  const file = () => path.join(dataDir, 'mail.json'), loadMail = async () => (await readJson(file(), null)) || null;
  // chaves dos avisos no browser: criadas uma vez e iguais para toda a app. Se mudarem, cada browser tem de se ligar outra vez
  let keys = null; const pushFile = () => path.join(dataDir, 'push.json');
  const pushKeys = () => keys || (keys = (async () => { const k = await readJson(pushFile(), null); if (k && k.pub && k.priv) return k; const n = Push.newKeys(); await writeJson(pushFile(), n); return n; })().catch(e => { keys = null; throw e; }));
  const SEND = {
    web: async (c, m) => { if (!Push.valid(c)) throw new SendError('não aceita este endereço'); const r = Push.request(await pushKeys(), c, m); await raw(c.endpoint, r.body, r.headers); },
    ntfy: (c, m) => post(c.url, { topic: c.topic, title: m.title, message: m.body, ...(m.priority ? { priority: m.priority } : {}), ...(m.click ? { click: m.click } : {}) }, c.token ? { authorization: 'Bearer ' + c.token } : {}),
    discord: (c, m) => post(c.url, { content: m.embeds ? `**${m.title}**` : `**${m.title}**\n${m.body}${m.click ? `\n[${m.open || 'Abrir'}](<${m.click}>)` : ''}`, ...(m.embeds ? { embeds: m.embeds } : {}), allowed_mentions: { parse: [] } }),
    email: async (c, m) => {
      const s = await loadMail(); if (!s) throw new SendError('ainda não está configurado');
      if (!EMAIL_RE.test(c.to || '')) throw new SendError('não aceita este endereço');
      await smtp(s, { to: c.to, data: mime({ from: s.from, to: c.to, m: m.click && !m.html ? { ...m, body: `${m.body}\n\n${m.open || 'Abrir'}: ${m.click}` } : m }) }, { tlsOpts, timeout });
    },
  };
  // servidor de email, sem a palavra-passe: essa nunca volta para a página
  const pubMail = s => (s ? { host: s.host, port: s.port, secure: s.secure, user: s.user, from: s.from, hasPass: !!s.pass } : null);
  async function setMail(b) {
    b = b && typeof b === 'object' ? b : {}; const old = await loadMail(), str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
    const c = { host: str(b.host, 253).toLowerCase(), port: +b.port, secure: b.secure, user: str(b.user, 200), pass: typeof b.pass === 'string' ? b.pass.slice(0, 300) : '', from: str(b.from, 254) };
    if (!c.host) { await writeJson(file(), null); return null; }   // sem servidor: fica desligado
    if (!/^[a-z0-9.:_-]+$/.test(c.host)) throw new SendError('O servidor de email não é válido (ex.: smtp.gmail.com)');
    if (!Number.isInteger(c.port) || c.port < 1 || c.port > 65535) throw new SendError('A porta do servidor de email não é válida');
    if (!SECURE.includes(c.secure)) throw new SendError('Escolhe a segurança da ligação ao servidor de email');
    if (!c.from && EMAIL_RE.test(c.user)) c.from = c.user;
    if (!EMAIL_RE.test(c.from)) throw new SendError('Falta o endereço de quem envia');
    // a palavra-passe guardada só serve para o servidor e o utilizador a que pertence
    if (!c.pass && c.user && old && old.host === c.host && old.user === c.user) c.pass = old.pass;
    if (c.user && !c.pass) throw new SendError('Falta a palavra-passe do servidor de email');
    if (!c.user) c.pass = '';
    await writeJson(file(), c); return pubMail(c);
  }
  return { send: (ch, cfg, m) => SEND[ch](cfg, m), mail: async () => pubMail(await loadMail()), pushKey: async () => (await pushKeys()).pub, setMail };
}
module.exports = { create, mime, smtp, SendError, DISCORD_RE, EMAIL_RE, NAMES };
