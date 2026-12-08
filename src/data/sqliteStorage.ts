const IDB_NAME = 'netdesign_companion_db_v1';
const IDB_STORE = 'sqlite_files';
const IDB_KEY = 'primary_database';

export interface BinaryPersistenceAdapter {
  load(): Promise<Uint8Array | null>;
  save(bytes: Uint8Array): Promise<void>;
  clear(): Promise<void>;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export class IndexedDbPersistenceAdapter implements BinaryPersistenceAdapter {
  async load(): Promise<Uint8Array | null> {
    if (typeof indexedDB === 'undefined') {
      return null;
    }
    try {
      const db = await openIdb();
      return await new Promise<Uint8Array | null>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(IDB_KEY);
        req.onsuccess = () => {
          const val = req.result;
          if (val instanceof Uint8Array) {
            resolve(val);
          } else if (val instanceof ArrayBuffer) {
            resolve(new Uint8Array(val));
          } else {
            resolve(null);
          }
        };
        req.onerror = () => reject(req.error ?? new Error('Failed to read SQLite buffer'));
      });
    } catch {
      return null;
    }
  }

  async save(bytes: Uint8Array): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      return;
    }
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      // Store a clean copy so detached/shared buffers never fail structured cloning
      store.put(new Uint8Array(bytes), IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to persist SQLite buffer'));
    });
  }

  async clear(): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      return;
    }
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear SQLite buffer'));
    });
  }
}

export class MemoryPersistenceAdapter implements BinaryPersistenceAdapter {
  private buffer: Uint8Array | null = null;

  async load(): Promise<Uint8Array | null> {
    return this.buffer ? new Uint8Array(this.buffer) : null;
  }

  async save(bytes: Uint8Array): Promise<void> {
    this.buffer = new Uint8Array(bytes);
  }

  async clear(): Promise<void> {
    this.buffer = null;
  }
}
