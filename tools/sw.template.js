// Written by tools/stamp.mjs from tools/sw.template.js. Don't edit sw.js by hand.
// Bloom runs from one complete, checked copy of itself. A new version is downloaded in full beside
// the old one and only takes over once every file has arrived and matches its fingerprint.
const V = 'bloom-app-__VERSION__';
const FILES = __FILES__;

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
