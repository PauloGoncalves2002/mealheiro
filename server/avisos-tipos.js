'use strict';
// Tipos de aviso que se descrevem todos aqui: a central (server/alerts.js) corre-os e a página desenha-os a partir desta lista.
// Para juntar um tipo novo basta uma entrada (ver «Avisos» no AGENTS.md):
//   sec      grupo na página: contas, subs, pat, inv ou sis (nomes em public/avisos.js)
//   group    canal do Android: contas, orcamentos, investimentos ou sistema
//   p        página que o aviso abre
//   title, text   nome e explicação, em Definições › Avisos
//   def      { on, level, … } de origem, com os valores das opções. Os canais vêm todos ligados
//   opts     opções: [{ k, type: 'num' | 'flag' | 'sel' | 'cat', text, suf, min, max, vals }]. suf: 'ccy' põe a moeda base
//   needs    o que pede à rede: 'quotes' (de hora a hora), 'cal' (uma vez por dia) ou 'links' (ligações aos bancos)
//   run(c, state, k)   devolve { state, events }. state é null à primeira vez, que só serve de ponto de partida e não avisa; k são as
//            opções. Cada evento leva só dados: { ref, name, … }. ref diz a que é que pertence, para se poder calar só isso
//   say(e, hide, m)    { title, body } em português. hide: sem os valores das contas; m(v, casas) escreve dinheiro
//   sample   um evento inventado, para «Experimentar»
// c: { st, movs, P (carteira), parts(t), today, now, base, values() (contas), quotes, cal, links }
const Subs = require('../public/subs.js');
const Goals = require('../public/objetivos.js');
const Prev = require('../public/prev.js');
const Marcos = require('../public/marcos.js');
const Invest = require('../public/invest.js');
const Widget = require('./widget.js');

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

module.exports = {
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
