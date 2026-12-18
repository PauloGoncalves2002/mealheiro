#!/usr/bin/env node
'use strict';
// Sobe a versão do Mealheiro num branch, antes de abrir o PR.
//   npm run versao             -> 0.4.0 → 0.4.1 (correções)
//   npm run versao -- minor    -> 0.4.1 → 0.5.0 (novidades)
//   npm run versao -- 1.0.0    -> versão exata
// Antes da 1.0 seguimos 0.MENOR.CORREÇÃO: MENOR sobe com novidades (ou mudanças incompatíveis),
// CORREÇÃO sobe só com correções. Atualiza package.json e CHANGELOG.md (move "Por lançar" para a
// nova versão). Não faz commit nem cria a etiqueta: a etiqueta e a release saem sozinhas quando o PR
// chega a main (.github/workflows/docker.yml).
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const pkgPath = path.join(root, 'package.json'), logPath = path.join(root, 'CHANGELOG.md');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const cur = pkg.version.split('.').map(Number), arg = process.argv[2] || 'patch';
let next;
if (/^\d+\.\d+\.\d+$/.test(arg)) next = arg;
else if (arg === 'patch') next = `${cur[0]}.${cur[1]}.${cur[2] + 1}`;
else if (arg === 'minor') next = `${cur[0]}.${cur[1] + 1}.0`;
else if (arg === 'major') next = `${cur[0] + 1}.0.0`;
else { console.error('Uso: npm run versao -- [patch|minor|major|X.Y.Z]'); process.exit(1); }


let log = fs.readFileSync(logPath, 'utf8');
const today = new Date().toISOString().slice(0, 10);
if (!log.includes('## Por lançar')) { console.error('CHANGELOG.md sem secção "## Por lançar".'); process.exit(1); }
log = log.replace('## Por lançar', `## Por lançar\n\n## ${next} — ${today}`);
fs.writeFileSync(logPath, log);
pkg.version = next;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

console.log(`Versão ${next} preparada em package.json e CHANGELOG.md. Faz commit no branch e abre o PR.`);
