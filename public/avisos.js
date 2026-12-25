// Definições › Avisos: que avisos se querem, por que canais, a que horas e o que já foi enviado. A verificação e o envio são do
// servidor (server/alerts.js).
function AvisosUI(X){
  const {S,$,api,esc,render,toast,num,numFmt,alertAt,opn,ico,targets}=X;
  const CH=[['phone','Telemóvel'],['ntfy','ntfy'],['discord','Discord']], CN=Object.fromEntries(CH);
  const LV=[['urgent','Urgente'],['normal','Normal'],['quiet','Discreto']];
  const GROUPS=[['Orçamentos',[['orc_over','Limite passado','Gastaste mais do que o limite do orçamento.'],['orc_near','Perto do limite','Chegaste à percentagem escolhida em Resumo › Orçamentos.'],['orc_pace','A gastar depressa demais','A este ritmo vais passar o limite até ao fim do mês ou do ano.']]],
    ['Contas',[['rever','Movimentos por categorizar','Entraram movimentos que nenhuma regra apanhou.']]],
    ['Investimentos',[['alvo','Preços-alvo','Um preço entrou ou saiu de um alvo teu.']]],
    ['Sistema',[['banco','Ligação ao banco a acabar','Volta a ligar o banco antes que os movimentos deixem de entrar.'],['canal','Um canal deixou de funcionar','O webhook do Discord foi apagado: o aviso chega pelos outros canais.']]]];
  const NAME=Object.fromEntries(GROUPS.flatMap(g=>g[1].map(([k,t])=>[k,t])));
  const OPEN={alvo:e=>opn('sym',e.sym),orc_over:()=>opn('go','orc'),orc_near:()=>opn('go','orc'),orc_pace:()=>opn('go','orc'),rever:()=>opn('go','mov/rever'),banco:()=>opn('go','imp/bank'),canal:()=>opn('go','def/avisos')};
  const news=k=>((S.alerts&&S.alerts.log)||[]).filter(e=>!e.seen&&(!k||e.kind===k));
  const row=e=>{ const ch=L=>L.map(c=>CN[c]).join(' e '); return `<div class="srow"><div ${OPEN[e.kind](e)}><b>${esc(e.title)}</b><div class="mut">${esc(e.body)} · ${alertAt(e.at)}${e.sent.length?` · enviado por ${ch(e.sent)}`:''}${e.wait?' · <span>à espera do fim do silêncio ou da pausa</span>':''}${e.failed.length?` · <span class="neg">não chegou por ${ch(e.failed)}</span>`:''}</div></div>${e.seen?'':'<span class="pill">Novo</span>'}</div>`; };
  // cartão em Investimentos › Ativos: só os preços-alvo
  const card=()=>{ const L=news('alvo'); return L.length?`<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Avisos novos</h2><button type="button" class="b alseen" data-k="alvo">Marcar como vistos</button></div>${L.slice(0,5).map(row).join('')}${L.length>5?`<div class="mut" style="font-size:12px">E mais ${L.length-5}, em Definições › Avisos.</div>`:''}</div>`:''; };

  const sw=(k,on,l)=>`<label class="switch"><input type="checkbox" class="alsw" data-k="${k}" ${on?'checked':''} aria-label="${esc(l)}"><span></span></label>`, line=(t,d,x)=>`<div class="srow"><div><b>${t}</b><div class="mut">${d}</div></div>${x}</div>`;
  const sel=(k,v,L,l)=>`<select class="alsel" data-k="${k}" aria-label="${esc(l)}">${L.map(([a,b])=>`<option value="${a}" ${String(a)===String(v)?'selected':''}>${b}</option>`).join('')}</select>`;
  const time=(k,v,l)=>`<input type="time" class="altm" data-k="${k}" value="${v}" aria-label="${esc(l)}">`;

  function extra(A,k){ const c=A.cfg, x=c.kinds[k];
    if(k==='rever') return `<label>A partir de ${sel('kinds.rever.min',x.min,[...new Set([1,5,10,20,50,x.min])].sort((a,b)=>a-b).map(v=>[v,v]),'A partir de quantos movimentos')} movimentos novos</label>`;
    if(k==='banco') return `<label>Avisar ${sel('kinds.banco.days',x.days,[...new Set([3,7,14,x.days])].sort((a,b)=>a-b).map(v=>[v,v]),'Quantos dias antes')} dias antes</label>`;
    if(k!=='alvo') return ''; if(!A.prices) return '<div class="mut">Este aviso precisa das cotações do Yahoo Finance, que estão desligadas neste servidor.</div>';
    const n=targets(), b=(f,l)=>`<label><input type="checkbox" class="alsw" data-k="${f}" ${c[f]?'checked':''}> ${l}</label>`;
    return `<div class="mut">${n?`${n} ${n===1?'ativo tem':'ativos têm'} preços-alvo.`:'Ainda não tens preços-alvo: define-os na página de cada ativo, em Investimentos › Ativos.'}</div>
     ${b('buy','Alvos de compra')}${b('sell','Alvos de venda')}${b('enter','Quando entra')}${b('leave','Quando sai')}
     <label>Ver os preços ${sel('every',c.every,[[1,'De hora a hora'],[3,'A cada 3 horas'],[6,'A cada 6 horas'],[12,'A cada 12 horas'],[24,'Uma vez por dia']],'De quanto em quanto tempo')}</label>
     <label title="Quanto o preço tem de se afastar do alvo para contar como saída. Evita avisos seguidos quando anda à volta dele.">Folga para sair <input id="algap" inputmode="decimal" value="${esc(numFmt(c.gap,2))}" style="width:64px" aria-label="Folga em percentagem"> %</label>`; }
  function vKinds(A){ const c=A.cfg, ready={phone:c.phone,ntfy:c.ntfy.on,discord:c.discord.on};
    const one=([k,t,d])=>{ const x=c.kinds[k], on=k==='alvo'?c.on:x.on, quiet=x.level==='quiet', any=['ntfy','discord'].some(h=>ready[h]&&x.ch[h]);
      return `<div class="alk"><div class="tgl"><div><b>${t}</b><div class="mut">${d}</div></div>${sw(k==='alvo'?'on':`kinds.${k}.on`,on,t)}</div>
       ${on?`<div class="alo">${sel(`kinds.${k}.level`,x.level,LV,'Urgência: '+t)}${quiet?'<span class="mut">Só aparece na app.</span>':CH.map(([h,l])=>`<button type="button" class="b pp alch1${x.ch[h]?' on':''}" data-k="kinds.${k}.ch.${h}" aria-pressed="${!!x.ch[h]}" ${ready[h]?'':'disabled title="Liga primeiro este canal em Canais"'}>${l}</button>`).join('')}${any&&!quiet?`<button type="button" class="b pp altest" data-kind="${k}">Experimentar</button>`:''}</div><div class="alx">${extra(A,k)}</div>`:''}</div>`; };
    return `<div class="card"><div class="mut">«Urgente» chega sempre, mesmo durante o silêncio. «Normal» espera pelo fim dele. «Discreto» aparece só na app.</div></div>`+GROUPS.map(([g,L])=>`<div class="card"><h2>${g}</h2>${L.map(one).join('')}</div>`).join(''); }
  function vChannels(A){ const c=A.cfg, hide=h=>line('Esconder os valores','Sem euros nos avisos das tuas contas e orçamentos. Os preços dos ativos aparecem na mesma.',sw('hide.'+h,c.hide[h],'Esconder os valores: '+CN[h]));
    return `<div class="card">${line('Nesta página','No histórico, sempre. Os orçamentos e os bancos aparecem também no Resumo.','')}
     ${line('App de telemóvel','Precisa da app 0.4.0 e de «Avisar neste telemóvel» ligado nela. O telemóvel só pergunta de tempos a tempos: pode chegar com uma hora ou mais de atraso.',sw('phone',c.phone,'App de telemóvel'))}</div>
    <div class="card">${line('ntfy','Chega logo ao telemóvel ou ao computador com a app do ntfy. O texto passa pelo servidor do ntfy. No ntfy.sh, quem souber o tópico lê os avisos: escolhe um difícil de adivinhar.',sw('ntfy.on',c.ntfy.on,'ntfy'))}
     <div class="alch"><input id="nturl" value="${esc(c.ntfy.url)}" placeholder="https://ntfy.sh" aria-label="Servidor do ntfy"><input id="nttopic" value="${esc(c.ntfy.topic)}" placeholder="Tópico" aria-label="Tópico do ntfy" autocomplete="off"><input id="nttoken" type="password" placeholder="${c.ntfy.hasToken?'Chave guardada':'Chave de acesso (opcional)'}" aria-label="Chave de acesso do ntfy" autocomplete="new-password"><button type="button" class="b alsave" data-c="ntfy">Guardar</button><button type="button" class="b altest" data-c="ntfy" ${c.ntfy.topic?'':'disabled'}>Testar</button>${c.ntfy.hasToken?'<button type="button" class="b alclear" data-c="ntfy">Apagar a chave</button>':''}</div>${hide('ntfy')}</div>
    <div class="card">${line('Discord','Escreve num canal teu. Cria o webhook em Definições do canal › Integrações.',sw('discord.on',c.discord.on,'Discord'))}
     <div class="alch"><input id="dsurl" type="password" placeholder="${c.discord.hasUrl?'Webhook guardado':'https://discord.com/api/webhooks/…'}" aria-label="Webhook do Discord" autocomplete="new-password"><button type="button" class="b alsave" data-c="discord">Guardar</button><button type="button" class="b altest" data-c="discord" ${c.discord.hasUrl?'':'disabled'}>Testar</button>${c.discord.hasUrl?'<button type="button" class="b alclear" data-c="discord">Apagar o webhook</button>':''}</div>${hide('discord')}</div>`; }
  function vHours(A){ const q=A.cfg.quiet, p=A.cfg.pause, span=(a,b)=>`<span class="alt">${time('quiet.'+a,q[a],'Início do silêncio')} às ${time('quiet.'+b,q[b],'Fim do silêncio')}</span>`;
    return `<div class="card">${line('Horas de silêncio','Os avisos normais esperam pelo fim. Se forem mais de três, chegam juntos.',sw('quiet.on',q.on,'Horas de silêncio'))}
     ${q.on?`${line(q.we?'De domingo a quinta':'Todos os dias','Hora do servidor.',span('from','to'))}${line('Outro horário ao fim de semana','Nas noites de sexta e de sábado.',sw('quiet.we',q.we,'Outro horário ao fim de semana'))}${q.we?line('Sexta e sábado','Até à manhã seguinte.',span('wfrom','wto')):''}`:''}</div>
    <div class="card">${line('Pausa',p.until?`Em pausa até ${alertAt(p.until)}. O que acontecer entretanto fica guardado e chega no fim.`:'Para tudo durante um tempo. O que acontecer entretanto fica guardado e chega no fim.',p.until?'<button type="button" class="b alpause" data-h="">Acabar a pausa</button>':'')}
     ${p.until?'':'<div class="alo"><button type="button" class="b pp alpause" data-h="1">Uma hora</button><button type="button" class="b pp alpause" data-h="d">Até amanhã às 8h</button><button type="button" class="b pp alpause" data-h="168">Uma semana</button></div>'}
     ${line('Deixar passar os urgentes','Mesmo em pausa.',sw('pause.urgent',p.urgent,'Deixar passar os urgentes'))}</div>`; }
  function vLog(A){ const n=news().length, max=S.alMax||30;
    return `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Últimos avisos</h2><span class="row" style="margin:0">${n?'<button type="button" class="b alseen">Marcar como vistos</button>':''}<button type="button" class="b" id="alcheck" ${S.alBusy?'disabled':''}>${S.alBusy?'A verificar…':'Verificar agora'}</button></span></div>
     <div class="mut" style="font-size:12px;padding-bottom:10px">${A.cfg.on&&A.last?'Últimos preços: '+alertAt(A.last)+'. ':''}Ficam aqui os dos últimos 90 dias.${A.error?` <span class="neg">${esc(A.error)}</span>`:''}</div>
     ${A.log.slice(0,max).map(row).join('')||'<div class="mut" style="margin-top:8px">Ainda não houve avisos. A primeira verificação só regista como estão as coisas, sem avisar.</div>'}${A.log.length>max?'<button type="button" class="b" id="almore" style="margin-top:12px">Ver mais</button>':''}</div>`; }
  const TABS=[['kinds','Avisos',vKinds],['ch','Canais',vChannels],['hours','Horas',vHours],['log','Histórico',vLog]];
  function vAlertsCfg(){
    const A=S.alerts; if(!A) return '<div class="card">A carregar…</div>'; if(A.err) return `<div class="card"><div class="warn">${esc(A.err)}</div></div>`;
    const cur=TABS.find(t=>t[0]===S.alTab)||TABS[0], n=news().length, off=!A.cfg.ntfy.on&&!A.cfg.discord.on&&!A.cfg.phone;
    return `<div class="seg altabs" role="group" aria-label="Avisos">${TABS.map(([k,l])=>`<button type="button" class="altab${k===cur[0]?' on':''}" data-t="${k}" aria-pressed="${k===cur[0]}">${l}${k==='log'&&n?` (${n})`:''}</button>`).join('')}</div>
     ${A.cfg.pause.until&&cur[0]!=='hours'?`<div class="warn alrt"><span>${ico('alert')}Avisos em pausa até ${alertAt(A.cfg.pause.until)}</span><button type="button" class="b pp alpause" data-h="">Acabar a pausa</button></div>`:''}
     ${off&&cur[0]==='kinds'?`<div class="warn alrt"><span>${ico('alert')}Não tens nenhum canal ligado: os avisos só aparecem aqui.</span><button type="button" class="b pp altab" data-t="ch">Canais</button></div>`:''}${cur[2](A)}`;
  }
  // «kinds.banco.days», 7 → { kinds: { banco: { days: 7 } } }
  const nest=(k,v)=>k.split('.').reduceRight((o,p)=>({[p]:o}),v);
  function bindAlerts(on){
    const put=async(b,msg)=>{ const y=scrollY; try{ S.alerts=await api('alerts',{method:'PUT',body:b}); if(msg) toast(msg); }catch(e){ toast(e.message); } render(); scrollTo(0,y); };
    const fields=c=>{ const v=s=>$(s).value.trim(); return c==='ntfy'?{url:v('#nturl'),topic:v('#nttopic'),...(v('#nttoken')?{token:v('#nttoken')}:{})}:v('#dsurl')?{url:v('#dsurl')}:{}; };
    on('.goalerts','click',()=>X.go('invs','ativos'));
    on('.altab','click',e=>{ S.alTab=e.currentTarget.dataset.t; render(); });
    on('.alseen','click',async e=>{ const k=e.currentTarget.dataset.k; try{ S.alerts=await api('alerts/seen',{method:'POST',body:k?{kind:k}:{}}); }catch(x){ toast(x.message); } render(); });
    on('.alsw','change',e=>{ const k=e.target.dataset.k, v=e.target.checked, m=k.match(/^(ntfy|discord)\.on$/); put(m?{[m[1]]:{...fields(m[1]),on:v}}:nest(k,v)); });
    on('.alsel','change',e=>{ const v=e.target.value; put(nest(e.target.dataset.k,/^\d+$/.test(v)?+v:v)); });
    on('.altm','blur',e=>{ if(e.target.value&&e.target.value!==e.target.defaultValue) put(nest(e.target.dataset.k,e.target.value)); });
    on('.alch1','click',e=>{ const b=e.currentTarget; put(nest(b.dataset.k,b.getAttribute('aria-pressed')!=='true')); });
    on('.alpause','click',e=>{ const h=e.currentTarget.dataset.h, d=new Date(); if(h==='d'){ d.setDate(d.getDate()+1); d.setHours(8,0,0,0); } else d.setTime(d.getTime()+ +h*3600e3); put({pause:{until:h?d.toISOString():null}}); });
    on('#algap','change',e=>{ const v=num(e.target.value); if(v==null||v<0||v>20){ toast('A folga tem de estar entre 0 e 20%'); return render(); } put({gap:v}); });
    on('.alsave','click',e=>{ const c=e.currentTarget.dataset.c; put({[c]:fields(c)},'Guardado'); });
    on('.alclear','click',e=>{ const c=e.currentTarget.dataset.c; put(c==='ntfy'?{ntfy:{token:null}}:{discord:{on:false,url:null}},'Apagado'); });
    on('.altest','click',async e=>{ const b=e.currentTarget; b.disabled=true; try{ await api('alerts/test',{method:'POST',body:b.dataset.kind?{kind:b.dataset.kind}:{channel:b.dataset.c}}); toast('Aviso de teste enviado'); }catch(x){ toast(x.message); } b.disabled=false; });
    on('#almore','click',()=>{ S.alMax=(S.alMax||30)+50; const y=scrollY; render(); scrollTo(0,y); });
    on('#alcheck','click',async()=>{ S.alBusy=true; render(); try{ S.alerts=await api('alerts/check',{method:'POST',body:{}}); }catch(e){ toast(e.message); } S.alBusy=false; render(); });
  }
  return {news,card,vAlertsCfg,bindAlerts,NAME};
}
