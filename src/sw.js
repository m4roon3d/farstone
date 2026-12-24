/* App shell opens offline; map pieces already seen are kept, newest first, up to a limit. */
const SHELL='shell-__VERSION__', MAP='map-v1', LIMIT=2500;
self.addEventListener('install',e=>{ e.waitUntil(caches.open(SHELL).then(c=>c.addAll(['./','manifest.webmanifest','icon-192.png'])).then(()=>self.skipWaiting())); });
self.addEventListener('activate',e=>{ e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('shell-')&&n!==SHELL).map(n=>caches.delete(n)))).then(()=>self.clients.claim())); });
let n=0; async function keep(req,res) { const c=await caches.open(MAP); await c.put(req,res); if (++n%100===0) { const k=await c.keys(); await Promise.all(k.slice(0,Math.max(0,k.length-LIMIT)).map(x=>c.delete(x))); } }
self.addEventListener('fetch',e=>{ const q=e.request; if (q.method!=='GET') return; const u=new URL(q.url);
  if (q.mode==='navigate') return e.respondWith(fetch(q).then(r=>{ if (r.ok) { const k=r.clone(); e.waitUntil(caches.open(SHELL).then(c=>c.put('./',k))); } return r; }).catch(()=>caches.match('./')));
  const own=u.origin===self.location.origin&&/\/(search\.js|map-worker\.mjs|data\/|lettering\/)/.test(u.pathname); const fixed=(own&&u.search.startsWith('?v='))||/(^|\.)(jsdelivr\.net|gstatic\.com)$/.test(u.hostname)||(u.hostname==='tiles.openfreemap.org'&&/\.pbf$/.test(u.pathname)), fresh=own||u.href==='https://tiles.openfreemap.org/planet'||u.hostname==='fonts.googleapis.com';
  if (fixed) e.respondWith(caches.match(q).then(h=>h||fetch(q).then(r=>{ if (r.ok) e.waitUntil(keep(q,r.clone())); return r; })));
  else if (fresh) e.respondWith(fetch(q).then(r=>{ if (r.ok||r.type==='opaque') e.waitUntil(keep(q,r.clone())); return r; }).catch(()=>caches.match(q)));
});
