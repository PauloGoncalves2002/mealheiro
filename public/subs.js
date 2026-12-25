// Subscrições, partilhadas pela página e pelo servidor MCP. Precisa de tags.js.
//
// Uma subscrição é um conjunto de despesas com a etiqueta escolhida em st.subTag, da mesma empresa e com um ritmo
// (mensal, trimestral, semestral ou anual). A etiqueta vem das regras ou é posta à mão; aqui só se junta e se faz contas.
//   st.subTag = etiqueta associada (pode estar vazia: não há lista até se escolher uma)
//   st.subs   = { on, noSug, fix: { id: { name, period, ended, into } }, ignored: [{ key, amount, name }] }
//               ended = data em que foi dada como terminada; um pagamento depois disso volta a ativá-la
(function (root) {
  const T = typeof require !== 'undefined' && typeof module !== 'undefined' ? require('./tags.js') : root.Tags;
  const S = {};
  S.PERIODS = { m: ['Mensal', 1], q: ['Trimestral', 3], s: ['Semestral', 6], y: ['Anual', 12] };
  const DAY = 864e5, norm = x => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const r2 = v => Math.round(v * 100) / 100, days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
  const median = L => { const s = L.slice().sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
  // a mesma data daqui a n meses (31 de janeiro + 1 mês = último dia de fevereiro)
  S.addMonths = function (d, n) { const [y, m, dd] = d.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)); return new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(dd, last.getUTCDate()))).toISOString().slice(0, 10); };

  S.ensure = function (st) {
    const s = st.subs && typeof st.subs === 'object' && !Array.isArray(st.subs) ? st.subs : (st.subs = {});
    if (!s.fix || typeof s.fix !== 'object') s.fix = {}; if (!Array.isArray(s.ignored)) s.ignored = []; if (typeof st.subTag !== 'string') st.subTag = '';
    return st;
  };
  // on: ligadas nas Definições; tag: a etiqueta associada, ou null se falta escolher (ou foi apagada)
  S.status = function (st) { const tag = st.subTag ? T.find(st, st.subTag) : null, on = !!(st.subs && st.subs.on); return { on, tag, ok: on && !!tag, suggest: on && !!tag && !(st.subs && st.subs.noSug) }; };

  // ---------- nome da empresa ----------
  // tira o que os bancos juntam à volta do nome: tipo de operação, cartão, datas, referências, «PAYPAL *», «www», «.com»
  const NOISE = new Set('compra compras pagamento pag pagto pgto debito direto directo dd deb cartao card visa mastercard pos online ref referencia payment purchase recorrente subscricao subscription www http https com pt net org inc ltd lda sa gmbh bv eur usd gbp de da do e em no na contactless paypal pp'.split(' '));
  S.noise = w => NOISE.has(w);
  const words = s => norm(s).replace(/^.*\bpaypal\s*\*\s*/, '').split(/[^a-z0-9]+/).filter(w => w && !NOISE.has(w) && !/\d{3,}|^\d+$|^x{2,}/.test(w));
  S.keyOf = function (t) { let w = words(t.desc); if (!w.length) w = words(t.counterparty); if (!w.length) w = words(t.memo); return w.slice(0, 3).join(' ') || norm(t.desc).slice(0, 24); };
  // nomes cortados pelo banco: «netflix amst» e «netflix amsterdam» são o mesmo. Um nome curto só junta os compridos se
  // houver um único seguimento («google» não junta «google one» e «google play»)
  const joinKeys = function (keys) {
    const L = [...new Set(keys)].sort((a, b) => a.length - b.length), to = {};
    for (const k of L) to[k] = k;
    for (const b of L) { if (b.length < 5) continue; const ext = L.filter(k => k !== b && k.startsWith(b)); if (!ext.length) continue;
      const long = ext.at(-1); if (ext.every(k => long.startsWith(k))) for (const k of ext) if (to[k] === k) to[k] = to[b]; }
    return to;
  };
  const nice = k => k.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

  // ---------- séries ----------
  // pagamentos da mesma empresa separados em séries: a mesma empresa pode cobrar duas coisas diferentes. Um pagamento
  // continua a série de valor mais parecido que já não teve pagamento há pelo menos 20 dias
  const near = (a, b) => Math.abs(a - b) <= Math.max(1, Math.max(a, b) * 0.35);
  function series(rows) {
    const out = [];
    for (const r of rows.slice().sort((a, b) => a.date.localeCompare(b.date))) {
      const free = out.filter(s => days(s.at(-1).date, r.date) >= 20), fit = free.filter(s => near(s.at(-1).amount, r.amount)).sort((a, b) => Math.abs(a.at(-1).amount - r.amount) - Math.abs(b.at(-1).amount - r.amount))[0];
      // passou de mensal para anual (ou ao contrário): o valor salta, mas é a única que a empresa cobra
      const jump = !fit && out.length === 1 && free.length === 1 && ((x => (x >= 5 && x <= 13) || (x <= 0.2 && x >= 0.07))(r.amount / out[0].at(-1).amount)) ? out[0] : null;
      if (fit || jump) (fit || jump).push(r); else out.push([r]);
    }
    return out;
  }
  const byGap = g => g <= 45 ? 'm' : g <= 135 ? 'q' : g <= 270 ? 's' : 'y';
  // período pelo intervalo entre pagamentos, desde a última vez que o valor saltou. sure = false: só um pagamento
  function periodOf(L, today) {
    let i = L.length - 1; while (i > 0) { const x = L[i].amount / L[i - 1].amount; if (x >= 5 || x <= 0.2) break; i--; }
    const seg = L.slice(i), gaps = seg.slice(1).map((r, k) => days(seg[k].date, r.date)).slice(-4);
    if (gaps.length) return { period: byGap(median(gaps)), sure: true, seg };
    if (i > 0) return { period: L[i].amount > L[i - 1].amount ? 'y' : 'm', sure: true, seg };
    return { period: days(L[0].date, today) > 45 ? 'y' : 'm', sure: false, seg };
  }
  // tudo o que a página mostra de uma série
  function info(id, key, L, fix, today) {
    const P = periodOf(L, today), period = fix.period && S.PERIODS[fix.period] ? fix.period : P.period, n = S.PERIODS[period][1], last = L.at(-1), next = S.addMonths(last.date, n);
    const seg = P.seg; let j = seg.length - 1; while (j > 0 && seg[j - 1].amount >= last.amount * 0.95) j--;
    // subida de preço: mais de 5% (o câmbio mexe menos do que isso) e recente
    const rise = j > 0 && last.amount - seg[j - 1].amount > 0.2 && days(seg[j].date, today) <= (n === 1 ? 120 : 366) ? { from: seg[j - 1].amount, to: last.amount, date: seg[j].date } : null;
    const byHand = !!(fix.ended && last.date <= fix.ended), late = days(next, today) > (n === 1 ? 20 : 45);
    return { id, key, name: fix.name || nice(key), period, sure: P.sure || !!fix.period, amount: r2(last.amount), monthly: r2(last.amount / n), yearly: r2(last.amount / n * 12), next, last: last.date, first: L[0].date, n: L.length,
      paid: r2(L.reduce((s, r) => s + r.amount, 0)), account: last.account || '', rise, ended: byHand ? 'hand' : late ? 'late' : '', ids: L.map(r => r.id) };
  }
  // Identificador de uma série: empresa e primeiro valor cobrado. Não muda quando a mesma empresa passa a ter outra
  // série, nem com subidas de preço. Se entrar um extrato mais antigo e o primeiro valor for outro, uma empresa só com
  // uma série fica com a correção que já tinha
  function ids(k, L, fix) {
    const seen = {}, mine = Object.keys(fix).filter(id => id.slice(0, id.lastIndexOf('@')) === k);
    return L.map(s => { const a = k + '@' + Math.round(s[0].amount), n = seen[a] = (seen[a] || 0) + 1; let id = n > 1 ? a + '.' + n : a; if (!fix[id] && L.length === 1 && mine.length === 1) id = mine[0]; return { id, s }; });
  }
  // movs = movimentos com data, valor, descrição e classificação; partsOf(t) = partes de um movimento dividido, ou null
  const rowOf = t => ({ id: t.id, date: t.date, amount: -t.amount, desc: t.desc || '', counterparty: t.counterparty, memo: t.memo, account: t.account, t });
  const split = (rows, fix) => { const to = joinKeys(rows.map(S.keyOf)), by = {}; for (const r of rows) { const k = to[S.keyOf(r)]; (by[k] || (by[k] = [])).push(r); } return Object.entries(by).flatMap(([k, L]) => ids(k, series(L), fix || {}).map(x => ({ ...x, key: k, rows: x.s, all: L }))); };
  S.list = function (st, movs, partsOf, today) {
    const q = S.status(st); if (!q.tag) return [];
    const fix = (st.subs && st.subs.fix) || {}, rows = movs.filter(t => t.kind === 'expense' && t.amount < 0 && T.ofMov(st, t, q.tag.g, partsOf(t)).ids.includes(st.subTag)).map(rowOf), L = split(rows, fix), by = new Map(L.map(s => [s.id, s]));
    // juntas à mão: os pagamentos de uma passam para a outra
    const top = id => { const seen = new Set(); while (fix[id] && fix[id].into && by.has(fix[id].into) && !seen.has(id)) { seen.add(id); id = fix[id].into; } return id; };
    const g = {}; for (const s of L) { const id = top(s.id); (g[id] || (g[id] = { rows: [], from: [] })).rows.push(...s.rows); if (id !== s.id) g[id].from.push(s.id); }
    return Object.entries(g).map(([id, x]) => ({ ...info(id, by.get(id).key, x.rows.sort((a, b) => a.date.localeCompare(b.date)), fix[id] || {}, today), merged: x.from })).sort((a, b) => b.monthly - a.monthly || a.name.localeCompare(b.name));
  };
  // totais das que estão ativas. aside = o que convém pôr de parte por mês para as que não são mensais
  S.totals = function (L) {
    const A = L.filter(x => !x.ended), sum = (F, k) => r2(F.reduce((s, x) => s + x.amount / S.PERIODS[x.period][1], 0) * (k || 1)), M = A.filter(x => x.period === 'm'), O = A.filter(x => x.period !== 'm');
    return { month: sum(A), year: sum(A, 12), monthly: sum(M), other: sum(O), otherYear: sum(O, 12), n: A.length, nMonthly: M.length, nOther: O.length };
  };

  // ---------- sugestões ----------
  const stable = (L, tol) => L.slice(1).filter((r, i) => Math.abs(r.amount - L[i].amount) > Math.max(0.3, L[i].amount * tol)).length;
  const dayGap = (a, b) => { const d = Math.abs(+a.slice(8) - +b.slice(8)); return Math.min(d, 31 - d); };
  // pagamentos sem a etiqueta que parecem uma subscrição: 3 meses seguidos ou 2 anos seguidos, com valor parecido
  S.suggest = function (st, movs, partsOf, today) {
    const q = S.status(st); if (!q.suggest) return []; const g = q.tag.g, ign = (st.subs && st.subs.ignored) || [], out = [];
    // ficam de fora os que já têm a etiqueta e aqueles em que, à mão, se escolheu outra coisa nesse grupo
    const rows = movs.filter(t => t.kind === 'expense' && t.amount < 0 && (x => !x.ids.includes(st.subTag) && x.src !== 'hand')(T.ofMov(st, t, g, partsOf(t)))).map(rowOf);
    for (const s of split(rows)) {
      const L = s.rows, P = periodOf(L, today), seg = P.seg, gaps = seg.slice(1).map((r, i) => days(seg[i].date, r.date)); let ok = false;
      const since = s.all.filter(r => r.date >= seg[0].date), alone = seg.length >= since.length * 0.4; // senão é uma loja onde se vai muitas vezes, e o critério aperta
      if (P.period === 'm' && seg.length >= 3) { const odd = gaps.filter(d => d < 24 || d > 37).length;
        const jumps = stable(seg, alone ? 0.04 : 0.015), same = seg.every(r => dayGap(r.date, seg.at(-1).date) <= 5);
        ok = odd <= Math.floor(seg.length / 6) && same && jumps <= (alone ? Math.max(seg.length >= 4 ? 1 : 0, Math.floor(seg.length / 6)) : 0); }
      else if (P.period === 'y' && seg.length >= 2) ok = alone && gaps.every(d => d >= 350 && d <= 380);
      if (!ok) continue; const x = info(s.id, s.key, L, {}, today); if (x.ended) continue;
      if (ign.some(i => i.key === s.key && near(i.amount, x.amount))) continue;
      out.push({ ...x, rule: ruleFor(st, s, rows) });
    }
    return out.sort((a, b) => b.monthly - a.monthly);
  };
  // texto comum a todas as descrições (para a condição «contém»)
  function common(L) {
    let best = L[0]; for (const s of L.slice(1)) { let b = ''; for (let i = 0; i < best.length; i++) for (let j = i + b.length + 1; j <= best.length; j++) { const c = best.slice(i, j); if (s.includes(c)) b = c; else break; } best = b; }
    return best.replace(/^[^a-z]+|[^a-z]+$/g, '');
  }
  // regra que põe a etiqueta nestes pagamentos. Se a mesma empresa cobra outras coisas, junta o valor ou o dia do mês
  function ruleFor(st, s, rows) {
    const D = [...new Set(s.rows.map(r => norm([r.desc, r.counterparty, r.memo].filter(Boolean).join(' ')).replace(/^.*\bpaypal\s*\*\s*/, '')))].slice(0, 30), txt = [common(D), ...s.key.split(' ').sort((a, b) => b.length - a.length)].find(x => x.length >= 4 && s.key.split(' ').some(w => x.includes(w.slice(0, 4)))) || s.key;
    const conds = [{ f: 'text', op: 'contains', v: [txt] }, { f: 'dir', op: 'out', v: [] }], mine = new Set(s.rows.map(r => r.id)), oth = rows.filter(r => !mine.has(r.id) && norm([r.desc, r.counterparty, r.memo].filter(Boolean).join(' ')).includes(txt));
    if (oth.length) {
      const A = s.rows.map(r => r.amount), lo = Math.min(...A), hi = Math.max(...A), under = oth.map(r => r.amount).filter(v => v < lo), over = oth.map(r => r.amount).filter(v => v > hi);
      if (under.length + over.length === oth.length) { const a = under.length ? Math.max(lo * 0.8, (lo + Math.max(...under)) / 2) : lo * 0.8, b = over.length ? Math.min(hi * 1.3, (hi + Math.min(...over)) / 2) : hi * 1.3; conds.push({ f: 'abs', op: 'between', v: [a.toFixed(2), b.toFixed(2)] }); }
      else { const d = s.rows.map(r => +r.date.slice(8)); conds.push({ f: 'day', op: 'between', v: [String(Math.max(1, Math.min(...d) - 2)), String(Math.min(31, Math.max(...d) + 2))] }); }
    }
    return { name: 'Subscrição: ' + nice(s.key), on: true, match: 'all', conds, category: '', sub: '', kind: 'expense', tags: [st.subTag] };
  }
  S.ignore = function (st, x) { S.ensure(st); st.subs.ignored.push({ key: x.key, amount: x.amount, name: x.name }); };
  // guarda uma correção e apaga as vazias
  S.setFix = function (st, id, o) { S.ensure(st); const f = Object.assign({}, st.subs.fix[id], o); for (const k of Object.keys(f)) if (!f[k]) delete f[k]; if (Object.keys(f).length) st.subs.fix[id] = f; else delete st.subs.fix[id]; };

  root.Subs = S;
  if (typeof module !== 'undefined') module.exports = S;
})(typeof window !== 'undefined' ? window : globalThis);
