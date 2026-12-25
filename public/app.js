(function(){
'use strict';
const P = window.Parsers, TG = window.Tags, SB = window.Subs, OR = window.Orc, GL = window.Goals, AB = window.Abates, PV = window.Prev;
const $ = (s, el=document) => el.querySelector(s);
const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// valores na moeda base (EUR por omissão; muda em Património)
const eur = (n, d=2) => { if(n==null||isNaN(n)) return '–'; const c=/^[A-Z]{3}$/.test((S.settings||{}).baseCcy||'')?S.settings.baseCcy:'EUR'; try{ return new Intl.NumberFormat('pt-PT',{style:'currency',currency:c,minimumFractionDigits:d,maximumFractionDigits:d}).format(n); }catch(_){ return (+n).toFixed(d)+' '+c; } };
const pct = n => (n==null||!isFinite(n)) ? '–' : (n*100).toFixed(1).replace('.',',')+'%';
const MN = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
// datas na língua da página; em inglês os meses levam maiúscula
const PT=document.documentElement.lang.startsWith('pt'), LOC=PT?'pt-PT':'en-GB', low=s=>PT?s.toLowerCase():s;
const mLabel = k => MN[+k.slice(5,7)-1]+' '+k.slice(2,4);
const PTM = {janeiro:1,fevereiro:2,março:3,marco:3,abril:4,maio:5,junho:6,julho:7,agosto:8,setembro:9,outubro:10,novembro:11,dezembro:12};
const KINDS = {income:'Rendimento',expense:'Despesa',transfer:'Transf. própria',pass:'Terceiros (neutro)'};

// ---------- estado ----------
const S = { qmsg:"", sel:new Set(), batches:{}, settings:{rules:[],overrides:{},prices:{},eurusd:null,cats:null,splits:{},catAlias:{},subAlias:{},catDel:[],tickers:{},quotes:{}}, db:null, base:null, dbOk:false, tab:'resumo', sec:{resumo:'geral',mov:'lista',imp:'imp',def:'look',inv:'geral',invs:'geral'}, range:'YTD', ser:{inc:true,exp:true,inv:false,bal:true}, gran:'m', det:'sub', by:'', hid:new Set(), segOpen:true, segCats:{income:[],expense:[]}, dr:{m:null,cat:null,sub:null,kind:null,from:null}, open:new Set(), sort:{k:'date',d:-1}, drLim:300, showCol:false, scrollDr:false, log:[], busy:'', split:null,
  from:null, to:null, f:noF(), limit:150, lastInv:false };

// ---------- categorias ----------
const SEP='\t', OUT='Outros', NOCAT='Sem categoria';
// formatos de importação incluídos (podem ser desligados em Importar › Formatos de importação) e nome por defeito da conta
const BUILTIN={degiro:['DEGIRO (corretora) · Transações e Extrato de conta (CSV, Excel ou PDF)','.csv'],ca:['Crédito Agrícola · Excel de movimentos','.xlsx'],moey:['Moey · extrato mensal em PDF','.pdf'],cgd:['Caixa Geral de Depósitos · PDF «Consulta de movimentos»','.pdf']};
const DEF_ACC={degiro:'DEGIRO',ca:'Crédito Agrícola',moey:'Moey',cgd:'Caixa Geral de Depósitos'};
// i18n:off (nomes que ficam guardados; ver server/i18n.js)
const DEFAULT_CATS=[
 {name:'Casa',kind:'expense',subs:['Renda ou prestação','Água, luz e gás','Internet e telemóvel','Manutenção']},
 {name:'Alimentação',kind:'expense',subs:['Supermercado','Restaurantes e cafés','Entregas']},
 {name:'Transportes',kind:'expense',subs:['Combustível','Portagens e estacionamento','Transportes públicos e TVDE','Manutenção do carro']},
 {name:'Saúde',kind:'expense',subs:['Farmácia','Consultas e exames','Seguros de saúde']},
 {name:'Compras',kind:'expense',subs:['Roupa','Casa e bricolage','Eletrónica','Online']},
 {name:'Lazer e hobbies',kind:'expense',subs:['Streaming e media','Música','Videojogos','Jogos de mesa e cartas','Apostas','Tabaco e substâncias','Viagens','Saídas','Desporto','Outros hobbies']},
 {name:'Animais',kind:'expense',subs:['Alimentação e acessórios','Veterinário']},
 {name:'Pessoal',kind:'expense',subs:['Educação','Doações','Presentes']},
 {name:'Finanças e Estado',kind:'expense',subs:['Comissões bancárias','Juros da margem','Seguros','Impostos e taxas']},
 {name:'Salário',kind:'income',subs:['Ordenado','Subsídios (férias/Natal)','Prémios']},
 {name:'Trabalho extra',kind:'income',subs:['Recibos verdes','Vendas']},
 {name:'Investimentos',kind:'income',subs:['Juros','Dividendos','Rendas']},
 {name:'Estado',kind:'income',subs:['Reembolso de IRS','Prestações sociais']},
 {name:'Outros rendimentos',kind:'income',subs:['Presentes','Depósitos','Não identificado']},
 {name:'Transferências',kind:'other',sys:true,subs:['Internas','De terceiros']},
 {name:OUT,kind:'other',sys:true,subs:[NOCAT,'Levantamentos']},
];
// nomes antigos (categorias planas) -> categoria/subcategoria (para regras importadas de versões antigas)
const LEGACY={};
// ---------- regras por defeito ----------
const DEFAULT_RULES = [
 // Regras genéricas de partida, pensadas para bancos portugueses. Edita-as, apaga-as ou acrescenta as tuas em Movimentos › Regras.
 ['\\bSALARIO\\b|\\bVENCIMENTO\\b|ORDENADO','Salário','Ordenado','income'],
 ['REEMBOLSO ?(DE )?IRS|REEMB\\.? ?IRS','Estado','Reembolso de IRS','income'],
 ['benef iguais|entre contas proprias|TRF\\.? ?P/ CONTA PROPRIA','Transferências','Internas','transfer'],
 ['Dep\\.? ?Num|DEPOSITO NUMERARIO','Outros rendimentos','Depósitos','income'],
 ['IPS/|TRF MBW|MB WAY|Trf imediata|Trf crédito|TRANSFERENCIA','Transferências','De terceiros','sign'],
 ['NETFLIX|SPOTIFY|DISNEY|HBO|AMAZON PRIME|YOUTUBE|APPLE\\.COM|GOOGLE','Lazer e hobbies','Streaming e media','expense'],
 ['\\bMEO\\b|NOS COMUNIC|VODAFONE|\\bDIGI\\b|NOWO','Casa','Internet e telemóvel','expense'],
 ['EDP|GALP ENERGIA|ENDESA|IBERDROLA|GOLDENERGY|AGUAS|SMAS|EPAL','Casa','Água, luz e gás','expense'],
 ['UBER *EATS|GLOVO|BOLT FOOD','Alimentação','Entregas','expense'],
 ['WORTEN|FNAC|MEDIA ?MARKT|PCDIGA','Compras','Eletrónica','expense'],
 ['AMAZON|AMZN|ALIEXPRESS|SHEIN|TEMU','Compras','Online','expense'],
 ['STEAM|PLAYSTATION|NINTENDO|XBOX|EPIC GAMES|HUMBLE','Lazer e hobbies','Videojogos','expense'],
 ['BETCLIC|BETANO|PLACARD|SANTA CASA|JOGOS SC|SOLVERDE|ESC ?ONLINE|BWIN|POKERSTARS|CASINO','Lazer e hobbies','Apostas','expense'],
 ['TABAC|\\bIQOS\\b|HEETS|VAPE|SMOKE ?SHOP','Lazer e hobbies','Tabaco e substâncias','expense'],
 ['DISCOGS|BANDCAMP|VINIL|VINYL|DISCOS','Lazer e hobbies','Música','expense'],
 ['GINASIO|FITNESS|SOLINCA|HOLMES PLACE|GO ?FIT|VIVA ?GYM|BASIC-FIT|PADEL','Lazer e hobbies','Desporto','expense'],
 ['MCDONALD|BURGER KING|\\bKFC\\b|TELEPIZZA|PIZZA HUT|STARBUCKS|RESTAURANTE|PASTELARIA|CAFE |SNACK','Alimentação','Restaurantes e cafés','expense'],
 ['CONTINENTE|PINGO DOCE|LIDL|ALDI|INTERMARCHE|MINIPRECO|AUCHAN|MERCADONA|E\\.LECLERC|\\bSPAR\\b','Alimentação','Supermercado','expense'],
 ['FARMAC|WELLS','Saúde','Farmácia','expense'],
 ['HOSPITAL|CLINICA|\\bCUF\\b|LUZ SAUDE|LABORATORIO|ANALISES','Saúde','Consultas e exames','expense'],
 ['MEDIS|MULTICARE|ADVANCECARE','Saúde','Seguros de saúde','expense'],
 ['VETERIN|\\bVET\\b','Animais','Veterinário','expense'],
 ['\\bZU\\b|TIENDANIMAL|KIWOKO','Animais','Alimentação e acessórios','expense'],
 ['SEGURO|FIDELIDADE|ALLIANZ|GENERALI|TRANQUILIDADE|AGEAS|ZURICH|OK! ?TELESEGUROS','Finanças e Estado','Seguros','expense'],
 ['GALP|\\bBP\\b|REPSOL|PRIO|CEPSA|ESSO|COMBUST','Transportes','Combustível','expense'],
 ['VIA VERDE|BRISA|ASCENDI|PORTAGEM|PARKING|ESTACIONAMENTO|EMEL','Transportes','Portagens e estacionamento','expense'],
 ['\\bCP\\b|METRO|CARRIS|UBER|BOLT','Transportes','Transportes públicos e TVDE','expense'],
 ['PRIMARK|DECATHLON|ZARA|H&M','Compras','Roupa','expense'],
 ['IKEA|LEROY MERLIN|BRICOMARCHE|CONFORAMA','Compras','Casa e bricolage','expense'],
 ['PROPINA|UNIVERSIDADE|ESCOLA','Pessoal','Educação','expense'],
 ['Comiss|IMPOSTO SELO|MANUTENCAO CONTA|Disponibiliza','Finanças e Estado','Comissões bancárias','expense'],
 ['DONATIVO|DONATE','Pessoal','Doações','expense'],
 ['Pag\\. DUC|PAYSHOP|AT - AUTORIDADE|SEG SOCIAL|CONS REG','Finanças e Estado','Impostos e taxas','expense'],
 ['\\bLEV(ANTAMENTO)?\\b|DISP CARTAO|ATM','Outros','Levantamentos','expense'],
].map(([p,c,s,k]) => ({pattern:p, category:c, sub:s, kind:k, builtin:true}));
// 0.5: regras por defeito antigas (padrão) que foram divididas ou mudaram de categoria -> regras novas (categoria, subcategoria) que as substituem
const OLD_RULES={
 'NETFLIX|SPOTIFY|DISNEY|HBO|AMAZON PRIME|YOUTUBE|APPLE\\.COM|GOOGLE|\\bMEO\\b|NOS COMUNIC|VODAFONE|\\bDIGI\\b|NOWO':[['Lazer e hobbies','Streaming e media'],['Casa','Internet e telemóvel']],
 'AMAZON|AMZN|ALIEXPRESS|SHEIN|TEMU|WORTEN|FNAC':[['Compras','Eletrónica'],['Compras','Online']],
 'MCDONALD|BURGER KING|\\bKFC\\b|TELEPIZZA|PIZZA HUT|STARBUCKS|RESTAURANTE|PASTELARIA|CAFE |SNACK|UBER *EATS|GLOVO|BOLT FOOD':[['Alimentação','Entregas'],['Alimentação','Restaurantes e cafés']],
 'FARMAC|WELLS|HOSPITAL|CLINICA':[['Saúde','Farmácia'],['Saúde','Consultas e exames']],
 'VETERIN|\\bVET\\b|\\bZU\\b|TIENDANIMAL|KIWOKO':[['Animais','Veterinário'],['Animais','Alimentação e acessórios']],
 'VIA VERDE|BRISA|ASCENDI|PORTAGEM|PARKING|ESTACIONAMENTO|EMEL|\\bCP\\b|METRO|CARRIS|UBER|BOLT':[['Transportes','Portagens e estacionamento'],['Transportes','Transportes públicos e TVDE']],
 'PRIMARK|DECATHLON|IKEA|ZARA|H&M|LEROY MERLIN|BRICOMARCHE|CONFORAMA':[['Compras','Roupa'],['Compras','Casa e bricolage']],
};
// 0.5: categoria/subcategoria de despesa antiga -> nova ('Cat\tSub' ou só 'Cat' para as restantes subcategorias, que mantêm o nome)
const OLD_EXP={
 'Alimentação\tRestauração e lazer':['Alimentação','Restaurantes e cafés'],
 'Lazer\tJogos e digital':['Lazer e hobbies','Videojogos'], 'Lazer':['Lazer e hobbies'],
 'Casa e serviços\tSubscrições e telecom':['Lazer e hobbies','Streaming e media'],
 'Casa e serviços\tSeguros':['Finanças e Estado','Seguros'],
 'Casa e serviços\tTaxas e serviços':['Finanças e Estado','Impostos e taxas'],
 'Casa e serviços':['Casa'],
 'Transportes\tPortagens e outros':['Transportes','Portagens e estacionamento'],
 'Educação\tPropinas':['Pessoal','Educação'], 'Educação\t':['Pessoal','Educação'], 'Educação':['Pessoal'],
 'Doações\t':['Pessoal','Doações'], 'Doações':['Pessoal'],
 'Finanças':['Finanças e Estado'],
};
// i18n:on
// ---------- regras com condições (estilo filtros de email) ----------
const norm=x=>String(x==null?'':x).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const num=x=>{ const v=parseFloat(String(x).replace(/\s/g,'').replace(',','.')); return isNaN(v)?null:v; };
const FIELDS={text:['Descrição, contraparte ou nota','t'],desc:['Descrição','t'],cp:['Contraparte ou nota','t'],account:['Conta','a'],amount:['Valor (com sinal)','n'],abs:['Valor absoluto','n'],dir:['Sentido','d'],date:['Data','dt'],day:['Dia do mês','n']};
const OPS={t:[['contains','contém'],['ncontains','não contém'],['is','é exatamente'],['nis','não é'],['starts','começa por'],['ends','termina em'],['regex','corresponde à expressão']],
  a:[['is','é'],['nis','não é']], n:[['gt','maior que'],['lt','menor que'],['eq','igual a'],['between','entre']], d:[['in','é entrada (+)'],['out','é saída (−)']], dt:[['after','a partir de'],['before','até'],['between','entre']]};
const fval=(f,t)=>f==='text'?txText(t):f==='desc'?t.desc:f==='cp'?[t.counterparty,t.memo].filter(Boolean).join(' '):f==='account'?t.account:f==='amount'?t.amount:f==='abs'?Math.abs(t.amount):f==='day'?+t.date.slice(8,10):t.date;
function condTest(c){
  const ty=(FIELDS[c.f]||FIELDS.text)[1], v=(c.v||[]).filter(x=>String(x).trim()!=='');
  if(ty==='d') return t=>c.op==='in'?t.amount>0:t.amount<0;
  if(ty==='n'){ const a=num(v[0]), b=num(v[1]); if(a==null) return null;
    return t=>{ const x=fval(c.f,t); return c.op==='gt'?x>a:c.op==='lt'?x<a:c.op==='eq'?Math.abs(x-a)<0.005:(b!=null&&x>=Math.min(a,b)&&x<=Math.max(a,b)); }; }
  if(ty==='dt'){ const a=v[0], b=v[1]; if(!a) return null; return t=>{ const x=t.date; return c.op==='after'?x>=a:c.op==='before'?x<=a:(!!b&&x>=(a<b?a:b)&&x<=(a<b?b:a)); }; }
  if(ty==='a'){ if(!v.length) return null; return t=>(c.op==='is')===(v.includes(t.account)||(t.rawAccount!=null&&v.includes(t.rawAccount))); }
  if(!v.length) return null;
  if(c.op==='regex'){ let re; try{ re=new RegExp(v[0],'i'); }catch(e){ return null; } return t=>re.test(fval(c.f,t)); }
  const vs=v.map(norm), neg=c.op==='ncontains'||c.op==='nis';
  const m=x=>vs.some(q=>c.op==='contains'||c.op==='ncontains'?x.includes(q):c.op==='is'||c.op==='nis'?x===q:c.op==='starts'?x.startsWith(q):x.endsWith(q));
  return t=>{ const r=m(norm(fval(c.f,t))); return neg?!r:r; };
}
function compile(r){ if(r.on===false) return null; const ts=(r.conds||[]).map(condTest); if(!ts.length||ts.some(x=>!x)) return null;
  const all=r.match!=='any'; return {...r, test:t=>all?ts.every(f=>f(t)):ts.some(f=>f(t))}; }
const ruleValid=r=>(r.conds||[]).length>0&&(r.conds||[]).every(c=>!!condTest(c));
const fromPattern=(p,c,s,k)=>({name:'',on:true,match:'all',conds:[{f:'text',op:'regex',v:[p]}],category:c,sub:s,kind:k});
function condText(c){ const [fl,ty]=FIELDS[c.f]||FIELDS.text, op=(OPS[ty].find(o=>o[0]===c.op)||OPS[ty][0])[1], v=(c.v||[]).filter(x=>String(x).trim()!=='');
  if(ty==='d') return op; if(c.op==='between') return `${fl} ${op} ${v[0]||'?'} e ${v[1]||'?'}`;
  return `${fl} ${op} ${v.map(x=>'«'+x+'»').join(' ou ')||'?'}`; }
const ruleText=r=>(r.conds||[]).map(condText).join(r.match==='any'?' OU ':' E ');
let RULES = [];
const txText=t=>[t.desc,t.counterparty,t.memo].filter(Boolean).join(' ');
const ruleRes=(r,t)=>({category:r.category,sub:r.sub||'',kind:r.kind==='sign'?(t.amount>0?'income':'expense'):r.kind});
const origCats=n=>[n,...Object.keys(S.settings.catAlias).filter(o=>S.settings.catAlias[o]===n)];
function resolveDef(c,s){ const st=S.settings, sk=c+SEP+s; if(st.subAlias[sk]!==undefined) s=st.subAlias[sk];
  if(st.catDel.includes(c)) return [OUT,NOCAT]; if(st.catAlias[c]) c=st.catAlias[c]; return [c,s]; }
function getCat(n){ return S.settings.cats.find(c=>c.name===n); }
function ensureCat(c,s){ if(!c) return; let x=getCat(c); if(!x){ x={name:c,kind:'expense',subs:[]}; S.settings.cats.push(x); } if(s&&!x.subs.includes(s)) x.subs.push(s); }
// i18n:off
// versão das categorias por defeito: sobe quando DEFAULT_CATS muda e há uma migração nova
const CATS_V=8;
// 0.5: a categoria única «Rendimento» passa a Salário, Trabalho extra, Investimentos, Estado e Outros rendimentos.
// Só mexe se «Rendimento» ainda existir como categoria de rendimento; quem já a mudou fica como está.
function migrateIncomeCats(st){
  st.catsV=2; const i=st.cats.findIndex(c=>c.name==='Rendimento'&&c.kind==='income'); if(i<0) return;
  const old=st.cats[i], MAP={'Salário':['Salário','Ordenado'],'Depósitos':['Outros rendimentos','Depósitos']};
  const to=s=>MAP[s]||['Outros rendimentos',s||''];
  const fix=r=>{ if(r.category!=='Rendimento') return; const [c,sb]=to(r.sub||''); r.category=c; r.sub=sb; };
  st.rules.forEach(fix); Object.values(st.overrides).forEach(fix); Object.values(st.splits).forEach(a=>a.forEach(fix));
  st.cats.splice(i,1,...DEFAULT_CATS.filter(c=>c.kind==='income'&&!getCat(c.name)).map(c=>JSON.parse(JSON.stringify(c))));
  for(const s of old.subs) if(!MAP[s]) ensureCat('Outros rendimentos',s);
  for(const k of Object.keys(st.catAlias)) if(st.catAlias[k]==='Rendimento') delete st.catAlias[k];
}
// 0.5: despesas reorganizadas em Casa, Alimentação, Transportes, Saúde, Compras, Lazer, Animais, Pessoal e Finanças e Estado.
// As regras por defeito antigas que foram divididas são trocadas pelas novas; o resto das referências muda de nome.
// Categorias que o utilizador criou (ou já mudou de tipo) ficam como estão.
function migrateExpenseCats(st){
  st.catsV=3;
  const defOf=(c,sb)=>DEFAULT_RULES.find(r=>r.category===c&&r.sub===sb);
  st.rules=st.rules.flatMap(r=>{ const c=r.conds||[], nw=c.length===1&&c[0].f==='text'&&c[0].op==='regex'&&OLD_RULES[c[0].v[0]];
    return nw?nw.map(([cat,sb])=>{ const d=defOf(cat,sb); return {...fromPattern(d.pattern,cat,sb,d.kind),on:r.on!==false}; }):[r]; });
  const OLDC=new Set(Object.keys(OLD_EXP).map(k=>k.split(SEP)[0]));
  const isOld=n=>{ const c=getCat(n); return !!c&&c.kind==='expense'&&OLDC.has(n); };
  const to=(c,sb)=>OLD_EXP[c+SEP+sb]||[OLD_EXP[c]?OLD_EXP[c][0]:c,sb];
  const fix=r=>{ if(!isOld(r.category)) return; [r.category,r.sub]=to(r.category,r.sub||''); };
  const moved=[]; for(const c of st.cats) if(isOld(c.name)) for(const sb of c.subs) moved.push(to(c.name,sb));
  st.rules.forEach(fix); Object.values(st.overrides).forEach(fix); Object.values(st.splits).forEach(a=>a.forEach(fix));
  // tira as categorias antigas, põe as novas no lugar da primeira despesa e junta-lhes as subcategorias que vieram das antigas
  const old=new Set(st.cats.filter(c=>isOld(c.name)).map(c=>c.name));
  st.cats=st.cats.filter(c=>!old.has(c.name));
  const nw=DEFAULT_CATS.filter(c=>c.kind==='expense'&&!getCat(c.name)).map(c=>JSON.parse(JSON.stringify(c)));
  let i=st.cats.findIndex(c=>c.kind==='expense'); if(i<0) i=st.cats.findIndex(c=>c.kind!=='expense'); if(i<0) i=st.cats.length;
  st.cats.splice(i,0,...nw);
  for(const d of DEFAULT_CATS) if(d.kind==='expense'){ const c=getCat(d.name); if(c&&c.kind==='expense') for(const sb of d.subs) ensureCat(d.name,sb); }
  for(const [c,sb] of moved) ensureCat(c,sb);
  const ord=DEFAULT_CATS.map(c=>c.name), rk=c=>c.kind!=='expense'?-1:ord.includes(c.name)?ord.indexOf(c.name):ord.length;
  const ex=st.cats.filter(c=>c.kind==='expense').sort((a,b)=>rk(a)-rk(b)); let j=0; st.cats=st.cats.map(c=>c.kind==='expense'?ex[j++]:c);
  for(const k of Object.keys(st.catAlias)){ const v=st.catAlias[k]; if(old.has(v)) st.catAlias[k]=to(v,'')[0]; }
}
// 0.5: «Lazer» passa a «Lazer e hobbies» (Subscrições -> Streaming e media, Jogos -> Videojogos) e ganha regras
// para apostas, tabaco, música e desporto (Tabacaria e Drogas, de uma versão anterior, juntam-se em «Tabaco e substâncias» e Jogos passa a «Jogos de mesa e cartas»). Repetir é seguro (só junta o que falta).
function migrateLeisure(st){
  st.catsV=7; const N='Lazer e hobbies', MAP={'Subscrições':'Streaming e media','Jogos':'Videojogos'}, c=getCat('Lazer');
  if(c&&c.kind==='expense'&&!getCat(N)){
    const fix=r=>{ if(r.category!=='Lazer') return; r.category=N; r.sub=MAP[r.sub]||r.sub||''; };
    st.rules.forEach(fix); Object.values(st.overrides).forEach(fix); Object.values(st.splits).forEach(a=>a.forEach(fix));
    c.name=N; c.subs=c.subs.map(x=>MAP[x]||x);
    for(const k of Object.keys(st.catAlias)) if(st.catAlias[k]==='Lazer') st.catAlias[k]=N;
  }
  if(getCat(N)&&getCat(N).kind==='expense'){
    // nomes de subcategorias de versões anteriores desta mesma reorganização
    const RN={'Tabacaria':'Tabaco e substâncias','Drogas':'Tabaco e substâncias','Jogos':'Jogos de mesa e cartas'};
    const fixT=r=>{ if(r.category===N&&RN[r.sub]) r.sub=RN[r.sub]; };
    st.rules.forEach(fixT); Object.values(st.overrides).forEach(fixT); Object.values(st.splits).forEach(a=>a.forEach(fixT));
    const lc=getCat(N); lc.subs=[...new Set(lc.subs.map(x=>RN[x]||x))];
    for(const sb of DEFAULT_CATS.find(x=>x.name===N).subs) ensureCat(N,sb);
    const have=new Set(st.rules.map(r=>((r.conds||[])[0]||{}).v?.[0]));
    const add=DEFAULT_RULES.filter(r=>r.category===N&&['Apostas','Tabaco e substâncias','Música','Desporto'].includes(r.sub)&&!have.has(r.pattern)).map(r=>fromPattern(r.pattern,r.category,r.sub,r.kind));
    // antes da regra dos levantamentos, se ainda lá estiver, para ficarem junto das outras despesas
    const j=st.rules.findIndex(r=>r.category===OUT&&r.sub==='Levantamentos'); st.rules.splice(j<0?st.rules.length:j,0,...add);
  }
}
// 0.5: Transferências fica com Internas (Contas próprias) e De terceiros (Pessoas + a antiga categoria Terceiros).
// O tipo de cada movimento (transferência própria, terceiros neutro, pelo sinal) não muda.
function migrateTransfers(st){
  st.catsV=8; const N='Transferências', I='Internas', D='De terceiros', RN={'Contas próprias':I,'Pessoas':D};
  const tc=getCat('Terceiros'), merge=!!tc&&tc.sys;
  const fix=r=>{ if(r.category===N&&RN[r.sub]) r.sub=RN[r.sub]; else if(merge&&r.category==='Terceiros'){ r.category=N; r.sub=D; } };
  st.rules.forEach(fix); Object.values(st.overrides).forEach(fix); Object.values(st.splits).forEach(a=>a.forEach(fix));
  if(merge){ st.cats=st.cats.filter(c=>c!==tc); for(const k of Object.keys(st.catAlias)) if(st.catAlias[k]==='Terceiros') st.catAlias[k]=N; }
  let c=getCat(N); if(!c){ c={name:N,kind:'other',sys:true,subs:[]}; const j=st.cats.findIndex(x=>x.name===OUT); st.cats.splice(j<0?st.cats.length:j,0,c); }
  c.subs=[...new Set([I,D,...c.subs.map(x=>RN[x]||x)])];
  if(merge) for(const sb of tc.subs) ensureCat(N,sb);
}
// i18n:on
function migrate(){
  const st=S.settings; TG.ensure(st); SB.ensure(st); Sugerir.ensure(st);
  st.rules=st.rules||[]; st.overrides=st.overrides||{}; st.prices=st.prices||{}; st.splits=st.splits||{}; st.offsets=st.offsets||{}; st.abNo=st.abNo||{}; st.catAlias=st.catAlias||{}; st.subAlias=st.subAlias||{}; st.catDel=st.catDel||[]; st.tickers=st.tickers||{}; st.yahoo=st.yahoo||{}; st.quotes=st.quotes||{}; st.colors=st.colors||{}; st.formats=st.formats||[]; st.parsers=Object.assign({degiro:true,ca:true,moey:true,cgd:true},st.parsers||{}); st.accNames=Object.assign({},DEF_ACC,st.accNames||{}); migrateAccounts(st);
  if(!st.cats||!st.cats.length){ st.cats=JSON.parse(JSON.stringify(DEFAULT_CATS)); st.catsV=CATS_V; }
  if(!st.catsV) migrateIncomeCats(st);
  if(st.catsV<3) migrateExpenseCats(st);
  if(st.catsV<7) migrateLeisure(st);
  if(st.catsV<8) migrateTransfers(st);
  for(const r of st.rules) if(r.sub===undefined){ const l=LEGACY[r.category]; if(l){ r.category=l[0]; r.sub=l[1]; } else r.sub=''; }
  for(const o of Object.values(st.overrides)) if(o.sub===undefined){ const l=LEGACY[o.category]; if(l){ o.category=l[0]; o.sub=l[1]; } else o.sub=''; }
  if(!st.rulesV){ st.rules=[...st.rules, ...DEFAULT_RULES.map(r=>{ const [c,s]=resolveDef(r.category,r.sub); return {pattern:r.pattern,category:c,sub:s,kind:r.kind}; })]; st.rulesV=2; }
  for(const r of st.rules) if(!r.conds){ Object.assign(r,fromPattern(r.pattern||'',r.category,r.sub,r.kind)); delete r.pattern; delete r.builtin; }
  st.rulesV=3;
  for(const r of st.rules) ensureCat(r.category,r.sub);
  for(const o of Object.values(st.overrides)) ensureCat(o.category,o.sub);
  for(const p of Object.values(st.splits)) for(const x of p) ensureCat(x.category,x.sub);
}
function rebuildRules(){ migrate(); RULES = S.settings.rules.map((r,i)=>{ const c=compile(r); if(c) c.idx=i; return c; }).filter(Boolean); }
function classify(t){
  let ov = S.settings.overrides[t.id];
  if(ov&&ov.auto){ const m=P.marginClass(t,ov); if(m!==ov){ marginSub(m.category); ov=S.settings.overrides[t.id]=m; S.pendingSave=true; } }
  if(ov) return {category:ov.category, sub:ov.sub||'', kind:ov.kind, manual:!ov.auto};
  // movimento ainda sem classificação guardada (novo, acabado de importar): aplica as regras uma vez e guarda
  const r=t.hint?null:RULES.find(x=>x.category&&x.test(t)), res=P.marginClass(t,t.hint?hintRes(t):r?ruleRes(r,t):{category:OUT, sub:NOCAT, kind: t.amount>0?'income':'expense'}); if(res.sub===P.MARGIN) marginSub(res.category);
  S.settings.overrides[t.id]={...res,auto:true}; tagNew(t); S.pendingCls=(S.pendingCls||0)+1;
  return {...res, manual:false};
}
// categoria sugerida pelo leitor (Extrato de conta da DEGIRO: dividendos, impostos, comissões, depósitos…). Ganha às
// regras, que se enganariam com os nomes dos títulos (uma compra de ações da Amazon não é uma compra online).
// a subcategoria dos juros da margem nasce com as etiquetas que as comissões já tinham, porque era lá que eles estavam
function marginSub(c){ const x=getCat(c), T=S.settings.tagDefs||{}, k=c+SEP+P.MARGIN, o=T[c+SEP+'Comissões bancárias']; if(o&&!T[k]&&!(x&&x.subs.includes(P.MARGIN))) T[k]=o.slice(); ensureCat(c,P.MARGIN); }
function hintRes(t){ const h=t.hint; ensureCat(h.category,h.sub); return {category:h.category,sub:h.sub||'',kind:h.kind}; }
function partsOf(t){
  if(t.fparts) return t.fparts;
  const sp=S.settings.splits[t.id];
  if(sp && (t.kind==='expense'||t.kind==='income')){ const sg=t.amount<0?-1:1;
    return sp.map(x=>({category:x.category,sub:x.sub||'',amount:Math.round(sg*x.amount*100)/100,...(x.tags?{tags:x.tags}:{})})); }
  return [{category:t.category,sub:t.sub,amount:t.amount}];
}
// partes de uma divisão que não são rendimento nem despesa: «Transferências › De terceiros» (e outras
// subcategorias de Transferências) é fluxo de terceiros; «Transferências › Internas» é transferência própria
const TRF='Transferências', TRF_INT='Internas';
const neutralKind=(c,s)=>c===TRF?(s===TRF_INT?'transfer':'pass'):null;
const label=(c,s)=>s?c+' › '+s:c;
// ---------- ícones da interface (SVG de traço, nunca emojis) ----------
const UI_IC={
 scissors:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12"/>',
 x:'<path d="M18 6 6 18M6 6l12 12"/>',
 trash:'<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>',
 updown:'<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>', up:'<path d="m18 15-6-6-6 6"/>', down:'<path d="m6 9 6 6 6-6"/>', right:'<path d="m9 6 6 6-6 6"/>',
 alert:'<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
 ok:'<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
 fail:'<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>',
 left:'<path d="m15 6-6 6 6 6"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
 eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
 eyeoff:'<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
 redo:'<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
 dots:'<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
 cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 trophy:'<path d="M7 4h10v6a5 5 0 0 1-10 0z"/><path d="M7 6H4v1a4 4 0 0 0 3.5 4M17 6h3v1a4 4 0 0 1-3.5 4"/><path d="M12 15v5M8 20h8"/>',
 check:'<path d="m6 12.5 4 4 8-9"/>',
 dl:'<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
 // Super Tabela
 stl:'<path d="m3 17 5-6 4 4 9-10"/>', stb:'<path d="M4 20v-6h4v6zM10 20V4h4v16zM16 20V10h4v10z"/>', sts:'<path d="M5 20V4h5v16zM14 20V9h5v11zM5 12h5M14 15h5"/>',
 stm:'<path d="M3 12h2.500M8 12h2.500M13 12h2.500M18 12h3"/><path d="m3 19 5-4 5 2 8-13"/>', sttag:'<path d="M3 4h8l10 10-7 7L3 11z"/><path d="M7.500 8.500h.01"/>', grip:'<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>'};
const ico=(n,cls)=>`<svg class="sv${cls?' '+cls:''}" viewBox="0 0 24 24" aria-hidden="true">${UI_IC[n]}</svg>`;

// ---------- contas e ativos ----------
// Cada conta tem um tipo, e o tipo decide como se calcula o valor e em que grupo do património entra:
//  cash    Dinheiro      saldo dos movimentos (extratos ou movimentos à mão), na moeda da conta
//  invest  Investimento  posições (operações de compra e venda × cotação) + o dinheiro parado na conta. Um saldo negativo é
//                        dinheiro emprestado pela corretora (margem) e conta nas dívidas, em cada data
//  asset   Bem           valor estimado que registas em datas (casa, carro, terreno…)
//  debt    Dívida        cartão de crédito: saldo dos movimentos; empréstimos: capital em dívida registado em datas.
//                        Conta como património negativo; um empréstimo pode ficar ligado a um bem (a.link).
const KINDS_ACC={
 cash:{l:'Dinheiro',g:'liq',d:'Conta à ordem, poupança, carteira física. O valor é o saldo dos movimentos.',icon:'banco',color:'azul'},
 invest:{l:'Investimento',g:'inv',d:'Corretora, PPR, cripto, ouro. O valor são as posições (compras e vendas × cotação) mais o dinheiro parado na conta.',icon:'grafico',color:'roxo'},
 asset:{l:'Bem',g:'bens',d:'Casa, carro, terreno. O valor é o que registas em datas.',icon:'casa',color:'verde'},
 debt:{l:'Dívida',g:'div',d:'Conta como património negativo.',icon:'hipoteca',color:'vermelho'}};
// tipos de dívida: o cartão de crédito vive de movimentos, os empréstimos do capital em dívida registado em datas
const DEBTS={card:['Cartão de crédito','cartao'],mortgage:['Crédito habitação','hipoteca'],personal:['Crédito pessoal','emprestimo'],car:['Crédito automóvel','carro'],other:['Outra dívida','contrato']};
const accKind=a=>KINDS_ACC[a&&a.kind]?a.kind:'cash';
const isCard=a=>accKind(a)==='debt'&&a.debt==='card';
// contas que vivem de movimentos (dinheiro, investimento, cartão) e contas que vivem de valores em datas (bens, empréstimos)
const movBased=a=>{ const k=accKind(a); return k==='cash'||k==='invest'||isCard(a); };
const kindLabel=a=>accKind(a)==='debt'?(DEBTS[a.debt]||DEBTS.other)[0]:KINDS_ACC[accKind(a)].l;
const kindIcon=(k,debt)=>k==='debt'?(DEBTS[debt]||DEBTS.other)[1]:KINDS_ACC[k].icon;
// classes das posições dentro de uma conta de investimento
const CLASSES={
 cash:{l:'Dinheiro'},
 security:{l:'Títulos (ações, ETF, fundos, obrigações)'},
 crypto:{l:'Cripto'},
 metal:{l:'Metais preciosos'}};
const ACC_GROUPS=[['liq','Liquidez'],['inv','Investimentos'],['bens','Bens'],['div','Dívidas']];
// biblioteca de ícones que se podem escolher para cada conta (SVG de traço 24×24)
const ICON_GROUPS=[
 ['Dinheiro e bancos',[['banco','Banco','<path d="M3 21h18"/><path d="M5 21v-10M9.5 21v-10M14.5 21v-10M19 21v-10"/><path d="M12 3 21 8H3z"/>'],
  ['carteira','Carteira','<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M6 7 15 4l1.2 3"/><path d="M21 11h-4a2 2 0 0 0 0 4h4"/>'],
  ['cartao','Cartão','<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19"/><path d="M6 15h4"/>'],
  ['notas','Notas','<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>'],
  ['moedas','Moedas','<ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6"/><path d="M5 12v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6"/>'],
  ['mealheiro','Mealheiro','<path d="M19 9.5c1 .7 1.5 1.6 1.5 2.5h1v3h-1.6a7 7 0 0 1-2.4 2.4V20h-3v-1.6a8.6 8.6 0 0 1-3 0V20h-3v-2.6A6.5 6.5 0 0 1 5.5 12 6.5 6.5 0 0 1 12 6h3l3-2v4.5z"/><path d="M16 11h.01"/><path d="M2.5 10.5c0 1 .7 1.5 1.5 1.5"/>'],
  ['cofre','Cofre','<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5V10M12 14v1.5M8.5 12H10M14 12h1.5M7 21v1M17 21v1"/>'],
  ['globo','Globo','<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>']]],
 ['Investimentos',[['grafico','Gráfico','<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>'],
  ['velas','Velas','<path d="M7 3v4M7 15v6M17 5v4M17 15v4"/><rect x="5" y="7" width="4" height="8" rx="1"/><rect x="15" y="9" width="4" height="6" rx="1"/>'],
  ['pizza','Pizza','<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>'],
  ['percentagem','Percentagem','<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>'],
  ['cripto','Cripto','<circle cx="12" cy="12" r="9"/><path d="M9.5 7.5h3.75a2.25 2.25 0 0 1 0 4.5H9.5zM9.5 12h4.25a2.25 2.25 0 0 1 0 4.5H9.5zM9.5 7.5v9M11 6v1.5M13 6v1.5M11 16.5V18M13 16.5V18"/>'],
  ['bloco','Bloco','<path d="M12 2.5 20.5 7.5v9L12 21.5 3.5 16.5v-9z"/><path d="M12 7.5 16 9.75v4.5L12 16.5 8 14.25v-4.5z"/>'],
  ['ouro','Barras de ouro','<path d="M2.5 20h9l-1.5-5H4z"/><path d="M12.5 20h9l-1.5-5H14z"/><path d="M7.5 14h9L15 9H9z"/>'],
  ['diamante','Diamante','<path d="M6 4h12l3 5-9 11L3 9z"/><path d="M3 9h18M9 4l3 5 3-5M12 9v11"/>'],
  ['planta','Planta','<path d="M12 21v-9"/><path d="M12 12C12 8 9 5 4 5c0 4 3 7 8 7z"/><path d="M12 14c0-3 2.5-6 7-6 0 3.5-2.5 6-7 6z"/>'],
  ['escudo','Escudo','<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>']]],
 ['Bens',[['casa','Casa','<path d="M3 11 12 4l9 7"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>'],
  ['predio','Prédio','<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 7h.01M12 7h.01M16 7h.01M8 11h.01M12 11h.01M16 11h.01"/>'],
  ['terreno','Terreno','<path d="M3 20h18"/><path d="m3 20 6-9 4 5 3-4 5 8"/><circle cx="17" cy="6" r="2"/>'],
  ['carro','Carro','<path d="M5 17h14v-4.5L17 7H7l-2 5.5z"/><path d="M3 12.5h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>'],
  ['mota','Mota','<circle cx="5.5" cy="17" r="3"/><circle cx="18.5" cy="17" r="3"/><path d="M5.5 17 9 10h5l4.5 7M14 10l-1.5-4H10M9 10l3.5 7"/>'],
  ['barco','Barco','<path d="M3 17c1.5 1.5 3 1.5 4.5 0s3-1.5 4.5 0 3 1.5 4.5 0 3-1.5 4.5 0"/><path d="M5 14 4 10h16l-1 4"/><path d="M12 10V3l5 4h-5"/>'],
  ['arte','Arte','<rect x="3" y="4" width="18" height="16" rx="1"/><circle cx="9" cy="9.5" r="1.5"/><path d="m21 16-5-5-8 9"/>'],
  ['relogio','Relógio','<circle cx="12" cy="12" r="5"/><path d="M12 10v2l1.5 1"/><path d="M9 7.5 9.5 3h5l.5 4.5M9 16.5l.5 4.5h5l.5-4.5"/>'],
  ['computador','Computador','<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>'],
  ['caixa','Caixa','<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>']]],
 ['Dívidas',[['hipoteca','Hipoteca','<path d="M3 11 12 4l9 7"/><path d="M5 9.5V20h14V9.5"/><path d="m10 16.5 4-4"/><circle cx="10" cy="12.5" r=".8"/><circle cx="14" cy="16.5" r=".8"/>'],
  ['contrato','Contrato','<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/>'],
  ['emprestimo','Empréstimo','<path d="M3 15h3l4 3h6a2 2 0 0 0 0-4h-4"/><path d="M6 15V21M3 21h3"/><circle cx="15" cy="7" r="4"/><path d="M15 5.5v3"/>'],
  ['descida','Seta a descer','<path d="m3 7 6 6 4-4 8 8"/><path d="M15 17h6v-6"/>']]],
 ['Outros',[['educacao','Educação','<path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/><path d="M22 9v6"/>'],
  ['viagem','Viagem','<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>'],
  ['presente','Presente','<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M5 12v9h14v-9"/><path d="M12 8c-1.5-3-5-3-5-1s2.5 1 5 1c2.5 0 5 1 5-1s-3.5-2-5 1"/>'],
  ['coracao','Coração','<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/>'],
  ['estrela','Estrela','<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>'],
  ['pata','Pata','<circle cx="6" cy="10" r="2"/><circle cx="10" cy="6" r="2"/><circle cx="14" cy="6" r="2"/><circle cx="18" cy="10" r="2"/><path d="M12 12c-3 0-5.5 3.5-5.5 6 0 1.5 1.5 2.5 3 2 1-.3 1.7-.5 2.5-.5s1.5.2 2.5.5c1.5.5 3-.5 3-2 0-2.5-2.5-6-5.5-6z"/>']]]];
const ICONS=Object.fromEntries(ICON_GROUPS.flatMap(([,L])=>L.map(([k,l,p])=>[k,{l,p}])));
// cores que se podem escolher: [nome, tema claro, tema escuro]
const COLORS={azul:['Azul','#257de0','#4a9bf0'],turquesa:['Turquesa','#1f9a8a','#3fc4b2'],verde:['Verde','#1f8a4c','#3fbf75'],lima:['Lima','#6e9a1f','#9cc94a'],
 amarelo:['Amarelo','#c99a0a','#f0c23a'],laranja:['Laranja','#e0662e','#f08a55'],vermelho:['Vermelho','#d64545','#f06a6b'],rosa:['Rosa','#d6578a','#f07ca8'],
 roxo:['Roxo','#7b4fd6','#a385f5'],castanho:['Castanho','#9a6b3f','#c99a6e'],cinzento:['Cinzento','#6b7280','#9aa1ad'],neutro:['Preto/branco','#17181b','#eceef2']};
(function(){ const st=document.createElement('style'); st.textContent=Object.entries(COLORS).map(([k,[,l,d]])=>`.c-${k}{--ac:${l}}[data-mode="dark"] .c-${k}{--ac:${d}}`).join(''); document.head.appendChild(st); })();
const iconSvg=(k,cls)=>`<svg class="${cls||'aic'}" viewBox="0 0 24 24" aria-hidden="true">${(ICONS[k]||ICONS.caixa).p}</svg>`;
const GCOL={liq:'var(--cb)',inv:'var(--cv)',bens:'var(--s2)',div:'var(--bad)'};
const MANUAL_BATCH='b_manual';
const OZ_G=31.1034768, METALS=['XAU','XAG','XPT','XPD'];
const CCYS=['EUR','USD','GBP','CHF','JPY','CAD','AUD','BRL','SEK','NOK','DKK','PLN','CZK','HUF','CNY'];
const today=()=>new Date().toISOString().slice(0,10);
const rid=p=>p+Math.random().toString(36).slice(2,10);
const BASE=()=>/^[A-Z]{3}$/.test(S.settings.baseCcy||'')?S.settings.baseCcy:'EUR';
// valor em `ccy` para a moeda base (câmbio guardado em S.settings.fx[ccy].rate = quanto vale 1 ccy na moeda base)
function toBase(v,ccy){ if(v==null) return null; if(!ccy||ccy===BASE()) return v; const r=(S.settings.fx||{})[ccy]; return r&&r.rate>0?v*r.rate:null; }
const money=(n,ccy,d=2)=>{ if(n==null||isNaN(n)) return '–'; try{ return new Intl.NumberFormat('pt-PT',{style:'currency',currency:ccy||BASE(),minimumFractionDigits:d,maximumFractionDigits:d}).format(n); }catch(_){ return (+n).toFixed(d).replace('.',',')+' '+ccy; } };
const newAcc=(name,icon,color,kind)=>({id:rid('a_'),name:name||'Nova conta',kind:kind||'cash',aliases:[],icon:icon||'banco',color:color||'azul',ccy:BASE(),open:0,hidden:false});
const accById=id=>(S.settings.accounts||[]).find(a=>a.id===id);
const assetById=id=>(S.settings.assets||[]).find(a=>a.id===id);
// o nome que vem no extrato manda pela lista de aliases; o nome da conta só serve para mostrar
function accFind(raw){ const L=S.settings.accounts||[]; return L.find(a=>(a.aliases||[]).includes(raw))||L.find(a=>a.name===raw)||null; }
const accOfRow=r=>(r.accId&&accById(r.accId))||accFind(r.src==='degiro'?accName('degiro'):r.account);
const isDegiroAcc=a=>(a.aliases||[]).includes(accName('degiro'));
// cria uma conta para cada nome de extrato ainda sem dono (contas novas ao importar)
function ensureAccounts(rows){
  const st=S.settings; st.accounts=st.accounts||[]; let n=0;
  for(const r of rows){ if(r.accId&&accById(r.accId)) continue; const raw=r.src==='degiro'?accName('degiro'):r.account; if(!raw||accFind(raw)) continue;
    const a=r.src==='degiro'||r.src==='dgacc'?newAcc(raw,'grafico','roxo','invest'):newAcc(raw,'banco','azul','cash'); a.aliases=[raw]; st.accounts.push(a); n++; }
  if(n) S.pendingAcc=(S.pendingAcc||0)+n;
  return n;
}
// contas da versão 0.6 (tipo + forma de valorizar) -> contas + ativos + operações + valores
function migrateAccounts(st){
  st.accounts=Array.isArray(st.accounts)?st.accounts:[]; st.assets=st.assets||[]; st.trades=st.trades||[]; st.vals=st.vals||[]; st.fx=st.fx||{};
  const IC={bank:['banco','azul'],cash:['carteira','laranja'],broker:['grafico','roxo'],crypto:['cripto','amarelo'],metal:['ouro','amarelo'],realestate:['casa','verde'],other:['caixa','cinzento']};
  for(const a of st.accounts){ if(a.icon&&a.type===undefined&&a.mode===undefined) continue;
    const [ic,co]=IC[a.type]||IC.other, base=/^[A-Z]{3}$/.test(st.baseCcy||'')?st.baseCcy:'EUR', vals=(a.values||[]).filter(v=>v&&v.date&&isFinite(+v.value));
    if(a.mode==='qty'){ const cls=a.type==='metal'?'metal':a.qsrc==='stock'?'security':a.type==='crypto'||a.qsrc==='fx'?'crypto':'security', q=+a.qty||0;
      const as={id:rid('s_'),cls,name:a.sym||a.name,sym:a.sym||'',ccy:'EUR',unit:a.unit||'',qsrc:a.qsrc||'none',price:a.price??null,priceDate:a.priceDate||'',hist:q?vals.map(v=>({date:v.date,price:+v.value/q})):[]};
      st.assets.push(as); if(q) st.trades.push({id:rid('t_'),acc:a.id,asset:as.id,date:(vals[0]&&vals[0].date)||today(),qty:q,price:null,fee:0,note:'Saldo inicial'}); }
    else if(a.mode==='manual'&&vals.length){
      if(a.type==='broker'){ const last=vals[vals.length-1]; const as={id:rid('s_'),cls:'security',name:a.name,sym:'',ccy:'EUR',unit:'',qsrc:'none',price:+last.value,priceDate:last.date,hist:vals.map(v=>({date:v.date,price:+v.value}))};
        st.assets.push(as); st.trades.push({id:rid('t_'),acc:a.id,asset:as.id,date:vals[0].date,qty:1,price:null,fee:0,note:'Saldo inicial'}); }
      else { const as={id:rid('s_'),cls:a.type==='realestate'?'property':'other',name:a.name,ccy:'EUR'}; st.assets.push(as); for(const v of vals) st.vals.push({id:rid('v_'),acc:a.id,asset:as.id,date:v.date,value:+v.value}); } }
    for(const k of ['type','mode','values','qty','unit','sym','qsrc','price','priceDate']) delete a[k];
    a.icon=a.icon||ic; a.color=a.color||co; a.ccy=base; a.open=+a.open||0; a.aliases=a.aliases||[];
  }
  migrateKinds(st);
}
// contas da versão 0.7 (posições de várias classes na mesma conta) -> uma conta, um tipo.
// Com operações (ou DEGIRO) a conta é de investimento; com movimentos, de dinheiro. Cada imóvel, bem ou
// dívida registado com valores passa a ser uma conta própria, a não ser que a conta só tivesse essa posição.
function migrateKinds(st){
  const todo=st.accounts.filter(a=>!a.kind); if(!todo.length) return;
  const nMov={}; for(const r of mergedRows()){ if(r.src==='degiro') continue; const a=accOfRow(r); if(a) nMov[a.id]=(nMov[a.id]||0)+1; }
  const assets=Object.fromEntries((st.assets||[]).map(x=>[x.id,x])), EST={property:'asset',other:'asset',debt:'debt'};
  const guessDebt=n=>/habita|hipotec|casa/i.test(n)?'mortgage':/autom|carro/i.test(n)?'car':/cart[aã]o|card/i.test(n)?'other':/pessoal/i.test(n)?'personal':'other';
  for(const a of todo){
    const hasCot=(st.trades||[]).some(t=>t.acc===a.id), vas=[...new Set(st.vals.filter(v=>v.acc===a.id&&v.asset).map(v=>v.asset))].map(id=>assets[id]).filter(Boolean);
    // um banco com movimentos e títulos divide-se: o dinheiro fica, as operações vão para «… · investimentos»
    const broker=isDegiroAcc(a)||['grafico','velas','pizza','percentagem','cripto','bloco','ouro'].includes(a.icon);
    if(hasCot&&!broker&&(nMov[a.id]||+a.open)){ const t={id:rid('a_'),name:a.name+' · investimentos',kind:'invest',aliases:[],icon:'grafico',color:'roxo',ccy:a.ccy,open:0,hidden:!!a.hidden};
      while(st.accounts.some(o=>o.name.toLowerCase()===t.name.toLowerCase())) t.name+=' (2)';
      st.accounts.push(t); for(const x of st.trades) if(x.acc===a.id) x.acc=t.id; a.kind='cash'; }
    else a.kind=hasCot||broker?'invest':nMov[a.id]||+a.open||!vas.length?'cash':null;
    for(const x of vas){ const k=EST[x.cls]||'asset'; let t=a;
      if(a.kind){ t={id:rid('a_'),name:x.name&&x.name!==a.name?x.name:a.name+' · '+(k==='debt'?'dívida':'bem'),kind:k,aliases:[],icon:'',color:'',ccy:x.ccy||a.ccy,open:0,hidden:!!a.hidden};
        while(st.accounts.some(o=>o.name.toLowerCase()===t.name.toLowerCase())) t.name+=' (2)';
        st.accounts.push(t); }
      else { a.kind=k; a.ccy=x.ccy||a.ccy; }
      if(k==='debt') t.debt=guessDebt(x.name+' '+t.name);
      if(!t.icon){ t.icon=k==='debt'?DEBTS[t.debt][1]:x.cls==='property'?'casa':'caixa'; t.color=k==='debt'?'vermelho':x.cls==='property'?'verde':'cinzento'; }
      for(const v of st.vals) if(v.acc===a.id&&v.asset===x.id){ v.acc=t.id; delete v.asset; } }
  }
  st.assets=(st.assets||[]).filter(x=>!EST[x.cls]);
  S.migrated=true;
}
const qtyFactor=as=>as.qsrc==='fx'&&METALS.includes(String(as.sym||'').toUpperCase())&&as.unit==='g'?1/OZ_G:1;
// preço de um ativo numa data: último preço conhecido até lá (histórico de cotações e preços das operações)
const priceAt=(as,d,trs)=>Invest.priceAt(as,d,trs);
// posições de cada conta e o seu valor ao longo do tempo (em moeda base). Tudo o que está numa conta entra no
// grupo do tipo da conta (o dinheiro parado numa corretora conta como investimento; o saldo do cartão como dívida).
// grupo onde conta uma parte de uma conta quando vale v: o saldo negativo de uma conta de investimento é uma dívida (margem)
const partG=(h,v)=>h.margin&&v<0?'div':h.g;
function buildWallet(D){
  const td=today(), per={}, st=S.settings;
  for(const t of D.bank){ if(t.acc) (per[t.acc]||(per[t.acc]=[])).push(t); }
  const ps=D.inv&&D.inv.n?posSummary(D):null, liq=Invest.cashIsLiquid(st), mmKeys=liq&&ps?D.inv.pos.filter(p=>Invest.classOf(p.name)==='cash').map(p=>p.isin):[];
  return (st.accounts||[]).map(a=>{
    const kind=accKind(a), g=KINDS_ACC[kind].g, rows=(per[a.id]||[]).slice().sort((x,y)=>x.date<y.date?-1:x.date>y.date?1:(x.order||0)-(y.order||0)), H=[];
    if(movBased(a)){
      // dinheiro: saldo do extrato ou saldo inicial + movimentos (na moeda da conta)
      const cpts=[]; let cur=null;
      for(const t of rows){ if(t.noBal) continue; const amt=t.amountOrig??t.amount, bal=t.ccy?t.balanceOrig:t.balance; cur=bal!=null?bal:(cur==null?(+a.open||0):cur)+amt; cur=Math.round(cur*100)/100; if(cpts.length&&cpts.at(-1).d===t.date) cpts.at(-1).v=cur; else cpts.push({d:t.date,v:cur}); }
      if(!cpts.length&&+a.open) cpts.push({d:'0000-01-01',v:+a.open});
      if(cpts.length||kind!=='invest'){ const ccy=a.ccy||BASE(), at=d=>{ let v=null; for(const p of cpts){ if(p.d<=d) v=p.v; else break; } return v; };
        const lv=cpts.length?cpts.at(-1).v:0; H.push({k:'cash',margin:kind==='invest',cls:'cash',g:liq&&kind==='invest'?'liq':g,name:isCard(a)?'Saldo do cartão':'Dinheiro',ccy,qty:null,valCcy:lv,val:toBase(lv,ccy),at:d=>toBase(at(d),ccy),upd:cpts.length?cpts.at(-1).d:null,n:rows.length}); }
    }
    if(kind==='invest'){
      // DEGIRO: posições do separador Investimentos (no passado, o capital investido)
      // (com as cotações do Yahoo, o valor de mercado em cada dia)
      if(isDegiroAcc(a)&&ps){ const tl=D.tl&&D.tl.length?D.tl:null, s=tl?tl.map(x=>({d:x.d,v:x.val})):D.inv.series.map(x=>({d:x.k+'-01',v:x.v})), E=v=>toBase(v,'EUR');
        const past=(L,d)=>{ let v=null; for(const p of L){ if(p.d<=d) v=p.v; else break; } return v; }, at=d=>E(d>=td?ps.val:past(s,d));
        const add=(name,cls,g,x,at)=>H.push({k:'degiro',cls,g,name,ccy:'EUR',qty:null,valCcy:x.val,val:E(x.val),at,upd:td,n:x.n});
        if(!mmKeys.length) add('Posições da DEGIRO','security',g,ps,at);
        else { // os ETF de mercado monetário à parte, porque contam como liquidez; o resto é a diferença, para o total não mudar
          const isM=p=>mmKeys.includes(p.isin), m=posSummary(D,isM), ms=(tl||Invest.timeline(D.dg,{},td,{by:true})).map(x=>({d:x.d,v:mmKeys.reduce((t,k)=>t+(x.by[k]||0),0)})), mAt=d=>E(d>=td?m.val:past(ms,d));
          add('Posições da DEGIRO','security',g,posSummary(D,p=>!isM(p)),d=>{ const v=at(d); return v==null?null:v-(mAt(d)||0); }); add('ETF monetários da DEGIRO','cash','liq',m,mAt); } }
      // títulos, cripto e metais: quantidade das operações × cotação
      const tByA={}; for(const t of (st.trades||[])) if(t.acc===a.id) (tByA[t.asset]||(tByA[t.asset]=[])).push(t);
      for(const [aid,trs] of Object.entries(tByA)){ const as=assetById(aid); if(!as) continue; trs.sort((x,y)=>x.date.localeCompare(y.date));
        let qty=0,cost=0,known=true; for(const t of trs){ if(t.qty>0){ qty+=t.qty; if(t.price==null) known=false; else cost+=t.qty*t.price+(+t.fee||0); } else if(t.qty<0&&qty>0){ cost*= (qty+t.qty)/qty; qty+=t.qty; } }
        const qAt=d=>trs.reduce((s,t)=>t.date<=d?s+t.qty:s,0), pr=priceAt(as,td,trs), vc=pr!=null?qty*pr:null;
        H.push({k:aid,cls:Invest.classOf(as.name,as.cls),g:liq&&Invest.classOf(as.name,as.cls)==='cash'?'liq':g,name:as.name,asset:as,ccy:as.ccy,qty,cost:known?cost:null,price:pr,valCcy:vc,val:toBase(vc,as.ccy),
          at:d=>{ const q=qAt(d), p=priceAt(as,d,trs); return q&&p!=null?toBase(q*p,as.ccy):(q?null:0); },upd:as.priceDate||(trs.at(-1)||{}).date,n:trs.length}); }
    }
    if(!movBased(a)){
      // bens e empréstimos: valor registado em datas (a dívida conta negativa)
      const vs=(st.vals||[]).filter(v=>v.acc===a.id).sort((x,y)=>x.date.localeCompare(y.date)), sg=kind==='debt'?-1:1, ccy=a.ccy||BASE();
      if(vs.length){ const at=d=>{ let v=null; for(const x of vs){ if(x.date<=d) v=+x.value; else break; } return v==null?null:toBase(sg*v,ccy); }, lv=sg*+vs.at(-1).value;
        H.push({k:'val',cls:kind,g,name:kind==='debt'?'Capital em dívida':'Valor',ccy,qty:null,valCcy:lv,val:toBase(lv,ccy),at,upd:vs.at(-1).date,n:vs.length}); }
    }
    const val=H.reduce((s,h)=>s+(h.val||0),0), byG={}; for(const h of H){ const g=partG(h,h.val); byG[g]=(byG[g]||0)+(h.val||0); }
    const noRate=H.some(h=>h.valCcy!=null&&h.val==null);
    return {a,kind,H,rows,n:rows.length,val,byG,noRate,at:d=>{ const o={liq:0,inv:0,bens:0,div:0}; for(const h of H){ const v=h.at(d); if(v!=null) o[partG(h,v)]+=v; } return o; }};
  });
}
// contas de um grupo do património com o valor que lá conta. Com o dinheiro das contas de investimento na liquidez, essas
// contas aparecem nos dois grupos; com margem, aparecem também nas dívidas (`part`: 'liq' só o dinheiro, 'div' só a margem)
const groupAccs=(L,g)=>L.map(w=>{ const v=w.byG[g]||0; return (KINDS_ACC[w.kind]||{}).g===g?{w,v:w.kind==='invest'?v:w.val||0}:w.kind==='invest'&&Math.abs(v)>=.005?{w,v,part:g}:null; })
  .filter(Boolean).sort((a,b)=>Math.abs(b.v)-Math.abs(a.v));
const accLabel=a=>a.name;
const accIcon=a=>`<span class="c-${esc(a.color||'azul')}" style="color:var(--ac)">${iconSvg(a.icon)}</span>`;
// ícone + nome, para HTML (nas <option> fica só o nome)
const accHtml=a=>accIcon(a)+esc(a.name);
const accChip=a=>`<span class="acchip c-${esc(a.color||'azul')}">${iconSvg(a.icon,'aic big')}</span>`;
const catGroups=()=>{ const o={expense:0,income:1,other:2}; return S.settings.cats.map((c,i)=>[c,i]).sort((a,b)=>(o[a[0].kind]-o[b[0].kind])||a[1]-b[1]).map(x=>x[0]); };
function catOptions(cur){ return catGroups().map(c=>`<optgroup label="${esc(c.name)}"><option value="${esc(c.name+SEP)}" ${cur===c.name+SEP?'selected':''}>${esc(c.name)} (geral)</option>${c.subs.map(s=>`<option value="${esc(c.name+SEP+s)}" ${cur===c.name+SEP+s?'selected':''}>${esc(s)}</option>`).join('')}</optgroup>`).join(''); }
const catSelect=(cur,cls,blank)=>`<select class="${cls}">${blank?'<option value="">— escolher —</option>':''}${catOptions(cur)}</select>`;
const splitKey=k=>{ const i=k.indexOf(SEP); return [k.slice(0,i),k.slice(i+1)]; };

// ---------- dados ----------
function batchList(){ return Object.values(S.batches).sort((a,b)=>(a.importedAt||'').localeCompare(b.importedAt||'')); }
function mergedRows(){ const seen=new Set(), out=[]; for(const b of batchList()) for(const r of (b.rows||[])){ if(seen.has(r.id)) continue; seen.add(r.id); out.push(r); } return out; }
let CACHE=null;
function derive(){
  if(CACHE) return CACHE;
  const all = mergedRows();
  ensureAccounts(all);
  const bank = all.filter(r=>r.src!=='degiro').map(r0=>{ const a=accOfRow(r0), r=a?{...r0,rawAccount:r0.account,account:a.name,acc:a.id}:{...r0};
    if(a&&accKind(a)==='invest') r.broker=true;
    if(r.needFx){ const v=toBase(r.amountCcy,r.ccyOrig); if(v!=null) r.amount=Math.round(v*100)/100; }
    if(a&&a.ccy&&a.ccy!==BASE()){ const k=toBase(1,a.ccy)??1; r.ccy=a.ccy; r.amountOrig=r.amount; r.balanceOrig=r.balance; r.amount=Math.round(r.amount*k*100)/100; if(r.balance!=null) r.balance=Math.round(r.balance*k*100)/100; } const c={...r,...classify(r)}; c.nparts=(S.settings.splits[r.id]&&(c.kind==='expense'||c.kind==='income'))?S.settings.splits[r.id].length:0; return c; });
  bank.sort((a,b)=> b.date.localeCompare(a.date) || (b.order||0)-(a.order||0));
  if(migrateOffsets(bank)) return derive();
  linkOffsets(bank);
  const flow=splitFlow(bank);
  const dg = all.filter(r=>r.src==='degiro');
  // pares de transferências próprias
  const tr = bank.filter(t=>t.kind==='transfer'&&!P.brokerInternal(t)), partner=P.pairTransfers(bank), paired=new Set(Object.keys(partner));
  // primeiro movimento importado de cada conta: antes disso, o outro lado de uma transferência pode não estar cá
  const firstBy={}; for(const t of bank) if(t.src!=='manual'&&!(firstBy[t.account]<=t.date)) firstBy[t.account]=t.date;
  // transferências próprias sem par nos extratos: dinheiro que foi para (ou veio de) uma corretora sem extrato aqui.
  // As escritas à mão (carteira física, por exemplo) não contam como investimento.
  // Com o Extrato de conta da DEGIRO importado, a transferência do banco tem par na corretora: continua a ser
  // dinheiro investido. Um depósito na corretora sem par no banco também conta (com o sinal trocado, em invAmt).
  const invAcc=t=>{ const a=t.acc&&accById(t.acc); return !!a&&accKind(a)==='invest'; };
  const invIds=new Set(tr.filter(t=>t.src!=='manual'&&(invAcc(t)?!paired.has(t.id):!paired.has(t.id)||invAcc(partner[t.id]))).map(t=>t.id));
  const invAmt=t=>invAcc(t)?t.amount:-t.amount;
  // contas
  const accs={};
  for(const t of bank){ const a=accs[t.account]||(accs[t.account]={name:t.account,src:t.src,first:t.date,last:t.date,n:0,bal:null,balKey:'',months:new Set()}); a.n++; if(t.date<a.first)a.first=t.date; if(t.date>a.last)a.last=t.date;
    const k=t.date+String(1e6+(t.order||0)); if(t.balance!=null && k>a.balKey){a.balKey=k;a.bal=t.balance;} }
  for(const b of batchList()){ if(!b.month||!b.account) continue; const ac=accFind(b.account), k=ac?ac.name:b.account; if(accs[k]) accs[k].months.add(b.month); }
  for(const a of Object.values(accs)){ if(a.src==='moey'&&a.months.size){ const ms=[...a.months].sort(); a.first=ms[0]+'-01'; a.last=ms.at(-1)+'-28'; } }
  CACHE={bank,flow,dg,paired,firstBy,invIds,invAmt,accs,inv:investments(dg)};
  // lucro realizado e não realizado dia a dia, com as cotações do Yahoo (quando já chegaram)
  CACHE.tl=S.mkt&&dg.length?Invest.timeline(dg,S.mkt,today(),{by:true}):null;
  CACHE.wallet=buildWallet(CACHE);
  return CACHE;
}
// ---------- partes neutras das divisões e abates (reembolsos de terceiros) ----------
// Uma despesa (ou rendimento) dividida pode ter partes em Transferências: essas partes não contam como despesa
// nem rendimento. D.bank guarda os movimentos reais (saldos, lista de Movimentos); D.flow é o que os gráficos e
// totais usam: cada movimento com partes neutras dá uma linha com as partes próprias e outra por tipo neutro.
const r2=v=>Math.round(v*100)/100;
function splitFlow(bank){
  const out=[];
  for(const t of bank){
    if(!t.nparts){ out.push(t); continue; }
    const own=[], nb={};
    for(const p of partsOf(t)){ const k=neutralKind(p.category,p.sub); if(k) (nb[k]||(nb[k]=[])).push(p); else own.push(p); }
    if(!Object.keys(nb).length){ out.push(t); continue; }
    if(own.length) out.push({...t,amount:r2(sum(own,p=>p.amount)),fparts:own,category:own[0].category,sub:own[0].sub});
    for(const [k,L] of Object.entries(nb)) out.push({...t,id:t.id+'~'+k,amount:r2(sum(L,p=>p.amount)),kind:k,category:L[0].category,sub:L[0].sub,nparts:0,offAmt:0,offBy:null,virt:true});
  }
  return out;
}
// Abater: S.settings.offsets = { idDaEntrada: {a: idDaDespesa, prev: classificação antiga da entrada, from: [categoria, sub]} }.
// A entrada (B, por exemplo um amigo que te paga a parte dele) passa para Transferências › De terceiros e a
// despesa (A) fica dividida: o que pagaste por ti continua na categoria e B passa para a parte De terceiros.
const AB_CAT=[TRF,'De terceiros'];
const isAbPart=p=>p.category===AB_CAT[0]&&p.sub===AB_CAT[1];
const ownCents=t=>Math.round(-sum(partsOf(t).filter(p=>!neutralKind(p.category,p.sub)),p=>p.amount)*100);
const offCap=t=>ownCents(t); // cêntimos da despesa que ainda se podem abater
// partes guardadas de uma despesa (positivas); sem divisão, uma parte com a categoria dela
const splitOf=a=>S.settings.splits[a.id]&&a.kind==='expense'?S.settings.splits[a.id].map(x=>({...x,sub:x.sub||''})):[{category:a.category,sub:a.sub,amount:-a.amount}];
function abApply(b,a){
  const st=S.settings; let parts=splitOf(a), rem=Math.round(b.amount*100), from=null;
  for(const p of parts.filter(p=>!neutralKind(p.category,p.sub)).sort((x,y)=>y.amount-x.amount)){ if(!rem) break;
    const c=Math.round(p.amount*100), take=Math.min(c,rem); if(!from) from=[p.category,p.sub]; p.amount=(c-take)/100; rem-=take; }
  parts=parts.filter(p=>p.amount>0);
  const tp=parts.find(isAbPart); if(tp) tp.amount=r2(tp.amount+b.amount); else parts.push({category:AB_CAT[0],sub:AB_CAT[1],amount:r2(b.amount)});
  st.splits[a.id]=parts;
  const ov=st.overrides[b.id];
  st.offsets[b.id]={a:a.id,prev:ov&&!(ov.category===AB_CAT[0]&&ov.sub===AB_CAT[1]&&ov.kind==='pass')?{...ov}:null,from:from||[a.category,a.sub]};
  st.overrides[b.id]={category:AB_CAT[0],sub:AB_CAT[1],kind:'pass'};
}
// desfaz: a entrada volta à classificação que tinha e o valor sai da parte De terceiros da despesa
function abRevert(bid,bank){
  const st=S.settings, o=st.offsets[bid]; if(!o) return; delete st.offsets[bid];
  const by=id=>bank.find(x=>x.id===id), b=by(bid), a=by(o.a);
  if(o.prev) st.overrides[bid]=o.prev; else delete st.overrides[bid];
  if(!a||!b||!st.splits[a.id]) return;
  let parts=st.splits[a.id].map(x=>({...x})), c=0; const tp=parts.find(isAbPart);
  if(tp){ const t=Math.round(tp.amount*100); c=Math.min(t,Math.round(b.amount*100)); tp.amount=(t-c)/100; }
  if(c){ const f=o.from||[a.category,a.sub], own=parts.find(p=>p.category===f[0]&&(p.sub||'')===(f[1]||''))||parts.find(p=>!neutralKind(p.category,p.sub));
    if(own) own.amount=r2(own.amount+c/100); else parts.unshift({category:f[0],sub:f[1]||'',amount:c/100}); }
  parts=parts.filter(p=>p.amount>0);
  if(parts.length===1&&!neutralKind(parts[0].category,parts[0].sub)){ delete st.splits[a.id]; const ov=st.overrides[a.id]; for(const [g,L] of Object.entries(parts[0].tags||{})) TG.setHand(st,a.id,g,L);
    if(!ov||ov.category!==parts[0].category||(ov.sub||'')!==(parts[0].sub||'')) st.overrides[a.id]={category:parts[0].category,sub:parts[0].sub,kind:ov?ov.kind:'expense'}; }
  else if(!parts.length) delete st.splits[a.id]; else st.splits[a.id]=parts;
}
// até à 0.11 o abate era só a ligação (offsets[idDaEntrada] = idDaDespesa): passa para divisão + categoria
function migrateOffsets(bank){
  const off=S.settings.offsets||{}, old=Object.entries(off).filter(([,v])=>typeof v==='string'); if(!old.length) return false;
  const by=new Map(bank.map(t=>[t.id,t]));
  old.sort((x,y)=>{ const a=by.get(x[0]), b=by.get(y[0]); return a&&b?a.date.localeCompare(b.date):0; });
  for(const [bid,aid] of old){ delete off[bid]; const b=by.get(bid), a=by.get(aid);
    if(!b||!a||b.amount<=0||a.amount>=0||a.kind!=='expense') continue;
    const cur={...a,nparts:S.settings.splits[a.id]?S.settings.splits[a.id].length:0}; if(offCap(cur)<Math.round(b.amount*100)) continue;
    abApply(b,a); }
  S.pendingSave=true; CACHE=null; return true;
}
// ligações para mostrar: na entrada «Abate de …», na despesa «Abatida»
function linkOffsets(bank){
  const off=S.settings.offsets||{}; if(!Object.keys(off).length) return;
  const by=new Map(bank.map(t=>[t.id,t]));
  for(const [bid,o] of Object.entries(off)){ const b=by.get(bid), a=o&&by.get(o.a); if(!b||!a) continue;
    b.offA=a.id; a.offAmt=r2((a.offAmt||0)+b.amount); (a.offBy||(a.offBy=[])).push(b.id); }
}
function investments(dg){
  const F=Invest.fifo(dg);
  return {pos:F.pos,realized:F.realized,feeYear:F.feeYear,eurusd:S.settings.eurusd||F.eurusdTx,series:F.series,n:F.n};
}

// ---------- persistência (API do servidor) ----------
// As gravações de dados vão uma de cada vez, cada uma com a versão que a anterior devolveu. Se os dados foram
// recarregados depois de uma gravação ser pedida, ela já não serve (foi feita sobre os dados antigos).
const STALE='os dados foram alterados noutro sítio (outra página aberta, um assistente via MCP ou os bancos); a última alteração não foi guardada e a página foi atualizada';
let dataGen=0, writing=0, writeQ=Promise.resolve();
const isWrite=(path,m)=>m!=='GET'&&/^(settings|batches\/.*|restore|data)$/.test(path);
function api(path,opt={}){
  if(!isWrite(path,opt.method||'GET')) return apiCall(path,opt);
  const gen=dataGen, o={...opt}; if(o.body!==undefined) o.body=JSON.parse(JSON.stringify(o.body));
  writing++;
  const p=writeQ.then(async()=>{ if(gen!==dataGen) throw new Error(STALE);
    const r=await apiCall(path,o); if(r&&r.rev&&gen===dataGen) S.rev=r.rev; return r; }).finally(()=>{ writing--; });
  writeQ=p.catch(()=>{}); return p;
}
async function apiCall(path,opt={}){
  const o={method:opt.method||'GET',headers:{'X-Requested-With':'mealheiro'},credentials:'same-origin'};
  if(S.rev&&o.method!=='GET') o.headers['X-Mealheiro-Rev']=String(S.rev);
  if(opt.body!==undefined){ o.headers['Content-Type']='application/json'; o.body=JSON.stringify(opt.body); }
  if(opt.raw){ o.headers['Content-Type']='application/octet-stream'; o.body=opt.raw; }
  const r=await fetch('api/'+path,o);
  if(r.status===401){ location.href='login'; throw new Error('sessão terminada'); }
  if(r.status===409&&S.rev){ reloadData(); throw new Error(STALE); }
  const ct=r.headers.get('content-type')||''; const data=ct.includes('json')?await r.json():await r.text();
  if(!r.ok) throw new Error((data&&data.error)||('HTTP '+r.status));
  return data;
}
const SETTINGS_KEYS=['rules','overrides','prices','eurusd','cats','splits','catAlias','subAlias','catDel','tickers','yahoo','quotes','rulesV','catsV','colors','formats','parsers','accNames','accounts','assets','trades','vals','fx','baseCcy','avKey','ui','offsets','watchlist','fire','irs','tagGroups','tags','tagDefs','tagDefsOk','subTag','subs','secMap','ir','irDocs','chart','dcf','grafs','invCash','ativos','notas','budgets','goals','ruleSug','abNo','prev','fundos'];
async function initDb(){
  try{
    const st=await api('state');
    // o servidor foi atualizado com a página aberta: carrega também a página nova
    if(S.version&&st.version&&st.version!==S.version){ location.reload(); return new Promise(()=>{}); }
    S.me=st.user||null; S.version=st.version||''; S.build=st.build||''; S.rev=st.rev||0; S.maxFile=st.maxFile||25*1048576;
    if(st.settings) Object.assign(S.settings,st.settings);
    for(const b of (st.batches||[])) S.batches[b.id]=b;
    S.settings=JSON.parse(JSON.stringify(S.settings)); migrate(); S.dbOk=true;
    // contas passadas para o modelo novo: grava já, para os identificadores das contas novas ficarem fixos
    // (também na primeira vez: as categorias e regras por omissão ficam guardadas, para o servidor MCP as conhecer)
    if(S.migrated||!st.settings){ S.migrated=false; await saveSettings(); }
    // a aparência guardada na conta passa a valer também neste browser
    if(window.MealheiroUI){ if(S.settings.ui) S.settings.ui=MealheiroUI.set(S.settings.ui,true); if(MealheiroUI.syncLang()){ location.reload(); return new Promise(()=>{}); } }
    // as cores escolhidas antes no botão «Cores» do Resumo passam a ser as cores do estilo em uso (claro e escuro)
    const oc=S.settings.colors||{}; if(window.MealheiroUI&&Object.keys(oc).length){ const p=MealheiroUI.get(), m={inc:'ci',exp:'ce',inv:'cv',bal:'cb'}, o={};
      for(const k in m) if(oc[k]) o[m[k]]=oc[k]; const c=JSON.parse(JSON.stringify(p.cores||{})); c[p.estilo]={light:{...o,...((c[p.estilo]||{}).light||{})},dark:{...o,...((c[p.estilo]||{}).dark||{})}};
      delete S.settings.colors; MealheiroUI.set({cores:c}); }
    loadBanks(); loadAlerts();
  }catch(e){ console.warn('servidor indisponível',e); S.dbOk=false; throw e; }
}
// Dados alterados fora da página (noutra página, pelo MCP ou pelos bancos): volta a ler tudo do servidor e redesenha.
let reloading=null;
function reloadData(quiet){ return reloading||(reloading=(async()=>{
  try{ dataGen++; S.batches={}; S.settings={rules:[],overrides:{},prices:{},eurusd:null,cats:null,splits:{},catAlias:{},subAlias:{},catDel:[],tickers:{},quotes:{}}; CACHE=null;
    await initDb(); rebuildRules(); CACHE=null; closeModal(); render(); if(!quiet) toast('Os dados foram alterados noutro sítio (outra página aberta, um assistente via MCP ou os bancos). A página foi atualizada.'); }
  catch(e){ console.warn('recarregar',e); } finally{ reloading=null; } })()); }
async function checkExternal(){ if(!S.dbOk||!S.rev||document.hidden||S.busy||writing||document.querySelector('.modal')) return; try{ const r=await api('rev'); if(r&&r.rev>S.rev&&!writing) await reloadData(); }catch(_){} }
document.addEventListener('visibilitychange',checkExternal); window.addEventListener('focus',checkExternal); setInterval(checkExternal,30000);
// devolve false se não ficou guardado
async function saveSettings(){ CACHE=null; rebuildRules(); if(!S.dbOk) return false;
  try{ const o={}; for(const k of SETTINGS_KEYS) o[k]=S.settings[k]===undefined?null:S.settings[k]; await api('settings',{method:'PUT',body:o}); return true; }catch(e){ toast('Erro a guardar: '+e.message); return false; } }
async function saveBatch(b){ S.batches[b.id]=b; CACHE=null; if(S.dbOk) await api('batches/'+encodeURIComponent(b.id),{method:'PUT',body:b}); }
async function delBatch(id){ delete S.batches[id]; CACHE=null; if(S.dbOk) await api('batches/'+encodeURIComponent(id),{method:'DELETE'}); }
// Dentro da app de telemóvel (apps/movel) a página fala com ela por mensagens { t: tipo, … }.
const nativeApp=()=>!!window.ReactNativeWebView, toApp=m=>{ if(nativeApp()) window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
function b64Of(data){ const u=typeof data==='string'?new TextEncoder().encode(data):new Uint8Array(data); let s=''; for(let i=0;i<u.length;i+=32768) s+=String.fromCharCode(...u.subarray(i,i+32768)); return btoa(s); }
window.MealheiroApp={
  // botão «voltar» do Android: fecha primeiro o que estiver aberto por cima da página
  voltar(){ if(!document.querySelector('.modal')&&Grafico.back()) return; const m=document.querySelector('.modal'); if(m){ S.fedit=null; closeModal(); } else if(document.getElementById('panel')) closePanel(); else toApp({t:'voltar'}); },
  // ficheiro partilhado por outra app (banco, email, ficheiros)
  async receber(name,type,b64){ go('imp','imp'); if(!window.confirm('Importar «'+name+'» para o Mealheiro?')) return; const bin=atob(b64), u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i); await importFiles([new File([u],name,{type})]); },
};
function download(filename,data,type){ if(nativeApp()) return toApp({t:'ficheiro',nome:filename,tipo:(type||'text/plain').split(';')[0],b64:b64Of(data)}); const blob=new Blob([data],{type:type||'text/plain;charset=utf-8'}), a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1000); }

// ---------- utilitários UI ----------
function toast(msg){ const d=document.createElement('div'); d.className='warn'; d.textContent=msg; d.style.cssText='position:fixed;left:12px;right:12px;bottom:12px;z-index:20;background:var(--surface)'; document.body.appendChild(d); setTimeout(()=>d.remove(),5000); }
const tip=$('#tip');
document.addEventListener('pointermove',e=>{ const t=e.target.closest&&e.target.closest('[data-tip]'); if(!t){tip.style.display='none';return;} tip.textContent=t.getAttribute('data-tip'); tip.style.display='block';
  tip.style.left=Math.min(e.clientX+12,innerWidth-tip.offsetWidth-8)+'px'; tip.style.top=Math.max(8,e.clientY-tip.offsetHeight-12)+'px'; });
window.addEventListener('error',e=>{ try{ logAdd(false,'Erro na página: '+e.message); }catch(_){} });
window.addEventListener('unhandledrejection',e=>{ try{ logAdd(false,'Erro: '+(e.reason&&e.reason.message||e.reason)); }catch(_){} });
const loaded={}; function loadScript(url){ return loaded[url]||(loaded[url]=new Promise((res,rej)=>{ const s=document.createElement('script'); s.src=url; s.onload=res; s.onerror=()=>{ delete loaded[url]; rej(new Error('Não consegui carregar '+url+' (rede ou bloqueio)')); }; document.head.appendChild(s); })); }
const sum = (a,f)=>a.reduce((x,t)=>x+f(t),0);
const cls = n => n>0.005?'pos':(n<-0.005?'neg':'');

// ---------- importação ----------
// bibliotecas servidas localmente pelo próprio servidor (sem CDN)
const KLINE_URL='vendor/klinecharts/klinecharts.min.js';
const XLSX_URL='vendor/xlsx/xlsx.full.min.js';
const PDF_URL=new URL('vendor/pdfjs/pdf.min.mjs',location.href).href, PDFW_URL=new URL('vendor/pdfjs/pdf.worker.min.mjs',location.href).href;
async function loadXlsx(){ await loadScript(XLSX_URL); if(!window.XLSX) throw new Error('biblioteca Excel indisponível'); }
const readBuf=f=>f.arrayBuffer?f.arrayBuffer():new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error||new Error('leitura falhou'));r.readAsArrayBuffer(f);});
const readText=f=>f.text?f.text():new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error||new Error('leitura falhou'));r.readAsText(f);});
const logAdd=(ok,msg)=>{ S.log.unshift({ok,msg,at:new Date().toLocaleTimeString('pt-PT')}); S.log=S.log.slice(0,40); };
async function pdfLib(){ const lib=await import(PDF_URL); lib.GlobalWorkerOptions.workerSrc=PDFW_URL; return lib; }
async function pdfLines(buf){
  const lib=await pdfLib();
  const pdf=await lib.getDocument({data:new Uint8Array(buf),useWorkerFetch:false,isEvalSupported:false}).promise, lines=[];
  for(let p=1;p<=pdf.numPages;p++){ const pg=await pdf.getPage(p), tc=await pg.getTextContent(), rows={};
    // páginas rodadas (a DEGIRO exporta em paisagem com /Rotate 90): coordenadas como aparecem no ecrã
    const vp=pg.rotate%360?pg.getViewport({scale:1}):null;
    for(const it of tc.items){ if(!it.str.trim()) continue; let x=it.transform[4], yy=it.transform[5];
      if(vp){ const t=lib.Util.transform(vp.transform,it.transform); x=t[4]; yy=-t[5]; }
      const y=Math.round(yy/2); (rows[y]||(rows[y]=[])).push({x,s:it.str}); }
    Object.keys(rows).map(Number).sort((a,b)=>b-a).forEach(y=>lines.push(rows[y].sort((a,b)=>a.x-b.x).map(i=>i.s).join('  '))); }
  return lines;
}
const extOf=n=>{ n=n.toLowerCase(); return n.endsWith('.csv')||n.endsWith('.txt')?'csv':(n.endsWith('.xlsx')||n.endsWith('.xls')||n.endsWith('.ods'))?'xlsx':n.endsWith('.pdf')?'pdf':''; };
// lê um ficheiro tabular (CSV ou Excel) para linhas (array de arrays de texto)
async function readTable(f,delim){
  const ext=extOf(f.name);
  if(ext==='csv'){ const text=(await readText(f)).replace(/^﻿/,''); const d=!delim||delim==='auto'?P.guessDelimiter(text):delim; return {text,aoa:P.splitCSV(text,d)}; }
  if(ext==='xlsx'){ await loadXlsx(); const wb=XLSX.read(await readBuf(f),{type:'array'}); const aoa=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:null}); return {text:aoa.slice(0,40).map(r=>(r||[]).join(' ')).join('\n'),aoa}; }
  throw new Error('tipo de ficheiro não suportado neste formato (usa .csv ou .xlsx)');
}
const accName=k=>(S.settings.accNames&&S.settings.accNames[k])||DEF_ACC[k];
// Excel (.xls ou .xlsx) exportado pela DEGIRO: Transações ou Extrato de conta, ou null se não for da DEGIRO
async function degiroXls(f){ await loadXlsx(); const wb=XLSX.read(await readBuf(f),{type:'array',cellDates:true});
  const aoa=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,defval:null}), T=P.degiroTable(aoa); return T?{...T,aoa}:null; }
// escolhe o formato: o forçado no ecrã de importação, ou o primeiro que reconhece o ficheiro
async function importFile(f){
  const n=f.name.toLowerCase(), ext=extOf(n), pz=S.settings.parsers, forced=S.impFmt||'auto'; let rows, src, account, month=null, extra={}, step='a ler', T0=null;
  try{
  const fmts=S.settings.formats||[];
  const custom=forced.startsWith('f:')?fmts.find(x=>x.id===forced.slice(2)):null;
  if(custom||(forced==='auto'&&ext!=='pdf'&&fmts.length)){
    // formatos personalizados: o forçado, ou o primeiro cujo texto de deteção aparece no início do ficheiro
    let pick=custom;
    if(!pick){ step='a detetar formato'; const peek=ext==='csv'?(await readText(f)).slice(0,3000):null;
      pick=fmts.find(x=>x.match&&(x.ext||'any')!=='pdf'&&(x.ext==='any'||!x.ext||x.ext===ext)&&peek!=null&&norm(peek).includes(norm(x.match)));
      if(!pick&&ext==='xlsx'){ const t=await readTable(f); pick=fmts.find(x=>x.match&&norm(t.text).includes(norm(x.match))); } }
    if(pick){ step='a ler ('+pick.name+')'; const t=await readTable(f,pick.delimiter); step='a processar ('+pick.name+')';
      rows=P.parseGeneric(t.aoa,pick); if(!rows.length) throw new Error('nenhum movimento encontrado');
      src='gen'; account=pick.account||pick.name; }
  }
  if(!rows){
  const dgOk=forced==='degiro'||(forced==='auto'&&pz.degiro);
  if(ext==='csv'&&(forced==='degiro'||forced==='auto')){ step='a ler CSV'; const text=(await readText(f)).replace(/^\uFEFF/,''), aoa=P.splitCSV(text,P.guessDelimiter(text)), T=dgOk&&P.degiroTable(aoa);
    if(!T) throw new Error('CSV não reconhecido. Cria um formato para este banco em Importar › Formatos de importação.');
    step='a processar CSV da DEGIRO'; account=accName('degiro');
    if(T.kind==='tx'){ rows=P.parseDegiro(text); src='degiro'; } else { rows=P.parseDegiroAccount(aoa,account).rows; src='dgacc'; } }
  else if(ext==='xlsx'&&dgOk&&(step='a ler Excel',T0=await degiroXls(f))){ step='a processar Excel da DEGIRO'; account=accName('degiro');
    if(T0.kind==='tx'){ rows=P.parseDegiroTable(T0.aoa); src='degiro'; } else { rows=P.parseDegiroAccount(T0.aoa,account).rows; src='dgacc'; } }
  else if(ext==='xlsx'&&(forced==='ca'||forced==='auto')){ step='a carregar biblioteca Excel'; const t=await readTable(f); const aoa=t.aoa;
    if(!aoa.some(r=>r&&r[0]==='Data Movimento')||(!pz.ca&&forced==='auto')) throw new Error('Excel não reconhecido. Cria um formato para este banco em Importar › Formatos de importação.');
    step='a processar Excel'; const acc=(aoa.find(r=>r&&/Número de Conta/.test(r[0]||''))||[])[1]||''; account=accName('ca')+(acc?' ·'+String(acc).slice(-4):''); rows=P.parseCA(aoa,account); src='ca'; }
  else if(ext==='pdf'){ step='a carregar biblioteca PDF'; const buf=await readBuf(f); step='a ler PDF'; const lines=await pdfLines(buf); const isCgd=lines.some(l=>/Consultar saldos e movimentos|Caixa Geral de Dep/i.test(l));
    const isDg=(forced==='degiro'||(forced==='auto'&&pz.degiro))&&lines.some(l=>/DEGIRO/i.test(l)), dg=isDg?P.parseDegiroPdf(lines,accName('degiro')):null;
    if(dg&&dg.rows.length){ step='a processar PDF da DEGIRO'; account=accName('degiro'); rows=dg.rows; src=dg.kind==='tx'?'degiro':'dgacc'; }
    else if(forced==='degiro') throw new Error('PDF da DEGIRO sem linhas reconhecidas (Transações ou Extrato de conta); linhas lidas: '+lines.length);
    else if(isCgd&&(pz.cgd||forced==='cgd')&&forced!=='moey'){ step='a processar PDF da CGD'; account=accName('cgd'); const r=P.parseCGDLines(lines,account); rows=r.rows; src='cgd'; extra={chainOk:r.chainOk,final:r.finalBalance}; if(!r.chainOk) logAdd(false,f.name+': a cadeia de saldos não bate — confirma o parsing'); }
    else{ if(!lines.some(l=>/MOEY/i.test(l))||(!pz.moey&&forced!=='moey')) throw new Error('PDF não reconhecido (formatos PDF suportados: DEGIRO, Moey e CGD); linhas lidas: '+lines.length);
    step='a processar PDF'; account=accName('moey'); const r=P.parseMoeyLines(lines,account); rows=r.rows; src='moey'; if(r.period){ const m=r.period.match(/de (\S+) de (\d{4})/); if(m&&PTM[m[1].toLowerCase()]) month=m[2]+'-'+String(PTM[m[1].toLowerCase()]).padStart(2,'0'); }
    extra={chainOk:r.chainOk,opening:r.openingBalance,final:r.finalBalance}; if(!r.chainOk) logAdd(false,f.name+': a cadeia de saldos não bate — confirma o parsing'); } }
  else if(!ext) throw new Error('tipo de ficheiro não suportado (usa .csv, .xlsx ou .pdf)');
  else throw new Error('o formato escolhido não lê ficheiros '+ext.toUpperCase()+'. Cria um formato em Importar › Formatos de importação.');
  }
  if(!rows||!rows.length) throw new Error('nenhum movimento encontrado no ficheiro');
  step='a guardar';
  // a mesma ordem da DEGIRO pode chegar por CSV, Excel ou PDF (identificadores diferentes): compara pela chave
  const all=mergedRows(), have=new Set(all.map(r=>r.id)), dgKeys=src==='degiro'?new Set(all.filter(r=>r.src==='degiro').map(P.degiroKey)):null;
  const fresh=rows.filter(r=>!have.has(r.id)&&!(dgKeys&&dgKeys.has(P.degiroKey(r))));
  if(!fresh.length) return {name:f.name,added:0,total:rows.length};
  const dates=fresh.map(r=>r.date).sort();
  const bt={id:'b_'+src+'_'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),source:src,account,filename:f.name,month,importedAt:new Date().toISOString(),from:dates[0],to:dates.at(-1),count:fresh.length,rows:fresh,...extra};
  await saveBatch(bt); return {name:f.name,added:fresh.length,total:rows.length};
  }catch(e){ throw new Error('('+step+') '+(e&&e.message||e)); }
}
async function importFiles(files){
  if(!files.length){ logAdd(false,'Nenhum ficheiro recebido do seletor.'); return render(); }
  for(let i=0;i<files.length;i++){ const f=files[i]; S.busy=`A importar ${i+1}/${files.length}: ${f.name}…`; render();
    try{ const o=await importFile(f); logAdd(true,`${o.name}: ${o.added} novos de ${o.total}${o.added===0?' (já estava importado)':''}`); }catch(e){ logAdd(false,`${f.name}: ${e.message}`); } }
  S.busy=''; render();
}
// ---------- gráficos ----------
function monthsBetween(a,b){ const out=[]; let [y,m]=a.split('-').map(Number); const [y2,m2]=b.split('-').map(Number); while(y<y2||(y===y2&&m<=m2)){ out.push(y+'-'+String(m).padStart(2,'0')); m++; if(m>12){m=1;y++;} } return out; }
function barChart(keys,inc,exp){
  const W=680,H=230,L=44,B=24,T=8,max=Math.max(1,...keys.map(k=>Math.max(inc[k]||0,exp[k]||0))), nice=Math.ceil(max/500)*500||500, ih=H-B-T, bw=(W-L)/keys.length;
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Rendimento e despesas por mês">`;
  for(let i=0;i<=4;i++){ const y=T+ih-ih*i/4; s+=`<line class="gl" x1="${L}" x2="${W}" y1="${y}" y2="${y}"/><text x="${L-6}" y="${y+3}" text-anchor="end">${Math.round(nice*i/4)}</text>`; }
  keys.forEach((k,i)=>{ const x=L+i*bw, w=Math.max(3,bw*0.34), h1=ih*(inc[k]||0)/nice, h2=ih*(exp[k]||0)/nice;
    const tp=`${mLabel(k)}\nRendimento: ${eur(inc[k]||0)}\nDespesas: ${eur(exp[k]||0)}`;
    s+=`<g data-tip="${esc(tp)}"><rect x="${x}" y="${T}" width="${bw}" height="${ih}" fill="transparent"/><rect x="${x+bw*0.12}" y="${T+ih-h1}" width="${w}" height="${h1}" rx="2" fill="var(--s1)"/><rect x="${x+bw*0.12+w+2}" y="${T+ih-h2}" width="${w}" height="${h2}" rx="2" fill="var(--s2)"/></g>`;
    if(keys.length<=14||i%2===0) s+=`<text x="${x+bw/2}" y="${H-8}" text-anchor="middle">${mLabel(k)}</text>`; });
  return s+'</svg>';
}
function lineChart(series,o={}){
  if(series.length<2) return '<div class="mut">Sem dados suficientes.</div>';
  const tip=o.tip||(p=>mLabel(p.k)+'\nAcumulado: '+eur(p.v)+'\nNo mês: '+eur(p.f));
  const W=680,H=200,L=50,B=22,T=8,ih=H-B-T, vals=series.map(s=>s.v), mx=Math.max(...vals), mn=Math.min(0,...vals), rng=(mx-mn)||1;
  const X=i=>L+(W-L-6)*i/(series.length-1), Y=v=>T+ih-ih*(v-mn)/rng;
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(o.aria||'Capital líquido investido')}">`;
  for(let i=0;i<=4;i++){ const v=mn+rng*i/4, y=Y(v); s+=`<line class="gl" x1="${L}" x2="${W}" y1="${y}" y2="${y}"/><text x="${L-6}" y="${y+3}" text-anchor="end">${Math.round(v/100)*100}</text>`; }
  s+=`<polyline fill="none" stroke="var(--s1)" stroke-width="2" points="${series.map((p,i)=>X(i)+','+Y(p.v)).join(' ')}"/>`;
  series.forEach((p,i)=>{ s+=`<circle cx="${X(i)}" cy="${Y(p.v)}" r="9" fill="transparent" data-tip="${esc(tip(p))}"/><circle cx="${X(i)}" cy="${Y(p.v)}" r="2.5" fill="var(--s1)" pointer-events="none"/>`;
    if(i%Math.ceil(series.length/10)===0) s+=`<text x="${X(i)}" y="${H-6}" text-anchor="middle">${mLabel(p.k)}</text>`; });
  return s+'</svg>';
}


// ---------- cotações das posições da DEGIRO (Yahoo Finance, via servidor com cache) ----------
const yOver=isin=>(S.settings.yahoo||{})[isin]||'';
// preço na moeda da posição → euros (EUR/USD escrito ou do Yahoo; outras moedas pelo câmbio do Yahoo)
function pxEur(p,price,I){ if(price==null) return null; if(!p.ccy||p.ccy==='EUR') return price; if(p.ccy==='USD'&&I&&I.eurusd) return price/I.eurusd;
  const f=S.mkt&&S.mkt.fx&&S.mkt.fx[p.ccy]; return f&&f.prices&&f.prices.length?price*f.prices.at(-1)[1]:null; }
function mktItems(D){ const first={}, last={};
  for(const t of D.dg.slice().sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')))){ if(!t.isin) continue; if(!first[t.isin]) first[t.isin]=t.date; last[t.isin]=t; }
  return D.inv.pos.filter(p=>first[p.isin]).map(p=>({isin:p.isin,symbol:yOver(p.isin),ex:last[p.isin].refEx||'',venue:last[p.isin].exchange||'',ccy:p.ccy||'',from:first[p.isin]})); }
async function loadMarket(D,force){
  if(!S.dbOk||!D.inv.n||S.mktBusy) return; const items=mktItems(D); if(!items.length) return;
  S.mktBusy=true; S.mktKey=JSON.stringify(items); S.qmsg='A obter cotações do Yahoo Finance…'; if(S.tab==='inv'||S.tab==='invs') render();
  try{
    const fx=[...new Set(D.inv.pos.filter(p=>p.qty>1e-6&&p.ccy&&p.ccy!=='EUR').map(p=>p.ccy))];
    const r=await api('market/history',{method:'POST',body:{items,fx,refresh:!!force}});
    S.mkt=r; CACHE=null; let n=0, changed=false; const fail=[], stale=new Set();
    for(const p of D.inv.pos){ const it=r.items&&r.items[p.isin]; if(!it||p.qty<=1e-6) continue;
      if(!it.prices||!it.prices.length){ fail.push([it.error||'sem preços',p.name.slice(0,28)]); continue; }
      if(it.stale) stale.add(it.symbol);
      const q=Invest.lastIn(it,r.fx,p.ccy); if(!q){ fail.push(['sem câmbio '+it.currency+'→'+p.ccy,p.name.slice(0,28)]); continue; }
      const v=+q.price.toPrecision(8), o=S.settings.quotes[p.isin]||{};
      if(S.settings.prices[p.isin]!==v||o.date!==q.date||o.sym!==it.symbol){ S.settings.prices[p.isin]=v; S.settings.quotes[p.isin]={sym:it.symbol,date:q.date,src:'yahoo'}; changed=true; }
      n++; }
    const usd=r.fx&&r.fx.USD&&r.fx.USD.prices; if(usd&&usd.length){ const v=+(1/usd.at(-1)[1]).toFixed(4); if(v>0&&S.settings.eurusd!==v){ S.settings.eurusd=v; changed=true; } }
    if(changed) await saveSettings();
    const open=D.inv.pos.filter(p=>p.qty>1e-6).length;
    S.qmsg=`Cotações do Yahoo Finance: ${n} de ${open} posições com preço.`+(stale.size?' O Yahoo não respondeu, a usar as últimas guardadas para '+[...stale].join(', ')+'.':'')+(fail.length?' Sem preço: '+Object.entries(fail.reduce((o,[e,n])=>((o[e]=o[e]||[]).push(n),o),{})).map(([e,ns])=>(ns.length>3?ns.length+' posições':ns.join(', '))+' ('+e+')').join('; ').slice(0,400)+'.':'')+(fail.length&&S.me&&S.me.admin?' Detalhes em Definições › Cotações.':'');
  }catch(e){ S.qmsg='Não consegui obter cotações do Yahoo: '+e.message+'. Podes escrever os preços à mão.'; }
  S.mktBusy=false; render(); if(document.querySelector('.mkm')) openMarcos();   // as datas dos marcos dependem das cotações
}
// ---------- desempenho (estilo corretora) ----------
const RANGES=[['1M','1 M'],['3M','3 M'],['6M','6 M'],['YTD','YTD'],['1A','1 A'],['3A','3 A'],['ALL','Tudo']];
const dstr=d=>d.toISOString().slice(0,10);
function rangeStart(r,first){ const n=new Date(); const m=k=>{ const d=new Date(n); d.setMonth(d.getMonth()-k); return dstr(d); };
  return r==='1M'?m(1):r==='3M'?m(3):r==='6M'?m(6):r==='1A'?m(12):r==='3A'?m(36):r==='YTD'?n.getFullYear()+'-01-01':first; }
// desempenho de uma conta de investimento, dia a dia: valor das posições e custo ('val'), ou lucro realizado,
// não realizado e total ('pl'). P0: [{d, real, unreal, val, cost, missing}]; ev: vendas [{date, pl}]; buys: total comprado.
function invChart(P0,ev,buys,mode){
  if(!P0.length) return '<div class="mut">Sem dados suficientes.</div>';
  const pl=mode!=='val', first=P0[0].d, all=S.range==='ALL'; let st=rangeStart(S.range,first); if(st<first) st=first;
  const z={real:0,unreal:0,val:0,cost:0,missing:0}, prev=P0.filter(x=>x.d<st).at(-1)||z, b=all||!pl?z:prev;
  const mk=x=>({d:x.d,r:x.real-b.real,u:x.unreal-b.unreal,lu:x.unreal,val:x.val,cost:x.cost,m:x.missing||0});
  let P=P0.filter(x=>x.d>=st).map(mk);
  if(!P.length||P[0].d>st) P.unshift(mk({...prev,d:st,missing:0}));
  if(P.length<2) P.push({...P[0],d:today()});
  if(P.length>420){ const k=Math.ceil(P.length/420); P=P.filter((p,i)=>i%k===0||i===P.length-1||p.r!==P[i-1].r); }
  for(const p of P) p.t=p.r+p.u;
  const dayPl={}; if(pl) for(const e of ev) if(e.date>=st) dayPl[e.date]=(dayPl[e.date]||0)+e.pl;
  const days=Object.keys(dayPl).sort(); buys=buys||1;
  const W=680,H=260,L=8,R=8,T=22,B=24, t0=Date.parse(st), t1=Math.max(Date.parse(P.at(-1).d),t0+864e5), X=d=>L+(W-L-R)*(Date.parse(d)-t0)/(t1-t0);
  const vals=P.flatMap(p=>pl?[p.r,p.u,p.t]:[p.val,p.cost]), mx=Math.max(0,...vals), mn=Math.min(0,...vals), rng=(mx-mn)||1, ih=H-T-B, Y=v=>T+ih*(mx-v)/rng, y0=Y(0);
  const bmax=Math.max(1,...days.map(d=>Math.abs(dayPl[d]))), bh=v=>Math.min(ih*0.28,ih*0.28*Math.abs(v)/bmax);
  const line=f=>P.map((p,i)=>(i?'L':'M')+X(p.d).toFixed(1)+','+Y(f(p)).toFixed(1)).join('');
  const step=f=>P.map((p,i)=>i?`L${X(p.d).toFixed(1)},${Y(f(P[i-1])).toFixed(1)}L${X(p.d).toFixed(1)},${Y(f(p)).toFixed(1)}`:`M${X(p.d).toFixed(1)},${Y(f(p)).toFixed(1)}`).join('');
  const main=line(p=>pl?p.t:p.val), area=main+`L${X(P.at(-1).d).toFixed(1)},${y0.toFixed(1)}L${X(P[0].d).toFixed(1)},${y0.toFixed(1)}Z`;
  const id='c'+Math.random().toString(36).slice(2,6), pc=v=>pl?' ('+(v>=0?'+':'−')+(Math.abs(v)/buys*100).toFixed(1).replace('.',',')+'%)':'';
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${pl?'Lucro realizado e não realizado':'Valor das posições e custo'}"><defs><clipPath id="${id}u"><rect x="0" y="0" width="${W}" height="${y0}"/></clipPath><clipPath id="${id}d"><rect x="0" y="${y0}" width="${W}" height="${H}"/></clipPath></defs>
   <line class="gl" x1="${L}" x2="${W-R}" y1="${Y(mx)}" y2="${Y(mx)}"/><line class="gl" x1="${L}" x2="${W-R}" y1="${Y(mn)}" y2="${Y(mn)}"/><line x1="${L}" x2="${W-R}" y1="${y0}" y2="${y0}" stroke="var(--line)"/>`;
  s+=`<text x="${W-R}" y="${Math.max(11,Y(mx)-5)}" text-anchor="end">${eur(mx,0)}${pc(mx)}</text>`; if(mn<0) s+=`<text x="${W-R}" y="${Math.min(Y(mn)+13,H-B-3).toFixed(1)}" text-anchor="end">${eur(mn,0)}${pc(mn)}</text>`;
  days.forEach(d=>{ const v=dayPl[d], h=bh(v), x=X(d); s+=`<rect x="${(x-1.5).toFixed(1)}" y="${v>=0?(y0-h).toFixed(1):y0.toFixed(1)}" width="3" height="${h.toFixed(1)}" fill="${v>=0?'var(--good)':'var(--bad)'}" opacity=".4" pointer-events="none"/>`; });
  if(pl){ for(const [c,col] of [['u','var(--good)'],['d','var(--bad)']]) s+=`<g clip-path="url(#${id}${c})" pointer-events="none"><path d="${area}" fill="${col}" opacity=".10"/><path d="${main}" fill="none" stroke="${col}" stroke-width="2.4" stroke-linejoin="round"/></g>`;
    s+=`<path d="${step(p=>p.r)}" fill="none" stroke="var(--t2)" stroke-width="1.5" stroke-dasharray="4 3" pointer-events="none"/><path d="${line(p=>p.u)}" fill="none" stroke="var(--cv)" stroke-width="1.6" stroke-linejoin="round" pointer-events="none"/>`; }
  else s+=`<g pointer-events="none"><path d="${area}" fill="var(--s1)" opacity=".10"/><path d="${main}" fill="none" stroke="var(--s1)" stroke-width="2.4" stroke-linejoin="round"/><path d="${step(p=>p.cost)}" fill="none" stroke="var(--t2)" stroke-width="1.5" stroke-dasharray="4 3"/></g>`;
  P.forEach((p,i)=>{ const x0=i?(X(P[i-1].d)+X(p.d))/2:L, x1=i<P.length-1?(X(p.d)+X(P[i+1].d))/2:W-R;
    const tp=fdate(p.d)+'\n'+(pl?(all?'Total: ':'Total no período: ')+eur(p.t)+pc(p.t)+'\nRealizado'+(all?'':' no período')+': '+eur(p.r)+'\nNão realizado'+(all?': '+eur(p.lu):' (variação): '+eur(p.u)+'\nNão realizado nesse dia: '+eur(p.lu))+(dayPl[p.d]?'\nVendas nesse dia: '+eur(dayPl[p.d]):'')
      :'Valor: '+eur(p.val)+'\nCusto: '+eur(p.cost)+'\nNão realizado: '+eur(p.val-p.cost))+(p.m?'\n'+p.m+' posição(ões) sem cotação: contam pelo custo':'');
    s+=`<rect x="${x0.toFixed(1)}" y="${T}" width="${Math.max(0.5,x1-x0).toFixed(1)}" height="${ih}" fill="transparent" data-tip="${esc(tp)}"/>`; });
  const lp=P.at(-1), lv=pl?lp.t:lp.val; s+=`<circle cx="${X(lp.d).toFixed(1)}" cy="${Y(lv).toFixed(1)}" r="3" fill="${pl?(lv>=0?'var(--good)':'var(--bad)'):'var(--s1)'}" pointer-events="none"/>`;
  s+=`<text x="${L}" y="${H-6}">${st}</text><text x="${W-R}" y="${H-6}" text-anchor="end">${lp.d}</text></svg>`;
  const key=(st,l)=>`<span class="mut" style="display:inline-flex;align-items:center;gap:6px;font-size:12px"><svg width="18" height="8" aria-hidden="true"><line x1="0" x2="18" y1="4" y2="4" style="${st}"/></svg>${l}</span>`;
  s+=`<div class="row" style="gap:12px;margin:6px 0 0">${pl?key('stroke:var(--good);stroke-width:2.4','Total')+key('stroke:var(--t2);stroke-width:1.5;stroke-dasharray:4 3','Realizado')+key('stroke:var(--cv);stroke-width:1.6','Não realizado')
    :key('stroke:var(--s1);stroke-width:2.4','Valor das posições')+key('stroke:var(--t2);stroke-width:1.5;stroke-dasharray:4 3','Custo das posições abertas')}</div>`;
  return s;
}

// ---------- fluxo mensal interativo ----------
function posSummary(D,only){ const I=D.inv, open=I.pos.filter(p=>p.qty>1e-6&&(!only||only(p))); let cost=0,val=0,priced=0;
  for(const p of open){ const c=p.lots.reduce((x,l)=>x+l.cost,0); cost+=c; const pr=S.settings.prices[p.isin]; const v=pr!=null?pxEur(p,pr,I):null; if(v!=null){ val+=v*p.qty; priced++; } else val+=c; }
  return {cost,val,priced,n:open.length}; }
// ---------- períodos do eixo X (ano / mês / semana / dia) ----------
const GRAN=[['y','Ano'],['m','Mês'],['w','Semana'],['d','Dia']], GRANW={y:'anual',m:'mensal',w:'semanal',d:'diário'};
const DOW=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const pad2=n=>String(n).padStart(2,'0');
const isoD=d=>d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate());
const pD=s=>new Date(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10)||1);
function weekOf(s){ const d=pD(s); d.setDate(d.getDate()-((d.getDay()+6)%7)); return 'W'+isoD(d); }
// chave do período: 'AAAA' (ano), 'AAAA-MM' (mês), 'WAAAA-MM-DD' (semana, começa à segunda), 'AAAA-MM-DD' (dia)
const bucketOf=(s,g)=>g==='y'?s.slice(0,4):g==='m'?s.slice(0,7):g==='w'?weekOf(s):s.slice(0,10);
const keyGran=k=>k[0]==='W'?'w':k.length===4?'y':k.length===7?'m':'d';
const inBucket=(s,k)=>bucketOf(s,keyGran(k))===k;
function bLabel(k,long){ const g=keyGran(k); if(g==='y') return k; if(g==='m') return mLabel(k);
  const s=g==='w'?k.slice(1):k, d=pD(s), short=d.getDate()+' '+MN[d.getMonth()];
  if(!long) return short;
  if(g==='w'){ const e=new Date(d); e.setDate(e.getDate()+6); return 'Semana de '+fdate(s)+' a '+fdate(isoD(e)); }
  return DOW[d.getDay()]+' '+fdate(s); }
function bucketsBetween(from,to,g){
  const d=pD(from+'-01'), end=new Date(+to.slice(0,4),+to.slice(5,7),0), keys=[], ends={};
  while(d<=end){ const s=isoD(d), k=bucketOf(s,g); if(!(k in ends)) keys.push(k); ends[k]=s; d.setDate(d.getDate()+1); }
  return {keys,ends};
}
// saldo total das contas no fim de cada período (ends crescentes)
function bucketEndBalances(D,keys,ends){
  const L=D.wallet.filter(w=>!w.a.hidden), res={};
  for(const k of keys){ let tot=0, any=false; for(const w of L) for(const h of w.H){ if(h.g!=='liq') continue; const v=h.at(ends[k]); if(v!=null){ if(partG(h,v)==='liq') tot+=v; any=true; } } res[k]=any?Math.round(tot*100)/100:null; }
  return res;
}
// ---------- tons da cor de cada série para as categorias/subcategorias ----------
// do mais escuro (maior fatia, em baixo) ao mais claro; usa color-mix para seguir a cor escolhida/tema
function shade(v,i,n){ if(n<=1) return `var(${v})`; const t=i/(n-1);
  return t<0.35?`color-mix(in srgb,var(${v}) ${Math.round(100-(0.35-t)/0.35*38)}%,#000)`:`color-mix(in srgb,var(${v}) ${Math.round(100-(t-0.35)/0.65*62)}%,#fff)`; }
const SEGK={income:['inc','--ci','Rendimento'],expense:['exp','--ce','Despesas']};
const segHidden=(kind,sk)=>S.hid.has(kind+SEP+sk);
// agrupa os valores por categoria/subcategoria e define os segmentos das barras conforme o detalhe escolhido
function buildSegs(segTot){
  const out={};
  for(const kind of ['income','expense']){
    const cats={}; for(const [sk,v] of Object.entries(segTot[kind])){ const [c,s]=splitKey(sk); const o=cats[c]||(cats[c]={c,t:0,subs:[]}); o.t+=v; o.subs.push([s,v]); }
    const list=Object.values(cats).sort((a,b)=>b.t-a.t); for(const o of list) o.subs.sort((a,b)=>b[1]-a[1]);
    let segs;
    if(S.det==='sub') segs=list.flatMap(o=>o.subs.map(([s])=>({key:o.c+SEP+s,name:label(o.c,s),c:o.c,s,sks:[o.c+SEP+s]})));
    else if(S.det==='cat') segs=list.map(o=>({key:o.c,name:o.c,c:o.c,sks:o.subs.map(([s])=>o.c+SEP+s)}));
    else segs=[{key:'*',name:SEGK[kind][2],sks:list.flatMap(o=>o.subs.map(([s])=>o.c+SEP+s))}];
    segs.forEach((g,i)=>g.col=shade(SEGK[kind][1],i,segs.length));
    out[kind]={list,segs};
  }
  return out;
}
const segVal=(m,kind,g)=>g.sks.reduce((x,sk)=>x+(segHidden(kind,sk)?0:(m.seg[kind][sk]||0)),0);
function segPanel(SG){
  const kinds=['income','expense'].filter(k=>S.ser[SEGK[k][0]]&&SG[k].list.length); if(!kinds.length) return '';
  const nh=kinds.reduce((x,k)=>x+SG[k].list.reduce((y,o)=>y+o.subs.filter(([s])=>segHidden(k,o.c+SEP+s)).length,0),0);
  const head=`<div class="row" style="gap:6px;margin-bottom:${S.segOpen?6:0}px"><button class="b pp ${S.segOpen?'on':''}" id="segtog" aria-expanded="${S.segOpen}">${S.det==='sub'?'Subcategorias':'Categorias'}${nh?` · ${nh} escondida${nh>1?'s':''}`:''} ${ico(S.segOpen?'up':'down')}</button>${nh?'<button class="b pp segall" data-v="1">Mostrar todas</button>':''}</div>`;
  if(!S.segOpen) return head;
  const colOf=(k,c,s)=>{ const g=SG[k].segs.find(x=>s!=null?x.key===c+SEP+s:x.c===c)||SG[k].segs.find(x=>x.c===c)||SG[k].segs[0]; return g?g.col:'var(--t2)'; };
  const chip=(k,c,s,name,cls,hid)=>`<button class="b segt ${cls}${hid?' off':''}" data-k="${k}" data-c="${esc(c)}"${s!=null?` data-s="${esc(s)}"`:''} aria-pressed="${!hid}" title="${hid?'Mostrar':'Esconder'} ${esc(name)}"><i style="background:${colOf(k,c,s)}"></i>${esc(name)}</button>`;
  return head+`<div class="segp">${kinds.map(k=>`<div class="segg"><div class="segh"><b>${SEGK[k][2]}</b><button class="b pp segall" data-k="${k}" data-v="1">Todas</button><button class="b pp segall" data-k="${k}" data-v="0">Nenhuma</button></div><div class="segl">${SG[k].list.map(o=>{
    const allH=o.subs.every(([s])=>segHidden(k,o.c+SEP+s)), someH=!allH&&o.subs.some(([s])=>segHidden(k,o.c+SEP+s)), showSubs=S.det==='sub'&&!(o.subs.length===1&&o.subs[0][0]==='');
    const cc=chip(k,o.c,null,o.c+(someH?' (parte)':''),'cat',allH);
    return showSubs?`<span class="segc">${cc}${o.subs.map(([s])=>chip(k,o.c,s,s||'(geral)','sub',segHidden(k,o.c+SEP+s))).join('')}</span>`:cc; }).join('')}</div></div>`).join('')}</div>`;
}
const SER=[['inc','Rendimento','var(--ci)'],['exp','Despesas','var(--ce)'],['inv','Investido','var(--cv)'],['bal','Saldo no fim do período','var(--cb)']];
function flowChart(keys,M,SG){
  const on=S.ser, W=680,H=260,L=46,B=24,T=10,ih=H-B-T, bw=(W-L)/keys.length, act=['inc','exp','inv'].filter(k=>on[k]);
  const vals=[1]; for(const k of keys){ for(const s of act) vals.push(M[k][s]); if(on.bal&&M[k].bal!=null) vals.push(M[k].bal); }
  const mx=Math.max(...vals), mn=Math.min(0,...(on.bal?keys.map(k=>M[k].bal||0):[0])), raw=(mx-Math.min(0,mn))/4||1, p10=Math.pow(10,Math.floor(Math.log10(raw))), tk=[1,2,2.5,5,10].map(f=>f*p10).find(v=>v>=raw), lo=mn<0?Math.floor(mn/tk)*tk:0, nice=lo+Math.ceil((mx-lo)/tk)*tk, rng=(nice-lo)||1;
  const Y=v=>T+ih-ih*(v-lo)/rng, y0=Y(0), nm={inc:'Rendimento',exp:'Despesas',inv:'Investido',bal:'Saldo'}, kq={inc:'income',exp:'expense'};
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Fluxo ${GRANW[S.gran]}">`;
  for(let i=0;i<=4;i++){ const v=lo+rng*i/4, y=Y(v); s+=`<line class="gl" x1="${L}" x2="${W}" y1="${y}" y2="${y}"/><text x="${L-6}" y="${y+3}" text-anchor="end">${Math.round(v)}</text>`; }
  const gw=Math.max(1.5,Math.min(22,bw*0.8/Math.max(1,act.length))), lstep=Math.max(1,Math.ceil(keys.length/(S.gran==='y'?20:12))), gap=gw>4?1:0;
  keys.forEach((k,i)=>{ const x=L+i*bw, sel=S.dr.m===k, m=M[k];
    const tp=[bLabel(k,true),...['inc','exp','inv'].map(q=>nm[q]+': '+eur(m[q])),'Saldo no fim: '+(m.bal==null?'–':eur(m.bal)),sel?'(toca para tirar o filtro)':'(toca para ver os movimentos)'].join('\n');
    s+=`<g class="mcol" data-m="${k}" data-tip="${esc(tp)}" style="cursor:pointer"><rect x="${x}" y="${T}" width="${bw}" height="${ih+B}" fill="${sel?'var(--chip)':'transparent'}"/>`;
    act.forEach((q,j)=>{ const bx=(x+bw/2-gw*act.length/2+j*gw).toFixed(1), w=Math.max(.8,gw-gap).toFixed(1);
      if(q==='inv'){ const h=Math.max(0,ih*m.inv/rng); s+=`<rect x="${bx}" y="${(y0-h).toFixed(1)}" width="${w}" height="${h.toFixed(1)}" rx="${gw>4?2:0}" fill="var(--cv)"/>`; return; }
      const kind=kq[q], tot=m[q]; let acc=0;
      for(const g of SG[kind].segs){ const v=segVal(m,kind,g); if(v<=0) continue; const h=ih*v/rng, y=y0-ih*(acc+v)/rng; acc+=v; if(h<0.05) continue;
        const t=`${bLabel(k,true)} · ${nm[q]}\n${g.name}: ${eur(v)}${tot>0?' ('+Math.round(v/tot*100)+'%)':''}\nTotal: ${eur(tot)}`;
        s+=`<rect x="${bx}" y="${y.toFixed(2)}" width="${w}" height="${h.toFixed(2)}" style="fill:${g.col}"${h>2&&gw>4?' stroke="var(--surface)" stroke-width=".6"':''} data-tip="${esc(t)}"/>`; } });
    if(i%lstep===0) s+=`<text x="${x+bw/2}" y="${H-8}" text-anchor="middle" ${sel?'font-weight="700"':''}>${bLabel(k)}</text>`; s+='</g>'; });
  if(on.bal){ const pts=keys.map((k,i)=>M[k].bal==null?null:[L+i*bw+bw/2,Y(M[k].bal)]).filter(Boolean), dot=keys.length<=60;
    if(pts.length) s+=`<polyline fill="none" stroke="var(--cb)" stroke-width="2" stroke-dasharray="5 3" points="${pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ')}" pointer-events="none"/>`+(dot?pts.map(p=>`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="var(--surface)" stroke="var(--cb)" stroke-width="2" pointer-events="none"/>`).join(''):''); }
  return s+'</svg>';
}
const COLV={inc:'--ci',exp:'--ce',inv:'--cv',bal:'--cb'}, COLB={inc:'--s1',exp:'--s2',inv:'--s3',bal:'--t1'};
const PRESETS=[['Padrão',null],['Daltónicos',{inc:'#0072b2',exp:'#e69f00',inv:'#cc79a7',bal:'#009e73'}],['Semáforo',{inc:'#2e9e44',exp:'#d64545',inv:'#3d6fd6',bal:'#777777'}],['Pastel',{inc:'#7fb3e6',exp:'#f2a477',inv:'#b9a2e8',bal:'#8a8a8a'}],['Terra',{inc:'#2a7f62',exp:'#c8553d',inv:'#586994',bal:'#8c7b6b'}]];
// as cores vêm do estilo e das escolhidas em Definições › Aparência › Cores (theme.js)
function applyColors(){}
function colHex(k){ const c=S.settings.colors||{}; if(c[k]) return c[k]; const v=getComputedStyle(document.documentElement).getPropertyValue(COLB[k]).trim(); return /^#[0-9a-f]{6}$/i.test(v)?v:'#888888'; }
function colorPanel(){
  if(!S.showCol) return '';
  const cur=JSON.stringify(S.settings.colors||{});
  return `<div class="colp">${SER.map(([k,l])=>`<label>${l.replace(' no fim do período','')}<input type="color" class="colin" data-s="${k}" value="${colHex(k)}"></label>`).join('')}
   <span class="mut" style="font-size:12px">Predefinições:</span>${PRESETS.map(([n,p],i)=>`<button class="b pp colpre ${JSON.stringify(p||{})===cur?'on':''}" data-i="${i}">${p?`<span class="sw">${['inc','exp','inv','bal'].map(k=>`<i style="background:${p[k]}"></i>`).join('')}</span>`:''}${n}</button>`).join('')}
   <span class="mut" style="font-size:12px;flex-basis:100%">As cores valem para o gráfico, as barras das categorias e as legendas, e ficam guardadas.</span></div>`;
}
const ym=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
function presetRange(p,D){ const n=new Date(), cur=ym(n), back=k=>ym(new Date(n.getFullYear(),n.getMonth()-k,1)), y=n.getFullYear();
  if(p==='m') return [cur,cur]; if(p==='pm') return [back(1),back(1)]; if(p==='3') return [back(2),cur]; if(p==='6') return [back(5),cur]; if(p==='12') return [back(11),cur];
  if(p==='y') return [y+'-01',cur]; if(p==='py') return [(y-1)+'-01',(y-1)+'-12'];
  const a=Object.values(D.accs); if(!a.length) return [cur,cur]; return [a.map(x=>x.first.slice(0,7)).sort()[0], a.map(x=>x.last.slice(0,7)).sort().at(-1)]; }
const PP=[['m','Este mês'],['pm','Mês passado'],['3','Últimos 3 meses'],['6','Últimos 6 meses'],['12','Últimos 12 meses'],['y','Ano até hoje'],['py','Ano passado'],['all','Desde sempre']];
const drActive=()=>!!(S.dr.m||S.dr.cat||S.dr.kind||S.dr.tag);
const fdate=d=>d.slice(8)+'/'+d.slice(5,7)+'/'+d.slice(2,4);
function drillRows(D,tx){
  const d=S.dr, on=S.ser, flows=['inc','exp','inv'].filter(q=>on[q]), out=[];
  for(const t of tx){
    if(d.m&&!inBucket(t.date,d.m)) continue;
    let amt=t.amount, part=null;
    if(d.tag){ if(t.kind!==d.kind) continue; const g=d.tag[0]==='-'?TG.group(S.settings,d.tag.slice(1)):(TG.find(S.settings,d.tag)||{}).g; if(!g) continue; const all=partsOf(t), ps=all.filter(p=>{ const ids=TG.of(S.settings,t,g,p).ids; return d.tag[0]==='-'?!ids.length:ids.includes(d.tag); }); if(!ps.length) continue; if(ps.length<all.length){ amt=sum(ps,p=>p.amount); part=ps.map(p=>label(p.category,p.sub)).join(' + '); } }
    else if(d.cat){ if(t.kind!==d.kind) continue; const ps=partsOf(t).filter(p=>p.category===d.cat&&(d.sub==null||p.sub===d.sub)); if(!ps.length) continue; amt=sum(ps,p=>p.amount); if(t.nparts) part=label(d.cat,d.sub!=null?d.sub:ps[0].sub); }
    else if(d.kind){ if(d.kind==='inv'?!D.invIds.has(t.id):t.kind!==d.kind) continue; }
    else if(flows.length&&!((on.inc&&t.kind==='income')||(on.exp&&t.kind==='expense')||(on.inv&&D.invIds.has(t.id)))) continue;
    else if(S.hid.size&&(t.kind==='income'||t.kind==='expense')){ const ps=partsOf(t).filter(p=>!segHidden(t.kind,p.category+SEP+(p.sub||''))); if(!ps.length) continue; if(ps.length<partsOf(t).length){ amt=sum(ps,p=>p.amount); part=ps.map(p=>label(p.category,p.sub)).join(' + '); } }
    out.push({t,amt,part,cat:part?part:(t.nparts&&partsOf(t).length>1?'dividida':label(t.category,t.sub))});
  }
  const {k,d:dir}=S.sort, f={date:r=>r.t.date+String(1e6+(r.t.order||0)),desc:r=>(r.t.desc||'').toLowerCase(),acc:r=>r.t.account,amt:r=>r.amt,abs:r=>Math.abs(r.amt),cat:r=>r.cat.toLowerCase()}[k]||(r=>r.t.date);
  out.sort((a,b)=>{ const x=f(a),y=f(b); return (x<y?-1:x>y?1:0)*dir; });
  return out;
}
function drillPanel(D,tx){
  if(!drActive()) return '';
  const d=S.dr, rows=drillRows(D,tx), shown=rows.slice(0,S.drLim), KL={expense:'Despesas',income:'Rendimento',inv:'Investido'};
  const parts=[d.kind?KL[d.kind]:'Movimentos', d.cat?label(d.cat,d.sub==null?'':(d.sub||'(geral)')):'', d.tag?tagFilterName(d.tag):'', d.m?bLabel(d.m,true):''].filter(Boolean);
  const chips=[d.m?`<button class="b pp drx" data-x="m" title="Tirar o filtro do período">${bLabel(d.m,true)} ${ico('x')}</button>`:'', d.cat?`<button class="b pp drx" data-x="cat" title="Tirar o filtro da categoria">${esc(label(d.cat,d.sub==null?'':(d.sub||'(geral)')))} ${ico('x')}</button>`:d.tag?`<button class="b pp drx" data-x="tag" title="Tirar o filtro da etiqueta">${esc(tagFilterName(d.tag))} ${ico('x')}</button>`:(d.kind?`<button class="b pp drx" data-x="kind">${KL[d.kind]} ${ico('x')}</button>`:'')].join('');
  const th=(k,l,n)=>`<th class="srt${n?' n':''}" data-k="${k}" aria-sort="${S.sort.k===k?(S.sort.d>0?'ascending':'descending'):'none'}">${S.sort.k===k?`<b>${l} ${ico(S.sort.d>0?'up':'down')}</b>`:l+' <span class="mut">'+ico('updown')+'</span>'}</th>`;
  const inS=sum(rows.filter(r=>r.amt>0),r=>r.amt), outS=sum(rows.filter(r=>r.amt<0),r=>r.amt);
  return `<div class="card" id="drill"><div class="row" style="justify-content:space-between;margin-bottom:6px"><h2 style="margin:0">${esc(parts.join(' · '))}</h2><button class="b" id="mclose">Fechar</button></div>
   <div class="row">${chips}<input type="search" id="dq" placeholder="Filtrar nesta lista…" style="flex:1;min-width:140px"></div>
   <div class="row" style="margin-bottom:6px"><span class="mut" style="font-size:12px">Ordenar:</span>${[['date','Data'],['amt','Valor'],['abs','Maiores'],['desc','Descrição'],['cat','Categoria']].map(([k,l])=>`<button class="b pp srtb ${S.sort.k===k?'on':''}" data-k="${k}">${l}${S.sort.k===k?' '+ico(S.sort.d>0?'up':'down'):''}</button>`).join('')}</div>
   <div class="mut" id="dsum" style="margin-bottom:6px">${rows.length} movimentos · entradas ${eur(inS)} · saídas ${eur(outS)}${rows.length?' · média '+eur((inS+outS)/rows.length):''}${!d.cat&&!d.kind&&['inc','exp','inv'].some(q=>S.ser[q])?' (filtrados pelas séries e categorias ativas do gráfico)':''}</div>
   <div class="tw"><table><thead><tr>${th('date','Data')}${th('acc','Conta')}${th('desc','Descrição')}${th('amt','Valor',1)}${th('cat','Categoria')}</tr></thead><tbody>${shown.map(r=>{ const t=r.t;
     return `<tr data-id="${esc(t.id)}" ${opn('mov',t.id,1)} data-q="${esc([t.desc,t.counterparty,t.memo,t.account,r.cat,String(r.amt.toFixed(2)).replace('.',',')].filter(Boolean).join(' ').toLowerCase())}" data-a="${r.amt}"><td>${fdate(t.date)}</td><td>${esc(t.account.slice(0,14))}</td><td title="${esc([t.counterparty,t.memo].filter(Boolean).join(' '))}"><button type="button" class="mopen il">${esc(t.desc.slice(0,52))}</button>${D.invIds.has(t.id)?' <span class="pill">→ corretora</span>':''}${t.offAmt?` <span class="pill" title="Total pago ${esc(eur(t.amount-t.offAmt))}; ${esc(eur(t.offAmt))} foram reembolsados por terceiros">abatida</span>`:''}</td><td class="n ${cls(r.amt)}">${eur(r.amt)}</td><td>${t.nparts?esc(r.cat):catSelect(t.category+SEP+t.sub,'dcat')}</td></tr>`; }).join('')||'<tr><td colspan="5" class="mut">Sem movimentos.</td></tr>'}</tbody></table></div>
   ${rows.length>shown.length?`<button class="b" id="drmore">Mostrar mais (${rows.length-shown.length})</button>`:''}
   <div class="mut" style="margin-top:6px;font-size:12px">Toca num movimento para o abrir e nos títulos das colunas para ordenar. Podes mudar a categoria aqui mesmo.</div></div>`;
}

// ---------- peças comuns das páginas ----------
// valores escondidos (botão «olho»): desfoca os números em toda a app
function applyHide(){ if(S.hideV) document.documentElement.setAttribute('data-hide','1'); else document.documentElement.removeAttribute('data-hide'); }
try{ S.hideV=!!localStorage.getItem('mealheiro_hide'); }catch(_){} applyHide();
// volta a abrir um menu depois de render() (as opções do gráfico mudam ao clicar e o menu deve ficar aberto)
function reopen(sel){ const d=document.querySelector(sel); if(d) d.setAttribute('open',''); }
// Todas as abas usam as mesmas peças, por esta ordem: cabeçalho (título, frase, ação principal e menu «⋯»),
// barra de filtros, avisos, indicadores e cartões. Assim cada página tem o mesmo aspeto e as ações o mesmo lugar.
function pageHead(title,o={}){ const act=(o.act||'')+(o.more?moreMenu(o.more):'');
  return `<div class="phead"><div class="pt"><h2>${title}</h2>${o.sub?`<p>${o.sub}</p>`:''}</div>${act?`<div class="pact">${act}</div>`:''}</div>`; }
// menu «⋯» com as ações secundárias: [{id,label,icon,danger,cls,attrs}] ou '-' para um separador
function moreMenu(items,label){ label=label||'Mais ações'; const L=items.filter(Boolean); if(!L.length) return '';
  return `<details class="dd more"><summary class="b ib" title="${label}" aria-label="${label}">${ico('dots')}</summary><div class="menu" role="menu">${L.map(it=>it==='-'?'<hr>':`<button type="button" role="menuitem"${it.id?` id="${it.id}"`:''} class="${it.cls||''}${it.danger?' dz':''}" ${it.attrs||''}>${it.icon?ico(it.icon):''}<span>${esc(it.label)}</span></button>`).join('')}</div></details>`; }
// controlo segmentado: escolhe uma vista (não navega); cada botão leva a classe cls e data-v (e data-g) com o valor
function seg(name,opts,cur,cls){ return `<div class="seg" role="radiogroup" aria-label="${esc(name)}">${opts.map(([k,l])=>`<button type="button" role="radio" aria-checked="${k===cur}" class="${cls||''}${k===cur?' on':''}" data-v="${k}" data-g="${k}">${l}</button>`).join('')}</div>`; }
// estado vazio: uma frase e uma ação, só quando a aba não tem dados
function emptyBox(title,text,act){ return `<div class="card empty"><h2>${title}</h2><p>${text}</p>${act||''}</div>`; }
// painel lateral (no telemóvel, uma folha que sobe do fundo): mostra o detalhe sem sair da página
function openPanel(title,body){ closePanel(); const d=document.createElement('div'); d.id='panel';
  d.innerHTML=`<div class="scrim"></div><aside class="panel" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="ph"><h2>${esc(title)}</h2><button type="button" class="b ib pclose" aria-label="Fechar">${ico('x')}</button></div><div class="pb">${body}</div></aside>`;
  document.body.appendChild(d); d.querySelector('.scrim').addEventListener('click',closePanel); d.querySelector('.pclose').addEventListener('click',closePanel);
  const f=d.querySelector('.pb input,.pb select,.pb button'); if(f) f.focus(); return d.querySelector('.pb'); }
let onPanelClose=null;   // o que falta guardar no painel aberto
function closePanel(){ const f=onPanelClose; onPanelClose=null; if(f) f(); const p=document.getElementById('panel'); if(p) p.remove(); }
document.addEventListener('keydown',e=>{ if(e.key==='Escape'){ if(document.getElementById('panel')) closePanel(); document.querySelectorAll('details.dd[open]').forEach(d=>d.removeAttribute('open')); } });
// um menu aberto fecha ao clicar fora dele (e ao abrir outro)
document.addEventListener('click',e=>{ if(!e.target.isConnected) return; document.querySelectorAll('details.dd[open]').forEach(d=>{ if(!d.contains(e.target)) d.removeAttribute('open'); }); });

// ---------- vistas ----------
// período por omissão: o ano até hoje (de 1 de janeiro até ao mês atual), agrupado por mês
function defaultRange(D){ return presetRange('y',D); }
// ---------- peças partilhadas pelas vistas ----------
function ensureRange(D){ if(!S.from){ [S.from,S.to]=defaultRange(D); } }
const inRange=t=>{ const k=t.date.slice(0,7); return k>=S.from&&k<=S.to; };
// seletor do período: um só botão («Período: Ano até hoje · por mês ▾») com os atalhos, as datas e o agrupamento
function periodName(D){ const p=[...PP].sort((a,b)=>(b[0]==='y')-(a[0]==='y')).find(([k])=>{ const [a,b]=presetRange(k,D); return a===S.from&&b===S.to; });
  return p?p[1]:(S.from===S.to?mLabel(S.from):mLabel(S.from)+' – '+mLabel(S.to)); }
function periodBar(D,gran){
  const g=gran?' · por '+({y:'ano',m:'mês',w:'semana',d:'dia'}[S.gran]):'';
  return `<details class="dd perpick"><summary class="b">${ico('cal')}<span>Período: <b>${esc(periodName(D))}</b>${g}</span>${ico('down')}</summary><div class="menu" role="dialog" aria-label="Escolher o período">
   <div class="pgrid">${PP.map(([k,l])=>`<button type="button" class="per${l===periodName(D)?' on':''}" data-p="${k}">${l}</button>`).join('')}</div>
   <div class="mlab">Personalizado</div><div class="prng"><input type="month" id="pf" value="${S.from}" aria-label="De"><span class="mut">até</span><input type="month" id="pt" value="${S.to}" aria-label="Até"></div>
   ${gran?`<div class="mlab">Agrupar por</div>${seg('Agrupar por',[['m','Mês'],['w','Semana'],['d','Dia'],['y','Ano']],S.gran,'gran')}`:''}</div></details>`;
}
// totais por categoria e subcategoria de um tipo (income/expense), do maior para o menor, em valor positivo
function catTotals(tx,kind){
  const m={}; for(const t of tx){ if(t.kind!==kind) continue; for(const p of partsOf(t)){ const v=kind==='expense'?-p.amount:p.amount, o=m[p.category]||(m[p.category]={t:0,s:{}}); o.t+=v; o.s[p.sub]=(o.s[p.sub]||0)+v; } }
  return Object.entries(m).sort((a,b)=>b[1].t-a[1].t);
}
// anel com a lista ao lado (anel.js); a lista leva as mesmas cores e continua a mostrar tudo
const ringBox=(D,o,list)=>`<div class="anw">${Anel.svg(D,o)}<div class="anb">${list}</div></div>`;
const ringTip=x=>`${x.name}: ${eur(x.v)} (${pct(x.w)})${x.rest?'\n'+x.rest.slice(0,8).map(y=>`${y.name}: ${eur(y.v)}`).join('\n')+(x.rest.length>8?`\ne mais ${x.rest.length-8}`:''):''}`;
const tint=c=>`background:${c.fill}`;
// cada categoria fica com a mesma cor em todos os períodos, seja qual for a ordem
const catItems=(list,kind)=>{ const N=S.settings.cats.filter(c=>c.kind===kind).map(c=>c.name); return list.map(([k,o])=>({id:k,name:k,v:o.t,pref:N.indexOf(k),actCls:'anc',act:`data-k="${kind}" data-c="${esc(k)}"`})); };
const catRing=(list,kind)=>Anel.split(catItems(list,kind),'Outras');
// barras clicáveis por categoria; abrem as subcategorias e a lista de movimentos (S.dr)
function catBars(list,c,kind){
  const R=catRing(list,kind); let col;
  const bar=(cl,name,v,max,tot,attrs,on,tp,suf)=>`<div class="bar clk ${cl}${on?' on':''}" role="button" tabindex="0" ${attrs} data-tip="${esc(tp)}"><span>${esc(name)}${suf||''}</span><span class="t"><i style="width:${Math.max(0,v/max*100).toFixed(1)}%;${tint(col)}"></i></span><span class="n" style="text-align:right">${eur(v,0)}<small>${tot>0?Math.round(v/tot*100)+'%':''}</small></span></div>`;
  const max=list[0]?list[0][1].t||1:1, tot=sum(list,x=>x[1].t);
  const rows=list.map(([k,o])=>{ col=R.tone(k); const subs=Object.entries(o.s).sort((a,b)=>b[1]-a[1]), selC=S.dr.cat===k&&S.dr.kind===kind, open=S.open.has(kind+SEP+k)||selC;
    const hasSubs=!(subs.length<=1&&(!subs[0]||subs[0][0]===''||subs[0][0]===k)), ca=`data-k="${kind}" data-c="${esc(k)}"`;
    const head=bar(c,k,o.t,max,tot,ca,selC&&S.dr.sub==null,`${k}: ${eur(o.t)}\nToca para ver os movimentos`,hasSubs?' '+ico(open?'up':'down'):'');
    if(!hasSubs||!open) return head;
    return head+subs.map(([s2,v])=>bar('sub '+c,s2||'(geral)',v,o.t||1,o.t,`${ca} data-s="${esc(s2)}"`,selC&&S.dr.sub===s2,`${label(k,s2||'(geral)')}: ${eur(v)}`)).join(''); }).join('');
  return ringBox(R,{mid:eur(tot,0),sub:'no período',aria:kind==='income'?'Origem do rendimento':'Despesas por categoria',tip:ringTip,on:S.dr.kind===kind?S.dr.cat:null},rows)+(list.some(x=>x[1].t<0)?'<div class="mut hint">O anel só mostra categorias com valor positivo.</div>':'');
}
const kpiList=(kind,l,v,s)=>`<div class="kpi clk ${S.dr.kind===kind&&!S.dr.cat&&!S.dr.tag?'on':''}" data-kind="${kind}" role="button" tabindex="0"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div><div class="h">Toca para ver a lista</div></div>`;

// ---------- Resumo › Despesas e Rendimentos: o mesmo molde, a mudar só o sentido ----------
function vRend(D){ return vFlowTab(D,'income'); }
function vGastos(D){ return vFlowTab(D,'expense'); }
function vFlowTab(D,kind){
  if(!D.bank.length) return emptyState();
  ensureRange(D);
  const inc=kind==='income', sg=inc?1:-1, tx=D.flow.filter(inRange), L=tx.filter(t=>t.kind===kind), tot=sg*sum(L,t=>t.amount);
  const ms=monthsBetween(S.from,S.to), months=ms.length||1, list=catTotals(tx,kind), top=list[0], avg=tot/months;
  const byM={}; for(const t of L){ const k=t.date.slice(0,7); byM[k]=(byM[k]||0)+sg*t.amount; }
  const mx=Math.max(1,...Object.values(byM));
  const big=inc?[]:L.slice().sort((a,b)=>a.amount-b.amount).slice(0,10);
  const W=inc?{tot:'Rendimento no período',top:'Principal fonte',cat:'Origem do rendimento',none:'Sem rendimento no período.',m:'Rendimento por mês'}:{tot:'Despesas no período',top:'Maior categoria',cat:'Despesas por categoria',none:'Sem despesas no período.',m:'Despesas por mês'};
  const gs=inc?[]:TG.groups(S.settings).filter(g=>g.tags.length), by=gs.find(g=>g.id===S.by);
  return `<div class="fbar">${periodBar(D)}${hideBtn()}</div>
  <div class="grid g3">
   ${kpiList(kind,W.tot,eur(tot,0),L.length+' movimentos')}
   <div class="kpi"><div class="l">Média por mês</div><div class="v">${eur(avg,0)}</div><div class="s">${months} ${months>1?'meses':'mês'}</div></div>
   <div class="kpi"><div class="l">${W.top}</div><div class="v vt">${top?esc(top[0]):'–'}</div><div class="s">${top&&tot>0?eur(top[1].t,0)+' · '+Math.round(top[1].t/tot*100)+'%':''}</div></div>
  </div>
  <div class="cols c21">
   <div class="card"><div class="ch"><h2>${by?'Despesas por etiqueta':W.cat}</h2></div>${gs.length?`<div class="bysel">${seg('Ver por',[['','Categoria'],...gs.map(g=>[esc(g.id),esc(g.name)])],by?by.id:'','by')}</div>`:''}${!list.length?`<span class="mut">${W.none}</span>`:by?tagBars(L,by):catBars(list,inc?'inc':'',kind)+'<div class="mut hint">Toca numa categoria para ver as subcategorias e os movimentos.</div>'}</div>
   <div class="card"><div class="ch"><h2>${W.m}</h2></div><div class="mbars">${ms.map(m=>{ const v=byM[m]||0; return `<div class="mb${S.dr.m===m?' on':''}" data-m="${m}" data-tip="${esc(mLabel(m)+': '+eur(v)+(avg?'\n'+(v>=avg?'+':'')+Math.round((v/avg-1)*100)+'% face à média':''))}" role="button" tabindex="0"><i class="${inc?'inc':'exp'}" style="height:${(v/mx*100).toFixed(1)}%"></i><span>${MN[+m.slice(5)-1]}</span></div>`; }).join('')}</div><div class="mut hint">Média: ${eur(avg,0)} por mês.</div></div>
  </div>
  ${drillPanel(D,tx)}
  ${big.length?`<details class="card big"><summary><h2>Maiores despesas</h2>${ico('down')}</summary><div class="tw" style="margin-top:8px"><table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th class="n">Valor</th></tr></thead><tbody>${big.map(t=>`<tr ${opn('mov',t.id,1)}><td>${fdate(t.date)}</td><td title="${esc([t.counterparty,t.memo].filter(Boolean).join(' '))}"><button type="button" class="mopen il">${esc(t.desc.slice(0,52))}</button></td><td>${t.nparts&&partsOf(t).length>1?ico('scissors')+' dividida':esc(label(t.category,t.sub))}</td><td class="n neg">${eur(t.amount)}</td></tr>`).join('')}</tbody></table></div></details>`:''}`;
}
// botão «olho»: esconde os valores para mostrar a app a alguém (fica neste browser)
const hideBtn=()=>`<button type="button" class="b ib" id="hidev" title="${S.hideV?'Mostrar os valores':'Esconder os valores'}" aria-label="${S.hideV?'Mostrar os valores':'Esconder os valores'}" aria-pressed="${!!S.hideV}">${ico(S.hideV?'eyeoff':'eye')}</button>`;
// pagamentos que se repetem todos os meses (mesma descrição em pelo menos 3 dos últimos 4 meses, valor parecido)
function recurring(D){
  const now=today(), ms=[1,2,3,4].map(k=>{ const d=new Date(); d.setDate(1); d.setMonth(d.getMonth()-k+1); return ym(d); }), g={};
  for(const t of D.bank){ if(t.kind!=='expense'||!ms.includes(t.date.slice(0,7))) continue; const k=norm(t.desc).replace(/\d+/g,'').trim().slice(0,24); if(!k) continue; (g[k]||(g[k]=[])).push(t); }
  const out=[];
  for(const L of Object.values(g)){ const mset=new Set(L.map(t=>t.date.slice(0,7))); if(mset.size<3) continue;
    const vals=L.map(t=>-t.amount).sort((a,b)=>a-b), med=vals[Math.floor(vals.length/2)]; if(vals.some(v=>Math.abs(v-med)>Math.max(2,med*.15))) continue;
    if(L.length>mset.size+1) continue; // muitas vezes no mesmo mês: é uma loja, não uma assinatura
    const last=L.map(t=>t.date).sort().at(-1), d=pD(last); d.setMonth(d.getMonth()+1); const next=isoD(d);
    out.push({name:L[0].desc,amt:-med,next,day:+last.slice(8,10),ids:L.map(t=>t.id)}); }
  return out.filter(o=>o.next>=now.slice(0,8)+'01').sort((a,b)=>a.next.localeCompare(b.next)).slice(0,6);
}
// ---------- vista: Resumo › Visão geral («como estou este mês?») ----------
function vResumo(D){
  if(!D.bank.length && !D.dg.length) return emptyState();
  ensureRange(D);
  const tx=D.flow.filter(inRange);
  const inc=sum(tx.filter(t=>t.kind==='income'),t=>t.amount), exp=-sum(tx.filter(t=>t.kind==='expense'),t=>t.amount);
  const passIn=sum(tx.filter(t=>t.kind==='pass'&&t.amount>0),t=>t.amount), passOut=-sum(tx.filter(t=>t.kind==='pass'&&t.amount<0),t=>t.amount);
  const g=S.gran, {keys,ends}=bucketsBetween(S.from,S.to,g); if(S.dr.m&&!keys.includes(S.dr.m)) S.dr.m=null;
  const M={}, segTot={income:{},expense:{}}; for(const k of keys) M[k]={inc:0,exp:0,inv:0,bal:null,seg:{income:{},expense:{}}};
  for(const t of tx){ if(t.kind!=='income'&&t.kind!=='expense') continue; const m=M[bucketOf(t.date,g)]; if(!m) continue;
    for(const p of partsOf(t)){ const sk=p.category+SEP+(p.sub||''), v=t.kind==='expense'?-p.amount:p.amount; m.seg[t.kind][sk]=(m.seg[t.kind][sk]||0)+v; segTot[t.kind][sk]=(segTot[t.kind][sk]||0)+v; } }
  const SG=buildSegs(segTot); S.segCats={income:SG.income.list,expense:SG.expense.list};
  for(const k of keys){ const m=M[k]; for(const [kind,q] of [['income','inc'],['expense','exp']]) m[q]=Object.entries(m.seg[kind]).reduce((x,[sk,v])=>x+(segHidden(kind,sk)?0:v),0); }
  const patVis=D.wallet.filter(w=>!w.a.hidden), patTot=sum(patVis,w=>w.val||0);
  const d0=pD(S.from+'-01'); d0.setDate(0); const patStart=sum(patVis,w=>{ const x=w.at(isoD(d0)); return x.liq+x.inv+x.bens+x.div; }), patVar=patTot-patStart;
  const inv=D.inv, months=monthsBetween(S.from,S.to).length||1;
  for(const t of D.bank) if(D.invIds.has(t.id)){ const m=M[bucketOf(t.date,g)]; if(m) m.inv+=D.invAmt(t); }
  const be=bucketEndBalances(D,keys,ends); for(const k of keys) M[k].bal=be[k];
  // (os investimentos do Resumo contam todas as contas de investimento, mais abaixo)
  // avisos: cada um com o botão que o resolve
  const alerts=[]; const unp=D.bank.filter(t=>noPair(D,t));
  const unc=D.bank.filter(t=>t.category===OUT&&t.sub===NOCAT&&!t.manual).length;
  if(unc) alerts.push([`${unc} movimentos sem categoria`,'Rever','gounc']);
  { const n=abSugs(D).length; if(n) alerts.push([n===1?'1 entrada parece o reembolso de uma despesa':n+' entradas parecem reembolsos de despesas','Ver','goabs']); }
  if(unp.length) alerts.push([`${unp.length} transferências próprias sem par entre contas importadas (provavelmente de/para a corretora ou de extratos em falta)`,'Ver','gounp']);
  { const n=newAlerts(); if(n.length) alerts.push([n.length===1?n[0].title+'. '+n[0].body:n.length+' avisos novos dos teus preços-alvo','Ver','goalerts']); }
  { const b=budWarn(D); if(b) alerts.push([b,'Ver','gobud']); }
  { const g=goalWarn(D); if(g) alerts.push([g,'Ver','gogoal']); }
  { const p=prevWarn(D); if(p) alerts.push([p,'Ver','goprev']); }
  for(const l of bankWarn()) alerts.push([l.status==='expired'?`O acesso ao banco ${l.aspsp} expirou`:`O acesso ao banco ${l.aspsp} acaba ${l.daysLeft<=0?'hoje':l.daysLeft===1?'amanhã':'daqui a '+l.daysLeft+' dias'}`,l.status==='expired'?'Voltar a ligar':'Renovar','gobank']);
  for(const mo of Object.values(D.accs)){ if(mo.src!=='moey'||!mo.months.size) continue; const ms=[...mo.months].sort(), miss=monthsBetween(ms[0],ms.at(-1)).filter(m=>!mo.months.has(m)); if(miss.length) alerts.push(['Meses em falta em '+mo.name+': '+miss.map(mLabel).join(', '),'Importar','goimp2']); }
  const topE=catTotals(tx,'expense'), totE=sum(topE,x=>x[1].t), maxE=topE[0]?topE[0][1].t||1:1, restE=topE.slice(5), restV=sum(restE,x=>x[1].t);
  const fullE=catRing(topE,'expense'), ringE=Anel.split([...topE.slice(0,5).map(([k,o])=>({id:k,name:k,v:o.t,col:fullE.tone(k).fill,act:opn('cat',k,1)})),...(restV>0?[{id:'_o',name:'Outras',v:restV,last:true,col:'var(--grest)',act:opn('go','gastos',1)}]:[])],'Outras',0);
  const hasInv=D.bank.some(t=>t.broker), last=D.bank.filter(t=>S.lastInv||!t.broker).sort((a,b)=>b.date.localeCompare(a.date)||(b.order||0)-(a.order||0)).slice(0,8);
  // com as subscrições ligadas, os próximos pagamentos vêm delas
  const subs=SB.status(S.settings).ok, rec=subs?subList(D).filter(x=>!x.ended).sort((a,b)=>a.next.localeCompare(b.next)).slice(0,6).map(x=>({id:x.id,name:x.name,amt:-x.amount,txt:PER_L[x.period]+', próximo a '+dayMon(x.next)})):recurring(D), iw=invAccs().map(a=>D.wallet.find(w=>w.a.id===a.id)).filter(Boolean), isecs=iw.flatMap(w=>invSecs(D,w)), iopen=isecs.filter(x=>x.open&&x.cls!=='cash');
  // o valor grande é o dos Investimentos na barra lateral, com ou sem o dinheiro (o saldo parado e os ETF de mercado
  // monetário), conforme Definições › Investimentos; por baixo, quanto está em posições e em dinheiro
  const imm=moneyVal(isecs), icash=imm+sum(iw.flatMap(w=>w.H.filter(h=>h.k==='cash')),h=>Math.max(0,h.val||0)), imarg=sum(iw,w=>w.byG.div||0), iall=sum(iw,w=>w.val||0)-imarg, ival=iall-icash, iliq=Invest.cashIsLiquid(S.settings);
  const itot=isecs.every(x=>x.tot!=null)?sum(isecs,x=>x.tot):null, ibought=sum(isecs,x=>x.bought||0), unpriced=iopen.filter(x=>x.val==null).length, WL=Array.isArray(S.settings.watchlist)?S.settings.watchlist:[];
  const kp=(go,l,v,s,c)=>`<div class="kpi${go?' clk':''}" ${go?`data-go="${go}" role="link" tabindex="0"`:''}><div class="l">${l}</div><div class="v ${c||''}">${v}</div><div class="s">${s}</div></div>`;
  return `${alerts.map(([t,b,id])=>`<div class="warn alrt"><span>${ico('alert')}${esc(t)}</span><button type="button" class="b pp ${id}">${b} ${ico('right')}</button></div>`).join('')}
  <div class="fbar">${periodBar(D,true)}${hideBtn()}</div>
  <div class="grid">
   ${kp('inv','Património líquido',eur(patTot,0),`<span class="${cls(patVar)}">${patVar>=0?'+':''}${eur(patVar,0)}</span> no período`,patTot<0?'neg':'')}
   ${kp('rend','Rendimento',eur(inc,0),`${eur(inc/months,0)}/mês${passIn||passOut?`<br><span title="Dinheiro de terceiros que entrou e saiu (fora do rendimento e das despesas)">Terceiros: ${eur(passIn-passOut,0)}</span>`:''}`)}
   ${kp('gastos','Despesas',eur(exp,0),`${eur(exp/months,0)}/mês`)}
   ${kp('','Taxa de poupança',inc>0?pct((inc-exp)/inc):'–',`${eur(inc-exp,0)} poupados`,cls(inc-exp))}
  </div>
  ${prevCard(D)}
  <div class="card"><div class="ch"><h2>Fluxo ${GRANW[g]}</h2><div class="leg">${SER.filter(([k])=>S.ser[k]).map(([k,l,c])=>`<span><i style="background:${c}"></i>${l.replace(' no fim do período','')}</span>`).join('')}</div>${chartOpts(SG)}</div>
   ${flowChart(keys,M,SG)}</div>
  ${S.dr.from==='chart'||S.dr.from==='kpi'?drillPanel(D,tx):''}
  <div class="cols">
   <div class="card"><div class="ch"><h2>Despesas por categoria</h2><button type="button" class="lk" data-go2="gastos">Ver tudo</button></div>
    ${topE.length?ringBox(ringE,{mid:eur(totE,0),sub:'no período',aria:'Despesas por categoria',tip:ringTip},topE.slice(0,5).map(([c,o])=>`<div class="hb" ${opn('cat',c)} data-tip="${esc(c+': '+eur(o.t))}"><div class="hbt"><span>${esc(c)}</span><b>${eur(o.t,0)}</b></div><div class="hbb"><i style="width:${Math.max(0,o.t/maxE*100).toFixed(1)}%;${tint(ringE.tone(c))}"></i></div></div>`).join('')+(restE.length?`<div class="hb" ${opn('go','gastos')}><div class="hbt"><span>Outras (${restE.length})</span><b>${eur(restV,0)}</b></div><div class="hbb"><i style="width:${Math.max(0,Math.min(100,restV/maxE*100)).toFixed(1)}%;background:var(--grest)"></i></div></div>`:'')):'<div class="mut">Sem despesas no período.</div>'}</div>
   <div class="card"><div class="ch"><h2>Últimos movimentos</h2>${hasInv?`<label class="linv" title="Mostrar também os movimentos das contas de investimento"><input type="checkbox" id="linv" ${S.lastInv?'checked':''}>Com investimentos</label>`:''}<button type="button" class="lk" data-go2="mov">Ver todos</button></div>
    ${last.map(t=>movLr(t,t.date.slice(8)+' '+low(MN[+t.date.slice(5,7)-1]),40)).join('')||'<div class="mut">Sem movimentos.</div>'}</div>
  </div>
  <div class="cols">
   <div class="card"><div class="ch"><h2>Investimentos</h2><button type="button" class="lk" data-go2="invs">Abrir</button></div>
    ${isecs.length||Math.abs(iall)>=.5||imarg<=-.5?`<div class="big" ${opn('go','invs')}><b>${eur(iliq?ival:iall,0)}</b>${itot!=null&&isecs.length?`<span class="${cls(itot)}">${itot>=0?'+':''}${eur(itot,0)}${ibought>0?' · '+(itot>=0?'+':'')+pct(itot/ibought):''}</span>`:''}</div>
    <div class="mut">${[iopen.length?`${iliq?'':eur(ival,0)+' em '}${iopen.length} ${iopen.length===1?'posição':'posições'}`:'',Math.abs(icash)>=.5?eur(icash,0)+(iliq?' em dinheiro contam como liquidez':' em dinheiro'):'',imarg<=-.5?eur(-imarg,0)+' de margem nas dívidas':''].filter(Boolean).join(' · ')}${imm>=.5?`<div style="font-size:12px">O dinheiro inclui ${eur(imm,0)} em ETF monetários</div>`:''}</div>
    <div class="mut">${iw.length} ${iw.length===1?'conta':'contas'}${unpriced?` · <span class="neg">${unpriced} sem preço atual</span>`:''}${WL.length?` · ${WL.length} na watchlist`:''}</div>`:'<div class="mut">Ainda sem investimentos.</div>'}</div>
   <div class="card"><div class="ch"><h2>Próximos e recorrentes</h2>${subs?'<button type="button" class="lk" data-go2="subs">Ver subscrições</button>':''}</div>
    ${rec.map(o=>`<div class="lr" ${o.id?opn('sub',o.id):opn('rec',o.name)}><span class="t">${esc(o.name.slice(0,34))}<small>${o.txt||'todos os meses, por volta do dia '+o.day}</small></span><b>${eur(-o.amt)}</b></div>`).join('')||'<div class="mut">'+(subs?'Ainda não há subscrições ativas.':'Ainda não encontrei pagamentos que se repitam todos os meses.')+'</div>'}</div>
  </div>`;
}
// «Opções do gráfico»: séries, barras por, categorias escondidas (recolhidas num menu)
function chartOpts(SG){
  return `<details class="dd copts"><summary class="b">Opções do gráfico ${ico('down')}</summary><div class="menu" role="dialog" aria-label="Opções do gráfico">
   <div class="mlab">Séries</div><div class="row" style="gap:6px;margin:0">${SER.map(([k,l,c])=>`<button class="b pp sertog" data-s="${k}" aria-pressed="${S.ser[k]}" style="${S.ser[k]?'':'opacity:.45;'}"><i style="width:10px;height:10px;border-radius:2px;background:${c}"></i>${l.replace(' no fim do período','')}</button>`).join('')}</div>
   <div class="mlab">Barras por</div>${seg('Barras por',[['sub','Subcategoria'],['cat','Categoria'],['tot','Total']],S.det,'det')}
   ${segPanel(SG)}
   <div class="mut" style="font-size:12px">Passa por cima de uma fatia para ver o valor; toca num período para ver os movimentos. «Investido» são as transferências para a corretora.</div></div></details>`;
}
function emptyState(){
  return emptyBox('Ainda sem movimentos','Importa os extratos do teu banco ou da corretora. Há formatos incluídos (DEGIRO, Crédito Agrícola, Moey, Caixa Geral de Depósitos) e podes criar o teu para qualquer CSV ou Excel.','<button class="b pri" id="goimp">Importar extratos</button>');
}
// filtros do ecrã Movimentos (conta, tipo, categoria, mês, etiqueta, pesquisa): cada um é a lista dos valores escolhidos, vazia para todos.
// Dentro de um filtro basta acertar num valor; os filtros somam-se
function noF(){ return {acc:[],kind:[],cat:[],q:'',m:[],tag:[]}; }
function movFiltered(D){
  const f=S.f, any=(L,fn)=>!L.length||L.some(fn);
  return D.bank.filter(t=>any(f.acc,v=>t.account===v)&&any(f.kind,v=>t.kind===v)&&any(f.cat,v=>partsOf(t).some(p=>p.category===v))&&any(f.m,v=>t.date.startsWith(v))&&any(f.tag,v=>tagHit(t,v))&&(!f.q||([t.desc,t.counterparty,t.memo,t.category,t.sub,...(PT?[]:[t.category,t.sub].map(Nome)),...allTags(t).map(x=>x.t.name),Notas.search(S.settings,t.id)].filter(Boolean).join(' ')).toLowerCase().includes(f.q.toLowerCase())));
}
// tabela limpa para exportar, com uma coluna por grupo de etiquetas: uma linha por movimento (ou por parte, se estiver dividido), da mais antiga para a mais recente
const expHead=()=>['Data','Conta','Descrição','Notas','Categoria','Subcategoria','Tipo','Valor (€)',...TG.groups(S.settings).map(g=>g.name)];
function exportRows(D){
  const out=[];
  for(const t of movFiltered(D).slice().sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0)){
    const ps=partsOf(t), notas=[t.counterparty,t.memo,Notas.of(S.settings,t.id).text].filter(x=>x&&x!==t.desc).join(' · ');
    const nt=[t.offAmt?'Abatida em '+eur(t.offAmt)+' por reembolsos de terceiros':'',t.offA?'Abate de uma despesa':'',notas].filter(Boolean).join(' · ');
    ps.forEach((p,i)=>out.push([t.date,t.account||'',(t.desc||'').replace(/\s+/g,' ').trim(),(ps.length>1?`Parte ${i+1} de ${ps.length}`+(nt?' · ':''):'')+nt,
      p.category||'',p.sub||'',KINDS[(t.nparts&&neutralKind(p.category,p.sub))||t.kind]||t.kind||'',Math.round(p.amount*100)/100,
      ...TG.groups(S.settings).map(g=>ps.length>1&&neutralKind(p.category,p.sub)?'':TG.of(S.settings,t,g,p).ids.map(id=>TG.name(S.settings,id)).join(', '))]));
  }
  return out;
}
const csvCell=v=>{ if(typeof v==='number') return String(v).replace('.',','); v=String(v==null?'':v); return /[;"\n\r]/.test(v)||/^\s|\s$/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; };
const expName=ext=>{ const f=S.f; return 'movimentos-'+(f.m.length===1?f.m[0]:new Date().toISOString().slice(0,10))+(f.acc.length>3?`-${f.acc.length}-contas`:f.acc.map(n=>'-'+n.replace(/[^\w-]+/g,'_')).join(''))+'.'+ext; };
async function exportMov(D,kind){
  const rows=exportRows(D); if(!rows.length) return toast('Não há movimentos para exportar com estes filtros');
  if(kind==='csv') return download(expName('csv'),'\ufeff'+[expHead(),...rows].map(r=>r.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8');
  await loadXlsx();
  const ws=XLSX.utils.aoa_to_sheet([expHead(),...rows.map(r=>{ const [y,m,d]=r[0].split('-').map(Number); return [new Date(Date.UTC(y,m-1,d)),...r.slice(1)]; })],{cellDates:true});
  const n=rows.length+1; for(let i=2;i<=n;i++){ if(ws['A'+i]) ws['A'+i].z='yyyy-mm-dd'; if(ws['H'+i]) ws['H'+i].z='#,##0.00'; }
  ws['!cols']=[{wch:11},{wch:18},{wch:48},{wch:28},{wch:20},{wch:24},{wch:18},{wch:12},...TG.groups(S.settings).map(()=>({wch:18}))]; ws['!autofilter']={ref:'A1:'+XLSX.utils.encode_col(expHead().length-1)+n};
  const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,ws,'Movimentos');
  download(expName('xlsx'),XLSX.write(wb,{bookType:'xlsx',type:'array'}),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
// movimentos a precisar de atenção: sem categoria, ou transferências próprias sem o outro lado
// (não contam as que nunca têm outro lado, dentro da corretora, as anteriores aos extratos das outras contas e as que
// foram classificadas à mão)
const oldPair=(D,t)=>t.kind==='transfer'&&!D.paired.has(t.id)&&!P.brokerInternal(t)&&P.beforeStatements(t,D.firstBy);
const noPair=(D,t)=>t.kind==='transfer'&&!t.manual&&!D.paired.has(t.id)&&!P.brokerInternal(t)&&!oldPair(D,t);
const needsReview=(D,t)=>(t.category===OUT&&t.sub===NOCAT&&!t.manual)||noPair(D,t);
function movRows(D){ const rows=movFiltered(D); return S.sec.mov==='rever'?rows.filter(t=>needsReview(D,t)):rows; }
const DOWL=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const dayLabel=s=>{ const d=pD(s), y=s.slice(0,4); return DOWL[d.getDay()]+', '+(+s.slice(8))+' '+low(MN[+s.slice(5,7)-1])+(y!==today().slice(0,4)?' '+y:''); };
// um filtro em forma de pílula: mostra o valor escolhido e abre um menu com as opções
function fpill(k,label,cur,opts,extra){ const on=cur!=='';
  return `<details class="dd fpill${on?' on':''}"><summary class="b pp">${on?`${label}: <b>${esc((opts.find(o=>o[0]===cur)||[0,cur])[1])}</b>`:label} ${ico('down')}</summary><div class="menu" role="menu">
   ${extra||''}<button type="button" class="fpick" data-f="${k}" data-v="">Todas</button>${opts.map(([v,l])=>`<button type="button" class="fpick${v===cur?' on':''}" data-f="${k}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div></details>`; }
// o mesmo, para escolher vários valores: o menu fica aberto enquanto se escolhe
function fmulti(k,label,cur,opts){ const on=cur.length>0, nm=v=>(opts.find(o=>o[0]===v)||[0,v])[1], all=[...opts,...cur.filter(v=>!opts.some(o=>o[0]===v)).map(v=>[v,v])];
  return `<details class="dd fpill fm${on?' on':''}" data-f="${k}"><summary class="b pp">${on?`${label}: <b>${esc(nm(cur[0]))}${cur.length>1?' +'+(cur.length-1):''}</b>`:label} ${ico('down')}</summary><div class="menu" role="group" aria-label="${label}">
   <button type="button" class="fmall${on?'':' on'}">Todas</button>${all.map(([v,l])=>`<label class="fmo"><input type="checkbox" class="fmc" value="${esc(v)}" ${cur.includes(v)?'checked':''}><span>${esc(l)}</span></label>`).join('')}</div></details>`; }
function vMov(D){
  if(S.sec.mov!=='lista'&&S.sec.mov!=='rever') return vOrg(S.sec.mov);
  const f=S.f, rev=S.sec.mov==='rever', rows=movRows(D), shown=rows.slice(0,S.limit), am=f.acc.length===1&&accFind(f.acc[0]);
  const nRev=D.bank.filter(t=>needsReview(D,t)).length, anyF=f.q||[f.acc,f.kind,f.cat,f.m,f.tag].some(L=>L.length);
  const accs=D.wallet.filter(w=>w.n).sort((x,y)=>x.a.name.localeCompare(y.a.name)).map(w=>[w.a.name,w.a.name]);
  const months=[...new Set(D.bank.map(t=>t.date.slice(0,7)))].sort().reverse().map(m=>[m,mLabel(m)]);
  const bar=`<div class="fbar movf"><label class="srch">${ico('search')}<input type="search" id="fq" placeholder="Pesquisar descrição, notas, categoria ou etiqueta…" value="${esc(f.q)}" aria-label="Pesquisar"></label>
   ${fmulti('acc','Conta',f.acc,accs)}${fmulti('kind','Tipo',f.kind,Object.entries(KINDS))}${fmulti('cat','Categoria',f.cat,catGroups().map(c=>[c.name,c.name]))}${tagFilterOpts().length?fmulti('tag','Etiqueta',f.tag,tagFilterOpts()):''}${fmulti('m','Mês',f.m,months.slice(0,36))}
   ${anyF?'<button type="button" class="lk" id="fclr">Limpar filtros</button>':''}</div>`;
  const days=[]; let cur=null; for(const t of shown){ if(!cur||cur.d!==t.date){ cur={d:t.date,L:[]}; days.push(cur); } cur.L.push(t); }
  const row=t=>{ const a=t.acc&&accById(t.acc), nt=Notas.of(S.settings,t.id), nf=nt.files.length, sp=t.nparts&&partsOf(t).length>1;
    const cat=t.offA?`<span class="pill">Abate</span>`:sp?`<button class="b pp spl" title="Editar divisão">${ico('scissors')} Dividida em ${t.nparts}</button>`:catSelect(t.category+SEP+t.sub,'ic');
    const tags=[t.kind==='transfer'?`<span class="pill">${P.brokerInternal(t)?'Interno da corretora':KINDS.transfer+(noPair(D,t)?' sem par':oldPair(D,t)?' anterior aos extratos':'')}</span>`:'',t.kind==='pass'?`<span class="pill">Terceiros</span>`:'',t.src==='manual'?'<span class="pill">à mão</span>':'',t.offAmt?'<span class="pill">abatida</span>':'',t.offA?'':listTags(t),nt.text?`<span class="pill" data-tip="${esc(nt.text)}">nota</span>`:'',nf?`<span class="pill">${nf===1?'1 anexo':nf+' anexos'}</span>`:''].join('');
    return `<tr data-id="${esc(t.id)}" ${opn('mov',t.id,1)} class="mr${S.sel.has(t.id)?' sel-on':''}"><td class="cb"><input type="checkbox" class="sel" aria-label="Selecionar" ${S.sel.has(t.id)?'checked':''}></td>
     <td class="ds"><button type="button" class="mopen" title="${esc([t.counterparty,t.memo].filter(Boolean).join(' ')||'Ver detalhes')}">${esc(t.desc.slice(0,70))}</button><small>${a?esc(a.name):esc(t.account||'')}${tags}</small></td>
     <td class="ct">${cat}</td><td class="n ${t.amount>0?'pos':''}" ${t.ccy?`title="${esc(eur(t.amount))} na moeda base"`:''}>${t.amount>0?'+':''}${t.ccy?money(t.amountOrig,t.ccy):eur(t.amount)}</td></tr>`; };
  const table=shown.length?`<div class="card tw mtab"><table class="mt"><thead><tr><th class="cb"><input type="checkbox" id="selall" aria-label="Selecionar todos os ${rows.length} filtrados"></th><th>Descrição</th><th>Categoria</th><th class="n">Valor</th></tr></thead><tbody>
   ${days.map(g=>{ const tot=sum(g.L,t=>t.amount); return `<tr class="dayh"><td colspan="2">${dayLabel(g.d)}</td><td class="ct"></td><td class="n">${tot>0?'+':''}${eur(tot)}</td></tr>${g.L.map(row).join('')}`; }).join('')}
   </tbody></table></div>${rows.length>shown.length?`<button class="b" id="more">Mostrar mais (${rows.length-shown.length})</button>`:''}`
   :rev&&!anyF?emptyBox('Está tudo revisto','Não há movimentos sem categoria nem transferências sem par.',''):emptyBox('Nenhum movimento','Nenhum movimento com estes filtros.','');
  return pageHead(rev?'Por rever':am?esc(am.name):f.acc.length?`${f.acc.length} contas`:'Todas as contas',{sub:rev?`${nRev} movimentos sem categoria ou transferências sem par`:am?'Só os movimentos desta conta':'',act:am?`<button class="b pri" id="faman" title="Adicionar um movimento à mão nesta conta">${ico('plus')} Movimento</button>`:'',
    more:[{id:'exp',label:'Exportar CSV',icon:'dl'},{id:'expx',label:'Exportar Excel',icon:'dl'}]})+(rev&&!anyF?abCard(D):'')+bar+
  `<div class="mut msum">${rows.length} movimentos · entradas ${eur(sum(rows.filter(t=>t.amount>0),t=>t.amount))} · saídas ${eur(sum(rows.filter(t=>t.amount<0),t=>t.amount))}</div>${table}
  <div class="bulkbar${S.sel.size?'':' hide'}" id="bulk" role="region" aria-label="Ações para os selecionados"><b id="bcount">${S.sel.size} selecionados</b>${catSelect('','bc',true)}<select class="bk" aria-label="Tipo"><option value="">Manter tipo</option>${Object.entries(KINDS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select><button class="b pri" id="bapply">Aplicar</button>${S.settings.tagGroups.length?'<button class="b" id="btag">Etiquetar</button>':''}${rev?'<button class="b" id="bok" title="Manter a categoria e o tipo e tirar de Por rever">Está certo</button>':''}<button class="b" id="bclear">Cancelar</button></div>`;
}
// painel com o detalhe de um movimento: tudo o que não cabe na linha (tipo, notas, dividir, abater, apagar)
function openMov(D,id){ const t=D.bank.find(x=>x.id===id); if(!t) return; const a=t.acc&&accById(t.acc), can=t.kind==='expense'||t.kind==='income';
  const kv=(l,v)=>v?`<div class="kv"><span>${l}</span><div>${v}</div></div>`:'';
  const pb=openPanel('Movimento',`<div data-id="${esc(t.id)}" class="mdet">
   <div class="mamt ${t.amount>0?'pos':''}">${t.amount>0?'+':''}${t.ccy?money(t.amountOrig,t.ccy):eur(t.amount)}</div><div class="mdesc">${esc(t.desc)}</div>
   ${kv('Data',dayLabel(t.date))}${kv('Conta',a?accHtml(a):esc(t.account||''))}${kv('Contraparte',esc(t.counterparty||''))}${kv('Nota do extrato',esc(t.memo||''))}${t.ccy?kv('Na moeda base',eur(t.amount)):''}${notaFields(t)}${abSugs(D).filter(x=>x.b.id===id).map(x=>`<div class="abbox"><b>Parece um reembolso</b>${abRow(x,true)}</div>`).join('')}
   ${t.offA?kv('Abate',abCells(D,t).replace(/^<td[^>]*>|<\/td>$/g,'')):`<label class="fl">Categoria${t.nparts&&partsOf(t).length>1?`<div><button class="b spl">${ico('scissors')} Dividida em ${t.nparts}: editar</button></div>`:catSelect(t.category+SEP+t.sub,'ic')}</label>
   <label class="fl">Tipo<select class="ik">${Object.entries(KINDS).map(([k,v])=>`<option value="${k}" ${t.kind===k?'selected':''}>${v}</option>`).join('')}</select></label>${t.offAmt?abNote(D,t):''}${tagFields(t)}`}
   <div class="row" style="margin-top:14px">${can&&!t.nparts?`<button class="b spl">${ico('scissors')} Dividir por categorias</button>`:''}${t.amount>0&&!t.offA&&(t.kind==='income'||t.kind==='pass')?`<button class="b abat" title="Este dinheiro é um reembolso de terceiros: desconta-o de uma despesa">Abater numa despesa</button>`:''}${t.src==='manual'?`<button class="b dng mrow">${ico('trash')} Apagar</button>`:''}</div></div>`);
  const q=s=>pb.querySelector(s), save=async()=>{ const ic=q('.ic'), ik=q('.ik'); let c=t.category,s=t.sub; if(ic) [c,s]=splitKey(ic.value); S.settings.overrides[id]={category:c,sub:s,kind:ik?ik.value:t.kind}; await saveSettings(); closePanel(); render(); if(!sugBar([id],[t])) toast('Movimento atualizado'); };
  bindTagFields(pb,t); bindNotas(pb,t); if(q('.ic')) q('.ic').addEventListener('change',save); if(q('.ik')) q('.ik').addEventListener('change',save);
  pb.querySelectorAll('.spl').forEach(b=>b.addEventListener('click',()=>{ closePanel(); openSplit(D,id); }));
  if(q('.abat')) q('.abat').addEventListener('click',()=>{ closePanel(); openAbate(D,id); });
  bindAbSug(pb,true);
  if(q('.abundo')) q('.abundo').addEventListener('click',()=>{ closePanel(); undoAbate(id); });
  if(q('.mrow')) q('.mrow').addEventListener('click',async()=>{ if(!confirm('Apagar este movimento escrito à mão?')) return; closePanel(); await delManual(id); render(); });
}
// ---------- abrir ao clicar ----------
// Uma linha que representa uma coisa (movimento, conta, título, importação…) abre-a. Basta pôr-lhe os atributos de opn(tipo, id): os cliques
// e o teclado tratam-se aqui, uma só vez, também dentro dos painéis. Numa linha de tabela (row) o nome vai num botão .mopen, para o teclado.
const opn=(k,id,row)=>`data-o="${k}" data-oid="${esc(id)}"${row?'':' role="button" tabindex="0"'}`;
const movsOf=f=>{ S.f={...noF(),...f}; S.limit=150; go('mov','lista'); };
const OPEN={
  mov:id=>openMov(derive(),id.replace(/~(transfer|pass)$/,'')),   // as partes neutras de uma divisão abrem o movimento inteiro (splitFlow)
  acc:id=>go('inv','a:'+id),
  tit:k=>go('invs','t:'+k),
  sym:s=>{ const r=superRows(derive()).L.find(r=>r.sym.toUpperCase()===s.toUpperCase()); go('invs',r&&r.x?'t:'+r.x.key:'s:'+s); },
  fundo:id=>{ S.fMode=''; S.fN=0; go('invs','g:'+id); }, go2fund:s=>go('invs',s),
  alvo:s=>openWatch(s),
  ops:k=>openAsset(...k.split('|')),
  sub:id=>openSub(derive(),id),
  sug:id=>{ const x=SB.suggest(S.settings,derive().bank,tagParts,today()).find(x=>x.id===id); if(x) openMovs(x.name,x.ids); },
  rec:k=>{ const x=recurring(derive()).find(x=>x.name===k); if(x) openMovs(x.name,x.ids); },
  cat:c=>{ S.dr={m:null,cat:c,sub:null,kind:'expense',from:'expense',tag:null}; S.open.add('expense'+SEP+c); S.drLim=300; go('gastos'); const el=$('#drill'); if(el) el.scrollIntoView({block:'start'}); },
  movcat:c=>movsOf({cat:[c]}), movtag:id=>movsOf({tag:[id]}),
  imp:id=>openImport(id),
  divs:k=>openDivs(k),
  calday:d=>openCalDay(d),
  rule:i=>openRule(+i),
  goal:id=>openGoal(derive(),id),
  prev:k=>openPrev(k), prevfix:k=>openPrevFix(k),
  go:k=>go(k)};
const openEl=el=>OPEN[el.dataset.o](el.dataset.oid);
document.addEventListener('click',e=>{ const el=e.target.closest('[data-o]'); if(!el) return;
  // os botões e campos dentro da linha fazem o que já faziam, e selecionar texto não abre nada
  const c=e.target.closest('button,a,input,select,textarea,label,summary,.cb'); if(c&&c!==el&&el.contains(c)&&!c.classList.contains('mopen')) return;
  const sl=getSelection(); if(sl&&!sl.isCollapsed&&el.contains(sl.anchorNode)) return;
  openEl(el); });
document.addEventListener('keydown',e=>{ if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-o][role=button]')){ e.preventDefault(); openEl(e.target); } });
// uma linha de movimento fora das tabelas, e um painel com uma lista delas
const movLr=(t,d,n=60)=>`<div class="lr" ${opn('mov',t.id)}><span class="d">${d}</span><span class="t">${esc(t.desc.slice(0,n))}<small>${esc(t.nparts&&partsOf(t).length>1?'Dividida':(t.sub||t.category||''))}</small></span><b class="${t.amount>0?'pos':''}">${t.amount>0?'+':''}${eur(t.amount)}</b></div>`;
function openList(title,head,rows){ const N=200; openPanel(title,`<div class="mdet plist">${head?`<div class="mut" style="margin-bottom:8px">${head}</div>`:''}${rows.slice(0,N).join('')||'<div class="mut">Sem movimentos.</div>'}${rows.length>N?`<div class="mut">e mais ${rows.length-N}</div>`:''}</div>`); }
function openMovs(title,ids){ const s=new Set(ids), L=derive().bank.filter(t=>s.has(t.id)); openList(title,`${L.length} ${L.length===1?'movimento':'movimentos'} · ${eur(sum(L,t=>t.amount))}`,L.map(t=>movLr(t,fdate(t.date)))); }
// o que veio num ficheiro importado: movimentos da conta e transações da DEGIRO
function openImport(id){ const b=S.batches[id]; if(!b) return; const D=derive(), s=new Set((b.rows||[]).map(r=>r.id)), L=D.bank.filter(t=>s.has(t.id)), G=D.dg.filter(t=>s.has(t.id)).sort((x,y)=>y.date.localeCompare(x.date));
  openList(b.filename,`${esc(b.account||b.source)} · ${fdate(b.from)} a ${fdate(b.to)} · ${b.count} linhas${b.importedAt?'<br>Importado a '+fdate(isoD(new Date(b.importedAt))):''}`,
    [...L.map(t=>movLr(t,fdate(t.date))),...G.map(t=>`<div class="lr" ${opn('tit',t.isin)}><span class="d">${fdate(t.date)}</span><span class="t">${esc(t.product)}<small>${t.qty>0?'Compra':'Venda'} · ${numFmt(Math.abs(t.qty),6)}</small></span><b class="${t.totalEur>0?'pos':''}">${eur(toBase(t.totalEur,'EUR'))}</b></div>`)]); }
// pagamentos de dividendos de um mês (AAAA-MM), de um ano (AAAA) ou de um título sem página («n:» e o nome)
const divLr=x=>`<div class="lr" ${opn('mov',x.id)}><span class="d">${fdate(x.date)}</span><span class="t">${esc(x.name.slice(0,50))}<small>${x.gross?'Dividendo':'Imposto retido'}</small></span><b class="${x.gross>0?'pos':''}">${eur(x.gross+x.tax)}</b></div>`;
function openDivs(k){ const n=k.startsWith('n:')?k.slice(2):null, L=Invest.dividends(invMovs(derive()),{accs:S.invAcc?[S.invAcc]:invAccs().map(a=>a.id)}).list.filter(x=>n!=null?!x.isin&&x.name===n:x.date.startsWith(k));
  openList(n!=null?n:'Dividendos · '+(k.length>4?mLabel(k):k),`${eur(sum(L,x=>x.gross+x.tax))} líquidos`,L.map(divLr)); }
// a nota e os anexos, no detalhe do movimento (dados em notas.js; os ficheiros ficam no servidor)
const fsize=n=>n<1048576?numFmt(Math.max(1,Math.round(n/1024)),0)+' KB':numFmt(n/1048576,1)+' MB';
const delFiles=ids=>{ for(const id of ids) api('anexos/'+id,{method:'DELETE'}).catch(e=>console.warn('anexo',e)); };
function notaFields(t){
  return `<label class="fl">A minha nota<textarea class="nt" rows="3" maxlength="${Notas.MAX_TEXT}" placeholder="O que quiseres lembrar sobre este movimento">${esc(Notas.of(S.settings,t.id).text)}</textarea><span class="nst" role="status"></span></label>
   <div class="fl">Anexos<div class="nfl"></div><div class="row" style="margin:4px 0 0"><button type="button" class="b nadd">${ico('plus')} Juntar ficheiros</button><input type="file" class="nin" multiple hidden><span style="font-size:12px">Fotos, PDF ou outros, até ${fsize(S.maxFile)} cada</span></div></div>`; }
function bindNotas(pb,t){
  const id=t.id, q=s=>pb.querySelector(s), ta=q('.nt'), st=q('.nst'), box=q('.nfl'), files=()=>Notas.of(S.settings,id).files; let dirty=false, changed=false, timer=null, open='';
  // o texto entra logo nas definições e grava-se quando se para de escrever. Se falhar (os dados mudaram noutro sítio e a página
  // releu-os), volta a entrar e tenta outra vez, mesmo com o painel já fechado
  const flush=async again=>{ clearTimeout(timer); if(!dirty) return; dirty=false; changed=true; Notas.setText(S.settings,id,ta.value); st.textContent='A guardar…'; const ok=await saveSettings(); if(!ok){ dirty=true; if(again!==true) timer=setTimeout(flush,1500,true); } st.textContent=dirty?'Por guardar':'Guardada'; };
  ta.addEventListener('input',()=>{ dirty=true; Notas.setText(S.settings,id,ta.value); st.textContent='Por guardar'; clearTimeout(timer); timer=setTimeout(flush,900); }); ta.addEventListener('change',flush);
  onPanelClose=()=>{ flush(); if(changed) render(); };
  const src=f=>`api/anexos/${f.id}?nome=${encodeURIComponent(f.name)}`;
  const draw=()=>{ box.innerHTML=files().map(f=>{ const o=open===f.id, img=/^image\//.test(f.type), pdf=f.type==='application/pdf', see=img||pdf;
      return `<button type="button" class="rdoc" data-id="${esc(f.id)}" ${see?`aria-expanded="${o}"`:''}><b>${esc(f.name)}</b><span class="mut">${fsize(f.size)}</span></button>${o||!see?`<div class="rview">${!o?'':img?`<img src="${esc(src(f))}" alt="${esc(f.name)}">`:`<div class="pdfv" data-id="${esc(f.id)}" data-src="${esc(src(f))}" role="document" aria-label="${esc(f.name)}"><div class="mut" style="padding:12px">A abrir o PDF…</div></div>`}<div class="row" style="margin:8px 0" data-id="${esc(f.id)}">${see&&!nativeApp()?`<a class="lk" href="${esc(src(f))}" target="_blank" rel="noopener">Abrir em ecrã inteiro</a>`:''}<button type="button" class="lk ndl">Descarregar</button><button type="button" class="lk ndel">Apagar anexo</button></div></div>`:''}`; }).join('');
    box.querySelectorAll('.pdfv').forEach(drawPdf);
    const on=(s,fn)=>box.querySelectorAll(s).forEach(b=>b.addEventListener('click',()=>{ const f=files().find(x=>x.id===(b.dataset.id||b.parentNode.dataset.id)); if(f) fn(f); }));
    const get=async f=>{ try{ const r=await fetch(src(f),{credentials:'same-origin'}); if(!r.ok) throw new Error((await r.json()).error); download(f.name,await r.arrayBuffer(),f.type); }catch(e){ toast('Erro: '+e.message); } };
    on('.rdoc',f=>{ if(!/^image\/|^application\/pdf$/.test(f.type)) return get(f); open=open===f.id?'':f.id; draw(); }); on('.ndl',get);
    on('.ndel',async f=>{ if(!confirmBox(`Apagar «${f.name}»? O ficheiro sai do servidor.`)) return; Notas.remove(S.settings,id,f.id); changed=true; draw(); if(await saveSettings()) delFiles([f.id]); else draw(); }); };
  const add=async L=>{ const b=q('.nadd'); if(b.disabled||!(L=[...L]).length) return; if(files().length+L.length>Notas.MAX_FILES) return toast(`Cada movimento leva até ${Notas.MAX_FILES} anexos`);
    const big=L.find(f=>f.size>S.maxFile); if(big) return toast(`«${big.name}» é grande demais: o máximo são ${fsize(S.maxFile)}`);
    const h=b.innerHTML, done=[]; b.disabled=true;
    try{ for(const f of L){ b.textContent=L.length>1?`A enviar ${done.length+1} de ${L.length}…`:'A enviar…'; done.push({...await api('anexos',{method:'POST',raw:f}),name:(f.name||'anexo').slice(0,200),at:today()}); } }catch(e){ toast('Não consegui enviar o ficheiro: '+e.message); }
    if(done.length){ changed=true; for(const f of done) Notas.add(S.settings,id,f); if(!await saveSettings()) delFiles(done.map(f=>f.id)); }
    b.disabled=false; b.innerHTML=h; draw(); if(!pb.isConnected) render(); };
  const inp=q('.nin'), z=q('.mdet'); q('.nadd').addEventListener('click',()=>inp.click()); inp.addEventListener('change',()=>{ add(inp.files); inp.value=''; });
  z.addEventListener('dragover',e=>{ if([...e.dataTransfer.types].includes('Files')){ e.preventDefault(); z.classList.add('drop'); } }); z.addEventListener('dragleave',e=>{ if(!z.contains(e.relatedTarget)) z.classList.remove('drop'); });
  z.addEventListener('drop',e=>{ z.classList.remove('drop'); if(e.dataTransfer.files.length){ e.preventDefault(); add(e.dataTransfer.files); } });
  draw();
}
// símbolo do Yahoo: vazio = escolhido pelo ISIN (aparece em cinzento); escrito = fixo
function symCell(p){ const it=S.mkt&&S.mkt.items&&S.mkt.items[p.isin], ov=yOver(p.isin), q=S.settings.quotes[p.isin], c=(it&&it.candidates)||[];
  const tt=it?(it.name?it.name+(it.currency?' · '+it.currency:''):'')+(it.error?(it.name?'\n':'')+it.error:''):'';
  return `<input class="tk" data-isin="${esc(p.isin)}" value="${esc(ov)}" placeholder="${esc(it&&it.auto&&it.symbol?it.symbol:'auto')}" title="${esc(tt||'Símbolo no Yahoo Finance. Vazio: encontrado pelo ISIN.')}" list="yl-${esc(p.isin)}" autocomplete="off" style="width:84px">${c.length?`<datalist id="yl-${esc(p.isin)}">${c.map(x=>`<option value="${esc(x.symbol)}">${esc([x.exchange,x.name].filter(Boolean).join(' · '))}</option>`).join('')}</datalist>`:''}${q&&q.date?`<div class="mut" style="font-size:11px">${esc(q.date)}</div>`:''}${it&&it.error&&!(it.prices&&it.prices.length)?`<div class="neg" style="font-size:11px">sem cotação</div>`:''}`; }
// ---------- Património › conta de investimento ----------
// operações à mão de uma conta, por ativo e por data
function tradesByAsset(accId){ const o={}; for(const t of (S.settings.trades||[])) if(t.acc===accId&&assetById(t.asset)) (o[t.asset]||(o[t.asset]=[])).push(t);
  for(const k in o) o[k].sort((x,y)=>x.date.localeCompare(y.date)); return o; }
// um ativo com operações à mão, até à data d: custo médio, lucro realizado nas vendas, valor (na moeda base).
// Sem o preço de alguma operação, o custo e o lucro ficam por saber (null).
function manualPL(as,trs,d){ const m=Invest.avgCost(trs,d), pr=m.open?priceAt(as,d,trs):null, B=v=>m.known?toBase(v,as.ccy):null;
  return {qty:m.qty,open:m.open,cost:m.open?B(m.cost):0,real:B(m.real),bought:B(m.bought),price:pr,val:m.open?(pr!=null?toBase(m.qty*pr,as.ccy):null):0,ev:m.known?m.ev.map(e=>({date:e.date,pl:toBase(e.pl,as.ccy)})):[]}; }
// todos os títulos de uma conta de investimento (DEGIRO e operações à mão), abertos e fechados, com o lucro
// realizado (FIFO na DEGIRO, custo médio nas operações à mão), o não realizado e o total, na moeda base
function invSecs(D,w){
  const out=[], I=D.inv, E=v=>toBase(v,'EUR');
  if(isDegiroAcc(w.a)&&I.n){ const bought={}; for(const t of D.dg) if(t.qty>0) bought[t.isin]=(bought[t.isin]||0)-t.totalEur;
    for(const p of I.pos){ const open=p.qty>1e-6, cost=open?p.lots.reduce((x,l)=>x+l.cost,0):0, pr=S.settings.prices[p.isin], pe=open&&pr!=null?pxEur(p,pr,I):null;
      out.push({key:p.isin,dg:p,name:p.name,cls:Invest.classOf(p.name),open,qty:open?p.qty:0,cost:E(cost),price:open?pr:null,ccy:p.ccy,val:open?(pe!=null?E(pe*p.qty):null):0,real:E(p.realized),bought:E(bought[p.isin]||0)}); } }
  for(const [aid,trs] of Object.entries(tradesByAsset(w.a.id))){ const as=assetById(aid), m=manualPL(as,trs,today());
    out.push({key:aid,asset:as,name:as.name,cls:Invest.classOf(as.name,as.cls),open:m.open,qty:m.qty,cost:m.cost,price:m.price,ccy:as.ccy,val:m.val,real:m.real,bought:m.bought,ev:m.ev}); }
  for(const x of out){ x.unreal=!x.open?0:x.val!=null&&x.cost!=null?x.val-x.cost:null; x.tot=x.real!=null&&x.unreal!=null?x.real+x.unreal:null; x.pct=x.tot!=null&&x.bought>0?x.tot/x.bought:null; }
  return out;
}
// valor das posições abertas em fundos e ETF de mercado monetário (sem preço, contam pelo custo)
const moneyVal=secs=>sum(secs.filter(x=>x.open&&x.cls==='cash'),x=>x.val??x.cost??0);
const moneyNote=secs=>{ const v=moneyVal(secs); return v>=.5?`, com ${eur(v,0)} em ETF monetários`:''; };
// a conta dia a dia: lucro realizado e não realizado, valor e custo das posições, e o valor de cada título (by)
function invTimeline(D,w){
  const deg=isDegiroAcc(w.a)&&D.dg.length?(D.tl&&D.tl.length?D.tl:Invest.timeline(D.dg,{},today(),{by:true})):[], man=tradesByAsset(w.a.id), td=today();
  const ds=new Set(deg.map(x=>x.d)); for(const trs of Object.values(man)) for(const t of trs) if(t.date<=td) ds.add(t.date);
  const first=[...ds].sort()[0]; if(!first) return [];
  if(Object.keys(man).length) for(const k of monthsBetween(first.slice(0,7),td.slice(0,7))) ds.add(monthEnd(k)); ds.add(td);
  const out=[]; let j=-1;
  for(const d of [...ds].filter(d=>d>=first&&d<=td).sort()){
    while(j+1<deg.length&&deg[j+1].d<=d) j++;
    const g=j>=0?deg[j]:null, E=v=>toBase(v,'EUR')||0, o={d,real:g?E(g.real):0,cost:g?E(g.cost):0,val:g?E(g.val):0,missing:g?g.missing:0,by:{}};
    if(g&&g.by) for(const k in g.by) o.by[k]=E(g.by[k]);
    for(const [aid,trs] of Object.entries(man)){ const m=manualPL(assetById(aid),trs,d); if(!m.open&&!m.real) continue;
      o.real+=m.real||0; o.cost+=m.cost||0; const v=m.val!=null?m.val:(m.cost||0); if(m.open&&m.val==null) o.missing++; o.val+=v; if(m.open) o.by[aid]=v; }
    o.unreal=o.val-o.cost; out.push(o); }
  return out;
}
// o que a carteira tinha em cada data (barras empilhadas por título, no fim de cada semana, mês ou ano)
// período do gráfico (o escolhido nos botões) e o tamanho das barras: semanas até 3 meses, anos acima de 5 anos
function compGran(P){ const td=today(), f=P.length?P[0].d:td; let st=rangeStart(S.range,f); if(st<f) st=f;
  const nm=monthsBetween(st.slice(0,7),td.slice(0,7)).length; return {st,g:nm<=3?'w':nm>60?'y':'m'}; }
const SEC_COL=['azul','laranja','verde','roxo','amarelo','turquesa','rosa','castanho','lima','vermelho'];
function compChart(P,secs){
  if(!P.length) return '<div class="mut">Sem dados suficientes.</div>';
  const td=today(), {st,g}=compGran(P), {keys,ends}=bucketsBetween(st.slice(0,7),td.slice(0,7),g);
  let j=-1; const M=[];
  for(const k of keys){ const e=ends[k]>td?td:ends[k]; if(e<st) continue; while(j+1<P.length&&P[j+1].d<=e) j++; const by=j>=0?P[j].by:{}; M.push({k,e,by,tot:Object.values(by).reduce((s,v)=>s+Math.max(0,v),0)}); }
  if(!M.some(o=>o.tot>0)) return '<div class="mut">Sem posições neste período.</div>';
  const peak={}; for(const o of M) for(const [k,v] of Object.entries(o.by)) peak[k]=Math.max(peak[k]||0,v);
  const order=Object.keys(peak).filter(k=>peak[k]>0).sort((a,b)=>peak[b]-peak[a]), top=order.slice(0,order.length>SEC_COL.length?SEC_COL.length-1:SEC_COL.length);
  const col=k=>top.includes(k)?SEC_COL[top.indexOf(k)]:'cinzento', nameOf=Object.fromEntries(secs.map(x=>[x.key,x.name])), lbl=k=>k==='_o'?'Outros':(nameOf[k]||k);
  const Wd=680,H=220,L=62,B=22,T=10,ih=H-B-T, mx=Math.max(1,...M.map(o=>o.tot)), bw=(Wd-L-6)/M.length, Y=v=>T+ih*(mx-v)/mx;
  let s=`<svg viewBox="0 0 ${Wd} ${H}" width="100%" role="img" aria-label="Composição da carteira ao longo do tempo">`;
  for(let i=0;i<=4;i++){ const v=mx*i/4, y=Y(v); s+=`<line class="gl" x1="${L}" x2="${Wd}" y1="${y}" y2="${y}"/><text x="${L-6}" y="${y+3}" text-anchor="end">${eur(v,0)}</text>`; }
  M.forEach((o,i)=>{ const x=L+i*bw+bw*0.15, w=Math.max(1,bw*0.7), parts={}; let up=0;
    for(const [k,v] of Object.entries(o.by)) if(v>0){ const c=top.includes(k)?k:'_o'; parts[c]=(parts[c]||0)+v; }
    for(const k of [...top,'_o']){ const v=parts[k]; if(!v) continue; const y1=Y(up+v), y2=Y(up); up+=v; s+=`<rect class="c-${k==='_o'?'cinzento':col(k)}" x="${x}" y="${y1}" width="${w}" height="${Math.max(0.5,y2-y1)}" style="fill:var(--ac)" pointer-events="none"/>`; }
    const L2=Object.entries(parts).sort((a,b)=>b[1]-a[1]);
    s+=`<rect x="${L+i*bw}" y="${T}" width="${bw}" height="${ih}" fill="transparent" data-tip="${esc(bLabel(o.k,true)+'\nCarteira: '+eur(o.tot,0)+L2.map(([k,v])=>'\n'+lbl(k).slice(0,34)+': '+eur(v,0)+' ('+pct(v/o.tot)+')').join(''))}"/>`;
    if(i%Math.ceil(M.length/10)===0) s+=`<text x="${x+w/2}" y="${H-6}" text-anchor="middle">${bLabel(o.k)}</text>`; });
  const leg=[...top.map(k=>[col(k),lbl(k)]),...(order.length>top.length?[['cinzento','Outros']]:[])];
  return s+'</svg>'+`<div class="row" style="gap:12px;margin:6px 0 0">${leg.map(([c,l])=>`<span class="mut c-${c}" style="display:inline-flex;align-items:center;gap:6px;font-size:12px"><i style="width:10px;height:10px;border-radius:2px;background:var(--ac)"></i>${esc(l.slice(0,30))}</span>`).join('')}</div>`;
}
const PSORT=[['val','Valor'],['cost','Custo'],['real','L/P realizado'],['unreal','L/P não realizado'],['tot','L/P total'],['pct','Rentabilidade'],['name','Nome']];
function invView(D,w){
  const a=w.a, deg=isDegiroAcc(a)&&D.inv.n, I=D.inv, secs=invSecs(D,w), P=invTimeline(D,w);
  if(!secs.length) return `${accCard(w,true)}<div class="card mut">Ainda não há operações nesta conta. Regista compras e vendas em <b>+ Operação</b>${isDegiroAcc(a)?' ou importa o CSV de transações da DEGIRO':''}.</div>`;
  const open=secs.filter(x=>x.open), cash=w.H.find(h=>h.k==='cash');
  const S0=f=>{ let t=0; for(const x of secs){ const v=f(x); if(v==null) return null; t+=v; } return t; };
  const val=S0(x=>x.val), cost=S0(x=>x.cost), real=S0(x=>x.real), unreal=S0(x=>x.unreal), tot=real!=null&&unreal!=null?real+unreal:null, bought=sum(secs,x=>x.bought||0);
  const totFee=deg?sum(Object.values(I.feeYear),x=>x):0, mode=S.invMode==='pl'?'pl':'val';
  const ev=[...(deg?I.realized.map(r=>({date:r.date,pl:toBase(r.pl,'EUR')})):[]),...secs.flatMap(x=>x.ev||[])];
  const k=(l,v,s,c)=>`<div class="kpi"><div class="l">${l}</div><div class="v ${c&&v!=null?cls(v):''}">${v==null?'–':eur(v,0)}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
  // lista dos títulos
  const sh=S.pshow||(S.pshow={open:true,closed:false}), so=S.psort||(S.psort={k:'val',d:-1});
  const rows=secs.filter(x=>x.open?sh.open:sh.closed), vk={name:x=>x.name.toLowerCase()}[so.k]||(x=>x[so.k]);
  rows.sort((x,y)=>{ const p=vk(x), q=vk(y); if(p==null&&q==null) return 0; if(p==null) return 1; if(q==null) return -1; return (p<q?-1:p>q?1:0)*so.d; });
  const totV=sum(open,x=>x.val||0), n=v=>v==null?'–':eur(v), pc=v=>v==null?'':` <span class="mut" style="font-size:11px">${pct(v)}</span>`;
  const th=(k,l,num)=>`<th class="psrt srt${num?' n':''}" data-k="${k}" aria-sort="${so.k===k?(so.d>0?'ascending':'descending'):'none'}">${so.k===k?`<b>${l} ${ico(so.d>0?'up':'down')}</b>`:l}</th>`;
  const row=x=>{ const p=x.dg;
    const sym=p?(x.open?symCell(p):''):(x.asset&&x.asset.sym?esc(x.asset.sym):'');
    const price=!x.open?'':p?`<input type="number" step="0.01" data-isin="${esc(p.isin)}" class="pr" value="${x.price??''}" placeholder="${esc(p.ccy)}" style="width:90px;min-width:0">`:x.price!=null?money(x.price,x.ccy):'<span class="mut">sem preço</span>';
    return `<tr ${opn('tit',x.key,1)} ${x.asset?`data-asset="${esc(x.asset.id)}"`:''} class="${x.open?'':'mut'}"><td title="${esc(p?p.isin:'')}"><span class="pill">${esc((CLASSES[x.cls]||CLASSES.security).l.split(' (')[0])}</span> <button type="button" class="mopen il">${esc(x.name.slice(0,38))}</button>${x.open?'':' <span class="pill">fechada</span>'}${p&&p.uncovered>0?' <span class="pill" title="Vendas sem compra no CSV">'+ico('alert','warnc')+' histórico incompleto</span>':''}</td>
     <td>${sym}</td><td class="n">${x.open?numFmt(x.qty,6):''}</td><td class="n">${x.open?n(x.cost):''}</td><td class="n">${price}</td><td class="n"><b>${x.open?n(x.val):''}</b></td><td class="n">${x.open&&totV>0&&x.val!=null?pct(x.val/totV):''}</td>
     <td class="n ${x.real?cls(x.real):''}">${n(x.real)}</td><td class="n ${x.unreal?cls(x.unreal):''}">${x.open?n(x.unreal)+(x.unreal!=null&&x.cost>0?pc(x.unreal/x.cost):''):''}</td><td class="n ${x.tot?cls(x.tot):''}"><b>${n(x.tot)}</b>${pc(x.pct)}</td>
     <td style="text-align:right">${x.asset?'<button class="b hedit" title="Editar o ativo ou ver o histórico">Editar</button>':''}</td></tr>`; };
  const RT=f=>{ let t=0; for(const x of rows){ const v=f(x); if(v==null) return null; t+=v; } return t; }, rT=RT(x=>x.tot), rB=sum(rows,x=>x.bought||0);
  const list=`<div class="card" data-acc="${esc(a.id)}"><div class="row" style="justify-content:space-between;margin-bottom:6px"><h2 style="margin:0">Títulos</h2>
     <div class="row" style="margin:0;gap:14px"><label class="row" style="margin:0;gap:6px"><input type="checkbox" class="pshow" data-k="open" ${sh.open?'checked':''}> Posições ativas (${open.length})</label><label class="row" style="margin:0;gap:6px"><input type="checkbox" class="pshow" data-k="closed" ${sh.closed?'checked':''}> Posições fechadas (${secs.length-open.length})</label>
     <label class="row" style="margin:0;gap:6px"><span class="mut">Ordenar por</span><select id="psort">${PSORT.map(([k,l])=>`<option value="${k}" ${so.k===k?'selected':''}>${l}</option>`).join('')}</select></label><button class="b pp" id="psdir" title="Inverter a ordem" aria-label="Inverter a ordem">${ico(so.d>0?'up':'down')}</button></div></div>
   ${deg?`<div class="row"><button class="b pri" id="qref" ${S.mktBusy?'disabled':''}>${ico('redo')} Atualizar cotações</button><span class="mut">${esc(S.qmsg||'Cotações diárias do Yahoo Finance, sem chave. O símbolo de cada posição é encontrado pelo ISIN; se estiver errado, escreve o certo na coluna Símbolo (como aparece no site do Yahoo, ex.: VWCE.DE).')}</span></div><div class="row"><span class="mut">EUR/USD para converter preços em USD</span><input type="number" step="0.0001" id="fx" value="${I.eurusd?+I.eurusd.toFixed(4):''}" style="width:90px"></div>`:''}
   ${rows.length?`<div class="tw"><table><thead><tr>${th('name','Título')}<th>Símbolo</th><th class="n">Qtd</th>${th('cost','Custo',1)}<th class="n">Preço</th>${th('val','Valor',1)}<th class="n">Peso</th>${th('real','L/P realizado',1)}${th('unreal','L/P não realizado',1)}${th('tot','L/P total',1)}<th></th></tr></thead><tbody>${rows.map(row).join('')}
    <tr><td><b>Total (${rows.length})</b></td><td></td><td></td><td class="n">${n(RT(x=>x.open?x.cost:0))}</td><td></td><td class="n"><b>${n(RT(x=>x.open?x.val:0))}</b></td><td></td><td class="n">${n(RT(x=>x.real))}</td><td class="n">${n(RT(x=>x.unreal))}</td><td class="n"><b>${n(rT)}</b>${rT!=null&&rB>0?pc(rT/rB):''}</td><td></td></tr></tbody></table></div>`:'<div class="mut">Nenhum título com estes filtros.</div>'}
   <div class="mut" style="margin-top:6px">L/P realizado: lucro ou prejuízo das vendas (${deg?'FIFO na DEGIRO, líquido de comissões':'custo médio, líquido de comissões'}). Não realizado: valor atual menos o custo das unidades que tens. A percentagem do total é sobre tudo o que compraste desse título.${deg?' Os preços vêm do Yahoo Finance (uma API não oficial, que às vezes falha); se o Yahoo não tiver uma posição, escreve o preço à mão, na moeda de cotação.':''}</div></div>`;
  // realizado por ano (DEGIRO)
  let years='';
  if(deg){ const ys=Object.keys({...I.feeYear}).sort(), ry={}; for(const r of I.realized){ const o=ry[r.year]||(ry[r.year]={pl:0,cost:0,pr:0}); o.pl+=r.pl; o.cost+=r.cost; o.pr+=r.proceeds; }
    const totRz=sum(I.realized,r=>r.pl), totCost=sum(I.realized,r=>r.cost), mg=(x,c)=>c>0?pct(x/c):'–';
    years=`<div class="card"><h2>Realizado por ano (DEGIRO)</h2><div class="tw"><table><thead><tr><th>Ano</th><th class="n">Vendido</th><th class="n">Custo</th><th class="n">Lucro</th><th class="n">Margem</th><th class="n">Comissões</th></tr></thead><tbody>${ys.map(y=>{ const o=ry[y]||{pl:0,cost:0,pr:0}; return `<tr><td>${y}</td><td class="n">${eur(o.pr,0)}</td><td class="n">${eur(o.cost,0)}</td><td class="n ${cls(o.pl)}">${eur(o.pl)}</td><td class="n ${cls(o.pl)}">${mg(o.pl,o.cost)}</td><td class="n">${eur(I.feeYear[y])}</td></tr>`; }).join('')}
     <tr><td><b>Total</b></td><td class="n">${eur(sum(I.realized,r=>r.proceeds),0)}</td><td class="n">${eur(totCost,0)}</td><td class="n ${cls(totRz)}"><b>${eur(totRz)}</b></td><td class="n ${cls(totRz)}"><b>${mg(totRz,totCost)}</b></td><td class="n">${eur(totFee)}</td></tr></tbody></table></div><div class="mut" style="margin-top:6px">Margem = lucro ÷ custo das posições vendidas (no ano).</div></div>`; }
  const rg=`<div class="row" style="gap:4px;margin:0">${RANGES.map(([k,l])=>`<button class="b pp rg ${S.range===k?'on':''}" data-r="${k}">${l}</button>`).join('')}</div>`;
  const noMkt=deg&&!(D.tl&&D.tl.length)?(S.mktBusy?' A obter as cotações diárias…':' Sem as cotações diárias do Yahoo, as posições da DEGIRO contam pelo custo (não realizado 0) no passado.'):'';
  return `${accCard(w,true)}
  <div class="grid">${k('Valor das posições',val,open.length+(open.length===1?' posição ativa':' posições ativas')+moneyNote(open))}${k('Custo das posições',cost)}${k('L/P não realizado',unreal,unreal!=null&&cost>0?pct(unreal/cost):'',1)}${k('L/P realizado',real,deg?'líquido de comissões':'',1)}${k('L/P total',tot,tot!=null&&bought>0?pct(tot/bought)+' do que compraste':'',1)}${cash?cash.val<0?k('Margem',cash.val,'Dinheiro emprestado pela corretora',1):k('Dinheiro na conta',cash.val):''}${deg?k('Comissões + autofx',totFee):''}</div>
  <div class="card"><div class="row" style="justify-content:space-between"><div class="row" style="margin:0;gap:4px"><button class="b pp imode ${mode==='val'?'on':''}" data-m="val">Valor total</button><button class="b pp imode ${mode==='pl'?'on':''}" data-m="pl">Lucro/prejuízo</button></div>${rg}</div>
   ${invChart(P,ev,bought,mode)}<div class="mut">${mode==='pl'?`Realizado: lucro/prejuízo das vendas, acumulado. Não realizado: valor das posições em cada dia menos o que custaram. Total: a soma dos dois${S.range==='ALL'?'':', contada desde o início do período'}. Barras: resultado de cada dia de vendas. Percentagens sobre o total comprado.`:'Valor das posições em cada dia (quantidade × cotação desse dia) e o que custaram as unidades que tinhas. O dinheiro parado na conta não entra.'}${noMkt}</div></div>
  <div class="card"><h2>Composição da carteira</h2>${compChart(P,secs)}<div class="mut">O que a carteira tinha no fim de cada ${{w:'semana',m:'mês',y:'ano'}[compGran(P).g]}, título a título. Passa por cima de uma barra para ver os valores.</div></div>
  ${list}
  ${years}`;
}
// ---------- vista: Património ----------
// Visão geral (o património todo, a evolução e todas as contas, por tipo) e uma sub-aba por conta de
// investimento e por bem (as outras contas abrem-se pelo botão Detalhe).
function vPat(D){
  const sec=S.sec.inv||'geral', id=sec.startsWith('a:')?sec.slice(2):null, a=id&&accById(id);
  if(id&&!a) S.sec.inv='geral';
  return a?vPatAcc(D,a):vPatGeral(D);
}
// ---------- Investimentos: três abas ----------
// Carteira (Resumo, Desempenho, Dividendos, Calendário e Operações de todas as contas de investimento, com filtro de conta),
// Ativos (o que se tem, o que se segue e o que já se vendeu, e a página de cada um) e Ferramentas (Super Gráfico, Super Tabela, a calculadora FIRE e o IRS)
function aggTimeline(D,ws){ const Ps=ws.map(w=>invTimeline(D,w)).filter(P=>P.length); if(Ps.length<2) return Ps[0]||[];
  const ds=[...new Set(Ps.flatMap(P=>P.map(x=>x.d)))].sort(), ix=Ps.map(()=>-1);
  return ds.map(d=>{ const o={d,real:0,cost:0,val:0,missing:0,by:{}}; Ps.forEach((P,i)=>{ while(ix[i]+1<P.length&&P[ix[i]+1].d<=d) ix[i]++; const g=ix[i]>=0?P[ix[i]]:null; if(!g) return; o.real+=g.real; o.cost+=g.cost; o.val+=g.val; o.missing+=g.missing||0; Object.assign(o.by,g.by); }); o.unreal=o.val-o.cost; return o; }); }
// operações de compra e venda das contas escolhidas (DEGIRO em euros, à mão na moeda do ativo)
function invOps(D,ws,key){ const out=[];
  for(const w of ws){ if(isDegiroAcc(w.a)) for(const t of D.dg) if(!key||t.isin===key) out.push({date:t.date,name:t.product,key:t.isin,acc:w.a,qty:t.qty,price:t.price,ccy:t.priceCcy,total:t.totalEur,tccy:'EUR',fee:-((t.fee||0)+(t.autofx||0))});
    for(const t of (S.settings.trades||[])) if(t.acc===w.a.id&&(!key||t.asset===key)){ const as=assetById(t.asset); if(!as) continue; out.push({date:t.date,name:as.name,key:as.id,asset:as.id,acc:w.a,qty:t.qty,price:t.price,ccy:as.ccy,total:t.price!=null?-(t.qty*t.price)-(+t.fee||0):null,tccy:as.ccy,fee:+t.fee||0,note:t.note}); } }
  return out.sort((a,b)=>b.date.localeCompare(a.date)); }
// self: na página do próprio título, onde só as operações escritas à mão abrem (para as corrigir)
function opsTable(L,self){ const act=o=>!self?opn('tit',o.key,1):o.asset?opn('ops',o.acc.id+'|'+o.asset,1):'', nm=o=>esc(o.name.slice(0,40)); return L.length?`<div class="tw"><table><thead><tr><th>Data</th><th>Título</th><th>Conta</th><th>Operação</th><th class="n">Quantidade</th><th class="n">Preço</th><th class="n">Total</th></tr></thead><tbody>
  ${L.map(o=>`<tr ${act(o)}><td>${fdate(o.date)}</td><td>${act(o)?`<button type="button" class="mopen">${nm(o)}</button>`:nm(o)}</td><td>${esc(o.acc.name)}</td><td><span class="pill">${o.qty>0?'Compra':'Venda'}</span>${o.note?` <span class="mut">${esc(o.note)}</span>`:''}</td><td class="n">${numFmt(Math.abs(o.qty),6)}</td><td class="n">${o.price!=null?money(o.price,o.ccy):'–'}</td><td class="n ${o.total!=null?cls(o.total):''}">${o.total!=null?money(o.total,o.tccy):'–'}</td></tr>`).join('')}</tbody></table></div>`:'<div class="mut">Sem operações.</div>'; }
function vInvs(D){
  const sec=S.sec.invs||'geral'; if(sec==='fire') return ferrNav('fire')+vFire(D); if(sec==='irs') return ferrNav('irs')+vIrs(D); if(sec==='super') return ferrNav('super')+vSuper(D); if(sec==='graf') return ferrNav('graf')+vGraf(D); if(sec==='fund') return ferrNav('fund')+vFundos(D); if(sec.startsWith('g:')) return vFundo(D,+sec.slice(2)); if(sec.startsWith('s:')) return vSeguido(sec.slice(2));
  const accs=invAccs(), ws=accs.map(a=>D.wallet.find(w=>w.a.id===a.id)).filter(Boolean);
  if(sec==='ativos') return vAtivos(D,ws);
  if(!ws.length) return emptyBox('Ainda sem contas de investimento','Importa as transações da DEGIRO ou cria uma conta de investimento no Património para registares operações à mão.','#goimp Importar');
  const one=S.invAcc?ws.find(w=>w.a.id===S.invAcc):null; if(S.invAcc&&!one) S.invAcc='';
  const sel=one?[one]:ws, manual=one&&!isDegiroAcc(one.a);
  const bar=`<div class="fbar"><nav class="seg snav" aria-label="Secções da carteira">${CART.map(([k,l])=>`<button type="button" class="subsec${sec===k?' on':''}" data-t="invs" data-s="${k}" ${sec===k?'aria-current="page"':''}>${l}</button>`).join('')}</nav>${ws.length>1?fpill('invacc','Conta',S.invAcc,ws.map(w=>[w.a.id,w.a.name])):`<span class="mut">${esc(ws[0].a.name)}</span>`}${manual?`<span data-acc="${esc(one.a.id)}" style="margin-left:auto"><button class="b pri acctrade">${ico('plus')} Operação</button></span>`:''}</div>`;
  const secs=sel.flatMap(w=>invSecs(D,w).map(x=>({...x,w})));
  if(sec.startsWith('t:')) return vTitulo(D,ws,secs,sec.slice(2));
  if(sec==='perf') return bar+vPerf(D,sel);
  if(sec==='div') return bar+vDivs(D,sel);
  if(sec==='cal') return bar+vCal(D,sel);
  if(sec==='ops') return bar+`<div class="card">${opsTable(invOps(D,sel))}</div>`;
  const open=secs.filter(x=>x.open), totV=sum(open,x=>x.val||0);
  // Resumo: uma conta escolhida mostra a página completa da conta
  if(one) return bar+invView(D,one)+alocCard(D,sel);
  const S0=f=>{ let t=0; for(const x of secs){ const v=f(x); if(v==null) return null; t+=v; } return t; };
  const val=S0(x=>x.val), cost=S0(x=>x.open?x.cost:0), real=S0(x=>x.real), unreal=S0(x=>x.unreal), tot=real!=null&&unreal!=null?real+unreal:null, bought=sum(secs,x=>x.bought||0);
  const P=aggTimeline(D,sel), I=D.inv, mode=S.invMode==='pl'?'pl':'val';
  const ev=[...(I.n?I.realized.map(r=>({date:r.date,pl:toBase(r.pl,'EUR')})):[]),...secs.flatMap(x=>x.ev||[])];
  const k=(l,v,s,c)=>`<div class="kpi"><div class="l">${l}</div><div class="v ${c&&v!=null?cls(v):''}">${v==null?'–':eur(v,0)}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
  const unp=open.filter(x=>x.val==null).length;
  const rg=`<div class="row" style="gap:4px;margin:0">${RANGES.map(([k,l])=>`<button class="b pp rg ${S.range===k?'on':''}" data-r="${k}">${l}</button>`).join('')}</div>`;
  return bar+`<div class="grid">${k('Valor da carteira',val,open.length+(open.length===1?' posição':' posições')+moneyNote(open)+(unp?` · <span class="neg">${unp} sem preço</span>`:''))}${k('Custo',cost)}${k('L/P não realizado',unreal,unreal!=null&&cost>0?pct(unreal/cost):'',1)}${k('L/P realizado',real,'',1)}${k('L/P total',tot,tot!=null&&bought>0?pct(tot/bought)+' do que compraste':'',1)}</div>
  <div class="card"><div class="row" style="justify-content:space-between">${seg('Gráfico',[['val','Valor'],['pl','Lucro/prejuízo']],mode,'imode2')}${rg}</div>${invChart(P,ev,bought,mode)}</div>
  ${alocCard(D,sel)}`;
}
// movimentos no formato do cálculo partilhado (dividendos)
const invMovs=D=>D.bank.map(t=>({id:t.id,date:t.date,amount:t.amount,category:t.category,sub:t.sub,desc:t.desc,isin:t.isin,product:t.product,acc:t.acc,parts:t.nparts?partsOf(t):null}));
const sp=v=>v==null||!isFinite(v)?'–':(v>0?'+':'')+pct(v);
// gráfico de linhas de rentabilidades (%), com várias séries [{l, c, P:[{d, r}]}]
function retChart(S2){
  const all=S2.flatMap(s=>s.P); if(all.length<2) return '<div class="mut">Sem dados suficientes.</div>';
  const W=680,H=220,L=48,R=8,T=12,B=22, ih=H-T-B, ds=all.map(p=>p.d).sort(), t0=Date.parse(ds[0]), t1=Math.max(Date.parse(ds.at(-1)),t0+864e5);
  const mx=Math.max(0,...all.map(p=>p.r)), mn=Math.min(0,...all.map(p=>p.r)), rg=(mx-mn)||1, X=d=>L+(W-L-R)*(Date.parse(d)-t0)/(t1-t0), Y=v=>T+ih*(mx-v)/rg;
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Rentabilidade">`;
  for(let i=0;i<=4;i++){ const v=mn+rg*i/4; s+=`<line class="gl" x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L-6}" y="${Y(v)+3}" text-anchor="end">${pct(v)}</text>`; }
  s+=`<line x1="${L}" x2="${W-R}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--t2)" stroke-width="1"/>`;
  for(const x of S2){ if(x.P.length<2) continue; s+=`<path d="${x.P.map((p,i)=>(i?'L':'M')+X(p.d).toFixed(1)+','+Y(p.r).toFixed(1)).join('')}" fill="none" stroke="${x.c}" stroke-width="2" ${x.dash?'stroke-dasharray="5 4"':''}/>`;
    const e=x.P.at(-1); s+=`<circle cx="${X(e.d).toFixed(1)}" cy="${Y(e.r).toFixed(1)}" r="3" fill="${x.c}"><title>${esc(x.l+': '+sp(e.r))}</title></circle>`; }
  s+=`<text x="${L}" y="${H-6}">${fdate(ds[0])}</text><text x="${W-R}" y="${H-6}" text-anchor="end">${fdate(ds.at(-1))}</text></svg>`;
  return s+`<div class="cleg">${S2.map(x=>`<span><i style="background:${x.c}"></i>${esc(x.l)} <b>${x.P.length?sp(x.P.at(-1).r):'–'}</b></span>`).join('')}</div>`;
}
async function loadBench(sym){ if(!sym||S.benchBusy) return; S.benchBusy=true; try{ const r=await api('market/watch',{method:'POST',body:{items:[{symbol:sym}]}}); S.bench={sym,it:r.items&&r.items[sym]}; }catch(e){ S.bench={sym,err:e.message}; } S.benchBusy=false; if(S.tab==='invs'&&S.sec.invs==='perf') render(); }
// Carteira › Desempenho: de onde vem o lucro, a TIR, a TWR e a comparação com um índice
function vPerf(D,ws){
  const ids=ws.map(w=>w.a.id), R0=Invest.performance(S.settings,D.dg,invMovs(D),{accs:ids});
  const k=(l,v,s,c)=>`<div class="kpi"><div class="l">${l}</div><div class="v ${c!=null?cls(c):''}">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
  // TWR: linha do tempo das contas e o dinheiro posto em cada dia
  const P=aggTimeline(D,ws), cf={}; const add=(d,v)=>{ cf[d]=(cf[d]||0)+v; };
  if(ws.some(w=>isDegiroAcc(w.a))) for(const t of D.dg) add(t.date,-toBase(t.totalEur,'EUR'));
  for(const t of (S.settings.trades||[])) if(ids.includes(t.acc)&&t.price!=null){ const as=assetById(t.asset); if(as) add(t.date,toBase(t.qty*t.price+(+t.fee||0),as.ccy)||0); }
  const first=P.length?P[0].d:today(); let st=rangeStart(S.range,first); if(st<first) st=first;
  const tw=Invest.twr(P,cf,st), bsym=S.settings.bench||'IWDA.AS';
  if(!S.bench||S.bench.sym!==bsym) setTimeout(()=>loadBench(bsym),0);
  const bp=S.bench&&S.bench.sym===bsym&&S.bench.it&&S.bench.it.prices||[], bP=bp.filter(p=>p[0]>=st), b0=bP.length?bP[0][1]:null;
  const series=[{l:'A tua carteira (TWR)',c:'var(--cv)',P:tw.series}]; if(b0) series.push({l:bsym,c:'var(--t2)',dash:1,P:bP.map(p=>({d:p[0],r:p[1]/b0-1}))});
  const rg=`<div class="row" style="gap:4px;margin:0">${RANGES.map(([k,l])=>`<button class="b pp rg ${S.range===k?'on':''}" data-r="${k}">${l}</button>`).join('')}</div>`;
  const rows=[['Mais-valias realizadas',R0.real,'Vendas, já com as comissões'],['Mais-valias por realizar',R0.unreal,'Valor de hoje menos o custo do que tens'],['Dividendos líquidos',R0.dividends,`${eur(R0.divGross)} brutos, ${eur(R0.divTax)} de impostos retidos`],...(Math.abs(R0.interest)>=.005?[['Juros da margem',R0.interest,'O que a corretora cobrou pelo dinheiro emprestado']]:[])];
  const mxr=Math.max(1,...rows.map(x=>Math.abs(x[1]||0)));
  return `<div class="grid">${k('Lucro/prejuízo total',eur(R0.total,0),R0.bought>0?sp(R0.total/R0.bought)+' do que compraste':'',R0.total)}${k('TIR anual',sp(R0.xirr),'Rentabilidade por ano, a contar com quando puseste o dinheiro',R0.xirr)}${k('TWR no período',sp(tw.total),'Sem o efeito das entradas e saídas',tw.total)}${k('Comissões',eur(R0.fees,0),'Já descontadas nas mais-valias')}</div>
  <div class="card"><div class="ch"><h2>De onde vem o resultado</h2></div>${rows.map(([l,v,s])=>`<div class="hb"><div class="hbt"><span>${l}<small class="mut" style="display:block;font-size:12px">${s}</small></span><b class="${cls(v)}">${eur(v)}</b></div><div class="hbb"><i style="width:${(Math.abs(v||0)/mxr*100).toFixed(1)}%;background:${v<0?'var(--bad)':'var(--good)'}"></i></div></div>`).join('')}
   <div class="hbt" style="border-top:1px solid var(--line);padding-top:8px"><b>Total</b><b class="${cls(R0.total)}">${eur(R0.total)}</b></div>${R0.unpriced?`<div class="mut" style="font-size:12px">${R0.unpriced} posições sem preço contam pelo custo.</div>`:''}</div>
  <div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Rentabilidade e índice de referência</h2>${rg}</div>${retChart(series)}
   <div class="row" style="margin-top:10px"><label class="mut" for="bench">Índice de referência (símbolo do Yahoo)</label><input id="bench" value="${esc(bsym)}" style="width:120px" maxlength="25"><span class="mut">${S.benchBusy?'A obter…':S.bench&&S.bench.sym===bsym&&!bP.length?'Sem cotações para este símbolo'+(S.bench.it&&S.bench.it.error?' ('+esc(S.bench.it.error)+')':S.bench.err?' ('+esc(S.bench.err)+')':'')+'.':'Ex.: IWDA.AS (MSCI World), VWCE.DE (FTSE All-World), ^GSPC (S&P 500).'}</span></div>
   <div class="mut" style="margin-top:6px;font-size:12px">TWR: a rentabilidade dia a dia das posições, sem contar com o dinheiro que entrou ou saiu (é a que se compara com um índice). Sem as cotações diárias do Yahoo, as posições da DEGIRO contam pelo custo nos dias passados. TIR: a taxa anual que iguala o que puseste ao que recebeste mais o valor de hoje, incluindo dividendos.</div></div>`;
}
// Carteira › Resumo: como está dividida, por ativo, tipo, moeda ou conta
function alocCard(D,ws){
  const ids=ws.map(w=>w.a.id), pos=Invest.portfolio(S.settings,D.dg).positions.filter(x=>ids.includes(x.acc)), cash=sum(ws.flatMap(w=>w.H.filter(h=>h.k==='cash')),h=>Math.max(0,h.val||0)), A=Invest.allocation(pos,cash); if(!A.total) return '';
  const mm=moneyVal(pos), CL={security:'Ações',etf:'ETF e fundos',cash:'Dinheiro',crypto:'Cripto',metal:'Metais preciosos'}, OPT=[['a','Ativo'],['t','Tipo'],['m','Moeda'],...(ws.length>1?[['c','Conta']]:[])], by=OPT.some(([k])=>k===S.aloBy)?S.aloBy:'a';
  const all={a:A.byTitle,t:A.byClass,m:A.byCcy,c:A.byAccount}[by], L=S.aloAll?all:all.slice(0,8), nm=x=>by==='t'?CL[x.k]||x.k:x.k, kid=x=>x.key||x.k, sumA=sum(all,x=>x.val), mx=Math.max(1,...all.map(x=>x.val));
  // cada ativo fica com a mesma cor quando se escolhe outra conta
  const PF=by==='a'?Invest.allocation(Invest.portfolio(S.settings,D.dg).positions,0).byTitle.map(kid):by==='t'?Object.keys(CL):[], accOf=x=>by==='c'?ws.find(w=>w.a.name===x.k):null;
  const R=Anel.split(all.map(x=>{ const w=accOf(x), go=by==='a'&&x.key; return {id:kid(x),name:nm(x),v:x.val,pref:PF.indexOf(kid(x)),cor:w?w.a.color||'azul':'',actCls:go?'tgo':w?'fpick':'',act:go?`data-k="${esc(x.key)}"`:w?`data-f="invacc" data-v="${esc(w.a.id)}"`:''}; }),'Outros');
  const act=x=>{ if(by==='a'&&x.key) return `class="hb tgo" data-k="${esc(x.key)}" role="link" tabindex="0" style="cursor:pointer"`; const w=by==='c'&&ws.find(w=>w.a.name===x.k); return w?`class="hb fpick" data-f="invacc" data-v="${esc(w.a.id)}" role="button" tabindex="0" style="cursor:pointer"`:'class="hb"'; };
  return `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Como está dividida</h2>${seg('Dividir por',OPT,by,'aloby')}</div>
   ${ringBox(R,{mid:eur(sumA,0),sub:by==='t'&&cash>=.5?'com o dinheiro':'em posições',aria:'Como está dividida a carteira',tip:ringTip},`${L.map(x=>`<div ${act(x)}><div class="hbt"><span>${esc(nm(x).slice(0,44))}</span><b>${eur(x.val,0)} <small class="mut">${pct(x.w||0)}</small></b></div><div class="hbb ${R.tone(kid(x)).cls}"><i style="width:${(x.val/mx*100).toFixed(1)}%;${tint(R.tone(kid(x)))}"></i></div></div>`).join('')}
   ${all.length>8?`<button type="button" class="lk" id="aloall">${S.aloAll?'Mostrar menos':`Mostrar os ${all.length}`}</button>`:''}`)}
   <div class="mut" style="font-size:12px;margin-top:10px">${by==='t'&&cash>=.5?`O dinheiro é o que está parado na conta (${eur(cash,0)})${mm>=.5?` e os ETF monetários (${eur(mm,0)})`:''}. `:''}As posições sem preço contam pelo que custaram.</div></div>`;
}
// Carteira › Dividendos
function vDivs(D,ws){
  const ids=ws.map(w=>w.a.id), V=Invest.dividends(invMovs(D),{accs:ids});
  if(!V.list.length) return emptyBox('Ainda sem dividendos','Os dividendos aparecem aqui quando importares o extrato de conta da DEGIRO ou classificares movimentos como Investimentos › Dividendos.','');
  const y=today().slice(0,4), ly=V.byYear[y]||{net:0}, d12=new Date(); d12.setFullYear(d12.getFullYear()-1); const s12=isoD(d12), n12=V.list.filter(x=>x.date>s12).reduce((s,x)=>s+x.gross+x.tax,0);
  const ms=monthsBetween(ym(new Date(Date.now()-730*864e5)),today().slice(0,7)), mx=Math.max(1,...ms.map(m=>(V.byMonth[m]||{net:0}).net));
  const k=(l,v,s)=>`<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
  return `<div class="grid">${k('Líquido desde sempre',eur(V.net,0),eur(V.gross,0)+' brutos')}${k('Este ano',eur(ly.net,0))}${k('Últimos 12 meses',eur(n12,0),eur(n12/12,0)+' por mês')}${k('Impostos retidos',eur(-V.tax,0),V.gross>0?pct(-V.tax/V.gross)+' do bruto':'')}</div>
  <div class="card"><div class="ch"><h2>Por mês (últimos 2 anos)</h2></div><div class="mbars">${ms.map(m=>{ const v=(V.byMonth[m]||{net:0}).net; return `<div class="mb" ${v?opn('divs',m):''} data-tip="${esc(mLabel(m)+': '+eur(v))}"><i class="inc" style="height:${(Math.max(0,v)/mx*100).toFixed(1)}%;background:var(--good)"></i><span>${m.endsWith('-01')?m.slice(2,4):MN[+m.slice(5)-1].slice(0,1)}</span></div>`; }).join('')}</div></div>
  <div class="cols c21"><div class="card"><div class="ch"><h2>Por título</h2></div><div class="tw"><table><thead><tr><th>Título</th><th class="n">Pagamentos</th><th class="n">Bruto</th><th class="n">Impostos</th><th class="n">Líquido</th><th>Último</th></tr></thead><tbody>${V.byTitle.map(t=>`<tr ${t.isin?opn('tit',t.isin,1):opn('divs','n:'+t.name,1)}><td><button type="button" class="mopen">${esc(t.name.slice(0,40))}</button></td><td class="n">${t.n}</td><td class="n">${eur(t.gross)}</td><td class="n">${eur(t.tax)}</td><td class="n"><b>${eur(t.net)}</b></td><td>${fdate(t.last)}</td></tr>`).join('')}</tbody></table></div></div>
   <div class="card"><div class="ch"><h2>Por ano</h2></div>${Object.entries(V.byYear).sort((a,b)=>b[0].localeCompare(a[0])).map(([yy,o])=>`<div class="lr" ${opn('divs',yy)}><span class="t">${yy}<small>${eur(o.gross)} brutos · ${eur(o.tax)} impostos</small></span><b>${eur(o.net)}</b></div>`).join('')}</div></div>
  <div class="card"><div class="ch"><h2>Pagamentos</h2></div>${V.list.slice(0,60).map(divLr).join('')}</div>`;
}
// ---------- Ferramentas › Calculadora FIRE ----------
// Calculadora de independência financeira (contas em fire.js, as mesmas do MCP). Cada campo vem preenchido com os
// dados da conta até alguém escrever outro valor; só o que foi escrito fica guardado, em S.settings.fire:
//   { adv: versão avançada, born: ano de nascimento, liq: juntar a liquidez, type: tipo de FIRE, v: {campo: valor} }
const fireSt=()=>{ const s=S.settings.fire; return s&&typeof s==='object'?{...s,v:{...(s.v||{})}}:{v:{}}; };
// números escritos à portuguesa: 1.500 são mil e quinhentos, 1.500,50 e 1500.5 também se percebem
function fnum(x){ let s=String(x).replace(/[\s€%]/g,''); if(!s) return null; if(s.includes(',')) s=s.replace(/\./g,'').replace(',','.'); else if(/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s=s.replace(/\./g,''); return /^-?\d*\.?\d+$/.test(s)?+s:NaN; }
function fireAuto(D){
  const W=D.wallet.filter(w=>!w.a.hidden), iw=W.filter(w=>w.kind==='invest'), ids=iw.map(w=>w.a.id), inv=iw.length?sum(iw,w=>(w.byG.inv||0)+(w.byG.div||0)):null; // já sem a margem, que é preciso devolver
  const pf=Invest.performance(S.settings,D.dg,invMovs(D),{accs:ids}), gain=pf.unreal-(Invest.cashIsLiquid(S.settings)?sum(pf.positions.filter(x=>x.cls==='cash'),x=>x.unreal||0):0);
  return {inv,basis:inv==null?null:inv-gain,liq:sum(W,w=>w.byG.liq||0),ret:{rate:pf.xirr,since:pf.since},avg:Fire.averages(D.bank.map(t=>({id:t.id,date:t.date,amount:t.amount,kind:t.kind,category:t.category,sub:t.sub,parts:t.nparts?partsOf(t):null})),today())};
}
// [campo, nome, unidade, ajuda]
const FIRE_MAIN=[['inv','Já tens investido','€'],['monthly','Investes por mês','€'],['spend','Gastas por mês quando parares','€','Em dinheiro de hoje.'],['ret','Lucro anualizado','%','Quanto rendem os teus investimentos por ano, antes da inflação.']];
const FIRE_PART=['part','Ganhas por mês a tempo parcial','€','Líquido, desde que deixas o emprego até à idade da pensão.'];
const FIRE_ADV=[
  ['Objetivo e outros rendimentos',[['goal','Queria parar aos','anos','Opcional: diz quanto tens de investir por mês.'],['other','Outros rendimentos por mês','€','Rendas, por exemplo, que continuas a ter depois de parar.'],['pension','Pensão por mês','€','Líquida, em dinheiro de hoje.'],['pensionAge','Idade da pensão','anos']]],
  ['Rentabilidade',[['retAfter','Lucro anualizado depois de parar','%','Costuma ser menor, com uma carteira mais calma.'],['fee','Custos dos fundos por ano','%'],['infl','Inflação por ano','%'],['growth','Aumento do que investes por ano','%','Acima da inflação.'],['vol','Volatilidade depois de parar','%','Altos e baixos dos mercados, para a probabilidade.']]],
  ['Levantamentos e impostos',[['swr','Taxa de levantamento','%','Parte do capital que gastas no primeiro ano. 4% é a regra clássica, para 30 anos; para mais tempo, 3 a 3,5% é mais prudente.'],['tax','Imposto sobre os ganhos','%','28% em Portugal. Títulos cotados e fundos com mais de 8 anos pagam cerca de 19,6%.'],['basis','Quanto te custou o que tens','€','Serve para saber que parte é ganho.'],['endAge','O dinheiro tem de durar até aos','anos']]]];
// tipos de FIRE: [nome, descrição, título da data, texto no gráfico, «Para … aos 50»]
const FIRE_TYPES={
  fire:['FIRE clássico','Deixas de trabalhar e vives só dos investimentos, com os gastos que indicaste.','Quando podes parar','Podes parar','parares'],
  lean:['Lean FIRE','Igual ao clássico, mas com uma vida mais simples: 70% dos gastos. Chegas lá mais cedo, com menos folga.','Quando podes parar','Podes parar','parares'],
  fat:['Fat FIRE','Uma reforma com mais conforto e margem: 150% dos gastos. Demora mais.','Quando podes parar','Podes parar','parares'],
  barista:['Barista FIRE','Deixas o emprego e passas a um trabalho a tempo parcial, que paga parte das despesas. Os investimentos pagam o resto.','Quando podes passar a tempo parcial','Tempo parcial','passares a tempo parcial'],
  coast:['Coast FIRE','Já juntaste o suficiente para crescer sozinho até à idade da pensão. Deixas de investir e só precisas de ganhar para as despesas.','Quando podes deixar de investir','Já não precisas de investir','deixares de investir']};
const FIRE_ALL=[...FIRE_MAIN,...FIRE_ADV.flatMap(g=>g[1])];
const fireFmt=(v,u)=>v==null?'':u==='€'?new Intl.NumberFormat('pt-PT',{maximumFractionDigits:0,useGrouping:'always'}).format(v):numFmt(v,2);
function fireNote(k,s,p,a){
  const has=s.v[k]!=null, rst=l=>`<button type="button" class="lk frst" data-k="${k}">${l}</button>`;
  if(k==='ret'){
    if(has) return `Escrito por ti. ${rst(p.retData?'Usar os dados da conta':'Usar 7%')}`;
    if(p.retFrom==='data') return `Da tua conta: TIR anual da carteira, desde ${mLabel(a.ret.since)}.`;
    return p.retFrom==='short'?'A tua carteira ainda não tem um ano: uso 7%.':p.retFrom==='odd'?'O valor da tua carteira não serve para projetar: uso 7%.':'Sem dados na conta: uso 7%.';
  }
  if(k==='part') return has?`Escrito por ti. ${rst('Usar metade do que gastas')}`:'Metade do que gastas, até escreveres outro valor.';
  if(k==='inv'||k==='monthly'||k==='spend'||k==='basis'){
    if(has) return p.auto[k]!=null?`Escrito por ti. ${rst(k==='basis'?'Voltar ao calculado':'Usar os dados da conta')}`:'Escrito por ti.';
    if(p.auto[k]==null) return k==='basis'?'':'Sem dados na conta: escreve o valor.';
    const m=a.avg, per=m?(m.n===1?'só de '+mLabel(m.to):`média de ${m.n} meses, ${mLabel(m.from)} a ${mLabel(m.to)}`):'';
    if(k==='inv') return 'Da tua conta: valor das contas de investimento'+(Invest.cashIsLiquid(S.settings)&&!s.liq?', sem o dinheiro':'')+(s.liq?' e liquidez':'')+'.';
    if(k==='monthly') return `Da tua conta: o que sobra por mês (${per}).${m&&m.sav<0?' <span class="neg">Gastaste mais do que recebeste.</span>':''}`;
    return k==='spend'?`Da tua conta: despesas (${per}).`:'Calculado da tua carteira.';
  }
  const d=p.auto[k]??Fire.DEFAULTS[k];
  return has&&k!=='goal'&&Number(s.v[k])!==d?rst(`Repor ${fireFmt(d,(FIRE_ALL.find(f=>f[0]===k)||[])[2])}`):'';
}
function fireField([k,l,u,h],s,p,a){ const v=k==='part'?p.partIn:p[k];
  return `<div class="ff"><label for="fi-${k}">${l}</label><div class="fin"><input id="fi-${k}" class="fi" data-k="${k}" inputmode="decimal" autocomplete="off" value="${esc(fireFmt(v,u))}" aria-describedby="fn-${k}"><span>${u==='€'?esc((0).toLocaleString('pt-PT',{style:'currency',currency:BASE(),minimumFractionDigits:0}).replace(/[\d\s]/g,'')):u}</span></div><small id="fn-${k}">${[h,fireNote(k,s,p,a)].filter(Boolean).join(' ')}</small></div>`; }
// grupos da versão avançada: abertos no computador, fechados no telemóvel (senão o resultado fica muito em baixo)
const fireOpen=t=>S.fireOpen&&t in S.fireOpen?S.fireOpen[t]:innerWidth>900;
function vFire(D){
  const s=fireSt(), a=fireAuto(D), p=Fire.params(s,a,today());
  return pageHead('Calculadora FIRE',{sub:'Quanto precisas de ter investido para viveres dos teus investimentos, e quando lá chegas.',act:seg('Versão',[['0','Simples'],['1','Avançada']],s.adv?'1':'0','fmode')})+
  `<div class="cols firec"><div class="card ffs"><div class="ch"><h2>Os teus dados</h2>${Object.keys(s.v).length?'<button type="button" class="lk" id="freset">Repor tudo</button>':''}</div>
    <div class="ff"><label for="fi-born">Ano de nascimento</label><div class="fin"><input id="fi-born" class="fi" data-k="born" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="ex.: 1990" value="${s.born?+s.born:''}"></div><small>${s.born?'':'Sem ele, não há idades nem reforma nas contas.'}</small></div>
    ${FIRE_MAIN.map(f=>fireField(f,s,p,a)+(f[0]==='inv'&&s.v.inv==null&&a.liq>0?`<label class="fchk"><input type="checkbox" id="fliq" ${s.liq?'checked':''}><span>Juntar a liquidez (<b class="fval">${eur(a.liq,0)}</b>)</span></label>`:'')).join('')}${p.type==='barista'?fireField(FIRE_PART,s,p,a):''}
    ${s.adv?FIRE_ADV.map(([t,L])=>`<details class="fgrp" data-g="${t}" ${fireOpen(t)?'open':''}><summary>${t}${ico('down')}</summary>${L.map(f=>fireField(f,s,p,a)).join('')}</details>`).join(''):''}</div>
   <div id="fireout">${fireOut(p)}</div></div>`;
}
const fireDur=k=>{ if(k===0) return 'já'; const y=Math.floor(k/12), m=k%12; return [y?y+(y===1?' ano':' anos'):'',m?m+(m===1?' mês':' meses'):''].filter(Boolean).join(' e '); };
const fireWhen=k=>{ const m=Fire.monthAt(today(),k); return low(MN[+m.slice(5)-1])+(PT?' de ':' ')+m.slice(0,4); };
function fireOut(p0){
  let p=p0;
  if(p.missing.length||!(p.spend>0)) return emptyBox('Falta preencher',`Escreve ${p.missing.length?p.missing.map(k=>'«'+FIRE_MAIN.find(f=>f[0]===k)[1]+'»').join(', '):'quanto gastas por mês'} para ver o resultado.`,'');
  const R=Fire.run(p); p=R.p; const T=FIRE_TYPES[p.type], n1=v=>numFmt(v,1), age=x=>p.age!=null&&x!=null?'aos '+Math.floor(p.age+x/12)+' anos':'';
  const k=(l,v,s,c)=>`<div class="kpi"><div class="l">${l}</div><div class="v ${c||''}">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
  const pg=R.progress, kp=[k('Precisas de ter',eur(R.target,0),`${p.coast?`para depois teres ${eur(R.gross/12,0)} por mês a partir dos ${n1(p.pensionAge)}`:p.part>0?`para tirares ${eur(R.gross/12,0)} por mês, mais ${eur(p.part,0)} do trabalho`:`para ${eur(R.gross/12,0)} por mês`}${R.taxYear>1?` (${eur(R.taxYear/12,0)} são impostos)`:''}`),
    R.k==null?k(T[2],'Não chegas lá','em 70 anos, com estes valores','neg'):R.k===0?k(T[2],'Já podes','o que tens chega','pos'):k(T[2],fireWhen(R.k),[`daqui a ${fireDur(R.k)}`,age(R.k)].filter(Boolean).join(', ')),
    k('Já tens',pct(pg),`${eur(p.inv,0)} investidos<span class="hbb fpg"><i style="width:${(pg*100).toFixed(1)}%"></i></span>`)];
  if(R.success!=null) kp.push(k(`O dinheiro dura até aos ${n1(p.endAge)}`,pct(R.success),'dos 1000 mercados simulados',R.success>=.8?'pos':R.success<.6?'neg':''));
  else if(R.after) kp.push(k('O dinheiro dura até aos',R.after.out!=null?Math.floor(R.after.out)+' anos':n1(p.endAge)+' ou mais','se os mercados renderem sempre o mesmo',R.after.out!=null?'neg':''));
  const msg=[];
  if(R.k==null&&R.monthly67!=null) msg.push(`Para ${T[4]} aos ${n1(p.pensionAge)}, terias de investir cerca de <b>${eur(R.monthly67,0)} por mês</b>.`);
  if(p.goal!=null) msg.push(p.age==null?'Escreve o ano de nascimento para saberes quanto investir para lá chegares na idade que queres.':p.goal<=p.age?`A idade que escreveste em «Queria parar aos» tem de ser maior do que a tua (${p.age}).`:R.goalMonthly===0?`Para ${T[4]} aos ${n1(p.goal)}, <b>já não precisas de investir mais</b>.`:R.goalMonthly==null?`Não dá para ${T[4]} aos ${n1(p.goal)} com estes valores.`:`Para ${T[4]} aos ${n1(p.goal)}, tens de investir cerca de <b>${eur(R.goalMonthly,0)} por mês</b> (agora: ${eur(p.monthly,0)}).`);
  if(R.success!=null&&R.success<.8&&p.swr>3) msg.push('Uma taxa de levantamento mais baixa sobe a probabilidade de o dinheiro durar, mas obriga a juntar mais.');
  const wi={more:`Se investires mais ${eur(100,0)} por mês`,less:`Se gastares menos ${eur(100,0)} por mês`,both:'Se fizeres as duas coisas'};
  const wr=R.k===0?'':R.whatIf.filter(w=>w.k!=null).map(w=>{ const d=R.k==null?null:R.k-w.k; return `<div class="lr"><span class="t">${wi[w.id]}<small>${w.k===0?'já lá estavas':'chegas lá em '+fireWhen(w.k)}</small></span><b class="${d>0?'pos':''}">${d==null?'chegas lá':d>0?fireDur(d)+' mais cedo':'igual'}</b></div>`; }).join('');
  const row=(l,x,c)=>`<tr><td>${l}</td><td class="n">${c}</td><td class="n">${eur(x.target,0)}</td><td class="n"><b>${x.k==null?'não chega':x.k===0?'já':fireWhen(x.k)}</b></td>${p.age!=null?`<td class="n">${x.k==null?'–':Math.floor(p.age+x.k/12)}</td>`:''}</tr>`, th=c=>`<thead><tr><th></th><th class="n">${c}</th><th class="n">Capital preciso</th><th class="n">Quando</th>${p.age!=null?'<th class="n">Idade</th>':''}</tr></thead>`;
  const tys=Object.keys(FIRE_TYPES).map(t=>{ const x=R.types.find(y=>y.type===t), on=p.type===t;
    return `<button type="button" class="frt" role="radio" aria-checked="${on}" data-ty="${t}" ${x?'':'disabled'}><span class="frd"><b>${FIRE_TYPES[t][0]}</b><small>${FIRE_TYPES[t][1]}</small></span><span class="frv">${x?`<b>${eur(x.target,0)}</b><small>${x.k==null?'não chegas lá':x.k===0?'já lá estás':fireWhen(x.k)+(p.age!=null?', aos '+Math.floor(p.age+x.k/12):'')}</small>`:`<small>${p.age==null?'precisa do ano de nascimento':'já passaste a idade da pensão'}</small>`}</span></button>`; }).join('');
  const warn=p.ret>Fire.HIGH?`<div class="warn alrt"><span>${ico('alert')}<span>Contar com ${numFmt(p.ret,1)}% por ano durante décadas é muito otimista: poucos investidores o conseguem. Para planear a longo prazo é habitual usar cerca de 7%${R.usual!=null?`, e assim ${R.usual===0?'já lá estavas':'chegavas lá em <b>'+fireWhen(R.usual)+'</b>'}`:''}.</span></span><button type="button" class="b pp" id="fusual">Usar 7%</button></div>`:'';
  const all=[...R.pts.map(x=>({...x})),...(R.after?R.after.pts.filter(x=>x.k>R.k):[])], yr=all.filter(x=>x.k%12===0);
  return `${warn}<div class="grid g2">${kp.join('')}</div><div class="card"><div class="ch"><h2>Tipos de FIRE</h2></div><div class="frts" role="radiogroup" aria-label="Tipos de FIRE">${tys}</div><div class="mut hint">Escolhe um para veres as contas todas com ele.</div></div>${msg.length?`<div class="card fmsg">${msg.map(m=>`<p>${m}</p>`).join('')}</div>`:''}
  <div class="card"><div class="ch"><h2>O teu capital ao longo do tempo</h2><div class="leg"><span><i style="background:var(--cv)"></i>Capital</span><span><i style="background:var(--ce)"></i>Capital preciso</span></div></div>${fireChart(R,all)}
   ${R.after&&R.after.out!=null?`<div class="neg" style="font-size:13px;margin-top:6px">Com esta rentabilidade certinha todos os anos, o dinheiro acaba aos ${Math.floor(R.after.out)} anos.</div>`:''}<div class="mut" style="font-size:12px;margin-top:6px">Valores em dinheiro de hoje, já sem a inflação.</div></div>
  ${wr?`<div class="card"><div class="ch"><h2>E se…</h2></div>${wr}</div>`:''}
  ${p.adv?`<div class="card"><div class="ch"><h2>Se os mercados renderem mais ou menos</h2></div><div class="tw"><table>${th('Lucro anualizado')}<tbody>${R.scenarios.map(x=>row(x.l,x,numFmt(x.ret,2)+'%')).join('')}</tbody></table></div></div>
  <details class="card help"><summary>Ver ano a ano</summary><div class="tw"><table><thead><tr><th>Ano</th>${p.age!=null?'<th class="n">Idade</th>':''}<th class="n">Capital</th><th class="n">Capital preciso</th><th>Fase</th></tr></thead><tbody>${yr.map(x=>`<tr><td>${Fire.monthAt(today(),x.k).slice(0,4)}</td>${p.age!=null?`<td class="n">${Math.floor(p.age+x.k/12)}</td>`:''}<td class="n">${eur(x.v,0)}</td><td class="n">${x.t!=null?eur(x.t,0):''}</td><td>${R.k==null||x.k<R.k?'A juntar':p.coast&&p.age+x.k/12<p.pensionAge?'A crescer sozinho':p.part>0&&p.age!=null&&p.age+x.k/12<p.pensionAge?'Tempo parcial':'Parado'}</td></tr>`).join('')}</tbody></table></div></details>`:''}
  <details class="card help"><summary>Como são feitas as contas</summary><div class="mut" style="margin-top:8px"><p>O capital preciso é o que gastas por ano a dividir pela taxa de levantamento (${numFmt(p.swr,2)}%): ${n1(100/p.swr)} vezes os gastos de um ano. ${p.adv?'Os gastos já levam o imposto sobre a parte que é ganho. A parte que a pensão vai pagar mais tarde conta só pelos anos que faltam até lá.':`A versão simples usa o teu lucro anualizado até parares (depois, 7% no máximo), ${p.infl}% de inflação e ${p.swr}% de taxa de levantamento, sem impostos nem pensão. Na avançada mudas tudo isto.`}</p>
   <p>O que investes por mês sobe com a inflação. Os dividendos não entram no que sobra por mês, porque já estão na rentabilidade.${R.success!=null?` A probabilidade vem de 1000 simulações com os mercados aos altos e baixos (volatilidade de ${numFmt(p.vol,2)}%), a partir do dia em que lá chegas.`:''}</p>${p.part>0?`<p>No Barista, o trabalho a tempo parcial acaba aos ${n1(p.pensionAge)}. O capital preciso garante que nessa idade ainda há o suficiente para o resto da vida.</p>`:''}${p.coast?`<p>No Coast, o capital cresce sem lhe mexeres até aos ${n1(p.pensionAge)}, e só aí começas a gastá-lo.</p>`:''}<p>O lucro anualizado da conta é a TIR: a taxa por ano que explica o que puseste, o que tiraste, os dividendos e o valor de hoje. É o que rendeu até agora, não uma previsão.</p><p>É uma estimativa com pressupostos fixos, não uma garantia nem aconselhamento financeiro.</p></div></details>`;
}
// capital (linha cheia) e capital preciso (tracejado) por ano, com o dia em que se pode parar assinalado
function fireChart(R,all){
  const p=R.p, end=all.at(-1).k; if(end<12) return '<div class="mut">Já tens o suficiente: escreve o ano de nascimento para veres como evolui o capital depois de parares.</div>';
  const W=680,H=250,L=72,Rr=10,T=20,B=34,ih=H-T-B, P=all.filter(x=>x.k%3===0||x.k===R.k||x.k===end), top=Math.max(1,...P.map(x=>Math.max(x.v,x.t||0))), e10=Math.pow(10,Math.floor(Math.log10(top/4))), mx=4*e10*[1,1.5,2,2.5,3,4,5,7.5,10,15].find(m=>m*e10*4>=top*1.01);
  const X=k=>L+(W-L-Rr)*k/end, Y=v=>T+ih*(1-v/mx), pth=(A,f)=>A.map((x,i)=>(i?'L':'M')+X(x.k).toFixed(1)+','+Y(f(x)).toFixed(1)).join('');
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Capital e capital preciso ao longo dos anos">`;
  for(let i=0;i<=4;i++){ const v=mx*i/4; s+=`<line class="gl" x1="${L}" x2="${W-Rr}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L-6}" y="${Y(v)+3}" text-anchor="end">${eur(v,0)}</text>`; }
  const tg=P.filter(x=>x.t!=null);
  s+=`<path d="${pth(P,x=>x.v)}L${X(end).toFixed(1)},${Y(0)}L${X(0)},${Y(0)}Z" fill="var(--cv)" opacity=".12"/>`;
  if(tg.length>1) s+=`<path d="${pth(tg,x=>x.t)}" fill="none" stroke="var(--ce)" stroke-width="2" stroke-dasharray="5 4"/>`;
  s+=`<path d="${pth(P,x=>x.v)}" fill="none" stroke="var(--cv)" stroke-width="2.5" stroke-linejoin="round"/>`;
  if(R.k!=null){ const x=X(R.k), an=x>W-130?'end':x<L+70?'start':'middle'; s+=`<line x1="${x}" x2="${x}" y1="${T}" y2="${T+ih}" stroke="var(--t1)" stroke-width="1" stroke-dasharray="2 3"/><circle cx="${x}" cy="${Y(R.value)}" r="4.5" fill="var(--cv)" stroke="var(--surface)" stroke-width="2"/><text x="${x}" y="${T-7}" text-anchor="${an}" style="fill:var(--t1);font-weight:600">${FIRE_TYPES[p.type][3]+(R.k===0?' já':p.age!=null?' aos '+Math.floor(R.age):'')}</text>`; }
  const ny=Math.floor(end/12), st=Math.max(1,Math.ceil(ny/8)), by={}; for(const x of all) if(x.k%12===0) by[x.k/12]=x;
  for(let i=0;i<=ny;i++){ const x=by[i], c=X(i*12), w=(W-L-Rr)*12/end; const an=i===0?'start':c>W-30?'end':'middle'; if(i%st===0) s+=`<text x="${c>W-30?W-2:c}" y="${H-20}" text-anchor="${an}">${Fire.monthAt(today(),i*12).slice(0,4)}</text>${p.age!=null?`<text x="${c>W-30?W-2:c}" y="${H-7}" text-anchor="${an}">${p.age+i} anos</text>`:''}`;
    if(x) s+=`<rect x="${c-w/2}" y="${T}" width="${w}" height="${ih}" fill="transparent" data-tip="${esc(Fire.monthAt(today(),i*12).slice(0,4)+(p.age!=null?' · '+(p.age+i)+' anos':'')+'\nCapital: '+eur(x.v,0)+(x.t!=null?'\nCapital preciso: '+eur(x.t,0):''))}"/>`; }
  return s+'</svg>';
}
let pressed=false; for(const [e,v] of [['pointerdown',true],['pointerup',false],['pointercancel',false]]) document.addEventListener(e,()=>{ pressed=v; },true);
function bindFire(D,on){
  if(S.tab!=='invs'||S.sec.invs!=='fire') return;
  const auto=fireAuto(D), read=el=>{ const k=el.dataset.k, v=fnum(el.value), l=Fire.LIMITS[k]; return v==null?{k,v:null}:isNaN(v)||v<l[0]||v>l[1]||(k==='born'&&(v>+today().slice(0,4)||v%1))?{k,bad:true}:{k,v}; };
  const put=(s,{k,v})=>{ if(k==='born'){ if(v==null) delete s.born; else s.born=v; } else if(v==null) delete s.v[k]; else s.v[k]=v; return s; };
  // guarda e redesenha, sem perder o campo onde se estava a escrever. Se a mudança veio de carregar noutro sítio, só
  // redesenha depois de largar o botão: senão o clique perdia-se
  const save=async s=>{ S.settings.fire=s; const w=saveSettings(); await new Promise(r=>pressed?document.addEventListener('pointerup',()=>setTimeout(r,30),{once:true}):setTimeout(r,0));
    if(S.tab!=='invs'||S.sec.invs!=='fire') return w; const f=document.activeElement&&document.activeElement.id; render(); const el=f&&document.getElementById(f); if(el){ el.focus(); if(el.select&&el.type!=='checkbox') el.select(); } await w; };
  // enquanto se escreve só muda o resultado
  on('.fi','input',e=>{ const r=read(e.target); e.target.setAttribute('aria-invalid',r.bad?'true':'false'); if(!r.bad) $('#fireout').innerHTML=fireOut(Fire.params(put(fireSt(),r),auto,today())); });
  on('.fi','change',e=>{ const r=read(e.target); if(r.bad){ const [a,b]=Fire.LIMITS[r.k]; toast(r.k==='born'?'Escreve o ano de nascimento com quatro algarismos':b>=1e9?'Escreve um valor'+(a>0?' maior do que zero':'')+', por exemplo 1500':`Escreve um número entre ${numFmt(a)} e ${numFmt(b)}`); e.target.value=e.target.defaultValue; e.target.setAttribute('aria-invalid','false'); $('#fireout').innerHTML=fireOut(Fire.params(fireSt(),auto,today())); return; } save(put(fireSt(),r)); });
  on('.fgrp','toggle',e=>{ (S.fireOpen=S.fireOpen||{})[e.currentTarget.dataset.g]=e.currentTarget.open; });
  on('.frst','click',e=>save(put(fireSt(),{k:e.currentTarget.dataset.k,v:null})));
  on('#fliq','change',e=>save({...fireSt(),liq:e.target.checked}));
  on('.fmode','click',e=>save({...fireSt(),adv:e.currentTarget.dataset.v==='1'}));
  on('#freset','click',()=>save({...fireSt(),v:{}}));
  // o resultado é redesenhado enquanto se escreve: os cliques apanham-se no contentor
  on('#fireout','click',e=>{ const b=e.target.closest('button'); if(!b) return; if(b.id==='fusual') save(put(fireSt(),{k:'ret',v:Fire.SIMPLE.ret})); else if(b.dataset.ty) save({...fireSt(),type:b.dataset.ty}); });
}
// ---------- Ferramentas › IRS ----------
// Imposto sobre os investimentos e o que escrever na declaração (contas em irs.js, as mesmas do MCP). Fica guardado, em
// S.settings.irs, só o que a pessoa escreveu: { cp: país da contraparte, titles: { título: {c: país, k: código} }, y: { ano: {campo: valor} } }
const irsSt=()=>{ const s=S.settings.irs; return s&&typeof s==='object'?JSON.parse(JSON.stringify(s)):{}; };
const irsMovs=D=>invMovs(D);
function irsYear(D){ const Y=Irs.years(S.settings,D.dg,irsMovs(D),today()); return {Y,y:Y.includes(S.irsY)?S.irsY:Irs.defaultYear(Y,today())}; }
// [campo, nome, ajuda]
const IRS_WORK=[['gross','Rendimento bruto do ano','Antes de descontos, com subsídios. Está na declaração anual da tua entidade patronal.'],['ret','IRS já descontado no ano','A retenção na fonte.'],['ss','Segurança Social descontada','Vazio, conta 11% do bruto.']];
const IRS_DED=[['geral','Despesas gerais familiares','Com 715 € chegas ao máximo, 250 €.'],['saude','Saúde','Deduz 15%, até 1000 €.'],['educ','Educação','Deduz 30%, até 800 €.'],['renda','Rendas da casa','Só com contrato nas Finanças. Deduz 15%.'],['outras','Outras deduções','O valor já calculado: IVA das faturas, PPR e donativos.']];
const irsField=([k,l,h],v,spent)=>`<div class="ff"><label for="ii-${k}">${l}</label><div class="fin"><input id="ii-${k}" class="ii" data-k="${k}" inputmode="decimal" autocomplete="off" value="${v[k]!=null?esc(numFmt(v[k],2)):''}" aria-describedby="in-${k}"><span>€</span></div><small id="in-${k}">${h}${spent&&spent[k]>0&&v[k]==null?` <button type="button" class="lk iuse" data-k="${k}" data-v="${spent[k]}">Usar <span class="fval">${money(spent[k],'EUR')}</span> dos teus movimentos</button>`:''}</small></div>`;
function vIrs(D){
  const {Y,y}=irsYear(D), s=irsSt(), movs=irsMovs(D), v=(s.y||{})[y]||{}, sp=Irs.spent(movs,y), r=BASE()==='EUR'?Irs.run(S.settings,D.dg,movs,y,s):null;
  const head=pageHead('IRS',{sub:`O imposto dos teus investimentos e o que escrever na declaração. Rendimentos de ${y}, a declarar de abril a junho de ${y+1}.`,act:Y.length>1?seg('Ano',Y.map(x=>[String(x),String(x)]),String(y),'iyear'):''});
  if(BASE()!=='EUR') return head+emptyBox('A moeda base tem de ser o euro','A declaração é em euros. Muda a moeda base em Definições › Moeda e câmbios.','');
  return head+`<div class="cols firec irsc"><div class="card ffs"><div class="ch"><h2>O resto do teu IRS</h2>${Object.keys(v).length?'<button type="button" class="lk" id="ireset">Limpar</button>':''}</div>
    <div class="mut hint" style="margin:0 0 12px">Opcional. Serve para saber se englobar compensa e quanto recebes ou pagas no fim.</div>
    ${IRS_WORK.map(f=>irsField(f,v)).join('')}
    <div class="ff"><label for="ii-jovem">IRS Jovem</label><select id="ii-jovem" class="ijov" style="width:100%"><option value="0">Não tenho</option>${Irs.JOVEM.slice(1).map((p,i)=>`<option value="${i+1}" ${v.jovem===i+1?'selected':''}>${i+1}.º ano: ${p}% isento</option>`).join('')}</select><small>Até aos 35 anos, contado desde o primeiro ano em que trabalhaste.</small></div>
    ${irsField(['losses','Perdas de anos anteriores','Só as que englobaste nos últimos cinco anos. Contam se voltares a englobar.'],v)}
    <details class="fgrp" data-g="irs" ${S.irsDed??innerWidth>900?'open':''}><summary>Despesas que descontam${ico('down')}</summary><div class="mut hint" style="margin:0 0 12px">Usa os valores do e-Fatura: só contam as faturas com o teu NIF.</div>${IRS_DED.map(f=>irsField(f,v,sp)).join('')}</details></div>
   <div id="irsout">${irsOut(r)}</div></div><div id="irslin">${irsLines(r)}</div>`;
}
const irsC=c=>(Irs.COUNTRIES[c]||[])[1]||c||'?', irsN=c=>(Irs.COUNTRIES[c]||['?'])[0];
function irsWarn(w){
  const n=w.names?esc(w.names.slice(0,4).join(', ')+(w.names.length>4?` e mais ${w.names.length-4}`:'')):'';
  return {rules:`As regras deste ano ainda não estão na app. As contas usam as de ${w.year}.`,
    uncovered:`<b>Falta a compra</b> de ${n}. Importa as transações da corretora desde o início: sem a compra, tudo o que recebeste conta como lucro.`,
    noprice:`<b>Falta um preço</b> nas operações de ${n}, e o lucro está mal calculado.`,
    free:`<b>Recebeste sem pagar</b> ${n} (uma cisão, por exemplo). Aqui custou 0 €. Pode haver um valor de compra a declarar, que baixa o imposto.`,
    fx:`${n}: as operações foram convertidas com o câmbio de hoje. A declaração pede o do dia de cada operação.`,
    adr:`<b>Confirma o país</b> de ${n}. É um certificado americano de uma empresa de outro país, e conta o país da empresa. Muda-o em «Países e códigos».`,
    country:`<b>Falta o país</b> de ${n}. Escolhe-o em «Países e códigos».`,
    haven:`${n}: país com regime fiscal mais favorável. O imposto pode ser de 35% e as perdas podem não contar.`,
    lost:`<b>Retiveram-te imposto a mais</b> em ${n}. Portugal só desconta até ao limite do acordo com cada país. O resto pede-se ao país que o reteve.`,
    crypto:`As vendas de ${n} não entram nestas contas. Criptomoedas e metais têm regras próprias.`}[w.id]||''; }
function irsOut(r){
  const e=v=>money(v,'EUR'), B=r.best, k=(l,v,s,c)=>`<div class="kpi"><div class="l">${l}</div><div class="v ${c||''}">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
  if(!r.sales.length&&!r.income.length) return emptyBox('Nada para declarar em '+r.year,'Não há vendas nem dividendos deste ano. Se tens conta numa corretora estrangeira, declara-a na mesma no quadro 11 do anexo J.','');
  const opt=o=>[o.gE?'mais-valias':'',o.dE?'dividendos':''].filter(Boolean).join(' e '), lab=o=>opt(o)?'Englobar '+opt(o):'Sem englobar (28%)';
  const kp=[k('Imposto dos investimentos',e(B.invest),opt(B)?'a englobar '+opt(B):'à taxa de 28%'),k('Mais-valias que contam',e(r.gains),r.rawGains!==r.gains?`${e(r.rawGains)} antes da redução pelo tempo`:`${r.sales.length} ${r.sales.length===1?'linha':'linhas'} na declaração`,cls(r.gains)),k('Dividendos e juros',e(r.div),r.foreignTax>0?`${e(r.foreignTax)} já retidos lá fora`:'')];
  if(r.has) kp.push(B.balance>0?k('Acerto final',e(B.balance),'a pagar ao Estado','neg'):k('Acerto final',e(-B.balance),'a receber do Estado','pos'));
  const cmp=r.has?`<div class="card"><div class="ch"><h2>Compensa englobar?</h2></div><div class="tw"><table class="irsop"><thead><tr><th>Opção</th><th class="n">Imposto</th><th class="n">Acerto final</th></tr></thead><tbody>${r.options.map(o=>`<tr><td>${o===B?`<b>${lab(o)}</b> <span class="pill">melhor</span>`:lab(o)}</td><td class="n">${e(o.invest)}</td><td class="n">${o.balance>0?'pagas ':'recebes '}${e(Math.abs(o.balance))}</td></tr>`).join('')}</tbody></table></div>
    <div class="mut hint">${B.must?'O teu rendimento chega ao último escalão, por isso o lucro do que tiveste menos de um ano é englobado sempre. ':''}O imposto é só o dos investimentos. Descontos das despesas: ${e(B.ded.total)}${B.ded.capped?', no limite para o teu rendimento':''}.${r.work.exempt?` IRS Jovem: ${e(r.work.exempt)} isentos.`:''}${r.work.gross>r.rules.min&&r.work.gross<r.rules.min*1.4?' Com este rendimento, o mínimo de existência pode baixar ainda mais o imposto do trabalho.':''}</div></div>`
    :`<div class="card"><div class="ch"><h2>Compensa englobar?</h2></div><div>Escreve o teu rendimento bruto para comparar os 28% com os escalões do IRS.</div></div>`;
  const loss=r.gains<0?`<div class="card"><div class="ch"><h2>Fechaste o ano com perdas</h2></div><div>Se escolheres englobar as mais-valias, podes descontar estes ${e(-r.gains)} nos lucros dos próximos cinco anos, desde que nesses anos também englobes.</div></div>`:'';
  const W=r.warnings.map(irsWarn).filter(Boolean);
  return `<div class="grid ${r.has?'g2':'g3'}">${kp.join('')}</div>
  ${W.length?`<div class="card"><div class="ch"><h2>A confirmar</h2></div><ul class="irsw">${W.map(w=>`<li>${w}</li>`).join('')}</ul></div>`:''}${cmp}${loss}`;
}
// linhas para copiar para a declaração, a toda a largura
function irsLines(r){
  if(!r.sales.length&&!r.income.length) return irsHelp(r);
  const e=v=>money(v,'EUR'), n2=v=>new Intl.NumberFormat('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2}).format(v), dt=d=>d?d.split('-').reverse().join('/'):'–', J=r.sales.filter(x=>x.annex==='J'), G=r.sales.filter(x=>x.annex==='G'), inc=r.income.filter(x=>!x.pt), pt=r.income.filter(x=>x.pt);
  const saleT=(L,j)=>`<div class="tw"><table class="irst"><thead><tr><th>Título</th>${j?'<th class="n">País da fonte</th>':''}<th>Código</th><th>Venda</th><th class="n">Realização</th><th>Compra</th><th class="n">Aquisição</th><th class="n">Despesas</th><th class="n">Lucro</th><th class="n">Conta</th></tr></thead><tbody>${L.map(x=>`<tr ${opn('tit',x.key,1)}><td><button type="button" class="mopen il">${esc(x.name.slice(0,32))}</button></td>${j?`<td class="n" title="${esc(irsC(x.country))}">${irsN(x.country)}</td>`:''}<td>${x.code}</td><td>${dt(x.sell)}</td><td class="n">${n2(x.sellVal)}</td><td>${dt(x.buy)}</td><td class="n">${n2(x.buyVal)}</td><td class="n">${n2(x.fees)}</td><td class="n ${cls(x.gain)}">${n2(x.gain)}</td><td class="n">${n2(x.net)}${x.exc?`<small>−${x.exc}%</small>`:''}</td></tr>`).join('')}</tbody></table></div>`;
  const sel=(t,f,L,cur)=>`<select class="itit" data-k="${esc(t.key)}" data-f="${f}" aria-label="${f==='c'?'País':'Código'} de ${esc(t.name)}">${L.map(([v,l])=>`<option value="${v}" ${v===cur?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
  const seen={}, tit=[...r.sales.map(x=>({key:x.key,name:x.name,c:x.country,k:x.code})),...r.titles.filter(x=>/^E/.test(x.code)).map(x=>({key:x.key,name:x.name,c:x.country,k:{E22:'G20',E21:'G10'}[x.code]||'G01'}))].filter(x=>seen[x.key]?0:seen[x.key]=1).sort((a,b)=>a.name.localeCompare(b.name)), CL=Object.entries(Irs.COUNTRIES).map(([c,[n,l]])=>[c,`${l} (${n})`]).sort((a,b)=>a[1].localeCompare(b[1])), KL=Object.entries(Irs.CODES).map(([c,l])=>[c,`${c} · ${l}`]);
  return `${J.length?`<div class="card"><div class="ch"><h2>Vendas: anexo J, quadro 9.2 A</h2><button type="button" class="b" id="icsv">Descarregar CSV</button></div>${saleT(J,1)}<div class="mut hint">Uma linha por cada compra vendida, das mais antigas para as mais recentes, como a lei manda. Escreve os valores de realização, aquisição e despesas tal como estão: as Finanças calculam o lucro. «Imposto pago no estrangeiro» fica a 0 e «admitido à negociação» fica «Sim».</div>
    <div class="ff" style="margin:12px 0 0;max-width:280px"><label for="icp">País da contraparte</label><select id="icp" style="width:100%">${CL.map(([c,l])=>`<option value="${irsN(c)}" ${irsN(c)===r.cp?'selected':''}>${esc(l)}</option>`).join('')}</select><small>O país da corretora. A DEGIRO pertence ao flatexDEGIRO Bank, da Alemanha.</small></div></div>`:''}
  ${G.length?`<div class="card"><div class="ch"><h2>Vendas de empresas portuguesas: anexo G, quadro 9</h2>${J.length?'':`<button type="button" class="b" id="icsv">Descarregar CSV</button>`}</div>${saleT(G,0)}</div>`:''}
  ${inc.length?`<div class="card"><div class="ch"><h2>Dividendos e juros: anexo J, quadro 8 A</h2>${r.sales.length?'':`<button type="button" class="b" id="icsv">Descarregar CSV</button>`}</div><div class="tw"><table class="irst"><thead><tr><th>Código</th><th>País da fonte</th><th class="n">Rendimento bruto</th><th class="n">Imposto pago no estrangeiro</th><th class="n">Descontas em Portugal</th></tr></thead><tbody>${inc.map(x=>`<tr title="${esc(x.titles.join(', '))}"><td>${x.code}</td><td>${x.country?`${irsN(x.country)} · ${esc(irsC(x.country))}`:'o da corretora'}</td><td class="n">${n2(x.gross)}</td><td class="n">${n2(x.tax)}</td><td class="n">${n2(x.credit)}</td></tr>`).join('')}</tbody></table></div><div class="mut hint">E11 são dividendos de empresas, E22 os de ETF e fundos, E21 os juros. O que já pagaste lá fora desconta no imposto de cá.</div></div>`:''}
  ${pt.length?`<div class="card"><div class="ch"><h2>Dividendos portugueses</h2></div><div>${esc(pt.flatMap(x=>x.titles).join(', '))}: ${e(sum(pt,x=>x.gross))}. O imposto já foi retido em Portugal, por isso só os declaras se quiseres englobar.</div></div>`:''}
  <div class="card"><div class="ch"><h2>Conta no estrangeiro: anexo J, quadro 11</h2></div><div>Quem tem conta na DEGIRO ou noutra corretora de fora tem de indicar o IBAN dessa conta, mesmo sem lucros. O da DEGIRO começa por DE e está nos dados da conta, no site.</div></div>
  <details class="card help" id="itits" ${S.irsTit?'open':''}><summary>Países e códigos</summary><p class="mut">A app tira o país do ISIN e o código do nome. Corrige aqui os que estiverem errados.</p><div class="tw"><table><thead><tr><th>Título</th><th>País</th><th>Código da venda</th></tr></thead><tbody>${tit.map(t=>`<tr><td>${esc(t.name.slice(0,36))}</td><td>${sel(t,'c',Irs.COUNTRIES[t.c]?CL:[['','Escolher'],...CL],t.c)}</td><td>${sel(t,'k',KL,t.k)}</td></tr>`).join('')}</tbody></table></div></details>${irsHelp(r)}`;
}
const irsHelp=r=>`<details class="card help"><summary>Como são feitas as contas</summary>
  <p><b>Mais-valias.</b> Lucro = venda − compra − comissões. Paga 28%, já descontadas as perdas do ano. Nas ações com mais de dois anos, o valor da compra sobe com a inflação (coeficientes das Finanças).</p>
  <p><b>Tempo.</b> Entre 2 e 5 anos, 10% do resultado não conta. A partir dos 5 são 20%, e a partir dos 8 são 30%. Isto também encolhe as perdas. É a leitura que a app faz da lei, que fala em saldo «positivo ou negativo».</p>
  <p><b>Dividendos.</b> Pagam 28% sobre o valor bruto, menos o imposto pago lá fora, até ao limite do acordo com esse país (15% nos Estados Unidos).</p>
  <p><b>Englobar.</b> Em vez dos 28%, os lucros somam-se ao salário e pagam a taxa do teu escalão. Vale para todas as mais-valias, para todos os dividendos, ou para ambos.</p>
  <p><b>O que fica de fora.</b> Casais com declaração conjunta, dependentes, recibos verdes, rendas recebidas, criptomoedas e as taxas dos Açores e da Madeira. Os dividendos de empresas da União Europeia podem contar só por metade ao englobar, com um comprovativo que a app não pressupõe.</p>
  <p>Regras dos rendimentos de ${r.rules.from}: Código do IRS, artigos 10.º, 22.º, 43.º, 50.º, 55.º, 68.º, 72.º e 81.º. É uma estimativa: confirma na simulação do Portal das Finanças antes de entregares.</p></details>`;
function bindIrs(D,on){
  if(S.tab!=='invs'||S.sec.invs!=='irs'||!$('#irsout')) return;
  const {y}=irsYear(D), movs=irsMovs(D), run=s=>Irs.run(S.settings,D.dg,movs,y,s), show=s=>{ $('#irsout').innerHTML=irsOut(run(s)); };
  const read=el=>{ const k=el.dataset.k, v=fnum(el.value), l=Irs.LIMITS[k]; return v==null?{k,v:null}:isNaN(v)||v<l[0]||v>l[1]?{k,bad:true}:{k,v}; };
  const put=(s,{k,v})=>{ const Y=s.y||(s.y={}), o=Y[y]||(Y[y]={}); if(v==null||(k==='jovem'&&!v)) delete o[k]; else o[k]=v; if(!Object.keys(o).length) delete Y[y]; return s; };
  // guarda e redesenha como na calculadora FIRE, sem perder o campo nem o clique que causou a mudança
  const save=async s=>{ S.settings.irs=s; const w=saveSettings(); await new Promise(r=>pressed?document.addEventListener('pointerup',()=>setTimeout(r,30),{once:true}):setTimeout(r,0));
    if(S.tab!=='invs'||S.sec.invs!=='irs') return w; const f=document.activeElement&&document.activeElement.id; render(); const el=f&&document.getElementById(f); if(el){ el.focus(); if(el.select) el.select(); } await w; };
  on('.iyear','click',e=>{ S.irsY=+e.currentTarget.dataset.v; render(); });
  on('.ii','input',e=>{ const r=read(e.target); e.target.setAttribute('aria-invalid',r.bad?'true':'false'); if(!r.bad) show(put(irsSt(),r)); });
  on('.ii','change',e=>{ const r=read(e.target); if(r.bad){ toast('Escreve um valor em euros, por exemplo 1500'); e.target.value=e.target.defaultValue; e.target.setAttribute('aria-invalid','false'); show(irsSt()); return; } save(put(irsSt(),r)); });
  on('.iuse','click',e=>save(put(irsSt(),{k:e.currentTarget.dataset.k,v:+e.currentTarget.dataset.v})));
  on('.ijov','change',e=>save(put(irsSt(),{k:'jovem',v:+e.target.value})));
  on('.fgrp[data-g="irs"]','toggle',e=>{ S.irsDed=e.currentTarget.open; });
  on('#ireset','click',()=>{ const s=irsSt(); if(s.y) delete s.y[y]; save(s); });
  on('#icsv','click',()=>download(`irs-${y}.csv`,Irs.csv(run(irsSt())),'text/csv;charset=utf-8'));
  on('#icp,.itit','change',e=>{ const t=e.target, s=irsSt(); if(t.id==='icp') s.cp=+t.value; else if(t.classList.contains('itit')&&t.value){ S.irsTit=true; const T=s.titles||(s.titles={}); (T[t.dataset.k]||(T[t.dataset.k]={}))[t.dataset.f]=t.value; } else return; save(s); });
}
// página de um título: a posição, o preço, as operações e as vendas
function vTitulo(D,ws,secs,key){
  const x=secs.find(s=>s.key===key)||ws.flatMap(w=>invSecs(D,w).map(s=>({...s,w}))).find(s=>s.key===key);
  const back=`<button type="button" class="b setback" data-gos2="ativos" style="display:inline-flex">${ico('left')} Ativos</button>`;
  if(!x) return back+emptyBox('Título não encontrado','Este título já não aparece em nenhuma conta de investimento.','');
  wLoad();
  const w=seguido(symOf(x)), wi=(S.wMkt||{})[w?w.sym:symOf(x)]; if(!x.dg&&!w&&symOf(x)) loadOne(symOf(x));   // também se segue: os alvos aparecem no gráfico e editam-se aqui
  const mi=x.dg&&S.mkt&&S.mkt.items&&S.mkt.items[x.dg.isin], it=mi&&mi.prices&&mi.prices.length?{...mi,prices:Invest.adjusted(mi.prices,mi.splits)}:wi, k=(l,v,s,c)=>`<div class="kpi"><div class="l">${l}</div><div class="v ${c&&typeof c==='number'?cls(c):''}">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
  const tabs=assetTabs(symOf(x)); if(tabs&&ATAB_PATH[S.aTab]) return back+pageHead(esc(x.name),{sub:esc(symOf(x))})+tabs+(S.aTab==='aval'?vValor(symOf(x),x.name,it):S.aTab==='result'?vResult(symOf(x)):S.aTab==='acion'?vAcion(symOf(x),it,x.dg&&x.dg.isin):vContas(symOf(x),it));
  const ops=invOps(D,[x.w],x.key), sells=x.dg?D.inv.realized.filter(r=>r.isin===x.key):(x.ev||[]).map(e=>({date:e.date,pl:e.pl}));
  return back+pageHead(esc(x.name),{sub:[esc(x.w.a.name),x.dg?esc(x.dg.isin):'',x.dg&&S.settings.quotes[x.dg.isin]?esc(S.settings.quotes[x.dg.isin].sym||''):x.asset&&x.asset.sym?esc(x.asset.sym):''].filter(Boolean).join(' · '),act:w?segActs(w):symOf(x)?`<span data-sym="${esc(symOf(x))}" data-name="${esc(x.name)}"><button type="button" class="b wedit">Definir preços-alvo</button></span>`:''})+
  (tabs||'')+`<div class="grid">${k('Valor',x.open?(x.val!=null?eur(x.val):'sem preço'):'fechada',x.open?numFmt(x.qty,6)+' unidades':'')}${k('Preço',x.open&&x.price!=null?money(x.price,x.ccy):'–',x.open&&x.dg&&S.settings.quotes[x.dg.isin]?'a '+fdate(S.settings.quotes[x.dg.isin].date):'')}${k('Custo',x.open&&x.cost!=null?eur(x.cost):'–')}${k('L/P não realizado',x.unreal!=null?eur(x.unreal):'–',x.unreal!=null&&x.cost>0?pct(x.unreal/x.cost):'',x.unreal||0)}${k('L/P total',x.tot!=null?eur(x.tot):'–',x.pct!=null?pct(x.pct)+' do que compraste':'',x.tot||0)}</div>
  ${it&&it.prices&&it.prices.length>1?priceCard({...(w||{}),sym:it.symbol||symOf(x),name:x.name,ccy:it.currency},it,ops,ops.length?`<div class="mut" style="font-size:12px">${x.open?'O preço médio de compra é o das unidades que ainda tens':'O preço médio de compra é o da última vez que tiveste este título'}, sem comissões. O de venda conta todas as vendas.</div>`:''):''}
  ${w?targetCard(w,it):''}
  <div class="card"><h2>Operações</h2>${opsTable(ops,true)}</div>
  ${sells.length?`<div class="card"><h2>Vendas</h2><div class="tw"><table><thead><tr><th>Data</th>${x.dg?'<th class="n">Vendido</th><th class="n">Custo</th>':''}<th class="n">Lucro</th></tr></thead><tbody>${sells.map(s=>`<tr><td>${fdate(s.date)}</td>${x.dg?`<td class="n">${eur(toBase(s.proceeds,'EUR'))}</td><td class="n">${eur(toBase(s.cost,'EUR'))}</td>`:''}<td class="n ${cls(s.pl)}">${eur(x.dg?toBase(s.pl,'EUR'):s.pl)}</td></tr>`).join('')}</tbody></table></div></div>`:''}`;
}
function vPatGeral(D){
  const W=D.wallet, vis=W.filter(w=>!w.a.hidden), hid=W.filter(w=>w.a.hidden), tot=sum(vis,w=>w.val||0), G=g=>sum(vis,w=>w.byG[g]||0);
  const fc=foreignCcys(), quotable=(S.settings.assets||[]).some(x=>x.sym&&x.qsrc!=='none');
  if(!W.length) return pageHead('Património',{act:'<button class="b pri" id="accnew">'+ico('plus')+' Nova conta</button>'})+emptyBox('Ainda não há contas','Importa um extrato ou cria uma conta para veres aqui o teu património.','#goimp Importar extratos');
  // variação face ao início do período do gráfico
  const R=S.patR||'1A', d0=new Date(); if(R==='1A') d0.setFullYear(d0.getFullYear()-1); else if(R==='5A') d0.setFullYear(d0.getFullYear()-5); else d0.setFullYear(1900);
  const at=d=>sum(vis,w=>{ const x=w.at(d); return x.liq+x.inv+x.bens+x.div; }), first=walletFirst(D)||today(), st=isoD(d0)<first?first:isoD(d0), v0=at(st), dv=tot-v0;
  // anel com a composição (só os grupos positivos; as dívidas aparecem à parte)
  const pos=ACC_GROUPS.filter(([g])=>g!=='div'&&G(g)>0), ptot=sum(pos,([g])=>G(g))||1, ring=Anel.split(pos.map(([g,l])=>({id:g,name:l,v:G(g),col:GCOL[g]})),'Outros');
  const leg=`<div class="cleg anc">${ACC_GROUPS.filter(([g])=>G(g)).map(([g,l])=>`<span><i style="background:${GCOL[g]}"></i>${l} <b class="${g==='div'?'neg':''}">${eur(G(g),0)}</b>${G(g)>0&&g!=='div'?` <small>${pct(G(g)/ptot)}</small>`:''}</span>`).join('')}</div>`;
  const comp=pos.length?ringBox(ring,{mid:eur(ptot,0),sub:G('div')<0?'sem as dívidas':'no total',aria:'Como se divide o património',tip:ringTip},leg):leg;
  const group=([g,l])=>{ const L=groupAccs(vis,g); if(!L.length) return '';
    return `<div class="card alist"><div class="ch"><h2>${l}</h2><b class="${g==='div'?'neg':''}">${eur(G(g))}</b></div>${L.map(x=>accRow(x.w,x.v,x.part)).join('')}</div>`; };
  return pageHead('Visão geral',{sub:S.accMsg?esc(S.accMsg):'',act:'<button class="b pri" id="accnew">'+ico('plus')+' Nova conta</button>',
     more:quotable||fc.length?[{id:'accq',label:'Atualizar cotações',icon:'redo'}]:[]})+`
  <div class="card phero"><div class="ph1"><div><div class="l">Património líquido</div><div class="big"><b class="${cls(tot)}">${eur(tot,0)}</b><span class="${cls(dv)}">${dv>=0?'+':''}${eur(dv,0)}${v0>0?' · '+(dv>=0?'+':'')+pct(dv/v0):''} ${R==='all'?'desde o início':R==='5A'?'em 5 anos':'num ano'}</span></div></div>
   ${seg('Período do gráfico',[['1A','1 ano'],['5A','5 anos'],['all','Tudo']],R,'patr')}</div>
   ${patrimonyChart(D)}${comp}</div>
  ${marcosCard(D)}
  ${ACC_GROUPS.map(group).join('')}
  ${hid.length?`<details class="card alist"><summary class="mut">Arquivadas (fora do património): ${hid.length}</summary>${hid.map(w=>accRow(w)).join('')}</details>`:''}
  <details class="card help"><summary>Como funcionam os tipos de conta</summary><div class="mut">Cada conta tem um tipo: <b>Dinheiro</b> (o saldo dos movimentos), <b>Investimento</b> (as posições compradas e vendidas × cotação, mais o dinheiro parado, que podes passar para a liquidez em <a href="#/definicoes/investimentos">Definições › Investimentos</a>; se o saldo ficar negativo, é margem e conta nas dívidas), <b>Bem</b> (o valor que registas em datas) ou <b>Dívida</b> (o cartão de crédito vive de movimentos; os empréstimos do capital em dívida que registas). As dívidas contam como património negativo. O gráfico mostra o valor de todas as contas no fim de cada mês, na moeda base com os câmbios atuais.</div></details>`;
}
// marcos do património (contas em marcos.js): o cartão mostra o atual e o caminho até ao seguinte; ao tocar, abre a lista com as datas
const longDate=d=>pD(d).toLocaleDateString(LOC,{day:'numeric',month:'long',year:'numeric'});
function marcos(D){ if(D.marcos) return D.marcos; const vis=D.wallet.filter(w=>!w.a.hidden);
  return D.marcos=Marcos.calc(vis.map(w=>({name:w.a.name,at:d=>{ const x=w.at(d); return x.liq+x.inv+x.bens+x.div; }})),walletFirst(D),today(),r2(sum(vis,w=>w.val||0))); }
const marcoWhen=l=>l.start?(l.value?'Já lá estavas a ':'Desde ')+longDate(l.date):'Atingido a '+longDate(l.date);
const marcoTitle=m=>m.cur<0?'Abaixo de zero':m.levels[m.cur].name;
const marcoPct=m=>Math.floor(m.progress*100+1e-9)+'%';
function marcosCard(D){ const m=marcos(D); if(!m.first) return ''; const c=m.levels[m.cur], n=m.levels[m.next];
  return `<button type="button" class="card mkc" id="marcos" aria-haspopup="dialog"><span class="mkt">${ico('trophy')}</span><span class="mki"><b class="mks">${esc(marcoTitle(m))}</b><small class="mks">${c&&c.date?marcoWhen(c):'Marcos do património'}</small></span>
   ${n?`<span class="mkp"><small><span class="mks">Próximo: ${eur(n.value,0)}</span><b class="mks">${marcoPct(m)}</b></small><span class="mkb"><i class="mks" style="width:${(m.progress*100).toFixed(1)}%"></i></span></span>`:''}${ico('right')}</button>`; }
function openMarcos(){ const D=derive(), m=marcos(D), n=m.levels[m.next];
  const row=(l,i)=>{ const on=!!l.date, last=i===m.levels.length-1;
    return `<li class="${on?l.below?'on low':'on':''}"><span class="mkd">${on?ico('check'):''}</span><div><b>${esc(l.name)}</b><small>${eur(l.value,0)}</small>${on?`<small class="mkw">${marcoWhen(l)}${l.below?' · agora estás abaixo':''}</small>`:''}${l.joined.length?`<small>Nesse dia ${l.joined.length>1?'começaram':'começou'} a contar ${l.joined.map(esc).join(', ')}</small>`:''}</div>${last?'':`<span class="mkl"><i style="height:${(l.fill*100).toFixed(1)}%"></i></span>`}</li>`; };
  // sem o histórico de cotações, os investimentos da DEGIRO contam no passado pelo que custaram
  const noMkt=D.dg.length&&!S.mkt;
  const {m:box,q}=modal(`<div class="mkh"><span class="mkt">${ico('trophy')}</span><div><h2 class="mks">${esc(marcoTitle(m))}</h2><div class="mut mks">Património: ${eur(m.now,0)}</div></div></div>
   ${n?`<p class="mks">${m.cur<0?`Faltam ${eur(-m.now,0)} para chegares a zero.`:`Faltam ${eur(n.value-m.now,0)} para o próximo marco, ${esc(n.name)}.`}</p>
   <div class="mkg"><span class="mks">${esc(n.name)}</span><b class="mks">${marcoPct(m)}</b><span class="mkb"><i class="mks" style="width:${(m.progress*100).toFixed(1)}%"></i></span></div>`:'<p>Chegaste ao último marco.</p>'}
   <ol class="mkol mks">${m.levels.map(row).join('')}</ol>
   <p class="mut">Cada data é a do primeiro dia em que o património líquido chegou ao valor, segundo o que tens na app${m.first?`, que começa a ${longDate(m.first)}`:''}. Os câmbios são os atuais.${noMkt?(S.mktBusy?' As cotações ainda estão a chegar, e as datas podem mudar.':' Sem o histórico de cotações, os investimentos da DEGIRO contam no passado pelo que custaram.'):''}</p>
   <div class="row" style="justify-content:flex-end;margin:0"><button type="button" class="b" id="mkx">Fechar</button></div>`);
  box.classList.add('mkm'); const c=box.querySelector('.card'); c.setAttribute('role','dialog'); c.setAttribute('aria-modal','true'); c.setAttribute('aria-label','Marcos do património'); q('#mkx','click',closeModal); }
// uma linha por conta: abre a página da conta
function accRow(w,v=w.val,part){ const a=w.a, info=[part==='div'?'Margem: dinheiro emprestado pela corretora':part?'Dinheiro da conta de investimento':kindLabel(a)]; if(movBased(a)&&w.kind!=='invest') info.push(w.n+' movimentos'); if(a.ccy&&a.ccy!==BASE()) info.push(esc(a.ccy));
  return `<div class="arow patgo" data-acc="${esc(a.id)}" role="link" tabindex="0">${accChip(a)}<div class="an"><b>${esc(a.name)}</b><small>${info.join(' · ')}</small></div><b class="av ${cls(v)}">${w.noRate?'<span class="neg" title="Falta o câmbio">sem câmbio</span>':eur(v)}</b>${ico('right')}</div>`; }
// evolução do valor de uma conta, no fim de cada mês
function accSeries(D,w){
  const cur=today().slice(0,7), first=[w.rows[0]&&w.rows[0].date,...(S.settings.trades||[]).filter(t=>t.acc===w.a.id).map(t=>t.date),...(S.settings.vals||[]).filter(v=>v.acc===w.a.id).map(v=>v.date),isDegiroAcc(w.a)&&D.inv.series.length?D.inv.series[0].k+'-01':null].filter(d=>d&&d>'0000-12-31').sort()[0];
  if(!first) return [];
  let ks=monthsBetween(first.slice(0,7),cur); if(ks.length>120) ks=ks.slice(-120);
  let prev=null; return ks.map(k=>{ const o=w.at(k===cur?today():monthEnd(k)), v=Object.values(o).reduce((s,x)=>s+x,0), f=prev==null?0:v-prev; prev=v; return {k,v,f}; });
}
// ---------- Investimentos › Ativos: a watchlist (ativos que se seguem, com as cotações do Yahoo na moeda de cada um)
// junta-se às posições abertas e fechadas ----------
const wList=()=>Array.isArray(S.settings.watchlist)?S.settings.watchlist:(S.settings.watchlist=[]);
const wShown=()=>S.tab==='invs'&&/^(ativos$|super$|graf$|fund$|s:|t:|g:)/.test(S.sec.invs||'');
const seguido=sym=>sym?wList().find(w=>w.sym.toUpperCase()===sym.toUpperCase()):null;
// símbolo de uma posição: o do Yahoo na DEGIRO, o que se escreveu nos outros ativos
const symOf=x=>x.dg?(S.settings.quotes[x.dg.isin]||{}).sym||yOver(x.dg.isin):x.asset&&x.asset.sym||'';
const sgn=v=>v>0?'pos':v<0?'neg':'';
const chg=v=>v==null||!isFinite(v)?'–':(v>0?'+':v<0?'−':'')+pct(Math.abs(v));
async function loadWatch(force){
  const L=wList(); if(!S.dbOk||S.wBusy||!L.length) return;
  S.wBusy=true; S.wKey=L.map(w=>w.sym).join(','); S.wMsg='A obter cotações do Yahoo Finance…'; if(wShown()) render();
  try{
    const r=await api('market/watch',{method:'POST',body:{items:L.map(w=>({symbol:w.sym})),refresh:!!force}}), I=r.items||{};
    S.wMkt={...(S.wMkt||{}),...I};
    // o nome, a moeda e o preço do dia em que se acrescentou ficam guardados (o último vem do Yahoo na primeira vez)
    let changed=false;
    for(const w of wList()){ const it=I[w.sym]; if(!it||!it.prices||!it.prices.length) continue;
      if(it.currency&&w.ccy!==it.currency){ w.ccy=it.currency; changed=true; }
      if(!w.name&&it.name){ w.name=it.name; changed=true; }
      if(!(w.addedPx>0)){ w.addedPx=it.prices.at(-1)[1]; changed=true; } }
    if(changed) await saveSettings();
    const bad=L.filter(w=>!I[w.sym]||!I[w.sym].prices||!I[w.sym].prices.length), stale=L.filter(w=>I[w.sym]&&I[w.sym].stale);
    S.wMsg=(bad.length?'Sem preço: '+bad.map(w=>w.sym+(I[w.sym]&&I[w.sym].error?' ('+I[w.sym].error+')':'')).join(', ').slice(0,400)+'. ':'')
      +(stale.length?'O Yahoo não respondeu; a usar os últimos preços guardados para '+stale.map(w=>w.sym).join(', ')+'.':'');
  }catch(e){ S.wMsg='Não consegui obter cotações do Yahoo: '+e.message; }
  S.wBusy=false; if(wShown()) render();
}
// preços de um ativo da carteira registado à mão que não se segue (só para o gráfico da página dele)
async function loadOne(sym){
  const X=S.oneBusy=S.oneBusy||{}; if(!S.dbOk||X[sym]||(S.wMkt||{})[sym]) return; X[sym]=true;
  try{ const r=await api('market/watch',{method:'POST',body:{items:[{symbol:sym}]}}); S.wMkt={...(S.wMkt||{}),...(r.items||{})}; if(wShown()) render(); }catch(_){}
}
async function findWatch(q){
  q=String(q||'').trim(); S.wQ=q; if(!q) return;
  S.wRes={q,busy:true,quotes:[]}; render();
  try{ const r=await api('market/search?q='+encodeURIComponent(q)); S.wRes={q,quotes:r.quotes||[]}; }
  catch(e){ S.wRes={q,quotes:[],err:e.message}; }
  if(wShown()) render(); const i=$('#wq'); if(i) i.focus();
}
async function addWatch(sym,name){
  if(wList().some(w=>w.sym.toUpperCase()===sym.toUpperCase())) return toast('Já segues '+sym);
  wList().push({sym,name:String(name||'').slice(0,80),ccy:'',added:today(),addedPx:null});
  S.wRes=null; S.wQ=''; S.wAdd=false; await saveSettings(); render(); toast('Passaste a seguir '+sym); loadWatch(false);
}
// gráfico pequeno do último ano (só a linha)
function spark(prices){
  const from=rangeStart('1A','0000-01-01'), P=(prices||[]).filter(p=>p[0]>=from); if(P.length<2) return '';
  const W=110,H=28, mn=Math.min(...P.map(p=>p[1])), mx=Math.max(...P.map(p=>p[1])), r=(mx-mn)||1, k=Math.max(1,Math.ceil(P.length/110));
  const pts=P.filter((p,i)=>i%k===0||i===P.length-1).map((p,i,a)=>(W*i/(a.length-1)).toFixed(1)+','+(H-2-(H-4)*(p[1]-mn)/r).toFixed(1)).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" style="display:block"><polyline fill="none" stroke="${P.at(-1)[1]>=P[0][1]?'var(--good)':'var(--bad)'}" stroke-width="1.5" stroke-linejoin="round" points="${pts}"/></svg>`;
}
// compras e vendas de um ativo na moeda do gráfico (sem câmbio, a operação fica sem preço)
function chartTrades(ops,it){
  if(!ops||!ops.length) return null;
  const fx=(S.mkt&&S.mkt.fx)||{}, eurAt=(c,d)=>{ if(c==='EUR') return 1; let v=null; for(const p of (fx[c]&&fx[c].prices)||[]){ if(p[0]>d) break; v=p[1]; } return v; };
  const conv=o=>{ if(o.price==null) return null; let c=o.ccy||it.currency, p=o.price; if(c==='GBX'||c==='GBp'){ c='GBP'; p/=100; } if(c===it.currency) return p; const a=eurAt(c,o.date), b=eurAt(it.currency,o.date); return a&&b?p*a/b:null; };
  return Invest.tradeMarks(ops.map(o=>({date:o.date,qty:o.qty,price:conv(o)})),it.splits,ops.some(o=>o.acc&&isDegiroAcc(o.acc)));
}
// velas do Yahoo, pedidas só quando se abre o gráfico de um ativo
async function loadCandles(sym){
  const V=S.velas=S.velas||{}; if(V[sym]) return; V[sym]={busy:true};
  try{ V[sym]=await api('market/candles?symbol='+encodeURIComponent(sym)); }catch(e){ V[sym]={err:e.message}; }
  if(wShown()) render();
}
// cartão do preço: o gráfico (grafico.js) entra em #pgraf depois de a página estar desenhada, em mountChart
function priceCard(w,it,ops,foot=''){
  const has=it&&it.prices&&it.prices.length>1; S.pg=has?{w,it,ops}:null;
  if(!has) return `<div class="card"><h2>Preço</h2><div class="mut">${S.wBusy?'A obter cotações…':'Sem cotações. '+esc(S.wMsg||'')}</div></div>`;
  const C=(S.velas||{})[it.symbol||w.sym], note=!C||C.busy?'A obter as velas…':C.err?'Não consegui obter as velas, por isso o gráfico mostra só os fechos: '+esc(C.err):!C.has?'O Yahoo não tem velas para este ativo: o gráfico mostra só os fechos.':'';
  return `<div class="card pgc"><div id="pgraf"><div class="mut" style="padding:14px">A abrir o gráfico…</div></div>${note||foot?`<div class="pgf">${note?`<div class="mut" style="font-size:12px">${note}</div>`:''}${foot}</div>`:''}</div>`;
}
// dividendos e desdobramentos (vêm com as velas)
function chartEvents(V,ccy){ return {div:((V&&V.divs)||[]).map(([date,v])=>({date,text:`Dividendo de ${money(v,ccy,v<0.1?4:2)} por ação\nQuem comprou a partir de ${fdate(date)} já não o recebe`})),
  spl:((V&&V.splits)||[]).map(([date,r])=>({date,text:`Desdobramento a ${fdate(date)}\n${r>=1?numFmt(r,4)+' ações por cada uma':'1 ação por cada '+numFmt(1/r,4)}`}))}; }
// contas para o gráfico: os resultados e os valores por ação de cada dia. Ficam guardadas até mudarem as contas ou o câmbio
function chartCompany(sym,it){
  if(!hasContas(sym)) return {msg:'este ativo não tem contas'}; const us=secSym(sym); if(!us) return {msg:'falta o símbolo nos EUA, na aba «Contas» do ativo'};
  const f=facts(sym,it), C=(S.co||{})[us]; if(!f) return {msg:!C||C.busy?'a pedir as contas…':C.need?'falta o contacto para a SEC, na aba «Contas» do ativo':C.none?'sem contas na SEC':'não consegui obter as contas'};
  const c=S.chCo; if(c&&c.C===f.C&&c.fx===f.fx&&c.rate===f.rate&&c.it===it) return c.o;
  const Q=f.C.quarters.length?f.C.quarters:f.C.annual, days=new Map(), F=f.rate?Fund.perShareAt(f.C,it.splits,f.fx,f.own,today()):null, L=Q.map(r=>Fund.derive(r,it.splits));
  const res=L.map((r,i)=>{ if(!r.out) return null; const p=L.find(x=>Math.abs((Date.parse(r.end)-Date.parse(x.end))/864e5-365)<=10), g=k=>p&&p[k]>0&&r[k]!=null?` (${chg(r[k]/p[k]-1)} num ano)`:'';
    return {date:r.out,text:[`Contas ${r.q?`do ${r.q}.º trimestre de ${r.y}`:`de ${r.y}`}, entregues a ${fdate(r.out)}`,r.eps!=null?`Lucro por ação: ${money(r.eps,f.C.ccy)}${g('eps')}`:'',r.rev!=null?`Receitas: ${bigN(r.rev)} ${f.C.ccy}${g('rev')}`:''].filter(Boolean).join('\n')}; }).filter(Boolean);
  const o={res,per:F?d=>{ if(!days.has(d)) days.set(d,F(d)); return days.get(d); }:null,msg:F?'':f.busy?'a obter o câmbio…':'sem câmbio para a moeda das contas'};
  if(F){ const fx=f.fx; o.known=Graf.known(f.C,it.splits,today()); o.q=f.C.quarters.length>0; o.rate=d=>{ if(!fx) return 1; let a=0, b=fx.length; while(a<b){ const m=(a+b)>>1; if(fx[m][0]<=d) a=m+1; else b=m; } return a?fx[a-1][1]:null; }; }
  S.chCo={C:f.C,fx:f.fx,rate:f.rate,it,o}; return o;
}
async function mountChart(){
  const host=$('#pgraf'), g=S.pg; if(!host||!g) return;
  if(!window.klinecharts){ try{ await loadScript(KLINE_URL); }catch(e){ if(host.isConnected) host.innerHTML=`<div class="warn" style="margin:14px">${esc(e.message)}</div>`; return; } if(!host.isConnected) return; }
  const {w,it,ops}=g, sym=it.symbol||w.sym, V=(S.velas||{})[sym]; if(!V) setTimeout(()=>loadCandles(sym),0);
  const ccy=it.currency||w.ccy, FV=factV(w,it), FA=factAt(w,it), days=new Map(), fa=d=>{ if(!FA) return null; if(!days.has(d)) days.set(d,FA(d)); return days.get(d); }, last=it.prices.at(-1)[1];
  Grafico.show(host,{sym,name:w.name||sym,candles:!!(V&&V.has),rows:Velas.merge(V&&V.has?V.rows:[],it.prices),trades:chartTrades(ops,it),added:w.added||'',
    // os alvos pelas contas (P/E, etc.) acompanham as contas: em cada dia, o múltiplo vezes o valor por ação que se conhecia
    targets:Invest.targetsOf(w).map(t=>({side:t.side,step:!!t.m,name:(t.side==='sell'?'Venda':'Compra')+(t.m?': '+Invest.metricRule(t):t.g?': '+chg(t.g/100)+' por ano':''),at:(d,now)=>Invest.targetAt(t,d,it.splits,t.m?(now?FV:fa(d)):null)})),
    trade:m=>`${m.side==='buy'?'Compra':'Venda'} a ${fdate(m.date)}${m.n>1?` (${m.n} operações)`:''}\n${S.hideV?'•••':numFmt(m.qty,6)} × ${m.price!=null?money(m.price,ccy)+'\nDesde então: '+chg(last/m.price-1):'preço desconhecido'}`,
    events:{...chartEvents(V,ccy),get ins(){ return insEvents(sym,it); }},company:()=>chartCompany(sym,it),
    intraday:iv=>api('market/intraday?symbol='+encodeURIComponent(sym)+'&interval='+iv),
    other:(s,iv)=>api(iv==='D'?'market/candles?symbol='+encodeURIComponent(s):'market/intraday?symbol='+encodeURIComponent(s)+'&interval='+iv),find:async q=>(await api('market/search?q='+encodeURIComponent(q))).quotes||[],
    peers:()=>superRows(derive()).L.map(r=>[r.sym,r.name]),own:()=>Graf.clean(S.settings.grafs).own,
    saved:S.settings.chart,save:o=>{ S.settings.chart=o; saveSettings(); },editTargets:()=>openWatch(w.sym,w.name),newTarget:t=>openWatch(w.sym,w.name,{side:t.side,px:String(t.px).replace('.',','),g:t.g?String(t.g).replace('.',','):''}),splitsAfter:d=>Invest.splitsAfter(it.splits,d),hidden:()=>!!S.hideV});
}
// ---------- Ferramentas › Super Gráfico: o gráfico de preço com a lista dos ativos ao lado ----------
// S.sg: { sym, name } do ativo escolhido, que pode não estar na lista (procurado no Yahoo)
try{ S.sg=JSON.parse(localStorage.getItem('mealheiro_super')||'null'); }catch(_){}
function pickSuper(sym,name){ S.sg={sym,name:name||sym}; try{ localStorage.setItem('mealheiro_super',JSON.stringify(S.sg)); }catch(_){} render(); }
function superRows(D){ const seen=new Set(), ws=invAccs().map(a=>D.wallet.find(w=>w.a.id===a.id)).filter(Boolean);
  // o mesmo ativo em duas contas é uma só linha
  return {ws,L:ativosRows(D,ws,null).filter(r=>{ const k=r.sym.toUpperCase(); if(!k||seen.has(k)) return false; seen.add(k); return true; })}; }
function vSuper(D){
  wLoad();
  const {ws,L}=superRows(D), q=S.sgRes, eq=(a,b)=>String(a).toUpperCase()===String(b).toUpperCase(); if(!S.sg&&L.length) S.sg={sym:L[0].sym,name:L[0].name};
  const cur=S.sg, r=cur&&(L.find(r=>eq(r.sym,cur.sym))||{sym:cur.sym,name:cur.name}), it=r&&(r.it||(S.wMkt||{})[r.sym]); if(r&&!it&&!r.w) loadOne(r.sym);
  const G=[['Em carteira',L.filter(r=>r.x&&r.x.open)],['Watchlist',L.filter(r=>!r.x)],['Vendidos',L.filter(r=>r.x&&!r.x.open)]].filter(g=>g[1].length);
  const row=x=>`<button type="button" class="sgr" data-sym="${esc(x.sym)}" data-name="${esc(x.name)}" data-q="${esc((x.name+' '+x.sym).toLowerCase())}" ${r&&eq(x.sym,r.sym)?'aria-current="true"':''}><span><b>${esc(x.sym)}</b><small>${esc(x.name)}</small></span><span class="n">${x.st?money(x.st.last,x.ccy):S.wBusy&&x.w?'…':'–'}<small class="${sgn(x.st&&x.st.day)}">${x.st?chg(x.st.day):''}</small></span></button>`;
  const found=!q?'':q.busy?'<div class="mut">A procurar…</div>':`<h3>No Yahoo</h3>${q.quotes.map(x=>`<button type="button" class="sgr" data-sym="${esc(x.symbol)}" data-name="${esc(x.name)}"><span><b>${esc(x.symbol)}</b><small>${esc(x.name)}</small></span><span class="n"><small>${esc(x.exchange)}</small></span></button>`).join('')||`<div class="mut">${q.err?esc(q.err):'O Yahoo não encontrou nada com esse texto.'}</div>`}`;
  const list=`<aside class="card sgl" aria-label="Ativos"><form id="sgf"><input type="search" id="sgq" value="${esc(S.sgQ||'')}" placeholder="Filtrar ou procurar" aria-label="Filtrar a lista, ou procurar no Yahoo com Enter" autocomplete="off" enterkeyhint="search"></form><div class="sgs" id="sgs">${found}${G.map(([t,l])=>`<section><h3>${t}</h3>${l.map(row).join('')}</section>`).join('')||(q?'':'<div class="mut">Ainda não tens nem segues nenhum ativo. Escreve um nome ou símbolo e carrega em Enter.</div>')}<div class="mut" id="sgn" hidden>Não está na tua lista. Carrega em Enter para procurar no Yahoo.</div></div></aside>`;
  if(!r){ S.pg=null; return `<div class="sg"><div class="card"><h2>Super Gráfico</h2><div class="mut">Escolhe um ativo na lista para ver o gráfico.</div></div>${list}</div>`; }
  const st=it&&it.prices&&Invest.watchStats(it.prices,today()), w=r.w||{sym:r.sym,name:r.name}, ccy=(it&&it.currency)||r.ccy, busy=S.wBusy||(!it&&S.oneBusy&&S.oneBusy[r.sym]);
  const page=r.x?'t:'+r.x.key:r.w?'s:'+r.w.sym:'';
  const top=`<div class="sgh"><h2>${esc(r.name)}</h2><span class="mut">${esc(r.sym)}</span>${st?`<b>${money(st.last,ccy)}</b><span class="${sgn(st.day)}">${chg(st.day)}</span>`:''}<span class="sp"></span>${page?`<button type="button" class="b sgpage" data-go="${esc(page)}">Página do ativo</button>`:`<button type="button" class="b wadd" data-sym="${esc(r.sym)}" data-name="${esc(r.name)}">${ico('plus')} Seguir</button>`}</div>`;
  const err=it&&it.error&&!(it.prices||[]).length;
  return `<div class="sg"><div class="sgm">${top}${it&&it.prices&&it.prices.length>1?priceCard({...w,sym:it.symbol||r.sym,name:r.name,ccy},it,r.x?invOps(D,ws,r.x.key):null):`<div class="card"><div class="mut">${err?'Sem cotações para este ativo: '+esc(it.error):busy?'A obter cotações…':'Sem cotações para este ativo.'}</div></div>`}</div>${list}</div>`;
}
function bindSuper(on){
  if(S.sec.invs!=='super') return;
  const filt=()=>{ const v=(S.sgQ||'').trim().toLowerCase(), box=$('#sgs'); if(!box) return; let n=0; box.querySelectorAll('section').forEach(g=>{ let k=0; g.querySelectorAll('.sgr').forEach(b=>{ const ok=b.dataset.q.includes(v); b.hidden=!ok; if(ok) k++; }); g.hidden=!k; n+=k; }); $('#sgn').hidden=!!n||!v||!!S.sgRes; };
  filt(); const box=$('#sgs'); if(box&&S.sgY) box.scrollTop=S.sgY;
  // a página volta a desenhar-se quando chegam os preços: o foco fica no ativo escolhido
  const focus=()=>{ const b=document.querySelector('.sgr[aria-current]'); if(b) b.focus({preventScroll:true}); }; if(S.sgF&&document.activeElement===document.body) focus();
  on('.sgl','focusin',e=>{ S.sgF=e.target.classList.contains('sgr'); }); on('.sgm','pointerdown',()=>{ S.sgF=false; });
  on('#sgs','scroll',e=>{ S.sgY=e.currentTarget.scrollTop; });
  on('#sgq','input',e=>{ S.sgQ=e.target.value; if(S.sgRes&&!S.sgQ){ S.sgRes=null; render(); const i=$('#sgq'); if(i) i.focus(); return; } filt(); });
  on('#sgf','submit',async e=>{ e.preventDefault(); const q=$('#sgq').value.trim(); if(!q) return; S.sgQ=q; S.sgRes={q,busy:true,quotes:[]}; S.sgY=0; render(); let R;
    try{ R={q,quotes:(await api('market/search?q='+encodeURIComponent(q))).quotes||[]}; }catch(x){ R={q,quotes:[],err:x.message}; }
    if(!S.sgRes||S.sgRes.q!==q) return; S.sgRes=R; if(S.sec.invs==='super'&&wShown()){ render(); const i=$('#sgq'); if(i) i.focus(); } });
  on('.sgr','click',e=>{ const d=e.currentTarget.dataset; S.sgRes=null; S.sgQ=''; S.sgF=true; pickSuper(d.sym,d.name); focus();
    // no telemóvel a lista está por baixo: volta-se ao gráfico
    if(innerWidth<=1000) scrollTo({top:0,behavior:'smooth'}); });
  // setas para cima e para baixo passam de ativo em ativo
  on('#sgs','keydown',e=>{ const k=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0; if(!k||!e.target.classList.contains('sgr')) return; e.preventDefault(); const B=[...$('#sgs').querySelectorAll('.sgr:not([hidden])')], b=B[B.indexOf(e.target)+k]; if(b){ b.scrollIntoView({block:'nearest'}); b.click(); } });
  on('.sgpage','click',e=>go('invs',e.currentTarget.dataset.go));
}
const segActs=w=>`<span data-sym="${esc(w.sym)}" class="row" style="margin:0;gap:8px"><button type="button" class="b wedit">Editar alvos e nota</button><button type="button" class="b wdel">Deixar de seguir</button></span>`;
const wLoad=()=>{ const L=wList(); if(L.length&&!S.wBusy&&S.wKey!==L.map(w=>w.sym).join(',')) setTimeout(()=>loadWatch(false),0); };
const AFILT=[['all','Todos'],['open','Em carteira'],['watch','Watchlist'],['closed','Vendidos']];
// uma linha por ativo: a posição (x), a entrada na watchlist (w) ou as duas quando o símbolo é o mesmo
function ativosRows(D,sel,one){
  const M=S.wMkt||{}, td=today(), used=new Set();
  const R=sel.flatMap(wl=>invSecs(D,wl).map(x=>({...x,acc:wl.a}))).map(x=>{ const m=x.dg&&S.mkt&&S.mkt.items&&S.mkt.items[x.dg.isin], sym=symOf(x)||m&&m.symbol||'', w=seguido(sym), W=M[w?w.sym:sym]; if(w) used.add(w.sym);
    // a carteira traz os preços desde a primeira compra; se já se pediram os 5 anos, ficam esses
    const own=m&&m.prices&&m.prices.length?{...m,prices:Invest.adjusted(m.prices,m.splits)}:null, it=W&&W.prices&&W.prices.length>(own?own.prices.length:0)?W:own||W; return {x,w,it,name:x.name,sym}; });
  R.sort((a,b)=>b.x.open-a.x.open||(b.x.val||0)-(a.x.val||0)||a.name.localeCompare(b.name));
  // com uma conta escolhida só aparecem os ativos dela
  const W=one?[]:wList().filter(w=>!used.has(w.sym)).map(w=>({w,it:M[w.sym],name:w.name||w.sym,sym:w.sym})), i=R.findIndex(r=>!r.x.open);
  R.splice(i<0?R.length:i,0,...W);
  for(const r of R){ r.st=r.it&&Invest.watchStats(r.it.prices,td); r.ccy=(r.it&&r.it.currency)||(r.w?r.w.ccy:r.x.ccy); r.tg=r.w&&Invest.targetState(r.w,r.st&&r.st.last,r.it&&r.it.splits,td,factV(r.w,r.it)); }
  return R;
}
const targetRule=(t,ccy)=>t.m?esc(Invest.metricRule(t))+(t.now==null?' <span class="mut">(faltam as contas)</span>':Invest.isPct(t.m)?'':` × ${money(t.now/t.x,ccy)} de ${{pe:'lucro',pfcf:'fluxo livre',ps:'vendas'}[t.m]} por ação`):t.g?`${money(t.px,ccy)} em ${fdate(t.date)}, ${chg(t.g/100)} por ano`:'preço fixo'+(t.date?' desde '+fdate(t.date):'');
// cartão com os preços-alvo de um ativo que se segue
function targetCard(w,it){
  const st=it&&Invest.watchStats(it.prices,today()), ccy=(it&&it.currency)||w.ccy, T=Invest.targetState(w,st&&st.last,it&&it.splits,today(),factV(w,it));
  if(!T.list.length) return `<div class="card"><h2>Preços-alvo</h2><div class="mut">Ainda não definiste a que preço queres comprar ou vender. <button type="button" class="lk wedit" data-sym="${esc(w.sym)}">Definir preços-alvo</button></div></div>`;
  return `<div class="card"><h2>Preços-alvo${zonePill(T)}</h2><div class="tw"><table class="ativos"><thead><tr><th>Tipo</th><th class="n">Hoje</th><th class="n">Falta</th><th>Regra</th></tr></thead><tbody>${T.list.map(t=>`<tr ${opn('alvo',w.sym,1)}><td><button type="button" class="mopen il">${t.side==='sell'?'Venda':'Compra'}</button></td><td class="n"><b>${t.now==null?'–':money(t.now,ccy)}</b></td><td class="n">${t.hit?'atingido':chg(t.dist)}</td><td style="white-space:normal">${targetRule(t,ccy)}</td></tr>`).join('')}</tbody></table></div>
   <div class="mut" style="font-size:12px">A compra é atingida quando o preço desce até ao alvo e a venda quando sobe até lá.</div></div>`;
}
function vAtivos(D,ws){
  wLoad();
  const one=S.invAcc?ws.find(w=>w.a.id===S.invAcc):null; if(S.invAcc&&!one) S.invAcc='';
  const all=ativosRows(D,one?[one]:ws,one), is={all:()=>true,open:r=>r.x&&r.x.open,watch:r=>r.w,closed:r=>r.x&&!r.x.open}, f=is[S.aF]?S.aF:'all', L=all.filter(is[f]);
  const add=S.wAdd||S.wRes||!all.length, totV=sum(all,r=>r.x&&r.x.open?r.x.val||0:0);
  const none={all:'Ainda não tens nem segues nenhum ativo. Importa as operações da tua corretora ou procura um ativo para seguir.',open:'Sem posições abertas.',watch:one?'A watchlist não pertence a nenhuma conta. Tira o filtro da conta para a veres.':'Ainda não segues nenhum ativo. Usa «Seguir outro».',closed:'Ainda não vendeste nenhum ativo por completo.'}[f];
  return `<div class="fbar movf"><label class="srch">${ico('search')}<input type="search" id="aq" placeholder="Nome, símbolo ou ISIN" value="${esc(S.aQ||'')}" aria-label="Procurar nos teus ativos"></label>${ws.length>1?fpill('invacc','Conta',S.invAcc||'',ws.map(w=>[w.a.id,w.a.name])):''}<button type="button" class="b" id="wref" ${S.wBusy||S.mktBusy||!all.length?'disabled':''}>${S.wBusy||S.mktBusy?'A atualizar…':'Atualizar cotações'}</button><button type="button" class="b pri" id="wnew" aria-expanded="${!!add}">${ico('plus')} Seguir outro</button></div>
  ${alertsCard()}${add?`<div class="card"><h2>Seguir um ativo que não tens</h2><div class="mut" style="margin-bottom:8px">Ações, ETF, índices, cripto ou câmbios. Não conta para o teu património.</div>${watchSearch()}</div>`:''}
  <div class="fbar">${seg('Que ativos mostrar',AFILT.map(([k,l])=>[k,`${l} (${all.filter(is[k]).length})`]),f,'afilt')}</div>
  ${L.length?AT.table(all,L,f,{D,ws,one,totV}):`<div class="card"><div class="mut">${none}</div></div>`}
   ${S.wMsg?`<div class="mut" style="font-size:12px">${esc(S.wMsg)}</div>`:''}${D.inv.n&&S.qmsg?`<div class="mut" style="margin-top:4px;font-size:12px">${esc(S.qmsg)}</div>`:''}`;
}
// procurar no Yahoo um ativo para seguir
function watchSearch(){
  const R=S.wRes, rawOk=R&&/^[A-Z0-9.\-=^&]{1,25}$/.test(R.q)&&!seguido(R.q);
  const res=!R?'':R.busy?'<div class="mut">A procurar…</div>':`${R.err?`<div class="warn">${esc(R.err)}</div>`:''}
    ${R.quotes.length?`<div class="tw"><table><thead><tr><th>Símbolo</th><th>Nome</th><th>Bolsa</th><th>Tipo</th><th></th></tr></thead><tbody>${R.quotes.map(q=>`<tr><td><b>${esc(q.symbol)}</b></td><td>${esc(q.name)}</td><td>${esc(q.exchange)}</td><td>${esc(q.type)}</td>
      <td class="n">${seguido(q.symbol)?'<span class="mut">já segues</span>':`<button class="b pp wadd" data-sym="${esc(q.symbol)}" data-name="${esc(q.name)}">Seguir</button>`}</td></tr>`).join('')}</tbody></table></div>`:(R.err?'':'<div class="mut">O Yahoo não encontrou nada com esse texto.</div>')}
    ${rawOk&&!R.quotes.some(q=>q.symbol.toUpperCase()===R.q.toUpperCase())?`<div class="row" style="margin:8px 0 0"><span class="mut">Sabes o símbolo do Yahoo?</span><button class="b pp wadd" data-sym="${esc(R.q.trim())}" data-name="">Seguir «${esc(R.q.trim())}» tal como está</button></div>`:''}`;
  return `<form class="row" id="wform" style="margin-bottom:6px"><input id="wq" value="${esc(S.wQ||'')}" placeholder="Símbolo, ISIN ou nome (ex.: AAPL, VWCE.DE, BTC-EUR, IE00BK5BQT80)" aria-label="Ativo a procurar" style="flex:1;min-width:200px" autocomplete="off"><button class="b pri" type="submit">Procurar</button></form>${res}`;
}
// ---------- contas das empresas (SEC, o regulador americano; contas em public/fund.js) ----------
// cripto, câmbios, índices e futuros não têm contas
const hasContas=Fund.hasAccounts;
// símbolo nos EUA: o próprio, ou o que se escreveu para um ativo comprado noutra bolsa
const secSym=sym=>Fund.symbol(sym,S.settings.secMap);
const ATABS=[['geral','Resumo'],['contas','Contas'],['result','Resultados'],['aval','Avaliação'],['acion','Acionistas']], ATAB_PATH={contas:'/contas',result:'/resultados',aval:'/avaliacao',acion:'/acionistas'};
const assetTabs=sym=>hasContas(sym)?`<div class="fbar">${seg('Página do ativo',ATABS,ATAB_PATH[S.aTab]?S.aTab:'geral','atab')}</div>`:'';
async function loadCompany(k){ S.co=S.co||{}; if(S.co[k]) return; S.co[k]={busy:true}; try{ S.co[k]=await api('company?symbol='+encodeURIComponent(k)); }catch(e){ S.co[k]={err:e.message}; } if(wShown()) render(); }
// contas, últimos 12 meses e câmbio para a moeda da cotação; pede o que faltar. V: valores por ação para os alvos por métrica
async function loadFx(a,b){ const F=S.fxs=S.fxs||{}, k=a+b; if(F[k]) return; F[k]={busy:true}; try{ F[k]={L:(await api(`market/fx?from=${a}&to=${b}`)).prices}; }catch(e){ F[k]={err:e.message}; } if(wShown()) render(); }
function facts(sym,it){
  if(!hasContas(sym)) return null; const us=secSym(sym); if(!us) return null;
  const C=(S.co||{})[us]; if(!C){ setTimeout(()=>loadCompany(us),0); return null; } if(!C.annual) return null;
  const T=Fund.ttm(C,it&&it.splits), own=(S.settings.dcf||{})[us], ccy=it&&it.currency; let rate=null, fx=null, busy=false;
  if(ccy===C.ccy) rate=1; else if(ccy){ const x=(S.fxs||{})[C.ccy+ccy]; if(!x) setTimeout(()=>loadFx(C.ccy,ccy),0); busy=!x||!!x.busy; if(x&&x.L&&x.L.length){ fx=x.L; rate=fx.at(-1)[1]; } }
  return {C,us,T,own,rate,fx,busy,V:rate?Fund.perShare(C,it.splits,rate,own,it.prices,fx):null};
}
// só vai buscar contas se houver algum alvo por métrica
const factV=(w,it)=>{ if(!it||!Invest.targetsOf(w).some(t=>t.m)) return null; const f=facts(w.sym,it); return f&&f.V; };
// valores por ação em cada dia, com as contas que se conheciam então (para as linhas dos alvos no gráfico)
const factAt=(w,it)=>{ if(!factV(w,it)) return null; const f=facts(w.sym,it); return Fund.perShareAt(f.C,it.splits,f.fx,f.own,today(),it.prices); };
const bigN=v=>{ if(v==null) return '–'; const a=Math.abs(v), [d,u]=a>=1e9?[1e9,' mil M']:a>=1e6?[1e6,' M']:[1,'']; return numFmt(v/d,a/d>=100||d===1?0:a/d>=10?1:2)+u; };
// barras com valores negativos para baixo da linha
function finBars(title,rows,k,lab,ccy){
  const L=rows.filter(r=>r[k]!=null); if(!L.length) return ''; const CG=rows.filter(r=>r.q===rows.at(-1).q), g=Fund.cagr(CG,k), W=300,H=140,T=6,B=18, mx=Math.max(0,...L.map(r=>r[k])), mn=Math.min(0,...L.map(r=>r[k])), rng=(mx-mn)||1, Y=v=>T+(H-T-B)*(mx-v)/rng, bw=W/rows.length;
  const every=Math.ceil(rows.length/6);
  return `<div class="card finb"><h2>${title}</h2><div><b>${bigN(L.at(-1)[k])}</b> <span class="mut" style="font-size:12px">${esc(lab(L.at(-1)))}${g==null?'':' · '+chg(g)+' por ano desde '+esc(lab(CG[0]))}</span></div><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${title}: ${esc(rows.map(r=>lab(r)+' '+bigN(r[k])).join(', '))}">
   ${rows.map((r,i)=>{ const v=r[k], x=i*bw, last=i===rows.length-1; return `${v==null?'':`<rect x="${(x+bw*.14).toFixed(1)}" width="${(bw*.72).toFixed(1)}" y="${Math.min(Y(v),Y(0)).toFixed(1)}" height="${Math.max(1,Math.abs(Y(v)-Y(0))).toFixed(1)}" rx="2" fill="${v<0?'var(--bad)':'var(--s1)'}" pointer-events="none"/>`}${(rows.length-1-i)%every===0?`<text x="${(last&&bw<30?W:x+bw/2).toFixed(1)}" y="${H-4}" text-anchor="${last&&bw<30?'end':'middle'}">${esc(lab(r))}</text>`:''}<rect x="${x.toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H}" fill="transparent" data-tip="${esc(lab(r)+'\n'+(v==null?'sem dados':bigN(v)+' '+ccy))}"/>`; }).join('')}
   <line class="gl" x1="0" x2="${W}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}"/></svg></div>`;
}
// o que mostrar enquanto não há contas (ou null, se as houver)
function contasGate(sym,R){
  const us=secSym(sym), C=R||us&&(S.co||{})[us]; if(us&&!C) setTimeout(()=>loadCompany(us),0);
  const pick=(t)=>`<div class="card"><h2>Contas da empresa</h2><p class="mut" style="margin-top:0">${t}</p><form class="row" id="secform" data-sym="${esc(sym)}" style="margin:0"><input id="secsym" value="${esc(us)}" placeholder="Símbolo nos EUA (ex.: AAPL)" aria-label="Símbolo nos EUA" style="width:200px" autocomplete="off"><button class="b pri" type="submit">Ver contas</button></form></div>`;
  if(!us) return pick(`As contas vêm da SEC, o regulador americano. Se esta empresa também está cotada nos EUA, escreve o símbolo que tem lá. ETF e empresas que só estão na Europa não têm contas aqui.`);
  if(!C||C.busy) return '<div class="card">A pedir as contas à SEC…</div>';
  if(C.need) return `<div class="card"><h2>Falta um contacto</h2><p class="mut" style="margin-top:0">A SEC dá as contas de graça, mas pede que cada programa diga quem é, com um email. O email fica neste servidor e segue só nos pedidos à SEC.</p>${C.admin?'<form class="row" id="secmail" style="margin:0"><input id="secct" type="email" placeholder="O teu email" aria-label="Email de contacto para a SEC" style="flex:1 1 220px" required><button class="b pri" type="submit">Guardar e ver contas</button></form>':'<p>Pede ao administrador deste servidor para o preencher nesta página.</p>'}</div>`;
  if(C.none) return pick(esc(C.none)+'. Se tiver outro símbolo nos EUA, escreve-o aqui.');
  if(C.err) return `<div class="card"><div class="warn">${esc(C.err)}</div><button type="button" class="b" id="secagain" data-k="${esc(us)}" style="margin-top:8px">Tentar outra vez</button></div>`;
  return null;
}
function vContas(sym,it){
  const gate=contasGate(sym); if(gate) return gate;
  const FX=facts(sym,it), us=secSym(sym), C=S.co[us];
  const q=S.finP==='q'&&C.quarters.length>0, n=S.finN||5, sp=it&&it.splits, all=(q?C.quarters:C.annual).map(r=>Fund.derive(r,sp)), rows=n===99?all:all.slice(-n*(q?4:1)), lab=r=>q?`${r.q?r.q+'T ':''}${String(r.y).slice(2)}`:String(r.y);
  const T=Fund.ttm(C,sp), st=it&&Invest.watchStats(it.prices,today()), same=st&&FX.rate>0, m=same?Fund.multiples(T,st.last/FX.rate):null, X=v=>v==null?'–':numFmt(v,1)+'×', P=v=>v==null?'–':pct(v), k=(l,v,s)=>`<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
  const per=q?'q':'a', GR=Graf.rows(C,sp,[],per), I=rows.map(r=>all.indexOf(r)), defs=Graf.defs(), val=k=>Graf.values(GR,k,defs,q), at=V=>I.map(i=>V[i]), CT=CTABS.slice(0,4).map(t=>[t[0],t[1],t[2].filter(g=>g!=='Avaliação')]), ct=CT.find(t=>t[0]===S.finG)||CT[0];
  const table=ctTable(rows,r=>lab(r),ctRows(ct[2],defs,k=>{ const v=at(val(k)); return {v,y:stYear({raw:v,f:defs[k].f},q?4:1)}; },rows,{un:'',grow:k=>at(Graf.yoy(GR,val(k),q?4:1))}),C.ccy);
  const why=!st?'Sem preço para calcular os múltiplos.':!same?FX.busy?'A obter o câmbio…':`Sem câmbio de ${esc(C.ccy)} para ${esc(it.currency)}: não dá para calcular os múltiplos.`:'';
  return `${m?`<div class="grid">${k('P/E',X(m.pe),'preço / lucro por ação')}${k('Preço / fluxo livre',X(m.pfcf),m.fcfy==null?'':'retorno de '+pct(m.fcfy))}${k('Preço / vendas',X(m.ps))}${k('Capitalização',bigN(m.cap),esc(C.ccy))}${k('Dinheiro − dívida',T.net==null?'–':bigN(T.net),esc(C.ccy))}</div>`:`<div class="mut" style="margin-bottom:12px">${why}</div>`}
  <div class="fbar" style="justify-content:space-between">${C.quarters.length?seg('Período',[['a','Anual'],['q','Trimestral']],q?'q':'a','finp'):'<span></span>'}${seg('Quanto mostrar',[['5','5 anos'],['10','10 anos'],['99','Tudo']],String(n),'finn')}</div>
  <div class="fin3">${finBars('Receitas',rows,'rev',lab,C.ccy)}${finBars('Lucro líquido',rows,'ni',lab,C.ccy)}${finBars('Fluxo de caixa livre',rows,'fcf',lab,C.ccy)}</div>
  <div class="card"><div class="stsegs" style="margin-top:0">${seg('Contas',CT.map(t=>[t[0],t[1]]),ct[0],'fing')}</div>${table}</div>
  <div class="mut" style="font-size:12px">${esc(C.name)}, em ${esc(C.ccy)}. Fonte: contas entregues à SEC (${esc(C.form)}).${m?` Múltiplos com o preço de ${fdate(st.date)} e ${T.ttm?'os últimos 12 meses, até '+fdate(T.end):'o último ano, até '+fdate(T.end)}.`:''}${C.form!=='10-K'?' Empresa estrangeira: se compras um ADR que não vale exatamente uma ação, os múltiplos não batem certo.':''}${C.stale?' A SEC não respondeu: são as últimas contas guardadas.':''} «–» quer dizer que a empresa não declarou esse valor com um nome conhecido. ${us!==sym.toUpperCase()?`Contas de ${esc(us)}. <button type="button" class="lk" id="secclear" data-sym="${esc(sym)}">Mudar</button>`:''}</div>`;
}
// ---------- resultados: documentos da SEC, slides e transcrição da conferência ----------
async function loadRes(k){ S.res=S.res||{}; if(S.res[k]) return; S.res[k]={busy:true}; try{ S.res[k]=await api('company/results?symbol='+encodeURIComponent(k)); }catch(e){ S.res[k]={err:e.message}; } if(wShown()) render(); }
async function loadDocs(k,acc){ S.rdocs=S.rdocs||{}; if(S.rdocs[acc]) return; S.rdocs[acc]={busy:true}; try{ S.rdocs[acc]=await api(`company/documents?symbol=${encodeURIComponent(k)}&acc=${acc}`); }catch(e){ S.rdocs[acc]={err:e.message}; } if(wShown()) render(); }
async function loadCall(k,q){ const T=S.calls=S.calls||{}, id=k+q; if(T[id]&&!T[id].err) return; T[id]={busy:true}; render(); try{ T[id]=await api(`company/transcript?symbol=${encodeURIComponent(k)}&quarter=${q}`); }catch(e){ T[id]={err:e.message}; } if(wShown()) render(); }
const DOCK={call:'Transcrição oficial',slides:'Slides',letter:'Carta aos acionistas',release:'Comunicado de resultados',other:'Anexo'};
function vResult(sym){
  const us=secSym(sym), R=us&&(S.res||{})[us]; if(us&&!R) setTimeout(()=>loadRes(us),0);
  const gate=us&&!R?'<div class="card">A pedir os resultados à SEC…</div>':contasGate(sym,R||{}); if(gate) return gate;
  if(!R.events.length) return '<div class="card">A SEC não tem apresentações de resultados desta empresa.</div>';
  const id=e=>e.y+'Q'+e.q, Q=[...new Set(R.events.map(id))], cur=Q.includes(S.resQ)?S.resQ:Q[0], ev=R.events.filter(e=>id(e)===cur), lab=q=>`${q.slice(5)}.º trimestre de ${q.slice(0,4)}`;
  const docs=ev.map(e=>{ const D=(S.rdocs||{})[e.acc]; if(!D) setTimeout(()=>loadDocs(us,e.acc),0); return !D||D.busy?'<div class="mut">A pedir os documentos…</div>':D.err?`<div class="warn">${esc(D.err)}</div>`:D.docs.map(d=>{ const k=e.acc+'/'+d.file, open=S.rdoc===k, src=`api/company/file/${encodeURIComponent(us)}/${k}`, t=DOCK[d.kind]||'Anexo';
    return `<button type="button" class="rdoc" data-k="${esc(k)}" aria-expanded="${open}"><b>${t}</b><span class="mut">${d.desc?esc(d.desc)+' · ':''}${fdate(e.date)}</span></button>${open?`<div class="rview">${/\.pdf$/i.test(d.file)?'':`<iframe src="${esc(src)}" title="${t}" sandbox="allow-same-origin allow-popups"></iframe>`}<div class="row" style="margin:8px 0"><a class="lk" href="${esc(src)}" target="_blank" rel="noopener">Abrir em ecrã inteiro</a><a class="lk" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">Ver no site da SEC</a></div></div>`:''}`; }).join(''); }).join('');
  const slides=ev.some(e=>(((S.rdocs||{})[e.acc]||{}).docs||[]).some(d=>d.kind==='slides')), ir=(S.settings.ir||{})[us], irOk=/^https:\/\//i.test(ir||'');
  const find='https://www.google.com/search?q='+encodeURIComponent(`${R.name} Q${cur.slice(5)} ${cur.slice(0,4)} earnings presentation slides investor relations`);
  const site=`<div style="margin-top:12px"><div class="mut" style="margin-bottom:6px">${slides?'':'Muitas empresas não entregam os slides à SEC e só os põem no próprio site. '}${irOk?'':'Guarda aqui a página de investidores da empresa para a abrires com um toque.'}</div>
   ${irOk&&!S.irEdit?`<div class="row" style="margin:0"><a class="lk" href="${esc(ir)}" target="_blank" rel="noopener noreferrer">Abrir a página de investidores</a><button type="button" class="b" id="iredit">Mudar</button><a class="lk" href="${esc(find)}" target="_blank" rel="noopener noreferrer">Procurar os slides</a></div>`
   :`<form class="row" id="irform" data-k="${esc(us)}" style="margin:0"><input id="irurl" type="url" value="${esc(ir||'')}" placeholder="https://" aria-label="Página de investidores" style="flex:1 1 220px"><button class="b pri" type="submit">Guardar</button><a class="lk" href="${esc(find)}" target="_blank" rel="noopener noreferrer">Procurar os slides</a></form>`}</div>`;
  const own=Fund.irDocs(S.settings.irDocs,us,cur), hasCall=own.some(x=>x.kind==='call');
  const pdfs=own.map(x=>{ const k='pdf/'+x.id, open=S.rdoc===k, src='api/company/pdf/'+x.id, t=DOCK[x.kind]||'Anexo';
    return `<button type="button" class="rdoc" data-k="${k}" aria-expanded="${open}"><b>${t}</b><span class="mut">PDF${x.name?' · '+esc(x.name):''}</span></button>${open?`<div class="rview"><div class="pdfv" data-id="${x.id}" role="document" aria-label="${t}"><div class="mut" style="padding:12px">A abrir o PDF…</div></div><div class="row" style="margin:8px 0"><a class="lk" href="${src}" target="_blank" rel="noopener">Abrir em ecrã inteiro</a>${/^https:\/\//i.test(x.url||'')?`<a class="lk" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Ver no site da empresa</a>`:''}<button type="button" class="lk" id="pdfdel" data-id="${x.id}" data-k="${esc(us)}" data-q="${cur}">Tirar daqui</button></div></div>`:''}`; }).join('');
  const add=S.pdfAdd?`<form id="pdfform" data-k="${esc(us)}" data-q="${cur}" style="margin-top:12px"><div class="mut" style="margin-bottom:6px">Cola a ligação do PDF no site da empresa ou escolhe um ficheiro. Fica guardado no servidor.</div><div class="row" style="margin:0"><select id="pdfkind" aria-label="Tipo de documento">${['call','slides','letter','release','other'].map(k=>`<option value="${k}" ${S.pdfKind===k?'selected':''}>${DOCK[k]}</option>`).join('')}</select><input id="pdfurl" type="url" placeholder="https://…pdf" aria-label="Ligação do PDF" style="flex:1 1 220px"><button class="b pri" type="submit" ${S.pdfBusy?'disabled':''}>${S.pdfBusy?'A guardar…':'Guardar'}</button><button type="button" class="b" id="pdffile" ${S.pdfBusy?'disabled':''}>Escolher ficheiro</button><button type="button" class="b" id="pdfcancel">Cancelar</button><input type="file" id="pdfinput" accept="application/pdf,.pdf" hidden></div></form>`
   :`<div class="row" style="margin:12px 0 0"><button type="button" class="b" id="pdfadd">Juntar PDF oficial</button></div>`;
  const T=(S.calls||{})[us+cur], kept=R.saved.includes(cur); if(kept&&!T) setTimeout(()=>loadCall(us,cur),0);
  const call=T&&T.busy||kept&&!T?'<div class="mut">A abrir a transcrição…</div>':T&&T.parts?`<div class="call">${T.parts.map(p=>`<p><b>${esc(p.who)}</b>${p.role?` <span class="mut">${esc(p.role)}</span>`:''}<br>${esc(p.text)}</p>`).join('')}</div><div class="mut" style="font-size:12px">Fonte: Alpha Vantage. Fica guardada no teu servidor.</div>`
   :!R.key||T&&T.need?`<p class="mut" style="margin-top:0">As transcrições vêm da Alpha Vantage. A chave é grátis, pede-se em <a href="https://www.alphavantage.co/support/#api-key" target="_blank" rel="noopener noreferrer">alphavantage.co</a> e dá 25 pedidos por dia.</p><form class="row" id="callkey" style="margin:0"><input type="password" id="callk" placeholder="Chave da Alpha Vantage" aria-label="Chave da Alpha Vantage" autocomplete="off" style="flex:1 1 220px" required><button class="b pri" type="submit">Guardar</button></form>`
   :`${T&&(T.err||T.none)?`<div class="warn" style="margin-bottom:8px">${esc(T.err||T.none)}</div>`:''}<div class="row" style="margin:0"><button type="button" class="b pri" id="callgo" data-k="${esc(us)}" data-q="${cur}">${T?'Tentar outra vez':'Ler a transcrição'}</button><span class="mut">Gasta 1 dos pedidos diários da Alpha Vantage. Depois fica guardada.</span></div>`;
  return `<div class="fbar"><select id="resq" aria-label="Trimestre">${Q.map(q=>`<option value="${q}" ${q===cur?'selected':''}>${lab(q)}</option>`).join('')}</select><span class="mut">Ano fiscal da empresa. Apresentados a ${ev.map(e=>fdate(e.date)).join(' e ')}.</span></div>
  <div class="card"><h2>Documentos e slides</h2>${pdfs}${docs}${add}${site}</div>
  <div class="card"><h2>Transcrição da conferência</h2>${hasCall&&!(T&&T.parts)?'<p class="mut" style="margin-top:0">Já tens a transcrição oficial deste trimestre em «Documentos e slides». Também a podes pedir à Alpha Vantage.</p>':''}${call}</div>`;
}
// ---------- insiders: compras e vendas de quem dirige a empresa (declarações à SEC, contas em insiders.js) ----------
// a primeira leitura de uma empresa pode demorar: o servidor responde com o que já leu e a página volta a perguntar
async function loadIns(k,more){
  const M=S.ins=S.ins||{}; if(M[k]&&!more) return; if(!more) M[k]={wait:true};
  try{ M[k]=await api('company/insiders?symbol='+encodeURIComponent(k)); }catch(e){ M[k]={...(more?M[k]:{}),busy:false,wait:false,err:e.message}; }
  const R=M[k]; if(R.busy&&R.tx) setTimeout(()=>{ if(S.ins&&S.ins[k]===R) loadIns(k,true); },1500);
  if(wShown()&&(!R.busy||S.aTab==='acion')) render();
}
const usd=v=>v==null?'–':Math.abs(v)>=1e6?bigN(v)+' US$':money(v,'USD',0);
const insQ=v=>Math.round(v).toLocaleString('pt-PT'), insRole=t=>Insiders.ROLES[t.role]||t.role, insKind=t=>t.k==='S'&&t.plan?'Venda planeada':t.k==='P'&&t.plan?'Compra planeada':Insiders.KINDS[t.k];
const insShare=t=>{ const s=Insiders.share(t); return s==null?(t.k==='P'&&t.after!=null?'Não tinha nenhuma':''):(t.k==='P'?`Aumentou ${pct(s)}`:`Vendeu ${pct(s)} do que tinha`); };
// marcas no gráfico do preço (camada «Insiders»): uma por dia, só compras e vendas em bolsa
function insEvents(sym,it){
  const us=hasContas(sym)&&secSym(sym); if(!us) return []; const R=(S.ins||{})[us]; if(!R){ setTimeout(()=>loadIns(us),0); return []; }
  const D=new Map(); for(const t of Insiders.adjust(R.tx||[],it.splits)) if(Insiders.market(t)) D.set(t.date,[...(D.get(t.date)||[]),t]);
  return [...D].map(([date,L])=>({date,color:L.some(t=>t.k==='P')?'good':L.some(t=>!t.plan)?'bad':'t2',text:[`Insiders a ${fdate(date)}`,...L.slice(0,4).map(t=>`${t.who}: ${insKind(t).toLowerCase()} de ${usd(Insiders.value(t))}`),L.length>4?`e mais ${L.length-4}`:''].filter(Boolean).join('\n')}));
}
function insChart(L,it,from){
  const P=((it&&it.prices)||[]).filter(p=>p[0]>=from); if(P.length<5) return '';
  const small=innerWidth<700, W=small?340:920, H=small?200:230, R=54, T=20, B=22, vs=P.map(p=>p[1]), mn=Math.min(...vs), mx=Math.max(...vs), g=(mx-mn||1)*.1, lo=mn-g, hi=mx+g, t0=Date.parse(P[0][0]), t1=Date.parse(P.at(-1)[0]), X=d=>(W-R)*(Date.parse(d)-t0)/(t1-t0||1), Y=v=>T+(H-T-B)*(hi-v)/(hi-lo);
  // um triângulo por dia e por tipo; o tamanho cresce com o dinheiro
  const G=new Map(); for(const t of L){ if(!Insiders.market(t)||t.date<P[0][0]) continue; const k=t.date+t.k+(t.plan?1:0), o=G.get(k)||{t,v:0,n:0,who:new Set()}; o.v+=Insiders.value(t)||0; o.n++; o.who.add(t.who); G.set(k,o); }
  const top=Math.max(1,...[...G.values()].map(o=>o.v)), at=d=>{ let v=P[0][1]; for(const p of P){ if(p[0]>d) break; v=p[1]; } return v; };
  const marks=[...G.values()].sort((a,b)=>b.v-a.v).map(o=>{ const buy=o.t.k==='P', r=4+Math.sqrt(o.v/top)*(small?5:7), x=Math.min(W-R,X(o.t.date)), y=Y(at(o.t.date))+(buy?5:-5), k=buy?1:-1, c=buy?'var(--good)':'var(--bad)';
    return `<path d="M${x.toFixed(1)} ${y.toFixed(1)}l${r.toFixed(1)} ${(k*r*1.5).toFixed(1)}h${(-2*r).toFixed(1)}z" fill="${o.t.plan?'var(--surface)':c}" stroke="${c}" stroke-width="1.5" data-tip="${esc(`${fdate(o.t.date)} · ${insKind(o.t)}\n${usd(o.v)}\n${[...o.who].slice(0,4).join(', ')}`)}"/>`; }).join('');
  const ccy=it.currency, line=v=>`<line class="gl" x1="0" x2="${W-R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text x="${W}" y="${(Y(v)+3.5).toFixed(1)}" text-anchor="end">${money(v,ccy,v<10?2:0)}</text>`;
  return `<div class="card"><h2>Preço e transações</h2><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Preço, com as compras e vendas de insiders marcadas">${[mn,(mn+mx)/2,mx].map(line).join('')}<path d="M${P.map(p=>X(p[0]).toFixed(1)+' '+Y(p[1]).toFixed(1)).join('L')}" fill="none" stroke="var(--t2)" stroke-width="1.8" stroke-linejoin="round"/>${marks}<text x="0" y="${H-4}">${fdate(P[0][0])}</text><text x="${W-R}" y="${H-4}" text-anchor="end">${fdate(P.at(-1)[0])}</text></svg>
   <div class="ileg"><span><i class="pos">▲</i>compra</span><span><i class="neg">▼</i>venda</span><span><i class="neg">▽</i>venda planeada</span><span>Quanto maior, mais dinheiro</span></div></div>`;
}
function vInsiders(sym,it){
  const us=secSym(sym), R=us&&(S.ins||{})[us]; if(us&&!R) setTimeout(()=>loadIns(us),0);
  if(us&&(!R||R.wait)) return '<div class="card">A pedir as declarações à SEC…</div>';
  if(!R||!R.tx){ const g=contasGate(sym,R||{}); if(g) return g; }
  const m=S.insM||12, from=Insiders.since(today(),m), A=Insiders.adjust(R.tx,it&&it.splits).filter(t=>t.date>=from), L=S.insA?A:A.filter(Insiders.market), T=Insiders.totals(A), n=S.insN||40, ppl=x=>`${x.n===1?'1 compra':`${x.n} compras`}, ${x.who===1?'1 pessoa':`${x.who} pessoas`}`, last=it&&it.currency==='USD'&&it.prices&&it.prices.length?it.prices.at(-1)[1]:null;
  const k=(l,v,s,c)=>`<div class="kpi"><div class="l">${l}</div><div class="v ${c||''}">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`, bit=(l,v)=>`<div><dt>${l}</dt><dd>${v}</dd></div>`;
  const note=R.busy?`<div class="warn">Primeira leitura desta empresa: faltam ${R.left} declarações. Vão aparecendo aqui e depois ficam guardadas.</div>`:R.stale||R.err?`<div class="warn">${esc(R.err||'A SEC não respondeu')}. ${R.left?`Faltam ${R.left} declarações, por isso os totais estão incompletos.`:'Estas são as últimas declarações guardadas.'} <button type="button" class="lk" id="secagain" data-k="${esc(us)}">Tentar outra vez</button></div>`:'';
  if(!R.read&&!R.busy) return note+`<div class="card"><h2>Sem declarações de insiders</h2><p class="mut" style="margin:0">Ninguém entregou à SEC compras ou vendas de ações desta empresa no último ano. É normal nas empresas europeias, canadianas e de outros países, em que os administradores declaram no país da empresa e não nos EUA.</p></div>`;
  const row=t=>{ const o=S.insO===t.id, b=Insiders.market(t), v=Insiders.value(t);
    return `<button type="button" class="itr" data-id="${esc(t.id)}" aria-expanded="${o}"><span class="w"><b>${esc(t.who)}</b><small>${esc(insRole(t))} · ${fdate(t.date)}</small></span><span class="k"><span class="itg ${t.k==='P'?'up':t.k==='S'&&!t.plan?'dn':''}">${insKind(t)}</span></span><span class="n"><b>${b&&v!=null?usd(v):insQ(t.q)+' ações'}</b><small>${b?insShare(t):t.up?'Recebeu':'Entregou'}</small></span></button>${o?`<div class="idet"><dl>${bit('Ações',insQ(t.q))}${t.p!=null?bit('Preço médio',money(t.p,'USD')):''}${t.after!=null?bit('Ficou com',insQ(t.after)+' ações'):''}${b&&t.p>0&&last?bit('Preço desde então',chg(last/t.p-1)):''}${bit('Entregue à SEC',fdate(t.filed))}</dl>
     <p>${t.plan?'Feita por um plano marcado com antecedência (10b5-1): diz pouco sobre o que a pessoa pensa hoje.':t.k==='P'?'Compra em bolsa, com dinheiro próprio.':t.k==='S'?'Venda em bolsa. A declaração não indica nenhum plano marcado com antecedência.':'Faz parte do pagamento em ações ou é uma passagem de ações. Não conta nos totais.'}</p><a class="lk" href="${esc(Insiders.link(R.cik,t))}" target="_blank" rel="noopener noreferrer">Ver a declaração na SEC</a></div>`:''}`; };
  return note+`<div class="fbar">${seg('Período',[['3','3 meses'],['6','6 meses'],['12','12 meses']],String(m),'insm')}</div>
  <div class="grid">${k('Compraram em bolsa',usd(T.buy.v),T.buy.n?ppl(T.buy):'Nenhuma compra',T.buy.v?'pos':'')}${k('Venderam em bolsa',usd(T.sell.v),T.sell.n===1?'1 venda':`${T.sell.n} vendas`)}${k('Vendas sem plano',usd(T.free.v),T.sell.v?pct(1-T.free.v/T.sell.v)+' das vendas já estavam marcadas':'')}</div>
  ${insChart(A,it,from)}
  <div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Transações</h2>${seg('O que mostrar',[['0','Compras e vendas'],['1','Tudo']],S.insA?'1':'0','insa')}</div>${L.slice(0,n).map(row).join('')||`<div class="mut">${A.length?'Sem compras nem vendas em bolsa neste período. Em «Tudo» estão as ações recebidas como pagamento e outras passagens.':'Sem transações neste período.'}</div>`}${L.length>n?`<button type="button" class="b" id="insmore" style="margin-top:10px">Mostrar mais (${L.length-n})</button>`:''}</div>
  <p class="mut" style="font-size:12px">Declarações à SEC (Form 4) de administradores, diretores e donos de mais de 10%, entregues até dois dias úteis depois. São factos, não uma recomendação.${R.bad?` Não consegui ler ${R.bad} delas.`:''}${R.at?' Vistas a '+fdate(new Date(R.at).toISOString().slice(0,10))+'.':''}</p>`;
}
function bindInsiders(on){
  const keep=()=>{ const y=scrollY; render(); scrollTo(0,y); }, tab=document.querySelector('.atab.on'); if(tab) tab.parentNode.scrollLeft=tab.offsetLeft-tab.parentNode.offsetLeft-60;   // no telemóvel as abas não cabem todas
  on('.insm','click',e=>{ S.insM=+e.currentTarget.dataset.v; S.insN=0; keep(); }); on('.insa','click',e=>{ S.insA=e.currentTarget.dataset.v==='1'; S.insN=0; keep(); });
  on('.itr','click',e=>{ const id=e.currentTarget.dataset.id; S.insO=S.insO===id?'':id; keep(); const el=document.querySelector(`.itr[data-id="${id}"]`); if(el) el.focus({preventScroll:true}); });
  on('#insmore','click',()=>{ S.insN=(S.insN||40)+60; keep(); });
}
// ---------- grandes investidores: carteiras entregues à SEC e quem tem mais de uma empresa (contas em fundos.js) ----------
// a aba Acionistas tem duas partes
const vAcion=(sym,it,isin)=>(secSym(sym)?`<div class="fbar">${seg('Acionistas',[['ins','Insiders'],['big','Grandes investidores']],S.acSec==='big'?'big':'ins','acs')}</div>`:'')+(S.acSec==='big'&&secSym(sym)?vBig(sym,isin):vInsiders(sym,it));
const seguidos=()=>Fundos.followed(S.settings);
// empresas que tenho (abertas) ou sigo, com o símbolo nos EUA e o ISIN quando se sabe → texto para o pedido
const mineKey=D=>[...new Set(superRows(D).L.filter(r=>hasContas(r.sym)&&secSym(r.sym)&&(!r.x||r.x.open||seguido(r.sym))).map(r=>secSym(r.sym)+(r.x&&r.x.dg?':'+r.x.dg.isin:'')))].sort().join(',');
const mySym=(D,us)=>(superRows(D).L.find(r=>secSym(r.sym)===us)||{}).sym||us;
// o servidor responde com o que já leu; enquanto faltar alguma coisa, volta-se a perguntar
async function loadPoll(M,k,url,show,more){
  if(M[k]&&!more) return; if(!more) M[k]={wait:true};
  try{ M[k]=await api(url); }catch(e){ M[k]={...(more?M[k]:{}),left:0,wait:false,err:e.message}; }
  const R=M[k]; if(R.left) setTimeout(()=>{ if(M[k]===R) loadPoll(M,k,url,show,true); },1500); if(show()){
    // quem está a escrever continua a escrever
    const y=scrollY, f=document.activeElement, id=f&&f.id, v=f&&f.value, at=id==='invq'||id==='topk'?f.selectionStart:null; render(); scrollTo(0,y); if(at!=null){ const el=document.getElementById(id); if(el){ el.value=v; el.focus({preventScroll:true}); el.setSelectionRange(at,at); } } }
}
const loadBig=(us,isin)=>loadPoll(S.big=S.big||{},us,`company/investors?symbol=${encodeURIComponent(us)}${isin?'&isin='+isin:''}`,()=>wShown()&&S.aTab==='acion');
const loadFnds=key=>{ if(S.fnds&&S.fnds.key===key) return; S.fnds={key}; loadPoll(S.fnds,'R','funds?mine='+encodeURIComponent(key),()=>S.tab==='invs'&&S.sec.invs==='fund'); };
const loadFnd=(cik,key)=>loadPoll(S.fnd=S.fnd||{},cik+key,`funds/one?cik=${cik}&mine=${encodeURIComponent(key)}`,()=>S.tab==='invs'&&S.sec.invs==='g:'+cik);
const fMove=(m,d,o)=>{ const t=(c,l)=>`<span class="itg ${o==='P'?'':c}">${l}</span>`; return m==='new'?t('up','Posição nova'):m==='out'?t('dn','Vendeu tudo'):m==='up'?t('up',d==null?'Reforçou':`Reforçou ${chg(d)}`):m==='down'?t('dn',d==null?'Reduziu':`Reduziu ${chg(d)}`):m==='same'?t('','Igual'):''; };
const FOPT={C:'Opções de compra',P:'Opções de venda',D:'Dívida'}, fShares=q=>q>=1e6?bigN(q)+' ações':insQ(q)+' ações';
const fRow=(w,sub,mv,n,sub2,act)=>`<div class="itr${act?'':' st'}" ${act||''}><span class="w"><b>${w}</b>${sub?`<small>${sub}</small>`:''}</span><span class="k">${mv}</span><span class="n"><b>${n}</b>${sub2?`<small>${sub2}</small>`:''}</span></div>`;
const quarterOf=p=>`${Math.ceil(+p.slice(5,7)/3)}.º trimestre de ${p.slice(0,4)}`;
const fBy=cik=>(Fundos.known(cik)||{}).by||'';
const secNeed=R=>contasGate('AAPL',R);   // o pedido do contacto, fora da página de uma empresa
function vBig(sym,isin){
  const us=secSym(sym), R=(S.big||{})[us]; if(!R) setTimeout(()=>loadBig(us,isin),0); if(!R||R.wait) return '<div class="card">A pedir as declarações à SEC…</div>';
  if(!R.funds){ const g=contasGate(sym,R); if(g) return g; }
  const own=seguidos(), W=R.funds.filter(f=>f.rows&&f.rows.length), none=R.funds.filter(f=>f.rows&&!f.rows.length), bad=R.funds.filter(f=>f.err), busy=R.funds.filter(f=>f.busy).length, five=R.five||{}, T=R.top&&R.top.list;
  const mine=W.flatMap(f=>f.rows.map(r=>fRow(esc(f.name),[esc(fBy(f.cik)),r.o?FOPT[r.o]:'',!r.o&&f.rows.filter(y=>!y.o).length>1?esc(r.t):''].filter(Boolean).join(' · '),fMove(r.m,r.d,r.o),r.q?usd(r.v):'–',r.q?r.w==null?insQ(r.q)+' ações':pct(r.w)+' da carteira':'Já não tem',opn('fundo',f.cik)))).join('');
  const perSet=[...new Set(R.funds.filter(f=>f.period).map(f=>f.period))].sort(), last=perSet.at(-1);
  const top=T?`<div class="fmix" role="img" aria-label="${T.mix.new} entraram, ${T.mix.up} reforçaram, ${T.mix.same} ficaram iguais, ${T.mix.down} reduziram, ${T.mix.out} saíram">${[['new','a'],['up','b'],['same','c'],['down','d'],['out','e']].map(([k,c])=>T.mix[k]?`<i class="${c}" style="flex:${T.mix[k]}"></i>`:'').join('')}</div><div class="ileg"><span>${insQ(T.mix.new)} entraram</span><span>${insQ(T.mix.up)} reforçaram</span><span>${insQ(T.mix.same)} iguais</span><span>${insQ(T.mix.down)} reduziram</span><span>${insQ(T.mix.out)} saíram</span></div>
    ${T.top.map(x=>fRow(esc(x.name),'',fMove(x.m,x.d),fShares(x.q),x.pct==null?'':pct(x.pct)+' da empresa')).join('')}<p class="mut" style="font-size:12px;margin-bottom:0">${insQ(T.n)} instituições a ${fdate(T.period)}. Fonte: Alpha Vantage. Fica guardada no teu servidor.</p>`:'';
  const ask=S.topBusy===us?'<div class="mut">A pedir a lista…</div>':!R.key?`<p class="mut" style="margin-top:0">Esta lista vem da Alpha Vantage. A chave é grátis, pede-se em <a href="https://www.alphavantage.co/support/#api-key" target="_blank" rel="noopener noreferrer">alphavantage.co</a> e dá 25 pedidos por dia.</p><form class="row" id="topkey" style="margin:0"><input type="password" id="topk" placeholder="Chave da Alpha Vantage" aria-label="Chave da Alpha Vantage" autocomplete="off" style="flex:1 1 220px" required><button class="b pri" type="submit">Guardar</button></form>`
    :`${R.topErr?`<div class="warn" style="margin-bottom:8px">${esc(R.topErr)}</div>`:''}${!T||R.top.old?`<div class="row" style="margin:${T?'12px 0 0':'0'}"><button type="button" class="b${T?'':' pri'}" id="topgo" data-k="${esc(us)}">${T?'Pedir a lista do novo trimestre':'Ver quem tem mais ações'}</button><span class="mut">Gasta 1 dos pedidos diários da Alpha Vantage. Depois fica guardada.</span></div>`:''}`;
  return `${R.err?`<div class="warn">${esc(R.err)}</div>`:''}<div class="card"><h2>Investidores que segues</h2>${mine}${busy?`<div class="mut">${busy===1?'A ler mais 1 carteira…':`A ler mais ${busy} carteiras…`}</div>`:''}${!own.length?'<p class="mut" style="margin-top:0">Ainda não segues nenhum investidor. Escolhe alguns para veres aqui quais têm esta empresa.</p>':!mine&&!busy?'<p class="mut" style="margin:0">Nenhum dos investidores que segues declarou ter esta empresa.</p>':none.length?`<div class="mut" style="margin-top:8px;font-size:13px">Não a têm: ${none.map(f=>esc(f.name)).join(', ')}.</div>`:''}${bad.length?`<div class="warn" style="margin-top:8px">${bad.map(f=>esc((own.find(x=>x.cik===f.cik)||{}).name||f.cik)+': '+esc(f.err)).join('. ')} <button type="button" class="lk" id="secagain" data-k="${esc(us)}">Tentar outra vez</button></div>`:''}<div class="row" style="margin:12px 0 0"><button type="button" class="b" data-o="go2fund" data-oid="fund">Escolher investidores</button></div></div>
  <div class="card"><h2>Mais de 5% da empresa</h2>${five.busy?'<div class="mut">A ler as declarações…</div>':five.err?`<div class="warn">${esc(five.err)}</div>`:(five.list||[]).map(x=>`<a class="itr" href="${esc(Fundos.link(R.cik,x.acc,x.doc))}" target="_blank" rel="noopener noreferrer"><span class="w"><b>${esc(Fundos.title(x.who))}${x.more?` +${x.more}`:''}</b><small>Declarado a ${fdate(x.date)}</small></span><span class="k"><span class="itg">${x.pct<5?'Desceu dos 5%':x.kind==='D'?'Pode querer influenciar':'Investimento passivo'}</span></span><span class="n"><b>${numFmt(x.pct,1)}%</b>${x.was==null?'':`<small>Antes ${numFmt(x.was,1)}%</small>`}</span></a>`).join('')||'<div class="mut">Sem declarações desde dezembro de 2024, quando a SEC passou a publicá-las num formato que a app consegue ler.</div>'}</div>
  <div class="card"><h2>Quem tem mais ações</h2>${top}${ask}</div>
  <p class="mut" style="font-size:12px">${last?`Carteiras a ${fdate(last)}. As próximas saem até ${fdate(Fundos.deadline(Fundos.nextQuarter(last)))}. `:''}Só mostram ações cotadas nos EUA e podem já ter mudado. Quem tem mais de 5% e pode querer influenciar a gestão entrega um 13D; quem só investe entrega um 13G. São factos, não uma recomendação.</p>`;
}
// Ferramentas › Insiders e fundos: os que sigo, sugestões e procura
function vFundos(D){
  const own=seguidos(), key=mineKey(D), F=S.fnds&&S.fnds.key===key?S.fnds.R:null; if(own.length&&!F) setTimeout(()=>loadFnds(key),0);
  if(F&&F.need) return secNeed(F); const by=new Map(((F&&F.funds)||[]).map(f=>[f.cik,f])), Q=S.fRes, has=c=>own.some(x=>x.cik===c), sug=Fundos.KNOWN.filter(k=>!has(k[0]));
  const add=(c,n,b)=>`<div class="srow"><div ${opn('fundo',c)}><b>${esc(n)}</b>${b?`<div class="mut">${esc(b)}</div>`:''}</div><button type="button" class="b fseg" data-c="${c}" data-n="${esc(n)}">${has(c)?'Deixar de seguir':'Seguir'}</button></div>`;
  return `<div class="card"><h2>Investidores que segues</h2>${F&&F.err?`<div class="warn">${esc(F.err)} <button type="button" class="lk" id="fagain">Tentar outra vez</button></div>`:''}${own.map(x=>{ const f=by.get(x.cik)||{}; return fRow(esc(f.name||x.name),f.err?`<span class="neg">${esc(f.err)}</span>`:f.period?[esc(fBy(f.cik)),usd(f.total)].filter(Boolean).join(' · '):'A ler a carteira…',f.period?`<span class="itg">${f.common===1?'1 em comum contigo':`${f.common} em comum contigo`}</span>`:'',f.period?pct(f.top):'–',f.period?'nas 5 maiores':'',opn('fundo',x.cik)); }).join('')||'<p class="mut" style="margin:0">Ainda não segues nenhum. Escolhe das sugestões ou procura pelo nome. Depois vês o que cada um comprou e vendeu, e quais têm as mesmas empresas que tu.</p>'}</div>
  <div class="card"><h2>Juntar um investidor</h2><form class="row" id="invform" style="margin:0"><input id="invq" type="search" value="${esc(S.fQ||'')}" placeholder="Nome do fundo ou da gestora" aria-label="Procurar investidor" style="flex:1 1 220px" autocomplete="off"><button class="b pri" type="submit">Procurar</button></form>
   ${!Q?'':Q.need?secNeed(Q):Q.busy?'<div class="mut" style="margin-top:10px">A procurar na SEC…</div>':Q.err?`<div class="warn" style="margin-top:10px">${esc(Q.err)}</div>`:`${Q.list.map(x=>add(x.cik,x.name,fBy(x.cik))).join('')||'<div class="mut" style="margin-top:10px">Nenhuma gestora com esse nome entregou a carteira à SEC nos últimos meses. Experimenta outra palavra do nome.</div>'}${Q.more?`<div class="mut" style="margin-top:8px">E mais ${Q.more}: escreve mais letras.</div>`:''}`}</div>
  ${sug.length?`<div class="card"><h2>Sugestões</h2>${sug.map(k=>add(...k)).join('')}</div>`:''}
  <p class="mut" style="font-size:12px">Quem gere mais de 100 milhões de dólares em ações dos EUA entrega a carteira à SEC até 45 dias depois de cada trimestre. Não inclui ações cotadas só fora dos EUA, dinheiro nem apostas na descida.</p>`;
}
// carteira de um investidor
function vFundo(D,cik){
  const back=`<button type="button" class="b setback" data-gos2="fund" style="display:inline-flex">${ico('left')} Insiders e fundos</button>`, key=mineKey(D), R=(S.fnd||{})[cik+key], x=seguidos().find(x=>x.cik===cik), k=Fundos.known(cik); if(!R) setTimeout(()=>loadFnd(cik,key),0);
  const nm=(R&&R.name)||(x&&x.name)||(k&&k.name)||'Investidor', follow=`<button type="button" class="b fseg" data-c="${cik}" data-n="${esc(nm)}">${x?'Deixar de seguir':'Seguir'}</button>`;
  if(!R||R.wait) return back+pageHead(esc(nm))+'<div class="card">A pedir a carteira à SEC…</div>'; if(R.need) return back+secNeed(R);
  if(!R.rows) return back+pageHead(esc(nm))+`<div class="card"><div class="warn">${esc(R.err||R.none||'Não consegui ler esta carteira')}</div><button type="button" class="b" id="fagain" style="margin-top:8px">Tentar outra vez</button></div>`;
  const kp=(l,v,s)=>`<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`, has=R.rows.filter(r=>r.q>0), com=new Set(has.filter(r=>r.mine).map(r=>r.mine)), old=R.period<Fundos.season(Date.now());
  const row=r=>fRow(esc(Fundos.title(r.n)),[r.sym?esc(r.sym):'',r.o?FOPT[r.o]:/\b(CL|CLASS|SER|PFD|ADR|ADS)\b/i.test(r.t)?esc(Fundos.title(r.t)):'',r.mine?`<b class="fmine">${seguido(mySym(D,r.mine))?'Também segues':'Também tens'}</b>`:''].filter(Boolean).join(' · '),fMove(r.m,r.d,r.o),r.q?r.w==null?usd(r.v):pct(r.w):'–',r.q?r.w==null?insQ(r.q)+' ações':usd(r.v):r.was?'Tinha '+usd(r.was):'Já não tem',r.mine?opn('sym',mySym(D,r.mine)):'');
  const mode=S.fMode||'mud', chgd=R.rows.filter(r=>r.m&&r.m!=='same'), size=r=>Math.max(r.v,r.was||0)*(r.m==='new'||r.m==='out'?1:Math.min(1,Math.abs(r.d||0)))*(r.o==='C'||r.o==='P'?.001:1), L=mode==='mud'?chgd.slice().sort((a,b)=>size(b)-size(a)):mode==='com'?R.rows.filter(r=>r.mine):has, n=S.fN||30, cnt=m=>R.rows.filter(r=>r.m===m).length;
  return back+pageHead(esc(nm),{sub:[esc(fBy(cik)),`carteira a ${fdate(R.period)}, entregue a ${fdate(R.filed)}`].filter(Boolean).join(' · '),act:follow})+`${R.stale?'<div class="warn">A SEC não respondeu: esta é a última carteira guardada.</div>':''}${old?`<div class="warn">Este investidor ainda não entregou a carteira do ${quarterOf(Fundos.season(Date.now()))}. Pode ter deixado de o fazer.</div>`:''}
  <div class="grid">${kp('Valor declarado',usd(R.total),`${has.length===1?'1 posição':`${insQ(has.length)} posições`}`)}${kp('Nas 5 maiores',pct(Fundos.top(R.rows)),'do valor declarado')}${kp('Em comum contigo',com.size,'empresas que tens ou segues')}</div>
  <div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${mode==='mud'?`O que mudou no ${quarterOf(R.period)}`:mode==='com'?'Em comum contigo':'Posições'}</h2>${seg('O que mostrar',[['mud','Mudanças'],['all','Todas'],['com','Em comum']],mode,'invmode')}</div>
   ${mode==='mud'&&R.prev?`<div class="mut" style="font-size:13px;margin-bottom:6px">Novas: ${cnt('new')}. Reforçadas: ${cnt('up')}. Reduzidas: ${cnt('down')}. Vendidas por inteiro: ${cnt('out')}.</div>`:''}
   ${L.slice(0,n).map(row).join('')||`<div class="mut">${mode==='mud'?R.prev?'Nada mudou neste trimestre.':'Falta a carteira do trimestre anterior, por isso não se sabe o que mudou.':mode==='com'?'Este investidor não declarou nenhuma das empresas que tens ou segues.':'A carteira declarada está vazia.'}</div>`}${L.length>n?`<button type="button" class="b" id="fmore" style="margin-top:10px">Mostrar mais (${L.length-n})</button>`:''}</div>
  <p class="mut" style="font-size:12px">Fotografia do último dia do trimestre: pode já ter mudado. Só traz ações e opções cotadas nos EUA. As opções não contam para os pesos. As mudanças comparam o número de ações, não o preço. ${`As próximas carteiras saem até ${fdate(Fundos.deadline(Fundos.nextQuarter(R.period)))}. `}<a class="lk" href="${esc(Fundos.link(cik,R.acc))}" target="_blank" rel="noopener noreferrer">Ver a entrega na SEC</a></p>`;
}
function bindFundos(on){
  const keep=()=>{ const y=scrollY; render(); scrollTo(0,y); };
  on('.acs','click',e=>{ S.acSec=e.currentTarget.dataset.v; keep(); });
  on('.fseg','click',async e=>{ const c=+e.currentTarget.dataset.c, L=seguidos(); S.settings.fundos=L.some(x=>x.cik===c)?L.filter(x=>x.cik!==c):[...L,{cik:c,name:e.currentTarget.dataset.n}]; if(S.settings.fundos.length>40){ S.settings.fundos=L; return toast('Podes seguir até 40 investidores'); } S.fnds=null; S.big={}; await saveSettings(); keep(); });
  on('#invq','input',e=>{ S.fQ=e.target.value; });
  on('#invform','submit',async e=>{ e.preventDefault(); const q=S.fQ=$('#invq').value.trim(); if(q.length<2) return toast('Escreve pelo menos duas letras'); const X=S.fRes={busy:true}; keep(); let r; try{ r=await api('funds/search?q='+encodeURIComponent(q)); }catch(x){ r={err:x.message}; } if(S.fRes!==X) return; S.fRes=r; if(S.tab==='invs'&&S.sec.invs==='fund') keep(); });
  on('#fagain','click',()=>{ S.fnds=null; S.fnd={}; render(); });
  on('.invmode','click',e=>{ S.fMode=e.currentTarget.dataset.v; S.fN=0; keep(); }); on('#fmore','click',()=>{ S.fN=(S.fN||30)+60; keep(); });
  on('#topgo','click',async e=>{ const k=e.currentTarget.dataset.k; S.topBusy=k; keep(); let r; try{ r=await api('company/holders?symbol='+encodeURIComponent(k)); }catch(x){ r={err:x.message}; } S.topBusy=''; const R=(S.big||{})[k]; if(R){ R.topErr=r.err||r.none||''; if(r.need) R.key=false; else if(r.list) R.top=r; } if(wShown()) keep(); });
  on('#topkey','submit',async e=>{ e.preventDefault(); S.settings.avKey=$('#topk').value.trim(); await saveSettings(); S.big={}; render(); });
}
// PDF desenhado pela app (pdf.js): os browsers de telemóvel não mostram PDF dentro de uma página
async function drawPdf(el){
  try{
    const id=el.dataset.id, url=el.dataset.src||'api/company/pdf/'+id, P=S.pdfs=S.pdfs||{}, lib=await pdfLib(); P[id]=P[id]||lib.getDocument({url,useWorkerFetch:false,isEvalSupported:false}).promise.catch(e=>{ delete P[id]; throw e; });
    const pdf=await P[id], first=(await pdf.getPage(1)).getViewport({scale:1}); if(!el.isConnected) return; el.innerHTML='';
    const io=new IntersectionObserver(L=>L.forEach(async x=>{ if(!x.isIntersecting) return; const c=x.target; io.unobserve(c); try{ const pg=await pdf.getPage(+c.dataset.p), b=pg.getViewport({scale:1}), v=pg.getViewport({scale:Math.min(2,devicePixelRatio||1)*c.clientWidth/b.width}); c.style.aspectRatio=b.width+'/'+b.height; c.width=v.width; c.height=v.height; await pg.render({canvasContext:c.getContext('2d'),viewport:v}).promise; }catch(e){ console.warn('PDF',e); } }),{root:el,rootMargin:'600px'});
    for(let i=1;i<=pdf.numPages;i++){ const c=document.createElement('canvas'); c.dataset.p=i; c.style.aspectRatio=first.width+'/'+first.height; c.setAttribute('role','img'); c.setAttribute('aria-label',`Página ${i} de ${pdf.numPages}`); el.appendChild(c); io.observe(c); }
  }catch(e){ if(el.isConnected) el.innerHTML='<div class="warn">Não consegui abrir o PDF aqui. Experimenta «Abrir em ecrã inteiro», ou tira-o e volta a juntá-lo.</div>'; }
}
async function addPdf(k,q,body,name){
  const kind=$('#pdfkind').value; S.pdfKind=kind; S.pdfBusy=true; render();
  try{ const r=await api('company/pdf',{method:'POST',body}), M={...(S.settings.irDocs||{})}, x={id:r.id,q,kind,url:r.url||'',name:r.url?new URL(r.url).hostname:name,at:today()};
    M[k]=[...(M[k]||[]).filter(y=>y.id!==x.id||y.q!==q),x]; S.settings.irDocs=M; S.pdfAdd=false; S.rdoc='pdf/'+x.id; await saveSettings(); }
  catch(e){ toast(e.message); } S.pdfBusy=false; render();
}
function bindResult(on){
  document.querySelectorAll('.pdfv').forEach(drawPdf);
  on('#pdfadd','click',()=>{ S.pdfAdd=true; render(); }); on('#pdfcancel','click',()=>{ S.pdfAdd=false; render(); }); on('#pdfkind','change',e=>{ S.pdfKind=e.target.value; });
  on('#pdfform','submit',e=>{ e.preventDefault(); const f=e.currentTarget, v=$('#pdfurl').value.trim(); if(!/^https:\/\/[^\s]+$/i.test(v)) return toast('O endereço tem de começar por https://'); addPdf(f.dataset.k,f.dataset.q,{url:v}); });
  on('#pdffile','click',()=>$('#pdfinput').click());
  on('#pdfinput','change',e=>{ const f=e.target.files[0], F=$('#pdfform'); if(!f) return; if(f.size>40e6) return toast('O PDF é grande demais (o máximo são 40 MB)'); const r=new FileReader(); r.onerror=()=>toast('Não consegui ler o ficheiro'); r.onload=()=>addPdf(F.dataset.k,F.dataset.q,{data:String(r.result).split(',')[1]||''},f.name.slice(0,80)); r.readAsDataURL(f); });
  on('#pdfdel','click',async e=>{ const {id,k,q}=e.currentTarget.dataset, M={...(S.settings.irDocs||{})}; M[k]=(M[k]||[]).filter(x=>x.id!==id||x.q!==q); if(!M[k].length) delete M[k]; S.settings.irDocs=M; S.rdoc=''; await saveSettings(); render(); });
  on('.rdoc','click',e=>{ const k=e.currentTarget.dataset.k; S.rdoc=S.rdoc===k?'':k; render(); });
  on('#resq','change',e=>{ S.resQ=e.target.value; render(); }); on('#callgo','click',e=>{ const b=e.currentTarget; if(S.calls) delete S.calls[b.dataset.k+b.dataset.q]; loadCall(b.dataset.k,b.dataset.q); });
  on('#callkey','submit',async e=>{ e.preventDefault(); S.settings.avKey=$('#callk').value.trim(); await saveSettings(); S.res={}; S.calls={}; render(); });
  on('#iredit','click',()=>{ S.irEdit=true; render(); });
  on('#irform','submit',async e=>{ e.preventDefault(); const k=e.currentTarget.dataset.k, v=$('#irurl').value.trim(), M={...(S.settings.ir||{})}; if(v&&!/^https:\/\/[^\s]+$/i.test(v)) return toast('O endereço tem de começar por https://'); if(v) M[k]=v; else delete M[k]; S.settings.ir=M; S.irEdit=false; await saveSettings(); render(); });
}
function bindContas(on){
  bindInsiders(on); bindFundos(on);
  on('.atab','click',e=>{ S.aTab=ATAB_PATH[e.currentTarget.dataset.v]?e.currentTarget.dataset.v:''; history.pushState(null,'',hashOf()); render(); });
  on('.finp','click',e=>{ S.finP=e.currentTarget.dataset.v; render(); }); on('.fing','click',e=>{ S.finG=e.currentTarget.dataset.v; const y=scrollY; render(); scrollTo(0,y); }); on('.finn','click',e=>{ S.finN=+e.currentTarget.dataset.v; render(); });
  on('#secagain','click',e=>{ const k=e.currentTarget.dataset.k; if(S.co) delete S.co[k]; if(S.res) delete S.res[k]; if(S.ins) delete S.ins[k]; if(S.big) delete S.big[k]; render(); });
  on('#secform','submit',async e=>{ e.preventDefault(); const sym=e.currentTarget.dataset.sym, v=$('#secsym').value.trim().toUpperCase(); if(!/^[A-Z0-9][A-Z0-9.-]{0,9}$/.test(v)) return toast('Escreve o símbolo que a empresa tem nos EUA'); const M={...(S.settings.secMap||{})}; if(v===sym.toUpperCase()) delete M[sym]; else M[sym]=v; S.settings.secMap=M; if(S.co) delete S.co[v]; if(S.res) delete S.res[v]; if(S.ins) delete S.ins[v]; await saveSettings(); render(); });
  on('#secclear','click',async e=>{ const M={...(S.settings.secMap||{})}; delete M[e.currentTarget.dataset.sym]; S.settings.secMap=M; await saveSettings(); render(); });
  on('#secmail','submit',async e=>{ e.preventDefault(); try{ await api('company/contact',{method:'PUT',body:{contact:$('#secct').value}}); S.co={}; S.res={}; S.ins={}; S.big={}; S.fnd={}; S.fnds=null; S.fRes=null; }catch(x){ toast(x.message); } render(); });
  document.querySelectorAll('.fint').forEach(el=>{ el.scrollLeft=el.scrollWidth; });   // os anos mais recentes à vista
}
// ---------- avisos dos preços-alvo (a verificação e o envio são do servidor: server/alerts.js) ----------
const newAlerts=()=>((S.alerts&&S.alerts.log)||[]).filter(e=>!e.seen);
const alertsShown=()=>S.tab==='resumo'||(S.tab==='invs'&&S.sec.invs==='ativos')||(S.tab==='def'&&S.sec.def==='avisos');
async function loadAlerts(){ const n=newAlerts().length, first=!S.alerts; S.alertsAt=Date.now(); try{ S.alerts=await api('alerts'); }catch(e){ S.alerts={err:e.message,log:[]}; } if(!document.querySelector('.modal')&&alertsShown()&&(newAlerts().length!==n||(first&&S.tab==='def'))) render(); }
// com a página aberta, vê se há avisos novos quando se volta a ela
window.addEventListener('focus',()=>{ if(S.dbOk&&S.alerts&&S.alerts.cfg&&S.alerts.cfg.on&&Date.now()-S.alertsAt>5*60e3) loadAlerts(); });
const alertAt=t=>fdate(isoD(new Date(t)))+' às '+new Date(t).toLocaleTimeString('pt-PT',{hour:'2-digit',minute:'2-digit'});
const alertRow=e=>`<div class="srow"><div ${opn('sym',e.sym)}><b>${esc(e.title)}</b><div class="mut">${esc(e.body)} · ${alertAt(e.at)}${e.failed.length?` · <span class="neg">não chegou ao ${e.failed.map(c=>c==='ntfy'?'ntfy':'Discord').join(' nem ao ')}</span>`:''}</div></div></div>`;
function alertsCard(){ const L=newAlerts(); return L.length?`<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Avisos novos</h2><button type="button" class="b" id="alseen">Marcar como vistos</button></div>${L.slice(0,5).map(alertRow).join('')}${L.length>5?`<div class="mut" style="font-size:12px">E mais ${L.length-5}, em Definições › Avisos.</div>`:''}</div>`:''; }
function vAlertsCfg(){
  const A=S.alerts; if(!A) return '<div class="card">A carregar…</div>'; if(A.err) return `<div class="card"><div class="warn">${esc(A.err)}</div></div>`;
  if(!A.enabled) return '<div class="card"><div class="mut">Os avisos precisam das cotações do Yahoo Finance, que estão desligadas neste servidor.</div></div>';
  const c=A.cfg, sw=(k,on,l)=>`<label class="switch"><input type="checkbox" class="alsw" data-k="${k}" ${on?'checked':''} aria-label="${l}"><span></span></label>`, row=(t,d,x)=>`<div class="srow"><div><b>${t}</b><div class="mut">${d}</div></div>${x}</div>`;
  const n=wList().filter(w=>Invest.targetsOf(w).length&&!w.mute).length;
  return `<div class="card"><div class="tgl"><div><b>Avisar quando um preço chega a um alvo</b><div class="mut">O servidor vê os preços mesmo com a página fechada. ${n?`${n} ${n===1?'ativo tem':'ativos têm'} preços-alvo.`:'Ainda não tens preços-alvo: define-os na página de cada ativo, em Investimentos › Ativos.'}</div></div>${sw('on',c.on,'Avisos dos preços-alvo')}</div>
  ${c.on?`${row('Ver os preços','Os preços do Yahoo podem ter uns minutos de atraso.',`<select id="alevery" aria-label="De quanto em quanto tempo">${[[1,'De hora a hora'],[3,'A cada 3 horas'],[6,'A cada 6 horas'],[12,'A cada 12 horas'],[24,'Uma vez por dia']].map(([v,l])=>`<option value="${v}" ${c.every===v?'selected':''}>${l}</option>`).join('')}</select>`)}
   ${row('Alvos de compra','Avisar sobre os preços a que queres comprar.',sw('buy',c.buy,'Alvos de compra'))}${row('Alvos de venda','Avisar sobre os preços a que queres vender.',sw('sell',c.sell,'Alvos de venda'))}
   ${row('Quando entra','O preço chegou ao alvo.',sw('enter',c.enter,'Quando entra'))}${row('Quando sai','O preço voltou a afastar-se do alvo.',sw('leave',c.leave,'Quando sai'))}
   ${row('Folga para sair','Quanto o preço tem de se afastar do alvo para contar como saída. Evita avisos seguidos quando anda à volta dele.',`<span class="row" style="margin:0;gap:6px;flex:none;flex-wrap:nowrap"><input id="algap" inputmode="decimal" value="${esc(numFmt(c.gap,2))}" style="width:70px" aria-label="Folga em percentagem"> %</span>`)}`:''}</div>
  ${c.on?`<div class="card"><h2>Onde avisar</h2>${row('Nesta página','No Resumo e em Investimentos › Ativos, sempre.','')}
   ${row('App de telemóvel','Precisa da app 0.3.0 e de «Avisar neste telemóvel» ligado nela. O telemóvel só pergunta de tempos a tempos: pode chegar com uma hora ou mais de atraso.',sw('phone',c.phone,'App de telemóvel'))}
   ${row('ntfy','Chega logo ao telemóvel ou ao computador com a app do ntfy. O nome do ativo e os preços passam pelo servidor do ntfy. No ntfy.sh, quem souber o tópico lê os avisos: escolhe um difícil de adivinhar.',sw('ntfy',c.ntfy.on,'ntfy'))}
   <div class="alch"><input id="nturl" value="${esc(c.ntfy.url)}" placeholder="https://ntfy.sh" aria-label="Servidor do ntfy"><input id="nttopic" value="${esc(c.ntfy.topic)}" placeholder="Tópico" aria-label="Tópico do ntfy" autocomplete="off"><input id="nttoken" type="password" value="${esc(c.ntfy.token)}" placeholder="Chave de acesso (opcional)" aria-label="Chave de acesso do ntfy" autocomplete="new-password"><button type="button" class="b alsave" data-c="ntfy">Guardar</button><button type="button" class="b altest" data-c="ntfy" ${c.ntfy.topic?'':'disabled'}>Testar</button></div>
   ${row('Discord','Escreve num canal teu. Cria o webhook em Definições do canal › Integrações.',sw('discord',c.discord.on,'Discord'))}
   <div class="alch"><input id="dsurl" type="password" value="${esc(c.discord.url)}" placeholder="https://discord.com/api/webhooks/…" aria-label="Webhook do Discord" autocomplete="new-password"><button type="button" class="b alsave" data-c="discord">Guardar</button><button type="button" class="b altest" data-c="discord" ${c.discord.url?'':'disabled'}>Testar</button></div></div>
  <div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Últimos avisos</h2><button type="button" class="b" id="alcheck" ${S.alBusy?'disabled':''}>${S.alBusy?'A verificar…':'Verificar agora'}</button></div>
   <div class="mut" style="font-size:12px">${A.last?'Última verificação: '+alertAt(A.last)+'.':'Ainda não houve nenhuma verificação. A primeira só regista onde estão os preços, sem avisar.'}${A.error?` <span class="neg">${esc(A.error)}</span>`:''}</div>
   ${A.log.map(alertRow).join('')||'<div class="mut" style="margin-top:8px">Ainda não houve avisos.</div>'}</div>`:''}`;
}
function bindAlerts(on){
  on('.goalerts','click',()=>go('invs','ativos'));
  const put=async(b,msg)=>{ try{ S.alerts=await api('alerts',{method:'PUT',body:b}); if(msg) toast(msg); }catch(e){ toast(e.message); } render(); };
  const fields=c=>c==='ntfy'?{url:$('#nturl').value,topic:$('#nttopic').value,token:$('#nttoken').value}:{url:$('#dsurl').value};
  on('#alseen','click',async()=>{ try{ S.alerts=await api('alerts/seen',{method:'POST',body:{}}); }catch(e){ toast(e.message); } render(); });
  on('.alsw','change',e=>{ const k=e.target.dataset.k, v=e.target.checked; put(k==='ntfy'||k==='discord'?{[k]:{...fields(k),on:v}}:{[k]:v}); });
  on('#alevery','change',e=>put({every:+e.target.value})); on('#algap','change',e=>{ const v=num(e.target.value); if(v==null||v<0||v>20){ toast('A folga tem de estar entre 0 e 20%'); return render(); } put({gap:v}); });
  on('.alsave','click',e=>{ const c=e.currentTarget.dataset.c; put({[c]:fields(c)},'Guardado'); });
  on('.altest','click',async e=>{ const b=e.currentTarget; b.disabled=true; try{ await api('alerts/test',{method:'POST',body:{channel:b.dataset.c}}); toast('Aviso de teste enviado'); }catch(x){ toast(x.message); } b.disabled=false; });
  on('#alcheck','click',async()=>{ S.alBusy=true; render(); try{ S.alerts=await api('alerts/check',{method:'POST',body:{}}); }catch(e){ toast(e.message); } S.alBusy=false; render(); });
}
// página de um ativo que só se segue (sem posição)
function vSeguido(sym){
  wLoad();
  const w=seguido(sym), back=`<button type="button" class="b setback" data-gos2="ativos" style="display:inline-flex">${ico('left')} Ativos</button>`;
  if(!w) return back+emptyBox('Já não segues este ativo','Podes voltar a procurá-lo em Ativos › Seguir outro.','');
  const it=(S.wMkt||{})[w.sym], st=it&&Invest.watchStats(it.prices,today()), ccy=(it&&it.currency)||w.ccy, since=w.addedPx>0&&st?st.last*Invest.splitsAfter(it.splits,w.added||today())/w.addedPx-1:null;
  const k=(l,v,s,c)=>`<div class="kpi"><div class="l">${l}</div><div class="v ${sgn(c)}">${v}</div>${s?`<div class="s">${s}</div>`:''}</div>`;
  const tabs=assetTabs(w.sym); if(tabs&&ATAB_PATH[S.aTab]) return back+pageHead(esc(w.name||w.sym),{sub:esc(w.sym)})+tabs+(S.aTab==='aval'?vValor(w.sym,w.name,it):S.aTab==='result'?vResult(w.sym):S.aTab==='acion'?vAcion(w.sym,it):vContas(w.sym,it));
  return back+pageHead(esc(w.name||w.sym),{sub:[esc(w.sym),'a seguir'+(w.added?' desde '+fdate(w.added):''),w.note?esc(w.note):''].filter(Boolean).join(' · '),act:segActs(w)})+
  (tabs||'')+`<div class="grid">${k('Preço',st?money(st.last,ccy):S.wBusy?'…':'–',st?`${chg(st.day)} no dia · ${fdate(st.date)}`:'')}${k('Este ano',chg(st&&st.ytd),'',st&&st.ytd)}${k('5 anos',chg(st&&st.y5),'',st&&st.y5)}${k('Desde que segues',chg(since),'',since)}</div>
${priceCard(w,it,null,st?`<div class="mut" style="font-size:12px">Máximo de 52 semanas ${money(st.hi,ccy)} · mínimo ${money(st.lo,ccy)}${w.added?' · a linha vertical marca o dia em que o começaste a seguir':''}</div>`:'')}`+targetCard(w,it);
}
// nome, nota e preços-alvo de um ativo; se ainda não se segue (um que se tem na carteira), passa a seguir-se ao guardar
function openWatch(sym,name,extra){
  const old=wList().find(x=>x.sym===sym), w=old||{sym,name:String(name||'').slice(0,80),ccy:'',added:today(),addedPx:null}, it=(S.wMkt||{})[sym], ccy=(it&&it.currency)||w.ccy;
  const n2=v=>v==null||v===''?'':String(v).replace('.',','), T=Invest.targetsOf(w).map(t=>({side:t.side,m:t.m||'',x:Invest.isPct(t.m)?n2(Math.abs(t.x)):n2(t.x),up:t.x>0,px:n2(t.px),g:n2(t.g),date:t.date||today(),px0:n2(t.px)})), canM=hasContas(sym)&&!!secSym(sym); if(extra) T.push({side:'buy',px:'',g:'',date:today(),...extra}); if(!T.length) T.push({side:'buy',px:'',g:'',date:today()});
  const {q,v,m}=modal(`<h2>${esc(old?w.name||sym:name||sym)}</h2>
   <b>Preços-alvo</b> <span class="mut">${esc(ccy?'em '+ccy:'na moeda do ativo')}</span><div id="tglist"></div>
   <button type="button" class="b" id="alvoadd" style="margin:0 0 14px">${ico('plus')} Outro alvo</button>
   <label class="mut" for="wn" style="display:block">Nome</label><input id="wn" value="${esc(w.name||'')}" style="width:100%;margin:2px 0 10px">
   <label class="mut" for="wnote">Nota</label><input id="wnote" value="${esc(w.note||'')}" maxlength="300" placeholder="Porque o segues, por exemplo" style="width:100%;margin:2px 0 10px">
   <label style="display:flex;gap:8px;align-items:flex-start;margin:4px 0 10px"><input type="checkbox" id="walert" ${w.mute?'':'checked'}> Avisar quando o preço entrar ou sair destes alvos${S.alerts&&S.alerts.cfg&&!S.alerts.cfg.on?' <span class="mut">(os avisos estão desligados em Definições › Avisos)</span>':''}</label>
   <div class="row" style="justify-content:flex-end;margin:12px 0 0"><button class="b" id="wcancel">Cancelar</button><button class="b pri" id="wsave">Guardar</button></div>`);
  const box=m.querySelector('#tglist'), one=t=>t.m?{side:t.side,m:t.m,x:Invest.isPct(t.m)?(num(t.x)||0)*(t.up?1:-1):num(t.x)}:{side:t.side,px:num(t.px),g:num(t.g)||0,date:t.date}, clean=()=>T.map(one);
  const hint=(el,t)=>{ const c=Invest.cleanTargets([one(t)],today())[0]; if(t.m){ const f=facts(sym,it), v=c&&f&&f.V?Invest.targetAt(c,today(),null,f.V):null, B={pe:'lucro',pfcf:'fluxo livre',ps:'vendas'}[t.m]; el.querySelector('.tgsince').hidden=true;
      if(canM&&!(f&&f.V)&&!t.asked){ t.asked=true; (async()=>{ await loadCompany(secSym(sym)); const x=facts(sym,it); if(x&&!x.rate&&it) await loadFx(x.C.ccy,it.currency); if(el.isConnected) hint(el,t); })(); }
      el.querySelector('.tgnow').textContent=!c?'':v!=null?`Hoje: ${money(v,ccy)}${B?` (${B} por ação ${money(f.V[t.m],ccy)})`:` (${t.m==='iv'?'valor intrínseco':'valor do DCF'} ${money(f.V[t.m],ccy)})`}. Muda quando saírem contas novas.`:'Ainda sem contas para calcular este preço: abre a aba «Contas» deste ativo.'; return; }
    el.querySelector('.tgnow').textContent=!c?'':c.g?`Hoje: ${money(Invest.targetAt(c,today(),it&&it.splits),ccy)} · daqui a um ano: ${money(Invest.targetAt(c,today(),it&&it.splits)*(1+c.g/100),ccy)}`:'Preço fixo'; el.querySelector('.tgsince').hidden=!c||!c.g; };
  const draw=()=>{ box.innerHTML=T.map((t,i)=>`<div class="tgrow" data-i="${i}"><div class="row" style="margin:0;gap:6px"><select data-k="side" aria-label="Tipo de alvo"><option value="buy">Compra</option><option value="sell" ${t.side==='sell'?'selected':''}>Venda</option></select>
     ${canM||t.m?`<select data-k="m" aria-label="Como se calcula"><option value="">Preço</option>${Object.entries(Invest.METRICS).map(([k,l])=>`<option value="${k}" ${t.m===k?'selected':''}>${l}</option>`).join('')}</select>`:''}
     ${Invest.isPct(t.m)?`<input data-k="x" inputmode="decimal" value="${esc(t.x)}" placeholder="0" aria-label="Diferença para o valor, em percentagem" style="width:60px"><select data-k="up" aria-label="Acima ou abaixo do valor"><option value="">% abaixo</option><option value="1" ${t.up?'selected':''}>% acima</option></select>`:t.m?`<input data-k="x" inputmode="decimal" value="${esc(t.x)}" placeholder="Múltiplo" aria-label="Múltiplo" style="width:90px">`:''}<span class="row" style="margin:0;gap:6px" ${t.m?'hidden':''}><input data-k="px" inputmode="decimal" value="${esc(t.px)}" placeholder="Preço" aria-label="Preço" style="width:100px"><span class="mut">cresce</span><input data-k="g" inputmode="decimal" value="${esc(t.g)}" placeholder="0" aria-label="Crescimento por ano, em percentagem" style="width:60px"><span class="mut">% por ano</span></span><button type="button" class="b tgdel" aria-label="Apagar este alvo">Apagar</button></div>
     <div class="row tgsince" style="margin:6px 0 0;gap:6px"><span class="mut">a contar de</span><input type="date" data-k="date" value="${esc(t.date)}" aria-label="Dia deste preço"></div><div class="mut tgnow" style="font-size:12px;margin-top:4px"></div></div>`).join('');
    box.querySelectorAll('.tgrow').forEach(el=>{ const t=T[+el.dataset.i]; hint(el,t);
      // mudar o preço quer dizer «este preço, hoje»; a data pode acertar-se à mão
      el.querySelectorAll('[data-k]').forEach(f=>f.addEventListener('input',()=>{ const k=f.dataset.k; t[k]=f.value; if(k==='m') return draw(); if(k==='date') t.dset=true; if(k==='px'&&!t.dset&&t.px!==t.px0){ t.date=today(); el.querySelector('[data-k=date]').value=t.date; } hint(el,t); }));
      el.querySelector('.tgdel').addEventListener('click',()=>{ T.splice(+el.dataset.i,1); draw(); }); }); };
  draw();
  q('#alvoadd','click',()=>{ if(T.length>=10) return toast('No máximo 10 alvos por ativo'); T.push({side:T.some(t=>t.side==='buy')?'sell':'buy',px:'',g:'',date:today()}); draw(); const L=box.querySelectorAll('[data-k=px]'); L[L.length-1].focus(); });
  q('#wcancel','click',closeModal);
  q('#wsave','click',async()=>{ if(T.some(t=>t.m?!Invest.cleanTargets([one(t)],today()).length:String(t.px).trim()&&!(num(t.px)>0))) return toast('Há um alvo com um valor que não é válido');
    w.name=(v('#wn')||'').trim().slice(0,80)||w.name; w.note=(v('#wnote')||'').trim().slice(0,300); if(!w.note) delete w.note;
    w.targets=Invest.cleanTargets(clean(),today()); delete w.target; if(!w.targets.length) delete w.targets; if(m.querySelector('#walert').checked) delete w.mute; else w.mute=true;
    if(!old) wList().push(w); closeModal(); await saveSettings(); render(); if(!old){ toast('Passaste a seguir '+sym); loadWatch(false); } });
}
function bindWatch(D,on){
  if(!wShown()) return;
  on('#wref','click',()=>{ S.velas={}; AT.reset(); loadWatch(true); loadMarket(D,true); });
  on('#wnew','click',()=>{ const o=!(S.wAdd||S.wRes); S.wAdd=o; S.wRes=null; S.wQ=''; render(); const i=$('#wq'); if(i) i.focus(); });
  on('#wform','submit',e=>{ e.preventDefault(); findWatch($('#wq').value); });
  on('.wadd','click',e=>addWatch(e.currentTarget.dataset.sym,e.currentTarget.dataset.name));
  mountChart(); bindSuper(on);
  on('.afilt','click',e=>{ S.aF=e.currentTarget.dataset.v; history.replaceState(null,'',hashOf()); render(); });
  AT.bind(on);
  on('.arowx','click',e=>go('invs',e.currentTarget.dataset.go));
  // a procura esconde linhas sem voltar a desenhar a página (não se perde o cursor)
  const filt=()=>{ const q=(S.aQ||'').trim().toLowerCase(); let n=0; document.querySelectorAll('.arowx').forEach(tr=>{ const ok=!q||tr.dataset.q.includes(q); tr.hidden=!ok; if(ok) n++; }); document.querySelectorAll('.at tbody').forEach(b=>{ b.hidden=!b.querySelector('.arowx:not([hidden])'); }); const el=$('#anone'); if(el) el.hidden=n>0; };
  on('#aq','input',e=>{ S.aQ=e.target.value; filt(); }); if(S.aQ) filt();
  const symAt=e=>e.currentTarget.closest('[data-sym]').dataset.sym;
  on('.wedit','click',e=>openWatch(symAt(e),e.currentTarget.closest('[data-sym]').dataset.name));
  on('.wdel','click',async e=>{ const s=symAt(e); if(!confirm('Deixar de seguir '+s+'? Os preços-alvo e a nota apagam-se.')) return; const L=wList(), i=L.findIndex(w=>w.sym===s); if(i>=0) L.splice(i,1); await saveSettings(); if(S.sec.invs.startsWith('s:')) go('invs','ativos'); else render(); });
}
function vPatAcc(D,a){
  const w=D.wallet.find(x=>x.a.id===a.id); if(!w) return '<div class="card mut">Conta sem dados.</div>';
  if(w.kind==='invest') return invView(D,w);
  const ser=accSeries(D,w), t=S.accTab==='mov'&&w.n?'mov':'geral';
  const tabs=w.n?`<div class="fbar">${seg('Secção da conta',[['geral','Visão geral'],['mov','Movimentos']],t,'acctab')}</div>`:'';
  if(t==='mov'){ const L=D.bank.filter(x=>x.acc===a.id).sort((x,y)=>y.date.localeCompare(x.date)).slice(0,40);
    return tabs+`<div class="card" data-acc="${esc(a.id)}"><div class="ch"><h2>Últimos movimentos</h2><button type="button" class="lk accsee">Ver todos em Movimentos</button></div>
     ${L.map(t=>movLr(t,fdate(t.date))).join('')}</div>`; }
  return tabs+`${accCard(w,true)}
  <div class="card"><h2>Evolução do valor</h2>${lineChart(ser,{aria:'Evolução do valor de '+a.name,tip:p=>mLabel(p.k)+'\nValor: '+eur(p.v)+'\nVariação no mês: '+eur(p.f)})}<div class="mut">${w.kind==='asset'||(w.kind==='debt'&&!isCard(a))?'Valor que registaste em cada data (o último registo até ao fim de cada mês).':'Saldo no fim de cada mês.'}</div></div>`;
}
function vImp(D){
  if(S.sec.imp==='fmt') return vFormats(D);
  if(S.sec.imp==='bank') return vBanks(D);
  if(S.sec.imp==='hist') return vImpHist(D);
  const pz=S.settings.parsers, fm=S.settings.formats||[], cur=S.impFmt||'auto';
  const known=[...Object.entries(BUILTIN).filter(([k])=>pz[k]).map(([k,[l]])=>l.split(' · ')[0]),...fm.map(x=>x.name)];
  const last=batchList().filter(b=>b.id!==MANUAL_BATCH).slice(-3).reverse();
  return `<div class="drop big" id="drop"><div class="dico">${svgIc('imp')}</div><b>${S.busy?esc(S.busy):'Arrasta para aqui os extratos'}</b><span>ou <label class="lk" for="file">escolhe os ficheiros</label> (CSV, Excel, ODS ou PDF; vários de uma vez)</span><input type="file" id="file" multiple accept=".csv,.txt,.xlsx,.xls,.ods,.pdf" class="vh"><small>Reconhecidos automaticamente: ${esc(known.join(', ')||'nenhum')}. Os duplicados são ignorados, por isso podes reenviar extratos sobrepostos.</small></div>
  ${S.dbOk?'':'<div class="warn">'+ico('alert')+' Servidor indisponível: os dados só ficam nesta sessão.</div>'}
  <details class="card help"><summary>Opções: formato e colar texto</summary>
   <div class="srow"><div><b>Formato</b><div class="mut">Normalmente é detetado sozinho.</div></div><div class="row" style="margin:0"><select id="impfmt"><option value="auto">Detetar automaticamente</option>${Object.entries(BUILTIN).map(([k,[l]])=>`<option value="${k}" ${cur===k?'selected':''}>${esc(l)}</option>`).join('')}${fm.map(x=>`<option value="f:${esc(x.id)}" ${cur==='f:'+x.id?'selected':''}>${esc(x.name)} (personalizado)</option>`).join('')}</select><button class="b" id="gofmt">Gerir formatos</button></div></div>
   <div style="margin-top:10px"><div class="mut">O seletor de ficheiros não abre? Cola aqui o conteúdo de um CSV (no formato escolhido acima).</div><textarea id="paste" rows="5" style="width:100%;margin-top:6px;font:12px monospace;background:var(--surface);color:var(--t1);border:1px solid var(--line);border-radius:8px"></textarea><button class="b pri" id="pastego">Importar texto colado</button></div></details>
  ${S.log.length?`<div class="card"><div class="ch"><h2>Registo</h2><button class="b" id="logclr">Limpar</button></div>${S.log.map(l=>`<div style="font-size:13px;margin:4px 0" class="${l.ok?'':'neg'}">${ico(l.ok?'ok':'fail')} <span class="mut">${l.at}</span> ${esc(l.msg)}</div>`).join('')}</div>`:''}
  ${last.length?`<div class="card"><div class="ch"><h2>Últimas importações</h2><button type="button" class="lk" data-hist="1">Ver o histórico</button></div>${last.map(b=>`<div class="lr" ${opn('imp',b.id)}><span class="t">${esc(b.filename)}<small>${esc(b.account||b.source)} · ${fdate(b.from)} a ${fdate(b.to)}</small></span><b>${b.count} linhas</b></div>`).join('')}</div>`:''}`;
}
// Importar › Histórico: o que foi importado, por ficheiro, e até onde chega cada conta
function vImpHist(D){
  const bl=batchList().filter(b=>b.id!==MANUAL_BATCH).reverse(), accs=Object.values(D.accs);
  return `<div class="card"><h2>Cobertura por conta</h2><div class="mut" style="margin-bottom:6px">Até onde chegam os extratos de cada conta. Muda nomes, tipos e junta contas no <a href="#/patrimonio" class="gocontas">Património</a>.</div><div class="tw"><table><thead><tr><th>Conta</th><th>De</th><th>Até</th><th class="n">Mov.</th><th class="n">Último saldo</th></tr></thead><tbody>
   ${accs.map(a=>`<tr ${accFind(a.name)?opn('acc',accFind(a.name).id,1):''}><td>${accFind(a.name)?`<button type="button" class="mopen">${accHtml(accFind(a.name))}</button>`:esc(a.name)}</td><td>${fdate(a.first.slice(0,10))}</td><td>${fdate(a.last.slice(0,10))}</td><td class="n">${a.n}</td><td class="n">${eur(a.bal)}</td></tr>`).join('')}
   ${D.dg.length?`<tr ${accFind(accName('degiro'))?opn('acc',accFind(accName('degiro')).id,1):''}><td>${accFind(accName('degiro'))?`<button type="button" class="mopen">DEGIRO (transações)</button>`:'DEGIRO (transações)'}</td><td>${fdate(D.dg.map(t=>t.date).sort()[0])}</td><td>${fdate(D.dg.map(t=>t.date).sort().at(-1))}</td><td class="n">${D.dg.length}</td><td></td></tr>`:''}</tbody></table></div></div>
  <div class="card"><h2>Importações</h2>${bl.length?`<div class="tl">${bl.map(b=>`<div class="tli"><i></i><div class="t" ${opn('imp',b.id)}><b>${esc(b.filename)}</b><small>${esc(b.account||b.source)} · ${fdate(b.from)} a ${fdate(b.to)} · ${b.count} linhas</small></div><button class="b del" data-id="${esc(b.id)}">Remover</button></div>`).join('')}</div>`:'<div class="mut">Nada importado.</div>'}</div>`;
}
// ---------- bancos ligados diretamente (Enable Banking) ----------
const bankWarn=()=>((S.banks&&S.banks.links)||[]).filter(l=>l.warn).map(l=>({aspsp:l.aspsp.name,daysLeft:l.daysLeft,status:l.status}));
let bankPoll=null;
async function loadBanks(){ try{ S.banks=await api('banks'); }catch(e){ S.banks={error:e.message}; }
  clearTimeout(bankPoll); if(S.banks&&S.banks.running) bankPoll=setTimeout(async()=>{ await loadBanks(); if(!S.banks.running) await reloadData(true); if(S.tab==='imp'||S.tab==='resumo') render(); },4000);
  if((S.tab==='imp'&&S.sec.imp==='bank')||(S.tab==='def'&&S.sec.def==='ebcfg')||(S.tab==='resumo'&&bankWarn().length)) render(); }
async function loadAspsps(){ S.aspsps='loading'; try{ S.aspsps=(await api('banks/aspsps?country=PT')).aspsps; }catch(e){ S.aspsps={error:e.message}; } render(); }
const fmtWhen=iso=>{ if(!iso) return 'nunca'; try{ return new Date(iso).toLocaleString('pt-PT',{dateStyle:'short',timeStyle:'short'}); }catch(_){ return iso; } };
function vBanks(D,cfgOnly){
  const B=S.banks;
  if(!B){ setTimeout(loadBanks,0); return '<div class="card">A carregar…</div>'; }
  if(B.error) return `<div class="card"><h2>Bancos</h2><div class="warn">${esc(B.error)}</div></div>`;
  const accs=(S.settings.accounts||[]).filter(a=>accKind(a)==='cash');
  const intro=`<div class="mut" style="margin-bottom:8px">O Mealheiro vai buscar os movimentos diretamente ao banco, pelo <a href="https://enablebanking.com" target="_blank" rel="noopener">Enable Banking</a> (um serviço autorizado ao abrigo da diretiva europeia PSD2), em vez de importares extratos. O acesso é só de leitura, autorizado por ti no site ou na app do banco, e dura até 180 dias; depois renova-se com um clique. Os movimentos novos chegam uma vez por dia (depois das ${B.syncHour} h) e são classificados pelas tuas regras.</div>`;
  const notice=B.notice?`<div class="${B.notice.ok?'mut':'warn'}" style="margin:8px 0">${esc(B.notice.text)}</div>`:'';
  const steps=`<ol class="mut" style="margin:6px 0 8px 18px;padding:0">
    <li>Cria uma conta em <a href="https://enablebanking.com/sign-in/" target="_blank" rel="noopener">enablebanking.com</a> e confirma o email.</li>
    <li>Em <a href="https://enablebanking.com/cp/applications" target="_blank" rel="noopener">API applications</a>, regista uma aplicação nova em <b>Production</b>, com a geração de chave no browser, e com este endereço de regresso (Allowed redirect URLs):<br><code style="word-break:break-all;user-select:all">${esc(B.redirectUrl)}</code></li>
    <li>O browser descarrega a chave privada (ficheiro <code>.pem</code>). Guarda-a bem: não volta a ser mostrada.</li>
    <li>Na aplicação, carrega em <b>Activate by linking accounts</b> e liga as tuas contas do banco (fica ativa em modo restrito, grátis para uso pessoal).</li>
    <li>Copia aqui o <b>Application ID</b> e escolhe o ficheiro <code>.pem</code>.</li></ol>`;
  // formulário do ID + chave; p='' é a aplicação do utilizador, p='s' a do servidor (administrador)
  const form=(p,hasKey,appId)=>`<div class="row" style="margin-top:8px"><input id="eb${p}app" placeholder="ID da aplicação (Application ID)" value="${esc(appId||'')}" autocomplete="off" style="min-width:320px"></div>
   <div class="row"><label class="b" style="cursor:pointer">Escolher a chave privada (.pem)…<input type="file" class="ebpemf" data-p="${p}" accept=".pem,.key,.txt" style="display:none"></label><span class="mut" id="eb${p}pemn">${hasKey?'Chave guardada (escolhe outra para a trocar)':'Nenhuma chave escolhida'}</span></div>
   <details><summary class="mut">Ou cola o conteúdo da chave</summary><textarea id="eb${p}pem" rows="4" style="width:100%;margin-top:6px;font:12px monospace;background:var(--surface);color:var(--t1);border:1px solid var(--line);border-radius:8px" placeholder="-----BEGIN PRIVATE KEY-----"></textarea></details>
   <div class="row" style="margin-top:8px"><button class="b pri ebsave" data-p="${p}">Guardar e testar</button>${hasKey?`<button class="b ebclear" data-p="${p}">Apagar</button>`:''}</div><div class="mut" id="eb${p}msg"></div>`;
  const appLine=(app,appId)=>`Aplicação <b>${esc(app&&app.name||appId||'?')}</b>${app?` · ${esc(app.environment||'')}${app.active===false?' · <span class="neg">inativa (liga as contas no Enable Banking)</span>':''}`:''}`;
  const regLine=app=>`<div class="mut" style="margin-top:4px">Endereço de regresso: <code style="word-break:break-all;user-select:all">${esc(B.redirectUrl)}</code>${app&&app.redirectUrls?(app.redirectUrls.includes(B.redirectUrl)?' <span class="pos">registado</span>':' <span class="neg">não está registado na aplicação do Enable Banking: acrescenta-o lá, tal e qual</span>'):''}</div>`;
  const SV=B.server, own=B.mode==='own';
  // escolha: a aplicação do servidor ou a minha
  const modePick=`<div class="row" style="margin:6px 0"><label style="display:inline-flex;gap:6px;align-items:center"><input type="radio" name="ebmode" class="ebmode" value="server" ${!own?'checked':''} ${SV?'':'disabled'}>Usar a aplicação do servidor${SV?'':' <span class="mut">(o administrador ainda não a configurou)</span>'}</label>
    <label style="display:inline-flex;gap:6px;align-items:center"><input type="radio" name="ebmode" class="ebmode" value="own" ${own?'checked':''}>Usar a minha aplicação</label></div>`;
  let body;
  if(!own) body=SV?`<div>${appLine(SV.app,SV.appId)} <span class="pill">do servidor</span></div>${regLine(SV.app)}
     <div class="mut" style="margin-top:6px">Em modo restrito (sem contrato), o Enable Banking só deixa ler as contas ligadas no site por quem registou a aplicação. Se a aplicação do servidor não é tua e o banco não devolver contas, usa a tua.</div>`
    :`<div class="mut">Escolhe «Usar a minha aplicação» e segue os passos, ou pede ao administrador que configure a aplicação do servidor.</div>`;
  else if(!B.hasKey||S.ebEdit) body=steps+form('',B.hasKey,B.appId);
  else body=`<div>${appLine(B.ownApp,B.appId)} <span class="pill">tua</span></div>${regLine(B.ownApp)}<div class="row" style="margin-top:8px"><button class="b" id="ebedit">Mudar o ID ou a chave</button></div>`;
  let cfg=`<div class="card"><h2>Ligação aos bancos</h2>${intro}${modePick}${body}</div>`;
  // administrador: a aplicação partilhada por todos os utilizadores
  if(S.me&&S.me.admin&&cfgOnly){
    const envOnly=SV&&SV.from==='env';
    cfg+=`<div class="card"><h2>Aplicação do servidor</h2><div class="mut" style="margin-bottom:6px">A aplicação do Enable Banking que os utilizadores podem escolher em vez de registarem a sua. ${envOnly?'Agora vem das variáveis <code>ENABLE_BANKING_APP_ID</code> e <code>ENABLE_BANKING_KEY_FILE</code>; a que gravares aqui passa à frente.':''}</div>
      ${SV&&!S.ebsEdit?`<div>${appLine(SV.app,SV.appId)}</div>${SV.from==='page'?regLine(SV.app):''}<div class="row" style="margin-top:8px"><button class="b" id="ebsedit">${SV.from==='page'?'Mudar o ID ou a chave':'Definir aqui'}</button>${SV.from==='page'?'<button class="b ebclear" data-p="s">Apagar</button>':''}</div>`
        :steps+form('s',SV&&SV.from==='page',SV&&SV.from==='page'?SV.appId:'')}</div>`;
  }
  if(cfgOnly) return cfg+notice;
  if(!B.configured) return emptyBox('Liga o teu banco','Para ir buscar os movimentos diretamente ao banco, configura primeiro a ligação ao Enable Banking.','<button class="b pri subsec" data-t="def" data-s="ebcfg">Configurar a ligação</button>')+notice;
  const A=S.aspsps;
  if(A===undefined) setTimeout(loadAspsps,0);
  const pick=Array.isArray(A)?`<select id="ebbank"><option value="">Escolhe o banco…</option>${A.map(a=>`<option value="${esc(a.name)}">${esc(a.name)}${a.beta?' (beta)':''}</option>`).join('')}</select><button class="b pri" id="ebgo">Ligar banco</button>`
    :A&&A.error?`<span class="neg">${esc(A.error)}</span> <button class="b" id="ebaspr">Tentar de novo</button>`:'<span class="mut">A carregar a lista de bancos…</span>';
  const connect=`<div class="card"><h2>Ligar um banco</h2><div class="mut" style="margin-bottom:8px">Vais para o site do banco para autorizar o acesso (com a app do banco ou o código por SMS) e voltas aqui. Em modo restrito, o Enable Banking só deixa ler as contas que ligaste na aplicação.</div><div class="row">${pick}</div></div>`;
  const links=(B.links||[]).map(l=>{
    const st=l.status==='expired'?'<span class="neg">acesso expirado</span>':l.warn?`<span class="neg">acaba daqui a ${Math.max(0,l.daysLeft)} dias</span>`:`<span class="pos">ativo</span> · até ${esc((l.validUntil||'').slice(0,10))} (${l.daysLeft} dias)`;
    const rows=l.accounts.map(a=>`<tr data-uid="${esc(a.uid)}"><td><input type="checkbox" class="ebon" ${a.on?'checked':''} title="Sincronizar esta conta"></td><td>${esc(a.name||'Conta')}<div class="mut" style="font-size:12px">${esc(a.iban)}${a.ccy?' · '+esc(a.ccy):''}</div></td>
      <td><select class="ebacc">${accs.map(x=>`<option value="${esc(x.id)}" ${x.id===a.accId?'selected':''}>${esc(x.name)}</option>`).join('')}</select></td>
      <td>${esc(fmtWhen(a.lastSync))}${a.lastNew!=null?`<div class="mut" style="font-size:12px">${a.lastNew} novos</div>`:''}${a.error?`<div class="neg" style="font-size:12px">${esc(a.error)}</div>`:''}</td></tr>`).join('');
    return `<div class="card" data-link="${esc(l.id)}"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${esc(l.aspsp.name)}</h2><span>${st}</span></div>
      ${l.error?`<div class="warn" style="margin:8px 0">${esc(l.error)}</div>`:''}
      <div class="tw"><table><thead><tr><th></th><th>Conta no banco</th><th>Conta no Mealheiro</th><th>Última sincronização</th></tr></thead><tbody>${rows||'<tr><td colspan="4" class="mut">O banco não devolveu contas. Em modo restrito, liga-as primeiro no site do Enable Banking (a tua aplicação › Activate by linking accounts), depois carrega em «Renovar o acesso».</td></tr>'}</tbody></table></div>
      <div class="row" style="margin-top:8px"><button class="b pri ebsync" ${B.running||l.status==='expired'?'disabled':''}>${ico('redo')} Sincronizar agora</button><button class="b ebrenew">${l.status==='expired'?'Voltar a ligar':'Renovar o acesso'}</button><button class="b ebdel">Desligar</button></div></div>`;
  }).join('');
  const run=B.running?'<div class="mut" style="margin:8px 0">A ir buscar os movimentos ao banco…</div>':'';
  return notice+run+connect+(links||'')+(B.links&&B.links.length?`<div class="mut" style="margin:4px 2px">Sincronização automática: todos os dias depois das ${B.syncHour} h${B.lastAuto?` (última: ${esc(fmtWhen(B.lastAuto))})`:''}. Muitos bancos só deixam ir buscar os dados 4 vezes por dia sem estares presente, por isso não abuses do «Sincronizar agora».</div>`:'');
}
function bindBanks(on){
  S.ebPem=S.ebPem||{};
  on('.ebpemf','change',async e=>{ const f=e.target.files[0], p=e.target.dataset.p; if(!f) return; S.ebPem[p]=await f.text(); const n=$('#eb'+p+'pemn'); if(n) n.textContent=f.name; });
  on('.ebmode','change',async e=>{ try{ await api('banks/config',{method:'PUT',body:{mode:e.target.value}}); S.ebEdit=false; S.aspsps=undefined; await loadBanks(); render(); }catch(err){ toast('Erro: '+err.message); await loadBanks(); render(); } });
  on('#ebsedit','click',()=>{ S.ebsEdit=true; render(); });
  on('.ebsave','click',async e=>{ const p=e.currentTarget.dataset.p, msg=$('#eb'+p+'msg'), key=S.ebPem[p]||($('#eb'+p+'pem')&&$('#eb'+p+'pem').value.trim())||undefined; msg.textContent='A testar com o Enable Banking…';
    try{ const r=await api(p==='s'?'banks/server':'banks/config',{method:'PUT',body:{appId:$('#eb'+p+'app').value.trim(),key}}); S.ebPem[p]=null; S.ebEdit=false; S.ebsEdit=false; S.aspsps=undefined; await loadBanks(); render();
      toast(r.warn?'Guardado, mas não consegui confirmar com o Enable Banking: '+r.warn:'Ligação ao Enable Banking confirmada'+(r.app&&r.app.name?': '+r.app.name:'')); }catch(err){ const m=$('#eb'+p+'msg'); if(m) m.textContent='Erro: '+err.message; } });
  on('.ebclear','click',async e=>{ const p=e.currentTarget.dataset.p;
    if(!confirmBox(p==='s'?'Apagar a aplicação do servidor? Quem a usa deixa de sincronizar até escolher a sua.':'Apagar o ID e a chave da tua aplicação? Os bancos ligados com ela deixam de sincronizar.')) return;
    try{ await api(p==='s'?'banks/server':'banks/config',{method:'PUT',body:{clear:true}}); }catch(err){ toast('Erro: '+err.message); } S.ebEdit=false; S.ebsEdit=false; S.aspsps=undefined; await loadBanks(); render(); });
  on('#ebedit','click',()=>{ S.ebEdit=true; render(); });
  on('#ebaspr','click',loadAspsps);
  const goBank=async(name,relink)=>{ if(nativeApp()) return toast('Liga o banco no computador: o site do banco abre fora da app e não consegue voltar aqui.'); try{ const r=await api('banks/connect',{method:'POST',body:{aspsp:name,country:'PT',relink}}); location.href=r.url; }catch(e){ toast('Erro: '+e.message); } };
  on('#ebgo','click',()=>{ const v=$('#ebbank').value; if(!v) return toast('Escolhe o banco'); goBank(v); });
  const linkOf=e=>(S.banks.links||[]).find(l=>l.id===e.currentTarget.closest('[data-link]').dataset.link);
  on('.ebrenew','click',e=>{ const l=linkOf(e); goBank(l.aspsp.name,l.id); });
  on('.ebdel','click',async e=>{ const l=linkOf(e); if(!confirmBox('Desligar '+l.aspsp.name+'? Os movimentos já recebidos ficam no Mealheiro.')) return; try{ await api('banks/links/'+encodeURIComponent(l.id),{method:'DELETE'}); await loadBanks(); render(); }catch(err){ toast('Erro: '+err.message); } });
  on('.ebsync','click',async e=>{ const l=linkOf(e); S.banks.running=true; render();
    try{ const r=await api('banks/sync',{method:'POST',body:{link:l.id}}); toast(r.added+(r.added===1?' movimento novo':' movimentos novos')+(r.errors.length?'. '+r.errors.join('; '):'')); if(r.added) await reloadData(true); }
    catch(err){ toast('Erro: '+err.message); } await loadBanks(); render(); });
  const accPut=async(e,body)=>{ const uid=e.target.closest('tr').dataset.uid; try{ await api('banks/account',{method:'PUT',body:{uid,...body}}); await loadBanks(); }catch(err){ toast('Erro: '+err.message); } };
  on('.ebacc','change',e=>accPut(e,{accId:e.target.value}));
  on('.ebon','change',e=>accPut(e,{on:e.target.checked}));
}
// categoria vizinha do mesmo tipo (as despesas trocam só com despesas), ou -1
const catNb=(i,d)=>{ const L=S.settings.cats; for(let j=i+d;j>=0&&j<L.length;j+=d) if(L[j].kind===L[i].kind) return j; return -1; };
function catCard(c,idx){ const nb=d=>catNb(idx,d);
  return `<div class="card" data-ci="${idx}"><div class="row" style="margin-bottom:6px"><input class="cn" value="${esc(c.name)}" ${c.sys?'disabled':''} style="font-weight:600;max-width:200px">
   <span class="pill">${c.kind==='expense'?'despesa':c.kind==='income'?'rendimento':'sistema'}</span>${c.sys?'':`<button class="b cdel" title="Apagar categoria">Apagar</button>`}<span class="ord"><button class="b ib cup" ${nb(-1)>=0?'':'disabled'} title="Subir" aria-label="Subir ${esc(c.name)}">${ico('up')}</button><button class="b ib cdn" ${nb(1)>=0?'':'disabled'} title="Descer" aria-label="Descer ${esc(c.name)}">${ico('down')}</button></span></div>
   <div class="subl">${c.subs.map((s,k)=>`<span class="chip"><input class="sn" data-k="${k}" value="${esc(s)}"><button class="b sup" data-k="${k}" ${k?'':'disabled'} title="Subir" aria-label="Subir ${esc(s)}">${ico('up')}</button><button class="b sdn" data-k="${k}" ${k<c.subs.length-1?'':'disabled'} title="Descer" aria-label="Descer ${esc(s)}">${ico('down')}</button><button class="b sdel" data-k="${k}" title="Apagar subcategoria" aria-label="Apagar subcategoria">${ico('trash')}</button></span>`).join('')||'<span class="mut">Sem subcategorias.</span>'}</div>
   <div class="row" style="margin:8px 0 0"><input class="sadd" placeholder="Nova subcategoria"><button class="b sadd-b">Adicionar</button><button type="button" class="b" ${opn('movcat',c.name,1)}>Ver movimentos</button></div></div>`;
}
// ---------- contas (Património) ----------
const monthEnd=k=>{ const [y,m]=k.split('-').map(Number); return new Date(Date.UTC(y,m,0)).toISOString().slice(0,10); };
const numFmt=(n,d=6)=>n==null||n===''||isNaN(n)?'':String(+(+n).toFixed(d)).replace('.',',');
const ccyOpts=cur=>[...new Set([...CCYS,cur].filter(Boolean))].map(c=>`<option ${c===cur?'selected':''}>${c}</option>`).join('');
// primeira data com valores (movimentos, operações, valores registados, DEGIRO)
function walletFirst(D){ const ds=[]; for(const w of D.wallet){ if(w.a.hidden) continue; if(w.rows.length) ds.push(w.rows[0].date); }
  for(const t of (S.settings.trades||[])) ds.push(t.date); for(const v of (S.settings.vals||[])) ds.push(v.date); if(D.inv&&D.inv.series.length) ds.push(D.inv.series[0].k+'-01');
  return ds.filter(d=>d>'0000-12-31').sort()[0]; }
// património no fim de cada mês, empilhado por grupo (liquidez, investimentos, bens; dívidas para baixo)
function patrimonyChart(D){
  const W=D.wallet.filter(w=>!w.a.hidden&&w.H.length); if(!W.length) return '<div class="mut">Ainda sem valores para mostrar.</div>';
  const cur=today().slice(0,7), lim={'1A':13,'5A':61}[S.patR||'1A']||600; let ks=monthsBetween((walletFirst(D)||cur+'-01').slice(0,7),cur); if(ks.length>lim) ks=ks.slice(-lim);
  if(ks.length<2) return '<div class="mut">O gráfico aparece quando houver valores em pelo menos dois meses.</div>';
  const M=ks.map(k=>{ const e=k===cur?today():monthEnd(k), o={k,liq:0,inv:0,bens:0,div:0}; for(const w of W){ const x=w.at(e); for(const g in x) o[g]+=x[g]; } o.tot=o.liq+o.inv+o.bens+o.div; return o; });
  const pos=o=>ACC_GROUPS.reduce((s,[g])=>s+Math.max(0,o[g]),0), neg=o=>ACC_GROUPS.reduce((s,[g])=>s+Math.min(0,o[g]),0);
  const Wd=680,H=220,L=62,B=22,T=10,ih=H-B-T, mx=Math.max(1,...M.map(pos)), mn=Math.min(0,...M.map(neg)), rng=mx-mn, bw=(Wd-L-6)/M.length, Y=v=>T+ih*(mx-v)/rng;
  let s=`<svg viewBox="0 0 ${Wd} ${H}" width="100%" role="img" aria-label="Evolução do património">`;
  for(let i=0;i<=4;i++){ const v=mn+rng*i/4, y=Y(v); s+=`<line class="gl" x1="${L}" x2="${Wd}" y1="${y}" y2="${y}"/><text x="${L-6}" y="${y+3}" text-anchor="end">${eur(v,0)}</text>`; }
  M.forEach((o,i)=>{ const x=L+i*bw+bw*0.15, w=Math.max(1,bw*0.7); let up=0, dn=0;
    for(const [g] of ACC_GROUPS){ const v=o[g]; if(!v) continue; const a=v>0?up:dn, b=a+v; if(v>0) up=b; else dn=b; const y1=Y(Math.max(a,b)), y2=Y(Math.min(a,b)); s+=`<rect x="${x}" y="${y1}" width="${w}" height="${Math.max(0.5,y2-y1)}" fill="${GCOL[g]}" pointer-events="none"/>`; }
    if(mn<0) s+=`<line x1="${L+i*bw}" x2="${L+(i+1)*bw}" y1="${Y(o.tot)}" y2="${Y(o.tot)}" stroke="var(--t1)" stroke-width="2" pointer-events="none"/>`;
    s+=`<rect x="${L+i*bw}" y="${T}" width="${bw}" height="${ih}" fill="transparent" data-tip="${esc(mLabel(o.k)+'\nPatrimónio: '+eur(o.tot,0)+ACC_GROUPS.map(([g,l])=>o[g]?'\n'+l+': '+eur(o[g],0):'').join(''))}"/>`;
    if(i%Math.ceil(M.length/10)===0) s+=`<text x="${x+w/2}" y="${H-6}" text-anchor="middle">${mLabel(o.k)}</text>`; });
  return s+'</svg>'+`<div class="row" style="gap:12px;margin:6px 0 0">${ACC_GROUPS.map(([g,l])=>`<span class="mut" style="display:inline-flex;align-items:center;gap:6px;font-size:12px"><i style="width:10px;height:10px;border-radius:2px;background:${GCOL[g]}"></i>${l}</span>`).join('')}${mn<0?'<span class="mut" style="font-size:12px">— linha: património líquido</span>':''}</div>`;
}
// moedas usadas que não são a base (contas e ativos)
function foreignCcys(){ const b=BASE(), s=new Set(); for(const a of (S.settings.accounts||[])) if(a.ccy&&a.ccy!==b) s.add(a.ccy); for(const x of (S.settings.assets||[])) if(x.ccy&&x.ccy!==b) s.add(x.ccy); return [...s].sort(); }
function holdingRow(w,h){
  const qty=h.qty!=null?numFmt(h.qty,8)+(h.asset&&h.asset.unit?' '+esc(h.asset.unit):''):'', other=h.ccy&&h.ccy!==BASE();
  const name=h.k==='cash'?`${partG(h,h.val)==='div'?'Margem':'Dinheiro'}${other?' ('+esc(h.ccy)+')':''}`:esc(h.name);
  const sub=h.k==='cash'?`${h.n} movimentos`:h.k==='degiro'?`${h.n} posições${S.tab==='invs'?'':` · <a href="#/investimentos/${esc(w.a.id)}" class="goinv" data-acc-go="${esc(w.a.id)}">ver nos Investimentos</a>`}`:`${h.price!=null?money(h.price,h.ccy)+' por unidade':'sem preço'}${h.cost!=null&&h.qty>0?' · custo '+money(h.cost,h.ccy):''}`;
  return `<tr data-acc="${esc(w.a.id)}" ${h.asset?`data-asset="${esc(h.asset.id)}"`:''}><td><span class="pill">${esc((CLASSES[h.cls]||CLASSES.security).l.split(' (')[0])}</span> ${name}<div class="mut" style="font-size:11px">${sub}</div></td><td class="n">${qty}</td>
   <td class="n">${other?money(h.valCcy,h.ccy):''}</td><td class="n ${cls(h.val||0)}"><b>${h.val==null?(h.valCcy!=null?'<span class="neg" title="Falta o câmbio">sem câmbio</span>':'–'):eur(h.val)}</b></td>
   <td style="white-space:nowrap;text-align:right">${h.asset?`<button class="b hedit" title="Editar ou ver o histórico">Editar</button>`:''}</td></tr>`;
}
// empréstimos ligados a um bem, e o bem a que um empréstimo está ligado
const loansOf=id=>(S.settings.accounts||[]).filter(x=>accKind(x)==='debt'&&!isCard(x)&&x.link===id);
// cartão de uma conta; `here` = já na página da conta (sem a tabela das posições nem o botão Detalhe)
function accCard(w,here){ const a=w.a, k=w.kind, h=w.H[0], other=a.ccy&&a.ccy!==BASE(), D=CACHE;
  const info=[kindLabel(a)];
  if(movBased(a)&&k!=='invest') info.push(w.n+' movimentos');
  if(!movBased(a)) info.push(h?`último valor ${fdate(h.upd)} · ${h.n} registados`:'sem valores registados');
  if(other) info.push(esc(a.ccy)+(h&&h.valCcy!=null&&k!=='invest'?' '+money(h.valCcy,a.ccy):''));
  let extra='';
  if(k==='asset'){ const L=loansOf(a.id); if(L.length){ const ws=L.map(x=>D&&D.wallet.find(y=>y.a.id===x.id)).filter(Boolean), debt=sum(ws,y=>y.val||0);
    extra=`<div class="mut" style="font-size:12px;margin-top:6px">Crédito ligado: ${ws.map(y=>`<button type="button" class="lk" ${opn('acc',y.a.id,1)}>${esc(y.a.name)}</button> ${eur(y.val||0)}`).join(', ')} · <b>é teu: ${eur((w.val||0)+debt)}</b></div>`; } }
  if(k==='debt'&&!isCard(a)&&a.link){ const b=accById(a.link); if(b) extra=`<div class="mut" style="font-size:12px;margin-top:6px">Ligado a <button type="button" class="lk" ${opn('acc',b.id,1)}>${accHtml(b)}</button></div>`; }
  const btn=[];
  if(movBased(a)) btn.push(`<button class="b accmov" title="Adicionar um movimento à mão">+ Movimento</button>`);
  if(k==='invest') btn.push(`<button class="b acctrade" title="Registar uma compra ou venda de títulos, cripto ou metais">+ Operação</button>`);
  if(!movBased(a)) btn.push(`<button class="b accval" title="Registar o ${k==='debt'?'capital em dívida':'valor'} numa data e ver o histórico">${k==='debt'?'+ Capital em dívida':'+ Valor'}</button>`);
  if(w.n) btn.push('<button class="b accsee">Ver movimentos</button>');
  btn.push('<button class="b accedit">Editar conta</button>');
  if(!here) btn.push(`<button class="b patgo" data-acc="${esc(a.id)}" title="Abrir a página desta conta">Detalhe ${ico('right')}</button>`);
  return `<div class="card" data-acc="${esc(a.id)}"><div class="row" style="justify-content:space-between;margin:0"><div class="row" style="margin:0;gap:10px">${accChip(a)}<div><b>${esc(a.name)}</b><div class="mut" style="font-size:12px">${info.join(' · ')}</div></div></div>
   <div class="row" style="margin:0"><b class="${cls(w.val)}" style="font-size:17px">${w.noRate?'<span class="neg" title="Falta o câmbio">sem câmbio</span>':eur(w.val)}</b></div></div>
   ${k==='invest'&&w.H.length&&!here?`<div class="tw" style="margin-top:6px"><table><thead><tr><th>Posição</th><th class="n">Quantidade</th><th class="n">Valor na moeda</th><th class="n">Valor</th><th></th></tr></thead><tbody>${w.H.map(h=>holdingRow(w,h)).join('')}</tbody></table></div>`:''}
   ${extra}<div class="row" style="margin:8px 0 0;gap:6px">${btn.join('')}</div></div>`; }
// ---------- formulários: conta ----------
function rawAccNames(){ const s=new Set(); for(const r of mergedRows()){ if(r.accId) continue; s.add(r.src==='degiro'?accName('degiro'):r.account); } s.delete(undefined); s.delete(''); return [...s].sort(); }
function closeModal(){ document.querySelectorAll('.modal').forEach(m=>m.remove()); S.aedit=S.medit=S.tedit=S.vedit=S.xedit=null; }
function modal(html){ document.querySelectorAll('.modal').forEach(m=>m.remove()); const m=document.createElement('div'); m.className='modal'; m.innerHTML=`<div class="card">${html}</div>`; document.body.appendChild(m);
  m.addEventListener('mousedown',e=>{ if(e.target===m) closeModal(); }); const q=(s,ev,fn)=>m.querySelectorAll(s).forEach(e=>e.addEventListener(ev,fn)); return {m,q,v:s=>{ const e=m.querySelector(s); return e?e.value:null; }}; }
function openAcc(id){ const a=id?accById(id):null; S.aedit={id:a?a.id:null,a:a?JSON.parse(JSON.stringify(a)):newAcc('','banco','azul','cash')}; renderAcc(); }
// tipos para onde a conta pode mudar sem perder dados: movimentos só em contas de movimentos, operações só em
// investimento, valores registados só em bens e empréstimos
function kindLocks(id){ if(!id) return {}; const D=derive(), w=D.wallet.find(x=>x.a.id===id); if(!w) return {};
  const mov=w.n>0, trd=(S.settings.trades||[]).some(t=>t.acc===id)||isDegiroAcc(w.a), val=(S.settings.vals||[]).some(v=>v.acc===id), L={};
  for(const k of ['cash','invest','asset','debt']) for(const card of k==='debt'?[true,false]:[k!=='asset']){
    const why=mov&&!card&&k!=='invest'&&k!=='cash'?'tem movimentos':trd&&k!=='invest'?'tem operações de compra e venda':val&&card?'tem valores registados':'';
    if(why) L[k+(k==='debt'?(card?':card':':loan'):'')]=why; }
  return L; }
function renderAcc(){
  const ed=S.aedit; if(!ed) return; const a=ed.a, D=derive(), w=D.wallet.find(x=>x.a.id===ed.id), raws=rawAccNames(), k=accKind(a), lock=kindLocks(ed.id);
  const others=(S.settings.accounts||[]).filter(x=>x.id!==ed.id&&accKind(x)===k&&movBased(x)===movBased(a));
  const owner=n=>{ const o=accFind(n); return o&&o.id!==ed.id?o.name:''; }, used=w&&(w.n||w.H.length);
  const manualRows=(w?w.rows:[]).filter(t=>t.src==='manual').slice().reverse(), mb=movBased(a), card=isCard(a);
  const kLock=x=>x==='debt'?(lock['debt:card']&&lock['debt:loan']):lock[x], assets=(S.settings.accounts||[]).filter(x=>accKind(x)==='asset');
  const {m,q,v}=modal(`<h2>${ed.id?'Editar conta':'Nova conta'}</h2>
   <div class="row"><input id="aname" placeholder="Nome, ex.: Conta à ordem, Binance, Casa de Braga, Crédito habitação" value="${esc(a.name)}" style="flex:1"></div>
   <div style="margin-bottom:6px"><b style="font-size:13px">Tipo</b></div>
   <div class="row" style="gap:6px;margin-bottom:4px">${Object.entries(KINDS_ACC).map(([x,o])=>`<button type="button" class="b kb ${k===x?'pri':''}" data-k="${x}" aria-pressed="${k===x}" ${kLock(x)&&k!==x?`disabled title="Não pode mudar: a conta ${esc(kLock(x))}"`:''}>${esc(o.l)}</button>`).join('')}</div>
   <div class="mut" style="font-size:12px;margin-bottom:8px">${esc(KINDS_ACC[k].d)}</div>
   ${k==='debt'?`<div class="row"><span class="mut">Tipo de dívida</span><select id="adebt">${Object.entries(DEBTS).map(([x,[l]])=>`<option value="${x}" ${(a.debt||'other')===x?'selected':''} ${lock[x==='card'?'debt:card':'debt:loan']&&(x==='card')!==card?'disabled':''}>${esc(l)}</option>`).join('')}</select>
     ${card?'':`<span class="mut">Ligado ao bem</span><select id="alink"><option value="">— nenhum —</option>${assets.map(x=>`<option value="${esc(x.id)}" ${a.link===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select>`}</div>
    <div class="mut" style="font-size:12px;margin-bottom:8px">${card?'Importa o extrato do cartão como o de um banco. As compras contam como despesa e aumentam a dívida. O pagamento do cartão a partir do banco deve ficar como «Transf. própria» nas duas contas, para não contar duas vezes.':'Regista o capital em dívida em datas (vem na app ou na caderneta do banco). Ligado a um bem, o bem mostra quanto é teu: o valor menos a dívida.'}</div>`:''}
   <div style="margin-bottom:6px"><b style="font-size:13px">Ícone</b></div>
   <div class="icpick c-${esc(a.color)}">${ICON_GROUPS.map(([g,L])=>`<div class="mut" style="font-size:11px;margin:4px 0 2px">${esc(g)}</div><div>${L.map(([x,l])=>`<button type="button" class="b icb ${a.icon===x?'on':''}" data-k="${x}" title="${esc(l)}" aria-label="${esc(l)}" aria-pressed="${a.icon===x}">${iconSvg(x,'aic big')}</button>`).join('')}</div>`).join('')}</div>
   <div style="margin:8px 0 6px"><b style="font-size:13px">Cor</b></div>
   <div class="colpick">${Object.entries(COLORS).map(([x,[l]])=>`<button type="button" class="colb c-${x} ${a.color===x?'on':''}" data-k="${x}" title="${esc(l)}" aria-label="${esc(l)}" aria-pressed="${a.color===x}"></button>`).join('')}</div>
   <div class="row" style="margin-top:10px"><span class="mut">Moeda</span><select id="accy">${ccyOpts(a.ccy||BASE())}</select>${mb?`<span class="mut">${card?'Em dívida no início':'Saldo inicial'}</span><input id="aopen" inputmode="decimal" value="${esc(numFmt(card?-(a.open||0):(a.open||0),2))}" style="width:100px">`:''}</div>
   ${mb?`<div class="mut" style="font-size:12px;margin-bottom:8px">${card?'O saldo do cartão é o que vem no extrato ou, sem ele, a dívida inicial mais os movimentos.':'O dinheiro da conta é o saldo que vem no extrato ou, sem ele, o saldo inicial mais os movimentos (importados ou escritos à mão).'}</div>`:''}
   ${manualRows.length?`<details style="margin-bottom:8px"><summary class="mut">Movimentos escritos à mão (${manualRows.length})</summary><div class="tw"><table><tbody>${manualRows.slice(0,100).map(t=>`<tr><td>${fdate(t.date)}</td><td>${esc(t.desc)}</td><td class="n ${cls(t.amount)}">${money(t.amountOrig??t.amount,t.ccy||a.ccy)}</td><td><button class="b mdel" data-id="${esc(t.id)}" title="Apagar" aria-label="Apagar">${ico('trash')}</button></td></tr>`).join('')}</tbody></table></div></details>`:''}
   ${mb?`<div style="margin-bottom:8px"><b style="font-size:13px">Nomes nos extratos ligados a esta conta</b><div class="mut" style="font-size:12px">Os movimentos importados com estes nomes ficam nesta conta. Junta vários para tratar dois extratos como a mesma conta.</div>
    <div>${raws.map(n=>`<label class="chip" style="gap:6px;padding:2px 8px"><input type="checkbox" class="aal" value="${esc(n)}" ${(a.aliases||[]).includes(n)?'checked':''}>${esc(n)}${owner(n)?` <span class="mut" style="font-size:11px">(em ${esc(owner(n))})</span>`:''}</label>`).join(' ')||'<span class="mut">Nenhum extrato importado.</span>'}</div></div>`:''}
   <label class="row" style="gap:6px"><input type="checkbox" id="ahid" ${a.hidden?'checked':''}>Arquivada (fica fora do património)</label>
   <div class="row" style="justify-content:space-between;margin:12px 0 0"><div class="row" style="margin:0">${ed.id?`<button class="b" id="adel">${ico('trash')} Apagar…</button>`:''}</div><div class="row" style="margin:0"><button class="b" id="acancel">Cancelar</button><button class="b pri" id="asave">Guardar</button></div></div>
   ${ed.id?`<div id="adelbox" style="display:none;margin-top:10px" class="warn">${used?`Esta conta tem ${mb?'movimentos ou posições':'valores registados'}. Para a apagar, junta-a a outra conta do mesmo tipo (passa tudo para lá)${others.length?'':', ou apaga primeiro os dados'}:<div class="row" style="margin:6px 0 0"><select id="amerge">${others.map(o=>`<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('')}</select><button class="b" id="amergego" ${others.length?'':'disabled'}>Juntar e apagar</button></div>`:`Apagar «${esc(a.name)}»? <button class="b" id="adelgo">Apagar</button>`}</div>`:''}`);
  const keep=()=>{ a.name=v('#aname')??a.name; a.ccy=v('#accy')||a.ccy; const o=v('#aopen'); if(o!=null) a.open=(num(o)||0)*(isCard(a)?-1:1);
    const d=v('#adebt'); if(d) a.debt=d; const l=v('#alink'); if(l!=null) a.link=l||undefined;
    const al=m.querySelectorAll('.aal'); if(al.length) a.aliases=[...new Set([...(a.aliases||[]).filter(n=>!raws.includes(n)),...[...al].filter(e=>e.checked).map(e=>e.value)])];
    const h=m.querySelector('#ahid'); if(h) a.hidden=h.checked; };
  // ao mudar de tipo, o ícone e a cor acompanham se ainda forem os do tipo anterior
  const retype=(nk,nd)=>{ const ok=accKind(a), oi=kindIcon(ok,a.debt), oc=KINDS_ACC[ok].color, ni=kindIcon(nk,nd);
    if(a.icon===oi||!ed.id&&!a.name) a.icon=ni; if(a.color===oc) a.color=KINDS_ACC[nk].color;
    a.kind=nk; if(nk==='debt') a.debt=nd; else { delete a.debt; delete a.link; } if(nk==='debt'&&nd==='card') delete a.link; };
  q('.kb','click',e=>{ keep(); const nk=e.currentTarget.dataset.k; if(nk===accKind(a)) return;
    const nd=lock['debt:loan']?'card':lock['debt:card']?'mortgage':(a.aliases||[]).length?'card':'mortgage';
    retype(nk,nk==='debt'?nd:undefined); renderAcc(); });
  q('#adebt','change',()=>{ const d0=a.debt; keep(); const nd=a.debt; a.debt=d0; retype('debt',nd); renderAcc(); });
  q('.icb','click',e=>{ keep(); a.icon=e.currentTarget.dataset.k; renderAcc(); });
  q('.colb','click',e=>{ keep(); a.color=e.currentTarget.dataset.k; renderAcc(); });
  q('.mdel','click',async e=>{ keep(); if(!confirm('Apagar este movimento?')) return; await delManual(e.currentTarget.dataset.id); render(); renderAcc(); });
  q('#acancel','click',closeModal);
  q('#adel','click',()=>{ const b=m.querySelector('#adelbox'); if(b) b.style.display=b.style.display==='none'?'block':'none'; });
  q('#adelgo','click',async()=>{ await deleteAcc(ed.id,null); closeModal(); render(); });
  q('#amergego','click',async()=>{ const to=v('#amerge'); if(!to) return; await deleteAcc(ed.id,to); closeModal(); render(); toast('Contas juntas'); });
  q('#asave','click',async()=>{ keep(); a.name=(a.name||'').trim(); if(!a.name) return toast('Dá um nome à conta');
    if((S.settings.accounts||[]).some(x=>x.id!==ed.id&&x.name.toLowerCase()===a.name.toLowerCase())) return toast('Já existe uma conta com esse nome');
    if(!movBased(a)){ a.aliases=[]; a.open=0; }
    await saveAcc(ed.id,a); closeModal(); render(); toast('Conta guardada'); });
}
// guarda uma conta: tira os nomes de extrato a outras contas, e atualiza as regras que usavam o nome antigo
async function saveAcc(id,a){
  const L=S.settings.accounts=S.settings.accounts||[], old=id?accById(id):null;
  for(const o of L) if(o.id!==a.id) o.aliases=(o.aliases||[]).filter(n=>!(a.aliases||[]).includes(n));
  if(old&&old.name!==a.name){ for(const r of S.settings.rules) for(const c of (r.conds||[])) if(c.f==='account') c.v=(c.v||[]).map(x=>x===old.name?a.name:x);
    S.f.acc=S.f.acc.map(n=>n===old.name?a.name:n); }
  if(old) L[L.indexOf(old)]=a; else L.push(a);
  await saveSettings();
}
// apaga uma conta; com `into`, passa para lá os nomes de extrato, movimentos à mão, operações e valores
async function deleteAcc(id,into){
  const st=S.settings, a=accById(id); if(!a) return;
  if(into){ const t=accById(into); if(t){ t.aliases=[...new Set([...(t.aliases||[]),...(a.aliases||[])])];
    for(const x of (st.trades||[])) if(x.acc===id) x.acc=into; for(const x of (st.vals||[])) if(x.acc===id) x.acc=into;
    const b=S.batches[MANUAL_BATCH]; if(b&&b.rows.some(r=>r.accId===id)){ b.rows.forEach(r=>{ if(r.accId===id){ r.accId=into; r.account=t.name; } }); await saveBatch(b); } } }
  else { st.trades=(st.trades||[]).filter(x=>x.acc!==id); st.vals=(st.vals||[]).filter(x=>x.acc!==id); }
  st.accounts=st.accounts.filter(x=>x.id!==id); for(const x of st.accounts) if(x.link===id) x.link=into||undefined;
  GL.dropAcc(st,id,into); S.f.acc=S.f.acc.filter(n=>n!==a.name); pruneAssets();
  await saveSettings();
}
// ativos que já não têm operações nem valores em nenhuma conta
function pruneAssets(){ const st=S.settings, u=new Set([...(st.trades||[]).map(t=>t.asset),...(st.vals||[]).map(v=>v.asset)]); st.assets=(st.assets||[]).filter(x=>u.has(x.id)); }
// ---------- formulários: operação (compra/venda) e valor ----------
const COT_CLS=['security','crypto','metal'];
const clsOpts=(L,cur)=>L.map(k=>`<option value="${k}" ${cur===k?'selected':''}>${esc(CLASSES[k].l)}</option>`).join('');
function newAssetFields(n){ const metal=n.cls==='metal';
  return `<div class="row"><select id="ncls">${clsOpts(COT_CLS,n.cls)}</select><input id="nname" placeholder="Nome, ex.: Bitcoin, Vanguard All-World" value="${esc(n.name||'')}" style="flex:1;min-width:160px"><select id="nccy">${ccyOpts(n.ccy||BASE())}</select></div>
   <div class="row"><span class="mut">Cotação</span><select id="nqsrc">${[['fx','Cripto ou metal (Alpha Vantage)'],['stock','Ação ou ETF (Alpha Vantage)'],['none','Só à mão']].map(([k,l])=>`<option value="${k}" ${n.qsrc===k?'selected':''}>${l}</option>`).join('')}</select>
    ${n.qsrc!=='none'?`<input id="nsym" value="${esc(n.sym||'')}" placeholder="${n.qsrc==='fx'?'BTC, ETH, XAU…':'ex.: VWCE.DEX'}" style="width:110px">`:''}
    <span class="mut">Unidade</span>${metal?`<select id="nunit">${[['g','gramas'],['oz','onças troy']].map(([k,l])=>`<option value="${k}" ${n.unit===k?'selected':''}>${l}</option>`).join('')}</select>`:`<input id="nunit" value="${esc(n.unit||'')}" placeholder="ex.: BTC, un." style="width:80px">`}</div>
    <div class="mut" style="font-size:12px;margin-bottom:8px">Ouro: símbolo XAU (prata XAG), cotado por onça e convertido para gramas se escolheres gramas. A chave da Alpha Vantage configura-se em Património › Visão geral.</div>`; }
function readNew(m,n){ const g=s=>{ const e=m.querySelector(s); return e?e.value:null; }; for(const [k,s] of [['cls','#ncls'],['name','#nname'],['ccy','#nccy'],['qsrc','#nqsrc'],['sym','#nsym'],['unit','#nunit']]){ const x=g(s); if(x!=null) n[k]=k==='sym'?x.trim().toUpperCase():x; } }
// quantidade de um ativo numa conta (soma das operações)
const heldQty=(accId,assetId)=>(S.settings.trades||[]).reduce((s,t)=>t.acc===accId&&t.asset===assetId?s+t.qty:s,0);
function openTrade(accId,assetId){ const mine=[...new Set((S.settings.trades||[]).filter(t=>t.acc===accId).map(t=>t.asset))].filter(id=>{ const x=assetById(id); return x&&COT_CLS.includes(x.cls); });
  S.tedit={accId,asset:assetId||mine[0]||'new',side:'buy',date:today(),qty:'',price:'',fee:'',n:{cls:'crypto',name:'',ccy:BASE(),qsrc:'fx',sym:'',unit:''}}; renderTrade(); }
function renderTrade(){ const e=S.tedit; if(!e) return; const a=accById(e.accId); if(!a) return; const L=(S.settings.assets||[]).filter(x=>COT_CLS.includes(x.cls)).sort((x,y)=>(heldQty(e.accId,y.id)?1:0)-(heldQty(e.accId,x.id)?1:0)), as=e.asset==='new'?null:assetById(e.asset), ccy=as?as.ccy:e.n.ccy;
  if(e.n.cls==='metal'&&!e.n.unit) e.n.unit='g';
  const {m,q,v}=modal(`<h2>Operação em ${accHtml(a)}</h2>
   <div class="row"><span class="mut">Ativo</span><select id="tas">${L.map(x=>`<option value="${esc(x.id)}" ${e.asset===x.id?'selected':''}>${esc(x.name)}${x.sym?' ('+esc(x.sym)+')':''}${heldQty(e.accId,x.id)?' · tens '+numFmt(heldQty(e.accId,x.id),8):''}</option>`).join('')}<option value="new" ${e.asset==='new'?'selected':''}>Novo ativo…</option></select></div>
   ${e.asset==='new'?newAssetFields(e.n):''}
   <div class="row"><select id="tside"><option value="buy" ${e.side==='buy'?'selected':''}>Compra</option><option value="sell" ${e.side==='sell'?'selected':''}>Venda</option></select><input type="date" id="tdate" value="${esc(e.date)}"></div>
   <div class="row"><span class="mut">Quantidade</span><input id="tqty" inputmode="decimal" value="${esc(e.qty)}" style="width:110px"><span class="mut">Preço por unidade (${esc(ccy)})</span><input id="tprice" inputmode="decimal" value="${esc(e.price)}" placeholder="opcional" style="width:110px"><span class="mut">Comissão</span><input id="tfee" inputmode="decimal" value="${esc(e.fee)}" placeholder="0" style="width:80px"></div>
   <div class="mut" style="font-size:12px">Sem preço, a compra conta como saldo inicial de custo desconhecido (para algo que já tinhas). O preço também serve como cotação até haver uma mais recente.</div>
   <div class="row" style="justify-content:flex-end;margin:12px 0 0"><button class="b" id="tcancel">Cancelar</button><button class="b pri" id="tsave">Guardar</button></div>`);
  const keep=()=>{ e.asset=v('#tas')||e.asset; e.side=v('#tside')||e.side; e.date=v('#tdate')||e.date; e.qty=v('#tqty')??e.qty; e.price=v('#tprice')??e.price; e.fee=v('#tfee')??e.fee; readNew(m,e.n); };
  q('#tas','change',()=>{ keep(); renderTrade(); }); q('#ncls','change',()=>{ keep(); if(e.n.cls==='security'&&e.n.qsrc==='fx') e.n.qsrc='stock'; if(e.n.cls!=='security'&&e.n.qsrc==='stock') e.n.qsrc='fx'; if(e.n.cls==='metal'&&!e.n.sym) e.n.sym='XAU'; renderTrade(); });
  q('#nqsrc','change',()=>{ keep(); renderTrade(); });
  q('#tcancel','click',closeModal);
  q('#tsave','click',async()=>{ keep(); const qty=num(e.qty), price=e.price.trim()===''?null:num(e.price), fee=num(e.fee)||0;
    if(!e.date) return toast('Escolhe a data'); if(!qty||qty<=0) return toast('Escreve a quantidade'); if(e.asset==='new'&&!e.n.name.trim()) return toast('Dá um nome ao ativo');
    if(e.side==='sell'){ const h=as?heldQty(a.id,as.id):0; if(qty>h+1e-9) return toast('Só tens '+numFmt(h,8)+' deste ativo nesta conta'); }
    const st=S.settings; st.assets=st.assets||[]; st.trades=st.trades||[]; let x=as;
    if(!x){ x={id:rid('s_'),cls:e.n.cls,name:e.n.name.trim(),sym:e.n.qsrc==='none'?'':e.n.sym,ccy:e.n.ccy,unit:e.n.unit||'',qsrc:e.n.qsrc,price:null,priceDate:'',hist:[]}; st.assets.push(x); }
    st.trades.push({id:rid('t_'),acc:a.id,asset:x.id,date:e.date,qty:e.side==='sell'?-qty:qty,price,fee});
    if(price!=null&&(!x.priceDate||e.date>=x.priceDate)){ x.price=price; x.priceDate=e.date; }
    await saveSettings(); closeModal(); render(); toast('Operação guardada'); });
}
// valor de um bem ou capital em dívida de um empréstimo, em datas (com o histórico para apagar)
function openVal(accId){ S.vedit={accId,date:today(),value:''}; renderVal(); }
function renderVal(){ const e=S.vedit; if(!e) return; const a=accById(e.accId); if(!a) return; const debt=accKind(a)==='debt', st=S.settings;
  const vs=(st.vals||[]).filter(y=>y.acc===a.id).sort((p,q)=>q.date.localeCompare(p.date));
  const {m,q,v}=modal(`<h2>${debt?'Capital em dívida':'Valor'} · ${accHtml(a)}</h2>
   <div class="row"><input type="date" id="vdate" value="${esc(e.date)}"><span class="mut">${debt?'Capital em dívida':'Valor'} (${esc(a.ccy||BASE())})</span><input id="vval" inputmode="decimal" value="${esc(e.value)}" style="width:130px"><button class="b pri" id="vsave">Registar</button></div>
   <div class="mut" style="font-size:12px;margin-bottom:8px">${debt?'Escreve quanto ainda deves nessa data (positivo): conta como património negativo.':'Quanto vale nessa data. O valor mantém-se até registares outro.'} Registar outra vez na mesma data substitui o valor.</div>
   <b style="font-size:13px">Histórico</b><div class="tw"><table><tbody>${vs.map(y=>`<tr><td>${fdate(y.date)}</td><td class="n">${money(y.value,a.ccy||BASE())}</td><td><button class="b vdel" data-id="${esc(y.id)}" title="Apagar" aria-label="Apagar">${ico('trash')}</button></td></tr>`).join('')||'<tr><td class="mut">Nenhum valor registado.</td></tr>'}</tbody></table></div>
   <div class="row" style="justify-content:flex-end;margin:12px 0 0"><button class="b" id="vcancel">Fechar</button></div>`);
  q('#vcancel','click',closeModal);
  q('.vdel','click',async ev=>{ if(!confirm('Apagar este valor?')) return; st.vals=st.vals.filter(y=>y.id!==ev.currentTarget.dataset.id); await saveSettings(); render(); renderVal(); });
  q('#vsave','click',async()=>{ e.date=v('#vdate'); e.value=v('#vval'); const val=num(e.value); if(!e.date) return toast('Escolhe a data'); if(val==null) return toast('Escreve o valor');
    st.vals=(st.vals||[]).filter(y=>!(y.acc===a.id&&y.date===e.date)); st.vals.push({id:rid('v_'),acc:a.id,date:e.date,value:Math.abs(val)});
    e.value=''; await saveSettings(); render(); renderVal(); toast('Valor registado'); });
}
// ---------- formulário: posição (ativo nesta conta) ----------
function openAsset(accId,assetId){ const x=assetById(assetId); if(!x) return; S.xedit={accId,x:JSON.parse(JSON.stringify(x))}; renderAsset(); }
function renderAsset(){ const e=S.xedit; if(!e) return; const a=accById(e.accId), x=e.x, st=S.settings;
  const trs=(st.trades||[]).filter(t=>t.acc===e.accId&&t.asset===x.id).sort((p,q)=>q.date.localeCompare(p.date));
  const {m,q,v}=modal(`<h2>${esc(x.name)} <span class="mut" style="font-weight:400">em ${esc(a?a.name:'')}</span></h2>
   <div class="row"><input id="xname" value="${esc(x.name)}" style="flex:1"><select id="xcls">${clsOpts(COT_CLS,x.cls)}</select><select id="xccy">${ccyOpts(x.ccy)}</select></div>
   <div class="row"><span class="mut">Cotação</span><select id="xqsrc">${[['fx','Cripto ou metal (Alpha Vantage)'],['stock','Ação ou ETF (Alpha Vantage)'],['none','Só à mão']].map(([k,l])=>`<option value="${k}" ${x.qsrc===k?'selected':''}>${l}</option>`).join('')}</select><input id="xsym" value="${esc(x.sym||'')}" placeholder="símbolo" style="width:100px"><span class="mut">Unidade</span><input id="xunit" value="${esc(x.unit||'')}" style="width:70px"></div>
    <div class="row"><span class="mut">Preço atual por unidade (${esc(x.ccy)})</span><input id="xprice" inputmode="decimal" value="${esc(numFmt(x.price))}" style="width:120px">${x.priceDate?`<span class="mut" style="font-size:12px">${fdate(x.priceDate)}</span>`:''}</div>
    <b style="font-size:13px">Operações</b><div class="tw"><table><tbody>${trs.map(t=>`<tr><td>${fdate(t.date)}</td><td>${t.qty>0?'Compra':'Venda'}${t.note?' <span class="mut">('+esc(t.note)+')</span>':''}</td><td class="n">${numFmt(Math.abs(t.qty),8)}</td><td class="n">${t.price==null?'<span class="mut">custo desconhecido</span>':money(t.price,x.ccy)}</td><td><button class="b tdel" data-id="${esc(t.id)}" title="Apagar" aria-label="Apagar">${ico('trash')}</button></td></tr>`).join('')||'<tr><td class="mut">Nenhuma.</td></tr>'}</tbody></table></div>
   <div class="row" style="justify-content:space-between;margin:12px 0 0"><button class="b" id="xdel">${ico('trash')} Apagar posição</button><div class="row" style="margin:0"><button class="b" id="xadd">+ Operação</button><button class="b" id="xcancel">Fechar</button><button class="b pri" id="xsave">Guardar</button></div></div>`);
  const keep=()=>{ x.name=(v('#xname')||x.name).trim(); x.cls=v('#xcls')||x.cls; x.ccy=v('#xccy')||x.ccy; { x.qsrc=v('#xqsrc')||x.qsrc; x.sym=(v('#xsym')||'').trim().toUpperCase(); x.unit=(v('#xunit')||'').trim(); const p=v('#xprice'); const pv=p.trim()===''?null:num(p); if(pv!==x.price){ x.price=pv; x.priceDate=pv==null?'':today(); if(pv!=null){ x.hist=(x.hist||[]).filter(h=>h.date!==today()); x.hist.push({date:today(),price:pv}); } } } };
  const saveX=async()=>{ const L=S.settings.assets, i=L.findIndex(y=>y.id===x.id); if(i>=0) L[i]=x; await saveSettings(); };
  q('.tdel','click',async ev=>{ keep(); if(!confirm('Apagar esta operação?')) return; st.trades=st.trades.filter(t=>t.id!==ev.currentTarget.dataset.id); await saveX(); pruneAssets(); await saveSettings(); render(); if(assetById(x.id)) renderAsset(); else closeModal(); });
  q('#xdel','click',async()=>{ if(!confirm('Apagar todas as operações de «'+x.name+'» nesta conta?')) return; st.trades=(st.trades||[]).filter(t=>!(t.acc===e.accId&&t.asset===x.id)); pruneAssets(); await saveSettings(); closeModal(); render(); });
  q('#xadd','click',async()=>{ keep(); await saveX(); const id=x.id, ac=e.accId; closeModal(); render(); openTrade(ac,id); });
  q('#xcancel','click',closeModal);
  q('#xsave','click',async()=>{ keep(); if(!x.name) return toast('Dá um nome'); await saveX(); closeModal(); render(); toast('Guardado'); });
}
// ---------- movimentos escritos à mão (carteira física, contas sem extrato…) ----------
function openManual(accId){ S.medit={accId,date:today(),desc:'',amount:'',dir:'out',cat:'',kind:''}; renderManual(); }
function renderManual(){
  const e=S.medit; if(!e) return; const a=accById(e.accId); if(!a) return;
  const {m,q,v}=modal(`<h2>Movimento em ${accHtml(a)}</h2>
   <div class="row"><input type="date" id="mdate" value="${esc(e.date)}"><select id="mdir"><option value="out" ${e.dir==='out'?'selected':''}>Saída (−)</option><option value="in" ${e.dir==='in'?'selected':''}>Entrada (+)</option></select><input id="mamt" inputmode="decimal" placeholder="Valor em ${esc(a.ccy||BASE())}" value="${esc(e.amount)}" style="width:120px"></div>
   <div class="row"><input id="mdesc" placeholder="Descrição, ex.: Café, Levantamento" value="${esc(e.desc)}" style="flex:1"></div>
   <div class="row"><span class="mut">Categoria</span>${catSelect(e.cat,'mcat',true).replace('— escolher —','— pelas regras —')}<select id="mkind"><option value="">Tipo pelo sinal</option>${Object.entries(KINDS).map(([k,l])=>`<option value="${k}" ${e.kind===k?'selected':''}>${l}</option>`).join('')}</select></div>
   <div class="mut" style="font-size:12px">Um levantamento no banco que vai para a carteira física: regista aqui uma entrada do tipo «Transf. própria»; fica emparelhada com a saída do banco e não conta como rendimento nem gasto.</div>
   <div class="row" style="justify-content:flex-end;margin:12px 0 0"><button class="b" id="mcancel">Cancelar</button><button class="b" id="mmore">Guardar e outro</button><button class="b pri" id="msave">Guardar</button></div>`);
  q('#mcancel','click',closeModal);
  const save=async more=>{ const amt=num(v('#mamt')), d=v('#mdate'), desc=v('#mdesc').trim();
    if(!d) return toast('Escolhe a data'); if(amt==null||!amt) return toast('Escreve o valor'); if(!desc) return toast('Escreve uma descrição');
    const amount=Math.round(Math.abs(amt)*100)/100*(v('#mdir')==='in'?1:-1), ck=v('.mcat'), kind=v('#mkind');
    await addManual(a,{date:d,desc,amount},ck?splitKey(ck):null,kind||null);
    const keepE=more?{...S.medit,desc:'',amount:'',date:d,dir:v('#mdir'),cat:ck,kind}:null; closeModal(); render(); if(keepE){ S.medit=keepE; renderManual(); } toast('Movimento guardado'); };
  q('#msave','click',()=>save(false)); q('#mmore','click',()=>save(true));
}
async function addManual(a,row,cat,kind){
  const b=S.batches[MANUAL_BATCH]||{id:MANUAL_BATCH,filename:'Movimentos à mão',source:'manual',rows:[]};
  const id='mn-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6), order=b.rows.reduce((x,r)=>Math.max(x,r.order||0),0)+1;
  b.rows.push({id,src:'manual',accId:a.id,account:a.name,date:row.date,desc:row.desc,amount:row.amount,order});
  const ds=b.rows.map(r=>r.date).sort(); b.from=ds[0]; b.to=ds.at(-1); b.count=b.rows.length; b.importedAt=b.importedAt||new Date().toISOString();
  if(cat||kind){ const ck=cat||(kind==='transfer'?['Transferências','Internas']:kind==='pass'?['Transferências','De terceiros']:[OUT,NOCAT]), ct=getCat(ck[0]); S.settings.overrides[id]={category:ck[0],sub:ck[1]||'',kind:kind||(ct&&ct.kind==='income'?'income':ct&&ct.kind==='expense'?'expense':row.amount>0?'income':'expense')}; tagNew({...b.rows.at(-1)}); }
  await saveBatch(b); await saveSettings();
}
async function delManual(id){
  const b=S.batches[MANUAL_BATCH]; if(!b) return; b.rows=b.rows.filter(r=>r.id!==id); delete S.settings.overrides[id]; delete S.settings.splits[id]; delete S.settings.offsets[id]; delete S.settings.abNo[id]; TG.forget(S.settings,id); const files=Notas.forget(S.settings,id); for(const [k,v] of Object.entries(S.settings.offsets)) if(v===id||(v&&v.a===id)) delete S.settings.offsets[k]; S.sel.delete(id);
  if(b.rows.length){ const ds=b.rows.map(r=>r.date).sort(); b.from=ds[0]; b.to=ds.at(-1); b.count=b.rows.length; await saveBatch(b); } else await delBatch(MANUAL_BATCH);
  if(await saveSettings()) delFiles(files);
}
// cotações dos ativos e câmbios das moedas (Alpha Vantage, via servidor)
async function refreshAccQuotes(){
  const st=S.settings, used=new Set((st.trades||[]).map(t=>t.asset)), L=(st.assets||[]).filter(x=>COT_CLS.includes(x.cls)&&x.sym&&x.qsrc!=='none'&&used.has(x.id)), fc=foreignCcys(), b=BASE();
  if(!L.length&&!fc.length) return; S.accMsg='A atualizar cotações…'; render();
  try{
    const pairs=[...new Set([...L.filter(x=>x.qsrc==='fx').map(x=>x.sym+'/'+x.ccy),...fc.map(c=>c+'/'+b)])], syms=[...new Set(L.filter(x=>x.qsrc==='stock').map(x=>x.sym))];
    const r=await api('quotes',{method:'POST',body:{pairs,symbols:syms}}), fail=[]; let n=0; const d0=today();
    for(const c of fc){ const q=r.rates&&r.rates[c+'/'+b]; if(q&&q.price>0){ st.fx=st.fx||{}; st.fx[c]={rate:q.price,date:q.date||d0}; n++; } else fail.push(c+(r.errors&&r.errors[c+'/'+b]?': '+r.errors[c+'/'+b]:'')); }
    for(const x of L){ const k=x.qsrc==='fx'?x.sym+'/'+x.ccy:x.sym, q=x.qsrc==='fx'?r.rates&&r.rates[k]:r.quotes&&r.quotes[k];
      if(q&&q.price>0){ x.price=q.price*qtyFactor(x); x.priceDate=q.date||d0; x.hist=(x.hist||[]).filter(h=>h.date!==x.priceDate); x.hist.push({date:x.priceDate,price:x.price}); n++; } else fail.push(x.sym+(r.errors&&r.errors[k]?': '+r.errors[k]:'')); }
    await saveSettings(); S.accMsg=`${n} cotações atualizadas.`+(fail.length?' Falhou: '+fail.join('; ').slice(0,300)+'.':'');
  }catch(e){ S.accMsg='Não consegui obter cotações: '+e.message; }
  render();
}
function vOrg(sec){
  if(sec==='tags') return vTags();
  const u=S.settings.rules||[], cs=S.settings.cats;
  const ix=c=>cs.indexOf(c), grp=(k,t)=>`<h2 style="margin:14px 0 6px">${t}</h2>${cs.filter(c=>c.kind===k).map(c=>catCard(c,ix(c))).join('')||'<div class="mut">Nenhuma.</div>'}`;
  const catsH=`<div class="card"><h2>Nova categoria</h2><div class="row"><input id="ncn" placeholder="Nome, ex.: Habitação"><select id="nck"><option value="expense">Despesa</option><option value="income">Rendimento</option></select><button class="b pri" id="ncadd">Criar</button></div>
   <div class="mut">As categorias novas aparecem logo nos seletores de Movimentos, na divisão de transações e nas regras.</div>
   <div class="row" style="margin:10px 0 0"><button class="b" id="creset">Repor categorias predefinidas</button></div>
   <div class="mut">Volta à lista original e apaga as tuas. As que ainda estiverem em uso por regras ou movimentos ficam, para nenhum movimento perder a categoria.</div></div>
  ${grp('expense','Despesas')}${grp('income','Rendimento')}${grp('other','Sistema (não se apagam)')}`;
  const rulesH=`${pageHead('Regras automáticas',{sub:'Para a categoria, vence a primeira regra da lista que corresponder. As etiquetas de todas as que corresponderem juntam-se.',act:'<button class="b pri" id="radd">'+ico('plus')+' Nova regra</button>',
    more:[{id:'rall',label:'Reaplicar todas as regras',icon:'redo'},{id:'rdef',label:'Juntar regras predefinidas (no fim)'},'-',{id:'rreset',label:'Repor regras predefinidas',danger:true}]})}
  <details class="card help"><summary class="mut">Como funcionam as regras</summary><div class="mut" style="margin-top:6px">Cada regra tem uma ou mais condições (descrição, contraparte, conta, valor, sentido, data…) e aplica-se quando <b>todas</b> ou <b>qualquer</b> delas se cumprem. O texto compara-se sem distinguir maiúsculas nem acentos. <b>A ordem conta:</b> vence a primeira regra da lista que corresponder. Uma regra pode também pôr etiquetas, ou só etiquetas. <b>As regras correm quando importas movimentos novos.</b> Quando crias, mudas, desligas ou apagas uma regra, a app diz-te que movimentos antigos mudavam e pergunta se os queres atualizar. Os botões ${ico('redo')} voltam a passar as regras à força, e esses mudam também as categorias escolhidas à mão.</div></details><div class="mut" id="rmsg"></div>
  ${(()=>{ const cnt=ruleCounts(); return u.map((r,i)=>{ const ok=ruleValid(r); return `<div class="card" data-i="${i}" style="padding:10px;${r.on===false?'opacity:.55':''}"><div class="row" style="margin-bottom:6px;flex-wrap:nowrap;align-items:flex-start"><span class="pill">#${i+1}</span>
   <div style="flex:1" ${opn('rule',i)}><b>${esc(r.name||('Regra '+(i+1)))}</b><div style="font-size:13px;margin-top:2px">Se ${esc(ruleText(r))}</div><div style="font-size:13px">→ ${[r.category?esc(label(r.category,r.sub))+' · '+esc(RK[r.kind]||r.kind):'',TG.groups(S.settings).map(g=>tagPills(g,r.tags||[])).join('')].filter(Boolean).join(' ')||'<span class="neg">sem categoria nem etiqueta</span>'}</div>
   <div class="mut" style="font-size:12px">${r.on===false?'Desativada':ok?(cnt[i]||0)+' movimentos correspondem'+(r.category?' (seria a regra vencedora)':''):'<span class="neg">Condição incompleta ou expressão inválida: a regra não se aplica</span>'}</div></div>
   <label style="display:inline-flex;gap:4px;align-items:center;font-size:12px"><input type="checkbox" class="ron" ${r.on===false?'':'checked'}>Ativa</label></div>
   <div class="row" style="margin:0"><button class="b redit">Editar</button><button class="b rup" ${i?'':'disabled'} title="Subir" aria-label="Subir">${ico('up')}</button><button class="b rdn" ${i<u.length-1?'':'disabled'} title="Descer" aria-label="Descer">${ico('down')}</button><button class="b rap" title="Aplicar só esta regra aos movimentos">${ico('redo')} Esta</button><button class="b rfrom" title="Aplicar esta regra e as seguintes">${ico('redo')} A partir daqui</button><button class="b rdup" title="Duplicar">Duplicar</button><button class="b rdel" title="Apagar" aria-label="Apagar">${ico('trash')}</button></div></div>`; }).join('')||'<div class="mut">Sem regras.</div>'; })()}${vTagDefs()}`;
  if(sec==='rules') return rulesH;
  return catsH+`
  <h2 style="margin:18px 0 6px">Exportar / importar categorias</h2>
  <div class="card"><div class="row"><button class="b" id="cexp">Exportar ficheiro</button><button class="b" id="cshow">Mostrar JSON</button><label class="b" style="cursor:pointer">Escolher ficheiro<input type="file" id="cfile" accept=".json,application/json" style="display:none"></label></div>
   <textarea id="cjson" rows="5" style="width:100%;font:12px monospace;background:var(--surface);color:var(--t1);border:1px solid var(--line);border-radius:8px" placeholder="Cola aqui o JSON das categorias"></textarea>
   <div class="row" style="margin:6px 0 0"><button class="b pri" id="cimp">Importar (juntar às existentes)</button><button class="b" id="cimpr">Importar (substituir)</button></div><div class="mut" id="cmsg" style="margin-top:6px">Juntar acrescenta as que faltam. Substituir fica só com as do ficheiro (as que estiverem em uso por regras ou movimentos voltam a ser criadas).</div></div>`;
}
// ---------- definições: aparência ----------
function vLook(){
  const UI=window.MealheiroUI; if(!UI) return '<div class="card">Aparência indisponível.</div>';
  const p=UI.get(), dark=UI.isDark();
  const pv=c=>`<div class="pv">${c.map(x=>`<div class="${x}"><i class="n" style="width:70%"></i><i style="width:45%;background:var(--s1)"></i><i class="n" style="width:55%"></i></div>`).join('')}</div>`;
  const modes=[['light','Claro','Sempre claro',['l']],['auto','Automático','Segue o modo do sistema',['l',p.oled?'o':'d']],['dark','Escuro','Sempre escuro',[p.oled?'o':'d']]];
  const dots=c=>`<span class="dots">${c.map(x=>`<i style="background:${x}"></i>`).join('')}</span>`;
  const lang=document.documentElement.lang.slice(0,2);
  return `<div class="card"><h2>Língua</h2><div class="mut" style="margin-bottom:10px">Muda os textos da app. Os teus dados, como descrições, regras e nomes que escreveste, ficam como estão.</div>
   <div class="opts" role="radiogroup" aria-label="Língua">${UI.LANGS.map(([k,l])=>`<button type="button" class="opt llang" role="radio" data-l="${k}" lang="${k}" aria-checked="${lang===k}"><span><b>${l}</b></span></button>`).join('')}</div></div>
  <div class="card"><h2>Modo</h2><div class="mut" style="margin-bottom:10px">Também mudas o modo no botão do cabeçalho, em qualquer página.</div>
   <div class="opts" role="radiogroup" aria-label="Modo">${modes.map(([k,l,d,c])=>`<button type="button" class="opt lmode" role="radio" data-m="${k}" aria-checked="${p.mode===k}">${pv(c)}<span><b>${l}</b><br><small>${d}</small></span></button>`).join('')}</div></div>
  <div class="card"><h2>Estilo</h2><div class="mut" style="margin-bottom:10px">Muda as cores, a letra, os cantos e os espaços de toda a app. A arrumação das páginas é a mesma em todos. Cada estilo tem versão clara e escura.</div>
   <div class="opts estilos" role="radiogroup" aria-label="Estilo">${UI.STYLES.map(([k,l,d,lc,dc])=>{ const c=dark?dc:lc;
     return `<button type="button" class="opt lest" role="radio" data-e="${k}" aria-checked="${p.estilo===k}"><span class="epv" style="background:${c[0]}"><i style="background:${c[2]}"></i><span style="background:${c[1]}"><i style="background:${c[3]};height:60%"></i><i style="background:${c[4]};height:35%"></i><i style="background:${c[3]};height:80%"></i><i style="background:${c[4]};height:45%"></i></span></span><span><b>${esc(l)}</b><br><small>${esc(d)}</small></span></button>`; }).join('')}</div>
</div>
  ${vCores(p,dark)}
  ${vLogo(p)}
  <div class="card"><div class="tgl"><div><h2 style="margin:0 0 4px">Preto OLED</h2><div class="mut">No modo escuro, usa preto puro no fundo. Poupa bateria em ecrãs OLED e dá mais contraste.${dark?'':' <b>Só se nota quando o modo escuro está ativo.</b>'}</div></div>
   <label class="switch"><input type="checkbox" id="loled" ${p.oled?'checked':''} aria-label="Preto OLED"><span></span></label></div></div>
  <div class="card"><h2>Largura</h2><div class="mut" style="margin-bottom:10px">Até onde o conteúdo se estica em ecrãs grandes (a barra lateral não conta). Também mudas no botão ao lado do modo de cor: cada clique passa ao nível seguinte. No telemóvel não faz diferença.</div>
   <div class="opts" role="radiogroup" aria-label="Largura">${UI.WIDTHS.map(([k,l,d])=>`<button type="button" class="opt lwide" role="radio" data-w="${k}" aria-checked="${p.wide===k}"><span><b>${l}</b><br><small>${esc(d)}</small></span></button>`).join('')}</div></div>
  <div class="mut" style="margin:-4px 2px 14px;font-size:12px">A aparência fica guardada na tua conta, por isso é igual em todos os dispositivos onde entras.</div>`;
}
// Aparência › Cores: cada estilo traz as suas; mudam-se aqui, por estilo e por modo
function vCores(p,dark){
  const UI=window.MealheiroUI, md=dark?'dark':'light', mine=((p.cores||{})[p.estilo]||{})[md]||{}, st=UI.STYLES.find(s=>s[0]===p.estilo);
  const cs=getComputedStyle(document.documentElement), hex=v=>{ v=(v||'').trim(); return /^#[0-9a-f]{6}$/i.test(v)?v:'#888888'; };
  const n=Object.keys(mine).length;
  return `<div class="card"><div class="srow" style="border:0;padding-top:0"><div><h2 style="margin:0 0 4px">Cores</h2><div class="mut">Do estilo ${esc(st[1])}, no modo ${dark?'escuro':'claro'}. ${n?n+(n>1?' cores mudadas':' cor mudada')+' por ti.':'Estão as de origem.'} As que mudares ficam só neste estilo e neste modo.</div></div>${n?'<button class="b" id="corall">Repor as do estilo</button>':''}</div>
   ${UI.COLORS.map(([k,v,l,d])=>`<div class="srow"><div><b>${l}</b><div class="mut">${d}</div></div><div class="row" style="margin:0;flex-wrap:nowrap">${mine[k]?`<button class="b pp corrst" data-k="${k}" title="Voltar à cor do estilo">${ico('redo')} Repor</button>`:''}<input type="color" class="corin" data-k="${k}" data-v="${v}" value="${hex(mine[k]||cs.getPropertyValue(v))}" aria-label="${l}"></div></div>`).join('')}</div>`;
}
// Aparência › Logo: desenho e cor do logo (logo.js)
function vLogo(p){
  const L=MealheiroLogo, own=p.logoCor[0]==='#', cor=L.tons(p.logoCor)[0];
  return `<div class="card"><h2>Logo</h2><div class="mut" style="margin-bottom:10px">Aparece na barra lateral, na página de entrada e no separador do browser. O ícone da app instalada no telemóvel ou no computador não muda.</div>
   <div class="opts" role="radiogroup" aria-label="Desenho do logo">${L.LOGOS.map(([k,l])=>`<button type="button" class="opt llogo" role="radio" data-l="${k}" aria-checked="${p.logo===k}"><span class="lgpv">${L.svg(k,p.logoCor)}</span><b>${esc(l)}</b></button>`).join('')}</div>
   <h3 style="margin:16px 0 8px">Cor do logo</h3>
   <div class="lgcs"><div class="lgcs" role="radiogroup" aria-label="Cor do logo">${L.CORES.map(([k,l,b])=>`<button type="button" class="b lgc" role="radio" data-c="${k}" aria-checked="${p.logoCor===k}"><i style="background:${b}"></i>${esc(l)}</button>`).join('')}</div>
    <label class="b lgc${own?' on':''}"><input type="color" id="lgown" value="${cor.toLowerCase()}">Outra cor</label></div></div>`;
}
function setCor(k,val){ const UI=window.MealheiroUI, p=UI.get(), md=UI.isDark()?'dark':'light', c=JSON.parse(JSON.stringify(p.cores||{}));
  const e=c[p.estilo]=c[p.estilo]||{}, o=e[md]=e[md]||{}; if(k==='*') e[md]={}; else if(val) o[k]=val; else delete o[k]; UI.set({cores:c}); }

// ---------- definições: formatos, cotações, dados, conta, utilizadores ----------
const FMT_NEW=()=>({id:Math.random().toString(36).slice(2,9),name:'',account:'',ext:'csv',match:'',delimiter:'auto',skip:0,hasHeader:true,date:'',dateFmt:'DMY',desc:'',amount:'',debit:'',credit:'',decimal:',',invert:false,balance:'',valueDate:'',counterparty:'',memo:''});
function vFormats(){
  const pz=S.settings.parsers, an=S.settings.accNames, fm=S.settings.formats||[];
  return `<div class="card"><h2>Formatos incluídos</h2><div class="mut" style="margin-bottom:8px">Desliga os que não usas, para não serem tentados na deteção automática. O nome da conta é o que aparece nos movimentos importados a partir de agora.</div>
   ${Object.entries(BUILTIN).map(([k,[l,ext]])=>`<div class="row"><label style="display:inline-flex;gap:6px;align-items:center;min-width:290px"><input type="checkbox" class="bion" data-k="${k}" ${pz[k]?'checked':''}>${esc(l)}</label><span class="mut">Conta</span><input class="bian" data-k="${k}" value="${esc(an[k]||'')}" placeholder="${esc(DEF_ACC[k])}"></div>`).join('')}</div>
  <div class="card"><h2>Formatos personalizados (CSV ou Excel)</h2><div class="mut" style="margin-bottom:8px">Para qualquer banco que exporte CSV ou Excel: diz em que coluna está a data, a descrição e o valor. Se puseres um «texto de deteção» (uma palavra que só aparece nos ficheiros desse banco, como o nome do banco ou um título de coluna), o formato é escolhido sozinho ao importar. Se não, escolhe-o na lista do separador Importar.</div>
   <div class="row"><button class="b pri" id="fadd">+ Novo formato</button><label class="b" style="cursor:pointer">Importar formato (JSON)<input type="file" id="ffile" accept=".json,application/json" style="display:none"></label></div>
   ${fm.map((f,i)=>`<div class="card" data-fi="${i}" style="padding:10px;margin:8px 0 0"><div class="row" style="margin:0;justify-content:space-between"><div><b>${esc(f.name||'(sem nome)')}</b> <span class="pill">${esc((f.ext||'any').toUpperCase())}</span><div class="mut" style="font-size:12px">Conta: ${esc(f.account||f.name||'—')} · Data: ${esc(f.date||'?')} · Descrição: ${esc(f.desc||'?')} · ${f.amount?'Valor: '+esc(f.amount):'Débito/crédito: '+esc((f.debit||'?')+' / '+(f.credit||'?'))}${f.match?' · Deteta: «'+esc(f.match)+'»':' · Sem deteção automática'}</div></div>
     <div class="row" style="margin:0"><button class="b fedit">Editar</button><button class="b fexp">Exportar</button><button class="b fdel" title="Apagar formato" aria-label="Apagar formato">${ico('trash')}</button></div></div></div>`).join('')||'<div class="mut" style="margin-top:8px">Ainda não criaste nenhum.</div>'}
  </div>`;
}
function openFmt(i){ const f=i>=0?JSON.parse(JSON.stringify(S.settings.formats[i])):FMT_NEW(); S.fedit={i,f,prev:null}; renderFmt(); }
function fmtPreview(){ const ed=S.fedit; if(!ed.prev) return 'Escolhe um ficheiro de exemplo para ver as colunas e testar o formato. O ficheiro não é guardado.';
  const aoa=ed.prev.aoa; let head='';
  const sk=Math.max(0,+ed.f.skip||0);
  head=`<div style="font-size:12px;margin-bottom:6px"><b>Primeiras linhas do ficheiro</b> (n.º da coluna entre parênteses):<div class="tw"><table>${aoa.slice(0,Math.min(aoa.length,sk+4)).map((r,ri)=>`<tr>${(r||[]).slice(0,12).map((c,ci)=>`<td>${ri===0?`<span class="mut">(${ci+1})</span> `:''}${esc(String(c==null?'':c).slice(0,24))}</td>`).join('')}</tr>`).join('')}</table></div>${ed.f.hasHeader===false?'<span class="mut">Sem linha de cabeçalho: usa números de coluna.</span>':''}</div>`;
  let rows; try{ rows=P.parseGeneric(aoa,ed.f); }catch(e){ return head+'<span class="neg">'+esc(e.message)+'</span>'; }
  return head+`<b>${rows.length}</b> movimentos lidos.${rows.length?`<div class="tw"><table><tr><th>Data</th><th>Descrição</th><th class="n">Valor</th><th class="n">Saldo</th></tr>${rows.slice(0,8).map(t=>`<tr><td>${t.date}</td><td>${esc(t.desc.slice(0,40))}</td><td class="n ${cls(t.amount)}">${eur(t.amount)}</td><td class="n">${t.balance==null?'':eur(t.balance)}</td></tr>`).join('')}</table></div>`:''}`; }
function renderFmt(){
  document.querySelectorAll('.modal').forEach(m=>m.remove()); const ed=S.fedit; if(!ed) return; const f=ed.f;
  const inp=(k,l,ph,w)=>`<label style="display:inline-flex;flex-direction:column;font-size:12px;gap:2px" class="mut">${l}<input class="fi" data-k="${k}" value="${esc(f[k]==null?'':f[k])}" placeholder="${esc(ph||'')}" style="width:${w||150}px"></label>`;
  const sel=(k,l,opts)=>`<label style="display:inline-flex;flex-direction:column;font-size:12px;gap:2px" class="mut">${l}<select class="fi" data-k="${k}">${opts.map(([v,t])=>`<option value="${esc(v)}" ${String(f[k])===String(v)?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
  const m=document.createElement('div'); m.className='modal';
  m.innerHTML=`<div class="card" style="max-width:720px"><h2>${ed.i>=0?'Editar formato':'Novo formato'}</h2>
   <div class="row">${inp('name','Nome do formato','ex.: Banco X',180)}${inp('account','Nome da conta','ex.: Banco X · à ordem',180)}${sel('ext','Tipo de ficheiro',[['csv','CSV'],['xlsx','Excel'],['any','Qualquer']])}</div>
   <div class="row">${inp('match','Texto de deteção (opcional)','ex.: Banco X ou um título de coluna',260)}${sel('delimiter','Separador (CSV)',[['auto','Automático'],[';','Ponto e vírgula ;'],[',','Vírgula ,'],['\t','Tabulação'],['|','Barra |']])}</div>
   <div class="row">${sel('hasHeader','Cabeçalho',[['true','Tem linha de cabeçalho'],['false','Sem cabeçalho']])}${inp('skip','Linhas antes do cabeçalho','0; -1 = procurar',120)}${sel('dateFmt','Formato da data',[['DMY','dia/mês/ano'],['YMD','ano-mês-dia'],['MDY','mês/dia/ano']])}${sel('decimal','Decimais',[[',','1.234,56'],['.','1,234.56']])}</div>
   <div class="mut" style="font-size:12px">Colunas: escreve o título da coluna como aparece no ficheiro, ou o número (1 = primeira). Na descrição podes juntar várias com +, por exemplo «Descrição + Referência».</div>
   <div class="row">${inp('date','Data *','ex.: Data mov.')}${inp('desc','Descrição *','ex.: Descrição',200)}${inp('valueDate','Data valor','opcional')}</div>
   <div class="row">${inp('amount','Valor (com sinal)','ex.: Montante')}<span class="mut">ou</span>${inp('debit','Débito','ex.: Débito',110)}${inp('credit','Crédito','ex.: Crédito',110)}${sel('invert','Sinal',[['false','Normal'],['true','Inverter (cartões de crédito)']])}</div>
   <div class="row">${inp('balance','Saldo','opcional')}${inp('counterparty','Contraparte','opcional')}${inp('memo','Nota','opcional')}</div>
   <div class="row"><label class="b" style="cursor:pointer">Testar com um ficheiro<input type="file" id="fprev" accept=".csv,.txt,.xlsx,.xls,.ods" style="display:none"></label></div>
   <div class="warn" id="fpv" style="margin:8px 0;overflow:auto">${fmtPreview()}</div>
   <div class="row"><button class="b pri" id="fsave">Guardar</button><button class="b" id="fcancel">Cancelar</button><span class="mut" id="fhint" style="font-size:12px"></span></div></div>`;
  document.body.appendChild(m);
  const upd=()=>{ m.querySelector('#fpv').innerHTML=fmtPreview(); };
  let tmr=null;
  m.querySelectorAll('.fi').forEach(el=>el.addEventListener(el.tagName==='SELECT'?'change':'input',e=>{ const k=e.target.dataset.k; let v=e.target.value; if(k==='hasHeader'||k==='invert') v=v==='true'; if(k==='skip') v=parseInt(v,10)||0; f[k]=v; clearTimeout(tmr); tmr=setTimeout(upd,250); }));
  m.querySelector('#fprev').addEventListener('change',async e=>{ const file=e.target.files[0]; if(!file) return; try{ ed.prev=await readTable(file,f.delimiter); ed.prevName=file.name; if(!f.name) f.name=file.name.replace(/\.[^.]+$/,''); f.ext=extOf(file.name)||f.ext; renderFmt(); }catch(err){ m.querySelector('#fpv').innerHTML='<span class="neg">'+esc(err.message)+'</span>'; } });
  m.querySelector('#fcancel').onclick=()=>{ S.fedit=null; renderFmt(); };
  m.querySelector('#fsave').onclick=async()=>{ if(!f.name.trim()||!f.date||!f.desc||!(f.amount||f.debit||f.credit)){ m.querySelector('#fhint').textContent='Faltam o nome, a data, a descrição e o valor (ou débito/crédito).'; return; }
    f.name=f.name.trim(); const L=S.settings.formats; if(ed.i>=0) L[ed.i]=f; else L.push(f); S.fedit=null; renderFmt(); await saveSettings(); render(); toast('Formato guardado'); };
}
function vDef(D){
  const admin=!!(S.me&&S.me.admin), groups=DEF_GROUPS.filter(g=>!g[2]||admin);
  let sec=S.sec.def; const menuOnly=!sec; if(!groups.some(g=>g[1].some(([k])=>k===sec))) sec='look';
  const P={perfil:[vAccount,'Nome, palavra-passe e sessão'],look:[vLook,'Língua, estilo, modo, cores e largura. Fica guardado na tua conta.'],invc:[vInvCfg,'Como contam o dinheiro e os ETF monetários das contas de investimento'],moeda:[vMoeda,'A moeda em que vês os totais e os câmbios das outras'],subs:[vSubsCfg,'Os pagamentos que se repetem, mensais e anuais, juntos no Resumo'],rsug:[vSugCfg,'Propostas de regras quando mudas uma categoria à mão'],avisos:[vAlertsCfg,'Quando o preço de um ativo entra ou sai de um preço-alvo'],relat:[vReport,'O teu mês em resumo, por email ou Discord'],
    cot:[vQuotesCfg,'De onde vêm os preços dos títulos e das outras moedas'],disp:[vDevices,'Telemóveis com a app do Mealheiro ligados à tua conta'],ebcfg:[vBankCfg,'Ligação direta aos bancos para ir buscar os movimentos'],mcp:[vMcp,'Chaves para um assistente como o Claude ler e mudar os teus dados'],
    data:[()=>vData(D),'Descarregar e restaurar tudo o que é teu'],wipe:[()=>vWipe(D),'Apagar todos os teus dados'],users:[vUsers,'Contas de quem usa este servidor'],mail:[vMail,'Por onde saem os emails da app'],mkt:[vMkt,'Registo dos pedidos ao Yahoo Finance e teste de ligação'],about:[vAbout,'Versão, código e licença']}[sec];
  const title=SUBS.def.find(([k])=>k===sec)[1];
  return `<div class="setw${menuOnly?' monly':''}"><nav class="setnav" aria-label="Definições">${groups.map(([g,L])=>`<div class="sg">${g}</div>${L.map(([k,l])=>`<button type="button" class="subsec${k===sec&&!menuOnly?' on':''}" data-t="def" data-s="${k}">${l}</button>`).join('')}`).join('')}</nav>
   <div class="setp"><button type="button" class="b setback subsec" data-t="def" data-s="">${ico('left')} Definições</button>${pageHead(title,{sub:P[1]})}${P[0]()}</div></div>`;
}
// Definições › Investimentos: onde conta o dinheiro das contas de investimento. O património total é igual nos dois casos
function vInvCfg(){ const liq=Invest.cashIsLiquid(S.settings);
  return `<div class="card"><div class="srow" style="border:0"><div><b>Dinheiro nas contas de investimento</b><div class="mut">O que está parado na corretora e os ETF de mercado monetário.</div></div>${seg('Onde conta o dinheiro das contas de investimento',[['inv','Investimentos'],['liq','Liquidez']],liq?'liq':'inv','invcash')}</div>
   <div class="mut">${liq?'Conta na liquidez, junto do dinheiro das outras contas. Os investimentos mostram só o que está aplicado.':'Conta nos investimentos, junto das ações e dos ETF.'} Vale na página inicial, na barra lateral, no Património, na calculadora FIRE e no widget «Investimentos» do telemóvel. O património total não muda.</div></div>`; }
// Definições › Moeda e câmbios (antes no Património)
function vMoeda(){ const fc=foreignCcys(), fx=S.settings.fx||{};
  return `<div class="card"><div class="srow"><div><b>Moeda base</b><div class="mut">Todos os totais aparecem nesta moeda.</div></div><select id="baseccy">${ccyOpts(BASE())}</select></div>
   ${fc.length?fc.map(c=>`<div class="srow"><div><b>1 ${esc(c)} em ${esc(BASE())}</b><div class="mut">${fx[c]&&fx[c].date?'Atualizado a '+fdate(fx[c].date):'Escreve o câmbio ou atualiza as cotações'}</div></div><input class="fxin" data-c="${esc(c)}" inputmode="decimal" value="${esc(numFmt(fx[c]&&fx[c].rate))}" placeholder="câmbio" style="width:120px"></div>`).join(''):'<div class="mut" style="margin-top:8px">Todas as contas estão na moeda base.</div>'}</div>`; }
// Definições › Bancos: a configuração do Enable Banking (as ligações a cada banco ficam em Importar › Bancos)
function vBankCfg(){ const B=S.banks; if(!B){ setTimeout(loadBanks,0); return '<div class="card">A carregar…</div>'; } S.bankCfgView=true; const h=vBanks(null,true); S.bankCfgView=false; return h; }
// Definições › Cotações: registo dos pedidos ao Yahoo e teste de ligação (só administradores)
async function loadMktLog(){ try{ S.mktLog=await api('market/log'); }catch(e){ S.mktLog={error:e.message}; } render(); }
async function testMkt(){ S.mktTest={busy:true}; render(); try{ S.mktTest=await api('market/test',{method:'POST',body:{}}); }catch(e){ S.mktTest={error:e.message}; } await loadMktLog(); }
const hhmm=iso=>{ try{ return new Date(iso).toLocaleTimeString('pt-PT'); }catch(_){ return iso; } };
function vMkt(){
  if(!(S.me&&S.me.admin)) return '<div class="card"><h2>Cotações</h2><div class="mut">O registo das cotações só está disponível para o administrador.</div></div>';
  if(!S.mktLog){ setTimeout(loadMktLog,0); return '<div class="card">A carregar o registo…</div>'; }
  const L=S.mktLog, T=S.mktTest;
  if(L.error) return `<div class="card"><h2>Cotações</h2><div class="warn">${esc(L.error)}</div></div>`;
  const st=c=>c===200?'pos':(c?'neg':'neg');
  const test=!T?'':T.busy?'<div class="mut">A testar (demora uns segundos)…</div>':T.error?`<div class="warn">${esc(T.error)}</div>`:
    `<div class="tw"><table><thead><tr><th>Servidor</th><th>Maneira</th><th class="n">Resposta</th><th class="n">Tempo</th></tr></thead><tbody>${T.results.map(x=>`<tr><td>${esc(x.host)}</td><td>${esc(x.profile)}</td><td class="n ${x.ok?'pos':'neg'}">${x.status||'falhou'}${x.ok?' · OK':''}${x.note?' · '+esc(x.note):''}</td><td class="n">${x.ms} ms</td></tr>`).join('')}</tbody></table></div>
     <div class="mut" style="margin-top:6px">Sessão: cookie ${T.session.cookie?'recebido':'não recebido'}, crumb ${T.session.crumb?'recebido':'não recebido'}. ${T.results.some(x=>x.ok)?'Pelo menos uma maneira funciona: a app passa a usá-la.':'Nenhuma maneira funciona: o Yahoo está a recusar este servidor (pode ser o IP, e passa ao fim de algum tempo, ou o Node a ser reconhecido como robô).'}</div>`;
  return `<div class="card"><h2>Cotações do Yahoo Finance</h2>
   <div class="mut" style="margin-bottom:8px">${L.enabled?'Ligadas.':'Desligadas neste servidor (YAHOO=off).'} Maneira em uso: <b>${esc(L.profile)}</b>. Sessão: ${L.session?`cookie ${L.session.cookie?'sim':'não'}, crumb ${L.session.crumb?'sim':'não'} (desde ${esc(hhmm(L.session.at))})`:'ainda não aberta'}.${L.blockedUntil?` <span class="neg">Em pausa depois de um 429, até às ${esc(hhmm(L.blockedUntil))}.</span>`:''}</div>
   <div class="row"><button class="b pri" id="mkttest" ${T&&T.busy?'disabled':''}>Testar ligação ao Yahoo</button><button class="b" id="mktlog">${ico('redo')} Atualizar registo</button></div>${test}</div>
  <div class="card"><h2>Registo dos últimos pedidos</h2><div class="mut" style="margin-bottom:6px">Os mais recentes primeiro (até 150, perdem-se quando o contentor reinicia). Os pedidos que falham também aparecem nos logs do contentor, com o prefixo [yahoo].</div>
   ${L.log.length?`<div class="tw"><table><thead><tr><th>Hora</th><th>Tipo</th><th class="n">Resposta</th><th class="n">Tempo</th><th>Pedido e detalhe</th></tr></thead><tbody>${L.log.map(e=>`<tr><td>${esc(hhmm(e.at))}</td><td>${esc(e.kind)}</td><td class="n ${st(e.status)}">${e.status||'erro'}</td><td class="n">${e.ms!=null?e.ms+' ms':''}</td><td style="word-break:break-all;font-size:12px">${esc((e.url||'').replace(/^https?:\/\//,''))}${e.note?`<div class="mut">${esc(e.note)}</div>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<div class="mut">Ainda sem pedidos desde que o servidor arrancou.</div>'}</div>`;
}
function vQuotesCfg(){
  return `<div class="card"><div class="srow"><div><b>Yahoo Finance</b><div class="mut">Preços das posições da DEGIRO e da Watchlist, e câmbios. Não precisa de chave.</div></div><button class="b" id="accq">${ico('redo')} Atualizar cotações</button></div></div>
  <div class="card"><h2>Cotações de outros ativos (Alpha Vantage)</h2><div class="mut" style="margin-bottom:8px">As posições da DEGIRO usam o Yahoo Finance e não precisam de chave. Para atualizar as cotações das contas de investimento com operações à mão (cripto, ouro, ações noutras corretoras) e os câmbios, cria uma chave grátis em alphavantage.co (o plano grátis permite 25 pedidos por dia) e cola-a aqui. A chave fica guardada no servidor, só para a tua conta. Se o administrador definiu <code>ALPHA_VANTAGE_KEY</code> no contentor, essa é usada quando aqui não houver nenhuma.</div>
   <div class="row"><input type="password" id="avk" value="${esc(S.settings.avKey||'')}" placeholder="Chave da API" autocomplete="off" style="min-width:240px"><button class="b pri" id="avsave">Guardar</button></div></div>`;
}
// uma cópia com mais do que isto em anexos já não cabe num texto do browser, que é como ela se lê ao restaurar
const BK_MAX=300*1048576;
function vData(D){
  const F=Notas.files(S.settings), size=sum(F,f=>f.size||0), big=size>BK_MAX;
  return `<div class="card"><h2>Cópia de segurança</h2><div class="mut" style="margin-bottom:8px">Descarrega tudo o que é teu (importações, movimentos, categorias, regras, classificações, divisões, formatos, preços e cores) num ficheiro JSON. Também podes copiar a pasta de dados do contentor.<br>O ficheiro é compatível com a app <b>Finanças pessoais</b> do Claude: lá, em Definições › Cópia de segurança, exporta tudo e restaura aqui o ficheiro (ou ao contrário). Restaurar substitui todos os teus dados atuais.</div>
   ${F.length?`<label class="tck" style="margin-bottom:8px"><input type="checkbox" id="bkfiles" ${big?'disabled':'checked'}> Incluir os anexos dos movimentos (${F.length===1?'1 ficheiro':F.length+' ficheiros'}, ${fsize(size)})</label>${big?'<div class="warn" style="margin-bottom:8px">Os anexos são grandes demais para irem na cópia. Para os guardar, copia a pasta de dados do contentor.</div>':''}`:''}
   <div class="row"><button class="b pri" id="bkexp">Descarregar cópia</button><label class="b" style="cursor:pointer">Restaurar cópia…<input type="file" id="bkfile" accept=".json,application/json" style="display:none"></label></div><div class="mut" id="bkmsg"></div></div>`;
}
function vWipe(D){
  const nb=Object.keys(S.batches).length;
  return `<div class="card dzone"><h2>Zona de perigo</h2><div class="mut" style="margin-bottom:8px">Tens ${nb} importações e ${D.bank.length+D.dg.length} movimentos. Apagar remove tudo da tua conta (os outros utilizadores não são afetados). Não há volta atrás, por isso descarrega antes uma cópia.</div>
   <div class="row"><button class="b" id="wipe">Apagar todos os meus dados</button></div></div>`;
}
function vAccount(){
  return `<div class="card"><h2>Conta</h2><div class="row"><span>Sessão iniciada como <b>${esc(S.me?S.me.username:'?')}</b>${S.me&&S.me.admin?' <span class="pill">administrador</span>':''}</span><button class="b" id="logout2">Terminar sessão</button></div></div>
  <div class="card"><h2>Mudar a palavra-passe</h2><div class="row"><input type="password" id="pw0" placeholder="Palavra-passe atual" autocomplete="current-password"><input type="password" id="pw1" placeholder="Nova (mín. 8 caracteres)" autocomplete="new-password"><input type="password" id="pw2" placeholder="Repetir a nova" autocomplete="new-password"><button class="b pri" id="pwgo">Mudar</button></div><div class="mut" id="pwmsg"></div></div>`;
}
// Definições › Dispositivos: telemóveis ligados e o código QR para ligar outro (server.js, «dispositivos»)
function loadDevices(){ return api('devices').then(r=>{ S.devs=r; }).catch(e=>{ S.devs={devices:[],error:e.message}; }); }
const pairLeft=()=>S.pair?Math.max(0,Math.round((Date.parse(S.pair.expiresAt)-Date.now())/1000)):0;
const pairText=()=>{ const s=pairLeft(); return s?`Válido durante ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}. Só serve uma vez.`:'O código expirou.'; };
function vDevices(){
  const V=S.devs; if(!V){ loadDevices().then(render); return '<div class="card">A carregar…</div>'; }
  const base=new URL('.',location.href).href.split('#')[0].replace(/\/$/,''), local=/^(localhost|127\.|\[?::1)/.test(location.hostname), P=S.pair, when=x=>x?new Date(x).toLocaleDateString('pt-PT'):'nunca';
  return `<div class="card"><h2>Ligar um telemóvel</h2><div class="mut" style="margin-bottom:8px">Abre a app do Mealheiro no telemóvel e lê o código. Fica ligado à tua conta, sem escreveres a palavra-passe.</div>
   ${local?'<div class="warn" style="margin-bottom:8px">Abriste o Mealheiro por um endereço que só funciona neste computador. Abre-o pelo endereço da rede ou pelo teu domínio antes de criares o código.</div>':''}
   ${P?`<div class="qrbox">${pairLeft()?MealheiroQR.svg('mealheiro://ligar?u='+encodeURIComponent(base)+'&c='+P.code,'Código QR para ligar o telemóvel'):''}<div><div id="pairt">${pairText()}</div><div class="mut">Liga a <b>${esc(base)}</b></div><div class="row"><button class="b" id="pairnew">Criar outro código</button><button class="b" id="pairoff">Fechar</button></div></div></div>`
     :`<button class="b pri" id="pairnew">Ligar telemóvel</button>`}</div>
  <div class="card"><h2>Telemóveis ligados</h2>${V.error?`<div class="neg">${esc(V.error)}</div>`:''}
   ${V.devices.length?`<div class="tw"><table><thead><tr><th>Nome</th><th>Ligado em</th><th>Último uso</th><th></th></tr></thead><tbody>${V.devices.map(d=>`<tr data-d="${esc(d.id)}"><td>${esc(d.name)}${d.platform?` <span class="mut">${esc(d.platform)}</span>`:''}${d.id===V.current?' <span class="pill">este</span>':''}</td><td>${when(d.createdAt)}</td><td>${when(d.lastUsedAt)}</td><td><button class="b devdel">Desligar</button></td></tr>`).join('')}</tbody></table></div><div class="mut" style="margin-top:8px">Perdeste um telemóvel? Desliga-o aqui: perde logo o acesso. Mudar a palavra-passe desliga todos.</div>`:'<div class="mut">Ainda não ligaste nenhum.</div>'}</div>`;
}
// enquanto o código está à vista: conta o tempo e vê se o telemóvel já se ligou
let pairTmr=null;
function watchPair(){
  clearInterval(pairTmr); if(!S.pair) return; let n=0, busy=false;
  pairTmr=setInterval(async()=>{ const el=$('#pairt'); if(!S.pair||!el){ clearInterval(pairTmr); S.pair=null; return; }
    if(!pairLeft()){ clearInterval(pairTmr); render(); return; }
    el.textContent=pairText(); if(++n%3||busy) return; busy=true;
    const had=new Set(((S.devs||{}).devices||[]).map(d=>d.id));
    try{ const r=await api('devices'), nw=r.devices.find(d=>!had.has(d.id)); if(nw&&S.pair){ clearInterval(pairTmr); S.pair=null; S.devs=r; render(); toast('«'+nw.name+'» ligado'); } }catch(_){} busy=false; },1000);
}
function vMcp(){
  const M=S.mcpTok;
  if(!M){ api('mcp/tokens').then(r=>{ S.mcpTok=r; render(); }).catch(e=>toast(e.message)); return '<div class="card">A carregar…</div>'; }
  const url=new URL('mcp',location.href).href, nw=S.mcpNew;
  return `<div class="card"><h2>Acesso por MCP (assistentes de IA)</h2><div class="mut" style="margin-bottom:8px">Liga um assistente como o Claude ao Mealheiro: ele passa a poder ler e mudar os teus dados (movimentos, categorias, regras, contas, importações, definições e cópias). Cada chave dá acesso total aos teus dados: dá-a só a quem confias e apaga-a quando deixares de a usar.${M.enabled?'':' <b>O servidor MCP está desligado neste servidor (MCP=off).</b>'}</div>
   ${nw?`<div class="warn" style="margin-bottom:8px">Chave «${esc(nw.name)}» criada. Copia-a agora: não volta a ser mostrada.<br>URL com a chave (para o Claude em claude.ai › Definições › Conectores › Adicionar conector personalizado):<br><code style="word-break:break-all;user-select:all">${esc(url+'/'+nw.token)}</code><br>Ou o URL <code>${esc(url)}</code> com o cabeçalho <code style="word-break:break-all;user-select:all">Authorization: Bearer ${esc(nw.token)}</code></div>`:''}
   ${M.tokens.length?`<div class="tw"><table><thead><tr><th>Nome</th><th>Criada</th><th>Último uso</th><th></th></tr></thead><tbody>${M.tokens.map(t=>`<tr data-t="${esc(t.id)}"><td>${esc(t.name)}</td><td>${esc((t.createdAt||'').slice(0,10))}</td><td>${esc(t.lastUsedAt?t.lastUsedAt.slice(0,10):'nunca')}</td><td><button class="b mcpdel">Apagar</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="mut">Ainda não tens chaves.</div>'}
   ${M.enabled?`<div class="row" style="margin-top:8px"><input id="mcpn" placeholder="Nome, ex.: Claude" maxlength="60"><button class="b pri" id="mcpadd">Criar chave</button></div>`:''}</div>`;
}
function vUsers(){
  const L=S.users;
  if(!L){ api('users').then(r=>{ S.users=r.users||[]; render(); }).catch(e=>toast(e.message)); return '<div class="card">A carregar…</div>'; }
  return `<div class="card"><h2>Utilizadores</h2><div class="mut" style="margin-bottom:8px">Cada utilizador tem os seus próprios dados, separados dos outros.</div><div class="tw"><table><thead><tr><th>Utilizador</th><th>Papel</th><th>Criado</th><th></th></tr></thead><tbody>
   ${L.map(u=>`<tr data-u="${esc(u.id)}"><td>${esc(u.username)}</td><td>${u.admin?'Administrador':'Utilizador'}</td><td>${esc((u.createdAt||'').slice(0,10))}</td><td>${S.me&&u.id===S.me.id?'<span class="mut">tu</span>':'<button class="b udel">Apagar</button>'}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="card"><h2>Novo utilizador</h2><div class="row"><input id="nu" placeholder="Nome de utilizador" autocomplete="off"><input type="password" id="np" placeholder="Palavra-passe (mín. 8)" autocomplete="new-password"><label style="display:inline-flex;gap:4px;align-items:center"><input type="checkbox" id="na">Administrador</label><button class="b pri" id="nadd">Criar</button></div></div>`;
}
function bindExtra(D,on){
  // muda a língua: guarda na conta e volta a pedir a página, que o servidor manda já traduzida
  on('.llang','click',async e=>{ S.settings.ui=MealheiroUI.set({lang:e.currentTarget.dataset.l},true); await saveSettings(); if(MealheiroUI.syncLang()) location.reload(); });
  on('.lmode','click',e=>MealheiroUI.set({mode:e.currentTarget.dataset.m}));
  on('.lest','click',e=>MealheiroUI.set({estilo:e.currentTarget.dataset.e}));
  on('.llogo','click',e=>MealheiroUI.set({logo:e.currentTarget.dataset.l}));
  on('button.lgc','click',e=>MealheiroUI.set({logoCor:e.currentTarget.dataset.c}));
  on('#lgown','change',e=>MealheiroUI.set({logoCor:e.target.value}));
  on('#loled','change',e=>MealheiroUI.set({oled:e.target.checked}));
  on('.lwide','click',e=>MealheiroUI.set({wide:e.currentTarget.dataset.w}));
  on('.corin','input',e=>document.documentElement.style.setProperty(e.target.dataset.v,e.target.value));
  on('.corin','change',e=>setCor(e.target.dataset.k,e.target.value));
  on('.corrst','click',e=>setCor(e.currentTarget.dataset.k,null));
  on('#corall','click',()=>setCor('*'));
  on('.who-out,#logout2','click',logout);
  // formatos
  on('.bion','change',async e=>{ S.settings.parsers[e.target.dataset.k]=e.target.checked; await saveSettings(); render(); });
  on('.bian','change',async e=>{ const v=e.target.value.trim(); if(v) S.settings.accNames[e.target.dataset.k]=v; else delete S.settings.accNames[e.target.dataset.k]; await saveSettings(); toast('Nome da conta guardado (vale para as próximas importações)'); });
  on('#fadd','click',()=>openFmt(-1));
  const fI=e=>+e.currentTarget.closest('[data-fi]').dataset.fi;
  on('.fedit','click',e=>openFmt(fI(e)));
  on('.fexp','click',e=>{ const f=S.settings.formats[fI(e)]; download('formato-'+(f.name||'banco').replace(/[^\w-]+/g,'_')+'.json',JSON.stringify({mealheiroFormato:1,...f},null,1),'application/json'); });
  on('.fdel','click',async e=>{ const b=e.currentTarget; if(b.dataset.sure!=='1'){ b.dataset.sure='1'; b.textContent='Confirmar?'; return; } S.settings.formats.splice(fI(e),1); await saveSettings(); render(); });
  on('#ffile','change',async e=>{ const file=e.target.files[0]; if(!file) return; try{ const j=JSON.parse(await readText(file)); const list=Array.isArray(j)?j:[j]; for(const x of list){ const f={...FMT_NEW(),...x,id:Math.random().toString(36).slice(2,9)}; delete f.mealheiroFormato; if(!f.name||!f.date) throw new Error('ficheiro sem nome ou coluna da data'); S.settings.formats.push(f); } await saveSettings(); render(); toast(list.length+' formato(s) importado(s)'); }catch(err){ toast('Não consegui importar: '+err.message); } });
  bindBanks(on);
  // cotações
  on('#mkttest','click',testMkt); on('#mktlog','click',loadMktLog);
  on('#avsave','click',async()=>{ S.settings.avKey=$('#avk').value.trim(); await saveSettings(); toast('Chave guardada'); });
  // dados
  on('#bkexp','click',async()=>{ try{ const c=$('#bkfiles'), r=await fetch('api/export'+(c&&c.checked?'?anexos=1':''),{credentials:'same-origin'}); if(!r.ok) throw new Error((await r.json()).error); download('mealheiro-copia-'+new Date().toISOString().slice(0,10)+'.json',await r[nativeApp()?'arrayBuffer':'blob'](),'application/json'); }catch(e){ toast('Erro: '+e.message); } });
  on('#bkfile','change',async e=>{ const file=e.target.files[0]; if(!file) return; const msg=$('#bkmsg');
    try{ const j=JSON.parse(await readText(file)); if(!j||typeof j!=='object'||!Array.isArray(j.batches)) throw new Error('não parece uma cópia do Mealheiro nem da app Finanças pessoais');
      if(!confirmBox('Restaurar substitui todos os teus dados atuais pelos da cópia ('+j.batches.length+' importações). Continuar?')) return;
      // os anexos vão primeiro, um a um: se algum falhar, os dados atuais ainda estão como estavam
      const files=j.ficheiros||{}, L=Notas.files(j.settings||{}).filter(f=>typeof files[f.id]==='string'); delete j.ficheiros;
      for(let i=0;i<L.length;i++){ msg.textContent=`A enviar os anexos: ${i+1} de ${L.length}…`; await api('anexos/'+L[i].id,{method:'PUT',raw:Uint8Array.from(atob(files[L[i].id]),c=>c.charCodeAt(0))}); }
      msg.textContent='A restaurar…'; await api('restore',{method:'POST',body:j}); location.reload(); }catch(err){ msg.textContent='Erro: '+err.message; } });
  on('#wipe','click',async e=>{ const b=e.currentTarget; if(b.dataset.sure!=='1'){ b.dataset.sure='1'; b.textContent='Tens a certeza? Carrega outra vez para apagar tudo'; return; } try{ await api('data',{method:'DELETE'}); location.reload(); }catch(err){ toast('Erro: '+err.message); } });
  // conta
  on('#pwgo','click',async()=>{ const a=$('#pw0').value, b=$('#pw1').value, c=$('#pw2').value, msg=$('#pwmsg'); if(b!==c){ msg.textContent='As novas palavras-passe não coincidem.'; return; } if(b.length<8){ msg.textContent='A nova palavra-passe tem de ter pelo menos 8 caracteres.'; return; }
    try{ await api('auth/password',{method:'POST',body:{current:a,password:b}}); msg.textContent='Palavra-passe mudada.'; $('#pw0').value=$('#pw1').value=$('#pw2').value=''; }catch(err){ msg.textContent='Erro: '+err.message; } });
  // chaves MCP
  on('#pairnew','click',async()=>{ try{ const [r]=await Promise.all([api('devices/pair',{method:'POST',body:{}}),loadDevices()]); S.pair=r; render(); watchPair(); }catch(err){ toast('Erro: '+err.message); } });
  on('#pairoff','click',()=>{ S.pair=null; clearInterval(pairTmr); render(); });
  on('.devdel','click',async e=>{ const b=e.currentTarget, id=b.closest('tr').dataset.d; if(b.dataset.sure!=='1'){ b.dataset.sure='1'; b.textContent='Confirmar?'; return; } try{ await api('devices/'+id,{method:'DELETE'}); }catch(err){ toast('Erro: '+err.message); } S.devs=null; render(); });
  on('#mcpadd','click',async()=>{ try{ const r=await api('mcp/tokens',{method:'POST',body:{name:$('#mcpn').value.trim()}}); S.mcpNew=r; S.mcpTok=null; render(); }catch(err){ toast('Erro: '+err.message); } });
  on('.mcpdel','click',async e=>{ const b=e.currentTarget, id=b.closest('tr').dataset.t; if(b.dataset.sure!=='1'){ b.dataset.sure='1'; b.textContent='Confirmar?'; return; } try{ await api('mcp/tokens/'+encodeURIComponent(id),{method:'DELETE'}); S.mcpNew=null; S.mcpTok=null; render(); }catch(err){ toast('Erro: '+err.message); } });
  // utilizadores
  on('#nadd','click',async()=>{ try{ await api('users',{method:'POST',body:{username:$('#nu').value.trim(),password:$('#np').value,admin:$('#na').checked}}); S.users=null; render(); toast('Utilizador criado'); }catch(err){ toast('Erro: '+err.message); } });
  on('.udel','click',async e=>{ const b=e.currentTarget, id=b.closest('tr').dataset.u; if(b.dataset.sure!=='1'){ b.dataset.sure='1'; b.textContent='Confirmar? (apaga os dados dele)'; return; } try{ await api('users/'+encodeURIComponent(id),{method:'DELETE'}); S.users=null; render(); }catch(err){ toast('Erro: '+err.message); } });
}
const confirmBox=t=>window.confirm(t);
// ---------- etiquetas (contas em tags.js, as mesmas do servidor) ----------
// partes que contam num movimento dividido: as de Transferências são neutras e não têm etiqueta
const tagParts=t=>{ if(!t.nparts) return null; const L=partsOf(t).filter(p=>!neutralKind(p.category,p.sub)); return L.length?L:null; };
const tagsOf=(t,g)=>TG.ofMov(S.settings,t,g,tagParts(t));
const tagPill=x=>`<span class="tagp c-${esc(x.color||'azul')}">${esc(x.name)}</span>`;
const tagPills=(g,ids)=>g.tags.filter(x=>ids.includes(x.id)).map(tagPill).join('');
const allTags=t=>TG.all(S.settings,t,tagParts(t));
const listTags=t=>allTags(t).filter(x=>x.g.inList).map(x=>tagPill(x.t)).join('');
// etiquetas das regras num movimento novo
function tagNew(t){ const r=TG.fromRules(S.settings,RULES,t); if(Object.keys(r).length) TG.setRule(S.settings,t.id,r); }
// filtro «Etiqueta»: o id da etiqueta, ou «-grupo» para os que não têm nenhuma desse grupo
function tagHit(t,v){ if(v[0]==='-'){ const g=TG.group(S.settings,v.slice(1)); return !!g&&TG.applies(g,t.kind)&&!tagsOf(t,g).ids.length; } const x=TG.find(S.settings,v); return !!x&&tagsOf(t,x.g).ids.includes(v); }
const tagFilterOpts=()=>TG.groups(S.settings).flatMap(g=>[...g.tags.map(x=>[x.id,x.name===g.name?x.name:g.name+': '+x.name]),...(g.tags.length?[['-'+g.id,g.name+': sem etiqueta']]:[])]);
const tagFilterName=v=>(tagFilterOpts().find(o=>o[0]===v)||[0,'Sem etiqueta'])[1];
const TAG_SRC={hand:'à mão',rule:'da regra',cat:'da categoria'};
// grupos em que cada parte de um movimento dividido pode ter a sua etiqueta (os de escolha única, como a Prioridade)
const partGroups=kind=>TG.groups(S.settings).filter(g=>!g.multi&&g.tags.length>1&&TG.applies(g,kind));
const partAuto=(t,g,p)=>{ const x=TG.of(S.settings,t,g,{category:p.category,sub:p.sub}); return (x.ids.length?TG.name(S.settings,x.ids[0]):'Sem etiqueta')+(x.src?' ('+TAG_SRC[x.src]+')':''); };
// seletor da etiqueta de uma parte: '' segue o movimento (ou a categoria), '0' é sem etiqueta
const partSel=(t,g,p,cls,lab)=>{ const L=p.tags&&p.tags[g.id], cur=L?(L[0]||'0'):''; return `<select class="${cls}" data-g="${esc(g.id)}" aria-label="${esc(lab)}"><option value="">${esc(partAuto(t,g,p))}</option>${g.tags.map(o=>`<option value="${esc(o.id)}" ${cur===o.id?'selected':''}>${esc(o.name)}</option>`).join('')}<option value="0" ${cur==='0'?'selected':''}>Sem etiqueta</option></select>`; };
const partIds=v=>v===''?null:v==='0'?[]:[v];
// um seletor por grupo, no detalhe do movimento (num movimento dividido, um por parte)
function tagFields(t){
  return TG.groups(S.settings).filter(g=>TG.applies(g,t.kind)&&(g.multi||g.tags.length)).map(g=>{ const x=tagsOf(t,g), src=x.mixed?'diferente em cada parte':TAG_SRC[x.src]||'', ps=t.nparts?partsOf(t).map((p,i)=>({p,i})).filter(o=>!neutralKind(o.p.category,o.p.sub)):[], hand=!!(((S.settings.tags[t.id]||{}).hand||{})[g.id])||ps.some(o=>o.p.tags&&o.p.tags[g.id]);
    const head=`<div class="tgh"><span>${esc(g.name)}${src||hand?` <em>${src||'à mão'}</em>`:''}</span>${hand?'<button type="button" class="lk tauto">Voltar ao automático</button>':''}</div>`;
    if(ps.length>1&&partGroups(t.kind).includes(g)) return `<div class="fl tgf" data-g="${esc(g.id)}">${head}${ps.map(({p,i})=>`<div class="tgpt" data-i="${i}"><span>${esc(label(p.category,p.sub))}<small>${eur(p.amount)}</small></span>${partSel(t,g,p,'tpsel',g.name+': '+label(p.category,p.sub))}</div>`).join('')}</div>`;
    if(!g.multi) return `<div class="fl tgf" data-g="${esc(g.id)}">${head}<select class="tsel" aria-label="${esc(g.name)}">${x.mixed?'<option value="*" selected>Várias</option>':''}<option value="" ${!x.mixed&&!x.ids.length?'selected':''}>Sem etiqueta</option>${g.tags.map(o=>`<option value="${esc(o.id)}" ${!x.mixed&&x.ids[0]===o.id?'selected':''}>${esc(o.name)}</option>`).join('')}</select></div>`;
    return `<div class="fl tgf" data-g="${esc(g.id)}">${head}<div class="tagl">${g.tags.filter(o=>x.ids.includes(o.id)).map(o=>`<span class="tagp c-${esc(o.color)}">${esc(o.name)}<button type="button" class="tdel" data-t="${esc(o.id)}" aria-label="Tirar ${esc(o.name)}">${ico('x')}</button></span>`).join('')}</div>
     <div class="row" style="margin:0;flex-wrap:nowrap"><input class="tnew" list="tl-${esc(g.id)}" placeholder="Escolhe ou escreve uma nova" autocomplete="off" aria-label="Nova etiqueta em ${esc(g.name)}" style="flex:1;min-width:0"><button type="button" class="b tadd">Pôr</button></div><datalist id="tl-${esc(g.id)}">${g.tags.filter(o=>!x.ids.includes(o.id)).map(o=>`<option value="${esc(o.name)}">`).join('')}</datalist></div>`; }).join(''); }
function bindTagFields(pb,t){
  const st=S.settings, G=e=>TG.group(st,e.currentTarget.closest('.tgf').dataset.g), all=(s,ev,fn)=>pb.querySelectorAll(s).forEach(x=>x.addEventListener(ev,fn));
  const put=async(g,ids,i)=>{ if(i==null) TG.setHand(st,t.id,g.id,ids); else TG.setPart(st,t.id,i,g.id,ids); await saveSettings(); const y=pb.scrollTop; render(); openMov(derive(),t.id); const p=document.querySelector('#panel .pb'); if(p) p.scrollTop=y; };
  all('.tsel','change',e=>{ if(e.target.value!=='*') put(G(e),e.target.value?[e.target.value]:[]); });
  all('.tpsel','change',e=>put(G(e),partIds(e.target.value),+e.target.closest('.tgpt').dataset.i));
  all('.tauto','click',e=>put(G(e),null));
  all('.tdel','click',e=>{ const g=G(e), id=e.currentTarget.dataset.t; put(g,tagsOf(t,g).ids.filter(x=>x!==id)); });
  const add=(g,inp)=>{ const n=inp.value.trim(); if(!n) return inp.focus(); const x=TG.byName(g,n)||TG.addTag(st,g,n); put(g,[...tagsOf(t,g).ids,x.id]); };
  all('.tadd','click',e=>add(G(e),e.currentTarget.closest('.tgf').querySelector('.tnew')));
  all('.tnew','keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); add(G(e),e.currentTarget); } });
}
// «Etiquetar» os movimentos selecionados: uma escolha por grupo
function openBulkTags(D){
  const st=S.settings, L=D.bank.filter(t=>S.sel.has(t.id)); if(!L.length) return;
  const pb=openPanel('Etiquetar '+L.length+(L.length===1?' movimento':' movimentos'),`${st.tagGroups.filter(g=>g.multi||g.tags.length).map(g=>{ const n=L.filter(t=>TG.applies(g,t.kind)).length;
    return `<div class="fl tgf" data-g="${esc(g.id)}"><div class="tgh"><span>${esc(g.name)}${n<L.length?` <em>só nas despesas (${n})</em>`:''}</span></div><select class="tb" aria-label="${esc(g.name)}"><option value="">Manter como está</option>${g.multi
      ?`${g.tags.length?`<optgroup label="Pôr">${g.tags.map(x=>`<option value="+${esc(x.id)}">Pôr ${esc(x.name)}</option>`).join('')}</optgroup><optgroup label="Tirar">${g.tags.map(x=>`<option value="-${esc(x.id)}">Tirar ${esc(x.name)}</option>`).join('')}</optgroup>`:''}`
      :g.tags.map(x=>`<option value="+${esc(x.id)}">${esc(x.name)}</option>`).join('')}<option value="0">Sem etiqueta</option><option value="auto">Voltar ao automático</option></select>${g.multi?'<input class="tn" placeholder="Ou cria e põe uma nova" autocomplete="off" aria-label="Nova etiqueta">':''}</div>`; }).join('')}
   <div class="row" style="margin-top:16px"><button class="b pri" id="tbgo">Aplicar</button></div>`);
  pb.querySelector('#tbgo').addEventListener('click',async()=>{ let any=false;
    pb.querySelectorAll('.tgf').forEach(el=>{ const g=TG.group(st,el.dataset.g), nn=el.querySelector('.tn'), n=nn&&nn.value.trim(); let v=el.querySelector('.tb').value;
      if(n) v='+'+(TG.byName(g,n)||TG.addTag(st,g,n)).id; if(!v) return; any=true;
      for(const t of L){ if(!TG.applies(g,t.kind)) continue; const cur=tagsOf(t,g).ids, id=v.slice(1);
        if(v==='auto') TG.setHand(st,t.id,g.id,null); else if(v==='0') TG.setHand(st,t.id,g.id,[]); else if(v[0]==='+') TG.setHand(st,t.id,g.id,g.multi?[...cur,id]:[id]); else if(cur.includes(id)) TG.setHand(st,t.id,g.id,cur.filter(x=>x!==id)); } });
    if(!any) return toast('Escolhe pelo menos uma etiqueta'); S.sel.clear(); closePanel(); await saveSettings(); render(); toast(L.length+(L.length===1?' movimento etiquetado':' movimentos etiquetados')); });
}
// ---------- Movimentos › Etiquetas ----------
function vTags(){
  const st=S.settings, G=st.tagGroups, n={}; for(const t of derive().bank) for(const x of allTags(t)) n[x.t.id]=(n[x.t.id]||0)+1;
  const sug=!st.tagDefsOk&&TG.suggested(st).length;
  return pageHead('Etiquetas',{sub:'Servem para ver os movimentos de outra maneira, além da categoria. Num movimento, ganha o que puseres à mão, depois as regras e depois a subcategoria.',act:`<button class="b pri" id="tgadd">${ico('plus')} Novo grupo</button>`})+
  (sug?`<div class="warn alrt"><span>${ico('alert')}Há etiquetas sugeridas para ${sug} subcategorias. Só contam depois de as aceitares.</span><button type="button" class="b pp" id="tgsug">Ver ${ico('right')}</button></div>`:'')+
  (G.map((g,i)=>`<div class="card tgc" data-g="${esc(g.id)}"><div class="ch"><h2>${esc(g.name)}</h2><button class="b ib tgup" ${i?'':'disabled'} title="Subir" aria-label="Subir ${esc(g.name)}">${ico('up')}</button><button class="b ib tgdn" ${i<G.length-1?'':'disabled'} title="Descer" aria-label="Descer ${esc(g.name)}">${ico('down')}</button><button class="b tged">Editar</button></div>
   <div class="mut tgi">${g.multi?'Várias por movimento':'Uma por movimento'} · ${g.inList?'na lista e no detalhe':'só no detalhe'} · ${g.kinds==='expense'?'só despesas':'qualquer movimento'}</div>
   ${g.tags.map((x,k)=>`<div class="tgr" data-t="${esc(x.id)}" ${n[x.id]?opn('movtag',x.id,1):''}>${tagPill(x)}${n[x.id]?`<button type="button" class="mopen mut">${n[x.id]} ${n[x.id]===1?'movimento':'movimentos'}</button>`:'<span class="mut">0 movimentos</span>'}<button class="b ib tup" ${k?'':'disabled'} title="Subir" aria-label="Subir ${esc(x.name)}">${ico('up')}</button><button class="b ib tdn" ${k<g.tags.length-1?'':'disabled'} title="Descer" aria-label="Descer ${esc(x.name)}">${ico('down')}</button><button class="b ted">Editar</button></div>`).join('')||'<div class="mut">Ainda sem etiquetas. Cria a primeira aqui em baixo ou no detalhe de um movimento.</div>'}
   <div class="row" style="margin:10px 0 0"><input class="tgn" placeholder="Nova etiqueta" aria-label="Nova etiqueta em ${esc(g.name)}"><button class="b tgnb">Adicionar</button></div></div>`).join('')||emptyBox('Sem grupos de etiquetas','Cria um grupo, por exemplo «Prioridade» ou «Viagens», e as etiquetas dentro dele.',''));
}
function openTagGroup(gid){
  const st=S.settings, g=gid?TG.group(st,gid):null, o=g||{name:'',multi:false,inList:true,kinds:'expense'}, sel=(id,l,opts,cur,h)=>`<label class="fl">${l}<select id="${id}">${opts.map(([v,t])=>`<option value="${v}" ${v===cur?'selected':''}>${t}</option>`).join('')}</select>${h?`<small>${h}</small>`:''}</label>`;
  const pb=openPanel(g?'Editar grupo':'Novo grupo',`<div class="mdet"><label class="fl" style="margin-top:0">Nome<input id="gn" value="${esc(o.name)}" placeholder="ex.: Viagens"></label>
   ${sel('gm','Quantas por movimento',[['1','Só uma'],['n','Várias']],o.multi?'n':'1',g&&g.multi?'Se passares para «Só uma», nos movimentos com várias conta só uma delas.':'')}
   ${sel('gl','Onde aparece',[['1','Na lista de movimentos e no detalhe'],['0','Só no detalhe']],o.inList?'1':'0')}
   ${sel('gk','A que movimentos se aplica',[['expense','Só despesas'],['all','Qualquer movimento']],o.kinds)}
   <div class="row" style="margin-top:16px"><button class="b pri" id="gs">Guardar</button>${g?`<button class="b dng" id="gd">${ico('trash')} Apagar grupo</button>`:''}</div></div>`), q=s=>pb.querySelector(s);
  q('#gs').addEventListener('click',async()=>{ const n=q('#gn').value.trim(), ex=n&&TG.groupByName(st,n); if(!n||(ex&&ex!==g)) return toast('Escolhe um nome novo para o grupo');
    const v={name:n,multi:q('#gm').value==='n',inList:q('#gl').value==='1',kinds:q('#gk').value}; if(g) Object.assign(g,v); else TG.addGroup(st,v); closePanel(); await saveSettings(); render(); });
  if(q('#gd')) q('#gd').addEventListener('click',async()=>{ const us=g.tags.map(x=>TG.usage(st,x.id)), m=sum(us,x=>x.movs), r=sum(us,x=>x.rules), d=sum(us,x=>x.defs);
    if(!confirmBox(`Apagar o grupo «${g.name}» e as suas ${g.tags.length} etiquetas?`+tagUse({movs:m,rules:r,defs:d}))) return; TG.delGroup(st,g.id); if(S.by===g.id) S.by=''; S.f.tag=[]; closePanel(); await saveSettings(); render(); toast('Grupo apagado'); });
}
const tagUse=u=>u.movs||u.rules||u.defs?`\n\nEm uso em ${u.movs} movimentos (à mão ou por regra), ${u.rules} regras e ${u.defs} subcategorias. As regras que só põem etiquetas apagadas também se apagam.`:'\n\nNão está em uso.';
function openTag(gid,tid){
  const st=S.settings, g=TG.group(st,gid), x=g&&g.tags.find(y=>y.id===tid); if(!x) return; let col=x.color, u=TG.usage(st,tid);
  const pb=openPanel('Editar etiqueta',`<div class="mdet"><label class="fl" style="margin-top:0">Nome<input id="tn" value="${esc(x.name)}"></label>
   <div class="fl">Cor<div class="colpick">${TG.COLORS.map(k=>`<button type="button" class="colb c-${k} ${k===col?'on':''}" data-k="${k}" title="${esc(COLORS[k][0])}" aria-label="${esc(COLORS[k][0])}" aria-pressed="${k===col}"></button>`).join('')}</div></div>
   <div class="row" style="margin-top:16px"><button class="b pri" id="ts">Guardar</button><button class="b dng" id="td">${ico('trash')} Apagar</button></div>
   ${g.tags.length>1?`<label class="fl" style="border-top:1px solid var(--line);padding-top:14px;margin-top:18px">Juntar a outra etiqueta<span class="row" style="margin:0;flex-wrap:nowrap"><select id="tm">${g.tags.filter(y=>y!==x).map(y=>`<option value="${esc(y.id)}">${esc(y.name)}</option>`).join('')}</select><button type="button" class="b" id="tmb">Juntar</button></span><small>«${esc(x.name)}» desaparece, e tudo o que a tinha passa a ter a outra.</small></label>`:''}</div>`), q=s=>pb.querySelector(s);
  pb.querySelectorAll('.colb').forEach(b=>b.addEventListener('click',()=>{ col=b.dataset.k; pb.querySelectorAll('.colb').forEach(y=>{ y.classList.toggle('on',y===b); y.setAttribute('aria-pressed',y===b); }); }));
  const done=async m=>{ closePanel(); await saveSettings(); render(); if(m) toast(m); };
  q('#ts').addEventListener('click',()=>{ const n=q('#tn').value.trim(), ex=n&&TG.byName(g,n); if(!n||(ex&&ex!==x)) return toast('Nome vazio ou já existe neste grupo'); x.name=n; x.color=col; done(); });
  q('#td').addEventListener('click',()=>{ if(!confirmBox(`Apagar a etiqueta «${x.name}»?`+tagUse(u))) return; TG.delTag(st,tid); S.f.tag=S.f.tag.filter(v=>v!==tid); done('Etiqueta apagada'); });
  if(q('#tmb')) q('#tmb').addEventListener('click',()=>{ const to=q('#tm').value; if(!confirmBox(`Juntar «${x.name}» a «${TG.name(st,to)}»?`)) return; TG.mergeTag(st,tid,to); S.f.tag=S.f.tag.filter(v=>v!==tid); done('Etiquetas juntas'); });
}
// ---------- Movimentos › Regras › Por omissão: as etiquetas que cada subcategoria dá ----------
const defGroups=c=>TG.groups(S.settings).filter(g=>g.tags.length&&(g.kinds!=='expense'||c.kind!=='income'));
function vTagDefs(){
  const st=S.settings, sug=st.tagDefsOk?[]:TG.suggested(st), D=st.tagDefs, cats=catGroups().filter(c=>c.name!==TRF&&defGroups(c).length);
  const by={}; for(const x of sug) (by[x.tag]||(by[x.tag]=[])).push(x.sub);
  const pills=(c,s)=>{ const L=D[c.name+SEP+s]||[]; return defGroups(c).map(g=>tagPills(g,L)).join('')||'<span class="mut">Sem etiqueta</span>'; };
  return `<div id="defs" style="margin-top:26px">${pageHead('Por omissão',{sub:'Etiquetas que cada subcategoria dá aos seus movimentos, antigos e novos, quando nem tu nem uma regra escolheram outra.'})}</div>
  ${sug.length?`<div class="card"><h2>Sugestões para começar</h2>${Object.keys(TG.SUGGEST).filter(id=>by[id]).map(id=>[id,by[id]]).map(([id,L])=>`<div class="sgr">${tagPill(TG.find(st,id).t)}<span>${L.map(esc).join(', ')}</span></div>`).join('')}<div class="row" style="margin:12px 0 0"><button class="b pri" id="dfok">Usar estas</button><button class="b" id="dfno">Não usar</button><span class="mut">Podes mudar cada uma depois.</span></div></div>`:''}
  ${cats.map(c=>{ const subs=[...c.subs,''], n=subs.filter(s=>(D[c.name+SEP+s]||[]).length).length;
    return `<details class="card defc" data-c="${esc(c.name)}" ${S.open.has('def'+SEP+c.name)?'open':''}><summary><b>${esc(c.name)}</b><span class="mut">${n?n+' de '+subs.length+' com etiqueta':'sem etiquetas'} ${ico('down')}</span></summary>${subs.map(s=>`<button type="button" class="defr" data-s="${esc(s)}"><span>${esc(s||'(geral)')}</span><span class="tagl">${pills(c,s)}</span>${ico('right')}</button>`).join('')}</details>`; }).join('')}`;
}
function openDef(cn,s){
  const st=S.settings, c=getCat(cn); if(!c) return; const L=st.tagDefs[cn+SEP+s]||[];
  const pb=openPanel(label(cn,s||'(geral)'),`<div class="mdet">${defGroups(c).map((g,i)=>g.multi?`<div class="fl" ${i?'':'style="margin-top:0"'}>${esc(g.name)}<div class="tagl">${g.tags.map(x=>`<label class="tck"><input type="checkbox" class="dfx" value="${esc(x.id)}" ${L.includes(x.id)?'checked':''}>${tagPill(x)}</label>`).join('')}</div></div>`
    :`<label class="fl" ${i?'':'style="margin-top:0"'}>${esc(g.name)}<select class="dfx"><option value="">Sem etiqueta</option>${g.tags.map(x=>`<option value="${esc(x.id)}" ${L.includes(x.id)?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label>`).join('')}
   <div class="row" style="margin-top:16px"><button class="b pri" id="dfs">Guardar</button></div></div>`);
  pb.querySelector('#dfs').addEventListener('click',async()=>{ const ids=[...pb.querySelectorAll('.dfx')].filter(e=>e.type!=='checkbox'||e.checked).map(e=>e.value).filter(Boolean); TG.setDef(st,cn,s,ids); closePanel(); await saveSettings(); render(); });
}
function bindTags(D,on){
  const st=S.settings, gid=e=>e.currentTarget.closest('.tgc').dataset.g, tid=e=>e.currentTarget.closest('.tgr').dataset.t, done=async()=>{ await saveSettings(); render(); };
  on('#btag','click',()=>openBulkTags(D));
  on('#tgadd','click',()=>openTagGroup(null)); on('.tged','click',e=>openTagGroup(gid(e))); on('.ted','click',e=>openTag(gid(e),tid(e)));
  const mvG=d=>e=>{ if(TG.move(st.tagGroups,st.tagGroups.findIndex(g=>g.id===gid(e)),d)) done(); }; on('.tgup','click',mvG(-1)); on('.tgdn','click',mvG(1));
  const mvT=d=>e=>{ const g=TG.group(st,gid(e)); if(TG.move(g.tags,g.tags.findIndex(x=>x.id===tid(e)),d)) done(); }; on('.tup','click',mvT(-1)); on('.tdn','click',mvT(1));
  const add=e=>{ const g=TG.group(st,gid(e)), n=e.currentTarget.closest('.tgc').querySelector('.tgn').value.trim(); if(!n||TG.byName(g,n)) return toast('Etiqueta vazia ou já existe neste grupo'); TG.addTag(st,g,n); done(); };
  on('.tgnb','click',add); on('.tgn','keydown',e=>{ if(e.key==='Enter') add(e); });
  on('#tgsug,#bysug','click',()=>{ go('mov','rules'); const el=$('#defs'); if(el) el.scrollIntoView({block:'start'}); });
  on('#dfok','click',async()=>{ const n=TG.acceptSuggested(st); await done(); toast(n+' subcategorias com etiqueta'); }); on('#dfno','click',()=>{ st.tagDefsOk=true; done(); });
  on('.defc','toggle',e=>{ const k='def'+SEP+e.currentTarget.dataset.c; e.currentTarget.open?S.open.add(k):S.open.delete(k); });
  on('.defr','click',e=>openDef(e.currentTarget.closest('.defc').dataset.c,e.currentTarget.dataset.s));
  on('.by','click',e=>{ S.by=e.currentTarget.dataset.v; S.dr.cat=S.dr.sub=S.dr.tag=null; if(!S.dr.m) S.dr.kind=S.dr.from=null; render(); });
  const tbGo=el=>{ const v=el.dataset.tag, d=S.dr; if(d.tag===v){ d.tag=null; d.kind=null; } else { d.tag=v; d.kind='expense'; d.cat=d.sub=null; d.from='expense'; } if(!d.tag&&d.m){ d.kind='expense'; d.from='month'; } S.drLim=300; S.scrollDr=true; if(!drActive()) d.from=null; render(); };
  on('.bar.tbar,.anp.ant','click',e=>tbGo(e.currentTarget)); on('.bar.tbar','keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); tbGo(e.currentTarget); } });
}
// barras das Despesas por etiqueta de um grupo
function tagBars(L,g){
  const T=TG.totals(S.settings,g,L.map(t=>({t,parts:partsOf(t)}))).map(o=>({...o,v:-o.total})), tot=-sum(L,t=>t.amount), max=Math.max(1,...T.map(o=>o.v));
  const sug=!S.settings.tagDefsOk&&T.every(o=>!o.id)&&TG.suggested(S.settings).length;
  // com várias etiquetas no mesmo movimento a soma passa o total, e um anel enganava
  const kid=o=>o.id||'-'+g.id, R=g.multi?null:Anel.split(T.map((o,i)=>{ const x=g.tags.find(y=>y.id===o.id); return {id:kid(o),name:o.name,v:o.v,pref:x?g.tags.indexOf(x):-1,cor:x?x.color:'',col:x?null:'var(--grest)',last:!x,actCls:'ant',act:`data-tag="${esc(kid(o))}"`}; }),'Outras');
  const rows=T.map(o=>{ const v=kid(o), x=g.tags.find(y=>y.id===o.id), tn=R?R.tone(v):{cls:'c-'+(x?x.color:'cinzento'),fill:'var(--ac)'}; return `<div class="bar clk tbar${S.dr.tag===v?' on':''}" role="button" tabindex="0" data-tag="${esc(v)}" data-tip="${esc(o.name+': '+eur(o.v)+'\nToca para ver os movimentos')}"><span>${esc(o.name)}</span><span class="t ${esc(tn.cls)}"><i style="${tint(tn)};width:${Math.max(0,o.v/max*100).toFixed(1)}%"></i></span><span class="n" style="text-align:right">${eur(o.v,0)}<small>${tot>0?Math.round(o.v/tot*100)+'%':''}</small></span></div>`; }).join('');
  return (R?ringBox(R,{mid:eur(tot,0),sub:'no período',aria:'Despesas por etiqueta',tip:ringTip,on:S.dr.tag},rows):rows)
   +(sug?'<div class="mut hint">Ainda sem etiquetas. <button type="button" class="lk" id="bysug">Ver as sugestões por subcategoria</button></div>':'')
   +`<div class="mut hint">Toca numa etiqueta para ver os movimentos.${g.multi?' Um movimento com várias etiquetas conta em cada uma, por isso a soma pode passar o total.':''}</div>`;
}
// ---------- mudar regras: guarda e pergunta se é para atualizar os movimentos que já cá estão ----------
// Compara o que as regras diziam antes com o que dizem agora. A categoria só muda nos movimentos classificados por
// regras; as etiquetas só mudam nas que vieram de regras. O que foi posto à mão nunca muda, nem os abates.
const byRules=(L,t)=>{ const r=L.find(x=>x.category&&x.test(t)); return r?ruleRes(r,t):P.marginClass(t,{category:OUT,sub:NOCAT,kind:t.amount>0?'income':'expense',none:true}); };
const sameCls=(a,b)=>a.category===b.category&&(a.sub||'')===(b.sub||'')&&a.kind===b.kind;
function ruleDiff(old,now=RULES){
  const st=S.settings, out=[];
  for(const t of derive().bank){ if(st.offsets[t.id]) continue; const ov=st.overrides[t.id], c={t};
    if(ov&&ov.auto&&!t.hint){ const a=byRules(old,t), b=byRules(now,t); if(!sameCls(a,b)&&!sameCls(b,ov)) c.cat=b; }
    const ta=TG.fromRules(st,old,t), tb=TG.fromRules(st,now,t); if(!TG.same(ta,tb)&&!TG.same(TG.stored(st,t.id),tb)){ c.tags=tb; c.seen=TG.changes(st,t,tb); }
    if(c.cat||c.tags) out.push(c); }
  return out;
}
async function changeRules(mut,msg){
  const old=S.settings.rules.map(compile).filter(Boolean); mut(); await saveSettings(); const ch=ruleDiff(old), n=ch.filter(c=>c.cat||c.seen).length; render();
  if(n) askRules(ch,n); else if(msg) toast(msg);
}
function askRules(ch,n){
  document.querySelectorAll('.modal').forEach(m=>m.remove());
  const st=S.settings, vis=ch.filter(c=>c.cat||c.seen), lost=ch.filter(c=>c.cat&&c.cat.none).length, m=document.createElement('div'); m.className='modal';
  const tagTxt=(t,r)=>TG.groups(st).flatMap(g=>{ const a=TG.of(st,{...t,ruleTags:TG.stored(st,t.id)},g).ids, b=TG.of(st,{...t,ruleTags:r},g).ids; return a.join()===b.join()?[]:[[tagPills(g,a)||esc(g.name)+': sem etiqueta',tagPills(g,b)||esc(g.name)+': sem etiqueta']]; });
  const ex=c=>[...(c.cat?[[esc(label(c.t.category,c.t.sub)),esc(label(c.cat.category,c.cat.sub))+(c.cat.kind!==c.t.kind?' · '+esc(KINDS[c.cat.kind]):'')]]:[]),...(c.seen?tagTxt(c.t,c.tags):[])].map(([a,b])=>`<div>${a} ${ico('right')} <b>${b}</b></div>`).join('');
  m.innerHTML=`<div class="card" role="dialog" aria-modal="true" aria-label="Atualizar os movimentos antigos?"><h2>Atualizar os movimentos antigos?</h2>
   <p style="margin:0 0 10px">A regra está guardada. Com esta alteração, <b>${n}</b> ${n===1?'movimento que já tens mudava':'movimentos que já tens mudavam'}:</p>
   <div class="rex">${vis.slice(0,6).map(c=>`<div class="rx"><div class="mut">${fdate(c.t.date)} · ${esc(c.t.desc.slice(0,44))} · ${eur(c.t.amount)}</div>${ex(c)}</div>`).join('')}${n>6?`<div class="mut">e mais ${n-6}…</div>`:''}</div>
   ${lost?`<div class="warn" style="margin:10px 0">${lost===1?'1 deles fica':lost+' deles ficam'} em ${esc(label(OUT,NOCAT))}, porque nenhuma outra regra ${lost===1?'o':'os'} apanha.</div>`:''}
   <div class="mut" style="font-size:13px">O que classificaste ou etiquetaste à mão não muda.</div>
   <div class="row" style="margin:14px 0 0"><button class="b pri" id="rqy">Atualizar</button><button class="b" id="rqn">Só nos próximos</button></div></div>`;
  document.body.appendChild(m);
  m.querySelector('#rqn').onclick=()=>{ m.remove(); toast('Regra guardada. Só vale para os próximos movimentos.'); };
  m.querySelector('#rqy').onclick=async()=>{ m.remove(); for(const c of ch){ if(c.cat) S.settings.overrides[c.t.id]={category:c.cat.category,sub:c.cat.sub,kind:c.cat.kind,auto:true}; if(c.tags) TG.setRule(S.settings,c.t.id,c.tags); }
    await saveSettings(); render(); toast(n+(n===1?' movimento atualizado':' movimentos atualizados')); };
  m.querySelector('#rqy').focus();
}
// ---------- regras sugeridas ao mudar uma categoria à mão (contas em sugerir.js) ----------
const closeSug=()=>{ const b=$('#rsug'); if(b) b.remove(); };
function sugFor(ids){ const D=derive().bank, s=new Set(ids); return Sugerir.find(S.settings,D,D.filter(t=>s.has(t.id)),{compile,rules:RULES,by:byRules}); }
const nSim=n=>n===1?'1 movimento parecido':n+' movimentos parecidos';
// Barra no fundo, que não interrompe quem está a classificar vários seguidos. before = os movimentos como estavam: só mudar o tipo
// não faz sugestão. Devolve se mostrou alguma coisa
function sugBar(ids,before){
  closeSug(); const by=new Map(derive().bank.map(t=>[t.id,t])); if(!before.some(t=>{ const x=by.get(t.id); return x&&(x.category!==t.category||(x.sub||'')!==(t.sub||'')); })) return false;
  const x=sugFor(ids); if(!x) return false; const d=document.createElement('div'); d.id='rsug'; d.className='bulkbar'; d.dataset.tab=S.tab; d.setAttribute('role','status');
  d.innerHTML=`<span class="rst">Categoria alterada. Há <b>${nSim(x.opts[0].rows.length)}</b>.</span><button type="button" class="b pri" id="rsgo">Fazer o mesmo</button><button type="button" class="b" id="rsno">Agora não</button>`;
  document.body.appendChild(d); d.querySelector('#rsno').onclick=closeSug; d.querySelector('#rsgo').onclick=()=>{ closeSug(); openSug(ids); }; return true;
}
function openSug(ids,k=0){
  const x=sugFor(ids); if(!x) return toast('Já não há movimentos parecidos para mudar'); const st=S.settings, o=x.opts[k]||x.opts[0], old=RULES.slice(), now=[compile(o.rule),...old];
  const mine=new Set(o.rows.map(t=>t.id)), ch=ruleDiff(old,now).filter(c=>c.cat&&mine.has(c.t.id)), n=ch.length, to=esc(label(x.category,x.sub)), here=o.rows.filter(t=>t.category===x.category&&(t.sub||'')===x.sub).length;
  const {m}=modal(`<h2>Fazer o mesmo aos parecidos?</h2><p style="margin:0 0 10px">Cria uma regra que põe em <b>${to}</b> os movimentos com este texto, os que já tens e os que vierem:</p>
   ${x.opts.length>1?`<div class="rsopts" role="radiogroup" aria-label="Texto a procurar">${x.opts.map(y=>`<label><input type="radio" name="rstx" value="${x.opts.indexOf(y)}" ${y===o?'checked':''}><b>${esc(y.text)}</b><span class="mut">${nSim(y.rows.length)}</span></label>`).join('')}</div>`:`<div class="rsopts"><div><b>${esc(o.text)}</b><span class="mut">${nSim(o.rows.length)}</span></div></div>`}
   ${n?`<h3 class="rsh">${n===1?'1 movimento muda':n+' movimentos mudam'}</h3><div class="rex">${ch.slice(0,6).map(c=>`<div class="rx"><div class="mut">${fdate(c.t.date)} · ${esc(c.t.desc.slice(0,44))} · ${eur(c.t.amount)}</div><div>${esc(label(c.t.category,c.t.sub))} ${ico('right')} <b>${to}</b></div></div>`).join('')}${n>6?`<div class="mut">e mais ${n-6}…</div>`:''}</div>`:'<div class="mut">Nenhum movimento antigo muda. A regra fica para os próximos.</div>'}
   <div class="mut" style="font-size:13px;margin-top:10px">${here?(here===1?'1 já está nesta categoria. ':here+' já estão nesta categoria. '):''}${o.other?(o.other===1?'1 fica como está, porque o classificaste à mão. ':o.other+' ficam como estão, porque os classificaste à mão. '):''}Só conta para ${o.rule.conds[1].op==='out'?'dinheiro que sai':'dinheiro que entra'}.</div>
   <div class="row" style="margin:14px 0 0"><button type="button" class="b pri" id="rsy">${n?'Criar regra e atualizar':'Criar regra'}</button>${n?'<button type="button" class="b" id="rsn">Só nos próximos</button>':''}<button type="button" class="b" id="rse">Mudar a regra</button><button type="button" class="b" id="rsc">Cancelar</button></div>
   <button type="button" class="lk rsig" id="rsi">Não sugerir para este</button>`);
  const q=s=>m.querySelector(s), end=async msg=>{ await saveSettings(); render(); toast(msg); };
  m.querySelectorAll('[name=rstx]').forEach(r=>r.addEventListener('change',()=>{ openSug(ids,+r.value); const c=document.querySelector('[name=rstx]:checked'); if(c) c.focus(); }));
  const add=async all=>{ closeModal(); st.rules.unshift(o.rule); if(all) for(const c of ch) st.overrides[c.t.id]={category:c.cat.category,sub:c.cat.sub,kind:c.cat.kind,auto:true};
    await end(!all||!n?'Regra criada. Vale para os próximos movimentos. Está em Movimentos › Regras.':n===1?'Regra criada e 1 movimento atualizado. Está em Movimentos › Regras.':`Regra criada e ${n} movimentos atualizados. Está em Movimentos › Regras.`); };
  q('#rsy').onclick=()=>add(true); if(q('#rsn')) q('#rsn').onclick=()=>add(false); q('#rsc').onclick=closeModal; q('#rsy').focus();
  q('#rse').onclick=()=>{ S.redit={i:-1,pos:'top',r:o.rule}; renderRule(); };
  q('#rsi').onclick=async()=>{ closeModal(); Sugerir.ignore(st,o.text); await end('Ignorada. Podes voltar atrás em Definições › Regras sugeridas.'); };
}
// Definições › Regras sugeridas
function vSugCfg(){ const g=S.settings.ruleSug;
  return `<div class="card"><div class="tgl"><div><b>Sugerir regras</b><div class="mut">Quando mudas a categoria de um movimento à mão, a app procura outros parecidos e propõe uma regra. Nada muda sem aceitares.</div></div><label class="switch"><input type="checkbox" id="rson" ${g.off?'':'checked'} aria-label="Sugerir regras"><span></span></label></div></div>
  <div class="card"><h2>Sugestões ignoradas</h2>${g.ignored.map((x,i)=>`<div class="sbs"><span class="sbn"><b>${esc(x)}</b></span><button type="button" class="b rsun" data-i="${i}">Voltar a sugerir</button></div>`).join('')||'<div class="mut">Nenhuma.</div>'}</div>`; }
function bindSug(on){ const g=S.settings.ruleSug, done=async()=>{ await saveSettings(); render(); }, b=$('#rsug'); if(b&&b.dataset.tab!==S.tab) b.remove();
  on('#rson','change',e=>{ g.off=!e.target.checked; done(); }); on('.rsun','click',e=>{ g.ignored.splice(+e.currentTarget.dataset.i,1); done(); }); }
// ---------- Resumo › Subscrições (contas em subs.js, as mesmas do servidor) ----------
const subsOn=()=>SB.status(S.settings).on;
const subList=D=>SB.list(S.settings,D.bank,tagParts,today());
const PER_L={m:'todos os meses',q:'de 3 em 3 meses',s:'de 6 em 6 meses',y:'todos os anos'}, PER_S={m:'/mês',q:'/trimestre',s:'/semestre',y:'/ano'};
const dayMon=d=>+d.slice(8)+' '+low(MN[+d.slice(5,7)-1])+(d.slice(0,4)!==today().slice(0,4)?' '+d.slice(0,4):'');
function vSubs(D){
  const q=SB.status(S.settings), cfg='<button type="button" class="b" id="sbcfg">Definições das subscrições</button>';
  if(!q.ok) return pageHead('Subscrições',{})+`<div class="warn alrt"><span>${ico('alert')}As subscrições estão ligadas, mas falta escolher a etiqueta que as marca. Até lá não há nada para mostrar.</span><button type="button" class="b pp" id="sbcfg">Escolher ${ico('right')}</button></div>`;
  const L=subList(D), sug=SB.suggest(S.settings,D.bank,tagParts,today()), act=L.filter(x=>!x.ended), end=L.filter(x=>x.ended), T=SB.totals(L), rises=act.filter(x=>x.rise);
  const R=Anel.split(act.map(x=>({id:x.id,name:x.name,v:x.monthly,actCls:'ansb',act:`data-k="${esc(x.id)}"`})),'Outras');
  if(S.subSort==='next') act.sort((a,b)=>a.next.localeCompare(b.next)); const nx=act.filter(x=>x.period!=='m').sort((a,b)=>a.next.localeCompare(b.next))[0];
  const row=x=>`<button type="button" class="sbr" data-k="${esc(x.id)}">${x.ended||!R.L.length?'':`<i class="and" style="margin:0;${tint(R.tone(x.id))}"></i>`}<span class="sbn"><b>${esc(x.name)}</b><small>${x.ended?'último pagamento a '+dayMon(x.last):SB.PERIODS[x.period][0]+' · próximo a '+dayMon(x.next)}${x.account?' · '+esc(x.account):''}</small>${!x.ended&&(x.rise||!x.sure)?`<small>${x.rise?`<span class="tagp c-laranja">subiu de ${eur(x.rise.from)} para ${eur(x.rise.to)}</span>`:''}${!x.sure?'<span class="pill">só um pagamento: confirma o período</span>':''}</small>`:''}</span>
   <span class="sbv"><b>${eur(x.ended?x.amount:x.monthly)}</b><small>${x.ended?PER_S[x.period].slice(1):'/mês'+(R.tot>0?' · '+pct(x.monthly/R.tot):'')+(x.period!=='m'?' · '+eur(x.amount)+PER_S[x.period]:'')}</small><small>total gasto: ${eur(x.paid)}</small></span></button>`;
  const kp=(l,v,s)=>`<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
  return pageHead('Subscrições',{sub:'O que pagas com regularidade. As anuais aparecem divididas por mês só nesta página: nos gráficos contam no dia em que são pagas. O total gasto soma todos os pagamentos de cada uma que estão na app.',act:cfg})+
  (L.length?`<div class="grid">${kp('Por mês',eur(T.month),T.n+(T.n===1?' subscrição ativa':' subscrições ativas'))}${kp('Por ano',eur(T.year,0),'ao ritmo de hoje')}${kp('Mensais',eur(T.monthly),T.nMonthly+' todos os meses')}${kp('Pôr de parte por mês',eur(T.other),nx?'para as que não são mensais. A próxima é '+esc(nx.name)+', '+eur(nx.amount)+' a '+dayMon(nx.next):'nenhuma anual')}</div>`:'')+
  (rises.length?`<div class="warn"><span>${ico('alert')} ${rises.length===1?esc(rises[0].name)+' subiu de '+eur(rises[0].rise.from)+' para '+eur(rises[0].rise.to)+' a '+dayMon(rises[0].rise.date)+'.':rises.length+' subscrições subiram de preço: '+rises.map(x=>esc(x.name)).join(', ')+'.'}</span></div>`:'')+
  (sug.length?`<div class="card"><h2>Parecem subscrições</h2><div class="mut" style="font-size:13px">Pagamentos que se repetem e ainda não têm a etiqueta ${tagPill(q.tag.t)}. Ao aceitares, a app cria uma regra que a põe nestes e nos próximos. A categoria não muda.</div>
   ${sug.map((x,i)=>`<div class="sbs"><span class="sbn" ${opn('sug',x.id)}><b>${esc(x.name)}</b><small>${x.n} pagamentos, ${PER_L[x.period]} · último a ${dayMon(x.last)}, ${eur(x.amount)}</small></span><button type="button" class="b pri sbok" data-i="${i}">Aceitar</button><button type="button" class="b sbno" data-i="${i}">Ignorar</button></div>`).join('')}</div>`:'')+
  (act.length?`<div class="card"><div class="ch"><h2>Ativas</h2>${seg('Ordenar',[['cost','Mais caras'],['next','Próximo pagamento']],S.subSort==='next'?'next':'cost','sbsort')}</div>${ringBox(R,{mid:eur(T.month),sub:'por mês',aria:'Quanto pesa cada subscrição por mês',tip:ringTip},act.map(row).join(''))}</div>`:'')+
  (end.length?`<details class="card"><summary><b>Terminadas ou paradas</b> <span class="mut">${end.length} ${ico('down')}</span></summary><div class="mut" style="font-size:13px;margin:6px 0">Não contam nos totais. Uma subscrição vem para aqui quando passa a data do pagamento e ele não aparece.</div>${end.map(row).join('')}</details>`:'')+
  (!L.length&&!sug.length?emptyBox('Ainda sem subscrições',`Põe a etiqueta «${esc(q.tag.t.name)}» num movimento, ou cria uma regra que a ponha. As que se repetem aparecem aqui como sugestão.`,''):'');
}
function openSub(D,id){
  const L=subList(D), x=L.find(y=>y.id===id); if(!x) return; const st=S.settings, f=st.subs.fix[id]||{}, by=new Map(D.bank.map(t=>[t.id,t])), P=x.ids.map(i=>by.get(i)).filter(Boolean).reverse(), oth=L.filter(y=>y.id!==id);
  const auto=SB.list({...st,subs:{...st.subs,fix:{...st.subs.fix,[id]:{...f,period:''}}}},D.bank,tagParts,today()).find(y=>y.id===id)||x;
  const pb=openPanel(x.name,`<div class="mdet"><div class="mamt">${eur(x.amount)}<small class="mut" style="font-size:14px;font-weight:400"> ${PER_S[x.period]}</small></div><div class="mdesc mut">${x.period!=='m'?eur(x.monthly)+' por mês · ':''}${x.n} ${x.n===1?'pagamento':'pagamentos'}, ${eur(x.paid)} desde ${dayMon(x.first)}</div>
   <label class="fl">Nome<input id="sn" value="${esc(x.name)}"></label>
   <label class="fl">De quanto em quanto tempo<select id="sp"><option value="">Automático (${SB.PERIODS[auto.period][0].toLowerCase()})</option>${Object.entries(SB.PERIODS).map(([k,[l]])=>`<option value="${k}" ${f.period===k?'selected':''}>${l}</option>`).join('')}</select></label>
   <div class="row" style="margin-top:14px"><button class="b pri" id="ss">Guardar</button>${x.ended==='hand'?'<button class="b" id="se">Voltar a ativar</button>':x.ended?'':'<button class="b" id="se">Já terminou</button>'}</div>
   ${oth.length?`<label class="fl" style="border-top:1px solid var(--line);padding-top:14px;margin-top:18px">É a mesma que<span class="row" style="margin:0;flex-wrap:nowrap"><select id="sj">${oth.map(y=>`<option value="${esc(y.id)}">${esc(y.name)} (${eur(y.amount)})</option>`).join('')}</select><button type="button" class="b" id="sjb">Juntar</button></span></label>`:''}
   ${x.merged.length?`<div class="row" style="margin-top:10px"><button class="b" id="su">Separar as que juntaste (${x.merged.length})</button></div>`:''}
   <h3 style="margin:20px 0 6px;font-size:14px">Pagamentos</h3>${P.slice(0,24).map(t=>`<div class="lr" ${opn('mov',t.id)}><span class="d" style="width:auto;min-width:92px">${dayMon(t.date)}</span><span class="t">${esc(t.desc.slice(0,40))}</span><b>${eur(-t.amount)}</b></div>`).join('')}${P.length>24?`<div class="mut">e mais ${P.length-24}</div>`:''}</div>`), q=s=>pb.querySelector(s);
  const done=async m=>{ closePanel(); await saveSettings(); render(); if(m) toast(m); };
  q('#ss').addEventListener('click',()=>{ const n=q('#sn').value.trim(); SB.setFix(st,id,{name:n===x.name?f.name:n,period:q('#sp').value}); done(); });
  if(q('#se')) q('#se').addEventListener('click',()=>{ SB.setFix(st,id,{ended:x.ended==='hand'?'':today()}); done(x.ended==='hand'?'Subscrição ativa':'Marcada como terminada. Se aparecer um pagamento novo, volta às ativas.'); });
  if(q('#sjb')) q('#sjb').addEventListener('click',()=>{ const to=q('#sj').value; SB.setFix(st,to,{into:''}); SB.setFix(st,id,{into:to}); done('Subscrições juntas'); });
  if(q('#su')) q('#su').addEventListener('click',()=>{ for(const m of x.merged) SB.setFix(st,m,{into:''}); done('Subscrições separadas'); });
}
// aceitar uma sugestão: cria a regra (só com a etiqueta) e passa-a logo pelos movimentos antigos
async function acceptSub(x){
  const old=S.settings.rules.map(compile).filter(Boolean); S.settings.rules.unshift(x.rule); await saveSettings();
  const ch=ruleDiff(old).filter(c=>c.tags); for(const c of ch) TG.setRule(S.settings,c.t.id,c.tags); await saveSettings(); render(); toast(`${x.name}: ${ch.length} movimentos com a etiqueta. A regra ficou em Movimentos › Regras.`);
}
// Definições › Subscrições
function vSubsCfg(){
  const st=S.settings, q=SB.status(st), ig=st.subs.ignored, sw=(id,on,l)=>`<label class="switch"><input type="checkbox" id="${id}" ${on?'checked':''} aria-label="${l}"><span></span></label>`;
  return `<div class="card"><div class="tgl"><div><b>Mostrar subscrições</b><div class="mut">Junta os pagamentos que se repetem numa aba do Resumo, com o custo por mês e por ano. Desligar não apaga etiquetas, regras nem correções.</div></div>${sw('sbon',q.on,'Mostrar subscrições')}</div>
   ${q.on?`${!q.tag?`<div class="warn" style="margin:12px 0 0">${ico('alert')} ${st.subTag?'A etiqueta que estava associada já não existe.':'Falta a etiqueta.'} Sem uma etiqueta associada, as subscrições não funcionam. Escolhe-a aqui em baixo.</div>`:''}
   <div class="srow"><div><b>Etiqueta das subscrições</b><div class="mut">Os movimentos com esta etiqueta aparecem na página. As regras e as sugestões põem-na por ti.</div></div><select id="sbtag" aria-label="Etiqueta das subscrições"><option value="">Escolher…</option>${TG.groups(st).filter(g=>g.tags.length).map(g=>`<optgroup label="${esc(g.name)}">${g.tags.map(x=>`<option value="${esc(x.id)}" ${st.subTag===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select></div>
   <div class="srow"><div><b>Sugestões</b><div class="mut">Procura pagamentos que se repetem e ainda não têm a etiqueta.</div></div>${sw('sbsug',!st.subs.noSug,'Sugestões')}</div>`:''}</div>
  ${q.on?`<div class="card"><h2>Sugestões ignoradas</h2>${ig.map((x,i)=>`<div class="sbs"><span class="sbn"><b>${esc(x.name)}</b><small>${eur(x.amount)}</small></span><button type="button" class="b sbun" data-i="${i}">Voltar a sugerir</button></div>`).join('')||'<div class="mut">Nenhuma.</div>'}</div>`:''}`;
}
function bindSubs(D,on){
  const st=S.settings, done=async()=>{ await saveSettings(); render(); }, sug=e=>SB.suggest(st,D.bank,tagParts,today())[+e.currentTarget.dataset.i];
  on('#sbcfg','click',()=>go('def','subs')); on('.sbsort','click',e=>{ S.subSort=e.currentTarget.dataset.v; render(); });
  on('.sbr,.anp.ansb','click',e=>openSub(D,e.currentTarget.dataset.k));
  on('.sbok','click',e=>{ const x=sug(e); if(x) acceptSub(x); }); on('.sbno','click',async e=>{ const x=sug(e); if(!x) return; SB.ignore(st,x); await done(); toast('Ignorada. Podes voltar atrás em Definições › Subscrições.'); });
  on('#sbon','change',e=>{ st.subs.on=e.target.checked; done(); }); on('#sbtag','change',e=>{ st.subTag=e.target.value; done(); });
  on('#sbsug','change',e=>{ st.subs.noSug=!e.target.checked; done(); }); on('.sbun','click',e=>{ st.subs.ignored.splice(+e.currentTarget.dataset.i,1); done(); });
}
// ---------- Resumo › Orçamentos (contas em orc.js, as mesmas do servidor) ----------
const budName=b=>!b.c?'Todas as despesas':label(b.c,b.s);
const budNow=D=>['m','y'].flatMap(p=>OR.all(S.settings,p,D.bank,partsOf,today()));
// aviso do Resumo: um orçamento diz tudo, vários ficam juntos numa linha
function budWarn(D){
  const L=budNow(D).filter(x=>x.state!=='ok'); if(!L.length) return null; if(L.length>1) return `${L.length} orçamentos pedem atenção: ${L.map(x=>budName(x.b)+(x.b.p==='m'?' (mês)':' (ano)')).join(', ')}`;
  return `${L[0].b.p==='m'?'Orçamento do mês':'Orçamento do ano'}, ${budName(L[0].b)}: ${budMsg(L[0])}`;
}
// o que dizer de um orçamento em curso
function budMsg(x){
  const end=x.b.p==='m'?'no fim do mês':'no fim do ano';
  if(x.state==='over') return `passaste o limite em ${eur(-x.left)}.`+(x.fast&&x.proj-x.spent>=1?` A este ritmo chegas a ${eur(x.proj,0)} ${end}.`:'');
  if(x.fast) return `a este ritmo chegas a ${eur(x.proj,0)} ${end}, ${eur(x.proj-x.limit,0)} acima do limite.`;
  if(x.state==='near') return `já gastaste ${Math.round(x.pct*100)}% do limite.`+(x.ahead&&x.proj!=null?` A este ritmo ficas dentro dele, com ${eur(x.proj,0)} ${end}.`:'');
  return x.ahead&&x.proj!=null?`vais à frente do dia de hoje, mas a este ritmo ficas dentro do limite, com ${eur(x.proj,0)} ${end}.`:'';
}
const cap1=s=>s.charAt(0).toUpperCase()+s.slice(1);
function budRow(x){
  const sp=x.span, w=Math.max(0,Math.min(100,x.pct*100)), at=(sp.at*100).toFixed(2), msg=sp.past?(x.left<0?`passaste o limite em ${eur(-x.left)}.`:''):budMsg(x), warn=S.settings.budgets.warn, p=Math.round(x.pct*100);
  const now=x.b.p==='m'?`Hoje: dia ${sp.day} de ${sp.days}`:`Hoje: mês ${+today().slice(5,7)} de 12`;
  return `<button type="button" class="orr ${sp.past&&x.state!=='over'?'ok':x.state}" data-k="${esc(x.b.id)}" data-back="${x.b.p==='m'?S.budM||0:S.budY||0}">
   <span class="orh"><b>${esc(budName(x.b))}</b><span class="orv">${eur(x.spent)} de ${eur(x.limit)}</span></span>
   <span class="orl"><span class="orb" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100,Math.max(0,p))}" aria-valuetext="${p}% gasto" aria-label="${esc(budName(x.b))}"><span class="ort"><i style="width:${w.toFixed(2)}%"></i>${warn<100?`<s style="left:${warn}%"></s>`:''}</span>${sp.past?'':`<em style="left:${at}%"></em>`}</span><span class="orp">${p}%</span></span>
   ${sp.past?'':`<span class="orn"><span style="--at:${at}%">${now}</span></span>`}
   ${msg?`<span class="orm">${x.state==='ok'?'':ico('alert')}<span>${cap1(msg)}</span></span>`:''}
   ${!sp.past&&x.left>0?`<small>Ainda tens ${eur(x.left)}${x.daysLeft>1?`: ${eur(x.perDay)} por dia até ao fim`:' para hoje'}</small>`:''}</button>`;
}
function vOrc(D){
  if(!D.bank.length) return emptyState();
  OR.ensure(S.settings); const all=OR.list(S.settings), add='<button type="button" class="b pri" id="ornew">Novo orçamento</button>';
  const head=pageHead('Orçamentos',{sub:'A barra enche com o que gastas. O traço marca o dia de hoje: se a barra o passar, estás a gastar mais depressa do que o tempo passa.',act:all.length?add:''});
  if(!all.length) return head+emptyBox('Ainda sem orçamentos','Escolhe uma categoria, ou todas as despesas, e quanto queres gastar no máximo por mês ou por ano.',add);
  const card=(p,title,back)=>{ const L=OR.all(S.settings,p,D.bank,partsOf,today(),back), sp=OR.span(p,today(),back), name=p==='m'?mLabel(sp.from.slice(0,7)):sp.from.slice(0,4);
    const nav=`<div class="ornav"><button type="button" class="b ib orgo" data-p="${p}" data-d="1" title="Período anterior" aria-label="Período anterior">${ico('left')}</button><b>${name}</b><button type="button" class="b ib orgo" data-p="${p}" data-d="-1" ${back?'':'disabled'} title="Período seguinte" aria-label="Período seguinte">${ico('right')}</button></div>`;
    return `<div class="card"><div class="ch"><h2>${title}</h2>${L.length?nav:''}</div>${L.map(budRow).join('')||`<div class="mut">${p==='m'?'Ainda sem orçamentos mensais.':'Ainda sem orçamentos anuais.'}</div>`}${back&&L.length?'<div class="mut hint">Os períodos passados comparam com os limites de agora.</div>':''}</div>`; };
  return head+card('m','Mensais',S.budM||0)+card('y','Anuais',S.budY||0)+
   `<div class="card"><div class="srow"><div><b>Avisar aos</b><div class="mut">O aviso aparece aqui e no Resumo. Também avisa quando, a este ritmo, vais passar o limite.</div></div><select id="orwarn" aria-label="Percentagem do aviso">${[...new Set([50,60,70,80,90,100,S.settings.budgets.warn])].sort((a,b)=>a-b).map(v=>`<option value="${v}" ${v===S.settings.budgets.warn?'selected':''}>${v}%</option>`).join('')}</select></div></div>`;
}
function openBud(D,id,back){
  const st=OR.ensure(S.settings), b=id?OR.list(st).find(x=>x.id===id):null; if(id&&!b) return; const cur=b?b.c+SEP+b.s:SEP, x=b&&OR.info(st,b,D.bank,partsOf,today(),back);
  // só categorias de despesa, e «Outros», onde caem as despesas por classificar
  const cats=st.cats.filter(c=>c.kind==='expense'||c.name===OUT), lost=b&&b.c&&!cats.some(c=>c.name===b.c&&(!b.s||c.subs.includes(b.s)));
  const opt=(v,l)=>`<option value="${esc(v)}" ${v===cur?'selected':''}>${esc(l)}</option>`, rows=x?x.rows.slice().sort((p,q)=>q.t.date.localeCompare(p.t.date)):[];
  const pb=openPanel(b?budName(b):'Novo orçamento',`<div class="mdet"><label class="fl">O que conta<select id="orc">${opt(SEP,'Todas as despesas')}${lost?opt(cur,budName(b)):''}${cats.map(c=>`<optgroup label="${esc(c.name)}">${opt(c.name+SEP,c.name)}${c.subs.map(s=>opt(c.name+SEP+s,s)).join('')}</optgroup>`).join('')}</select></label>
   <label class="fl">Período<select id="orp"><option value="m">Mensal</option><option value="y" ${b&&b.p==='y'?'selected':''}>Anual</option></select></label>
   <label class="fl">Limite (${esc(BASE())})<input id="orv" inputmode="decimal" value="${b?numFmt(b.v,2):''}" placeholder="0,00"></label><div class="mut" id="oru" style="font-size:13px;margin-top:6px"></div>
   <div class="row" style="margin-top:14px"><button class="b pri" id="ors">Guardar</button>${b?'<button class="b" id="ord">Apagar</button>':''}</div>
   ${x?`<h3 style="margin:20px 0 6px;font-size:14px">Movimentos que contam (${rows.length})</h3>${rows.slice(0,60).map(r=>`<div class="lr" ${opn('mov',r.t.id)}><span class="d" style="width:auto;min-width:92px">${dayMon(r.t.date)}</span><span class="t">${esc(r.t.desc.slice(0,40))}</span><b>${eur(r.v)}</b></div>`).join('')||'<div class="mut">Nenhum neste período.</div>'}${rows.length>60?`<div class="mut">e mais ${rows.length-60}</div>`:''}`:''}</div>`), q=s=>pb.querySelector(s);
  const read=()=>{ const [c,s]=splitKey(q('#orc').value); return {p:q('#orp').value,c,s}; };
  const usual=()=>{ const y=read(), u=OR.usual(y,D.bank,partsOf,today()); q('#oru').textContent=!u?'':y.p==='y'?`No ano passado gastaste ${eur(u.v,0)}.`:u.n===1?`No mês passado gastaste ${eur(u.v,0)}.`:`Nos últimos ${u.n} meses gastaste em média ${eur(u.v,0)} por mês.`; };
  usual(); q('#orc').addEventListener('change',usual); q('#orp').addEventListener('change',usual);
  const save=async()=>{ const v=fnum(q('#orv').value); if(!(v>=.01)) return toast('Escreve um limite maior do que zero'); if(!OR.set(st,{...read(),v},b&&b.id)) return toast('Já tens um orçamento igual para esse período'); closePanel(); await saveSettings(); render(); };
  q('#ors').addEventListener('click',save); q('#orv').addEventListener('keydown',e=>{ if(e.key==='Enter') save(); });
  if(b) q('#ord').addEventListener('click',async e=>{ const x=e.currentTarget; if(!x.dataset.sure){ x.dataset.sure='1'; x.textContent='Confirmar?'; return; } OR.remove(st,b.id); closePanel(); await saveSettings(); render(); toast('Orçamento apagado'); });
}
function bindOrc(D,on){
  on('.gobud','click',()=>go('orc')); on('#ornew','click',()=>openBud(D)); on('.orr:not(.gl)','click',e=>openBud(D,e.currentTarget.dataset.k,+e.currentTarget.dataset.back));
  on('.orgo','click',e=>{ const {p,d}=e.currentTarget.dataset, k=p==='m'?'budM':'budY'; S[k]=Math.max(0,(S[k]||0)+ +d); render(); });
  on('#orwarn','change',async e=>{ S.settings.budgets.warn=+e.target.value; await saveSettings(); render(); });
}
// ---------- Resumo › Objetivos (contas em objetivos.js, as mesmas do servidor) ----------
const goalBal=D=>id=>{ const w=D.wallet.find(w=>w.a.id===id); return w?w.val||0:null; };
const goalsNow=D=>GL.all(S.settings,goalBal(D),today());
const goalAccs=D=>D.wallet.filter(w=>w.kind==='cash'||w.kind==='invest');
// saldo de várias contas num dia. Antes do primeiro movimento de uma conta não se sabe o saldo: conta o desse primeiro dia
const goalStart=(D,ids,d)=>r2(sum(D.wallet.filter(w=>ids.includes(w.a.id)),w=>{ if(d>=today()) return w.val||0; const f=w.rows.length?w.rows[0].date:d, x=w.at(f>d?f:d); return x.liq+x.inv+x.bens+x.div; }));
const monYear=d=>pD(d).toLocaleDateString(LOC,{month:'long',year:'numeric'});
// o que dizer de um objetivo
function goalMsg(x){
  if(x.state==='closed') return '';
  if(x.miss) return 'a conta deste objetivo já não existe. Escolhe outra.';
  if(x.state==='done') return 'chegaste ao objetivo.';
  if(x.state==='late') return `a data já passou e ainda faltam ${eur(x.left)}.`;
  if(x.state==='slow') return x.when?`a este ritmo só chegas lá em ${monYear(x.when)}.`:'a este ritmo não chegas lá.';
  return x.when?`a este ritmo chegas lá em ${monYear(x.when)}.`:'';
}
// aviso do Resumo: um objetivo diz tudo, vários ficam juntos numa linha
function goalWarn(D){
  const L=goalsNow(D).filter(x=>x.state!=='closed'&&(x.miss||x.state!=='ok')); if(!L.length) return null;
  return L.length>1?`${L.length} objetivos com novidades: ${L.map(x=>x.g.n).join(', ')}`:`Objetivo ${L[0].g.n}: ${goalMsg(L[0])}`;
}
function goalRow(x){
  const g=x.g, w=Math.max(0,Math.min(100,x.pct*100)), p=Math.floor(x.pct*100+1e-9), at=(x.at*100).toFixed(2), msg=goalMsg(x), open=x.state==='ok'||x.state==='slow';
  const from=x.byAcc?g.acc.map(id=>accById(id)).filter(Boolean).map(a=>a.name).join(' + '):'';
  return `<button type="button" class="orr gl ${x.miss?'slow':x.state}" ${opn('goal',g.id,1)}>
   <span class="orh"><b>${esc(g.n)}</b><span class="orv">${eur(x.saved)} de ${eur(x.target)}</span></span>
   <span class="orl"><span class="orb" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100,p)}" aria-valuetext="${p}% juntos" aria-label="${esc(g.n)}"><span class="ort"><i style="width:${w.toFixed(2)}%"></i></span>${open?`<em style="left:${at}%"></em>`:''}</span><span class="orp">${p}%</span></span>
   ${open?`<span class="orn"><span style="--at:${at}%">Devias ter ${eur(x.line,0)}</span></span>`:''}
   ${msg?`<span class="orm">${x.miss||x.state==='slow'||x.state==='late'?ico('alert'):x.state==='done'?ico('check'):''}<span>${cap1(msg)}</span></span>`:''}
   <small>${g.done?`Concluído a ${longDate(g.done.d)}`:x.left>0&&x.daysLeft>0?`Faltam ${eur(x.left)} até ${longDate(g.to)}${x.daysLeft>31?`: ${eur(x.perMonth)} por mês`:''}`:`Data: ${longDate(g.to)}`}${from?' · '+esc(from):''}</small></button>`;
}
function vGoals(D){
  const all=goalsNow(D), on=all.filter(x=>!x.g.done), old=all.filter(x=>x.g.done), add='<button type="button" class="b pri" id="glnew">Novo objetivo</button>';
  const head=pageHead('Objetivos',{sub:'A barra enche com o que juntas. O traço marca quanto devias ter hoje para chegares ao valor na data.',act:all.length?add:''});
  if(!all.length) return head+emptyBox('Ainda sem objetivos','Escolhe quanto queres juntar e até quando: umas férias, um carro, um fundo de emergência. O progresso pode vir do saldo de uma conta ou do que fores registando.',add);
  return head+(on.length?`<div class="card"><div class="ch"><h2>Em curso</h2></div>${on.map(goalRow).join('')}</div>`:'')+(old.length?`<div class="card"><div class="ch"><h2>Concluídos</h2></div>${old.map(goalRow).join('')}</div>`:'');
}
function openGoal(D,id){
  const st=GL.ensure(S.settings), g=id?GL.find(st,id):null; if(id&&!g) return; const x=g&&GL.info(g,goalBal(D),today()), W=goalAccs(D), acc=g?g.acc.filter(accById):[], by=g?g.acc.length>0:W.length>0;
  const adds=g?g.add.map((a,i)=>[a,i]).reverse():[];
  const pb=openPanel(g?g.n:'Novo objetivo',`<div class="mdet">
   ${g&&!by&&!g.done?`<label class="fl">Juntar (${esc(BASE())})<input id="gla" inputmode="decimal" placeholder="0,00"></label><label class="fl">Dia<input type="date" id="glad" value="${today()}" max="${today()}"></label>
   <div class="mut" style="font-size:13px;margin-top:6px">Se tiraste dinheiro, escreve um valor negativo.</div><div class="row" style="margin-top:10px"><button type="button" class="b pri" id="glaok">Registar</button></div><h3 style="margin:22px 0 0;font-size:14px">Objetivo</h3>`:''}
   <label class="fl">Nome<input id="gln" maxlength="60" value="${g?esc(g.n):''}" placeholder="ex.: Férias"></label>
   <label class="fl">Valor a juntar (${esc(BASE())})<input id="glv" inputmode="decimal" value="${g?numFmt(g.v,2):''}" placeholder="0,00"></label>
   <label class="fl">Até quando<input type="date" id="glt" value="${g?g.to:''}"></label>
   <label class="fl">Desde quando<input type="date" id="glf" value="${g?g.from:today()}" max="${today()}"></label>
   <label class="fl">De onde vem o progresso<select id="gls"><option value="acc" ${by?'selected':''} ${W.length?'':'disabled'}>Do saldo de contas</option><option value="man" ${by?'':'selected'}>Do que eu registar à mão</option></select></label>
   <div id="glby"><fieldset class="glacc"><legend>Contas que contam</legend>${W.filter(w=>!w.a.hidden||acc.includes(w.a.id)).map(w=>`<label><input type="checkbox" class="glc" value="${esc(w.a.id)}" ${acc.includes(w.a.id)?'checked':''}><span>${accHtml(w.a)}</span><b>${eur(w.val||0)}</b></label>`).join('')}</fieldset>
    <label class="fl">Parte do saldo que não conta (${esc(BASE())})<input id="glk" inputmode="decimal" value="${g&&g.keep?numFmt(g.keep,2):''}" placeholder="0,00"></label></div>
   <div class="mut" id="glu" style="font-size:13px;margin-top:8px"></div>
   <div class="row" style="margin-top:14px"><button type="button" class="b${g&&!by&&!g.done?'':' pri'}" id="glok">Guardar</button>${g?`<button type="button" class="b" id="gldone">${g.done?'Voltar a abrir':'Marcar como concluído'}</button><button type="button" class="b" id="gldel">Apagar</button>`:''}</div>
   ${adds.length&&!by?`<h3 style="margin:22px 0 6px;font-size:14px">O que registaste (${adds.length})</h3>${adds.map(([a,i])=>`<div class="lr"><span class="d" style="width:auto;min-width:92px">${dayMon(a.d)}</span><span class="t"></span><b class="${a.v>0?'pos':'neg'}">${a.v>0?'+':''}${eur(a.v)}</b><button type="button" class="b ib glx" data-i="${i}" title="Apagar este registo" aria-label="Apagar este registo">${ico('x')}</button></div>`).join('')}`:''}</div>`), q=s=>pb.querySelector(s);
  const ids=()=>q('#gls').value==='acc'?[...pb.querySelectorAll('.glc:checked')].map(c=>c.value):[], num=s=>{ const t=q(s).value.trim(); return t?fnum(t):0; };
  // o que o formulário dá neste momento: quanto falta por mês, e se o mesmo dinheiro já conta para outro objetivo
  const show=()=>{ const A=ids(), v=num('#glv'), f=q('#glf').value, t=q('#glt').value, k=num('#glk'), L=[]; q('#glby').hidden=q('#gls').value!=='acc';
    if(v>0&&!GL.check({n:'x',v,from:f,to:t})){ const y=GL.info({v,from:f,to:t,acc:A,keep:k||0,s0:0,add:A.length||!g?[]:g.add},goalBal(D),today()); if(y.left>0&&y.daysLeft>0) L.push(y.daysLeft>31?`Faltam ${eur(y.left)}: ${eur(y.perMonth)} por mês.`:`Faltam ${eur(y.left)}.`); }
    const sh=A.length?GL.shared(st,A,g&&g.id):[]; if(sh.length) L.push(`Estas contas também contam para: ${sh.map(o=>o.n).join(', ')}. O mesmo dinheiro aparece nos dois sítios.`);
    q('#glu').textContent=L.join(' '); };
  show(); pb.querySelectorAll('#glv,#glt,#glf,#gls,#glk,.glc').forEach(e=>{ e.addEventListener('input',show); e.addEventListener('change',show); });
  const end=async msg=>{ closePanel(); await saveSettings(); render(); if(msg) toast(msg); };
  const save=async()=>{ const A=ids(), y={n:q('#gln').value,v:num('#glv'),from:q('#glf').value,to:q('#glt').value,acc:A,keep:num('#glk')}, bad=GL.check(y); if(bad) return toast(bad);
    if(q('#gls').value==='acc'&&!A.length) return toast('Escolhe pelo menos uma conta'); if(A.length&&!(y.keep>=0)) return toast('A parte que não conta tem de ser um número positivo');
    // o saldo do início só se volta a ler se mudarem as contas ou a data
    const same=g&&g.from===y.from&&g.acc.slice().sort().join()===A.slice().sort().join(); y.s0=same?g.s0:goalStart(D,A,y.from); GL.set(st,y,g&&g.id); await end(); };
  q('#glok').addEventListener('click',save); pb.querySelectorAll('#gln,#glv,#glk').forEach(e=>e.addEventListener('keydown',ev=>{ if(ev.key==='Enter') save(); }));
  if(!g) return;
  if(q('#glaok')){ const put=async()=>{ const v=fnum(q('#gla').value), d=q('#glad').value; if(!v) return toast('Escreve um valor'); if(!GL.isDate(d)||d>today()) return toast('Escolhe um dia até hoje'); GL.addTo(g,d,v); await end('Valor registado'); };
    q('#glaok').addEventListener('click',put); q('#gla').addEventListener('keydown',e=>{ if(e.key==='Enter') put(); }); }
  pb.querySelectorAll('.glx').forEach(b=>b.addEventListener('click',async()=>{ g.add.splice(+b.dataset.i,1); await saveSettings(); render(); openGoal(derive(),g.id); }));
  q('#gldone').addEventListener('click',()=>{ if(g.done) delete g.done; else g.done={d:today(),v:x.saved}; return end(g.done?'Objetivo concluído':''); });
  q('#gldel').addEventListener('click',async e=>{ const b=e.currentTarget; if(!b.dataset.sure){ b.dataset.sure='1'; b.textContent='Confirmar?'; return; } GL.remove(st,g.id); await end('Objetivo apagado'); });
}
function bindGoals(on){ on('.gogoal','click',()=>go('obj')); on('#glnew','click',()=>openGoal(derive())); }
// ---------- Resumo › Previsão (contas em prev.js, as mesmas do servidor) ----------
const prevAccs=D=>D.wallet.filter(w=>w.kind==='cash'&&!w.a.hidden&&(w.n||+w.a.open)).map(w=>({id:w.a.id,name:w.a.name,bal:w.val}));
const prevOf=(D,n)=>PV.all(S.settings,prevAccs(D),D.bank,tagParts,today(),n);
const pvName=e=>e.pay?'Ordenado':e.name||'Sem descrição';
// aviso do Resumo: as contas que ficam curtas este mês ou nos próximos 14 dias
function prevWarn(D){
  const lim=[PV.endOf(today(),0),dstr(new Date(Date.now()+14*864e5))].sort()[1], L=prevOf(D,1).warn.filter(a=>a.short.d<=lim); if(!L.length) return null;
  return L.length===1?cap1(prevMsg(L[0])):`${L.length} contas podem ficar curtas: ${L.map(a=>a.name).join(', ')}`;
}
const prevMsg=a=>a.short.already?(a.floor?`${a.name} já está abaixo dos ${eur(a.floor,0)} que escolheste.`:`${a.name} já está com saldo negativo.`):
  (a.floor?`${a.name} deve descer abaixo dos ${eur(a.floor,0)} a ${dayMon(a.short.d)}.`:`${a.name} deve ficar sem dinheiro a ${dayMon(a.short.d)}.`)+' '+(a.short.at===a.short.d?`Faltam ${eur(a.short.need,0)} nesse dia.`:`Faltam ${eur(a.short.need,0)} até ${dayMon(a.short.at)}.`);
// linha do saldo dia a dia: cheia até hoje, tracejada no que é previsto
function prevChart(line,from,floor){
  const W=680,H=210,L=54,B=24,T=10,ih=H-B-T, vals=line.map(p=>p.v).concat(floor||0), mx=Math.max(1,...vals), mn=Math.min(0,...vals), raw=(mx-mn)/4, p10=Math.pow(10,Math.floor(Math.log10(raw))), tk=[1,2,2.5,5,10].map(f=>f*p10).find(v=>v>=raw), lo=Math.floor(mn/tk)*tk, hi=Math.ceil(mx/tk)*tk;
  const X=i=>L+(W-L-8)*i/Math.max(1,line.length-1), Y=v=>T+ih-ih*(v-lo)/(hi-lo), h=Math.max(0,line.findIndex(p=>p.d===from)), pts=(a,b)=>line.slice(a,b).map((p,i)=>X(a+i).toFixed(1)+','+Y(p.v).toFixed(1)).join(' '), w=(W-L-8)/Math.max(1,line.length-1), st=Math.ceil(line.length/8);
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Saldo previsto dia a dia">`;
  for(let v=lo;v<=hi+tk/2;v+=tk) s+=`<line class="gl" x1="${L}" x2="${W}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text x="${L-6}" y="${(Y(v)+3).toFixed(1)}" text-anchor="end">${numFmt(v,0)}</text>`;
  if(lo<0||floor) s+=`<line x1="${L}" x2="${W}" y1="${Y(floor||0).toFixed(1)}" y2="${Y(floor||0).toFixed(1)}" stroke="var(--bad)" stroke-width="1.2"/>`;
  s+=`<line x1="${X(h).toFixed(1)}" x2="${X(h).toFixed(1)}" y1="${T}" y2="${T+ih}" stroke="var(--t2)" stroke-width="1"/>`;
  if(h) s+=`<polyline fill="none" stroke="var(--s1)" stroke-width="2.2" stroke-linejoin="round" points="${pts(0,h+1)}"/>`;
  s+=`<polyline fill="none" stroke="var(--s1)" stroke-width="2.2" stroke-linejoin="round" stroke-dasharray="5 4" points="${pts(h,line.length)}"/><circle cx="${X(line.length-1).toFixed(1)}" cy="${Y(line.at(-1).v).toFixed(1)}" r="3.5" fill="var(--s1)"/>`;
  line.forEach((p,i)=>{ if(i%st===0) s+=`<text x="${X(i).toFixed(1)}" y="${H-6}" text-anchor="${i?'middle':'start'}">${dayMon(p.d)}</text>`; s+=`<rect x="${(X(i)-w/2).toFixed(1)}" y="${T}" width="${w.toFixed(1)}" height="${ih}" fill="transparent" data-tip="${esc(dayMon(p.d)+'\n'+(i>h?'Previsto: ':'Saldo: ')+eur(p.v))}"/>`; });
  return s+'</svg>';
}
const pvSrc=e=>e.type==='sub'?'subscrição':e.type==='mov'?'já registado':'todos os meses';
// clicar abre os pagamentos em que a previsão se baseia
const pvRow=(e,acc)=>`<div class="lr" ${e.type==='mov'?opn('mov',e.id):opn('prevfix',(S.prevN||0)+'|'+acc+'|'+e.id)}><span class="d" style="width:auto;min-width:58px">${dayMon(e.date)}</span><span class="t">${esc(pvName(e).slice(0,44))}<small>${esc((accById(acc)||{}).name||'')} · ${pvSrc(e)}${e.late?` · esperado a ${dayMon(e.was)}`:''}</small></span><b class="${e.amount>0?'pos':''}">${e.amount>0?'+':''}${eur(e.amount)}</b></div>`;
function vPrev(D){
  const n=S.prevN||0, R=prevOf(D,n); if(!R.accs.length) return pageHead('Previsão')+emptyBox('Ainda sem contas de dinheiro','A previsão usa as contas à ordem, as poupanças e a carteira. Importa um extrato para começar.','');
  const end=dayMon(R.to), ev=R.accs.flatMap(a=>a.ev.map(e=>({e,a}))).sort((x,y)=>x.e.date.localeCompare(y.e.date)||y.e.amount-x.e.amount), skip=R.accs.flatMap(a=>[...new Map(a.skipped.map(e=>[e.id,{e,a}])).values()]), use=R.accs.filter(a=>a.use>=.5), old=R.accs.filter(a=>a.stale);
  const kp=(l,v,s,c)=>`<div class="kpi"><div class="l">${l}</div><div class="v ${c||''}">${v}</div><div class="s">${s}</div></div>`;
  return pageHead('Previsão',{sub:'Quanto deves ter em cada conta no fim do mês, com o que se repete e os teus gastos habituais. É uma estimativa: compras e transferências fora do habitual não entram.',act:seg('Até quando',[['0','Este mês'],['1','Próximo mês']],String(n),'pvn')})+
  R.warn.map(a=>`<div class="warn alrt"><span>${ico('alert')}<span class="pvm">${esc(cap1(prevMsg(a)))}</span></span><button type="button" class="b pp" ${opn('prev',n+'|'+a.id,1)}>Ver ${ico('right')}</button></div>`).join('')+
  `<div class="grid">${kp('Agora',eur(R.now,0),R.accs.length===1?'numa conta':`em ${R.accs.length} contas`)}${kp('Ainda deve entrar',eur(R.in,0),`até ${end}`)}${kp('Ainda deve sair',eur(R.use-R.out,0),R.use>=.5?`${eur(R.use,0)} são gastos habituais`:`até ${end}`)}${kp('No fim',eur(R.end,0),`a ${end}`,R.end<0?'neg':'')}</div>
  <div class="card"><div class="ch"><h2>Saldo dia a dia</h2><div class="mut" style="font-size:12px">A tracejado, o que é previsto</div></div>${prevChart(R.line,R.today)}</div>
  <div class="card"><h2>Por conta</h2>${R.accs.map(a=>`<div class="lr" ${opn('prev',n+'|'+a.id)}><span class="t">${accHtml(accById(a.id))}<small>${a.dead?`sem movimentos desde ${dayMon(a.lastD)}: importa um extrato para a prever`:a.stale?`conta com extratos até ${dayMon(a.known)}`:a.min&&a.min.v<Math.min(a.now,a.end)-.5?`<span class="${a.short&&!a.off?'neg':''}">o mais baixo: ${eur(a.min.v,0)} a ${dayMon(a.min.d)}</span>`:a.use>=.5?`gastos habituais: ${eur(a.rate,0)}/mês`:a.ev.length?'sem gastos habituais':'sem nada previsto'}</small></span><b class="pva"><span class="mut">${eur(a.now,0)} ${ico('right')}</span> <span class="${a.end<a.floor?'neg':''}">${eur(a.end,0)}</span></b></div>`).join('')}</div>
  <div class="card"><h2>O que falta entrar e sair</h2>${ev.map(x=>pvRow(x.e,x.a.id)).join('')}${use.map(a=>`<div class="lr" ${opn('prev',n+'|'+a.id)}><span class="d" style="width:auto;min-width:58px">até ${end}</span><span class="t">Gastos habituais<small>${esc(a.name)} · ${eur(a.rate,0)} por mês, repartidos pelos dias que faltam</small></span><b>${eur(-a.use)}</b></div>`).join('')}${ev.length||use.length?'':'<div class="mut">Nada previsto até ao fim do mês.</div>'}
  ${skip.length?`<details style="margin-top:12px"><summary class="mut">Não contam (${skip.length})</summary>${skip.map(x=>pvRow(x.e,x.a.id)).join('')}</details>`:''}</div>
  <details class="card help"><summary>Como se calcula</summary><div class="mut">Parte do saldo de hoje de cada conta e junta três coisas:<br><b>O que se repete:</b> ${subsOn()?'as subscrições e ':''}tudo o que apareceu em pelo menos três meses seguidos, por volta do mesmo dia e com um valor parecido. No ordenado bastam dois.<br><b>Gastos habituais:</b> o resto das despesas de cada conta. Usa o mês do meio dos últimos seis, para uma compra grande não estragar a conta.<br><b>O que já escreveste:</b> movimentos à mão com data futura.<br>${old.length?`<b>Extratos por atualizar:</b> ${old.map(a=>esc(a.name)).join(', ')}. Aí a previsão começa no último movimento que a app conhece.<br>`:''}Os cartões de crédito e as contas de investimento ficam de fora. Conta o pagamento do cartão, quando se repete.</div></details>`;
}
function openPrev(k){
  const [n,id]=[+k.slice(0,1),k.slice(2)], D=derive(), a=prevOf(D,n).accs.find(x=>x.id===id); if(!a) return; const st=S.settings;
  const pb=openPanel(a.name,`<div class="mdet"><div class="mamt">${eur(a.end,0)}<small class="mut" style="font-size:14px;font-weight:400"> a ${dayMon(a.line.at(-1).d)}</small></div><div class="mdesc mut pvm">Agora: ${eur(a.now)}${a.min&&!a.dead?` · mais baixo: ${eur(a.min.v,0)} a ${dayMon(a.min.d)}`:''}</div>
   ${a.short?`<div class="warn"><span class="pvm">${ico('alert')} ${esc(cap1(prevMsg(a)))}</span></div>`:''}${a.dead?`<div class="mut">O último movimento é de ${dayMon(a.lastD)}. Importa um extrato mais recente para prever esta conta.</div>`:prevChart(a.line,today(),a.floor)}
   <label class="fl">Avisar quando descer abaixo de (${esc(BASE())})<input id="pvmin" inputmode="decimal" value="${a.floor?numFmt(a.floor,2):''}" placeholder="0,00"></label>
   <label class="linv" style="margin:12px 0;display:flex"><input type="checkbox" id="pvon" ${a.off?'':'checked'}>Avisar quando esta conta ficar curta</label>
   <div class="row"><button class="b pri" id="pvs">Guardar</button><button class="b" id="pva">Abrir a conta</button></div>
   <h3 style="margin:20px 0 6px;font-size:14px">O que falta entrar e sair</h3>${a.ev.map(e=>pvRow(e,a.id)).join('')}${a.use>=.5?`<div class="lr"><span class="d" style="width:auto;min-width:58px">por dia</span><span class="t">Gastos habituais<small>${a.months===1?'com base no último mês completo':`com base nos últimos ${a.months} meses completos`}</small></span><b>${eur(-a.use)}</b></div>`:''}${a.ev.length||a.use>=.5?'':'<div class="mut">Nada previsto até ao fim do mês.</div>'}</div>`), q=s=>pb.querySelector(s);
  const save=async()=>{ const s=q('#pvmin').value.trim(), v=s?fnum(s):0; if(v==null||v<0) return toast('Escreve um valor igual ou maior do que zero'); PV.setMin(st,id,v); PV.setOff(st,id,!q('#pvon').checked); closePanel(); await saveSettings(); render(); };
  q('#pvs').addEventListener('click',save); q('#pvmin').addEventListener('keydown',e=>{ if(e.key==='Enter') save(); }); q('#pva').addEventListener('click',()=>go('inv','a:'+id));
}
function openPrevFix(k){
  const n=+k.slice(0,1), rest=k.slice(2), i=rest.indexOf('|'), acc=rest.slice(0,i), id=rest.slice(i+1), D=derive(), a=prevOf(D,n).accs.find(x=>x.id===acc), e=a&&[...a.ev,...a.skipped].find(x=>x.id===id); if(!e) return;
  const off=a.skipped.includes(e), by=new Map(D.bank.map(t=>[t.id,t])), P=e.ids.map(x=>by.get(x)).filter(Boolean).sort((x,y)=>y.date.localeCompare(x.date));
  const pb=openPanel(pvName(e),`<div class="mdet"><div class="mamt">${e.amount>0?'+':''}${eur(e.amount)}</div><div class="mdesc mut">${off?'Não conta para a previsão':`Previsto para ${dayMon(e.date)}${e.late?`, porque ainda não apareceu a ${dayMon(e.was)}`:''}`} · ${esc(a.name)}</div>
   <div class="row" style="margin-top:14px"><button class="b" id="pvk">${off?'Voltar a contar':'Não contar na previsão'}</button>${e.sub?'<button class="b" id="pvsub">Abrir a subscrição</button>':''}</div>
   <h3 style="margin:20px 0 6px;font-size:14px">Pagamentos em que se baseia (${P.length})</h3>${P.slice(0,24).map(t=>movLr(t,fdate(t.date),40)).join('')}${P.length>24?`<div class="mut">e mais ${P.length-24}</div>`:''}</div>`);
  pb.querySelector('#pvk').addEventListener('click',async()=>{ PV.setSkip(S.settings,id,!off); closePanel(); await saveSettings(); render(); });
  if(e.sub) pb.querySelector('#pvsub').addEventListener('click',()=>openSub(D,e.sub));
}
function bindPrev(D,on){ on('.goprev','click',()=>go('prev')); on('.pvn','click',e=>{ S.prevN=+e.currentTarget.dataset.v; render(); }); }
// cartão da Visão geral
function prevCard(D){
  const R=prevOf(D,0); if(!R.accs.some(a=>!a.dead&&(a.ev.length||a.use>=.5))) return '';
  return `<div class="card pvc" ${opn('go','prev')}><span><b>No fim do mês deves ter ${eur(R.end,0)}</b><small class="mut">nas contas de dinheiro. Agora tens ${eur(R.now,0)}, devem entrar ${eur(R.in,0)} e sair ${eur(R.use-R.out,0)}.</small></span>${ico('right')}</div>`;
}
// ---------- editor de regras ----------
const RK={expense:'Despesa',income:'Rendimento',transfer:'Transf. própria',pass:'Terceiros (neutro)',sign:'Auto (pelo sinal)'};
function openRule(i,pos){ const r=i>=0?JSON.parse(JSON.stringify(S.settings.rules[i])):{name:'',on:true,match:'all',conds:[{f:'text',op:'contains',v:['']}],category:'',sub:'',kind:'expense'}; S.redit={i,pos:pos||'end',r}; renderRule(); }
function rulePreview(re){ const c=compile({...re,on:true}); if(!c) return {n:0,ex:[],shad:0};
  const rows=derive().bank.filter(t=>c.test(t)), i=S.redit.i, before=re.category?RULES.filter(x=>x.category&&(i<0?S.redit.pos==='end':x.idx<i)):[];
  return {n:rows.length, shad:rows.filter(t=>before.some(x=>x.test(t))).length, ex:rows.slice(0,6)}; }
function pvHtml(r){ if(!ruleValid(r)) return 'Completa as condições para ver quantos movimentos apanha.'; const pv=rulePreview(r);
  return `<b>${pv.n}</b> movimentos cumprem as condições.${pv.shad?` <b>${pv.shad}</b> deles já são apanhados por uma regra acima desta, que vence.`:''}${pv.ex.length?'<div style="margin-top:4px;font-size:12px">'+pv.ex.map(t=>esc(fdate(t.date)+' · '+t.desc.slice(0,38)+' · '+eur(t.amount))).join('<br>')+(pv.n>pv.ex.length?'<br>…':'')+'</div>':''}`; }
function renderRule(){
  document.querySelectorAll('.modal').forEach(m=>m.remove()); const ed=S.redit; if(!ed) return; const r=ed.r, accs=Object.keys(derive().accs);
  const val=(c,j,ty)=>{ const v=(c.v||[])[j]??''; if(ty==='a') return `<select class="cv" data-j="${j}"><option value="">— conta —</option>${accs.map(a=>`<option ${a===v?'selected':''}>${esc(a)}</option>`).join('')}</select>`;
    if(ty==='dt') return `<input type="date" class="cv" data-j="${j}" value="${esc(v)}">`; if(ty==='n') return `<input class="cv" data-j="${j}" inputmode="decimal" value="${esc(v)}" placeholder="€ / n.º" style="width:90px">`;
    return `<input class="cv" data-j="${j}" value="${esc(c.op==='regex'?v:(c.v||[]).join('; '))}" placeholder="${c.op==='regex'?'ex.: UBER|BOLT':'ex.: UBER; BOLT'}" style="flex:1;min-width:150px">`; };
  const okR=()=>ruleValid(r)&&(r.category||(r.tags||[]).length), hint='Falta completar condições, ou escolher a categoria ou uma etiqueta.', tgs=TG.groups(S.settings).filter(g=>g.tags.length);
  const ok=okR(), m=document.createElement('div'); m.className='modal';
  m.innerHTML=`<div class="card"><h2>${ed.i>=0?'Editar regra #'+(ed.i+1):'Nova regra'}</h2>
   <div class="row"><input id="rn" placeholder="Nome (opcional), ex.: Supermercados" value="${esc(r.name||'')}" style="flex:1"></div>
   <div class="row"><span>Se</span><select id="rmatch"><option value="all" ${r.match!=='any'?'selected':''}>todas</option><option value="any" ${r.match==='any'?'selected':''}>qualquer uma</option></select><span>das condições se cumprirem:</span></div>
   ${r.conds.map((c,k)=>{ const ty=(FIELDS[c.f]||FIELDS.text)[1]; return `<div class="row cond" data-k="${k}" style="padding:8px;border:1px solid var(--line);border-radius:8px"><select class="cf">${Object.entries(FIELDS).map(([f,[l]])=>`<option value="${f}" ${c.f===f?'selected':''}>${l}</option>`).join('')}</select>
     <select class="cop">${OPS[ty].map(([o,l])=>`<option value="${o}" ${c.op===o?'selected':''}>${l}</option>`).join('')}</select>${ty==='d'?'':val(c,0,ty)}${c.op==='between'?'<span>e</span>'+val(c,1,ty):''}
     ${r.conds.length>1?'<button class="b cdl" title="Tirar condição" aria-label="Tirar condição">'+ico('x')+'</button>':''}<span class="neg cinc" style="font-size:12px">${condTest(c)?'':'incompleta'}</span></div>`; }).join('')}
   <div class="row"><button class="b" id="cadd">+ Condição</button><span class="mut" style="font-size:12px">No texto, separa vários valores com ; (basta um).</span></div>
   <h2 style="margin:12px 0 6px">Então</h2>
   <div class="row"><span>categoria</span>${catSelect(r.category?r.category+SEP+(r.sub||''):'','recat',true).replace('— escolher —','— não mudar —')}${r.category?`<span>tipo</span><select id="rekind">${Object.entries(RK).map(([k,l])=>`<option value="${k}" ${r.kind===k?'selected':''}>${l}</option>`).join('')}</select>`:''}</div>
   ${tgs.length?`<div class="row rtags"><span>etiquetas</span>${tgs.map(g=>{ const has=g.tags.filter(x=>(r.tags||[]).includes(x.id)); return g.multi?`${has.map(x=>`<span class="tagp c-${esc(x.color)}">${esc(x.name)}<button type="button" class="rtx" data-t="${esc(x.id)}" aria-label="Tirar ${esc(x.name)}">${ico('x')}</button></span>`).join('')}${has.length<g.tags.length?`<select class="rtm" aria-label="${esc(g.name)}"><option value="">${esc(g.name)}: juntar…</option>${g.tags.filter(x=>!has.includes(x)).map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select>`:''}`:`<select class="rts" data-g="${esc(g.id)}" aria-label="${esc(g.name)}"><option value="">${esc(g.name)}: não mudar</option>${g.tags.map(x=>`<option value="${esc(x.id)}" ${has.includes(x)?'selected':''}>${esc(x.name)}</option>`).join('')}</select>`; }).join('')}</div>`:''}
   ${ed.i<0?`<div class="row"><span>Pôr a regra</span><select id="repos"><option value="top" ${ed.pos==='top'?'selected':''}>no início da lista</option><option value="end" ${ed.pos!=='top'?'selected':''}>no fim da lista</option></select></div>`:''}
   <div class="warn" id="rpv" style="margin:8px 0">${pvHtml(r)}</div>
   <div class="row"><button class="b pri" id="rsave" ${ok?'':'disabled'}>Guardar</button><button class="b" id="rcancel">Cancelar</button><span class="mut" id="rhint" style="font-size:12px">${ok?'':hint}</span></div></div>`;
  document.body.appendChild(m);
  const q=(sel,ev,fn)=>m.querySelectorAll(sel).forEach(e=>e.addEventListener(ev,fn)), ck=e=>r.conds[+e.target.closest('.cond').dataset.k];
  q('#rn','input',e=>{ r.name=e.target.value; }); q('#rmatch','change',e=>{ r.match=e.target.value; renderRule(); });
  q('.cf','change',e=>{ const c=ck(e), oldTy=FIELDS[c.f][1]; c.f=e.target.value; const ty=FIELDS[c.f][1]; if(ty!==oldTy){ c.op=OPS[ty][0][0]; c.v=[]; } renderRule(); });
  q('.cop','change',e=>{ const c=ck(e); c.op=e.target.value; renderRule(); });
  let tmr=null; const live=()=>{ clearTimeout(tmr); tmr=setTimeout(()=>{ if(!m.isConnected||!S.redit) return; const okk=okR(); m.querySelector('#rpv').innerHTML=pvHtml(r); m.querySelector('#rsave').disabled=!okk; m.querySelector('#rhint').textContent=okk?'':hint; m.querySelectorAll('.cond').forEach(el=>{ el.querySelector('.cinc').textContent=condTest(r.conds[+el.dataset.k])?'':'incompleta'; }); },250); };
  const setV=e=>{ const c=ck(e), j=+e.target.dataset.j, ty=FIELDS[c.f][1], v=e.target.value; if(ty==='t'&&c.op!=='regex') c.v=v.split(';').map(x=>x.trim()).filter(Boolean); else { c.v=c.v||[]; c.v[j]=v.trim(); } live(); };
  q('.cv','input',setV); q('.cv','change',setV);
  q('.cdl','click',e=>{ r.conds.splice(+e.target.closest('.cond').dataset.k,1); renderRule(); });
  q('#cadd','click',()=>{ r.conds.push({f:'text',op:'contains',v:[]}); renderRule(); });
  q('.recat','change',e=>{ if(e.target.value){ [r.category,r.sub]=splitKey(e.target.value); } else { r.category=''; r.sub=''; } renderRule(); });
  const setT=(drop,add)=>{ r.tags=[...(r.tags||[]).filter(x=>!drop.includes(x)),...(add?[add]:[])]; if(!r.tags.length) delete r.tags; renderRule(); };
  q('.rts','change',e=>setT(TG.group(S.settings,e.target.dataset.g).tags.map(x=>x.id),e.target.value)); q('.rtm','change',e=>setT([],e.target.value)); q('.rtx','click',e=>setT([e.currentTarget.dataset.t]));
  q('#rekind','change',e=>{ r.kind=e.target.value; renderRule(); }); q('#repos','change',e=>{ ed.pos=e.target.value; renderRule(); });
  q('#rcancel','click',()=>{ S.redit=null; renderRule(); });
  q('#rsave','click',async()=>{ clearTimeout(tmr); if(!okR()) return; r.name=(r.name||'').trim(); S.redit=null; renderRule();
    await changeRules(()=>{ const L=S.settings.rules; if(ed.i>=0) L[ed.i]=r; else if(ed.pos==='top') L.unshift(r); else L.push(r); },'Regra guardada. Nenhum movimento antigo muda.'); });
}
// ---------- aplicar regras agora ----------
function applyRules(mode,i){
  rebuildRules(); const st=S.settings, use=RULES.filter(x=>mode==='all'||(mode==='one'?x.idx===i:x.idx>=i)); let n=0;
  for(const t of derive().bank){ if(st.offsets[t.id]) continue; const before=classify(t), r=t.hint?null:use.find(x=>x.category&&x.test(t));
    // etiquetas: com todas as regras, ficam as que elas dizem; com algumas, juntam-se às que lá estavam. As postas à mão não mudam
    const nt=TG.fromRules(st,use,t); if(mode!=='all') for(const [g,L] of Object.entries(TG.stored(st,t.id))) if(!nt[g]) nt[g]=L; else if((TG.group(st,g)||{}).multi) nt[g]=[...new Set([...L,...nt[g]])];
    const tch=TG.changes(st,t,nt); if(!TG.same(TG.stored(st,t.id),nt)) TG.setRule(st,t.id,nt);
    if(!r){ if(tch) n++; continue; }
    st.overrides[t.id]={...ruleRes(r,t),auto:true};
    const after=classify(t); if(after.category!==before.category||after.sub!==before.sub||after.kind!==before.kind||tch) n++; }
  return n;
}
function ruleCounts(){ const c={}, tg=RULES.filter(x=>!x.category); for(const t of derive().bank){ const r=t.hint?null:RULES.find(x=>x.category&&x.test(t)); if(r) c[r.idx]=(c[r.idx]||0)+1; for(const x of tg) if(x.test(t)) c[x.idx]=(c[x.idx]||0)+1; } return c; }
// ---------- divisão de transações ----------
function openSplit(D,id){
  const t=D.bank.find(x=>x.id===id); if(!t) return;
  const ex=S.settings.splits[id], tot=Math.abs(t.amount);
  const parts=ex?ex.map(x=>({k:x.category+SEP+(x.sub||''),a:String(x.amount),tags:{...x.tags}})):[{k:t.category+SEP+t.sub,a:tot.toFixed(2)},{k:'',a:''}];
  S.split={id,t,tot,desc:t.desc,date:t.date,neg:t.amount<0,parts,had:!!ex}; renderSplit();
}
function splitState(){ const sp=S.split, c=x=>Math.round((parseFloat(String(x).replace(',','.'))||0)*100);
  const sumc=sp.parts.reduce((s,p)=>s+c(p.a),0), tc=Math.round(sp.tot*100), rem=tc-sumc;
  const ok=sp.parts.length>=2&&rem===0&&sp.parts.every(p=>p.k&&c(p.a)>0); return {rem:rem/100,ok,c}; }
// a etiqueta de cada parte (Prioridade…), por baixo da categoria e do valor
function splitTags(p,i){ const [c,s]=p.k?splitKey(p.k):['',''], G=!p.k||neutralKind(c,s)?[]:partGroups(S.split.t.kind);
  return G.length?`<div class="sptg">${G.map(g=>`<label><span>${esc(g.name)}</span>${partSel(S.split.t,g,{category:c,sub:s,tags:p.tags},'stg',g.name+' '+(i+1))}</label>`).join('')}</div>`:''; }
function renderSplit(){
  document.querySelectorAll('.modal').forEach(m=>m.remove()); const sp=S.split; if(!sp) return;
  const st=splitState(), m=document.createElement('div'); m.className='modal';
  m.innerHTML=`<div class="card"><h2>Dividir transação</h2><div class="mut" style="margin-bottom:8px">${esc(sp.date)} · ${esc((sp.desc||'').slice(0,50))} · <b>${eur(sp.tot)}</b> ${sp.neg?'(despesa)':'(rendimento)'}</div>
   ${sp.parts.map((p,i)=>`<div class="row" data-i="${i}">${catSelect(p.k,'sk',true)}<input class="sa" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(p.a)}" style="width:90px" placeholder="€"><button class="b srest" title="Usar o valor que falta">=</button>${sp.parts.length>2?`<button class="b sdelp" title="Apagar parte" aria-label="Apagar parte">${ico('trash')}</button>`:''}${splitTags(p,i)}</div>`).join('')}
   <div class="mut" style="font-size:12px;margin-bottom:6px">Uma parte em <b>${esc(label(AB_CAT[0],AB_CAT[1]))}</b> é fluxo de terceiros (por exemplo, a parte de um amigo que ele te devolve): não conta ${sp.neg?'como despesa':'como rendimento'}. Em <b>${esc(label(TRF,TRF_INT))}</b> é transferência própria.</div>
   <div class="row"><button class="b" id="sadd">+ Parte</button><span id="srem" class="${st.rem===0?'pos':'neg'}">${st.rem===0?'Soma certa '+ico('ok'):'Falta distribuir '+eur(st.rem)}</span></div>
   <div class="row" style="margin-top:12px"><button class="b pri" id="ssave" ${st.ok?'':'disabled'}>Guardar</button><button class="b" id="scancel">Cancelar</button>${sp.had?'<button class="b" id="sdrop">Remover divisão</button>':''}</div></div>`;
  document.body.appendChild(m);
  const q=(s,fn)=>m.querySelectorAll(s).forEach(fn), idx=e=>+e.target.closest('.row').dataset.i;
  const upd=()=>{ const s=splitState(); const r=m.querySelector('#srem'); r.innerHTML=s.rem===0?'Soma certa '+ico('ok'):'Falta distribuir '+eur(s.rem); r.className=s.rem===0?'pos':'neg'; m.querySelector('#ssave').disabled=!s.ok; };
  q('.sk',e=>e.addEventListener('change',ev=>{ const i=idx(ev); sp.parts[i].k=ev.target.value; renderSplit(); document.querySelectorAll('.modal .sk')[i].focus(); }));
  q('.stg',e=>e.addEventListener('change',ev=>{ const p=sp.parts[idx(ev)], v=partIds(ev.target.value); p.tags={...p.tags}; if(v) p.tags[ev.target.dataset.g]=v; else delete p.tags[ev.target.dataset.g]; }));
  q('.sa',e=>e.addEventListener('input',ev=>{ sp.parts[idx(ev)].a=ev.target.value; upd(); }));
  q('.srest',e=>e.addEventListener('click',ev=>{ const i=idx(ev), o=sp.parts[i]; const s=splitState(); const cur=s.c(o.a); const v=Math.max(0,(cur+Math.round(s.rem*100)))/100; o.a=v?v.toFixed(2):''; renderSplit(); }));
  q('.sdelp',e=>e.addEventListener('click',ev=>{ sp.parts.splice(idx(ev),1); renderSplit(); }));
  m.querySelector('#sadd').onclick=()=>{ sp.parts.push({k:'',a:''}); renderSplit(); };
  m.querySelector('#scancel').onclick=()=>{ S.split=null; renderSplit(); };
  const dr=m.querySelector('#sdrop'); if(dr) dr.onclick=async()=>{ const bank=derive().bank; for(const [bid,o] of Object.entries(S.settings.offsets)) if(o&&o.a===sp.id) abRevert(bid,bank); delete S.settings.splits[sp.id]; S.split=null; renderSplit(); await saveSettings(); render(); };
  m.querySelector('#ssave').onclick=async()=>{ const s=splitState(); if(!s.ok) return;
    S.settings.splits[sp.id]=sp.parts.map(p=>{ const [c,sub]=splitKey(p.k); const tg=!neutralKind(c,sub)&&Object.keys(p.tags||{}).length; return {category:c,sub,amount:s.c(p.a)/100,...(tg?{tags:p.tags}:{})}; }); S.split=null; renderSplit(); await saveSettings(); render(); };
}
// ---------- abater um reembolso a uma despesa ----------
const abShort=t=>`${fdate(t.date)} · ${esc((t.desc||'').slice(0,40))}`;
function abCells(D,t){ const a=D.bank.find(x=>x.id===t.offA);
  return `<td colspan="2"><span class="pill">Abate</span> <span class="mut" style="font-size:13px">de ${a?abShort(a)+' ('+eur(a.amount)+')':'despesa'}</span> <button class="b abundo" title="Desfazer o abate: este movimento volta ao que era e a despesa fica outra vez inteira">Desfazer</button></td>`; }
function abNote(D,t){ const bs=(t.offBy||[]).map(id=>D.bank.find(x=>x.id===id)).filter(Boolean);
  return `<div class="mut" style="font-size:12px;margin-top:2px" title="${esc(bs.map(b=>fdate(b.date)+' '+(b.desc||'')+' '+eur(b.amount)).join('\n'))}">Abatida: ${eur(ownCents(t)/100)} despesa + ${eur(t.offAmt)} de terceiros</div>`; }
function openAbate(D,id){ const b=D.bank.find(x=>x.id===id); if(!b||b.amount<=0) return; const x=abSugs(D).find(x=>x.b.id===id); S.abate={id,q:'',sug:x&&x.a.id}; renderAbate(); }
function abCands(D){ const sp=S.abate, b=D.bank.find(x=>x.id===sp.id); if(!b) return [];
  const need=Math.round(b.amount*100), q=sp.q.trim().toLowerCase(), dt=x=>Math.abs(Date.parse(x.date)-Date.parse(b.date));
  return D.bank.filter(a=>a.kind==='expense'&&a.amount<0&&offCap(a)>=need&&(!q||[a.desc,a.counterparty,a.memo,a.account,a.category,a.sub,a.amount.toFixed(2).replace('.',',')].filter(Boolean).join(' ').toLowerCase().includes(q)))
    .sort((x,y)=>(y.id===sp.sug)-(x.id===sp.sug)||dt(x)-dt(y)).slice(0,40); }
function renderAbate(){
  document.querySelectorAll('.modal').forEach(m=>m.remove()); const sp=S.abate; if(!sp) return;
  const D=derive(), b=D.bank.find(x=>x.id===sp.id); if(!b){ S.abate=null; return; }
  const L=abCands(D), m=document.createElement('div'); m.className='modal';
  const net=a=>-ownCents(a)/100+b.amount;
  m.innerHTML=`<div class="card" style="max-width:720px"><h2>Abater a uma despesa</h2>
   <div class="mut" style="margin-bottom:8px">${abShort(b)} · <b class="pos">${eur(b.amount)}</b><br>Escolhe a despesa que este dinheiro reembolsa. Esta entrada passa para <b>${esc(label(AB_CAT[0],AB_CAT[1]))}</b> e a despesa fica dividida: o que pagaste por ti continua na categoria dela e ${eur(b.amount)} vão para a parte ${esc(label(AB_CAT[0],AB_CAT[1]))} (fluxo de terceiros, fora das despesas). Vês e mudas a divisão com ${ico('scissors')} e podes desfazer depois.</div>
   <input type="search" id="abq" placeholder="Pesquisar despesa (descrição, conta, valor)…" value="${esc(sp.q)}" style="width:100%;margin-bottom:8px">
   <div class="tw"><table><tbody>${L.map(a=>{
     return `<tr data-id="${esc(a.id)}"><td>${fdate(a.date)}</td><td title="${esc(a.account)}">${esc((a.desc||'').slice(0,38))}<div class="mut" style="font-size:12px">${esc(label(a.category,a.sub))}${a.offAmt?' · já abatida em '+eur(a.offAmt):''}${a.id===sp.sug?' <span class="pill">Sugerida</span>':''}</div></td><td class="n neg">${eur(a.amount)}</td><td class="n mut" title="Despesa que fica depois do abate">→ ${eur(net(a))}</td><td><button class="b pri abpick">Escolher</button></td></tr>`; }).join('')||`<tr><td class="mut">Nenhuma despesa de ${eur(b.amount)} ou mais${sp.q?' com esta pesquisa':''}.</td></tr>`}</tbody></table></div>
   <div class="mut" style="font-size:12px;margin:6px 0">As despesas mais próximas da data da entrada aparecem primeiro.</div>
   <div class="row" style="margin-top:8px"><button class="b" id="abcancel">Cancelar</button></div></div>`;
  document.body.appendChild(m);
  const qi=m.querySelector('#abq'); qi.focus(); qi.setSelectionRange(qi.value.length,qi.value.length);
  qi.addEventListener('input',e=>{ sp.q=e.target.value; renderAbate(); });
  m.querySelector('#abcancel').onclick=()=>{ S.abate=null; renderAbate(); };
  m.querySelectorAll('.abpick').forEach(el=>el.addEventListener('click',async ev=>{ const aid=ev.target.closest('tr').dataset.id, a=D.bank.find(x=>x.id===aid);
    S.abate=null; renderAbate(); if(a) await abDo(b,a); }));
}
async function abDo(b,a){ abApply(b,a); await saveSettings(); render(); toast('Abatido: '+eur(b.amount)+' descontados de '+((a.desc||'').slice(0,30)||'despesa')); }
// ---------- abates sugeridos (contas em abates.js) ----------
// só as entradas do último ano: as mais antigas já ninguém se lembra a que despesa pertencem
function abSugs(D){
  if(D.abS) return D.abS; const y=pD(today()); y.setFullYear(y.getFullYear()-1);
  const third=t=>t.nparts?Math.round(-sum(partsOf(t).filter(p=>neutralKind(p.category,p.sub)==='pass'),p=>p.amount)*100):0;
  return D.abS=AB.suggest(D.bank,{own:ownCents,third,note:t=>Notas.of(S.settings,t.id).text,skip:S.settings.abNo,from:isoD(y)});
}
const abWhy=x=>x.why==='store'?'devolução da mesma loja':x.why==='same'?'o mesmo valor':x.why==='note'?'a tua nota fala desta loja':x.n===2?'metade do valor':`uma de ${x.n} partes iguais`;
// uma sugestão: a entrada, a despesa, porque se juntam e os três botões. inMov: dentro do detalhe da própria entrada
const abRow=(x,inMov)=>`<div class="sbs abs" data-b="${esc(x.b.id)}" data-a="${esc(x.a.id)}"><span class="sbn">${inMov?'':`<span class="abl" ${opn('mov',x.b.id)}><b>${esc((x.b.counterparty||x.b.desc||'').slice(0,46))}</b><b class="pos">+${eur(x.b.amount)}</b></span><small>${dayMon(x.b.date)}${x.b.account?' · '+esc(x.b.account):''}</small>`}
   <span class="abl" ${opn('mov',x.a.id)}><span>${esc((x.a.desc||'').slice(0,46))}</span><span>${eur(x.a.amount)}</span></span><small>${dayMon(x.a.date)} · ${abWhy(x)} · ficas com ${eur(ownCents(x.a)/100-x.b.amount)} de despesa</small></span>
   <span class="abb"><button type="button" class="b pri abok">Abater</button><button type="button" class="b abot">Outra despesa</button><button type="button" class="b abno">Ignorar</button></span></div>`;
function abCard(D){ const L=abSugs(D); return L.length?`<div class="card"><h2>Parecem reembolsos</h2><div class="mut" style="font-size:13px;margin-bottom:6px">Dinheiro que recebeste e a despesa que parece pagar. Ao abateres, a despesa desce para o que ficou por tua conta e a entrada fica fora dos rendimentos. Nada muda sem confirmares, e podes desfazer no movimento.</div>${L.map(x=>abRow(x)).join('')}</div>`:''; }
function bindAbSug(el,panel){
  const on=(c,f)=>el.querySelectorAll('.abs '+c).forEach(b=>(panel||!b.closest('#panel'))&&b.addEventListener('click',e=>{ const {b:bid,a:aid}=e.currentTarget.closest('.abs').dataset; if(panel) closePanel(); f(derive(),bid,aid); }));
  on('.abok',async(D,bid,aid)=>{ const x=abSugs(D).find(x=>x.b.id===bid&&x.a.id===aid); if(x) await abDo(x.b,x.a); else render(); });
  on('.abot',(D,bid)=>openAbate(D,bid));
  on('.abno',async(D,bid)=>{ S.settings.abNo[bid]=1; await saveSettings(); render(); toast('Ignorada. Podes sempre abater a partir do movimento.'); });
}
async function undoAbate(id){ if(!S.settings.offsets[id]) return; abRevert(id,derive().bank); await saveSettings(); render(); toast('Abate desfeito'); }
// ---------- render / eventos ----------
// ---------- navegação ----------
// À esquerda o que se vê (Resumo, Rendimentos, Despesas, Património); à direita o que se gere
// (Movimentos, Importar e as Definições no ícone). O endereço (#/despesas, #/movimentos/regras…) segue a página.
const IC={
 resumo:'<circle cx="12" cy="12" r="9"/><path d="M12 3v9h9"/>',
 rend:'<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
 gastos:'<path d="M12 15V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>',
 inv:'<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
 mov:'<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
 imp:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M12 18v-6"/><path d="m9 15 3-3 3 3"/>',
 def:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'};
IC.pat='<path d="M3 10l9-6 9 6"/><path d="M5 10v9h14v-9"/><path d="M10 19v-5h4v5"/>';
IC.invs=IC.inv; IC.mais='<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>';
// destinos da barra lateral (no telemóvel, os 4 primeiros vão para a barra de baixo, com «Mais» para o resto)
// chaves internas: inv = Património, invs = Investimentos
const NAV=[['resumo','Resumo'],['mov','Movimentos'],['inv','Património'],['invs','Investimentos'],['imp','Importar']];
const NAV_IC={resumo:'resumo',mov:'mov',inv:'pat',invs:'invs',imp:'imp',def:'def'};
const SUBS={resumo:[['geral','Visão geral'],['gastos','Despesas'],['rend','Rendimentos'],['orc','Orçamentos'],['obj','Objetivos'],['prev','Previsão'],['subs','Subscrições']],mov:[['lista','Todos'],['rever','Por rever'],['cat','Categorias'],['tags','Etiquetas'],['rules','Regras']],
  imp:[['imp','Ficheiros'],['bank','Bancos'],['hist','Histórico'],['fmt','Formatos']],
  invs:[['geral','Resumo'],['perf','Desempenho'],['div','Dividendos'],['cal','Calendário'],['ops','Operações'],['ativos','Ativos'],['super','Super Gráfico'],['graf','Super Tabela'],['fund','Insiders e fundos'],['fire','Calculadora FIRE'],['irs','IRS']],
  def:null};
// Investimentos: as cinco primeiras são secções da aba Carteira; a barra só mostra as três abas
const CART=SUBS.invs.slice(0,5), INV_TABS=[['geral','Carteira'],['ativos','Ativos'],['super','Ferramentas']];
// secções da aba Ferramentas
const ferrNav=cur=>`<div class="fbar"><nav class="seg snav" aria-label="Ferramentas">${[['super','Super Gráfico'],['graf','Super Tabela'],['fund','Insiders e fundos'],['fire','Calculadora FIRE'],['irs','IRS']].map(([k,l])=>`<button type="button" class="subsec${cur===k?' on':''}" data-t="invs" data-s="${k}" ${cur===k?'aria-current="page"':''}>${l}</button>`).join('')}</nav></div>`;
const invTab=s=>/^(super|graf|fund|fire|irs)$|^g:/.test(s||'')?'super':/^(ativos$|t:|s:)/.test(s||'')?'ativos':'geral';
const AF_PATH={open:'posicoes',watch:'watchlist',closed:'vendidos'};
// Definições: um menu por grupos (o grupo Administração só aparece ao administrador)
const DEF_GROUPS=[['A minha conta',[['perfil','Perfil e segurança'],['look','Aparência'],['moeda','Moeda e câmbios'],['invc','Investimentos'],['subs','Subscrições'],['rsug','Regras sugeridas'],['avisos','Avisos'],['relat','Relatório mensal']]],
  ['Ligações',[['disp','Dispositivos'],['cot','Cotações'],['ebcfg','Bancos (Enable Banking)'],['mcp','Assistentes de IA (MCP)']]],
  ['Dados',[['data','Cópias de segurança'],['wipe','Apagar dados']]],
  ['Administração',[['users','Utilizadores'],['mail','Servidor de email'],['mkt','Diagnóstico do Yahoo']],true],
  ['Sobre',[['about','Sobre o Mealheiro']]]];
SUBS.def=DEF_GROUPS.flatMap(g=>g[1]);
const PATH={resumo:'resumo',inv:'patrimonio',invs:'investimentos',mov:'movimentos',imp:'importar',def:'definicoes'};
// projeto no GitHub: código, novidades, problemas e licença
const REPO='https://github.com/PauloGoncalves2002/mealheiro';
const LINKS={changelog:REPO+'/blob/main/CHANGELOG.md',issues:REPO+'/issues',newIssue:REPO+'/issues/new',roadmap:REPO+'#roadmap',license:REPO+'/blob/main/LICENSE'};
const GH_ICON='<path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>';
function vAbout(){
  const a=(h,t)=>`<a href="${h}" target="_blank" rel="noopener">${t}</a>`;
  return `<div class="card about"><h2>Mealheiro ${S.version?'<span class="mut">v'+esc(S.version)+(S.build?' · build '+esc(S.build):'')+'</span>':''}</h2>
   <div class="mut" style="margin-bottom:10px">Finanças pessoais self-hosted: junta extratos de vários bancos e corretoras, categoriza com regras e mostra para onde vai o dinheiro. Os teus dados ficam só no teu servidor.</div>
   <ul class="links">
    <li>${a(REPO,'<svg viewBox="0 0 16 16" aria-hidden="true">'+GH_ICON+'</svg> Código no GitHub')}</li>
    <li>${a(LINKS.changelog,'Novidades (histórico de versões)')}</li>
    <li>${a(LINKS.roadmap,'Roadmap')}</li>
    <li>${a(LINKS.newIssue,'Reportar um problema ou sugerir uma ideia')}</li>
    <li>${a(LINKS.license,'Licença MIT')}</li>
   </ul></div>`;
}
const {vReport,vMail,bindReport}=RelatorioUI({S,$,api,esc,render,toast,pD,fdate,low,alertAt,LOC});
const SUBPATH={invc:'investimentos',perf:'desempenho',div:'dividendos',cal:'calendario',ops:'operacoes',fire:'fire',irs:'irs',super:'super-grafico',graf:'graficos',fund:'insiders-e-fundos',hist:'historico',perfil:'perfil',moeda:'moeda',cot:'cotacoes',ebcfg:'ligacao-bancos',mcp:'mcp',disp:'dispositivos',wipe:'apagar',gastos:'despesas',rend:'rendimentos',orc:'orcamentos',prev:'previsao',obj:'objetivos',bank:'bancos',lista:'lista',rever:'por-rever',contas:'contas',cat:'categorias',tags:'etiquetas',subs:'subscricoes',avisos:'avisos',relat:'relatorio',mail:'email',rules:'regras',rsug:'regras-sugeridas',imp:'ficheiros',fmt:'formatos',look:'aparencia',data:'copias',users:'utilizadores',mkt:'diagnostico',about:'sobre',ativos:'ativos'};
const TITLE=Object.fromEntries([...NAV,['def','Definições']]);
const invAccs=()=>(S.settings.accounts||[]).filter(a=>!a.hidden&&accKind(a)==='invest');
const subsOf=tab=>tab==='inv'?null:SUBS[tab];
const subPath=k=>k.startsWith('a:')?k.slice(2):SUBPATH[k];
function subnav(tab){
  const cur=tab==='invs'?invTab(S.sec.invs):S.sec[tab], list=tab==='invs'?INV_TABS:(subsOf(tab)||[]).filter(([k])=>k==='users'?S.me&&S.me.admin:!(tab==='resumo'&&k==='subs')||subsOn());
  if(list.length<2) return '';
  return `<nav class="tabs" aria-label="Abas">${list.map(([k,l])=>`<button type="button" class="tab subsec${cur===k?' on':''}" data-t="${tab}" data-s="${k}" ${cur===k?'aria-current="page"':''}>${l}</button>`).join('')}</nav>`;
}
const hashOf=()=>{ const s=S.sec[S.tab]; if(S.tab==='invs') return '#/investimentos'+(s&&s.startsWith('t:')?'/titulo/'+encodeURIComponent(s.slice(2))+(ATAB_PATH[S.aTab]||''):s&&s.startsWith('s:')?'/seguido/'+encodeURIComponent(s.slice(2))+(ATAB_PATH[S.aTab]||''):s&&s.startsWith('g:')?'/insiders-e-fundos/'+s.slice(2):s==='ativos'?'/'+(AF_PATH[S.aF]||'ativos'):s&&s!=='geral'?'/'+SUBPATH[s]:S.invAcc?'/'+S.invAcc:''); if(S.tab==='def') return '#/definicoes'+(s?'/'+SUBPATH[s]:''); return '#/'+PATH[S.tab]+(s&&s!=='geral'&&(subsOf(S.tab)||S.tab==='inv')?'/'+subPath(s):''); };
// uma conta de investimento abre nos Investimentos; as outras na sua página do Património
function accDest(id){ const a=accById(id); return a&&accKind(a)==='invest'?['invs','a:'+id]:['inv','a:'+id]; }
function fromHash(){
  const [a,b]=location.hash.replace(/^#\/?/,'').split('/'), fix=()=>setTimeout(()=>history.replaceState(null,'',hashOf()),0);
  // endereços antigos: #/despesas e #/rendimentos passaram a abas do Resumo; a Watchlist passou para os Investimentos
  if(a==='despesas'||a==='gastos'||a==='rendimentos'){ S.tab='resumo'; S.sec.resumo=a==='rendimentos'?'rend':'gastos'; fix(); return true; }
  if(a==='patrimonio'&&b==='watchlist'){ S.tab='invs'; S.sec.invs='ativos'; S.aF='watch'; fix(); return true; }
  const tab=Object.keys(PATH).find(k=>PATH[k]===a); if(!tab) return false; S.tab=tab;
  // as contas podem ainda não ter carregado: fica o id e decide-se ao mostrar (render)
  if(tab==='inv'){ S.sec.inv=b?'a:'+b:'geral'; return true; }
  if(tab==='invs'){ const c=location.hash.split('/')[3], af=Object.keys(AF_PATH).find(k=>AF_PATH[k]===b); S.aTab=Object.keys(ATAB_PATH).find(k=>ATAB_PATH[k]==='/'+location.hash.split('/')[4])||'';
    if(af||b==='ativos'){ S.sec.invs='ativos'; S.aF=af||'all'; return true; }
    if(b==='insiders-e-fundos'&&/^\d{1,10}$/.test(c||'')){ S.sec.invs='g:'+c; return true; }
    if(b==='seguido'&&c){ S.sec.invs='s:'+decodeURIComponent(c); return true; }
    if(b==='alocacao'){ S.sec.invs='geral'; fix(); return true; }   // a Alocação passou para o Resumo da Carteira
    const s=SUBS.invs.find(([k])=>SUBPATH[k]===b); S.invAcc=s||b==='titulo'||!b?S.invAcc||'':b; S.sec.invs=b==='titulo'&&c?'t:'+decodeURIComponent(c):s?s[0]:'geral'; if(!s&&b&&b!=='titulo') S.invAcc=b; return true; }
  // Definições: endereços antigos (conta, dados) e o menu sem página escolhida (no telemóvel mostra a lista)
  if(tab==='def'){ const old={conta:'perfil',dados:'data'}[b]; const sec=old||(SUBS.def.find(([k])=>SUBPATH[k]===b)||[])[0]; S.sec.def=sec||''; if(old) fix(); return true; }
  // Movimentos › Contas passou para a Visão geral do Património
  if(tab==='mov'&&b==='contas'){ S.tab='inv'; S.sec.inv='geral'; fix(); return true; }
  const sec=SUBS[tab]&&SUBS[tab].find(([k])=>SUBPATH[k]===b); S.sec[tab]=sec?sec[0]:SUBS[tab]?SUBS[tab][0][0]:S.sec[tab];
  return true;
}
function go(tab,sec){
  if(tab==='rend'||tab==='gastos'||tab==='subs'||tab==='orc'||tab==='obj'||tab==='prev'){ sec=tab; tab='resumo'; }
  if(tab==='resumo'&&!sec) sec='geral';
  if(tab==='inv'&&sec&&sec.startsWith('a:')) [tab,sec]=accDest(sec.slice(2));
  if(S.tab!==tab) S.dr={m:null,cat:null,sub:null,kind:null,from:null};
  if(sec||(tab==='def'&&sec==='')) S.sec[tab]=sec; else if(tab==='inv') S.sec.inv='geral'; S.tab=tab;
  if(tab==='def'&&S.sec.def==='users') S.users=null;
  S.aTab='';
  if(tab==='def'&&sec===undefined&&innerWidth<=720) S.sec.def='';
  closePanel();
  if(location.hash!==hashOf()) history.pushState(null,'',hashOf());
  render(); window.scrollTo(0,0);
}
window.addEventListener('popstate',()=>{ if(fromHash()){ S.dr={m:null,cat:null,sub:null,kind:null,from:null}; closePanel(); render(); } });
const {vValor,bindValor}=Avaliacao({S,$,esc,toast,num,today,fdate,chg,sgn,pct,seg,numFmt,money,bigN,render,saveSettings,contasGate,facts,openWatch});
UI_IC.gear=IC.def;
const AT=AtivosUI({S,$,esc,ico,api,toast,modal,closeModal,seg,rid,render,saveSettings,download,csvCell,eur,pct,money,chg,bigN,numFmt,fdate,today,cls,sgn,spark,facts,secSym,chartTrades,toBase,invOps,invMovs,wShown}), zonePill=AT.zonePill;
const {vCal,bindCal,openCalDay}=CalPagina({S,$,esc,ico,api,seg,eur,money,fdate,today,mLabel,MN,DOWL,low,pad2,opn,emptyBox,openPanel,dayLabel,derive,render,go,invAccs,wList});
const {vGraf,bindGraf,ctTable,ctRows,stYear,CTABS}=SuperTabela({S,$,esc,ico,api,toast,modal,closeModal,seg,pageHead,moreMenu,rid,render,saveSettings,download,bigN,wShown,loadCompany,secSym,contasGate,accKind,invSecs,symOf,wList});
const svgIc=k=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
const logoSvg=()=>{ const p=MealheiroUI.get(); return MealheiroLogo.svg(p.logo,p.logoCor,{k:.8}); };
// barra lateral: destinos em cima, contas agrupadas com o saldo ao meio, Definições e utilizador no fundo
function sideHtml(D){
  const cur=S.sec[S.tab]||'', curAcc=S.tab==='invs'?S.invAcc||null:S.tab==='inv'&&cur.startsWith('a:')?cur.slice(2):null;
  const link=([k,l])=>`<a href="#/${PATH[k]}" class="${S.tab===k?'on':''}" data-t="${k}" ${S.tab===k?'aria-current="page"':''} title="${l}">${svgIc(NAV_IC[k])}<span>${l}</span></a>`;
  const vis=D.wallet.filter(w=>!w.a.hidden);
  const accs=ACC_GROUPS.map(([g,l])=>{ const L=groupAccs(vis,g); if(!L.length) return '';
    return `<div class="ag"><span>${l}</span><b>${eur(sum(L,x=>x.v))}</b></div>${L.map(({w,v,part})=>`<a href="#/${PATH[accDest(w.a.id)[0]]}/${esc(w.a.id)}" class="ac${curAcc===w.a.id?' on':''}" data-acc="${esc(w.a.id)}"><span>${esc(w.a.name)}${part==='div'?' · margem':part?' · dinheiro':''}</span><b>${eur(v)}</b></a>`).join('')}`; }).join('');
  const me=S.me?esc(S.me.username):'';
  return `<a class="brand" href="#/resumo" data-t="resumo"><i aria-hidden="true">${logoSvg()}</i><span>Mealheiro</span></a>
   <nav class="nv" aria-label="Páginas">${NAV.map(link).join('')}</nav>
   ${accs?`<div class="sep acs"></div><div class="lab">Contas</div>${accs}`:''}
   <div class="grow"></div>
   <nav class="nv" aria-label="Definições">${link(['def','Definições'])}</nav>
   ${me?`<div class="me"><span class="av" aria-hidden="true">${esc(me[0].toUpperCase())}</span><span class="nm">${me}</span><button type="button" class="who-out" title="Terminar sessão">Sair</button></div>`:''}`;
}
// telemóvel: barra de baixo; «Mais» abre Importar, Definições e a sessão
function bnavHtml(){
  const b=([k,l])=>`<button type="button" class="${S.tab===k?'on':''}" data-t="${k}" ${S.tab===k?'aria-current="page"':''}>${svgIc(NAV_IC[k])}<span>${l}</span></button>`;
  return NAV.slice(0,4).map(b).join('')+`<button type="button" class="${['imp','def'].includes(S.tab)?'on':''}" id="bmore">${svgIc('mais')}<span>Mais</span></button>`;
}
function openMore(){
  const it=(k,l)=>`<button type="button" data-t="${k}">${svgIc(NAV_IC[k])}${l}</button>`;
  const pb=openPanel('Mais',`<div class="mlist">${it('imp','Importar')}${it('def','Definições')}${nativeApp()?`<button type="button" id="appcfg">${svgIc('def')}Definições da app</button>`:''}<hr>
    <div class="row" style="justify-content:space-between;margin:4px 10px"><span>Modo</span><div data-modesw></div></div>
    ${S.me?`<hr><button type="button" class="who-out">${ico('x')}Terminar sessão (${esc(S.me.username)})</button>`:''}</div>`);
  if(window.MealheiroUI) MealheiroUI.apply();
  pb.querySelectorAll('[data-t]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.t)));
  const ac=pb.querySelector('#appcfg'); if(ac) ac.addEventListener('click',()=>{ closePanel(); toApp({t:'definicoes'}); });
  pb.querySelectorAll('.who-out').forEach(b=>b.addEventListener('click',logout));
}
async function logout(){ try{ await api('auth/logout',{method:'POST',body:{}}); }catch(_){} if(nativeApp()) return toApp({t:'sair'}); location.href='login'; }
// título da página; numa conta, com o trilho «Património › Conta»
function titleHtml(){
  const sec=S.sec[S.tab]||'', a=S.tab==='inv'&&sec.startsWith('a:')&&accById(sec.slice(2));
  if(a) return `<a href="#/patrimonio" class="crumb" data-t="inv">Património ›</a> ${accIcon(a)}${esc(a.name)}`;
  return esc(TITLE[S.tab]||'');
}
function render(){
  CACHE=null; rebuildRules(); const D=derive();
  // uma conta de investimento aberta por um endereço do Património passa para os Investimentos
  if(S.tab==='inv'&&(S.sec.inv||'').startsWith('a:')){ const x=accById(S.sec.inv.slice(2)); if(!x) S.sec.inv='geral'; else if(accKind(x)==='invest'){ S.tab='invs'; S.sec.invs=S.sec.inv; S.sec.inv='geral'; history.replaceState(null,'',hashOf()); } }
  if(S.tab==='invs'){ const s=S.sec.invs||''; if(s.startsWith('a:')){ S.invAcc=s.slice(2); S.sec.invs='geral'; history.replaceState(null,'',hashOf()); } else if(!/^[tsg]:/.test(s)&&!SUBS.invs.some(([k])=>k===s)){ S.sec.invs='geral'; history.replaceState(null,'',hashOf()); } }
  if(S.sec.resumo==='subs'&&!subsOn()){ S.sec.resumo='geral'; if(S.tab==='resumo') history.replaceState(null,'',hashOf()); }
  $('#side').innerHTML=sideHtml(D); $('#bnav').innerHTML=bnavHtml();
  const pg=$('#pg'); if(pg) pg.innerHTML=titleHtml();
  const sub=(SUBS[S.tab]||subsOf(S.tab)||[]).find(([k])=>k===S.sec[S.tab]);
  document.title=[sub&&sub[0]!=='geral'&&S.tab!=='invs'?sub[1]:'',TITLE[S.tab],'Mealheiro'].filter(Boolean).join(' · ');
  const vr=$('#ver'); if(vr) vr.innerHTML=S.version?`<a href="${LINKS.changelog}" target="_blank" rel="noopener" title="Novidades desta versão${S.build?' (build '+esc(S.build)+')':''}">Mealheiro v${esc(S.version)}${S.build?' · '+esc(S.build):''}</a><span aria-hidden="true">·</span><a href="${REPO}" target="_blank" rel="noopener" title="Código no GitHub" aria-label="Código no GitHub"><svg viewBox="0 0 16 16" aria-hidden="true">${GH_ICON}</svg></a>`:'';
  applyColors(); const RES={geral:vResumo,gastos:vGastos,rend:vRend,orc:vOrc,obj:vGoals,prev:vPrev,subs:vSubs};
  const v={resumo:RES[S.sec.resumo]||vResumo,inv:vPat,invs:vInvs,mov:vMov,imp:vImp,def:vDef}[S.tab](D); $('#main').innerHTML=(S.tab==='def'?'':subnav(S.tab))+v; bind(D);
  { const t=$('#main .tabs .tab.on'), n=t&&t.parentNode; if(n&&n.scrollWidth>n.clientWidth) n.scrollLeft=t.offsetLeft-n.offsetLeft-(n.clientWidth-t.offsetWidth)/2; }   // no telemóvel, a aba aberta fica à vista
  if(S.scrollDr){ S.scrollDr=false; const el=$('#drill'); if(el){ const r=el.getBoundingClientRect(); if(r.top<0||r.top>innerHeight-120) el.scrollIntoView({block:'start'}); } }
  if(S.pendingSave&&!S.pendingCls){ S.pendingSave=false; saveSettings(); }
  if(S.pendingAcc&&!S.pendingCls){ const n=S.pendingAcc; S.pendingAcc=0; saveSettings().then(()=>logAdd(true,n+(n===1?' conta nova criada':' contas novas criadas')+' (vê Património)')); }
  if(S.pendingCls){ const n=S.pendingCls; S.pendingCls=0; if(S.pendingAcc){ logAdd(true,S.pendingAcc+' contas novas criadas (vê Património)'); S.pendingAcc=0; } saveSettings().then(()=>{ if(n) logAdd(true,n+' movimentos novos classificados pelas regras'); }); }
  // cotações diárias: vão-se buscar sozinhas quando há posições da DEGIRO novas (ou um símbolo mudou)
  if(S.dbOk&&D.inv.n&&!S.mktBusy){ const k=JSON.stringify(mktItems(D)); if(k!==S.mktKey){ S.mktKey=k; setTimeout(()=>loadMarket(derive(),false),0); } }
  try{ localStorage.setItem('fp_ui',JSON.stringify({ser:S.ser,sort:S.sort,gran:S.gran,det:S.det,by:S.by,hid:[...S.hid],segOpen:S.segOpen,lastInv:S.lastInv})); }catch(_){}
}
function bind(D){
  // só a página: uma janela ou painel aberto tem os seus próprios botões, e a página pode voltar a desenhar-se por trás
  const on=(s,ev,fn)=>document.querySelectorAll(s).forEach(e=>{ if(!e.closest('.modal,#panel')) e.addEventListener(ev,fn); });
  on('#side [data-t],#bnav [data-t],#pg [data-t]','click',e=>{ e.preventDefault(); go(e.currentTarget.dataset.t); });
  on('#side .ac','click',e=>{ e.preventDefault(); go(...accDest(e.currentTarget.dataset.acc)); });
  on('#bmore','click',openMore);
  on('.subsec','click',e=>go(e.currentTarget.dataset.t,e.currentTarget.dataset.s));
  const goKpi=e=>go(e.currentTarget.dataset.go);
  on('.kpi[data-go]','click',goKpi); on('.kpi[data-go]','keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); goKpi(e); } });
  bindExtra(D,on); bindTags(D,on); bindSubs(D,on); bindSug(on); bindOrc(D,on); bindGoals(on); bindPrev(D,on); bindWatch(D,on); bindAlerts(on); bindReport(on); bindContas(on); bindResult(on); bindValor(on); bindGraf(D,on); bindFire(D,on); bindIrs(D,on); bindCal(on);
  on('.kpi[data-gos]','click',e=>go('mov',e.currentTarget.dataset.gos)); on('.kpi[data-gos]','keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); go('mov',e.currentTarget.dataset.gos); } });
  on('.gocontas','click',e=>{ e.preventDefault(); go('inv','geral'); });
  on('#accnew','click',()=>openAcc(null)); on('#accq','click',()=>refreshAccQuotes());
  const accOf=e=>e.currentTarget.closest('[data-acc]').dataset.acc;
  on('.accedit','click',e=>openAcc(accOf(e)));
  on('.accmov','click',e=>openManual(accOf(e))); on('.acctrade','click',e=>openTrade(accOf(e))); on('.accval','click',e=>openVal(accOf(e)));
  on('.hedit','click',e=>openAsset(accOf(e),e.currentTarget.closest('tr').dataset.asset));
  on('.goinv','click',e=>{ e.preventDefault(); go('inv',e.currentTarget.dataset.accGo?'a:'+e.currentTarget.dataset.accGo:'geral'); });
  on('#marcos','click',openMarcos);
  on('.patr','click',e=>{ S.patR=e.currentTarget.dataset.v; render(); });
  on('.acctab','click',e=>{ S.accTab=e.currentTarget.dataset.v; render(); });
  on('[data-hist]','click',()=>go('imp','hist'));
  on('.patgo','click',e=>go('inv','a:'+e.currentTarget.dataset.acc)); on('.patgo','keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); go('inv','a:'+e.currentTarget.dataset.acc); } });
  on('.invcash','click',async e=>{ const v=e.currentTarget.dataset.v; if((v==='liq')===Invest.cashIsLiquid(S.settings)) return; S.settings.invCash=v; await saveSettings(); render(); });
  on('#baseccy','change',async e=>{ const old=BASE(), nw=e.target.value; if(nw===old) return; const fx=S.settings.fx=S.settings.fx||{}, k=fx[nw]&&fx[nw].rate;
    // troca a base: os câmbios guardados passam a ser relativos à nova moeda
    if(k){ const r6=x=>+x.toPrecision(8); for(const c of Object.keys(fx)) if(c!==nw) fx[c]={rate:r6(fx[c].rate/k),date:fx[c].date}; fx[old]={rate:r6(1/k),date:fx[nw].date}; delete fx[nw]; } else S.settings.fx={};
    S.settings.baseCcy=nw; await saveSettings(); render(); if(!k) toast('Moeda base mudada. Atualiza as cotações ou escreve os câmbios para as outras moedas.'); });
  on('.fxin','change',async e=>{ const c=e.target.dataset.c, v=num(e.target.value); S.settings.fx=S.settings.fx||{}; if(v>0) S.settings.fx[c]={rate:v,date:today()}; else delete S.settings.fx[c]; await saveSettings(); render(); });
  on('.accsee','click',e=>{ const a=accById(accOf(e)); if(!a) return; S.f={...noF(),acc:[a.name]}; S.limit=150; go('mov','lista'); });
  on('#faman','click',()=>{ const a=accFind(S.f.acc[0]); if(a) openManual(a.id); });
  on('.mrow','click',async e=>{ const id=e.currentTarget.closest('[data-id]').dataset.id; if(!confirm('Apagar este movimento escrito à mão?')) return; await delManual(id); render(); });
  on('#goimp','click',()=>go('imp','imp'));
  on('.sertog','click',e=>{ const k=e.currentTarget.dataset.s; S.ser[k]=!S.ser[k]; render(); reopen('.copts'); });
  on('.gran','click',e=>{ const g=e.currentTarget.dataset.g; if(g===S.gran) return; S.gran=g; S.dr.m=null; if(S.dr.from==='chart'&&!S.dr.cat&&!S.dr.kind) S.dr.from=null; render(); });
  on('.det','click',e=>{ S.det=e.currentTarget.dataset.v; render(); reopen('.copts'); });
  on('#hidev','click',()=>{ S.hideV=!S.hideV; try{ localStorage.setItem('mealheiro_hide',S.hideV?'1':''); }catch(_){} applyHide(); render(); });
  on('[data-go2]','click',e=>go(e.currentTarget.dataset.go2));
  on('.gounc','click',()=>{ S.f=noF(); S.limit=150; go('mov','rever'); });
  on('.goabs','click',()=>{ S.f=noF(); S.limit=150; go('mov','rever'); });
  on('.gounp','click',()=>{ S.f={...noF(),kind:['transfer']}; S.limit=150; go('mov','rever'); });
  on('.gobank','click',()=>go('imp','bank')); on('.goimp2','click',()=>go('imp','imp'));
  on('.mb[data-m]','click',e=>{ const m=e.currentTarget.dataset.m; S.dr.m=S.dr.m===m?null:m; if(!S.dr.kind) S.dr.kind=S.sec.resumo==='rend'?'income':'expense'; S.dr.from='month'; S.drLim=300; S.scrollDr=true; if(!drActive()) S.dr.from=null; render(); });
  on('#segtog','click',()=>{ S.segOpen=!S.segOpen; render(); reopen('.copts'); });
  const subsOf=(k,c)=>((S.segCats[k]||[]).find(o=>o.c===c)||{subs:[]}).subs.map(([s])=>k+SEP+c+SEP+s);
  on('.segt','click',e=>{ const b=e.currentTarget, k=b.dataset.k, c=b.dataset.c;
    if(b.hasAttribute('data-s')){ const key=k+SEP+c+SEP+b.dataset.s; S.hid.has(key)?S.hid.delete(key):S.hid.add(key); }
    else { const ks=subsOf(k,c), allH=ks.every(x=>S.hid.has(x)); ks.forEach(x=>allH?S.hid.delete(x):S.hid.add(x)); }
    render(); reopen('.copts'); });
  on('.segall','click',e=>{ const b=e.currentTarget, k=b.dataset.k, show=b.dataset.v==='1';
    if(!k){ S.hid.clear(); return render(); reopen('.copts'); }
    for(const o of S.segCats[k]||[]) for(const [s] of o.subs){ const key=k+SEP+o.c+SEP+s; show?S.hid.delete(key):S.hid.add(key); }
    render(); });
  const drGo=()=>{ S.drLim=300; S.scrollDr=true; if(!drActive()) S.dr.from=null; render(); };
  on('.mcol','click',e=>{ const k=e.currentTarget.dataset.m; S.dr.m=S.dr.m===k?null:k; if(!S.dr.cat) S.dr.from='chart'; if(!S.dr.m&&S.dr.from==='chart'&&!S.dr.cat) S.dr.kind=null; drGo(); });
  on('#mclose','click',()=>{ S.dr={m:null,cat:null,sub:null,kind:null,from:null}; render(); });
  on('.drx','click',e=>{ const x=e.currentTarget.dataset.x; if(x==='m') S.dr.m=null; if(x==='cat'||x==='tag'){ S.dr.cat=S.dr.sub=S.dr.tag=S.dr.kind=null; } if(x==='kind') S.dr.kind=null; if(!S.dr.cat&&!S.dr.kind&&S.dr.m) S.dr.from='chart'; S.drLim=300; if(!drActive()) S.dr.from=null; render(); });
  const kpiGo=el=>{ const k=el.dataset.kind; if(S.dr.kind===k&&!S.dr.cat&&!S.dr.tag){ S.dr.kind=null; } else { S.dr.tag=null; S.dr.kind=k; S.dr.cat=null; S.dr.sub=null; S.dr.from='kpi'; } drGo(); };
  on('.kpi.clk[data-kind]','click',e=>kpiGo(e.currentTarget)); on('.kpi.clk[data-kind]','keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); kpiGo(e.currentTarget); } });
  const catGo=el=>{ const k=el.dataset.k, c=el.dataset.c, sub=el.hasAttribute('data-s')?el.dataset.s:null, key=k+SEP+c, d=S.dr;
    if(d.cat===c&&d.kind===k&&d.sub===sub){ if(sub==null){ d.cat=null; d.kind=null; S.open.delete(key); } else d.sub=null; }
    else { d.cat=c; d.kind=k; d.sub=sub; d.tag=null; d.from=k; S.open.add(key); }
    if(!d.cat&&d.m) d.from='chart'; drGo(); };
  on('.bar.clk:not(.tbar),.anp.anc','click',e=>catGo(e.currentTarget)); on('.bar.clk:not(.tbar)','keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); catGo(e.currentTarget); } });
  on('th.srt:not(.psrt),.srtb','click',e=>{ const k=e.currentTarget.dataset.k; S.sort=S.sort.k===k?{k,d:-S.sort.d}:{k,d:(k==='date'||k==='abs')?-1:1}; render(); });
  on('#drmore','click',()=>{ S.drLim+=500; render(); });
  on('#dq','input',e=>{ const q=e.target.value.trim().toLowerCase(); let n=0,i=0,o=0; document.querySelectorAll('#drill tbody tr[data-q]').forEach(tr=>{ const ok=!q||tr.dataset.q.includes(q); tr.style.display=ok?'':'none'; if(ok){ n++; const a=+tr.dataset.a; if(a>0) i+=a; else o+=a; } }); const el=$('#dsum'); if(el) el.textContent=n+' movimentos'+(q?' (com "'+q+'")':'')+' · entradas '+eur(i)+' · saídas '+eur(o); });
  on('.dcat','change',async e=>{ const id=e.target.closest('tr').dataset.id, t=D.bank.find(x=>x.id===id); if(!t) return; const [c,s]=splitKey(e.target.value); S.settings.overrides[id]={category:c,sub:s,kind:t.kind}; await saveSettings(); render(); if(!sugBar([id],[t])) toast('Categoria alterada: '+label(c,s)); });
  on('.per','click',e=>{ [S.from,S.to]=presetRange(e.currentTarget.dataset.p,D); render(); });
  on('#pf','change',e=>{S.from=e.target.value||S.from;render();}); on('#pt','change',e=>{S.to=e.target.value||S.to;render();});
  on('.fpick[data-f=invacc]','click',e=>{ S.invAcc=e.currentTarget.dataset.v; if(S.sec.invs.startsWith('t:')) S.sec.invs='geral'; history.replaceState(null,'',hashOf()); render(); });
  on('.tgo','click',e=>go('invs','t:'+e.currentTarget.dataset.k)); on('div.tgo,div.fpick','keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); e.currentTarget.click(); } });
  on('[data-gos2]','click',e=>go('invs',e.currentTarget.dataset.gos2));
  on('#bench','change',async e=>{ const v=e.target.value.trim().toUpperCase(); if(v&&!/^[A-Z0-9.\-=^&]{1,25}$/.test(v)) return toast('Símbolo inválido'); if(v) S.settings.bench=v; else delete S.settings.bench; S.bench=null; await saveSettings(); render(); });
  on('.aloby','click',e=>{ S.aloBy=e.currentTarget.dataset.v; S.aloAll=false; render(); }); on('#aloall','click',()=>{ S.aloAll=!S.aloAll; render(); });
  on('.imode2','click',e=>{ S.invMode=e.currentTarget.dataset.v; render(); });
  const setF=(el,v)=>{ const k=el.closest('.fm').dataset.f, top=el.closest('.menu').scrollTop; S.f[k]=v===null?[]:S.f[k].includes(v)?S.f[k].filter(x=>x!==v):[...S.f[k],v]; S.limit=150; S.sel.clear(); render(); reopen(`.fm[data-f=${k}]`);
    const m=$(`.fm[data-f=${k}] .menu`); if(!m) return; m.scrollTop=top; const x=v===null?m.querySelector('.fmall'):[...m.querySelectorAll('.fmc')].find(c=>c.value===v); if(x) x.focus({preventScroll:true}); };
  on('.fmc','change',e=>setF(e.currentTarget,e.currentTarget.value)); on('.fmall','click',e=>setF(e.currentTarget,null));
  on('#linv','change',e=>{ S.lastInv=e.currentTarget.checked; render(); const x=$('#linv'); if(x) x.focus({preventScroll:true}); });
  on('#fclr','click',()=>{ S.f=noF(); S.limit=150; render(); });
  on('#fq','change',e=>{S.f.q=e.target.value;S.limit=150;render();}); on('#more','click',()=>{S.limit+=300;render();});
  const saveOv=async tr=>{ const id=tr.dataset.id, ic=tr.querySelector('.ic'), ik=tr.querySelector('.ik'), t=D.bank.find(x=>x.id===id); let c=t.category, s=t.sub; if(ic){ [c,s]=splitKey(ic.value); } const kind=ik?ik.value:t.kind; S.settings.overrides[id]={category:c,sub:s,kind}; await saveSettings(); render(); sugBar([id],[t]); };
  on('.ic','change',e=>saveOv(e.target.closest('tr'))); on('.ik','change',e=>saveOv(e.target.closest('tr')));
  const bcount=()=>{ const el=$('#bcount'); if(el) el.textContent=S.sel.size+(S.sel.size===1?' selecionado':' selecionados'); const bb=$('#bulk'); if(bb) bb.classList.toggle('hide',!S.sel.size); };
  on('.sel','change',e=>{ const tr=e.target.closest('tr'), id=tr.dataset.id; e.target.checked?S.sel.add(id):S.sel.delete(id); tr.classList.toggle('sel-on',e.target.checked); bcount(); });
  on('#selall','change',e=>{ const ids=movRows(D).map(t=>t.id);
    if(e.target.checked) ids.forEach(i=>S.sel.add(i)); else ids.forEach(i=>S.sel.delete(i)); document.querySelectorAll('.sel').forEach(c=>{ c.checked=e.target.checked; c.closest('tr').classList.toggle('sel-on',c.checked); }); bcount(); });
  on('#bclear','click',()=>{ S.sel.clear(); render(); });
  // «Está certo»: guarda a classificação atual como feita à mão, e o movimento sai de Por rever
  on('#bok','click',async()=>{ let n=0; for(const t of D.bank) if(S.sel.has(t.id)){ S.settings.overrides[t.id]={category:t.category,sub:t.sub,kind:t.kind}; n++; }
    S.sel.clear(); await saveSettings(); render(); toast(n===1?'1 movimento revisto':n+' movimentos revistos'); });
  on('#bapply','click',async()=>{ if(!S.sel.size) return toast('Seleciona primeiro alguns movimentos'); const v=$('.bc').value, k=$('.bk').value; if(!v&&!k) return toast('Escolhe uma categoria e/ou um tipo');
    const byId=new Map(D.bank.map(t=>[t.id,t])); let n=0; const L=[]; for(const id of S.sel){ const t=byId.get(id); if(!t) continue; L.push(t); let c=t.category,s=t.sub; if(v) [c,s]=splitKey(v); S.settings.overrides[id]={category:c,sub:s,kind:k||t.kind}; n++; }
    S.sel.clear(); await saveSettings(); render(); if(!sugBar(L.map(t=>t.id),L)) toast(n+' movimentos atualizados'); });
  bindAbSug(document);
  on('.spl','click',e=>openSplit(D,e.target.closest('tr').dataset.id));
  on('.abat','click',e=>openAbate(D,e.target.closest('tr').dataset.id)); on('.abundo','click',e=>undoAbate(e.target.closest('tr').dataset.id));
  on('#exp','click',()=>exportMov(D,'csv')); on('#expx','click',async()=>{ try{ await exportMov(D,'xlsx'); }catch(e){ toast('Erro: '+e.message); } });
  on('#qref','click',()=>loadMarket(D,true)); on('.tk','change',async e=>{ const v=e.target.value.trim().toUpperCase(), k=e.target.dataset.isin; if(v) S.settings.yahoo[k]=v; else delete S.settings.yahoo[k]; await saveSettings(); render(); });
  on('.rg','click',e=>{ S.range=e.currentTarget.dataset.r; render(); });
  on('.imode','click',e=>{ S.invMode=e.currentTarget.dataset.m; render(); });
  on('.pshow','change',e=>{ S.pshow[e.target.dataset.k]=e.target.checked; render(); });
  on('#psort','change',e=>{ const k=e.target.value; S.psort={k,d:k==='name'?1:-1}; render(); });
  on('#psdir','click',()=>{ S.psort.d=-S.psort.d; render(); });
  on('th.psrt','click',e=>{ const k=e.currentTarget.dataset.k; S.psort=S.psort.k===k?{k,d:-S.psort.d}:{k,d:k==='name'?1:-1}; render(); });
  on('.pr','change',async e=>{ const v=parseFloat(e.target.value); if(isNaN(v)) delete S.settings.prices[e.target.dataset.isin]; else S.settings.prices[e.target.dataset.isin]=v; await saveSettings(); render(); });
  on('#fx','change',async e=>{ S.settings.eurusd=parseFloat(e.target.value)||null; await saveSettings(); render(); });
  const drop=$('#drop'), fi=$('#file');
  if(drop&&fi){ fi.onclick=()=>{ logAdd(true,'Seletor aberto…'); }; fi.onchange=()=>{ const fl=[...fi.files]; logAdd(true,'Seletor devolveu '+fl.length+' ficheiro(s)'); fi.value=''; importFiles(fl); }; drop.ondragover=e=>{e.preventDefault();drop.classList.add('over');}; drop.ondragleave=()=>drop.classList.remove('over'); drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');importFiles([...e.dataTransfer.files]);}; }
  on('#impfmt','change',e=>{ S.impFmt=e.target.value; });
  on('#gofmt','click',()=>go('imp','fmt'));
  on('#pastego','click',()=>{ const t=($('#paste').value||'').trim(); if(!t) return toast('Cola primeiro o texto'); importFiles([{name:'texto-colado.csv',text:async()=>t}]); });
  on('#logclr','click',()=>{S.log=[];render();});
  on('.del','click',async e=>{ if(e.target.dataset.id){ if(e.target.dataset.sure!=='1'){ e.target.dataset.sure='1'; e.target.textContent='Confirmar?'; return; } await delBatch(e.target.dataset.id); render(); } });
  const rmsg=t=>{ const el=$('#rmsg'); if(el) el.textContent=t; toast(t); };
  const needOk=(e,txt)=>{ if(e.currentTarget.dataset.sure!=='1'){ e.currentTarget.dataset.sure='1'; e.currentTarget.textContent=txt; return false; } return true; };
  on('#radd','click',()=>openRule(-1,'top'));
  const rI=e=>+e.currentTarget.closest('[data-i]').dataset.i;
  on('.redit','click',e=>openRule(rI(e)));
  on('.ron','change',e=>{ const i=rI(e), v=e.target.checked; changeRules(()=>{ S.settings.rules[i].on=v; }); });
  on('.rdup','click',async e=>{ const i=rI(e), c=JSON.parse(JSON.stringify(S.settings.rules[i])); c.name=(c.name||'Regra '+(i+1))+' (cópia)'; await changeRules(()=>S.settings.rules.splice(i+1,0,c)); });
  const mv=async(i,d)=>{ const a=S.settings.rules, j=i+d; if(j<0||j>=a.length) return; [a[i],a[j]]=[a[j],a[i]]; await saveSettings(); render(); };
  on('.rup','click',e=>mv(rI(e),-1)); on('.rdn','click',e=>mv(rI(e),1));
  on('.rdel','click',async e=>{ if(!needOk(e,'Confirmar?')) return; const i=rI(e); await changeRules(()=>S.settings.rules.splice(i,1)); });
  const doApply=async(mode,i,label)=>{ const n=applyRules(mode,i); await saveSettings(); render(); toast(label+': '+n+' movimentos alterados'); };
  on('.rap','click',e=>doApply('one',rI(e),'Regra #'+(rI(e)+1)));
  on('.rfrom','click',e=>{ if(!needOk(e,'Confirmar? (mexe em vários)')) return; doApply('from',rI(e),'Regras #'+(rI(e)+1)+' em diante'); });
  on('#rall','click',e=>{ if(!needOk(e,'Confirmar? (apaga categorias manuais dos movimentos abrangidos por regras)')) return; doApply('all',0,'Todas as regras'); });
  on('#rreset','click',async e=>{ if(!needOk(e,'Confirmar? (apaga as tuas regras e fica com as '+DEFAULT_RULES.length+' predefinidas)')) return;
    await changeRules(()=>{ S.settings.rules=DEFAULT_RULES.map(r=>{ const [c,sb]=resolveDef(r.category,r.sub); return fromPattern(r.pattern,c,sb,r.kind); }); },'Regras repostas. Nenhum movimento antigo muda.'); });
  on('#rdef','click',async e=>{ if(!needOk(e,'Confirmar? (acrescenta '+DEFAULT_RULES.length+' regras)')) return; await changeRules(()=>{ for(const r of DEFAULT_RULES){ const [c,sb]=resolveDef(r.category,r.sub); S.settings.rules.push(fromPattern(r.pattern,c,sb,r.kind)); } },'Regras acrescentadas. Nenhum movimento antigo muda.'); });
  // exportar / importar categorias
  const catJson=()=>JSON.stringify({versao:1,categorias:S.settings.cats.map(c=>({nome:c.name,tipo:c.kind,sub:c.subs}))},null,1);
  on('#cshow','click',()=>{ $('#cjson').value=catJson(); });
  on('#cexp','click',()=>download('categorias.json',catJson(),'application/json'));
  on('#cfile','change',async e=>{ const f=e.target.files[0]; if(!f) return; $('#cjson').value=await readText(f); });
  const imp=async replace=>{ let j; try{ j=JSON.parse($('#cjson').value); }catch(_){ return toast('JSON inválido'); }
    const list=Array.isArray(j)?j:(j.categorias||j.cats); if(!Array.isArray(list)||!list.length) return toast('Não encontrei categorias no JSON');
    const norm=list.map(c=>({name:String(c.nome||c.name||'').trim(),kind:['expense','income','other'].includes(c.tipo||c.kind)?(c.tipo||c.kind):'expense',subs:[...new Set((c.sub||c.subs||[]).map(x=>String(x).trim()).filter(Boolean))]})).filter(c=>c.name);
    const st2=S.settings; let add=0;
    if(replace){ const keep=st2.cats.filter(c=>c.sys).map(c=>({...c,subs:[...c.subs]})); st2.cats=[...norm.filter(c=>!keep.some(k=>k.name===c.name)),...keep]; for(const k of keep){ const n=norm.find(c=>c.name===k.name); if(n) for(const s of n.subs) if(!k.subs.includes(s)) k.subs.push(s); } add=norm.length; }
    else for(const c of norm){ let x=st2.cats.find(y=>y.name.toLowerCase()===c.name.toLowerCase()); if(!x){ st2.cats.push({name:c.name,kind:c.kind,subs:[...c.subs]}); add++; } else for(const s of c.subs) if(!x.subs.includes(s)){ x.subs.push(s); add++; } }
    await saveSettings(); render(); toast(replace?'Categorias substituídas ('+add+')':add+' categorias/subcategorias acrescentadas'); };
  on('#cimp','click',()=>imp(false)); on('#cimpr','click',e=>{ if(!needOk(e,'Confirmar substituição?')) return; imp(true); });
  // definições: categorias
  const st=S.settings, nameOk=n=>n&&!st.cats.some(c=>c.name.toLowerCase()===n.toLowerCase());
  const eachRef=fn=>{ st.rules.forEach(fn); Object.values(st.overrides).forEach(fn); Object.values(st.splits).forEach(a=>a.forEach(fn)); };
  on('#ncadd','click',async()=>{ const n=$('#ncn').value.trim(); if(!nameOk(n)) return toast('Escolhe um nome novo para a categoria'); st.catDel=st.catDel.filter(x=>x!==n); st.cats.push({name:n,kind:$('#nck').value,subs:[]}); await saveSettings(); render(); });
  on('.cn','change',async e=>{ const c=st.cats[+e.target.closest('[data-ci]').dataset.ci], n=e.target.value.trim(); if(n===c.name) return; if(!nameOk(n)){ toast('Nome inválido ou já existe'); return render(); }
    const old=c.name, origs=origCats(old); eachRef(r=>{ if(r.category===old) r.category=n; }); for(const o of origs) st.catAlias[o]=n; TG.renameCat(st,old,n); OR.renameCat(st,old,n); c.name=n; await saveSettings(); render(); });
  on('#creset','click',async e=>{ if(!needOk(e,'Confirmar? (apaga as categorias que criaste e que não estão em uso)')) return;
    const used=new Map(); eachRef(r=>{ if(!used.has(r.category)) used.set(r.category,new Set()); if(r.sub) used.get(r.category).add(r.sub); });
    const old=st.cats; st.cats=JSON.parse(JSON.stringify(DEFAULT_CATS));
    for(const c of old){ const u=used.get(c.name); if(!u) continue; let x=getCat(c.name);
      if(!x){ x={name:c.name,kind:c.kind,subs:[]}; if(c.sys) x.sys=true; st.cats.push(x); }
      for(const sb of c.subs) if(u.has(sb)&&!x.subs.includes(sb)) x.subs.push(sb); }
    st.catAlias={}; st.subAlias={}; st.catDel=[]; st.catsV=CATS_V; await saveSettings(); render(); toast('Categorias repostas'); });
  on('.cdel','click',async e=>{ const c=st.cats[+e.target.closest('[data-ci]').dataset.ci]; if(e.target.dataset.sure!=='1'){ e.target.dataset.sure='1'; e.target.textContent='Confirmar? (move para Outros)'; return; }
    eachRef(r=>{ if(r.category===c.name){ r.category=OUT; r.sub=NOCAT; } }); for(const o of origCats(c.name)) if(!st.catDel.includes(o)) st.catDel.push(o); TG.renameCat(st,c.name,null); OR.renameCat(st,c.name,null); st.cats.splice(st.cats.indexOf(c),1); await saveSettings(); render(); });
  on('.sadd-b','click',async e=>{ const card=e.target.closest('[data-ci]'), c=st.cats[+card.dataset.ci], n=card.querySelector('.sadd').value.trim(); if(!n||c.subs.includes(n)) return toast('Subcategoria vazia ou já existe'); c.subs.push(n); await saveSettings(); render(); });
  on('.sn','change',async e=>{ const c=st.cats[+e.target.closest('[data-ci]').dataset.ci], k=+e.target.dataset.k, old=c.subs[k], n=e.target.value.trim(); if(n===old) return; if(!n||c.subs.includes(n)){ toast('Nome inválido ou já existe'); return render(); }
    eachRef(r=>{ if(r.category===c.name&&r.sub===old) r.sub=n; });
    for(const oc of origCats(c.name)){ let hit=false; for(const key of Object.keys(st.subAlias)) if(key.startsWith(oc+SEP)&&st.subAlias[key]===old){ st.subAlias[key]=n; hit=true; } if(!hit) st.subAlias[oc+SEP+old]=n; }
    TG.renameSub(st,c.name,old,n); OR.renameSub(st,c.name,old,n); c.subs[k]=n; await saveSettings(); render(); });
  on('.sdel','click',async e=>{ const c=st.cats[+e.target.closest('[data-ci]').dataset.ci], k=+e.target.dataset.k, old=c.subs[k];
    eachRef(r=>{ if(r.category===c.name&&r.sub===old) r.sub=''; });
    for(const oc of origCats(c.name)){ let hit=false; for(const key of Object.keys(st.subAlias)) if(key.startsWith(oc+SEP)&&st.subAlias[key]===old){ st.subAlias[key]=''; hit=true; } if(!hit) st.subAlias[oc+SEP+old]=''; }
    TG.renameSub(st,c.name,old,''); OR.renameSub(st,c.name,old,''); c.subs.splice(k,1); await saveSettings(); render(); });
  // ordem das categorias (dentro do mesmo tipo) e das subcategorias
  const cI=e=>+e.currentTarget.closest('[data-ci]').dataset.ci, mvC=d=>async e=>{ const i=cI(e), j=catNb(i,d); if(j<0) return; [st.cats[i],st.cats[j]]=[st.cats[j],st.cats[i]]; await saveSettings(); render(); };
  on('.cup','click',mvC(-1)); on('.cdn','click',mvC(1));
  const mvS=d=>async e=>{ if(TG.move(st.cats[cI(e)].subs,+e.currentTarget.dataset.k,d)){ await saveSettings(); render(); } };
  on('.sup','click',mvS(-1)); on('.sdn','click',mvS(1));
}
//__BOOT__
// aparência: guarda na conta quando muda (no cabeçalho ou em Definições) e redesenha
let uiSaveT=null;
window.addEventListener('mealheiro-ui',e=>{ S.settings.ui=e.detail; try{ render(); }catch(_){} clearTimeout(uiSaveT); uiSaveT=setTimeout(()=>{ saveSettings(); },400); });
window.addEventListener('mealheiro-ui-sys',()=>{ try{ render(); }catch(_){} });
try{ const u=JSON.parse(localStorage.getItem('fp_ui')||'null'); if(u){ if(u.ser) Object.assign(S.ser,u.ser); if(u.sort&&u.sort.k) S.sort=u.sort; if(GRANW[u.gran]) S.gran=u.gran; if(['sub','cat','tot'].includes(u.det)) S.det=u.det; if(typeof u.by==='string') S.by=u.by; if(Array.isArray(u.hid)) S.hid=new Set(u.hid); if(typeof u.segOpen==='boolean') S.segOpen=u.segOpen; if(typeof u.lastInv==='boolean') S.lastInv=u.lastInv; } }catch(_){}
if(!fromHash()) history.replaceState(null,'',hashOf());
(async()=>{
  const safe=()=>{ try{ render(); }catch(e){ $('#main').innerHTML='<div class="warn">Erro ao desenhar a página: '+esc(e&&e.stack||e)+'</div>'; } };
  let done=false; const timer=setTimeout(()=>{ if(!done){ S.log.unshift({ok:false,msg:'O servidor está lento a responder; a mostrar já a app e a continuar a tentar…',at:new Date().toLocaleTimeString('pt-PT')}); safe(); } },5000);
  try{ await initDb(); }catch(e){ S.dbOk=false; S.log.unshift({ok:false,msg:'Erro ao ler os dados do servidor: '+(e&&e.message||e),at:''}); }
  done=true; clearTimeout(timer); safe(); if(S.dbOk) toApp({t:'pronto'});
})();
})();
