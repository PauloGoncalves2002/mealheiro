'use strict';
// PDF oficiais dos resultados (transcrição, slides, carta), que o utilizador junta por ligação ou ficheiro. São documentos públicos:
// ficam em DATA_DIR/cache/documentos, com o nome tirado do conteúdo, e deixam de precisar do site de onde vieram.
const path = require('node:path');
const fsp = require('node:fs/promises');
const net = require('node:net');
const dns = require('node:dns');
const https = require('node:https');
const crypto = require('node:crypto');

const ID_RE = /^[a-f0-9]{32}$/, MAX = 40e6;
class DocError extends Error { constructor(msg, status = 502) { super(msg); this.status = status; } }

// O endereço vem de quem usa a app e quem o abre é o servidor: só sites públicos, nunca a rede de casa.
const PRIV = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) PRIV.addSubnet(a, n, 'ipv4');
const isPublic = ip => { const v = net.isIP(ip); if (v === 4) return !PRIV.check(ip, 'ipv4');
  // em IPv6 só os endereços globais (2000::/3), menos os que levam um IPv4 lá dentro (6to4 e Teredo)
  return v === 6 && /^[23][0-9a-f]{3}:/i.test(ip) && !/^(2002:|2001:0{0,4}:)/i.test(ip); };
// a verificação faz-se no endereço a que se liga mesmo, e não numa consulta anterior que podia dar outra resposta
function lookup(host, o, cb) {
  dns.lookup(host, { ...o, all: true }, (e, L) => { if (e) return cb(e); if (!L.length || !L.every(x => isPublic(x.address))) return cb(new DocError('Esse endereço não é de um site público', 400));
    if (o.all) cb(null, L); else cb(null, L[0].address, L[0].family); });
}
function checkUrl(s) {
  let u; try { u = new URL(String(s || '').trim()); } catch (_) { throw new DocError('Endereço inválido', 400); }
  if (u.protocol !== 'https:' || (u.port && u.port !== '443') || u.username || u.password) throw new DocError('O endereço tem de começar por https://', 400);
  const h = u.hostname.replace(/^\[|\]$/g, ''); if (net.isIP(h) && !isPublic(h)) throw new DocError('Esse endereço não é de um site público', 400);
  return u;
}
const isPdf = b => b.subarray(0, 1024).includes('%PDF-');

function create({ dataDir, version = '', request = https.get, max = MAX }) {
  const dir = path.join(dataDir, 'cache', 'documentos');
  async function put(b) {
    if (b.length > max) throw new DocError(`O PDF é grande demais (o máximo são ${Math.round(max / 1e6)} MB)`, 413);
    if (!isPdf(b)) throw new DocError('Isso não é um PDF', 400);
    const id = crypto.createHash('sha256').update(b).digest('hex').slice(0, 32), f = path.join(dir, id + '.pdf'), tmp = `${f}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fsp.mkdir(dir, { recursive: true }); await fsp.writeFile(tmp, b); await fsp.rename(tmp, f); return { id, size: b.length };
  }
  const once = u => new Promise((ok, no) => {
    const sig = AbortSignal.timeout(60e3), bad = e => no(e instanceof DocError ? e : new DocError(sig.aborted ? 'O site não respondeu a tempo' : 'Não consegui ligar ao site'));
    const r = request(u, { lookup, signal: sig, headers: { 'User-Agent': 'Mealheiro/' + version, Accept: 'application/pdf' } }, s => {
      if (s.statusCode >= 300 && s.statusCode < 400 && s.headers.location) { s.resume(); return ok({ to: s.headers.location }); }
      if (s.statusCode !== 200) { s.resume(); return no(new DocError([401, 403, 429].includes(s.statusCode) ? `O site recusou o pedido (${s.statusCode}). Descarrega o PDF no browser e junta o ficheiro.` : s.statusCode === 404 ? 'O PDF não existe nesse endereço' : 'O site respondeu com o erro ' + s.statusCode)); }
      const L = []; let n = 0; s.on('data', c => { n += c.length; if (n > max) { no(new DocError(`O PDF é grande demais (o máximo são ${Math.round(max / 1e6)} MB)`, 413)); s.destroy(); } else L.push(c); });
      s.on('end', () => ok({ body: Buffer.concat(L) })); s.on('error', bad);
    }); r.on('error', bad);
  });
  async function fetchUrl(url) {
    let u = checkUrl(url); for (let i = 0; i < 4; i++) { const r = await once(u); if (!r.to) { if (!isPdf(r.body)) throw new DocError('Essa ligação não abre um PDF. Copia a ligação do próprio ficheiro.', 400); return { ...(await put(r.body)), url: u.href }; } u = checkUrl(new URL(r.to, u).href); }
    throw new DocError('O endereço anda às voltas');
  }
  async function read(id) {
    if (!ID_RE.test(id)) throw new DocError('Documento desconhecido', 404);
    try { return await fsp.readFile(path.join(dir, id + '.pdf')); } catch (e) { if (e.code !== 'ENOENT') throw e; throw new DocError('Este PDF já não está guardado no servidor. Tira-o e volta a juntá-lo.', 404); }
  }
  return { put, fetchUrl, read };
}
// tipos de documento e a lista de um trimestre em settings.irDocs: { AAPL: [{ id, q, kind, url, name, at }] }
const KINDS = ['call', 'slides', 'letter', 'release', 'other'];
module.exports = { create, DocError, isPublic, checkUrl, KINDS };
