// Written by tools/stamp.mjs from tools/sw.template.js. Don't edit sw.js by hand.
// Bloom runs from one complete, checked copy of itself. A new version is downloaded in full beside
// the old one and only takes over once every file has arrived and matches its fingerprint.
const V = 'bloom-app-6e44f66d74';
const FILES = {
  "app/app.css": "dcf63b1c07eb4a4b",
  "app/app.js": "53a66cbf892282b9",
  "app/backup.js": "cee999d3bcc792f4",
  "app/camera.js": "7f5beed754c4bf97",
  "app/care.js": "7292ea8d5b89b6c3",
  "app/charts.js": "7a0f4e80099b4e59",
  "app/core.js": "f20f201079d2b3ea",
  "app/db.js": "350bab99caba180a",
  "app/font-license.txt": "15222412a95d7004",
  "app/font.woff2": "4c8b93f431d462c6",
  "app/forms.js": "0799832e8caed330",
  "app/goals.js": "e6420420cb7c4e1b",
  "app/lock.js": "d41437f81e45deba",
  "app/migrate.js": "6cd07c2eb5acb655",
  "app/pages.js": "2a91ebda0f5cb24e",
  "app/pdf.js": "bf785ccaba7aedb6",
  "app/recap.js": "49c1672337dc8515",
  "app/regrow.js": "08984c7551904931",
  "app/summary.js": "f59eeb2286b64ff1",
  "app/util.js": "286b8a07bd1ea7dd",
  "app/views.js": "d269dff24dcb6e00",
  "app/voice.js": "1862ebe9f814f9de",
  "icons/apple-touch-icon.png": "1689da997b9e17fc",
  "icons/icon-192.png": "3080dde291e330d1",
  "icons/icon-512.png": "5d0ae0a8f3d900ec",
  "index.html": "27ad99b5d21793ea",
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
