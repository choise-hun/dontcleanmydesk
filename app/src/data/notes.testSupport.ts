import { vi } from 'vitest';

import { createNotesRepo, NotesError } from './notes';
import type { Book, CollageState, LocalDb, Placement, StoredFile, TxGot, TxRead, TxWrite } from './notes';

export const NOW = new Date(2026, 10, 30, 12).getTime();
export const deps = { now: () => NOW, random: (bytes: Uint8Array) => bytes.fill(0x55) };

export function memoryDb(seed: Partial<TxGot> = {}, seedFiles: StoredFile[] = []) {
  let data: TxGot = { books: [], items: [], attachments: [], collageStates: [], meta: {}, ...structuredClone(seed) };
  // Blob은 structuredClone 대상이 아니므로 files는 참조 그대로 보관한다.
  let files = new Map(seedFiles.map((file) => [file.key, file]));
  let queue = Promise.resolve();
  const db = {
    open: vi.fn(async () => undefined),
    loadAll: vi.fn(() => queue.then(() => structuredClone(data))),
    transact,
    requestPersist: vi.fn(async (): Promise<boolean | null> => null),
    exportAll: async () => ({ ...await db.loadAll(), files: [...files.values()] }),
    readFile: vi.fn(async (key: string) => files.get(key) ?? null),
  };
  const calls = vi.fn<(stores: Parameters<LocalDb['transact']>[0]) => void>();
  const beforeDecide = vi.fn();
  let failWrite: DOMException | null = null;

  function transact<R>(
    stores: Parameters<LocalDb['transact']>[0], read: TxRead,
    decide: (got: TxGot) => { write: TxWrite; result: R },
  ): Promise<R> {
    calls(stores);
    const next = queue.then(() => {
      const got = structuredClone({
        books: data.books.filter(({ id }) => read.books === 'all' || read.books?.includes(id)),
        items: data.items.filter(({ id }) => read.items === 'all' || read.items?.includes(id)),
        attachments: data.attachments.filter(({ id }) => read.attachments === 'all' || read.attachments?.includes(id)),
        collageStates: data.collageStates.filter(({ bookId }) => read.collageStates === 'all' || read.collageStates?.includes(bookId)),
        meta: Object.fromEntries(Object.entries(data.meta).filter(([key]) => read.meta?.includes(key))),
        ...(read.fileKeys ? { fileKeys: [...files.keys()] } : {}),
      });
      beforeDecide();
      const { write, result } = decide(got);
      if (failWrite && (write.items?.length || write.books?.length || write.collageStates?.length || write.files?.length || write.deleteFiles?.length)) {
        const error = failWrite;
        failWrite = null;
        throw new NotesError('quota', undefined, error);
      }
      data = {
        books: put(data.books, write.books).filter(({ id }) => !write.deleteRows?.books?.includes(id)),
        items: put(data.items, write.items).filter(({ id }) => !write.deleteRows?.items?.includes(id)),
        attachments: put(data.attachments, write.attachments).filter(({ id }) => !write.deleteRows?.attachments?.includes(id)),
        collageStates: [
          ...data.collageStates.filter(({ bookId }) =>
            !write.collageStates?.some((row) => row.bookId === bookId) && !write.deleteRows?.collageStates?.includes(bookId)),
          ...structuredClone(write.collageStates ?? []),
        ],
        meta: { ...data.meta, ...structuredClone(write.meta) },
      };
      if (write.files?.length) files = new Map([...files, ...write.files.map((file) => [file.key, file] as const)]);
      for (const key of write.deleteFiles ?? []) files.delete(key);
      return result;
    });
    queue = next.then(() => undefined, () => undefined);
    return next;
  }

  const adapter: LocalDb = db;
  return {
    adapter,
    beforeDecide,
    repo: createNotesRepo(adapter, deps),
    open: db.open,
    transact: calls,
    requestPersist: db.requestPersist,
    loadAll: db.loadAll,
    readFileCalls: db.readFile,
    read: () => structuredClone(data),
    files: () => files,
    failNextWrite: () => { failWrite = new DOMException('Full', 'QuotaExceededError'); },
  };
}

function put<T extends { id: string }>(rows: T[], writes: T[] = []): T[] {
  return [...rows.filter((row) => !writes.some((write) => write.id === row.id)), ...structuredClone(writes)];
}

export function book(id: string, overrides: Partial<Book> = {}): Book {
  return {
    id, name: '첫 노트', period: null, coverPreset: 'cover-1', coverLocalUri: null,
    coverRemoteKey: null, themeId: null, isDefault: true, lastView: 'collage',
    createdAt: NOW, updatedAt: NOW, deletedAt: null, ...overrides,
  };
}

export function placement(itemId: string, overrides: Partial<Placement> = {}): Placement {
  return {
    itemId, pageSide: 'right', x: 0.25, y: 0, z: 1, rotation: 7, scale: 1,
    placedAt: NOW, touchedAt: NOW, updatedAt: NOW, removedAt: null, ...overrides,
  };
}

export function collage(bookId: string, placements: Placement[], overrides: Partial<CollageState> = {}): CollageState {
  return { bookId, placements, lastCycleAt: NOW, updatedAt: NOW, deletedAt: null, ...overrides };
}
