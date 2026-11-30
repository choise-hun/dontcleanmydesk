import { describe, expect, it, vi } from 'vitest';

import {
  bookRecentAt, CONTENT_COLORS, contentColor, createNotesRepo, displayTitle, formatMemoDate,
  normalizeBookInput, NotesError, pickCoverPreset, shelfBooks,
} from './notes';
import type { Book, LocalDb, TxGot, TxRead, TxWrite } from './notes';

const NOW = new Date(2026, 10, 30, 12).getTime();
const deps = { now: () => NOW, random: (bytes: Uint8Array) => bytes.fill(0x55) };

function memoryDb(seed: Partial<TxGot> = {}) {
  let data: TxGot = { books: [], items: [], meta: {}, ...structuredClone(seed) };
  let queue = Promise.resolve();
  const db = {
    open: vi.fn(async () => undefined),
    loadAll: vi.fn(() => queue.then(() => structuredClone(data))),
    transact,
    requestPersist: vi.fn(),
  };
  const calls = vi.fn<(stores: Parameters<LocalDb['transact']>[0]) => void>();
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
        meta: Object.fromEntries(Object.entries(data.meta).filter(([key]) => read.meta?.includes(key))),
      });
      const { write, result } = decide(got);
      if (failWrite && (write.items?.length || write.books?.length)) {
        const error = failWrite;
        failWrite = null;
        throw new NotesError('quota', undefined, error);
      }
      data = {
        books: put(data.books, write.books),
        items: put(data.items, write.items),
        meta: { ...data.meta, ...structuredClone(write.meta) },
      };
      return result;
    });
    queue = next.then(() => undefined, () => undefined);
    return next;
  }

  const adapter: LocalDb = db;
  return {
    adapter,
    repo: createNotesRepo(adapter, deps),
    open: db.open,
    transact: calls,
    requestPersist: db.requestPersist,
    read: () => structuredClone(data),
    failNextWrite: () => { failWrite = new DOMException('Full', 'QuotaExceededError'); },
  };
}

function put<T extends { id: string }>(rows: T[], writes: T[] = []): T[] {
  return [...rows.filter((row) => !writes.some((write) => write.id === row.id)), ...structuredClone(writes)];
}

function book(id: string, overrides: Partial<Book> = {}): Book {
  return {
    id, name: '첫 노트', period: null, coverPreset: 'cover-1', coverLocalUri: null,
    coverRemoteKey: null, themeId: null, isDefault: true, lastView: 'collage',
    createdAt: NOW, updatedAt: NOW, deletedAt: null, ...overrides,
  };
}

describe('WP-2-1 notes', () => {
  it('U-01 빈 DB에 기본 노트와 meta를 만들고 진행 중 init을 합친다', async () => {
    const { repo, read, transact } = memoryDb();
    const init = repo.init();
    expect(repo.init()).toBe(init);
    await init;
    const { books, defaultBookId, status } = repo.getSnapshot();
    expect(status).toBe('ready');
    expect(defaultBookId).toBeTruthy();
    expect(books).toEqual([book(books[0].id)]);
    expect(read().books).toEqual(books);
    expect(read().meta.defaultBookId).toBe(defaultBookId);
    expect(defaultBookId).toBe(books[0].id);
    expect(transact).toHaveBeenCalledOnce();
    expect(transact.mock.calls[0][0]).toEqual(['books', 'meta']);
  });

  it('U-02 서로 다른 후보 ID의 동시 초기화에서 한 권만 채택된다', async () => {
    const db = memoryDb();
    const otherRandom = vi.fn((bytes: Uint8Array) => bytes.fill(0xaa));
    const peer = createNotesRepo(db.adapter, { now: deps.now, random: otherRandom });
    await Promise.all([db.repo.init(), peer.init()]);
    const first = db.repo.getSnapshot().defaultBookId;
    expect(otherRandom).toHaveBeenCalledOnce();
    expect(first).toBeTruthy();
    expect(peer.getSnapshot().defaultBookId).toBe(first);
    expect(db.read().meta.defaultBookId).toBe(first);
    expect(db.read().books.map(({ id }) => id)).toEqual([first]);
  });

  it('U-03 다시 시작해도 기존 기본 노트를 사용한다', async () => {
    const db = memoryDb();
    await db.repo.init();
    const restarted = createNotesRepo(db.adapter, { ...deps, now: () => NOW + 1 });
    await restarted.init();
    expect(restarted.getSnapshot().defaultBookId).toBe(db.repo.getSnapshot().defaultBookId);
    expect(db.read().books).toHaveLength(1);
  });

  it('U-04 삭제 노트를 가리키는 meta는 가장 먼저 생성된 살아 있는 기본 노트로 복구한다', async () => {
    const dead = book('dead', { deletedAt: NOW });
    const later = book('later');
    const first = book('a', { createdAt: NOW - 1 });
    const tie = book('b', { createdAt: NOW - 1 });
    const books = [dead, later, tie, first];
    const db = memoryDb({ books, meta: { defaultBookId: dead.id } });
    await db.repo.init();
    expect(db.repo.getSnapshot().defaultBookId).toBe(first.id);
    expect(db.read()).toEqual({ books, meta: { defaultBookId: first.id }, items: [] });
  });

  it('U-05 정리한 본문과 D11 기본값을 UUID v7로 저장한다', async () => {
    const original = book('default', { updatedAt: NOW - 1 });
    const db = memoryDb({ books: [original], meta: { defaultBookId: original.id } });
    const saved = await db.repo.addTextItem('  첫 생각 ');
    expect(saved.id).toMatch(/^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
    expect(parseInt(saved.id.replaceAll('-', '').slice(0, 12), 16)).toBe(NOW);
    expect(saved).toEqual({
      id: saved.id, bookId: original.id, type: 'text', typeLocked: false, title: null, content: '첫 생각',
      sourceUrl: null, linkMeta: null, thumbnailLocalUri: null, thumbnailRemoteKey: null,
      thumbnailSource: 'procedural', tags: [], color: contentColor('첫 생각'), lastSeenAt: null,
      seenCount: 0, embedding: null, createdAt: NOW, updatedAt: NOW, deletedAt: null,
    });
    expect(db.read().items).toEqual([saved]);
    expect(db.read().books).toEqual([original]);
    expect(db.requestPersist).toHaveBeenCalledOnce();
  });

  it('U-06 공백 입력은 쓰지 않는다', async () => {
    const db = memoryDb();
    await expect(db.repo.addTextItem('  \t ')).rejects.toMatchObject({ code: 'empty' });
    expect(db.transact).not.toHaveBeenCalled();
    expect(db.read().items).toEqual([]);
  });

  it('U-07 용량 초과는 저장 성공 상태를 만들지 않는다', async () => {
    const db = memoryDb();
    await db.repo.init();
    const before = db.repo.getSnapshot();
    const listener = vi.fn();
    db.repo.subscribe(listener);
    db.failNextWrite();
    await expect(db.repo.addTextItem('x')).rejects.toMatchObject({ code: 'quota' });
    expect(db.repo.getSnapshot()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    expect(db.requestPersist).not.toHaveBeenCalled();
    expect(db.read().items).toEqual([]);
  });

  it('U-08 삭제된 노트에는 쓰지 않는다', async () => {
    const db = memoryDb({ books: [book('gone', { deletedAt: NOW })] });
    await expect(db.repo.addTextItem('x', 'gone')).rejects.toMatchObject({ code: 'book_unavailable' });
    expect(db.read().items).toEqual([]);
  });

  it('U-09 삭제 행을 제외하고 날짜와 ID의 내림차순으로 조회한다', async () => {
    const source = memoryDb();
    const item = await source.repo.addTextItem('기준 행');
    const db = memoryDb({
      books: [
        book('a', { updatedAt: NOW - 1 }), book('b'), book('c'), book('deleted', { deletedAt: NOW }),
      ],
      items: [
        { ...item, id: 'a', createdAt: NOW - 1 }, { ...item, id: 'b' }, { ...item, id: 'c' },
        { ...item, id: 'deleted', deletedAt: NOW },
      ],
    });
    await db.repo.init();
    const snapshot = db.repo.getSnapshot();
    expect(snapshot.books.map(({ id }) => id)).toEqual(['c', 'b', 'a']);
    expect(snapshot.items.map(({ id }) => id)).toEqual(['c', 'b', 'a']);
  });

  it('U-10 열기 실패 다음 init은 새로 시도한다', async () => {
    const db = memoryDb();
    db.open.mockRejectedValueOnce(new NotesError('unavailable'));
    await expect(db.repo.init()).rejects.toMatchObject({ code: 'unavailable' });
    expect(db.repo.getSnapshot()).toMatchObject({ status: 'error', error: { code: 'unavailable' } });
    await db.repo.init();
    expect(db.open).toHaveBeenCalledTimes(2);
    expect(db.repo.getSnapshot()).toMatchObject({ status: 'ready', error: null });
  });

  it('U-11 색, 표시 제목, 날짜 형식은 결정적이다', () => {
    expect(CONTENT_COLORS).toContain(contentColor('한'));
    expect(contentColor('한')).toBe(contentColor('한'.normalize('NFD')));
    expect(displayTitle({ title: '  제목  ', content: '본문' })).toBe('제목');
    expect(displayTitle({ title: ' ', content: ' \r\n\n  첫 줄  \n둘째 줄' })).toBe('첫 줄');
    expect(displayTitle({ title: null, content: ' \n ' })).toBe('제목 없음');
    expect(formatMemoDate(NOW, NOW)).toBe('오늘');
    expect(formatMemoDate(new Date(2026, 0, 2).getTime(), NOW)).toBe('1월 2일');
    expect(formatMemoDate(new Date(2025, 0, 2).getTime(), NOW)).toBe('2025년 1월 2일');
  });
});

async function deletionFixture() {
  const a = book('a');
  const b = book('b', { isDefault: false, updatedAt: NOW - 1 });
  const seed = memoryDb();
  const item = await seed.repo.addTextItem('기준 행');
  const first = { ...item, id: 'b1', bookId: b.id, updatedAt: NOW - 1 };
  const second = { ...first, id: 'b2' };
  const deleted = { ...first, id: 'deleted', deletedAt: NOW - 1 };
  const other = { ...item, id: 'a1', bookId: a.id };
  const db = memoryDb({ books: [a, b], items: [first, second, deleted, other], meta: { defaultBookId: a.id } });
  await db.repo.init();
  db.transact.mockClear();
  return { ...db, a, b, first, second, deleted, other };
}

describe('WP-2-2 notes', () => {
  it('U-12 한 트랜잭션으로 노트를 삭제하고 활성 메모만 기본 노트로 옮긴다', async () => {
    const { repo, read, transact, a, b, first, second, deleted, other } = await deletionFixture();
    const moved = [first, second].map((item) => ({ ...item, bookId: a.id, updatedAt: NOW }));
    await expect(repo.deleteBook(b.id, 'move')).resolves.toEqual({ moved: 2, deleted: 0 });
    expect(transact.mock.calls).toEqual([[['books', 'items', 'meta']]]);
    expect(read()).toEqual({
      books: [a, { ...b, deletedAt: NOW, updatedAt: NOW }],
      items: [deleted, other, ...moved],
      meta: { defaultBookId: a.id },
    });
    expect(repo.getSnapshot().books).toEqual([a]);
    expect(repo.getSnapshot().items).toEqual([moved[1], moved[0], other]);
  });

  it('U-13 함께 삭제는 대상의 활성 메모만 소프트 삭제한다', async () => {
    const { repo, read, a, b, first, second, deleted, other } = await deletionFixture();
    await expect(repo.deleteBook(b.id, 'delete')).resolves.toEqual({ moved: 0, deleted: 2 });
    expect(read().books).toEqual([a, { ...b, updatedAt: NOW, deletedAt: NOW }]);
    expect(read().items).toEqual([deleted, other, ...[first, second].map((item) => ({
      ...item, updatedAt: NOW, deletedAt: NOW,
    }))]);
    expect(repo.getSnapshot().books).toEqual([a]);
    expect(repo.getSnapshot().items).toEqual([other]);
  });

  it('U-14 기본 노트·없는 노트·삭제된 노트·기본 노트 유실 시 쓰기를 거부한다', async () => {
    const { repo, adapter, read, a, b } = await deletionFixture();
    const gone = book('gone', { isDefault: false, deletedAt: NOW });
    await adapter.transact(['books'], {}, () => ({ write: { books: [gone] }, result: null }));
    const snapshot = repo.getSnapshot();
    const observer = vi.fn();
    repo.subscribe(observer);
    const before = read();
    for (const [id, code] of [[a.id, 'default_book'], ['missing', 'book_unavailable'], [gone.id, 'book_unavailable']]) {
      await expect(repo.deleteBook(id, 'move')).rejects.toMatchObject({ code });
    }
    expect(read()).toEqual(before);
    await adapter.transact(['books'], {}, () => ({ write: { books: [{ ...a, deletedAt: NOW }] }, result: null }));
    const withoutDefault = read();
    await expect(repo.deleteBook(b.id, 'delete')).rejects.toMatchObject({ code: 'unavailable' });
    expect(read()).toEqual(withoutDefault);
    expect(repo.getSnapshot()).toBe(snapshot);
    expect(observer).not.toHaveBeenCalled();
  });

  it('U-15 삭제 쓰기 실패 시 노트와 메모의 DB 및 스냅샷을 보존한다', async () => {
    const { repo, read, b, failNextWrite } = await deletionFixture();
    const before = read();
    const snapshot = repo.getSnapshot();
    const observer = vi.fn();
    repo.subscribe(observer);
    failNextWrite();
    await expect(repo.deleteBook(b.id, 'move')).rejects.toMatchObject({ code: 'quota' });
    expect(read()).toEqual(before);
    expect(repo.getSnapshot()).toBe(snapshot);
    expect(observer).not.toHaveBeenCalled();
  });

  it('U-16 생성은 전체 필드를 쓰고 편집은 지정된 필드만 갱신한다', async () => {
    const a = book('a');
    const db = memoryDb({
      books: [a, book('b', { isDefault: false }), book('c', { isDefault: false, coverPreset: 'cover-2' })],
      meta: { defaultBookId: a.id },
    });
    let time = NOW;
    const repo = createNotesRepo(db.adapter, { ...deps, now: () => time });
    const created = await repo.createBook({ name: ' 여행 ', period: '  ' });
    expect(created.id).toMatch(/^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
    expect(created).toEqual(book(created.id, { name: '여행', isDefault: false, coverPreset: 'cover-3' }));
    time += 1;
    const updated = await repo.updateBook(created.id, { name: '여름', coverPreset: 'cover-5' });
    expect(updated).toEqual({ ...created, name: '여름', coverPreset: 'cover-5', updatedAt: time });
    expect(db.read().books.find((row) => row.id === created.id)).toEqual(updated);
    expect(repo.getSnapshot().books[0]).toEqual(updated);
    const editedDefault = await repo.updateBook(a.id, { name: '일상', period: ' 여름 ' });
    expect(editedDefault).toEqual({ ...a, name: '일상', period: '여름', updatedAt: time });
  });

  it('U-17 저장과 삭제가 겹쳐도 두 순서 모두 삭제된 노트에 활성 메모가 남지 않는다', async () => {
    const a = book('a');
    const b = book('b', { isDefault: false });
    for (const saveFirst of [true, false]) {
      const { repo, read } = memoryDb({ books: [a, b], meta: { defaultBookId: a.id } });
      await repo.init();
      const save = () => repo.addTextItem('x', b.id);
      const remove = () => repo.deleteBook(b.id, 'move');
      const results = await Promise.allSettled(saveFirst ? [save(), remove()] : [remove(), save()]);
      if (saveFirst) {
        expect(results).toEqual([
          { status: 'fulfilled', value: expect.objectContaining({ bookId: b.id }) },
          { status: 'fulfilled', value: { moved: 1, deleted: 0 } },
        ]);
        expect(read().items).toEqual([expect.objectContaining({ bookId: a.id, content: 'x', deletedAt: null })]);
      } else {
        expect(results).toEqual([
          { status: 'fulfilled', value: { moved: 0, deleted: 0 } },
          { status: 'rejected', reason: expect.objectContaining({ code: 'book_unavailable' }) },
        ]);
        expect(read().items).toEqual([]);
      }
      expect(read().books.find((book) => book.id === b.id)?.deletedAt).toBe(NOW);
      expect(repo.getSnapshot().items).toEqual(read().items);
      expect(repo.getSnapshot().books).toEqual([a]);
    }
  });

  it('U-18 이름·시기·프리셋 검증을 시계와 쓰기 전에 실행한다', async () => {
    for (const [input, message] of [
      [{ name: '   ' }, 'name_required'],
      [{ name: '가'.repeat(41) }, 'name_too_long'],
      [{ name: '여행', period: '가'.repeat(81) }, 'period_too_long'],
      [{ name: '여행', coverPreset: 'cover-9' }, 'cover_invalid'],
    ] as const) {
      expect(() => normalizeBookInput(input, 'cover-1')).toThrow(expect.objectContaining({ code: 'invalid', message }));
    }
    expect(normalizeBookInput({ name: '가'.repeat(40) }, 'cover-1').name).toHaveLength(40);
    const db = memoryDb();
    const now = vi.fn(deps.now);
    const random = vi.fn(deps.random);
    const repo = createNotesRepo(db.adapter, { now, random });
    await repo.init();
    now.mockClear();
    random.mockClear();
    db.transact.mockClear();
    await expect(repo.createBook({ name: '' })).rejects.toMatchObject({ code: 'invalid', message: 'name_required' });
    expect(now).not.toHaveBeenCalled();
    expect(random).not.toHaveBeenCalled();
    expect(db.transact).not.toHaveBeenCalled();
  });

  it('U-19 책장 최근순은 활성 메모와 노트 시각 및 ID를 쓰고 입력을 보존한다', async () => {
    const seed = memoryDb();
    const memo = await seed.repo.addTextItem('기준 행');
    const a = book('a', { updatedAt: NOW - 4 });
    const b = book('b', { coverPreset: 'cover-2' });
    const c = book('c');
    const gone = book('gone', { coverPreset: 'cover-3', deletedAt: NOW });
    const books = Object.freeze([a, b, c, gone]);
    const items = Object.freeze([
      { ...memo, bookId: a.id, updatedAt: NOW + 1 },
      { ...memo, bookId: b.id, updatedAt: NOW + 2, deletedAt: NOW + 3 },
    ]);
    expect(bookRecentAt(a, items)).toBe(NOW + 1);
    expect(bookRecentAt(b, items)).toBe(NOW);
    expect(shelfBooks(books, items)).toEqual([a, c, b]);
    expect(books).toEqual([a, b, c, gone]);
    expect(pickCoverPreset(books)).toBe('cover-3');
  });
});
