import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';

import { comSinal, dinheiro, mes, percento, quando } from '../formato';

export const NOMES = {
  Patrimonio: { nome: 'Património', p: '/patrimonio' },
  Gastos: { nome: 'Gastos do mês', p: '/resumo/despesas' },
  Investimentos: { nome: 'Investimentos', p: '/investimentos' },
  Watchlist: { nome: 'Watchlist', p: '/investimentos/watchlist' },
};
const CLARO = { fundo: '#FFFFFF', texto: '#111827', fraco: '#5B6472', bom: '#15803D', mau: '#C02626' };
const ESCURO = { fundo: '#181C24', texto: '#EDF0F5', fraco: '#9AA4B2', bom: '#5FD38A', mau: '#FF8A8A' };
const TAPADO = '•••••';
// o mesmo olho da página
const OLHO = '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
const OLHO_FECHADO = '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>';
const svg = (d, cor) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${cor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

const Linha = ({ c, nome, valor, cor }) => (
  <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', justifyContent: 'space-between', alignItems: 'center', height: 24 }}>
    <FlexWidget style={{ flex: 1, paddingRight: 8 }}><TextWidget text={nome} maxLines={1} truncate="END" style={{ fontSize: 13, color: c.fraco }} /></FlexWidget>
    <TextWidget text={valor} maxLines={1} style={{ fontSize: 13, fontWeight: '600', color: cor || c.texto }} />
  </FlexWidget>
);
const sinal = (c, v) => (v == null || v === 0 ? c.fraco : v > 0 ? c.bom : c.mau);

// o que cada widget mostra: { titulo, grande, nota, notaCor, linhas }
export function conteudo(nome, r, valores, largura = 250) {
  const d = (v, m = r.moeda) => (valores ? dinheiro(v, m) : TAPADO);
  if (nome === 'Patrimonio') return { titulo: 'Património', grande: d(r.patrimonio), linhas: r.contas.filter(a => a.valor).sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor)).map(a => ({ nome: a.nome, valor: d(a.valor) })) };
  if (nome === 'Gastos') return { titulo: `Gastos de ${mes(r.mes.mes).toLowerCase()}`, grande: d(r.mes.despesas), nota: `Rendimentos ${d(r.mes.rendimentos)}`, linhas: r.mes.categorias.map(x => ({ nome: x.nome, valor: d(x.valor) })) };
  if (nome === 'Investimentos') {
    const i = r.investimentos; if (!i) return { titulo: 'Investimentos', vazio: 'Sem posições abertas.' };
    return { titulo: 'Investimentos', grande: d(i.valor), nota: i.dia == null ? '' : `Hoje ${valores ? comSinal(i.dia, dinheiro(i.dia, r.moeda)) + ' · ' : ''}${percento(i.dia_pct)}`, notaV: i.dia, linhas: i.posicoes.map(x => ({ nome: x.nome, valor: (valores && largura >= 280 ? dinheiro(x.valor, r.moeda) + '  ' : '') + percento(x.dia_pct), v: x.dia_pct })) };
  }
  if (!r.watchlist.length) return { titulo: 'Watchlist', vazio: 'Ainda não segues nenhum ativo.' };
  return { titulo: 'Watchlist', semOlho: true, linhas: r.watchlist.map(x => ({ nome: x.nome, valor: (largura < 220 ? '' : dinheiro(x.preco, x.moeda) + '  ') + percento(x.dia_pct), v: x.dia_pct })) };
}

function Vista({ nome, estado, prefs, info, c }) {
  const { servidor, resumo, em, erro } = estado, N = NOMES[nome], x = resumo ? conteudo(nome, resumo, prefs.valores, info.width) : null;
  const vazio = !servidor ? 'Abre a app para a ligar ao teu servidor.' : erro === 'revogado' ? 'Este telemóvel foi desligado. Abre a app.' : !x ? 'Sem ligação ao servidor.' : x.vazio;
  const cabem = Math.max(0, Math.floor((info.height - (vazio ? 0 : 56 + (x.grande ? 38 : 0) + (x.nota ? 20 : 0))) / 24));
  const cor = v => (v === undefined ? null : sinal(c, v));
  return (
    <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: 'mealheiro://abrir?p=' + encodeURIComponent(N.p) }} accessibilityLabel={`Mealheiro: ${N.nome}`}
      style={{ width: 'match_parent', height: 'match_parent', backgroundColor: c.fundo, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'column', justifyContent: 'flex-start' }}>
      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', alignItems: 'center', justifyContent: 'space-between', height: 32 }}>
        <FlexWidget style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
          <TextWidget text={x?.titulo || N.nome} maxLines={1} style={{ fontSize: 13, fontWeight: '600', color: c.fraco }} />
          <TextWidget text={em && !vazio && info.width >= 220 ? `  ${quando(em)}` : ''} maxLines={1} style={{ fontSize: 11, color: erro ? c.mau : c.fraco }} />
        </FlexWidget>
        {x && !vazio && !x.semOlho ? <FlexWidget clickAction="OLHO" accessibilityLabel={prefs.valores ? 'Esconder os valores' : 'Mostrar os valores'} style={{ width: 40, height: 32, alignItems: 'flex-end', justifyContent: 'center' }}><SvgWidget svg={svg(prefs.valores ? OLHO : OLHO_FECHADO, c.fraco)} style={{ width: 20, height: 20 }} /></FlexWidget> : null}
      </FlexWidget>
      {vazio ? <TextWidget text={vazio} maxLines={3} style={{ fontSize: 14, color: c.texto, marginTop: 4 }} /> : null}
      {!vazio && x.grande ? <TextWidget text={x.grande} maxLines={1} style={{ fontSize: 26, fontWeight: '700', color: c.texto, width: 'match_parent', height: 36, adjustsFontSizeToFit: true }} /> : null}
      {!vazio && x.nota ? <TextWidget text={x.nota} maxLines={1} truncate="END" style={{ fontSize: 13, fontWeight: '600', color: x.notaV === undefined ? c.fraco : sinal(c, x.notaV), height: 20 }} /> : null}
      {!vazio ? x.linhas.slice(0, cabem).map((l, i) => <Linha key={i} c={c} nome={l.nome} valor={l.valor} cor={cor(l.v)} />) : null}
    </FlexWidget>
  );
}
export const vista = (nome, estado, prefs, info) => ({ light: <Vista nome={nome} estado={estado} prefs={prefs} info={info} c={CLARO} />, dark: <Vista nome={nome} estado={estado} prefs={prefs} info={info} c={ESCURO} /> });
