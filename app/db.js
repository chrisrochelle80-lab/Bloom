// IndexedDB storage. Everything lives on this device only.
// Two stores: "records" (small JSON entries) and "blobs" (full-size photos).
//
// Rules this file keeps:
//  - A write either reaches the disk or throws. It never pretends.
//  - iPhone can drop the database connection while an app is in the background,
//    so a failed operation reopens the connection and tries again.
//  - Related changes go through write() and land together or not at all.
const NAME = 'bloom', VER = 1;
let dbp = null;
const wait = ms => new Promise(r => setTimeout(r, ms));

function open() {
  if (dbp) return dbp;
  const p = new Promise((res, rej) => {
    const r = indexedDB.open(NAME, VER);
    const slow = setTimeout(() => rej(new Error('Storage did not respond')), 6000);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of ['records', 'blobs']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
    };
    r.onsuccess = () => {
      clearTimeout(slow);
      const d = r.result, reset = () => { if (dbp === p) dbp = null; };
      d.onclose = reset;
      d.onversionchange = () => { d.close(); reset(); };
      res(d);
    };
    r.onerror = () => { clearTimeout(slow); rej(r.error); };
  });
  dbp = p;
  p.catch(() => { if (dbp === p) dbp = null; });
  return p;
}

// Run fn(store) in one transaction. Resolves only once the data is committed.
async function tx(mode, fn) {
  let last;
  for (const pause of [0, 50, 250, 800]) {
    if (pause) await wait(pause);
    try {
      const d = await open();
      return await new Promise((res, rej) => {
        const t = d.transaction(['records', 'blobs'], mode, { durability: 'strict' });
        let req;
        t.oncomplete = () => res(req?.result);
        t.onerror = t.onabort = () => rej(t.error || new Error('Storage error'));
        try { req = fn(s => t.objectStore(s)); } catch (e) { rej(e); try { t.abort(); } catch { } }
      });
    } catch (e) {
      last = e;
      if (e?.name === 'QuotaExceededError' || e?.name === 'DataCloneError') break; // trying again won't help
      const old = dbp; dbp = null;
      old?.then(d => d.close()).catch(() => { });
    }
  }
  throw last;
}

export const DB = {
  all: async store => (await tx('readonly', s => s(store).getAll())) || [],
  get: (store, id) => tx('readonly', s => s(store).get(id)),
  keys: async store => (await tx('readonly', s => s(store).getAllKeys())) || [],
  // One all-or-nothing change across both stores. clear empties them first (or 'records' for just the entries).
  write: ({ put = [], del = [], putBlobs = [], delBlobs = [], clear = false }) => tx('readwrite', s => {
    if (clear) s('records').clear();
    if (clear === true) s('blobs').clear();
    for (const r of put) s('records').put(r);
    for (const i of del) s('records').delete(i);
    for (const b of putBlobs) s('blobs').put(b);
    for (const i of delBlobs) s('blobs').delete(i);
  })
};
