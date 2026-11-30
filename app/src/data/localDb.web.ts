import { NotesError, type LocalDb, type NotesErrorCode, type StoreName, type TxGot, type TxRead, type TxWrite } from './notes';

const STORES: StoreName[] = ['books', 'items', 'meta'];
let connection: Promise<IDBDatabase> | null = null;

function toNotesError(cause: unknown, fallback: NotesErrorCode = 'write_failed'): NotesError {
  if (cause instanceof NotesError) return cause;
  const quota = cause instanceof Error && cause.name === 'QuotaExceededError';
  return new NotesError(quota && fallback !== 'unavailable' ? 'quota' : fallback, undefined, cause);
}

function openDb(): Promise<IDBDatabase> {
  if (connection) return connection;
  connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('collage-notes', 1);
    request.onupgradeneeded = (event) => {
      if (event.oldVersion < 1) {
        const db = request.result;
        db.createObjectStore('books', { keyPath: 'id' });
        db.createObjectStore('items', { keyPath: 'id' });
        db.createObjectStore('meta');
      }
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      request.onsuccess = () => request.result.close();
      reject(new NotesError('unavailable'));
    };
    request.onsuccess = () => {
      const db = request.result;
      const invalidate = () => {
        db.close();
        connection = null;
      };
      db.onversionchange = invalidate;
      db.onclose = invalidate;
      resolve(db);
    };
  }).catch((cause: unknown) => {
    connection = null;
    throw toNotesError(cause, 'unavailable');
  });
  return connection;
}

function writeRows(tx: IDBTransaction, write: TxWrite) {
  for (const name of ['books', 'items'] as const) {
    for (const row of write[name] ?? []) tx.objectStore(name).put(row);
  }
  for (const [key, value] of Object.entries(write.meta ?? {})) tx.objectStore('meta').put(value, key);
}

async function run<R>(
  stores: StoreName[],
  mode: IDBTransactionMode,
  read: TxRead,
  decide: (got: TxGot) => { write: TxWrite; result: R },
): Promise<R> {
  const db = await openDb();
  return new Promise<R>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const got: TxGot = { books: [], items: [], meta: Object.create(null) };
    let pending = 0;
    let result: R;
    let failure: unknown;

    function abort(cause: unknown) {
      failure = cause;
      tx.abort();
    }

    function apply() {
      try {
        const decision = decide(got);
        result = decision.result;
        writeRows(tx, decision.write);
      } catch (cause) {
        abort(cause);
      }
    }

    function collect<T>(request: IDBRequest<T>, receive: (value: T) => void) {
      pending++;
      request.onsuccess = () => {
        receive(request.result);
        // Enqueue writes in the final read callback while the transaction is active.
        if (--pending === 0) apply();
      };
    }

    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(toNotesError(failure ?? tx.error));
    tx.onerror = (event) => { failure ??= event.target instanceof IDBRequest ? event.target.error : tx.error; };

    try {
      for (const name of ['books', 'items'] as const) {
        const keys = read[name];
        if (!keys) continue;
        const store = tx.objectStore(name);
        const rows = got[name];
        if (keys === 'all') collect(store.getAll(), (values) => {
          for (const value of values) rows.push(value);
        });
        else for (const key of keys) collect(store.get(key), (value) => { if (value !== undefined) rows.push(value); });
      }
      if (mode === 'readonly') {
        const meta = tx.objectStore('meta');
        const keys = meta.getAllKeys();
        collect(meta.getAll(), (values) => {
          keys.result.forEach((key, index) => {
            if (typeof key === 'string') got.meta[key] = values[index];
          });
        });
      } else {
        for (const key of read.meta ?? []) {
          collect(tx.objectStore('meta').getAll(key, 1), (values) => {
            if (values.length) got.meta[key] = values[0];
          });
        }
      }
      if (pending === 0) apply();
    } catch (cause) {
      abort(cause);
    }
  }).catch((cause: unknown) => { throw toNotesError(cause); });
}

export const localDb: LocalDb = {
  async open() { await openDb(); },
  loadAll() {
    return run(STORES, 'readonly', { books: 'all', items: 'all' },
      (result) => ({ write: {}, result }));
  },
  transact(stores, read, decide) { return run(stores, 'readwrite', read, decide); },
  requestPersist() {
    // Persistence is optional and cannot affect an already committed write.
    void Promise.resolve().then(() => navigator.storage?.persist?.()).catch(() => undefined);
  },
};
