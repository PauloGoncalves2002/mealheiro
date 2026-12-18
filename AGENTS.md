# Mealheiro — regras para agentes

Regras para qualquer agente (Claude, Codex e outros). Não há `CLAUDE.md`: o Claude Code lê este ficheiro.

## Comandos

- Node.js 20 ou mais recente (a CI usa o 22).
- Instalar: `npm install --omit=optional`
- Correr: `npm start` (servidor em `server/server.js`, porta 8080 por omissão, ou `PORT`).
- Testes: `npm test`. A CI corre-os em cada PR, antes de construir a imagem Docker.

## Git: branches, commits e PRs

- `main` é o único branch permanente e tem de estar sempre pronto a lançar. Nunca fazer push direto
  para `main`: tudo entra por PR.
- Um branch por assunto, criado a partir do `main` mais recente, com o nome `tipo/descricao-curta`
  (ex.: `feat/contas-cripto`, `fix/yahoo-429`). Se a ferramenta impuser um prefixo (o Claude Code cria
  `claude/...`), fica `claude/tipo-descricao-curta`.
- Commits e título do PR no formato [Conventional Commits](https://www.conventionalcommits.org/):
  `tipo: descrição`, com o tipo em inglês e a descrição em português. Tipos: `feat` (novidade), `fix`
  (correção), `docs`, `refactor`, `test`, `chore` (dependências, CI, arrumações). Ex.:
  `feat: página das contas de investimento`.
- Alteração que parte compatibilidade (dados ou configuração antigos que deixam de servir): `feat!:` ou
  `fix!:`, e explicar no PR o que é preciso fazer.
- Merge com **squash**: o título do PR passa a ser o commit em `main`, por isso tem de seguir o formato
  acima. O branch apaga-se depois do merge.
- Na descrição do PR: o que mudou, que ficheiros, o que foi e não foi testado.

## Versões: sobem sempre

Cada PR que vai para `main` sobe a versão. A versão aparece no canto da app, e é assim que o dono vê se
o Unraid já atualizou.

1. No branch, sobe a versão à mão em `package.json`: novidades sobem o número do meio (0.6.0 → 0.7.0),
   só correções sobem o último (0.6.0 → 0.6.1).
2. No `CHANGELOG.md`, passa as notas de `## Por lançar` para uma secção nova `## X.Y.Z — AAAA-MM-DD`,
   logo abaixo. O título `## Por lançar` fica, vazio.
3. Se o `main` avançar entretanto (outro PR com a mesma versão), atualiza o branch e volta a subir a
   versão, em vez de fazer um commit «Merge main; versão …».
4. A etiqueta `vX.Y.Z` cria-se só depois do merge, no commit de `main`:
   `git tag -a vX.Y.Z -m "Versão X.Y.Z"` e depois `git push --follow-tags`. A etiqueta publica a imagem
   Docker, por isso nunca a cries num branch.

Não uses `npm run release` num branch: o script faz o commit e cria a etiqueta de uma só vez. Serve para
lançar diretamente a partir de `main`, quando a versão ainda não subiu num PR.

## Ícones: sempre SVG, nunca emojis

- Ícones de traço com `viewBox="0 0 24 24"`, sem preenchimento, `stroke="currentColor"`, `stroke-width`
  1.8, pontas e junções redondas. Segue o estilo dos ícones da navegação (`IC` em `public/app.js`) e dos
  tipos de conta (`ACC_TYPES`).
- A cor vem de `currentColor` ou das variáveis do tema.
- Dentro de `<option>` não há SVG: aí fica só o texto.
- Antes de acrescentar ícones novos, mostra uma pré-visualização ao dono para ele escolher.

## Língua

A app, a documentação e os commits estão em português de Portugal.
