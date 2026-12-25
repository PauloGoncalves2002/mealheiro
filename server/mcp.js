'use strict';
// Servidor MCP (Model Context Protocol) do Mealheiro: deixa um assistente de IA (Claude, ChatGPT, etc.)
// ler e escrever os dados de um utilizador — movimentos, contas, categorias, regras, importações,
// definições e cópias de segurança. Transporte «Streamable HTTP» sem estado: cada POST em /mcp traz uma
// mensagem JSON-RPC e recebe a resposta em JSON. A autenticação é feita pelo servidor (chaves de acesso).

const path = require('node:path');
const fsp = require('node:fs/promises');
const crypto = require('node:crypto');
const P = require('../public/parsers.js');
const R = require('./rules.js');
const Tags = require('../public/tags.js');
const Subs = require('../public/subs.js');
const Orc = require('../public/orc.js');
const Goals = require('../public/objetivos.js');
const Prev = require('../public/prev.js');
const Notas = require('../public/notas.js');
const Invest = require('../public/invest.js');
const Cal = require('../public/calendario.js');
const Fund = require('../public/fund.js');
const Insiders = require('../public/insiders.js');
const Nov = require('./novidades.js');
const Fundos = require('../public/fundos.js');
const Fire = require('../public/fire.js');
const Irs = require('../public/irs.js');
const Widget = require('./widget.js');

const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MANUAL_BATCH = 'b_manual';
const SETTINGS_ROOT_KEYS = ['rules', 'overrides', 'cats', 'splits', 'offsets', 'catAlias', 'subAlias', 'catDel', 'accounts', 'assets', 'trades', 'vals', 'fx', 'formats', 'parsers', 'accNames', 'prices', 'quotes', 'yahoo', 'tickers', 'colors', 'ui', 'baseCcy', 'eurusd', 'watchlist', 'fire', 'irs', 'tagGroups', 'tags', 'tagDefs', 'tagDefsOk', 'subTag', 'subs', 'secMap', 'ir', 'irDocs', 'chart', 'dcf', 'grafs', 'invCash', 'ativos', 'notas', 'budgets', 'goals', 'ruleSug', 'abNo', 'prev', 'fundos'];

class ToolError extends Error {}
const fail = (msg) => { throw new ToolError(msg); };
const round2 = (n) => Math.round(n * 100) / 100;
const rid = (p) => p + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------- esquemas ----------
const S = {
  str: (description) => ({ type: 'string', description }),
  num: (description) => ({ type: 'number', description }),
  int: (description) => ({ type: 'integer', description }),
  bool: (description) => ({ type: 'boolean', description }),
  arr: (items, description) => ({ type: 'array', items, description }),
  obj: (properties, required, description) => ({ type: 'object', properties, ...(required && required.length ? { required } : {}), ...(description ? { description } : {}) }),
};
const KIND_DESC = 'Tipo: expense (despesa), income (rendimento), transfer (transferência entre contas próprias) ou pass (dinheiro de terceiros, neutro).';
const COND_DESC = 'Condição: { campo, op, valores }. Campos de texto (text = descrição + contraparte + nota, desc, cp = contraparte ou nota): ' +
  'op contains, ncontains, is, nis, starts, ends, regex (sem distinguir maiúsculas nem acentos). account (nome da conta): is, nis. ' +
  'amount (valor com sinal) e abs (valor absoluto) e day (dia do mês): gt, lt, eq, between (dois valores). dir (sentido): in (entrada) ou out (saída), sem valores. ' +
  'date (AAAA-MM-DD): after, before, between. «valores» é uma lista; nos campos de texto basta um valor coincidir.';
const RULE_SCHEMA = S.obj({
  nome: S.str('Nome opcional da regra.'),
  ativa: S.bool('Se a regra está ligada (por omissão sim).'),
  todas: S.bool('true (por omissão): todas as condições têm de bater. false: basta uma.'),
  condicoes: S.arr(S.obj({ campo: S.str('text, desc, cp, account, amount, abs, dir, date ou day'), op: S.str('Operação, ver a descrição'), valores: S.arr({ type: ['string', 'number'] }, 'Valores a comparar') }, ['campo', 'op']), COND_DESC),
  categoria: S.str('Categoria a atribuir (tem de existir, ou é criada). Vazia ou em falta: a regra só põe etiquetas e não mexe na categoria.'),
  subcategoria: S.str('Subcategoria (opcional).'),
  tipo: S.str(KIND_DESC + ' Nas regras também pode ser sign (pelo sinal: entrada = rendimento, saída = despesa).'),
  etiquetas: S.arr({ type: 'string' }, 'Etiquetas que a regra põe (nome, ou «Grupo: Nome» se houver nomes iguais). Têm de existir (ver listar_etiquetas).'),
});

const TOOLS = [
  // ---------- leitura ----------
  { name: 'resumo', ro: true, title: 'Resumo dos dados',
    description: 'Visão geral: versão da app, contas, número de movimentos e período coberto, importações, categorias, regras e movimentos por classificar. Bom ponto de partida.',
    inputSchema: S.obj({}) },
  { name: 'listar_contas', ro: true, title: 'Listar contas',
    description: 'Contas (bancos, cartões, carteiras, investimento, bens e dívidas) com id, tipo, moeda, saldo atual calculado dos movimentos e número de movimentos.',
    inputSchema: S.obj({ incluir_escondidas: S.bool('Incluir contas escondidas (por omissão sim).') }) },
  { name: 'listar_movimentos', ro: true, title: 'Listar movimentos',
    description: 'Movimentos de dinheiro (sem as ordens da DEGIRO), dos mais recentes para os mais antigos, com conta, categoria, subcategoria e tipo. ' +
      'Valores na moeda base (negativos = saídas). «how» diz se a classificação é manual, auto (por regra, já guardada) ou pending (calculada agora pelas regras, ainda por guardar). Usa filtros e paginação (limite/desde_indice).',
    inputSchema: S.obj({
      desde: S.str('Data inicial AAAA-MM-DD (inclusive).'), ate: S.str('Data final AAAA-MM-DD (inclusive).'),
      conta: S.str('Id ou nome da conta.'), categoria: S.str('Categoria.'), subcategoria: S.str('Subcategoria.'),
      tipo: S.str(KIND_DESC), texto: S.str('Procura na descrição, contraparte, nota do banco, nota pessoal e nomes dos anexos (sem distinguir maiúsculas nem acentos).'),
      valor_min: S.num('Valor mínimo (com sinal).'), valor_max: S.num('Valor máximo (com sinal).'),
      sem_categoria: S.bool('Só os que estão em Outros › Sem categoria.'), etiqueta: S.str('Só os que têm esta etiqueta (nome ou «Grupo: Nome»).'), sem_etiqueta: S.str('Só os que não têm etiqueta deste grupo (nome do grupo, ex.: "Prioridade").'), ids: S.arr({ type: 'string' }, 'Só estes ids.'),
      limite: S.int('Máximo de movimentos a devolver (por omissão 200, até 2000).'), desde_indice: S.int('Saltar os primeiros N (paginação).'),
    }) },
  { name: 'totais', ro: true, title: 'Totais por categoria, mês ou conta',
    description: 'Soma os movimentos de um período, agrupados. As divisões por várias categorias são respeitadas. Por omissão conta só despesas e rendimentos (sem transferências próprias nem terceiros). Os abates (reembolsos ligados a despesas) não são descontados aqui.',
    inputSchema: S.obj({
      agrupar_por: S.str('categoria (por omissão), subcategoria, mes, ano, conta, tipo ou etiqueta (com grupo_etiquetas). Podes combinar com vírgula, ex.: "mes,categoria".'),
      grupo_etiquetas: S.str('Grupo a usar com agrupar_por=etiqueta (por omissão, o primeiro). Num grupo de várias etiquetas, um movimento conta em cada uma.'),
      desde: S.str('AAAA-MM-DD'), ate: S.str('AAAA-MM-DD'), conta: S.str('Id ou nome da conta.'),
      tipos: S.arr({ type: 'string' }, 'Tipos a incluir (por omissão ["expense","income"]).'), categoria: S.str('Só esta categoria.'),
    }) },
  { name: 'listar_categorias', ro: true, title: 'Listar categorias',
    description: 'Categorias com tipo (expense, income, other) e subcategorias, e quantos movimentos tem cada uma.', inputSchema: S.obj({}) },
  { name: 'listar_etiquetas', ro: true, title: 'Listar etiquetas',
    description: 'Grupos de etiquetas (ex.: Prioridade, Subscrição, Livres), com as etiquetas de cada um, quantos movimentos têm cada etiqueta, e as etiquetas por omissão de cada subcategoria. ' +
      'Num movimento, em cada grupo, ganha o que foi posto à mão, depois as regras automáticas, depois a subcategoria.', inputSchema: S.obj({}) },
  { name: 'subscricoes', ro: true, title: 'Subscrições',
    description: 'Subscrições do utilizador (despesas com a etiqueta associada, juntas por empresa): custo por mês e por ano, total gasto desde o primeiro pagamento, período, próximo pagamento, subidas de preço e as que parecem terminadas. As anuais vêm divididas por mês. Inclui as sugestões de pagamentos que se repetem e ainda não têm a etiqueta. ' +
      'Se estiverem desligadas ou sem etiqueta, diz o que falta.', inputSchema: S.obj({}) },
  { name: 'orcamentos', ro: true, title: 'Orçamentos',
    description: 'Orçamentos mensais e anuais (limite de gastos por categoria, subcategoria ou para todas as despesas): gasto, limite, percentagem, parte do tempo já passada, quanto falta e total previsto no fim do período a este ritmo. ' +
      'estado: ok, a_este_ritmo_passa, perto_do_limite ou acima_do_limite. ha_periodos vê os meses e anos passados, com os limites de agora.', inputSchema: S.obj({ ha_periodos: { type: 'integer', minimum: 0, description: '0 = mês e ano atuais (por omissão), 1 = os anteriores, etc.' } }) },
  { name: 'objetivos', ro: true, title: 'Objetivos de poupança',
    description: 'Objetivos de poupança (juntar um valor até uma data): quanto já está junto, quanto falta, quanto devia estar hoje, quanto poupar por mês e quando lá chega a este ritmo. ' +
      'O progresso vem do saldo de contas ou dos valores registados à mão. estado: ok, atrasado, data_passou, atingido ou concluido.', inputSchema: S.obj({}) },
  { name: 'previsao_saldo', ro: true, title: 'Previsão do saldo',
    description: 'Saldo previsto de cada conta de dinheiro no fim deste mês ou do próximo: saldo de agora, o que ainda deve entrar e sair (subscrições, ordenado e o que se repete todos os meses, movimentos já registados com data futura) e os gastos habituais. ' +
      '«fica_curta» diz quando a conta desce abaixo de zero, ou do mínimo que o utilizador escolheu, e quanto falta. É uma estimativa: transferências e compras fora do habitual não entram. Cartões de crédito e contas de investimento ficam de fora.', inputSchema: S.obj({ proximo_mes: S.bool('Prever até ao fim do próximo mês (por omissão, até ao fim deste).') }) },
  { name: 'avisos', ro: true, title: 'Avisos',
    description: 'Avisos que a app deu (preços-alvo, orçamentos, bancos, movimentos por categorizar), por onde foram enviados e o que falhou, e as opções de Definições › Avisos. Não mostra a chave do ntfy nem o webhook do Discord.',
    inputSchema: S.obj({ limite: S.int('Quantos avisos, do mais recente para o mais antigo (30 por omissão, até 200).') }) },
  { name: 'configurar_avisos', title: 'Configurar avisos',
    description: 'Muda opções dos avisos. Só o que vier em opcoes muda, com a mesma forma que a ferramenta avisos devolve. kinds: os tipos que a ferramenta avisos devolve, cada um com on, level (urgent passa o silêncio, normal espera, quiet só na app e no resumo) e ch { phone, ntfy, discord, email, ou o id de outro destino }; o alvo liga-se com on na raiz. resumo: { on, every (day ou week), at (hora), wd (dia da semana, 0 é domingo), all (junta também os avisos que já saíram) }. quiet: horas de silêncio { on, from, to, we, wfrom, wto }. pause: { until (data ISO ou null), urgent }. hide: { ntfy, discord, email } esconde os euros. Os endereços e as chaves dos canais mudam-se só na app.',
    inputSchema: S.obj({ opcoes: S.obj({}, null, 'Ex.: { "kinds": { "orc_near": { "on": false } }, "quiet": { "from": "22:00" } }') }, ['opcoes']) },
  { name: 'relatorio_mensal', ro: true, title: 'Relatório mensal',
    description: 'O relatório de um mês já acabado, igual ao que a app envia por email ou Discord: rendimento, despesas e poupança (com o mês anterior e a média dos até 6 meses antes), despesas por categoria, maiores despesas, orçamentos e património no fim do mês, com a variação e os últimos 12 meses. Só lê: não envia nada.', inputSchema: S.obj({ mes: S.str('Mês, AAAA-MM. Por omissão, o último mês completo.') }) },
  { name: 'listar_regras', ro: true, title: 'Listar regras automáticas',
    description: 'Regras automáticas pela ordem em que são testadas (para a categoria ganha a primeira que bate; as etiquetas de todas as que batem juntam-se), com índice, condições, categoria, etiquetas e quantos movimentos apanha.',
    inputSchema: S.obj({}) },
  { name: 'listar_importacoes', ro: true, title: 'Listar importações',
    description: 'Ficheiros importados (e o lote de movimentos escritos à mão), com id, origem, conta, período e número de linhas.', inputSchema: S.obj({}) },
  { name: 'ler_importacao', ro: true, title: 'Ler uma importação',
    description: 'Linhas originais de uma importação (inclui as ordens da DEGIRO, com ISIN, quantidade, preço e custos).',
    inputSchema: S.obj({ id: S.str('Id da importação (de listar_importacoes).'), limite: S.int('Máximo de linhas (por omissão 500).'), desde_indice: S.int('Saltar as primeiras N.') }, ['id']) },
  { name: 'ler_definicoes', ro: true, title: 'Ler definições',
    description: 'Lê as definições guardadas, inteiras ou só uma parte. Chaves principais: ' + SETTINGS_ROOT_KEYS.join(', ') +
      '. accounts = contas; assets/trades/vals = ativos, operações e valores registados (investimentos, bens, dívidas); fx = câmbios; prices/quotes = cotações; formats = formatos de importação; overrides = classificação de cada movimento por id; splits = divisões; offsets = abates; invCash = onde conta o dinheiro das contas de investimento (inv, por omissão, ou liq). A chave da Alpha Vantage nunca é mostrada.',
    inputSchema: S.obj({ caminho: S.str('Caminho separado por pontos, ex.: "accounts", "accounts.0", "rules.3.conds". Vazio = tudo.') }) },
  { name: 'portfolio', ro: true, title: 'Ver a carteira de investimentos',
    description: 'A carteira toda (DEGIRO e operações registadas à mão, todas as contas de investimento): valor, custo, lucro/prejuízo realizado e não realizado, rentabilidade, as posições abertas ordenadas por valor (com o peso) e um resumo da watchlist. Valores na moeda base com os preços guardados (usa atualizar_cotacoes para os renovar).',
    inputSchema: S.obj({ conta: S.str('Só esta conta de investimento (nome ou id).') }) },
  { name: 'posicoes', ro: true, title: 'Listar posições',
    description: 'Todas as posições, abertas e (opcionalmente) fechadas, com quantidade, preço na moeda do título, custo, valor, L/P realizado e não realizado, rentabilidade e peso. Valores na moeda base.',
    inputSchema: S.obj({ conta: S.str('Só esta conta (nome ou id).'), fechadas: S.bool('Incluir as posições fechadas (por omissão não).'), ordenar: S.str('valor (omissão), lp, rentabilidade ou nome.') }) },
  { name: 'titulo', ro: true, title: 'Ver um título da carteira',
    description: 'Um título (ISIN, símbolo do Yahoo ou parte do nome): a posição, todas as operações (compras, vendas, comissões) e as vendas com o lucro de cada uma.',
    inputSchema: S.obj({ titulo: S.str('ISIN, símbolo ou parte do nome.') }, ['titulo']) },
  { name: 'contas_empresa', ro: true, title: 'Ver as contas de uma empresa',
    description: 'Contas entregues à SEC (o regulador americano) por uma empresa cotada nos EUA: receitas, resultados, fluxo de caixa, dívida, margens e lucro por ação, por ano ou por trimestre, os últimos 12 meses, os múltiplos com o preço atual e uma avaliação com os pressupostos do utilizador (valor intrínseco em três cenários, DCF, DCF inverso e medianas dos múltiplos). Valores na moeda das contas. Não há contas de ETF, cripto nem de empresas que só estão cotadas na Europa.',
    inputSchema: S.obj({ simbolo: S.str('Símbolo nos EUA (ex.: AAPL, GOOG, BRK-B).'), periodo: { type: 'string', enum: ['anual', 'trimestral'], description: 'Por omissão, anual.' }, periodos: S.num('Quantos períodos mostrar, do mais recente para trás (por omissão 5, no máximo 40).') }, ['simbolo']) },
  { name: 'resultados_empresa', ro: true, title: 'Ver os resultados e a transcrição de um trimestre',
    description: 'Documentos que uma empresa cotada nos EUA entregou à SEC quando apresentou resultados (comunicado, carta aos acionistas, slides, quando os entrega) e a transcrição da conferência com analistas. Sem trimestre, lista os trimestres disponíveis. A transcrição vem da Alpha Vantage com a chave do utilizador (25 pedidos por dia no plano grátis); as já lidas ficam guardadas e não gastam pedidos.',
    inputSchema: S.obj({ simbolo: S.str('Símbolo nos EUA (ex.: AAPL, GOOG).'), trimestre: S.str('Ano fiscal e trimestre, ex.: "2026Q3". Vazio = lista dos trimestres.'), transcricao: S.bool('Incluir o texto da conferência, que é longo (por omissão não).') }, ['simbolo']) },
  { name: 'insiders_empresa', ro: true, title: 'Ver as transações de insiders de uma empresa',
    description: 'Compras e vendas de ações por administradores, diretores e donos de mais de 10% de uma empresa cotada nos EUA, do último ano (declarações Form 4 entregues à SEC): totais comprados e vendidos em bolsa, vendas sem plano marcado com antecedência (10b5-1) e a lista, da mais recente para a mais antiga, com o cargo, o preço médio e a parte do que a pessoa tinha. Empresas europeias não costumam ter. Na primeira vez que se lê uma empresa pode demorar e vir incompleto: vê «por_ler» e chama outra vez.',
    inputSchema: S.obj({ simbolo: S.str('Símbolo nos EUA (ex.: AAPL, GOOG).'), meses: S.num('Quantos meses para trás, de 1 a 12 (por omissão 12).'), tudo: S.bool('Incluir também ações atribuídas, opções, impostos e ofertas, que não são decisões de mercado (por omissão não).'), limite: S.num('Máximo de transações na lista (por omissão 50, no máximo 300).') }, ['simbolo']) },
  { name: 'carteira_investidor', ro: true, title: 'Ver a carteira de um grande investidor',
    description: 'Carteira de ações dos EUA que um grande investidor (Berkshire Hathaway, Pershing Square, um fundo…) entregou à SEC no último trimestre (13F): valor, peso e o que comprou, reforçou, reduziu e vendeu face ao trimestre anterior. É uma fotografia do fim do trimestre, com até 45 dias de atraso, e não traz ações cotadas só fora dos EUA, dinheiro nem apostas na descida. Sem investidor, lista os que o utilizador segue. Se o nome der vários resultados, devolve-os para escolheres o CIK.',
    inputSchema: S.obj({ investidor: S.str('Nome ou CIK (número na SEC). Vazio = lista dos seguidos e sugestões.'), mudancas: S.bool('Só as posições que mudaram no trimestre (por omissão não).'), limite: S.int('Máximo de posições (por omissão 40, máximo 300).') }) },
  { name: 'investidores_empresa', ro: true, title: 'Ver os grandes investidores de uma empresa',
    description: 'Grandes investidores de uma empresa cotada nos EUA: os que o utilizador segue e a têm (ou venderam no último trimestre), quem declarou ter mais de 5% (13D: pode querer influenciar a gestão; 13G: investimento passivo) e, se já estiver guardada na app, a lista de quem tem mais ações.',
    inputSchema: S.obj({ simbolo: S.str('Símbolo nos EUA (ex.: AAPL, GOOG).') }, ['simbolo']) },
  { name: 'novidades_investidores', ro: true, title: 'Ver as novidades de insiders e grandes investidores',
    description: 'O que aconteceu nos últimos 6 meses nas empresas cotadas nos EUA que o utilizador tem ou segue: compras de insiders em bolsa, vendas sem plano a partir de 1 M US$, quem passou os 5% e o que mudaram os investidores que ele segue. Da mais recente para a mais antiga, pela data de entrega à SEC. São factos, não recomendações.',
    inputSchema: S.obj({ simbolo: S.str('Só esta empresa.'), limite: S.int('Máximo de novidades (por omissão 40, máximo 300).') }) },
  { name: 'juntar_pdf_resultados', title: 'Juntar um PDF oficial aos resultados de uma empresa',
    description: 'Guarda no servidor um PDF oficial de um trimestre (transcrição da conferência, slides, carta aos acionistas ou comunicado), que passa a abrir na aba Resultados da empresa. Procura primeiro a ligação direta para o PDF no site de investidores da própria empresa e confirma que é do trimestre certo; não uses cópias de sites de terceiros. Com remover, tira da lista o documento com esse id (os ids vêm em resultados_empresa).',
    inputSchema: S.obj({ simbolo: S.str('Símbolo nos EUA (ex.: META).'), trimestre: S.str('Ano fiscal e trimestre, ex.: "2026Q3".'), tipo: { type: 'string', enum: ['transcricao', 'slides', 'carta', 'comunicado', 'outro'] }, endereco: S.str('Ligação https direta para o PDF.'), remover: S.str('Id do documento a tirar.') }, ['simbolo']) },
  { name: 'listar_operacoes', ro: true, title: 'Listar operações de investimento',
    description: 'Compras e vendas (da DEGIRO e registadas à mão), da mais recente para a mais antiga. Quantidade negativa = venda; valor em euros na DEGIRO, na moeda do ativo nas operações à mão.',
    inputSchema: S.obj({ conta: S.str('Só esta conta.'), titulo: S.str('Só este título (ISIN, símbolo ou parte do nome).'), desde: S.str('AAAA-MM-DD'), ate: S.str('AAAA-MM-DD'), limite: S.num('Máximo de operações (omissão 200).') }) },
  { name: 'registar_operacao', title: 'Registar uma compra ou venda',
    description: 'Regista uma operação à mão numa conta de investimento (não DEGIRO: essas vêm da importação). O ativo é procurado pelo nome ou símbolo; se não existir, é criado com classe, moeda e símbolo indicados. Quantidade negativa = venda.',
    inputSchema: S.obj({ conta: S.str('Conta de investimento (nome ou id).'), ativo: S.str('Nome ou símbolo do ativo.'), data: S.str('AAAA-MM-DD'), quantidade: S.num('Unidades; negativo para vender.'), preco: S.num('Preço por unidade na moeda do ativo.'),
      comissao: S.num('Comissão (na moeda do ativo).'), classe: S.str('Para ativos novos: security, crypto ou metal.'), moeda: S.str('Para ativos novos: EUR, USD…'), simbolo: S.str('Para ativos novos: símbolo do Yahoo.') }, ['conta', 'ativo', 'data', 'quantidade', 'preco']) },
  { name: 'definir_simbolo', title: 'Definir o símbolo do Yahoo de um título da DEGIRO',
    description: 'Fixa o símbolo do Yahoo Finance usado para as cotações de um título da DEGIRO (por ISIN). Vazio volta à escolha automática pelo ISIN.',
    inputSchema: S.obj({ isin: S.str('ISIN do título.'), simbolo: S.str('Símbolo do Yahoo (ex.: VWCE.DE); vazio = automático.') }, ['isin']) },
  { name: 'atualizar_cotacoes', title: 'Atualizar as cotações da carteira',
    description: 'Pede ao Yahoo Finance os preços de hoje das posições abertas da DEGIRO e guarda-os (como o botão «Atualizar cotações» da app). Devolve quantas ficaram com preço e as que falharam.',
    inputSchema: S.obj({}) },
  { name: 'desempenho', ro: true, title: 'Desempenho da carteira',
    description: 'De onde vem o resultado da carteira: mais-valias realizadas e por realizar, dividendos líquidos (brutos e impostos retidos), juros da margem (o que a corretora cobrou pelo dinheiro emprestado, já descontado no total), comissões, o total e a TIR anual (XIRR, com compras, vendas, dividendos e o valor de hoje). Valores na moeda base.',
    inputSchema: S.obj({ conta: S.str('Só esta conta de investimento (nome ou id).') }) },
  { name: 'alocacao', ro: true, title: 'Alocação da carteira',
    description: 'Como está distribuída a carteira (posições abertas): por título, por classe (security = ações, etf = ETF e fundos, cash = dinheiro, crypto, metal), por conta e por moeda, com valor e peso em %. O cash junta o dinheiro parado nas contas de investimento (dinheiro_na_conta) e os ETF de mercado monetário; esse dinheiro parado só entra em por_classe, não no total nem nas outras divisões. Sem preço, uma posição conta pelo custo.',
    inputSchema: S.obj({ conta: S.str('Só esta conta (nome ou id).') }) },
  { name: 'dividendos', ro: true, title: 'Dividendos recebidos',
    description: 'Dividendos (Investimentos › Dividendos) e impostos retidos (linhas da corretora com ISIN): totais, por ano, por título e os pagamentos, do mais recente para o mais antigo.',
    inputSchema: S.obj({ conta: S.str('Só esta conta (nome ou id).'), ano: S.str('Só este ano (AAAA).'), limite: S.num('Máximo de pagamentos (omissão 100).') }) },
  { name: 'calendario_investimentos', ro: true, title: 'Calendário de dividendos e resultados',
    description: 'Próximos dividendos (dia sem direito e dia do pagamento) e próximas apresentações de resultados das posições abertas e dos ativos da watchlist, até daqui a um ano, com o total de dividendos por mês na moeda base (antes de impostos, com as unidades de hoje). As linhas com prevista=true são estimativas a partir do último ano; as outras foram anunciadas ou vêm da Alpha Vantage, que ainda as pode mudar.',
    inputSchema: S.obj({ tipo: S.str('dividendos ou resultados (por omissão, os dois).'), so_carteira: S.bool('Só o que está na carteira, sem a watchlist.'), ate: S.str('Até esta data (AAAA-MM-DD; por omissão, daqui a 3 meses).') }) },
  { name: 'calculadora_fire', ro: true, title: 'Calculadora FIRE (independência financeira)',
    description: 'Quanto é preciso ter investido para viver dos investimentos e quando se lá chega, com as mesmas contas que Investimentos › Ferramentas › Calculadora FIRE. Sem argumentos usa o que o utilizador guardou na app e, no resto, os dados da conta (valor investido, médias mensais de poupança e despesas). Os argumentos servem para simular e não ficam guardados. Valores na moeda base, em dinheiro de hoje; percentagens em pontos (7 = 7%).',
    inputSchema: S.obj({ avancada: S.bool('Versão avançada: impostos, pensão, custos e probabilidade (por omissão, a que está escolhida na app; true se deres algum argumento só dela).'), ano_nascimento: S.int('Ano de nascimento.'), investido: S.num('Capital já investido.'), investe_por_mes: S.num('Quanto investe por mês.'), gasta_por_mes: S.num('Quanto vai gastar por mês depois de parar.'),
      parar_aos: S.num('Avançada: idade em que quer parar (devolve quanto investir por mês).'), outros_rendimentos_mes: S.num('Avançada: rendas ou trabalho parcial depois de parar.'), pensao_mes: S.num('Avançada: pensão por mês.'), idade_pensao: S.num('Avançada: idade da pensão.'), tipo: S.str('fire (clássico), lean, fat, barista ou coast. Por omissão, o escolhido na app.'), ganho_tempo_parcial_mes: S.num('Barista: quanto ganha por mês a tempo parcial.'), rentabilidade: S.num('Rentabilidade anual até parar. Por omissão, a TIR da carteira (com pelo menos um ano) ou 7.'), rentabilidade_depois: S.num('Avançada: rentabilidade anual depois de parar.'),
      custos: S.num('Avançada: custos anuais dos fundos.'), inflacao: S.num('Avançada: inflação anual.'), taxa_levantamento: S.num('Avançada: taxa de levantamento anual.'), imposto: S.num('Avançada: imposto sobre os ganhos.'), idade_final: S.num('Avançada: até que idade o dinheiro tem de durar.') }) },
  { name: 'calculadora_irs', ro: true, title: 'IRS dos investimentos (Portugal)',
    description: 'Imposto sobre mais-valias, dividendos e juros de um ano e as linhas para a declaração (anexo J, quadros 8 A e 9.2 A; anexo G nas empresas portuguesas), com as mesmas contas que Investimentos › Ferramentas › IRS. Com o rendimento bruto do trabalho, compara os 28% com o englobamento e estima o acerto final. Usa o que o utilizador guardou na app; os argumentos servem para simular e não ficam guardados. É uma estimativa.',
    inputSchema: S.obj({ ano: S.int('Ano dos rendimentos (por omissão, o que está por declarar).'), rendimento_bruto: S.num('Rendimento bruto do trabalho no ano.'), irs_retido: S.num('IRS já retido no ano.'), seguranca_social: S.num('Descontos para a Segurança Social (por omissão, 11%).'), irs_jovem_ano: S.int('Ano de IRS Jovem, de 1 a 10 (0 = não tem).'), perdas_anteriores: S.num('Perdas englobadas nos últimos cinco anos, por descontar.'),
      despesas_gerais: S.num('Despesas gerais familiares do ano.'), saude: S.num('Despesas de saúde.'), educacao: S.num('Despesas de educação.'), rendas: S.num('Rendas da casa.'), outras_deducoes: S.num('Outras deduções à coleta, já calculadas.') }) },
  { name: 'watchlist', ro: true, title: 'Ver a watchlist de investimentos',
    description: 'Ativos que o utilizador segue sem os ter (ações, ETF, índices, cripto, câmbios), com o último preço do Yahoo Finance na moeda do ativo e a variação no dia, num mês, no ano (YTD), num ano e em 5 anos, o mínimo e máximo de 52 semanas, os preços-alvo de compra e de venda e a variação desde que foi acrescentado.',
    inputSchema: S.obj({ atualizar: S.bool('Pedir preços novos ao Yahoo em vez de usar a cache (no máximo a cada 10 minutos).') }) },
  { name: 'gerir_watchlist', title: 'Gerir a watchlist de investimentos',
    description: 'Acrescenta, edita ou remove um ativo da watchlist. O símbolo é o do Yahoo Finance (ex.: AAPL, VWCE.DE, BTC-EUR, ^GSPC); com acao=pesquisar procura um símbolo a partir de um nome ou ISIN e não muda nada.',
    inputSchema: S.obj({ acao: S.str('adicionar, editar, remover ou pesquisar'), simbolo: S.str('Símbolo do Yahoo (ou o texto a pesquisar).'), nome: S.str('Nome a mostrar (por omissão, o do Yahoo).'),
      nota: S.str('Nota livre (porque o segues, por exemplo).'), alvo: S.num('Atalho para um só preço de compra fixo, na moeda do ativo: troca os alvos de compra que houver (0 apaga-os).'),
      alvos: S.arr({ type: 'object', properties: { tipo: { type: 'string', enum: ['compra', 'venda'] }, preco: { type: 'number' }, data: { type: 'string', description: 'Dia desse preço, AAAA-MM-DD (por omissão hoje).' }, cresce_pct_ano: { type: 'number', description: 'Quanto o alvo cresce por ano, em % (sem isto é fixo).' }, metrica: { type: 'string', enum: ['pe', 'pfcf', 'ps', 'dcf', 'iv'], description: 'Em vez de preco: P/E, preço / fluxo livre, preço / vendas, DCF ou valor intrínseco (iv), com as contas da empresa.' }, valor: { type: 'number', description: 'Com metrica: o múltiplo (ex.: 20) ou, no dcf e no iv, a % face ao valor (ex.: -20 = 20% abaixo).' } }, required: ['tipo'] }, 'Todos os preços-alvo do ativo (substitui os que houver; lista vazia apaga).') }, ['acao', 'simbolo']) },
  { name: 'exportar_dados', ro: true, title: 'Exportar cópia de segurança',
    description: 'Cópia completa dos dados do utilizador (definições + importações), no mesmo formato que Definições › Dados e cópias › Descarregar cópia. Não traz os ficheiros anexados aos movimentos, só a lista deles: para os guardar, o utilizador descarrega a cópia na app. Pode ser grande.',
    inputSchema: S.obj({}) },
  // ---------- escrita ----------
  { name: 'classificar_movimentos', title: 'Classificar movimentos',
    description: 'Atribui categoria, subcategoria e tipo a um ou mais movimentos (fica como classificação manual, que as regras não mudam). ' + KIND_DESC + ' Sem tipo, vem da categoria.',
    inputSchema: S.obj({ ids: S.arr({ type: 'string' }, 'Ids dos movimentos.'), categoria: S.str('Categoria.'), subcategoria: S.str('Subcategoria (vazio = geral).'), tipo: S.str(KIND_DESC),
      criar_categoria: S.bool('Criar a categoria/subcategoria se não existir (por omissão não).'), voltar_as_regras: S.bool('Em vez de classificar, apaga a classificação manual e volta a usar as regras.') }, ['ids']) },
  { name: 'etiquetar_movimentos', title: 'Etiquetar movimentos',
    description: 'Põe ou tira etiquetas a um ou mais movimentos (fica como posto à mão, e as regras não mudam). As etiquetas identificam-se pelo nome, ou por «Grupo: Nome». ' +
      'Num grupo de uma só etiqueta, a nova substitui a anterior. sem_etiqueta diz que o movimento não leva nenhuma desse grupo; voltar_ao_automatico apaga o que foi posto à mão nesse grupo.',
    inputSchema: S.obj({ ids: S.arr({ type: 'string' }, 'Ids dos movimentos.'), acrescentar: S.arr({ type: 'string' }, 'Etiquetas a pôr.'), tirar: S.arr({ type: 'string' }, 'Etiquetas a tirar.'),
      sem_etiqueta: S.arr({ type: 'string' }, 'Grupos em que os movimentos ficam sem etiqueta.'), voltar_ao_automatico: S.arr({ type: 'string' }, 'Grupos em que voltam ao que dizem as regras e a subcategoria.'),
      criar: S.bool('Criar no grupo indicado («Grupo: Nome») as etiquetas que não existem (por omissão não).') }, ['ids']) },
  { name: 'gerir_etiquetas', title: 'Criar, mudar ou apagar etiquetas', destructive: true,
    description: 'Ações: criar_grupo (grupo, varias, na_lista, so_despesas), mudar_grupo (grupo e novo_nome, varias, na_lista, so_despesas ou posicao), apagar_grupo (grupo, com as etiquetas dele), ' +
      'criar (grupo, etiqueta, cor), mudar (etiqueta e novo_nome, cor ou posicao), juntar (etiqueta, em: outra do mesmo grupo), apagar (etiqueta: sai dos movimentos, regras e subcategorias), ' +
      'por_omissao (categoria, subcategoria, etiquetas: as que a subcategoria dá a todos os seus movimentos; lista vazia tira), aceitar_sugestoes (usa as etiquetas por omissão sugeridas pela app).',
    inputSchema: S.obj({ acao: S.str('criar_grupo, mudar_grupo, apagar_grupo, criar, mudar, juntar, apagar, por_omissao ou aceitar_sugestoes'), grupo: S.str('Nome do grupo.'), etiqueta: S.str('Nome da etiqueta, ou «Grupo: Nome».'), novo_nome: S.str(''),
      em: S.str('Etiqueta que fica (em juntar).'), cor: S.str('Cor: ' + Tags.COLORS.join(', ')), varias: S.bool('Um movimento pode ter várias etiquetas deste grupo.'), na_lista: S.bool('Mostrar na lista de movimentos (senão, só no detalhe).'),
      so_despesas: S.bool('O grupo só se aplica a despesas.'), posicao: S.int('Nova posição, a partir de 0.'), categoria: S.str(''), subcategoria: S.str('Vazio = movimentos sem subcategoria.'), etiquetas: S.arr({ type: 'string' }, 'Etiquetas (em por_omissao).') }, ['acao']) },
  { name: 'gerir_subscricoes', title: 'Gerir subscrições',
    description: 'Ações: ligar (etiqueta: a que marca as subscrições), desligar, sugestoes (valor true ou false), aceitar (id de uma sugestão: cria uma regra que põe a etiqueta nos pagamentos antigos e novos), ignorar (id de uma sugestão), voltar_a_sugerir (nome de uma ignorada), ' +
      'mudar (id e nome ou periodo), juntar (id, em: id da que fica), separar (id), terminar (id), reativar (id). Os ids vêm de subscricoes.',
    inputSchema: S.obj({ acao: S.str('ligar, desligar, sugestoes, aceitar, ignorar, voltar_a_sugerir, mudar, juntar, separar, terminar ou reativar'), id: S.str('Id da subscrição ou da sugestão.'), etiqueta: S.str('Nome da etiqueta ou «Grupo: Nome» (em ligar).'), nome: S.str(''),
      periodo: S.str('mensal, trimestral, semestral, anual ou automatico'), em: S.str('Id da subscrição que fica (em juntar).'), valor: S.bool('Em sugestoes.') }, ['acao']) },
  { name: 'gerir_orcamentos', title: 'Gerir orçamentos',
    description: 'Ações: definir (periodo, limite e, se não for para todas as despesas, categoria e subcategoria; se já existir um igual, muda o limite), apagar (id, de orcamentos), aviso (percentagem a partir da qual a app avisa).',
    inputSchema: S.obj({ acao: S.str('definir, apagar ou aviso'), periodo: S.str('mensal ou anual'), categoria: S.str('Vazia = todas as despesas.'), subcategoria: S.str('Vazia = a categoria toda.'), limite: { type: 'number', description: 'Na moeda base.' }, id: S.str('Id do orçamento (em apagar).'), percentagem: { type: 'number', description: 'De 1 a 100 (em aviso).' } }, ['acao']) },
  { name: 'gerir_objetivos', title: 'Gerir objetivos de poupança',
    description: 'Ações: criar (nome, valor, ate; com contas para o progresso vir do saldo delas, sem contas para o registar à mão; começa hoje), mudar (id e nome, valor, ate, contas ou nao_contar), ' +
      'registar (id e valor posto de parte, negativo se saiu; data opcional; só nos objetivos sem contas), concluir (id), reabrir (id), apagar (id). Os ids vêm de objetivos.',
    inputSchema: S.obj({ acao: S.str('criar, mudar, registar, concluir, reabrir ou apagar'), id: S.str('Id do objetivo.'), nome: S.str(''), valor: { type: 'number', description: 'Na moeda base.' }, ate: S.str('Data de fim, AAAA-MM-DD.'),
      contas: S.arr(S.str(''), 'Contas (nome ou id) cujo saldo conta. Vazia = registo à mão.'), nao_contar: { type: 'number', description: 'Parte do saldo das contas que não conta.' }, data: S.str('Dia do registo, AAAA-MM-DD (hoje por omissão).') }, ['acao']) },
  { name: 'dividir_movimento', title: 'Dividir um movimento por categorias',
    description: 'Divide uma despesa ou rendimento por várias categorias (ex.: compra no supermercado com comida e casa). Os valores das partes são positivos e somam o valor do movimento. Lista vazia desfaz a divisão. ' +
      'Cada parte pode ter as suas etiquetas (ex.: a Prioridade), que ganham às do movimento; sem elas, uma parte que já existia mantém as que tinha.',
    inputSchema: S.obj({ id: S.str('Id do movimento.'), partes: S.arr(S.obj({ categoria: S.str(''), subcategoria: S.str(''), valor: S.num('Valor positivo'), etiquetas: S.arr({ type: 'string' }, 'Etiquetas só desta parte (nome ou «Grupo: Nome»). Lista vazia: segue o movimento.') }, ['categoria', 'valor']), 'Partes.') }, ['id', 'partes']) },
  { name: 'adicionar_movimentos', title: 'Adicionar movimentos à mão',
    description: 'Regista movimentos escritos à mão numa conta (como «+ Movimento» na app). Valor negativo = saída. Categoria opcional: sem ela, as regras decidem.',
    inputSchema: S.obj({ conta: S.str('Id ou nome da conta (tem de existir: ver listar_contas).'),
      movimentos: S.arr(S.obj({ data: S.str('AAAA-MM-DD'), descricao: S.str(''), valor: S.num('Com sinal: negativo = saída'), categoria: S.str(''), subcategoria: S.str(''), tipo: S.str(KIND_DESC) }, ['data', 'descricao', 'valor']), 'Movimentos.') }, ['conta', 'movimentos']) },
  { name: 'editar_movimento', title: 'Editar um movimento',
    description: 'Muda a data, descrição, valor, contraparte ou nota de um movimento (importado ou à mão). «nota» é a do extrato, que as regras usam; «nota_pessoal» é a que o utilizador escreve na app (vazia apaga-a). Para a categoria usa classificar_movimentos.',
    inputSchema: S.obj({ id: S.str('Id do movimento.'), data: S.str('AAAA-MM-DD'), descricao: S.str(''), valor: S.num('Com sinal, na moeda da conta'), contraparte: S.str(''), nota: S.str(''), nota_pessoal: S.str('Até 5000 caracteres.') }, ['id']) },
  { name: 'gerir_anexos', title: 'Juntar ou tirar um anexo de um movimento',
    description: 'Junta um ficheiro (recibo, fatura, foto) a um movimento, ou tira um que lá está (e apaga-o do servidor). Os anexos de cada movimento, com os ids, vêm em listar_movimentos.',
    inputSchema: S.obj({ id: S.str('Id do movimento.'), nome: S.str('Nome do ficheiro, com extensão (ex.: "fatura.pdf").'), base64: S.str('Conteúdo do ficheiro em base64.'), remover: S.str('Id do anexo a tirar.') }, ['id']) },
  { name: 'apagar_movimentos', title: 'Apagar movimentos', destructive: true,
    description: 'Apaga movimentos pelo id (de qualquer importação), com as suas classificações, divisões, abates, notas e anexos. Atenção: um movimento importado volta se o mesmo extrato for importado de novo.',
    inputSchema: S.obj({ ids: S.arr({ type: 'string' }, 'Ids dos movimentos.') }, ['ids']) },
  { name: 'importar_extrato', title: 'Importar um extrato',
    description: 'Importa um extrato CSV ou Excel (.xlsx), como o separador Importar: tenta os formatos personalizados (pelo texto de deteção), as Transações e o Extrato de conta da DEGIRO (CSV ou Excel) e o Excel do Crédito Agrícola. ' +
      'Movimentos que já existem são ignorados e os novos são classificados pelas regras. PDF não é suportado aqui: lê o PDF e usa adicionar_movimentos, ou importa-o na app.',
    inputSchema: S.obj({ nome_ficheiro: S.str('Nome do ficheiro com extensão (.csv, .xlsx ou .xls).'), texto: S.str('Conteúdo do CSV em texto.'), base64: S.str('Conteúdo do ficheiro em base64 (obrigatório para .xlsx).'),
      formato: S.str('auto (por omissão), degiro, ca, ou o id ou nome de um formato personalizado (ver ler_definicoes caminho "formats").'), simular: S.bool('Só mostra o que seria importado, sem guardar.') }, ['nome_ficheiro']) },
  { name: 'apagar_importacao', title: 'Apagar uma importação', destructive: true,
    description: 'Apaga uma importação inteira (todos os movimentos desse ficheiro). Id de listar_importacoes.',
    inputSchema: S.obj({ id: S.str('Id da importação.') }, ['id']) },
  { name: 'gerir_categoria', title: 'Criar, mudar ou apagar categorias', destructive: true,
    description: 'Ações: criar (categoria, tipo), renomear (categoria, novo_nome), mudar_tipo (categoria, tipo), apagar (categoria: o que lá estava passa para Outros › Sem categoria), ' +
      'criar_sub, renomear_sub (subcategoria, novo_nome), apagar_sub (subcategoria: passa para a categoria geral), mover (categoria, posicao) e mover_sub (subcategoria, posicao) para mudar a ordem. Renomear atualiza regras, classificações e divisões. Tipos de categoria: expense, income, other.',
    inputSchema: S.obj({ acao: S.str('criar, renomear, mudar_tipo, apagar, criar_sub, renomear_sub, apagar_sub, mover ou mover_sub'), categoria: S.str(''), subcategoria: S.str(''), novo_nome: S.str(''), tipo: S.str('expense, income ou other'), posicao: S.int('Nova posição a partir de 0: entre as categorias do mesmo tipo (mover) ou entre as subcategorias (mover_sub).') }, ['acao', 'categoria']) },
  { name: 'criar_regra', title: 'Criar regra automática',
    description: 'Cria uma regra automática. ' + COND_DESC + ' Com aplicar=true reclassifica logo os movimentos que não foram classificados à mão.',
    inputSchema: S.obj({ regra: RULE_SCHEMA, posicao: S.str('inicio, fim (por omissão) ou o índice onde a pôr (as primeiras ganham).'), aplicar: S.bool('Aplicar já aos movimentos (por omissão sim).') }, ['regra']) },
  { name: 'editar_regra', title: 'Editar regra automática',
    description: 'Muda uma regra pelo índice (de listar_regras). Só os campos dados mudam; «condicoes» substitui todas as condições. Pode também mudar a posição.',
    inputSchema: S.obj({ indice: S.int('Índice da regra.'), regra: RULE_SCHEMA, nova_posicao: S.int('Novo índice (opcional).'), aplicar: S.bool('Aplicar já (por omissão sim).') }, ['indice']) },
  { name: 'apagar_regra', title: 'Apagar regra automática', destructive: true,
    description: 'Apaga uma regra pelo índice. Os movimentos que ela classificou mantêm a classificação, a não ser com aplicar=true (reclassifica os que não foram classificados à mão) ou até aplicares as regras de novo.',
    inputSchema: S.obj({ indice: S.int('Índice da regra.'), aplicar: S.bool('Aplicar já as regras que ficam (por omissão não).') }, ['indice']) },
  { name: 'aplicar_regras', title: 'Aplicar as regras aos movimentos',
    description: 'Volta a passar as regras pelos movimentos. Nunca mexe na categoria nem nas etiquetas postas à mão, nem nos abates. ambito: pendentes (só os que ainda não têm classificação guardada) ou automaticos (todos os que foram classificados por regras, por omissão).',
    inputSchema: S.obj({ ambito: S.str('pendentes ou automaticos'), simular: S.bool('Só dizer o que mudava.') }) },
  { name: 'alterar_definicoes', title: 'Alterar definições (avançado)', destructive: true,
    description: 'Muda qualquer parte das definições (contas, ativos, operações, valores, câmbios, formatos, cores, etc.). Usa ler_definicoes primeiro para ver a estrutura. ' +
      'Operações: definir (põe o valor no caminho), juntar (junta as chaves de um objeto ao que lá está), acrescentar (acrescenta a uma lista), remover (apaga a chave ou o elemento da lista). Para categorias e regras prefere as ferramentas próprias.',
    inputSchema: S.obj({ caminho: S.str('Caminho separado por pontos, ex.: "accounts.2.name", "trades", "fx.USD".'), operacao: S.str('definir, juntar, acrescentar ou remover'), valor: { description: 'Valor JSON (não é preciso para remover).' } }, ['caminho', 'operacao']) },
  { name: 'restaurar_copia', title: 'Restaurar cópia de segurança', destructive: true,
    description: 'Substitui TODOS os dados do utilizador pelos de uma cópia (formato de exportar_dados ou de Descarregar cópia). Não há volta atrás: exporta antes. Os anexos que a cópia não refere são apagados do servidor. Exige confirmar=true.',
    inputSchema: S.obj({ copia: S.obj({}, null, 'Objeto { settings, batches } da cópia.'), confirmar: S.bool('Tem de ser true.') }, ['copia', 'confirmar']) },
];

// ---------- utilitários ----------
function splitPath(p) { return String(p || '').split(/[./]/).map(s => s.trim()).filter(Boolean); }
function getAt(obj, keys) { let o = obj; for (const k of keys) { if (o == null || typeof o !== 'object') return undefined; o = o[Array.isArray(o) ? +k : k]; } return o; }
function cleanSettings(st) { const o = clone(st || {}); delete o.avKey; return o; }

function create(ctx) {
  const settingsFile = (uid) => path.join(ctx.userDir(uid), 'settings.json');
  const batchFile = (uid, id) => path.join(ctx.userDir(uid), 'batches', id + '.json');

  async function load(u) {
    const st = await ctx.loadState(u);
    return { raw: st.settings, st: st.settings || {}, batches: st.batches };
  }
  function need(d) { if (!d.raw || !Array.isArray(d.raw.cats) || !d.raw.cats.length) fail('Ainda não há categorias guardadas: abre o Mealheiro no browser uma vez, para criar as categorias e regras por omissão, e tenta de novo.'); }
  function ensureObjs(st) { st.rules = st.rules || []; st.overrides = st.overrides || {}; st.splits = st.splits || {}; st.offsets = st.offsets || {}; st.catAlias = st.catAlias || {}; st.subAlias = st.subAlias || {}; st.catDel = st.catDel || []; st.cats = st.cats || []; st.accounts = st.accounts || []; return Subs.ensure(Tags.ensure(st)); }
  async function saveSettings(u, st) { await ctx.writeJson(settingsFile(u.id), st); ctx.touched(u.id); }
  async function saveBatch(u, b) { const ds = (b.rows || []).map(r => r.date).filter(Boolean).sort(); b.from = ds[0]; b.to = ds.at(-1); b.count = b.rows.length; await ctx.writeJson(batchFile(u.id, b.id), ctx.checkBatch(b, b.id)); ctx.touched(u.id); }
  async function delBatch(u, id) { await fsp.rm(batchFile(u.id, id), { force: true }); ctx.touched(u.id); }

  const getCat = (st, n) => (st.cats || []).find(c => c.name === n);
  const findCatCI = (st, n) => getCat(st, n) || (st.cats || []).find(c => R.norm(c.name) === R.norm(n));
  function ensureCat(st, c, s, kind) { let x = getCat(st, c); if (!x) { x = { name: c, kind: kind || 'expense', subs: [] }; st.cats.push(x); st.catDel = st.catDel.filter(n => n !== c); } if (s && !x.subs.includes(s)) x.subs.push(s); return x; }
  // categoria + subcategoria escritas pelo assistente -> nomes exatos (ou erro, ou criadas)
  function resolveCat(st, cat, sub, create, kind) {
    cat = String(cat || '').trim(); sub = String(sub || '').trim(); if (!cat) fail('Falta a categoria');
    let c = findCatCI(st, cat);
    if (!c) { if (!create) fail(`A categoria «${cat}» não existe. Categorias: ${st.cats.map(x => x.name).join(', ')}. Usa criar_categoria=true ou gerir_categoria para a criar.`); c = ensureCat(st, cat, '', kind); }
    if (sub) { const s = c.subs.find(x => x === sub) || c.subs.find(x => R.norm(x) === R.norm(sub)); if (s) sub = s; else if (create) c.subs.push(sub); else fail(`A subcategoria «${sub}» não existe em «${c.name}». Subcategorias: ${c.subs.join(', ') || '(nenhuma)'}.`); }
    return [c.name, sub, c];
  }
  function kindFor(c, sub, amount) {
    if (c.kind === 'income') return 'income'; if (c.kind === 'expense') return 'expense';
    if (c.name === 'Transferências') return sub === 'Internas' ? 'transfer' : 'pass';
    return amount > 0 ? 'income' : 'expense';
  }
  function checkKind(k) { if (k && !R.KINDS[k]) fail('Tipo inválido: usa expense, income, transfer ou pass'); return k; }
  function findAcc(st, q) {
    if (!q) return null; const L = st.accounts || [];
    return L.find(a => a.id === q) || L.find(a => a.name === q) || L.find(a => R.norm(a.name) === R.norm(q)) || L.find(a => (a.aliases || []).includes(q)) || null;
  }
  function accRequired(st, q) { const a = findAcc(st, q); if (!a) fail(`Conta «${q}» não encontrada. Contas: ${(st.accounts || []).map(a => `${a.name} (${a.id})`).join(', ') || '(nenhuma)'}.`); return a; }

  // ---------- etiquetas ----------
  function findGroup(st, q) { const g = Tags.groupByName(st, String(q || '').trim()); if (!g) fail(`O grupo de etiquetas «${q}» não existe. Grupos: ${Tags.groups(st).map(x => x.name).join(', ') || '(nenhum)'}.`); return g; }
  // «Nome» ou «Grupo: Nome» → { g, t }. create: cria a etiqueta no grupo indicado
  function findTag(st, q, create) {
    q = String(q || '').trim(); const byId = Tags.find(st, q); if (byId) return byId;
    const hits = Tags.groups(st).map(g => ({ g, t: Tags.byName(g, q) })).filter(x => x.t); if (hits.length === 1) return hits[0];
    if (hits.length > 1) fail(`Há mais do que uma etiqueta «${q}»: usa «${hits.map(x => x.g.name + ': ' + x.t.name).join('» ou «')}».`);
    const i = q.indexOf(':'), g = i > 0 ? Tags.groupByName(st, q.slice(0, i).trim()) : null, n = q.slice(i + 1).trim(), t = g && Tags.byName(g, n);
    if (t) return { g, t }; if (g && n && create) return { g, t: Tags.addTag(st, g, n) };
    fail(`A etiqueta «${q}» não existe. Etiquetas: ${Tags.groups(st).flatMap(x => x.tags.map(y => x.name + ': ' + y.name)).join(', ') || '(nenhuma)'}.`);
  }
  // partes de um movimento dividido que contam (sem as de Transferências, que são neutras)
  const ownParts = (t) => { const L = (t.parts || []).filter(p => p.category !== 'Transferências'); return L.length ? L : null; };
  const SRC = { hand: 'à mão', rule: 'regra', cat: 'subcategoria' };
  const outTags = (st, t) => Tags.groups(st).flatMap(g => { const x = Tags.ofMov(st, t, g, ownParts(t)); return x.ids.map(id => ({ grupo: g.name, etiqueta: Tags.name(st, id), origem: SRC[x.src] })); });
  // um movimento que ainda só tinha a classificação calculada passa a tê-la guardada: guarda também as etiquetas das regras
  const keepTags = (st, t) => { if (t.how === 'pending' && t.ruleTags && Object.keys(t.ruleTags).length) Tags.setRule(st, t.id, t.ruleTags); };

  function filterMovs(st, list, a) {
    const acc = a.conta ? accRequired(st, a.conta) : null, q = a.texto ? R.norm(a.texto) : '', ids = Array.isArray(a.ids) ? new Set(a.ids) : null;
    const tag = a.etiqueta ? findTag(st, a.etiqueta) : null, noTag = a.sem_etiqueta ? findGroup(st, a.sem_etiqueta) : null;
    return list.filter(t => (!a.desde || t.date >= a.desde) && (!a.ate || t.date <= a.ate) && (!acc || t.acc === acc.id)
      && (!a.categoria || R.norm(t.category) === R.norm(a.categoria) || (t.parts || []).some(p => R.norm(p.category) === R.norm(a.categoria)))
      && (!a.subcategoria || R.norm(t.sub) === R.norm(a.subcategoria) || (t.parts || []).some(p => R.norm(p.sub) === R.norm(a.subcategoria)))
      && (!a.tipo || t.kind === a.tipo) && (a.valor_min == null || t.amount >= a.valor_min) && (a.valor_max == null || t.amount <= a.valor_max)
      && (!a.sem_categoria || (t.category === R.OUT && t.sub === R.NOCAT)) && (!ids || ids.has(t.id))
      && (!tag || Tags.ofMov(st, t, tag.g, ownParts(t)).ids.includes(tag.t.id)) && (!noTag || (Tags.applies(noTag, t.kind) && !Tags.ofMov(st, t, noTag, ownParts(t)).ids.length))
      && (!q || R.norm([t.desc, t.counterparty, t.memo, Notas.search(st, t.id)].filter(Boolean).join(' ')).includes(q)));
  }
  const outMov = (st, t) => {
    const o = { id: t.id, data: t.date, descricao: t.desc || '', valor: t.amount, conta: t.account || null, conta_id: t.acc || null, categoria: t.category, subcategoria: t.sub || '', tipo: t.kind, classificacao: t.how };
    if (t.ccy) { o.moeda = t.ccy; o.valor_moeda_conta = t.amountOrig; }
    if (t.balance != null) o.saldo = t.balance;
    if (t.counterparty) o.contraparte = t.counterparty; if (t.memo) o.nota = t.memo;
    const n = Notas.of(st, t.id); if (n.text) o.nota_pessoal = n.text; if (n.files.length) o.anexos = n.files.map(f => ({ id: f.id, nome: f.name, tipo: f.type, bytes: f.size }));
    if (t.parts) o.divisao = t.parts.map(p => ({ categoria: p.category, subcategoria: p.sub, valor: p.amount, ...(L => (L.length ? { etiquetas: L } : {}))(p.category === 'Transferências' ? [] : Tags.groups(st).flatMap(g => Tags.of(st, t, g, p).ids.map(id => g.name + ': ' + Tags.name(st, id)))) }));
    const tg = outTags(st, t); if (tg.length) o.etiquetas = tg;
    if (t.src === 'manual') o.a_mao = true; o.importacao = t.batch;
    return o;
  };
  function balances(st, movs) {
    const per = {}; for (const t of movs.slice().reverse()) if (t.acc) (per[t.acc] || (per[t.acc] = [])).push(t);
    return (st.accounts || []).map(a => {
      const rows = per[a.id] || []; let cur = null, last = null;
      for (const t of rows) { if (t.noBal) continue; const amt = t.amountOrig ?? t.amount; cur = t.balance != null && !t.ccy ? t.balance : (cur == null ? (+a.open || 0) : cur) + amt; cur = round2(cur); last = t.date; }
      const vals = (st.vals || []).filter(v => v.acc === a.id).sort((x, y) => x.date.localeCompare(y.date));
      const o = { id: a.id, nome: a.name, tipo: a.kind || 'cash', moeda: a.ccy || R.baseCcy(st), escondida: !!a.hidden, movimentos: rows.length };
      if (rows.length || +a.open) { o.saldo = cur == null ? (+a.open || 0) : cur; o.ultimo_movimento = last; }
      if (vals.length) { o.valor_registado = +vals.at(-1).value; o.data_valor = vals.at(-1).date; }
      const tr = (st.trades || []).filter(t => t.acc === a.id).length; if (tr) o.operacoes = tr;
      if (a.debt) o.divida = a.debt; if ((a.aliases || []).length) o.nomes_nos_extratos = a.aliases;
      return o;
    });
  }
  // classificação pelas regras dos movimentos ainda sem classificação guardada (ou também os automáticos)
  function applyRules(st, movs, scope) {
    const rules = R.compileAll(st), changes = [];
    for (const t of movs) {
      const o = st.overrides[t.id]; if (st.offsets[t.id]) continue; if (o && scope === 'pendentes') continue;
      // as etiquetas das regras atualizam-se também nos movimentos com a categoria posta à mão; as postas à mão não mudam
      const rt = Tags.fromRules(st, rules, t), tags = Tags.same(Tags.stored(st, t.id), rt) ? null : rt;
      if (o && !o.auto) { if (tags) changes.push({ t, before: null, after: null, tags }); continue; }
      const r = R.byRules(rules, t), nw = { category: r.category, sub: r.sub, kind: r.kind, auto: true };
      if (o && o.category === nw.category && (o.sub || '') === nw.sub && o.kind === nw.kind) { if (tags) changes.push({ t, before: null, after: null, tags }); continue; }
      changes.push({ t, before: o ? { categoria: o.category, subcategoria: o.sub || '', tipo: o.kind } : null, after: nw, tags });
    }
    return changes;
  }
  const commit = (st, changes) => { for (const c of changes) { if (c.after) st.overrides[c.t.id] = c.after; if (c.tags) Tags.setRule(st, c.t.id, c.tags); } };
  const changeOut = (st, c) => ({ id: c.t.id, data: c.t.date, descricao: c.t.desc, valor: c.t.amount, ...(c.after ? { antes: c.before, depois: { categoria: c.after.category, subcategoria: c.after.sub, tipo: c.after.kind } } : {}),
    ...(c.tags ? { etiquetas_das_regras: Object.values(c.tags).flat().map(id => Tags.name(st, id)) } : {}) });
  function ruleFromArgs(st, r, base) {
    const o = base ? clone(base) : { name: '', on: true, match: 'all', conds: [], category: '', sub: '', kind: 'expense' };
    if (r.nome !== undefined) o.name = String(r.nome || ''); if (r.ativa !== undefined) o.on = !!r.ativa; if (r.todas !== undefined) o.match = r.todas ? 'all' : 'any';
    if (r.condicoes !== undefined) o.conds = (r.condicoes || []).map(c => ({ f: c.campo, op: c.op, v: (c.valores || []).map(String) }));
    if (r.categoria !== undefined) o.category = r.categoria; if (r.subcategoria !== undefined) o.sub = r.subcategoria || ''; if (r.tipo !== undefined) o.kind = r.tipo;
    if (r.etiquetas !== undefined) o.tags = [...new Set((r.etiquetas || []).map(n => findTag(st, n).t.id))]; if (o.tags && !o.tags.length) delete o.tags;
    return o;
  }
  const ruleOut = (st, r, i, n) => ({ indice: i, nome: r.name || '', ativa: r.on !== false, todas: r.match !== 'any', condicoes: (r.conds || []).map(c => ({ campo: c.f, op: c.op, valores: c.v || [] })), ...(r.category ? { categoria: r.category, subcategoria: r.sub || '', tipo: r.kind } : { so_etiquetas: true }), ...((r.tags || []).length ? { etiquetas: r.tags.map(id => Tags.name(st, id)).filter(Boolean) } : {}), ...(n != null ? { movimentos: n } : {}) });

  // ---------- leitura de ficheiros para importar ----------
  function xlsxLib() { const X = ctx.xlsx && ctx.xlsx(); if (!X) fail('A biblioteca Excel (SheetJS) não está instalada neste servidor.'); return X; }
  function readTable(ext, buf, delim) {
    if (ext === 'csv') { const text = buf.toString('utf8').replace(/^\uFEFF/, ''); const d = !delim || delim === 'auto' ? P.guessDelimiter(text) : delim; return { text, aoa: P.splitCSV(text, d) }; }
    if (ext === 'xlsx' || ext === 'xls') { const X = xlsxLib(); const wb = X.read(buf, { type: 'buffer' }); const aoa = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: null }); return { text: aoa.slice(0, 40).map(r => (r || []).join(' ')).join('\n'), aoa }; }
    fail('Tipo de ficheiro não suportado aqui (usa .csv ou .xlsx).');
  }
  function parseFile(st, name, buf, forced) {
    const ext = (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
    if (ext === 'pdf') fail('PDF não é suportado pelo MCP. Lê o PDF e usa adicionar_movimentos, ou importa-o na app.');
    const fmts = st.formats || [], pz = Object.assign({ degiro: true, ca: true }, st.parsers || {});
    forced = String(forced || 'auto');
    const custom = forced !== 'auto' && forced !== 'degiro' && forced !== 'ca' ? (fmts.find(x => x.id === forced.replace(/^f:/, '')) || fmts.find(x => R.norm(x.name) === R.norm(forced))) : null;
    if (forced !== 'auto' && forced !== 'degiro' && forced !== 'ca' && !custom) fail(`Formato «${forced}» não encontrado. Formatos personalizados: ${fmts.map(f => `${f.name} (${f.id})`).join(', ') || '(nenhum)'}.`);
    let pick = custom;
    if (!pick && forced === 'auto' && fmts.length && ext) {
      const t = readTable(ext, buf);
      pick = fmts.find(x => x.match && (x.ext || 'any') !== 'pdf' && (x.ext === 'any' || !x.ext || x.ext === ext) && R.norm(t.text.slice(0, 3000)).includes(R.norm(x.match)));
    }
    if (pick) { const t = readTable(ext, buf, pick.delimiter); return { rows: P.parseGeneric(t.aoa, pick), src: 'gen', account: pick.account || pick.name }; }
    const dgOk = forced === 'degiro' || (forced === 'auto' && pz.degiro), dgAcc = R.accName(st, 'degiro');
    if (ext === 'csv' && (forced === 'degiro' || forced === 'auto')) {
      const text = buf.toString('utf8').replace(/^\uFEFF/, ''), aoa = P.splitCSV(text, P.guessDelimiter(text)), T = dgOk && P.degiroTable(aoa);
      if (!T) fail('CSV não reconhecido. Cria um formato para este banco em Importar › Formatos de importação (ou com alterar_definicoes em "formats"), ou lê o ficheiro e usa adicionar_movimentos.');
      return T.kind === 'tx' ? { rows: P.parseDegiro(text), src: 'degiro', account: dgAcc } : { rows: P.parseDegiroAccount(aoa, dgAcc).rows, src: 'dgacc', account: dgAcc };
    }
    if ((ext === 'xlsx' || ext === 'xls') && dgOk) {
      // Transações ou Extrato de conta da DEGIRO em Excel (datas como datas, números como números)
      const X = xlsxLib(), wb = X.read(buf, { type: 'buffer', cellDates: true });
      const aoa = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null }), T = P.degiroTable(aoa);
      if (T) return T.kind === 'tx' ? { rows: P.parseDegiroTable(aoa), src: 'degiro', account: dgAcc } : { rows: P.parseDegiroAccount(aoa, dgAcc).rows, src: 'dgacc', account: dgAcc };
      if (forced === 'degiro') fail('Este Excel não é das Transações nem do Extrato de conta da DEGIRO.');
    }
    if ((ext === 'xlsx' || ext === 'xls') && (forced === 'ca' || forced === 'auto')) {
      const { aoa } = readTable(ext, buf);
      if (!aoa.some(r => r && r[0] === 'Data Movimento') || (!pz.ca && forced === 'auto')) fail('Excel não reconhecido. Cria um formato para este banco ou usa adicionar_movimentos.');
      const acc = (aoa.find(r => r && /Número de Conta/.test(r[0] || '')) || [])[1] || '', account = R.accName(st, 'ca') + (acc ? ' ·' + String(acc).slice(-4) : '');
      return { rows: P.parseCA(aoa, account), src: 'ca', account };
    }
    fail('O formato escolhido não lê ficheiros ' + (ext ? ext.toUpperCase() : 'sem extensão') + '.');
  }

  // ---------- ferramentas ----------
  const H = {};
  H.resumo = async (u) => {
    const d = await load(u), movs = R.movements(d.st, d.batches), ds = movs.map(t => t.date).sort();
    return {
      app: 'Mealheiro', versao: ctx.version, utilizador: u.username, moeda_base: R.baseCcy(d.st),
      definicoes_criadas: !!d.raw, contas: balances(d.st, movs).filter(a => !a.escondida).map(a => ({ id: a.id, nome: a.nome, tipo: a.tipo, saldo: a.saldo, moeda: a.moeda })),
      movimentos: movs.length, periodo: ds.length ? { desde: ds[0], ate: ds.at(-1) } : null,
      sem_categoria: movs.filter(t => t.category === R.OUT && t.sub === R.NOCAT).length, por_guardar: movs.filter(t => t.how === 'pending').length,
      importacoes: d.batches.length, ordens_degiro: R.mergedRows(d.batches).filter(r => r.src === 'degiro').length,
      categorias: (d.st.cats || []).length, regras: (d.st.rules || []).length, formatos_personalizados: (d.st.formats || []).length,
      carteira: (() => { const P = Invest.portfolio(d.st, R.mergedRows(d.batches).filter(x => x.src === 'degiro')), t = P.totals; return t.open || t.closed ? { valor: t.val == null ? null : Math.round(t.val * 100) / 100, posicoes_abertas: t.open, sem_preco: t.unpriced, nota: 'Usa portfolio, posicoes e titulo para o detalhe.' } : null; })(),
      watchlist: Array.isArray(d.st.watchlist) ? d.st.watchlist.map(w => w.sym) : [],
      ...(d.raw ? {} : { aviso: 'Ainda não há definições guardadas: abre a app no browser uma vez.' }),
    };
  };
  H.listar_contas = async (u, a) => { const d = await load(u), L = balances(d.st, R.movements(d.st, d.batches)); return { contas: a.incluir_escondidas === false ? L.filter(x => !x.escondida) : L }; };
  H.listar_movimentos = async (u, a) => {
    const d = await load(u), L = filterMovs(d.st, R.movements(d.st, d.batches), a), off = Math.max(0, a.desde_indice | 0), lim = Math.min(2000, Math.max(1, a.limite || 200));
    const page = L.slice(off, off + lim);
    return { total: L.length, desde_indice: off, devolvidos: page.length, ...(off + lim < L.length ? { proximo_indice: off + lim } : {}), soma: round2(L.reduce((s, t) => s + t.amount, 0)), movimentos: page.map(t => outMov(d.st, t)) };
  };
  H.totais = async (u, a) => {
    const d = await load(u), kinds = Array.isArray(a.tipos) && a.tipos.length ? a.tipos : ['expense', 'income'];
    const keys = String(a.agrupar_por || 'categoria').split(',').map(s => s.trim()).filter(Boolean);
    for (const k of keys) if (!['categoria', 'subcategoria', 'mes', 'ano', 'conta', 'tipo', 'etiqueta'].includes(k)) fail('agrupar_por inválido: ' + k);
    const L = filterMovs(d.st, R.movements(d.st, d.batches), { desde: a.desde, ate: a.ate, conta: a.conta }).filter(t => kinds.includes(t.kind));
    const g = new Map(), tg = keys.includes('etiqueta') ? (a.grupo_etiquetas ? findGroup(d.st, a.grupo_etiquetas) : Tags.groups(d.st)[0]) : null; if (keys.includes('etiqueta') && !tg) fail('Ainda não há grupos de etiquetas');
    for (const t of L) for (const p of (t.parts || [{ category: t.category, sub: t.sub, amount: t.amount }])) {
      if (a.categoria && R.norm(p.category) !== R.norm(a.categoria)) continue;
      const kv = { categoria: p.category, subcategoria: p.category + (p.sub ? ' › ' + p.sub : ''), mes: t.date.slice(0, 7), ano: t.date.slice(0, 4), conta: t.account || '(sem conta)', tipo: t.kind };
      if (tg && t.parts && p.category === 'Transferências') continue; // partes de terceiros não têm etiqueta
      const names = tg ? Tags.of(d.st, t, tg, p).ids.map(id => Tags.name(d.st, id)) : [''];
      for (const n of names.length ? names : ['Sem etiqueta']) {
        kv.etiqueta = n; const key = keys.map(k => kv[k]).join('\u0000'); let e = g.get(key);
        if (!e) { e = { ...Object.fromEntries(keys.map(k => [k, kv[k]])), total: 0, movimentos: 0 }; g.set(key, e); }
        e.total += p.amount; e.movimentos++;
      }
    }
    const grupos = [...g.values()].map(e => ({ ...e, total: round2(e.total) })).sort((x, y) => keys.includes('mes') || keys.includes('ano') ? String(x.mes || x.ano).localeCompare(String(y.mes || y.ano)) || x.total - y.total : x.total - y.total);
    const sumK = k => round2(L.filter(t => t.kind === k).reduce((s, t) => s + t.amount, 0));
    return { moeda: R.baseCcy(d.st), ...(tg ? { grupo_etiquetas: tg.name } : {}), rendimento: sumK('income'), despesa: sumK('expense'), saldo: round2(sumK('income') + sumK('expense')), grupos };
  };
  H.listar_categorias = async (u) => {
    const d = await load(u), movs = R.movements(d.st, d.batches), n = {};
    for (const t of movs) for (const p of (t.parts || [t])) { const k = p.category; n[k] = n[k] || { t: 0, s: {} }; n[k].t++; const s = p.sub || ''; n[k].s[s] = (n[k].s[s] || 0) + 1; }
    return { categorias: (d.st.cats || []).map(c => ({ nome: c.name, tipo: c.kind, ...(c.sys ? { sistema: true } : {}), movimentos: (n[c.name] || {}).t || 0, subcategorias: c.subs.map(s => ({ nome: s, movimentos: ((n[c.name] || {}).s || {})[s] || 0 })) })), tipos_de_movimento: R.KINDS };
  };
  H.listar_regras = async (u) => {
    const d = await load(u), movs = R.movements(d.st, d.batches), rules = d.st.rules || [];
    const comp = rules.map((r, i) => R.compile(r, i)), cnt = rules.map(() => 0);
    for (const t of movs) { const r = comp.find(x => x && x.category && x.test(t)); if (r) cnt[r.idx]++; for (const x of comp) if (x && !x.category && x.test(t)) cnt[x.idx]++; }
    return { nota: 'Testadas por esta ordem; a primeira que bate decide a categoria. «movimentos» = quantos decide hoje (nas regras só com etiquetas, quantos apanha).', regras: rules.map((r, i) => ruleOut(d.st, r, i, cnt[i])) };
  };
  H.listar_importacoes = async (u) => {
    const d = await load(u);
    return { importacoes: d.batches.slice().sort((a, b) => (a.importedAt || '').localeCompare(b.importedAt || '')).map(b => ({ id: b.id, ficheiro: b.filename || '', origem: b.source || '', conta: b.account || '', importada_em: b.importedAt || '', desde: b.from || '', ate: b.to || '', linhas: (b.rows || []).length })) };
  };
  H.ler_importacao = async (u, a) => {
    const d = await load(u), b = d.batches.find(x => x.id === a.id); if (!b) fail('Importação não encontrada');
    const off = Math.max(0, a.desde_indice | 0), lim = Math.min(5000, Math.max(1, a.limite || 500)), { rows, ...meta } = b;
    return { ...meta, total_linhas: rows.length, desde_indice: off, linhas: rows.slice(off, off + lim) };
  };
  H.ler_definicoes = async (u, a) => {
    const d = await load(u); if (!d.raw) return { aviso: 'Ainda não há definições guardadas: abre a app no browser uma vez.', valor: null };
    const keys = splitPath(a.caminho), st = cleanSettings(d.raw), v = keys.length ? getAt(st, keys) : st;
    if (v === undefined) fail(`Nada em «${a.caminho}». Chaves principais: ${Object.keys(st).join(', ')}.`);
    return { caminho: keys.join('.'), valor: v };
  };
  const watchMarket = () => { const M = ctx.market && ctx.market(); if (!M) fail('As cotações do Yahoo estão desligadas neste servidor (YAHOO=off)'); return M; };
  H.watchlist = async (u, a) => {
    const d = await load(u), L = Array.isArray(d.st.watchlist) ? d.st.watchlist : [];
    if (!L.length) return { ativos: [], nota: 'A watchlist está vazia: acrescenta com gerir_watchlist.' };
    const r = await watchMarket().watch({ items: L.map(w => ({ symbol: w.sym })), refresh: !!a.atualizar });
    const pc = x => x == null ? null : Math.round(x * 10000) / 100, r4 = x => Math.round(x * 1e4) / 1e4, day = new Date().toISOString().slice(0, 10);
    const C = ctx.sec && ctx.sec(), V = {}; if (C) for (const w of L) if (Invest.targetsOf(w).some(t => t.m) && (r.items[w.sym] || {}).prices) { try { V[w.sym] = (await C.facts(d.st, w.sym, r.items[w.sym], watchMarket().fx)).V; } catch (_) { /* sem contas */ } }
    return { ativos: L.map(w => {
      const it = r.items[w.sym] || {}, st = Invest.watchStats(it.prices), px = st && st.last, T = Invest.targetState(w, px, it.splits, day, V[w.sym]);
      return { simbolo: w.sym, nome: w.name || it.name || '', moeda: it.currency || w.ccy || '', preco: px ?? null, data: st ? st.date : null,
        variacao_pct: st ? { dia: pc(st.day), '1m': pc(st.m1), ytd: pc(st.ytd), '1a': pc(st.y1), '5a': pc(st.y5) } : null,
        minimo_52s: st ? st.lo : null, maximo_52s: st ? st.hi : null, alvo: T.buy ? r4(T.buy.now) : null, distancia_alvo_pct: T.buy ? pc(T.buy.dist) : null, zona: T.hit === 'sell' ? 'venda' : T.hit === 'buy' ? 'compra' : null,
        alvos: T.list.map(t => t.m ? { tipo: t.side === 'sell' ? 'venda' : 'compra', metrica: t.m, valor: t.x, regra: Invest.metricRule(t), preco_hoje: t.now == null ? null : r4(t.now), atingido: t.hit, distancia_pct: pc(t.dist) } : ({ tipo: t.side === 'sell' ? 'venda' : 'compra', preco_hoje: r4(t.now), preco: t.px, data: t.date || null, cresce_pct_ano: t.g || 0, atingido: t.hit, distancia_pct: pc(t.dist) })),
        acrescentado: w.added || null, desde_que_acrescentado_pct: w.addedPx && px ? pc(px * Invest.splitsAfter(it.splits, w.added || '9999') / w.addedPx - 1) : null, nota: w.note || '', erro: it.error || (st ? undefined : 'sem preços') };
    }) };
  };
  H.contas_empresa = async (u, a) => {
    const sym = String(a.simbolo || '').trim().toUpperCase(), C = ctx.sec && ctx.sec(); if (!C) fail('As contas das empresas estão desligadas neste servidor (SEC=off)');
    let f; try { f = await C.company(sym); } catch (e) { fail(e.need ? 'Falta o contacto que a SEC pede: o administrador escreve-o na app, em Investimentos › Ativos › (uma empresa) › Contas' : e.message); }
    const M = ctx.market && ctx.market(); let it = {}; if (M) { try { it = (await M.watch({ items: [{ symbol: sym }] })).items[sym] || {}; } catch (_) { /* sem preço */ } }
    const st = Invest.watchStats(it.prices), n = Math.max(1, Math.min(40, Math.round(+a.periodos) || 5)), q = a.periodo === 'trimestral', pc = v => v == null ? null : Math.round(v * 1e4) / 100, d2 = v => v == null ? null : Math.round(v * 100) / 100;
    const row = r => ({ fim: r.end, ...(r.y ? { ano: r.y } : {}), ...(r.q ? { trimestre: r.q } : {}), receitas: r.rev, lucro_bruto: r.gp, resultado_operacional: r.op, lucro_liquido: r.ni, lucro_por_acao: d2(r.eps), fluxo_operacional: r.ocf, investimento: r.cx, fluxo_livre: r.fcf, dividendos: r.div, recompra_acoes: r.buy, dinheiro: r.cash, divida: r.debt, capital_proprio: r.eq, acoes: r.sh == null ? null : Math.round(r.sh), margem_bruta_pct: pc(r.mg), margem_operacional_pct: pc(r.mo), margem_liquida_pct: pc(r.mn), roe_pct: pc(r.roe) });
    const d = await load(u), own = ((d.st || {}).dcf || {})[sym], T = Fund.ttm(f, it.splits), A = Fund.assume(f, T, own), X = Fund.dcf(T, A), same = st && it.currency === f.ccy, m = same ? Fund.multiples(T, st.last) : null, IV = same ? Fund.intrinsic(f, it.splits, it.prices, null, T, own) : null;
    return { empresa: f.name, simbolo: sym, moeda: f.ccy, tipo_de_contas: f.form, periodos: (q ? f.quarters : f.annual).slice(-n).map(r => row(Fund.derive(r, it.splits))), ultimos_12_meses: T.ttm ? row(T) : null,
      multiplos: m ? { preco: st.last, data: st.date, capitalizacao: Math.round(m.cap), pe: d2(m.pe), preco_vendas: d2(m.ps), preco_fluxo_livre: d2(m.pfcf), ev_resultado_operacional: d2(m.evop), retorno_fluxo_livre_pct: pc(m.fcfy) } : null,
      avaliacao: { valor_intrinseco: IV && IV.base.iv != null ? { metodo: { mix: 'média do DCF e dos múltiplos', dcf: 'só o DCF', rel: 'só os múltiplos' }[IV.mode], ...Object.fromEntries([['pessimista', 'pes'], ['base', 'base'], ['otimista', 'oti']].map(([n, k]) => [n, { valor_por_acao: d2(IV[k].iv), diferenca_para_o_preco_pct: pc(IV[k].iv == null ? null : IV[k].iv / st.last - 1), pelo_dcf: d2(IV[k].d), pelos_multiplos: d2(IV[k].m), retorno_por_ano_ao_preco_de_hoje_pct: d2(Fund.impliedReturn(T, IV[k].a, st.last)) }])) } : null,
        dcf: X ? { valor_por_acao: d2(X.share), diferenca_para_o_preco_pct: same ? pc(X.share / st.last - 1) : null, crescimento_que_o_preco_pressupoe_pct: same ? d2(Fund.impliedGrowth(T, A, st.last)) : null, pressupostos: { crescimento_receitas_5_anos_pct: A.g, margem_fluxo_livre_hoje_pct: d2(A.m0), margem_fluxo_livre_5_anos_pct: d2(A.m == null ? A.m0 : A.m), multiplo_de_saida: A.tx, retorno_exigido_pct: A.r, crescimento_perpetuo_pct: A.gt, fluxo_livre_de_partida: A.start } } : null,
        medianas_dos_multiplos: same ? Object.fromEntries(Object.keys(Fund.MULTS).map(k => [k, d2(IV.R.M[k].median)])) : null },
      notas: (m ? '' : 'Sem múltiplos: falta o preço ou está noutra moeda. ') + (f.form !== '10-K' ? 'Empresa estrangeira: se o que se compra nos EUA for um ADR que vale mais ou menos do que uma ação, os múltiplos não batem certo. ' : '') + (f.stale ? 'A SEC não respondeu: são as últimas contas guardadas.' : '') };
  };
  H.resultados_empresa = async (u, a) => {
    const C = ctx.sec && ctx.sec(); if (!C) fail('As contas das empresas estão desligadas neste servidor (SEC=off)');
    const q = String(a.trimestre || '').trim().toUpperCase().replace('T', 'Q');
    try {
      const R = await C.results(a.simbolo), name = e => `${e.y}Q${e.q}`, saved = await ctx.calls().saved(u.id, R.ticker), head = { empresa: R.name, simbolo: R.ticker };
      if (!q) return { ...head, trimestres: [...new Set(R.events.map(name))].map(k => ({ trimestre: k, apresentados: R.events.filter(e => name(e) === k).map(e => e.date), transcricao_guardada: saved.includes(k) })) };
      const docs = []; for (const e of R.events.filter(e => name(e) === q)) for (const d of await C.documents(R.ticker, e.acc)) docs.push({ tipo: { slides: 'slides', letter: 'carta aos acionistas', release: 'comunicado', other: 'anexo' }[d.kind], descricao: d.desc || d.type, data: e.date, endereco: d.url });
      for (const x of Fund.irDocs(((await load(u)).st || {}).irDocs, R.ticker, q)) docs.push({ tipo: PDF_KIND[x.kind], descricao: x.name || 'PDF junto pelo utilizador', data: x.at, endereco: x.url || null, id: x.id });
      const o = { ...head, trimestre: q, documentos: docs };
      if (a.transcricao) { try { o.transcricao = (await ctx.calls().transcript(u.id, await ctx.avKeyOf(u), R.ticker, q)).parts.map(p => `${p.who}${p.role ? ` (${p.role})` : ''}: ${p.text}`).join('\n\n'); } catch (e) { if (!e.status) throw e; o.transcricao = null; o.nota = e.need ? 'Falta a chave da Alpha Vantage: o utilizador escreve-a na app, em Definições › Cotações.' : e.message; } }
      return o;
    } catch (e) { if (!e.status) throw e; fail(e.need ? 'Falta o contacto que a SEC pede: o administrador escreve-o na app, em Investimentos › Ativos › (uma empresa) › Resultados' : e.message); }
  };
  H.insiders_empresa = async (u, a) => {
    const C = ctx.sec && ctx.sec(); if (!C) fail('As contas das empresas estão desligadas neste servidor (SEC=off)');
    let R; try { R = await C.insiders(a.simbolo, 40e3); } catch (e) { if (!e.status) throw e; fail(e.need ? 'Falta o contacto que a SEC pede: o administrador escreve-o na app, em Investimentos › Ativos › (uma empresa) › Acionistas' : e.message); }
    const M = ctx.market && ctx.market(); let it = {}; if (M) { try { it = (await M.watch({ items: [{ symbol: R.ticker }] })).items[R.ticker] || {}; } catch (_) { /* sem desdobramentos nem preço */ } }
    const m = Math.max(1, Math.min(12, Math.round(+a.meses) || 12)), from = Insiders.since(new Date().toISOString().slice(0, 10), m), all = Insiders.adjust(R.tx, it.splits).filter(t => t.date >= from), L = a.tudo ? all : all.filter(Insiders.market), T = Insiders.totals(all), n = Math.max(1, Math.min(300, Math.round(+a.limite) || 50)), r0 = v => v == null ? null : Math.round(v), tot = x => ({ transacoes: x.n, pessoas: x.who, valor: r0(x.v) });
    return { empresa: R.name, simbolo: R.ticker, desde: from, moeda: 'USD', compras_em_bolsa: tot(T.buy), vendas_em_bolsa: tot(T.sell), vendas_sem_plano: tot(T.free), por_ler: R.left, total_na_lista: L.length,
      transacoes: L.slice(0, n).map(t => ({ data: t.date, entregue: t.filed, quem: t.who, cargo: Insiders.ROLES[t.role] || t.role, tipo: Insiders.KINDS[t.k], sentido: t.up ? 'recebeu' : 'entregou', ...(Insiders.market(t) ? { planeada: t.plan } : {}), acoes: r0(t.q), preco_medio: t.p == null ? null : Math.round(t.p * 100) / 100, valor: r0(Insiders.value(t)), acoes_com_que_ficou: r0(t.after), ...(Insiders.market(t) ? { parte_do_que_tinha_pct: Insiders.share(t) == null ? null : Math.round(Insiders.share(t) * 1e3) / 10 } : {}), declaracao: Insiders.link(R.cik, t) })),
      notas: [R.left ? `Faltam ler ${R.left} declarações: os totais estão incompletos.` : '', R.bad ? `${R.bad} declarações não se conseguiram ler.` : '', R.stale ? 'A SEC não respondeu: são as últimas declarações guardadas.' : '', !R.read && !R.left ? 'Sem declarações no último ano.' : ''].filter(Boolean).join(' ') };
  };
  // o que aconteceu a uma posição no trimestre
  const MOVE = { new: 'posição nova', up: 'reforçou', down: 'reduziu', same: 'igual', out: 'vendeu tudo' }, OPT = { C: 'opções de compra', P: 'opções de venda', D: 'dívida' };
  const needSec = e => { if (!e.status) throw e; fail(e.need ? 'Falta o contacto que a SEC pede: o administrador escreve-o na app, em Investimentos › Ativos › (uma empresa) › Acionistas' : e.message); };
  const pos13f = r => ({ empresa: Fundos.title(r.n), simbolo: r.sym || null, ...(r.o ? { tipo: OPT[r.o] } : {}), acoes: Math.round(r.q), valor: Math.round(r.v), peso_pct: r.w == null ? null : Math.round(r.w * 1e4) / 100, no_trimestre: r.m ? MOVE[r.m] : null, ...(r.d != null && r.m !== 'out' && r.m !== 'same' ? { mudanca_pct: Math.round(r.d * 1e3) / 10 } : {}) });
  H.carteira_investidor = async (u, a) => {
    const C = ctx.sec && ctx.sec(); if (!C) fail('As contas das empresas estão desligadas neste servidor (SEC=off)');
    const own = Fundos.followed((await load(u)).st), q = String(a.investidor || '').trim(); if (!q) return { seguidos: own, sugestoes: Fundos.KNOWN.filter(k => !own.some(x => x.cik === k[0])).map(k => ({ cik: k[0], name: k[1], quem: k[2] })) };
    let R; try {
      let cik = /^\d{1,10}$/.test(q) ? +q : 0; if (!cik) { const o = own.filter(x => Fundos.match(q, x.name)), L = o.length === 1 ? o : (await C.searchFunds(q)).list; if (!L.length) fail('Não encontrei nenhum investidor com esse nome na SEC'); if (L.length > 1) return { escolhe_um: L.map(x => ({ cik: x.cik, nome: x.name, ...(x.by ? { quem: x.by } : {}) })) }; cik = L[0].cik; }
      R = await C.portfolio(cik);
    } catch (e) { if (e instanceof ToolError) throw e; needSec(e); }
    const L = a.mudancas ? R.rows.filter(r => r.m && r.m !== 'same') : R.rows.filter(r => r.q > 0), n = Math.max(1, Math.min(300, Math.round(+a.limite) || 40));
    return { investidor: R.name, cik: R.cik, carteira_a: R.period, entregue: R.filed, comparada_com: R.prev, moeda: 'USD', valor_declarado: Math.round(R.total), posicoes: R.rows.filter(r => r.q > 0).length, nas_5_maiores_pct: Math.round(Fundos.top(R.rows) * 1e3) / 10, total_na_lista: L.length, lista: L.slice(0, n).map(pos13f), documento: Fundos.link(R.cik, R.acc), notas: [R.stale ? 'A SEC não respondeu: é a última carteira guardada.' : '', R.prev ? '' : 'Sem a carteira do trimestre anterior, não se sabe o que mudou.'].filter(Boolean).join(' ') };
  };
  H.investidores_empresa = async (u, a) => {
    const C = ctx.sec && ctx.sec(); if (!C) fail('As contas das empresas estão desligadas neste servidor (SEC=off)');
    let R; try { R = await C.investors(a.simbolo, Fundos.followed((await load(u)).st).map(x => x.cik), '', 40e3); } catch (e) { needSec(e); }
    const T = await ctx.calls().holders(u.id, '', R.ticker, false), pc = v => (v == null ? null : Math.round(v * 1e3) / 10);
    return { simbolo: R.ticker, investidores_seguidos: R.funds.filter(f => f.rows && f.rows.length).map(f => ({ investidor: f.name, cik: f.cik, carteira_a: f.period, posicoes: f.rows.map(pos13f) })), mais_de_5_pct: (R.five.list || []).map(x => ({ quem: x.who, percentagem: x.pct, antes: x.was, tipo: x.kind === 'D' ? '13D: pode querer influenciar a gestão' : '13G: investimento passivo', declarado: x.date, documento: Fundos.link(R.cik, x.acc, x.doc) })),
      quem_tem_mais_acoes: T ? { trimestre: T.list.period, instituicoes: T.list.n, entraram: T.list.mix.new, reforcaram: T.list.mix.up, iguais: T.list.mix.same, reduziram: T.list.mix.down, sairam: T.list.mix.out, maiores: T.list.top.map(x => ({ quem: x.name, acoes: x.q, da_empresa_pct: pc(x.pct), no_trimestre: MOVE[x.m] || null })) } : null,
      notas: [R.left ? 'Ainda faltam ler alguns documentos: volta a pedir daqui a pouco.' : '', R.five.err || '', ...R.funds.filter(f => f.err).map(f => `${f.cik}: ${f.err}`), T ? '' : 'A lista de quem tem mais ações pede-se na app, na aba Acionistas da empresa (gasta 1 pedido da Alpha Vantage).'].filter(Boolean).join(' ') };
  };
  H.novidades_investidores = async (u, a) => {
    if (!ctx.sec || !ctx.sec()) fail('As contas das empresas estão desligadas neste servidor (SEC=off)');
    let N; try { N = await ctx.news(u); } catch (e) { needSec(e); }
    const q = String(a.simbolo || '').trim().toUpperCase(), n = Math.max(1, Math.min(300, Math.round(+a.limite) || 40)), pc = v => (v == null ? null : Math.round(v * 1e3) / 10), usd = v => (v == null ? null : Math.round(v)), L = Nov.feed(N, new Date().toISOString().slice(0, 10)).filter(e => !q || e.sym.toUpperCase() === q || e.us === q), seen = N.companies.filter(c => c.tx).length;
    return { total: L.length, lista: L.slice(0, n).map(e => ({ data: e.d, simbolo: e.sym, empresa: e.name, ...(e.t === 'buy' || e.t === 'sell' ? { tipo: e.t === 'buy' ? 'compra de insider' : 'venda de insider sem plano', quem: e.who, cargo: Insiders.ROLES[e.role] || e.role, valor_usd: usd(e.v), ...(e.t === 'buy' ? { pessoas_a_comprar_em_30_dias: e.n } : { do_que_tinha_pct: pc(e.share) }) } : e.t === 'five' ? { tipo: 'passou os 5%', quem: e.who, percentagem: e.pct, declaracao: '13' + e.kind } : { tipo: 'investidor seguido', quem: e.fund, trimestre: e.period, mudanca: MOVE[e.m], mudanca_pct: pc(e.chg) }) })),
      notas: [seen < N.companies.length ? `Só li ${seen} de ${N.companies.length} empresas: a primeira leitura demora vários minutos e continua em segundo plano.` : '', N.err || ''].filter(Boolean).join(' ') };
  };
  const PDF_KIND = { call: 'transcricao', slides: 'slides', letter: 'carta', release: 'comunicado', other: 'outro' };
  H.juntar_pdf_resultados = async (u, a) => {
    const s0 = String(a.simbolo || '').trim().toUpperCase(), q = String(a.trimestre || '').trim().toUpperCase().replace('T', 'Q'); if (!/^[A-Z0-9][A-Z0-9.-]{0,9}$/.test(s0)) fail('Símbolo inválido');
    let d = await load(u); need(d); const sym = Fund.symbol(s0, d.raw.secMap) || s0;
    const change = async fn => { d = await load(u); need(d); const st = clone(d.raw), M = st.irDocs = { ...(st.irDocs || {}) }, r = fn(Array.isArray(M[sym]) ? M[sym] : []); if (r.length) M[sym] = r; else delete M[sym]; await saveSettings(u, st); };
    if (a.remover) { if (!((d.raw.irDocs || {})[sym] || []).some(x => x.id === a.remover)) fail('Não encontrei esse documento'); await change(L => L.filter(x => x.id !== a.remover)); return { ok: true, removido: a.remover }; }
    const kind = Object.keys(PDF_KIND).find(k => PDF_KIND[k] === a.tipo); if (!kind) fail('Indica o tipo: transcricao, slides, carta, comunicado ou outro');
    if (!/^(19|20)\d\dQ[1-4]$/.test(q)) fail('Indica o trimestre, ex.: "2026Q3"');
    let r; try { r = await ctx.docs().fetchUrl(a.endereco); } catch (e) { if (!e.status) throw e; fail(e.message); }
    const x = { id: r.id, q, kind, url: r.url, name: new URL(r.url).hostname, at: new Date().toISOString().slice(0, 10) }; await change(L => [...L.filter(y => y.id !== x.id || y.q !== q), x]);   // lê outra vez: a transferência pode demorar
    return { ok: true, documento: { id: x.id, tipo: a.tipo, trimestre: q, tamanho_kb: Math.round(r.size / 1024) } };
  };
  H.gerir_watchlist = async (u, a) => {
    const act = String(a.acao || '').toLowerCase(), q = String(a.simbolo || '').trim();
    if (act === 'pesquisar') return { resultados: await watchMarket().find(q) };
    const d = await load(u); need(d);
    const st = clone(d.raw), L = st.watchlist = Array.isArray(st.watchlist) ? st.watchlist : [];
    const i = L.findIndex(w => w.sym.toUpperCase() === q.toUpperCase());
    const setOpt = (w) => { if (typeof a.nome === 'string' && a.nome.trim()) w.name = a.nome.trim().slice(0, 80); if (typeof a.nota === 'string') w.note = a.nota.slice(0, 300);
      if (a.alvo === undefined && a.alvos === undefined) return;
      const day = new Date().toISOString().slice(0, 10);
      const mk = t => t.metrica ? { side: t.tipo === 'venda' ? 'sell' : 'buy', m: t.metrica, x: t.valor } : { side: t.tipo === 'venda' ? 'sell' : 'buy', px: t.preco, date: t.data, g: t.cresce_pct_ano };
      if (Array.isArray(a.alvos) && a.alvos.some(t => !t || !['compra', 'venda'].includes(t.tipo) || !Invest.cleanTargets([mk(t)], day).length)) fail('Cada alvo precisa de tipo (compra ou venda) e de um preço acima de 0, ou de metrica e valor');
      if (Array.isArray(a.alvos) && a.alvos.some(t => t.metrica) && !Fund.hasAccounts(w.sym)) fail('Este ativo não tem contas: usa preços');
      const T = Array.isArray(a.alvos) ? a.alvos.map(mk) : [...Invest.targetsOf(w).filter(t => t.side === 'sell'), { side: 'buy', px: a.alvo }];
      w.targets = Invest.cleanTargets(T, day); delete w.target; if (!w.targets.length) delete w.targets; };
    if (act === 'adicionar') {
      if (!/^[A-Za-z0-9.\-=^&]{1,25}$/.test(q)) fail('Símbolo inválido: usa o símbolo do Yahoo (ex.: AAPL, VWCE.DE) ou pesquisa primeiro');
      if (i >= 0) fail('Já está na watchlist');
      const r = await watchMarket().watch({ items: [{ symbol: q }] }), it = r.items[q] || {};
      if (!it.prices || !it.prices.length) fail('O Yahoo não tem cotações para ' + q + (it.error ? ' (' + it.error + ')' : '') + '. Pesquisa o símbolo com acao=pesquisar.');
      const w = { sym: q, name: it.name || q, ccy: it.currency || '', added: new Date().toISOString().slice(0, 10), addedPx: it.prices.at(-1)[1] };
      setOpt(w); L.push(w); await saveSettings(u, st); return { ok: true, ativo: w };
    }
    if (i < 0) fail('Não está na watchlist: ' + q);
    if (act === 'editar') { setOpt(L[i]); await saveSettings(u, st); return { ok: true, ativo: L[i] }; }
    if (act === 'remover') { const [w] = L.splice(i, 1); await saveSettings(u, st); return { ok: true, removido: w }; }
    fail('Ação: adicionar, editar, remover ou pesquisar');
  };
  // ---------- carteira ----------
  const dgRows = (batches) => R.mergedRows(batches).filter(x => x.src === 'degiro');
  const r2 = v => v == null ? null : Math.round(v * 100) / 100, pc = v => v == null ? null : Math.round(v * 10000) / 100;
  async function pf(u, conta) {
    const d = await load(u), st = d.st, P = Invest.portfolio(st, dgRows(d.batches));
    if (conta) { const a = accRequired(st, conta); P.positions = P.positions.filter(x => x.acc === a.id); }
    return { d, st, P };
  }
  const outPos = x => ({ id: x.key, nome: x.name, isin: x.isin || null, simbolo: x.symbol || null, conta: x.accName, classe: x.cls, aberta: x.open, quantidade: x.qty, moeda: x.ccy,
    preco: x.price, data_preco: x.priceDate, custo: r2(x.cost), valor: r2(x.val), peso_pct: pc(x.weight), lp_nao_realizado: r2(x.unreal), lp_realizado: r2(x.real), lp_total: r2(x.tot), rentabilidade_pct: pc(x.pct),
    ...(x.val == null && x.open ? { aviso: 'sem preço atual' } : {}), ...(x.incomplete ? { aviso: 'histórico incompleto (vendas sem compra no ficheiro)' } : {}) });
  const findPos = (P, q) => { const n = R.norm(q); return P.positions.find(x => x.isin === q || x.key === q) || P.positions.find(x => x.symbol && x.symbol.toUpperCase() === String(q).toUpperCase()) || P.positions.find(x => R.norm(x.name).includes(n)); };
  H.portfolio = async (u, a) => {
    const { st, P } = await pf(u, a.conta), open = P.positions.filter(x => x.open).sort((x, y) => (y.val || 0) - (x.val || 0));
    const S0 = f => { let t = 0; for (const x of P.positions) { const v = f(x); if (v == null) return null; t += v; } return t; };
    const val = S0(x => x.open ? x.val : 0), cost = S0(x => x.open ? x.cost : 0), real = S0(x => x.real), unreal = S0(x => x.unreal), bought = P.positions.reduce((s, x) => s + (x.bought || 0), 0);
    const W = Array.isArray(st.watchlist) ? st.watchlist : [];
    return { moeda_base: P.base, valor: r2(val), custo: r2(cost), lp_nao_realizado: r2(unreal), lp_realizado: r2(real), lp_total: r2(real != null && unreal != null ? real + unreal : null),
      rentabilidade_pct: real != null && unreal != null && bought > 0 ? pc((real + unreal) / bought) : null, comprado_total: r2(bought), posicoes_abertas: open.length, posicoes_fechadas: P.positions.length - open.length,
      sem_preco: open.filter(x => x.val == null).map(x => x.name), posicoes: open.map(outPos),
      watchlist: { ativos: W.length, simbolos: W.map(w => w.sym), nota: W.length ? 'Usa a ferramenta watchlist para ver preços e variações.' : 'Vazia.' } };
  };
  H.posicoes = async (u, a) => {
    const { P } = await pf(u, a.conta); let L = P.positions.filter(x => x.open || a.fechadas);
    const k = { lp: x => x.tot, rentabilidade: x => x.pct, nome: null }[a.ordenar || ''];
    if (a.ordenar === 'nome') L.sort((x, y) => x.name.localeCompare(y.name)); else L.sort((x, y) => ((k ? k(y) : y.val) ?? -Infinity) - ((k ? k(x) : x.val) ?? -Infinity));
    return { moeda_base: P.base, posicoes: L.map(outPos) };
  };
  function opsOf(d, st, P, a) {
    const acc = a.conta ? accRequired(st, a.conta) : null, x = a.titulo ? findPos(P, a.titulo) : null; if (a.titulo && !x) fail('Título não encontrado: ' + a.titulo);
    const dgAcc = P.positions.find(p => p.src === 'degiro'), out = [];
    if (!acc || (dgAcc && acc.id === dgAcc.acc)) for (const t of dgRows(d.batches)) if (!x || t.isin === x.isin)
      out.push({ data: t.date, conta: dgAcc ? dgAcc.accName : 'DEGIRO', titulo: t.product, isin: t.isin, quantidade: t.qty, preco: t.price, moeda: t.priceCcy, total_eur: t.totalEur, comissao_eur: r2(-((t.fee || 0) + (t.autofx || 0))), origem: 'degiro' });
    for (const t of st.trades || []) { if (acc && t.acc !== acc.id) continue; if (x && t.asset !== x.key) continue; const as = (st.assets || []).find(y => y.id === t.asset); if (!as) continue;
      out.push({ id: t.id, data: t.date, conta: ((st.accounts || []).find(y => y.id === t.acc) || {}).name || t.acc, titulo: as.name, ativo_id: as.id, quantidade: t.qty, preco: t.price, moeda: as.ccy, comissao: +t.fee || 0, origem: 'manual', ...(t.note ? { nota: t.note } : {}) }); }
    return out.filter(o => (!a.desde || o.data >= a.desde) && (!a.ate || o.data <= a.ate)).sort((p, q) => q.data.localeCompare(p.data));
  }
  H.titulo = async (u, a) => {
    const { d, st, P } = await pf(u); const x = findPos(P, a.titulo); if (!x) fail('Título não encontrado: ' + a.titulo + '. Títulos: ' + P.positions.map(p => p.name).slice(0, 40).join(', '));
    const sells = x.src === 'degiro' ? P.fifo.realized.filter(s => s.isin === x.isin).map(s => ({ data: s.date, vendido_eur: r2(s.proceeds), custo_eur: r2(s.cost), lucro_eur: r2(s.pl) })) : (x.ev || []).map(e => ({ data: e.date, lucro: r2(e.pl) }));
    return { posicao: outPos(x), operacoes: opsOf(d, st, P, { titulo: x.key }), vendas: sells };
  };
  H.listar_operacoes = async (u, a) => { const { d, st, P } = await pf(u); const L = opsOf(d, st, P, a), n = Math.max(1, Math.min(+a.limite || 200, 2000)); return { total: L.length, operacoes: L.slice(0, n) }; };
  H.registar_operacao = async (u, a) => {
    const d = await load(u); need(d); const st = clone(d.raw); st.assets = st.assets || []; st.trades = st.trades || [];
    const acc = accRequired(st, a.conta); if ((acc.kind || 'cash') !== 'invest') fail(`«${acc.name}» não é uma conta de investimento`);
    const dgName = (st.accNames && st.accNames.degiro) || 'DEGIRO'; if ((acc.aliases || []).includes(dgName)) fail('As operações da DEGIRO vêm da importação dos ficheiros da DEGIRO; regista à mão só noutras contas.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(a.data || ''))) fail('Data inválida (AAAA-MM-DD)');
    const qty = +a.quantidade, price = +a.preco, fee = +a.comissao || 0; if (!qty || !isFinite(qty)) fail('Quantidade inválida'); if (!(price >= 0)) fail('Preço inválido');
    const q = String(a.ativo || '').trim(), n = R.norm(q);
    let as = st.assets.find(x => x.id === q) || st.assets.find(x => x.sym && x.sym.toUpperCase() === q.toUpperCase()) || st.assets.find(x => R.norm(x.name) === n);
    let novo = false;
    if (!as) { const cls = a.classe || 'security'; if (!['security', 'crypto', 'metal'].includes(cls)) fail('Classe: security, crypto ou metal');
      as = { id: rid('s_'), cls, name: q.slice(0, 80), ccy: /^[A-Z]{3}$/.test(a.moeda || '') ? a.moeda : R.baseCcy(st), ...(a.simbolo ? { sym: String(a.simbolo).slice(0, 25) } : {}) }; st.assets.push(as); novo = true; }
    if (qty < 0) { const held = st.trades.filter(t => t.acc === acc.id && t.asset === as.id && t.date <= a.data).reduce((s, t) => s + t.qty, 0); if (held + qty < -1e-9) fail(`Só tens ${held} unidades de ${as.name} nessa data`); }
    const t = { id: rid('t_'), acc: acc.id, asset: as.id, date: a.data, qty, price, fee };
    st.trades.push(t); await saveSettings(u, st);
    return { ok: true, operacao: t, ativo: as, ativo_novo: novo };
  };
  H.definir_simbolo = async (u, a) => {
    const d = await load(u); need(d); const st = clone(d.raw), isin = String(a.isin || '').trim().toUpperCase(), sym = String(a.simbolo || '').trim();
    if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) fail('ISIN inválido');
    if (!dgRows(d.batches).some(t => t.isin === isin)) fail('Esse ISIN não aparece nas transações da DEGIRO');
    if (sym && !/^[A-Za-z0-9.\-=^&]{1,25}$/.test(sym)) fail('Símbolo inválido');
    st.yahoo = st.yahoo || {}; if (sym) st.yahoo[isin] = sym; else delete st.yahoo[isin];
    await saveSettings(u, st); return { ok: true, isin, simbolo: sym || '(automático)' };
  };
  H.atualizar_cotacoes = async (u) => {
    const M = watchMarket(), d = await load(u); need(d); const st = clone(d.raw), dg = dgRows(d.batches), F = Invest.fifo(dg), first = {}, last = {};
    for (const t of dg.slice().sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))) { if (!t.isin) continue; if (!first[t.isin]) first[t.isin] = t.date; last[t.isin] = t; }
    const open = F.pos.filter(p => p.qty > 1e-6 && first[p.isin]); if (!open.length) return { ok: true, nota: 'Não há posições abertas da DEGIRO.' };
    const yo = st.yahoo || {}, items = open.map(p => ({ isin: p.isin, symbol: yo[p.isin] || '', ex: last[p.isin].refEx || '', venue: last[p.isin].exchange || '', ccy: p.ccy || '', from: first[p.isin] }));
    const r = await M.load({ items, fx: [...new Set(open.map(p => p.ccy).filter(c => c && c !== 'EUR'))] });
    st.prices = st.prices || {}; st.quotes = st.quotes || {}; const okL = [], bad = [];
    for (const p of open) { const it = r.items && r.items[p.isin]; const q = it && it.prices && it.prices.length ? Invest.lastIn(it, r.fx, p.ccy) : null;
      if (!q) { bad.push({ titulo: p.name, erro: (it && it.error) || 'sem preço' }); continue; }
      st.prices[p.isin] = +q.price.toPrecision(8); st.quotes[p.isin] = { sym: it.symbol, date: q.date, src: 'yahoo' }; okL.push({ titulo: p.name, simbolo: it.symbol, preco: st.prices[p.isin], moeda: p.ccy, data: q.date }); }
    const usd = r.fx && r.fx.USD && r.fx.USD.prices; if (usd && usd.length) st.eurusd = +(1 / usd.at(-1)[1]).toFixed(4);
    await saveSettings(u, st); return { ok: true, com_preco: okL.length, de: open.length, precos: okL, falharam: bad };
  };
  const accIdsOf = (st, conta) => conta ? [accRequired(st, conta).id] : null;
  H.desempenho = async (u, a) => {
    const d = await load(u), st = d.st, X = Invest.performance(st, dgRows(d.batches), R.movements(st, d.batches), { accs: accIdsOf(st, a.conta) });
    return { moeda_base: X.base, valor: r2(X.value), custo: r2(X.cost), comprado_total: r2(X.bought), mais_valias_realizadas: r2(X.real), mais_valias_por_realizar: r2(X.unreal),
      dividendos_liquidos: r2(X.dividends), dividendos_brutos: r2(X.divGross), impostos_retidos: r2(X.divTax), juros_margem: r2(X.interest), comissoes: r2(X.fees), total: r2(X.total),
      total_pct_do_comprado: X.bought > 0 ? pc(X.total / X.bought) : null, tir_anual_pct: pc(X.xirr), posicoes_sem_preco: X.unpriced,
      notas: 'As comissões já estão descontadas nas mais-valias. Sem preço, uma posição conta pelo custo. A TWR e a comparação com um índice estão na app (Investimentos › Carteira › Desempenho), porque precisam das cotações diárias.' };
  };
  H.alocacao = async (u, a) => {
    const d = await load(u), st = d.st, ids = accIdsOf(st, a.conta); let P = Invest.portfolio(st, dgRows(d.batches)).positions; if (ids) P = P.filter(x => ids.includes(x.acc));
    const parado = Widget.accountCash(st, R.movements(st, d.batches)), dinheiro = (st.accounts || []).filter(x => x.kind === 'invest' && (!ids || ids.includes(x.id))).reduce((s, x) => s + (parado[x.id] || 0), 0);
    // uma conta com saldo negativo (margem) não tira dinheiro às outras
    const margem = (st.accounts || []).filter(x => x.kind === 'invest' && (!ids || ids.includes(x.id))).reduce((s, x) => s - Math.min(0, parado[x.id] || 0), 0);
    const A = Invest.allocation(P, dinheiro + margem), o = L => L.map(x => ({ nome: x.k, valor: r2(x.val), peso_pct: pc(x.w) }));
    return { moeda_base: R.baseCcy(st), total: r2(A.total), dinheiro_na_conta: r2(dinheiro), por_titulo: o(A.byTitle), por_classe: o(A.byClass), por_conta: o(A.byAccount), por_moeda: o(A.byCcy) };
  };
  const FIRE_ARGS = { investido: 'inv', investe_por_mes: 'monthly', gasta_por_mes: 'spend', parar_aos: 'goal', outros_rendimentos_mes: 'other', pensao_mes: 'pension', idade_pensao: 'pensionAge', rentabilidade: 'ret', rentabilidade_depois: 'retAfter', custos: 'fee', inflacao: 'infl', taxa_levantamento: 'swr', imposto: 'tax', idade_final: 'endAge', ganho_tempo_parcial_mes: 'part' };
  const FIRE_BASE = ['inv', 'monthly', 'spend', 'ret', 'part'];
  H.calculadora_fire = async (u, a) => {
    const d = await load(u), st = d.st, hoje = new Date().toISOString().slice(0, 10), movs = R.movements(st, d.batches), P = Invest.portfolio(st, dgRows(d.batches));
    const s = { ...(st.fire || {}), v: { ...((st.fire || {}).v || {}) } }, lim = (nome, k, x) => { const [lo, hi] = Fire.LIMITS[k]; if (typeof x !== 'number' || !(x >= lo && x <= hi)) fail(`«${nome}» tem de ser um número entre ${lo} e ${hi}`); return x; };
    for (const [nome, k] of Object.entries(FIRE_ARGS)) if (a[nome] != null) { s.v[k] = lim(nome, k, a[nome]); if (!FIRE_BASE.includes(k)) s.adv = true; }
    if (a.ano_nascimento != null) s.born = lim('ano_nascimento', 'born', a.ano_nascimento); if (a.avancada != null) s.adv = !!a.avancada;
    if (a.tipo != null) { if (!Object.hasOwn(Fire.TYPES, a.tipo)) fail('tipo tem de ser ' + Object.keys(Fire.TYPES).join(', ') + '.'); s.type = a.tipo; }
    const contas = Widget.accountValues(st, movs, P).filter(x => !x.escondida), inv = contas.filter(x => x.tipo === 'invest'), ids = inv.map(x => x.id), soma = L => L.reduce((t, x) => t + (x.valor || 0), 0);
    const total = inv.length ? inv.reduce((t, x) => t + (x.valor || 0) - (x.liquidez || 0), 0) : null, D = Invest.performance(st, dgRows(d.batches), movs, { accs: ids }), avg = Fire.averages(movs, hoje);
    // com o dinheiro a contar como liquidez, o ganho dos ETF monetários também sai dos investimentos
    const ganho = D.unreal - (Invest.cashIsLiquid(st) ? D.positions.reduce((t, x) => t + (x.cls === 'cash' ? x.unreal || 0 : 0), 0) : 0);
    const p = Fire.params(s, { inv: total, basis: total == null ? null : total - ganho, ret: { rate: D.xirr, since: D.since }, liq: contas.reduce((t, x) => t + (x.liquidez || 0), 0), avg }, hoje);
    if (p.missing.length) fail('Faltam dados na conta. Indica: ' + p.missing.map(k => Object.keys(FIRE_ARGS).find(n => FIRE_ARGS[n] === k)).join(', ') + '.');
    const X = Fire.run(p); if (!X) fail('gasta_por_mes tem de ser maior do que zero.');
    const quando = k => k == null ? null : Fire.monthAt(hoje, k), idade = k => k == null || p.age == null ? null : Math.floor(p.age + k / 12);
    return { moeda_base: R.baseCcy(st), versao: p.adv ? 'avançada' : 'simples', tipo: X.p.type, dados: { idade: p.age, investido: r2(p.inv), investe_por_mes: r2(p.monthly), gasta_por_mes: r2(p.spend), ...(X.p.part > 0 ? { ganho_tempo_parcial_mes: r2(X.p.part) } : {}), rentabilidade_de: { user: 'escrita pelo utilizador', data: 'TIR anual da carteira desde ' + D.since, short: 'pressuposto (carteira com menos de um ano)', odd: 'pressuposto (TIR fora do razoável)', none: 'pressuposto (sem dados)' }[p.retFrom], medias_da_conta: avg ? { de: avg.from, ate: avg.to, meses: avg.n, rendimento_mes: r2(avg.inc), despesas_mes: r2(avg.exp) } : null },
      pressupostos: Object.fromEntries(Object.entries(FIRE_ARGS).filter(([, k]) => k in Fire.DEFAULTS).map(([n, k]) => [n, p[k]])),
      capital_preciso: r2(X.target), progresso_pct: pc(X.progress), pode_parar_em: quando(X.k), meses: X.k, idade_ao_parar: idade(X.k), imposto_por_ano: r2(X.taxYear), tipos: X.types.map(t => ({ tipo: t.type, capital_preciso: r2(t.target), quando: quando(t.k), idade: idade(t.k) })),
      ...(X.goalMonthly !== undefined ? { investir_por_mes_para_parar_na_idade: r2(X.goalMonthly) } : {}), ...(X.success != null ? { probabilidade_de_o_dinheiro_durar_pct: pc(X.success) } : {}),
      ...(X.scenarios ? { cenarios: X.scenarios.map(c => ({ nome: c.l, rentabilidade: c.ret, capital_preciso: r2(c.target), pode_parar_em: quando(c.k) })) } : {}),
      ...(X.usual !== undefined ? { aviso: `${p.ret}% por ano durante décadas é muito otimista. Com ${Fire.SIMPLE.ret}%, a data seria ${quando(X.usual)}.` } : {}),
      notas: 'tipos: fire = parar e viver só dos investimentos; lean = 70% dos gastos; fat = 150%; barista = trabalho a tempo parcial até à idade da pensão; coast = deixar de investir e só trabalhar para as despesas até à idade da pensão. Estimativa em dinheiro de hoje, com pressupostos fixos; não é aconselhamento financeiro. pode_parar_em nulo = não chega lá em 70 anos.' };
  };
  const IRS_ARGS = { rendimento_bruto: 'gross', irs_retido: 'ret', seguranca_social: 'ss', irs_jovem_ano: 'jovem', perdas_anteriores: 'losses', despesas_gerais: 'geral', saude: 'saude', educacao: 'educ', rendas: 'renda', outras_deducoes: 'outras' };
  H.calculadora_irs = async (u, a) => {
    const d = await load(u), st = d.st, hoje = new Date().toISOString().slice(0, 10), dg = dgRows(d.batches), movs = R.movements(st, d.batches);
    if (R.baseCcy(st) !== 'EUR') fail('A declaração é em euros: a moeda base tem de ser EUR.');
    const Y = Irs.years(st, dg, movs, hoje), ano = a.ano != null ? +a.ano : Irs.defaultYear(Y, hoje); if (!(Number.isInteger(ano) && ano >= Irs.FIRST && ano <= +hoje.slice(0, 4))) fail(`ano tem de estar entre ${Irs.FIRST} e ${hoje.slice(0, 4)}.`);
    const s = JSON.parse(JSON.stringify(st.irs || {})), v = { ...((s.y || {})[ano] || {}) };
    for (const [nome, k] of Object.entries(IRS_ARGS)) if (a[nome] != null) { const [lo, hi] = Irs.LIMITS[k]; if (typeof a[nome] !== 'number' || !(a[nome] >= lo && a[nome] <= hi)) fail(`«${nome}» tem de ser um número entre ${lo} e ${hi}`); v[k] = a[nome]; }
    s.y = { ...s.y, [ano]: v }; const X = Irs.run(st, dg, movs, ano, s), num = c => (Irs.COUNTRIES[c] || [null])[0];
    const AV = { rules: 'As regras deste ano ainda não estão na app: usa as de ' + X.rules.from, uncovered: 'Falta a compra; tudo conta como lucro', noprice: 'Falta o preço de alguma operação', free: 'Título recebido sem custo; confirmar o valor de aquisição', fx: 'Convertido com o câmbio atual, não com o do dia', adr: 'ADR: confirmar o país da empresa', country: 'País por confirmar', haven: 'Regime fiscal mais favorável: pode pagar 35% e as perdas podem não contar', lost: 'Imposto retido acima do limite da convenção; o excesso não se recupera em Portugal', crypto: 'Vendas de cripto ou metais fora destas contas' };
    const op = o => ({ englobar_mais_valias: o.gE, englobar_dividendos: o.dE, imposto_dos_investimentos: o.invest, ...(X.has ? { imposto_total: o.total, acerto_final: o.balance } : {}) });
    return { ano, regras_de: X.rules.from, mais_valias: { resultado: X.rawGains, que_conta: X.gains, com_menos_de_365_dias: X.shortNet }, dividendos_e_juros: { bruto: X.div, imposto_no_estrangeiro: X.foreignTax, recupera_em_portugal: X.credit }, melhor_opcao: op(X.best), ...(X.has ? { opcoes: X.options.map(op) } : { nota_englobamento: 'Indica rendimento_bruto para comparar com o englobamento.' }),
      vendas: X.sales.map(x => ({ titulo: x.name, isin: x.isin || null, anexo: x.annex, quadro: x.annex === 'G' ? '9' : '9.2 A', pais_fonte: num(x.country), codigo: x.code, venda: x.sell, realizacao: x.sellVal, compra: x.buy, aquisicao: x.buyVal, despesas: x.fees, coeficiente: x.coef, exclusao_pct: x.exc, lucro: x.gain, conta: x.net })),
      rendimentos_quadro_8A: X.income.filter(x => !x.pt).map(x => ({ codigo: x.code, pais_fonte: num(x.country), bruto: x.gross, imposto_no_estrangeiro: x.tax, recupera: x.credit, titulos: x.titles })), pais_contraparte: X.cp,
      avisos: X.warnings.map(w => AV[w.id] + (w.names ? ': ' + w.names.join(', ') : '') + '.'), notas: 'acerto_final positivo = a pagar, negativo = a receber. Para quem entrega sozinho, sem dependentes, no continente. A conta na corretora estrangeira declara-se no quadro 11 do anexo J. Estimativa, não é aconselhamento fiscal: confirmar na simulação do Portal das Finanças.' };
  };
  H.dividendos = async (u, a) => {
    const d = await load(u), st = d.st, V = Invest.dividends(R.movements(st, d.batches), { accs: accIdsOf(st, a.conta) });
    let L = V.list; if (a.ano) L = L.filter(x => x.date.startsWith(String(a.ano)));
    const n = Math.max(1, Math.min(+a.limite || 100, 2000)), o = e => ({ bruto: r2(e.gross), impostos: r2(e.tax), liquido: r2(e.net) });
    return { moeda_base: R.baseCcy(st), total: o(V), por_ano: Object.fromEntries(Object.entries(V.byYear).sort((x, y) => y[0].localeCompare(x[0])).map(([k, e]) => [k, o(e)])),
      por_titulo: V.byTitle.map(t => ({ titulo: t.name, isin: t.isin || null, pagamentos: t.n, ultimo: t.last, ...o(t) })),
      pagamentos: L.slice(0, n).map(x => ({ data: x.date, titulo: x.name, isin: x.isin || null, tipo: x.gross ? 'dividendo' : 'imposto retido', valor: r2(x.gross + x.tax) })), total_pagamentos: L.length };
  };
  H.calendario_investimentos = async (u, a) => {
    if (a.ate && !isDate(a.ate)) fail('Data inválida (AAAA-MM-DD)'); if (a.tipo && !['dividendos', 'resultados'].includes(a.tipo)) fail('Tipo: dividendos ou resultados');
    const { st, P } = await pf(u), T = Cal.titles(st, P.positions).filter(t => t.held || !a.so_carteira); if (!T.length) return { eventos: [], nota: 'Não há posições abertas com símbolo do Yahoo nem ativos na watchlist.' };
    const X = await ctx.calendar(u), hoje = new Date().toISOString().slice(0, 10), B = Cal.build(st, T, X.items, { today: hoje, eurusd: P.eurusd }), ate = a.ate || Cal.plus(hoje, 92), KIND = { ex: 'dia sem direito ao dividendo', pay: 'pagamento de dividendo', res: 'resultados' };
    return { eventos: B.ev.filter(e => e.date >= hoje && e.date <= ate && (!a.tipo || (a.tipo === 'resultados') === (e.type === 'res'))).map(e => ({ data: e.date, tipo: KIND[e.type], simbolo: e.sym, nome: e.name, na_carteira: e.held, prevista: e.est,
      ...(e.type === 'res' ? { trimestre_ate: e.end || null, lucro_por_acao_esperado: e.eps == null ? null : e.eps } : { por_acao: e.amt, moeda: e.ccy, total: r2(e.total) }) })),
      dividendos_por_mes: B.months.map(m => ({ mes: m.m, anunciado: r2(m.sure), previsto: r2(m.est) })), dividendos_12_meses: r2(B.total), moeda_base: P.base,
      notas: [X.busy ? 'A app ainda está a pedir datas: volta a perguntar daqui a um minuto.' : '', X.key ? '' : 'Sem chave da Alpha Vantage (Definições › Cotações): só há previsões.', X.warn, B.noFx.length ? 'Sem câmbio para ' + B.noFx.join(', ') + '.' : ''].filter(Boolean) };
  };
  H.exportar_dados = async (u) => { const st = await ctx.loadState(u); if (st.settings) delete st.settings.avKey; return { app: 'mealheiro', version: 1, exportedAt: new Date().toISOString(), ...st }; };

  H.classificar_movimentos = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st);
    const ids = [...new Set((a.ids || []).map(String))]; if (!ids.length) fail('Indica os ids dos movimentos');
    const movs = new Map(R.movements(st, d.batches).map(t => [t.id, t])), miss = ids.filter(id => !movs.has(id));
    if (miss.length) fail('Movimentos não encontrados: ' + miss.slice(0, 20).join(', '));
    if (a.voltar_as_regras) {
      const rules = R.compileAll(st);
      for (const id of ids) { const r = R.byRules(rules, movs.get(id)); st.overrides[id] = { category: r.category, sub: r.sub, kind: r.kind, auto: true }; keepTags(st, movs.get(id)); }
      await saveSettings(u, st); return { ok: true, movimentos: ids.length, nota: 'Voltaram a ser classificados pelas regras.' };
    }
    checkKind(a.tipo); const [cat, sub, c] = resolveCat(st, a.categoria, a.subcategoria, !!a.criar_categoria);
    for (const id of ids) { const t = movs.get(id); keepTags(st, t); st.overrides[id] = { category: cat, sub, kind: a.tipo || kindFor(c, sub, t.amount) }; }
    await saveSettings(u, st);
    return { ok: true, movimentos: ids.length, categoria: cat, subcategoria: sub, tipo: a.tipo || '(pela categoria)' };
  };
  H.listar_etiquetas = async (u) => {
    const d = await load(u), st = Tags.ensure(d.st), movs = R.movements(st, d.batches), n = {};
    for (const t of movs) for (const x of Tags.all(st, t, ownParts(t))) n[x.t.id] = (n[x.t.id] || 0) + 1;
    const sug = st.tagDefsOk ? [] : Tags.suggested(st);
    return { grupos: st.tagGroups.map(g => ({ nome: g.name, varias: !!g.multi, na_lista: !!g.inList, so_despesas: g.kinds === 'expense', etiquetas: g.tags.map(t => ({ nome: t.name, cor: t.color, movimentos: n[t.id] || 0 })) })),
      por_omissao: Object.entries(st.tagDefs).map(([k, L]) => ({ categoria: k.split(R.SEP)[0], subcategoria: k.split(R.SEP)[1], etiquetas: L.map(id => Tags.name(st, id)).filter(Boolean) })),
      ...(sug.length ? { sugestoes_por_aceitar: sug.map(x => ({ categoria: x.category, subcategoria: x.sub, etiqueta: Tags.name(st, x.tag) })), nota: 'As sugestões ainda não contam: o utilizador aceita-as em Movimentos › Regras › Por omissão, ou usa gerir_etiquetas com aceitar_sugestoes.' } : {}) };
  };
  H.etiquetar_movimentos = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st), ids = [...new Set((a.ids || []).map(String))]; if (!ids.length) fail('Indica os ids dos movimentos');
    const movs = new Map(R.movements(st, d.batches).map(t => [t.id, t])), miss = ids.filter(id => !movs.has(id)); if (miss.length) fail('Movimentos não encontrados: ' + miss.slice(0, 20).join(', '));
    const add = (a.acrescentar || []).map(q => findTag(st, q, !!a.criar)), rem = (a.tirar || []).map(q => findTag(st, q)), none = (a.sem_etiqueta || []).map(q => findGroup(st, q)), auto = (a.voltar_ao_automatico || []).map(q => findGroup(st, q));
    if (!add.length && !rem.length && !none.length && !auto.length) fail('Diz o que fazer: acrescentar, tirar, sem_etiqueta ou voltar_ao_automatico');
    for (const g of new Set(add.filter(x => !x.g.multi).map(x => x.g))) if (add.filter(x => x.g === g).length > 1) fail(`O grupo «${g.name}» só leva uma etiqueta por movimento`);
    let n = 0; const skipped = [];
    for (const id of ids) { const t = movs.get(id); let hit = false;
      if (t.how === 'pending') { st.overrides[id] = { category: t.category, sub: t.sub, kind: t.kind, auto: true }; keepTags(st, t); }
      for (const g of auto) { Tags.setHand(st, id, g.id, null); hit = true; } for (const g of none) { Tags.setHand(st, id, g.id, []); hit = true; }
      for (const g of new Set([...add, ...rem].map(x => x.g))) { if (!Tags.applies(g, t.kind)) continue;
        const cur = Tags.ofMov(st, t, g, ownParts(t)).ids, plus = add.filter(x => x.g === g).map(x => x.t.id), minus = rem.filter(x => x.g === g).map(x => x.t.id);
        if (!plus.length && !cur.some(x => minus.includes(x))) { hit = true; continue; }
        Tags.setHand(st, id, g.id, g.multi ? [...cur.filter(x => !minus.includes(x)), ...plus] : plus.length ? plus : []); hit = true; }
      if (hit) n++; else skipped.push(id); }
    await saveSettings(u, st); return { ok: true, movimentos: n, ...(skipped.length ? { ignorados: skipped, nota: 'Os ignorados não são despesas, e o grupo só se aplica a despesas.' } : {}) };
  };
  H.gerir_etiquetas = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st), ac = a.acao, nn = String(a.novo_nome || '').trim(); let extra = {};
    const place = (L, x) => { L.splice(L.indexOf(x), 1); L.splice(Math.max(0, Math.min(L.length, a.posicao)), 0, x); };
    if (a.cor !== undefined && !Tags.COLORS.includes(a.cor)) fail('Cor inválida: ' + Tags.COLORS.join(', '));
    const flags = g => { if (a.varias !== undefined) g.multi = !!a.varias; if (a.na_lista !== undefined) g.inList = !!a.na_lista; if (a.so_despesas !== undefined) g.kinds = a.so_despesas ? 'expense' : 'all'; };
    if (ac === 'criar_grupo') { const n = String(a.grupo || '').trim(); if (!n || Tags.groupByName(st, n)) fail('Nome vazio ou já existe'); flags(Tags.addGroup(st, { name: n })); }
    else if (ac === 'mudar_grupo') { const g = findGroup(st, a.grupo); if (nn) { const o = Tags.groupByName(st, nn); if (o && o !== g) fail('Já existe um grupo com esse nome'); g.name = nn; } flags(g); if (Number.isInteger(a.posicao)) place(st.tagGroups, g); }
    else if (ac === 'apagar_grupo') Tags.delGroup(st, findGroup(st, a.grupo).id);
    else if (ac === 'criar') { const g = findGroup(st, a.grupo), n = String(a.etiqueta || '').trim(); if (!n || Tags.byName(g, n)) fail('Nome vazio ou já existe'); Tags.addTag(st, g, n, a.cor); }
    else if (ac === 'mudar') { const x = findTag(st, a.etiqueta); if (nn) { const o = Tags.byName(x.g, nn); if (o && o !== x.t) fail('Já existe uma etiqueta com esse nome neste grupo (usa juntar)'); x.t.name = nn; } if (a.cor) x.t.color = a.cor; if (Number.isInteger(a.posicao)) place(x.g.tags, x.t); }
    else if (ac === 'juntar') { if (!Tags.mergeTag(st, findTag(st, a.etiqueta).t.id, findTag(st, a.em).t.id)) fail('Só se juntam duas etiquetas diferentes do mesmo grupo'); }
    else if (ac === 'apagar') { const x = findTag(st, a.etiqueta), us = Tags.usage(st, x.t.id); Tags.delTag(st, x.t.id); extra = { estava_em: { movimentos: us.movs, regras: us.rules, subcategorias: us.defs } }; }
    else if (ac === 'por_omissao') { const [c, s] = resolveCat(st, a.categoria, a.subcategoria, false), L = (a.etiquetas || []).map(q => findTag(st, q));
      for (const x of L) if (!x.g.multi && L.some(y => y !== x && y.g === x.g)) fail(`O grupo «${x.g.name}» só leva uma etiqueta`); Tags.setDef(st, c, s, L.map(x => x.t.id)); }
    else if (ac === 'aceitar_sugestoes') extra = { subcategorias: Tags.acceptSuggested(st) };
    else fail('Ação desconhecida: ' + ac);
    await saveSettings(u, st); return { ok: true, ...extra, grupos: st.tagGroups.map(g => ({ nome: g.name, etiquetas: g.tags.map(t => t.name) })) };
  };
  const isoToday = () => new Date().toISOString().slice(0, 10), PER = { mensal: 'm', trimestral: 'q', semestral: 's', anual: 'y' };
  const outSub = (x) => ({ id: x.id, nome: x.name, periodo: Subs.PERIODS[x.period][0].toLowerCase(), ...(x.sure ? {} : { periodo_por_confirmar: true }), valor: x.amount, por_mes: x.monthly, por_ano: x.yearly, ultimo_pagamento: x.last, ...(x.ended ? { terminada: x.ended === 'hand' ? 'marcada à mão' : 'parece: o pagamento esperado não apareceu' } : { proximo_pagamento: x.next }),
    pagamentos: x.n, total_gasto: x.paid, primeiro_pagamento: x.first, conta: x.account || null, ...(x.rise ? { subida_de_preco: { de: x.rise.from, para: x.rise.to, em: x.rise.date } } : {}) });
  H.subscricoes = async (u) => {
    const d = await load(u), st = Subs.ensure(Tags.ensure(d.st)), q = Subs.status(st), ign = st.subs.ignored.map(x => x.name);
    if (!q.ok) return { ligadas: q.on, funciona: false, nota: q.on ? 'Falta associar uma etiqueta: usa gerir_subscricoes com ligar e a etiqueta.' : 'As subscrições estão desligadas. Liga-as em Definições › Subscrições ou com gerir_subscricoes.' };
    const movs = R.movements(st, d.batches), L = Subs.list(st, movs, ownParts, isoToday()), T = Subs.totals(L);
    return { ligadas: true, funciona: true, etiqueta: q.tag.t.name, moeda: R.baseCcy(st), totais: { por_mes: T.month, por_ano: T.year, mensais: T.monthly, por_de_parte_por_mes: T.other }, subscricoes: L.map(outSub),
      sugestoes: Subs.suggest(st, movs, ownParts, isoToday()).map(outSub), sugestoes_ligadas: q.suggest, ignoradas: ign };
  };
  H.gerir_subscricoes = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st), ac = a.acao, s = st.subs, movs = R.movements(st, d.batches); let extra = {};
    const one = (L, id) => { const x = L.find(y => y.id === id); if (!x) fail(`Não encontrei «${id}». Ids: ${L.map(y => y.id).join(', ') || '(nenhum)'}.`); return x; };
    const sub = id => one(Subs.list(st, movs, ownParts, isoToday()), id), sug = id => one(Subs.suggest(st, movs, ownParts, isoToday()), id);
    if (ac === 'ligar') { if (a.etiqueta) st.subTag = findTag(st, a.etiqueta).t.id; if (!Tags.find(st, st.subTag)) fail('Indica a etiqueta que marca as subscrições (ex.: "Subscrição")'); s.on = true; }
    else if (ac === 'desligar') s.on = false;
    else if (ac === 'sugestoes') { if (typeof a.valor !== 'boolean') fail('Indica valor: true ou false'); s.noSug = !a.valor; }
    else if (ac === 'aceitar') { const x = sug(a.id), old = R.compileAll(st); st.rules.unshift(x.rule); const now = R.compileAll(st); let n = 0;
      for (const t of movs) { if (st.offsets[t.id]) continue; const b = Tags.fromRules(st, now, t); if (!Tags.same(Tags.fromRules(st, old, t), b)) { Tags.setRule(st, t.id, b); n++; } } extra = { regra: ruleOut(st, x.rule, 0), movimentos: n }; }
    else if (ac === 'ignorar') Subs.ignore(st, sug(a.id));
    else if (ac === 'voltar_a_sugerir') { const n = s.ignored.length; s.ignored = s.ignored.filter(x => R.norm(x.name) !== R.norm(a.nome || a.id)); if (s.ignored.length === n) fail('Não está nas ignoradas'); }
    else if (ac === 'mudar') { sub(a.id); const p = R.norm(a.periodo || ''); if (p && p !== 'automatico' && !PER[p]) fail('Período: mensal, trimestral, semestral, anual ou automatico'); Subs.setFix(st, a.id, { ...(a.nome !== undefined ? { name: String(a.nome).trim() } : {}), ...(p ? { period: PER[p] || '' } : {}) }); }
    else if (ac === 'juntar') { sub(a.id); sub(a.em); if (a.id === a.em) fail('Escolhe duas subscrições diferentes'); Subs.setFix(st, a.id, { into: a.em }); }
    else if (ac === 'separar') { const x = sub(a.id); if (!x.merged.length) fail('Esta subscrição não tem outras juntas'); for (const m of x.merged) Subs.setFix(st, m, { into: '' }); }
    else if (ac === 'terminar' || ac === 'reativar') { sub(a.id); Subs.setFix(st, a.id, { ended: ac === 'terminar' ? isoToday() : '' }); }
    else fail('Ação desconhecida: ' + ac);
    await saveSettings(u, st); return { ok: true, ...extra };
  };
  const BST = { ok: 'ok', pace: 'a_este_ritmo_passa', near: 'perto_do_limite', over: 'acima_do_limite' }, allParts = t => t.parts || [t], pc1 = v => Math.round(v * 1000) / 10;
  const outBud = x => ({ id: x.b.id, categoria: x.b.c || 'Todas as despesas', ...(x.b.s ? { subcategoria: x.b.s } : {}), limite: x.limit, gasto: x.spent, percentagem: pc1(x.pct), falta: x.left, estado: BST[x.state], ...(x.span.past ? {} : { por_dia_ate_ao_fim: x.perDay, ...(x.proj == null ? {} : { previsto_no_fim: x.proj }) }) });
  H.orcamentos = async (u, a) => {
    const d = await load(u), st = Orc.ensure(d.st), n = a.ha_periodos || 0; if (!Number.isInteger(n) || n < 0 || n > 600) fail('ha_periodos: um número inteiro, a partir de 0'); const movs = R.movements(st, d.batches), hoje = isoToday();
    const per = p => { const sp = Orc.span(p, hoje, n); return { de: sp.from, ate: sp.to, tempo_passado_pct: pc1(sp.at), orcamentos: Orc.all(st, p, movs, allParts, hoje, n).map(outBud) }; };
    return { moeda: R.baseCcy(st), aviso_pct: st.budgets.warn, mensais: per('m'), anuais: per('y') };
  };
  const TIPO_PREV = { sub: 'subscricao', fix: 'repete_se', mov: 'ja_registado' };
  H.previsao_saldo = async (u, a) => {
    const d = await load(u), st = Subs.ensure(Tags.ensure(d.st)), movs = R.movements(st, d.batches), cash = Widget.accountCash(st, movs), has = new Set(movs.map(t => t.acc));
    const accs = (st.accounts || []).filter(x => (x.kind || 'cash') === 'cash' && !x.hidden && (has.has(x.id) || +x.open)).map(x => ({ id: x.id, name: x.name, bal: cash[x.id] }));
    const P = Prev.all(st, accs, movs, ownParts, isoToday(), a.proximo_mes ? 1 : 0), ev = e => ({ data: e.date, descricao: e.pay ? 'Ordenado' : e.name, valor: e.amount, origem: TIPO_PREV[e.type], ...(e.late ? { atrasado_desde: e.was } : {}) });
    return { moeda: R.baseCcy(st), ate: P.to, saldo_agora: P.now, deve_entrar: P.in, deve_sair: P.out, gastos_habituais: -P.use, saldo_previsto: P.end,
      contas: P.accs.map(x => ({ id: x.id, nome: x.name, saldo_agora: x.now, saldo_previsto: x.end, ...(x.dead ? { nota: `sem movimentos desde ${x.lastD}: não dá para prever` } : { mais_baixo: { data: x.min.d, saldo: x.min.v }, gastos_habituais_por_mes: x.rate, gastos_habituais_ate_la: -x.use }), ...(x.stale ? { extrato_ate: x.known } : {}),
        ...(x.floor ? { minimo_escolhido: x.floor } : {}), fica_curta: x.short ? { data: x.short.d, falta: x.short.need } : null, ...(x.off ? { avisos_desligados: true } : {}), previstos: x.ev.map(ev), ...(x.skipped.length ? { nao_contam: x.skipped.map(ev) } : {}) })) };
  };
  H.avisos = async (u, a) => { const { log, cfg, error } = await ctx.alerts().status(u); return { ...(error ? { erro: error } : {}), avisos: log.slice(0, Math.min(200, Math.max(1, a.limite || 30))).map(e => ({ data: e.at, tipo: e.kind, titulo: e.title, texto: e.items ? e.items.map(i => i.title).join('\n') : e.body, visto: e.seen, enviado: e.sent, falhou: e.failed, a_espera: e.wait })), opcoes: cfg }; };
  H.configurar_avisos = async (u, a) => {
    const o = clone(a.opcoes || {}); for (const k of ['ntfy', 'discord', 'email']) if (o[k]) o[k] = typeof o[k].on === 'boolean' ? { on: o[k].on } : {}; delete o.extra;
    return { ok: true, opcoes: (await ctx.alerts().setConfig(u, o)).cfg };
  };
  H.relatorio_mensal = (u, a) => ctx.report(u, a.mes ? String(a.mes) : '');
  H.gerir_orcamentos = async (u, a) => {
    const d = await load(u); need(d); const st = Orc.ensure(ensureObjs(d.st)), ac = a.acao; let extra = {};
    if (ac === 'definir') {
      const p = { mensal: 'm', anual: 'y' }[R.norm(a.periodo || '')]; if (!p) fail('Período: mensal ou anual'); if (!(a.limite >= 0.01)) fail('Indica um limite maior do que zero'); if (a.subcategoria && !a.categoria) fail('Falta a categoria');
      const [c, s, x] = a.categoria ? resolveCat(st, a.categoria, a.subcategoria) : ['', '']; if (x && x.kind !== 'expense' && c !== R.OUT) fail(`«${c}» não é uma categoria de despesa`);
      const old = Orc.find(st, p, c, s); extra = { id: Orc.set(st, { p, c, s, v: a.limite }, old && old.id).id };
    } else if (ac === 'apagar') { if (!Orc.list(st).some(b => b.id === a.id)) fail(`Não encontrei o orçamento «${a.id}»`); Orc.remove(st, a.id); }
    else if (ac === 'aviso') { if (!(a.percentagem >= 1 && a.percentagem <= 100)) fail('Indica a percentagem, de 1 a 100'); st.budgets.warn = Math.round(a.percentagem); }
    else fail('Ação desconhecida: ' + ac);
    await saveSettings(u, st); return { ok: true, ...extra };
  };
  const GST = { ok: 'ok', slow: 'atrasado', late: 'data_passou', done: 'atingido', closed: 'concluido' };
  const goalBal = d => { const m = new Map(Widget.accountValues(d.st, R.movements(d.st, d.batches), Invest.portfolio(d.st, dgRows(d.batches))).map(x => [x.id, x.valor || 0])); return id => (m.has(id) ? m.get(id) : null); };
  const outGoal = (st, x) => ({ id: x.g.id, nome: x.g.n, valor: x.target, junto: x.saved, percentagem: pc1(x.pct), falta: x.left, desde: x.g.from, ate: x.g.to, estado: GST[x.state],
    ...(x.g.done ? { concluido_em: x.g.done.d } : { devia_ter_hoje: x.line, poupar_por_mes: x.perMonth, ...(x.when ? { chega_a_este_ritmo: x.when } : {}) }),
    ...(x.byAcc ? { contas: x.g.acc.map(id => ((st.accounts || []).find(a => a.id === id) || { name: '(conta apagada)' }).name), ...(x.g.keep ? { nao_contar: x.g.keep } : {}) } : { registos: x.g.add.map(a => ({ data: a.d, valor: a.v })) }) });
  H.objetivos = async (u) => { const d = await load(u), st = Goals.ensure(d.st); return { moeda: R.baseCcy(st), objetivos: Goals.all(st, goalBal(d), isoToday()).map(x => outGoal(st, x)) }; };
  H.gerir_objetivos = async (u, a) => {
    const d = await load(u); need(d); const st = Goals.ensure(ensureObjs(d.st)), ac = a.acao, hoje = isoToday(), bal = goalBal(d);
    if (!['criar', 'mudar', 'registar', 'concluir', 'reabrir', 'apagar'].includes(ac)) fail('Ação desconhecida: ' + ac);
    let g = ac === 'criar' ? null : Goals.find(st, a.id); if (ac !== 'criar' && !g) fail(`Não encontrei o objetivo «${a.id}»`);
    if (ac === 'criar' || ac === 'mudar') {
      const acc = a.contas ? a.contas.map(q => { const c = accRequired(st, q); if (!['cash', 'invest'].includes(c.kind || 'cash')) fail(`«${c.name}» não é uma conta de dinheiro nem de investimento`); return c.id; }) : g ? g.acc : [], keep = a.nao_contar ?? (g && g.keep) ?? 0; if (!(keep >= 0)) fail('nao_contar: um número positivo');
      // o saldo do início guarda-se ao criar; se as contas mudarem, as novas contam desde hoje
      const same = g && [...g.acc].sort().join() === [...acc].sort().join(), x = { n: a.nome ?? (g && g.n), v: a.valor ?? (g && g.v), from: same || (g && !acc.length) ? g.from : hoje, to: a.ate ?? (g && g.to), acc, keep, s0: same ? g.s0 : acc.reduce((s, id) => s + (bal(id) || 0), 0) }, bad = Goals.check(x); if (bad) fail(bad);
      g = Goals.set(st, x, g && g.id);
    } else if (ac === 'registar') {
      if (g.acc.length) fail('O progresso deste objetivo vem do saldo das contas: não se regista à mão'); if (!Number.isFinite(a.valor) || !a.valor) fail('Indica o valor'); const dia = a.data || hoje; if (!Goals.isDate(dia) || dia > hoje) fail('data: AAAA-MM-DD, até hoje'); Goals.addTo(g, dia, a.valor);
    } else if (ac === 'concluir') { if (!g.done) g.done = { d: hoje, v: Goals.info(g, bal, hoje).saved }; } else if (ac === 'reabrir') delete g.done;
    else { Goals.remove(st, g.id); g = null; }
    await saveSettings(u, st); return { ok: true, ...(g ? { objetivo: outGoal(st, Goals.info(g, bal, hoje)) } : {}) };
  };
  H.dividir_movimento = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st);
    const t = R.movements(st, d.batches).find(x => x.id === a.id); if (!t) fail('Movimento não encontrado');
    const parts = a.partes || [];
    if (!parts.length) { delete st.splits[t.id]; await saveSettings(u, st); return { ok: true, nota: 'Divisão desfeita' }; }
    if (t.kind !== 'expense' && t.kind !== 'income') fail('Só se dividem despesas e rendimentos (este movimento é ' + t.kind + ')');
    if (parts.length < 2) fail('Uma divisão precisa de pelo menos duas partes');
    const out = parts.map(p => { const [c, s] = resolveCat(st, p.categoria, p.subcategoria, false); const v = round2(Math.abs(+p.valor)); if (!(v > 0)) fail('Valores das partes têm de ser positivos'); return { category: c, sub: s, amount: v }; });
    const old = (st.splits[t.id] || []).slice();
    out.forEach((o, i) => {
      if (o.category === 'Transferências') return; // partes neutras não têm etiqueta
      const E = parts[i].etiquetas, k = old.findIndex(x => x.category === o.category && (x.sub || '') === (o.sub || '')), was = k < 0 ? null : old.splice(k, 1)[0];
      if (E === undefined) { if (was && was.tags) o.tags = was.tags; return; }
      const by = {}; for (const q of E) { const { g, t: x } = findTag(st, q); if (!Tags.applies(g, t.kind)) fail(`O grupo «${g.name}» só se aplica a despesas`); const L = by[g.id] || (by[g.id] = []); if (!g.multi && L.length) fail(`O grupo «${g.name}» só leva uma etiqueta por parte`); L.push(x.id); }
      if (Object.keys(by).length) o.tags = by; });
    const tot = round2(out.reduce((s, p) => s + p.amount, 0)), want = round2(Math.abs(t.amount));
    if (Math.abs(tot - want) > 0.011) fail(`As partes somam ${tot}, mas o movimento é de ${want}`);
    st.splits[t.id] = out; await saveSettings(u, st); return { ok: true, partes: out.length };
  };
  H.adicionar_movimentos = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st), acc = accRequired(st, a.conta), L = a.movimentos || [];
    if (!L.length) fail('Sem movimentos'); if (L.length > 5000) fail('No máximo 5000 de cada vez');
    const b = d.batches.find(x => x.id === MANUAL_BATCH) || { id: MANUAL_BATCH, filename: 'Movimentos à mão', source: 'manual', rows: [], importedAt: new Date().toISOString() };
    let order = b.rows.reduce((x, r) => Math.max(x, r.order || 0), 0); const rules = R.compileAll(st), ids = [];
    for (const m of L) {
      if (!isDate(m.data)) fail('Data inválida (usa AAAA-MM-DD): ' + m.data);
      const amount = round2(+m.valor); if (!amount) fail('Valor inválido em «' + m.descricao + '»');
      const desc = String(m.descricao || '').trim(); if (!desc) fail('Falta a descrição');
      checkKind(m.tipo);
      const id = 'mn-' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
      const row = { id, src: 'manual', accId: acc.id, account: acc.name, date: m.data, desc, amount, order: ++order };
      let ov;
      if (m.categoria) { const [c, s, cc] = resolveCat(st, m.categoria, m.subcategoria, false); ov = { category: c, sub: s, kind: m.tipo || kindFor(cc, s, amount) }; }
      else if (m.tipo) { const ck = m.tipo === 'transfer' ? ['Transferências', 'Internas'] : m.tipo === 'pass' ? ['Transferências', 'De terceiros'] : [R.OUT, R.NOCAT]; ov = { category: ck[0], sub: ck[1], kind: m.tipo }; }
      else { const r = R.byRules(rules, { ...row, account: acc.name, broker: acc.kind === 'invest' }); ov = { category: r.category, sub: r.sub, kind: r.kind, auto: true }; }
      const rt = Tags.fromRules(st, rules, { ...row, account: acc.name }); if (Object.keys(rt).length) Tags.setRule(st, id, rt);
      b.rows.push(row); st.overrides[id] = ov; ids.push({ id, categoria: ov.category, subcategoria: ov.sub, tipo: ov.kind });
    }
    await saveBatch(u, b); await saveSettings(u, st);
    return { ok: true, conta: acc.name, adicionados: ids };
  };
  H.editar_movimento = async (u, a) => {
    const d = await load(u), hit = d.batches.filter(b => (b.rows || []).some(r => r.id === a.id)); if (!hit.length) fail('Movimento não encontrado');
    if (a.data !== undefined && !isDate(a.data)) fail('Data inválida (usa AAAA-MM-DD)');
    if (a.valor !== undefined && !(+a.valor)) fail('Valor inválido');
    let row;
    for (const b of hit) { for (const r of b.rows) if (r.id === a.id) {
      if (a.data !== undefined) r.date = a.data; if (a.descricao !== undefined) r.desc = String(a.descricao);
      if (a.valor !== undefined) { r.amount = round2(+a.valor); r.balance = null; }
      if (a.contraparte !== undefined) r.counterparty = String(a.contraparte); if (a.nota !== undefined) r.memo = String(a.nota); row = r; }
      await saveBatch(u, b); }
    if (a.nota_pessoal !== undefined) { need(d); Notas.setText(d.st, a.id, a.nota_pessoal); await saveSettings(u, d.st); }
    return { ok: true, movimento: row, ...(a.nota_pessoal !== undefined ? { nota_pessoal: Notas.of(d.st, a.id).text } : {}), ...(a.valor !== undefined && d.st.splits && d.st.splits[a.id] ? { aviso: 'Este movimento tem uma divisão: confirma que as partes ainda somam o valor novo (dividir_movimento).' } : {}) };
  };
  H.gerir_anexos = async (u, a) => {
    const d = await load(u); need(d); if (!d.batches.some(b => (b.rows || []).some(r => r.id === a.id))) fail('Movimento não encontrado');
    const list = () => Notas.of(d.st, a.id).files.map(f => ({ id: f.id, nome: f.name, tipo: f.type, bytes: f.size }));
    if (a.remover) {
      if (!Notas.of(d.st, a.id).files.some(f => f.id === a.remover)) fail('Esse anexo não está neste movimento');
      Notas.remove(d.st, a.id, a.remover); await saveSettings(u, d.st); await ctx.anexos().del(u.id, a.remover); return { ok: true, anexos: list() };
    }
    const name = String(a.nome || '').trim().slice(0, 200); if (!name || !a.base64) fail('Indica o nome e o conteúdo (base64) do ficheiro, ou o id do anexo a remover');
    if (Notas.of(d.st, a.id).files.length >= Notas.MAX_FILES) fail(`Cada movimento leva até ${Notas.MAX_FILES} anexos`);
    const f = await ctx.anexos().put(u.id, Buffer.from(String(a.base64), 'base64'));
    Notas.add(d.st, a.id, { ...f, name, at: new Date().toISOString().slice(0, 10) }); await saveSettings(u, d.st); return { ok: true, anexos: list() };
  };
  H.apagar_movimentos = async (u, a) => {
    const d = await load(u), ids = new Set((a.ids || []).map(String)); if (!ids.size) fail('Indica os ids');
    let n = 0; const found = new Set();
    for (const b of d.batches) {
      const before = (b.rows || []).length; b.rows = (b.rows || []).filter(r => { if (ids.has(r.id)) { found.add(r.id); return false; } return true; });
      if (b.rows.length === before) continue; n += before - b.rows.length;
      if (b.rows.length) await saveBatch(u, b); else await delBatch(u, b.id);
    }
    if (d.raw) {
      const st = ensureObjs(d.st), files = [];
      for (const id of found) { files.push(...Notas.forget(st, id)); delete st.overrides[id]; delete st.splits[id]; delete st.offsets[id]; Tags.forget(st, id); }
      for (const [k, v] of Object.entries(st.offsets)) if (found.has(v) || (v && found.has(v.a))) delete st.offsets[k];
      await saveSettings(u, st); for (const f of files) await ctx.anexos().del(u.id, f);
    }
    return { ok: true, apagados: n, nao_encontrados: [...ids].filter(id => !found.has(id)) };
  };
  H.importar_extrato = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st);
    if (!a.texto && !a.base64) fail('Envia o conteúdo em «texto» (CSV) ou «base64»');
    const buf = a.base64 ? Buffer.from(String(a.base64), 'base64') : Buffer.from(String(a.texto), 'utf8');
    let p; try { p = parseFile(st, a.nome_ficheiro, buf, a.formato); } catch (e) { if (e instanceof ToolError) throw e; fail('Não consegui ler o ficheiro: ' + e.message); }
    if (!p.rows || !p.rows.length) fail('Nenhum movimento encontrado no ficheiro');
    // a mesma ordem da DEGIRO pode vir de outro tipo de ficheiro (CSV, Excel ou PDF): compara também pela chave
    const all = R.mergedRows(d.batches), have = new Set(all.map(r => r.id)), dgKeys = p.src === 'degiro' ? new Set(all.filter(r => r.src === 'degiro').map(P.degiroKey)) : null;
    const fresh = p.rows.filter(r => !have.has(r.id) && !(dgKeys && dgKeys.has(P.degiroKey(r))));
    const res = { ficheiro: a.nome_ficheiro, origem: p.src, conta: p.account, lidos: p.rows.length, novos: fresh.length, ja_existiam: p.rows.length - fresh.length };
    if (!fresh.length) return { ...res, nota: 'Nada de novo: este extrato já estava importado.' };
    const dates = fresh.map(r => r.date).sort();
    const bt = { id: 'b_' + p.src + '_' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), source: p.src, account: p.account, filename: String(a.nome_ficheiro).slice(0, 200), month: null, importedAt: new Date().toISOString(), from: dates[0], to: dates.at(-1), count: fresh.length, rows: fresh };
    if (a.simular) return { ...res, simulacao: true, exemplos: fresh.slice(0, 10) };
    await saveBatch(u, bt);
    const ch = applyRules(st, R.movements(st, [...d.batches, bt]).filter(t => t.batch === bt.id), 'pendentes');
    commit(st, ch);
    if (ch.length) await saveSettings(u, st);
    const cnt = {}; for (const c of ch) { if (!c.after) continue; const k = c.after.category + (c.after.sub ? ' › ' + c.after.sub : ''); cnt[k] = (cnt[k] || 0) + 1; }
    return { ...res, importacao: bt.id, classificados: cnt, ...(p.src === 'degiro' ? { nota: 'Ordens da DEGIRO: aparecem em Património › investimentos.' } : p.src === 'dgacc' ? { nota: 'Extrato de conta da DEGIRO: dinheiro, dividendos, impostos e comissões entram como movimentos da conta da DEGIRO.' } : {}) };
  };
  H.apagar_importacao = async (u, a) => {
    const d = await load(u), b = d.batches.find(x => x.id === a.id); if (!b) fail('Importação não encontrada');
    await delBatch(u, b.id); return { ok: true, apagada: b.id, linhas: (b.rows || []).length };
  };
  H.gerir_categoria = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st), ac = a.acao, name = String(a.categoria || '').trim(), nn = String(a.novo_nome || '').trim();
    const taken = n => st.cats.some(c => R.norm(c.name) === R.norm(n));
    const cat = () => { const c = findCatCI(st, name); if (!c) fail(`A categoria «${name}» não existe`); return c; };
    if (ac === 'criar') {
      if (!name || taken(name)) fail('Nome vazio ou já existe'); const k = a.tipo || 'expense'; if (!['expense', 'income', 'other'].includes(k)) fail('Tipo de categoria: expense, income ou other');
      st.catDel = st.catDel.filter(x => x !== name); st.cats.push({ name, kind: k, subs: a.subcategoria ? [String(a.subcategoria).trim()] : [] });
    } else if (ac === 'renomear') {
      const c = cat(); if (!nn || (taken(nn) && R.norm(nn) !== R.norm(c.name))) fail('Novo nome vazio ou já existe');
      const old = c.name; R.eachRef(st, r => { if (r.category === old) r.category = nn; }); for (const o of R.origCats(st, old)) st.catAlias[o] = nn; Tags.renameCat(st, old, nn); Orc.renameCat(st, old, nn); c.name = nn;
    } else if (ac === 'mudar_tipo') {
      const c = cat(); if (!['expense', 'income', 'other'].includes(a.tipo)) fail('Tipo de categoria: expense, income ou other'); if (c.sys) fail('Esta categoria é do sistema'); c.kind = a.tipo;
    } else if (ac === 'apagar') {
      const c = cat(); if (c.sys || c.name === R.OUT) fail('Esta categoria é do sistema e não se apaga');
      R.eachRef(st, r => { if (r.category === c.name) { r.category = R.OUT; r.sub = R.NOCAT; } }); for (const o of R.origCats(st, c.name)) if (!st.catDel.includes(o)) st.catDel.push(o); Tags.renameCat(st, c.name, null); Orc.renameCat(st, c.name, null); st.cats.splice(st.cats.indexOf(c), 1);
    } else if (ac === 'criar_sub') {
      const c = cat(), s = String(a.subcategoria || '').trim(); if (!s || c.subs.includes(s)) fail('Subcategoria vazia ou já existe'); c.subs.push(s);
    } else if (ac === 'renomear_sub' || ac === 'apagar_sub') {
      const c = cat(), k = c.subs.findIndex(x => R.norm(x) === R.norm(a.subcategoria || '')); if (k < 0) fail(`A subcategoria «${a.subcategoria}» não existe em «${c.name}»`);
      const old = c.subs[k], to = ac === 'apagar_sub' ? '' : nn; if (ac === 'renomear_sub' && (!nn || c.subs.includes(nn))) fail('Novo nome vazio ou já existe');
      R.eachRef(st, r => { if (r.category === c.name && r.sub === old) r.sub = to; });
      for (const oc of R.origCats(st, c.name)) { let hit = false; for (const key of Object.keys(st.subAlias)) if (key.startsWith(oc + R.SEP) && st.subAlias[key] === old) { st.subAlias[key] = to; hit = true; } if (!hit) st.subAlias[oc + R.SEP + old] = to; }
      Tags.renameSub(st, c.name, old, to); Orc.renameSub(st, c.name, old, to); if (to) c.subs[k] = to; else c.subs.splice(k, 1);
    } else if (ac === 'mover' || ac === 'mover_sub') {
      const c = cat(); if (!Number.isInteger(a.posicao)) fail('Indica a posicao');
      const put = (L, x) => { L.splice(L.indexOf(x), 1); L.splice(Math.max(0, Math.min(L.length, a.posicao)), 0, x); };
      if (ac === 'mover_sub') { const s = c.subs.find(x => R.norm(x) === R.norm(a.subcategoria || '')); if (!s) fail(`A subcategoria «${a.subcategoria}» não existe em «${c.name}»`); put(c.subs, s); }
      else { const same = st.cats.filter(x => x.kind === c.kind); put(same, c); let i = 0; st.cats = st.cats.map(x => x.kind === c.kind ? same[i++] : x); }
    } else fail('Ação desconhecida: ' + ac);
    await saveSettings(u, st); return { ok: true, categorias: st.cats.map(c => ({ nome: c.name, tipo: c.kind, subcategorias: c.subs })) };
  };
  async function afterRules(u, d, st, apply) {
    if (apply === false) { await saveSettings(u, st); return null; }
    const ch = applyRules(st, R.movements(st, d.batches), 'automaticos'); commit(st, ch);
    await saveSettings(u, st); return { reclassificados: ch.length, exemplos: ch.slice(0, 15).map(c => changeOut(st, c)) };
  }
  function prepRule(st, r) {
    const err = R.ruleError(r); if (err) fail(err); if (!r.category) { r.category = ''; r.sub = ''; return r; }
    const [c, s] = resolveCat(st, r.category, r.sub, true, r.kind === 'income' ? 'income' : 'expense'); r.category = c; r.sub = s; return r;
  }
  H.criar_regra = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st), r = prepRule(st, ruleFromArgs(st, a.regra || {}));
    const pos = a.posicao === 'inicio' ? 0 : a.posicao == null || a.posicao === '' || a.posicao === 'fim' ? st.rules.length : Math.max(0, Math.min(st.rules.length, parseInt(a.posicao, 10) || 0));
    st.rules.splice(pos, 0, r); const ap = await afterRules(u, d, st, a.aplicar);
    return { ok: true, indice: pos, regra: ruleOut(st, r, pos), ...(ap || {}) };
  };
  H.editar_regra = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st), i = a.indice;
    if (!Number.isInteger(i) || !st.rules[i]) fail('Regra não encontrada (índice de listar_regras)');
    const r = prepRule(st, ruleFromArgs(st, a.regra || {}, st.rules[i])); st.rules.splice(i, 1);
    const pos = Number.isInteger(a.nova_posicao) ? Math.max(0, Math.min(st.rules.length, a.nova_posicao)) : i; st.rules.splice(pos, 0, r);
    const ap = await afterRules(u, d, st, a.aplicar); return { ok: true, indice: pos, regra: ruleOut(st, r, pos), ...(ap || {}) };
  };
  H.apagar_regra = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st); if (!Number.isInteger(a.indice) || !st.rules[a.indice]) fail('Regra não encontrada');
    const [r] = st.rules.splice(a.indice, 1), ap = await afterRules(u, d, st, a.aplicar === true); return { ok: true, apagada: ruleOut(st, r, a.indice), ...(ap || {}) };
  };
  H.aplicar_regras = async (u, a) => {
    const d = await load(u); need(d); const st = ensureObjs(d.st), scope = a.ambito === 'pendentes' ? 'pendentes' : 'automaticos';
    const ch = applyRules(st, R.movements(st, d.batches), scope);
    if (!a.simular && ch.length) { commit(st, ch); await saveSettings(u, st); }
    return { ok: true, simulacao: !!a.simular, alterados: ch.length, exemplos: ch.slice(0, 30).map(c => changeOut(st, c)) };
  };
  H.alterar_definicoes = async (u, a) => {
    const d = await load(u), st = clone(d.raw || {}), keys = splitPath(a.caminho), op = a.operacao;
    if (!keys.length) fail('Indica o caminho (ex.: "accounts.0.name")');
    if (keys[0] === 'avKey') fail('A chave da Alpha Vantage muda-se na app');
    const parentKeys = keys.slice(0, -1), last = keys.at(-1);
    let parent = st; for (const k of parentKeys) { const key = Array.isArray(parent) ? +k : k; if (parent[key] == null) { if (op === 'remover') fail('Caminho inexistente'); parent[key] = {}; } parent = parent[key]; if (typeof parent !== 'object') fail('Caminho passa por um valor que não é objeto nem lista'); }
    const key = Array.isArray(parent) ? +last : last;
    if (Array.isArray(parent) && !(Number.isInteger(key) && key >= 0)) fail('Índice de lista inválido: ' + last);
    if (op === 'definir') { if (a.valor === undefined) fail('Falta o valor'); parent[key] = a.valor; }
    else if (op === 'juntar') { if (!a.valor || typeof a.valor !== 'object' || Array.isArray(a.valor)) fail('Para juntar, o valor tem de ser um objeto'); const cur = parent[key]; if (cur != null && (typeof cur !== 'object' || Array.isArray(cur))) fail('O que está no caminho não é um objeto'); parent[key] = { ...(cur || {}), ...a.valor }; }
    else if (op === 'acrescentar') { if (a.valor === undefined) fail('Falta o valor'); if (parent[key] == null) parent[key] = []; if (!Array.isArray(parent[key])) fail('O que está no caminho não é uma lista'); parent[key].push(...(Array.isArray(a.valor) ? a.valor : [a.valor])); }
    else if (op === 'remover') { if (!(key in parent)) fail('Nada nesse caminho'); if (Array.isArray(parent)) parent.splice(key, 1); else delete parent[key]; }
    else fail('Operação: definir, juntar, acrescentar ou remover');
    if (!st || typeof st !== 'object' || Array.isArray(st)) fail('As definições têm de ser um objeto');
    await saveSettings(u, st); return { ok: true, caminho: keys.join('.'), valor: getAt(cleanSettings(st), keys) };
  };
  H.restaurar_copia = async (u, a) => {
    if (a.confirmar !== true) fail('Restaurar apaga todos os dados atuais. Confirma com confirmar=true (e exporta antes).');
    const r = await ctx.restore(u, a.copia); ctx.touched(u.id); return { ok: true, importacoes: r.batches };
  };

  // ---------- JSON-RPC ----------
  const toolList = TOOLS.map(t => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema,
    annotations: { title: t.title, readOnlyHint: !!t.ro, destructiveHint: !t.ro && !!t.destructive, idempotentHint: !!t.ro, openWorldHint: false } }));
  const rpcErr = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

  async function callTool(u, name, args) {
    const h = H[name]; if (!h || !TOOLS.some(t => t.name === name)) return null;
    try {
      const out = await h(u, args && typeof args === 'object' ? args : {});
      return { content: [{ type: 'text', text: JSON.stringify(out, null, 1) }] };
    } catch (e) {
      if (!(e instanceof ToolError) && !(e.status && e.status < 500)) console.error('mcp', name, e);
      return { isError: true, content: [{ type: 'text', text: e instanceof ToolError || (e.status && e.status < 500) ? e.message : 'Erro interno: ' + e.message }] };
    }
  }

  async function handleMessage(u, msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return msg && msg.id !== undefined ? rpcErr(msg.id, -32600, 'Pedido inválido') : (msg && (msg.result !== undefined || msg.error !== undefined) ? null : rpcErr(null, -32600, 'Pedido inválido'));
    }
    const isNote = msg.id === undefined || msg.id === null, p = msg.params || {};
    if (isNote) return null; // notificações (ex.: notifications/initialized) não têm resposta
    const ok = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
    switch (msg.method) {
      case 'initialize': {
        const want = p.protocolVersion, v = PROTOCOLS.includes(want) ? want : PROTOCOLS[0];
        return ok({ protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'mealheiro', title: 'Mealheiro', version: ctx.version },
          instructions: 'Mealheiro: finanças pessoais do utilizador ' + u.username + '. Começa por «resumo». Valores em euros (ou na moeda base), negativos = saídas. ' +
            'Antes de apagar ou alterar muitos dados, confirma com o utilizador; para mudanças grandes, faz antes exportar_dados. Se o utilizador tiver a app aberta no browser, ela atualiza-se sozinha.' });
      }
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: toolList });
      case 'tools/call': { const r = await callTool(u, p.name, p.arguments); return r ? ok(r) : rpcErr(msg.id, -32602, 'Ferramenta desconhecida: ' + p.name); }
      case 'resources/list': return ok({ resources: [] });
      case 'resources/templates/list': return ok({ resourceTemplates: [] });
      case 'prompts/list': return ok({ prompts: [] });
      default: return rpcErr(msg.id, -32601, 'Método desconhecido: ' + msg.method);
    }
  }
  // corpo: uma mensagem ou uma lista (versões antigas do protocolo). Devolve null quando não há resposta (202).
  async function handleBody(u, body) {
    if (Array.isArray(body)) { const out = []; for (const m of body) { const r = await handleMessage(u, m); if (r) out.push(r); } return out.length ? out : null; }
    return handleMessage(u, body);
  }
  return { handleBody, tools: TOOLS, PROTOCOLS };
}

module.exports = { create, TOOLS };
