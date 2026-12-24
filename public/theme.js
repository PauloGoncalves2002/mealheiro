// Aparência: estilo, modo (claro, escuro ou automático), preto OLED e largura do conteúdo.
// Corre no <head>, antes de a página ser desenhada, para não haver um "flash" com as cores erradas.
// A escolha fica neste browser (localStorage) e a app também a guarda na conta (settings.ui).
(function () {
  'use strict';
  var KEY = 'mealheiro_ui';
  // Estilos: só mudam variáveis CSS (cores, cantos, letra, espaços); a estrutura da app é a mesma em todos.
  // [id, nome, frase, [fundo, superfície, destaque, rendimento, despesa] no claro, idem no escuro]
  var STYLES = [
    ['calmo', 'Calmo', 'Cartões brancos arredondados, azul e laranja', ['#F4F5F8', '#FFFFFF', '#2563EB', '#2563EB', '#E8772E'], ['#0E1116', '#161B22', '#6B9BFF', '#6B9BFF', '#F2954B']],
    ['tecnico', 'Técnico', 'Cantos retos, linhas finas, números alinhados', ['#FFFFFF', '#FFFFFF', '#0F766E', '#0F766E', '#B45309'], ['#0A0C0F', '#0A0C0F', '#2DD4BF', '#2DD4BF', '#F59E0B']],
    ['arrojado', 'Arrojado', 'Barra verde-escura, lima e números grandes', ['#EEF1EA', '#FFFFFF', '#123528', '#1F6F5B', '#E57A2E'], ['#0B110E', '#131C17', '#C8F25A', '#5FD3B2', '#F49A55']],
    ['papel', 'Papel', 'Creme, serifa e terracota, como um relatório', ['#F7F3EC', '#FFFDF8', '#9A3412', '#2F4B7C', '#C2410C'], ['#17140F', '#1F1B15', '#F0A070', '#8FB0E8', '#F08A5A']],
    ['nordico', 'Nórdico', 'Quase sem bordas, cinzentos e um só roxo', ['#FFFFFF', '#F7F7F8', '#6D28D9', '#27272A', '#8B5CF6'], ['#09090B', '#131316', '#A78BFA', '#E4E4E7', '#A78BFA']],
    ['vivo', 'Vivo', 'Pastel, com cada indicador na sua cor', ['#F6F4FF', '#FFFFFF', '#5B47E0', '#5B47E0', '#F2645A'], ['#120F24', '#1B1736', '#9C8FFF', '#9C8FFF', '#FF8A80']],
  ];
  // Largura máxima do conteúdo (a barra lateral não conta): normal 1120 px, média 1440 px, total.
  var WIDTHS = [['normal', 'Normal', '1120 px: portáteis e leitura confortável'], ['media', 'Média', '1440 px: monitores de 24 a 27 polegadas'], ['total', 'Total', 'Toda a largura: ecrãs ultra-largos e tabelas grandes']];
  // Cores que se podem mudar (Definições › Aparência › Cores). Cada estilo traz as suas; as mudadas guardam-se
  // por estilo e por modo em cores[estilo][light|dark][chave], só as que foram mudadas.
  var COLORS = [['s1', '--s1', 'Destaque', 'Botões, aba ativa e ligações'], ['ci', '--ci', 'Rendimento', 'Barras e categorias de rendimento'],
    ['ce', '--ce', 'Despesas', 'Barras e categorias de despesa'], ['cv', '--cv', 'Investido', 'Dinheiro posto nos investimentos'],
    ['cb', '--cb', 'Saldo', 'Linha do saldo no gráfico'], ['good', '--good', 'Valores positivos', 'Lucros e entradas'],
    ['bad', '--bad', 'Valores negativos', 'Prejuízos e saídas'], ['sb', '--sb', 'Barra lateral', 'Fundo da barra lateral'],
    ['sbact', '--sb-act', 'Entrada ativa', 'Destino aberto na barra lateral']];
  // Línguas (as traduções estão em server/lang). O servidor escolhe os textos pelo cookie; na conta fica em ui.lang.
  var LANGS = [['pt', 'Português'], ['en', 'English']], COOKIE = 'mealheiro_lang';
  var LOGO = window.MealheiroLogo;
  var DEF = { mode: 'auto', estilo: 'calmo', oled: false, wide: 'normal', cores: {} };
  var HEX = /^#[0-9a-fA-F]{6}$/;
  function cleanCores(c) {
    var out = {};
    if (!c || typeof c !== 'object') return out;
    STYLES.forEach(function (s) {
      var e = c[s[0]]; if (!e || typeof e !== 'object') return;
      ['light', 'dark'].forEach(function (m) {
        var o = e[m]; if (!o || typeof o !== 'object') return;
        COLORS.forEach(function (k) { if (HEX.test(o[k[0]] || '')) { out[s[0]] = out[s[0]] || {}; out[s[0]][m] = out[s[0]][m] || {}; out[s[0]][m][k[0]] = o[k[0]].toLowerCase(); } });
      });
    });
    return out;
  }
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var has = function (L, k) { return L.some(function (x) { return x[0] === k; }); };

  function clean(p) {
    p = p || {};
    // o modo largo antigo era um interruptor: ligado passa a "total"
    var w = p.wide === true ? 'total' : p.wide;
    var lg = LOGO.clean(p.logo, p.logoCor);
    return {
      mode: ['auto', 'light', 'dark'].indexOf(p.mode) >= 0 ? p.mode : DEF.mode,
      estilo: has(STYLES, p.estilo) ? p.estilo : DEF.estilo,
      oled: !!p.oled,
      wide: has(WIDTHS, w) ? w : DEF.wide,
      cores: cleanCores(p.cores),
      logo: lg.logo,
      logoCor: lg.logoCor,
      lang: has(LANGS, p.lang) ? p.lang : undefined,
    };
  }
  function get() { try { return clean(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return clean(); } }
  function isDark(p) { return p.mode === 'dark' || (p.mode === 'auto' && !!(mq && mq.matches)); }

  function apply(p) {
    p = clean(p || get());
    var h = document.documentElement, dark = isDark(p), st = STYLES.filter(function (s) { return s[0] === p.estilo; })[0];
    h.setAttribute('data-mode', dark ? 'dark' : 'light');
    h.setAttribute('data-estilo', p.estilo);
    if (dark && p.oled) h.setAttribute('data-oled', '1'); else h.removeAttribute('data-oled');
    h.setAttribute('data-wide', p.wide);
    // cores mudadas à mão: por cima das do estilo, só no estilo e modo em que foram escolhidas
    var mine = (p.cores[p.estilo] || {})[dark ? 'dark' : 'light'] || {};
    COLORS.forEach(function (k) { if (mine[k[0]]) h.style.setProperty(k[1], mine[k[0]]); else h.style.removeProperty(k[1]); });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark && p.oled ? '#000000' : (dark ? st[4][0] : st[3][0]));
    // dentro da app de telemóvel, a barra do sistema acompanha o tema
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ t: 'tema', escuro: dark, cor: meta ? meta.getAttribute('content') : '' }));
    paintSwitch(p);
    paintWide(p);
    paintLogo(p);
    paintLang();
    return p;
  }

  var pageLang = function () { return document.documentElement.lang.slice(0, 2); };
  // Põe a página na língua escolhida. Devolve true se for preciso recarregar (e false se o browser não guardar cookies).
  function syncLang() {
    var l = get().lang; if (!l || l === pageLang()) return false;
    document.cookie = COOKIE + '=' + l + ';path=/;max-age=31536000;SameSite=Lax' + (location.protocol === 'https:' ? ';Secure' : '');
    return document.cookie.indexOf(COOKIE + '=' + l) >= 0;
  }
  // na página de entrada: um botão por língua
  function paintLang() {
    var el = document.querySelector('[data-langsw]'); if (!el || el.getAttribute('data-ready')) return;
    el.className = 'modesw langsw'; el.setAttribute('role', 'radiogroup'); el.setAttribute('aria-label', 'Língua'); el.setAttribute('data-ready', '1');
    el.innerHTML = LANGS.map(function (l) { return '<button type="button" role="radio" data-l="' + l[0] + '" lang="' + l[0] + '" title="' + l[1] + '" aria-label="' + l[1] + '" aria-checked="' + (l[0] === pageLang()) + '">' + l[0].toUpperCase() + '</button>'; }).join('');
    el.addEventListener('click', function (e) { var b = e.target.closest('button[data-l]'); if (b) { set({ lang: b.getAttribute('data-l') }, true); if (syncLang()) location.reload(); } });
  }

  // logo escolhido: no separador do browser e onde houver [data-logo]
  function paintLogo(p) {
    var ic = document.querySelector('link[rel="icon"]'), els = document.querySelectorAll('[data-logo]');
    if (ic) ic.setAttribute('href', 'data:image/svg+xml,' + encodeURIComponent(LOGO.svg(p.logo, p.logoCor, { k: 0.86 })));
    for (var i = 0; i < els.length; i++) els[i].innerHTML = LOGO.svg(p.logo, p.logoCor);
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

  // botão da largura, ao lado do botão do modo de cor: cada clique passa ao nível seguinte (normal → média → total)
  var WIDE_ICON = {
    normal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6v12M16 6v12"/></svg>',
    media: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6v12M19 6v12M9 12h6"/></svg>',
    total: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6v12M21 6v12M7 12h10M10 9l-3 3 3 3M14 9l3 3-3 3"/></svg>',
  };
  function nextWide(w) { var i = WIDTHS.map(function (x) { return x[0]; }).indexOf(w); return WIDTHS[(i + 1) % WIDTHS.length][0]; }
  function paintWide(p) {
    var els = document.querySelectorAll('[data-widesw]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!el.getAttribute('data-ready')) {
        el.className = (el.className + ' modesw widesw').trim();
        el.innerHTML = '<button type="button"></button>';
        el.addEventListener('click', function () { set({ wide: nextWide(get().wide) }); });
        el.setAttribute('data-ready', '1');
      }
      var b = el.querySelector('button'), cur = WIDTHS.filter(function (x) { return x[0] === p.wide; })[0], nx = WIDTHS.filter(function (x) { return x[0] === nextWide(p.wide); })[0];
      var t = 'Largura: ' + cur[1] + '. Clica para passar a ' + nx[1].toLowerCase();
      b.innerHTML = WIDE_ICON[p.wide]; b.setAttribute('title', t); b.setAttribute('aria-label', t);
    }
  }

  if (mq) {
    var onSys = function () { var p = get(); if (p.mode === 'auto') { apply(p); window.dispatchEvent(new CustomEvent('mealheiro-ui-sys')); } };
    if (mq.addEventListener) mq.addEventListener('change', onSys); else if (mq.addListener) mq.addListener(onSys);
  }
  apply();
  document.addEventListener('DOMContentLoaded', function () { apply(); });
  window.MealheiroUI = { get: get, set: set, apply: apply, isDark: function () { return isDark(get()); }, STYLES: STYLES, syncLang: syncLang, LANGS: LANGS, WIDTHS: WIDTHS, COLORS: COLORS };
})();
