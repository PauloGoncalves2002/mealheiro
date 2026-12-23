import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';

import { comSinal, dinheiro, mes, numero, percento, quando } from '../formato';

export const NOMES = {
  Patrimonio: { nome: 'Património', p: '/patrimonio' },
  Contas: { nome: 'Saldos das contas', p: '/patrimonio' },
  Conta: { nome: 'Uma conta', p: '/patrimonio' },
  Gastos: { nome: 'Gastos do mês', p: '/resumo/despesas' },
  Balanco: { nome: 'Balanço do mês', p: '/resumo' },
  Investimentos: { nome: 'Investimentos', p: '/investimentos' },
  Watchlist: { nome: 'Watchlist', p: '/investimentos/watchlist' },
  PorRever: { nome: 'Por rever', p: '/movimentos/por-rever' },
};
const CLARO = { fundo: '#FFFFFF', texto: '#111827', fraco: '#5B6472', bom: '#15803D', mau: '#C02626' };
const ESCURO = { fundo: '#181C24', texto: '#EDF0F5', fraco: '#9AA4B2', bom: '#5FD38A', mau: '#FF8A8A' };
const TAPADO = '•••••';
// o mesmo olho da página
const OLHO = '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
const OLHO_FECHADO = '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>';
const svg = (d, cor) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${cor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

const abrir = (p) => ({ clickAction: 'OPEN_URI', clickActionData: { uri: 'mealheiro://abrir?p=' + encodeURIComponent(p) } });
// a página de uma conta: as de investimento abrem nos Investimentos, as outras no Património
const paginaDaConta = (a) => (a.tipo === 'invest' ? '/investimentos/' : '/patrimonio/') + a.id;

const Linha = ({ c, nome, valor, cor, p, altura }) => (
  <FlexWidget {...(p ? abrir(p) : {})} style={{ flexDirection: 'row', width: 'match_parent', justifyContent: 'space-between', alignItems: 'center', height: altura }}>
    <FlexWidget style={{ flex: 1, paddingRight: 8 }}><TextWidget text={nome} maxLines={1} truncate="END" style={{ fontSize: 13, color: c.fraco }} /></FlexWidget>
    <TextWidget text={valor} maxLines={1} style={{ fontSize: 13, fontWeight: '600', color: cor || c.texto }} />
  </FlexWidget>
);
const sinal = (c, v) => (v == null || v === 0 ? c.fraco : v > 0 ? c.bom : c.mau);

// a conta de um widget «Uma conta»: a escolhida ou, se ainda não se escolheu, a conta à ordem com mais dinheiro
export function contaDo(r, escolha, servidor) {
  if (escolha) return (escolha.servidor === servidor && r.contas.find(a => a.id === escolha.conta)) || null;
  return r.contas.filter(a => a.tipo === 'cash').sort((a, b) => b.valor - a.valor)[0] || r.contas[0] || null;
}

// o que cada widget mostra: { titulo, grande, nota, linhas } e, quando fazem falta, a cor pelo sinal (grandeV, notaV), a página (p),
// a altura de cada linha e o nome do que não coube (mais). Com os valores escondidos, a cor também não pode dizer o sinal.
export function conteudo(nome, r, valores, largura = 250, conta = null) {
  const negativo = v => (valores && v < 0 ? v : undefined);
  const d = (v, m = r.moeda) => (valores ? dinheiro(v, m) : TAPADO);
  if (nome === 'Patrimonio') return { titulo: 'Património', grande: d(r.patrimonio), linhas: r.contas.filter(a => a.valor).sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor)).map(a => ({ nome: a.nome, valor: d(a.valor) })) };
  if (nome === 'Contas') {
    const L = r.contas.filter(a => a.tipo === 'cash').sort((a, b) => b.valor - a.valor), total = L.reduce((s, a) => s + a.valor, 0);
    if (!L.length) return { titulo: 'Saldos das contas', vazio: 'Ainda não tens contas.' };
    return { titulo: 'Saldos das contas', grande: d(total), grandeV: negativo(total), altura: 32, mais: 'contas', linhas: L.map(a => ({ nome: a.nome, valor: d(a.valor), v: negativo(a.valor), p: paginaDaConta(a) })) };
  }
  if (nome === 'Conta') {
    if (!conta) return { titulo: 'Uma conta', vazio: r.contas.length ? 'Esta conta já não existe. Carrega sem largar para escolheres outra.' : 'Ainda não tens contas.' };
    return { titulo: conta.nome, grande: d(conta.valor), grandeV: negativo(conta.valor), p: paginaDaConta(conta), linhas: [] };
  }
  if (nome === 'Balanco') {
    const { rendimentos: e, despesas: s } = r.mes, saldo = e - s;
    return { titulo: `Balanço de ${mes(r.mes.mes).toLowerCase()}`, grande: valores ? comSinal(saldo, d(saldo)) : TAPADO, grandeV: valores ? saldo : undefined,
      linhas: [{ nome: 'Rendimentos', valor: d(e) }, { nome: 'Despesas', valor: d(s) }, { nome: 'Taxa de poupança', valor: !valores ? TAPADO : e > 0 ? numero(saldo / e * 100, 0) + '\u00a0%' : '–' }] };
  }
  if (nome === 'PorRever') {
    const n = r.sem_categoria || 0, prazo = a => (a.status === 'expired' || a.daysLeft < 0 ? 'expirou' : a.daysLeft === 0 ? 'expira hoje' : a.daysLeft === 1 ? 'expira amanhã' : `expira em ${a.daysLeft} dias`);
    return { titulo: 'Por rever', semOlho: true, grande: String(n), nota: n === 0 ? 'Está tudo categorizado' : 'por categorizar', linhas: (r.avisos || []).map(a => ({ nome: a.aspsp, valor: prazo(a), v: -1, p: '/importar/bancos' })) };
  }
  if (nome === 'Gastos') return { titulo: `Gastos de ${mes(r.mes.mes).toLowerCase()}`, grande: d(r.mes.despesas), nota: `Rendimentos ${d(r.mes.rendimentos)}`, linhas: r.mes.categorias.map(x => ({ nome: x.nome, valor: d(x.valor) })) };
  if (nome === 'Investimentos') {
    const i = r.investimentos; if (!i) return { titulo: 'Investimentos', vazio: 'Sem posições abertas.' };
    return { titulo: 'Investimentos', grande: d(i.valor), nota: i.dia == null ? '' : `Hoje ${valores ? comSinal(i.dia, dinheiro(i.dia, r.moeda)) + ' · ' : ''}${percento(i.dia_pct)}`, notaV: i.dia, linhas: i.posicoes.map(x => ({ nome: x.nome, valor: (valores && largura >= 280 ? dinheiro(x.valor, r.moeda) + '  ' : '') + percento(x.dia_pct), v: x.dia_pct })) };
  }
  if (!r.watchlist.length) return { titulo: 'Watchlist', vazio: 'Ainda não segues nenhum ativo.' };
  return { titulo: 'Watchlist', semOlho: true, linhas: r.watchlist.map(x => ({ nome: x.nome, valor: (largura < 220 ? '' : dinheiro(x.preco, x.moeda) + '  ') + percento(x.dia_pct), v: x.dia_pct })) };
}

function Vista({ nome, estado, prefs, info, escolha, c }) {
  const { servidor, resumo, em, erro } = estado, N = NOMES[nome], x = resumo ? conteudo(nome, resumo, prefs.valores, info.width, nome === 'Conta' ? contaDo(resumo, escolha, servidor.id) : null) : null;
  const vazio = !servidor ? 'Abre a app para a ligar ao teu servidor.' : erro === 'revogado' ? 'Este telemóvel foi desligado. Abre a app.' : !x ? 'Sem ligação ao servidor.' : x.vazio;
  const baixo = info.height < 96, altura = x?.altura || 24;   // numa só linha do ecrã principal, tudo mais apertado
  const cabem = Math.max(0, Math.floor((info.height - (vazio ? 0 : 56 + (x.grande ? 38 : 0) + (x.nota ? 20 : 0))) / altura));
  // se não couberem todas, a última linha diz quantas ficaram de fora
  const linhas = vazio ? [] : x.mais && x.linhas.length > cabem ? x.linhas.slice(0, Math.max(0, cabem - 1)) : x.linhas.slice(0, cabem), fora = !vazio && x.mais && cabem ? x.linhas.length - linhas.length : 0;
  const cor = v => (v === undefined ? null : sinal(c, v));
  return (
    <FlexWidget {...abrir((!vazio && x.p) || N.p)} accessibilityLabel={`Mealheiro: ${!vazio && nome === 'Conta' ? x.titulo : N.nome}`}
      style={{ width: 'match_parent', height: 'match_parent', backgroundColor: c.fundo, borderRadius: 24, paddingHorizontal: 16, paddingVertical: baixo ? 6 : 12, flexDirection: 'column', justifyContent: baixo ? 'center' : 'flex-start' }}>
      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', alignItems: 'center', justifyContent: 'space-between', height: 32 }}>
        <FlexWidget style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
          <TextWidget text={x?.titulo || N.nome} maxLines={1} truncate="END" style={{ fontSize: 13, fontWeight: '600', color: c.fraco }} />
          <TextWidget text={em && !vazio && info.width >= 220 ? `  ${quando(em)}` : ''} maxLines={1} style={{ fontSize: 11, color: erro ? c.mau : c.fraco }} />
        </FlexWidget>
        {x && !vazio && !x.semOlho ? <FlexWidget clickAction="OLHO" accessibilityLabel={prefs.valores ? 'Esconder os valores' : 'Mostrar os valores'} style={{ width: 40, height: 32, alignItems: 'flex-end', justifyContent: 'center' }}><SvgWidget svg={svg(prefs.valores ? OLHO : OLHO_FECHADO, c.fraco)} style={{ width: 20, height: 20 }} /></FlexWidget> : null}
      </FlexWidget>
      {vazio ? <TextWidget text={vazio} maxLines={3} style={{ fontSize: 14, color: c.texto, marginTop: 4 }} /> : null}
      {!vazio && x.grande ? <TextWidget text={x.grande} maxLines={1} style={{ fontSize: baixo ? 22 : 26, fontWeight: '700', color: cor(x.grandeV) || c.texto, width: 'match_parent', height: baixo ? 30 : 36, adjustsFontSizeToFit: true }} /> : null}
      {!vazio && x.nota ? <TextWidget text={x.nota} maxLines={1} truncate="END" style={{ fontSize: 13, fontWeight: '600', color: x.notaV === undefined ? c.fraco : sinal(c, x.notaV), height: 20 }} /> : null}
      {linhas.map((l, i) => <Linha key={i} c={c} nome={l.nome} valor={l.valor} cor={cor(l.v)} p={l.p} altura={altura} />)}
      {fora ? <Linha c={c} nome={linhas.length ? `mais ${fora} ${x.mais}` : `${fora} ${x.mais}`} valor="" altura={altura} /> : null}
    </FlexWidget>
  );
}
export const vista = (nome, estado, prefs, info, escolha) => {
  const p = { nome, estado, prefs, info, escolha };
  return { light: <Vista {...p} c={CLARO} />, dark: <Vista {...p} c={ESCURO} /> };
};
