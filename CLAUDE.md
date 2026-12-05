# Mealheiro — notas para o Claude

- A app e a documentação estão em português de Portugal.
- **Versão: sobe sempre.** Cada mudança que vai para `main` (cada PR) sobe a versão em `package.json`
  e passa as notas de «## Por lançar» para `## X.Y.Z — AAAA-MM-DD` no `CHANGELOG.md`.
  Novidades sobem o número do meio (0.6.0 → 0.7.0), só correções sobem o último (0.6.0 → 0.6.1).
  A versão aparece no canto da app e é assim que o dono vê se o Unraid já atualizou.
  Não cries a etiqueta `vX.Y.Z` num branch: a etiqueta publica a imagem Docker, e cria-se depois do merge
  (`git tag -a vX.Y.Z -m "Versão X.Y.Z"` no commit de `main`, e `git push --follow-tags`).
- Testes: `npm test`.
