'use strict';
// Grandes investidores: quem gere mais de 100 milhões de dólares em ações dos EUA entrega à SEC a carteira no fim de cada
// trimestre (13F), e quem passa os 5% de uma empresa declara-o à parte (13D ou 13G). Aqui leem-se esses documentos, a lista de quem
// tem mais ações (Alpha Vantage) e comparam-se trimestres.
(function (root) {
  const F = {}, DAY = 864e5, iso = t => new Date(t).toISOString().slice(0, 10);

  // investidores conhecidos para começar: [CIK, nome, quem]. Todos confirmados na SEC a 25/12/2026, com a carteira do 3.º trimestre
  F.KNOWN = [[1067983, 'Berkshire Hathaway', 'A empresa de Warren Buffett'], [2026053, 'Pershing Square', 'Bill Ackman'], [1647251, 'TCI Fund Management', 'Chris Hohn'], [1569205, 'Fundsmith', 'Terry Smith'], [1112520, 'Akre Capital', 'Fundada por Chuck Akre'], [1709323, 'Himalaya Capital', 'Li Lu'],
    [1536411, 'Duquesne Family Office', 'Stanley Druckenmiller'], [1656456, 'Appaloosa', 'David Tepper'], [1061768, 'Baupost Group', 'Seth Klarman'], [1040273, 'Third Point', 'Daniel Loeb'], [915191, 'Fairfax Financial', 'Prem Watsa'], [1697748, 'ARK Investment Management', 'Cathie Wood'], [1418814, 'ValueAct', ''], [1766596, 'RV Capital', 'Robert Vinall'], [1034524, 'Polen Capital', '']];
  F.known = cik => { const k = F.KNOWN.find(x => x[0] === +cik); return k ? { cik: k[0], name: k[1], by: k[2] } : null; };
  // lista guardada nas definições, sem repetidos nem lixo
  F.followed = st => { const L = Array.isArray(st && st.fundos) ? st.fundos : [], seen = new Set(); return L.filter(x => x && Number.isInteger(+x.cik) && +x.cik > 0 && !seen.has(+x.cik) && seen.add(+x.cik)).slice(0, 40).map(x => ({ cik: +x.cik, name: String(x.name || (F.known(x.cik) || {}).name || x.cik).slice(0, 80) })); };

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const text = s => String(s).replace(/<[^>]*>/g, ' ').replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, h, n) => { const c = d ? +d : h ? parseInt(h, 16) : 0; return c ? (c < 0x110000 ? String.fromCodePoint(c) : ' ') : ENT[n] || ' '; }).replace(/\s+/g, ' ').trim();
  // as etiquetas podem trazer prefixo (ns1:infoTable) e mudam de maiúsculas entre versões dos formulários
  const RX = new Map(), rx = t => RX.get(t) || (RX.set(t, new RegExp(`<(?:\\w+:)?${t}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${t}>`, 'gi')), RX.get(t));
  const all = (s, t) => [...String(s).matchAll(rx(t))].map(m => m[1]), one = (s, t) => { const r = rx(t); r.lastIndex = 0; const m = r.exec(s); r.lastIndex = 0; return m ? m[1] : ''; };
  const val = (s, t) => text(one(s, t)), num = (s, t) => { const n = parseFloat(val(s, t).replace(/[,%\s]/g, '')); return Number.isFinite(n) ? n : null; };
  const recent = (j, ok, map) => { const r = (j && j.filings && j.filings.recent) || {}, out = []; (r.form || []).forEach((form, i) => { const acc = r.accessionNumber[i]; if (ok(form, i, r) && /^\d{10}-\d\d-\d{6}$/.test(acc)) out.push(map(form, i, r, acc)); }); return out; };

  // ---------- carteiras (13F) ----------
  // resposta de /submissions → carteiras entregues, da mais recente para a mais antiga. Um aviso (13F-NT) não traz carteira
  F.filings = j => recent(j, f => f === '13F-HR' || f === '13F-HR/A', (form, i, r, acc) => ({ acc, date: r.filingDate[i], period: (r.reportDate || [])[i] || '' })).filter(x => /^\d{4}-\d\d-\d\d$/.test(x.period));
  // ficheiro de texto com a entrega inteira → { add, rows }. add: só acrescenta posições à carteira já entregue. rows: uma linha por título,
  // { c (CUSIP), n, t (classe), v (US$), q, o: '' ações, 'C'/'P' opções de compra/venda, 'D' dívida }. null: não é uma carteira
  F.parse = function (s) {
    const X = String(s || ''); if (!/<(?:\w+:)?(informationTable|edgarSubmission)[\s>]/i.test(X)) return null;
    const M = new Map(), prices = [], r = rx('infoTable'); r.lastIndex = 0;
    for (let m; (m = r.exec(X));) {
      const b = m[1], c = val(b, 'cusip').toUpperCase().padStart(9, '0'), v = num(b, 'value'), q = num(b, 'sshPrnamt'); if (!/^[0-9A-Z*@#]{9}$/.test(c) || !(v >= 0) || !(q >= 0)) continue;
      const pc = val(b, 'putCall'), o = /^p/i.test(pc) ? 'P' : /^c/i.test(pc) ? 'C' : /^prn/i.test(val(b, 'sshPrnamtType')) ? 'D' : '', k = c + o, g = M.get(k) || { c, n: val(b, 'nameOfIssuer'), t: val(b, 'titleOfClass'), v: 0, q: 0, o };
      g.v += v; g.q += q; M.set(k, g); if (!o && q > 0 && v > 0) prices.push(v / q);
    }
    r.lastIndex = 0;
    // os valores são em dólares desde 2023, mas há quem continue a escrever milhares: nesse caso quase todas as ações custariam menos de 1 US$
    const k = prices.length && prices.filter(p => p < 1).length > prices.length / 2 ? 1000 : 1, rows = [...M.values()]; if (k > 1) for (const x of rows) x.v *= k;
    return { add: /new holdings/i.test(val(X, 'amendmentType')), rows };
  };
  // entregas de um trimestre, já lidas → a carteira que vale: a última completa, mais o que se acrescentou depois
  F.combine = function (L) {
    const S = L.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.acc < b.acc ? -1 : 1)); let at = -1; S.forEach((x, i) => { if (!x.add) at = i; });
    const M = new Map(); for (const x of S.slice(Math.max(0, at))) for (const r of x.rows) { const k = r.c + r.o, g = M.get(k); if (g) { g.v += r.v; g.q += r.q; } else M.set(k, { ...r }); }
    return { rows: [...M.values()], filed: S.length ? S[Math.max(0, at)].date : '', acc: S.length ? S[Math.max(0, at)].acc : '' };
  };
  // desdobramento entre dois trimestres, visto pelo preço: 10 por 1 multiplica as ações por 10 e divide o preço por 10
  F.split = function (p0, q0, p1, q1) {
    if (!(p0 > 0 && p1 > 0 && q0 > 0 && q1 > 0)) return 1; const near = (a, b, k) => a > b / k && a < b * k;
    let best = 1, d = Infinity; for (const r of [2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50]) for (const x of [r, 1 / r]) { const e = Math.abs(Math.log(p0 / p1 / x)) + Math.abs(Math.log(q1 / q0 / x)); if (near(p0 / p1, x, 1.25) && near(q1 / q0, x, 1.35) && e < d) { best = x; d = e; } }
    return best;
  };
  // carteira de agora e a do trimestre anterior (ou null) → linhas com { w: peso, m: mudança, d: quanto mudou o número de ações }.
  // m: 'new', 'up', 'down', 'same', 'out' ou null, se não há com que comparar. O peso é sobre as ações e as dívidas, sem as opções
  F.diff = function (cur, prev) {
    const total = cur.reduce((s, r) => s + (r.o === 'C' || r.o === 'P' ? 0 : r.v), 0), P = new Map((prev || []).map(r => [r.c + r.o, r]));
    const out = cur.map(r => {
      const p = P.get(r.c + r.o), w = total > 0 && r.o !== 'C' && r.o !== 'P' ? r.v / total : null; P.delete(r.c + r.o); if (!prev) return { ...r, w, m: null, d: null };
      if (!p || !(p.q > 0)) return { ...r, w, m: 'new', d: null }; const k = r.o ? 1 : F.split(p.v / p.q, p.q, r.v / r.q, r.q), d = r.q / (p.q * k) - 1; return { ...r, w, m: Math.abs(d) < 5e-4 ? 'same' : d > 0 ? 'up' : 'down', d };
    });
    for (const p of P.values()) if (p.q > 0) out.push({ ...p, v: 0, q: 0, was: p.v, w: 0, m: 'out', d: -1 });
    return out.sort((a, b) => b.v - a.v || (b.was || 0) - (a.was || 0));
  };
  F.total = rows => rows.reduce((s, r) => s + (r.o === 'C' || r.o === 'P' ? 0 : r.v), 0);
  F.top = (rows, n = 5) => rows.filter(r => r.w > 0).slice(0, n).reduce((s, r) => s + r.w, 0);
  // último dia para entregar a carteira de um trimestre: 45 dias, ou o dia útil a seguir (em fevereiro há um feriado americano)
  F.deadline = function (period) {
    const d = new Date(Date.parse(period) + 45 * DAY); while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCMonth() === 1 && d.getUTCDay() === 1 && d.getUTCDate() >= 15 && d.getUTCDate() <= 21) d.setUTCDate(d.getUTCDate() + 1); return iso(+d);
  };
  F.nextQuarter = p => { const d = new Date(Date.parse(p) + DAY); return iso(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 0)); };
  // o último trimestre com o prazo já passado
  F.season = now => { const d = new Date(now); let q = Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 0); while (F.deadline(iso(q)) >= iso(+d)) { const x = new Date(q); q = Date.UTC(x.getUTCFullYear(), x.getUTCMonth() - 2, 0); } return iso(q); };

  // ---------- mais de 5% (13D e 13G) ----------
  // só as entregas em XML, que começaram em dezembro de 2024; as antigas são texto livre
  F.stakes = j => recent(j, (f, i, r) => /^SCHEDULE 13[DG](\/A)?$/.test(f) && /^([\w-]+\/)?[\w-][\w.-]*\.xml$/i.test((r.primaryDocument || [])[i] || ''), (form, i, r, acc) => ({ acc, date: r.filingDate[i], doc: r.primaryDocument[i], kind: form[11], ...(form.endsWith('/A') ? { amend: true } : {}) }));
  // XML → { pct, q, who, more, id, event }, com a pessoa ou entidade do grupo que tem mais. false: é sobre outra empresa; null: não se percebe
  F.stake = function (xml, cik) {
    const X = String(xml || ''); if (!/<(?:\w+:)?edgarSubmission[\s>]/i.test(X)) return null; const iss = one(X, 'issuerInfo'); if (+val(iss, 'issuerCik') !== +cik) return false;
    const P = [...all(X, 'reportingPersonInfo').map(p => ({ who: val(p, 'reportingPersonName'), q: num(p, 'aggregateAmountOwned'), pct: num(p, 'percentOfClass') })), ...all(X, 'coverPageHeaderReportingPersonDetails').map(p => ({ who: val(p, 'reportingPersonName'), q: num(p, 'reportingPersonBeneficiallyOwnedAggregateNumberOfShares'), pct: num(p, 'classPercent') }))].filter(p => p.who && p.pct != null);
    if (!P.length) return null; const top = P.reduce((a, b) => (b.pct > a.pct ? b : a)), ev = val(X, 'eventDateRequiresFilingThisStatement') || val(X, 'dateOfEvent'), m = /^(\d\d)[/-](\d\d)[/-](\d{4})$/.exec(ev);
    return { ...top, more: P.length - 1, id: +val(one(X, 'filerCredentials'), 'cik') || 0, event: m ? `${m[3]}-${m[1]}-${m[2]}` : /^\d{4}-\d\d-\d\d/.test(ev) ? ev.slice(0, 10) : '' };
  };
  // declarações lidas → a última de cada um, com a percentagem da anterior (was), da maior para a mais pequena
  F.holders = function (list) {
    const M = new Map(); for (const f of list.filter(x => x.s).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.acc < b.acc ? -1 : 1))) { const k = f.s.id || F.norm(f.s.who), o = M.get(k); M.set(k, { ...f.s, kind: f.kind, date: f.date, acc: f.acc, doc: f.doc, was: o ? o.pct : null }); }
    return [...M.values()].sort((a, b) => b.pct - a.pct);
  };

  // as declarações em que alguém passou a ter 5% ou mais. A primeira que se leu de cada um só conta se for original: uma correção (/A)
  // diz que já tinha declarado antes
  F.crossings = function (list) {
    const M = new Map(), out = []; for (const f of list.filter(x => x.s).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.acc < b.acc ? -1 : 1))) { const k = f.s.id || F.norm(f.s.who), was = M.get(k); M.set(k, f.s.pct); if (f.s.pct >= 5 && (was == null ? !f.amend : was < 5)) out.push({ ...f.s, kind: f.kind, date: f.date, acc: f.acc, doc: f.doc }); }
    return out;
  };

  // ---------- quem tem mais ações (Alpha Vantage) ----------
  // Só conta o trimestre mais recente: a lista traz gestoras que já declaram com outro nome, paradas em trimestres antigos
  F.crowd = function (j, n = 15) {
    const H = (j && Array.isArray(j.holdings) ? j.holdings : []).map(h => ({ name: text(h.holder_name || ''), q: parseFloat(h.shares_held), c: parseFloat(h.shares_changed), at: String(h.last_reported || '') })).filter(h => h.name && h.q >= 0 && /^\d{4}-\d\d-\d\d$/.test(h.at)); if (!H.length) return null;
    // o trimestre com mais linhas: no início de uma época ainda há poucas entregas do novo
    const N = {}; for (const h of H) N[h.at] = (N[h.at] || 0) + 1; const period = Object.keys(N).sort((a, b) => N[b] - N[a] || (a < b ? 1 : -1))[0], L = H.filter(h => h.at === period), kind = h => (h.q === 0 ? 'out' : !Number.isFinite(h.c) ? null : h.c === 0 ? 'same' : h.c === h.q ? 'new' : h.c > 0 ? 'up' : 'down');
    const mix = { new: 0, up: 0, same: 0, down: 0, out: 0 }; for (const h of L) { const k = kind(h); if (k) mix[k]++; }
    const sh = parseFloat(j.total_institutional_shares), pc = parseFloat(j.total_institutional_ownership_percentage), all = sh > 0 && pc >= 5 ? sh / (pc / 100) : null;   // ações da empresa, por alto: a percentagem vem arredondada
    return { period, n: L.filter(h => h.q > 0).length, mix, top: L.filter(h => h.q > 0).sort((a, b) => b.q - a.q).slice(0, n).map(h => ({ name: F.title(h.name), q: h.q, pct: all ? h.q / all : null, m: kind(h), d: Number.isFinite(h.c) && h.q !== h.c ? h.c / (h.q - h.c) : null })) };
  };

  // ---------- nomes ----------
  const KEEP = /^(LLC|LP|LLP|PLC|NV|SA|AG|SE|ADR|ETF|USA|US|UK|II|III|IV|AI|AMD|IBM|SPDR|TCI|ARK|RV|JPMORGAN|UBS|BNP|KKR|TSMC|HCA|CSX|ASML|SAP|CME|MSCI|AT&T|S&P|3M)$/;
  // «UNION PACIFIC CORP» → «Union Pacific Corp». Só mexe em nomes todos em maiúsculas
  F.title = s => (s !== s.toUpperCase() ? s : s.split(' ').map(w => (KEEP.test(w.replace(/[.,]/g, '')) || !/[AEIOUY]/.test(w) && w.length < 4 && !/^(CO|LTD|MR|DR|ST)\.?$/.test(w) ? w : w.toLowerCase().replace(/(^|[-/&(.'])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()))).join(' ').replace(/ (Of|The|And|De)(?= )/g, m => m.toLowerCase()));
  const DROP = /\b(INC|INCORPORATED|CORP|CORPORATION|CO|COS|COMPANY|LTD|LIMITED|PLC|LLC|LP|LLP|NV|SA|AG|SE|THE|DEL|NEW|COM|CL|CLASS|HLDGS?|HOLDINGS?|GROUP|GRP)\b/g;
  F.norm = s => String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\/.*$/, '').replace(/[.']/g, '').replace(/[^A-Z0-9]+/g, ' ').replace(DROP, ' ').replace(/\s+/g, ' ').trim();
  // procura por palavras, em qualquer ordem: «hathaway berk» encontra «BERKSHIRE HATHAWAY INC»
  F.match = (q, s) => { const f = x => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), t = f(s); return f(q).split(/\s+/).filter(Boolean).every(w => t.includes(w)); };
  // índice trimestral de entregas da SEC (form.idx) → [[CIK, nome]] de quem entregou uma carteira
  F.index = s => { const M = new Map(); for (const l of String(s).split('\n')) { if (!l.startsWith('13F-HR')) continue; const m = /^13F-HR(?:\/A)?\s+(.+?)\s+(\d{1,10})\s+(?:\d{4}-\d\d-\d\d|\d{8})\s+edgar\//.exec(l); if (m) M.set(+m[2], m[1]); } return [...M]; };
  // CUSIP de um ISIN dos EUA ou do Canadá: os 9 caracteres a seguir ao país
  F.cusip = isin => (/^(US|CA)[0-9A-Z]{9}\d$/.test(isin || '') ? isin.slice(2, 11) : '');
  // lista de entregas falhadas da SEC (texto com |) → [[CUSIP, símbolo]]
  F.pairs = s => { const M = new Map(); for (const l of String(s).split('\n')) { const p = l.split('|'); if (p.length > 4 && /^[0-9A-Z]{9}$/.test(p[1]) && /^[A-Z][A-Z0-9.]*$/.test(p[2])) M.set(p[1], p[2]); } return [...M]; };
  F.link = (cik, acc, doc) => `https://www.sec.gov/Archives/edgar/data/${+cik}/${String(acc).replace(/-/g, '')}/${doc || `${acc}-index.htm`}`;
  if (typeof module !== 'undefined' && module.exports) module.exports = F; else root.Fundos = F;
})(typeof self !== 'undefined' ? self : this);
