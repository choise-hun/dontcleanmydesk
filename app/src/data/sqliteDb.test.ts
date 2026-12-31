import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createNotesRepo, type LocalDb, NotesError, RETENTION_MS, type StoredFile, type TxGot } from './notes';
import { book, collage, deps, memoryDb, NOW, placement } from './notes.testSupport';
import { createSqliteDb, fileNameOf, type SqlDriver } from './sqliteDb';

const dirs: string[] = [];
const opened: DatabaseSync[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) if (db.isOpen) db.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

/** 실제 SQLite 파일과 메모리 폴더. `launch()`를 다시 부르면 앱을 새로 켠 것과 같다. */
function device() {
  const dir = mkdtempSync(path.join(tmpdir(), 'desk-'));
  dirs.push(dir);
  const folder = new Map<string, Blob>();
  const failures: { sql?: RegExp; message?: string; save?: string; open?: boolean; remove?: boolean } = {};
  const log: string[] = [];
  const openBackend = vi.fn(async () => {
    if (failures.open) throw new Error('cannot open');
    const db = new DatabaseSync(path.join(dir, 'notes.db'));
    opened.push(db);
    const check = (sql: string) => {
      log.push(sql.split(/[\s;]/, 1)[0]);
      if (failures.sql?.test(sql)) throw new Error(failures.message ?? 'disk I/O error');
    };
    // 실제 드라이버처럼 매 호출이 한 박자 늦게 끝나야 끼어들기가 드러난다.
    const later = async <T>(run: () => T) => { await new Promise((resolve) => setTimeout(resolve, 0)); return run(); };
    const sql: SqlDriver = {
      exec: (text) => later(() => { check(text); db.exec(text); }),
      run: (text, params) => later(() => { check(text); db.prepare(text).run(...params); }),
      all: <T,>(text: string, params: (string | number)[]) => later(() => { check(text); return db.prepare(text).all(...params) as T[]; }),
      close: async () => db.close(),
    };
    return { sql, files: {
      list: async () => [...folder.keys()],
      save: async (name: string, blob: Blob) => {
        log.push('save');
        folder.set(name, blob);
        if (failures.save) throw new Error(failures.save);
      },
      read: async (name: string, mimeType: string) => {
        const blob = folder.get(name);
        return blob ? new Blob([blob], { type: mimeType }) : null;
      },
      remove: async (name: string) => {
        log.push('remove');
        if (failures.remove) throw new Error('busy');
        folder.delete(name);
      },
    } };
  });
  return { launch: () => createSqliteDb(openBackend), folder, failures, log, openBackend };
}

const KEY = 'cover:book/../1:0193a5b0-0000-7000-8000-000000000001';
const stored = (key = KEY): StoredFile => ({ key, blob: new Blob(['abc']), mimeType: 'image/png', bytes: 3, createdAt: NOW });
const write = (db: LocalDb, change: ReturnType<Parameters<LocalDb['transact']>[2]>['write']) =>
  db.transact(['books', 'items', 'files', 'meta'], {}, () => ({ write: change, result: undefined }));
const names = (got: Pick<TxGot, 'books'>) => got.books.map(({ name }) => name);

describe.each([
  ['sqlite', () => device().launch()],
  ['memory', () => memoryDb().adapter],
])('LocalDb 계약: %s', (_name, create) => {
  let db: LocalDb;
  beforeEach(async () => { db = create(); await db.open(); });

  it('행과 meta를 그대로 돌려주고 같은 id는 바꿔 쓴다', async () => {
    const state = collage('a', [placement('i', { x: 0.125 })]);
    await write(db, { books: [book('a', { name: "따옴표' \" 한글 😀\n" })], collageStates: [state], meta: { flag: false, nested: { a: [1, null] } } });
    await write(db, { books: [book('a', { name: '새 이름' })] });
    expect(await db.loadAll()).toEqual({
      books: [book('a', { name: '새 이름' })], items: [], attachments: [], collageStates: [state], meta: { flag: false, nested: { a: [1, null] } },
    });
  });

  it('쓰기에서는 요청한 행과 meta만 주고 없는 키는 넣지 않는다', async () => {
    await write(db, { books: [book('a'), book('b')], meta: { one: 1, two: 2 } });
    const got = await db.transact(['books', 'meta'], { books: ['b', 'none'], meta: ['two', 'none'] }, (result) => ({ write: {}, result }));
    expect(got.books.map(({ id }) => id)).toEqual(['b']);
    expect(got.items).toEqual([]);
    expect(Object.keys(got.meta)).toEqual(['two']);
    expect(got.fileKeys).toBeUndefined();
  });

  it('동시에 들어온 변경이 서로를 덮지 않는다', async () => {
    await write(db, { books: [book('a', { name: '' })] });
    await Promise.all(['1', '2', '3'].map((mark) => db.transact(['books'], { books: ['a'] }, ({ books: [row] }) =>
      ({ write: { books: [{ ...row, name: row.name + mark }] }, result: null }))));
    expect(names(await db.loadAll())).toEqual(['123']);
  });

  it('decide가 실패하면 아무것도 쓰지 않고 다음 작업은 된다', async () => {
    const failure = new NotesError('book_unavailable');
    const failed = db.transact(['books'], {}, () => { throw failure; });
    const next = write(db, { books: [book('a')] });
    await expect(failed).rejects.toBe(failure);
    await next;
    expect((await db.loadAll()).books).toHaveLength(1);
  });

  it('파일을 넣고 읽고 지운다', async () => {
    await write(db, { files: [stored()] });
    const file = await db.readFile(KEY);
    expect(file).toMatchObject({ key: KEY, mimeType: 'image/png', bytes: 3, createdAt: NOW });
    expect(await file?.blob.text()).toBe('abc');
    const keys = () => db.transact(['files'], { fileKeys: true }, (got) => ({ write: {}, result: got.fileKeys }));
    expect(await keys()).toEqual([KEY]);
    expect((await db.exportAll()).files.map(({ key }) => key)).toEqual([KEY]);
    await write(db, { deleteFiles: [KEY] });
    expect(await keys()).toEqual([]);
    expect(await db.readFile(KEY)).toBeNull();
  });

  it('행을 물리 삭제한다', async () => {
    await write(db, { books: [book('a'), book('b')], collageStates: [collage('a', [])] });
    await write(db, { deleteRows: { books: ['a'], collageStates: ['a'] } });
    const got = await db.loadAll();
    expect([got.books.map(({ id }) => id), got.collageStates]).toEqual([['b'], []]);
  });

  it('영구 저장 여부를 묻지 않는다', async () => { expect(await db.requestPersist()).toBeNull(); });
});

describe('SQLite 실패 처리', () => {
  it('앱을 다시 켜도 메모가 남는다', async () => {
    const phone = device();
    const first = createNotesRepo(phone.launch(), deps);
    await first.init();
    await first.addQuickItem({ content: 'https://example.com/a', files: [] });
    const second = createNotesRepo(phone.launch(), deps);
    await second.init();
    expect(second.getSnapshot()).toMatchObject({ status: 'ready', persistDenied: false, items: [{ sourceUrl: 'https://example.com/a' }] });
  });

  it('파일 복사는 트랜잭션 전에, 삭제는 뒤에 한다', async () => {
    const phone = device();
    const db = phone.launch();
    await write(db, { files: [stored()] });
    phone.log.length = 0;
    await write(db, { files: [stored('next')], deleteFiles: [KEY] });
    expect(phone.log).toEqual(['SELECT', 'save', 'BEGIN', 'INSERT', 'DELETE', 'COMMIT', 'remove']);
  });

  it('DB 쓰기가 실패하면 행을 되돌리고 복사본을 지운 뒤 다음 저장은 된다', async () => {
    const phone = device();
    const db = phone.launch();
    await db.open();
    phone.failures.sql = /^INSERT INTO files/;
    await expect(write(db, { books: [book('a')], files: [stored()] })).rejects.toMatchObject({ code: 'write_failed' });
    expect([(await db.loadAll()).books, phone.folder.size]).toEqual([[], 0]);
    phone.failures.sql = undefined;
    await write(db, { books: [book('a')], files: [stored()] });
    expect(phone.folder.size).toBe(1);
  });

  it('되돌리기까지 실패하면 연결을 버리고 새로 연다', async () => {
    const phone = device();
    const db = phone.launch();
    await db.open();
    phone.failures.sql = /^(COMMIT|ROLLBACK)/;
    await expect(write(db, { books: [book('a')] })).rejects.toMatchObject({ code: 'write_failed' });
    phone.failures.sql = undefined;
    await write(db, { books: [book('b')] });
    expect((await db.loadAll()).books.map(({ id }) => id)).toEqual(['b']);
    expect(phone.openBackend).toHaveBeenCalledTimes(2);
  });

  it('이미 있는 파일 키는 덮지 않는다', async () => {
    const phone = device();
    const db = phone.launch();
    await write(db, { files: [stored()] });
    await expect(write(db, { files: [{ ...stored(), blob: new Blob(['other']) }] })).rejects.toMatchObject({ code: 'write_failed' });
    expect(await (await db.readFile(KEY))?.blob.text()).toBe('abc');
  });

  it.each([
    ['SQLite', { sql: /^INSERT/, message: 'Error code 13: database or disk is full' }, 'quota'],
    ['파일', { save: 'write failed: ENOSPC (No space left on device)' }, 'quota'],
    ['다른 오류', { save: 'permission denied' }, 'write_failed'],
  ])('오류를 구분한다: %s', async (_name, failure, code) => {
    const phone = device();
    const db = phone.launch();
    await db.open();
    Object.assign(phone.failures, failure);
    await expect(write(db, { books: [book('a')], files: [stored()] })).rejects.toMatchObject({ code });
    expect([(await db.loadAll()).books, phone.folder.size]).toEqual([[], 0]);
  });

  it('행 없이 남은 파일은 30일 뒤 정리된다', async () => {
    const phone = device();
    const old = (NOW - RETENTION_MS).toString(16).padStart(12, '0');
    const orphan = `thumbnail:x:${old.slice(0, 8)}-${old.slice(8)}-7000-8000-000000000000`;
    phone.folder.set(fileNameOf(orphan), new Blob(['x']));
    const repo = createNotesRepo(phone.launch(), deps);
    await repo.init();
    phone.failures.remove = true;
    expect(await repo.purgeExpired()).toMatchObject({ files: 1 });
    phone.failures.remove = false;
    expect(await repo.purgeExpired()).toMatchObject({ files: 1 });
    expect(phone.folder.size).toBe(0);
  });

  it('열기에 실패하면 unavailable이고 다시 누르면 새로 연다', async () => {
    const phone = device();
    const repo = createNotesRepo(phone.launch(), deps);
    phone.failures.open = true;
    await expect(repo.init()).rejects.toMatchObject({ code: 'unavailable' });
    expect(repo.getSnapshot().status).toBe('error');
    phone.failures.open = false;
    await repo.init();
    expect(repo.getSnapshot().status).toBe('ready');
  });

  it('테이블을 만들다 실패하면 빈 상태에서 다시 만든다', async () => {
    const phone = device();
    const db = phone.launch();
    phone.failures.sql = /^COMMIT/;
    await expect(db.open()).rejects.toMatchObject({ code: 'unavailable' });
    phone.failures.sql = undefined;
    await db.open();
    expect((await db.loadAll()).books).toEqual([]);
  });

  it('파일 이름은 폴더를 벗어나지 않는다', () => { expect(fileNameOf(KEY)).toMatch(/^[A-Za-z0-9_-]+$/); });
});

it('V5 v1 dirty·파일 유지, 실패 rollback 뒤 v2 재시작', async () => {
  const fx = device();
  const db = fx.launch();
  await write(db, {
    books: [book('a', { coverLocalUri: 'idb-file:' + KEY })],
    files: [stored()],
    meta: { syncUserId: 'owner', syncDirty: { books: ['a'] }, syncCursor: 17 },
  });
  const raw = opened.at(-1)!;
  raw.exec('PRAGMA user_version=1');
  fx.failures.sql = /PRAGMA user_version = 2/;
  await expect(fx.launch().open()).rejects.toThrow();
  expect(raw.prepare('PRAGMA user_version').get()?.user_version).toBe(1);
  fx.failures.sql = undefined;
  const migrated = fx.launch();
  const repo = createNotesRepo(migrated, deps);
  await repo.init();
  expect(raw.prepare('PRAGMA user_version').get()?.user_version).toBe(2);
  expect(await repo.getSyncState()).toMatchObject({ pending: 1, cursor: 17, writeBlock: 'review' });
  expect(await (await migrated.readFile(KEY))?.blob.text()).toBe('abc');
});
