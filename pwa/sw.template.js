const CACHE='bulbulks-shell-__BUILD_VERSION__';const ROOT='/';const assets=['/manifest.webmanifest','/icons/icon-192.png','/icons/icon-512.png','/icons/icon-180.png','/icons/maskable-512.png'];
const same=u=>u.origin===self.location.origin;
const isStatic=u=>same(u)&&u.pathname.startsWith('/_next/static/')&&[...u.searchParams.keys()].every(k=>k==='dpl'||k==='v');
const publicAsset=u=>isStatic(u)||same(u)&&assets.includes(u.pathname)&&!u.search;
async function storeAsset(c,u){const r=await fetch(u,{credentials:'omit',cache:'reload'});if(!r.ok||r.redirected)throw Error('Asset unavailable');await c.put(u,r.clone());return r}
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(CACHE);const root=await fetch(ROOT,{credentials:'omit',cache:'reload',headers:{Accept:'text/html'}});if(!root.ok||root.redirected||!(root.headers.get('content-type')||'').includes('text/html'))throw Error('Shell unavailable');const html=await root.clone().text();if(!html.includes('bulbulks-public-shell'))throw Error('Invalid public shell');const urls=new Set(assets.map(a=>new URL(a,self.location.origin).href));for(const m of html.matchAll(/(?:src|href)="([^"]+)"/g)){const u=new URL(m[1].replace(/&amp;/g,'&'),self.location.origin);if(isStatic(u))urls.add(u.href)}if(![...urls].some(x=>x.includes('/_next/static/')&&new URL(x).pathname.endsWith('.js')))throw Error('Missing app assets');await Promise.all([...urls].map(async u=>{const r=await storeAsset(c,u);if(new URL(u).pathname.endsWith('.css')){const css=await r.text();await Promise.all([...css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map(async m=>{const f=new URL(m[1],u);if(isStatic(f))await storeAsset(c,f.href)}))}}));await c.put(ROOT,root)})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('bulbulks-shell-')&&key!==CACHE)await caches.delete(key);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{const req=e.request,u=new URL(req.url);if(req.method!=='GET'||!same(u))return;if(req.mode==='navigate'&&u.pathname==='/'&&!u.search){e.respondWith((async()=>{try{const response=await fetch(req,{signal:AbortSignal.timeout?AbortSignal.timeout(6000):undefined});if(response.ok)return response;throw Error('Network unavailable')}catch{const c=await caches.open(CACHE);return (await c.match(ROOT))||Response.error()}})());return}if(publicAsset(u)){e.respondWith((async()=>{const c=await caches.open(CACHE);const cached=await c.match(req,{ignoreVary:true});if(cached)return cached;const r=await fetch(req);if(r.ok&&!r.redirected&&r.type==='basic')await c.put(req,r.clone());return r})())}});

self.addEventListener('message',e=>{if(e.data?.type!=='WARM_ASSETS'||!Array.isArray(e.data.urls))return;const list=e.data.urls.slice(0,150).filter(s=>typeof s==='string').map(s=>{try{return new URL(s,self.location.origin)}catch{return null}}).filter(u=>u&&isStatic(u));e.waitUntil((async()=>{const c=await caches.open(CACHE);await Promise.allSettled(list.map(async u=>{if(!await c.match(u.href,{ignoreVary:true}))await storeAsset(c,u.href)}))})())});

// Only locally defined event types; never follow an arbitrary URL from push data.
self.addEventListener('push',event=>{
 let kind='weight';try{const k=event.data?.json()?.kind;if(['training','weight','activation'].includes(k))kind=k}catch{}
 const training=kind==='training',activation=kind==='activation';
 event.waitUntil(self.registration.showNotification(activation?'The Bulbulks':training?'Lembrete de treino':'Lembrete de peso',{body:activation?'Suas notificações foram ativadas':training?'Você tem um treino programado.':'Hora de registrar seu peso.',icon:'/icons/icon-192.png',tag:activation?'activation-confirmation':training?'training-reminder':'weight-reminder',data:{kind}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const kind=event.notification.data?.kind;
 if(!['weight','training','activation'].includes(kind))return;
 event.waitUntil((async()=>{
  const target=new URL(kind==='weight'?'/#peso/registrar':'/',self.location.origin).href;
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const client=windows.find(c=>{const u=new URL(c.url);return u.origin===self.location.origin&&u.pathname==='/'});
  if(client){try{const next=await client.navigate(target);if(next){await next.focus();return}}catch{}}
  await self.clients.openWindow(target);
 })());
});
