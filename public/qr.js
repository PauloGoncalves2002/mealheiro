// Código QR (modo bytes, correção M, versões 1 a 10: até 213 bytes), sem dependências.
// MealheiroQR.matrix(texto) devolve as linhas de módulos (true = escuro); MealheiroQR.svg(texto) desenha-o.
(function (root) {
  'use strict';
  const EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];   // bytes de correção por bloco
  const BLOCKS = [0, [16], [28], [44], [32, 32], [43, 43], [27, 27, 27, 27], [31, 31, 31, 31], [38, 38, 39, 39], [36, 36, 36, 37, 37], [43, 43, 43, 43, 44]];
  const ALIGN = [0, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const EXP = [], LOG = [];
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
  function ecc(data, n) {
    let g = [1];
    for (let i = 0; i < n; i++) { const r = new Array(g.length + 1).fill(0); g.forEach((c, j) => { r[j] ^= c; r[j + 1] ^= mul(c, EXP[i]); }); g = r; }
    const rem = [...data, ...new Array(n).fill(0)];
    for (let i = 0; i < data.length; i++) { const f = rem[i]; if (f) g.forEach((c, j) => { rem[i + j] ^= mul(c, f); }); }
    return rem.slice(data.length);
  }
  // bits de verificação BCH dos campos de formato e de versão
  function bch(v, poly, n) { let r = v << n; const top = 31 - Math.clz32(poly); for (let i = 31 - Math.clz32(r || 1); i >= top; i = 31 - Math.clz32(r || 1)) r ^= poly << (i - top); return (v << n) | r; }
  const MASKS = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => (r * c) % 2 + (r * c) % 3, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2];

  function codewords(bytes) {
    const v = BLOCKS.findIndex((b, i) => i && b.reduce((s, n) => s + n, 0) * 8 >= 4 + (i > 9 ? 16 : 8) + bytes.length * 8);
    if (v < 1) throw new Error('Texto demasiado comprido para o código QR');
    const total = BLOCKS[v].reduce((s, n) => s + n, 0), bits = [];
    const put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); };
    put(4, 4); put(bytes.length, v > 9 ? 16 : 8); for (const b of bytes) put(b, 8);
    put(0, Math.min(4, total * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0; data.length < total; p++) data.push(p % 2 ? 0x11 : 0xec);
    let at = 0; const ds = BLOCKS[v].map(n => data.slice(at, at += n)), es = ds.map(d => ecc(d, EC[v])), out = [];
    for (let i = 0; i < Math.max(...BLOCKS[v]); i++) for (const d of ds) if (i < d.length) out.push(d[i]);
    for (let i = 0; i < EC[v]; i++) for (const e of es) out.push(e[i]);
    return { v, out };
  }

  function penalty(m) {
    const n = m.length; let p = 0, dark = 0;
    const line = (get) => {
      let run = 1, s = '';
      for (let i = 0; i < n; i++) { s += get(i) ? 1 : 0; if (i && get(i) === get(i - 1)) run++; else { if (run >= 5) p += run - 2; run = 1; } }
      if (run >= 5) p += run - 2;
      for (let i = 0; i + 11 <= n; i++) { const w = s.slice(i, i + 11); if (w === '10111010000' || w === '00001011101') p += 40; }
    };
    for (let i = 0; i < n; i++) { line(j => m[i][j]); line(j => m[j][i]); }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (m[r][c]) dark++;
      if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3;
    }
    return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  }

  function matrix(text) {
    const { v, out } = codewords(new TextEncoder().encode(text)), n = 17 + 4 * v;
    const m = Array.from({ length: n }, () => new Array(n).fill(false)), fixed = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (r, c, d) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = !!d; fixed[r][c] = true; } };
    for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const [r0, c0] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) { const d = Math.max(Math.abs(r), Math.abs(c)); set(r0 + r, c0 + c, d !== 2 && d !== 4); }
    const A = ALIGN[v], last = A[A.length - 1];
    for (const r0 of A) for (const c0 of A) if (!((r0 === 6 && (c0 === 6 || c0 === last)) || (r0 === last && c0 === 6))) for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) set(r0 + r, c0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
    const format = (mask) => {
      const f = bch(mask, 0x537, 10) ^ 0x5412, bit = (i) => (f >> i) & 1;   // correção M = 00
      for (let i = 0; i < 6; i++) { set(i, 8, bit(i)); set(8, 5 - i, bit(9 + i)); }
      set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8));
      for (let i = 0; i < 8; i++) set(8, n - 1 - i, bit(i));
      for (let i = 8; i < 15; i++) set(n - 15 + i, 8, bit(i));
      set(n - 8, 8, true);
    };
    format(0);
    if (v >= 7) { const x = bch(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const a = Math.floor(i / 3), b = n - 11 + i % 3; set(a, b, (x >> i) & 1); set(b, a, (x >> i) & 1); } }
    // dados em ziguezague, da direita para a esquerda
    let k = 0, up = true;
    for (let c = n - 1; c > 0; c -= 2, up = !up) {
      if (c === 6) c--;
      for (let i = 0; i < n; i++) for (const cc of [c, c - 1]) { const r = up ? n - 1 - i : i; if (!fixed[r][cc]) { m[r][cc] = k < out.length * 8 && !!((out[k >> 3] >> (7 - (k & 7))) & 1); k++; } }
    }
    let best = null;
    for (let q = 0; q < 8; q++) {
      format(q);
      const t = m.map((row, r) => row.map((d, c) => (fixed[r][c] ? d : d !== (MASKS[q](r, c) === 0)))), p = penalty(t);
      if (!best || p < best.p) best = { p, t };
    }
    return best.t;
  }

  // sempre preto sobre branco, com a margem de 4 módulos que os leitores pedem
  function svg(text, label) {
    const m = matrix(text), n = m.length + 8; let d = '';
    m.forEach((row, r) => row.forEach((on, c) => { if (on) d += `M${c + 4} ${r + 4}h1v1h-1z`; }));
    return `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="${label || 'Código QR'}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path fill="#000" d="${d}"/></svg>`;
  }

  const api = { matrix, svg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MealheiroQR = api;
})(typeof window !== 'undefined' ? window : globalThis);
