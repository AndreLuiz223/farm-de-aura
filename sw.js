/* Deixa o app abrir rápido e instalável. Sempre tenta a versão nova primeiro. */
const CACHE='farm-aura-v2';
const SHELL=['./','index.html','config.js','sync.js','manifest.webmanifest','icon-192.png','icon-512.png','https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).catch(()=>{}));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x)))));self.clients.claim()});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.hostname.endsWith('google.com')||u.hostname.endsWith('googleusercontent.com'))return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok&&(u.origin===location.origin||u.hostname==='cdn.jsdelivr.net')){const cp=r.clone();caches.open(CACHE).then(c=>c.put(e.request,cp))}return r}).catch(()=>caches.match(e.request)))});
self.addEventListener('push',e=>{e.waitUntil(self.registration.showNotification('Farm de Aura',{body:'Ainda dá tempo de farmar aura hoje! Marca pelo menos uma tarefa antes de dormir.',icon:'icon-192.png',badge:'icon-192.png',tag:'lembrete',lang:'pt-BR'}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{for(const c of l)if('focus' in c)return c.focus();return clients.openWindow('./')}))});
