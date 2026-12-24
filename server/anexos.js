'use strict';
// Ficheiros anexados aos movimentos (recibos, faturas). São privados: ficam em DATA_DIR/users/<id>/anexos, um por ficheiro, com
// um nome ao acaso. O nome verdadeiro e o movimento a que pertencem estão nas definições (public/notas.js).
const path = require('node:path');
const fsp = require('node:fs/promises');
const crypto = require('node:crypto');

const ID_RE = /^[a-f0-9]{32}$/;
class AnexoError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
// O tipo vem do conteúdo e não do nome. Só estes abrem dentro da app: outro qualquer (HTML ou SVG, por exemplo) podia trazer
// código a correr com a sessão aberta, por isso só se descarrega.
const FILE = 'application/octet-stream';
function typeOf(b) {
  const h = b.subarray(0, 12).toString('latin1');
  return h.startsWith('%PDF-') ? 'application/pdf' : h.startsWith('\xff\xd8\xff') ? 'image/jpeg' : h.startsWith('\x89PNG\r\n\x1a\n') ? 'image/png'
    : /^GIF8[79]a/.test(h) ? 'image/gif' : h.startsWith('RIFF') && h.slice(8) === 'WEBP' ? 'image/webp' : FILE;
}
function create({ userDir, max }) {
  const dir = uid => path.join(userDir(uid), 'anexos');
  const file = (uid, id) => { if (!ID_RE.test(id)) throw new AnexoError('Anexo desconhecido', 404); return path.join(dir(uid), id); };
  // id: só ao restaurar uma cópia, para o ficheiro continuar a ser o que as definições dizem
  async function put(uid, b, id = crypto.randomBytes(16).toString('hex')) {
    const f = file(uid, id), tmp = `${f}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    if (!b.length) throw new AnexoError('O ficheiro está vazio');
    if (b.length > max) throw new AnexoError(`O ficheiro é grande demais (o máximo são ${Math.floor(max / 1048576)} MB)`, 413);
    await fsp.mkdir(dir(uid), { recursive: true }); await fsp.writeFile(tmp, b, { mode: 0o600 }); await fsp.rename(tmp, f);
    return { id, type: typeOf(b), size: b.length };
  }
  async function read(uid, id) {
    try { const b = await fsp.readFile(file(uid, id)); return { b, type: typeOf(b) }; } catch (e) { if (e.code !== 'ENOENT') throw e; throw new AnexoError('Este ficheiro já não está no servidor', 404); }
  }
  const del = (uid, id) => fsp.rm(file(uid, id), { force: true });
  // apaga os ficheiros que não estão em ids (depois de restaurar uma cópia)
  async function only(uid, ids) {
    const keep = new Set(ids); let L = []; try { L = await fsp.readdir(dir(uid)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    for (const n of L) if (!keep.has(n)) await fsp.rm(path.join(dir(uid), n), { force: true });
  }
  return { put, read, del, only };
}
module.exports = { create, AnexoError, typeOf };
