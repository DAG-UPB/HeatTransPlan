/** Where the scenarios stay over a reload: the browser's IndexedDB. A
 *  scenario holds its full optimisation results (about 1 MB); localStorage
 *  has about 5 MB for the whole site and the project with its site plans
 *  lives there, so the scenarios must not take that room from it.
 *
 *  Written once changes pause (a dragged slider is one write) and when the
 *  page is left. Without IndexedDB (private windows of some browsers, the
 *  tests) the scenarios simply live in the page, as before. Nothing of it
 *  leaves the browser. */

import type { PersistStorage, StorageValue } from 'zustand/middleware';

const DB = 'heattransplan';
const STORE = 'kv';

let db: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (db) return db;
  db = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return db;
}

async function run<T>(
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
  const d = await open();
  if (!d) return null;
  return new Promise((resolve) => {
    try {
      const req = op(d.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      // Full or blocked: the scenarios still live in the page.
      resolve(null);
    }
  });
}

export function deferredIdbStorage<S>(delay = 500): PersistStorage<S> {
  let pending: { name: string; value: StorageValue<S> } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    if (!pending) return;
    const { name, value } = pending;
    pending = null;
    void run('readwrite', (st) => st.put(value, name));
  };
  if (typeof window !== 'undefined') window.addEventListener('pagehide', flush);
  return {
    getItem: async (name) => (await run<StorageValue<S>>('readonly', (st) => st.get(name))) ?? null,
    setItem: (name, value) => {
      pending = { name, value };
      clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
    removeItem: async (name) => {
      pending = null;
      clearTimeout(timer);
      await run('readwrite', (st) => st.delete(name));
    },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const scenarioStorage = deferredIdbStorage<any>();
