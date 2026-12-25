'use strict';
// Línguas da app. O português é a língua do código: não há chaves nem funções t(). Para as outras, o servidor troca os
// textos dentro dos ficheiros da página antes de os enviar, com o dicionário server/lang/<língua>.json:
//   text    textos da página. {0}, {1}… são os valores que entram no meio e podem mudar de ordem
//   server  mensagens que vêm do servidor (erros e avisos)
//   report  textos do relatório mensal (server/relatorio.js), à parte porque são curtos e apanhavam outras mensagens
//   names   nomes que também são dados (categorias por defeito, dados da Super Tabela): o código fica com o nome em
//           português, porque é o que está guardado, e só se traduz o que aparece no ecrã (public/nomes.js)
//   skip    o que parece texto e não se traduz
// test/i18n.test.js falha se um texto novo não estiver no dicionário e diz qual é.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DIR = path.join(__dirname, 'lang');
const NAMES = { pt: 'Português', en: 'English' };
const HTMLLANG = { pt: 'pt-PT', en: 'en' };
const DICTS = Object.fromEntries(fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))]));
const LANGS = ['pt', ...Object.keys(DICTS)];
const pick = l => (Object.hasOwn(DICTS, String(l)) ? String(l) : 'pt');

// ---------- ler o JavaScript ----------
// Encontra os textos ('…', "…" e `…`). Devolve [{ s, e, parts: [[início, fim]], holes: [[início, fim]] }], com as posições
// no ficheiro. Os textos dentro de ${…} vêm à parte, com inside a apontar para o de fora.
const BEFORE_RE = /(?:^|[=(,;:!&|?{}[+\-*%<>~^\n]|\b(?:return|typeof|case|in|of|do|else|void|delete|throw|new|await))$/;
function scan(src) {
  const out = [];
  let i = 0;
  const code = (stop, inside) => {
    let last = '';   // o fim do que veio antes, para distinguir uma expressão regular de uma divisão
    for (let depth = 0; i < src.length;) {
      const c = src[i], d = src[i + 1];
      if (c === '/' && d === '/') { i = src.indexOf('\n', i); if (i < 0) i = src.length; continue; }
      if (c === '/' && d === '*') { i = src.indexOf('*/', i) + 2; continue; }
      if (c === "'" || c === '"') { const s = i++; while (src[i] !== c) i += src[i] === '\\' ? 2 : 1; i++; out.push({ s, e: i, q: c, parts: [[s + 1, i - 1]], holes: [], inside }); last = 'x'; continue; }
      if (c === '`') {
        const t = { s: i++, q: c, parts: [], holes: [], inside }; out.push(t); let p = i;
        while (src[i] !== '`') { if (src[i] === '\\') { i += 2; continue; } if (src[i] === '$' && src[i + 1] === '{') { t.parts.push([p, i]); i += 2; const h = i; code(true, t); t.holes.push([h, i]); i++; p = i; continue; } i++; }
        t.parts.push([p, i]); t.e = ++i; last = 'x'; continue;
      }
      if (c === '/' && BEFORE_RE.test(last)) { let cls = false; i++; while (cls || src[i] !== '/') { if (src[i] === '\\') i++; else if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false; i++; } i++; while (/[a-z]/.test(src[i] || '')) i++; last = 'x'; continue; }
      if (c === '{') depth++; else if (c === '}') { if (stop && !depth) return; depth--; }
      if (!/\s/.test(c)) last = (/[\w$]/.test(c) && /[\w$]/.test(src[i - 1] || '') ? last : '') + c; i++;
    }
  };
  code(false, null);
  // entre estas marcas há dados e código antigo, que ficam como estão
  const off = [...src.matchAll(/\/\/ i18n:off[^]*?(?:\/\/ i18n:on|$)/g)].map(m => [m.index, m.index + m[0].length]);
  return off.length ? out.filter(t => !off.some(([a, b]) => t.s > a && t.e < b)) : out;
}

// ---------- encontrar o texto dentro de HTML ----------
const HOLE = 0xE000, isHole = c => c >= '\uE000' && c <= '\uF8FF';
const ATTR = /(^|[\s"'\uE000-\uF8FF])(title|aria-label|aria-valuetext|aria-description|placeholder|alt|label|data-tip|data-title)="([^"]*)"/g;
// etiquetas inteiras, uma que ficou por fechar no fim, ou o resto de uma aberta noutro texto
const TAG = /<!--[^]*?-->|<\/?[a-zA-Z!\uE000-\uF8FF][^<>]*>|<\/?[a-zA-Z][^<>]*$|^[^<>]*"[^<>]*>/g;
const ONLY_ATTRS = /^\s*(?:[\w:-]+(?:="[^"]*"|(?=\s|$))\s*)+$|^\s*"\s*[\w-]+="|^[^<>]*\s[\w-]+="[^"<>]*$/;
// texto → [[início, fim]] do que se lê no ecrã
function pieces(t) {
  const L = []; for (const m of t.matchAll(ATTR)) { const e = m.index + m[0].length - 1; L.push([e - m[3].length, e]); }
  if (!/[<>]/.test(t) && /="/.test(t) && ONLY_ATTRS.test(t)) return L;
  let p = 0; const put = (a, b) => { if (b > a) L.push([a, b]); };
  for (const m of t.matchAll(TAG)) { put(p, m.index); p = m.index + m[0].length; } put(p, t.length);
  // tira os espaços e os valores das pontas que não estão pegados a palavras
  return L.map(([a, b]) => { while (a < b && /\s/.test(t[a])) a++; while (b > a && /\s/.test(t[b - 1])) b--; return [a, b]; }).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
}
const ESC = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };
// uma parte do código → [letra, início, fim] de cada letra, já sem as barras
function cook(src, a, b) {
  const L = []; while (a < b) { let e = a + 1, c = src[a]; if (c === '\\') { const x = src[e]; if (x === 'u' && src[e + 1] !== '{') { c = String.fromCharCode(parseInt(src.slice(e + 1, e + 5), 16)); e += 5; } else if (x === 'x') { c = String.fromCharCode(parseInt(src.slice(e + 1, e + 3), 16)); e += 3; } else { c = x === '\n' ? '' : ESC[x] ?? x; e++; } } else if (c === '\n' || c === '\r') c = ' '; if (c) L.push([c, a, e]); a = e; } return L;
}
// chave: espaços seguidos contam como um (um \n escrito no texto fica), e os valores são numerados pela ordem em que aparecem
const keyOf = t => { let n = 0; return t.replace(/[ \t]+/g, ' ').replace(/[\uE000-\uF8FF]/g, () => `{${n++}}`); };
// os textos de um literal: [{ key, s, e, holes, whole }], posições no código
function texts(src, tok) {
  const C = []; tok.parts.forEach(([a, b], i) => { C.push(...cook(src, a, b)); if (tok.holes[i]) C.push([String.fromCharCode(HOLE + i), tok.holes[i][0] - 2, tok.holes[i][1] + 1]); });
  const t = C.map(x => x[0]).join('');
  return pieces(t).map(([a, b]) => { const s = t.slice(a, b); return { key: keyOf(s), s: C[a][1], e: C[b - 1][2], holes: [...s].filter(isHole).map(c => c.charCodeAt(0) - HOLE), whole: a === 0 && b === t.length && !tok.holes.length }; });
}
// parece texto para ler: tem letras a sério e um espaço, um acento ou uma maiúscula no início
function looksText(k) {
  const t = k.replace(/\{\d+\}/g, ' '); if (!/[A-Za-zÀ-ÿ]{2}/.test(t)) return false;
  if (/^=.*[\[(]/.test(t) || /^[*>][A-ZÀ-Ý]/.test(t)) return false;   // fórmulas e linhas marcadas da Super Tabela
  if (/[a-zà-ÿ-]+:[^ ]|[{};]|^[.#=\\[]|=>|\\|^\/|https?:|\dpx\b|var\(|^[Mm] ?-?[\d.]+[ ,-]/.test(t) && !/[À-ÿ]|[a-z]{3,} [a-z]{2,} [a-z]{2,}/.test(t)) return false;
  if (/^[A-Z][a-z]+(?:[A-Z][A-Za-z]*)+$/.test(k)) return false;
  return /[À-ÿ]/.test(t) || /^\W*[A-Z][a-z]/.test(t) || /[a-z]{1,} [a-z]{1,}/.test(t) || /[\d%€A-Z] [a-z]{3,}|[—·→,:] [a-zà-ÿ]{2,}|\([a-z]{3,}|[a-z]…|^[a-z]{4,}[(.)]/.test(t) || (/\{\d+\}/.test(k) && /(^|[ (])[a-z]{2,}([ ,.:)]|$)/.test(t));
}

// ---------- traduzir ----------
const quote = (s, q) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replaceAll(q, '\\' + q).replace(q === '`' ? /\$\{/g : /$^/, '\\${');
// a chave de um texto no dicionário, ou null. Para distinguir palavras iguais, a chave pode dizer o texto que vem antes no
// código («amt>Valor»). Uma palavra só, em minúsculas e sozinha entre plicas, pode ser um código da app: só se traduz se
// a chave também tiver plicas («'dia'»)
const before = (src, toks, t) => { const p = toks[toks.indexOf(t) - 1]; return p && !p.holes.length ? cook(src, ...p.parts[0]).map(x => x[0]).join('').trim() : ''; };
function find(D, x, prev) {
  const own = prev + '>' + x.key; if (Object.hasOwn(D.text, own)) return own;
  if (x.whole && Object.hasOwn(D.names || {}, x.key)) return null;
  for (const k of [x.whole && /^[a-z-]+$/.test(x.key) ? `'${x.key}'` : x.key]) if (Object.hasOwn(D.text, k)) return k; return null;
}
function trJs(src, D) {
  const T = D.text, toks = scan(src), kids = new Map();
  for (const t of toks) { if (!kids.has(t.inside)) kids.set(t.inside, []); kids.get(t.inside).push(t); }
  // código entre a e b, com os literais de dentro já trocados
  const range = (a, b, L) => { let o = '', p = a; for (const t of L || []) if (t.s >= a && t.e <= b) { o += src.slice(p, t.s) + one(t); p = t.e; } return o + src.slice(p, b); };
  const one = t => {
    const inner = kids.get(t), hole = i => '${' + range(t.holes[i][0], t.holes[i][1], inner) + '}'; let o = '', p = t.s;
    const raw = (a, b) => { t.holes.forEach(([x, y], i) => { if (x - 2 >= a && y + 1 <= b) { o += src.slice(a, x - 2) + hole(i); a = y + 1; } }); o += src.slice(a, b); };
    for (const x of texts(src, t)) {
      const k = find(D, x, before(src, toks, t)); if (k == null) continue;
      raw(p, x.s); o += quote(T[k], t.q).replace(/\{(\d+)\}/g, (m, n) => (x.holes[n] == null ? m : hole(x.holes[n]))); p = x.e;
    }
    raw(p, t.e); return o;
  };
  return range(0, src.length, kids.get(null));
}
function trHtml(html, D, lang) {
  const cut = []; const t = html.replace(/<(script|style)\b[^]*?<\/\1>/g, m => { cut.push(m); return `<!--${cut.length - 1}-->`; }); let o = '', p = 0;
  for (const [a, b] of pieces(t)) { const k = keyOf(t.slice(a, b).replace(/\s/g, ' ')); if (Object.hasOwn(D.text, k)) { o += t.slice(p, a) + D.text[k]; p = b; } }
  return (o + t.slice(p)).replace(/<!--(\d+)-->/g, (m, n) => cut[n]).replace(/<html lang="[^"]*"/, `<html lang="${HTMLLANG[lang] || lang}"`);
}
// mensagens do servidor: já vêm com os valores lá dentro, por isso procura-se o molde
const MOLDS = {};
const molds = lang => MOLDS[lang] || (MOLDS[lang] = Object.entries(DICTS[lang].server || {}).filter(([k]) => /\{\d+\}/.test(k)).sort((a, b) => b[0].replace(/\{\d+\}/g, '').length - a[0].replace(/\{\d+\}/g, '').length)
  .map(([k, v]) => [new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d+\}/g, '([^]*?)') + '$'), v]));
function msg(lang, s, deep = 0) {
  if (lang === 'pt' || typeof s !== 'string' || !DICTS[lang]) return s; const D = DICTS[lang].server || {}; if (Object.hasOwn(D, s)) return D[s]; if (deep > 5) return s;
  for (const [re, v] of molds(lang)) { const m = re.exec(s); if (m) return v.replace(/\{(\d+)\}/g, (_, n) => msg(lang, m[+n + 1], deep + 1)); }
  return s;
}
const js = (lang, src) => (lang === 'pt' ? src : trJs(src, DICTS[lang]).replace('/*nomes*/{}', () => JSON.stringify(DICTS[lang].names)).replace('/*moldes*/[]', () => JSON.stringify(DICTS[lang].frames || [])));
// impressão do dicionário, para o browser pedir os ficheiros outra vez quando uma tradução muda
const PRINT = {};
const print = lang => PRINT[lang] || (PRINT[lang] = crypto.createHash('sha256').update(JSON.stringify(DICTS[lang])).update(fs.readFileSync(__filename)).digest('hex').slice(0, 8));
// respostas da API: só os campos com mensagens para ler
const MSG_KEYS = new Set(['error', 'err', 'msg', 'message', 'none', 'warn', 'note', 'kind', 'title', 'body', 'text']);
const json = (lang, body) => JSON.stringify(body, lang && lang !== 'pt' ? (k, v) => (typeof v === 'string' && MSG_KEYS.has(k) ? msg(lang, v) : v) : undefined);
const html = (lang, src) => (lang === 'pt' ? src : trHtml(src, DICTS[lang], lang));
module.exports = { find, before, LANGS, NAMES, HTMLLANG, DICTS, pick, scan, texts, pieces, keyOf, looksText, js, html, print, json, msg, trJs, trHtml };
