// Aparência: modo (claro, escuro ou automático), tema de cores, preto OLED e modo largo.
// Corre no <head>, antes de a página ser desenhada, para não haver um "flash" com as cores erradas.
// A escolha fica neste browser (localStorage) e a app também a guarda na conta (settings.ui).
(function () {
  'use strict';
  var KEY = 'mealheiro_ui';
  var THEMES = [
    ['oceano', 'Oceano', ['#257de0', '#f47230', '#8a63d2'], ['#4a9bf0', '#f0874f', '#ab8df0']],
    ['floresta', 'Floresta', ['#1f8a5b', '#e0662e', '#3f6fd1'], ['#3fbf85', '#f08a55', '#6f98f0']],
    ['ametista', 'Ametista', ['#7b4fd6', '#e0567a', '#2f8fb8'], ['#a385f5', '#f07c9a', '#4fb6dc']],
    ['coral', 'Coral', ['#e0565b', '#3f7fd6', '#d99a1f'], ['#f47d81', '#6aa2f2', '#f0b84a']],
    ['ambar', 'Âmbar', ['#c77d0a', '#3f73c4', '#2f9a8a'], ['#f0a73a', '#6e9ef0', '#4fc4b2']],
    ['grafite', 'Grafite', ['#4b5563', '#c2410c', '#0f766e'], ['#b8c0cc', '#f08a55', '#3fc0b0']],
  ];
  var DEF = { mode: 'auto', theme: 'oceano', oled: false, wide: false };
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function clean(p) {
    p = p || {};
    return {
      mode: ['auto', 'light', 'dark'].indexOf(p.mode) >= 0 ? p.mode : DEF.mode,
      theme: THEMES.some(function (t) { return t[0] === p.theme; }) ? p.theme : DEF.theme,
      oled: !!p.oled,
      wide: !!p.wide,
    };
  }
  function get() { try { return clean(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return clean(); } }
  function isDark(p) { return p.mode === 'dark' || (p.mode === 'auto' && !!(mq && mq.matches)); }

  function apply(p) {
    p = clean(p || get());
    var h = document.documentElement, dark = isDark(p);
    h.setAttribute('data-mode', dark ? 'dark' : 'light');
    h.setAttribute('data-theme', p.theme);
    if (dark && p.oled) h.setAttribute('data-oled', '1'); else h.removeAttribute('data-oled');
    if (p.wide) h.setAttribute('data-wide', '1'); else h.removeAttribute('data-wide');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? (p.oled ? '#000000' : '#131417') : '#f5f6f8');
    paintSwitch(p);
    paintWide(p);
    return p;
  }

  // muda a preferência; avisa a app (evento "mealheiro-ui") para a guardar na conta
  function set(change, quiet) {
    var p = clean(Object.assign(get(), change || {}));
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {}
    apply(p);
    if (!quiet) window.dispatchEvent(new CustomEvent('mealheiro-ui', { detail: p }));
    return p;
  }

  var MODES = [
    ['light', 'Claro', '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>'],
    ['auto', 'Automático (segue o sistema)', '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" class="fill"/></svg>'],
    ['dark', 'Escuro', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>'],
  ];
  function paintSwitch(p) {
    var els = document.querySelectorAll('[data-modesw]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!el.getAttribute('data-ready')) {
        el.setAttribute('role', 'radiogroup'); el.setAttribute('aria-label', 'Modo de cor');
        el.className = (el.className + ' modesw').trim();
        el.innerHTML = MODES.map(function (m) {
          return '<button type="button" role="radio" data-m="' + m[0] + '" title="' + m[1] + '" aria-label="' + m[1] + '">' + m[2] + '</button>';
        }).join('');
        el.addEventListener('click', function (e) { var b = e.target.closest('button[data-m]'); if (b) set({ mode: b.getAttribute('data-m') }); });
        el.setAttribute('data-ready', '1');
      }
      var bs = el.querySelectorAll('button[data-m]');
      for (var j = 0; j < bs.length; j++) bs[j].setAttribute('aria-checked', String(bs[j].getAttribute('data-m') === p.mode));
    }
  }

  // botão do modo largo, ao lado do botão do modo de cor: o conteúdo ocupa a largura toda do ecrã
  var WIDE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6v12M21 6v12M7 12h10M10 9l-3 3 3 3M14 9l3 3-3 3"/></svg>';
  function paintWide(p) {
    var els = document.querySelectorAll('[data-widesw]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!el.getAttribute('data-ready')) {
        el.className = (el.className + ' modesw widesw').trim();
        el.innerHTML = '<button type="button" aria-pressed="false">' + WIDE_ICON + '</button>';
        el.addEventListener('click', function () { set({ wide: !get().wide }); });
        el.setAttribute('data-ready', '1');
      }
      var b = el.querySelector('button');
      var t = p.wide ? 'Modo largo ligado: voltar à largura normal' : 'Modo largo: usar a largura toda do ecrã';
      b.setAttribute('aria-pressed', String(p.wide)); b.setAttribute('title', t); b.setAttribute('aria-label', t);
    }
  }

  if (mq) {
    var onSys = function () { var p = get(); if (p.mode === 'auto') { apply(p); window.dispatchEvent(new CustomEvent('mealheiro-ui-sys')); } };
    if (mq.addEventListener) mq.addEventListener('change', onSys); else if (mq.addListener) mq.addListener(onSys);
  }
  apply();
  document.addEventListener('DOMContentLoaded', function () { apply(); });
  window.MealheiroUI = { get: get, set: set, apply: apply, isDark: function () { return isDark(get()); }, THEMES: THEMES };
})();
