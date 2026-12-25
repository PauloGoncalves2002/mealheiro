// Que avisos mostrar, a partir do resumo e do que já se avisou. Sem repetir o mesmo aviso a cada verificação.
const plural = (n, um, muitos) => (n === 1 ? um : muitos);

// grupos de avisos do servidor: cada um é um canal do Android, para se poder calar um sem calar os outros
export const GRUPOS = { contas: 'Contas', orcamentos: 'Orçamentos', investimentos: 'Investimentos', sistema: 'Bancos e sistema' };

export function escolherAvisos(r, nota = {}, servidor = '') {
  if (Array.isArray(r.notificacoes)) return doServidor(r.notificacoes, nota, servidor);
  const antes = nota.servidor === servidor ? nota : { servidor, porRever: null, bancos: {}, alvos: null }, mostrar = [], n = r.sem_categoria || 0;
  // só quando há mais do que da última vez, e nunca à primeira (os antigos não são novidade)
  if (antes.porRever != null && n > antes.porRever) { const m = n - antes.porRever; mostrar.push({ id: 'por-rever', titulo: `${m} ${plural(m, 'movimento novo', 'movimentos novos')} por categorizar`, texto: n > m ? `Ao todo, tens ${n} por rever.` : 'Toca para rever.', p: '/movimentos/por-rever' }); }
  const bancos = {};
  for (const a of r.avisos || []) {
    const dias = a.daysLeft, fase = a.status === 'expired' || (dias != null && dias < 0) ? 'expirou' : dias <= 2 ? 'quase' : 'breve'; bancos[a.aspsp] = fase;
    if (antes.bancos[a.aspsp] !== fase) mostrar.push({ id: 'banco-' + a.aspsp, titulo: fase === 'expirou' ? `A ligação ao ${a.aspsp} expirou` : `A ligação ao ${a.aspsp} expira ${dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `daqui a ${dias} dias`}`, texto: 'Volta a ligar o banco no computador para os movimentos continuarem a entrar.', p: '/importar/bancos' });
  }
  // preços-alvo: o servidor manda os dos últimos dias; à primeira só se toma nota
  const alvos = r.alvos || [], vistos = antes.alvos || (alvos.length ? alvos.map(a => a.id) : []);
  for (const a of alvos) if (!vistos.includes(a.id)) mostrar.push({ id: 'alvo-' + a.id, titulo: a.titulo, texto: a.texto, p: '/investimentos/ativos' });
  return { mostrar, nota: { servidor, porRever: n, bancos, alvos: alvos.map(a => a.id) } };
}
// desde o servidor 0.68.0 é ele que escolhe os avisos, conforme Definições › Avisos; aqui só não se repetem. À primeira, os que
// já lá estavam não são novidade
function doServidor(lista, nota, servidor) {
  const vistos = nota.servidor === servidor && nota.ids, mostrar = !vistos ? [] : lista.filter(a => !vistos.includes(a.id)).map(a => ({ id: a.id, titulo: a.titulo, texto: a.texto, p: a.p, canal: Object.hasOwn(GRUPOS, a.grupo) ? a.grupo : 'avisos' }));
  // um aviso em espera (silêncio ou pausa) sai da lista e volta: os já vistos ficam na nota
  return { mostrar, nota: { servidor, ids: [...new Set([...lista.map(a => a.id), ...(vistos || [])])].slice(0, 300) } };
}
