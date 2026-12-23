// Que avisos mostrar, a partir do resumo e do que já se avisou. Sem repetir o mesmo aviso a cada verificação.
const plural = (n, um, muitos) => (n === 1 ? um : muitos);

export function escolherAvisos(r, nota = {}, servidor = '') {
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
