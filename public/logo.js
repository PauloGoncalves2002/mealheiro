// Logo do Mealheiro: desenhos e cores à escolha em Definições › Aparência › Logo.
// É a única fonte do desenho: a página usa-o na barra lateral, na entrada e no separador do browser, e
// scripts/icones.js faz a partir daqui os PNG da app instalada, do Unraid e da app Android.
(function (root) {
  'use strict';
  // cada desenho ocupa 100×100 e recebe a cor principal (f), a de destaque (a) e a do fundo (b);
  // dy acerta o centro ótico dentro do quadrado
  var LOGOS = [
    ['focinho', 'Focinho', -3.3, function (f, a, b) {
      return '<g fill="' + f + '"><g stroke="' + f + '" stroke-width="13" stroke-linejoin="round"><path d="M17 27 38 25 24 44z"/><path d="M83 27 62 25 76 44z"/></g><ellipse cx="50" cy="55" rx="37" ry="33"/></g>' +
        '<g fill="' + b + '"><circle cx="31" cy="46" r="4.2"/><circle cx="69" cy="46" r="4.2"/></g><ellipse cx="50" cy="63" rx="20" ry="14.5" fill="' + a + '"/>' +
        '<g fill="' + b + '"><rect x="40" y="56" width="5.5" height="14" rx="2.75"/><rect x="54.5" y="56" width="5.5" height="14" rx="2.75"/></g>';
    }],
    ['porquinho', 'Porquinho', 1.5, function (f, a, b) {
      return '<g fill="' + f + '"><ellipse cx="47" cy="56" rx="32" ry="24"/><rect x="72" y="47" width="17" height="18" rx="6"/><path d="M56 38 72 24 74 46z" stroke="' + f + '" stroke-width="5" stroke-linejoin="round"/><rect x="26" y="68" width="13" height="19" rx="4.5"/><rect x="56" y="68" width="13" height="19" rx="4.5"/></g>' +
        '<path d="M16 52C8 51 7 42 13 41" fill="none" stroke="' + f + '" stroke-width="4.5" stroke-linecap="round"/><rect x="34" y="38.5" width="21" height="5" rx="2.5" fill="' + b + '"/><circle cx="68" cy="52" r="3.2" fill="' + b + '"/><circle cx="44.5" cy="19" r="9" fill="' + a + '"/>';
    }],
    ['moeda', 'M com moeda', 0, function (f, a, b) {
      return '<path d="M19 80V29L50 62 81 29V80" fill="none" stroke="' + f + '" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="25" r="13" fill="' + a + '"/><rect x="48" y="18.5" width="4" height="13" rx="2" fill="' + b + '"/>';
    }],
    ['ranhura', 'Moeda na ranhura', -2, function (f, a, b) {
      return '<path d="M29.3 46A25 25 0 1 1 70.7 46z" fill="' + a + '"/><rect x="47.5" y="20" width="5" height="19" rx="2.5" fill="' + b + '"/><rect x="14" y="52" width="72" height="38" rx="12" fill="' + f + '"/>';
    }],
    ['barro', 'Mealheiro de barro', -0.5, function (f, a, b) {
      return '<path d="M50 11C56 11 59 15 58 19.5 57.5 22 56 23.5 56 26 74 29 86 42 86 57 86 70 77 78 68 84V86C68 88.5 66.5 90 64 90H36C33.5 90 32 88.5 32 86V84C23 78 14 70 14 57 14 42 26 29 44 26 44 23.5 42.5 22 42 19.5 41 15 44 11 50 11z" fill="' + f + '"/><rect x="35" y="39" width="30" height="6.5" rx="3.25" fill="' + b + '"/><path d="M15 61Q50 73 85 61" fill="none" stroke="' + a + '" stroke-width="6"/>';
    }],
    ['mporquinho', 'M porquinho', -2.5, function (f, a, b) {
      return '<path d="M20 80V25L50 47 80 25V80" fill="none" stroke="' + f + '" stroke-width="19" stroke-linecap="round" stroke-linejoin="round"/><circle cx="20.5" cy="51" r="3.8" fill="' + b + '"/><circle cx="79.5" cy="51" r="3.8" fill="' + b + '"/><rect x="34" y="65" width="32" height="24" rx="12" fill="' + a + '"/><g fill="' + b + '"><rect x="42.5" y="71" width="4.5" height="12" rx="2.25"/><rect x="53" y="71" width="4.5" height="12" rx="2.25"/></g>';
    }],
  ];
  // [id, nome, fundo, principal, destaque]
  var CORES = [['preto', 'Preto', '#1F1B15', '#F2EBDF', '#F0A070'], ['terracota', 'Terracota', '#9A3412', '#FFFDF8', '#F2B66D'],
    ['azul', 'Azul', '#1F63B8', '#FFFFFF', '#FFD166'], ['verde', 'Verde', '#1F5C45', '#F7F5EC', '#F0B95B']];
  var HEX = /^#[0-9a-f]{6}$/i;
  var find = function (L, k) { return L.filter(function (x) { return x[0] === k; })[0]; };
  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  function lum(h) { return rgb(h).reduce(function (s, v, i) { v /= 255; return s + (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) * [0.2126, 0.7152, 0.0722][i]; }, 0); }
  function mix(x, y, t) { x = rgb(x); y = rgb(y); return '#' + x.map(function (v, i) { return Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0'); }).join(''); }
  // uma cor à escolha só dá o fundo: o desenho fica claro ou escuro conforme contrasta mais
  function tons(cor) {
    var c = find(CORES, cor); if (c) return c.slice(2);
    if (!HEX.test(cor || '')) return CORES[0].slice(2);
    var l = lum(cor), f = 1.05 / (l + 0.05) >= (l + 0.05) / 0.06 ? '#FFFFFF' : '#1F1B15';
    return [cor, f, mix(cor, f, 0.6)];
  }
  function clean(logo, cor) { return { logo: find(LOGOS, logo) ? logo : LOGOS[0][0], logoCor: find(CORES, cor) ? cor : HEX.test(cor || '') ? cor.toLowerCase() : CORES[0][0] }; }
  // o quadrado com o desenho. o.k: tamanho do desenho (0 a 1); o.r: raio dos cantos; o.so: sem o quadrado
  function svg(logo, cor, o) {
    o = o || {}; var L = find(LOGOS, logo) || LOGOS[0], t = tons(cor), k = o.k || 0.74, d = 50 * (1 - k);
    return '<svg xmlns="http://www.w3.org/2000/svg" class="logo" viewBox="0 0 100 100" aria-hidden="true">' + (o.so ? '' : '<rect width="100" height="100" rx="' + (o.r === undefined ? 23 : o.r) + '" fill="' + t[0] + '"/>') +
      '<g transform="translate(' + d.toFixed(2) + ' ' + (d + L[2] * k).toFixed(2) + ') scale(' + k + ')">' + L[3](t[1], t[2], t[0]) + '</g></svg>';
  }
  var api = { LOGOS: LOGOS, CORES: CORES, clean: clean, tons: tons, svg: svg };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.MealheiroLogo = api;
})(typeof window === 'undefined' ? globalThis : window);
