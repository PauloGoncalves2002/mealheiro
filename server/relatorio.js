'use strict';
// Relatório de um mês: as contas (build) e o texto em cada formato (render: email, texto simples e Discord). O envio e o
// calendário estão em server/mensal.js. As despesas e o rendimento contam-se como no Resumo da página.
const R = require('./rules.js');
const Orc = require('../public/orc.js');
const I18n = require('./i18n.js');
const Pat = require('./patrimonio.js');

const TRF = 'Transferências', PARTS = ['cats', 'big', 'bud', 'net'], GROUPS = [['liq', 'Liquidez'], ['inv', 'Investimentos'], ['bens', 'Bens'], ['div', 'Dívidas']];
const r2 = v => Math.round(v * 100) / 100, sum = (L, f) => L.reduce((s, x) => s + f(x), 0);
const addM = (k, n) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const endOf = k => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

// movimentos que contam como despesa ou rendimento. Num movimento dividido, as partes de terceiros ficam de fora
const flowOf = movs => movs.filter(t => t.kind === 'expense' || t.kind === 'income').map(t => ({ t, parts: t.parts ? t.parts.filter(p => p.category !== TRF) : [t] })).filter(x => x.parts.length)
  .map(x => ({ ...x, m: x.t.date.slice(0, 7), v: sum(x.parts, p => p.amount) }));

function build({ settings, batches, mkt = null, month, today }) {
  const st = settings || {}, movs = R.movements(st, batches), F = flowOf(movs), end = endOf(month), prev = addM(month, -1);
  const firstM = movs.reduce((m, t) => (t.date.slice(0, 7) < m ? t.date.slice(0, 7) : m), '9999'), before = []; for (let n = 1; n <= 6 && addM(month, -n) >= firstM; n++) before.push(addM(month, -n));
  const tot = (k, m) => r2((k === 'expense' ? -1 : 1) * sum(F.filter(x => x.t.kind === k && x.m === m), x => x.v)), avg = k => (before.length ? r2(sum(before, m => tot(k, m)) / before.length) : null);
  const inc = tot('income', month), exp = tot('expense', month), had = before.length > 0, kpi = (k, v) => ({ valor: v, mes_anterior: had ? tot(k, prev) : null, media: avg(k) });
  // despesas por categoria, com a média de cada uma nos meses antes
  const cat = {}, old = {}; for (const x of F) if (x.t.kind === 'expense') { const o = x.m === month ? cat : before.includes(x.m) ? old : null; if (o) for (const p of x.parts) o[p.category] = (o[p.category] || 0) - p.amount; }
  const cats = Object.entries(cat).map(([nome, v]) => ({ nome, valor: r2(v), pct: exp > 0 ? Math.round(v / exp * 1000) / 10 : null, media: had ? r2((old[nome] || 0) / before.length) : null })).filter(c => c.valor > 0).sort((a, b) => b.valor - a.valor);
  const big = F.filter(x => x.t.kind === 'expense' && x.m === month && x.v < 0).sort((a, b) => a.v - b.v).slice(0, 5).map(x => ({ data: x.t.date, descricao: x.t.desc || '', categoria: [...new Set(x.parts.map(p => p.category))].join(', '), valor: r2(-x.v) }));
  const [ty, tm] = today.split('-').map(Number), [y, m] = month.split('-').map(Number), back = (ty - y) * 12 + tm - m;
  const buds = Orc.all(st, 'm', movs, t => t.parts || [t], today, back).map(b => ({ categoria: b.b.c || '', subcategoria: b.b.s || '', limite: b.limit, gasto: b.spent, pct: Math.round(b.pct * 100), estado: b.state }));
  return {
    mes: month, de: month + '-01', ate: end, moeda: R.baseCcy(st), movimentos: movs.filter(t => t.date.startsWith(month)).length, por_categorizar: movs.filter(t => t.date.startsWith(month) && t.category === R.OUT && t.sub === R.NOCAT && t.how !== 'manual').length,
    meses_da_media: before.length, rendimento: kpi('income', inc), despesas: kpi('expense', exp), poupanca: { valor: r2(inc - exp), taxa_pct: inc > 0 ? Math.round((inc - exp) / inc * 1000) / 10 : null, mes_anterior: had ? r2(tot('income', prev) - tot('expense', prev)) : null },
    categorias: cats, maiores: big, orcamentos: buds, patrimonio: worth(st, movs, batches, mkt, month, today),
  };
}
// património no fim do mês, do mês anterior e dos 12 últimos
function worth(st, movs, batches, mkt, month, today) {
  const dg = R.mergedRows(batches).filter(r => r.src === 'degiro'), H = Pat.history(st, movs, dg, mkt, today), at = k => { const V = H.accs.map(a => ({ a, v: a.at(endOf(k)) })).filter(x => x.v); return V.length ? V : null; };
  const all = x => x.liq + x.inv + x.bens + x.div, total = V => r2(sum(V, x => all(x.v))), now = at(month), was = at(addM(month, -1)); if (!now) return null;
  const G = (V, g) => (V ? r2(sum(V, x => x.v[g])) : 0), serie = []; for (let n = 11; n >= 0; n--) { const k = addM(month, -n), V = at(k); if (V) serie.push({ mes: k, valor: total(V) }); }
  const valor = total(now), anterior = was ? total(was) : null;
  return { valor, mes_anterior: anterior, variacao: was ? r2(valor - anterior) : null, variacao_pct: was && anterior > 0 ? Math.round((valor / anterior - 1) * 1000) / 10 : null,
    grupos: GROUPS.map(([id, nome]) => ({ id, nome, valor: G(now, id), variacao: was ? r2(G(now, id) - G(was, id)) : null })).filter(g => g.valor || g.variacao), serie,
    // contas que não tinham nada no fim do mês anterior: fazem o património subir ou descer sem se ter ganho ou gasto nada
    contas_novas: was ? now.filter(x => Math.abs(all(x.v)) >= 0.005 && !was.some(w => w.a === x.a)).map(x => x.a.name) : [], sem_cotacao: H.missing(endOf(month)), sem_cambio: H.noFx };
}

// ---------- texto ----------
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Discord: nomes e descrições não podem mudar o aspeto da mensagem nem abrir ligações
const dc = s => String(s == null ? '' : s).replace(/([\\*_~`|>[\]()#-])/g, '\\$1').replace(/:\/\//g, ':\u200b//').replace(/@/g, '@\u200b');
const cut = (s, n) => { const L = [...String(s).replace(/\s+/g, ' ').trim()]; return L.length > n ? L.slice(0, n - 1).join('').trimEnd() + '…' : L.join(''); };
const C = { t1: '#17181b', t2: '#62666e', line: '#e3e4e8', bg: '#f4f6f9', chip: '#eaeff6', s1: '#257de0', s2: '#f47230', good: '#0a7a22', bad: '#c93536' };

// parts: secções escolhidas ({ cats, big, bud, net }, todas por omissão); url: endereço da app, se se souber
function render(d, { lang = 'pt', parts = {}, url = '' } = {}) {
  const D = (I18n.DICTS[lang] || {}), t = (k, ...v) => ((D.report || {})[k] || k).replace(/\{(\d)\}/g, (_, n) => v[n]), nm = s => (D.names || {})[s] || s, loc = lang === 'pt' ? 'pt-PT' : 'en-GB', on = k => parts[k] !== false;
  const money = (v, dec = 0) => { v = Math.abs(v) < 0.5 / 10 ** dec ? 0 : v; try { return new Intl.NumberFormat('pt-PT', { style: 'currency', currency: d.moeda, minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v); } catch (_) { return v.toFixed(dec) + ' ' + d.moeda; } };
  const sg = v => (Math.round(v) > 0 ? '+' : '') + money(v), pc = v => String(v).replace('.', ',') + '%', mName = (k, o) => new Intl.DateTimeFormat(loc, { timeZone: 'UTC', ...o }).format(new Date(k + '-15T12:00:00Z')), cap = s => s[0].toUpperCase() + s.slice(1);
  const month = mName(d.mes, { month: 'long', year: 'numeric' }), before = mName(addM(d.mes, -1), { month: 'long' }), P = d.poupanca, W = on('net') ? d.patrimonio : null, avgL = d.meses_da_media > 1 ? t('média de {0} meses', d.meses_da_media) : before;
  const title = t('O teu mês de {0}', month), day = x => `${+x.slice(8)}/${+x.slice(5, 7)}`;
  const lead = !d.movimentos ? t('Não há movimentos deste mês. Importa os extratos para o relatório ficar completo.') : !d.rendimento.valor && !d.despesas.valor ? t('Neste mês não houve despesas nem rendimento.')
    : P.valor < 0 ? t('Gastaste mais {0} do que recebeste.', money(-P.valor)) : P.taxa_pct != null ? t('Poupaste {0}, {1} do que recebeste.', money(P.valor), pc(P.taxa_pct)) : t('Poupaste {0}.', money(P.valor));
  const vs = k => (k.media == null ? '' : Math.abs(k.valor - k.media) < 0.5 ? t('igual ao habitual') : t('{0} face à {1}', sg(k.valor - k.media), avgL)), vsOne = k => (k.media == null ? '' : d.meses_da_media > 1 || Math.abs(k.valor - k.media) < 0.5 ? vs(k) : t('{0} face a {1}', sg(k.valor - k.media), avgL));
  const K = [[t('Rendimento'), money(d.rendimento.valor), vsOne(d.rendimento), ''], [t('Despesas'), money(d.despesas.valor), vsOne(d.despesas), ''], [t('Poupança'), money(P.valor), P.mes_anterior == null ? '' : t('{0} em {1}', money(P.mes_anterior), before), P.valor < 0 ? C.bad : C.good]];
  const top = d.categorias.slice(0, d.categorias.length > 7 ? 6 : 7), rest = d.categorias.slice(top.length), cats = on('cats') ? [...top.map(c => ({ ...c, nome: nm(c.nome) })), ...(rest.length ? [{ nome: t('Outras ({0})', rest.length), valor: r2(sum(rest, c => c.valor)), pct: d.despesas.valor > 0 ? Math.round(sum(rest, c => c.valor) / d.despesas.valor * 1000) / 10 : null, media: null }] : [])] : [];
  // só se fala da média quando a diferença se nota
  const diff = c => (c.media == null || Math.abs(c.valor - c.media) < Math.max(10, c.media * 0.1) ? '' : t('{0} face ao habitual', sg(c.valor - c.media)));
  const big = on('big') ? d.maiores : [], buds = on('bud') ? d.orcamentos.map(b => ({ ...b, nome: b.categoria ? nm(b.categoria) + (b.subcategoria ? ' › ' + nm(b.subcategoria) : '') : t('Todas as despesas') })) : [];
  const change = W && W.variacao != null ? t('{0} num mês', sg(W.variacao) + (W.variacao_pct != null ? ` (${W.variacao_pct > 0 ? '+' : ''}${pc(W.variacao_pct)})` : '')) : '';
  const notes = [d.por_categorizar ? (d.por_categorizar === 1 ? t('1 movimento deste mês ainda não tem categoria.') : t('{0} movimentos deste mês ainda não têm categoria.', d.por_categorizar)) : '',
    W && W.contas_novas.length ? t('Contas que começaram a contar neste mês: {0}. A variação do património inclui o valor delas.', W.contas_novas.join(', ')) : '',
    W && W.sem_cotacao ? t('Sem cotação para {0} posições: contam pelo que custaram.', W.sem_cotacao) : '', W && W.sem_cambio.length ? t('Sem câmbio para {0}: não contam no património.', W.sem_cambio.join(', ')) : ''].filter(Boolean);
  const foot = t('Enviado pelo teu Mealheiro. Mudas ou desligas isto em Definições › Relatório mensal.'), H = { cats: t('Despesas por categoria'), big: t('Maiores despesas'), bud: t('Orçamentos'), net: t('Património líquido') };
  const budT = b => t('{0} de {1}', money(b.gasto), money(b.limite)) + ` (${b.pct}%)`;

  // texto simples
  const S = [[lead], K.map(([l, v, s]) => `${l}: ${v}${s ? ` (${s})` : ''}`)];
  if (cats.length) S.push([H.cats, ...cats.map(c => `- ${c.nome}: ${money(c.valor)}${diff(c) ? ` (${diff(c)})` : ''}`)]);
  if (big.length) S.push([H.big, ...big.map(b => `- ${day(b.data)} ${cut(b.descricao, 60)}: ${money(b.valor, 2)}`)]);
  if (buds.length) S.push([H.bud, ...buds.map(b => `- ${b.nome}: ${budT(b)}`)]);
  if (W) S.push([`${H.net}: ${money(W.valor)}${change ? `, ${change}` : ''}`, ...W.grupos.map(g => `- ${t(g.nome)}: ${money(g.valor)}${g.variacao == null ? '' : ` (${sg(g.variacao)})`}`)]);
  if (notes.length) S.push(notes); S.push([foot]);
  const body = S.map(L => L.join('\n')).join('\n\n');

  // Discord: cada campo leva no máximo 1024 letras
  const field = (name, L, inline) => { let value = ''; for (const x of L) { if (value.length + x.length > 1000) { value += '\n…'; break; } value += (value ? '\n' : '') + x; } return { name, value: value || '–', ...(inline ? { inline } : {}) }; };
  const embeds = [{ title: cap(month), description: lead, color: parseInt((P.valor < 0 ? C.bad : C.s1).slice(1), 16), fields: [...K.map(([l, v, s]) => field(l, [`**${v}**`, ...(s ? [s] : [])], true)),
    ...(cats.length ? [field(H.cats, cats.map(c => `${dc(cut(c.nome, 60))}: **${money(c.valor)}**${diff(c) ? ` · ${diff(c)}` : ''}`))] : []), ...(big.length ? [field(H.big, big.map(b => `${day(b.data)} ${dc(cut(b.descricao, 60))}: **${money(b.valor, 2)}**`))] : []),
    ...(buds.length ? [field(H.bud, buds.map(b => `${dc(cut(b.nome, 60))}: ${b.estado === 'over' ? `**${budT(b)}**` : budT(b)}`))] : []),
    ...(W ? [field(H.net, [`**${money(W.valor)}**${change ? ` · ${change}` : ''}`, ...W.grupos.map(g => `${t(g.nome)}: ${money(g.valor)}${g.variacao == null ? '' : ` (${sg(g.variacao)})`}`)])] : []), ...(notes.length ? [field(t('A saber'), notes.map(n => dc(cut(n, 300))))] : [])], ...(url ? { url } : {}) }];

  // email: só tabelas e estilos nas etiquetas, que é o que todos os programas de email mostram
  const F = 'font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;', td = (s, x) => `<td style="${F}${s}">${x}</td>`, tbl = (x, st = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;${st}">${x}</table>`;
  const card = (h, x) => `<tr><td style="padding:0 0 12px">${`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border:1px solid ${C.line};border-radius:12px"><tr><td style="padding:18px 20px">${h ? `<h2 style="${F}margin:0 0 10px;font-size:16px;line-height:1.3;color:${C.t1}">${esc(h)}</h2>` : ''}${x}</td></tr></table>`}</td></tr>`;
  const bar = (p, c) => { p = Math.max(0, Math.min(100, Math.round(p))); return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;background:${C.chip};border-radius:4px"><tr>${p ? `<td width="${p}%" height="8" style="background:${c};border-radius:4px;font-size:0;line-height:0">&nbsp;</td>` : ''}${p < 100 ? '<td height="8" style="font-size:0;line-height:0">&nbsp;</td>' : ''}</tr></table>`; };
  const line = (l, r, sub, p, c) => tbl(`<tr>${td(`padding:6px 8px 4px 0;font-size:14px;color:${C.t1}`, esc(l))}${td(`padding:6px 0 4px;font-size:14px;color:${C.t1};text-align:right;white-space:nowrap;font-weight:600`, esc(r))}</tr><tr><td colspan="2" style="padding:0 0 ${sub ? 2 : 6}px">${bar(p, c)}</td></tr>${sub ? `<tr><td colspan="2" style="${F}padding:0 0 6px;font-size:12px;color:${C.t2}">${esc(sub)}</td></tr>` : ''}`);
  const mx = Math.max(1, ...cats.map(c => c.valor)), cards = [];
  cards.push(card('', `<p style="${F}margin:0 0 14px;font-size:18px;line-height:1.35;font-weight:600;color:${C.t1}">${esc(lead)}</p>` + tbl(`<tr>${K.map(([l, v, s, c], i) => `<td width="33%" valign="top" style="${F}padding:0 ${i < 2 ? 10 : 0}px 0 0"><div style="font-size:12px;color:${C.t2}">${esc(l)}</div><div style="font-size:19px;font-weight:700;color:${c || C.t1}">${esc(v)}</div><div style="font-size:12px;line-height:1.35;color:${C.t2}">${esc(s)}</div></td>`).join('')}</tr>`)));
  if (cats.length) cards.push(card(H.cats, cats.map(c => line(c.nome, money(c.valor), [c.pct == null ? '' : pc(Math.round(c.pct)), diff(c)].filter(Boolean).join(' · '), c.valor / mx * 100, C.s2)).join('')));
  if (big.length) cards.push(card(H.big, tbl(big.map(b => `<tr>${td(`padding:6px 10px 6px 0;font-size:13px;color:${C.t2};white-space:nowrap;vertical-align:top`, day(b.data))}${td(`padding:6px 8px 6px 0;font-size:14px;color:${C.t1};width:100%`, `${esc(cut(b.descricao, 60))}<br><span style="font-size:12px;color:${C.t2}">${esc(b.categoria.split(', ').map(nm).join(', '))}</span>`)}${td(`padding:6px 0;font-size:14px;font-weight:600;color:${C.t1};text-align:right;white-space:nowrap;vertical-align:top`, esc(money(b.valor, 2)))}</tr>`).join(''))));
  if (buds.length) cards.push(card(H.bud, buds.map(b => line(b.nome, budT(b), b.estado === 'over' ? t('Passou o limite em {0}', money(b.gasto - b.limite)) : '', b.pct, b.estado === 'over' ? C.bad : b.estado === 'near' ? C.s2 : C.s1)).join('')));
  if (W) {
    // barras dos últimos 12 meses; abaixo de zero a barra fica vermelha e mede a dívida
    const top = Math.max(1, ...W.serie.map(s => Math.abs(s.valor))), chart = W.serie.length > 1 ? tbl(`<tr>${W.serie.map((s, i) => `<td valign="bottom" align="center" height="90" title="${esc(cap(mName(s.mes, { month: 'long', year: 'numeric' })) + ': ' + money(s.valor))}" style="padding:0 2px"><div style="height:${Math.max(2, Math.round(Math.abs(s.valor) / top * 84))}px;background:${s.valor < 0 ? C.bad : i === W.serie.length - 1 ? C.s1 : '#a9ccf4'};border-radius:3px 3px 0 0;font-size:0;line-height:0">&nbsp;</div></td>`).join('')}</tr><tr>${W.serie.map(s => td(`padding:4px 0 0;font-size:11px;color:${C.t2};text-align:center;border-top:1px solid ${C.line}`, esc(cap(mName(s.mes, { month: 'short' }).replace('.', '')).slice(0, 3)))).join('')}</tr>`, 'table-layout:fixed') : '';
    cards.push(card(H.net, `<div style="${F}font-size:24px;font-weight:700;color:${W.valor < 0 ? C.bad : C.t1}">${esc(money(W.valor))}</div>${change ? `<div style="${F}font-size:13px;padding:0 0 12px;color:${W.variacao < 0 ? C.bad : C.good}">${esc(change)}</div>` : ''}${chart}<div style="height:8px;font-size:0;line-height:0">&nbsp;</div>` +
      tbl(W.grupos.map(g => `<tr>${td(`padding:5px 0;font-size:14px;color:${C.t1}`, esc(t(g.nome)))}${td(`padding:5px 0;font-size:14px;font-weight:600;text-align:right;white-space:nowrap;color:${C.t1}`, esc(money(g.valor)))}${td(`padding:5px 0 5px 12px;font-size:13px;text-align:right;white-space:nowrap;width:80px;color:${C.t2}`, g.variacao == null ? '' : esc(sg(g.variacao)))}</tr>`).join(''))));
  }
  if (notes.length) cards.push(card(t('A saber'), notes.map(n => `<p style="${F}margin:0 0 6px;font-size:13px;line-height:1.45;color:${C.t2}">${esc(n)}</p>`).join('')));
  const html = `<!DOCTYPE html><html lang="${I18n.HTMLLANG[lang] || lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head><body style="margin:0;padding:0;background:${C.bg}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.bg}"><tr><td align="center" style="padding:20px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px"><tr>${td('padding:0 4px 14px', `<div style="font-size:13px;color:${C.t2}">Mealheiro</div><h1 style="margin:0;font-size:24px;line-height:1.25;color:${C.t1}">${esc(cap(month))}</h1>`)}</tr>${cards.join('')}<tr>${td(`padding:4px 4px 0;font-size:12px;line-height:1.45;color:${C.t2}`, esc(foot) + (url ? ` <a href="${esc(url)}" style="color:${C.s1}">${esc(t('Abrir a app'))}</a>` : ''))}</tr></table></td></tr></table></body></html>`;
  return { title, body, html, embeds };
}
module.exports = { build, render, addM, endOf, MONTH_RE, PARTS };
