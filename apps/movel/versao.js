// Sobe a versão da app: npm run versao (correções) ou npm run versao -- minor. O versionCode do Android sai da versão.
const fs = require('node:fs');
const p = JSON.parse(fs.readFileSync('package.json', 'utf8')), a = JSON.parse(fs.readFileSync('app.json', 'utf8')), v = p.version.split('.').map(Number), que = process.argv[2] || 'patch';
if (que === 'minor') { v[1]++; v[2] = 0; } else if (que === 'patch') v[2]++; else { console.error('Usa: npm run versao [-- minor]'); process.exit(1); }
const nova = v.join('.'), codigo = v[0] * 10000 + v[1] * 100 + v[2];
const troca = (f, pares) => { let s = fs.readFileSync(f, 'utf8'); for (const [x, y] of pares) s = s.replace(x, y); fs.writeFileSync(f, s); };
troca('package.json', [[`"version": "${p.version}"`, `"version": "${nova}"`]]);
troca('package-lock.json', [[`"version": "${p.version}"`, `"version": "${nova}"`], [`"version": "${p.version}"`, `"version": "${nova}"`]]);
troca('app.json', [[`"version": "${p.version}"`, `"version": "${nova}"`], [`"versionCode": ${a.expo.android.versionCode}`, `"versionCode": ${codigo}`]]);
console.log(`${p.version} → ${nova}. Escreve as notas no CHANGELOG.md, em «## ${nova}».`);
