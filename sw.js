// Written by tools/stamp.mjs from tools/sw.template.js. Don't edit sw.js by hand.
// Bloom runs from one complete, checked copy of itself. A new version is downloaded in full beside
// the old one and only takes over once every file has arrived and matches its fingerprint.
const V = 'bloom-app-1123e6efe7';
const FILES = {
  "app/app.css": "a93d8b3c3eb5ed40",
  "app/app.js": "db9f7cab47cd4793",
  "app/backup.js": "132d947fcacaa367",
  "app/camera.js": "7f5beed754c4bf97",
  "app/care.js": "c492fce8effc57e3",
  "app/changes.js": "f286597d422c4ba9",
  "app/charts.js": "84a2bd0e94c48581",
  "app/core.js": "820899e07d813fb1",
  "app/db.js": "350bab99caba180a",
  "app/font-license.txt": "15222412a95d7004",
  "app/font.woff2": "4c8b93f431d462c6",
  "app/forms.js": "fdc9e3fc4701e23b",
  "app/goals.js": "2c5a7f876ed9dfa3",
  "app/lock.js": "d41437f81e45deba",
  "app/migrate.js": "6cd07c2eb5acb655",
  "app/pages.js": "9632bb369500c693",
  "app/papers.js": "d96dd554272dc62a",
  "app/pdf.js": "bf785ccaba7aedb6",
  "app/pitch.js": "bc4692d1f854d0b6",
  "app/recap.js": "09613dce7a5a90e5",
  "app/regrow.js": "87760fca5e5cb9a7",
  "app/remind.js": "6707c8abb734322f",
  "app/summary.js": "e55fd2abe0cf2deb",
  "app/track.js": "bcc3d99584113c74",
  "app/util.js": "606aceb554c88e23",
  "app/views.js": "00ad3e36771a9295",
  "app/voice.js": "f70f8b3df26444ad",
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
