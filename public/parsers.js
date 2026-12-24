// Parsers partilhados (browser + Node). Sem dependências.
(function (root) {
  const P = {};
  const num = (s) => {
    if (s == null) return null;
    s = String(s).replace(/[€\s ]/g, '');
    if (s === '') return null;
    return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  };
  P.num = num;
  const iso = (dmy, sep) => { const [d, m, y] = dmy.split(sep); return `${y}-${m}-${d}`; };
  function hash(str) { // FNV-1a 32 bit, hex
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
  }
  P.hash = hash;

  // ---------- CSV ----------
  function splitCSV(text, delim) {
    delim = delim || ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === delim) { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(r => r.length > 1 || (r[0] || '').trim() !== '');
  }
  P.splitCSV = splitCSV;
  // separador mais provável (; , tab |) olhando para as primeiras linhas
  P.guessDelimiter = function (text) {
    const head = text.split(/\r?\n/).slice(0, 15).join('\n');
    let best = ',', n = -1;
    for (const d of [';', ',', '\t', '|']) { const c = splitCSV(head, d).reduce((a, r) => a + r.length, 0); if (c > n) { n = c; best = d; } }
    return best;
  };
  // ---------- DEGIRO: Transações e Extrato de conta (CSV, Excel e PDF, em qualquer língua) ----------
  // Os números vêm com vírgula ou ponto decimal conforme a língua da conta («-2.214,00», «-1,365.14», «1'152.00»):
  // o separador decide-se pelo ficheiro inteiro, olhando para os valores com 2 casas decimais.
  const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/, CCY_RE = /^[A-Z]{3}$/, DMY_RE = /^\d{2}-\d{2}-\d{4}$/;
  const isNumS = (s) => /^[-+]?\d[\d.,'\u2019]*$/.test(String(s == null ? '' : s).trim());
  P.dgDecimal = function (cells) {
    let dot = 0, com = 0;
    for (const c of cells) { if (typeof c !== 'string') continue; const s = c.trim(); if (/\d\.\d{2}$/.test(s) && !/,\d+$/.test(s)) dot++; else if (/\d,\d{2}$/.test(s)) com++; }
    return dot > com ? '.' : ',';
  };
  const dgNum = (v, dec) => {
    if (v == null) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v).replace(/[\s\u00a0'\u2019]/g, ''); if (s === '' || !isNumS(s)) return null;
    // cada valor decide por si quando dá: com os dois separadores, o último é o decimal; com um só, seguido de 1, 2
    // ou 4+ algarismos, é decimal. Só «1,234» ou «1.234» (3 algarismos) seguem o separador do ficheiro.
    const lc = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
    if (lc >= 0) {
      const both = s.includes(',') && s.includes('.'), tail = s.length - lc - 1, one = (s.match(/[.,]/g) || []).length === 1;
      if (both) dec = s[lc];
      else if (one && tail !== 3) dec = s[lc];
    }
    s = dec === '.' ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    const n = parseFloat(s); return isNaN(n) ? null : n;
  };
  P.dgNum = dgNum;
  // o Excel da DEGIRO traz os valores sem arredondar (2529.356): os montantes ficam com 2 casas, como no CSV
  const r2 = (v) => v == null ? v : Math.round(v * 100) / 100;
  const decs = (s) => { const m = String(s).match(/[.,](\d+)$/); return m ? m[1].length : 0; };
  // célula do Excel (Date, número ou texto) -> texto como no CSV
  const p2 = (n) => String(n).padStart(2, '0');
  function dgCell(c, isTime) {
    if (c instanceof Date && !isNaN(c)) return isTime ? p2(c.getHours()) + ':' + p2(c.getMinutes()) : p2(c.getDate()) + '-' + p2(c.getMonth() + 1) + '-' + c.getFullYear();
    if (c == null) return '';
    if (typeof c === 'number') { if (isTime && c >= 0 && c < 1) { const mn = Math.round(c * 1440); return p2(Math.floor(mn / 60)) + ':' + p2(mn % 60); } return c; }
    let s = String(c).trim(), m;
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return `${m[3]}-${m[2]}-${m[1]}`;
    if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) return p2(m[1]) + '-' + p2(m[2]) + '-' + m[3];
    return s;
  }
  // tabela (CSV ou Excel): linha do cabeçalho (a que tem a coluna ISIN) e se é de Transações ou do Extrato de conta
  P.degiroTable = function (aoa) {
    const h = (aoa || []).slice(0, 8).findIndex(r => r && r.some(c => String(c == null ? '' : c).trim().toUpperCase() === 'ISIN'));
    if (h < 0) return null;
    const hdr = aoa[h].map(c => String(c == null ? '' : c).trim()), isin = hdr.findIndex(c => c.toUpperCase() === 'ISIN');
    while (hdr.length && !hdr[hdr.length - 1]) hdr.pop();
    if (isin < 2) return null;
    return { header: h, isin, kind: hdr.length >= 15 ? 'tx' : 'acc' };
  };
  const ids = (out) => { const seen = {}; for (const t of out) { seen[t.id] = (seen[t.id] || 0) + 1; if (seen[t.id] > 1) t.id += '-' + seen[t.id]; } return out; };
  // chave para reconhecer a mesma ordem vinda de ficheiros diferentes (CSV, Excel ou PDF)
  P.degiroKey = (t) => [t.date, t.time, t.isin, t.qty, t.totalEur == null ? '' : Math.round(t.totalEur * 100)].join('|');

  // Transações: Data, Hora, Produto, ISIN, Bolsa de referência, Local de execução, Quantidade, Preço, (moeda), Valor local,
  // (moeda), Valor, [(moeda)], Taxa de câmbio, [Custo AutoFX], Custos de transação, [(moeda)], Total, [(moeda)], ID da ordem
  P.parseDegiroTable = function (aoa, opt) {
    const T = P.degiroTable(aoa); if (!T || T.kind !== 'tx') throw new Error('não é o ficheiro de Transações da DEGIRO');
    const legacy = opt && opt.legacyIds, rows = [];
    for (let i = T.header + 1; i < aoa.length; i++) {
      const r = (aoa[i] || []).map((c, j) => dgCell(c, j === 1));
      if (!DMY_RE.test(r[0]) && rows.length && (r[T.isin - 1] || '') && !r[T.isin]) { rows[rows.length - 1].r[T.isin - 1] += ' ' + r[T.isin - 1]; continue; } // nome em 2 linhas
      const filled = r.map((c, j) => c === '' ? -1 : j).filter(j => j >= 0);
      if (!DMY_RE.test(r[0]) && rows.length && filled.length === 1 && filled[0] > T.isin + 5) { const p = rows[rows.length - 1].r, j = filled[0]; p[j] = String(p[j] == null ? '' : p[j]) + r[j]; continue; } // ID da ordem partido
      if (DMY_RE.test(r[0])) rows.push({ r, raw: aoa[i] });
    }
    const dec = P.dgDecimal(rows.flatMap(x => x.r));
    const out = [];
    for (const { r, raw } of rows) {
      const I = T.isin; let q = -1; for (let j = I + 1; j < r.length; j++) if (isNumS(r[j]) || typeof r[j] === 'number') { q = j; break; }
      if (q < 0) continue;
      const n = (j) => dgNum(r[j], dec), m = (j) => r2(dgNum(r[j], dec)), old = CCY_RE.test(String(r[q + 6] || '').trim());
      const fx = old ? n(q + 7) : n(q + 6), autofx = old ? 0 : (m(q + 7) || 0), fee = m(q + 8), total = old ? m(q + 10) : m(q + 9), oid = old ? r[q + 12] : r[q + 10];
      const ex = r.slice(I + 1, q).map(String);
      const rec = {
        src: 'degiro', date: iso(r[0], '-'), time: String(r[1] || ''), product: String(r[I - 1] || '').trim(), isin: String(r[I] || '').trim(),
        refEx: ex.length > 1 ? ex[0] : '', exchange: ex.length > 1 ? ex[1] : (ex[0] || ''),
        qty: n(q), price: n(q + 1), priceCcy: String(r[q + 2] || ''), localValue: m(q + 3), valueEur: m(q + 5),
        fx: fx || null, autofx, fee: fee || 0, totalEur: total, orderId: String(oid || '').trim()
      };
      if (rec.totalEur == null || rec.qty == null) continue;
      rec.id = legacy ? 'dg-' + hash([raw[0], raw[1], raw[3], raw[6], raw[7], raw[15], raw[16]].join('|')) : 'dg-' + hash(P.degiroKey(rec));
      out.push(rec);
    }
    return ids(out);
  };
  // CSV de transações (o identificador de cada linha continua a ser o das versões anteriores, para não duplicar)
  P.parseDegiro = function (text) { return P.parseDegiroTable(splitCSV(text.replace(/^\uFEFF/, '')), { legacyIds: true }); };

  // Extrato de conta: categoria sugerida pela descrição (várias línguas). internal = movimento da própria corretora
  // (compras, vendas, câmbios, reservas), que não é rendimento nem despesa nem transferência entre contas.
  const DG_TAX = /imposto|reten[cç]|ritenuta|dividend ?tax|withholding|dividendbelasting|bronbelasting|dividendensteuer|kapitalertrag|quellensteuer|pr[eé]l[eè]vement|retenue|da[nň] z/i;
  const DG_DIV = /dividend|dividendo|capital return|kapitalr[uü]ckzahlung|rendimento de capital|distribui/i;
  const DG_INT = /\bjuros?\b|\binterest|zinsen|\brente\b|\binteresse|\binter[eé]s|int[eé]r[eê]t|[uú]rok/i;
  const DG_RES = /reserva|reservation|reservering|reservierung|prenotazione|r[eé]servation/i;
  const DG_FEE = /comiss|custo|\bcost|\bfee\b|fees|geb[uü]hr|kosten|commission|comisi|spese|frais|taxa de|\btasa\b|poplat|op[lł]at/i;
  const DG_FX = /divisa|valuta|\bfx\b|currency|c[aâ]mbio|wechsel|devise|autofx|conversion|convers[aã]o|m[eě]n/i;
  const DG_DEP = /dep[oó]sito|deposit|einzahlung|storting|ingreso|versamento|versement|vklad|wp[lł]ata/i;
  const DG_WD = /levantamento|withdrawal|auszahlung|terugstorting|retirada|prelievo|retrait|v[yý]b[eě]r|wyp[lł]ata/i;
  const DG_TRADE = /^(compra|venda|buy|sell|kauf|verkauf|koop|verkoop|venta|acquisto|vendita|achat|vente|n[aá]kup|prodej|kupno|sprzeda)\b|@/i;
  const DG_MOVE = /sweep|flatex|fundo monet|money ?market|geldmarkt|geldmarktfonds|overboeking|[uü]berweisung|transfer|transfer[eê]ncia|trasferimento|transferencia|virement|cash|caixa|split|fus[aã]o|merger|spin|isin change|mudan[cç]a de isin/i;
  P.degiroAccHint = function (desc, amount, oid) {
    const d = String(desc || '');
    const H = (c, s, k, internal) => ({ category: c, sub: s, kind: k, ...(internal ? { internal: true } : {}) });
    if (DG_TAX.test(d)) return H('Finanças e Estado', 'Impostos e taxas', 'expense');
    if (DG_DIV.test(d)) return H('Investimentos', 'Dividendos', 'income');
    if (DG_INT.test(d)) return amount >= 0 ? H('Investimentos', 'Juros', 'income') : H('Finanças e Estado', P.MARGIN, 'expense');
    if (DG_RES.test(d)) return H('Transferências', 'Internas', 'transfer', true);
    if (DG_TRADE.test(d)) return H('Transferências', 'Internas', 'transfer', true);
    if (DG_FEE.test(d)) return H('Finanças e Estado', 'Comissões bancárias', 'expense');
    if (DG_FX.test(d)) return H('Transferências', 'Internas', 'transfer', true);
    if (DG_DEP.test(d) || DG_WD.test(d)) return H('Transferências', 'Internas', 'transfer');
    if (DG_MOVE.test(d) || oid) return H('Transferências', 'Internas', 'transfer', true);
    return null;
  };
  // Juros que uma corretora cobra pelo dinheiro emprestado (margem). Vale para qualquer conta de investimento (t.broker) e para as
  // linhas com categoria sugerida pelo leitor, que antes iam para «Comissões bancárias». c = classificação automática; devolve
  // o próprio c se não houver nada a mudar. Uma regra do utilizador que apanhe o movimento ganha.
  P.MARGIN = 'Juros da margem';
  P.marginClass = function (t, c) {
    if (!(t.amount < 0) || t.isin || !(t.hint || t.broker) || !DG_INT.test(t.desc || '') || DG_TAX.test(t.desc) || DG_DIV.test(t.desc)) return c;
    if (t.hint ? c.sub !== 'Comissões bancárias' : c.category !== 'Outros' || c.sub !== 'Sem categoria') return c;
    return { ...c, category: t.hint ? c.category : 'Finanças e Estado', sub: P.MARGIN, kind: 'expense' };
  };
  // movimento interno da corretora: marcado ao importar, ou uma ordem (tem id de ordem) classificada como transferência
  P.brokerInternal = t => t.kind === 'transfer' && !!((t.hint && t.hint.internal) || (t.src === 'dgacc' && t.orderId));
  // Pares de transferências próprias: a saída de uma conta e a entrada do mesmo valor noutra, até 4 dias depois ou antes.
  // Junta o maior número de pares possível, a começar pelas datas mais próximas: se o mesmo valor passa por três contas
  // no mesmo dia (A → B → corretora), uma escolha à primeira deixaria duas sem par. Devolve {id: movimento do outro lado}.
  P.pairTransfers = function (rows) {
    const cents = t => Math.round(t.amount * 100), gap = (a, b) => Math.abs(Date.parse(a.date) - Date.parse(b.date)) / 864e5;
    const tr = rows.filter(t => t.kind === 'transfer' && !P.brokerInternal(t) && cents(t)), partner = {}, inBy = {};
    for (const t of tr) if (t.amount > 0) (inBy[cents(t)] || (inBy[cents(t)] = [])).push(t);
    const outs = tr.filter(t => t.amount < 0);
    const near = new Map(outs.map(o => [o, (inBy[-cents(o)] || []).filter(i => i.account !== o.account && gap(i, o) <= 4).sort((a, b) => gap(a, o) - gap(b, o))]));
    const link = (o, i) => { partner[o.id] = i; partner[i.id] = o; };
    for (let days = 0; days <= 4; days++) {
      // uma entrada já ocupada pode mudar de par, se a saída que a tinha encontrar outra
      const place = (o, seen) => {
        for (const i of near.get(o)) {
          if (gap(i, o) > days) break;
          if (seen.has(i.id)) continue;
          seen.add(i.id);
          if (!partner[i.id] || place(partner[i.id], seen)) { link(o, i); return true; }
        }
        return false;
      };
      for (const o of outs) if (!partner[o.id]) place(o, new Set());
    }
    // DEGIRO: um levantamento aparece como saída, estorno e nova saída; o estorno anula uma das saídas
    const wd = tr.filter(t => t.src === 'dgacc' && !partner[t.id] && /withdrawal|levantamento/i.test(t.desc || ''));
    for (const i of wd.filter(t => t.amount > 0)) {
      const o = wd.filter(x => x.amount < 0 && !partner[x.id] && x.account === i.account && cents(x) === -cents(i) && gap(x, i) <= 4).sort((a, b) => gap(a, i) - gap(b, i))[0];
      if (o) link(o, i);
    }
    return partner;
  };
  // Transferência sem par numa data em que ainda não há extrato de alguma das outras contas: o outro lado pode estar aí,
  // e não há nada para corrigir. first = {conta: data do primeiro movimento importado}.
  P.beforeStatements = (t, first) => Object.keys(first).some(k => k !== t.account && first[k] > t.date);
  // linhas já separadas -> movimentos. Valores noutra moeda passam para a moeda principal da conta com o câmbio
  // da DEGIRO mais próximo (do mesmo ficheiro); o saldo só conta nas linhas na moeda principal.
  function dgAccRows(list, account) {
    const cnt = {}; for (const x of list) if (x.balCcy) cnt[x.balCcy] = (cnt[x.balCcy] || 0) + 1;
    const home = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || (b === 'EUR') - (a === 'EUR'))[0] || 'EUR';
    // câmbios do ficheiro: na linha da moeda estrangeira ou (extratos antigos) na linha em moeda principal à mesma hora
    const rates = list.filter(x => x.fx > 0 && x.ccy !== home).map(x => ({ ccy: x.ccy, date: x.date, fx: x.fx }));
    for (const x of list) if (x.fx > 0 && x.ccy === home) { const o = list.find(y => y.ccy && y.ccy !== home && y.date === x.date && y.time === x.time); if (o) rates.push({ ccy: o.ccy, date: x.date, fx: x.fx }); }
    const out = [], n = list.length;
    list.forEach((x, i) => {
      if (!x.amount || !x.ccy) return; // linhas só com saldo, ou de 0,00 (juros a zero)
      const desc = [x.desc, x.product].filter(Boolean).join(' · ').replace(/\s+/g, ' ').trim();
      const rec = { src: 'dgacc', account: account || 'DEGIRO', date: x.date, time: x.time || '', desc, product: x.product || '', isin: x.isin || '', order: n - i };
      if (x.valueDate) rec.valueDate = x.valueDate;
      if (x.oid) rec.orderId = x.oid;
      if (x.ccy === home) { rec.amount = x.amount; if (x.balCcy === home && x.balance != null) rec.balance = x.balance; }
      else {
        rec.ccyOrig = x.ccy; rec.amountCcy = x.amount; rec.noBal = true;
        let best = null; for (const r of rates) if (r.ccy === x.ccy && (!best || Math.abs(Date.parse(r.date) - Date.parse(x.date)) < Math.abs(Date.parse(best.date) - Date.parse(x.date)))) best = r;
        if (x.fx > 0) best = { fx: x.fx };
        if (best) rec.amount = Math.round(x.amount / best.fx * 100) / 100; else { rec.amount = x.amount; rec.needFx = true; }
      }
      const h = P.degiroAccHint(x.desc, x.amount, x.oid); if (h) rec.hint = h;
      rec.id = 'da-' + hash([x.date, x.time, x.ccy, x.amount, x.balance == null ? '' : x.balance].join('|'));
      out.push(rec);
    });
    return { rows: ids(out), home };
  }
  // Extrato de conta em CSV ou Excel: Data, Hora, [Data valor], Produto, ISIN, Descrição, Câmbio, (moeda), Variação, (moeda), Saldo, ID da ordem
  P.parseDegiroAccount = function (aoa, account) {
    const T = P.degiroTable(aoa); if (!T || T.kind !== 'acc') throw new Error('não é o Extrato de conta da DEGIRO');
    const I = T.isin, rows = [];
    for (let i = T.header + 1; i < aoa.length; i++) {
      const r = (aoa[i] || []).map((c, j) => dgCell(c, j === 1));
      if (!DMY_RE.test(r[0])) {
        const p = rows[rows.length - 1]; if (!p) continue;
        if (r[I + 1]) p[I + 1] += ' ' + r[I + 1]; // descrição em 2 linhas
        if (r[I + 7]) p[I + 7] = String(p[I + 7] || '') + r[I + 7]; // ID da ordem partido
        continue;
      }
      rows.push(r);
    }
    const dec = P.dgDecimal(rows.flatMap(r => [r[I + 4], r[I + 6]]));
    const list = rows.map(r => ({
      date: iso(r[0], '-'), time: String(r[1] || ''), valueDate: I >= 4 && DMY_RE.test(r[2]) ? iso(r[2], '-') : '',
      product: String(r[I - 1] || '').trim(), isin: String(r[I] || '').trim(), desc: String(r[I + 1] || '').trim(),
      fx: dgNum(r[I + 2], dec), ccy: String(r[I + 3] || '').trim(), amount: r2(dgNum(r[I + 4], dec)), balCcy: String(r[I + 5] || '').trim(), balance: r2(dgNum(r[I + 6], dec)),
      oid: String(r[I + 7] || '').trim()
    }));
    return dgAccRows(list, account);
  };

  // PDF (linhas de texto já agrupadas): Transações ou Extrato de conta, reconhecidos pela forma de cada linha
  const PDF_FOOT = /degiro|www\.|@|p[aá]gina|\bpage\b|seite|pagina|strana|strona|flatex|amstelplein|bafin|\bafm\b|\bdnb\b/i;
  const PDF_ROW = /^(\d{2}-\d{2}-\d{4}) (\d{2}:\d{2})(?: (\d{2}-\d{2}-\d{4}))? (.+)$/;
  const AMT = "-?\\d[\\d.,'\u2019]*";
  const PDF_ACC = new RegExp(`^(.*?)(?: (${AMT}))? ([A-Z]{3}) (${AMT}) ([A-Z]{3}) (${AMT})$`);
  function pdfTx(m) {
    const toks = m[4].split(' '), I = toks.findIndex(t => ISIN_RE.test(t)); if (I < 0) return null;
    const rest = toks.slice(I + 1); let q = rest.findIndex(isNumS); if (q < 0) return null;
    const ex = rest.slice(0, q); if (ex.length > 3 || ex.some(t => !/^[A-Z]{2,5}$/.test(t))) return null;
    const after = rest.slice(q + 1); if (after.some(t => !isNumS(t) && !CCY_RE.test(t))) return null;
    const nums = after.filter(isNumS); if (nums.length < 4) return null;
    return { date: m[1], time: m[2], product: toks.slice(0, I).join(' '), isin: toks[I], ex, qty: rest[q], nums, priceCcy: after.find(t => CCY_RE.test(t)) || '' };
  }
  P.parseDegiroPdf = function (lines, account) {
    // com o pdf.js os pedaços de texto vêm separados por 2 espaços; dentro de um pedaço, «2 684,54» é um só número
    // (milhares separados por espaço, como nos PDFs em português)
    const item = (x) => /^-?\d{1,3}( \d{3})+([.,]\d+)?$/.test(x.trim()) ? x.replace(/\s/g, '') : x;
    const L = lines.map(l => { l = String(l).replace(/[\u00a0\u202f]/g, ' '); return (/\S\s{2,}\S/.test(l) ? l.split(/\s{2,}/).map(item).join(' ') : l).replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    const tx = [], acc = []; let cur = null;
    for (const ln of L) {
      const m = ln.match(PDF_ROW);
      if (!m) { if (cur && ln.length < 70 && !PDF_FOOT.test(ln) && !/^\d/.test(ln)) { cur.more.push(ln); } else cur = null; continue; }
      cur = null;
      const t = !m[3] && pdfTx(m);
      if (t) { cur = { ...t, more: [], kind: 'tx' }; tx.push(cur); continue; }
      const a = m[4].match(PDF_ACC);
      if (a) {
        // o número antes da moeda só é câmbio com 3 ou mais casas decimais («Kauf 1 zu je 177,5 USD» não é)
        if (a[2] && decs(a[2]) < 3) { a[1] += ' ' + a[2]; a[2] = ''; }
        const toks = a[1].split(' '), I = toks.findIndex(x => ISIN_RE.test(x));
        cur = { kind: 'acc', date: m[1], time: m[2], valueDate: m[3] || '', product: I >= 0 ? toks.slice(0, I).join(' ') : '', isin: I >= 0 ? toks[I] : '', desc: I >= 0 ? toks.slice(I + 1).join(' ') : a[1], fxS: a[2] || '', ccy: a[3], amtS: a[4], balCcy: a[5], balS: a[6], more: [] };
        acc.push(cur);
      }
    }
    if (tx.length >= acc.length && tx.length) {
      const dec = P.dgDecimal(tx.flatMap(t => t.nums)), out = [];
      for (const t of tx) {
        const v = t.nums.map(s => dgNum(s, dec)), mid = t.nums.slice(3, -1);
        const fees = mid.filter(s => /^-/.test(s) || (dgNum(s, dec) === 0 && decs(s) === 2)).map(s => dgNum(s, dec));
        const fxS = mid.find(s => !/^-/.test(s) && !(dgNum(s, dec) === 0 && decs(s) === 2));
        const rec = {
          src: 'degiro', date: iso(t.date, '-'), time: t.time, product: [t.product, ...t.more].join(' ').trim(), isin: t.isin,
          refEx: t.ex.length > 1 ? t.ex[0] : '', exchange: t.ex.length > 1 ? t.ex[1] : (t.ex[0] || ''),
          qty: dgNum(t.qty, dec), price: v[0], priceCcy: t.priceCcy, localValue: v[1], valueEur: v[2],
          fx: fxS ? (dgNum(fxS, dec) || null) : null, autofx: fees.length > 1 ? fees[0] : 0, fee: fees.length ? fees[fees.length - 1] : 0, totalEur: v[v.length - 1], orderId: ''
        };
        rec.id = 'dg-' + hash(P.degiroKey(rec));
        out.push(rec);
      }
      return { kind: 'tx', rows: ids(out) };
    }
    if (!acc.length) return { kind: null, rows: [] };
    const dec = P.dgDecimal(acc.flatMap(a => [a.amtS, a.balS]));
    const list = acc.map(a => ({
      date: iso(a.date, '-'), time: a.time, valueDate: a.valueDate ? iso(a.valueDate, '-') : '', product: a.product, isin: a.isin,
      desc: [a.desc, ...a.more].join(' ').trim(), fx: a.fxS ? dgNum(a.fxS, dec) : null, ccy: a.ccy, amount: dgNum(a.amtS, dec), balCcy: a.balCcy, balance: dgNum(a.balS, dec), oid: ''
    }));
    return { kind: 'acc', ...dgAccRows(list, account) };
  };

  // ---------- Crédito Agrícola (linhas já lidas do Excel: array de arrays) ----------
  P.parseCA = function (aoa, account) {
    const hdr = aoa.findIndex(r => r && r[0] === 'Data Movimento');
    if (hdr < 0) throw new Error('Cabeçalho "Data Movimento" não encontrado');
    const out = [];
    for (let i = hdr + 1; i < aoa.length; i++) {
      const r = aoa[i];
      if (!r || !/^\d{2}\/\d{2}\/\d{4}$/.test(String(r[0] || ''))) continue;
      const rec = {
        src: 'ca', account: account || 'Crédito Agrícola', date: iso(r[0], '/'), valueDate: iso(r[1], '/'),
        desc: String(r[2] || '').trim(), amount: num(r[3]), balance: num(r[4]),
        counterparty: String((r[5] === 'Crédito' ? r[6] : r[8]) || '').trim(), memo: String(r[9] || '').trim(), ref: String(r[11] || '')
      };
      rec.order = aoa.length - i; // posição (mais antigo = menor) para desempate no mesmo dia
      rec.id = 'ca-' + hash([r[0], r[2], r[3], r[4]].join('|'));
      out.push(rec);
    }
    const seen = {};
    for (const t of out) { seen[t.id] = (seen[t.id] || 0) + 1; if (seen[t.id] > 1) t.id += '-' + seen[t.id]; }
    return out;
  };

  // ---------- Moey PDF (linhas de texto já agrupadas) ----------
  const ROW = /^\s*(\d{2}-\d{2}-\d{4}) \/ (\d{2}-\d{2}-\d{4})\s+(.*?)\s+([\d.]+,\d{2}) ([+-])\s+(-?[\d.]+,\d{2})\s*$/;
  P.parseMoeyLines = function (lines, account) {
    const out = []; let sec = null, cur = null, finalBal = null, period = null;
    for (const raw of lines) {
      const ln = raw.replace(/\s+/g, ' ').trim();
      if (/CONTA MOEY/i.test(ln)) { sec = 'moey'; cur = null; continue; }
      if (/CONTA POUPAN/i.test(ln)) { sec = 'poup'; cur = null; continue; }
      const mp = ln.match(/(\d{1,2}) de (\S+) de (\d{4}) \S+ (\d{1,2}) de (\S+) de (\d{4})/);
      if (mp) period = mp[0];
      const m = ln.match(ROW);
      if (m && sec) {
        cur = {
          src: 'moey', account: (account || 'Moey') + (sec === 'poup' ? ' Poupança' : ''), date: iso(m[1], '-'), valueDate: iso(m[2], '-'),
          desc: m[3].trim(), amount: num(m[4]) * (m[5] === '+' ? 1 : -1), balance: num(m[6])
        };
        out.push(cur); continue;
      }
      const f = ln.match(/^SALDO FINAL (-?[\d.]+,\d{2})/);
      if (f && sec === 'moey') { finalBal = num(f[1]); cur = null; continue; }
      if (/SALDO|BALANCE|Sem movimentos|ACCOUNT DATE|DATA LAN/.test(ln)) { cur = null; continue; }
      // continuação da descrição (nome partido em 2 linhas) — só se a linha seguinte ao movimento não for ruído
      if (cur && ln && !/^[A-Z]+\d+$/.test(ln) && ln.length < 60) { cur.desc += ' ' + ln; cur = null; }
      else cur = null;
    }
    // ids e verificação da cadeia de saldos
    const seen = {};
    out.forEach((t, i) => {
      t.order = i;
      t.id = 'mo-' + hash([t.date, t.valueDate, t.desc, t.amount, t.balance].join('|'));
      seen[t.id] = (seen[t.id] || 0) + 1; if (seen[t.id] > 1) t.id += '-' + seen[t.id];
    });
    const mo = out.filter(t => !/Poupança/.test(t.account));
    let chainOk = true;
    for (let i = 1; i < mo.length; i++) if (Math.abs(mo[i - 1].balance + mo[i].amount - mo[i].balance) > 0.005) chainOk = false;
    const opening = mo.length ? +(mo[0].balance - mo[0].amount).toFixed(2) : null;
    return { rows: out, finalBalance: finalBal, openingBalance: opening, chainOk, period };
  };


  // ---------- Caixa Geral de Depósitos: PDF "Consulta de movimentos" ----------
  const CGD = /^(\d{2}-\d{2}-\d{4}) (\d{2}-\d{2}-\d{4}) (.+?) (-?[\d.]+,\d{2}) (-?[\d.]+,\d{2})$/;
  P.parseCGDLines = function (lines, account) {
    const out = []; let acc = null;
    for (const raw of lines) {
      const ln = raw.replace(/\s+/g, ' ').trim();
      const ma = ln.match(/^Conta (\d+) - (\w+)/); if (ma) acc = ma[1];
      const m = ln.match(CGD); if (!m) continue;
      out.push({ src: 'cgd', account: account || 'Caixa Geral de Depósitos', date: iso(m[1], '-'), valueDate: iso(m[2], '-'), desc: m[3].trim(), amount: num(m[4]), balance: num(m[5]) });
    }
    // o extrato vem do mais recente para o mais antigo
    const n = out.length, seen = {};
    out.forEach((t, i) => {
      t.order = n - i;
      t.id = 'cg-' + hash([t.date, t.desc, t.amount, t.balance].join('|'));
      seen[t.id] = (seen[t.id] || 0) + 1; if (seen[t.id] > 1) t.id += '-' + seen[t.id];
    });
    let chainOk = true;
    for (let i = 0; i + 1 < n; i++) if (Math.abs(out[i].balance - out[i].amount - out[i + 1].balance) > 0.005) chainOk = false;
    return { rows: out, chainOk, finalBalance: n ? out[0].balance : null, accountNo: acc };
  };

  // ---------- Formato genérico (configurável pelo utilizador) ----------
  // profile: { id, name, account, delimiter ('auto'|';'|','|'\t'|'|'), skip (linhas antes do cabeçalho; -1 = procurar),
  //   hasHeader, date, dateFmt ('DMY'|'YMD'|'MDY'), desc (lista de colunas separadas por +), amount | debit + credit,
  //   decimal (','|'.'), invert (bool), balance, valueDate, counterparty, memo }
  // As colunas podem ser o nome do cabeçalho (ignora maiúsculas/acentos) ou o número da coluna (1 = primeira).
  const nrm = (x) => String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  P.numWith = function (s, decimal) {
    if (s == null) return null;
    if (typeof s === 'number') return s;
    s = String(s).replace(/[€$£\s\u00a0]|EUR|USD|GBP/gi, '');
    if (s === '' || s === '-') return null;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
    if (/^[+-]/.test(s)) { if (s[0] === '-') neg = !neg; s = s.slice(1); }
    s = decimal === '.' ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    const v = parseFloat(s);
    return isNaN(v) ? null : (neg ? -v : v);
  };
  P.parseDateWith = function (s, fmt) {
    if (s == null || s === '') return null;
    if (s instanceof Date && !isNaN(s)) return s.toISOString().slice(0, 10);
    s = String(s).trim();
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m && fmt !== 'DMY' && fmt !== 'MDY') return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (m) {
      let [a, b, y] = [m[1], m[2], m[3]]; if (y.length === 2) y = '20' + y;
      const [d, mo] = fmt === 'MDY' ? [b, a] : [a, b];
      if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31) return null;
      return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    m = s.match(/^(\d{4})(\d{2})(\d{2})$/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    return null;
  };
  P.parseGeneric = function (aoa, profile) {
    const pf = profile || {};
    let start = Math.max(0, +pf.skip || 0), header = null;
    const colOf = (spec) => {
      if (spec == null || String(spec).trim() === '') return -1;
      spec = String(spec).trim();
      if (/^\d+$/.test(spec)) return +spec - 1;
      if (/^[A-Za-z]$/.test(spec) && !header) return spec.toUpperCase().charCodeAt(0) - 65;
      if (!header) return -1;
      const i = header.findIndex(h => nrm(h) === nrm(spec)); if (i >= 0) return i;
      return header.findIndex(h => nrm(h).includes(nrm(spec)));
    };
    if (pf.hasHeader !== false) {
      if (+pf.skip < 0) { // procurar a linha de cabeçalho que contém a coluna da data
        const want = nrm(pf.date);
        start = aoa.findIndex(r => r && r.some(c => nrm(c) === want || (want && nrm(c).includes(want))));
        if (start < 0) throw new Error('Não encontrei a linha de cabeçalho com a coluna "' + pf.date + '"');
      }
      header = (aoa[start] || []).map(x => String(x == null ? '' : x));
      start++;
    }
    const cDate = colOf(pf.date), cAmt = colOf(pf.amount), cDeb = colOf(pf.debit), cCred = colOf(pf.credit), cBal = colOf(pf.balance),
      cVd = colOf(pf.valueDate), cCp = colOf(pf.counterparty), cMemo = colOf(pf.memo);
    const cDesc = String(pf.desc || '').split('+').map(colOf).filter(i => i >= 0);
    if (cDate < 0) throw new Error('Coluna da data não encontrada: ' + (pf.date || '(vazia)'));
    if (cAmt < 0 && cDeb < 0 && cCred < 0) throw new Error('Indica a coluna do valor, ou as colunas de débito e crédito');
    const dec = pf.decimal === '.' ? '.' : ',', out = [];
    for (let i = start; i < aoa.length; i++) {
      const r = aoa[i]; if (!r) continue;
      const date = P.parseDateWith(r[cDate], pf.dateFmt || 'DMY'); if (!date) continue;
      let amount;
      if (cAmt >= 0) amount = P.numWith(r[cAmt], dec);
      else { const d = cDeb >= 0 ? P.numWith(r[cDeb], dec) : null, c = cCred >= 0 ? P.numWith(r[cCred], dec) : null; if (d == null && c == null) continue; amount = (c ? Math.abs(c) : 0) - (d ? Math.abs(d) : 0); }
      if (amount == null || isNaN(amount)) continue;
      if (pf.invert) amount = -amount;
      const rec = {
        src: 'gen', fmt: pf.id || '', account: pf.account || pf.name || 'Conta', date, desc: cDesc.map(j => String(r[j] == null ? '' : r[j]).trim()).filter(Boolean).join(' · '),
        amount: Math.round(amount * 100) / 100
      };
      if (cVd >= 0) rec.valueDate = P.parseDateWith(r[cVd], pf.dateFmt || 'DMY') || undefined;
      if (cBal >= 0) { const b = P.numWith(r[cBal], dec); if (b != null) rec.balance = b; }
      if (cCp >= 0 && r[cCp] != null) rec.counterparty = String(r[cCp]).trim();
      if (cMemo >= 0 && r[cMemo] != null) rec.memo = String(r[cMemo]).trim();
      out.push(rec);
    }
    // ordem: por defeito o ficheiro está do mais antigo para o mais recente; se as datas descem, inverte a ordem
    const desc = out.length > 1 && out[0].date > out[out.length - 1].date, n = out.length, seen = {};
    out.forEach((t, i) => {
      t.order = desc ? n - i : i;
      t.id = 'gn-' + hash([pf.id || '', t.account, t.date, t.desc, t.amount, t.balance == null ? '' : t.balance].join('|'));
      seen[t.id] = (seen[t.id] || 0) + 1; if (seen[t.id] > 1) t.id += '-' + seen[t.id];
    });
    return out;
  };

  root.Parsers = P;
  if (typeof module !== 'undefined') module.exports = P;
})(typeof window !== 'undefined' ? window : globalThis);

