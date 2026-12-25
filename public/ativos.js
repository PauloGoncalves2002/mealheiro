// Lista dos Ativos (browser + Node): as colunas que se podem escolher, os modelos e a tabela. Sem dependências.
// A primeira parte é só contas (testada em test/ativos.test.js); a segunda, AtivosUI, desenha a tabela e a janela das colunas.
(function (root) {
  const node = typeof module !== 'undefined' && !root.document, A = {}, Graf = root.Graf || (node ? require('./graf.js') : null), Fund = root.Fund || (node ? require('./fund.js') : null), Velas = root.Velas || (node ? require('./velas.js') : null), Invest = root.Invest || (node ? require('./invest.js') : null);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k), ok = v => (typeof v === 'number' && isFinite(v) ? v : null), div = (a, b) => (a == null || !(b > 0) ? null : ok(a / b)), DAY = 864e5;

  // ---------- contas sobre os preços do fecho [[data, preço], ...], já ajustados aos desdobramentos ----------
  A.tech = function (P, today) {
    if (!P || P.length < 2) return {}; const last = P[P.length - 1][1], first = P[0][0], o = {};
    const back = (m, d) => { const x = new Date((today || P[P.length - 1][0]) + 'T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() - m, x.getUTCDate() - d); return x.toISOString().slice(0, 10); };
    const at = day => { if (first > day) return null; let v = null; for (let i = P.length - 1; i >= 0; i--) if (P[i][0] <= day) { v = P[i][1]; break; } return v; }, ch = v => (v > 0 ? last / v - 1 : null);
    o.w1 = ch(at(back(0, 7))); o.m3 = ch(at(back(3, 0))); o.m6 = ch(at(back(6, 0))); o.y3 = ch(at(back(36, 0)));
    const V = P.map(p => p[1]), avg = n => (V.length >= n ? V.slice(-n).reduce((s, v) => s + v, 0) / n : null), y1 = back(12, 0), Y = P.filter(p => p[0] >= y1).map(p => p[1]);
    o.s50 = ch(avg(50)); o.s200 = ch(avg(200)); o.cross = o.s200 == null ? null : avg(50) / avg(200) - 1; o.rsi = V.length > 60 ? ok(Velas.rsi(V, 14).pop()) : null; o.top = last / Math.max(...V) - 1;
    // volatilidade: desvio padrão das variações diárias do último ano, por ano. Maior queda: do máximo ao mínimo seguinte
    if (Y.length > 60) { const R = Y.slice(1).map((v, i) => Math.log(v / Y[i])), m = R.reduce((s, v) => s + v, 0) / R.length; o.vol = Math.sqrt(R.reduce((s, v) => s + (v - m) ** 2, 0) / (R.length - 1) * 252); let h = 0; o.dd = 0; for (const v of Y) { h = Math.max(h, v); o.dd = Math.min(o.dd, v / h - 1); } }
    return o;
  };
  // ---------- contas da empresa ----------
  // f: as contas (Fund.normalize); rate: câmbio de hoje da moeda das contas para a da cotação; fx: o câmbio de cada dia, ou null
  A.company = function ({ f, splits, prices, fx, rate, own, today }) {
    const last = prices[prices.length - 1][1], T = Fund.ttm(f, splits), memo = new Map(), acc = { known: Graf.known(f, splits, today), rate: () => rate, q: f.quarters.length > 0 }, C = [{ d1: today, open: last, high: last, low: last, close: last }], o = { end: T.end };
    // um dado da Super Tabela, ou uma fórmula do utilizador, com o preço de hoje e na moeda da cotação
    o.get = (name, defs) => { const d = defs[name]; if (!d) return null; const k = name + '|' + d.s; if (!memo.has(k)) { let v = null; try { v = ok(Graf.onBars('[' + name + ']', defs, { C, acc })[0]); } catch (_) { /* fórmula estragada: fica sem valor */ } memo.set(k, v); } return memo.get(k); };
    let iv; const I = () => iv || (iv = Fund.intrinsic(f, splits, prices, fx, T, own)), px = last / rate, up = v => (v > 0 ? v * rate : null);
    o.iv = s => up(I()[s || 'base'].iv); o.dcf = () => up(I().base.d); o.rel = () => up(I().base.m); o.usual = k => { const m = I().R.M[k]; return m ? m.median : null; };
    o.implied = k => { const a = I().base.a, v = a.start == null ? null : k === 'r' ? Fund.impliedReturn(T, a, px) : Fund.impliedGrowth(T, a, px); return v == null ? null : v / 100; };
    return o;
  };

  // ---------- colunas ----------
  // [id, grupo, título da coluna, nome comprido, formato, valor(linha), extras]
  // Formatos: e dinheiro na moeda base; c preço na moeda do ativo; s variação com sinal e cor; p percentagem; x vezes; n número;
  // d data; t texto; os outros têm desenho próprio. Extras: need 'h' (5 anos de preços), 'c' (contas da empresa) ou 'n' (insiders e investidores); sum: soma-se nos
  // totais; inv: abaixo de zero é que é bom; col: cor pelo sinal; tip: explicação.
  const X = r => r.x || {}, open = r => !!(r.x && r.x.open), st = r => r.st || {}, tg = (r, k) => (r.tg && r.tg[k]) || {}, co = (r, f) => (r.co ? f(r.co) : null), D = (r, k) => (r.x && r.div ? r.div[k] : null);
  const usual = (id, h, k, name) => [id, 'Avaliação', h, `${name} face ao habitual da empresa`, 's', r => co(r, c => { const u = c.usual(k), v = c.get(name, r.defs); return u > 0 && v > 0 ? v / u - 1 : null; }), { need: 'c', inv: true, tip: 'Comparado com a mediana dos últimos anos. Abaixo de zero está mais barata do que é costume.' }];
  const COLS = [
    ['px', 'Preço', 'Preço', 'Preço', 'c', r => r.px], ['day', 'Preço', 'Dia', 'Variação do dia', 's', r => st(r).day], ['w1', 'Preço', '1 S', 'Variação numa semana', 's', r => r.tech.w1], ['m1', 'Preço', '1 M', 'Variação num mês', 's', r => st(r).m1], ['m3', 'Preço', '3 M', 'Variação em 3 meses', 's', r => r.tech.m3, { need: 'h' }], ['m6', 'Preço', '6 M', 'Variação em 6 meses', 's', r => r.tech.m6, { need: 'h' }], ['ytd', 'Preço', 'YTD', 'Variação desde o início do ano', 's', r => st(r).ytd, { need: 'h' }], ['y1', 'Preço', '1 A', 'Variação num ano', 's', r => st(r).y1, { need: 'h' }], ['y3', 'Preço', '3 A', 'Variação em 3 anos', 's', r => r.tech.y3, { need: 'h' }], ['y5', 'Preço', '5 A', 'Variação em 5 anos', 's', r => st(r).y5, { need: 'h' }],
    ['spark', 'Preço', '1 ano', 'Gráfico do último ano', 'spark', r => st(r).y1, { need: 'h' }], ['r52', 'Preço', '52 semanas', 'Onde está entre o mínimo e o máximo do ano', 'r52', r => (st(r).hi > st(r).lo ? (r.st.last - r.st.lo) / (r.st.hi - r.st.lo) : null), { need: 'h' }], ['hi', 'Preço', 'Máx. 52 s', 'Máximo de 52 semanas', 'c', r => st(r).hi, { need: 'h' }], ['lo', 'Preço', 'Mín. 52 s', 'Mínimo de 52 semanas', 'c', r => st(r).lo, { need: 'h' }], ['hid', 'Preço', 'Do máx.', 'Distância ao máximo de 52 semanas', 's', r => (st(r).hi > 0 ? r.st.last / r.st.hi - 1 : null), { need: 'h' }], ['lod', 'Preço', 'Do mín.', 'Distância ao mínimo de 52 semanas', 's', r => (st(r).lo > 0 ? r.st.last / r.st.lo - 1 : null), { need: 'h' }], ['date', 'Preço', 'Data', 'Data do preço', 'd', r => st(r).date], ['ccy', 'Preço', 'Moeda', 'Moeda da cotação', 't', r => r.ccy],
    ['qty', 'Posição', 'Quantidade', 'Quantidade', 'n', r => (open(r) ? r.x.qty : null)], ['val', 'Posição', 'Valor', 'Valor de hoje', 'e', r => (open(r) ? r.x.val : null), { sum: true, strong: true }], ['w', 'Posição', 'Peso', 'Peso na carteira', 'p', r => (open(r) ? div(r.x.val, r.totV) : null), { sum: true }], ['cost', 'Posição', 'Custo', 'Custo do que tens', 'e', r => (open(r) ? r.x.cost : null), { sum: true }], ['avg', 'Posição', 'Custo médio', 'Custo médio por unidade, com comissões', 'e', r => (open(r) ? div(r.x.cost, r.x.qty) : null)],
    ['avc', 'Posição', 'Preço de compra', 'Preço médio de compra, na moeda do ativo', 'c', r => (r.trades ? r.trades.buy : null)], ['avs', 'Posição', 'Preço de venda', 'Preço médio de venda, na moeda do ativo', 'c', r => (r.trades ? r.trades.sell : null)], ['pxd', 'Posição', 'Face à compra', 'Preço face ao teu preço médio de compra', 's', r => (open(r) && r.trades && r.trades.buy > 0 && r.px > 0 ? r.px / r.trades.buy - 1 : null), { tip: 'Só o preço, na moeda do ativo: não conta com câmbios nem comissões.' }],
    ['bought', 'Posição', 'Investido', 'Tudo o que já investiste, incluindo o que vendeste', 'e', r => X(r).bought, { sum: true }], ['nops', 'Posição', 'Operações', 'Número de operações', 'n', r => (r.x ? r.ops.length : null)], ['d0', 'Posição', '1.ª compra', 'Data da primeira compra', 'd', r => r.ops.reduce((d, o) => (o.qty > 0 && (!d || o.date < d) ? o.date : d), null)], ['d1', 'Posição', 'Última op.', 'Data da última operação', 'd', r => r.ops.reduce((d, o) => (!d || o.date > d ? o.date : d), null)], ['yrs', 'Posição', 'Há quanto', 'Anos desde que tens a posição', 'y', r => (open(r) && r.trades && r.trades.since ? (Date.parse(r.today) - Date.parse(r.trades.since)) / DAY / 365.25 : null)], ['acc', 'Posição', 'Conta', 'Conta', 't', r => (r.x ? r.x.acc.name : null)],
    ['dayE', 'Lucro', 'Ganho do dia', 'Quanto ganhou ou perdeu hoje', 'e', r => (open(r) && r.x.val != null && st(r).day != null ? r.x.val * (1 - 1 / (1 + r.st.day)) : null), { sum: true, col: true }], ['unreal', 'Lucro', 'L/P não realizado', 'Lucro ou prejuízo do que ainda tens', 'e', r => (open(r) ? r.x.unreal : null), { sum: true, col: true, sub: ['unreal', 'cost'] }], ['unrealp', 'Lucro', 'L/P não realizado %', 'Lucro do que ainda tens, em percentagem', 's', r => (open(r) ? div(r.x.unreal, r.x.cost) : null)], ['real', 'Lucro', 'L/P realizado', 'Lucro ou prejuízo do que já vendeste', 'e', r => X(r).real, { sum: true, col: true }], ['tot', 'Lucro', 'L/P total', 'Lucro ou prejuízo total', 'e', r => X(r).tot, { sum: true, col: true, strong: true, sub: ['tot', 'bought'] }], ['totp', 'Lucro', 'L/P total %', 'Lucro total, em percentagem do investido', 's', r => X(r).pct],
    ['totd', 'Lucro', 'L/P com dividendos', 'Lucro total mais os dividendos líquidos', 'e', r => (r.x && r.x.tot != null ? r.x.tot + (D(r, 'net') || 0) : null), { sum: true, col: true }], ['xirr', 'Lucro', 'Por ano (TIR)', 'Rentabilidade por ano, com dividendos', 's', r => (r.x ? r.xirr : null), { tip: 'A taxa anual que iguala o que puseste ao que recebeste mais o valor de hoje. Só aparece ao fim de 6 meses.' }], ['fees', 'Lucro', 'Comissões', 'Comissões pagas', 'e', r => (r.x ? r.ops.reduce((s, o) => s + (r.base(o.fee, o.tccy) || 0), 0) : null), { sum: true }], ['sold', 'Lucro', 'Desde a venda', 'Variação do preço desde a última venda', 's', r => { const m = r.trades && r.trades.marks.filter(m => m.side === 'sell').pop(); return m && m.price > 0 && r.px > 0 ? r.px / m.price - 1 : null; }, { tip: 'Se subiu depois de venderes, perdeste essa subida.' }],
    ['dvn', 'Dividendos', 'Dividendos', 'Dividendos líquidos recebidos', 'e', r => D(r, 'net'), { sum: true }], ['dv12', 'Dividendos', 'Dividendos 12 M', 'Dividendos líquidos dos últimos 12 meses', 'e', r => D(r, 'y1'), { sum: true }], ['yoc', 'Dividendos', 'Retorno do custo', 'Dividendos de 12 meses sobre o que te custou', 'p', r => (open(r) ? div(D(r, 'y1'), r.x.cost) : null)], ['dvd', 'Dividendos', 'Último div.', 'Data do último dividendo', 'd', r => D(r, 'last')],
    ['zone', 'Alvos', 'Zona', 'Zona de compra ou de venda', 'zone', r => { const z = A.zone(r.tg); return z ? { buy: 0, nearbuy: 1, nearsell: 3, sell: 4 }[(z.near ? 'near' : '') + z.side] : r.tg && r.tg.list.length ? 2 : null; }], ['tbar', 'Alvos', 'Entre alvos', 'Onde está entre o alvo de compra e o de venda', 'tbar', r => { const b = tg(r, 'buy').now, s = tg(r, 'sell').now; return b > 0 && s > b && r.st ? (r.st.last - b) / (s - b) : null; }], ['tgs', 'Alvos', 'Alvos', 'Os dois alvos e quanto falta', 'tgs', r => { const L = ['buy', 'sell'].map(k => tg(r, k).dist).filter(v => v != null); return L.length ? Math.min(...L.map(Math.abs)) : null; }],
    ['buy', 'Alvos', 'Alvo de compra', 'Alvo de compra mais próximo', 'c', r => ok(tg(r, 'buy').now)], ['buyd', 'Alvos', 'Falta (compra)', 'Quanto o preço tem de mudar até à compra', 'left', r => ok(tg(r, 'buy').dist)], ['sell', 'Alvos', 'Alvo de venda', 'Alvo de venda mais próximo', 'c', r => ok(tg(r, 'sell').now)], ['selld', 'Alvos', 'Falta (venda)', 'Quanto o preço tem de mudar até à venda', 'left', r => ok(tg(r, 'sell').dist)],
    ['since', 'Alvos', 'Desde que sigo', 'Variação desde que o segues', 's', r => (r.w && r.w.addedPx > 0 && r.st ? r.st.last * Invest.splitsAfter(r.it.splits, r.w.added || r.today) / r.w.addedPx - 1 : null)], ['added', 'Alvos', 'Sigo desde', 'Data em que o começaste a seguir', 'd', r => (r.w && r.w.added) || null], ['note', 'Alvos', 'Nota', 'A tua nota', 't', r => (r.w && r.w.note) || null],
    ['iv', 'Avaliação', 'Valor intrínseco', 'Valor intrínseco por ação, cenário base', 'c', r => co(r, c => c.iv()), { need: 'c' }], ['ivd', 'Avaliação', 'Face ao valor', 'Preço face ao valor intrínseco', 's', r => co(r, c => div(r.st && r.st.last, c.iv())) == null ? null : r.st.last / r.co.iv() - 1, { need: 'c', inv: true, tip: 'Abaixo de zero, o preço está abaixo do valor intrínseco.' }], ['ivp', 'Avaliação', 'Valor pessimista', 'Valor intrínseco, cenário pessimista', 'c', r => co(r, c => c.iv('pes')), { need: 'c' }], ['ivo', 'Avaliação', 'Valor otimista', 'Valor intrínseco, cenário otimista', 'c', r => co(r, c => c.iv('oti')), { need: 'c' }], ['dcf', 'Avaliação', 'DCF', 'Valor pelo DCF', 'c', r => co(r, c => c.dcf()), { need: 'c' }], ['rel', 'Avaliação', 'Pelos múltiplos', 'Valor pelos múltiplos habituais', 'c', r => co(r, c => c.rel()), { need: 'c' }],
    ['ig', 'Avaliação', 'Cresc. implícito', 'Crescimento por ano que o preço já pressupõe', 'p', r => co(r, c => c.implied('g')), { need: 'c', tip: 'DCF inverso: quanto as receitas têm de crescer por ano, nos primeiros 5 anos, para o preço de hoje ser justo.' }], ['ir', 'Avaliação', 'Retorno esperado', 'Retorno por ano se comprares hoje', 'p', r => co(r, c => c.implied('r')), { need: 'c', tip: 'Se os teus pressupostos do DCF se confirmarem.' }], usual('peu', 'P/E vs habitual', 'pe', 'P/E'), usual('pfu', 'P/FCF vs habitual', 'pfcf', 'Preço / fluxo livre'), usual('evu', 'EV/EBITDA vs habitual', 'eve', 'Valor da empresa / EBITDA'),
    ['rsi', 'Técnica', 'RSI', 'RSI de 14 dias', 'rsi', r => r.tech.rsi, { need: 'h', tip: 'Acima de 70 subiu muito depressa, abaixo de 30 desceu muito depressa.' }], ['s50', 'Técnica', 'Média 50 d', 'Preço face à média de 50 dias', 's', r => r.tech.s50, { need: 'h' }], ['s200', 'Técnica', 'Média 200 d', 'Preço face à média de 200 dias', 's', r => r.tech.s200, { need: 'h' }], ['cross', 'Técnica', '50 d vs 200 d', 'Média de 50 dias face à de 200', 's', r => r.tech.cross, { need: 'h' }], ['vol', 'Técnica', 'Volatilidade', 'Volatilidade do último ano', 'p', r => r.tech.vol, { need: 'h' }], ['dd', 'Técnica', 'Maior queda', 'Maior queda do último ano', 's', r => r.tech.dd, { need: 'h' }], ['top', 'Técnica', 'Do máx. 5 A', 'Distância ao máximo de 5 anos', 's', r => r.tech.top, { need: 'h' }],
    ['ibuy', 'Acionistas', 'Compras insiders', 'Compras de insiders em 12 meses, em US$', 'big', r => (r.nov ? r.nov.buy : null), { need: 'n', tip: 'O que quem dirige a empresa comprou em bolsa, com dinheiro próprio. Só empresas cotadas nos EUA.' }], ['isell', 'Acionistas', 'Vendas insiders', 'Vendas de insiders sem plano em 12 meses, em US$', 'big', r => (r.nov ? r.nov.sell : null), { need: 'n', tip: 'Não conta as vendas marcadas com antecedência.' }], ['nfund', 'Acionistas', 'Investidores', 'Quantos dos investidores que segues têm a empresa', 'n', r => (r.nov ? r.nov.funds : null), { need: 'n' }],
    ['cend', 'Contas', 'Contas até', 'Fim do período das últimas contas', 'd', r => co(r, c => c.end), { need: 'c' }],
  ].map(([id, g, h, l, f, v, o]) => ({ id, g, h, l, f, v, ...o }));
  const BY = Object.create(null); for (const c of COLS) BY[c.id] = c;
  A.COLS = COLS;
  // os dados da Super Tabela também são colunas, com o id «g:nome»; aqui ficam os títulos curtos
  const SHORT = { 'Preço / fluxo livre': 'P/FCF', 'Preço / vendas': 'P/S', 'Preço / capital próprio': 'P/B', 'Valor da empresa': 'EV', 'Valor da empresa / EBITDA': 'EV/EBITDA', 'Valor da empresa / resultado operacional': 'EV/EBIT', 'Valor da empresa / vendas': 'EV/Vendas', 'Retorno do fluxo livre': 'Retorno FCF', 'Retorno dos dividendos': 'Retorno div.', 'Dividendos e compra de ações / capitalização': 'Div. + recompras', 'Lucro pago em dividendos': 'Payout', 'Dívida / capital próprio': 'Dívida/CP', 'Dívida menos dinheiro': 'Dívida líquida', 'Dívida menos dinheiro / EBITDA': 'Dív. líq./EBITDA', 'Margem de fluxo livre': 'Margem FCF', 'Fluxo livre / lucro': 'FCF/Lucro', 'Fluxo de caixa livre': 'Fluxo livre', 'Crescimento das receitas': 'Receitas, 1 A', 'Crescimento do lucro por ação': 'Lucro/ação, 1 A', 'Crescimento do fluxo livre': 'Fluxo livre, 1 A', 'Crescimento do dividendo': 'Dividendo, 1 A', 'Crescimento do lucro bruto': 'Lucro bruto, 1 A', 'Crescimento do resultado operacional': 'Res. operacional, 1 A', 'Receitas, por ano em 3 anos': 'Receitas, 3 A', 'Receitas, por ano em 5 anos': 'Receitas, 5 A', 'Lucro por ação, por ano em 3 anos': 'Lucro/ação, 3 A', 'Lucro por ação, por ano em 5 anos': 'Lucro/ação, 5 A', 'Fluxo livre, por ano em 3 anos': 'Fluxo livre, 3 A' };
  A.col = function (id, defs) {
    if (BY[id]) return BY[id]; if (typeof id !== 'string' || id.slice(0, 2) !== 'g:') return null; const k = id.slice(2), d = (defs || Graf.defs())[k]; if (!d || k === 'Preço') return null;
    return { id, g: d.own ? 'As minhas fórmulas' : d.g === 'Avaliação' ? 'Avaliação' : d.g === 'Crescimento' || d.g === 'Margens' || d.g === 'Rentabilidade' || d.g === 'Solidez' ? d.g : 'Contas: ' + (root.Nome || String)(d.g).toLowerCase(), h: SHORT[k] || k, l: k, need: 'c',
      f: d.f === 'p' ? (d.g === 'Crescimento' ? 's' : 'p') : d.f === 'd' ? 'c' : d.f === 'n' ? (d.own ? 'n' : 'big') : d.f, v: r => (r.co ? (v => (v != null && d.f === 'p' ? v / 100 : v))(r.co.get(k, r.defs)) : null) };
  };
  // todas as colunas que se podem escolher, por grupo: [[grupo, [coluna, ...]], ...]
  A.groups = function (defs) {
    const G = new Map(), add = c => { if (c) { if (!G.has(c.g)) G.set(c.g, []); G.get(c.g).push(c); } }; COLS.filter(c => c.id !== 'cend').forEach(add);
    for (const k of Object.keys(defs)) add(A.col('g:' + k, defs)); add(BY.cend); const mine = 'As minhas fórmulas', L = [...G]; return [...L.filter(g => g[0] !== mine), ...L.filter(g => g[0] === mine)];
  };
  // ---------- modelos ----------
  // mob: a ordem no telemóvel, onde só se veem duas ou três colunas antes de se arrastar para o lado
  A.TPL = [
    { id: 'pos', name: 'Posição', cols: ['px', 'day', 'qty', 'val', 'w', 'unreal', 'tot'], mob: ['val', 'tot', 'day', 'unreal', 'w', 'px', 'qty'] },
    { id: 'var', name: 'Variações', cols: ['px', 'day', 'w1', 'm1', 'ytd', 'y1', 'y5', 'spark', 'r52', 'tgs'] },
    { id: 'val', name: 'Avaliação', cols: ['px', 'iv', 'ivd', 'g:P/E', 'peu', 'g:Preço / fluxo livre', 'g:Valor da empresa / EBITDA', 'g:Retorno do fluxo livre', 'ig'] },
    { id: 'alv', name: 'Alvos', cols: ['px', 'tbar', 'buy', 'buyd', 'sell', 'selld', 'since', 'note'] },
    { id: 'luc', name: 'Lucro', cols: ['val', 'cost', 'dayE', 'unreal', 'real', 'dvn', 'totd', 'xirr'] },
    { id: 'div', name: 'Dividendos', cols: ['val', 'dvn', 'dv12', 'yoc', 'g:Retorno dos dividendos', 'g:Dividendo por ação', 'g:Crescimento do dividendo', 'g:Lucro pago em dividendos'] },
    { id: 'cre', name: 'Crescimento', cols: ['px', 'g:Capitalização', 'g:Receitas', 'g:Crescimento das receitas', 'g:Receitas, por ano em 3 anos', 'g:Crescimento do lucro por ação', 'g:Lucro por ação, por ano em 3 anos', 'g:Crescimento do fluxo livre'] },
    { id: 'qua', name: 'Qualidade', cols: ['px', 'g:Margem bruta', 'g:Margem operacional', 'g:Margem líquida', 'g:Margem de fluxo livre', 'g:ROIC', 'g:ROE', 'g:Dívida menos dinheiro / EBITDA', 'g:Cobertura dos juros'] },
    { id: 'tec', name: 'Técnica', cols: ['px', 'rsi', 's50', 's200', 'hid', 'r52', 'vol', 'dd'] },
  ];
  A.MAX = 40;
  // o que vem guardado em settings.ativos: { mod: { modelo: [colunas] }, my: [{ id, name, cols }], flat, dense, plain }
  A.clean = function (s) {
    s = s && typeof s === 'object' ? s : {}; const cols = L => [...new Set((Array.isArray(L) ? L : []).filter(k => typeof k === 'string' && k.length <= 80 && (BY[k] || k.slice(0, 2) === 'g:')))].slice(0, A.MAX), mod = {};
    for (const t of A.TPL) if (s.mod && has(s.mod, t.id)) { const L = cols(s.mod[t.id]); if (L.length) mod[t.id] = L; }
    const my = (Array.isArray(s.my) ? s.my : []).filter(t => t && t.name && /^m_\w{1,30}$/.test(t.id)).slice(0, 20).map(t => ({ id: t.id, name: String(t.name).slice(0, 40), cols: cols(t.cols) })).filter(t => t.cols.length);
    return { mod, my, flat: !!s.flat, dense: !!s.dense, plain: !!s.plain };
  };
  // os modelos como estão: os da app (com o que se mudou neles) e os do utilizador
  A.views = (cfg, mobile) => [...A.TPL.map(t => ({ ...t, cols: cfg.mod[t.id] || (mobile && t.mob) || t.cols, mod: !!cfg.mod[t.id] })), ...cfg.my.map(t => ({ ...t, own: true }))];

  // ---------- zonas, ordem e totais ----------
  A.NEAR = 0.05;
  // zona de um ativo (Invest.targetState): { side, near } ou null. near: ainda não chegou, mas está a menos de 5% do alvo
  A.zone = function (T) {
    if (!T) return null; if (T.hit) return { side: T.hit, near: false, dist: 0 };
    const L = ['buy', 'sell'].filter(k => T[k] && T[k].dist != null && Math.abs(T[k].dist) <= A.NEAR).sort((a, b) => Math.abs(T[a].dist) - Math.abs(T[b].dist)); return L.length ? { side: L[0], near: true, dist: T[L[0]].dist } : null;
  };
  A.GROUPS = [['open', 'Em carteira'], ['watch', 'A seguir'], ['closed', 'Vendidos']];
  A.groupOf = r => (open(r) ? 'open' : r.w ? 'watch' : 'closed');
  // ordena sem mexer na lista; o que não tem valor fica sempre no fim. s: { id, dir: 1 | -1 } ou null
  A.sort = function (L, c, dir) {
    const V = new Map(L.map(r => [r, c === 'name' ? r.nice || r.name : c.v(r)])), none = v => v == null || v === '';
    return L.slice().sort((a, b) => { const x = V.get(a), y = V.get(b); if (none(x) || none(y)) return none(x) - none(y); return dir * (typeof x === 'string' ? x.localeCompare(y, 'pt') : x - y); });
  };
  // total de uma coluna, sem contar com o que falta; null se não houver nada para somar
  A.total = function (L, c) { let s = null; for (const r of L) { const v = c.v(r); if (v != null) s = (s || 0) + v; } return s; };
  A.totalPct = function (L, c) { if (!c.sub) return null; let a = 0, b = 0; for (const r of L) { const x = r.x && r.x[c.sub[0]], y = r.x && r.x[c.sub[1]]; if (c.v(r) != null && x != null && y != null) { a += x; b += y; } } return b > 0 ? a / b : null; };

  // As corretoras escrevem os nomes em maiúsculas: aqui ficam com maiúsculas só onde fazem falta
  const KEEP = new Set('ETF ETC ETN ETP UCITS MSCI USA US UK EU EUR USD GBP CHF ADR ADS AG SE SA NV BV AB ASA SPA PLC LLC LP REIT II III IV AI IT ESG SRI FTSE STOXX TSMC ASML AMD IBM SAP BMW EDP CTT NOS BCP UBS ING AXA HSBC SPDR S&P DAX CAC KGAA SGPS TSX JD NIO GSK BP RTX CVS UPS HP AT&T KKR 3M'.split(' ')), SPECIAL = { ISHARES: 'iShares', PAYPAL: 'PayPal', EBAY: 'eBay', APPLOVIN: 'AppLovin', LINKEDIN: 'LinkedIn', YOUTUBE: 'YouTube', AMUNDI: 'Amundi', DE: 'de', DA: 'da', DO: 'do', OF: 'of', AND: 'and', THE: 'The' };
  A.niceName = function (s) {
    s = String(s || '').replace(/\s+/g, ' ').trim(); if (!/[A-Z]/.test(s) || /[a-zà-ÿ]/.test(s) || !/[A-Z]{4}/.test(s)) return s;
    return s.split(' ').map((w, i) => { const k = w.replace(/[.,()]/g, ''); if (KEEP.has(k) || /^\(?[A-Z]\)?$/.test(w) || /\d/.test(w)) return w; if (has(SPECIAL, k) && (i || k !== 'DE')) return w.replace(k, SPECIAL[k]);
      return w.toLowerCase().replace(/(^|[-/&(])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()).replace(/^Mc([a-z])/, (m, a) => 'Mc' + a.toUpperCase()); }).join(' ');
  };
  root.Ativos = A;
  if (node) { module.exports = A; return; }

  // ---------- a página ----------
  // recebe da app o que precisa (estado, formatos, pedidos ao servidor) e devolve { zonePill, table, bind }
  root.AtivosUI = function (d) {
    const { S, $, esc, ico, api, toast, modal, closeModal, seg, rid, render, saveSettings, download, csvCell, eur, pct, money, chg, bigN, numFmt, fdate, today, cls, sgn, spark, facts, secSym, chartTrades, toBase, invOps, invMovs, wShown, loadNov } = d;
    const cfg = () => A.clean(S.settings.ativos), defs = () => Graf.defs(Graf.clean(S.settings.grafs).own), mobile = () => innerWidth <= 720, on1 = () => S.tab === 'invs' && S.sec.invs === 'ativos';
    // a escolha do modelo e a ordem são deste aparelho; os modelos vão com as definições
    let L0 = {}; try { L0 = JSON.parse(localStorage.getItem('mealheiro_ativos') || '{}') || {}; } catch (_) { /* sem armazenamento */ }
    const pref = { t: { ...L0.t }, s: { ...L0.s } }, keep = () => { try { localStorage.setItem('mealheiro_ativos', JSON.stringify(pref)); } catch (_) { /* sem armazenamento */ } };
    const viewOf = (f, V) => V.find(v => v.id === pref.t[f]) || V.find(v => v.id === (f === 'watch' ? 'var' : 'pos'));

    // ---------- dados que só se pedem quando uma coluna precisa deles ----------
    // vários pedidos seguidos fazem um só desenho, sem perder o cursor na procura
    let timer = 0; const soon = () => { if (timer) return; timer = setTimeout(() => { timer = 0; if (!wShown() || !on1()) return; const a = document.activeElement, id = a && a.id, p = a && a.selectionStart; render(); const el = id && document.getElementById(id); if (el && el !== document.activeElement) { el.focus({ preventScroll: true }); if (p != null && el.setSelectionRange) try { el.setSelectionRange(p, p); } catch (_) { /* campo sem seleção */ } } }, 400); };
    const Q = { co: [], run: 0, seen: new Set(), hist: false };
    // contas: dois pedidos de cada vez, para não ocupar todas as ligações do browser. Sem o contacto que a SEC pede, pára logo
    function needCompanies(L) {
      S.co = S.co || {}; const needs = () => Object.values(S.co).some(c => c && c.need); Q.co = needs() ? [] : [...new Set(L)].filter(k => !S.co[k]);
      const go = async () => { Q.run++; try { let k; while ((k = Q.co.shift())) { if (S.co[k]) continue; S.co[k] = { busy: true }; const me = S.co; try { me[k] = await api('company?symbol=' + encodeURIComponent(k)); } catch (e) { me[k] = { err: e.message }; } if (needs()) Q.co = []; soon(); } } finally { Q.run--; } };
      while (Q.run < 2 && Q.co.length > Q.run) go();
    }
    // 5 anos de preços: a carteira só traz os preços desde a primeira compra
    async function needHistory(L) {
      const from = new Date(Date.now() - 4.9 * 365 * DAY).toISOString().slice(0, 10), T = [...new Set(L.filter(r => r.sym && !Q.seen.has(r.sym) && !(S.wMkt || {})[r.sym] && !(r.it && r.it.prices && r.it.prices.length && r.it.prices[0][0] <= from)).map(r => r.sym))]; if (!T.length || Q.hist || S.wBusy || S.mktBusy) return;
      Q.hist = true; T.forEach(s => Q.seen.add(s)); try { for (let i = 0; i < T.length; i += 10) { const r = await api('market/watch', { method: 'POST', body: { items: T.slice(i, i + 10).map(symbol => ({ symbol })) } }); S.wMkt = { ...(S.wMkt || {}), ...(r.items || {}) }; soon(); } } catch (_) { /* ficam os preços que já há */ } Q.hist = false; soon();
    }
    // «Atualizar cotações»: deita fora o histórico pedido aqui
    const reset = () => { const W = new Set((S.settings.watchlist || []).map(w => w.sym)), M = S.wMkt || {}; for (const s of Q.seen) if (!W.has(s)) delete M[s]; Q.seen.clear(); };

    // junta a cada linha o que as colunas usam; cada coisa só se calcula quando uma coluna a pede
    const lazy = (o, k, f) => { let v, done = false; Object.defineProperty(o, k, { configurable: true, get() { if (!done) { done = true; v = f(); } return v; } }); };
    const CO = new Map();
    function company(r, td) {
      const f = r.it && r.it.prices && r.it.prices.length && (S.co || {})[secSym(r.sym)] ? facts(r.sym, r.it) : null; if (!f || !(f.rate > 0)) return null;
      const P = r.it.prices, own = f.own ? JSON.stringify(f.own) : '', key = [P.length, P[0][0], P.at(-1).join(), (r.it.splits || []).length, f.rate, own, td].join('|'), c = CO.get(r.sym); if (c && c.key === key && c.C === f.C) return c.o;
      const o = A.company({ f: f.C, splits: r.it.splits, prices: P, fx: f.fx, rate: f.rate, own: f.own, today: td }); CO.set(r.sym, { key, C: f.C, o }); return o;
    }
    function enrich(D, ws, L, totV) {
      const td = today(), y1 = new Date(Date.parse(td) - 365 * DAY).toISOString().slice(0, 10), DF = defs(), C = {};
      lazy(C, 'ops', () => { const M = new Map(); for (const o of invOps(D, ws)) { const k = o.acc.id + '|' + o.key; if (!M.has(k)) M.set(k, []); M.get(k).push(o); } return M; });
      lazy(C, 'div', () => { const M = new Map(), V = Invest.dividends(invMovs(D), { accs: ws.map(w => w.a.id) }); for (const x of V.list) { if (!x.isin) continue; const k = x.acc + '|' + x.isin; if (!M.has(k)) M.set(k, { net: 0, y1: 0, last: null, list: [] }); const e = M.get(k), n = x.gross + x.tax; e.net += n; if (x.date > y1) e.y1 += n; if (x.gross && (!e.last || x.date > e.last)) e.last = x.date; e.list.push([x.date, n]); } return M; });
      for (const r of L) {
        const id = r.x && r.x.acc.id + '|' + r.x.key; Object.assign(r, { today: td, defs: DF, totV, nice: A.niceName(r.name), base: toBase, px: r.x && r.x.open && r.x.price != null ? r.x.price : r.st ? r.st.last : null }); if (r.x && r.x.open && r.x.price != null) r.pc = r.x.ccy;
        lazy(r, 'tech', () => A.tech(r.it && r.it.prices, td)); lazy(r, 'co', () => company(r, td)); lazy(r, 'nov', () => ((S.nov && S.nov.stats) || {})[r.sym] || null); lazy(r, 'ops', () => (id && C.ops.get(id)) || []); lazy(r, 'div', () => (id && C.div.get(id)) || null);
        lazy(r, 'trades', () => (r.x && r.it && r.it.currency ? chartTrades(r.ops, r.it) : null));
        lazy(r, 'xirr', () => { const F = r.ops.map(o => [o.date, toBase(o.total, o.tccy)]); if (!F.length || F.some(f => f[1] == null) || (r.x.open && r.x.val == null)) return null; const a = F.reduce((d, f) => (f[0] < d ? f[0] : d), F[0][0]), z = r.x.open ? td : F.reduce((d, f) => (f[0] > d ? f[0] : d), F[0][0]); if ((Date.parse(z) - Date.parse(a)) / DAY < 182) return null; if (r.x.open) F.push([td, r.x.val]); return Invest.xirr([...F, ...(r.div ? r.div.list : [])]); });
      }
    }

    // ---------- desenho ----------
    const LAB = { buy: 'zona de compra', sell: 'zona de venda' };
    const pillOf = z => (!z ? '' : z.near ? `<span class="pill zn z${z.side}" data-tip="${esc((z.side === 'buy' ? 'Perto do alvo de compra' : 'Perto do alvo de venda') + ': falta ' + chg(z.dist))}">perto da ${z.side === 'buy' ? 'compra' : 'venda'}</span>` : `<span class="pill z${z.side}">${LAB[z.side]}</span>`), zonePill = T => (T && T.hit ? ' ' + pillOf({ side: T.hit }) : '');
    const NO = '<span class="mut">–</span>', small = t => (t ? `<small>${t}</small>` : '');
    const pos = (v, a, b, tip, cl) => `<span class="atb ${cl || ''}" data-tip="${esc(tip)}"><i style="left:${(Math.max(0, Math.min(1, v)) * 100).toFixed(1)}%"></i></span><span class="atbl"><span>${a}</span><span>${b}</span></span>`;
    // [classe, html] de uma célula
    function cell(c, r) {
      const v = c.v(r); if (v == null || v === '') return ['', !open(r) && ['Posição', 'Lucro', 'Dividendos'].includes(c.g) ? '' : NO]; const ccy = c.id === 'px' && r.pc ? r.pc : r.ccy;
      switch (c.f) {
        case 'e': { const p = c.sub && r.x ? div(r.x[c.sub[0]], r.x[c.sub[1]]) : null; return [c.col ? cls(v) : '', `${c.strong ? `<b>${eur(v)}</b>` : eur(v)}${p == null ? '' : small(chg(p))}`]; }
        case 'c': return ['', money(v, ccy)];
        case 's': return [sgn(c.inv ? -v : v), chg(v)];
        case 'p': return ['', pct(v)];
        case 'x': return ['', numFmt(v, 1) + '×'];
        case 'm': return ['', `${bigN(v)}${small(esc(ccy))}`];
        case 'big': return ['', Math.abs(v) >= 1e4 && Math.abs(v) < 1e6 ? Math.round(v).toLocaleString('pt-PT') : bigN(v)];
        case 'n': return ['', numFmt(v, 6)];
        case 'y': return ['', v < 1 ? `${Math.max(0, Math.round(v * 12))} m` : `${numFmt(v, 1)} a`];
        case 'd': return ['', fdate(v)];
        case 't': return ['tx', `<span title="${esc(v)}">${esc(v)}</span>`];
        case 'rsi': return [v >= 70 ? 'neg' : v <= 30 ? 'pos' : '', numFmt(v, 0)];
        case 'left': { const k = c.id === 'buyd' ? 'buy' : 'sell'; return r.tg[k].hit ? ['z' + k, '<b>atingido</b>'] : ['', chg(v)]; }
        case 'zone': return ['', pillOf(A.zone(r.tg)) || '<span class="mut">entre alvos</span>'];
        case 'spark': return ['sp', spark(r.it && r.it.prices)];
        case 'r52': return ['abr', pos(v, money(r.st.lo, r.ccy), money(r.st.hi, r.ccy), `Mínimo de 52 semanas: ${money(r.st.lo, r.ccy)}\nHoje: ${money(r.st.last, r.ccy)}\nMáximo de 52 semanas: ${money(r.st.hi, r.ccy)}`)];
        case 'tbar': return ['abr', pos(v, money(r.tg.buy.now, r.ccy), money(r.tg.sell.now, r.ccy), `Compra: ${money(r.tg.buy.now, r.ccy)}\nHoje: ${money(r.st.last, r.ccy)}\nVenda: ${money(r.tg.sell.now, r.ccy)}`, 'zt')];
        case 'tgs': return ['', [['buy', 'C', 'Compra'], ['sell', 'V', 'Venda']].filter(([k]) => r.tg[k]).map(([k, l, n]) => `<div data-tip="${n}${r.tg[k].hit ? ': atingido' : ''}"><span class="mut">${l}</span> ${money(r.tg[k].now, r.ccy)} <span class="${r.tg[k].hit ? 'z' + k : 'mut'} ats">${r.tg[k].hit ? 'atingido' : chg(r.tg[k].dist)}</span></div>`).join('')];
      } return ['', esc(v)];
    }
    const plain = (c, r) => { const v = c.v(r); if (v == null) return ''; if (c.f === 'zone') { const z = A.zone(r.tg); return !z ? 'entre alvos' : (z.near ? 'perto da ' : 'zona de ') + (z.side === 'buy' ? 'compra' : 'venda'); } if (typeof v !== 'number') return v; return +(['s', 'p', 'left', 'spark', 'r52', 'tbar', 'tgs'].includes(c.f) ? v * 100 : v).toPrecision(10); };

    // all: todas as linhas; L: as do filtro f; o: { D, ws, one, totV }
    function table(all, L, f, o) {
      enrich(o.D, o.ws, all, o.totV); const K = cfg(), V = A.views(K, mobile()), view = viewOf(f, V), DF = defs(), C = view.cols.map(id => A.col(id, DF)).filter(Boolean), zs = r => A.zone(r.tg);
      const N = { buy: 0, sell: 0, near: 0 }; for (const r of L) { const z = zs(r); if (z) N[z.near ? 'near' : z.side]++; } if (S.aZ && !N[S.aZ]) S.aZ = '';
      let R = S.aZ ? L.filter(r => { const z = zs(r); return z && (z.near ? 'near' : z.side) === S.aZ; }) : L;
      const so = pref.s[f], sc = so && (so.id === 'name' ? 'name' : C.find(c => c.id === so.id)); if (sc) R = A.sort(R, sc, so.dir);
      const needC = C.some(c => c.need === 'c'), needH = needC || C.some(c => c.need === 'h'), us = needC ? R.filter(r => r.it && Fund.hasAccounts(r.sym)).map(r => secSym(r.sym)).filter(Boolean) : [];
      setTimeout(() => needHistory(needH ? R : R.filter(r => !r.it)), 0); if (needC) setTimeout(() => needCompanies(us), 0); else Q.co = [];
      const needN = C.some(c => c.need === 'n'), nv = S.nov || {}; if (needN) setTimeout(loadNov, 0);
      const left = new Set(us.filter(k => !(S.co || {})[k] || S.co[k].busy)).size, needMail = (needC && us.some(k => ((S.co || {})[k] || {}).need)) || (needN && nv.need), fail = needC ? us.filter(k => ((S.co || {})[k] || {}).err) : [];
      const arrow = id => (so && so.id === id ? ico(so.dir < 0 ? 'down' : 'up') : ''), th = (id, l, tip, n) => `<th scope="col" class="${n ? 'n' : 'at0'}" ${so && so.id === id ? `aria-sort="${so.dir < 0 ? 'descending' : 'ascending'}"` : ''}><button type="button" class="ath" data-c="${esc(id)}" ${tip ? `data-tip="${esc(tip)}"` : ''}>${esc(l)}${arrow(id)}</button></th>`;
      const row = r => { const { x, w } = r, z = zs(r), op = x && x.open, state = op ? '' : x ? 'vendido' + (w ? ', a seguir' : '') : 'a seguir', info = [r.sym && esc(r.sym), x && o.ws.length > 1 && !o.one ? esc(x.acc.name) : '', !K.flat && f === 'all' && !(x && w) ? '' : state, w && w.note && !view.cols.includes('note') ? esc(w.note) : ''].filter(Boolean).join(' · ');
        return `<tr class="arowx${z && !z.near && !K.plain ? ' z' + z.side : ''}" data-go="${esc(x ? 't:' + x.key : 's:' + w.sym)}" data-q="${esc([r.name, r.nice, r.sym, x && x.dg ? x.dg.isin : '', (w && w.note) || ''].join(' ').toLowerCase())}"><th scope="row"><div class="atn"><button type="button" class="mopen ago" title="${esc(r.name)}">${esc(r.nice)}</button>${view.cols.includes('zone') ? '' : pillOf(z)}</div><small>${info}</small></th>${C.map(c => { const [k, h] = cell(c, r); return `<td class="n ${k}">${h}</td>`; }).join('')}</tr>`; };
      const sums = C.some(c => c.sum), head = (G, l, k) => `<tr class="atg" data-g="${k}"><th scope="${k === 'all' ? 'row' : 'rowgroup'}">${l}<small>${G.length}</small></th>${C.map(c => { const v = c.sum && G.some(r => r.x) ? A.total(G, c) : null, p = v == null ? null : A.totalPct(G, c); return `<td class="n ${v != null && c.col ? cls(v) : ''}">${v == null ? '' : c.f === 'p' ? pct(v) : eur(v) + (p == null ? '' : small(chg(p)))}</td>`; }).join('')}</tr>`;
      const groups = f === 'all' && !K.flat ? A.GROUPS.map(([k, l]) => [k, l, R.filter(r => A.groupOf(r) === k)]).filter(g => g[2].length) : [['all', 'Total', R]];
      const body = groups.map(([k, l, G]) => `<tbody>${k === 'all' && !sums ? '' : head(G, l, k)}${G.map(row).join('')}</tbody>`).join('');
      S.atCsv = () => { const u = c => (['s', 'p', 'left', 'spark', 'r52', 'tbar', 'tgs'].includes(c.f) ? ' (%)' : ''), P = R.filter(r => c0(r)); return '\ufeff' + [['Ativo', 'Símbolo', 'Moeda', ...C.map(c => c.l + u(c))], ...P.map(r => [r.nice, r.sym, r.ccy || '', ...C.map(c => plain(c, r))])].map(l => l.map(csvCell).join(';')).join('\r\n'); };
      const c0 = r => { const q = (S.aQ || '').trim().toLowerCase(); return !q || [r.name, r.nice, r.sym, r.x && r.x.dg ? r.x.dg.isin : '', (r.w && r.w.note) || ''].join(' ').toLowerCase().includes(q); };
      const zb = (k, l, tip) => (N[k] ? `<button type="button" class="atz z${k}" data-v="${k}" aria-pressed="${S.aZ === k}" ${tip ? `data-tip="${tip}"` : ''}><b>${N[k]}</b> ${l}</button>` : '');
      const chips = N.buy + N.sell + N.near ? `<div class="atzs" role="group" aria-label="Mostrar só">${zb('buy', 'em zona de compra')}${zb('sell', 'em zona de venda')}${zb('near', 'perto de um alvo', 'A menos de 5% de um alvo')}${S.aZ ? '<button type="button" class="lk" id="atzx">Mostrar todos</button>' : ''}</div>` : '';
      const note = [left && !needMail ? `A pedir as contas à SEC: faltam ${left} ${left === 1 ? 'empresa' : 'empresas'}…` : '', needN && nv.left ? 'A ler as declarações de insiders e investidores. A primeira vez pode demorar vários minutos…' : '', needN && nv.err ? `${esc(nv.err)}.` : '', Q.hist ? 'A pedir os preços dos últimos 5 anos…' : '', needMail ? 'Para veres as contas falta o contacto que a SEC pede: abre a aba «Contas» de uma empresa e escreve-o.' : '', fail.length ? `Não consegui obter as contas de ${esc(fail.slice(0, 6).join(', '))}${fail.length > 6 ? ' e mais ' + (fail.length - 6) : ''}. <button type="button" class="lk" id="atagain">Tentar outra vez</button>` : '', needC && !left && !needMail && !S.wBusy && !S.mktBusy ? 'ETF, cripto e empresas sem contas na SEC ficam com «–». Os valores das contas são dos últimos 12 meses, na moeda da cotação.' : ''].filter(Boolean);
      return `${chips}<div class="card atc"><div class="atbar"><div class="atpls">${seg('Modelo de colunas', V.map(v => [v.id, esc(v.name)]), view.id, 'atpl')}</div><span class="ata"><button type="button" class="b" id="atcols">Colunas</button><button type="button" class="b" id="atcsv" title="Guardar esta tabela em CSV, para o Excel">${ico('dl')} CSV</button></span></div>
       <div class="tw atw" tabindex="0" role="region" aria-label="Lista de ativos"><table class="at${K.dense ? ' dense' : ''}"><thead><tr>${th('name', 'Ativo', 'Ordenar pelo nome')}${C.map(c => th(c.id, c.h, c.l + (c.tip ? '\n' + c.tip.replace(/(.{1,60})(\s|$)/g, '$1\n').trim() : ''), true)).join('')}</tr></thead>${body}</table></div>
       <div class="mut atno" id="anone" hidden>Nenhum ativo com esse texto. Para o seguir, usa «Seguir outro».</div>${note.length ? `<div class="mut atno">${note.join(' ')}</div>` : ''}</div>`;
    }

    // ---------- janela das colunas ----------
    function editor(f) {
      const K = cfg(), V = A.views(K, false), view = viewOf(f, V), DF = defs(), G = A.groups(DF), base = A.TPL.find(t => t.id === view.id); let cols = view.cols.filter(id => A.col(id, DF)), find = '';
      const { m, q } = modal(`<div class="ath2"><h2>Colunas de «${esc(view.name)}»</h2><button type="button" class="sti" id="atx" aria-label="Fechar">${ico('x')}</button></div>
        <div class="at2"><section><h3>À vista <span class="mut" id="atnn"></span></h3><div id="aton"></div></section><section><h3>Acrescentar</h3><input type="search" id="atq" placeholder="Procurar: P/E, margem, dividendos…" aria-label="Procurar colunas"><div id="atall"></div></section></div>
        <div class="atopt"><label><input type="checkbox" id="ato1" ${K.plain ? '' : 'checked'}> Pintar as linhas em zona de compra ou venda</label><label><input type="checkbox" id="ato2" ${K.flat ? '' : 'checked'}> Separar carteira, a seguir e vendidos</label><label><input type="checkbox" id="ato3" ${K.dense ? 'checked' : ''}> Linhas mais juntas</label></div>
        <form class="row" id="atnew" hidden><input id="atname" maxlength="40" placeholder="Nome do modelo novo" aria-label="Nome do modelo novo" style="flex:1" required><button class="b pri" type="submit">Criar modelo</button></form>
        <div class="row atend">${view.own ? '<button type="button" class="b" id="atdel">Apagar modelo</button>' : view.mod ? '<button type="button" class="b" id="atdef">Repor o original</button>' : ''}<span style="flex:1"></span><button type="button" class="b" id="atas">Guardar como modelo novo</button><button type="button" class="b pri" id="atok">Guardar</button></div>`);
      m.firstElementChild.classList.add('atm'); const on = m.querySelector('#aton'), all = m.querySelector('#atall'), norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const move = (i, to) => { to = Math.max(0, Math.min(cols.length - 1, to)); if (i === to) return; cols.splice(to, 0, ...cols.splice(i, 1)); draw(); const h = on.querySelectorAll('.stgrip')[to]; if (h) h.focus(); };
      const draw = () => {
        m.querySelector('#atnn').textContent = cols.length; on.innerHTML = cols.map((id, i) => { const c = A.col(id, DF); return `<div class="atr" data-i="${i}"><button type="button" class="sti stgrip" aria-label="Mover ${esc(c.l)}: arrasta, ou usa as setas do teclado">${ico('grip')}</button><span>${esc(c.l)}<small>${esc(c.g)}</small></span><button type="button" class="sti" data-up="${i}" aria-label="Subir ${esc(c.l)}" ${i ? '' : 'disabled'}>${ico('up')}</button><button type="button" class="sti" data-dn="${i}" aria-label="Descer ${esc(c.l)}" ${i < cols.length - 1 ? '' : 'disabled'}>${ico('down')}</button><button type="button" class="sti" data-rm="${i}" aria-label="Tirar ${esc(c.l)}">${ico('x')}</button></div>`; }).join('') || '<div class="mut">Escolhe pelo menos uma coluna.</div>';
        m.querySelector('#atok').disabled = m.querySelector('#atas').disabled = !cols.length;
        on.querySelectorAll('.stgrip').forEach((h, i) => {
          h.addEventListener('keydown', e => { const k = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (k) { e.preventDefault(); move(i, i + k); } });
          h.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); const R = [...on.querySelectorAll('.atr')], me = R[i], box = R.map(r => r.getBoundingClientRect()), y0 = e.clientY, s0 = on.scrollTop; let to = i; h.setPointerCapture(e.pointerId); me.classList.add('drag');
            const mv = x => { const y = x.clientY + on.scrollTop - s0; me.style.transform = `translateY(${y - y0}px)`; to = box.findIndex(b => y < b.top + b.height); if (to < 0) to = R.length - 1; R.forEach((r, j) => { if (r !== me) r.style.transform = j > i && j <= to ? `translateY(${-box[i].height}px)` : j < i && j >= to ? `translateY(${box[i].height}px)` : ''; }); };
            const end = x => { h.removeEventListener('pointermove', mv); R.forEach(r => { r.style.transform = ''; r.classList.remove('drag'); }); if (x.type === 'pointerup') move(i, to); }; h.addEventListener('pointermove', mv); h.addEventListener('pointerup', end, { once: true }); h.addEventListener('pointercancel', end, { once: true }); }); });
        const y = all.scrollTop, w = norm(find.trim()); all.innerHTML = G.map(([g, L]) => { const l = L.filter(c => !w || norm([c.l, c.h, g, root.Nome(c.l), root.Nome(g)].join(' ')).includes(w)); return l.length ? `<fieldset><legend>${esc(g)}</legend>${l.map(c => `<label><input type="checkbox" data-c="${esc(c.id)}" ${cols.includes(c.id) ? 'checked' : ''}><span>${esc(c.l)}</span></label>`).join('')}</fieldset>` : ''; }).join('') || '<div class="mut">Nenhuma coluna com esse nome.</div>'; all.scrollTop = y;
      };
      draw(); m.addEventListener('click', e => { const b = e.target.closest('[data-up],[data-dn],[data-rm]'); if (!b) return; const s = b.dataset; if (s.rm != null) { cols.splice(+s.rm, 1); draw(); } else move(+(s.up ?? s.dn), +(s.up ?? s.dn) + (s.up != null ? -1 : 1)); });
      all.addEventListener('change', e => { const id = e.target.dataset.c; if (e.target.checked) { if (cols.length >= A.MAX) { e.target.checked = false; return toast(`No máximo ${A.MAX} colunas`); } cols.push(id); } else cols = cols.filter(k => k !== id); draw(); const i = [...all.querySelectorAll('input')].find(x => x.dataset.c === id); if (i) i.focus({ preventScroll: true }); if (cols.at(-1) === id) on.scrollTop = on.scrollHeight; });
      const opts = K2 => { K2.plain = !m.querySelector('#ato1').checked; K2.flat = !m.querySelector('#ato2').checked; K2.dense = m.querySelector('#ato3').checked; }, save = async K2 => { opts(K2); S.settings.ativos = K2; keep(); closeModal(); render(); await saveSettings(); };
      q('#atq', 'input', e => { find = e.target.value; draw(); all.scrollTop = 0; }); q('#atx', 'click', closeModal);
      q('#atok', 'click', () => { const K2 = cfg(); if (view.own) { const t = K2.my.find(t => t.id === view.id); if (t) t.cols = cols; } else if (cols.join('|') === base.cols.join('|')) delete K2.mod[view.id]; else if (cols.join('|') !== view.cols.join('|') || view.mod) K2.mod[view.id] = cols; save(K2); });
      q('#atas', 'click', () => { const n = m.querySelector('#atnew'); n.hidden = !n.hidden; if (!n.hidden) m.querySelector('#atname').focus(); });
      q('#atnew', 'submit', e => { e.preventDefault(); const name = m.querySelector('#atname').value.trim(), K2 = cfg(); if (!name) return; if (K2.my.length >= 20) return toast('No máximo 20 modelos teus'); const id = rid('m_'); K2.my.push({ id, name, cols }); pref.t[f] = id; save(K2); });
      q('#atdef', 'click', () => { const K2 = cfg(); delete K2.mod[view.id]; save(K2); });
      q('#atdel', 'click', () => { if (!confirm(`Apagar o modelo «${view.name}»?`)) return; const K2 = cfg(); K2.my = K2.my.filter(t => t.id !== view.id); for (const k in pref.t) if (pref.t[k] === view.id) delete pref.t[k]; save(K2); });
    }

    function bind(on) {
      if (!on1()) return; const f = S.aF || 'all', w = $('.atw'), pl = $('.atpls'); if (w) { w.scrollLeft = S.atX || 0; w.scrollTop = S.atY || 0; w.addEventListener('scroll', () => { S.atX = w.scrollLeft; S.atY = w.scrollTop; }, { passive: true }); }
      if (pl) { const b = pl.querySelector('.on'); if (b && (b.offsetLeft + b.offsetWidth > pl.clientWidth)) pl.scrollLeft = b.offsetLeft - 20; }
      on('.atpl', 'click', e => { pref.t[f] = e.currentTarget.dataset.v; delete pref.s[f]; S.atX = S.atY = 0; keep(); render(); });
      on('.ath', 'click', e => { const id = e.currentTarget.dataset.c, s = pref.s[f], d0 = id === 'name' || ['t', 'zone'].includes((A.col(id, defs()) || {}).f) ? 1 : -1; if (!s || s.id !== id) pref.s[f] = { id, dir: d0 }; else if (s.dir === d0) s.dir = -d0; else delete pref.s[f]; keep(); render(); const b = [...document.querySelectorAll('.ath')].find(b => b.dataset.c === id); if (b) b.focus({ preventScroll: true }); });
      on('.atz', 'click', e => { const v = e.currentTarget.dataset.v; S.aZ = S.aZ === v ? '' : v; S.atY = 0; render(); }); on('#atzx', 'click', () => { S.aZ = ''; render(); });
      on('#atcols', 'click', () => editor(f)); on('#atcsv', 'click', () => download('ativos-' + today() + '.csv', S.atCsv(), 'text/csv;charset=utf-8'));
      on('#atagain', 'click', () => { for (const k in S.co) if (S.co[k].err) delete S.co[k]; render(); });
    }
    return { zonePill, table, bind, reset, soon };
  };
})(typeof window !== 'undefined' ? window : globalThis);
