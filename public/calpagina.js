// Investimentos › Carteira › Calendário: próximos dividendos e apresentações de resultados do que se tem e do que se segue.
// As contas estão em calendario.js (as mesmas do MCP); os dados vêm de api/calendar, que os guarda no servidor. Usa as funções de app.js, que chegam quando a app arranca.
(function(){
'use strict';
const Invest=window.Invest, Calendario=window.Calendario;
window.CalPagina=function({S,$,esc,ico,api,seg,eur,money,fdate,today,mLabel,MN,DOWL,low,pad2,opn,emptyBox,openPanel,dayLabel,derive,render,go,invAccs,wList}){
const calOn=()=>S.tab==='invs'&&S.sec.invs==='cal';
// tudo o que muda a resposta: se mudar, pede-se outra vez
const calKey=T=>JSON.stringify([S.settings.avKey||'',T.map(t=>[t.sym,t.us,t.held])]);
async function loadCal(key){
  if(S.calBusy) return; S.calBusy=true;
  try{ const r=await api('calendar'); S.cal={...r,key2:key,at:Date.now()}; }catch(e){ S.cal={...(S.cal||{items:{}}),key2:key,at:Date.now(),busy:false,err:e.message}; }
  S.calBusy=false; if(calOn()) render();
}
const CAL_T={ex:'Dia sem direito ao dividendo',pay:'Pagamento de dividendo',res:'Resultados'};
const calDow=d=>DOWL[new Date(d+'T12:00:00Z').getUTCDay()].slice(0,3);
const calPs=e=>money(e.amt,e.ccy,e.amt<0.1?4:2);
function calSub(e){
  if(e.type==='res') return [CAL_T.res,e.end?'trimestre até '+fdate(e.end):'',e.time==='pre-market'?'antes da abertura':e.time==='post-market'?'depois do fecho':'',e.eps!=null?'esperados '+money(e.eps,e.eccy)+' por ação':''].filter(Boolean).join(' · ');
  const d=e.div; if(e.type==='pay') return `Pagamento · ${calPs(e)} por ação`;
  return [`Dia sem direito · ${calPs(e)} por ação`,d.pay?'paga a '+fdate(d.pay):'pagamento por anunciar'].join(' · ');
}
// com o dividendo já no dia do pagamento, o valor não se repete no dia sem direito
const calVal=e=>e.type!=='res'&&e.held&&e.total!=null&&(e.type==='pay'||!e.div.pay)?`<b class="pos">${eur(e.total)}</b>`:'';
const calRow=e=>`<div class="lr" ${opn('sym',e.sym)}><span class="d">${calDow(e.date)} ${+e.date.slice(8)}</span><i class="cdot c${e.type}${e.est?' cest':''}"></i><span class="t">${esc(e.name.slice(0,50))}${e.est?' <span class="pill">Prevista</span>':''}<small>${calSub(e)}</small></span>${calVal(e)}</div>`;
function calData(D,ws){
  const ids=ws.map(w=>w.a.id), PF=Invest.portfolio(S.settings,D.dg), all=Calendario.titles(S.settings,PF.positions), key=calKey(all);
  clearTimeout(S.calTmr);
  // enquanto o servidor ainda anda a pedir datas, volta-se a perguntar
  if(!S.cal||S.cal.key2!==key||(!S.cal.busy&&Date.now()-S.cal.at>18e5)) setTimeout(()=>loadCal(key),0);
  else if(S.cal.busy) S.calTmr=setTimeout(()=>{ if(calOn()) loadCal(key); },2600);
  const T=Calendario.titles(S.settings,PF.positions.filter(x=>ids.includes(x.acc))).filter(t=>t.held||!S.calMine);
  return {all,B:Calendario.build(S.settings,T,(S.cal||{}).items,{today:today(),eurusd:PF.eurusd})};
}
const calShown=B=>{ const f=S.calT||'all'; return B.ev.filter(e=>f==='all'||(f==='res')===(e.type==='res')); };
function vCal(D,ws){
  const {all,B}=calData(D,ws), R=S.cal||{busy:true,items:{}}, td=today(), m0=td.slice(0,7), m1=Calendario.plus(td,365).slice(0,7);
  if(!all.length) return emptyBox('Ainda sem empresas no calendário','Aparecem aqui os dividendos e os resultados das ações e fundos que tens com símbolo do Yahoo e dos que segues na watchlist.','');
  const m=S.calM=S.calM&&S.calM>=m0&&S.calM<=m1?S.calM:m0, E=calShown(B), L=E.filter(e=>e.date.startsWith(m)), first=!S.cal;
  const k=(l,v,s)=>`<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`, kn=(l,e,s)=>e?`<div class="kpi clk" ${opn('sym',e.sym)}><div class="l">${l}</div><div class="v vt">${esc(e.name)}</div><div class="s">${s}</div></div>`:k(l,'–',R.busy?'A procurar…':'Sem datas conhecidas');
  const np=B.ev.find(e=>e.held&&e.date>=td&&(e.type==='pay'||(e.type==='ex'&&!e.div.pay))), nr=B.ev.find(e=>e.type==='res'&&e.date>=td), sure=B.months.reduce((s,x)=>s+x.sure,0), est=e=>e.est?' · prevista':'';
  const kp=`<div class="grid g3">${k('Dividendos em 12 meses',eur(B.total,0),`${eur(sure,0)} já anunciados · antes de impostos`)}${kn('Próximo dividendo',np,np?`${fdate(np.date)}${np.total!=null?' · '+eur(np.total):''}${est(np)}`:'')}${kn('Próximos resultados',nr,nr?fdate(nr.date)+est(nr):'')}</div>`;
  // grelha do mês, de segunda a domingo
  const d1=m+'-01', lead=(new Date(d1+'T12:00:00Z').getUTCDay()+6)%7, n=new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).getUTCDate(), cells=[];
  for(let i=0;i<lead;i++) cells.push('<div class="cday off"></div>');
  for(let i=1;i<=n;i++){ const d=m+'-'+pad2(i), X=L.filter(e=>e.date===d);
    cells.push(`<div class="cday${d===td?' now':''}${d<td?' old':''}" ${X.length?opn('calday',d,1):''}>${X.length?`<button type="button" class="mopen">${i}</button>`:`<span>${i}</span>`}<div class="cdots">${X.slice(0,4).map(e=>`<i class="cdot c${e.type}${e.est?' cest':''}"></i>`).join('')}</div>${X.slice(0,3).map(e=>`<div class="cchip c${e.type}${e.est?' cest':''}" ${opn('sym',e.sym,1)} data-tip="${esc(e.name+'\n'+CAL_T[e.type]+(e.est?' (data prevista)':''))}">${esc(e.name)}</div>`).join('')}${X.length>3?`<small class="mut">e mais ${X.length-3}</small>`:''}</div>`); }
  const nav=(l,to,ic)=>`<button type="button" class="b pp calnav" data-m="${to}" aria-label="${l}" ${to<m0||to>m1?'disabled':''}>${ico(ic)}</button>`, step=x=>{ const t=new Date(Date.UTC(+m.slice(0,4),+m.slice(5)-1+x,1)); return t.toISOString().slice(0,7); };
  const ttl=MN[+m.slice(5)-1]+' '+m.slice(0,4), mx=Math.max(1,...B.months.map(x=>x.sure+x.est)), cur=B.months.find(x=>x.m===m), h=v=>(v/mx*100).toFixed(1);
  const msg=[R.err?'Não consegui obter as datas: '+esc(R.err):'',R.busy&&R.of?`A procurar datas: ${R.n} de ${R.of}…`:first?'A procurar datas…':'',
    R.key===false?'Com uma chave grátis da Alpha Vantage tens as datas de resultados e os dividendos já anunciados. Sem ela, tudo o que vês são previsões. <button type="button" class="lk" id="calkey">Pôr a chave</button>':'',R.warn?esc(R.warn):'',
    !R.busy&&R.left?`Falta confirmar os dividendos de ${R.left} ${R.left===1?'empresa':'empresas'}: a app pergunta por poucas de cada vez, para não gastar os pedidos do dia.`:'',
    !R.busy&&R.bad&&R.bad.length?'O Yahoo não deu os dividendos de '+esc(R.bad.join(', '))+'.':'',B.noFx.length?'Sem câmbio para '+esc(B.noFx.join(', '))+': esses dividendos não entram nos totais.':''].filter(Boolean);
  return `${kp}<div class="fbar">${seg('Mostrar',[['all','Tudo'],['div','Dividendos'],['res',CAL_T.res]],S.calT||'all','caltype')}${wList().length?seg('Ativos',[['0','Tudo o que sigo'],['1','Só o que tenho']],S.calMine?'1':'0','calmine'):''}</div>
  ${msg.length?`<div class="card mut calmsg">${msg.map(x=>`<div>${x}</div>`).join('')}</div>`:''}
  <div class="cols c21"><div class="card"><div class="ch"><h2>${ttl}</h2><div class="row" style="gap:4px;margin:0">${nav('Mês anterior',step(-1),'left')}<button type="button" class="b pp calnav" data-m="${m0}" ${m===m0?'disabled':''}>Hoje</button>${nav('Mês seguinte',step(1),'right')}</div></div>
    <div class="cgrid">${[1,2,3,4,5,6,0].map(i=>`<div class="cdow">${DOWL[i].slice(0,3)}</div>`).join('')}${cells.join('')}</div>
    <div class="leg cleg2"><span><i class="cdot cpay"></i>Pagamento</span><span><i class="cdot cex"></i>Dia sem direito</span><span><i class="cdot cres"></i>Resultados</span><span><i class="cdot cpay cest"></i>Contorno: data prevista</span></div></div>
   <div class="card"><div class="ch"><h2>Em ${low(ttl)}</h2>${cur&&cur.sure+cur.est>0&&S.calT!=='res'?`<b>${eur(cur.sure+cur.est)}</b>`:''}</div><div class="plist callist">${L.map(calRow).join('')||`<div class="mut">${R.busy?'A procurar datas…':'Nada marcado neste mês.'}</div>`}</div></div></div>
  <div class="card"><div class="ch"><h2>Dividendos por mês</h2></div><div class="mbars">${B.months.map(x=>`<div class="mb calnav${x.m===m?' on':''}" data-m="${x.m}" role="button" tabindex="0" aria-label="${esc(mLabel(x.m)+': '+eur(x.sure+x.est))}" data-tip="${esc(mLabel(x.m)+': '+eur(x.sure+x.est)+(x.est?`\n${eur(x.sure)} anunciados, ${eur(x.est)} previstos`:''))}">${x.est?`<i class="cbe" style="height:${h(x.est)}%"></i>`:''}${x.sure||!x.est?`<i class="cbs${x.est?' cb2':''}" style="height:${h(x.sure)}%"></i>`:''}<span>${MN[+x.m.slice(5)-1]}</span></div>`).join('')}</div>
   <div class="leg cleg2"><span><i class="cbs"></i>Já anunciado</span><span><i class="cbe"></i>Previsto</span></div></div>
  <details class="card help"><summary>De onde vêm estas datas</summary><div class="mut"><p><b>Dividendos.</b> Os anunciados vêm da Alpha Vantage. Os previstos repetem o que cada empresa pagou no último ano, nas mesmas alturas, e podem mudar. Os valores usam as unidades que tens hoje e o câmbio guardado, antes de impostos.</p><p><b>Dia sem direito.</b> Para receber o dividendo tens de ter comprado até à véspera desse dia.</p><p><b>Resultados.</b> A Alpha Vantage pode mudar uma data até a empresa a confirmar. Só há datas para empresas cotadas nos Estados Unidos ou com o símbolo americano indicado na página do ativo.</p></div></details>`;
}
function openCalDay(d){ const {B}=calData(derive(),invAccs().filter(a=>!S.invAcc||a.id===S.invAcc).map(a=>({a}))); openPanel(dayLabel(d),`<div class="mdet plist">${calShown(B).filter(e=>e.date===d).map(calRow).join('')}</div>`); }
function bindCal(on){
  if(!calOn()) return;
  on('.calnav','click',e=>{ S.calM=e.currentTarget.dataset.m; render(); });
  on('div.calnav','keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); e.currentTarget.click(); } });
  on('.caltype','click',e=>{ S.calT=e.currentTarget.dataset.v; render(); });
  on('.calmine','click',e=>{ S.calMine=e.currentTarget.dataset.v==='1'; render(); });
  on('#calkey','click',()=>go('def','cot'));
}
return {vCal,bindCal,openCalDay};
};
})();
