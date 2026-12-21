// IndexedDB storage. Everything lives on this device only.
// Two stores: "records" (small JSON entries) and "blobs" (full-size photos).
const NAME = 'bloom', VER = 1;
let dbp = null;
const mem = { records: new Map(), blobs: new Map() };
let useMem = false;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (!self.indexedDB) return rej(new Error('IndexedDB unavailable'));
    const r = indexedDB.open(NAME, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('records')) d.createObjectStore('records', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function run(store, mode, fn) {
  if (!useMem) {
    try {
      const d = await open();
      return await new Promise((res, rej) => {
        const t = d.transaction(store, mode);
        const req = fn(t.objectStore(store));
        t.oncomplete = () => res(req ? req.result : undefined);
        t.onerror = () => rej(t.error);
        t.onabort = () => rej(t.error);
      });
    } catch (e) {
      console.warn('Storage fell back to memory:', e);
      useMem = true;
    }
  }
  return null;
}

export const DB = {
  get persistent() { return !useMem; },
  async all(store) {
    const r = await run(store, 'readonly', s => s.getAll());
    return useMem ? [...mem[store].values()] : (r || []);
  },
  async get(store, id) {
    const r = await run(store, 'readonly', s => s.get(id));
    return useMem ? mem[store].get(id) : r;
  },
  async put(store, v) {
    await run(store, 'readwrite', s => s.put(v));
    if (useMem) mem[store].set(v.id, v);
  },
  async del(store, id) {
    await run(store, 'readwrite', s => s.delete(id));
    if (useMem) mem[store].delete(id);
  },
  async clear(store) {
    await run(store, 'readwrite', s => s.clear());
    if (useMem) mem[store].clear();
  }
};
