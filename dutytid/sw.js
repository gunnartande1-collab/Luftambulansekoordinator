const CACHE = "opsix-dutytid-v0.7.1";
const FILES=["./","./index.html","./style.css","./app.js","./regler.js","./tid.js","./historikk.js","./varsler.js","./manifest.json","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable.png","./icons/opsix-logo.png","./icons/apple-touch-icon.png"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("opsix-dutytid-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{
  const req=e.request,url=new URL(req.url);
  if(req.method!=="GET"||url.origin!==location.origin||!url.href.startsWith(self.registration.scope))return;
  e.respondWith(fetch(req).then(async response=>{
    if(response.ok && (req.mode==="navigate"||FILES.some(f=>new URL(f,self.registration.scope).href===url.href))){
      const c=await caches.open(CACHE);await c.put(req,response.clone());
    }
    return response;
  }).catch(async()=>{const c=await caches.open(CACHE);return (await c.match(req))||(req.mode==="navigate"?await c.match("./index.html"):undefined)||Response.error();}));
});

self.addEventListener("notificationclick",event=>{
  event.notification.close();
  event.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(async clients=>{
    const app=clients.find(c=>c.url.startsWith(self.registration.scope));
    if(app)return app.focus();
    if(self.clients.openWindow)return self.clients.openWindow(self.registration.scope);
  }));
});