// Etiquetas, partilhadas pela página e pelo servidor (MCP e bancos). Sem dependências.
//
// Um grupo junta etiquetas («Prioridade»: Essencial, Útil, Extra). Num movimento, cada grupo decide sozinho, por esta
// ordem: o que foi posto à mão, o que as regras automáticas puseram, o que está por omissão na subcategoria.
//   st.tagGroups = [{ id, name, multi, inList, kinds: 'expense' | 'all', tags: [{ id, name, color }] }]
//   st.tags      = { idDoMovimento: { hand: { grupo: [etiquetas] }, rule: { grupo: [etiquetas] } } }
//                  (hand com lista vazia: o utilizador disse que não leva etiqueta desse grupo)
//   st.splits[id][i].tags = { grupo: [etiquetas] }: o que foi posto à mão só numa parte de um movimento dividido. Ganha a
//                  st.tags[id], que vale para o movimento inteiro
//   st.tagDefs   = { 'Categoria\tSubcategoria': [etiquetas] }, lido na hora e nunca copiado para os movimentos
//   st.tagDefsOk = as sugestões por omissão já foram aceites ou recusadas
//   regra.tags   = [etiquetas] que a regra põe
(function (root) {
  const T = {}, SEP = '\t';
  T.COLORS = ['azul', 'laranja', 'verde', 'roxo', 'amarelo', 'turquesa', 'rosa', 'castanho', 'lima', 'vermelho', 'cinzento'];
  T.DEFAULTS = [
    { id: 'g-prio', name: 'Prioridade', multi: false, inList: false, kinds: 'expense', tags: [{ id: 't-ess', name: 'Essencial', color: 'verde' }, { id: 't-util', name: 'Útil', color: 'azul' }, { id: 't-extra', name: 'Extra', color: 'laranja' }] },
    { id: 'g-sub', name: 'Subscrição', multi: false, inList: true, kinds: 'expense', tags: [{ id: 't-sub', name: 'Subscrição', color: 'roxo' }] },
    { id: 'g-livre', name: 'Livres', multi: true, inList: true, kinds: 'all', tags: [] },
  ];
  // sugestões por omissão, pelo nome da subcategoria (em qualquer categoria de despesa)
  T.SUGGEST = {
    't-ess': ['Supermercado', 'Internet e telemóvel', 'Seguros', 'Comissões bancárias', 'Juros da margem', 'Impostos e taxas', 'Farmácia', 'Veterinário', 'Combustível', 'Portagens e estacionamento', 'Renda ou prestação', 'Água, luz e gás'],
    't-util': ['Software e alojamento', 'Eletrónica', 'Roupa', 'Casa e bricolage', 'Doações'],
    't-extra': ['Restaurantes e cafés', 'Videojogos', 'Streaming e media', 'Café em casa', 'Saídas', 'Entregas'],
  };
  const norm = x => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const clone = x => JSON.parse(JSON.stringify(x));
  const uniq = L => [...new Set(L)];
  const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // preenche o que falta nas definições (também nas de versões antigas e nas cópias de segurança)
  T.ensure = function (st) {
    if (!Array.isArray(st.tagGroups)) st.tagGroups = clone(T.DEFAULTS);
    for (const k of ['tags', 'tagDefs']) if (!st[k] || typeof st[k] !== 'object' || Array.isArray(st[k])) st[k] = {};
    for (const g of st.tagGroups) if (!Array.isArray(g.tags)) g.tags = [];
    return st;
  };
  T.groups = st => Array.isArray(st.tagGroups) ? st.tagGroups : T.DEFAULTS;
  T.group = (st, gid) => T.groups(st).find(g => g.id === gid) || null;
  T.find = function (st, tid) { for (const g of T.groups(st)) { const t = g.tags.find(x => x.id === tid); if (t) return { g, t }; } return null; };
  T.name = (st, tid) => { const x = T.find(st, tid); return x ? x.t.name : ''; };
  T.applies = (g, kind) => g.kinds !== 'expense' || kind === 'expense';
  // só as etiquetas de L que existem no grupo, pela ordem do grupo; num grupo de escolha única fica a primeira de L
  const pick = (g, L) => { const S = (L || []).filter(id => g.tags.some(t => t.id === id)); return g.multi ? g.tags.filter(t => S.includes(t.id)).map(t => t.id) : S.slice(0, 1); };
  const realId = t => t.virt ? t.id.slice(0, t.id.lastIndexOf('~')) : t.id;

  // etiquetas de um movimento num grupo: { ids, src } com src 'hand', 'rule', 'cat' ou '' (nenhuma).
  // part = { category, sub, tags }: a parte de um movimento dividido (sem ela, a classificação do próprio movimento)
  T.of = function (st, t, g, part) {
    if (!T.applies(g, t.kind)) return { ids: [], src: '' };
    if (part && part.tags && part.tags[g.id]) return { ids: pick(g, part.tags[g.id]), src: 'hand' };
    const e = (st.tags || {})[realId(t)] || {}, rule = t.ruleTags || e.rule || {};
    if (e.hand && e.hand[g.id]) return { ids: pick(g, e.hand[g.id]), src: 'hand' };
    const r = pick(g, rule[g.id]); if (r.length) return { ids: r, src: 'rule' };
    const p = part || t, d = pick(g, (st.tagDefs || {})[p.category + SEP + (p.sub || '')]);
    return { ids: d, src: d.length ? 'cat' : '' };
  };
  // o mesmo para o movimento inteiro: junta as partes. mixed: as partes têm etiquetas diferentes
  T.ofMov = function (st, t, g, parts) {
    const L = (parts && parts.length ? parts : [t]).map(p => T.of(st, t, g, p)), ids = uniq(L.flatMap(x => x.ids));
    return { ids: g.tags.filter(x => ids.includes(x.id)).map(x => x.id), src: (L.find(x => x.src) || L[0]).src, mixed: L.some(x => x.ids.join() !== L[0].ids.join()) };
  };
  T.all = (st, t, parts) => T.groups(st).flatMap(g => T.ofMov(st, t, g, parts).ids.map(id => ({ g, t: g.tags.find(x => x.id === id) })));

  // ---------- movimentos ----------
  const tidy = (st, id) => { const e = st.tags[id]; if (!e) return; for (const k of ['hand', 'rule']) if (e[k] && !Object.keys(e[k]).length) delete e[k]; if (!e.hand && !e.rule) delete st.tags[id]; };
  // o que está posto à mão em cada parte das divisões: fn(parte, idDoMovimento)
  const eachPart = (st, fn) => { for (const [id, L] of Object.entries(st.splits || {})) for (const p of L) if (p.tags) fn(p, id); };
  const tidyPart = p => { if (p.tags && !Object.keys(p.tags).length) delete p.tags; };
  // só numa parte (a de índice i em st.splits[id]); ids = lista (vazia: sem etiqueta) ou null para seguir o movimento
  T.setPart = function (st, id, i, gid, ids) {
    const g = T.group(st, gid), p = ((st.splits || {})[id] || [])[i]; if (!g || !p) return;
    if (ids == null) { if (p.tags) delete p.tags[gid]; } else (p.tags || (p.tags = {}))[gid] = pick(g, ids); tidyPart(p);
  };
  // no movimento inteiro (as partes deixam de ter escolha própria nesse grupo).
  // ids = lista (vazia: sem etiqueta) ou null para voltar ao automático
  T.setHand = function (st, id, gid, ids) {
    const g = T.group(st, gid); if (!g) return; const e = st.tags[id] || (st.tags[id] = {}), h = e.hand || (e.hand = {});
    if (ids == null) delete h[gid]; else h[gid] = pick(g, ids); tidy(st, id);
    ((st.splits || {})[id] || []).forEach((p, i) => T.setPart(st, id, i, gid, null));
  };
  T.setRule = function (st, id, byGroup) { const e = st.tags[id] || (st.tags[id] = {}); e.rule = byGroup || {}; tidy(st, id); };
  T.forget = (st, id) => { if (st.tags) delete st.tags[id]; };
  // o que as regras (compiladas, por ordem) dizem de um movimento: juntam-se as etiquetas de todas as que correspondem;
  // num grupo de escolha única vence a primeira
  T.fromRules = function (st, rules, t) {
    const o = {};
    for (const r of rules) { if (!r.tags || !r.tags.length || !r.test(t)) continue;
      for (const id of r.tags) { const x = T.find(st, id); if (!x) continue; const L = o[x.g.id] || (o[x.g.id] = []); if (x.g.multi ? !L.includes(id) : !L.length) L.push(id); } }
    return o;
  };
  T.stored = (st, id) => ((st.tags || {})[id] || {}).rule || {};
  const sameTags = (a, b) => { const k = o => Object.keys(o).filter(g => o[g].length).sort().map(g => g + ':' + o[g].slice().sort().join()).join('|'); return k(a) === k(b); };
  T.same = sameTags;
  // muda alguma etiqueta que se veja no movimento, se as da regra passarem a ser nw?
  T.changes = function (st, t, nw) {
    if (sameTags(T.stored(st, t.id), nw)) return false;
    return T.groups(st).some(g => T.of(st, { ...t, ruleTags: T.stored(st, t.id) }, g).ids.join() !== T.of(st, { ...t, ruleTags: nw }, g).ids.join());
  };

  // ---------- gerir grupos e etiquetas ----------
  T.addGroup = function (st, o) { const g = { id: newId('g-'), name: String(o.name).trim(), multi: !!o.multi, inList: o.inList !== false, kinds: o.kinds === 'expense' ? 'expense' : 'all', tags: [] }; st.tagGroups.push(g); return g; };
  T.addTag = function (st, g, name, color) { const t = { id: newId('t-'), name: String(name).trim(), color: T.COLORS.includes(color) ? color : T.COLORS[g.tags.length % (T.COLORS.length - 1)] }; g.tags.push(t); return t; };
  T.byName = (g, n) => g.tags.find(t => t.name === n) || g.tags.find(t => norm(t.name) === norm(n)) || null;
  T.groupByName = (st, n) => T.groups(st).find(g => g.id === n || g.name === n) || T.groups(st).find(g => norm(g.name) === norm(n)) || null;
  T.move = function (L, i, d) { const j = i + d; if (i < 0 || j < 0 || j >= L.length) return false; [L[i], L[j]] = [L[j], L[i]]; return true; };
  // troca (ou tira, com to = null) uma etiqueta em todo o lado
  const swap = function (st, gid, from, to) {
    const f = L => uniq(L.flatMap(x => x === from ? (to ? [to] : []) : [x]));
    for (const id of Object.keys(st.tags)) { const e = st.tags[id];
      // tirada a última etiqueta posta à mão, o grupo volta ao automático
      for (const k of ['hand', 'rule']) if (e[k] && e[k][gid] && e[k][gid].includes(from)) { e[k][gid] = f(e[k][gid]); if (!e[k][gid].length) delete e[k][gid]; }
      tidy(st, id); }
    eachPart(st, p => { if (p.tags[gid] && p.tags[gid].includes(from)) { p.tags[gid] = f(p.tags[gid]); if (!p.tags[gid].length) delete p.tags[gid]; tidyPart(p); } });
    for (const k of Object.keys(st.tagDefs)) if (st.tagDefs[k].includes(from)) { st.tagDefs[k] = f(st.tagDefs[k]); if (!st.tagDefs[k].length) delete st.tagDefs[k]; }
    for (const r of st.rules || []) if (r.tags && r.tags.includes(from)) r.tags = f(r.tags);
    // etiqueta associada às subscrições (ver subs.js)
    if (st.subTag === from) st.subTag = to || '';
    // uma regra que só punha esta etiqueta deixa de fazer alguma coisa
    st.rules = (st.rules || []).filter(r => r.category || (r.tags && r.tags.length));
  };
  T.delTag = function (st, tid) { const x = T.find(st, tid); if (!x) return; swap(st, x.g.id, tid, null); x.g.tags.splice(x.g.tags.indexOf(x.t), 1); };
  T.mergeTag = function (st, from, to) { const a = T.find(st, from), b = T.find(st, to); if (!a || !b || a.g !== b.g || from === to) return false; swap(st, a.g.id, from, to); a.g.tags.splice(a.g.tags.indexOf(a.t), 1); return true; };
  T.delGroup = function (st, gid) { const g = T.group(st, gid); if (!g) return; for (const t of g.tags.slice()) T.delTag(st, t.id);
    for (const id of Object.keys(st.tags)) { for (const k of ['hand', 'rule']) if (st.tags[id][k]) delete st.tags[id][k][gid]; tidy(st, id); }
    eachPart(st, p => { delete p.tags[gid]; tidyPart(p); }); st.tagGroups.splice(st.tagGroups.indexOf(g), 1); };
  // onde uma etiqueta está em uso: à mão ou por regra em movimentos, em regras e em subcategorias
  T.usage = function (st, tid) {
    const o = { movs: 0, rules: 0, defs: 0 }, ids = new Set(), has = x => !!x && Object.values(x).some(L => L.includes(tid));
    for (const [id, e] of Object.entries(st.tags || {})) if (has(e.hand) || has(e.rule)) ids.add(id);
    eachPart(st, (p, id) => { if (has(p.tags)) ids.add(id); }); o.movs = ids.size;
    o.rules = (st.rules || []).filter(r => (r.tags || []).includes(tid)).length;
    o.defs = Object.values(st.tagDefs || {}).filter(L => L.includes(tid)).length;
    return o;
  };

  // ---------- por omissão (subcategoria → etiquetas) ----------
  T.setDef = function (st, cat, sub, ids) { const k = cat + SEP + (sub || ''); ids = uniq(ids || []).filter(id => T.find(st, id)); if (ids.length) st.tagDefs[k] = ids; else delete st.tagDefs[k]; };
  // sugestões para as subcategorias que existem e ainda não têm etiqueta desse grupo
  T.suggested = function (st) {
    const out = [];
    for (const c of st.cats || []) if (c.kind === 'expense') for (const s of c.subs) for (const [tid, L] of Object.entries(T.SUGGEST)) {
      if (!L.some(n => norm(n) === norm(s))) continue; const x = T.find(st, tid); if (!x) continue;
      if (!(st.tagDefs[c.name + SEP + s] || []).some(id => x.g.tags.some(t => t.id === id))) out.push({ category: c.name, sub: s, tag: tid }); }
    return out;
  };
  T.acceptSuggested = function (st) { const L = T.suggested(st); for (const x of L) T.setDef(st, x.category, x.sub, [...(st.tagDefs[x.category + SEP + x.sub] || []), x.tag]); st.tagDefsOk = true; return L.length; };
  // a categoria (ou subcategoria) mudou de nome; to = null quando foi apagada
  T.renameCat = function (st, from, to) { const D = st.tagDefs || {}; for (const k of Object.keys(D)) if (k.startsWith(from + SEP)) { const v = D[k]; delete D[k]; if (to != null) D[to + SEP + k.slice(from.length + 1)] = v; } };
  T.renameSub = function (st, cat, from, to) { const D = st.tagDefs || {}, k = cat + SEP + from; if (!D[k]) return; const v = D[k]; delete D[k]; if (to) D[cat + SEP + to] = v; };

  // ---------- totais ----------
  // soma por etiqueta de um grupo, do maior para o menor; id '' = sem etiqueta. rows = [{ t, parts: [{category, sub, amount}] }].
  // Num grupo de várias etiquetas, um movimento conta em cada uma das suas (a soma pode passar o total).
  T.totals = function (st, g, rows) {
    const m = new Map();
    for (const { t, parts } of rows) { const seen = new Set();
      for (const p of parts) for (const id of (x => x.length ? x : [''])(T.of(st, t, g, p).ids)) { const o = m.get(id) || { id, total: 0, n: 0 }; o.total += p.amount; if (!seen.has(id)) { seen.add(id); o.n++; } m.set(id, o); } }
    return [...m.values()].map(o => ({ ...o, name: o.id ? T.name(st, o.id) : 'Sem etiqueta', total: Math.round(o.total * 100) / 100 })).sort((a, b) => (!a.id - !b.id) || Math.abs(b.total) - Math.abs(a.total));
  };
  root.Tags = T;
  if (typeof module !== 'undefined') module.exports = T;
})(typeof window !== 'undefined' ? window : globalThis);
