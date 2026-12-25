// Definições › Avisos: que avisos se querem, por que canais, a que horas e o que já foi enviado. A verificação e o envio são do
// servidor (server/alerts.js).
function AvisosUI(X){
  const {S,$,api,esc,render,toast,num,numFmt,alertAt,opn,ico,targets}=X;
  const CH=[['phone','Telemóvel'],['ntfy','ntfy'],['discord','Discord'],['email','Email']], CN={...Object.fromEntries(CH),web:'Browser'}, OUT=['ntfy','discord','email'];
  // os canais e os outros destinos: [[id, nome, ligado]]
  const dests=c=>[...CH.map(([h,l])=>[h,l,h==='phone'?c.phone:c[h].on]),...c.extra.map(x=>[x.id,x.name,x.on])];
  const DAYS=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
  const LV=[['urgent','Urgente'],['normal','Normal'],['quiet','Discreto']];
  const OWN={orc:[['orc_over','Limite passado','Gastaste mais do que o limite do orçamento.'],['orc_near','Perto do limite','Chegaste à percentagem escolhida em Resumo › Orçamentos.'],['orc_pace','A gastar depressa demais','A este ritmo vais passar o limite até ao fim do mês ou do ano.']],
    contas:[['rever','Movimentos por categorizar','Entraram movimentos que nenhuma regra apanhou.']],
    inv:[['alvo','Preços-alvo','Um preço entrou ou saiu de um alvo teu.']],
    sis:[['banco','Ligação ao banco a acabar','Volta a ligar o banco antes que os movimentos deixem de entrar.'],['canal','Um canal deixou de funcionar','O webhook do Discord foi apagado: o aviso chega pelos outros canais.']]};
  // os tipos que o servidor descreve (server/avisos-tipos.js) juntam-se aos grupos, por esta ordem
  const SECS=[['meus','Os meus avisos'],['orc','Orçamentos'],['contas','Contas'],['subs','Subscrições'],['pat','Poupança e património'],['inv','Investimentos'],['sis','Sistema']];
  const groups=A=>SECS.map(([id,n])=>[n,[...(OWN[id]||[]),...A.tipos.filter(t=>t.sec===id).map(t=>[t.k,esc(t.title),esc(t.text),t])]]).filter(g=>g[1].length);
  const OPEN={alvo:e=>opn('sym',e.sym),orc_over:()=>opn('go','orc'),orc_near:()=>opn('go','orc'),orc_pace:()=>opn('go','orc'),rever:()=>opn('go','mov/rever'),banco:()=>opn('go','imp/bank'),canal:()=>opn('go','def/avisos'),resumo:()=>''};
  const news=k=>((S.alerts&&S.alerts.log)||[]).filter(e=>!e.seen&&(!k||e.kind===k));
  const row=e=>{ const X1=((S.alerts.cfg||{}).extra||[]), ch=L=>L.map(c=>CN[c]||esc((X1.find(x=>x.id===c)||{name:'outro destino'}).name)).join(' e '); const act=(e.remind?`<button type="button" class="b pp alrem" data-id="${e.id}" data-off="1">Não lembrar</button>`:e.seen||e.items?'':`<button type="button" class="b pp alrem" data-id="${e.id}">Lembrar amanhã</button>`)+(e.can&&!e.seen?`<button type="button" class="b pp almute" data-id="${e.id}">Não avisar mais disto</button>`:'');
    return `<div class="srow"><div ${(OPEN[e.kind]||(()=>opn('path',e.p)))(e)}><b>${esc(e.title)}</b><div class="mut">${e.items?e.items.slice(0,5).map(i=>esc(i.title)).join(' · ')+(e.items.length>5?'…':''):esc(e.body)} · ${alertAt(e.at)}${e.remind?` · volta ${alertAt(new Date(e.remind).toISOString())}`:''}${e.sent.length?` · enviado por ${ch(e.sent)}`:''}${e.wait?' · <span>à espera do fim do silêncio ou da pausa</span>':''}${e.failed.length?` · <span class="neg">não chegou por ${ch(e.failed)}</span>`:''}</div></div>${e.seen?'':'<span class="pill">Novo</span>'}</div>${act?`<div class="alr">${act}</div>`:''}`; };
  // cartão em Investimentos › Ativos: só os preços-alvo
  const card=()=>{ const L=news('alvo'); return L.length?`<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Avisos novos</h2><button type="button" class="b alseen" data-k="alvo">Marcar como vistos</button></div>${L.slice(0,5).map(row).join('')}${L.length>5?`<div class="mut" style="font-size:12px">E mais ${L.length-5}, em Definições › Avisos.</div>`:''}</div>`:''; };

  // botão no topo da app, em todas as páginas: os avisos por ver
  const BELL=6;
  function bell(){ const A=S.alerts; if(!A||A.err) return ''; const L=news(), n=L.length, open=S.bellKeep; S.bellKeep=false; const label=n?(n===1?'1 aviso novo':`${n} avisos novos`):'Avisos';
    return `<details class="dd bell" ${open?'open':''}><summary class="b ib" title="${label}" aria-label="${label}">${ico('bell')}${n?`<b class="belln" aria-hidden="true">${n>99?'99+':n}</b>`:''}</summary><div class="menu" role="dialog" aria-label="Avisos">
     <div class="bellh"><b>Avisos novos</b>${n?'<button type="button" class="b pp alseen">Marcar como vistos</button>':''}</div>
     ${n?L.slice(0,BELL).map(row).join('')+(n>BELL?`<div class="mut">E mais ${n-BELL}.</div>`:''):'<div class="mut">Não há avisos novos.</div>'}<button type="button" class="b bellall">Ver todos</button></div></details>`; }
  // só o botão, sem desenhar a página toda (com alguém a olhar para a lista, espera)
  function drawBell(){ const el=$('#bell'); if(!el||el.querySelector('details[open]')) return; el.innerHTML=bell(); bindAlerts((s,ev,fn)=>el.querySelectorAll(s).forEach(e=>e.addEventListener(ev,fn))); }

  const sw=(k,on,l)=>`<label class="switch"><input type="checkbox" class="alsw" data-k="${k}" ${on?'checked':''} aria-label="${esc(l)}"><span></span></label>`, line=(t,d,x)=>`<div class="srow"><div><b>${t}</b><div class="mut">${d}</div></div>${x}</div>`;
  const sel=(k,v,L,l)=>`<select class="alsel" data-k="${k}" aria-label="${esc(l)}">${L.map(([a,b])=>`<option value="${a}" ${String(a)===String(v)?'selected':''}>${b}</option>`).join('')}</select>`;
  const time=(k,v,l)=>`<input type="time" class="altm" data-k="${k}" value="${v}" aria-label="${esc(l)}">`;

  // avisos à medida: o que se pode vigiar. ref: que escolha pede (conta, categoria ou texto)
  const WATCH=[['saldo','O saldo de uma conta','acc'],['patrimonio','O património',''],['gasto','Os gastos do mês','cat'],['mov','Um movimento com um texto','text'],['parado','Uma conta sem movimentos','acc']];
  const accs=()=>(S.settings.accounts||[]).filter(a=>!a.hidden), accN=id=>((S.settings.accounts||[]).find(a=>a.id===id)||{name:'Conta apagada'}).name;
  const amount=v=>`${numFmt(v,v%1?2:0)} ${X.base()}`;
  const ruleText=r=>r.f==='saldo'?(r.op==='below'?`O saldo de «${esc(accN(r.ref))}» descer abaixo de ${amount(r.v)}`:`O saldo de «${esc(accN(r.ref))}» passar ${amount(r.v)}`):r.f==='patrimonio'?(r.op==='below'?`O património descer abaixo de ${amount(r.v)}`:`O património passar ${amount(r.v)}`)
    :r.f==='gasto'?(r.ref?`Os gastos do mês em «${esc(r.ref)}» passarem ${amount(r.v)}`:`Os gastos do mês passarem ${amount(r.v)}`):r.f==='mov'?(r.v?`Entrar um movimento com «${esc(r.ref)}», a partir de ${amount(r.v)}`:`Entrar um movimento com «${esc(r.ref)}»`):`«${esc(accN(r.ref))}» estar mais de ${r.v===1?'1 dia':`${r.v} dias`} sem movimentos`;
  function rules(k,L){ const d=S.alRule=S.alRule||{f:'saldo',ref:'',op:'below',v:''}, need=WATCH.find(w=>w[0]===d.f)[2], o=(v,t,c)=>`<option value="${esc(v)}" ${v===c?'selected':''}>${t}</option>`;
    const ref=need==='acc'?`<select class="alrf" data-f="ref" aria-label="Conta">${accs().map(a=>o(a.id,esc(a.name),d.ref)).join('')}</select>`:need==='cat'?`<select class="alrf" data-f="ref" aria-label="Categoria">${o('','Todas as despesas',d.ref)}${(S.settings.cats||[]).filter(c=>c.kind==='expense').map(c=>o(c.name,esc(c.name),d.ref)).join('')}</select>`:need==='text'?`<input class="alrf" data-f="ref" maxlength="80" value="${esc(d.ref)}" placeholder="Texto, por exemplo o nome da loja" aria-label="Texto do movimento">`:'';
    const op=d.f==='saldo'||d.f==='patrimonio'?`<select class="alrf" data-f="op" aria-label="Sentido">${o('below','Desce abaixo de',d.op)}${o('above','Passa',d.op)}</select>`:`<span class="mut" style="flex:none">${d.f==='mov'?'A partir de':'Mais de'}</span>`;
    return `<div class="alrs">${L.map(r=>`<div class="srow"><div>${ruleText(r)}</div><button type="button" class="b pp alrdel" data-k="${k}" data-id="${r.id}">Apagar</button></div>`).join('')}
     ${L.length>=20?'<div class="mut">Já tens 20, o máximo.</div>':`<div class="alch alrn"><select class="alrf" data-f="f" aria-label="O que vigiar">${WATCH.map(w=>o(w[0],w[1],d.f)).join('')}</select>${ref}${op}<span class="alt"><input class="alrf" data-f="v" inputmode="decimal" value="${esc(d.v)}" placeholder="${d.f==='mov'?'0':'Valor'}" aria-label="Valor" style="width:96px"> ${d.f==='parado'?'dias':esc(X.base())}</span><button type="button" class="b alradd" data-k="${k}">Adicionar</button></div>`}</div>`; }
  // avisos no browser: só com HTTPS (ou no próprio computador) e num browser que os aceite
  const canPush=()=>window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const print=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s.endpoint)))].slice(0,8).map(b=>b.toString(16).padStart(2,'0')).join('');
  const mySub=async()=>{ const r=await navigator.serviceWorker.getRegistration(); return r?r.pushManager.getSubscription():null; };
  const here=()=>{ const f=S.alFp; return f&&S.alerts.cfg.extra.find(x=>x.fp===f); };
  // descobre se este browser já está ligado
  async function findMe(){ if(S.alFp!==undefined) return; S.alFp=''; if(canPush()) try{ const s=await mySub(); S.alFp=s?await print(s):''; if(S.alFp) render(); }catch(_){ /* fica como desligado */ } }
  const myName=()=>{ const u=navigator.userAgent, b=/Edg/.test(u)?'Edge':/OPR/.test(u)?'Opera':/Firefox/.test(u)?'Firefox':/Chrome/.test(u)?'Chrome':/Safari/.test(u)?'Safari':'Browser', s=/Android/.test(u)?'Android':/iPhone|iPad/.test(u)?'iOS':/Windows/.test(u)?'Windows':/Mac/.test(u)?'Mac':/Linux/.test(u)?'Linux':''; return (b+' '+s).trim(); };
  async function subscribe(){
    if(await Notification.requestPermission()!=='granted') throw new Error('O browser não deixou. Autoriza os avisos nas definições deste site e tenta outra vez.');
    await navigator.serviceWorker.register('sw.js'); const reg=await navigator.serviceWorker.ready, old=await reg.pushManager.getSubscription(); if(old) await old.unsubscribe();
    const raw=atob(S.alerts.pushKey.replace(/-/g,'+').replace(/_/g,'/')), key=Uint8Array.from(raw,c=>c.charCodeAt(0)); let sub;
    try{ sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key}); }catch(_){ throw new Error('O browser não conseguiu ligar-se ao serviço de avisos dele.'); }
    S.alFp=await print(sub); return sub.toJSON();
  }

  // as opções de um tipo descrito pelo servidor
  const opts=(A,t)=>(t.off==='sec'&&!A.sec?'<div class="mut">Este aviso precisa do contacto que a SEC pede. Escreve-o em Investimentos › Ferramentas › Insiders e fundos.</div>':'')+(t.off==='prices'&&!A.prices?'<div class="mut">Este aviso precisa das cotações do Yahoo Finance, que estão desligadas neste servidor.</div>':'')+t.opts.map(o=>{ const k=`kinds.${t.k}.${o.k}`, v=A.cfg.kinds[t.k][o.k], n=esc(o.text);
    if(o.type==='rules') return rules(k,v);
    if(o.type==='flag') return `<label><input type="checkbox" class="alsw" data-k="${k}" ${v?'checked':''}> ${n}</label>`;
    if(o.type==='num') return `<label>${n} <input class="alnum" data-k="${k}" data-min="${o.min}" data-max="${o.max}" ${o.int?'data-int="1"':''} inputmode="decimal" value="${esc(numFmt(v,o.int?0:2))}" style="width:88px"> ${o.suf==='ccy'?esc(X.base()):o.suf||''}</label>`;
    const L=o.type==='cat'?[...new Set([v,...(S.settings.cats||[]).filter(c=>c.kind===o.of).map(c=>c.name)])].map(c=>[c,esc(c)]):o.vals.map(x=>[x.v,esc(x.text)]);
    return `<label>${n} <select class="alsel" data-k="${k}">${L.map(([a,b])=>`<option value="${esc(a)}" ${a===v?'selected':''}>${b}</option>`).join('')}</select></label>`; }).join('');
  function extra(A,k,t){ const c=A.cfg, x=c.kinds[k]; if(t) return opts(A,t);
    if(k==='rever') return `<label>A partir de ${sel('kinds.rever.min',x.min,[...new Set([1,5,10,20,50,x.min])].sort((a,b)=>a-b).map(v=>[v,v]),'A partir de quantos movimentos')} movimentos novos</label>`;
    if(k==='banco') return `<label>Avisar ${sel('kinds.banco.days',x.days,[...new Set([3,7,14,x.days])].sort((a,b)=>a-b).map(v=>[v,v]),'Quantos dias antes')} dias antes</label>`;
    if(k!=='alvo') return ''; if(!A.prices) return '<div class="mut">Este aviso precisa das cotações do Yahoo Finance, que estão desligadas neste servidor.</div>';
    const n=targets(), b=(f,l)=>`<label><input type="checkbox" class="alsw" data-k="${f}" ${c[f]?'checked':''}> ${l}</label>`;
    return `<div class="mut">${n?`${n} ${n===1?'ativo tem':'ativos têm'} preços-alvo.`:'Ainda não tens preços-alvo: define-os na página de cada ativo, em Investimentos › Ativos.'}</div>
     ${b('buy','Alvos de compra')}${b('sell','Alvos de venda')}${b('enter','Quando entra')}${b('leave','Quando sai')}
     <label>Ver os preços ${sel('every',c.every,[[1,'De hora a hora'],[3,'A cada 3 horas'],[6,'A cada 6 horas'],[12,'A cada 12 horas'],[24,'Uma vez por dia']],'De quanto em quanto tempo')}</label>
     <label title="Quanto o preço tem de se afastar do alvo para contar como saída. Evita avisos seguidos quando anda à volta dele.">Folga para sair <input id="algap" inputmode="decimal" value="${esc(numFmt(c.gap,2))}" style="width:64px" aria-label="Folga em percentagem"> %</label>`; }
  // botões dos destinos de um tipo de aviso, e o de experimentar
  const chips=(A,k)=>{ const x=A.cfg.kinds[k], D=dests(A.cfg); return D.map(([h,l,on])=>`<button type="button" class="b pp alch1${x.ch[h]?' on':''}" data-k="kinds.${k}.ch.${h}" aria-pressed="${!!x.ch[h]}" ${on?'':'disabled title="Liga primeiro este canal em Canais"'}>${esc(l)}</button>`).join('')+(D.some(([h,,on])=>h!=='phone'&&on&&x.ch[h])?`<button type="button" class="b pp altest" data-kind="${k}">Experimentar</button>`:''); };
  function vKinds(A){ const c=A.cfg, dig=c.kinds.resumo.on;
    const one=([k,t,d,T])=>{ const x=c.kinds[k], on=k==='alvo'?c.on:x.on, quiet=x.level==='quiet';
      return `<div class="alk"><div class="tgl"><div><b>${t}</b><div class="mut">${d}</div></div>${sw(k==='alvo'?'on':`kinds.${k}.on`,on,t)}</div>
       ${on?`<div class="alo">${sel(`kinds.${k}.level`,x.level,LV,'Urgência: '+t)}${quiet?`<span class="mut">${dig?'Só aparece na app e no resumo.':'Só aparece na app.'}</span>`:chips(A,k)}</div><div class="alx">${extra(A,k,T)}</div>`:''}</div>`; };
    return `<div class="card"><div class="mut">«Urgente» chega sempre, mesmo durante o silêncio. «Normal» espera pelo fim dele. «Discreto» aparece só na app e no resumo, que se liga em Horas.</div></div>`+groups(A).map(([g,L])=>`<div class="card"><h2>${g}</h2>${L.map(one).join('')}</div>`).join('')+
    (c.mute.length?`<div class="card"><h2>Calados</h2>${c.mute.map(m=>line(esc(m.name||m.ref),(groups(A).flatMap(g=>g[1]).find(x=>x[0]===m.kind)||[])[1]||'',`<button type="button" class="b pp alunmute" data-kind="${esc(m.kind)}" data-ref="${esc(m.ref)}">Voltar a avisar</button>`)).join('')}</div>`:''); }
  // os campos de um canal. d: ntfy, discord, email ou o id de outro destino
  function form(A,d,type,c){ const i=(f,v,ph,l,x='')=>`<input data-f="${f}" value="${esc(v)}" placeholder="${ph}" aria-label="${l}" ${x}>`, has=type==='ntfy'?c.topic:type==='email'?c.to:c.hasUrl;
    const F=type==='ntfy'?i('url',c.url,'https://ntfy.sh','Servidor do ntfy')+i('topic',c.topic,'Tópico','Tópico do ntfy','autocomplete="off"')+i('token','',c.hasToken?'Chave guardada':'Chave de acesso (opcional)','Chave de acesso do ntfy','type="password" autocomplete="new-password"')
      :type==='email'?i('to',c.to,'nome@exemplo.pt','Endereço de email','type="email" autocomplete="email"'):i('url','',c.hasUrl?'Webhook guardado':'https://discord.com/api/webhooks/…','Webhook do Discord','type="password" autocomplete="new-password"');
    const clear=d.startsWith('x')?`<button type="button" class="b aldel" data-d="${d}">Apagar</button>`:type==='ntfy'&&c.hasToken?`<button type="button" class="b alclear" data-d="${d}">Apagar a chave</button>`:type==='discord'&&c.hasUrl?`<button type="button" class="b alclear" data-d="${d}">Apagar o webhook</button>`:'';
    return `<div class="alch" data-ch="${d}">${F}<button type="button" class="b alsave" data-d="${d}">Guardar</button><button type="button" class="b altest" data-c="${d}" ${has&&(type!=='email'||A.mail)?'':'disabled'}>Testar</button>${clear}</div>`; }
  function vChannels(A){ const c=A.cfg, dsw=(d,f,on,l)=>`<label class="switch"><input type="checkbox" class="aldsw" data-d="${d}" data-f="${f}" ${on?'checked':''} aria-label="${esc(l)}"><span></span></label>`;
    const hide=(d,on,n)=>line('Esconder os valores','Sem euros nos avisos das tuas contas e orçamentos. Os preços dos ativos aparecem na mesma.',dsw(d,'hide',on,'Esconder os valores: '+n));
    const noMail=A.mail?'':`<div class="mut" style="font-size:13px;padding-bottom:10px">${S.me&&S.me.admin?'Falta configurar o servidor de email, em Definições › Servidor de email.':'O administrador ainda não configurou o servidor de email.'}</div>`;
    const card=(type,t,d)=>`<div class="card">${line(t,d,dsw(type,'on',c[type].on,t))}${type==='email'?noMail:''}${form(A,type,type,c[type])}${hide(type,c.hide[type],t)}</div>`;
    return `<div class="card">${line('Nesta página','No histórico, sempre. Os orçamentos e os bancos aparecem também no Resumo.','')}
     ${line('App de telemóvel','Precisa da app 0.4.0 e de «Avisar neste telemóvel» ligado nela. O telemóvel só pergunta de tempos a tempos: pode chegar com uma hora ou mais de atraso.',sw('phone',c.phone,'App de telemóvel'))}</div>
    ${card('ntfy','ntfy','Chega logo ao telemóvel ou ao computador com a app do ntfy. O texto passa pelo servidor do ntfy. No ntfy.sh, quem souber o tópico lê os avisos: escolhe um difícil de adivinhar.')}
    ${card('discord','Discord','Escreve num canal teu. Cria o webhook em Definições do canal › Integrações.')}
    ${card('email','Email','Um email por aviso. Para receberes menos, liga o resumo em Horas.')}
    ${vBrowser(A,dsw,hide)}
    <div class="card"><h2>Outros destinos</h2><div class="mut" style="font-size:13px;padding-bottom:12px">Mais canais, com nome. Por exemplo, um do Discord só para os investimentos. Depois escolhes em Avisos o que vai para cada um.</div>
     ${c.extra.filter(x=>x.type!=='web').map(x=>`<div class="alk"><div class="tgl"><div><b>${esc(x.name)}</b><div class="mut">${CN[x.type]}</div></div>${dsw(x.id,'on',x.on,x.name)}</div><div style="height:8px"></div>${form(A,x.id,x.type,x)}${hide(x.id,x.hide,x.name)}</div>`).join('')}
     <div class="alch" style="padding:14px 0 0"><select id="alnt" aria-label="Tipo de destino">${OUT.map(t=>`<option value="${t}">${CN[t]}</option>`).join('')}</select><input id="alnn" maxlength="30" placeholder="Nome do destino" aria-label="Nome do destino"><button type="button" class="b" id="alnew">Adicionar</button></div></div>`; }
  function vBrowser(A,dsw,hide){ findMe(); const L=A.cfg.extra.filter(x=>x.type==='web'), me=here();
    return `<div class="card">${line('Browser','Chega ao computador ou ao telemóvel mesmo com esta página fechada. O texto vai cifrado e só este browser o consegue ler. No iPhone e no iPad, junta primeiro o Mealheiro ao ecrã principal.',me||!canPush()||!A.pushKey?'':'<button type="button" class="b" id="alweb" style="flex:none">Avisar neste browser</button>')}
     ${canPush()?'':`<div class="mut" style="font-size:13px;padding-bottom:10px">${window.isSecureContext?'Este browser não aceita avisos.':'Só funciona quando abres o Mealheiro por HTTPS.'}</div>`}
     ${L.map(x=>`<div class="alk"><div class="tgl"><div><b>${esc(x.name)}</b>${x===me?'<div class="mut">Este browser</div>':''}</div>${dsw(x.id,'on',x.on,x.name)}</div><div class="alo"><button type="button" class="b pp altest" data-c="${x.id}">Testar</button><button type="button" class="b pp aldel" data-d="${x.id}">Apagar</button></div>${hide(x.id,x.hide,x.name)}</div>`).join('')}</div>`; }
  function vDigest(A){ const k=A.cfg.kinds.resumo;
    return `<div class="card">${line('Resumo dos avisos','Junta os avisos discretos numa só mensagem. Se não houver nenhum, não é enviado.',sw('kinds.resumo.on',k.on,'Resumo dos avisos'))}
     ${k.on?`<div class="alo" style="border-top:1px solid var(--line);padding:12px 0">${sel('kinds.resumo.every',k.every,[['day','Todos os dias'],['week','Uma vez por semana']],'De quanto em quanto tempo')}${k.every==='week'?sel('kinds.resumo.wd',k.wd,[1,2,3,4,5,6,0].map(d=>[d,DAYS[d]]),'Dia da semana'):''}${time('kinds.resumo.at',k.at,'Hora do resumo')}</div>
     ${line('Juntar também os outros avisos','Os que já te chegaram desde o último resumo.',sw('kinds.resumo.all',k.all,'Juntar também os outros avisos'))}
     <div class="alo" style="border-top:1px solid var(--line);padding-top:12px">${chips(A,'resumo')}</div>${dests(A.cfg).some(([h,,on])=>on&&k.ch[h])?'':'<div class="warn" style="margin-top:10px">O resumo ainda não tem por onde sair: escolhe um canal ligado.</div>'}`:''}</div>`; }
  function vHours(A){ const q=A.cfg.quiet, p=A.cfg.pause, span=(a,b)=>`<span class="alt">${time('quiet.'+a,q[a],'Início do silêncio')} às ${time('quiet.'+b,q[b],'Fim do silêncio')}</span>`;
    return `<div class="card">${line('Horas de silêncio','Os avisos normais esperam pelo fim. Se forem mais de três, chegam juntos.',sw('quiet.on',q.on,'Horas de silêncio'))}
     ${q.on?`${line(q.we?'De domingo a quinta':'Todos os dias','Hora do servidor.',span('from','to'))}${line('Outro horário ao fim de semana','Nas noites de sexta e de sábado.',sw('quiet.we',q.we,'Outro horário ao fim de semana'))}${q.we?line('Sexta e sábado','Até à manhã seguinte.',span('wfrom','wto')):''}`:''}</div>
    <div class="card">${line('Pausa',p.until?`Em pausa até ${alertAt(p.until)}. O que acontecer entretanto fica guardado e chega no fim.`:'Para tudo durante um tempo. O que acontecer entretanto fica guardado e chega no fim.',p.until?'<button type="button" class="b alpause" data-h="">Acabar a pausa</button>':'')}
     ${p.until?'':'<div class="alo"><button type="button" class="b pp alpause" data-h="1">Uma hora</button><button type="button" class="b pp alpause" data-h="d">Até amanhã às 8h</button><button type="button" class="b pp alpause" data-h="168">Uma semana</button></div>'}
     ${line('Deixar passar os urgentes','Mesmo em pausa.',sw('pause.urgent',p.urgent,'Deixar passar os urgentes'))}</div>${vDigest(A)}`; }
  function vLog(A){ const n=news().length, max=S.alMax||30;
    return `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Últimos avisos</h2><span class="row" style="margin:0">${n?'<button type="button" class="b alseen">Marcar como vistos</button>':''}<button type="button" class="b" id="alcheck" ${S.alBusy?'disabled':''}>${S.alBusy?'A verificar…':'Verificar agora'}</button></span></div>
     <div class="mut" style="font-size:12px;padding-bottom:10px">${A.cfg.on&&A.last?'Últimos preços: '+alertAt(A.last)+'. ':''}Ficam aqui os dos últimos 90 dias.${A.error?` <span class="neg">${esc(A.error)}</span>`:''}</div>
     ${A.log.slice(0,max).map(row).join('')||'<div class="mut" style="margin-top:8px">Ainda não houve avisos. A primeira verificação só regista como estão as coisas, sem avisar.</div>'}${A.log.length>max?'<button type="button" class="b" id="almore" style="margin-top:12px">Ver mais</button>':''}</div>`; }
  const TABS=[['kinds','Avisos',vKinds],['ch','Canais',vChannels],['hours','Horas',vHours],['log','Histórico',vLog]];
  function vAlertsCfg(){
    const A=S.alerts; if(!A) return '<div class="card">A carregar…</div>'; if(A.err) return `<div class="card"><div class="warn">${esc(A.err)}</div></div>`;
    const cur=TABS.find(t=>t[0]===S.alTab)||TABS[0], n=news().length, off=!dests(A.cfg).some(d=>d[2]);
    return `<div class="seg altabs" role="group" aria-label="Avisos">${TABS.map(([k,l])=>`<button type="button" class="altab${k===cur[0]?' on':''}" data-t="${k}" aria-pressed="${k===cur[0]}">${l}${k==='log'&&n?` (${n})`:''}</button>`).join('')}</div>
     ${A.cfg.pause.until&&cur[0]!=='hours'?`<div class="warn alrt"><span>${ico('alert')}Avisos em pausa até ${alertAt(A.cfg.pause.until)}</span><button type="button" class="b pp alpause" data-h="">Acabar a pausa</button></div>`:''}
     ${off&&cur[0]==='kinds'?`<div class="warn alrt"><span>${ico('alert')}Não tens nenhum canal ligado: os avisos só aparecem aqui.</span><button type="button" class="b pp altab" data-t="ch">Canais</button></div>`:''}${cur[2](A)}`;
  }
  // «kinds.banco.days», 7 → { kinds: { banco: { days: 7 } } }
  const nest=(k,v)=>k.split('.').reduceRight((o,p)=>({[p]:o}),v);
  function bindAlerts(on){
    const put=async(b,msg)=>{ const y=scrollY; try{ S.alerts=await api('alerts',{method:'PUT',body:b}); if(msg) toast(msg); }catch(e){ toast(e.message); } render(); scrollTo(0,y); };
    // o que está escrito nos campos de um destino; os que guardam segredos só vão se tiverem alguma coisa
    const fields=d=>Object.fromEntries([...document.querySelectorAll(`[data-ch="${d}"] input`)].filter(i=>i.type!=='password'||i.value.trim()).map(i=>[i.dataset.f,i.value.trim()]));
    // muda um destino: os três canais têm campos próprios, os outros vão numa lista ({ id } sozinho fica como está)
    const dest=(d,b)=>OUT.includes(d)?{[d]:b}:{extra:S.alerts.cfg.extra.map(x=>x.id===d?{id:d,...b}:{id:x.id})};
    // na lista do topo, tratar um aviso deixa-a aberta; abrir um fecha-a
    on('.bell .alr button,.bell .alseen','click',()=>{ S.bellKeep=true; }); on('.bell .srow','click',()=>document.querySelector('.bell').removeAttribute('open'));
    on('.bellall','click',()=>{ S.alTab='log'; X.go('def','avisos'); });
    on('.goalerts','click',()=>X.go('invs','ativos'));
    on('.altab','click',e=>{ S.alTab=e.currentTarget.dataset.t; render(); });
    on('.alseen','click',async e=>{ const k=e.currentTarget.dataset.k; try{ S.alerts=await api('alerts/seen',{method:'POST',body:k?{kind:k}:{}}); }catch(x){ toast(x.message); } render(); });
    on('.alsw','change',e=>{ put(nest(e.target.dataset.k,e.target.checked)); });
    on('.aldsw','change',e=>{ const {d,f}=e.target.dataset, v=e.target.checked; put(f==='hide'&&OUT.includes(d)?{hide:{[d]:v}}:dest(d,f==='on'?{...fields(d),on:v}:{hide:v})); });
    on('.alsel','change',e=>{ const v=e.target.value; put(nest(e.target.dataset.k,/^\d+$/.test(v)?+v:v)); });
    on('.altm','blur',e=>{ if(e.target.value&&e.target.value!==e.target.defaultValue) put(nest(e.target.dataset.k,e.target.value)); });
    on('.alch1','click',e=>{ const b=e.currentTarget; put(nest(b.dataset.k,b.getAttribute('aria-pressed')!=='true')); });
    on('.alpause','click',e=>{ const h=e.currentTarget.dataset.h, d=new Date(); if(h==='d'){ d.setDate(d.getDate()+1); d.setHours(8,0,0,0); } else d.setTime(d.getTime()+ +h*3600e3); put({pause:{until:h?d.toISOString():null}}); });
    on('#algap','change',e=>{ const v=num(e.target.value); if(v==null||v<0||v>20){ toast('A folga tem de estar entre 0 e 20%'); return render(); } put({gap:v}); });
    on('.alsave','click',e=>{ const d=e.currentTarget.dataset.d; put(dest(d,fields(d)),'Guardado'); });
    on('.alclear','click',e=>{ const d=e.currentTarget.dataset.d; put(dest(d,d==='ntfy'?{token:null}:{on:false,url:null}),'Apagado'); });
    on('.aldel','click',async e=>{ const d=e.currentTarget.dataset.d, me=here(); if(me&&me.id===d) try{ const s=await mySub(); if(s) await s.unsubscribe(); S.alFp=''; }catch(_){ /* o servidor deixa de enviar na mesma */ } put({extra:S.alerts.cfg.extra.filter(x=>x.id!==d).map(x=>({id:x.id}))},'Apagado'); });
    on('#alweb','click',async e=>{ const b=e.currentTarget; b.disabled=true; try{ const sub=await subscribe(); await put({extra:[...S.alerts.cfg.extra.map(x=>({id:x.id})),{type:'web',name:myName(),on:true,sub}]},'Este browser já recebe avisos'); }catch(x){ toast(x.message); render(); } });
    // avisos à medida: o que está a ser escrito fica em S.alRule, para não se perder quando a página se redesenha
    on('.alrf','input',e=>{ S.alRule[e.target.dataset.f]=e.target.value; });
    on('.alrf','change',e=>{ if(e.target.dataset.f==='f'){ const y=scrollY; S.alRule={f:e.target.value,ref:'',op:'below',v:S.alRule.v}; render(); scrollTo(0,y); } });
    on('.alradd','click',e=>{ const k=e.currentTarget.dataset.k, d=S.alRule, v=d.f==='mov'&&!String(d.v).trim()?0:num(d.v), need=WATCH.find(w=>w[0]===d.f)[2], ref=(need==='acc'?d.ref||(accs()[0]||{}).id:d.ref)||''; if(need==='text'&&!ref.trim()) return toast('Escreve o texto a procurar'); if(need==='acc'&&!ref) return toast('Ainda não tens contas');
      if(v==null||(d.f==='parado'&&!(v>=1&&v<=365&&v%1===0))) return toast(d.f==='parado'?'Escreve os dias, de 1 a 365':'Escreve um valor'); S.alRule=null; put(nest(k,[...S.alerts.cfg.kinds.medida.list,{f:d.f,ref,op:d.op,v}]),'Aviso criado'); });
    on('.alrdel','click',e=>{ const {k,id}=e.currentTarget.dataset; put(nest(k,S.alerts.cfg.kinds.medida.list.filter(r=>r.id!==id)),'Apagado'); });
    on('#alnew','click',()=>{ const name=$('#alnn').value.trim(); if(!name) return toast('Dá um nome a este destino'); put({extra:[...S.alerts.cfg.extra.map(x=>({id:x.id})),{type:$('#alnt').value,name}]}); });
    on('.alnum','change',e=>{ const {k,min,max,int}=e.target.dataset, v=num(e.target.value); if(v==null||v<+min||v>+max||(int&&v%1)){ toast(int?`Escreve um número inteiro entre ${min} e ${max}`:`Escreve um valor entre ${min} e ${max}`); return render(); } put(nest(k,v)); });
    const calar=async(b,msg)=>{ const y=scrollY; try{ S.alerts=await api('alerts/mute',{method:'POST',body:b}); toast(msg); }catch(x){ toast(x.message); } render(); scrollTo(0,y); };
    on('.almute','click',e=>calar({id:e.currentTarget.dataset.id},'Não te aviso mais disto. Podes voltar atrás em Definições › Avisos.'));
    on('.alunmute','click',e=>{ const {kind,ref}=e.currentTarget.dataset; calar({kind,ref,off:true},'Volto a avisar'); });
    on('.alrem','click',async e=>{ const {id,off}=e.currentTarget.dataset; try{ S.alerts=await api('alerts/remind',{method:'POST',body:{id,off:!!off}}); if(!off) toast('Volta amanhã às 9h'); }catch(x){ toast(x.message); } render(); });
    on('.altest','click',async e=>{ const b=e.currentTarget; b.disabled=true; try{ await api('alerts/test',{method:'POST',body:b.dataset.kind?{kind:b.dataset.kind}:{channel:b.dataset.c}}); toast('Aviso de teste enviado'); }catch(x){ toast(x.message); } b.disabled=false; });
    on('#almore','click',()=>{ S.alMax=(S.alMax||30)+50; const y=scrollY; render(); scrollTo(0,y); });
    on('#alcheck','click',async()=>{ S.alBusy=true; render(); try{ S.alerts=await api('alerts/check',{method:'POST',body:{}}); }catch(e){ toast(e.message); } S.alBusy=false; render(); });
  }
  return {news,bell,drawBell,card,vAlertsCfg,bindAlerts};
}
