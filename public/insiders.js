'use strict';
// Transações de insiders: administradores, diretores e quem tem mais de 10% de uma empresa cotada nos EUA entregam à SEC uma
// declaração (Form 4) até dois dias úteis depois. Aqui lê-se a lista de entregas, o XML de cada uma e fazem-se os totais.
(function (root) {
  const I = {}, DAY = 864e5, back = (d, n) => new Date(Date.parse(d) - n * DAY).toISOString().slice(0, 10);

  // resposta de /submissions → as declarações entregues desde esse dia, das mais recentes para as mais antigas
  I.filings = function (j, from) {
    const r = (j && j.filings && j.filings.recent) || {}, out = [];
    (r.form || []).forEach((form, i) => {
      const acc = r.accessionNumber[i], doc = String((r.primaryDocument || [])[i] || ''); if ((form !== '4' && form !== '4/A') || r.filingDate[i] < from || !/^\d{10}-\d\d-\d{6}$/.test(acc) || !/^([\w-]+\/)?[\w-][\w.-]*\.xml$/i.test(doc)) return;
      out.push({ acc, date: r.filingDate[i], doc, ...(form === '4/A' ? { amend: true } : {}) });   // doc traz a pasta da versão para ler no browser; o XML está sem ela
    });
    return out;
  };

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const text = s => String(s).replace(/<[^>]*>/g, ' ').replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, h, n) => { const c = d ? +d : h ? parseInt(h, 16) : 0; return c ? (c < 0x110000 ? String.fromCodePoint(c) : ' ') : ENT[n] || ' '; }).replace(/\s+/g, ' ').trim();
  const all = (s, t) => [...String(s).matchAll(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'g'))].map(m => m[1]), one = (s, t) => all(s, t)[0] || '';
  const val = (s, t) => text(one(one(s, t), 'value') || one(s, t)), yes = v => /^(1|true)$/i.test(v);
  const num = (s, t) => { const v = one(one(s, t), 'value'), n = parseFloat(text(v).replace(/,/g, '')); return v && Number.isFinite(n) ? n : null; };

  // a SEC escreve os nomes ao contrário e muitas vezes em maiúsculas: «DOE JANE A» → «Jane A Doe». Empresas e fundos ficam como estão
  I.person = function (s) {
    s = text(s); if (/\b(llc|l\.?l\.?p|l\.?p|inc|corp|ltd|limited|trust|fund|funds|partners|capital|holdings?|foundation|group|co|company|management|plc|ag|sa|n\.?v|gmbh|ventures?|investors?|associates|advisors?|estate)\b\.?/i.test(s)) return s;
    const T = s.replace(/,/g, ' ').split(/\s+/).filter(Boolean), end = []; while (T.length > 2 && /^(jr|sr|ii|iii|iv|md|phd)\.?$/i.test(T.at(-1))) end.unshift(T.pop());
    // apelidos de duas palavras: «VAN DYKE MARY» → «Mary Van Dyke»
    let n = 1; if (T.length > 2 && /^(van|von|de|da|do|dos|del|della|der|den|la|st\.?|mc)$/i.test(T[0])) n = T.length > 3 && /^(der|den|la|las|los)$/i.test(T[1]) ? 3 : 2;
    const nice = w => (w === w.toUpperCase() && w.length > 1 && !/^(II|III|IV)$/.test(w) ? w.toLowerCase().replace(/(^|[-'’.])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : w);
    return [...T.slice(n), ...T.slice(0, n), ...end].map(nice).join(' ');
  };
  const role = o => {
    const t = text(one(o, 'officerTitle')), rel = k => yes(text(one(o, k)));
    if (rel('isOfficer')) return /chief executive|\bCEO\b/i.test(t) ? 'CEO' : /chief financial|\bCFO\b/i.test(t) ? 'CFO' : t && !/see remarks/i.test(t) ? t.slice(0, 80) : 'dir';
    return rel('isDirector') ? 'adm' : rel('isTenPercentOwner') ? 'dez' : t && !/see remarks/i.test(t) ? t.slice(0, 80) : 'out';
  };
  // os cargos sem nome próprio na declaração
  I.ROLES = { dir: 'Direção executiva', adm: 'Conselho de administração', dez: 'Tem mais de 10%', out: 'Outro' };
  // códigos da SEC. Só P e S são decisões de comprar ou vender em bolsa
  I.KINDS = { P: 'Compra', S: 'Venda', A: 'Ações atribuídas', M: 'Opções convertidas', F: 'Retidas para impostos', G: 'Oferta', D: 'Devolvidas à empresa', J: 'Outra passagem' };
  const KIND = { X: 'M', O: 'M', C: 'M', E: 'J', H: 'J', I: 'J', L: 'J', W: 'J', Z: 'J', U: 'J', K: 'J', V: 'J' };

  // XML de uma declaração → transações em ações da empresa, uma por dia e por tipo (uma ordem costuma vir partida em muitas linhas):
  // { date, k, up, q, p, after, plan, who, ids, role }. up: recebeu ações; p: preço médio em dólares, ou null; after: com quantas ficou.
  // Uma empresa também entrega declarações sobre ações de outras: essas dão uma lista vazia. null: não se percebe
  I.parse = function (xml, cik) {
    const X = String(xml || ''); if (!/<ownershipDocument[\s>]/.test(X)) return null;
    if (+text(one(one(X, 'issuer'), 'issuerCik')) !== +cik) return [];
    const O = all(X, 'reportingOwner'), who = O.map(o => I.person(one(o, 'rptOwnerName'))).filter(Boolean), ids = O.map(o => +text(one(o, 'rptOwnerCik'))).filter(Boolean).sort((a, b) => a - b); if (!who.length) return null;
    const plan = yes(text(one(X, 'aff10b5One'))), tab = one(X, 'nonDerivativeTable'), held = new Map(), M = new Map();
    for (const m of tab.matchAll(/<nonDerivative(Transaction|Holding)(?:\s[^>]*)?>([\s\S]*?)<\/nonDerivative\1>/g)) {
      const s = m[2], a = num(s, 'sharesOwnedFollowingTransaction'), where = [val(s, 'securityTitle'), val(s, 'directOrIndirectOwnership'), val(s, 'natureOfOwnership')].join('|'); if (a != null) held.set(where, a); if (m[1] === 'Holding') continue;
      const date = val(s, 'transactionDate').slice(0, 10), c = text(one(s, 'transactionCode')), q = num(s, 'transactionShares'), p = num(s, 'transactionPricePerShare'), up = val(s, 'transactionAcquiredDisposedCode') === 'A';
      if (!/^\d{4}-\d\d-\d\d$/.test(date) || !(q > 0)) continue; const k = I.KINDS[c] ? c : KIND[c] || 'J', id = date + k + up, g = M.get(id) || { date, k, up, q: 0, v: 0, pq: 0 };
      g.q += q; if (p > 0) { g.v += p * q; g.pq += q; } M.set(id, g);
    }
    // do fim para o princípio, para saber com quantas ações ficou depois de cada uma
    const L = [...M.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)); let have = [...held.values()].reduce((s, v) => s + v, 0); const known = held.size > 0;
    for (const g of L.slice().reverse()) { g.after = known && have >= 0 ? have : null; have += g.up ? -g.q : g.q; }
    return L.map(g => ({ date: g.date, k: g.k, up: g.up, q: g.q, p: g.pq ? g.v / g.pq : null, after: g.after, plan: plan && (g.k === 'P' || g.k === 'S'), who: who[0] + (who.length > 1 ? ` +${who.length - 1}` : ''), ids, role: role(O[0]) }));
  };

  // junta as declarações: [{ acc, date, doc, tx }] → transações com { id, acc, filed, doc }, das mais recentes para as mais antigas.
  // Uma correção (amend) tira a transação que corrige; a mesma transação entregue por duas entidades do mesmo grupo conta uma vez
  I.merge = function (list, from = '') {
    const out = [], near = (a, b) => a != null && b != null && Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a));
    for (const f of (list || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.acc < b.acc ? -1 : 1))) for (const [n, t] of (f.tx || []).entries()) {
      const same = (o, x) => o.date === x.date && o.k === x.k && o.up === x.up, twin = out.findIndex(o => o.acc !== f.acc && same(o, t) && (f.amend ? o.ids.some(i => t.ids.includes(i)) && (near(o.q, t.q) || near(o.p, t.p)) : t.p > 0 && near(o.q, t.q) && near(o.p, t.p) && near(o.after, t.after) && !o.ids.some(i => t.ids.includes(i))));
      if (twin >= 0) { if (!f.amend) continue; out.splice(twin, 1); }
      if (t.date >= from) out.push({ ...t, id: f.acc + '-' + n, acc: f.acc, filed: f.date, doc: f.doc, ...(f.amend ? { amend: true } : {}) });
    }
    return out.sort((a, b) => (a.date > b.date ? -1 : a.date < b.date ? 1 : a.filed > b.filed ? -1 : a.filed < b.filed ? 1 : 0));
  };
  // ações e preços à escala de hoje, depois de desdobramentos: splits = [[dia, quantas por cada uma]]
  I.adjust = (L, splits) => (splits && splits.length ? L.map(t => { let k = 1; for (const [d, r] of splits) if (d > t.filed && r > 0) k *= r; return k === 1 ? t : { ...t, q: t.q * k, p: t.p == null ? null : t.p / k, after: t.after == null ? null : t.after * k }; }) : L);
  I.market = t => t.k === 'P' || t.k === 'S';
  I.value = t => (t.p == null ? null : t.p * t.q);
  // que parte do que tinha foi vendida, ou quanto aumentou. null se não se sabe ou se não tinha nenhuma
  I.share = t => { if (t.after == null) return null; const had = t.k === 'P' ? t.after - t.q : t.after + t.q; return had > 0 ? t.q / had : null; };
  I.since = (now, months) => { const d = new Date(now + 'T00:00:00Z'), day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - months); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.toISOString().slice(0, 10); };
  // totais das compras e vendas em bolsa
  I.totals = function (L) {
    const sum = f => { const X = L.filter(f); return { n: X.length, v: X.reduce((s, t) => s + (I.value(t) || 0), 0), who: new Set(X.map(t => t.ids.join())).size }; };
    const sold = t => I.market(t) && !t.up;
    return { buy: sum(t => t.k === 'P'), sell: sum(sold), free: sum(t => sold(t) && !t.plan) };
  };
  I.WINDOW = 370; I.from = now => back(now, I.WINDOW);
  // página da SEC onde se lê a declaração
  I.link = (cik, t) => `https://www.sec.gov/Archives/edgar/data/${+cik}/${t.acc.replace(/-/g, '')}/${t.doc}`;
  if (typeof module !== 'undefined' && module.exports) module.exports = I; else root.Insiders = I;
})(typeof self !== 'undefined' ? self : this);
