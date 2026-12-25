// Abates sugeridos: encontra a despesa que uma entrada de dinheiro parece reembolsar. Aqui só se fazem contas; quem abate é a
// página (abApply em app.js), e só depois de a pessoa confirmar.
//   S.settings.abNo = { idDaEntrada: 1 }  entradas em que se carregou em «Ignorar»
(function (root) {
  const SB = typeof require !== 'undefined' && typeof module !== 'undefined' ? require('./subs.js') : root.Subs;
  const A = {}, DAY = 864e5;
  A.DAYS = 45;      // dias entre a despesa e o reembolso
  A.STORE_DAYS = 90; // uma loja demora mais a devolver o dinheiro
  A.LATE = 3;       // o cartão às vezes só regista a despesa depois de o amigo já ter pago
  A.MIN = 50;       // pontos a partir dos quais se sugere

  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const REFUND = /devoluc|reembols|refund|estorno|anulac|credit voucher/;
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

  // Uma entrada pode ser um reembolso se ainda não se sabe o que é (de terceiros, sem categoria, não identificada) ou se o texto o
  // diz. Um ordenado, um dividendo ou o reembolso do IRS já têm a sua categoria e ficam de fora.
  const open = t => (t.category === 'Transferências' && t.sub !== 'Internas') || t.category === 'Outros' || (t.category === 'Outros rendimentos' && t.sub !== 'Depósitos');
  const text = t => norm([t.desc, t.counterparty, t.memo].filter(Boolean).join(' '));
  A.isEntry = t => t.amount > 0 && !t.offA && !t.nparts && !t.broker && (t.kind === 'income' || t.kind === 'pass') && (open(t) || (REFUND.test(text(t)) && t.category !== 'Estado'));

  // pontos de um par. e = { cap, total } em cêntimos: o que falta abater à despesa e o que ela custou antes de abates
  // why: 'store' (a loja devolveu), 'same' (o mesmo valor), 'part' (uma de n partes iguais), 'note' (a nota fala da loja)
  function score(b, a, e, twins) {
    const c = Math.round(b.amount * 100), d = days(a.date, b.date);
    if (c > e.cap || d < -A.LATE) return null;
    const words = a.words, refund = b.refund && words.some(w => b.text.includes(w));
    if (d > (refund ? A.STORE_DAYS : A.DAYS)) return null;
    let n = 0; for (let i = 1; i <= 6 && !n; i++) if (Math.abs(c * i - e.total) <= (i === 1 ? 0 : i)) n = i;
    const note = !refund && words.some(w => b.note.includes(w));
    if (!n && !refund && !note) return null;
    let p = n === 1 ? 60 : n === 2 ? 45 : n === 3 ? 35 : n ? 25 : 0;
    if (refund) p += 60; else if (note) p += 40;
    p += d < 0 ? 5 : d <= 2 ? 20 : d <= 7 ? 12 : d <= 14 ? 5 : d <= 30 ? 0 : -10;
    // 5, 10, 20 €… calham muitas vezes por acaso; várias pessoas a pagar o mesmo quase nunca
    if (c % 500 === 0) p -= n > 1 ? 10 : n && d > 14 ? 15 : 0;
    if (n > 2) p += 15 * Math.min(2, n - 1, twins);
    return { p, why: refund ? 'store' : n === 1 ? 'same' : note ? 'note' : 'part', n, d };
  }

  // bank = movimentos; o = { own(t): cêntimos da despesa que ainda são da pessoa, third(t): cêntimos que uma divisão já pôs em
  //   De terceiros, note(t): nota pessoal, skip: { id: 1 }, from: data }
  // Devolve [{ b, a, why, n }], uma sugestão por entrada, das mais recentes para as mais antigas
  A.suggest = function (bank, o) {
    const B = bank.filter(t => A.isEntry(t) && !(o.skip && o.skip[t.id]) && (!o.from || t.date >= o.from)).map(t => ({ t, id: t.id, date: t.date, amount: t.amount, text: text(t), refund: REFUND.test(text(t)), note: norm(o.note ? o.note(t) : '') }));
    if (!B.length) return [];
    // Quem já separou à mão a parte dos amigos, sem ligar a entrada, tem a despesa certa: abater outra vez descontava a dobrar.
    // Essa despesa não se sugere, e a entrada que lhe corresponde também não (o valor pode ter uma diferença pequena)
    const byHand = t => { const v = o.third(t) - Math.round((t.offAmt || 0) * 100); return v > 1 ? v : 0; }, hand = [];
    const min = B.reduce((m, b) => (b.date < m ? b.date : m), B[0].date), left = new Map(), E = [];
    for (const t of bank) {
      if (t.kind !== 'expense' || t.amount >= 0 || t.broker || days(t.date, min) > A.STORE_DAYS) continue;
      const h = byHand(t); if (h) { hand.push({ v: h, date: t.date }); continue; }
      const cap = o.own(t); if (cap <= 0) continue;
      left.set(t.id, cap); E.push({ t, date: t.date, total: cap + Math.round((t.offAmt || 0) * 100), words: SB.keyOf(t).split(' ').filter(w => w.length >= 4) });
    }
    // as que já foram abatidas também contam como iguais: ao confirmar uma, as outras do mesmo jantar continuam sugeridas
    const P = [], same = bank.filter(t => t.amount > 0 && (t.offA || A.isEntry(t)));
    for (const b of B) {
      const c = Math.round(b.amount * 100); if (hand.some(h => Math.abs(h.v - c) <= Math.max(1, c * 0.01) && Math.abs(days(h.date, b.date)) <= A.DAYS)) continue;
      const twins = same.filter(x => x !== b.t && Math.abs(x.amount - b.amount) < 0.011 && Math.abs(days(x.date, b.date)) <= 5).length;
      for (const a of E) { const s = score(b, a, { cap: left.get(a.t.id), total: a.total }, twins); if (s && s.p >= A.MIN) P.push({ b, a, ...s }); }
    }
    // os pares mais certos primeiro; cada entrada fica com uma despesa, e uma despesa só aceita entradas até ao que custou
    P.sort((x, y) => y.p - x.p || Math.abs(x.d) - Math.abs(y.d) || (x.b.id + x.a.t.id < y.b.id + y.a.t.id ? -1 : 1));
    const done = new Set(), out = [];
    for (const x of P) {
      const c = Math.round(x.b.amount * 100); if (done.has(x.b.id) || left.get(x.a.t.id) < c) continue;
      done.add(x.b.id); left.set(x.a.t.id, left.get(x.a.t.id) - c); out.push({ b: x.b.t, a: x.a.t, why: x.why, n: x.n });
    }
    return out.sort((x, y) => y.b.date.localeCompare(x.b.date));
  };

  root.Abates = A;
  if (typeof module !== 'undefined') module.exports = A;
})(typeof window !== 'undefined' ? window : globalThis);
