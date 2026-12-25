// Avisos no browser, mesmo com a página fechada. Não guarda nada nem mexe nos pedidos da página.
self.addEventListener('push',e=>{
  let m={}; try{ m=e.data.json(); }catch(_){ /* sem dados mostra só o nome */ }
  e.waitUntil(self.registration.showNotification(m.title||'Mealheiro',{body:m.body||'',icon:'icon-192.png',tag:m.tag||undefined,data:{path:m.path||''}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close(); const p=(e.notification.data||{}).path||'', url=self.registration.scope+(p?'#'+p:'');
  e.waitUntil((async()=>{ const L=await self.clients.matchAll({type:'window',includeUncontrolled:true}), w=L.find(c=>c.url.startsWith(self.registration.scope));
    if(w) try{ await w.focus(); return void await w.navigate(url); }catch(_){ /* abre outra */ } await self.clients.openWindow(url); })());
});
