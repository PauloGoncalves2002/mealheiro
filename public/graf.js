// Super Tabela, antes «Gráficos de empresas» (browser + Node): os dados que se podem desenhar e as fórmulas de quem usa. Sem dependências.
// As fórmulas são lidas aqui, sem executar código: [dados], números, + - * / ^ ( ) < > e as funções de FN.
(function (root) {
  const G = {}, Fund = root.Fund || require('./fund.js'), has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // [grupo, nome, formato, campo ou =fórmula, sai dinheiro (nas contas mostra-se com sinal negativo)]. Formatos: m dinheiro, p percentagem, x vezes, d dinheiro por ação, n número.
  // Nos trimestres, o que compara com o preço ou com o balanço usa os últimos 12 meses (campos t_).
  G.CAT = [
    ['Resultados', 'Receitas', 'm', 'rev'], ['Resultados', 'Custo das vendas', 'm', 'cost'], ['Resultados', 'Lucro bruto', 'm', 'gp'], ['Resultados', 'Investigação', 'm', 'rd'], ['Resultados', 'Vendas e marketing', 'm', 'sm'], ['Resultados', 'Administração', 'm', 'ga'], ['Resultados', 'Vendas e administração', 'm', 'sga'], ['Resultados', 'Despesas operacionais', 'm', '=[Lucro bruto] - [Resultado operacional]'], ['Resultados', 'Resultado operacional', 'm', 'op'], ['Resultados', 'Depreciação e amortização', 'm', 'da'], ['Resultados', 'EBITDA', 'm', 'ebitda'], ['Resultados', 'Juros', 'm', 'int'], ['Resultados', 'Rendimento de juros', 'm', 'inti'], ['Resultados', 'Resultado antes de impostos', 'm', 'ebt'], ['Resultados', 'Impostos', 'm', 'tax'], ['Resultados', 'Lucro líquido', 'm', 'ni'], ['Resultados', 'Lucro por ação', 'd', 'eps'], ['Resultados', 'Lucro por ação, sem diluição', 'd', 'epsb'], ['Resultados', 'Dividendo por ação', 'd', 'dps'],
    ['Resultados', 'Outras despesas operacionais', 'm', 'oex'], ['Resultados', 'Outros resultados não operacionais', 'm', 'ono'], ['Resultados', 'Total não operacional', 'm', 'nop'], ['Resultados', 'Operações descontinuadas', 'm', 'disc'], ['Resultados', 'Lucro consolidado', 'm', 'nic'], ['Resultados', 'Lucro de interesses minoritários', 'm', 'nci'], ['Resultados', 'Amortização de intangíveis', 'm', 'amo'], ['Resultados', 'NOPAT', 'm', 'nopat'],
    ['Caixa', 'Fluxo operacional', 'm', 'ocf'], ['Caixa', 'Investimento', 'm', 'cx'], ['Caixa', 'Fluxo de caixa livre', 'm', 'fcf'], ['Caixa', 'Fluxo livre por ação', 'd', 'fcfps'], ['Caixa', 'Pago em ações aos empregados', 'm', 'sbc'], ['Caixa', 'Fluxo livre menos ações pagas', 'm', '=[Fluxo de caixa livre] - [Pago em ações aos empregados]'], ['Caixa', 'Compra de empresas', 'm', 'acq'], ['Caixa', 'Fluxo de investimento', 'm', 'icf'], ['Caixa', 'Dívida emitida', 'm', 'dbi'], ['Caixa', 'Dívida paga', 'm', 'dbr'], ['Caixa', 'Ações emitidas', 'm', 'iss'], ['Caixa', 'Dividendos', 'm', 'div'], ['Caixa', 'Compra de ações próprias', 'm', 'buy'], ['Caixa', 'Fluxo de financiamento', 'm', 'fif'], ['Caixa', 'Impostos pagos', 'm', 'taxp'], ['Caixa', 'Juros pagos', 'm', 'intp'],
    ['Caixa', 'Outros ajustes', 'm', 'oadj'], ['Caixa', 'Variação de clientes', 'm', 'drec'], ['Caixa', 'Variação do inventário', 'm', 'dinv'], ['Caixa', 'Variação de fornecedores', 'm', 'dap'], ['Caixa', 'Variação de despesas a pagar', 'm', 'dacc'], ['Caixa', 'Variação de impostos a pagar', 'm', 'dtax'], ['Caixa', 'Variação de receitas por entregar', 'm', 'ddef'], ['Caixa', 'Outras variações operacionais', 'm', 'doth'], ['Caixa', 'Impostos diferidos', 'm', 'dtx'], ['Caixa', 'Venda de ativos fixos', 'm', 'sppe'], ['Caixa', 'Compra de aplicações', 'm', 'pinv', true], ['Caixa', 'Venda de aplicações', 'm', 'sinv'], ['Caixa', 'Venda de empresas', 'm', 'sbus'], ['Caixa', 'Outros fluxos de investimento', 'm', 'oinv'], ['Caixa', 'Dívida de curto prazo, saldo', 'm', 'dsn'], ['Caixa', 'Dívida emitida menos paga', 'm', 'dnet'], ['Caixa', 'Ações emitidas menos compradas', 'm', 'snet'], ['Caixa', 'Outros fluxos de financiamento', 'm', 'ofin'], ['Caixa', 'Impostos retidos em ações dos empregados', 'm', 'twh', true], ['Caixa', 'Efeito do câmbio no dinheiro', 'm', 'fxe'], ['Caixa', 'Variação do dinheiro', 'm', 'dcash'], ['Caixa', 'Fluxo livre com dívida', 'm', 'lfcf'], ['Caixa', 'Fluxo livre sem dívida', 'm', 'ufcf'],
    ['Balanço', 'Dinheiro', 'm', 'cash'], ['Balanço', 'Clientes', 'm', 'rec'], ['Balanço', 'Inventário', 'm', 'inv'], ['Balanço', 'Ativo corrente', 'm', 'ac'], ['Balanço', 'Aplicações a longo prazo', 'm', 'lti'], ['Balanço', 'Ativos fixos', 'm', 'ppe'], ['Balanço', 'Goodwill', 'm', 'gw'], ['Balanço', 'Outros intangíveis', 'm', 'intg'], ['Balanço', 'Ativo', 'm', 'assets'], ['Balanço', 'Fornecedores', 'm', 'ap'], ['Balanço', 'Receitas por entregar', 'm', 'defr'], ['Balanço', 'Passivo corrente', 'm', 'lc'], ['Balanço', 'Dívida', 'm', 'debt'], ['Balanço', 'Dívida menos dinheiro', 'm', '=[Dívida] - [Dinheiro]'], ['Balanço', 'Passivo', 'm', 'liab'], ['Balanço', 'Lucros acumulados', 'm', 're'], ['Balanço', 'Capital próprio', 'm', 'eq'], ['Balanço', 'Fundo de maneio', 'm', '=[Ativo corrente] - [Passivo corrente]'], ['Balanço', 'Capital próprio por ação', 'd', '=[Capital próprio] / [Ações]'], ['Balanço', 'Ações', 'n', 'sh'], ['Balanço', 'Ações, sem diluição', 'n', 'shb'],
    ['Balanço', 'Dinheiro e equivalentes', 'm', 'cce'], ['Balanço', 'Aplicações a curto prazo', 'm', 'sti'], ['Balanço', 'Outros valores a receber', 'm', 'orec'], ['Balanço', 'Outros ativos correntes', 'm', 'oca'], ['Balanço', 'Direitos de uso (rendas)', 'm', 'rou'], ['Balanço', 'Outros ativos a longo prazo', 'm', 'ola'], ['Balanço', 'Despesas a pagar', 'm', 'acc'], ['Balanço', 'Dívida a curto prazo', 'm', 'dst'], ['Balanço', 'Rendas a pagar num ano', 'm', 'lsc'], ['Balanço', 'Outros passivos correntes', 'm', 'ocl'], ['Balanço', 'Dívida a longo prazo', 'm', 'dlt'], ['Balanço', 'Rendas a longo prazo', 'm', 'lsl'], ['Balanço', 'Outros passivos a longo prazo', 'm', 'oll'], ['Balanço', 'Passivo a longo prazo', 'm', 'll'], ['Balanço', 'Capital social', 'm', 'cs'], ['Balanço', 'Prémios de emissão', 'm', 'apic'], ['Balanço', 'Ações próprias', 'm', 'trs'], ['Balanço', 'Outro rendimento integral', 'm', 'aoci'], ['Balanço', 'Outro capital próprio', 'm', 'oeq'], ['Balanço', 'Interesses minoritários', 'm', 'min'], ['Balanço', 'Capital próprio total', 'm', 'eqt'], ['Balanço', 'Passivo e capital próprio', 'm', 'le'], ['Balanço', 'Ações em circulação', 'n', 'sho'], ['Balanço', 'Capital próprio tangível', 'm', '=[Capital próprio] - [Goodwill] - [Outros intangíveis]'],
    ['Por ação', 'Receitas por ação', 'd', '=[Receitas] / [Ações]'], ['Por ação', 'Lucro bruto por ação', 'd', '=[Lucro bruto] / [Ações]'], ['Por ação', 'EBITDA por ação', 'd', '=[EBITDA] / [Ações]'], ['Por ação', 'Resultado operacional por ação', 'd', '=[Resultado operacional] / [Ações]'], ['Por ação', 'Fluxo operacional por ação', 'd', '=[Fluxo operacional] / [Ações]'], ['Por ação', 'Investimento por ação', 'd', '=[Investimento] / [Ações]'], ['Por ação', 'Dinheiro por ação', 'd', '=[Dinheiro] / [Ações]'], ['Por ação', 'Dívida por ação', 'd', '=[Dívida] / [Ações]'],
    ['Margens', 'Margem bruta', 'p', '=[Lucro bruto] / [Receitas] * 100'], ['Margens', 'Margem EBITDA', 'p', '=[EBITDA] / [Receitas] * 100'], ['Margens', 'Margem operacional', 'p', '=[Resultado operacional] / [Receitas] * 100'], ['Margens', 'Margem líquida', 'p', '=[Lucro líquido] / [Receitas] * 100'], ['Margens', 'Margem de fluxo operacional', 'p', '=[Fluxo operacional] / [Receitas] * 100'], ['Margens', 'Margem de fluxo livre', 'p', '=[Fluxo de caixa livre] / [Receitas] * 100'], ['Margens', 'Investigação / receitas', 'p', '=[Investigação] / [Receitas] * 100'], ['Margens', 'Vendas e administração / receitas', 'p', '=[Vendas e administração] / [Receitas] * 100'], ['Margens', 'Pago em ações / receitas', 'p', '=[Pago em ações aos empregados] / [Receitas] * 100'], ['Margens', 'Investimento / receitas', 'p', '=[Investimento] / [Receitas] * 100'], ['Margens', 'Taxa de imposto', 'p', '=se([Resultado antes de impostos] > 0; [Impostos] / [Resultado antes de impostos] * 100; 0 / 0)'],
    ['Margens', 'Margem antes de impostos', 'p', '=[Resultado antes de impostos] / [Receitas] * 100'], ['Margens', 'Margem NOPAT', 'p', '=[NOPAT] / [Receitas] * 100'], ['Margens', 'Margem de fluxo livre com dívida', 'p', '=[Fluxo livre com dívida] / [Receitas] * 100'], ['Margens', 'Depreciação / receitas', 'p', '=[Depreciação e amortização] / [Receitas] * 100'],
    ['Rentabilidade', 'ROE', 'p', 'roe'], ['Rentabilidade', 'ROIC', 'p', 'roic'], ['Rentabilidade', 'ROA', 'p', 'roa'], ['Rentabilidade', 'Rotação do ativo', 'x', 'at'], ['Rentabilidade', 'Fluxo livre / lucro', 'p', 'conv'], ['Rentabilidade', 'ROCE', 'p', 'roce'], ['Rentabilidade', 'Rentabilidade do capital tangível', 'p', 'rote'], ['Rentabilidade', 'Rotação do inventário', 'x', 'invt'], ['Rentabilidade', 'Dias a receber de clientes', 'n', 'dso'], ['Rentabilidade', 'Dias de inventário', 'n', 'dio'], ['Rentabilidade', 'Dias a pagar a fornecedores', 'n', 'dpo'], ['Rentabilidade', 'Ciclo de caixa, em dias', 'n', 'ccc'],
    ['Solidez', 'Dívida / capital próprio', 'x', '=[Dívida] / [Capital próprio]'], ['Solidez', 'Dívida menos dinheiro / EBITDA', 'x', 'nde'], ['Solidez', 'Cobertura dos juros', 'x', '=[Resultado operacional] / [Juros]'], ['Solidez', 'Liquidez geral', 'x', '=[Ativo corrente] / [Passivo corrente]'], ['Solidez', 'Liquidez reduzida', 'x', '=([Ativo corrente] - [Inventário]) / [Passivo corrente]'], ['Solidez', 'Dívida / EBITDA', 'x', 'dbe'], ['Solidez', 'Dívida / ativo', 'p', '=[Dívida] / [Ativo] * 100'], ['Solidez', 'Dívida / fluxo livre', 'x', 'dbf'], ['Solidez', 'Liquidez imediata', 'x', '=[Dinheiro] / [Passivo corrente]'], ['Solidez', 'EBITDA / juros', 'x', '=[EBITDA] / [Juros]'], ['Solidez', 'Ativo / capital próprio', 'x', '=[Ativo] / [Capital próprio]'],
    ['Crescimento', 'Crescimento das receitas', 'p', '=cresc([Receitas])'], ['Crescimento', 'Crescimento do lucro bruto', 'p', '=cresc([Lucro bruto])'], ['Crescimento', 'Crescimento do resultado operacional', 'p', '=cresc([Resultado operacional])'], ['Crescimento', 'Crescimento do lucro por ação', 'p', '=cresc([Lucro por ação])'], ['Crescimento', 'Crescimento do fluxo livre', 'p', '=cresc([Fluxo de caixa livre])'], ['Crescimento', 'Crescimento do dividendo', 'p', '=cresc([Dividendo por ação])'], ['Crescimento', 'Receitas, por ano em 3 anos', 'p', '=cagr([Receitas]; 3)'], ['Crescimento', 'Receitas, por ano em 5 anos', 'p', '=cagr([Receitas]; 5)'], ['Crescimento', 'Lucro por ação, por ano em 3 anos', 'p', '=cagr([Lucro por ação]; 3)'], ['Crescimento', 'Lucro por ação, por ano em 5 anos', 'p', '=cagr([Lucro por ação]; 5)'], ['Crescimento', 'Fluxo livre, por ano em 3 anos', 'p', '=cagr([Fluxo de caixa livre]; 3)'], ['Crescimento', 'Variação das ações', 'p', '=cresc([Ações])'], ['Crescimento', 'Crescimento do EBITDA', 'p', '=cresc([EBITDA])'], ['Crescimento', 'Crescimento do lucro líquido', 'p', '=cresc([Lucro líquido])'], ['Crescimento', 'Crescimento do fluxo operacional', 'p', '=cresc([Fluxo operacional])'], ['Crescimento', 'Receitas, por ano em 10 anos', 'p', '=cagr([Receitas]; 10)'], ['Crescimento', 'Lucro por ação, por ano em 10 anos', 'p', '=cagr([Lucro por ação]; 10)'], ['Crescimento', 'Fluxo livre, por ano em 5 anos', 'p', '=cagr([Fluxo de caixa livre]; 5)'], ['Crescimento', 'Dividendo, por ano em 5 anos', 'p', '=cagr([Dividendo por ação]; 5)'],
    ['Avaliação', 'Preço', 'd', 'px'], ['Avaliação', 'Capitalização', 'm', '=[Preço] * [Ações]'], ['Avaliação', 'Valor da empresa', 'm', 'ev'], ['Avaliação', 'P/E', 'x', 'pe'], ['Avaliação', 'Preço / fluxo livre', 'x', 'pfcf'], ['Avaliação', 'Preço / vendas', 'x', 'ps'], ['Avaliação', 'Preço / capital próprio', 'x', 'pb'], ['Avaliação', 'Valor da empresa / EBITDA', 'x', 'eve'], ['Avaliação', 'Valor da empresa / resultado operacional', 'x', 'evo'], ['Avaliação', 'Valor da empresa / vendas', 'x', 'evs'], ['Avaliação', 'Retorno do fluxo livre', 'p', 'fcfy'], ['Avaliação', 'Retorno dos dividendos', 'p', 'dy'], ['Avaliação', 'Dividendos e compra de ações / capitalização', 'p', 'shy'], ['Avaliação', 'Lucro pago em dividendos', 'p', 'pay'],
    ['Avaliação', 'Preço / lucro bruto', 'x', 'pgp'], ['Avaliação', 'Preço / fluxo operacional', 'x', 'pocf'], ['Avaliação', 'Preço / fluxo livre com dívida', 'x', 'plf'], ['Avaliação', 'PEG', 'x', '=se([Crescimento do lucro por ação] > 0; [P/E] / [Crescimento do lucro por ação]; 0 / 0)'], ['Avaliação', 'Valor da empresa / lucro bruto', 'x', 'evg'], ['Avaliação', 'Valor da empresa / fluxo operacional', 'x', 'evc'], ['Avaliação', 'Valor da empresa / fluxo livre', 'x', 'evf'], ['Avaliação', 'Retorno dos lucros', 'p', 'ey'], ['Avaliação', 'Retorno do fluxo livre com dívida', 'p', 'lfy'], ['Avaliação', 'Compra de ações / capitalização', 'p', 'by'], ['Avaliação', 'Dívida paga / capitalização', 'p', 'dpy'], ['Avaliação', 'Retorno total para o acionista', 'p', 'ty'], ['Avaliação', 'Fluxo livre pago em dividendos', 'p', 'payf'],
  ].map(([g, k, f, s, out]) => ({ g, k, f, s, ...(out ? { out } : {}) }));
  // o que já existia e também é dinheiro que sai
  for (const d of G.CAT) if (['Investimento', 'Compra de empresas', 'Dívida paga', 'Dividendos', 'Compra de ações próprias', 'Impostos pagos', 'Juros pagos'].includes(d.k)) d.out = true;
  // Contas completas pela ordem de um relatório: { grupo: [[título, [dado, ...]], ...] }. «*» marca um total e «>» uma parte da linha de cima. O que não está aqui vai para o fim.
  G.STMT = {
    Resultados: [['', ['*Receitas', 'Custo das vendas', '*Lucro bruto', 'Margem bruta', 'Vendas e administração', '>Vendas e marketing', '>Administração', 'Investigação', 'Outras despesas operacionais', '*Resultado operacional', 'Margem operacional', 'Juros', 'Outros resultados não operacionais', '*Total não operacional', '*Resultado antes de impostos', 'Impostos', 'Taxa de imposto', 'Operações descontinuadas', '*Lucro consolidado', 'Lucro de interesses minoritários', '*Lucro líquido', 'Margem líquida', 'Lucro por ação, sem diluição', 'Lucro por ação', 'Dividendo por ação', 'Ações, sem diluição', 'Ações', 'Ações em circulação', 'EBITDA']]],
    Caixa: [['Atividades operacionais', ['Lucro consolidado', 'Depreciação e amortização', 'Pago em ações aos empregados', 'Outros ajustes', 'Variação de clientes', 'Variação do inventário', 'Variação de fornecedores', 'Variação de despesas a pagar', 'Variação de impostos a pagar', 'Variação de receitas por entregar', 'Outras variações operacionais', '*Fluxo operacional']],
      ['Atividades de investimento', ['Investimento', 'Venda de ativos fixos', 'Compra de aplicações', 'Venda de aplicações', 'Compra de empresas', 'Venda de empresas', 'Outros fluxos de investimento', '*Fluxo de investimento']],
      ['Atividades de financiamento', ['Dívida emitida', 'Dívida paga', 'Dívida de curto prazo, saldo', '*Dívida emitida menos paga', 'Ações emitidas', 'Compra de ações próprias', '*Ações emitidas menos compradas', 'Dividendos', 'Outros fluxos de financiamento', '*Fluxo de financiamento']],
      ['Variação do dinheiro', ['Efeito do câmbio no dinheiro', '*Variação do dinheiro']],
      ['Fluxo de caixa livre', ['*Fluxo de caixa livre', 'NOPAT', 'Fluxo livre com dívida', 'Fluxo livre sem dívida', 'Fluxo livre menos ações pagas', 'Fluxo livre por ação']]],
    'Balanço': [['Ativo', ['Dinheiro e equivalentes', 'Aplicações a curto prazo', '*Dinheiro', 'Clientes', 'Outros valores a receber', 'Inventário', 'Outros ativos correntes', '*Ativo corrente', 'Ativos fixos', 'Direitos de uso (rendas)', 'Outros intangíveis', 'Goodwill', 'Aplicações a longo prazo', 'Outros ativos a longo prazo', '*Ativo']],
      ['Passivo', ['Fornecedores', 'Despesas a pagar', 'Dívida a curto prazo', 'Rendas a pagar num ano', 'Receitas por entregar', 'Outros passivos correntes', '*Passivo corrente', 'Dívida a longo prazo', 'Rendas a longo prazo', 'Outros passivos a longo prazo', '*Passivo a longo prazo', '*Passivo']],
      ['Capital próprio', ['Capital social', 'Prémios de emissão', 'Ações próprias', 'Outro rendimento integral', 'Lucros acumulados', 'Outro capital próprio', '*Capital próprio', 'Interesses minoritários', '*Capital próprio total', '*Passivo e capital próprio']]],
    'Avaliação': [['', ['Preço', 'Ações', 'Capitalização', 'Valor da empresa', 'Compra de ações / capitalização', 'Dívida paga / capitalização', 'Retorno dos dividendos', 'Retorno total para o acionista', 'Preço / vendas', 'Preço / lucro bruto', 'P/E', 'Retorno dos lucros', 'Preço / fluxo operacional', 'Preço / fluxo livre', 'Retorno do fluxo livre', 'Preço / capital próprio', 'Valor da empresa / vendas', 'Valor da empresa / lucro bruto', 'Valor da empresa / EBITDA', 'Valor da empresa / resultado operacional', 'Valor da empresa / fluxo operacional', 'Valor da empresa / fluxo livre', 'PEG', 'Preço / fluxo livre com dívida', 'Retorno do fluxo livre com dívida']]],
  };
  // linhas de um grupo: [{ t: título, L: [{ d: dado, sum: é um total, part: é parte da linha de cima, neg: mostra-se com sinal negativo }] }]
  G.layout = function (g, defs) {
    const S = has(G.STMT, g) ? G.STMT[g] : [], used = new Set(), out = S.map(([t, L]) => ({ t, L: L.map(k => [k.replace(/^[*>]/, ''), k[0]]).filter(([k]) => defs[k]).map(([k, m]) => { used.add(k); return { d: defs[k], sum: m === '*', part: m === '>', neg: g === 'Caixa' && !!defs[k].out }; }) }));
    const rest = Object.values(defs).filter(d => d.g === g && !used.has(d.k)); if (rest.length) out.push({ t: S.length ? 'Outros dados' : '', L: rest.map(d => ({ d, sum: false, part: false, neg: g === 'Caixa' && !!d.out })) }); return out;
  };
  const BASE = Object.fromEntries(G.CAT.map(d => [d.k, d]));
  G.FORMATS = { p: 'Percentagem', x: 'Vezes (×)', m: 'Dinheiro', d: 'Dinheiro por ação', n: 'Número' };
  G.FN = { cresc: [1, 2, 'cresc(x) ou cresc(x; anos): variação em % face a um ano antes'], cagr: [2, 2, 'cagr(x; anos): crescimento médio por ano, em %'], media: [2, 2, 'media(x; n): média dos últimos n períodos'], anterior: [1, 2, 'anterior(x) ou anterior(x; n): o valor de n períodos antes'], min: [2, 9, 'min(a; b)'], max: [2, 9, 'max(a; b)'], abs: [1, 1, 'abs(x): sem o sinal'], se: [3, 3, 'se(condição; então; senão)'] };
  G.PERS = { a: 'Anual', q: 'Trimestral', t: 'Últimos 12 meses' }; G.PANS = { 1: 'Um painel', u: 'Um por unidade', d: 'Um por dado', c: 'Um por empresa' }; G.VIEWS = { v: 'Valores', s: '% das receitas', b: 'Base 100' };
  G.STATS = { avg: 'Média', med: 'Mediana', min: 'Mínimo', max: 'Máximo' }; G.CCY = ['USD', 'EUR', 'GBP']; G.MAXCO = 12; G.MAXK = 20; G.COLORS = 12;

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
  // dados e fórmulas próprias ({ nome: { f, s } }), num só dicionário. Com o mesmo nome vale a própria: já existia antes do dado
  G.defs = own => { const o = Object.assign(Object.create(null), BASE); for (const [k, d] of Object.entries(own || {})) if (d && d.s) o[k] = { g: 'As minhas', k, f: G.FORMATS[d.f] ? d.f : 'n', s: '=' + d.s, own: true }; return o; };
  // confirma uma fórmula: o que há de errado nela, ou ''. name: o nome que vai ter (para não se usar a si própria); bars: é para velas
  G.check = function (src, defs, name, bars) {
    try { const seen = new Set(), walk = s => { for (const r of refs(G.parse(s))) { if (r === name) throw Error('A fórmula usa-se a si própria'); const d = defs[r]; if (!d && bars && symOf(r, defs)) continue; if (!d) throw Error('Não conheço [' + r + ']'); if (d.s[0] === '=' && !seen.has(r)) { seen.add(r); walk(d.s.slice(1)); } } }; walk(src); return ''; } catch (e) { return e.message; }
  };

  // Linhas de uma empresa, do período mais antigo para o mais recente. f: as contas (Fund.normalize); px: preços do fecho
  // [[data, preço], ...] na moeda das contas; q: por trimestre. k é o período: o ano fiscal ou o trimestre do calendário a
  // que a maior parte dos dias pertence, para comparar empresas com anos fiscais diferentes.
  // per 't': os últimos 12 meses em cada trimestre.
  G.rows = function (f, splits, px, per) {
    const t = per === 't', q = t || per === 'q' || per === true, year = i => Fund.window(f.quarters.slice(Math.max(0, i - 3), i + 1), splits);
    const S = (q ? f.quarters : f.annual).map((r, i) => ({ r: t ? year(i) : Fund.derive(r, splits), i })).filter(x => x.r), at = end => { let v = null; for (const p of px || []) { if (p[0] > end) break; v = p; } return v && Date.parse(end) - Date.parse(v[0]) < 10 * 864e5 ? v[1] : null; };
    return S.map(({ r, i }) => {
      const y = t ? r : q ? year(i) : r, o = { ...r, ...worth(r, y || {}, at(r.end)), ...ratios(r, y || {}) }, mid = new Date(Date.parse(r.end) - 45 * 864e5);
      o.k = q ? mid.getUTCFullYear() + '-' + (Math.floor(mid.getUTCMonth() / 3) + 1) : String(r.y); return o;
    });
  };
  const div = (a, b) => (a != null && b ? a / b : null), pos = (a, b) => (b > 0 ? div(a, b) : null), pc = v => (v == null ? null : v * 100);
  // o que depende do preço px, na moeda das contas. r: o período, Y: os 12 meses que acabam com ele
  const worth = (r, Y, px) => {
    const o = { px }, cap = px > 0 && r.sh > 0 ? px * r.sh : null; o.ev = cap == null ? null : cap + (r.debt || 0) - (r.cash || 0);
    o.pe = pos(px, Y.eps); o.pfcf = pos(px, Y.fcfps); o.ps = pos(px, Y.rps); o.pb = pos(cap, r.eq); o.eve = pos(o.ev, Y.ebitda); o.evo = pos(o.ev, Y.op); o.evs = pos(o.ev, Y.rev);
    o.fcfy = pc(pos(Y.fcfps, px)); o.dy = pc(pos(Y.div, cap)); o.pgp = pos(cap, Y.gp); o.pocf = pos(cap, Y.ocf); o.plf = pos(cap, Y.lfcf); o.evg = pos(o.ev, Y.gp); o.evc = pos(o.ev, Y.ocf); o.evf = pos(o.ev, Y.fcf); o.ey = pc(pos(Y.eps, px)); o.lfy = pc(pos(Y.lfcf, cap));
    // o que a empresa devolve, já sem as ações e a dívida novas
    o.by = Y.snet == null ? null : pc(pos(-Y.snet, cap)); o.dpy = Y.dnet == null ? null : pc(pos(-Y.dnet, cap)); o.ty = Y.div == null && Y.snet == null && Y.dnet == null ? null : pc(pos((Y.div || 0) - (Y.snet || 0) - (Y.dnet || 0), cap));
    o.shy = Y.div == null && Y.buy == null ? null : pc(pos((Y.div || 0) + (Y.buy || 0), cap)); return o;
  }, PRICED = new Set(['px', 'ev', 'pe', 'pfcf', 'ps', 'pb', 'eve', 'evo', 'evs', 'fcfy', 'dy', 'shy', 'pgp', 'pocf', 'plf', 'evg', 'evc', 'evf', 'ey', 'lfy', 'by', 'dpy', 'ty']);
  const ratios = (r, Y) => {
    const o = { pay: pc(pos(Y.div, Y.ni)) }; o.roe = pc(pos(Y.ni, r.eq)); o.roa = pc(pos(Y.ni, r.assets)); o.at = pos(Y.rev, r.assets); o.conv = pc(pos(Y.fcf, Y.ni)); o.nde = pos(r.net == null ? null : -r.net, Y.ebitda);
    o.payf = pc(pos(Y.div, Y.fcf)); o.dbe = pos(r.debt, Y.ebitda); o.dbf = pos(r.debt, Y.fcf); o.roce = r.lc == null || r.assets == null ? null : pc(pos(Y.op, r.assets - r.lc)); o.rote = r.eq == null ? null : pc(pos(Y.ni, r.eq - (r.gw || 0) - (r.intg || 0)));
    // prazos médios em dias, com as contas do fim do período
    const dd = (a, b) => { const v = pos(a, b); return v == null ? null : v * 365; }; o.invt = pos(Y.cost, r.inv); o.dso = dd(r.rec, Y.rev); o.dio = dd(r.inv, Y.cost); o.dpo = dd(r.ap, Y.cost); o.ccc = o.dso == null || o.dpo == null ? null : o.dso + (o.dio || 0) - o.dpo;
    // ROIC: resultado operacional menos 21% de imposto, sobre o capital próprio mais a dívida menos o dinheiro
    const ic = r.eq == null ? null : r.eq + (r.debt || 0) - (r.cash || 0); o.roic = Y.op == null ? null : pc(pos(Y.op * 0.79, ic)); return o;
  };
  // os 12 meses de contas que se conheciam a partir de cada dia, com os rácios que não dependem do preço: [[dia, linha], ...]
  G.known = (f, splits, today) => Fund.known(f, splits, today).map(([d, r]) => [d, { ...r, ...ratios(r, r) }]);
  // valores de um dado ou fórmula em cada linha (null onde não se sabe). q: as linhas são trimestres (um ano são 4)
  G.values = function (rows, name, defs, q) { return G.formula(rows, null, name, defs, q); };
  G.formula = function (rows, src, name, defs, q) { const at = calc(rows, defs, q, 200000), t = src == null ? { r: name } : G.parse(src); return rows.map((_, i) => at(t, i)); };
  const ok = v => (typeof v === 'number' && isFinite(v) ? v : null), op = (o, x, y) => (x == null || y == null ? null : ok(o === '+' ? x + y : o === '-' ? x - y : o === '*' ? x * y : o === '/' ? (y === 0 ? null : x / y) : o === '^' ? Math.pow(x, y) : o === '<' ? +(x < y) : +(x > y)));
  // devolve (árvore, linha, câmbio) → valor. left: limite de contas, para uma fórmula não pendurar a página
  function calc(rows, defs, q, left) {
    const trees = Object.create(null), memo = new Map(), step = q ? 4 : 1; let rate = 1;
    // o período n antes, se não faltar nenhum pelo meio
    const back = (i, n) => { const gap = j => Math.abs((Date.parse(rows[i].end) - Date.parse(rows[j].end)) / 864e5 / (365.25 / step) - n) < 0.3; if (i < 0) return -1; if (i - n >= 0 && gap(i - n)) return i - n; for (let j = Math.max(0, i - n); j < i; j++) if (gap(j)) return j; return -1; };
    const val = (k, i, deep) => {
      if (i < 0 || !rows[i] || deep > 30) return null; const d = defs[k]; if (!d) return null; if (d.s[0] !== '=') { const v = ok(rows[i][d.s]); return v != null && rate !== 1 && 'md'.includes(d.f) ? v * rate : v; }
      const id = k + '|' + i; if (memo.has(id)) return memo.get(id); if (!trees[k]) { try { trees[k] = G.parse(d.s.slice(1)); } catch (_) { trees[k] = { n: NaN }; } }
      const v = ok(ev(trees[k], i, deep + 1)); memo.set(id, v); return v;
    };
    const ev = (a, i, deep) => {
      if (--left < 0 || i < 0) return null; const E = (x, j = i) => ev(x, j, deep);
      if ('n' in a) return a.n; if (a.r != null) return val(a.r, i, deep);
      if (a.o) return op(a.o, E(a.a), E(a.b));
      const [x, y, z] = a.L, n = y && a.f !== 'se' ? Math.min(100, Math.max(1, Math.round(E(y) || 1))) : 1;
      if (a.f === 'anterior') return E(x, back(i, n));
      if (a.f === 'cresc' || a.f === 'cagr') { const u = E(x), v = E(x, back(i, n * step)); return u == null || !(v > 0) || (a.f === 'cagr' && u <= 0) ? null : a.f === 'cresc' ? (u / v - 1) * 100 : (Math.pow(u / v, 1 / n) - 1) * 100; }
      if (a.f === 'media') { let s = 0; for (let j = 0; j < n; j++) { const v = E(x, j ? back(i, j) : i); if (v == null) return null; s += v; } return s / n; }
      if (a.f === 'abs') { const v = E(x); return v == null ? null : Math.abs(v); }
      if (a.f === 'se') { const c = E(x); return c == null ? null : c ? E(y) : E(z); }
      const L = a.L.map(v => E(v)); return L.includes(null) ? null : Math[a.f](...L);
    };
    return (t, i, r = 1) => { if (r !== rate) { rate = r; memo.clear(); } return ok(ev(t, i, 0)); };
  }

  // ---------- fórmulas em cada vela de um gráfico de preço ----------
  // Aos dados do costume juntam-se os da vela, e [Preço: SÍMBOLO], o fecho de outro ativo
  G.BARS = [['Abertura', 'd', 'open'], ['Máximo', 'd', 'high'], ['Mínimo', 'd', 'low'], ['Volume', 'n', 'volume']].map(([k, f, s]) => ({ g: 'Vela', k, f, s: '#' + s }));
  G.barDefs = own => Object.assign(Object.create(null), Object.fromEntries(G.BARS.map(d => [d.k, d])), G.defs(own));
  const OTHER = /^Preço: *([A-Za-z0-9.\-=^&]{1,25})$/i, symOf = (r, defs) => { const m = !defs[r] && OTHER.exec(r); return m ? m[1].toUpperCase() : null; };
  // o que uma fórmula precisa: acc (as contas da empresa) e syms (outros ativos)
  G.uses = function (src, defs) {
    const o = { acc: false, syms: [] }, seen = new Set(), walk = a => { for (const r of refs(a)) { if (seen.has(r)) continue; seen.add(r); const d = defs[r], s = symOf(r, defs); if (s) { if (!o.syms.includes(s)) o.syms.push(s); } else if (d && d.s[0] === '=') { try { walk(G.parse(d.s.slice(1))); } catch (_) { /* fórmula estragada: não dá valor */ } } else if (d && d.s !== 'px' && d.s[0] !== '#') o.acc = true; } };
    walk(G.parse(src)); return o;
  };
  // Valores da fórmula em cada vela, na moeda do ativo. C: as velas (Velas.bars); acc: { known (G.known), rate(dia): quanto vale na moeda
  // do ativo uma unidade da moeda das contas, q: há contas por trimestre } ou null; other(símbolo): os fechos do outro em cada vela.
  // media e anterior contam velas, a não ser que só haja contas lá dentro: aí contam trimestres. cresc e cagr contam sempre anos.
  G.onBars = function (src, defs, { C, acc, other }) {
    const N = C.length, K = acc ? acc.known : [], at = calc(K.map(x => x[1]), defs, acc ? acc.q !== false : true, 5e6), names = new Map(), done = new Map(), kinds = new Map(), busy = new Set(), nil = () => new Array(N).fill(null), trees = Object.create(null);
    const row = new Array(N), rate = new Array(N); { let k = -1, d = '', x = 1; for (let i = 0; i < N; i++) { if (C[i].d1 !== d) { d = C[i].d1; while (k + 1 < K.length && K[k + 1][0] <= d) k++; x = k >= 0 ? acc.rate(d) : null; } row[i] = k; rate[i] = x > 0 ? x : null; } }
    const tree = k => { if (!trees[k]) { try { trees[k] = G.parse(defs[k].s.slice(1)); } catch (_) { trees[k] = { n: null }; } } return trees[k]; };
    // 'b' se depende das velas, 'a' se só tem contas, '' se só tem números
    const kind = a => { if (kinds.has(a)) return kinds.get(a); let b = '', stop = false; for (const r of refs(a)) { const d = defs[r]; let k = 'b'; if (d && d.s[0] === '=') { if (busy.has(r)) { stop = true; continue; } busy.add(r); k = kind(tree(r)); busy.delete(r); } else if (d) k = d.s[0] === '#' || PRICED.has(d.s) ? 'b' : 'a'; if (k === 'b') { b = 'b'; break; } b = b || k; } if (!stop) kinds.set(a, b); return b; };
    const each = f => { const V = new Array(N); for (let i = 0; i < N; i++) V[i] = ok(f(i)); return V; };
    // as contas só mudam de um dia para o outro
    const accounts = a => { let d = null, v = null; return each(i => { if (C[i].d1 !== d) { d = C[i].d1; v = row[i] < 0 || rate[i] == null ? null : at(a, row[i], rate[i]); } return v; }); };
    const ref = r => {
      if (names.has(r)) return names.get(r); const d = defs[r], s = symOf(r, defs); let V;
      if (s) V = (other && other(s)) || nil(); else if (!d || busy.has(r)) return nil();
      else if (d.s[0] === '=') { busy.add(r); V = arr(tree(r)); busy.delete(r); } else if (d.s === 'px') V = each(i => C[i].close); else if (d.s[0] === '#') V = each(i => C[i][d.s.slice(1)]);
      else if (PRICED.has(d.s)) V = each(i => { if (row[i] < 0 || rate[i] == null) return null; const o = K[row[i]][1], v = worth(o, o, C[i].close / rate[i])[d.s]; return v == null ? null : 'md'.includes(d.f) ? v * rate[i] : v; });
      else V = accounts({ r }); names.set(r, V); return V;
    };
    const arr = a => { if (!done.has(a)) done.set(a, eva(a)); return done.get(a); };
    const eva = a => {
      if ('n' in a) return new Array(N).fill(a.n); if (a.r != null) return ref(a.r); if (a.o) { const x = arr(a.a), y = arr(a.b); return each(i => op(a.o, x[i], y[i])); }
      if (kind(a) === 'a') return accounts(a);
      const [x, y, z] = a.L.map(arr), n = y && a.f !== 'se' ? Math.min(a.f === 'media' || a.f === 'anterior' ? 400 : 50, Math.max(1, Math.round(y[N - 1] || 1))) : 1;
      if (a.f === 'anterior') return each(i => (i >= n ? x[i - n] : null)); if (a.f === 'abs') return each(i => (x[i] == null ? null : Math.abs(x[i]))); if (a.f === 'se') return each(i => (x[i] == null ? null : x[i] ? y[i] : z[i]));
      if (a.f === 'media') { let s = 0, k = 0; return each(i => { if (x[i] != null) { s += x[i]; k++; } if (i >= n && x[i - n] != null) { s -= x[i - n]; k--; } return k === n ? s / n : null; }); }
      if (a.f === 'cresc' || a.f === 'cagr') { let j = -1; return each(i => { const d = String(+C[i].d1.slice(0, 4) - n) + C[i].d1.slice(4); while (j + 1 < N && C[j + 1].d1 <= d) j++; const u = x[i], v = j < 0 ? null : x[j]; return u == null || !(v > 0) || (a.f === 'cagr' && u <= 0) ? null : a.f === 'cresc' ? (u / v - 1) * 100 : (Math.pow(u / v, 1 / n) - 1) * 100; }); }
      const L = a.L.map(arr); return each(i => { const V = L.map(A => A[i]); return V.includes(null) ? null : Math[a.f](...V); });
    };
    return N ? arr(G.parse(src)).slice() : [];
  };
  // primeiro valor positivo = 100
  G.base100 = v => { const b = v.find(x => x != null); return v.map(x => (x == null || !(b > 0) ? null : x / b * 100)); };
  // ---------- uma tabela guardada ----------
  // { id, name, per, pan, view, cur, un, n, w, cos: [{ s, off }], mets: [{ k, t, lab, off, st, ax }], ov, col }
  // cos: empresas; mets: dados, por ordem; ov['EMPRESA|dado']: o que muda só nessa série; col: a cor de cada série, que fica com ela.
  // n: últimos anos (99 é tudo) e w: período escolhido na barra, [de, até], com até null se for o mais recente.
  const LOOK = { t: v => (['l', 'b', 's'].includes(v) ? v : undefined), lab: v => (v == null ? undefined : !!v), off: v => (v == null ? undefined : !!v), pc: v => (v == null ? undefined : !!v), st: v => (Array.isArray(v) ? v.filter(x => has(G.STATS, x)) : undefined), ax: v => (v == null ? undefined : !!v) };
  const look = x => { const o = {}; for (const k in LOOK) { const v = LOOK[k](x[k]); if (v !== undefined) o[k] = v; } return o; };
  const pick = (o, v, d) => (typeof v === 'string' && has(o, v) ? v : d), id2 = (co, k) => co + '|' + k, KEY = /^\d{4}(-[1-4])?$/;
  // tipo de desenho habitual de um dado
  G.met = (k, defs) => { const f = ((defs || BASE)[k] || {}).f; return { k, t: f === 'p' || f === 'x' || k === 'Preço' ? 'l' : 'b', lab: true }; };
  // as de versões até à 0.37 tinham uma lista de séries (s): os dados passam a valer para todas as empresas e as séries que não havia ficam escondidas
  const old = g => {
    const S = (g.s || []).filter(s => s && s.co && s.k), cos = [...new Set([...S.map(s => String(s.co)), ...(g.cos || []).map(String)])], mets = [...new Set(S.map(s => String(s.k)))], ov = {}, col = {}, T = {};
    for (const k of mets) T[k] = S.find(s => s.k === k).t === 'bar' ? 'b' : 'l';
    for (const co of cos) for (const k of mets) { const s = S.find(x => x.co === co && x.k === k), i = id2(co, k); if (!s) { ov[i] = { off: true }; continue; } const t = s.t === 'bar' ? 'b' : 'l', o = { ...(t !== T[k] ? { t } : {}), ...(s.off ? { off: true } : {}) }; if (Object.keys(o).length) ov[i] = o; col[i] = s.c; }
    return { ...g, per: g.q ? 'q' : 'a', pan: 'u', view: g.base ? 'b' : 'v', cos: cos.map(s => ({ s })), mets: mets.map(k => ({ k, t: T[k], lab: false })), ov, col };
  };
  G.sheet = function (g) {
    if (!Array.isArray(g.mets)) g = old(g);
    const cos = [], mets = []; for (const c of Array.isArray(g.cos) ? g.cos : []) if (c && c.s && cos.length < G.MAXCO && !cos.some(x => x.s === String(c.s))) cos.push({ s: String(c.s).slice(0, 12), ...(c.off ? { off: true } : {}) });
    for (const m of g.mets) if (m && m.k && mets.length < G.MAXK && !mets.some(x => x.k === String(m.k))) mets.push({ k: String(m.k), t: 'l', ...look(m) });
    const ids = mets.flatMap(m => cos.map(c => id2(c.s, m.k))), ov = {}, col = {}; for (const i of ids) { const o = g.ov && has(g.ov, i) && g.ov[i] ? look(g.ov[i]) : {}, c = g.col && has(g.col, i) ? g.col[i] : null; if (Object.keys(o).length) ov[i] = o; if (Number.isInteger(c) && c >= 0 && c < 240) col[i] = c; }
    // cor nova: a primeira que nenhuma série usa. Uma empresa escondida só recebe cores quando aparece
    for (const m of mets) for (const c of cos) { const i = id2(c.s, m.k); if (c.off || col[i] != null) continue; const used = new Set(Object.values(col)); let n = 0; while (used.has(n)) n++; col[i] = n; }
    const w = Array.isArray(g.w) && KEY.test(g.w[0]) && (g.w[1] == null || KEY.test(g.w[1])) ? [g.w[0], g.w[1] || null] : null;
    return { id: String(g.id), name: String(g.name || 'Gráfico').slice(0, 60), per: pick(G.PERS, g.per, 'a'), pan: pick(G.PANS, String(g.pan), '1'), view: pick(G.VIEWS, g.view, 'v'), cur: G.CCY.includes(g.cur) ? g.cur : '', un: ['M', 'B'].includes(g.un) ? g.un : '', n: [3, 5, 10, 99].includes(g.n) ? g.n : 5, ...(w ? { w } : {}), cos, mets, ov, col };
  };
  // limpa o que vem guardado: { list: [tabela], own: { nome: { f, s } }, tpl: [{ name, mets }] }
  G.clean = function (x) {
    x = x && typeof x === 'object' ? x : {}; const own = {}; for (const [k, d] of Object.entries(x.own || {}).slice(0, 60)) if (d && typeof d.s === 'string') own[k] = { f: d.f, s: d.s };
    const tpl = (Array.isArray(x.tpl) ? x.tpl : []).filter(t => t && t.name && Array.isArray(t.mets)).slice(0, 40).map(t => ({ name: String(t.name).slice(0, 60), mets: G.sheet({ id: 't', mets: t.mets }).mets }));
    return { list: (Array.isArray(x.list) ? x.list : []).filter(g => g && g.id).map(G.sheet), own, tpl };
  };
  // o que se desenha. data[empresa]: { rows, ccy, name, fx } ou { msg }. fx: [[dia, câmbio], ...] da moeda da empresa para g.cur, se for outra.
  // Devolve K (os períodos à vista), all (todos), a e b (o primeiro e o último à vista) e L (as séries).
  G.view = function (g, data, defs) {
    const step = g.per === 'a' ? 1 : 4, seen = g.cos.filter(c => !c.off), from = (seen.length ? seen : g.cos).map(c => data[c.s]).filter(d => d && d.rows), all = [...new Set(from.flatMap(d => d.rows.map(r => r.k)))].sort();
    let a = g.n === 99 ? 0 : Math.max(0, all.length - g.n * step), b = all.length - 1; if (g.w) { const i = all.findIndex(k => k >= g.w[0]), j = g.w[1] ? all.filter(k => k <= g.w[1]).length - 1 : b; if (i >= 0 && j > i) { a = i; b = j; } }
    const K = all.slice(a, b + 1), L = [];
    for (const m of g.mets) for (const c of g.cos) {
      const id = id2(c.s, m.k), d = defs[m.k], D = data[c.s] || {}, o = { ...m, ...g.ov[id] }, s = { ...o, id, co: c.s, coOff: !!c.off, hid: !!(c.off || o.off), c: g.col[id] == null ? 0 : g.col[id], f: d ? d.f : 'n', u: d ? d.f : 'n', ccy: D.ccy || '', raw: K.map(() => null), v: K.map(() => null), msg: !d ? 'esta fórmula já não existe' : D.msg || '' };
      L.push(s); if (!d || !D.rows) continue;
      const V = G.series(D.rows, m.k, defs, step > 1, g.cur && g.cur !== D.ccy ? D.fx || [] : null, step > 1 && g.per === 'q' ? 91 : 365), at = X => { const M = new Map(D.rows.map((r, i) => [r.k, X[i]])); return K.map(k => (M.has(k) ? M.get(k) : null)); };
      s.raw = at(V); if (g.cur && D.ccy !== g.cur) s.ccy = g.cur;
      if (o.pc && d.f !== 'p') { s.v = at(G.yoy(D.rows, V, step)); s.u = 'p'; }
      else if (g.view === 's' && d.f === 'm' && d.g !== 'Avaliação') { const den = G.series(D.rows, d.g === 'Balanço' ? 'Ativo' : 'Receitas', BASE, step > 1, g.cur && g.cur !== D.ccy ? D.fx || [] : null, step > 1 && g.per === 'q' ? 91 : 365); s.v = at(V.map((x, i) => (x == null || !(den[i] > 0) ? null : x / den[i] * 100))); s.u = 'p'; }
      else if (g.view === 'b' && d.f !== 'p') { s.v = G.base100(s.raw); s.u = 'b'; } else s.v = s.raw;
    }
    for (const s of L) { s.unit = s.u + ('md'.includes(s.u) ? ':' + s.ccy : ''); s.axis = s.ax ? s.id : s.unit; }
    return { all, a, b, K, L, step };
  };
  // valores de um dado, já na moeda pedida. fx null: sem conversão. O que se mede num dia usa o câmbio desse dia; o resto, a média do período
  G.series = function (rows, k, defs, q, fx, days) {
    const V = G.values(rows, k, defs, q), d = defs[k]; if (!fx || !d || !'md'.includes(d.f)) return V; const day = d.g === 'Balanço' || d.g === 'Avaliação';
    return V.map((v, i) => { if (v == null) return null; const r = G.rate(fx, rows[i].end, day ? 0 : days); return r == null ? null : v * r; });
  };
  G.rate = function (fx, end, days) {
    if (!fx.length) return null; if (!days) { let r = null; for (const x of fx) { if (x[0] > end) break; r = x; } return r && Date.parse(end) - Date.parse(r[0]) < 15 * 864e5 ? r[1] : null; }
    const from = new Date(Date.parse(end) - days * 864e5).toISOString().slice(0, 10); if (fx[0][0] > from && Date.parse(fx[0][0]) - Date.parse(from) > 15 * 864e5) return null; let s = 0, n = 0; for (const x of fx) if (x[0] > from && x[0] <= end) { s += x[1]; n++; } return n ? s / n : null;
  };
  // variação em % face a um ano antes, onde o valor de há um ano era positivo
  G.yoy = (rows, V, step) => V.map((v, i) => { const j = i - step; if (v == null || j < 0 || !(V[j] > 0)) return null; const y = (Date.parse(rows[i].end) - Date.parse(rows[j].end)) / 864e5 / 365.25; return Math.abs(y - 1) < 0.1 ? (v / V[j] - 1) * 100 : null; });
  // variação total e por ano entre o primeiro e o último valor. Nas percentagens é a diferença em pontos (pp)
  G.change = function (V, f, step) {
    const a = V.findIndex(v => v != null), b = V.length - 1 - [...V].reverse().findIndex(v => v != null); if (a < 0 || b <= a) return {}; const x = V[a], y = V[b], n = (b - a) / step;
    return f === 'p' ? { pp: y - x } : { tot: x > 0 ? y / x - 1 : null, cagr: x > 0 && y > 0 && n >= 1 ? Math.pow(y / x, 1 / n) - 1 : null };
  };
  G.stat = function (V, k) { const L = V.filter(v => v != null).sort((a, b) => a - b), n = L.length; return !n ? null : k === 'min' ? L[0] : k === 'max' ? L[n - 1] : k === 'avg' ? L.reduce((s, v) => s + v, 0) / n : (L[(n - 1) >> 1] + L[n >> 1]) / 2; };
  root.Graf = G;
  if (typeof module !== 'undefined') module.exports = G;
})(typeof window !== 'undefined' ? window : globalThis);
