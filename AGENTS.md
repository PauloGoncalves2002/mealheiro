# Mealheiro — regras para agentes

Regras para qualquer agente (Claude, Codex e outros). Não há `CLAUDE.md`: o Claude Code lê este ficheiro.

## Comandos

- Node.js 20 ou mais recente (a CI usa o 22).
- Instalar: `npm install --omit=optional`
- Correr: `npm start` (porta 8080, ou `PORT`).
- Testes: `npm test`. Um só ficheiro: `node --test test/parsers.test.js`.
- App de telemóvel: `npm ci` e `npm test` dentro de `apps/movel`.

Antes de dar o trabalho por acabado, corre os testes. Se mudaste a interface, abre a app no browser e vê a página, também
em largura de telemóvel: os testes não apanham problemas de aspeto.

## Git: branches, commits e PRs

- `main` é o único branch permanente e está sempre pronto a lançar. Tudo entra por PR, nunca por push direto.
- Um branch por assunto, a partir do `main` mais recente: `tipo/descricao-curta` (ex.: `feat/contas-cripto`,
  `fix/yahoo-429`). Se a ferramenta impuser um prefixo, fica `claude/tipo-descricao-curta`.
- Commits e título do PR em [Conventional Commits](https://www.conventionalcommits.org/), tipo em inglês e descrição em português:
  `feat`, `fix`, `docs`, `refactor`, `test`, `chore` (dependências, CI, arrumações). Ex.: `feat: página das contas de investimento`.
- Se dados ou configuração antigos deixarem de servir: `feat!:` ou `fix!:`, e o PR explica o que é preciso fazer.
- Merge com **squash**: o título do PR passa a ser o commit em `main`. O branch apaga-se depois do merge.
- Descrição do PR: o que mudou, que ficheiros, que verificações correste e com que resultado, e o que ficou por testar.

## Versões

Cada PR que muda a app sobe a versão. A versão aparece no canto da app, e é assim que o dono vê se o
Unraid já atualizou. PRs que só mexem em documentação, CI ou testes (`*.md`, `docs/`, `.github/`, `test/`, `apps/`)
**não** sobem a versão nem criam release; as notas, se as houver, ficam em `## Por lançar` até à próxima
versão.

1. No branch, corre `npm run versao` (só correções: 0.6.0 → 0.6.1) ou `npm run versao -- minor` (novidades:
   0.6.0 → 0.7.0). Sobe a versão no `package.json` e passa as notas de `## Por lançar` do `CHANGELOG.md`
   para uma secção nova `## X.Y.Z — AAAA-MM-DD`. Confirma as notas e faz commit no branch.
2. Se o `main` avançar entretanto (outro PR com a mesma versão), atualiza o branch e volta a subir a
   versão, em vez de fazer um commit «Merge main; versão …».

**Não se criam etiquetas à mão.** O lançamento é automático no merge (`.github/workflows/docker.yml`):

- **PR**: corre os testes e falha se mudar a app sem subir a versão do `package.json`.
- **Merge para `main`**: publica sempre a imagem `:edge`. Se a versão ainda não tem etiqueta, publica também
  `:latest`, `:X.Y.Z` e `:X.Y`, e cria a etiqueta `vX.Y.Z` e a release no GitHub com as notas do
  `CHANGELOG.md`. O Unraid segue `:latest`.

A app de telemóvel (`apps/movel`) tem versão própria: sobe-a com `npm run versao -- patch|minor` dentro dessa pasta e
escreve as notas no `CHANGELOG.md` de lá. No merge sai a release `movel-vX.Y.Z` com o APK
(`.github/workflows/movel.yml`). Se a app precisar de algo novo do servidor, sobe também a versão mínima em
`verServidor` (`apps/movel/src/ligacao.js`). O património dos widgets (`server/widget.js`), o do relatório mensal
(`server/patrimonio.js`) e o da página (`buildWallet` em `public/app.js`) têm de dar sempre o mesmo.

## A ter em conta

- O repositório é público: extratos, movimentos, chaves e moradas reais não entram em testes, exemplos nem capturas.
- O servidor não tem dependências externas. As do `package.json` são bibliotecas do browser que ele serve.
- A página grava as definições inteiras de cada vez. O servidor recusa com 409 uma gravação feita sobre dados antigos, e a
  página volta a ler tudo. Uma gravação nova a partir da página tem de passar por essa verificação
  (`server/server.js`), senão uma página aberta apaga as alterações da outra.

## Ícones: sempre SVG, nunca emojis

- Ícones de traço com `viewBox="0 0 24 24"`, sem preenchimento, `stroke="currentColor"`, `stroke-width`
  1.8, pontas e junções redondas. Segue o estilo dos ícones da navegação (`IC` em `public/app.js`) e dos
  tipos de conta (`ACC_TYPES`).
- A cor vem de `currentColor` ou das variáveis do tema.
- Dentro de `<option>` não há SVG: aí fica só o texto.
- Antes de acrescentar ícones novos, mostra uma pré-visualização ao dono para ele escolher.

## Avisos

A central (`server/alerts.js`) trata do envio, do silêncio, das repetições e do histórico. Para juntar um tipo de aviso:

1. Acrescenta uma entrada em `server/avisos-tipos.js`: textos, opções, `run` (o que mudou desde a última vez), `say` (o que se lê) e `sample`. O cabeçalho
   do ficheiro explica cada campo. A página, a validação das opções, o MCP e a app de telemóvel usam essa descrição, sem mais nada.
2. Se precisar de dados que ainda não estão em `c`, junta-os em `checkTypes` (`server/alerts.js`) como `needs`, com um limite de pedidos.
3. À primeira vez, `run` recebe `state` a `null` e não avisa: só toma nota. Cada coisa avisa uma vez.
4. Põe as traduções em `server` no `en.json`. `test/avisos-tipos.test.js` diz as que faltam. Junta lá também um teste de quando avisa.

O que acontece noutra parte do servidor (como ligar um telemóvel) manda-se com `alerts().push(u, tipo, evento)`.

## Língua

O código da app, a documentação e os commits estão em português de Portugal. A página também aparece em inglês.

- Escreve os textos em português no código, como sempre: não há funções de tradução. O servidor troca-os ao entregar a página
  (`server/i18n.js`), com o dicionário `server/lang/en.json`.
- Depois de criar ou mudar um texto, corre `node --test test/i18n.test.js`. O teste diz que textos faltam e onde pô-los:
  - `text`: textos da página. `{0}`, `{1}` são os valores que o código põe lá dentro, e podem mudar de ordem. Se a mesma palavra
    tiver duas traduções, junta à chave o texto que vem antes no código: `amt>Valor`. Uma palavra só, em minúsculas e sozinha entre
    plicas, pode ser um código da app, por isso só se traduz com plicas na chave: `'dia'`.
  - `server`: mensagens da API e avisos.
  - `report`: textos do relatório mensal (`server/relatorio.js`). O teste `test/relatorio.test.js` diz os que faltam.
  - `names`: nomes que também ficam guardados (categorias por defeito, dados da Super Tabela, camadas do gráfico). Os dados ficam em
    português e `public/nomes.js` troca só o que se vê. `frames` são as frases à volta deles, como `Hide {}`.
  - `skip`: o que parece texto mas não se traduz.
- O teste não apanha palavras soltas em minúsculas. Vê a página nas duas línguas.
- Entre `// i18n:off` e `// i18n:on` nada se traduz (categorias e regras por defeito, que são dados).
- Para juntar uma língua: cria `server/lang/<código>.json` com as mesmas chaves e junta-a a `LANGS` em `public/theme.js`.
- Números, fórmulas, ficheiros do IRS, ferramentas MCP e a app de telemóvel ficam em português.
