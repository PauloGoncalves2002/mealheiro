// Super Tabela, antes «Gráficos de empresas» (browser + Node): os dados que se podem desenhar e as fórmulas de quem usa. Sem dependências.
// As fórmulas são lidas aqui, sem executar código: [dados], números, + - * / ^ ( ) < > e as funções de FN.
(function (root) {
  const G = {}, Fund = root.Fund || require('./fund.js'), has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // [grupo, nome, formato, campo ou =fórmula]. Formatos: m dinheiro, p percentagem, x vezes, d dinheiro por ação, n número.
  // Nos trimestres, o que compara com o preço ou com o balanço usa os últimos 12 meses (campos t_).
  G.CAT = [
    ['Resultados', 'Receitas', 'm', 'rev'], ['Resultados', 'Lucro bruto', 'm', 'gp'], ['Resultados', 'Resultado operacional', 'm', 'op'], ['Resultados', 'Lucro líquido', 'm', 'ni'], ['Resultados', 'Investigação', 'm', 'rd'], ['Resultados', 'Lucro por ação', 'd', 'eps'],
    ['Caixa', 'Fluxo operacional', 'm', 'ocf'], ['Caixa', 'Investimento', 'm', 'cx'], ['Caixa', 'Fluxo de caixa livre', 'm', 'fcf'], ['Caixa', 'Fluxo livre por ação', 'd', 'fcfps'], ['Caixa', 'Dividendos', 'm', 'div'], ['Caixa', 'Compra de ações próprias', 'm', 'buy'], ['Caixa', 'Pago em ações aos empregados', 'm', 'sbc'],
    ['Balanço', 'Dinheiro', 'm', 'cash'], ['Balanço', 'Dívida', 'm', 'debt'], ['Balanço', 'Capital próprio', 'm', 'eq'], ['Balanço', 'Ativo', 'm', 'assets'], ['Balanço', 'Ações', 'n', 'sh'], ['Balanço', 'Dívida / capital próprio', 'x', '=[Dívida] / [Capital próprio]'],
    ['Margens', 'Margem bruta', 'p', '=[Lucro bruto] / [Receitas] * 100'], ['Margens', 'Margem operacional', 'p', '=[Resultado operacional] / [Receitas] * 100'], ['Margens', 'Margem líquida', 'p', '=[Lucro líquido] / [Receitas] * 100'], ['Margens', 'Margem de fluxo livre', 'p', '=[Fluxo de caixa livre] / [Receitas] * 100'],
    ['Rentabilidade', 'ROE', 'p', 'roe'], ['Rentabilidade', 'ROIC', 'p', 'roic'],
    ['Crescimento', 'Crescimento das receitas', 'p', '=cresc([Receitas])'], ['Crescimento', 'Crescimento do lucro por ação', 'p', '=cresc([Lucro por ação])'], ['Crescimento', 'Crescimento do fluxo livre', 'p', '=cresc([Fluxo de caixa livre])'], ['Crescimento', 'Receitas, por ano em 3 anos', 'p', '=cagr([Receitas]; 3)'], ['Crescimento', 'Variação das ações', 'p', '=cresc([Ações])'],
    ['Avaliação', 'Preço', 'd', 'px'], ['Avaliação', 'Capitalização', 'm', '=[Preço] * [Ações]'], ['Avaliação', 'P/E', 'x', 'pe'], ['Avaliação', 'Preço / fluxo livre', 'x', 'pfcf'], ['Avaliação', 'Preço / vendas', 'x', 'ps'], ['Avaliação', 'Retorno do fluxo livre', 'p', 'fcfy'],
  ].map(([g, k, f, s]) => ({ g, k, f, s }));
  const BASE = Object.fromEntries(G.CAT.map(d => [d.k, d]));
  G.FORMATS = { p: 'Percentagem', x: 'Vezes (×)', m: 'Dinheiro', d: 'Dinheiro por ação', n: 'Número' };
  G.FN = { cresc: [1, 2, 'cresc(x) ou cresc(x; anos): variação em % face a um ano antes'], cagr: [2, 2, 'cagr(x; anos): crescimento médio por ano, em %'], media: [2, 2, 'media(x; n): média dos últimos n períodos'], anterior: [1, 2, 'anterior(x) ou anterior(x; n): o valor de n períodos antes'], min: [2, 9, 'min(a; b)'], max: [2, 9, 'max(a; b)'], abs: [1, 1, 'abs(x): sem o sinal'], se: [3, 3, 'se(condição; então; senão)'] };
  G.MAX = 6;

  // texto → árvore; lança um Error com uma mensagem para mostrar
  G.parse = function (src) {
    src = String(src || ''); if (!src.trim()) throw Error('Escreve uma fórmula ou toca nos dados'); if (src.length > 500) throw Error('A fórmula é demasiado comprida');
    const T = []; let i = 0;
    while (i < src.length) {
      const c = src[i], rest = src.slice(i); let m;
      if (/\s/.test(c)) { i++; continue; }
      if (c === '[') { const j = src.indexOf(']', i); if (j < 0) throw Error('Falta fechar um [ ]'); T.push({ t: 'ref', v: src.slice(i + 1, j).trim() }); i = j + 1; continue; }
      if ((m = /^\d+([.,]\d+)?/.exec(rest))) { T.push({ t: 'num', v: +m[0].replace(',', '.') }); i += m[0].length; continue; }
      if ((m = /^[a-zà-ú]+/i.exec(rest))) { const v = m[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); if (!has(G.FN, v)) throw Error('Não conheço «' + m[0] + '». Os dados escrevem-se entre [ ]'); T.push({ t: 'fn', v }); i += m[0].length; continue; }
      if ('+-*/^();<>'.includes(c)) { T.push({ t: c }); i++; continue; }
      throw Error('Não percebo «' + c + '»');
    }
    let p = 0; const at = t => T[p] && T[p].t === t, eat = t => { if (!at(t)) throw Error(t === ')' ? 'Falta fechar um parêntesis' : 'Depois do nome de uma função vem um parêntesis'); p++; };
    const bin = (next, ops) => () => { let a = next(); while (T[p] && ops.includes(T[p].t)) { const o = T[p++].t; a = { o, a, b: next() }; } return a; };
    const atom = () => {
      const k = T[p]; if (!k) throw Error('A fórmula está incompleta'); p++;
      if (k.t === 'num') return { n: k.v }; if (k.t === 'ref') return { r: k.v }; if (k.t === '-') return { o: '-', a: { n: 0 }, b: pow() };
      if (k.t === '(') { const a = cmp(); eat(')'); return a; }
      if (k.t === 'fn') { eat('('); const L = [cmp()]; while (at(';')) { p++; L.push(cmp()); } eat(')'); const [a, b] = G.FN[k.v]; if (L.length < a || L.length > b) throw Error(`«${k.v}» precisa de ${a}${b > a ? ' ou mais' : ''} ${a === 1 && b === 1 ? 'valor' : 'valores'}, separados por ;`); return { f: k.v, L }; }
      throw Error('A fórmula está incompleta');
    };
    const pow = () => { const a = atom(); if (at('^')) { p++; return { o: '^', a, b: pow() }; } return a; };
    const mul = bin(pow, ['*', '/']), add = bin(mul, ['+', '-']), cmp = bin(add, ['<', '>']), out = cmp();
    if (p < T.length) throw Error('Sobra texto no fim da fórmula'); return out;
  };
  const refs = a => a.r != null ? [a.r] : [...(a.a ? refs(a.a) : []), ...(a.b ? refs(a.b) : []), ...(a.L || []).flatMap(refs)];
  // dados e fórmulas próprias ({ nome: { f, s } }), num só dicionário
  G.defs = own => { const o = Object.assign(Object.create(null), BASE); for (const [k, d] of Object.entries(own || {})) if (d && d.s && !o[k]) o[k] = { g: 'As minhas', k, f: G.FORMATS[d.f] ? d.f : 'n', s: '=' + d.s, own: true }; return o; };
  // confirma uma fórmula: o que há de errado nela, ou ''. name: o nome que vai ter (para não se usar a si própria)
  G.check = function (src, defs, name) {
    try { const seen = new Set(), walk = s => { for (const r of refs(G.parse(s))) { if (r === name) throw Error('A fórmula usa-se a si própria'); const d = defs[r]; if (!d) throw Error('Não conheço [' + r + ']'); if (d.s[0] === '=' && !seen.has(r)) { seen.add(r); walk(d.s.slice(1)); } } }; walk(src); return ''; } catch (e) { return e.message; }
  };

  // Linhas de uma empresa, do período mais antigo para o mais recente. f: as contas (Fund.normalize); px: preços do fecho
  // [[data, preço], ...] na moeda das contas; q: por trimestre. k é o período: o ano fiscal ou o trimestre do calendário a
  // que a maior parte dos dias pertence, para comparar empresas com anos fiscais diferentes.
  G.rows = function (f, splits, px, q) {
    const S = (q ? f.quarters : f.annual).map(r => Fund.derive(r, splits)), at = end => { let v = null; for (const p of px || []) { if (p[0] > end) break; v = p; } return v && Date.parse(end) - Date.parse(v[0]) < 10 * 864e5 ? v[1] : null; };
    return S.map((r, i) => {
      const y = q ? Fund.window(f.quarters.slice(Math.max(0, i - 3), i + 1), splits) : r, o = { ...r, px: at(r.end) }, pos = (a, b) => (a != null && b > 0 ? a / b : null), pc = v => (v == null ? null : v * 100);
      const mid = new Date(Date.parse(r.end) - 45 * 864e5); o.k = q ? mid.getUTCFullYear() + '-' + (Math.floor(mid.getUTCMonth() / 3) + 1) : String(r.y);
      o.pe = y ? pos(o.px, y.eps) : null; o.pfcf = y ? pos(o.px, y.fcfps) : null; o.ps = y ? pos(o.px, y.rps) : null; o.fcfy = y && y.fcfps != null && o.px > 0 ? y.fcfps / o.px * 100 : null; o.roe = y ? pc(pos(y.ni, r.eq)) : null;
      // ROIC: resultado operacional menos 21% de imposto, sobre o capital próprio mais a dívida menos o dinheiro
      const cap = r.eq == null ? null : r.eq + (r.debt || 0) - (r.cash || 0); o.roic = y && y.op != null ? pc(pos(y.op * 0.79, cap)) : null; return o;
    });
  };
  // valores de um dado ou fórmula em cada linha (null onde não se sabe). q: as linhas são trimestres (um ano são 4)
  G.values = function (rows, name, defs, q) { return G.formula(rows, null, name, defs, q); };
  G.formula = function (rows, src, name, defs, q) {
    const trees = Object.create(null), memo = new Map(), step = q ? 4 : 1; let left = 200000;
    // o período n antes, se não faltar nenhum pelo meio
    const back = (i, n) => { const j = i - n; if (i < 0 || !(j >= 0) || j >= rows.length) return -1; const d = (Date.parse(rows[i].end) - Date.parse(rows[j].end)) / 864e5 / (365.25 / step); return Math.abs(d - n) < 0.3 ? j : -1; };
    const ok = v => (typeof v === 'number' && isFinite(v) ? v : null);
    const val = (k, i, deep) => {
      if (i < 0 || !rows[i] || deep > 30) return null; const d = defs[k]; if (!d) return null; if (d.s[0] !== '=') return ok(rows[i][d.s]);
      const id = k + '|' + i; if (memo.has(id)) return memo.get(id); if (!trees[k]) { try { trees[k] = G.parse(d.s.slice(1)); } catch (_) { trees[k] = { n: NaN }; } }
      const v = ok(ev(trees[k], i, deep + 1)); memo.set(id, v); return v;
    };
    const ev = (a, i, deep) => {
      if (--left < 0 || i < 0) return null; const E = (x, j = i) => ev(x, j, deep);
      if ('n' in a) return a.n; if (a.r != null) return val(a.r, i, deep);
      if (a.o) { const x = E(a.a), y = E(a.b); if (x == null || y == null) return null; return ok(a.o === '+' ? x + y : a.o === '-' ? x - y : a.o === '*' ? x * y : a.o === '/' ? (y === 0 ? null : x / y) : a.o === '^' ? Math.pow(x, y) : a.o === '<' ? +(x < y) : +(x > y)); }
      const [x, y, z] = a.L, n = y && a.f !== 'se' ? Math.min(100, Math.max(1, Math.round(E(y) || 1))) : 1;
      if (a.f === 'anterior') return E(x, back(i, n));
      if (a.f === 'cresc' || a.f === 'cagr') { const u = E(x), v = E(x, back(i, n * step)); return u == null || !(v > 0) || (a.f === 'cagr' && u <= 0) ? null : a.f === 'cresc' ? (u / v - 1) * 100 : (Math.pow(u / v, 1 / n) - 1) * 100; }
      if (a.f === 'media') { let s = 0; for (let j = 0; j < n; j++) { const v = E(x, j ? back(i, j) : i); if (v == null) return null; s += v; } return s / n; }
      if (a.f === 'abs') { const v = E(x); return v == null ? null : Math.abs(v); }
      if (a.f === 'se') { const c = E(x); return c == null ? null : c ? E(y) : E(z); }
      const L = a.L.map(v => E(v)); return L.includes(null) ? null : Math[a.f](...L);
    };
    if (src == null) return rows.map((_, i) => val(name, i, 0));
    const t = G.parse(src); return rows.map((_, i) => ok(ev(t, i, 0)));
  };
  // primeiro valor positivo = 100
  G.base100 = v => { const b = v.find(x => x != null); return v.map(x => (x == null || !(b > 0) ? null : x / b * 100)); };
  // limpa o que vem guardado: { list: [{ id, name, q, n, base, s: [{ co, k, t, c }] }], own: { nome: { f, s } } }
  G.clean = function (x) {
    x = x && typeof x === 'object' ? x : {}; const own = {}; for (const [k, d] of Object.entries(x.own || {}).slice(0, 60)) if (d && typeof d.s === 'string') own[k] = { f: d.f, s: d.s };
    const list = (Array.isArray(x.list) ? x.list : []).filter(g => g && g.id).map(g => ({ id: String(g.id), name: String(g.name || 'Gráfico').slice(0, 60), q: !!g.q, n: [3, 5, 10, 99].includes(g.n) ? g.n : 5, base: !!g.base, cos: (g.cos || []).map(String).slice(0, 12),
      s: (g.s || []).filter(s => s && s.co && s.k).slice(0, G.MAX).map(s => ({ co: String(s.co), k: String(s.k), t: s.t === 'bar' ? 'bar' : 'line', c: s.c >= 0 && s.c < G.MAX ? s.c | 0 : 0, ...(s.off ? { off: true } : {}) })) })); return { list, own };
  };
  root.Graf = G;
  if (typeof module !== 'undefined') module.exports = G;
})(typeof window !== 'undefined' ? window : globalThis);
