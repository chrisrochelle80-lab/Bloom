// Written by tools/stamp.mjs from tools/sw.template.js. Don't edit sw.js by hand.
// Bloom runs from one complete, checked copy of itself. A new version is downloaded in full beside
// the old one and only takes over once every file has arrived and matches its fingerprint.
const V = 'bloom-app-b8ea991dd3';
const FILES = {
  "app/app.css": "985cc1a15bf35e98",
  "app/app.js": "e081e1d3e3a08f21",
  "app/charts.js": "ddcba58838762546",
  "app/core.js": "6d53c035650d217d",
  "app/db.js": "2160e933568cb8f4",
  "app/font-license.txt": "15222412a95d7004",
  "app/font.woff2": "4c8b93f431d462c6",
  "app/forms.js": "e3641b41e86bf292",
  "app/lock.js": "d41437f81e45deba",
  "app/migrate.js": "cbc7d060a494a10c",
  "app/pages.js": "f65749d71466aa6f",
  "app/util.js": "edaf2736e9245bfb",
  "app/views.js": "b7b584dff7dd1ba1",
  "icons/apple-touch-icon.png": "bfca7e67f8cc4bad",
  "icons/icon-192.png": "399cd24f2c00ba37",
  "icons/icon-512.png": "58dd4050627af750",
  "index.html": "95c1cb833b735082",
  "manifest.webmanifest": "fdb83ea91d5e4fdf"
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
