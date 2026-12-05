# Histórico de versões

O Mealheiro segue [versões semânticas](https://semver.org/lang/pt-BR/). Enquanto estiver antes da 1.0
usa `0.MENOR.CORREÇÃO`: o número do meio sobe com novidades (que podem mudar coisas), o último só com
correções. A versão em uso aparece pequena no canto inferior direito da app.

Para lançar uma versão: `npm run release` (correções) ou `npm run release -- minor` (novidades) e depois
`git push --follow-tags`. A etiqueta `vX.Y.Z` publica a imagem Docker com essa versão.

## Por lançar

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
