// Written by tools/stamp.mjs from tools/sw.template.js. Don't edit sw.js by hand.
// Bloom runs from one complete, checked copy of itself. A new version is downloaded in full beside
// the old one and only takes over once every file has arrived and matches its fingerprint.
const V = 'bloom-app-d8b0c7a3cd';
const FILES = {
  "app/app.css": "12d6f25754f08d73",
  "app/app.js": "614b6ec2a8c7f06b",
  "app/away.js": "66415693b47e11db",
  "app/backup.js": "da7cb880829c33f2",
  "app/camera.js": "7f5beed754c4bf97",
  "app/care.js": "1ea61ea7ab9dc569",
  "app/changes.js": "134e403c744d3618",
  "app/charts.js": "18d1236ce9a853f8",
  "app/core.js": "fa1225030dcf0299",
  "app/day.js": "d87330a82af66057",
  "app/db.js": "350bab99caba180a",
  "app/font-license.txt": "15222412a95d7004",
  "app/font.woff2": "4c8b93f431d462c6",
  "app/forms.js": "246e5c315f878cda",
  "app/goals.js": "138f6e8f154b3f6c",
  "app/lock.js": "a1f54e05fbed818b",
  "app/migrate.js": "6cd07c2eb5acb655",
  "app/month.js": "75017c89b48eef74",
  "app/pages.js": "6a2a8c31edbfb942",
  "app/papers.js": "d96dd554272dc62a",
  "app/pdf.js": "bf785ccaba7aedb6",
  "app/pitch.js": "bed2ed8007d3251b",
  "app/recap.js": "74dfcda89e483f06",
  "app/regrow.js": "0ca20045c44dc2e9",
  "app/remind.js": "6707c8abb734322f",
  "app/resonance.js": "86854935c914e38c",
  "app/shot.js": "06483de951d3a7eb",
  "app/sound.js": "ae053913f53bbeb1",
  "app/summary.js": "6092aa7251ae2fe0",
  "app/track.js": "afaa72f81c230c22",
  "app/trends.js": "c4c2b4b71a2628e6",
  "app/util.js": "c28cbd09d765effb",
  "app/views.js": "65d05ec30736cef2",
  "app/visit.js": "2254715d29b29dd3",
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
