// Written by tools/stamp.mjs from tools/sw.template.js. Don't edit sw.js by hand.
// Bloom runs from one complete, checked copy of itself. A new version is downloaded in full beside
// the old one and only takes over once every file has arrived and matches its fingerprint.
const V = 'bloom-app-e1830be3af';
const FILES = {
  "app/app.css": "e46e998b9a77ccc6",
  "app/app.js": "894b195bd0494d2f",
  "app/away.js": "e7244b6a7b60ed70",
  "app/backup.js": "da7cb880829c33f2",
  "app/camera.js": "7f5beed754c4bf97",
  "app/care.js": "1ea61ea7ab9dc569",
  "app/changes.js": "134e403c744d3618",
  "app/charts.js": "18d1236ce9a853f8",
  "app/core.js": "264fcd60b8ab7acb",
  "app/db.js": "350bab99caba180a",
  "app/font-license.txt": "15222412a95d7004",
  "app/font.woff2": "4c8b93f431d462c6",
  "app/forms.js": "9f8eb83cd080ab7b",
  "app/goals.js": "47f5ce31b7afc87b",
  "app/lock.js": "a1f54e05fbed818b",
  "app/migrate.js": "6cd07c2eb5acb655",
  "app/month.js": "e98b182cc06ef887",
  "app/pages.js": "6a2a8c31edbfb942",
  "app/papers.js": "d96dd554272dc62a",
  "app/pdf.js": "bf785ccaba7aedb6",
  "app/pitch.js": "bed2ed8007d3251b",
  "app/recap.js": "274e1d6eabdb2b4d",
  "app/regrow.js": "249884bba19e2d28",
  "app/remind.js": "6707c8abb734322f",
  "app/resonance.js": "86854935c914e38c",
  "app/shot.js": "624e320d78ddf172",
  "app/sound.js": "ae053913f53bbeb1",
  "app/summary.js": "044fd4281e0da6e9",
  "app/track.js": "afaa72f81c230c22",
  "app/trends.js": "d4717a33bb4eddc0",
  "app/util.js": "c28cbd09d765effb",
  "app/views.js": "2635b47077d78fa2",
  "app/visit.js": "6ef36115ae022ef3",
  "app/voice.js": "3edf0a9237a431c9",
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
