// Endereços e pedidos ao servidor. Sem dependências do React Native, para os testes correrem em Node.

// rede de casa, VPN (Tailscale usa 100.64.0.0/10) e nomes locais: os únicos sítios onde se aceita http
export function redeLocal(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, ''), p = h.split('.').map(Number);
  if (p.length === 4 && p.every(n => Number.isInteger(n) && n >= 0 && n < 256)) {
    return p[0] === 10 || p[0] === 127 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] < 32) || (p[0] === 169 && p[1] === 254) || (p[0] === 100 && p[1] >= 64 && p[1] < 128);
  }
  if (h.includes(':')) return h === '::1' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h);
  return !h.includes('.') || /\.(local|lan|home|internal|home\.arpa)$/.test(h);
}

// «mealheiro.exemplo.pt» ou «192.168.1.10:8010» -> endereço completo, sem barra no fim
export function normalizar(texto) {
  let t = String(texto || '').trim(); if (!t) throw new Error('Escreve o endereço do teu Mealheiro.');
  const m = t.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (m && !/^https?$/i.test(m[1])) throw new Error('O endereço tem de começar por https:// ou http://.');
  if (!m) { const host = t.split(/[/?#]/)[0].replace(/:\d+$/, ''); t = (redeLocal(host) ? 'http://' : 'https://') + t; }
  const x = t.match(/^(https?):\/\/(\[[0-9a-f:.]+\]|[^/?#:@\s\\]+)(:\d{1,5})?(\/[^?#\s]*)?(?:[?#]\S*)?$/i);
  if (!x) throw new Error('Esse endereço não parece válido.');
  const esquema = x[1].toLowerCase(), host = x[2].toLowerCase();
  if (esquema === 'http' && !redeLocal(host)) throw new Error('Fora da rede de casa só é possível ligar por https://.');
  const caminho = (x[4] || '').replace(/\/(login|index\.html)?$/i, '').replace(/\/+$/, '');
  return esquema + '://' + host + (x[3] || '') + caminho;
}

export const origem = (url) => { const m = String(url || '').match(/^(https?):\/\/([^/?#]+)/i); if (!m) return ''; const s = m[1].toLowerCase(); return s + '://' + m[2].toLowerCase().replace(s === 'https' ? /:443$/ : /:80$/, ''); };
// a página pertence ao servidor? (mesma origem e dentro do caminho dele)
export function doServidor(url, base) {
  if (!origem(url) || origem(url) !== origem(base)) return false;
  const c = u => u.replace(/^https?:\/\/[^/?#]+/i, '').split(/[?#]/)[0] || '/', b = c(base).replace(/\/$/, '');
  return !b || c(url) === b || c(url).startsWith(b + '/');
}
export const paginaDeLogin = (url, base) => doServidor(url, base) && /\/login(\.html)?$/.test(url.split(/[?#]/)[0]);

// conteúdo do QR de Definições › Dispositivos: mealheiro://ligar?u=<endereço>&c=<código>
export function lerQR(texto) {
  const m = String(texto || '').match(/^mealheiro:\/\/ligar\/?\?(.+)$/); if (!m) return null;
  const q = {}; for (const p of m[1].split('&')) { const i = p.indexOf('='); if (i > 0) { try { q[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1)); } catch (e) { return null; } } }
  if (!q.u || !/^[\w-]{16,64}$/.test(q.c || '')) return null;
  return { url: normalizar(q.u), codigo: q.c };
}
// ligação de um widget ou aviso: mealheiro://abrir?p=/movimentos/por-rever -> /movimentos/por-rever
export function lerAbrir(texto) {
  const m = String(texto || '').match(/^mealheiro:\/\/abrir\/?\?p=([^&]+)$/); if (!m) return null;
  let p; try { p = decodeURIComponent(m[1]); } catch (e) { return null; } return /^\/[\w/-]*$/.test(p) ? p : null;
}

export class ErroServidor extends Error { constructor(msg, status) { super(msg); this.status = status; } }
// a mensagem mais funda costuma ser a do Android (DNS, certificado, ligação recusada)
const causa = (e) => { let x = e; while (x && x.cause && x.cause.message) x = x.cause; return String((x && x.message) || x).slice(0, 300); };
async function pedir(url, opt = {}, ms = 15000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  let r, texto;
  try { r = await fetch(url, { ...opt, credentials: 'omit', signal: c.signal, headers: { 'X-Requested-With': 'mealheiro', ...(opt.body ? { 'Content-Type': 'application/json' } : {}), ...opt.headers } }); texto = await r.text(); }
  catch (e) { throw new ErroServidor(`Não consegui contactar o servidor. Confirma o endereço e se tens rede.\n\nDetalhe: ${c.signal.aborted ? `sem resposta em ${ms / 1000} segundos` : causa(e)}`, 0); }
  finally { clearTimeout(t); }
  let j = null; try { j = JSON.parse(texto); } catch (e) {}
  if (!r.ok) throw new ErroServidor((j && j.error) || `O servidor respondeu com o erro ${r.status}.`, r.status);
  if (!j) throw new ErroServidor('Neste endereço não responde um Mealheiro.', r.status);
  return j;
}
const corpo = (o) => ({ method: 'POST', body: JSON.stringify(o) });

// confirma que há um Mealheiro neste endereço e que já sabe ligar telemóveis (0.21.0)
export async function verServidor(url) {
  let j; try { j = await pedir(url + '/api/version'); } catch (e) { if (e.status !== 401) throw e; }
  if (!j) j = await pedir(url + '/api/auth/status');
  const v = String(j.version || '').split('.').map(Number);
  if (v.length !== 3 || v.some(isNaN)) throw new ErroServidor('Neste endereço não responde um Mealheiro.', 200);
  if (v[0] === 0 && v[1] < 21) throw new ErroServidor(`Este servidor tem o Mealheiro ${j.version}. A app precisa da versão 0.21.0 ou mais recente.`, 200);
  return j.version;
}
export const ligarComCodigo = (url, codigo, dispositivo) => pedir(url + '/api/devices/link', corpo({ code: codigo, ...dispositivo }));
export const ligarComPalavra = (url, username, password, dispositivo) => pedir(url + '/api/devices/login', corpo({ username, password, ...dispositivo }));
const chave = (s) => ({ headers: { Authorization: 'Bearer ' + s.token } });
export const desligar = (s) => pedir(s.url + '/api/devices/self', { method: 'DELETE', ...chave(s) });
export const lerResumo = (s) => pedir(s.url + '/api/widget', chave(s), 20000);

// versão mais recente da app nas releases do GitHub (etiquetas movel-vX.Y.Z)
const num = v => String(v).split('.').map(Number), maior = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
export function versaoNova(releases, atual) {
  let r = null;
  for (const x of Array.isArray(releases) ? releases : []) {
    const m = /^movel-v(\d+\.\d+\.\d+)$/.exec(x.tag_name || ''); if (!m || x.draft || x.prerelease) continue;
    const apk = (x.assets || []).find(a => /\.apk$/.test(a.name || '')); if (apk && maior(m[1], (r || { versao: atual }).versao)) r = { versao: m[1], url: apk.browser_download_url };
  }
  return r;
}
export const procurarVersao = async (atual) => versaoNova(await pedir('https://api.github.com/repos/PauloGoncalves2002/mealheiro/releases?per_page=30'), atual);
