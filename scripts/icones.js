#!/usr/bin/env node
'use strict';
// Faz os ícones PNG e o favicon a partir do logo por omissão (public/logo.js). Só é preciso quando o desenho muda.
// Precisa do Playwright com o Chromium, que não é dependência do projeto: npx -y -p playwright node scripts/icones.js
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const L = require('../public/logo.js');

const root = path.resolve(__dirname, '..'), pub = (f) => path.join(root, 'public', f), mov = (f) => path.join(root, 'apps/movel/assets', f);
const [logo, cor] = [L.LOGOS[0][0], L.CORES[0][0]];
const tile = (o) => L.svg(logo, cor, o);
// uma só cor, com os olhos, as narinas e o contorno do focinho recortados (transparentes)
const silhueta = (k) => {
  const d = 50 * (1 - k), m = L.LOGOS[0][3]('#fff', '#fff" stroke="#000" stroke-width="4', '#000');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">${m}</mask><g transform="translate(${d} ${d + L.LOGOS[0][2] * k}) scale(${k})"><rect width="100" height="100" fill="#fff" mask="url(#m)"/></g></svg>`;
};
const OUT = [
  [pub('icon.png'), 256, tile()], [pub('icon-192.png'), 192, tile()], [pub('icon-512.png'), 512, tile()],
  [pub('icon-maskable.png'), 512, tile({ r: 0, k: 0.58 })],
  [mov('icon.png'), 1024, tile({ r: 0, k: 0.7 })],
  // ícone adaptativo: o Android só garante os 61% do meio
  [mov('android-icon-foreground.png'), 1024, tile({ so: true, k: 0.5 })],
  [mov('android-icon-monochrome.png'), 1024, silhueta(0.5)],
  [mov('splash-icon.png'), 512, tile()], [mov('notificacao.png'), 96, silhueta(0.92)],
];

(async () => {
  fs.writeFileSync(pub('favicon.svg'), tile({ k: 0.86 }).replace(/ (class|aria-hidden)="[^"]*"/g, '') + '\n');
  const b = await chromium.launch(), p = await b.newPage();
  for (const [f, n, svg] of OUT) {
    await p.setViewportSize({ width: n, height: n });
    await p.setContent(`<style>*{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`);
    await p.screenshot({ path: f, omitBackground: true });
    console.log(path.relative(root, f), n);
  }
  await b.close();
})();
