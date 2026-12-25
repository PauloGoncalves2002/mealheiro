# Histórico de versões

O Mealheiro segue [versões semânticas](https://semver.org/lang/pt-BR/). Enquanto estiver antes da 1.0
usa `0.MENOR.CORREÇÃO`: o número do meio sobe com novidades (que podem mudar coisas), o último só com
correções. A versão em uso aparece pequena no canto inferior direito da app.

Cada PR que muda a app sobe a versão com `npm run versao` (correções) ou `npm run versao -- minor` (novidades). Quando o PR
chega a `main`, a etiqueta `vX.Y.Z`, a release e a imagem Docker com essa versão saem sozinhas (ver
[`AGENTS.md`](AGENTS.md#versões)).

## Por lançar

## 0.73.0 — 2026-12-25

- **Novidades nas tuas empresas.** Investimentos › Ferramentas › Insiders e fundos abre agora numa lista com o que aconteceu nos últimos 6 meses nas empresas
  cotadas nos EUA que tens ou segues: compras de insiders, vendas sem plano a partir de 1 M US$, quem passou os 5% e o que mudaram os investidores que segues.
  Clicar abre a empresa ou o investidor. Os investidores passaram para a segunda parte da página.
- **Avisos novos**, em Definições › Avisos: compra de um insider, vários insiders a comprar, venda grande de um insider (desligado de origem), alguém passou os 5%
  de uma empresa e carteira nova de um investidor que segues. A primeira leitura só serve de ponto de partida e não avisa.
- **Colunas novas em Ativos** (grupo «Acionistas»): compras de insiders e vendas sem plano em 12 meses, e quantos dos investidores que segues têm a empresa.
- A primeira leitura demora: são muitas declarações por empresa. Corre em segundo plano no servidor, uma empresa de cada vez, e depois só se pede o que é novo.
- **MCP:** ferramenta nova `novidades_investidores`.

## 0.72.1 — 2026-12-25

- **Sino no topo da app**, em todas as páginas, com o número de avisos por ver. Ao tocar, vês os últimos e podes lembrar amanhã, calar ou marcar como vistos.

## 0.72.0 — 2026-12-25

- **Grandes investidores.** Em Investimentos › Ferramentas › **Insiders e fundos** escolhes investidores para seguir (há sugestões, como a Berkshire Hathaway ou a
  Pershing Square, e podes procurar qualquer gestora que entregue a carteira à SEC). A página de cada um mostra o que comprou, reforçou, reduziu e vendeu no
  último trimestre, as maiores posições e as empresas em comum contigo.
- A aba **Acionistas** de cada empresa tem agora duas partes: Insiders e **Grandes investidores**. Nesta vês quais dos investidores que segues têm a empresa, quem
  declarou ter mais de 5% e, com a tua chave da Alpha Vantage, quem tem mais ações. Essa última lista gasta um pedido por empresa e por trimestre, e só quando a pedes.
- As carteiras são uma fotografia do fim do trimestre, conhecida até 45 dias depois. Ficam guardadas no servidor.
- **MCP:** ferramentas novas `carteira_investidor` e `investidores_empresa`.

## 0.71.0 — 2026-12-25

- **Avisos à medida:** escolhes o que vigiar (o saldo de uma conta, o património, os gastos do mês, um movimento com um texto ou uma conta parada) e a partir
  de que valor. Ficam no topo de Definições › Avisos.
- **Avisos no browser**, mesmo com a página fechada, em cada computador ou telemóvel onde os ligares em Canais. O texto vai cifrado. Precisa de HTTPS.

## 0.70.0 — 2026-12-25

- **Mais tipos de aviso**, cada um com as suas opções em Definições › Avisos: conta que pode ficar curta, subscrição a cobrar ou que subiu de preço, objetivo
  de poupança atingido ou atrasado, marco do património, banco que deixou de sincronizar e novo dispositivo ligado à tua conta.
- **Desligados de origem**, para ligares se quiseres: movimento grande, ordenado recebido, variação forte de um ativo num dia, dividendo a chegar, resultados de
  uma empresa e margem acima de um valor.
- **Não avisar mais disto:** em cada aviso novo do histórico, para calar só esse orçamento, ativo, subscrição ou objetivo. Voltas atrás no fim da aba Avisos.

## 0.69.0 — 2026-12-25

- **Avisos por email.** Novo canal em Definições › Avisos › Canais. Usa o servidor de email que o administrador já configura para o relatório mensal.
- **Vários destinos.** Além dos canais principais, podes juntar outros com nome (ntfy, Discord ou email), por exemplo um canal do Discord só para os
  investimentos, e escolher em cada tipo de aviso para onde vai.
- **Resumo dos avisos**, em Horas: os avisos discretos chegam juntos numa só mensagem, todos os dias ou uma vez por semana, à hora que escolheres. Podes
  juntar também os outros. Vem desligado e não é enviado quando não há nada.
- **Lembrar amanhã:** em cada aviso novo do histórico, para voltar a chegar no dia seguinte às 9h.

## 0.68.0 — 2026-12-25

- **Central de avisos.** Definições › Avisos tem agora quatro abas: Avisos, Canais, Horas e Histórico. Para cada tipo escolhes se o queres, por onde chega
  (app de telemóvel, ntfy, Discord) e a urgência. «Experimentar» manda um exemplo.
- **Orçamentos fora da app.** Recebes um aviso quando estás perto do limite, quando gastas depressa demais e quando passas o limite: uma vez cada por mês ou por
  ano. Cada orçamento pode ser calado na sua própria janela. As ligações aos bancos a acabar e os movimentos por categorizar também podem ir para o ntfy e o Discord.
- **Horas de silêncio e pausa.** De origem, os avisos normais esperam das 23h às 8h, com horário diferente ao fim de semana se quiseres. Podes pôr tudo em pausa
  por uma hora, até amanhã ou por uma semana. Os preços-alvo ficam como urgentes, que chegam sempre, como até aqui.
- **Esconder os valores:** no ntfy e no Discord, os avisos dos orçamentos vão sem euros. Podes mudar isso em cada canal.
- **Segurança:** a chave do ntfy e o webhook do Discord deixam de voltar para o browser depois de guardados. Se o webhook for apagado no Discord, a app
  desliga esse canal e avisa pelos outros.
- **MCP:** `avisos` mostra o histórico e as opções, e `configurar_avisos` muda-as.
- Para os avisos novos no telemóvel é preciso a app 0.4.0. As definições que já tinhas ficam como estavam.

## 0.67.0 — 2026-12-25

- **Relatório mensal.** Todos os meses, no dia e hora que escolheres, o servidor envia-te o resumo do mês que acabou por email, Discord ou os dois: rendimento,
  despesas e poupança (comparados com os meses antes), despesas por categoria, maiores despesas, orçamentos e a evolução do património. Escolhes as secções,
  vês como fica e podes enviar logo, em Definições › Relatório mensal. Vem desligado. Se o envio falhar, o servidor volta a tentar durante três dias.
- **Servidor de email** (Definições › Administração): por onde saem os emails da app. Serve o Gmail, com uma palavra-passe de aplicação, ou qualquer SMTP.
  A palavra-passe fica no servidor da app e não volta a aparecer na página.
- **MCP:** ferramenta nova `relatorio_mensal`.
- Os títulos dos grupos no menu das Definições voltam a caber numa linha.

## 0.66.0 — 2026-12-25

- **Previsão do saldo**, numa aba nova do Resumo. Mostra quanto deves ter em cada conta no fim deste mês ou do próximo, com o que ainda falta entrar e sair:
  subscrições, ordenado, tudo o que se repete todos os meses e os teus gastos habituais. Um gráfico mostra o saldo dia a dia.
- **Aviso de conta curta:** se uma conta for ficar sem dinheiro, a app diz em que dia e quanto falta, na aba e na Visão geral. Em cada conta podes escolher outro
  mínimo ou desligar o aviso.
- Tocar num pagamento previsto mostra os antigos em que a previsão se baseia, e podes tirá-lo das contas.
- **MCP:** ferramenta nova `previsao_saldo`.

## 0.65.0 — 2026-12-25

- **Calendário de investimentos**, numa secção nova da Carteira: os próximos dividendos (o dia do pagamento e o dia a partir do qual já não há direito) e as
  próximas apresentações de resultados do que tens e do que segues. Mostra também quanto deves receber em cada um dos próximos 12 meses, antes de impostos.
- As datas anunciadas vêm da Alpha Vantage, com a tua chave grátis. O resto são previsões, marcadas como tal, a partir do que cada empresa fez no último ano.
  Tudo o que vem da Alpha Vantage fica guardado no servidor, e a app gasta no máximo 9 dos 25 pedidos diários.
- **MCP:** ferramenta nova `calendario_investimentos`.

## 0.64.0 — 2026-12-25

- **Objetivos de poupança**, numa aba nova do Resumo. Dás um nome, um valor e uma data, e uma barra enche com o que juntas. O traço marca quanto devias ter hoje para
  chegares a tempo, e a app diz quanto falta por mês e quando lá chegas a este ritmo.
- **De onde vem o progresso:** do saldo de uma ou mais contas (podes deixar uma parte de fora) ou dos valores que registas à mão.
- **Avisos:** a app avisa na aba e na Visão geral quando ficas para trás, quando a data passa e quando chegas ao valor. Um objetivo atingido pode ser marcado como concluído.
- **MCP:** ferramentas novas `objetivos` e `gerir_objetivos`.
- No telemóvel, a aba aberta fica sempre à vista, mesmo quando as abas não cabem todas no ecrã.

## 0.63.0 — 2026-12-25

- **Abates sugeridos.** Quando recebes dinheiro que parece pagar uma despesa (um amigo que te devolve a parte dele, uma loja que devolve uma compra), a app
  mostra o par em Movimentos › Por rever, com um aviso na Visão geral. Carregas em «Abater» para confirmar, escolhes outra despesa ou ignoras. Nada é abatido sozinho.
- A sugestão olha para o valor (igual, metade ou uma parte igual), para as datas, para a loja e para as tuas notas. Só aparece quando o par é bastante certo, e só
  para o dinheiro recebido no último ano. Também aparece no detalhe do movimento, e a despesa sugerida vem primeiro na lista de «Abater numa despesa».

## 0.62.0 — 2026-12-25

- **Regras sugeridas.** Quando mudas a categoria de um movimento à mão e há outros parecidos, a app propõe fazer o mesmo a esses. Mostra o texto que
  vai procurar e os movimentos que mudam, e só cria a regra se aceitares. Também funciona ao mudar vários de uma vez.
- Podes aplicar a regra aos antigos ou só aos próximos, e mudá-la antes de a guardar. O que classificaste à mão nunca muda.
- Para não voltar a ver uma sugestão, escolhe «Não sugerir para este». Em Definições › Regras sugeridas vês as ignoradas e podes desligar tudo.

## 0.61.0 — 2026-12-25

- **Insiders.** Cada empresa cotada nos EUA tem uma aba nova, **Acionistas**, com as compras e vendas de ações por administradores, diretores e donos
  de mais de 10%, no último ano: quanto compraram e venderam em bolsa, quanto venderam sem plano marcado com antecedência, um gráfico com cada transação e a
  lista. Clicar numa transação mostra o preço, com quantas ações a pessoa ficou e a declaração na SEC. «Tudo» junta ações atribuídas, opções, impostos e ofertas.
- A primeira leitura de uma empresa pode demorar cerca de um minuto, ou mais, e vai mostrando o que já leu. Depois fica guardada no servidor.
- **Gráfico do preço:** indicador novo «Insiders» (em Empresa), que marca os dias com compras e vendas.
- **MCP:** ferramenta nova `insiders_empresa`.
- Correção: em inglês, a aba Avaliação de uma empresa não abria.

## 0.60.0 — 2026-12-25

- **Clicar abre.** Clicar num movimento abre-o em qualquer lista: Despesas, Rendimentos, Maiores despesas, Últimos movimentos, a página de uma conta,
  os pagamentos de uma subscrição, os movimentos de um orçamento e os dividendos. Em Movimentos, a linha inteira abre, e não só o nome.
- **Também abrem:** as categorias da Visão geral, os próximos pagamentos, os títulos da Carteira, das Operações e do IRS, os preços-alvo, os avisos, as regras,
  as contas e as importações (com tudo o que veio em cada ficheiro). Nos Dividendos, um mês ou um ano mostra os seus pagamentos.
- Em Movimentos › Categorias e › Etiquetas passa a dar para ver os movimentos de cada uma. Os campos e botões dentro das linhas continuam a fazer o mesmo.

## 0.59.0 — 2026-12-25

- **Prioridade em cada parte de um movimento dividido.** Ao dividir um movimento por categorias, cada parte pode ter a sua Prioridade (ou outra etiqueta
  de um grupo de escolha única com mais do que uma etiqueta). Escolhe-se ao dividir ou no detalhe do movimento. Sem escolha, a parte segue o que o
  movimento já tinha: o que foi posto à mão, a regra ou a categoria. Os totais e as listas por etiqueta contam só o valor de cada parte.
- **MCP:** `dividir_movimento` aceita `etiquetas` em cada parte, e `listar_movimentos` mostra as de cada uma.

## 0.58.0 — 2026-12-25

- **Filtros dos movimentos com várias escolhas.** Em Movimentos podes escolher várias contas ao mesmo tempo, e também vários tipos, categorias,
  etiquetas e meses. O menu fica aberto enquanto escolhes, e a exportação segue os mesmos filtros. No telemóvel, os menus já não saem do ecrã.
- **Últimos movimentos sem investimentos.** No Resumo, a lista deixa de mostrar os movimentos das contas de investimento. Para os ver, liga
  «Com investimentos» no topo da lista; a escolha fica guardada nesse browser.

## 0.57.0 — 2026-12-25

- **Orçamentos mensais e anuais**, numa aba nova do Resumo. Escolhes uma categoria, uma subcategoria ou todas as despesas, e um limite por mês ou por ano. Uma barra
  enche com o que gastas e um traço marca o dia de hoje.
- **Avisos:** se a barra passar o traço, a app diz a quanto chegas no fim do mês ou do ano a este ritmo. Também avisa quando chegas a 80% do limite (podes mudar a
  percentagem) e quando o passas. Os avisos aparecem na aba e na Visão geral. Um pagamento grande, como a renda, conta uma só vez na previsão.
- Tocar num orçamento mostra os movimentos que contam, e as setas mostram os meses e anos passados.
- **MCP:** ferramentas novas `orcamentos` e `gerir_orcamentos`.

## 0.56.0 — 2026-12-24

- **Margem como dívida.** Quando o saldo de uma conta de investimento fica negativo, é dinheiro emprestado pela corretora e passa a aparecer em «Dívidas»,
  também nos meses passados do gráfico do Património. Vale para qualquer corretora. O património líquido não muda: antes a margem encolhia os
  investimentos (ou a liquidez).
- **Juros da margem.** Os juros que a corretora cobra têm uma subcategoria própria em «Finanças e Estado» e são descontados no lucro total em
  Investimentos › Carteira › Desempenho. Os que já estavam em «Comissões bancárias» por classificação automática mudam sozinhos; os que puseste à mão ficam.

## 0.55.1 — 2026-12-24

- **Sincronização dos bancos:** o que mudavas na app enquanto um banco sincronizava já não se perde, incluindo a conta criada ao ligar outro banco.

## 0.55.0 — 2026-12-24

- **Gráficos em anel.** Mostram as partes de um total no Resumo (despesas por categoria), nas Despesas (por categoria ou por etiqueta), nos
  Rendimentos, no Património, na Carteira («Como está dividida»), nas Subscrições e nos segmentos da Super Tabela. O total fica no meio e a lista
  ao lado continua completa, com as mesmas cores.
- Cada anel tem até seis fatias; as restantes e as muito pequenas juntam-se em «Outros». Tocar numa fatia faz o mesmo que tocar na linha da lista:
  abre a categoria, o ativo, a conta ou a subscrição. Cada categoria tem uma cor habitual, para não mudar quando mudas de período.
- Nas Subscrições aparece também a percentagem que cada uma pesa no custo por mês.

## 0.54.0 — 2026-12-24

- **Notas e anexos em cada movimento.** Abre um movimento, escreve uma nota e junta recibos, faturas, fotos ou outros ficheiros (até 25 MB cada, 20 por
  movimento). No computador também podes arrastá-los para o painel. Fotos e PDF abrem ali mesmo; os outros descarregam-se.
- Na lista vês que movimentos têm nota ou anexos, e a pesquisa procura também no texto da nota e nos nomes dos ficheiros. A nota vai na exportação para
  CSV e Excel.
- A nota que já vinha do banco continua lá, agora com o nome «Nota do extrato».
- Os anexos ficam no teu servidor, só para a tua conta. A cópia de segurança inclui-os, a não ser que tires o visto. Restaurar uma cópia apaga os
  anexos que ela não refere.
- Por MCP: `listar_movimentos` mostra a nota e os anexos, `editar_movimento` muda a nota (`nota_pessoal`) e `gerir_anexos` junta ou tira ficheiros.

## 0.53.0 — 2026-12-24

- **App em inglês.** Em Definições › Aparência › Língua, ou na página de entrada, escolhes português ou inglês. A escolha fica na tua conta e vale
  para as páginas, as mensagens de erro e os avisos. O português continua a ser a língua por defeito.
- Os teus dados não mudam: descrições, regras, contas e etiquetas ficam como as escreveste. As categorias por defeito aparecem traduzidas, mas
  continuam guardadas em português, e é assim que se veem na página onde as editas.
- Ficam em português os números (1 234,56 €), as fórmulas da Super Tabela, os ficheiros para o IRS, o acesso por MCP e os ecrãs próprios da app de
  telemóvel.

## 0.52.0 — 2026-12-24

- **Super Tabela com o dobro dos dados** (de 103 para 203), também na aba «Contas» de cada empresa e nas colunas da lista dos Ativos:
  - **Contas pela ordem de um relatório.** A «Caixa» está dividida em atividades operacionais, de investimento e de financiamento, variação do
    dinheiro e fluxo de caixa livre, com os totais marcados e o dinheiro que sai com sinal negativo. O «Balanço» divide-se em ativo, passivo e
    capital próprio, e os «Resultados» vão das receitas ao lucro por ação.
  - **Linhas novas.** Variações de clientes, inventário, fornecedores e receitas por entregar, compra e venda de aplicações, dívida e ações emitidas
    menos pagas, despesas a pagar, rendas, dívida a curto e a longo prazo, ações próprias, ações em circulação, NOPAT e fluxo livre com e sem dívida.
    As linhas «outros» são o que falta para chegar ao total que a empresa declarou, por isso as somas batem certo.
  - **Rácios novos.** Preço e valor da empresa sobre lucro bruto, fluxo operacional e fluxo livre, PEG, retorno total para o acionista, ROCE, prazos de
    recebimento e pagamento, mais solidez, crescimento a 10 anos e valores por ação.
  - **Segmentos** com lucro bruto e resultado operacional, quando a empresa os declara.
- **Dívida corrigida em algumas empresas.** Na Adobe e na Tesla faltava a parte de curto prazo em alguns anos. O valor da empresa, o DCF e os alvos que
  os usam mudam um pouco nesses casos.
- As contas e os segmentos de cada empresa são pedidos outra vez à SEC, uma vez.

## 0.51.0 — 2026-12-24

- **Medição rápida no gráfico.** Shift + clique marca o início, mexes o rato e outro clique marca o fim. Vês a diferença de preço, a percentagem, as velas,
  o tempo e o volume. Também podes arrastar com o Shift carregado. O clique seguinte, ou Esc, apaga a medição, que nunca fica guardada.
- **Mudar indicadores de faixa.** Ao passar por cima de um indicador na legenda há um botão com duas setas: leva-o para outra faixa, para o gráfico do
  preço ou para uma faixa nova. Também dá nas definições de cada um e a arrastar nas camadas. Quem não tem a escala da faixa fica com uma só dele.
- **Botão «auto» em cada faixa.** Se arrastares o eixo, a escala fica como a deixaste. O botão «auto», no fundo do eixo, volta a ajustá-la ao que se vê.
- A ferramenta «Medir» da barra da esquerda ganhou as setas, o volume e, nas velas curtas, o tempo em horas e minutos.

## 0.50.1 — 2026-12-24

- **Valor intrínseco disparatado em algumas empresas.** A McDonald's, por exemplo, entrega à SEC o número de ações em milhões, e a app lia-o como
  unidades: o valor intrínseco, o DCF e os múltiplos (menos o P/E) saíam errados. A app passa a confirmar o número de ações com o lucro e o lucro
  por ação, e corrige-o. Os alvos e avisos por DCF, valor intrínseco, fluxo livre ou vendas dessas empresas também ficam certos.
- As contas de cada empresa são pedidas outra vez à SEC, uma vez.

## 0.50.0 — 2026-12-24

- **Lista dos Ativos nova**, em Investimentos › Ativos:
  - **Cores nas zonas.** Verde na zona de compra e vermelho na zona de venda, na etiqueta e na linha toda. Quem está a menos de 5% de um alvo leva uma
    etiqueta só com contorno. Por cima da lista vês quantos há em cada zona, e um toque mostra só esses.
  - **Colunas à escolha.** O botão «Colunas» tem mais de 150: preços e variações, posição, lucro, dividendos, alvos, avaliação, técnica, todos os dados
    da Super Tabela e as tuas fórmulas. Arrasta para mudar a ordem.
  - **Modelos.** Posição, Variações, Avaliação, Alvos, Lucro, Dividendos, Crescimento, Qualidade e Técnica. Podes mudar cada um, repor o original e
    guardar modelos teus.
  - Um toque no título de uma coluna ordena por ela. A carteira, os que segues e os vendidos ficam separados, com totais.
  - O nome e os títulos ficam sempre à vista. No telemóvel arrastas para o lado para veres as outras colunas.
  - Os nomes que a corretora escreve em maiúsculas leem-se melhor, e a tabela pode guardar-se em CSV.
- Os ativos vendidos passam a mostrar o preço de hoje. Um ativo que vendeste e continuas a seguir aparece numa só linha.

## 0.49.0 — 2026-12-24

- **IRS dos investimentos**, em Investimentos › Ferramentas › IRS, para os rendimentos de 2025 e de 2026:
  - Quanto pagas pelas mais-valias, dividendos e juros, já com a redução para o que tiveste mais de 2, 5 ou 8 anos e com o imposto pago lá fora.
  - As linhas prontas a copiar para o anexo J (quadros 8 A e 9.2 A) e para o anexo G, também em CSV.
  - Com o teu rendimento bruto, diz se englobar compensa e estima quanto recebes ou pagas no fim. Conta com o IRS Jovem e com as despesas.
  - Uma lista do que deves confirmar, como o país dos certificados americanos (ADR) ou uma venda a que falta a compra.
  - É uma estimativa para quem entrega sozinho e sem dependentes, no continente.
- **Correção nos dividendos.** O imposto que a corretora devolve, quando corrige um dividendo, passa a descontar no imposto retido. Antes só se
  contava o que tirava, e o imposto aparecia maior do que foi.
- No servidor MCP, a ferramenta nova `calculadora_irs` faz as mesmas contas.

## 0.48.0 — 2026-12-24

- **Avaliação das empresas nova**, em Investimentos › Ativos › (uma empresa) › Avaliação, com quatro partes:
  - **Valor.** O valor intrínseco por ação em três cenários (pessimista, base e otimista), que junta o DCF e os múltiplos habituais, ou só um deles.
    Mostra quanto o preço está acima ou abaixo, quanto rendes por ano se comprares hoje, de onde vem o valor e como preço e valor andaram em 5 anos.
  - **DCF.** Parte das receitas e da margem de fluxo livre, por isso também serve para empresas que ainda perdem dinheiro. Cada cenário tem os seus
    pressupostos. No fim, a empresa cresce para sempre ou vende-se a um múltiplo. Podes descontar a remuneração em ações.
  - **DCF inverso.** O crescimento e a margem que um preço já pressupõe, ao lado do que a empresa cresceu e do que tu esperas.
  - **Múltiplos.** Sete em vez de três, com 1, 3 ou 5 anos de história, e escolhes os que contam.
- **Alvos pelo valor intrínseco.** Um preço-alvo pode ser, por exemplo, 20% abaixo do valor intrínseco, com avisos como os outros.
- O crescimento sugerido no DCF passa a ser o das receitas, e não o do fluxo de caixa livre. Onde não escreveste o crescimento, o valor do DCF e os
  alvos por DCF podem mudar. O que escreveste fica igual.
- No servidor MCP, `contas_empresa` traz o valor intrínseco nos três cenários e `gerir_watchlist` aceita alvos por valor intrínseco.

## 0.47.0 — 2026-12-23

- **Marcos do património.** Na página Património, um cartão mostra o último marco a que chegaste (5 mil, 10 mil, 25 mil, 50 mil… até 30 milhões),
  desde quando, e quanto falta para o seguinte. Ao tocar, abre a lista de todos os marcos com o dia em que chegaste a cada um pela primeira vez.
  Conta o património líquido, na moeda base. Quando um marco só foi atingido porque uma conta começou a contar nesse dia, a lista diz qual.

## 0.46.0 — 2026-12-23

- **Escolhe onde conta o dinheiro das contas de investimento.** Em Definições › Investimentos, o dinheiro parado na corretora e os ETF de mercado
  monetário contam como investimentos (por omissão) ou como liquidez. Vale na página inicial, na barra lateral, no Património, na calculadora FIRE e no
  widget «Investimentos» do telemóvel. O património total é igual nos dois casos.
- **O valor grande dos «Investimentos»**, no quadro da página inicial e no widget do telemóvel, passa a ser o mesmo da barra lateral. Por baixo, o quadro
  diz quantas posições são e quanto está em dinheiro.

## 0.45.0 — 2026-12-23

- **Dinheiro no quadro «Investimentos».** Na página inicial, uma linha nova mostra o dinheiro das contas de investimento e o total, que é o mesmo da
  barra lateral.
- **Ações, ETF e dinheiro em separado.** Em Carteira › Como está dividida › Tipo, as ações e os ETF deixam de estar juntos, e o dinheiro parado na conta
  também entra. A ferramenta MCP `alocacao` dá a mesma divisão.
- **ETF de mercado monetário contam como dinheiro** nessa divisão, no quadro «Investimentos» e no widget do telemóvel. O valor, o lucro e o desempenho da
  carteira continuam a incluí-los. A app reconhece os ETF pelo nome.

## 0.44.0 — 2026-12-23

- **Total gasto em cada subscrição.** Na página das subscrições, cada uma mostra quanto já pagaste ao todo, também as terminadas. Conta os
  pagamentos que estão na app. A ferramenta MCP `subscricoes` passa a dar o mesmo total e a data do primeiro pagamento.

## 0.43.0 — 2026-12-23

- **Comparar ativos no gráfico de preço.** O botão + ao lado do símbolo junta índices, os teus ativos ou qualquer outro do Yahoo, até oito.
  Partem todos do mesmo ponto, na primeira vela à vista, e a legenda diz quanto cada um subiu ou desceu desde aí. O eixo passa a
  percentagem, e há um botão % em baixo para o mudar quando quiseres. Cada ativo conta na moeda dele e sem dividendos.
- **Fórmulas em cada vela.** Em Indicadores › Fórmulas escreves contas com o preço, o volume, os dados das contas da empresa e o preço de outros
  ativos, como `[Preço] / [Preço: ^GSPC]`. São as mesmas funções da Super Tabela, e as fórmulas que lá guardaste também aparecem. Cada uma
  fica num painel por baixo ou por cima do preço. As contas de cada dia são só as que já se conheciam nesse dia.

## 0.42.0 — 2026-12-23

- **PDF oficiais nos resultados.** Em cada trimestre podes juntar a transcrição, os slides ou a carta que a empresa publica no próprio site,
  colando a ligação ou escolhendo um ficheiro. O PDF fica guardado no servidor e abre dentro da app, também no telemóvel.
- Um assistente ligado por MCP pode procurar o PDF e juntá-lo por ti, com a ferramenta `juntar_pdf_resultados`.

## 0.41.0 — 2026-12-23

- **Indicadores técnicos no gráfico.** Em Indicadores › Técnicos há FVG com Fibonacci, Bollinger, VWAP, RSI, MACD, estocástico, ATR, ADX, OBV,
  SAR parabólico e Ichimoku. Os números, as cores e os níveis de cada um mudam-se nas definições dele. Os que não têm a escala do preço
  ficam num painel próprio, por baixo.
- **FVG com Fibonacci** marca as falhas entre três velas que ainda não fecharam, com linhas a 50% e a 61,8%. Podes escolher o tamanho mínimo,
  quantas aparecem e o que as dá por fechadas.
- Dois modelos novos: «Técnico», com médias, Bollinger, RSI e MACD, e «Múltiplos e FVG», com o corredor, as falhas e o P/E no volume.

## 0.40.0 — 2026-12-23

- **Desenhar no gráfico.** À esquerda há uma barra com linha de tendência, raio, linha horizontal e vertical, canal, Fibonacci,
  retângulo, texto e régua para medir. No telemóvel abre-se no lápis da barra de cima. Os desenhos são de cada ativo e ficam no mesmo
  dia e preço em qualquer tamanho de vela.
- **Mudar um desenho.** Arrasta-se inteiro ou por um dos pontos, e numa barra pequena mudam-se a cor, a espessura e as definições, bloqueia-se
  ou apaga-se. Há também íman para os preços das velas, continuar a desenhar, e bloquear, ocultar ou apagar todos. Nas camadas têm o seu
  grupo.
- **Uma linha pode passar a preço-alvo.** Abre os teus alvos com o preço de hoje e a inclinação da linha já preenchidos, para confirmares.
- O eixo do preço fica sempre com a mesma largura, e o zoom já não salta um pouco ao mudar uma definição.

## 0.39.0 — 2026-12-23

- **Super Tabela nova.** Procuras dados e empresas em duas caixas, e cada empresa pode ser escondida sem a tirares. Cada dado tem botões
  para linha, barras, barras empilhadas, mediana, cor e eixo, valores no gráfico e esconder, e arrasta-se para mudar a ordem. Na legenda
  muda-se só uma empresa. Tudo pode ficar num painel, com um eixo para cada unidade, ou separado por unidade, por dado ou por empresa.
- **Período.** Uma barra para arrastar, e contas anuais, trimestrais ou dos últimos 12 meses. Os valores também se veem em % das receitas,
  em variação face a um ano antes ou em base 100.
- **103 dados**, em vez de 36: custos, juros, impostos, EBITDA, inventário, clientes, ativo e passivo corrente, solidez, crescimento e mais
  múltiplos. As contas completas de cada empresa aparecem por baixo do gráfico, e tocar numa linha põe-na no gráfico. A aba «Contas» de cada
  ativo tem a mesma tabela.
- **Modelos de dados** para usar com qualquer empresa, os que vêm com a app e os teus.
- **Moeda e exportar.** Os valores convertem-se para USD, EUR ou GBP. O gráfico sai em imagem PNG e a tabela em CSV, ou copiada.
- **Segmentos (ensaio).** Nas contas completas, as receitas por segmento, produto e região, lidas dos relatórios anuais. Só aparecem as
  divisões que somam as receitas declaradas. Falta confirmar os números com os relatórios.
- Os gráficos e as fórmulas guardados passam para a página nova. As contas de cada empresa são pedidas outra vez à SEC, uma vez, por causa
  dos dados novos.

## 0.38.0 — 2026-12-23

- **Resultados das empresas.** A página de cada empresa cotada nos EUA tem uma aba nova, «Resultados», com um trimestre de cada vez: o
  comunicado, a carta aos acionistas e os slides que a empresa entregou à SEC, e a transcrição da conferência com analistas.
- Os documentos abrem dentro da app. Cada um fica guardado no servidor da primeira vez que se abre, e depois abre mesmo sem ligação à SEC.
- As transcrições vêm da Alpha Vantage, com a tua chave (a grátis dá 25 pedidos por dia). Cada uma pede-se uma só vez e fica guardada no servidor.
- Muitas empresas só publicam os slides no próprio site: podes guardar a página de investidores de cada uma.
- O servidor MCP tem a ferramenta `resultados_empresa`, para um assistente ler e resumir os resultados e a conferência.

## 0.37.0 — 2026-12-23

- **Resultados, dividendos e desdobramentos no gráfico.** Aparecem em baixo, com as letras R, D e S. Ao passar por cima vês o lucro por ação
  e as receitas desse trimestre, com a diferença para o ano anterior, ou o valor do dividendo. Os resultados estão no dia em que as contas
  foram entregues à SEC.
- **P/E, preço / fluxo livre e preço / vendas** num painel por baixo do preço, com a mediana do histórico, ou o P/E no painel do volume.
- **Corredor de múltiplos.** O preço a um múltiplo baixo e a um alto, os habituais de cada ativo ou os que escolheres, com projeção para a
  frente. Estes indicadores estão em Indicadores › Empresa, e há um modelo novo, «Empresa».
- As linhas dos alvos por múltiplos e o histórico da Avaliação passam a contar as contas desde o dia em que foram entregues, e não 45 dias
  depois do fim do trimestre.

## 0.36.0 — 2026-12-23

- **Super Gráfico.** Em Investimentos › Ferramentas, o gráfico de preço ocupa a página toda e tem ao lado a lista do que tens, segues e já
  vendeste, com o preço e a variação do dia. Também se procura qualquer outro ativo do Yahoo, sem o seguir.
- **Super Tabela** é o novo nome dos «Gráficos de empresas». Os gráficos e as fórmulas guardados continuam lá.
- **Velas de minutos e horas.** O gráfico de cada ativo tem velas de 1, 5, 15 e 30 minutos e de 1 e 4 horas, e os períodos 1D e 5D. Com
  o gráfico aberto, as velas novas entram de minuto a minuto. O Yahoo dá 7 dias nas de 1 minuto, 60 dias nas de 5 a 30 minutos e cerca
  de 2 anos nas de horas.
- **Pré-abertura e pós-fecho.** Aparecem nessas velas com o fundo mais escuro, quando o Yahoo os tem. Escondem-se no botão «Pré/pós» ou em
  Definições do gráfico › Sessão, onde também se escolhe ver as horas da bolsa em vez das de cá.
- As compras e vendas ficam na vela do dia que passou pelo preço da operação, porque a hora não está guardada.

## 0.35.0 — 2026-12-23

- **Gráfico de preço novo.** O gráfico de cada ativo tem agora uma barra em cima (velas de dia, semana ou mês, tipo de gráfico,
  indicadores, modelos, preços-alvo, desfazer, camadas, definições e ecrã inteiro), a legenda com os valores por cima do gráfico e os
  períodos em baixo. Arrasta para andar no tempo e usa a roda do rato ou dois dedos para aproximar.
- **Volume e indicadores.** O volume aparece num painel por baixo, e podes juntar médias simples e exponenciais, máximo e mínimo. As
  tuas compras e vendas, os preços médios e os preços-alvo também são indicadores: escondem-se, editam-se e tiram-se na legenda.
- **Camadas.** Tudo o que está no gráfico, até as linhas do fundo, pode ser reordenado, agrupado, escondido, bloqueado e mudado de cor.
- **Modelos.** Quatro prontos (Completo, Simples, Médias e Noite) e os que guardares. O gráfico fica igual em todos os ativos e aparelhos.
- Os preços guardados sem volume são pedidos outra vez à fonte na primeira vez que abres o gráfico de cada ativo.

## 0.34.1 — 2026-12-23

- **Alvos por P/E no gráfico.** A linha de um alvo por P/E, preço / fluxo livre, preço / vendas ou DCF passa a acompanhar as contas: em
  cada data mostra o preço que esse múltiplo dava com os 12 meses de contas conhecidos então. Antes era uma linha horizontal com o valor de hoje.
- Os preços-alvo mostram a conta por trás do valor, por exemplo «P/E de 20 × 5,00 US$ de lucro por ação».

## 0.34.0 — 2026-12-23

- **Gráficos de empresas.** Em Investimentos › Ferramentas podes comparar várias empresas no mesmo gráfico: receitas, lucros, caixa,
  margens, rentabilidade, crescimento e múltiplos, por ano ou por trimestre, em barras ou linhas, em valores ou em base 100. Os valores
  aparecem numa tabela por baixo, e os gráficos ficam guardados.
- **Fórmulas tuas.** Junta dados numa fórmula, como `cresc([Receitas]) + [Margem de fluxo livre]`, e usa-a em qualquer empresa e gráfico.
- A calculadora FIRE continua em Ferramentas, agora numa página à parte dos gráficos.
- Corrigido: o botão «Outro alvo», na janela dos preços-alvo, podia abrir também o painel de criar um grupo de etiquetas.

## 0.33.0 — 2026-12-23

- **Avaliação das empresas.** A página de cada ativo tem uma aba «Avaliação»: o P/E, o preço / fluxo livre e o preço / vendas mês a mês,
  com a mediana e o preço a que ela corresponde, e um DCF com os teus pressupostos, uma tabela de cenários e o crescimento que o preço
  de hoje já pressupõe.
- **Preços-alvo pelas contas.** Um alvo pode ser um P/E, um preço / fluxo livre, um preço / vendas ou uma percentagem acima ou abaixo do
  DCF. O preço muda quando saem contas novas, e os avisos também funcionam com estes alvos.
- Os múltiplos aparecem mesmo quando o preço e as contas estão em moedas diferentes, como uma ação americana comprada em euros.
- No gráfico de preço, um alvo muito longe do preço passa para a legenda, para não esmagar a linha.
- MCP: `contas_empresa` devolve a avaliação, e `gerir_watchlist` aceita alvos com `metrica` e `valor`.

## 0.32.0 — 2026-12-23

- **Compras e vendas no gráfico.** O gráfico de preço de cada ativo da carteira marca as tuas compras (triângulo para cima) e vendas
  (triângulo para baixo), com a quantidade e o preço, e tem uma linha com o preço médio de compra e outra com o de venda. O de compra é
  o das unidades que ainda tens, sem comissões.
- **Gráfico de velas.** Escolhe-se entre «Linha» e «Velas». Cada vela é um dia, uma semana ou um mês, à tua escolha ou
  conforme o período.
- Os ativos registados à mão que têm símbolo passam a ter gráfico mesmo que não os sigas, e o gráfico é maior no telemóvel.
- As cotações guardadas no servidor são pedidas de novo uma vez, porque as antigas não tinham os dados das velas.

## 0.31.0 — 2026-12-23

- **Contas das empresas.** A página de cada ativo tem uma aba «Contas», com receitas, lucros, fluxo de caixa, dívida, margens e lucro
  por ação, por ano ou por trimestre, e o P/E, o preço / fluxo livre e o preço / vendas com o preço atual.
- As contas vêm da SEC, o regulador americano, de graça. Há contas de quem as entrega nos EUA; num ativo comprado numa bolsa
  europeia escreve-se o símbolo que a empresa tem nos EUA. ETF, cripto e empresas só da Europa não têm.
- A SEC pede um email de contacto: o administrador escreve-o na primeira vez (ou em `SEC_CONTACT`). `SEC=off` desliga.
- MCP: `contas_empresa`.

## 0.30.0 — 2026-12-23

- **Avisos dos preços-alvo.** O servidor vê os preços de tempos a tempos, mesmo com a página fechada, e avisa quando um preço entra
  ou sai de um alvo de compra ou de venda. Vêm desligados: liga-os em Definições › Avisos.
- Escolhes de quanto em quanto tempo se veem os preços, que alvos contam, se avisa à entrada, à saída ou nas duas, a folga para sair
  e onde avisar: na página, na app de telemóvel (0.3.0), no ntfy e no Discord. Em cada ativo podes desligar os avisos.
- As definições dos avisos ficam só no servidor: não vão na cópia de segurança, porque têm as chaves do ntfy e do Discord.

## 0.29.0 — 2026-12-23

- **Preços-alvo de compra e de venda.** Cada ativo que segues pode ter vários, com preço fixo ou a crescer uma percentagem por ano
  a partir de um dia (350 hoje, a crescer 10% por ano, são 385 daqui a um ano). Aparecem na lista dos Ativos e no gráfico, com
  quanto falta para cada um e a indicação «zona de compra» ou «zona de venda».
- Um ativo que tens na carteira também pode ter alvos: ao defini-los passas a segui-lo.
- Se uma ação se desdobrar depois de definires um alvo, o alvo acompanha. O preço alvo que já tinhas passa a alvo de compra.
- MCP: `gerir_watchlist` aceita `alvos` e `watchlist` mostra-os.

## 0.28.0 — 2026-12-23

- **Investimentos passa de oito abas para três: Carteira, Ativos e Ferramentas.** Os endereços antigos continuam a funcionar.
- **Carteira** tem Resumo, Desempenho, Dividendos e Operações. A Alocação passou para dentro do Resumo, no cartão «Como está
  dividida» (por ativo, tipo, moeda ou conta).
- **Ativos** junta numa só lista o que tens, o que segues (a Watchlist) e o que já vendeste, com filtros, procura e duas vistas:
  Posição e Cotação. Um ativo que tens e segues aparece numa só linha.
- Cada ativo que segues tem a sua página, com o gráfico, o preço alvo e a nota. É lá que se edita ou se deixa de seguir.
- **Ferramentas** tem a calculadora FIRE.
- Corrigido: os botões do período no gráfico de preço de um título não faziam nada.

## 0.27.1 — 2026-12-23

- Watchlist: a variação a 5 anos e o gráfico do preço contam com os desdobramentos de ações (a NVIDIA aparecia com -54%). O mesmo
  no índice de referência, no gráfico de preço de cada título e na variação desde que acrescentaste um ativo.
- Investimentos › Desempenho: comprar muito com a carteira quase vazia já não aparece como uma queda enorme na rentabilidade.

## 0.27.0 — 2026-12-23

- **Resumo › Subscrições.** Junta os pagamentos mensais, trimestrais, semestrais e anuais numa só página, com o custo por mês e por
  ano, o próximo pagamento, quanto pôr de parte por mês para as que não são mensais, as subidas de preço e as que parecem
  terminadas. As anuais aparecem divididas por mês só nesta página: nos gráficos contam no dia em que são pagas.
- Definições › Subscrições: vêm desligadas. Ao ligar, escolhes a etiqueta que as marca; sem etiqueta, a app avisa que não funciona.
- A app sugere os pagamentos que se repetem (3 meses ou 2 anos seguidos). Ao aceitares, cria uma regra que põe a etiqueta nos
  pagamentos antigos e novos, sem mexer na categoria. As ignoradas ficam nas Definições, onde podes voltar atrás, e as sugestões
  podem desligar-se à parte.
- Em cada subscrição podes mudar o nome e o período, juntar duas que são a mesma e dizer que já terminou.
- O cartão «Próximos e recorrentes» usa esta lista quando as subscrições estão ligadas.
- MCP: `subscricoes` e `gerir_subscricoes`.

## 0.26.0 — 2026-12-23

- **Etiquetas.** Além da categoria, cada movimento pode ter etiquetas, arrumadas em grupos: Prioridade (Essencial, Útil, Extra),
  Subscrição e Livres (as que criares, como «Férias 2027»). Em Movimentos › Etiquetas crias, mudas, ordenas, juntas e apagas
  grupos e etiquetas, e escolhes se um grupo aparece na lista de movimentos ou só no detalhe.
- As etiquetas põem-se à mão (no detalhe de um movimento ou em vários de uma vez, com «Etiquetar»), por regras automáticas ou
  pela subcategoria, por esta ordem de importância. As da subcategoria estão em Movimentos › Regras › Por omissão, onde a app
  sugere um ponto de partida que só conta depois de o aceitares.
- Resumo › Despesas: as barras podem mostrar cada grupo de etiquetas em vez das categorias.
- Movimentos: filtro e pesquisa por etiqueta, e uma coluna por grupo na exportação CSV e Excel.
- Regras: uma regra pode pôr etiquetas, com ou sem categoria. Ao criar, mudar, desligar ou apagar uma regra, a app mostra os
  movimentos antigos que mudavam e pergunta se os queres atualizar. O que foi escolhido à mão não muda. O botão «Guardar e
  aplicar já» deixou de ser preciso.
- Regras: voltar a passar as regras já não desfaz os abates (reembolsos ligados a uma despesa).
- Movimentos › Categorias: botões para mudar a ordem das categorias e das subcategorias.
- MCP: `listar_etiquetas`, `etiquetar_movimentos` e `gerir_etiquetas`; etiquetas em `listar_movimentos`, `totais` e nas regras;
  `gerir_categoria` muda a ordem; `apagar_regra` pode atualizar logo os movimentos.

## 0.25.2 — 2026-12-22

- Movimentos › Por rever: quando o mesmo valor passa por três contas seguidas (banco, outro banco e corretora), as
  transferências ficam todas com par. Antes, duas delas podiam aparecer como sem par.
- Movimentos › Por rever: deixam de aparecer as transferências de datas anteriores ao primeiro extrato de outra conta, os
  levantamentos da DEGIRO que foram estornados e as transferências classificadas à mão.
- Movimentos › Por rever: botão «Está certo» para tirar da lista os movimentos selecionados sem mudar a categoria.

## 0.25.1 — 2026-12-22

- Movimentos › Por rever: as compras, vendas, câmbios e reservas dentro da DEGIRO deixam de aparecer como transferências sem
  par, e o aviso do Resumo também deixa de as contar. Ficam só as transferências a que falta mesmo o outro lado.
- DEGIRO: as ordens da Pinterest deixam de ser lidas como juros («interest»).

## 0.25.0 — 2026-12-22

- Investimentos › FIRE: o lucro anualizado passa a estar também na versão simples. Vem da tua carteira (TIR anual), quando
  ela tem pelo menos um ano, e podes escrever outro valor. Acima de 10% a página avisa e mostra a data com 7%.
- Investimentos › FIRE: tipos de FIRE com descrição (clássico, Lean, Fat, Barista e Coast), lado a lado com o capital
  preciso e a data de cada um. Escolhe um para veres todas as contas com ele.

## 0.24.0 — 2026-12-22

- Investimentos › FIRE: calculadora de independência financeira. Diz quanto precisas de ter investido, quando podes parar
  e o que muda se investires mais ou gastares menos. O valor investido, o que sobra e o que gastas por mês vêm da tua
  conta, e podes escrever por cima de qualquer campo.
- Tem uma versão simples (quatro campos) e uma avançada, com impostos, inflação, custos, pensão, outros rendimentos, idade
  em que queres parar, cenários, probabilidade de o dinheiro durar e a tabela ano a ano.
- MCP: ferramenta nova `calculadora_fire`, com as mesmas contas.

## 0.23.0 — 2026-12-22

- **Aplicação do Enable Banking do servidor ou de cada utilizador.** O administrador regista uma aplicação para todo
  o servidor em Definições › Bancos (Enable Banking) › Aplicação do servidor, sem precisar de variáveis de ambiente.
  Cada utilizador escolhe usar essa ou a sua. Uma ligação feita com outra aplicação avisa que é preciso voltar a ligar
  o banco.

## 0.22.0 — 2026-12-22

- Logo novo: o Focinho, em preto. Aparece na barra lateral, na página de entrada, no separador do browser e como ícone
  da app instalada e do Unraid.
- Definições › Aparência › Logo: escolhe entre seis desenhos e quatro cores, ou outra cor à tua escolha. Fica guardado na
  tua conta. O ícone de uma app já instalada não muda com esta escolha.

## 0.21.1 — 2026-12-22

- Corrigido: depois de uma atualização, o browser podia continuar a usar a página antiga durante horas (por exemplo,
  sem Definições › Dispositivos) quando o Mealheiro está atrás da Cloudflare. Agora cada versão traz logo os ficheiros
  certos.
- Corrigido: a página dos bancos podia dizer que a sincronização tinha acabado e mostrar ainda os dados de antes.

## 0.21.0 — 2026-12-22

- Definições › Dispositivos: prepara a app de telemóvel. «Ligar telemóvel» mostra um código QR, válido 5 minutos e só
  uma vez, que liga o telemóvel à tua conta sem escreveres a palavra-passe. Cada telemóvel tem a sua chave, vês quando
  foi usado e podes desligá-lo. Mudar a palavra-passe desliga todos.
- App para Android (`apps/movel`): liga-se a este servidor pelo código QR ou pelo endereço, com vários servidores,
  bloqueio por impressão digital ou PIN, extratos partilhados de outras apps, widgets no ecrã principal (Património,
  Gastos do mês, Investimentos, Watchlist) e avisos no telemóvel. Ver [`apps/movel`](apps/movel/README.md).
- O Mealheiro pode ser instalado a partir do browser (PWA), com ícone próprio, no telemóvel e no computador.
- Corrigido: Movimentos › Por rever não ficava no endereço da página, por isso perdia-se ao recarregar.
- No telemóvel, as páginas das Definições com tabelas já não saem do ecrã.

## 0.20.1 — 2026-12-22

- Corrigido: com o Mealheiro aberto em dois sítios (dois computadores, ou computador e telemóvel), o último a guardar
  apagava as alterações do outro, sem aviso. Agora a página que tem dados antigos atualiza-se antes de poder gravar e
  avisa se a última alteração não ficou guardada.
- Uma página que ficou aberta durante uma atualização do servidor recarrega-se sozinha.

## 0.20.0 — 2026-12-22

Nova organização da app (menus, abas, definições e páginas), estilos à escolha e investimentos como destino próprio.

- Período: um só botão («Período: Ano até hoje · por mês») com os atalhos, as datas e o agrupamento, em vez de duas
  datas e oito botões. Por omissão, todas as páginas abrem com o ano até hoje, agrupado por mês.
- Peças comuns a todas as páginas: abas sublinhadas (para não se confundirem com filtros), cabeçalho de cada aba com
  a ação principal à direita e um menu «⋯» com as secundárias (Movimentos: exportar; Regras: reaplicar e repor),
  controlo segmentado, estado vazio e painel lateral.
- Letra, cantos e espaços passam a variáveis de estilo, para preparar os estilos à escolha.
- Importar já não mostra «Ainda sem dados» quando há movimentos escritos à mão.
- Navegação nova: uma barra lateral com os destinos (Resumo, Movimentos, Património, Investimentos, Importar), as
  contas agrupadas com o saldo de cada uma e, em baixo, Definições e o utilizador. Em ecrãs estreitos fica só com
  os ícones; no telemóvel passa a uma barra de baixo com 5 entradas com nome (Resumo, Movimentos, Património,
  Investimentos e Mais).
- Despesas e Rendimentos passam a abas do Resumo (Visão geral · Despesas · Rendimentos). Os endereços antigos
  (`#/despesas`, `#/rendimentos`) continuam a abrir a página certa.
- Investimentos passa a destino próprio, com a Watchlist; por agora com o conteúdo de antes (uma aba por conta).
  Cada conta abre na sua página, com o trilho «Património › Conta».
- Estilos à escolha em Definições › Aparência: Calmo, Técnico, Arrojado, Papel, Nórdico e Vivo, cada um em claro e
  escuro. Substituem os temas de cores. As letras vêm da própria app (sem pedidos a terceiros).
- Largura com 3 níveis: Normal (1120 px), Média (1440 px) e Total. O botão ao lado do modo de cor passa ao nível
  seguinte. O modo largo antigo passa a Total.
- Definições num só sítio, com um menu por grupos: A minha conta (Perfil e segurança, Aparência, Moeda e câmbios),
  Ligações (Cotações, Bancos, Assistentes de IA), Dados (Cópias de segurança, Apagar dados), Administração
  (Utilizadores, Diagnóstico do Yahoo) e Sobre. No telemóvel é uma lista que abre cada página.
- Passam para as Definições: a moeda base e os câmbios e a chave da Alpha Vantage (antes no Património), a
  configuração do Enable Banking (antes em Importar › Bancos, que fica só com os bancos ligados) e as chaves do MCP
  (antes em Conta).
- Cores personalizáveis em Aparência › Cores: destaque, rendimento, despesas, investido, saldo, positivos, negativos e
  a barra lateral. Cada estilo traz as suas; as que mudares ficam só nesse estilo e modo, e «Repor» volta às de
  origem. Substitui o botão «Cores» do Resumo; as cores que lá tinhas escolhido passam para o estilo em uso.
- Novo Resumo › Visão geral: avisos com o botão que os resolve, quatro números (património líquido, rendimento,
  despesas, taxa de poupança), o gráfico do fluxo a toda a largura com «Opções do gráfico» recolhidas num menu
  (por omissão: rendimento, despesas e saldo), as 5 maiores categorias de despesa, os últimos 8 movimentos,
  os investimentos e os pagamentos que se repetem todos os meses. O fluxo de terceiros passa a uma linha no
  rendimento.
- Resumo › Despesas e Rendimentos com o mesmo molde: três números, categorias e gráfico por mês lado a lado,
  a lista de movimentos ao tocar num mês ou categoria e «Maiores despesas» recolhida.
- Botão com um olho para esconder os valores (fica neste browser), útil para mostrar a app a alguém.
- Movimentos com abas Todos · Por rever · Categorias · Regras. «Por rever» junta os movimentos sem categoria e as
  transferências próprias sem par; os avisos do Resumo levam para lá.
- Lista agrupada por dia, com o total de cada dia, a conta e etiquetas (transferência, terceiros, à mão) por baixo
  da descrição, e a categoria a mudar-se na própria linha.
- Filtros em pílulas (Conta, Tipo, Categoria, Mês) ao lado da pesquisa, com «Limpar filtros».
- Tocar na descrição abre um painel com o detalhe: tipo, notas, dividir, abater e apagar.
- A barra para mudar vários de uma vez só aparece quando há movimentos marcados, fixa no fundo do ecrã.
- Património › Visão geral: o património líquido em grande com a variação, o gráfico da evolução com 1 ano, 5 anos
  ou tudo, uma barra com a composição (liquidez, investimentos, bens) e as contas numa lista compacta por grupo,
  que abre a página de cada conta. A explicação dos tipos de conta fica recolhida.
- Página de cada conta com Visão geral e Movimentos (os últimos 40, com ligação para a lista completa).
- Importar com abas Ficheiros · Bancos · Histórico · Formatos: uma zona grande para largar os extratos, o formato e
  o texto colado em «Opções», as últimas importações, e no Histórico a cobertura por conta e as importações numa
  linha do tempo.
- Investimentos juntam todas as contas de investimento, com filtro de conta e abas Visão geral · Posições ·
  Operações · Watchlist. A visão geral mostra o valor, o custo e o lucro/prejuízo da carteira toda, o gráfico, as
  maiores posições e o valor por conta; com uma conta escolhida, mostra a página completa dessa conta.
- Página de cada título: valor, preço, custo, lucro/prejuízo, o gráfico do preço (quando há cotações do Yahoo),
  as operações e as vendas.
- O cartão Investimentos do Resumo conta todas as contas de investimento e a watchlist.
- MCP: novas ferramentas portfolio, posicoes, titulo, listar_operacoes, registar_operacao, definir_simbolo e
  atualizar_cotacoes; o resumo mostra a carteira e a watchlist. O cálculo da carteira está em `public/invest.js`
  e é o mesmo na app e no MCP.
- Investimentos › Desempenho: de onde vem o resultado (mais-valias realizadas e por realizar, dividendos líquidos,
  comissões), a TIR anual, a TWR no período e a comparação com um índice de referência à escolha (símbolo do Yahoo).
- Investimentos › Alocação: por título, classe, conta e moeda.
- Investimentos › Dividendos: líquido desde sempre, este ano e nos últimos 12 meses, impostos retidos, gráfico por
  mês, por título, por ano e cada pagamento.
- MCP: novas ferramentas desempenho, alocacao e dividendos, com o mesmo cálculo da app.

## 0.19.0 — 2026-12-21

- Património › Watchlist: segue ações, ETF, índices, cripto ou câmbios que não tens. Procura por símbolo, ISIN ou nome
  (Yahoo Finance) e vê o preço, a variação no dia, num mês, no ano e num ano, um gráfico pequeno do último ano e,
  ao tocar na linha, o gráfico do preço até 5 anos. Cada ativo pode ter um preço alvo (marcado quando o preço desce
  até lá) e uma nota, e mostra quanto variou desde que o acrescentaste. Não conta para o património.
- MCP: ferramentas `watchlist` (preços e variações) e `gerir_watchlist` (procurar, acrescentar, editar e remover).

## 0.18.0 — 2026-12-21

- Aparência: modo largo. Um botão novo ao lado do modo de cor (e em Definições › Aparência) faz o conteúdo
  ocupar a largura toda do ecrã, para ver mais em monitores grandes. Fica guardado na conta.

## 0.17.0 — 2026-12-21

- Sai a IA antiga da app (Definições › Inteligência artificial, «Organizar com IA» nas Regras e Categorias, «Preencher com
  IA» no editor de formatos e a criação ou correção automática de formatos ao importar). O servidor MCP faz o mesmo a
  partir de um assistente como o Claude: importar extratos, criar regras e categorias, classificar.
- As variáveis `AI_PROVIDER`, `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` e `AI_TIMEOUT_S` deixam de ter efeito e saem do
  docker-compose e do modelo do Unraid. Os ficheiros `users/<id>/ai.json` que já existam deixam de ser lidos e podem ser
  apagados (guardam a chave da API, se a puseste). Os formatos e as regras criados pela IA continuam a funcionar.

## 0.16.2 — 2026-12-19

- Bancos: ligar outra vez o mesmo banco com outras contas (por exemplo a Moey, que entra pelo Crédito Agrícola) junta
  uma ligação nova em vez de substituir a anterior. Só «Renovar o acesso», ou as mesmas contas, substitui.
- Bancos: a sincronização e o regresso do banco ao mesmo tempo já não apagam ligações.
- Bancos: quando o banco não devolve contas (contas por ligar no site do Enable Banking), não fica uma ligação vazia e
  a página explica o que fazer.
- Bancos: a conta do Mealheiro é reconhecida também pelo número de conta no nome (ex.: «Crédito Agrícola ·1630»).
- Bancos: mudar a conta do Mealheiro associada passa para lá os movimentos que já vieram do banco, sem repetir os dos
  extratos, e apaga a conta criada pela ligação se ficar vazia.

## 0.16.1 — 2026-12-19

- O endereço de regresso dos bancos passa a sair com `https://` atrás do Cloudflare Tunnel ou de outro proxy, mesmo
  sem `TRUST_PROXY` nem `PUBLIC_URL`.

## 0.16.0 — 2026-12-19

- **Ligação direta aos bancos.** Em Importar › Bancos ligas a CGD, o Crédito Agrícola, a Moey e outros bancos
  europeus pelo Enable Banking (PSD2, só leitura) e os movimentos novos chegam sozinhos uma vez por dia, sem
  extratos. Cada conta do banco fica associada a uma conta do Mealheiro (pelo IBAN ou pelo nome do banco), os
  movimentos não se repetem (nem os que já tinhas importado por extrato) e são classificados pelas regras.
- O acesso ao banco dura até 180 dias: a partir de 14 dias do fim aparece um aviso no Resumo, e renova-se com um
  clique.
- Variáveis novas: `PUBLIC_URL`, `BANK_SYNC_HOUR`, `BANKS`, `ENABLE_BANKING_APP_ID` e `ENABLE_BANKING_KEY_FILE`.

## 0.15.0 — 2026-12-19

- **Todos os ficheiros da DEGIRO.** Importa as Transações e o Extrato de conta em CSV, Excel (.xls) ou PDF, em
  qualquer língua da DEGIRO (vírgula, ponto ou espaço nos milhares; PDFs em paisagem).
- O Extrato de conta entra como movimentos da conta da DEGIRO, já classificados: dividendos em Investimentos ›
  Dividendos, impostos sobre dividendos, comissões, juros, e depósitos e levantamentos como transferências
  próprias (fazem par com o banco e continuam a contar como dinheiro investido). Compras, vendas, câmbios e
  reservas ficam como movimentos internos, sem alertas de transferência sem par. Valores em dólares passam para
  euros com o câmbio da própria DEGIRO, e o saldo em dinheiro conta para o património.
- A mesma ordem importada de ficheiros diferentes (CSV, Excel e PDF) só entra uma vez.
- O CSV de transações em inglês (ponto decimal) e no formato antigo passa a ser lido corretamente.
- O MCP também importa as Transações e o Extrato de conta da DEGIRO (CSV ou Excel).

## 0.14.0 — 2026-12-18

- **Servidor MCP para assistentes de IA.** Em `/mcp`, um assistente como o Claude lê e muda tudo na app:
  movimentos (listar, totais, classificar, dividir, adicionar, editar, apagar), contas, categorias, regras,
  importações (CSV e Excel), definições, exportar e restaurar cópias. Cada utilizador cria as suas chaves de
  acesso em Definições › Conta › Acesso por MCP. `MCP=off` desliga-o. Ver o README.
- Se os dados mudarem fora da página (pelo MCP), a app recarrega-os sozinha e não os sobrepõe ao guardar.
- Na primeira vez que se abre a app, as categorias e regras por omissão ficam logo guardadas no servidor.

## 0.13.5 — 2026-12-18

- **Lançamento automático no merge.** Quando chega a `main` uma versão nova do `package.json`, a CI cria a
  etiqueta `vX.Y.Z`, a release no GitHub (com as notas deste ficheiro) e publica a imagem `:latest`. Cada
  push para `main` publica também `:edge`. Num PR, a CI falha se mudar a app sem subir a versão (documentação, CI e testes
  não precisam).
- `npm run release` passa a `npm run versao`: só sobe a versão e prepara o `CHANGELOG.md` no branch, sem
  commit nem etiqueta.
- Instruções para agentes: regras de branches, commits (Conventional Commits) e PRs com squash no
  `AGENTS.md`.

## 0.13.4 — 2026-12-18

- README: o roadmap passa a incluir um servidor MCP para ler e escrever qualquer coisa na app.

## 0.13.3 — 2026-12-18

- Instruções para agentes: o `CLAUDE.md` passa a `AGENTS.md`, lido pelo Claude, Codex e outros. Ganha os
  comandos (instalar, correr, testes) e explica que `npm run release` não se usa num branch.

## 0.13.2 — 2026-12-11

- Login atrás de proxy (`TRUST_PROXY=true`): o limite de tentativas passa a usar o IP que o proxy
  acrescenta (última entrada de `X-Forwarded-For`). Antes usava a primeira, que o cliente pode inventar
  para contornar o limite.
- README: o Cloudflare Tunnel passa a constar das maneiras de aceder de fora.

## 0.13.1 — 2026-12-09

- Cotações do Yahoo: a primeira maneira a tentar passa a ser a que funcionou no teste (user-agent curto,
  sem sessão). Antes, depois de cada reinício do contentor, os primeiros pedidos davam 429 até a app mudar.

## 0.13.0 — 2026-12-09

- **Movimentos › Contas junta-se ao Património.** A **Visão geral** passa a ter tudo o que estava em Contas:
  as contas todas, por tipo, com os botões para criar e editar, a moeda base e os câmbios. Cada conta tem um
  botão **Detalhe** que abre a sua página. O endereço antigo (`#/movimentos/contas`) abre o Património.
- **Nova página das contas de investimento**:
  - em cima, um gráfico que mostra o **valor total** das posições (e o que custaram) ou só o
    **lucro/prejuízo** (realizado, não realizado e total), para o período escolhido;
  - por baixo, um gráfico de barras com a **composição da carteira** em cada data, título a título;
  - por fim, a lista de **todos os títulos**, com as caixas **Posições ativas** e **Posições fechadas**, e
    ordenação por valor, custo, L/P realizado, L/P não realizado, L/P total, rentabilidade ou nome.
  - Serve para a DEGIRO e para as contas com operações à mão (aqui o lucro realizado usa o custo médio).

## 0.12.0 — 2026-12-09

- **Abates com as categorias e a divisão de transações.** Abater um reembolso a uma despesa passa a fazer o
  mesmo que farias à mão: a entrada fica em **Transferências › De terceiros** (fluxo de terceiros) e a despesa
  fica **dividida**, com o que pagaste por ti na categoria dela e o reembolso numa parte De terceiros. Vês e
  mudas a divisão no botão da tesoura, e **Desfazer** repõe as duas como estavam. Os abates feitos na 0.10 e
  0.11 passam para este formato sozinhos.
- Em qualquer divisão, uma parte em **Transferências › De terceiros** conta como fluxo de terceiros e uma em
  **Transferências › Internas** como transferência própria: nenhuma conta como despesa ou rendimento.
- O menu **Gastos** passa a **Despesas** (`#/despesas`).
- O menu **Investimentos** passa a **Património** (`#/patrimonio`), com uma **Visão geral** (património
  líquido, evolução, a lista dos investimentos e bens e as posições por conta) e uma **sub-aba por cada conta
  de investimento e cada bem**, com o valor, as posições ou os valores registados e a evolução do valor. A
  conta da DEGIRO mostra lá as posições, as cotações e o lucro realizado e não realizado. Os endereços antigos
  continuam a funcionar.

## 0.11.0 — 2026-12-09

- **Definições › Cotações** (administrador): o registo dos últimos pedidos ao Yahoo Finance (hora, tipo,
  resposta, tempo, e o detalhe do Yahoo quando falha) e o botão **Testar ligação ao Yahoo**, que experimenta
  várias maneiras de pedir uma cotação conhecida e mostra qual funciona. Os pedidos que falham também
  aparecem nos logs do contentor, com o prefixo `[yahoo]`.
- Quando uma maneira de pedir falha com 429, a app experimenta outras (outro user-agent, sem sessão) e fica
  com a que resultar.
- A pausa depois de um 429 passa de 10 para 5 minutos, e «Atualizar cotações» passa por cima dela se já
  passou um minuto.

## 0.10.1 — 2026-12-09

- **Cotações do Yahoo: menos recusas «429 (demasiados pedidos)».** O servidor abre uma sessão como a do
  yfinance (cookie de `fc.yahoo.com` e o «crumb»), faz um pedido de cada vez com um pequeno intervalo e, num
  429, tenta de novo mais duas vezes noutro servidor do Yahoo. Se mesmo assim o Yahoo recusar, pára 10
  minutos em vez de insistir (o que só prolongava o bloqueio).
- A mensagem das posições sem preço junta os erros iguais, em vez de repetir o mesmo para cada posição.

## 0.10.0 — 2026-12-09

- **Abater um reembolso a uma despesa.** Pagaste 100 € de jantar e um amigo devolveu-te 50 € por MB WAY?
  Em Movimentos, carrega em **Abater** na entrada dos 50 € e escolhe a despesa (aparecem primeiro as de
  datas mais próximas). A despesa fica dividida: 50 € continuam despesa (na categoria que tinha) e 50 €
  passam a fluxo de terceiros, tal como a entrada, que deixa de contar como rendimento. Os saldos das
  contas não mudam. Podes abater várias entradas na mesma despesa (até ao valor dela) e **Desfazer** a
  qualquer momento.

## 0.9.0 — 2026-12-09

- **Cotações automáticas das posições da DEGIRO pelo Yahoo Finance**, sem chave. O servidor usa os mesmos
  endpoints que a biblioteca Python yfinance e encontra o símbolo de cada posição pelo ISIN, preferindo a
  bolsa onde compraste (ou uma na mesma moeda). Se escolher mal, escreve o símbolo certo na coluna Símbolo
  (há uma lista com as alternativas). As cotações vêm sozinhas quando abres a app e com «Atualizar cotações».
- **Lucro não realizado ao longo do tempo.** Com o histórico diário de preços, o gráfico de Investimentos
  passa a «Lucro realizado e não realizado»: o realizado das vendas, o não realizado das posições abertas em
  cada dia (valor de mercado menos o custo, por FIFO) e o total. Nos períodos (1 M, YTD, 1 A…) conta o que
  se ganhou ou perdeu desde o início do período. Os desdobramentos de ações e os câmbios do dia (USD, GBP…)
  entram nas contas.
- O património no Resumo e em Contas usa o valor de mercado das posições da DEGIRO em cada mês, em vez do
  capital investido.
- **Cache no servidor** (`DATA_DIR/cache/yahoo`): o histórico pede-se uma vez e depois só os dias novos, no
  máximo de 6 em 6 horas (`YAHOO_TTL_HOURS`). Se o Yahoo falhar (é uma API não oficial), usa-se o que está
  em cache e a app avisa; sem nada em cache, podes escrever o preço à mão. `YAHOO=off` desliga tudo.
- O CSV da DEGIRO passa a guardar também a bolsa de referência (para importações novas).
- A Alpha Vantage fica para as cotações de outros ativos (cripto, metais, câmbios).

## 0.8.0 — 2026-12-06

- **Contas mais simples: uma conta, um tipo.** Escolhes o tipo primeiro, e a conta só mostra o que faz
  sentido para ele:
  - **Dinheiro** (conta à ordem, poupança, carteira física): o saldo dos movimentos.
  - **Investimento** (corretora, PPR, cripto, ouro): as posições, pelas operações de compra e venda ×
    cotação, mais o dinheiro parado na conta. Conta tudo como investimento.
  - **Bem** (casa, carro, terreno): o valor que registas em datas, com histórico.
  - **Dívida**: o **cartão de crédito** vive dos movimentos (importa-se o extrato como o de um banco; as
    compras são despesa e o pagamento a partir do banco é transferência própria); os **empréstimos**
    (crédito habitação, pessoal, automóvel) vivem do capital em dívida que registas em datas.
- **Empréstimo ligado a um bem:** liga o crédito habitação à casa e a casa mostra quanto é teu (o valor
  menos a dívida).
- Em Contas, as contas aparecem agrupadas por Liquidez, Investimentos, Bens e Dívidas, com o total de cada grupo.
- O separador Investimentos mostra só as posições das contas de investimento.
- As contas da 0.7 passam sozinhas: uma conta com movimentos e títulos divide-se em «Nome» (Dinheiro) e
  «Nome · investimentos»; cada imóvel, bem ou dívida registado com valores passa a ser uma conta própria
  (ou fica na mesma conta, se era a única coisa lá dentro).

## 0.7.0 — 2026-12-06

- **Contas e ativos refeitos, sem tipos repetidos.** Uma conta é só *onde* está o dinheiro (banco,
  corretora, carteira, cofre…); dentro dela há **posições**, cada uma de uma classe:
  - **Dinheiro**: o saldo dos movimentos (extratos ou movimentos à mão).
  - **Títulos, cripto e metais**: quantidade × cotação, a partir das **operações de compra e venda**
    (data, quantidade, preço e comissão). Não deixa vender mais do que tens.
  - **Imóveis e outros bens**: valores que registas em datas, com histórico.
  - **Dívidas** (crédito habitação, empréstimos): contam como património **negativo**.
- **Escolhes o ícone e a cor** de cada conta: 38 ícones e 12 cores, que acompanham o tema claro e escuro.
- **Várias moedas.** Cada conta e cada ativo têm moeda; o euro é a moeda base por omissão e pode mudar-se
  em Movimentos › Contas. Os câmbios atualizam-se com «Atualizar cotações» ou escrevem-se à mão. Os
  movimentos de contas noutra moeda mostram o valor original e entram nos totais já convertidos.
- **Património líquido** no Resumo e em Contas, dividido em Liquidez, Investimentos, Bens e Dívidas, com o
  gráfico mensal por grupo e a linha do líquido.
- As contas da 0.6 passam sozinhas: os tipos antigos viram ícone e cor, as quantidades viram uma operação
  «Saldo inicial», e os valores à mão viram posições de imóvel ou outro bem com o mesmo histórico.
- Servidor: as cotações aceitam pares de moedas `DE/PARA` (por exemplo `BTC/EUR`, `USD/EUR`).

## 0.6.0 — 2026-12-05

- **Contas**, em Movimentos › Contas: bancos, corretoras, carteira física, cripto (carteiras ou corretoras),
  imobiliário, ouro e metais, e outros bens. Cada conta tem um tipo e uma forma de calcular o valor:
  - **Saldo dos movimentos**: o saldo que vem no extrato ou, sem ele, o saldo inicial mais os movimentos.
  - **Valor à mão**: registas o valor em datas (por exemplo uma casa) e fica o histórico.
  - **Quantidade × cotação**: cripto, ouro em gramas ou onças, ações fora da DEGIRO. O botão «Atualizar
    cotações» vai buscar o preço em euros à Alpha Vantage, e cada atualização fica no histórico.
  - **Posições da DEGIRO**: o valor das posições abertas do separador Investimentos.
- As contas que já existiam passam sozinhas: cada nome de conta dos extratos vira uma conta de banco e a
  DEGIRO uma corretora. Podes mudar o nome e o tipo, ligar vários nomes de extrato à mesma conta, juntar
  duas contas, ou arquivar uma para a tirar do património. As regras com «Conta é…» continuam a funcionar
  com o nome antigo e o novo.
- **Movimentos à mão**: em contas que vão pelo saldo dos movimentos (por exemplo a carteira física) há um
  botão «+ Movimento». Um levantamento registado como «Transf. própria» fica emparelhado com a saída do banco.
- **Património** no Resumo (no lugar de «Saldo nas contas»), com o total por liquidez, investimentos e bens,
  e um gráfico da evolução mês a mês em Movimentos › Contas. O separador Investimentos mostra também o valor e
  o peso de cada conta de investimento ou bem.
- Ícones SVG em toda a app no lugar de emojis e símbolos de texto: tipos de conta, dividir, apagar (lixo),
  tirar filtros, ordenar, abrir e fechar, mover regras, avisos, sucesso e erro, reaplicar regras e IA.
- No canto da app, ao lado da versão, aparece o código do build (o commit de onde a imagem foi feita).
  Muda em cada imagem publicada, por isso dá para ver se o Unraid já atualizou.
- «Investido» passa a contar só as transferências próprias sem par que saem ou entram em contas de banco,
  para que um levantamento para a carteira física não pareça dinheiro investido.

## 0.5.0 — 2026-12-05

- Categorias reorganizadas. Quem já tem dados passa automaticamente (regras, movimentos e divisões);
  para separar movimentos antigos que estavam juntos (por exemplo telecom e streaming) usa «Reaplicar
  todas as regras» em Movimentos › Regras.
  - Rendimento: **Salário** (Ordenado, Subsídios, Prémios), **Trabalho extra** (Recibos verdes, Vendas),
    **Investimentos** (Juros, Dividendos, Rendas), **Estado** (Reembolso de IRS, Prestações sociais) e
    **Outros rendimentos** (Presentes, Depósitos, Não identificado).
  - Despesas: **Casa**, **Alimentação** (com Entregas à parte dos Restaurantes), **Transportes**,
    **Saúde**, **Compras** (Roupa, Casa e bricolage, Eletrónica, Online), **Lazer e hobbies** (Streaming e
    media, Música, Videojogos, Jogos de mesa e cartas, Apostas, Tabaco e substâncias, Viagens, Saídas,
    Desporto, Outros hobbies), **Animais**, **Pessoal** (Educação, Doações, Presentes) e **Finanças e
    Estado** (Comissões bancárias, Seguros, Impostos e taxas).
  - **Transferências** fica com **Internas** (entre contas tuas) e **De terceiros** (de e para outras
    pessoas). A antiga categoria «Terceiros» junta-se a De terceiros; o tipo de cada movimento (neutro ou
    pelo sinal) mantém-se.
- Regras por defeito: as que juntavam coisas diferentes foram divididas, e há regras novas para o
  reembolso do IRS, apostas (Betclic, Placard, Santa Casa…), tabacarias, música (Discogs, Bandcamp),
  ginásios, clínicas e seguros de saúde.
- **Repor predefinidas**: em Movimentos › Categorias, «Repor categorias predefinidas» volta à lista
  original (as tuas que ainda estiverem em uso ficam). Em Regras, «Repor regras predefinidas» troca todas
  as regras pelas originais; «Juntar regras predefinidas» continua a acrescentá-las no fim.
- **Exportar movimentos** em CSV ou Excel, só com o que está filtrado no ecrã: data, conta, descrição,
  notas, categoria, subcategoria, tipo e valor, do mais antigo para o mais recente. Os movimentos
  divididos aparecem numa linha por parte. O Excel vem com datas e valores como números e filtros nas
  colunas; o CSV usa `;` e vírgula decimal, como o Excel português espera.
- A versão no canto passa a ser um link: «Mealheiro vX.Y.Z» abre as novidades (este ficheiro) e o ícone
  abre o código no GitHub. Há uma secção nova **Definições › Sobre** com a versão e os links para o
  código, as novidades, o roadmap, reportar um problema e a licença.
- Navegação nova: à esquerda o que se vê (Resumo, Rendimentos, Gastos, Investimentos) e à direita o que
  se gere (Movimentos, Importar e as Definições no ícone ⚙). No telemóvel passa a ser uma barra em baixo.
- Páginas novas **Rendimentos** e **Gastos**, com o detalhe por categoria que estava no Resumo, os
  maiores gastos e o rendimento de cada mês comparado com a média.
- O **Resumo** fica com os números principais e o gráfico.
- Categorias e Regras passam para **Movimentos**, os Formatos de importação para **Importar** e a chave
  das cotações para **Investimentos**. As Definições ficam só com Aparência, IA, Dados, Conta e Utilizadores.
- Cada página tem o seu endereço (por exemplo `#/movimentos/regras`), por isso o botão voltar do
  browser e os favoritos funcionam.

## 0.4.0 — 2026-12-05

- Gráfico principal: o eixo pode mostrar anos, meses, semanas ou dias.
- As barras de rendimento e gastos dividem-se por subcategoria (ou categoria) em tons da cor escolhida;
  cada uma pode ser escondida ou mostrada, e a lista de movimentos acompanha.
- Definições passam para um ícone no canto superior direito.
- Sistema de versões: número da versão no canto da app, `CHANGELOG.md` e `npm run release`.

Antes desta versão o projeto não tinha números de versão.
