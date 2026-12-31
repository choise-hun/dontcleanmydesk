import type { LocalDb, StoredFile, StoreName, TxGot, TxRead, TxWrite } from './notes';
import { NotesError, type NotesErrorCode } from './notesError';

// files(blob)는 초기 로드에서 읽지 않는다(D24).
const LOAD_STORES: StoreName[] = ['books', 'items', 'attachments', 'collageStates', 'meta'];
const ROW_STORES = ['books', 'items', 'attachments', 'collageStates'] as const;
let connection: Promise<IDBDatabase> | null = null;

function toNotesError(cause: unknown, fallback: NotesErrorCode = 'write_failed'): NotesError {
  if (cause instanceof NotesError) return cause;
  const quota = cause instanceof Error && cause.name === 'QuotaExceededError';
  return new NotesError(quota && fallback !== 'unavailable' ? 'quota' : fallback, undefined, cause);
}

function openDb(): Promise<IDBDatabase> {
  if (connection) return connection;
  connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('collage-notes', 4);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (event.oldVersion < 1) {
        db.createObjectStore('books', { keyPath: 'id' });
        db.createObjectStore('items', { keyPath: 'id' });
        db.createObjectStore('meta');
      }
      // v2: 기존 행은 건드리지 않고 store만 추가한다(D1).
      if (event.oldVersion < 2) {
        db.createObjectStore('attachments', { keyPath: 'id' });
        db.createObjectStore('files', { keyPath: 'key' });
      }
      if (event.oldVersion < 3) db.createObjectStore('collageStates', { keyPath: 'bookId' });
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      request.onsuccess = () => request.result.close();
      reject(new NotesError('unavailable', '다른 탭을 닫고 다시 시도해 주세요.'));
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
  for (const name of ROW_STORES) {
    for (const row of write[name] ?? []) tx.objectStore(name).put(row);
  }
  for (const file of write.files ?? []) tx.objectStore('files').put(file);
  for (const key of write.deleteFiles ?? []) tx.objectStore('files').delete(key);
  for (const name of ROW_STORES) {
    for (const key of write.deleteRows?.[name] ?? []) tx.objectStore(name).delete(key);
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
    const got: TxGot = { books: [], items: [], attachments: [], collageStates: [], meta: Object.create(null) };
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
      for (const name of ROW_STORES) {
        const keys = read[name];
        if (!keys) continue;
        const store = tx.objectStore(name);
        const rows: unknown[] = got[name];
        if (keys === 'all') collect(store.getAll(), (values) => {
          for (const value of values) rows.push(value);
        });
        else for (const key of keys) collect(store.get(key), (value) => { if (value !== undefined) rows.push(value); });
      }
      if (read.fileKeys) {
        collect(tx.objectStore('files').getAllKeys(), (keys) => {
          got.fileKeys = keys.filter((key): key is string => typeof key === 'string');
        });
      }
      if (read.files) collect(tx.objectStore('files').getAll(), (files) => { got.files = files; });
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
    return run(LOAD_STORES, 'readonly', { books: 'all', items: 'all', attachments: 'all', collageStates: 'all' },
      (result) => ({ write: {}, result }));
  },
  transact(stores, read, decide) { return run(stores, 'readwrite', read, decide); },
  async readFile(key) {
    const db = await openDb();
    return new Promise<StoredFile | null>((resolve, reject) => {
      const request = db.transaction('files', 'readonly').objectStore('files').get(key);
      request.onsuccess = () => resolve((request.result as StoredFile | undefined) ?? null);
      request.onerror = () => reject(toNotesError(request.error, 'unavailable'));
    });
  },
  exportAll() {
    return run([...LOAD_STORES, 'files'], 'readonly', { books: 'all', items: 'all', attachments: 'all', collageStates: 'all', files: true },
      ({ books, items, attachments, collageStates, files }) => ({ write: {}, result: { books, items, attachments, collageStates, files: files ?? [] } }));
  },
  async requestPersist() {
    try { return await navigator.storage?.persist?.() ?? null; }
    catch { return null; }
  },
};
