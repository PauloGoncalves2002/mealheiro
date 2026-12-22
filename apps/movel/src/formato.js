// Números à portuguesa, iguais no telemóvel e nos testes.
const SIMB = { EUR: '€', USD: 'US$', GBP: '£', BRL: 'R$' }, ESP = '\u00a0';
export function numero(v, casas = 2) {
  const [i, d] = Math.abs(v).toFixed(casas).split('.'), neg = v < 0 && Number(Math.abs(v).toFixed(casas)) !== 0;
  return (neg ? '\u2212' : '') + (i.length > 4 ? i.replace(/\B(?=(\d{3})+$)/g, ESP) : i) + (d ? ',' + d : '');
}
export const dinheiro = (v, moeda = 'EUR', casas = 2) => (v == null ? '–' : numero(v, casas) + ESP + (SIMB[moeda] || moeda));
export const comSinal = (v, txt) => (v > 0 ? '+' : '') + txt;
export const percento = (v) => (v == null ? '–' : comSinal(Number(v.toFixed(2)), numero(v, 2) + ESP + '%'));
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const mes = (m) => MESES[+String(m).slice(5, 7) - 1] || '';
export function quando(em, agora = Date.now()) {
  if (!em) return ''; const d = new Date(em), h = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'), dia = x => new Date(x).toDateString();
  return dia(em) === dia(agora) ? h : `${d.getDate()}/${d.getMonth() + 1} ${h}`;
}
