import type { Entry } from './types';

/**
 * Local persistence. IndexedDB is the source of truth on each device; the server is a sync hub + backup.
 * Falls back to localStorage if IndexedDB is unavailable (some sandboxed iframes, private modes).
 */

const DB_NAME = 'mindlog';
const ENTRIES = 'entries';
const META = 'meta';
const FALLBACK_KEY = 'mindlog:fallback-db';

let dbPromise: Promise<IDBDatabase> | null = null;
let useFallback = typeof indexedDB === 'undefined';

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(ENTRIES)) db.createObjectStore(ENTRIES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
  return dbPromise;
}

function done(t: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

// ---- localStorage fallback ----
interface Fallback {
  entries: Record<string, Entry>;
  meta: Record<string, unknown>;
}
let fb: Fallback | null = null;
function fbGet(): Fallback {
  if (!fb) {
    try {
      fb = JSON.parse(localStorage.getItem(FALLBACK_KEY) || 'null');
    } catch {
      fb = null;
    }
    fb ??= { entries: {}, meta: {} };
  }
  return fb;
}
function fbSave() {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(fbGet()));
  } catch {
    /* storage full or blocked: keep in memory */
  }
}

async function withDb<T>(idb: (db: IDBDatabase) => Promise<T>, fallback: () => T): Promise<T> {
  if (!useFallback) {
    try {
      return await idb(await open());
    } catch (err) {
      console.warn('IndexedDB unavailable, using localStorage fallback', err);
      useFallback = true;
    }
  }
  return fallback();
}

export function loadAll(): Promise<Entry[]> {
  return withDb(
    (db) =>
      new Promise<Entry[]>((resolve, reject) => {
        const r = db.transaction(ENTRIES).objectStore(ENTRIES).getAll();
        r.onsuccess = () => resolve(r.result as Entry[]);
        r.onerror = () => reject(r.error);
      }),
    () => Object.values(fbGet().entries),
  );
}

export function putEntries(list: Entry[]): Promise<void> {
  if (!list.length) return Promise.resolve();
  return withDb(
    async (db) => {
      const t = db.transaction(ENTRIES, 'readwrite');
      const s = t.objectStore(ENTRIES);
      for (const e of list) s.put(e);
      await done(t);
    },
    () => {
      const f = fbGet();
      for (const e of list) f.entries[e.id] = e;
      fbSave();
    },
  );
}

export function deleteEntries(ids: string[]): Promise<void> {
  if (!ids.length) return Promise.resolve();
  return withDb(
    async (db) => {
      const t = db.transaction(ENTRIES, 'readwrite');
      for (const id of ids) t.objectStore(ENTRIES).delete(id);
      await done(t);
    },
    () => {
      const f = fbGet();
      for (const id of ids) delete f.entries[id];
      fbSave();
    },
  );
}

export function getMeta<T>(key: string): Promise<T | undefined> {
  return withDb(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const r = db.transaction(META).objectStore(META).get(key);
        r.onsuccess = () => resolve(r.result as T | undefined);
        r.onerror = () => reject(r.error);
      }),
    () => fbGet().meta[key] as T | undefined,
  );
}

export function setMeta(key: string, value: unknown): Promise<void> {
  return withDb(
    async (db) => {
      const t = db.transaction(META, 'readwrite');
      t.objectStore(META).put(value, key);
      await done(t);
    },
    () => {
      fbGet().meta[key] = value;
      fbSave();
    },
  );
}

export function clearAll(): Promise<void> {
  return withDb(
    async (db) => {
      const t = db.transaction([ENTRIES, META], 'readwrite');
      t.objectStore(ENTRIES).clear();
      t.objectStore(META).clear();
      await done(t);
    },
    () => {
      fb = { entries: {}, meta: {} };
      fbSave();
    },
  );
}
