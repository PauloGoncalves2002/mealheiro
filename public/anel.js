// Gráfico em anel: as partes de um total (despesas por categoria, carteira por ativo, …).
// Mostra no máximo 6 fatias; as outras, e as que mal se viam, juntam-se em «Outros». Só entram valores positivos.
(function (root) {
  'use strict';
  const A = {}, MAX = 6, MIN = 0.015, REST = 'var(--grest)', TAU = Math.PI * 2;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // items: [{ id, name, v, col?, cor?, pref?, last?, act?, actCls? }]
  //   col: cor CSS fixa; cor: nome de uma cor das contas ou etiquetas (classe c-…); pref: lugar habitual na paleta, para a mesma
  //   categoria não mudar de cor quando muda a ordem; last: vai para o fim (ex.: «Sem etiqueta»);
  //   act e actCls: atributos e classe do HTML que tornam a fatia clicável
  // min: parte mínima do total para uma fatia aparecer sozinha
  // → { L: fatias da maior para a menor, com w (0 a 1), fill e cls; tone(id): cor da linha dessa parte na lista ao lado }
  A.split = function (items, other, min = MIN) {
    const P = items.filter(x => x.v > 0).sort((a, b) => !!a.last - !!b.last || b.v - a.v), tot = P.reduce((s, x) => s + x.v, 0);
    let L = P.filter((x, i) => i < MAX && x.v / tot >= min), R = P.slice(L.length);
    if (R.length === 1 && L.length < MAX) { L = P; R = []; }
    // as cores das contas e das etiquetas só servem se forem todas diferentes
    const own = L.every(x => !x.cor) ? false : new Set(L.map(x => x.cor || '')).size === L.length, used = new Set(), slot = new Map();
    for (const x of L.filter(x => !x.col).map((x, i) => [x.pref >= 0 ? x.pref : i, x]).sort((a, b) => a[0] - b[0])) { let c = x[0] % MAX; while (used.has(c)) c = (c + 1) % MAX; used.add(c); slot.set(x[1], c); }
    L = L.map(x => ({ ...x, w: x.v / tot, cls: own && x.cor && !x.col ? 'c-' + x.cor : '', fill: x.col || (own && x.cor ? 'var(--ac)' : `var(--g${slot.get(x)})`) }));
    if (R.length) L.push({ id: null, rest: R, name: R.length === 1 ? R[0].name : other, v: R.reduce((s, x) => s + x.v, 0), w: R.reduce((s, x) => s + x.v, 0) / tot, cls: '', fill: REST });
    const by = new Map(L.filter(x => !x.rest).map(x => [x.id, x]));
    return { L, tot, tone: id => { const x = by.get(id); return x ? { cls: x.cls, fill: x.fill } : { cls: '', fill: REST }; } };
  };
  const f = n => n.toFixed(2), pt = (r, a) => f(100 + r * Math.sin(a)) + ' ' + f(100 - r * Math.cos(a));
  // caminho de uma fatia, em voltas (0 a 1) a partir do topo. A volta inteira precisa de dois arcos
  A.path = function (a, b, R = 98, r = 64) {
    if (b - a > 0.9999) return [R, r].map(q => `M${pt(q, 0)}A${q} ${q} 0 1 1 ${pt(q, Math.PI)}A${q} ${q} 0 1 1 ${pt(q, 0)}Z`).join('');
    const s = a * TAU, e = b * TAU, big = b - a > 0.5 ? 1 : 0;
    return `M${pt(R, s)}A${R} ${R} 0 ${big} 1 ${pt(R, e)}L${pt(r, e)}A${r} ${r} 0 ${big} 0 ${pt(r, s)}Z`;
  };
  // o: { mid, sub: textos do meio; aria; tip(x): texto ao passar por cima; on: id da fatia escolhida }
  A.svg = function (D, o) {
    if (!D.L.length) return '';
    let a = 0; const one = D.L.length === 1, sel = o.on != null && D.L.some(x => !x.rest && x.id === o.on), size = Math.min(25, 116 / (String(o.mid).length * 0.58));
    return `<div class="anel${sel ? ' sel' : ''}"><svg viewBox="0 0 200 200" role="img" aria-label="${esc(o.aria)}">` + D.L.map(x => {
      const b = a + x.w, p = A.path(a, b); a = b;
      return `<path d="${p}" fill-rule="evenodd" class="anp ${x.cls}${sel && x.id === o.on && !x.rest ? ' on' : ''}${x.act ? ' clk ' + (x.actCls || '') : ''}" ${x.act || ''} style="fill:${x.fill}${one ? ';stroke:none' : ''}" data-tip="${esc(o.tip(x))}"/>`;
    }).join('') + `<text x="100" y="${o.sub ? 103 : 108}" text-anchor="middle" class="anm" style="font-size:${size.toFixed(1)}px">${esc(o.mid)}</text>${o.sub ? `<text x="100" y="122" text-anchor="middle" class="ans">${esc(o.sub)}</text>` : ''}</svg></div>`;
  };
  // legenda, onde não há uma lista ao lado que já a faça
  A.legend = (D, val) => `<ul class="anl">${D.L.map(x => `<li><i class="${x.cls}" style="background:${x.fill}"></i><span>${esc(x.name)}</span><b>${val(x)}</b></li>`).join('')}</ul>`;
  root.Anel = A;
  if (typeof module !== 'undefined') module.exports = A;
})(typeof window !== 'undefined' ? window : globalThis);
