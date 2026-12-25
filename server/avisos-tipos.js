'use strict';
// Tipos de aviso que se descrevem todos aqui: a central (server/alerts.js) corre-os e a página desenha-os a partir desta lista.
// Para juntar um tipo novo basta uma entrada (ver «Avisos» no AGENTS.md):
//   sec      grupo na página: meus, contas, subs, pat, inv ou sis (nomes em public/avisos.js)
//   group    canal do Android: contas, orcamentos, investimentos ou sistema
//   p        página que o aviso abre
//   title, text   nome e explicação, em Definições › Avisos
//   def      { on, level, … } de origem, com os valores das opções. Os canais vêm todos ligados
//   opts     opções: [{ k, type: 'num' | 'flag' | 'sel' | 'cat' | 'rules', text, suf, min, max, vals }]. suf: 'ccy' põe a moeda base
//   needs    o que pede à rede: 'quotes' (de hora a hora), 'cal' (uma vez por dia), 'links' (ligações aos bancos) ou 'news' (insiders e
//            grandes investidores, de três em três horas)
//   run(c, state, k)   devolve { state, events }. state é null à primeira vez, que só serve de ponto de partida e não avisa; k são as
//            opções. Cada evento leva só dados: { ref, name, … }. ref diz a que é que pertence, para se poder calar só isso
//   say(e, hide, m)    { title, body } em português. hide: sem os valores das contas; m(v, casas) escreve dinheiro
//   sample   um evento inventado, para «Experimentar»
// c: { st, movs, P (carteira), parts(t), today, now, base, values() (contas), quotes, cal, links, news }
const Subs = require('../public/subs.js');
const Goals = require('../public/objetivos.js');
const Prev = require('../public/prev.js');
const Marcos = require('../public/marcos.js');
const Invest = require('../public/invest.js');
const Widget = require('./widget.js');
const Nov = require('./novidades.js');
const Ins = require('../public/insiders.js');
const crypto = require('node:crypto');

const DAY = 864e5, r2 = v => Math.round(v * 100) / 100, days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY), plus = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const dm = d => `${+d.slice(8, 10)}/${+d.slice(5, 7)}`, when = n => (n <= 0 ? 'hoje' : n === 1 ? 'amanhã' : `daqui a ${n} dias`), pct = v => String(Math.round(Math.abs(v) * 1000) / 10).replace('.', ',');
const accName = (st, id) => ((st.accounts || []).find(a => a.id === id) || {}).name || '';

// Movimentos novos que interessam (test). Só se guardam os ids do último mês: um extrato antigo não é novidade
const RECENT = 31;
function fresh(c, state, sig, test, make) {
  const from = plus(c.today, -RECENT), L = c.movs.filter(t => t.date >= from && t.date <= c.today && test(t)), old = state && state.sig === sig ? new Set(state.ids) : null;
  return { state: { sig, ids: L.map(t => t.id) }, events: old ? L.filter(t => !old.has(t.id)).map(make) : [] };
}
// Coisas com data marcada: avisa uma vez por data. L: [{ id, date, ev }]
function dated(c, state, L, before) {
  const next = {}, events = [];
  for (const x of L) { const n = days(c.today, x.date); if (n < 0 || n > before) continue; next[x.id + '|' + x.date] = 1; if (state && !state[x.id + '|' + x.date]) events.push({ ...x.ev, date: x.date, n }); }
  return { state: next, events };
}
// Coisas com um estado: avisa quando muda para um que interessa. L: [{ id, s, ev }], s vazio é «nada a dizer». month (AAAA-MM): o mesmo
// estado da mesma coisa só avisa uma vez por mês, para o que anda à volta do limite. O que é novo na lista começa do ponto em que está
function phased(state, L, month) {
  const next = {}, events = [];
  for (const x of L) {
    const was = state && state[x.id], said = (was && was.said) || {}; next[x.id] = { s: x.s, said };
    if (!was || !x.s || was.s === x.s) { if (!was && x.s && month) said[x.s] = month; continue; }
    if (month && said[x.s] === month) continue; if (month) said[x.s] = month; events.push({ ...x.ev, s: x.s });
  }
  return { state: next, events };
}
const subsOf = c => (Subs.status(c.st).ok ? Subs.list(c.st, c.movs, c.parts, c.today) : []);

// Declarações à SEC. Cada empresa tem o seu ponto de partida, a primeira vez que se lê até ao fim; o que ainda não se leu fica como estava.
// list(empresa): [{ id, d (dia da entrega), … }] ou null; ok: se interessa. O estado guarda também as que não interessam
const firms = (c, k) => c.news.companies.filter(x => x.held || k.watch), usd = v => (v >= 1e6 ? (v / 1e6).toLocaleString('pt-PT', { maximumFractionDigits: 1 }) + ' M US$' : Math.round(v).toLocaleString('pt-PT') + ' US$');
function filed(c, state, k, list, ok) {
  const next = {}, events = [], from = plus(c.today, -RECENT);
  for (const x of firms(c, k)) {
    const was = state && state[x.sym], L = list(x); if (!L) { if (was) next[x.sym] = was; continue; }
    const now = L.filter(f => f.d >= from); next[x.sym] = now.map(f => f.id); if (was) for (const f of now) if (!was.includes(f.id) && !f.amend && ok(f)) events.push({ ...f, id: undefined, ref: x.sym, sym: x.sym, name: x.name });
  }
  return { state: next, events };
}
const job = r => (Ins.ROLES[r] ? Ins.ROLES[r].toLowerCase() : r), DID = [['new', 'Entrou em'], ['up', 'Reforçou'], ['down', 'Reduziu'], ['out', 'Vendeu tudo de']], WATCHED = { k: 'watch', type: 'flag', text: 'Também a watchlist' };

// ---------- avisos à medida ----------
// o que uma regra pode vigiar: ref é a conta, a categoria ou o texto, ops os sentidos possíveis e int se o valor é em dias
const WATCH = { saldo: { ops: ['below', 'above'] }, patrimonio: { ops: ['below', 'above'] }, gasto: { ops: ['above'] }, mov: { ops: ['above'] }, parado: { ops: ['above'], int: true } }, MAX_RULES = 20;
const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
// deita fora o que não faz sentido em vez de recusar tudo
const cleanRules = L => L.slice(0, MAX_RULES).filter(r => r && Object.hasOwn(WATCH, String(r.f))).map(r => {
  const W = WATCH[r.f], v = +r.v; return { id: /^m[0-9a-f]{8}$/.test(r.id) ? r.id : 'm' + crypto.randomBytes(4).toString('hex'), f: r.f, ref: r.f === 'patrimonio' ? '' : text(r.ref, 80), op: W.ops.includes(r.op) ? r.op : W.ops[0], v: Number.isFinite(v) && Math.abs(v) <= 1e9 ? (W.int ? Math.min(365, Math.max(1, Math.round(v))) : r2(v)) : 0 };
}).filter((r, i, A) => (r.ref || !['saldo', 'mov', 'parado'].includes(r.f)) && A.findIndex(x => x.id === r.id) === i);
const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function custom(c, state, k) {
  const next = {}, events = [], month = c.today.slice(0, 7); let vals; const acc = id => (vals = vals || c.values()).find(a => a.id === id);
  for (const r of k.list) {
    const sig = [r.f, r.ref, r.op, r.v].join('|'), old = state && state[r.id], was = old && old.sig === sig ? old.st : null, ev = { ref: r.id, name: r.f === 'patrimonio' ? 'Património' : r.f === 'gasto' ? r.ref || 'Todas as despesas' : r.ref, f: r.f, op: r.op, max: r.v, ccy: c.base }; let res;
    if (r.f === 'mov') { const q = plain(r.ref); res = fresh(c, was, sig, t => Math.abs(t.amount) >= r.v && plain(`${t.counterparty || ''} ${t.desc || ''}`).includes(q), t => ({ ...ev, what: String(t.counterparty || t.desc || '').slice(0, 60), v: t.amount, date: t.date })); }
    else {
      let v = null, s = 'on', what = '';
      if (r.f === 'saldo') { const a = acc(r.ref); if (a) { v = a.valor; what = a.nome; } }
      else if (r.f === 'patrimonio') { acc(''); v = r2(vals.filter(a => !a.escondida).reduce((n, a) => n + (a.valor || 0), 0)); }
      else if (r.f === 'gasto') { v = 0; for (const t of c.movs) if (t.kind === 'expense' && t.date.slice(0, 7) === month && t.date <= c.today) for (const p of t.parts || [t]) if (!r.ref || p.category === r.ref) v -= p.amount; v = r2(v); s = month; if (r.ref) ev.cat = r.ref; }
      else { const last = c.movs.reduce((d, t) => (t.acc === r.ref && t.date > d && t.date <= c.today ? t.date : d), ''); if (last) { v = days(last, c.today); s = last; what = accName(c.st, r.ref); } }
      if (v == null) { if (old) next[r.id] = old; continue; }   // a conta já não existe ou ainda não tem nada
      res = phased(was, [{ id: 'x', s: (r.op === 'below' ? v < r.v : v > r.v) ? s : '', ev: { ...ev, ...(what ? { what, name: what } : {}), v } }]);
    }
    next[r.id] = { sig, st: res.state }; events.push(...res.events);
  }
  return { state: next, events };
}
function sayCustom(e, hide, m) {
  const lim = hide ? '' : m(e.max), low = e.op === 'below', T = (title, body) => ({ title, body });
  return e.f === 'saldo' ? T(`${e.what}: saldo ${low ? 'abaixo' : 'acima'} do valor que escolheste`, hide ? 'Vê o saldo na app.' : `Está em ${m(e.v)} e o teu limite é ${lim}.`)
    : e.f === 'patrimonio' ? T(low ? 'Património abaixo do valor que escolheste' : 'Património acima do valor que escolheste', hide ? 'Vê o valor na app.' : `Está em ${m(e.v)} e o teu limite é ${lim}.`)
      : e.f === 'gasto' ? T(e.cat ? `${e.cat}: gastaste mais do que o valor que escolheste` : 'Gastaste mais do que o valor que escolheste', hide ? 'Vê os gastos deste mês na app.' : `Vais em ${m(e.v)} este mês e o teu limite é ${lim}.`)
        : e.f === 'mov' ? T(`Movimento novo: ${e.what || 'sem descrição'}`, hide ? `A ${dm(e.date)}.` : `${m(e.v)} a ${dm(e.date)}.`)
          : T(`${e.what}: sem movimentos há ${e.v === 1 ? '1 dia' : `${e.v} dias`}`, 'Pode faltar importar um extrato.');
}

module.exports = {
  medida: {
    sec: 'meus', group: 'contas', p: '/resumo', title: 'Avisos à medida', text: 'Escolhes o que vigiar e a partir de que valor. Avisa quando passar a ser verdade.',
    def: { on: true, level: 'normal', list: [] }, opts: [{ k: 'list', type: 'rules', text: 'Avisa-me quando', clean: cleanRules }],
    run: custom, say: sayCustom, sample: { f: 'saldo', op: 'below', what: 'Conta à ordem', v: 80, max: 100, ccy: 'EUR' },
  },
  grande: {
    sec: 'contas', group: 'contas', p: '/movimentos/lista', title: 'Movimento grande', text: 'Entrou ou saiu mais do que o valor que escolheres. As transferências entre as tuas contas não contam.',
    def: { on: false, level: 'normal', min: 500, dir: 'all' },
    opts: [{ k: 'min', type: 'num', text: 'A partir de', suf: 'ccy', min: 1, max: 1e7 }, { k: 'dir', type: 'sel', text: 'Contam', vals: [['all', 'Entradas e saídas'], ['out', 'Só saídas'], ['in', 'Só entradas']] }],
    run: (c, s, k) => fresh(c, s, k.min + k.dir, t => t.kind !== 'transfer' && Math.abs(t.amount) >= k.min && (k.dir === 'all' || (k.dir === 'in') === t.amount > 0),
      t => ({ name: String(t.counterparty || t.desc || '').slice(0, 60), v: t.amount, acc: accName(c.st, t.acc), date: t.date, ccy: c.base })),
    say: (e, hide, m) => ({ title: `${e.v < 0 ? 'Saída grande' : 'Entrada grande'}: ${e.name || 'sem descrição'}`, body: hide ? `A ${dm(e.date)}, na conta ${e.acc}.` : `${m(Math.abs(e.v))} a ${dm(e.date)}, na conta ${e.acc}.` }),
    sample: { name: 'Loja Exemplo', v: -650, acc: 'Conta à ordem', date: '2026-01-15', ccy: 'EUR' },
  },
  ordenado: {
    sec: 'contas', group: 'contas', p: '/resumo/rendimentos', title: 'Ordenado recebido', text: 'Entrou dinheiro na categoria que escolheres.',
    def: { on: false, level: 'normal', cat: 'Salário' }, opts: [{ k: 'cat', type: 'cat', text: 'Categoria', of: 'income' }],
    run: (c, s, k) => fresh(c, s, k.cat, t => t.amount > 0 && t.category === k.cat, t => ({ v: t.amount, acc: accName(c.st, t.acc), date: t.date, ccy: c.base })),
    say: (e, hide, m) => ({ title: 'O ordenado já entrou', body: hide ? `A ${dm(e.date)}, na conta ${e.acc}.` : `${m(e.v)} a ${dm(e.date)}, na conta ${e.acc}.` }),
    sample: { v: 1500, acc: 'Conta à ordem', date: '2026-01-28', ccy: 'EUR' },
  },
  curta: {
    sec: 'contas', group: 'contas', p: '/resumo/previsao', title: 'Conta que pode ficar curta', text: 'O saldo previsto desce abaixo do mínimo antes do fim do mês. O mínimo de cada conta escolhe-se em Resumo › Previsão.',
    def: { on: true, level: 'normal' },
    run(c, state) {
      const cash = Widget.accountCash(c.st, c.movs), has = new Set(c.movs.map(t => t.acc)), A = (c.st.accounts || []).filter(x => (x.kind || 'cash') === 'cash' && !x.hidden && (has.has(x.id) || +x.open)).map(x => ({ id: x.id, name: x.name, bal: cash[x.id] }));
      // uma vez por mês em cada conta, mesmo que a previsão ande para cima e para baixo
      const next = {}, events = [], month = c.today.slice(0, 7); for (const [id, m] of Object.entries(state || {})) if (m === month) next[id] = m;
      for (const a of Prev.all(c.st, A, c.movs, c.parts, c.today, 0).warn) { if (next[a.id]) continue; next[a.id] = month; if (state) events.push({ ref: a.id, name: a.name, date: a.short.at, v: a.min.v, already: a.short.already, ccy: c.base }); }
      return { state: next, events };
    },
    say: (e, hide, m) => ({ title: e.already ? `${e.name}: saldo abaixo do mínimo` : `${e.name}: pode ficar curta`, body: hide ? `O ponto mais baixo deve ser a ${dm(e.date)}.` : `O ponto mais baixo deve ser ${m(e.v)}, a ${dm(e.date)}.` }),
    sample: { name: 'Conta à ordem', date: '2026-01-25', v: -40, ccy: 'EUR' },
  },
  sub_chega: {
    sec: 'subs', group: 'contas', p: '/resumo/subscricoes', title: 'Pagamento a chegar', text: 'Uma subscrição vai ser cobrada.',
    def: { on: true, level: 'quiet', days: 3, min: 0 }, opts: [{ k: 'days', type: 'num', text: 'Quantos dias antes', int: true, min: 0, max: 30 }, { k: 'min', type: 'num', text: 'A partir de', suf: 'ccy', min: 0, max: 1e6 }],
    run: (c, s, k) => dated(c, s, subsOf(c).filter(x => !x.ended && x.amount >= k.min).map(x => ({ id: x.id, date: x.next, ev: { ref: x.id, name: x.name, v: x.amount, ccy: c.base } })), k.days),
    say: (e, hide, m) => ({ title: `${e.name}: pagamento ${when(e.n)}`, body: hide ? `Deve ser cobrado a ${dm(e.date)}.` : `Devem ser cobrados ${m(e.v)} a ${dm(e.date)}.` }),
    sample: { name: 'Streaming Exemplo', v: 9.99, date: '2026-01-18', n: 3, ccy: 'EUR' },
  },
  sub_sobe: {
    sec: 'subs', group: 'contas', p: '/resumo/subscricoes', title: 'Subida de preço', text: 'Uma subscrição passou a custar mais.',
    def: { on: true, level: 'normal', pct: 5 }, opts: [{ k: 'pct', type: 'num', text: 'A partir de', suf: '%', min: 5, max: 500 }],
    run: (c, s, k) => { const L = subsOf(c).filter(x => !x.ended && x.rise && (x.rise.to / x.rise.from - 1) * 100 >= k.pct), key = x => x.id + '|' + x.rise.date; return { state: Object.fromEntries(L.map(x => [key(x), 1])), events: s ? L.filter(x => !s[key(x)] && days(x.rise.date, c.today) <= RECENT).map(x => ({ ref: x.id, name: x.name, a: x.rise.from, b: x.rise.to, ccy: c.base })) : [] }; },
    say: (e, hide, m) => ({ title: `${e.name}: subiu de preço`, body: hide ? `Subiu ${pct(e.b / e.a - 1)}%.` : `Passou de ${m(e.a)} para ${m(e.b)}.` }),
    sample: { name: 'Streaming Exemplo', a: 9.99, b: 11.99, ccy: 'EUR' },
  },
  objetivo: {
    sec: 'pat', group: 'contas', p: '/resumo/objetivos', title: 'Objetivo de poupança', text: 'Um objetivo foi atingido, está atrasado ou passou da data.',
    def: { on: true, level: 'normal', done: true, late: true }, opts: [{ k: 'done', type: 'flag', text: 'Quando é atingido' }, { k: 'late', type: 'flag', text: 'Quando se atrasa' }],
    run(c, state, k) {
      const V = new Map(c.values().map(x => [x.id, x.valor || 0])), bal = id => (V.has(id) ? V.get(id) : null), want = s => (s === 'done' ? k.done : k.late && (s === 'slow' || s === 'late'));
      return phased(state, Goals.all(c.st, bal, c.today).filter(x => !x.miss && x.state !== 'closed').map(x => ({ id: x.g.id, s: want(x.state) ? x.state : '', ev: { ref: x.g.id, name: x.g.n, v: x.target, left: x.left, ccy: c.base } })), c.today.slice(0, 7));
    },
    say: (e, hide, m) => (e.s === 'done' ? { title: `Objetivo atingido: ${e.name}`, body: hide ? 'Já juntaste o que querias.' : `Já juntaste ${m(e.v)}.` }
      : { title: e.s === 'late' ? `A data do objetivo já passou: ${e.name}` : `Objetivo atrasado: ${e.name}`, body: hide ? 'Vê quanto falta em Resumo › Objetivos.' : `Ainda faltam ${m(e.left)}.` }),
    sample: { name: 'Férias', s: 'done', v: 2000, left: 0, ccy: 'EUR' },
  },
  marco: {
    sec: 'pat', group: 'contas', p: '/patrimonio', title: 'Marco do património', text: 'O teu património chegou a um marco pela primeira vez.',
    def: { on: true, level: 'normal' },
    run(c, state) {
      const v = c.values().filter(a => !a.escondida).reduce((s, a) => s + (a.valor || 0), 0), top = Marcos.LEVELS.reduce((n, [x], i) => (v >= x ? i : n), -1), was = state ? state.top : top;
      return { state: { top: Math.max(was, top) }, events: top > was && top > 0 ? [{ v: Marcos.LEVELS[top][0], name: Marcos.LEVELS[top][1], ccy: c.base }] : [] };
    },
    say: (e, hide, m) => (hide ? { title: 'Chegaste a um marco do património', body: 'Vê qual em Património.' } : { title: `Marco atingido: ${e.name}`, body: `O teu património passou os ${m(e.v, 0)}.` }),
    sample: { v: 1e4, name: 'Clube dos cinco dígitos', ccy: 'EUR' },
  },
  variacao: {
    sec: 'inv', group: 'investimentos', p: '/investimentos/ativos', title: 'Variação forte num dia', text: 'Um ativo subiu ou desceu mais do que a percentagem que escolheres, desde o fecho anterior.', needs: 'quotes',
    def: { on: false, level: 'normal', pct: 5, watch: false }, opts: [{ k: 'pct', type: 'num', text: 'A partir de', suf: '%', min: 0.5, max: 100 }, { k: 'watch', type: 'flag', text: 'Também a watchlist' }],
    symbols: (c, k) => module.exports.variacao.assets(c, k).map(x => x.sym),
    assets(c, k) { const M = new Map(); for (const x of c.P.positions) if (x.open && x.symbol && x.cls !== 'cash') M.set(x.symbol, x.name || x.symbol); if (k.watch) for (const w of c.st.watchlist || []) if (w && w.sym && !M.has(w.sym)) M.set(w.sym, w.name || w.sym); return [...M].map(([sym, name]) => ({ sym, name })); },
    run(c, state, k) {
      const next = {}, events = [];
      for (const { sym, name } of this.assets(c, k)) {
        const q = c.quotes[sym], w = q && !q.error && !q.stale && Invest.watchStats(q.prices), date = w && q.prices.at(-1)[0], was = state && state[sym]; if (!w || w.day == null || days(date, c.today) > 1) { if (was) next[sym] = was; continue; }
        const side = Math.abs(w.day) * 100 >= k.pct ? (w.day > 0 ? '+' : '-') : '', key = date + side; next[sym] = side ? key : was || '';
        if (state && side && was !== key) events.push({ ref: sym, sym, name, day: w.day, px: w.last, qc: q.currency || '' });
      }
      return { state: next, events };
    },
    say: e => ({ title: `${e.name}: ${e.day > 0 ? 'subiu' : 'desceu'} ${pct(e.day)}% num dia`, body: `Preço ${Number(e.px).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${e.qc}`.trim() + '.' }),
    sample: { name: 'Empresa Exemplo', day: -0.062, px: 93.8, qc: 'EUR' },
  },
  dividendo: {
    sec: 'inv', group: 'investimentos', p: '/investimentos/calendario', title: 'Dividendo a chegar', text: 'Um ativo que tens vai pagar um dividendo. As datas vêm do calendário de investimentos.', needs: 'cal',
    def: { on: false, level: 'quiet', days: 3 }, opts: [{ k: 'days', type: 'num', text: 'Quantos dias antes', int: true, min: 0, max: 30 }],
    run: (c, s, k) => dated(c, s, c.cal.filter(e => e.type === 'pay' && e.held).map(e => ({ id: e.sym, date: e.date, ev: { ref: e.sym, sym: e.sym, name: e.name, v: e.total, est: e.est, ccy: c.base } })), k.days),
    say: (e, hide, m) => ({ title: `Dividendo de ${e.name}: ${when(e.n)}`, body: (hide || e.v == null ? `Pagamento a ${dm(e.date)}.` : `Cerca de ${m(e.v)} a ${dm(e.date)}.`) + (e.est ? ' A data é uma estimativa.' : '') }),
    sample: { name: 'Empresa Exemplo', v: 12.5, date: '2026-01-20', n: 3, ccy: 'EUR' },
  },
  resultados: {
    sec: 'inv', group: 'investimentos', p: '/investimentos/calendario', title: 'Resultados de uma empresa', text: 'Uma empresa que tens ou segues vai apresentar contas.', needs: 'cal',
    def: { on: false, level: 'normal', days: 1, watch: false }, opts: [{ k: 'days', type: 'num', text: 'Quantos dias antes', int: true, min: 0, max: 30 }, { k: 'watch', type: 'flag', text: 'Também a watchlist' }],
    run: (c, s, k) => dated(c, s, c.cal.filter(e => e.type === 'res' && (e.held || k.watch)).map(e => ({ id: e.sym, date: e.date, ev: { ref: e.sym, sym: e.sym, name: e.name, est: e.est } })), k.days),
    say: e => ({ title: `Resultados de ${e.name}: ${when(e.n)}`, body: e.est ? `A ${dm(e.date)}. A data é uma estimativa.` : `A ${dm(e.date)}.` }),
    sample: { name: 'Empresa Exemplo', date: '2026-01-29', n: 1 },
  },
  ins_compra: {
    sec: 'inv', group: 'investimentos', p: '/investimentos/insiders-e-fundos', title: 'Compra de um insider', text: 'Quem dirige uma empresa que tens comprou ações dela em bolsa, com dinheiro próprio. Só empresas cotadas nos EUA.', needs: 'news',
    def: { on: true, level: 'normal', min: 10000, watch: true }, opts: [{ k: 'min', type: 'num', text: 'A partir de', suf: 'US$', min: 0, max: 1e9 }, WATCHED],
    run: (c, s, k) => filed(c, s, k, x => x.tx && Nov.filings(x.tx, 'P'), f => (f.v || 0) >= k.min),
    say: e => ({ title: `Um insider comprou ${e.name}`, body: `${e.who} (${job(e.role)}) comprou ${e.v == null ? 'ações' : usd(e.v)} a ${dm(e.at)}.` }),
    sample: { name: 'Empresa Exemplo', who: 'Ana Exemplo', role: 'CEO', v: 250000, at: '2026-01-12' },
  },
  ins_varios: {
    sec: 'inv', group: 'investimentos', p: '/investimentos/insiders-e-fundos', title: 'Vários insiders a comprar', text: 'Pessoas diferentes que dirigem a mesma empresa compraram ações dela em poucos dias.', needs: 'news',
    def: { on: true, level: 'normal', n: 2, days: 30, watch: true }, opts: [{ k: 'n', type: 'num', text: 'Quantas pessoas', int: true, min: 2, max: 10 }, { k: 'days', type: 'num', text: 'Em quantos dias', int: true, min: 7, max: 180 }, WATCHED],
    run(c, state, k) {
      const L = firms(c, k), keep = {}, sig = k.n + '|' + k.days, old = state && state.sig === sig ? state.by : null; for (const x of L) if (!x.tx && old && old[x.sym]) keep[x.sym] = old[x.sym];
      const r = phased(old, L.filter(x => x.tx).map(x => { const n = Nov.buyers(x.tx, c.today, k.days); return { id: x.sym, s: n >= k.n ? 'on' : '', ev: { ref: x.sym, sym: x.sym, name: x.name, n, days: k.days } }; })); return { state: { sig, by: { ...keep, ...r.state } }, events: r.events };
    },
    say: e => ({ title: `Vários insiders estão a comprar ${e.name}`, body: `${e.n} pessoas compraram nos últimos ${e.days} dias.` }),
    sample: { name: 'Empresa Exemplo', n: 3, days: 30 },
  },
  ins_venda: {
    sec: 'inv', group: 'investimentos', p: '/investimentos/insiders-e-fundos', title: 'Venda grande de um insider', text: 'Quem dirige uma empresa que tens vendeu ações dela sem um plano marcado com antecedência.', needs: 'news',
    def: { on: false, level: 'normal', min: Nov.SELL_MIN, watch: false }, opts: [{ k: 'min', type: 'num', text: 'A partir de', suf: 'US$', min: 0, max: 1e10 }, WATCHED],
    run: (c, s, k) => filed(c, s, k, x => x.tx && Nov.filings(x.tx, 'S'), f => (f.v || 0) >= k.min),
    say: e => ({ title: `Um insider vendeu ${e.name}`, body: `${e.who} (${job(e.role)}) vendeu ${usd(e.v || 0)} a ${dm(e.at)}${e.share == null ? '' : `, ${pct(e.share)}% do que tinha`}.` }),
    sample: { name: 'Empresa Exemplo', who: 'Ana Exemplo', role: 'CFO', v: 2400000, share: 0.18, at: '2026-01-12' },
  },
  cinco: {
    sec: 'inv', group: 'investimentos', p: '/investimentos/insiders-e-fundos', title: 'Alguém passou os 5% de uma empresa', text: 'Uma pessoa ou um fundo declarou ter mais de 5% de uma empresa que tens.', needs: 'news',
    def: { on: true, level: 'normal', watch: true }, opts: [WATCHED],
    run: (c, s, k) => filed(c, s, k, x => x.five && x.five.map(f => ({ id: f.acc, d: f.date, who: f.who, pct: f.pct, kind: f.kind })), () => true),
    say: e => ({ title: `${e.name}: ${e.who} passou os 5%`, body: `Tem ${pct(e.pct / 100)}% da empresa.${e.kind === 'D' ? ' Pode querer influenciar a gestão.' : ' Diz que é só um investimento.'}` }),
    sample: { name: 'Empresa Exemplo', who: 'Fundo Exemplo', pct: 5.3, kind: 'D' },
  },
  fundo: {
    sec: 'inv', group: 'investimentos', p: '/investimentos/insiders-e-fundos', title: 'Carteira nova de um investidor que segues', text: 'Quatro vezes por ano, com o que mudou nas empresas que tens ou segues.', needs: 'news',
    def: { on: true, level: 'normal' },
    run(c, state) {
      const next = { ...state }, events = [];
      for (const f of c.news.funds) { const was = state && state[f.cik]; next[f.cik] = f.period; if (was && f.period > was) { const L = Nov.moves(f, c.news.companies); events.push({ ref: String(f.cik), name: f.name, n: L.length, list: L.slice(0, 4).map(x => ({ m: x.m, name: x.name })) }); } }
      return { state: next, events };
    },
    say: e => ({ title: `${e.name}: carteira nova`, body: !e.n ? 'Não mudou nada nas tuas empresas.' : DID.map(([m, l]) => [l, e.list.filter(x => x.m === m)]).filter(x => x[1].length).map(([l, L]) => `${l} ${L.map(x => x.name).join(', ')}.`).join(' ') + (e.n > e.list.length ? ` E mais ${e.n - e.list.length} nas tuas empresas.` : '') }),
    sample: { name: 'Fundo Exemplo', n: 2, list: [{ m: 'up', name: 'Empresa Exemplo' }, { m: 'out', name: 'Outra Empresa' }] },
  },
  margem: {
    sec: 'inv', group: 'investimentos', p: '/investimentos/carteira', title: 'Margem acima de um valor', text: 'Deves a uma corretora mais do que o valor que escolheres.',
    def: { on: false, level: 'normal', max: 1000 }, opts: [{ k: 'max', type: 'num', text: 'Acima de', suf: 'ccy', min: 0, max: 1e8 }],
    // só volta a avisar depois de descer 5% abaixo do valor
    run: (c, s, k) => phased(s, c.values().filter(a => a.tipo === 'invest').map(a => ({ id: a.id, s: -a.margem > k.max || (s && s[a.id] && s[a.id].s && -a.margem > k.max * 0.95) ? 'over' : '', ev: { ref: a.id, name: a.nome, v: -a.margem, max: k.max, ccy: c.base } }))),
    say: (e, hide, m) => ({ title: `${e.name}: margem acima do teu limite`, body: hide ? 'Passaste o valor que escolheste.' : `Deves ${m(e.v)}, acima dos ${m(e.max)} que escolheste.` }),
    sample: { name: 'Corretora Exemplo', v: 1200, max: 1000, ccy: 'EUR' },
  },
  sinc: {
    sec: 'sis', group: 'sistema', p: '/importar/bancos', title: 'O banco deixou de sincronizar', text: 'Há dias que não entram movimentos por uma ligação direta que devia estar a funcionar.', needs: 'links',
    def: { on: true, level: 'normal', days: 2 }, opts: [{ k: 'days', type: 'num', text: 'Depois de quantos dias', int: true, min: 1, max: 30 }],
    run: (c, s, k) => phased(s, c.links.filter(l => l.status !== 'expired').map(l => { const A = l.accounts.filter(a => a.on && a.accId), last = A.map(a => a.lastSync || l.createdAt || '').sort()[0] || '', n = last ? Math.floor((c.now - Date.parse(last)) / DAY) : 0; return { id: l.id, s: A.length && n >= k.days ? 'stuck' : '', ev: { ref: l.id, name: l.aspsp.name, n } }; })),
    say: e => ({ title: `${e.name}: não sincroniza há ${e.n === 1 ? '1 dia' : `${e.n} dias`}`, body: 'Vê o que se passa em Importar › Bancos.' }),
    sample: { name: 'Banco Exemplo', n: 2 },
  },
  // este não se procura: o servidor avisa a central quando acontece (alerts().push)
  dispositivo: {
    sec: 'sis', group: 'sistema', p: '/definicoes/dispositivos', title: 'Novo dispositivo ligado', text: 'Alguém ligou um telemóvel à tua conta.',
    def: { on: true, level: 'urgent' },
    say: e => ({ title: `Novo dispositivo na tua conta: ${e.name}`, body: 'Se não foste tu, desliga-o em Definições › Dispositivos e muda a palavra-passe.' }),
    sample: { name: 'Telemóvel Exemplo' },
  },
};
