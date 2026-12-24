// Nomes que também são dados: categorias por defeito, dados da Super Tabela, camadas do gráfico. Ficam sempre guardados em
// português, para nada mudar nos dados quando se muda de língua; aqui troca-se só o que aparece no ecrã.
// O servidor põe a lista da língua escolhida no lugar de {} (server/i18n.js). Em português fica vazia e nada disto corre.
(function () {
  'use strict';
  var N = /*nomes*/{}, has = function (k) { return Object.prototype.hasOwnProperty.call(N, k); };
  // para o que se desenha fora do HTML (canvas) e para procurar também pelo nome traduzido
  var Nome = window.Nome = function (k) { return has(k) ? N[k] : k; };
  if (!Object.keys(N).length) return;
  // frases à volta de um nome («Hide {}», «Move {} up»), da lista frames do dicionário
  var F = (/*moldes*/[]).map(function (f) { var i = f.indexOf('{}'); return [f.slice(0, i), f.slice(i + 2)]; });
  var SEP = /( › | · |\n)/;
  // «a, b, c» com todos os nomes conhecidos (um nome pode ter vírgulas lá dentro)
  function list(t) {
    if (has(t)) return N[t]; for (var i = t.lastIndexOf(', '); i > 0; i = t.lastIndexOf(', ', i - 1)) if (has(t.slice(0, i))) { var r = list(t.slice(i + 2)); if (r != null) return N[t.slice(0, i)] + ', ' + r; }
    return null;
  }
  function known(t) {
    var r = list(t), i; if (r != null) return r;
    for (i = 0; i < F.length; i++) { var a = F[i][0], b = F[i][1]; if (t.length > a.length + b.length && t.slice(0, a.length) === a && t.slice(t.length - b.length) === b && (r = list(t.slice(a.length, t.length - b.length))) != null) return a + r + b; }
    i = t.indexOf(': '); return i > 0 && has(t.slice(0, i)) ? N[t.slice(0, i)] + t.slice(i) : t;
  }
  function part(s) { var t = s.trim(); return t ? s.replace(t, function () { return known(t); }) : s; }
  function tr(s) { return SEP.test(s) ? s.split(SEP).map(part).join('') : part(s); }
  var ATTR = ['title', 'aria-label', 'placeholder', 'data-tip', 'label'], SKIP = 'script,style,textarea,[translate="no"],[contenteditable]';
  function text(n) {
    var p = n.parentNode, v = n.nodeValue, w = tr(v); if (w === v || !p || (p.closest && p.closest(SKIP))) return;
    // numa opção sem value, o texto é o valor: guarda-se antes de o mudar
    if (p.nodeName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', p.value);
    n.nodeValue = w;
  }
  function attrs(e) { for (var i = 0; i < ATTR.length; i++) { var v = e.getAttribute(ATTR[i]), w = v && tr(v); if (w !== v) e.setAttribute(ATTR[i], w); } }
  function walk(root) {
    if (root.nodeType === 3) return text(root); if (root.nodeType !== 1) return; attrs(root);
    var w = document.createTreeWalker(root, 5), n; while ((n = w.nextNode())) if (n.nodeType === 3) text(n); else attrs(n);
  }
  new MutationObserver(function (L) {
    L.forEach(function (m) { if (m.type === 'childList') m.addedNodes.forEach(walk); else if (m.type === 'characterData') text(m.target); else attrs(m.target); });
  }).observe(document.documentElement, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ATTR });
})();
