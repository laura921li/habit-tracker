// Minimal IndexedDB wrapper. Everything lives on the device.

export const STORES = ['sections', 'habits', 'versions', 'entries', 'meta'];
const DB_NAME = 'habit-tracker';
const DB_VERSION = 1;
let dbp;

function open() {
  dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const s of STORES) {
        if (!db.objectStoreNames.contains(s)) {
          db.createObjectStore(s, { keyPath: s === 'meta' ? 'key' : 'id' });
        }
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}

const settle = (t) => new Promise((resolve, reject) => {
  t.oncomplete = () => resolve();
  t.onerror = () => reject(t.error);
  t.onabort = () => reject(t.error);
});

export async function getAll(store) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const r = db.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function putMany(store, values) {
  const db = await open();
  const t = db.transaction(store, 'readwrite');
  for (const v of values) t.objectStore(store).put(v);
  return settle(t);
}
export const put = (store, value) => putMany(store, [value]);

export async function delMany(store, ids) {
  const db = await open();
  const t = db.transaction(store, 'readwrite');
  for (const id of ids) t.objectStore(store).delete(id);
  return settle(t);
}
export const del = (store, id) => delMany(store, [id]);

/** Wipe every store and load `data` in a single transaction (used by import). */
export async function replaceAll(data) {
  const db = await open();
  const t = db.transaction(STORES, 'readwrite');
  for (const s of STORES) {
    const os = t.objectStore(s);
    os.clear();
    for (const v of data[s] || []) os.put(v);
  }
  return settle(t);
}
