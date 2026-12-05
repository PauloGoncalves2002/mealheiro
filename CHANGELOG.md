# Histórico de versões

O Mealheiro segue [versões semânticas](https://semver.org/lang/pt-BR/). Enquanto estiver antes da 1.0
usa `0.MENOR.CORREÇÃO`: o número do meio sobe com novidades (que podem mudar coisas), o último só com
correções. A versão em uso aparece pequena no canto inferior direito da app.

Para lançar uma versão: `npm run release` (correções) ou `npm run release -- minor` (novidades) e depois
`git push --follow-tags`. A etiqueta `vX.Y.Z` publica a imagem Docker com essa versão.

## Por lançar

## 0.4.0 — 2026-12-05

- Gráfico principal: o eixo pode mostrar anos, meses, semanas ou dias.
- As barras de rendimento e gastos dividem-se por subcategoria (ou categoria) em tons da cor escolhida;
  cada uma pode ser escondida ou mostrada, e a lista de movimentos acompanha.
- Definições passam para um ícone no canto superior direito.
- Sistema de versões: número da versão no canto da app, `CHANGELOG.md` e `npm run release`.

Antes desta versão o projeto não tinha números de versão.
