#!/usr/bin/env node
'use strict';
// Lança uma nova versão do Mealheiro.
//   npm run release            -> 0.4.0 → 0.4.1 (correções)
//   npm run release -- minor   -> 0.4.1 → 0.5.0 (novidades)
//   npm run release -- 1.0.0   -> versão exata
// Antes da 1.0 seguimos 0.MENOR.CORREÇÃO: MENOR sobe com novidades (ou mudanças incompatíveis),
// CORREÇÃO sobe só com correções. Atualiza package.json e CHANGELOG.md (move "Por lançar" para a
// nova versão), faz commit e cria a etiqueta vX.Y.Z. O push da etiqueta publica a imagem Docker.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const pkgPath = path.join(root, 'package.json'), logPath = path.join(root, 'CHANGELOG.md');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const cur = pkg.version.split('.').map(Number), arg = process.argv[2] || 'patch';
let next;
if (/^\d+\.\d+\.\d+$/.test(arg)) next = arg;
else if (arg === 'patch') next = `${cur[0]}.${cur[1]}.${cur[2] + 1}`;
else if (arg === 'minor') next = `${cur[0]}.${cur[1] + 1}.0`;
else if (arg === 'major') next = `${cur[0] + 1}.0.0`;
else { console.error('Uso: npm run release -- [patch|minor|major|X.Y.Z]'); process.exit(1); }

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
if (git('status', '--porcelain')) { console.error('Há alterações por guardar: faz commit primeiro.'); process.exit(1); }

let log = fs.readFileSync(logPath, 'utf8');
const today = new Date().toISOString().slice(0, 10);
if (!log.includes('## Por lançar')) { console.error('CHANGELOG.md sem secção "## Por lançar".'); process.exit(1); }
log = log.replace('## Por lançar', `## Por lançar\n\n## ${next} — ${today}`);
fs.writeFileSync(logPath, log);
pkg.version = next;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

git('add', 'package.json', 'CHANGELOG.md');
git('commit', '-m', `chore: versão ${next}`);
git('tag', '-a', `v${next}`, '-m', `Versão ${next}`);
console.log(`Versão ${next} criada. Para publicar: git push --follow-tags`);
