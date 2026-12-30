import type { LocalDb, StoredFile, TxGot, TxRead, TxWrite } from './notes';
import { NotesError, type NotesErrorCode } from './notesError';

export interface SqlDriver {
  exec(sql: string): Promise<unknown>;
  run(sql: string, params: (string | number)[]): Promise<unknown>;
  all<T>(sql: string, params: (string | number)[]): Promise<T[]>;
  close(): Promise<unknown>;
}

/** 첨부 폴더. 이름만 주고받으므로 앱 컨테이너 경로가 바뀌어도 열린다. */
export interface FileStore {
  list(): Promise<string[]>;
  save(name: string, blob: Blob): Promise<void>;
  /** 돌려주는 값의 `type`은 mimeType과 같아야 한다. 파일이 없으면 null. */
  read(name: string, mimeType: string): Promise<Blob | null>;
  remove(name: string): Promise<void>;
}

export interface SqliteBackend { sql: SqlDriver; files: FileStore }
interface JsonRow { json: string }
interface FileRow { key: string; name: string; mimeType: string; bytes: number; createdAt: number }

const SCHEMA_VERSION = 2;
const ROW_TABLES = { books: 'id', items: 'id', attachments: 'id', collageStates: 'bookId' } as const;
const ROW_NAMES = ['books', 'items', 'attachments', 'collageStates'] as const;
const ALL_ROWS: TxRead = { books: 'all', items: 'all', attachments: 'all', collageStates: 'all' };
const SCHEMA = [
  ...ROW_NAMES.map((name) => `CREATE TABLE ${name} (${ROW_TABLES[name]} TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL);`),
  'CREATE TABLE meta (key TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL);',
  `CREATE TABLE files (key TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, mimeType TEXT NOT NULL,
    bytes INTEGER NOT NULL, createdAt INTEGER NOT NULL);`,
  `PRAGMA user_version = ${SCHEMA_VERSION};`,
].join('\n');

function toNotesError(cause: unknown, fallback: NotesErrorCode = 'write_failed'): NotesError {
  if (cause instanceof NotesError) return cause;
  const full = /disk is full|ENOSPC|no space left/i.test(cause instanceof Error ? cause.message : String(cause));
  return new NotesError(full && fallback !== 'unavailable' ? 'quota' : fallback, undefined, cause);
}

// 키에는 서버가 준 id가 섞일 수 있다. 영문·숫자·`-` 밖의 글자를 되돌릴 수 있게 바꿔 폴더를 벗어나지 못하게 한다.
export const fileNameOf = (key: string) =>
  key.replace(/[^A-Za-z0-9-]/g, (char) => `_${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
const fileKeyOf = (name: string) =>
  name.replace(/_([0-9a-f]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

async function migrate(sql: SqlDriver) {
  await sql.exec('PRAGMA journal_mode = WAL');
  const [row] = await sql.all<{ user_version: number }>('PRAGMA user_version', []);
  const version = row?.user_version ?? 0;
  if (version > SCHEMA_VERSION) throw new Error(`unsupported_schema_${version}`);
  if (version === SCHEMA_VERSION) return;
  await sql.exec('BEGIN');
  // 실패하면 호출자가 연결을 닫고, 닫힌 연결의 트랜잭션은 취소된다.
  await sql.exec(version === 0 ? SCHEMA : `PRAGMA user_version = ${SCHEMA_VERSION};`);
  await sql.exec('COMMIT');
}

async function readRows({ sql, files }: SqliteBackend, read: TxRead, allMeta: boolean): Promise<TxGot> {
  const got: TxGot = { books: [], items: [], attachments: [], collageStates: [], meta: Object.create(null) };
  for (const name of ROW_NAMES) {
    const keys = read[name];
    if (!keys || !keys.length) continue;
    const id = ROW_TABLES[name];
    const rows = keys === 'all'
      ? await sql.all<JsonRow>(`SELECT json FROM ${name} ORDER BY ${id}`, [])
      : await sql.all<JsonRow>(
        `SELECT t.json FROM json_each(?) k JOIN ${name} t ON t.${id} = k.value ORDER BY k.key`, [JSON.stringify(keys)]);
    (got[name] as unknown[]) = rows.map(({ json }) => JSON.parse(json) as unknown);
  }
  if (allMeta || read.meta?.length) {
    const rows = await sql.all<JsonRow & { key: string }>(
      `SELECT key, json FROM meta${allMeta ? '' : ' WHERE key IN (SELECT value FROM json_each(?))'}`,
      allMeta ? [] : [JSON.stringify(read.meta)]);
    for (const { key, json } of rows) got.meta[key] = JSON.parse(json);
  }
  if (read.fileKeys) {
    // 저장 도중 앱이 꺼지면 행 없이 파일만 남는다. 폴더 목록을 합쳐야 30일 정리가 치울 수 있다.
    const rows = await sql.all<{ key: string }>('SELECT key FROM files ORDER BY key', []);
    got.fileKeys = [...new Set([...rows.map(({ key }) => key), ...(await files.list()).map(fileKeyOf)])];
  }
  return got;
}

async function writeRows(sql: SqlDriver, write: TxWrite) {
  for (const name of ROW_NAMES) {
    const id = ROW_TABLES[name];
    for (const row of write[name] ?? []) {
      await sql.run(`INSERT OR REPLACE INTO ${name} (${id}, json) VALUES (?, ?)`,
        ['id' in row ? row.id : row.bookId, JSON.stringify(row)]);
    }
    const gone = write.deleteRows?.[name];
    if (gone?.length) await sql.run(`DELETE FROM ${name} WHERE ${id} IN (SELECT value FROM json_each(?))`, [JSON.stringify(gone)]);
  }
  for (const file of write.files ?? []) {
    await sql.run('INSERT INTO files (key, name, mimeType, bytes, createdAt) VALUES (?, ?, ?, ?, ?)',
      [file.key, fileNameOf(file.key), file.mimeType, file.bytes, file.createdAt]);
  }
  if (write.deleteFiles?.length) {
    await sql.run('DELETE FROM files WHERE key IN (SELECT value FROM json_each(?))', [JSON.stringify(write.deleteFiles)]);
  }
  for (const [key, value] of Object.entries(write.meta ?? {})) {
    await sql.run('INSERT OR REPLACE INTO meta (key, json) VALUES (?, ?)', [key, JSON.stringify(value) ?? 'null']);
  }
}

const hasWrites = (write: TxWrite) => Object.values(write).some((value) => value && Object.keys(value).length > 0);

export function createSqliteDb(openBackend: () => Promise<SqliteBackend>): LocalDb {
  let connection: SqliteBackend | null = null;
  let tail: Promise<unknown> = Promise.resolve();

  // 읽기·쓰기가 모두 이 줄을 지나므로 읽기와 쓰기 사이에 다른 변경이 끼지 못한다. 앞 작업의 실패는 뒤로 번지지 않는다.
  function enqueue<R>(task: (backend: SqliteBackend) => Promise<R>, fallback: NotesErrorCode): Promise<R> {
    const next = tail.then(async () => {
      const backend = await connect();
      try { return await task(backend); } catch (cause) { throw toNotesError(cause, fallback); }
    });
    tail = next.catch(() => undefined);
    return next;
  }

  // 성공한 연결만 기억한다. 실패하면 다음 작업이 새로 연다.
  async function connect(): Promise<SqliteBackend> {
    if (connection) return connection;
    let opened: SqliteBackend | null = null;
    try {
      opened = await openBackend();
      await migrate(opened.sql);
      connection = opened;
      return opened;
    } catch (cause) {
      await opened?.sql.close().catch(() => undefined);
      throw toNotesError(cause, 'unavailable');
    }
  }

  async function discard({ sql }: SqliteBackend) {
    connection = null;
    await sql.close().catch(() => undefined);
  }

  async function apply(backend: SqliteBackend, write: TxWrite) {
    const { sql, files } = backend;
    const added = write.files ?? [];
    if (added.length) {
      // 키는 매번 새 UUID다. 겹치면 이미 저장된 파일을 덮거나 보상 삭제로 잃을 수 있어 쓰기 전에 막는다.
      const taken = await sql.all('SELECT key FROM files WHERE key IN (SELECT value FROM json_each(?))',
        [JSON.stringify(added.map(({ key }) => key))]);
      if (taken.length) throw new NotesError('write_failed', 'file_key_exists');
    }
    const copied: string[] = [];
    try {
      for (const file of added) {
        copied.push(fileNameOf(file.key));
        await files.save(fileNameOf(file.key), file.blob);
      }
      await sql.exec('BEGIN');
      try {
        await writeRows(sql, write);
        await sql.exec('COMMIT');
      } catch (cause) {
        // 되돌리지 못한 연결을 계속 쓰면 다음 BEGIN이 모두 실패한다.
        await sql.exec('ROLLBACK').catch(() => discard(backend));
        throw cause;
      }
    } catch (cause) {
      for (const name of copied) await files.remove(name).catch(() => undefined);
      throw cause;
    }
    // 여기서 실패한 파일은 폴더 목록에 남아 다음 정리가 다시 지운다.
    for (const key of write.deleteFiles ?? []) await files.remove(fileNameOf(key)).catch(() => undefined);
  }

  async function toStored({ files }: SqliteBackend, { name, ...row }: FileRow): Promise<StoredFile | null> {
    const blob = await files.read(name, row.mimeType);
    return blob && { ...row, blob };
  }

  return {
    open: () => enqueue(async () => undefined, 'unavailable'),
    loadAll: () => enqueue((backend) => readRows(backend, ALL_ROWS, true), 'write_failed'),
    transact: (_stores, read, decide) => enqueue(async (backend) => {
      const { write, result } = decide(await readRows(backend, read, false));
      if (hasWrites(write)) await apply(backend, write);
      return result;
    }, 'write_failed'),
    readFile: (key) => enqueue(async (backend) => {
      const [row] = await backend.sql.all<FileRow>('SELECT * FROM files WHERE key = ?', [key]);
      return row ? toStored(backend, row) : null;
    }, 'unavailable'),
    exportAll: () => enqueue(async (backend) => {
      const { books, items, attachments, collageStates } = await readRows(backend, ALL_ROWS, false);
      const rows = await backend.sql.all<FileRow>('SELECT * FROM files ORDER BY key', []);
      const files: StoredFile[] = [];
      for (const row of rows) {
        const file = await toStored(backend, row);
        if (file) files.push(file);
      }
      return { books, items, attachments, collageStates, files };
    }, 'write_failed'),
    // 앱 저장소는 OS가 임의로 비우지 않는다. null이면 "지워질 수 있다"는 웹 안내가 뜨지 않는다.
    requestPersist: async () => null,
  };
}
