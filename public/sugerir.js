// Sugerir uma regra quando se muda a categoria de um movimento à mão: que texto procurar e que movimentos apanha. Precisa de
// subs.js (nome da empresa). As contas das regras (condições, quem ganha) são de quem chama.
//   st.ruleSug = { off, ignored: [textos] }: sugestões desligadas, e os textos para que não se quer sugestão
(function (root) {
  const SB = typeof require !== 'undefined' && typeof module !== 'undefined' ? require('./subs.js') : root.Subs;
  const G = {}, norm = x => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  G.ensure = function (st) {
    const s = st.ruleSug && typeof st.ruleSug === 'object' && !Array.isArray(st.ruleSug) ? st.ruleSug : (st.ruleSug = {});
    if (!Array.isArray(s.ignored)) s.ignored = []; return st;
  };
  const textOf = t => norm([t.desc, t.counterparty, t.memo].filter(Boolean).join(' '));
  // palavras das transferências: o que vem a seguir costuma ser o nome de uma pessoa, e só o primeiro nome apanhava gente a mais
  // i18n:off
  const TRANSF = new Set('transferencia transferencias transf trf tfi mbway mb way sepa imediata instantanea credito para p ordem emitida recebida'.split(' '));
  // i18n:on
  // textos a procurar num movimento, do mais curto ao mais comprido (até três palavras, sem o que o banco junta à volta).
  // São pedaços seguidos do texto, para servirem na condição «contém»
  G.texts = function (t) {
    for (const f of [t.desc, t.counterparty, t.memo]) {
      const s = norm(f), from = (/^.*\bpaypal\s*\*\s*/.exec(s) || [''])[0].length, out = []; let a = -1, n = 0, transf = false;
      for (const m of s.slice(from).matchAll(/[a-z0-9]+/g)) {
        const w = m[0], ref = /\d{3,}|^\d+$|^x{2,}/.test(w), skip = SB.noise(w) || TRANSF.has(w);
        if (ref || skip) { if (TRANSF.has(w)) transf = true; if (ref && n) break; continue; }   // uma referência muda de movimento para movimento
        if (a < 0) a = from + m.index; n++;
        if (n > 1 || !transf) out.push(s.slice(a, from + m.index + w.length)); if (n === 3) break;
      }
      const L = out.filter(x => x.length >= 3); if (L.length) return L;
    }
    return [];
  };
  // um texto muito curto só serve se for sempre uma palavra inteira («nos» não pode apanhar «menos»)
  const whole = (txt, s) => new RegExp('(^|[^a-z0-9])' + txt.replace(/[^a-z0-9]/g, '\\$&') + '($|[^a-z0-9])').test(s);
  const nice = s => s.replace(/(^|[^a-z0-9])([a-z])/g, (m, a, b) => a + b.toUpperCase());

  // src = movimentos acabados de mudar (já com a classificação nova); movs = todos; o = { compile, rules (já compiladas), by(regras, t) }.
  // Devolve null, ou { category, sub, kind, opts: [{ text, rule, rows, other }] }, do texto que apanha menos para o que apanha mais.
  // rows = os outros movimentos que a regra apanha; other = quantos deles estão, à mão, noutra categoria
  G.find = function (st, movs, src, o) {
    const g = st.ruleSug || {}, t0 = src[0]; if (g.off || !t0) return null;
    const { category, sub, kind } = t0, same = t => t.category === category && (t.sub || '') === (sub || ''), out = t0.amount < 0;
    // «Sem categoria» não é uma escolha, e nos movimentos com categoria do extrato ou com abate as regras não mandam
    if (!category || (category === 'Outros' && sub === 'Sem categoria')) return null;
    const free = t => !t.hint && !(st.offsets || {})[t.id];
    if (!src.every(t => same(t) && t.kind === kind && (t.amount < 0) === out && free(t))) return null;
    const r0 = src.map(t => o.by(o.rules, t)); if (r0.every(r => r.category === category && (r.sub || '') === (sub || '') && r.kind === kind)) return null;
    const ids = new Set(src.map(t => t.id)), txt0 = textOf(t0); if ((g.ignored || []).some(x => whole(x, txt0))) return null;
    const hand = t => { const v = (st.overrides || {})[t.id]; return !!v && !v.auto; }, opts = [];
    for (const text of G.texts(t0).reverse()) {
      const rule = { name: nice(text), on: true, match: 'all', conds: [{ f: 'text', op: 'contains', v: [text] }, { f: 'dir', op: out ? 'out' : 'in', v: [] }], category, sub: sub || '', kind }, c = o.compile(rule);
      if (!c || !src.every(c.test)) continue;
      const rows = movs.filter(t => !ids.has(t.id) && free(t) && c.test(t)); if (!rows.length || (opts.length && opts.at(-1).rows.length === rows.length)) continue;
      if (text.length < 4 && ![...src, ...rows].every(t => whole(text, textOf(t)))) continue;
      // na mesma loja já se escolheram à mão outras categorias, tantas vezes como esta: não há uma regra que sirva
      const H = rows.filter(hand), other = H.filter(t => !same(t)).length; if (other >= H.length - other + src.length) continue;
      opts.push({ text, rule, rows, other });
    }
    return opts.length ? { category, sub: sub || '', kind, opts } : null;
  };
  G.ignore = function (st, text) { G.ensure(st); if (!st.ruleSug.ignored.includes(text)) st.ruleSug.ignored.push(text); };

  root.Sugerir = G;
  if (typeof module !== 'undefined') module.exports = G;
})(typeof window !== 'undefined' ? window : globalThis);
