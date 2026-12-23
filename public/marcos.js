// Marcos do património: que patamares já foram atingidos, e em que dia pela primeira vez. Sem dependências.
(function (root) {
  const M = {};
  // [valor na moeda base, nome]
  M.LEVELS = [[0, 'Ponto de partida'], [5e3, 'Clube dos 5 mil'], [1e4, 'Clube dos cinco dígitos'], [25e3, 'Clube dos 25 mil'], [5e4, 'Clube dos 50 mil'], [75e3, 'Clube dos 75 mil'],
    [1e5, 'Clube dos seis dígitos'], [2e5, 'Clube dos 200 mil'], [5e5, 'Clube do meio milhão'], [1e6, 'Milionário'], [2e6, 'Multimilionário'], [5e6, 'Grande fortuna'],
    [1e7, 'Clube dos oito dígitos'], [2e7, 'Elite do património'], [3e7, 'Topo da montanha']];
  const nextDay = d => new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10), r2 = v => Math.round(v * 100) / 100;

  // accs: [{ name, at: dia => valor na moeda base (0 antes de haver dados) }]; from e to: dias AAAA-MM-DD; now: património de hoje.
  // Devolve { now, first, cur, next, progress, levels: [{ value, name, date, start, joined, below, fill }] }
  //   first     primeiro dia com valores
  //   cur, next índices do marco atual (-1 abaixo de zero) e do seguinte (null no último); progress: caminho entre os dois, 0 a 1
  //   date      primeiro dia em que o património chegou ao marco (null se nunca chegou)
  //   start     já lá estava no primeiro dia com valores: a data verdadeira é essa ou anterior
  //   joined    contas que começaram a contar nesse dia e sem as quais o marco ainda não tinha sido atingido
  //   below     foi atingido, mas hoje o património está abaixo
  //   fill      parte do caminho até ao marco seguinte já feita hoje, 0 a 1
  M.calc = function (accs, from, to, now) {
    const levels = M.LEVELS.map(([value, name]) => ({ value, name, date: null, start: false, joined: [], below: false, fill: 0 }));
    const seen = accs.map(() => false); let first = null, k = 0;
    if (!from || from > to) from = to;
    for (let d = from; d <= to && k < levels.length; d = nextDay(d)) {
      const vals = accs.map(a => a.at(d) || 0), fresh = vals.map((v, i) => !!v && !seen[i]); fresh.forEach((f, i) => { if (f) seen[i] = true; });
      if (!first) { if (!seen.includes(true)) continue; first = d; }
      const tot = d === to ? now : r2(vals.reduce((s, v) => s + v, 0));
      while (k < levels.length && tot >= levels[k].value) {
        const L = levels[k++]; L.date = d; L.start = d === first;
        const add = vals.reduce((s, v, i) => s + (fresh[i] ? v : 0), 0);
        if (!L.start && add > 0 && tot - add < L.value) L.joined = accs.filter((a, i) => fresh[i] && vals[i] > 0).map(a => a.name);
      }
    }
    let cur = -1; levels.forEach((L, i) => { if (now >= L.value) cur = i; else if (L.date) L.below = true; });
    const next = cur + 1 < levels.length ? cur + 1 : null;
    levels.forEach((L, i) => { const n = levels[i + 1]; if (n) L.fill = Math.max(0, Math.min(1, (now - L.value) / (n.value - L.value))); });
    return { now, first, cur, next, progress: next == null ? 1 : cur < 0 ? 0 : levels[cur].fill, levels };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.Marcos = M;
})(typeof self !== 'undefined' ? self : this);
