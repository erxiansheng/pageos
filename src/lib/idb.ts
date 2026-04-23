/**
 * Minimal IndexedDB wrapper for caching filesystem metadata locally.
 * Used to make PageOS feel instantaneous on boot and to support offline-style sync.
 *
 * Stores:
 *   - `dirs`: keyPath = "path"           ⇒ { path, items: FSMeta[], updatedAt }
 *   - `kv`:   keyPath = "key"            ⇒ generic kv (settings cache, last sync time, …)
 */
import type { FSMeta } from '@/types/fs.types';

const DB_NAME = 'pageos';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('dirs')) db.createObjectStore('dirs', { keyPath: 'path' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T = unknown>(store: 'dirs' | 'kv', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDB().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const s = t.objectStore(store);
        let result: T | undefined;
        const r = fn(s);
        if (r) r.onsuccess = () => { result = r.result as T; };
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

export const idb = {
  /** Get cached directory listing. */
  async getDir(path: string): Promise<FSMeta[] | null> {
    try {
      const v = await tx<{ path: string; items: FSMeta[]; updatedAt: number } | undefined>(
        'dirs', 'readonly', (s) => s.get(path) as IDBRequest<{ path: string; items: FSMeta[]; updatedAt: number } | undefined>,
      );
      return v?.items ?? null;
    } catch { return null; }
  },

  /** Persist a directory listing. */
  async setDir(path: string, items: FSMeta[]): Promise<void> {
    try {
      await tx('dirs', 'readwrite', (s) => s.put({ path, items, updatedAt: Date.now() }));
    } catch { /* ignore quota / private mode errors */ }
  },

  async listDirs(): Promise<{ path: string; items: FSMeta[] }[]> {
    try {
      return (await tx<{ path: string; items: FSMeta[] }[]>('dirs', 'readonly', (s) => s.getAll() as IDBRequest)) ?? [];
    } catch { return []; }
  },

  async deleteDir(path: string): Promise<void> {
    try { await tx('dirs', 'readwrite', (s) => s.delete(path)); } catch { /* ignore */ }
  },

  async clearDirs(): Promise<void> {
    try { await tx('dirs', 'readwrite', (s) => s.clear()); } catch { /* ignore */ }
  },

  async getKV<T = unknown>(key: string): Promise<T | null> {
    try {
      const v = await tx<{ key: string; value: T } | undefined>('kv', 'readonly', (s) => s.get(key) as IDBRequest);
      return v?.value ?? null;
    } catch { return null; }
  },

  async setKV<T = unknown>(key: string, value: T): Promise<void> {
    try { await tx('kv', 'readwrite', (s) => s.put({ key, value })); } catch { /* ignore */ }
  },
};
