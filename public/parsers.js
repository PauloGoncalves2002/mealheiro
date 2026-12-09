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

  // ---------- DEGIRO CSV ----------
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
  P.parseDegiro = function (text) {
    text = text.replace(/^﻿/, '');
    const rows = splitCSV(text); rows.shift();
    const merged = [];
    for (const r of rows) {
      if (!r[0] && r[2] && merged.length) { merged[merged.length - 1][2] += ' ' + r[2]; continue; } // nome partido em 2 linhas
      merged.push(r);
    }
    const out = [];
    for (const r of merged) {
      if (!/^\d{2}-\d{2}-\d{4}$/.test(r[0])) continue;
      const qty = num(r[6]);
      const rec = {
        src: 'degiro', date: iso(r[0], '-'), time: r[1], product: r[2].trim(), isin: r[3], refEx: r[4] || '', exchange: r[5],
        qty, price: num(r[7]), priceCcy: r[8], localValue: num(r[9]), valueEur: num(r[11]),
        fx: num(r[12]), autofx: num(r[13]) || 0, fee: num(r[14]) || 0, totalEur: num(r[15]), orderId: r[16] || ''
      };
      rec.id = 'dg-' + hash([r[0], r[1], r[3], r[6], r[7], r[15], r[16]].join('|'));
      out.push(rec);
    }
    // ids repetidos (mesma ordem, mesmos valores) -> sufixo
    const seen = {};
    for (const t of out) { seen[t.id] = (seen[t.id] || 0) + 1; if (seen[t.id] > 1) t.id += '-' + seen[t.id]; }
    return out;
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

