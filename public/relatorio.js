// Definições › Relatório mensal e Administração › Servidor de email. As contas, o texto e o envio são do servidor
// (server/relatorio.js, server/mensal.js e server/envio.js). As peças da página vêm de app.js.
function RelatorioUI({S,$,api,esc,render,toast,pD,fdate,low,alertAt,LOC}){
async function loadReport(){ try{ S.rep=await api('report'); }catch(e){ S.rep={err:e.message}; } if(S.tab==='def'&&S.sec.def==='relat') render(); }
async function loadMail(){ try{ S.mail=(await api('mail')).mail||{}; }catch(e){ S.mail={err:e.message}; } if(S.tab==='def'&&S.sec.def==='mail') render(); }
const repMonth=k=>{ const s=pD(k+'-01').toLocaleDateString(LOC,{month:'long',year:'numeric'}); return s[0].toUpperCase()+s.slice(1); };
function vReport(){
  const A=S.rep; if(!A){ setTimeout(loadReport,0); return '<div class="card">A carregar…</div>'; } if(A.err) return `<div class="card"><div class="warn">${esc(A.err)}</div></div>`;
  const c=A.cfg, admin=!!(S.me&&S.me.admin), sw=(k,on,l,off)=>`<label class="switch"><input type="checkbox" class="rpsw" data-k="${k}" ${on?'checked':''} ${off?'disabled':''} aria-label="${l}"><span></span></label>`, row=(t,d,x)=>`<div class="srow"><div><b>${t}</b><div class="mut">${d}</div></div>${x}</div>`;
  const any=c.email.on||c.discord.on, n=A.next, ms=A.months, m=ms.includes(S.repM)?S.repM:ms[0], hh=h=>String(h).padStart(2,'0')+':00';
  const when=!c.on?'':!any?'<span class="neg">Falta ligar o email ou o Discord, aqui em baixo.</span>':n&&n.now?(A.pending&&A.pending.error?`<span class="neg">${esc(A.pending.error)}. Volto a tentar daqui a uma hora, durante três dias.</span>`:'O próximo sai dentro de minutos.'):n?`Próximo envio: ${fdate(n.date)} às ${hh(n.hour)}, sobre ${low(repMonth(n.month))}.`:'';
  return `<div class="card"><div class="tgl"><div><b>Enviar todos os meses</b><div class="mut">Um resumo do mês que acabou: o que gastaste, o que poupaste e como mudou o património. O servidor envia-o mesmo com a página fechada.</div></div>${sw('on',c.on,'Enviar todos os meses')}</div>
   ${c.on?`${row('Dia e hora','Os bancos podem demorar um ou dois dias a mostrar os últimos movimentos do mês. A hora é a do servidor.',`<span class="row rpd"><select id="rpday" aria-label="Dia do mês">${Array.from({length:28},(_,i)=>`<option value="${i+1}" ${c.day===i+1?'selected':''}>Dia ${i+1}</option>`).join('')}</select><select id="rphour" aria-label="Hora">${Array.from({length:24},(_,i)=>`<option value="${i}" ${c.hour===i?'selected':''}>${hh(i)}</option>`).join('')}</select></span>`)}
   <div class="mut">${when}</div>`:''}</div>
  <div class="card"><h2>Para onde</h2>
   ${row('Email',A.mail?'Os valores passam pelo servidor de email configurado nesta app.':admin?'Falta configurar o servidor de email. <button type="button" class="lk subsec" data-t="def" data-s="mail">Configurar</button>':'Falta configurar o servidor de email: pede ao administrador.',sw('email',c.email.on,'Email',!A.mail&&!c.email.on))}
   <div class="alch"><input id="rpto" type="email" value="${esc(c.email.to)}" placeholder="nome@exemplo.pt" aria-label="Endereço de email" autocomplete="email"><button type="button" class="b rpsave" data-c="email">Guardar</button></div>
   ${row('Discord',A.shared?'Usa o webhook dos avisos. Para outro canal, escreve aqui o webhook dele. Os valores ficam escritos no canal.':'Escreve num canal teu. Cria o webhook em Definições do canal › Integrações. Os valores ficam escritos no canal.',sw('discord',c.discord.on,'Discord'))}
   <div class="alch"><input id="rpurl" type="password" value="${esc(c.discord.url)}" placeholder="${A.shared?'O mesmo dos avisos':'https://discord.com/api/webhooks/…'}" aria-label="Webhook do Discord" autocomplete="new-password"><button type="button" class="b rpsave" data-c="discord">Guardar</button></div></div>
  <div class="card"><h2>O que mostrar</h2><div class="mut">O rendimento, as despesas e a poupança aparecem sempre.</div>
   ${row('Despesas por categoria','Com a diferença para o que costumas gastar.',sw('cats',c.parts.cats,'Despesas por categoria'))}${row('Maiores despesas','Os cinco maiores pagamentos do mês.',sw('big',c.parts.big,'Maiores despesas'))}
   ${row('Orçamentos','Os mensais, com o que gastaste de cada limite.',sw('bud',c.parts.bud,'Orçamentos'))}${row('Património','O valor no fim do mês, a variação e os últimos 12 meses.',sw('net',c.parts.net,'Património'))}</div>
  <div class="card"><div class="ch"><h2>Pré-visualização</h2><div class="row rpd"><select id="rpm" aria-label="Mês">${ms.map(k=>`<option value="${k}" ${k===m?'selected':''}>${repMonth(k)}</option>`).join('')}</select><button type="button" class="b pri" id="rpsend" ${any&&!S.repBusy?'':'disabled'}>${S.repBusy?'A enviar…':'Enviar agora'}</button></div></div>
   <div class="mut">É assim que chega por email. No Discord vai o mesmo, sem os gráficos.</div>
   <iframe class="rpf" src="api/report/html?month=${m}" title="Pré-visualização do relatório"></iframe></div>
  ${A.sent.length?`<div class="card"><h2>Últimos envios</h2>${A.sent.map(e=>`<div class="srow"><div><b>${repMonth(e.month)}</b><div class="mut">${alertAt(e.at)} · ${e.channels.map(x=>x==='email'?'Email':'Discord').join(', ')}${e.auto?'':' · enviado à mão'}</div></div></div>`).join('')}</div>`:''}`;
}
// servidor de email de toda a app (só o administrador)
function vMail(){
  const c=S.mail; if(!c){ setTimeout(loadMail,0); return '<div class="card">A carregar…</div>'; } if(c.err) return `<div class="card"><div class="warn">${esc(c.err)}</div></div>`;
  const f=(id,l,v,x='')=>`<label class="mlf"><span>${l}</span><input id="${id}" value="${esc(v==null?'':v)}" ${x}></label>`;
  return `<div class="card"><h2>Servidor de email</h2><div class="mut">Por aqui saem os emails da app, como o relatório mensal. Vale para todos os utilizadores. No Gmail: smtp.gmail.com, porta 465, TLS, o teu endereço completo e uma palavra-passe de aplicação (cria-se em <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">myaccount.google.com/apppasswords</a>, com a verificação em dois passos ligada).</div>
   <div class="mlg">${f('mlhost','Servidor',c.host,'placeholder="smtp.gmail.com" autocomplete="off"')}${f('mlport','Porta',c.port||465,'inputmode="numeric"')}
    <label class="mlf"><span>Segurança</span><select id="mlsec">${[['tls','TLS (porta 465)'],['starttls','STARTTLS (porta 587)'],['none','Nenhuma (só na rede de casa)']].map(([k,l])=>`<option value="${k}" ${(c.secure||'tls')===k?'selected':''}>${l}</option>`).join('')}</select></label>
    ${f('mluser','Utilizador',c.user,'autocomplete="off"')}${f('mlpass','Palavra-passe','',`type="password" autocomplete="new-password" placeholder="${c.hasPass?'Guardada (escreve para mudar)':''}"`)}${f('mlfrom','Quem envia',c.from,'type="email" placeholder="Igual ao utilizador"')}</div>
   <div class="row" style="margin:12px 0 0"><button type="button" class="b pri" id="mlsave">Guardar</button>${c.host?'<button type="button" class="b" id="mloff">Desligar</button>':''}</div></div>
  ${c.host?`<div class="card"><h2>Testar</h2><div class="alch" style="padding:0"><input id="mlto" type="email" value="${esc(c.from)}" aria-label="Endereço de email" autocomplete="email"><button type="button" class="b" id="mltest">Enviar email de teste</button></div></div>`:''}`;
}
function bindReport(on){
  const put=async(b,msg)=>{ try{ S.rep=await api('report',{method:'PUT',body:b}); if(msg) toast(msg); }catch(e){ toast(e.message); } render(); };
  const to=()=>({to:$('#rpto').value}), url=()=>({url:$('#rpurl').value}), fields=c=>c==='email'?to():url();
  on('.rpsw','change',e=>{ const k=e.target.dataset.k, v=e.target.checked; put(k==='on'?{on:v}:k==='email'||k==='discord'?{[k]:{...fields(k),on:v}}:{parts:{[k]:v}}); });
  on('#rpday','change',e=>put({day:+e.target.value})); on('#rphour','change',e=>put({hour:+e.target.value}));
  on('.rpsave','click',e=>{ const c=e.currentTarget.dataset.c; put({[c]:fields(c)},'Guardado'); });
  on('#rpm','change',e=>{ S.repM=e.target.value; render(); });
  on('#rpsend','click',async()=>{ const month=$('#rpm').value; S.repBusy=true; render(); try{ const r=await api('report/send',{method:'POST',body:{month}}); S.rep=r; toast(r.failed.length?r.failed[0].error:'Relatório enviado'); }catch(e){ toast(e.message); } S.repBusy=false; render(); });
  // a moldura cresce até caber o relatório todo
  on('.rpf','load',e=>{ try{ e.target.style.height=e.target.contentDocument.documentElement.scrollHeight+'px'; }catch(_){} });
  const mail=async(body,msg)=>{ try{ S.mail=(await api('mail',{method:'PUT',body})).mail||{}; S.rep=null; toast(msg); render(); }catch(e){ toast(e.message); } };
  on('#mlsave','click',()=>mail({host:$('#mlhost').value,port:+$('#mlport').value,secure:$('#mlsec').value,user:$('#mluser').value,pass:$('#mlpass').value,from:$('#mlfrom').value},'Guardado'));
  on('#mloff','click',()=>mail({host:''},'Servidor de email desligado'));
  on('#mlsec','change',e=>{ const p=$('#mlport'), D={tls:465,starttls:587,none:25}; if(['465','587','25',''].includes(p.value.trim())) p.value=D[e.target.value]; });
  on('#mltest','click',async e=>{ const b=e.currentTarget; b.disabled=true; try{ await api('mail/test',{method:'POST',body:{to:$('#mlto').value}}); toast('Email de teste enviado'); }catch(x){ toast(x.message); } b.disabled=false; });
}
return {vReport,vMail,bindReport};
}
