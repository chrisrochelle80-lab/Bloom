// Written by tools/stamp.mjs from tools/sw.template.js. Don't edit sw.js by hand.
// Bloom runs from one complete, checked copy of itself. A new version is downloaded in full beside
// the old one and only takes over once every file has arrived and matches its fingerprint.
const V = 'bloom-app-ecf8050751';
const FILES = {
  "app/app.css": "fea9d3f940ef2efc",
  "app/app.js": "226580c389b06ce1",
  "app/charts.js": "8b68179d61b51130",
  "app/core.js": "05592f9fa2528abb",
  "app/db.js": "2160e933568cb8f4",
  "app/font-license.txt": "15222412a95d7004",
  "app/font.woff2": "4c8b93f431d462c6",
  "app/forms.js": "35b815e62544a70b",
  "app/lock.js": "d41437f81e45deba",
  "app/migrate.js": "cbc7d060a494a10c",
  "app/pages.js": "13b583ca2ed15906",
  "app/util.js": "286b8a07bd1ea7dd",
  "app/views.js": "2255f3744833166f",
  "icons/apple-touch-icon.png": "1689da997b9e17fc",
  "icons/icon-192.png": "3080dde291e330d1",
  "icons/icon-512.png": "5d0ae0a8f3d900ec",
  "index.html": "4fe2b3e3eddbab6d",
  "manifest.webmanifest": "a571afb9ac046892"
};

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(V);
  await Promise.all(Object.entries(FILES).map(async ([f, want]) => {
    const r = await fetch(`${f}?v=${want}`, { cache: 'reload' });
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    const buf = await r.arrayBuffer();
    const got = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
    if (got !== want) throw new Error(`${f} hasn't finished publishing yet`);
    await c.put(f, new Response(buf, { headers: { 'content-type': r.headers.get('content-type') || '' } }));
  }));
  // The first releases replaced files one by one, which could leave a mix. Take over from those at once.
  if ((await caches.keys()).some(k => k.startsWith('bloom-v'))) await self.skipWaiting();
})().catch(async err => { await caches.delete(V); throw err; })));

self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== V && k.startsWith('bloom-')) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? 'index.html' : url.href.split(/[?#]/)[0];
  e.respondWith(caches.open(V).then(c => c.match(key)).then(hit => hit || fetch(e.request)));
});
