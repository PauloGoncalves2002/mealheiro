// Notas e anexos dos movimentos, partilhados pela página e pelo servidor (MCP e bancos). Sem dependências.
//   st.notas = { idDoMovimento: { text: 'a nota', files: [{ id, name, type, size, at }] } }
// Os ficheiros em si ficam no servidor (server/anexos.js). Aqui só está a referência. A nota do banco (memo) não se mistura
// com esta: vem do extrato, e as regras usam-na.
(function (root) {
  const N = {}, NONE = Object.freeze({ text: '', files: Object.freeze([]) });
  N.MAX_TEXT = 5000; N.MAX_FILES = 20;
  const all = st => (st.notas && typeof st.notas === 'object' && !Array.isArray(st.notas) ? st.notas : (st.notas = {}));
  N.of = (st, id) => { const e = Object.hasOwn(st.notas || {}, id) && st.notas[id]; return e ? { text: e.text || '', files: Array.isArray(e.files) ? e.files : [] } : NONE; };
  const put = (st, id, e) => { const A = all(st); if (e.text || e.files.length) A[id] = { ...(e.text ? { text: e.text } : {}), ...(e.files.length ? { files: e.files } : {}) }; else delete A[id]; };
  N.setText = (st, id, text) => { text = String(text || '').slice(0, N.MAX_TEXT); put(st, id, { ...N.of(st, id), text: text.trim() ? text : '' }); };
  N.add = (st, id, file) => { const e = N.of(st, id); put(st, id, { ...e, files: [...e.files.filter(f => f.id !== file.id), file] }); };
  N.remove = (st, id, fid) => { const e = N.of(st, id); put(st, id, { ...e, files: e.files.filter(f => f.id !== fid) }); };
  // apaga tudo o que o movimento tinha; devolve os ids dos ficheiros, para quem chama os apagar do servidor
  N.forget = (st, id) => { const L = N.of(st, id).files.map(f => f.id); if (st.notas) delete st.notas[id]; return L; };
  // o movimento passou a ser outro (o do banco que repete o do extrato): junta as duas notas e os ficheiros
  N.move = (st, from, to) => { const a = N.of(st, from), b = N.of(st, to); if (from === to || a === NONE) return; put(st, to, { text: [b.text, a.text].filter(Boolean).join('\n').slice(0, N.MAX_TEXT), files: [...b.files, ...a.files] }); delete st.notas[from]; };
  N.files = st => Object.values(st.notas || {}).flatMap(e => (e && Array.isArray(e.files) ? e.files : [])).filter(f => f && f.id);
  // o que se procura na pesquisa
  N.search = (st, id) => { const e = N.of(st, id); return [e.text, ...e.files.map(f => f.name)].filter(Boolean).join(' '); };
  root.Notas = N;
  if (typeof module !== 'undefined') module.exports = N;
})(typeof window !== 'undefined' ? window : globalThis);
