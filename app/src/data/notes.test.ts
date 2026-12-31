import { openBookCollage } from '@/features/collage/collageAlgo';
import { describe, expect, it, vi } from 'vitest';

import {
  bookRecentAt, CONTENT_COLORS, contentColor, createNotesRepo, displayTitle, extractAttachmentTokens, extractLinkCards, formatMemoDate,
  normalizeBookInput, normalizeTags, NotesError, pickCoverPreset, rankTags, RETENTION_MS, shelfBooks, suggestTags, uuidv7,
} from './notes';
import type { Attachment, Item, StoredFile } from './notes';

import { book, collage, deps, memoryDb, NOW, placement } from './notes.testSupport';

// These acknowledgement tests start with IDs created by v2. Imported IDs require explicit review.
function freshIds(...keys: string[]) {
  return {
    owner: null,
    epoch: 0,
    protocol: 2,
    block: null,
    entries: Object.fromEntries(keys.map((k) => [k, { base: 'absent', generation: 1 }])),
  };
}

async function ticketFor(db: ReturnType<typeof memoryDb>, owner: string, signal: AbortSignal) {
  const batch = await db.repo.collectDirty();
  const { epoch } = await db.repo.getSyncState();
  const { ticket } = await db.repo.writeSync(owner, signal, epoch, { type: 'reserve', batch });
  return ticket!;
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
    expect(transact.mock.calls[0][0]).toEqual(['books', 'items', 'attachments', 'collageStates', 'meta']);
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
    expect(db.read()).toEqual({
      books,
      meta: {
        defaultBookId: first.id,
        syncWriteV2: {
          protocol: 2,
          owner: null,
          epoch: 0,
          block: null,
          entries: Object.fromEntries(books.map((b) => ['books:' + b.id, { base: 'unknown', generation: 0 }])),
        },
      },
      items: [],
      attachments: [],
      collageStates: [],
    });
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
    expect(transact.mock.calls).toEqual([[['books', 'items', 'collageStates', 'meta']]]);
    expect(read()).toEqual({
      books: [a, { ...b, deletedAt: NOW, updatedAt: NOW }],
      items: [deleted, other, ...moved],
      attachments: [],
      collageStates: [],
      meta: {
        defaultBookId: a.id,
        syncWriteV2: expect.objectContaining({
          protocol: 2,
          block: 'review',
          entries: expect.objectContaining({
            'books:b': { base: 'unknown', held: true, original: b, generation: 1 },
            'items:b1': { base: 'unknown', held: true, original: first, generation: 1 },
            'items:b2': { base: 'unknown', held: true, original: second, generation: 1 },
          }),
        }),
        syncDirty: { books: ['b'], items: ['b1', 'b2'], attachments: [], collageStates: [] },
        syncLocalAt: 0,
      },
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

function counterDeps() {
  let seq = 0;
  return { now: deps.now, random: (bytes: Uint8Array) => bytes.fill(++seq) };
}

async function fileFixture() {
  const a = book('a');
  const b = book('b', { isDefault: false });
  const db = memoryDb({ books: [a, b], meta: { defaultBookId: a.id } });
  const repo = createNotesRepo(db.adapter, counterDeps());
  await repo.init();
  db.transact.mockClear();
  return { ...db, repo, a, b };
}

describe('WP-2-3 notes', () => {
  it('U-22 URL 단독 입력은 유형·sourceUrl·색을 분류하고 문장 속 URL은 text로 저장한다', async () => {
    const { repo, read } = await fileFixture();
    const urlItem = await repo.addTextItem('https://youtu.be/x');
    expect(urlItem).toMatchObject({
      type: 'video',
      sourceUrl: 'https://youtu.be/x',
      content: 'https://youtu.be/x',
      color: contentColor('https://youtu.be/x'),
    });

    const textItem = await repo.addTextItem('보기 https://a.com');
    expect(textItem).toMatchObject({
      type: 'text',
      sourceUrl: null,
      content: '보기 https://a.com',
      color: contentColor('보기 https://a.com'),
    });
    expect(read().items).toHaveLength(2);
  });

  it('U-23 파일 하나를 원본 blob·첨부·메모와 함께 한 트랜잭션에 저장한다', async () => {
    const { repo, b, read, files, transact } = await fileFixture();
    const blob = new File([new Uint8Array([1, 2, 3])], ' a.png ', { type: 'image/PNG' });
    const { item, attachment } = await repo.addFileItem(blob, b.id);
    expect(transact).toHaveBeenCalledOnce();
    expect(transact.mock.calls[0][0]).toEqual(['books', 'items', 'attachments', 'files', 'meta']);
    const key = attachment.localUri!.slice('idb-file:'.length);
    expect(new Set([key, attachment.id, item.id]).size).toBe(3);
    expect(item).toMatchObject({
      bookId: b.id, type: 'image', typeLocked: false, title: 'a.png', content: `![[${attachment.id}]]`,
      sourceUrl: null, thumbnailLocalUri: null, thumbnailSource: 'procedural', createdAt: NOW, updatedAt: NOW, deletedAt: null,
    });
    expect(item.color).toBe(contentColor('a.png\nimage/png\n3'));
    expect(attachment).toEqual({
      id: attachment.id, itemId: item.id, kind: 'image', mimeType: 'image/png', localUri: `idb-file:${key}`,
      remoteKey: null, bytes: 3, width: null, height: null, durationMs: null, uploadState: 'local',
      createdAt: NOW, updatedAt: NOW, deletedAt: null,
    });
    expect(read().items).toEqual([item]);
    expect(read().attachments).toEqual([attachment]);
    expect(files().get(key)).toEqual({ key, blob, mimeType: 'image/png', bytes: 3, createdAt: NOW });
    expect(files().get(key)?.blob).toBe(blob);
    expect(repo.getSnapshot().items[0]).toEqual(item);
    expect(repo.getSnapshot().attachments).toEqual([attachment]);
    expect(displayTitle({ ...item, title: null })).toBe('사진');
    await expect(repo.readFile(attachment.localUri!)).resolves.toBe(blob);
  });

  it('U-25 후처리 반영은 삭제·사용자 썸네일·다른 메모의 첨부를 덮어쓰지 않는다', async () => {
    const thumb = new Blob([new Uint8Array([9])], { type: 'image/webp' });
    const info = { width: 800, height: 600, durationMs: null, thumbnail: { blob: thumb, source: 'resize' as const } };
    const png = () => new File([new Uint8Array([1])], 'a.png', { type: 'image/png' });

    // (a) 정상 반영
    const ok = await fileFixture();
    const saved = await ok.repo.addFileItem(png(), ok.b.id);
    const before = ok.files().size;
    await expect(ok.repo.applyMedia(saved.item.id, saved.attachment.id, info)).resolves.toBe(true);
    const item = ok.read().items[0];
    expect(item).toMatchObject({ thumbnailSource: 'resize', updatedAt: NOW, type: 'image', typeLocked: false });
    expect(item.thumbnailLocalUri).toMatch(/^idb-file:/);
    expect(ok.files().size).toBe(before + 1);
    expect(ok.files().get(item.thumbnailLocalUri!.slice('idb-file:'.length))).toMatchObject({ blob: thumb, mimeType: 'image/webp', bytes: 1 });
    expect(ok.read().attachments[0]).toMatchObject({ width: 800, height: 600, durationMs: null });
    expect(ok.repo.getSnapshot().items[0]).toEqual(item);

    // (b) 노트 함께 삭제 뒤에는 쓰지 않고 삭제 상태를 유지한다
    const gone = await fileFixture();
    const doomed = await gone.repo.addFileItem(png(), gone.b.id);
    await gone.repo.deleteBook(gone.b.id, 'delete');
    const deleted = gone.read();
    gone.transact.mockClear();
    await expect(gone.repo.applyMedia(doomed.item.id, doomed.attachment.id, info)).resolves.toBe(false);
    expect(gone.read()).toEqual(deleted);
    expect(deleted.items[0].deletedAt).toBe(NOW);
    expect(deleted.attachments[0].deletedAt).toBe(NOW);
    expect(gone.files().size).toBe(1);

    // (c) 사용자 썸네일이면 치수만 쓴다
    const user = await fileFixture();
    const own = await user.repo.addFileItem(png(), user.b.id);
    const seeded = memoryDb({
      ...user.read(), items: [{ ...user.read().items[0], thumbnailSource: 'user', thumbnailLocalUri: 'idb-file:mine' }],
    });
    const repo = createNotesRepo(seeded.adapter, counterDeps());
    await repo.init();
    await expect(repo.applyMedia(own.item.id, own.attachment.id, info)).resolves.toBe(true);
    expect(seeded.read().items[0]).toMatchObject({ thumbnailSource: 'user', thumbnailLocalUri: 'idb-file:mine', updatedAt: NOW });
    expect(seeded.read().attachments[0]).toMatchObject({ width: 800, height: 600 });
    expect(seeded.files().size).toBe(0);

    // (d) 다른 메모의 첨부 ID면 거부한다
    const other = await fileFixture();
    const first = await other.repo.addFileItem(png(), other.b.id);
    const second = await other.repo.addFileItem(png(), other.b.id);
    const snapshot = other.read();
    await expect(other.repo.applyMedia(first.item.id, second.attachment.id, info)).resolves.toBe(false);
    expect(other.read()).toEqual(snapshot);
  });

  it('U-24 파일 거부·노트 없음·용량 초과는 DB·snapshot 변화와 emit 없이 실패한다', async () => {
    const a = book('a');
    const deleted = book('gone', { isDefault: false, deletedAt: NOW });
    const db = memoryDb({ books: [a, deleted], meta: { defaultBookId: a.id } });
    let seq = 0;
    const now = vi.fn(() => NOW);
    const random = vi.fn((bytes: Uint8Array) => bytes.fill(++seq));
    const repo = createNotesRepo(db.adapter, { now, random });
    await repo.init();
    db.transact.mockClear();
    now.mockClear();
    random.mockClear();

    const listener = vi.fn();
    repo.subscribe(listener);
    const beforeDb = db.read();
    const beforeSnapshot = repo.getSnapshot();

    const tooLarge = new File([new Uint8Array([1])], 'big.png', { type: 'image/png' });
    Object.defineProperty(tooLarge, 'size', { value: 25 * 1024 * 1024 });
    await expect(repo.addFileItem(tooLarge)).rejects.toMatchObject({ code: 'invalid', message: 'file_too_large' });
    await expect(repo.addFileItem(new File([new Uint8Array([1])], 'doc.pdf', { type: 'application/pdf' })))
      .rejects.toMatchObject({ code: 'invalid', message: 'file_unsupported' });
    await expect(repo.addFileItem(new File([], 'empty.png', { type: 'image/png' })))
      .rejects.toMatchObject({ code: 'invalid', message: 'file_empty' });
    expect(now).not.toHaveBeenCalled();
    expect(random).not.toHaveBeenCalled();
    expect(db.transact).not.toHaveBeenCalled();

    await expect(repo.addFileItem(new File([new Uint8Array([1])], 'ok.png', { type: 'image/png' }), deleted.id))
      .rejects.toMatchObject({ code: 'book_unavailable' });

    db.failNextWrite();
    await expect(repo.addFileItem(new File([new Uint8Array([1])], 'ok.png', { type: 'image/png' })))
      .rejects.toMatchObject({ code: 'quota' });

    expect(db.read()).toEqual(beforeDb);
    expect(db.files().size).toBe(0);
    expect(repo.getSnapshot()).toEqual(beforeSnapshot);
    expect(listener).not.toHaveBeenCalled();
  });

  it('U-26 노트 함께 삭제는 그 노트의 활성 첨부만 연쇄 소프트 삭제하고 이동은 건드리지 않는다', async () => {
    const png = (name: string) => new File([new Uint8Array([1])], name, { type: 'image/png' });

    const del = await fileFixture();
    const bFile = await del.repo.addFileItem(png('b.png'), del.b.id);
    const bText = await del.repo.addTextItem('b text', del.b.id);
    const aFile = await del.repo.addFileItem(png('a.png'), del.a.id);

    await del.repo.deleteBook(del.b.id, 'delete');
    const afterDel = del.read();
    expect(afterDel.items.find((row) => row.id === bFile.item.id)?.deletedAt).toBe(NOW);
    expect(afterDel.items.find((row) => row.id === bText.id)?.deletedAt).toBe(NOW);
    expect(afterDel.attachments.find((row) => row.id === bFile.attachment.id)).toMatchObject({
      deletedAt: NOW, updatedAt: NOW,
    });
    expect(afterDel.attachments.find((row) => row.id === aFile.attachment.id)?.deletedAt).toBeNull();
    expect(del.repo.getSnapshot().attachments).toEqual([aFile.attachment]);
    expect(del.files().size).toBe(2);

    const mov = await fileFixture();
    const movFile = await mov.repo.addFileItem(png('m.png'), mov.b.id);
    await mov.repo.addTextItem('m text', mov.b.id);
    mov.transact.mockClear();
    await mov.repo.deleteBook(mov.b.id, 'move');
    expect(mov.transact.mock.calls[0][0]).not.toContain('attachments');
    expect(mov.read().attachments.find((row) => row.id === movFile.attachment.id)?.deletedAt).toBeNull();
    expect(mov.repo.getSnapshot().attachments).toEqual([movFile.attachment]);
  });

  it('U-27 displayTitle은 첨부 토큰을 제거하고 유형 기본 이름을 반환한다', () => {
    expect(displayTitle({ title: null, content: '![[att-1]]', type: 'image' })).toBe('사진');
    expect(displayTitle({ title: null, content: '![[att-1]]', type: 'video' })).toBe('영상');
    expect(displayTitle({ title: null, content: '![[att-1]]', type: 'music' })).toBe('음악');
    expect(displayTitle({ title: null, content: '![[att-1]]\n둘째 줄 본문', type: 'image' })).toBe('둘째 줄 본문');
    expect(displayTitle({ title: null, content: '![[att-1]] 같은 줄 설명', type: 'image' })).toBe('같은 줄 설명');
    expect(displayTitle({ title: null, content: '   ', type: 'text' })).toBe('제목 없음');
    expect(displayTitle({ title: '파일명.png', content: '![[att-1]]', type: 'image' })).toBe('파일명.png');
  });

  it('U-28 초기화 snapshot은 활성 첨부만 담고 files는 readFile로만 읽는다', async () => {
    const a = book('a');
    const blob1 = new Blob([new Uint8Array([1, 2])], { type: 'image/png' });
    const blob2 = new Blob([new Uint8Array([3, 4])], { type: 'image/png' });
    const activeAtt = {
      id: 'att-active', itemId: 'item-1', kind: 'image' as const, mimeType: 'image/png',
      localUri: 'idb-file:k', remoteKey: null, bytes: 2, width: null, height: null, durationMs: null,
      uploadState: 'local' as const, createdAt: NOW, updatedAt: NOW, deletedAt: null,
    };
    const deletedAtt = { ...activeAtt, id: 'att-deleted', localUri: 'idb-file:k2', deletedAt: NOW };
    const db = memoryDb(
      { books: [a], meta: { defaultBookId: a.id }, attachments: [activeAtt, deletedAtt] },
      [
        { key: 'k', blob: blob1, mimeType: 'image/png', bytes: 2, createdAt: NOW },
        { key: 'k2', blob: blob2, mimeType: 'image/png', bytes: 2, createdAt: NOW },
      ],
    );

    await db.repo.init();
    expect(db.repo.getSnapshot().attachments).toEqual([activeAtt]);
    expect(db.loadAll).toHaveBeenCalledOnce();
    const loaded = await db.loadAll.mock.results[0].value;
    expect(Object.keys(loaded).sort()).toEqual(['attachments', 'books', 'collageStates', 'items', 'meta']);
    expect(db.readFileCalls).not.toHaveBeenCalled();

    await expect(db.repo.readFile('idb-file:k')).resolves.toBe(blob1);
    await expect(db.repo.readFile('x')).resolves.toBeNull();
    expect(db.readFileCalls).toHaveBeenCalledTimes(1);
    expect(db.readFileCalls).toHaveBeenCalledWith('k');
  });
});

describe('WP-2-4 editor', () => {
  it('초안 첨부와 노트 이동을 함께 저장하며 충돌·용량 실패 시 파일을 남기지 않는다', async () => {
    const { repo, read, files, failNextWrite } = memoryDb();
    const original = await repo.addTextItem('메모');
    const destination = await repo.createBook({ name: '여행' });
    const file = new File(['image'], 'memo.png', { type: 'image/png' });
    const input = {
      base: { content: original.content, bookId: original.bookId },
      patch: { content: '수정\n![[draft-file]]', bookId: destination.id },
      draftFiles: new Map([['draft-file', file]]),
    };
    await expect(repo.updateEditorItem(original.id, { ...input, base: { content: '낡은 내용' } }))
      .rejects.toMatchObject({ message: 'editor_conflict' });
    failNextWrite();
    await expect(repo.updateEditorItem(original.id, input)).rejects.toMatchObject({ code: 'quota' });
    expect(read().items).toEqual([original]);
    expect(read().attachments).toEqual([]);
    expect(files().size).toBe(0);

    const saved = await repo.updateEditorItem(original.id, input);
    const [attachment] = read().attachments;
    expect(saved.bookId).toBe(destination.id);
    expect(extractAttachmentTokens(saved.content)).toEqual([attachment.id]);
    expect(attachment).toMatchObject({ itemId: original.id, kind: 'image' });
    expect(repo.getSnapshot().attachments).toEqual([attachment]);
    await expect(repo.readFile(attachment.localUri!)).resolves.toBe(file);
  });

  it('U-29 생성·수정·재시작과 공백·한도·커밋 실패 시 롤백을 검증한다', async () => {
    const a = book('a', { updatedAt: NOW - 10 });
    const b = book('b', { name: '둘째', isDefault: false, updatedAt: NOW - 5 });
    let tick = NOW;
    const db = memoryDb({ books: [a, b], meta: { defaultBookId: a.id } });
    const repo = createNotesRepo(db.adapter, { now: () => ++tick, random: deps.random });

    await expect(repo.createEditorItem({ title: '제목만', content: '  \n\t ' })).rejects.toMatchObject({ code: 'empty' });
    await expect(repo.createEditorItem({ title: '가'.repeat(121), content: '본문' }))
      .rejects.toMatchObject({ code: 'invalid', message: 'title_too_long' });

    const created = await repo.createEditorItem({ title: '  제목  ', content: '**굵게**\r\n- 하나', bookId: a.id });
    expect(created.title).toBe('제목');
    expect(created.content).toBe('**굵게**\n- 하나');
    expect(created.bookId).toBe(a.id);

    const updated = await repo.updateEditorItem(created.id, {
      base: { title: created.title, content: created.content, tags: created.tags, bookId: created.bookId },
      patch: { title: '수정 제목', content: '**굵게**\n- 하나\n1. 둘', tags: ['Work', '  memo '], bookId: b.id },
    });
    expect(updated.title).toBe('수정 제목');
    expect(updated.tags).toEqual(['work', 'memo']);
    expect(updated.bookId).toBe(b.id);
    expect(updated.updatedAt).toBeGreaterThan(created.updatedAt);

    // 실변경 없는 저장은 쓰기와 발행이 없다
    const listener = vi.fn();
    repo.subscribe(listener);
    const noop = await repo.updateEditorItem(created.id, {
      base: { title: updated.title, bookId: updated.bookId },
      patch: { title: '  수정 제목 ', bookId: b.id },
    });
    expect(noop.updatedAt).toBe(updated.updatedAt);
    expect(listener).not.toHaveBeenCalled();

    // 커밋 실패 시 기존 행·snapshot 유지
    db.failNextWrite();
    await expect(repo.updateEditorItem(created.id, {
      base: { title: updated.title },
      patch: { title: '실패할 제목' },
    })).rejects.toMatchObject({ code: 'quota' });
    expect(repo.getSnapshot().items[0].title).toBe('수정 제목');

    // 재시작 후 재조회 일치
    const restarted = createNotesRepo(db.adapter, { now: () => ++tick, random: deps.random });
    await restarted.init();
    expect(restarted.getSnapshot().items[0]).toEqual(updated);
  });

  it('U-30 이동·삭제·동시 편집 경합과 타 필드·사용자 썸네일 보존을 검증한다', async () => {
    const a = book('a');
    const b = book('b', { name: '둘째', isDefault: false });
    let tick = NOW;
    let seq = 1;
    const db = memoryDb({ books: [a, b], meta: { defaultBookId: a.id } });
    const repo = createNotesRepo(db.adapter, { now: () => ++tick, random: (bytes) => bytes.fill(seq++) });
    const created = await repo.createEditorItem({ title: '원본', content: '본문', bookId: a.id });
    // 사용자 지정 썸네일 시뮬레이션
    const seeded = db.read().items[0];
    await db.adapter.transact(['items'], {}, () => ({
      write: { items: [{ ...seeded, thumbnailLocalUri: 'idb-file:user-thumb', thumbnailSource: 'user' }] },
      result: null,
    }));

    // 서로 다른 필드 변경은 최신 값과 병합·보존
    const titleSaved = await repo.updateEditorItem(created.id, {
      base: { title: '원본' },
      patch: { title: '새 제목' },
    });
    const tagsSaved = await repo.updateEditorItem(created.id, {
      base: { tags: [] },
      patch: { tags: ['alpha'] },
    });
    expect(tagsSaved.title).toBe('새 제목');
    expect(tagsSaved.tags).toEqual(['alpha']);
    expect(tagsSaved.thumbnailSource).toBe('user');
    expect(tagsSaved.thumbnailLocalUri).toBe('idb-file:user-thumb');

    // 같은 필드 동시 수정은 editor_conflict로 거절, 쓰기·발행 0회
    const onEmit = vi.fn();
    repo.subscribe(onEmit);
    await expect(repo.updateEditorItem(created.id, {
      base: { title: '원본' },
      patch: { title: '충돌 제목' },
    })).rejects.toMatchObject({ code: 'invalid', message: 'editor_conflict' });
    expect(onEmit).not.toHaveBeenCalled();
    expect(db.read().items[0].title).toBe(titleSaved.title);

    // 삭제된 노트로 이동 거절, 삭제 후 저장 거절
    await repo.deleteBook(b.id, 'move');
    await expect(repo.updateEditorItem(created.id, {
      base: { bookId: a.id },
      patch: { bookId: b.id },
    })).rejects.toMatchObject({ code: 'book_unavailable' });

    const c = await repo.createBook({ name: '삭제할 노트' });
    const moved = await repo.updateEditorItem(created.id, {
      base: { bookId: a.id },
      patch: { bookId: c.id },
    });
    expect(moved.bookId).toBe(c.id);
    await repo.deleteBook(c.id, 'delete');
    await expect(repo.updateEditorItem(created.id, {
      base: { content: moved.content },
      patch: { content: '삭제 뒤 저장' },
    })).rejects.toMatchObject({ code: 'invalid', message: 'item_unavailable' });
    expect(db.read().items.filter((row) => row.bookId === c.id && row.deletedAt == null)).toHaveLength(0);
  });

  it('U-31 태그 정규화·순위·자동완성과 파일·URL 메모 편집 및 토큰 주입 차단을 검증한다', async () => {
    expect(normalizeTags(['  React ', 'react', '', '   ', '한글', 'A'.repeat(20)]))
      .toEqual(['react', '한글', 'a'.repeat(20)]);
    expect(() => normalizeTags(['a'.repeat(21)])).toThrowError(NotesError);
    expect(() => normalizeTags(Array.from({ length: 11 }, (_, i) => `t${i}`))).toThrowError(NotesError);
    expect(normalizeTags(Array.from({ length: 10 }, (_, i) => `t${i}`))).toHaveLength(10);

    const a = book('a');
    let tick = NOW;
    let seq = 1;
    const db = memoryDb({ books: [a], meta: { defaultBookId: a.id } });
    const repo = createNotesRepo(db.adapter, { now: () => ++tick, random: (bytes) => bytes.fill(seq++) });

    const m1 = await repo.createEditorItem({ title: null, content: '메모1' });
    const m2 = await repo.createEditorItem({ title: null, content: '메모2' });
    await repo.updateEditorItem(m1.id, {
      base: { tags: [] },
      patch: { tags: ['ab1', 'ab2', 'ab3', 'ab4', 'ab5', 'ab6'] },
    });
    await repo.updateEditorItem(m2.id, {
      base: { tags: [] },
      patch: { tags: ['ab6', 'ab2'] },
    });
    expect(rankTags(repo.getSnapshot().items).slice(0, 2)).toEqual([
      { tag: 'ab2', count: 2 }, { tag: 'ab6', count: 2 },
    ]);
    expect(suggestTags(repo.getSnapshot().items, ' AB ', ['ab2'])).toEqual(['ab6', 'ab1', 'ab3', 'ab4', 'ab5']);

    // 파일 메모 편집: 토큰 보존, 변조·타 아이템 토큰 주입 거절
    const fileBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const { item: fileItem, attachment } = await repo.addFileItem(Object.assign(fileBlob, { name: 'p.png' }));
    const editedFile = await repo.updateEditorItem(fileItem.id, {
      base: { content: fileItem.content },
      patch: { content: `앞 설명\n![[${attachment.id}]]\n뒤 설명` },
    });
    expect(editedFile.type).toBe('image');
    expect(editedFile.content).toBe(`앞 설명\n![[${attachment.id}]]\n뒤 설명`);
    // WP-2C-2: 토큰 빼기는 허용된다(첨부는 소프트 삭제). 처음 보는 토큰 주입은 계속 거절한다.
    await expect(repo.updateEditorItem(fileItem.id, {
      base: { content: editedFile.content },
      patch: { content: `${editedFile.content}\n![[unknown]]` },
    })).rejects.toMatchObject({ code: 'invalid', message: 'attachment_token_invalid' });
    await expect(repo.updateEditorItem(m1.id, {
      base: { content: m1.content },
      patch: { content: `주입 ![[${attachment.id}]]` },
    })).rejects.toMatchObject({ code: 'invalid', message: 'attachment_token_invalid' });

    // 단독 URL 메모에 설명 추가해도 원본 URL·유형 보존
    const urlItem = await repo.addTextItem('https://youtu.be/abc123');
    const urlEdited = await repo.updateEditorItem(urlItem.id, {
      base: { content: urlItem.content },
      patch: { content: 'https://youtu.be/abc123\n참고 메모' },
    });
    expect(urlEdited.type).toBe('video');
    expect(urlEdited.sourceUrl).toBe('https://youtu.be/abc123');
  });
});

describe('WP-2B-1 addQuickItem', () => {
  const file = (name: string, type = 'image/png', bytes = [1, 2, 3]) => new File([new Uint8Array(bytes)], name, { type });

  it('U-32 파일 3개와 설명을 메모 1·첨부 3·blob 3으로 선택 순서대로 저장한다', async () => {
    const { repo, b, read, files, transact } = await fileFixture();
    const before = files().size;
    const list = [file('a.webm', 'video/webm'), file('b.png'), file('c.mp3', 'audio/mpeg')];
    const { item, attachments } = await repo.addQuickItem({ content: '  바다\n둘째 줄  ', files: list, bookId: b.id });
    expect(transact).toHaveBeenCalledOnce();
    expect(transact.mock.calls[0][0]).toEqual(['books', 'items', 'attachments', 'files', 'meta']);
    expect(attachments.map((at) => at.kind)).toEqual(['video', 'image', 'music']);
    expect(item.content).toBe(`${attachments.map((at) => `![[${at.id}]]`).join('\n')}\n바다\n둘째 줄`);
    expect(item).toMatchObject({ bookId: b.id, type: 'video', title: null, sourceUrl: null, thumbnailSource: 'procedural' });
    expect(displayTitle(item)).toBe('바다');
    expect(read().items).toEqual([item]);
    expect(read().attachments).toHaveLength(3);
    expect(files().size).toBe(before + 3);
    expect(attachments.every((at) => at.itemId === item.id && at.uploadState === 'local')).toBe(true);
    for (const [index, at] of attachments.entries()) {
      await expect(repo.readFile(at.localUri!)).resolves.toBe(list[index]);
    }
    expect(repo.getSnapshot().items[0]).toEqual(item);
    expect(repo.getSnapshot().attachments).toEqual(attachments);
  });

  it('U-32b 설명이 없으면 첫 파일 이름이 제목이고, 파일이 없으면 텍스트 저장과 같다', async () => {
    const { repo, b } = await fileFixture();
    const only = await repo.addQuickItem({ content: '  ', files: [file(' 사진.png ')], bookId: b.id });
    expect(only.item).toMatchObject({ title: '사진.png', content: `![[${only.attachments[0].id}]]`, type: 'image' });
    const text = await repo.addQuickItem({ content: 'https://youtu.be/x', files: [], bookId: b.id });
    expect(text).toMatchObject({ attachments: [], item: { type: 'video', sourceUrl: 'https://youtu.be/x' } });
    await expect(repo.addQuickItem({ content: ' ', files: [], bookId: b.id })).rejects.toMatchObject({ code: 'empty' });
  });

  it('U-32c 잘못된 파일이나 11개째는 아무것도 쓰지 않는다', async () => {
    const { repo, b, read, files, transact } = await fileFixture();
    await expect(repo.addQuickItem({ content: 'x', files: [file('a.png'), file('a.pdf', 'application/pdf')], bookId: b.id }))
      .rejects.toMatchObject({ code: 'invalid', message: 'file_unsupported' });
    await expect(repo.addQuickItem({ content: '', files: Array.from({ length: 11 }, () => file('a.png')), bookId: b.id }))
      .rejects.toMatchObject({ code: 'invalid', message: 'too_many_files' });
    expect(transact).not.toHaveBeenCalled();
    expect(read().items).toEqual([]);
    expect(files().size).toBe(0);
  });

  it('U-33 쓰기 중 QuotaExceededError면 메모·첨부·blob이 0건이다', async () => {
    const { repo, b, read, files, failNextWrite } = await fileFixture();
    failNextWrite();
    await expect(repo.addQuickItem({ content: '설명', files: [file('a.png'), file('b.png')], bookId: b.id }))
      .rejects.toMatchObject({ code: 'quota' });
    expect(read().items).toEqual([]);
    expect(read().attachments).toEqual([]);
    expect(files().size).toBe(0);
    expect(repo.getSnapshot().items).toEqual([]);
    expect(repo.getSnapshot().attachments).toEqual([]);
  });

  it('U-34 삭제된 노트가 대상이면 book_unavailable이고 쓰기가 없다', async () => {
    const a = book('a');
    const gone = book('gone', { isDefault: false, deletedAt: NOW });
    const db = memoryDb({ books: [a, gone], meta: { defaultBookId: a.id } });
    const repo = createNotesRepo(db.adapter, counterDeps());
    await expect(repo.addQuickItem({ content: '설명', files: [file('a.png')], bookId: gone.id }))
      .rejects.toMatchObject({ code: 'book_unavailable' });
    expect(db.read().items).toEqual([]);
    expect(db.read().attachments).toEqual([]);
    expect(db.files().size).toBe(0);
  });
});

describe('WP-2B-3 book cover', () => {
  const image = (bytes: number[], type = 'image/webp') => new Blob([new Uint8Array(bytes)], { type });
  const fixture = () => {
    const a = book('a');
    const fx = memoryDb({ books: [a], meta: { defaultBookId: a.id } });
    return { ...fx, a };
  };

  it('U-36 이미지 표지는 idb-file:cover:<bookId>: 키로 저장되고 readFile로 읽히며 대체 표지가 남는다', async () => {
    const { repo, files } = fixture();
    const created = await repo.createBook({ name: '사진', coverImage: image([1, 2, 3]) });
    expect(created.coverLocalUri).toMatch(new RegExp(`^idb-file:cover:${created.id}:`));
    expect(created.coverPreset).toBe('cover-2');
    expect([...files().keys()]).toContain(created.coverLocalUri!.slice('idb-file:'.length));
    expect(await repo.readFile(created.coverLocalUri!)).toBeInstanceOf(Blob);
    expect(await repo.createBook({ name: '이미지 아님', coverImage: image([1], 'text/plain') }).catch((e: NotesError) => e.message))
      .toBe('cover_invalid');
  });

  it('U-37 표지 교체는 새 blob 쓰기·이전 blob 삭제를 한 트랜잭션에서 하고 실패하면 둘 다 그대로다', async () => {
    const { adapter, files, read, transact, failNextWrite } = fixture();
    let time = NOW;
    const repo = createNotesRepo(adapter, { ...deps, now: () => time++ });
    const created = await repo.createBook({ name: '사진', coverImage: image([1]) });
    const oldKey = created.coverLocalUri!.slice('idb-file:'.length);
    transact.mockClear();
    failNextWrite();
    await expect(repo.updateBook(created.id, { name: '사진', coverImage: image([2]) })).rejects.toMatchObject({ code: 'quota' });
    expect(files().has(oldKey)).toBe(true);
    expect(read().books.find((row) => row.id === created.id)?.coverLocalUri).toBe(created.coverLocalUri);
    const sizeBefore = files().size;
    transact.mockClear();
    const next = await repo.updateBook(created.id, { name: '사진', coverImage: image([2, 2]) });
    expect(transact).toHaveBeenCalledOnce();
    expect(next.coverLocalUri).not.toBe(created.coverLocalUri);
    expect(files().has(oldKey)).toBe(false);
    expect(files().has(next.coverLocalUri!.slice('idb-file:'.length))).toBe(true);
    expect(files().size).toBe(sizeBefore);
    // 생략하면 유지, null이면 제거(blob도 삭제)
    expect((await repo.updateBook(created.id, { name: '이름만' })).coverLocalUri).toBe(next.coverLocalUri);
    const removed = await repo.updateBook(created.id, { name: '제거', coverPreset: 'solid-2', coverImage: null });
    expect(removed).toMatchObject({ coverLocalUri: null, coverPreset: 'solid-2' });
    expect(files().size).toBe(sizeBefore - 1);
  });

  it('U-37b 이 노트 표지 형식이 아닌 키는 지우지 않는다', async () => {
    const other: StoredFile = { key: 'thumb-1', blob: image([9]), mimeType: 'image/webp', bytes: 1, createdAt: NOW };
    const a = book('a');
    const b = book('b', { isDefault: false, coverLocalUri: 'idb-file:thumb-1' });
    const fx = memoryDb({ books: [a, b], meta: { defaultBookId: a.id } }, [other]);
    await fx.repo.updateBook('b', { name: '첫 노트', coverImage: null });
    expect(fx.files().has('thumb-1')).toBe(true);
  });

  it('U-38 단색 solid-1~8은 저장·재읽기되고 cover-9·solid-0은 거부한다', async () => {
    const { repo, read } = fixture();
    const created = await repo.createBook({ name: '단색', coverPreset: 'solid-3' });
    expect(read().books.find((row) => row.id === created.id)).toMatchObject({ coverPreset: 'solid-3', coverLocalUri: null });
    for (const bad of ['cover-9', 'solid-0', 'solid-9']) {
      await expect(repo.createBook({ name: 'x', coverPreset: bad })).rejects.toMatchObject({ message: 'cover_invalid' });
    }
  });

  it('R2 신규 zine 생성과 명시 수정은 차단하고 기존 16종만 왕복한다', async () => {
    for (const base of ['cover','solid']) for (let i=1; i<=8; i++) {
      const { repo, read } = fixture();
      const coverPreset = `${base}-${i}`;
      const created = await repo.createBook({ name: '겨울', coverPreset });
      const before = read().books;
      for (const id of ['zine-1','zine-2','zine-3','zine-4']) {
        const input = { name: '변경', coverPreset: id };
        await expect(repo.createBook(input)).rejects.toMatchObject({ message: 'cover_invalid' });
        await expect(repo.updateBook(created.id, input)).rejects.toMatchObject({ message: 'cover_invalid' });
      }
      expect(read().books).toEqual(before);
      expect(read().books.find(b => b.id === created.id)?.coverPreset).toBe(coverPreset);
    }
  });

  it('U-39 기존 v2 행(cover-*, coverLocalUri=null)은 이관 없이 기본 표지로 읽힌다', async () => {
    const { repo, a } = fixture();
    await repo.init();
    expect(repo.getSnapshot().books[0]).toEqual(a);
    expect(repo.getSnapshot().books[0].coverLocalUri).toBeNull();
  });
});

const DAY = 24 * 60 * 60 * 1000;

function memo(id: string, bookId: string, overrides: Partial<Item> = {}): Item {
  return {
    id, bookId, type: 'text', typeLocked: false, title: null, content: id, sourceUrl: null, linkMeta: null,
    thumbnailLocalUri: null, thumbnailRemoteKey: null, thumbnailSource: 'procedural', tags: [], color: '#c8a88b',
    lastSeenAt: null, seenCount: 0, embedding: null, createdAt: NOW, updatedAt: NOW, deletedAt: null, ...overrides,
  };
}

function attach(id: string, itemId: string, overrides: Partial<Attachment> = {}): Attachment {
  return {
    id, itemId, kind: 'image', mimeType: 'image/png', localUri: `idb-file:${id}`, remoteKey: null, bytes: 1,
    width: null, height: null, durationMs: null, uploadState: 'local', createdAt: NOW, updatedAt: NOW, deletedAt: null,
    ...overrides,
  };
}

/** now 기준 age 만큼 전에 만든 것처럼 보이는 files 키(UUID v7). */
function keyAged(age: number): string {
  return uuidv7(NOW - age, (bytes) => bytes.fill(0x11));
}

function stored(key: string): StoredFile {
  return { key, blob: new Blob(['x']), mimeType: 'image/png', bytes: 1, createdAt: NOW };
}

describe('WP-2C-1 메모 삭제·복구·정리', () => {
  it('U-41 restoreItem은 같은 리비전의 메모·같은 시각 첨부만 되살리고 나머지는 쓰기 0이다', async () => {
    const a = book('a');
    const other = attach('x', 'other');
    const fx = memoryDb({
      books: [a], meta: { defaultBookId: 'a' },
      items: [memo('m1', 'a', { createdAt: NOW - 2 }), memo('m2', 'a', { createdAt: NOW - 1 }), memo('other', 'a')],
      attachments: [attach('p', 'm1'), attach('q', 'm1', { deletedAt: NOW - 5 }), other],
    });
    const { repo } = fx;
    await repo.init();
    const { revision } = await repo.deleteItem('m1');
    expect(revision).toBe(NOW);
    expect(repo.getSnapshot().items.map((row) => row.id)).toEqual(['other', 'm2']);
    expect(repo.getSnapshot().attachments.map((row) => row.id)).toEqual(['x']);
    expect(fx.read().attachments.find((row) => row.id === 'x')?.deletedAt).toBeNull();

    // 다른 리비전은 거부하고 아무것도 쓰지 않는다.
    const before = fx.read();
    await expect(repo.restoreItem('m1', revision + 1)).rejects.toMatchObject({ code: 'invalid', message: 'item_unavailable' });
    expect(fx.read()).toEqual(before);

    const back = await repo.restoreItem('m1', revision);
    expect(back.deletedAt).toBeNull();
    // 원래 자리(createdAt 내림차순)로 돌아오고, 따로 지워 둔 첨부 q는 그대로 지워져 있다.
    expect(repo.getSnapshot().items.map((row) => row.id)).toEqual(['other', 'm2', 'm1']);
    expect(repo.getSnapshot().attachments.map((row) => row.id).sort()).toEqual(['p', 'x']);
    expect(fx.read().attachments.find((row) => row.id === 'q')?.deletedAt).toBe(NOW - 5);

    // 이미 되살렸거나 행이 없으면 거부한다.
    await expect(repo.restoreItem('m1', revision)).rejects.toMatchObject({ message: 'item_unavailable' });
    await expect(repo.restoreItem('nope', revision)).rejects.toMatchObject({ message: 'item_unavailable' });
    await expect(repo.deleteItem('nope')).rejects.toMatchObject({ message: 'item_unavailable' });
  });

  it('U-41b 노트가 비활성이면 book_unavailable, 노트 연쇄 삭제 리비전과 어긋나면 item_unavailable', async () => {
    const a = book('a');
    const b = book('b', { isDefault: false });
    const fx = memoryDb({ books: [a, b], meta: { defaultBookId: 'a' }, items: [memo('m', 'b'), memo('c', 'b')] });
    const { repo } = fx;
    await repo.init();
    const { revision } = await repo.deleteItem('m');
    // c는 노트와 함께 지워진다(노트 삭제 시각 = NOW). m은 revision(NOW)이 같아 노트만 비활성이면 book_unavailable이다.
    await repo.deleteBook('b', 'delete');
    const before = fx.read();
    await expect(repo.restoreItem('m', revision)).rejects.toMatchObject({ code: 'book_unavailable' });
    expect(fx.read()).toEqual(before);
    // 노트 연쇄로 지워진 메모는 다른 시각의 리비전으로는 되살릴 수 없다.
    await expect(repo.restoreItem('c', revision - 1)).rejects.toMatchObject({ message: 'item_unavailable' });
  });

  it('U-42 정리 경계: now-30일+1은 남고 now-30일은 행·첨부·blob이 지워진다', async () => {
    const a = book('a');
    const oldKey = keyAged(40 * DAY);
    const keptKey = keyAged(45 * DAY);
    const fx = memoryDb({
      books: [a, book('gone', { isDefault: false, deletedAt: NOW - RETENTION_MS, coverLocalUri: `idb-file:cover:gone:${oldKey}` }),
        book('stay', { isDefault: false, deletedAt: NOW - RETENTION_MS + 1 })],
      meta: { defaultBookId: 'a' },
      items: [
        memo('edge', 'a', { deletedAt: NOW - RETENTION_MS, thumbnailLocalUri: `idb-file:${oldKey}` }),
        memo('fresh', 'a', { deletedAt: NOW - RETENTION_MS + 1, thumbnailLocalUri: `idb-file:${keptKey}` }),
        memo('live', 'a'),
      ],
      attachments: [attach('a-edge', 'edge', { deletedAt: NOW - RETENTION_MS }), attach('a-fresh', 'fresh', { deletedAt: NOW - RETENTION_MS + 1 })],
    }, [stored(oldKey), stored(keptKey), stored('a-edge'), stored('a-fresh')]);
    // a-edge·a-fresh는 UUID가 아니라 시각을 읽을 수 없어 참조가 끊겨도 지우지 않는다(U-43과 같은 규칙).
    await fx.repo.init();
    const counts = await fx.repo.purgeExpired();
    expect(counts).toEqual({ items: 1, attachments: 1, books: 1, files: 1 });
    expect(fx.read().items.map((row) => row.id).sort()).toEqual(['fresh', 'live']);
    expect(fx.read().attachments.map((row) => row.id)).toEqual(['a-fresh']);
    expect(fx.read().books.map((row) => row.id).sort()).toEqual(['a', 'stay']);
    // 지워진 표지·썸네일 키만 사라지고, 30일 안의 삭제 행이 가리키는 blob은 남는다.
    expect([...fx.files().keys()].sort()).toEqual([keptKey, 'a-edge', 'a-fresh'].sort());
  });

  it('U-43 무참조 blob은 생성 30일부터 지우고 읽을 수 없는 키·참조된 키는 남기며 실패하면 전부 남는다', async () => {
    const a = book('a');
    const day29 = keyAged(29 * DAY);
    const day30 = keyAged(30 * DAY);
    const used = keyAged(90 * DAY);
    const fx = memoryDb({
      books: [a], meta: { defaultBookId: 'a' },
      items: [memo('live', 'a', { thumbnailLocalUri: `idb-file:${used}` })],
    }, [stored(day29), stored(day30), stored(used), stored('not-a-uuid'), stored('cover:a:garbage')]);
    await fx.repo.init();
    fx.failNextWrite();
    await expect(fx.repo.purgeExpired()).rejects.toMatchObject({ code: 'quota' });
    expect(fx.files().size).toBe(5);
    expect(await fx.repo.purgeExpired()).toEqual({ items: 0, attachments: 0, books: 0, files: 1 });
    expect([...fx.files().keys()].sort()).toEqual([day29, used, 'not-a-uuid', 'cover:a:garbage'].sort());
  });

  it('U-44 삭제 뒤 늦은 updateEditorItem·applyMedia는 쓰기 0이고 snapshot에서 되살아나지 않는다', async () => {
    const a = book('a');
    const fx = memoryDb({
      books: [a], meta: { defaultBookId: 'a' }, items: [memo('m', 'a', { content: '![[p]]' })], attachments: [attach('p', 'm')],
    });
    await fx.repo.init();
    await fx.repo.deleteItem('m');
    const before = fx.read();
    await expect(fx.repo.updateEditorItem('m', { base: { content: '![[p]]' }, patch: { title: '늦은 저장' } }))
      .rejects.toMatchObject({ message: 'item_unavailable' });
    expect(await fx.repo.applyMedia('m', 'p', { width: 1, height: 1, durationMs: null, thumbnail: null })).toBe(false);
    expect(fx.read()).toEqual(before);
    expect(fx.repo.getSnapshot().items).toEqual([]);
  });
});

describe('WP-2C-2 S-02 파일 첨부 편집', () => {
  const png = (name: string) => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });
  const mp3 = (name: string) => new File([new Uint8Array([1, 2, 3])], name, { type: 'audio/mpeg' });
  const tok = (id: string) => `![[${id}]]`;
  // 같은 시각·같은 난수면 ID가 겹치므로 증가 난수 deps를 쓴다.
  const mkDb = (seed: Parameters<typeof memoryDb>[0]) => {
    const fx = memoryDb(seed);
    return { ...fx, repo: createNotesRepo(fx.adapter, counterDeps()) };
  };

  it('U-45 insertAttachments는 줄바꿈 규칙대로 토큰을 넣고 토큰 안 위치는 끝으로 옮기며 한 트랜잭션에 쓴다', async () => {
    const a = book('a');
    const fx = mkDb({ books: [a], meta: { defaultBookId: 'a' }, items: [memo('m', 'a', { content: '첫 줄\n둘째 줄' })] });
    await fx.repo.init();
    fx.transact.mockClear();
    const first = await fx.repo.insertAttachments('m', { baseContent: '첫 줄\n둘째 줄', at: '첫 줄\n'.length, files: [png('a.png'), mp3('b.mp3')] });
    expect(fx.transact).toHaveBeenCalledOnce();
    expect(fx.transact.mock.calls[0][0]).toEqual(['books', 'items', 'attachments', 'files', 'meta']);
    const [p1, p2] = first.attachments;
    expect([p1.kind, p2.kind]).toEqual(['image', 'music']);
    expect(first.item.content).toBe(`첫 줄\n${tok(p1.id)}\n${tok(p2.id)}\n둘째 줄`);
    expect(first.item.type).toBe('image'); // 첫 유효 블록이 생겼으므로 유형이 따라간다
    expect(fx.read().attachments).toHaveLength(2);
    expect(fx.files().size).toBe(2);

    // 줄 한가운데: 앞뒤에 줄바꿈이 붙는다.
    const mid = await fx.repo.insertAttachments('m', { baseContent: first.item.content, at: 1, files: [png('c.png')] });
    expect(mid.item.content).toBe(`첫\n${tok(mid.attachments[0].id)}\n 줄\n${tok(p1.id)}\n${tok(p2.id)}\n둘째 줄`);

    // 토큰 안을 가리키는 위치는 토큰 끝으로 옮긴다.
    const at = mid.item.content.indexOf(tok(p1.id)) + 3;
    const inside = await fx.repo.insertAttachments('m', { baseContent: mid.item.content, at, files: [png('d.png')] });
    const d = inside.attachments[0];
    expect(inside.item.content).toContain(`${tok(p1.id)}\n${tok(d.id)}\n${tok(p2.id)}`);

    // 맨 앞에 넣으면 첫 블록이 되어 유형이 바뀌고, typeLocked면 유지한다.
    const head = await fx.repo.insertAttachments('m', { baseContent: inside.item.content, at: 0, files: [mp3('e.mp3')] });
    expect(head.item.type).toBe('music');
    const b = book('b');
    const lockedFx = mkDb({ books: [b], meta: { defaultBookId: 'b' }, items: [memo('l', 'b', { content: '글', typeLocked: true })] });
    await lockedFx.repo.init();
    const locked = await lockedFx.repo.insertAttachments('l', { baseContent: '글', at: 0, files: [png('f.png')] });
    expect(locked.item.type).toBe('text');
  });

  it('U-45b 링크 카드가 첫 블록이면 뒤에 파일을 넣어도 유형·sourceUrl이 카드를 따른다', async () => {
    const a = book('a');
    const content = '![[link:https://youtu.be/abc]]\n글';
    const fx = mkDb({ books: [a], meta: { defaultBookId: 'a' },
      items: [memo('m', 'a', { content, type: 'video', sourceUrl: 'https://youtu.be/abc' })] });
    await fx.repo.init();
    const out = await fx.repo.insertAttachments('m', { baseContent: content, at: content.length, files: [png('a.png')] });
    expect(out.item.type).toBe('video');
    expect(out.item.sourceUrl).toBe('https://youtu.be/abc');
  });

  it('U-46 상한 초과·기준 본문 불일치·쿼터 실패는 쓰기 0이다', async () => {
    const a = book('a');
    const ids = Array.from({ length: 9 }, (_, i) => `p${i}`);
    const content = ids.map(tok).join('\n');
    const fx = mkDb({
      books: [a], meta: { defaultBookId: 'a' }, items: [memo('m', 'a', { content, type: 'image' })],
      attachments: ids.map((id) => attach(id, 'm')),
    });
    await fx.repo.init();
    const before = fx.read();
    await expect(fx.repo.insertAttachments('m', { baseContent: content, at: 0, files: [png('x.png'), png('y.png')] }))
      .rejects.toMatchObject({ code: 'invalid', message: 'too_many_attachments' });
    await expect(fx.repo.insertAttachments('m', { baseContent: '다른 본문', at: 0, files: [png('x.png')] }))
      .rejects.toMatchObject({ code: 'invalid', message: 'editor_conflict' });
    fx.failNextWrite();
    await expect(fx.repo.insertAttachments('m', { baseContent: content, at: 0, files: [png('x.png')] }))
      .rejects.toMatchObject({ code: 'quota' });
    expect(fx.read()).toEqual(before);
    expect(fx.files().size).toBe(0);
    expect(fx.repo.getSnapshot().attachments).toHaveLength(9);
    await expect(fx.repo.insertAttachments('m', { baseContent: content, at: 0, files: [] }))
      .rejects.toMatchObject({ code: 'empty' });
  });

  it('U-47 updateEditorItem은 순서 변경·토큰 빼기·되돌리기를 허용하고 남의·중복·상한 초과는 거부한다', async () => {
    const a = book('a');
    const fx = mkDb({
      books: [a], meta: { defaultBookId: 'a' },
      items: [memo('m', 'a', { content: `${tok('p')}\n${tok('q')}`, type: 'image' }), memo('o', 'a')],
      attachments: [
        attach('p', 'm'),
        attach('q', 'm', { kind: 'video', mimeType: 'video/mp4' }),
        attach('x', 'o'),
        attach('deleted-other', 'o', { deletedAt: NOW - 1 }),
      ],
    });
    await fx.repo.init();
    const c0 = `${tok('p')}\n${tok('q')}`;
    // 순서 변경 → 첫 블록이 q(video)로 바뀌어 유형이 따라간다.
    const swapped = await fx.repo.updateEditorItem('m', { base: { content: c0 }, patch: { content: `${tok('q')}\n${tok('p')}` } });
    expect(swapped.type).toBe('video');
    // 빼기 → 소유 첨부 소프트 삭제, blob 유지(쓰기에 deleteFiles 없음), snapshot에서 제외
    const c1 = swapped.content;
    const removed = await fx.repo.updateEditorItem('m', { base: { content: c1 }, patch: { content: `${tok('q')}\n글` } });
    const rowP = fx.read().attachments.find((at) => at.id === 'p');
    expect(rowP?.deletedAt).not.toBeNull();
    expect(fx.repo.getSnapshot().attachments.map((at) => at.id).sort()).toEqual(['q', 'x']);
    // 다시 넣기 → 같은 첨부 되살림
    const restored = await fx.repo.updateEditorItem('m', { base: { content: removed.content }, patch: { content: `${tok('q')}\n${tok('p')}` } });
    expect(fx.read().attachments.find((at) => at.id === 'p')?.deletedAt).toBeNull();
    expect(fx.repo.getSnapshot().attachments.map((at) => at.id).sort()).toEqual(['p', 'q', 'x']);
    // 다른 메모의 첨부는 삭제 상태여도 되살리거나 가져올 수 없다.
    const before = fx.read();
    for (const token of ['x', 'deleted-other', 'zz', 'p']) {
      const content = `${restored.content}\n${tok(token)}`;
      await expect(fx.repo.updateEditorItem('m', { base: { content: restored.content }, patch: { content } }))
        .rejects.toMatchObject({ code: 'invalid', message: 'attachment_token_invalid' });
      expect(fx.read()).toEqual(before);
    }
  });

  it('U-47b 10개에서 하나를 빼고 다른 파일을 넣은 뒤 뺀 토큰을 되돌리면 too_many_attachments이고 쓰기 0이다', async () => {
    const a = book('a');
    const ids = Array.from({ length: 10 }, (_, i) => `p${i}`);
    const content = ids.map(tok).join('\n');
    const fx = mkDb({
      books: [a], meta: { defaultBookId: 'a' }, items: [memo('m', 'a', { content, type: 'image' })],
      attachments: ids.map((id) => attach(id, 'm')),
    });
    await fx.repo.init();
    const without = ids.slice(1).map(tok).join('\n');
    const removed = await fx.repo.updateEditorItem('m', { base: { content }, patch: { content: without } });
    const { item } = await fx.repo.insertAttachments('m', { baseContent: removed.content, at: removed.content.length, files: [png('n.png')] });
    const before = fx.read();
    await expect(fx.repo.updateEditorItem('m', { base: { content: item.content }, patch: { content: `${tok('p0')}\n${item.content}` } }))
      .rejects.toMatchObject({ code: 'invalid', message: 'too_many_attachments' });
    expect(fx.read()).toEqual(before);
  });

  it('U-48 첫 블록이 바뀌면 자동 썸네일을 비우고(user는 유지) 첫 파일이 아닌 applyMedia는 썸네일을 쓰지 않는다', async () => {
    const a = book('a');
    const content = `${tok('p')}\n${tok('q')}`;
    const mk = (extra: Partial<Item>) => memo('m', 'a', { content, type: 'image', thumbnailLocalUri: 'idb-file:t', thumbnailSource: 'resize', ...extra });
    const atts = [attach('p', 'm'), attach('q', 'm')];
    const fx = mkDb({ books: [a], meta: { defaultBookId: 'a' }, items: [mk({})], attachments: atts });
    await fx.repo.init();
    const swapped = await fx.repo.updateEditorItem('m', { base: { content }, patch: { content: `${tok('q')}\n${tok('p')}` } });
    expect(swapped).toMatchObject({ thumbnailLocalUri: null, thumbnailSource: 'procedural' });

    const fu = mkDb({ books: [a], meta: { defaultBookId: 'a' }, items: [mk({ thumbnailSource: 'user' })], attachments: atts });
    await fu.repo.init();
    const kept = await fu.repo.updateEditorItem('m', { base: { content }, patch: { content: `${tok('q')}\n${tok('p')}` } });
    expect(kept).toMatchObject({ thumbnailLocalUri: 'idb-file:t', thumbnailSource: 'user' });

    const fa = mkDb({ books: [a], meta: { defaultBookId: 'a' }, items: [mk({ thumbnailLocalUri: null, thumbnailSource: 'procedural' })], attachments: atts });
    await fa.repo.init();
    const info = { width: 4, height: 3, durationMs: null, thumbnail: { blob: new Blob(['t'], { type: 'image/png' }), source: 'resize' as const } };
    await fa.repo.applyMedia('m', 'q', info);
    expect(fa.read().items[0]).toMatchObject({ thumbnailLocalUri: null, thumbnailSource: 'procedural' });
    expect(fa.read().attachments.find((at) => at.id === 'q')).toMatchObject({ width: 4, height: 3 });
    await fa.repo.applyMedia('m', 'p', info);
    expect(fa.read().items[0].thumbnailSource).toBe('resize');
  });
});

describe('WP-2C-3 링크 카드', () => {
  const card = (url: string) => `![[link:${url}]]`;
  const tok = (id: string) => `![[${id}]]`;
  const mkDb = (seed: Parameters<typeof memoryDb>[0]) => {
    const fx = memoryDb(seed);
    return { ...fx, repo: createNotesRepo(fx.adapter, counterDeps()) };
  };
  const edit = (fx: ReturnType<typeof mkDb>, base: string, content: string) =>
    fx.repo.updateEditorItem('m', { base: { content: base }, patch: { content } });

  it('U-49a extractLinkCards·extractAttachmentTokens는 카드와 파일 토큰을 나눈다', () => {
    const c = `글\n${tok('p')}\n${card('https://a.example/x')}\n${card('https://b.example')}`;
    expect(extractAttachmentTokens(c)).toEqual(['p']);
    expect(extractLinkCards(c)).toEqual(['https://a.example/x', 'https://b.example']);
    expect(extractLinkCards('![[link:http://a b]]')).toEqual(['http://a b']);
  });

  it('U-49b 잘못된 주소(ftp·공백·`]`·`[`)는 link_invalid이고 쓰기 0이다', async () => {
    const a = book('a');
    const fx = mkDb({ books: [a], meta: { defaultBookId: 'a' }, items: [memo('m', 'a', { content: '글' })] });
    await fx.repo.init();
    const before = fx.read();
    for (const bad of ['ftp://a.example', 'http://a b', 'http://a]b', 'http://a[b', 'a.example', '']) {
      await expect(edit(fx, '글', `글\n${card(bad)}`)).rejects.toMatchObject({ code: 'invalid', message: 'link_invalid' });
    }
    expect(fx.read()).toEqual(before);
    await expect(fx.repo.createEditorItem({ title: null, content: card('ftp://a.example') }))
      .rejects.toMatchObject({ code: 'invalid', message: 'link_invalid' });
  });

  it('U-49c 파일 9 + 카드 2는 too_many_attachments이고 쓰기 0이다', async () => {
    const a = book('a');
    const ids = Array.from({ length: 9 }, (_, i) => `p${i}`);
    const content = ids.map(tok).join('\n');
    const fx = mkDb({
      books: [a], meta: { defaultBookId: 'a' }, items: [memo('m', 'a', { content, type: 'image' })],
      attachments: ids.map((id) => attach(id, 'm')),
    });
    await fx.repo.init();
    const before = fx.read();
    await expect(edit(fx, content, `${content}\n${card('https://a.example')}\n${card('https://b.example')}`))
      .rejects.toMatchObject({ code: 'invalid', message: 'too_many_attachments' });
    expect(fx.read()).toEqual(before);
    const ok = await edit(fx, content, `${content}\n${card('https://a.example')}`);
    expect(ok.content.endsWith(card('https://a.example'))).toBe(true);
    // 카드가 한 칸을 차지하므로 파일 삽입은 거부된다.
    await expect(fx.repo.insertAttachments('m', {
      baseContent: ok.content, at: 0, files: [new File([new Uint8Array([1])], 'a.png', { type: 'image/png' })],
    })).rejects.toMatchObject({ code: 'invalid', message: 'too_many_attachments' });
  });

  it('U-49d 첫 블록이 카드면 type·sourceUrl이 따라가고 linkMeta는 비며 typeLocked는 유형을 유지한다', async () => {
    const a = book('a');
    const meta = { title: 't', description: null, image: null, fetchedAt: NOW };
    const fx = mkDb({ books: [a], meta: { defaultBookId: 'a' }, items: [memo('m', 'a', { content: '글' })] });
    await fx.repo.init();
    const yt = 'https://www.youtube.com/watch?v=abc';
    const one = await edit(fx, '글', `${card(yt)}\n글`);
    expect(one).toMatchObject({ type: 'video', sourceUrl: yt, linkMeta: null });

    const locked = mkDb({
      books: [a], meta: { defaultBookId: 'a' },
      items: [memo('m', 'a', { content: '글', type: 'image', typeLocked: true, linkMeta: meta as never })],
    });
    await locked.repo.init();
    const kept = await edit(locked, '글', `${card(yt)}\n글`);
    expect(kept).toMatchObject({ type: 'image', sourceUrl: yt, linkMeta: null });

    // 새 메모를 카드로 시작해도 같은 규칙이다.
    const made = await fx.repo.createEditorItem({ title: null, content: `${card('https://open.spotify.com/track/1')}\n메모` });
    expect(made).toMatchObject({ type: 'music', sourceUrl: 'https://open.spotify.com/track/1' });
  });

  it('U-49e 카드를 빼면 sourceUrl을 비우고 다시 판정한다(텍스트·둘째 카드·파일)', async () => {
    const a = book('a');
    const fx = mkDb({ books: [a], meta: { defaultBookId: 'a' }, items: [memo('m', 'a', { content: '글' })] });
    await fx.repo.init();
    const u1 = 'https://one.example/a';
    const u2 = 'https://www.youtube.com/watch?v=zz';
    const added = await edit(fx, '글', `글\n${card(u1)}`);
    expect(added).toMatchObject({ type: 'link', sourceUrl: u1 });
    const removed = await edit(fx, added.content, '글');
    expect(removed).toMatchObject({ type: 'text', sourceUrl: null, linkMeta: null });

    // 카드 2개 중 첫 카드를 빼면 둘째 카드 주소로 바뀐다.
    const two = await edit(fx, removed.content, `${card(u1)}\n${card(u2)}`);
    expect(two.sourceUrl).toBe(u1);
    const second = await edit(fx, two.content, card(u2));
    expect(second).toMatchObject({ type: 'video', sourceUrl: u2 });

    // 카드를 빼고 남은 첫 블록이 파일이면 그 파일 종류가 유형이고 sourceUrl은 null이다.
    const fy = mkDb({
      books: [a], meta: { defaultBookId: 'a' },
      items: [memo('m', 'a', { content: `${card(u1)}\n${tok('p')}`, type: 'link', sourceUrl: u1 })],
      attachments: [attach('p', 'm', { kind: 'music', mimeType: 'audio/mpeg' })],
    });
    await fy.repo.init();
    const file = await edit(fy, `${card(u1)}\n${tok('p')}`, tok('p'));
    expect(file).toMatchObject({ type: 'music', sourceUrl: null });
  });

  it('U-49f 단독 URL로 저장된 예전 메모의 sourceUrl은 글을 덧붙여도 유지된다', async () => {
    const a = book('a');
    const url = 'https://old.example/page';
    const fx = mkDb({
      books: [a], meta: { defaultBookId: 'a' }, items: [memo('m', 'a', { content: url, type: 'link', sourceUrl: url })],
    });
    await fx.repo.init();
    const next = await edit(fx, url, `${url}\n덧붙인 글`);
    expect(next).toMatchObject({ type: 'link', sourceUrl: url });
  });
});

describe('WP-3-3 local sync', () => {
  it('U-50 reads the clock before entering the transaction callback', async () => {
    const db = memoryDb({ books: [book('default')], items: [memo('m', 'default')] });
    const now = vi.fn(() => NOW);
    const repo = createNotesRepo(db.adapter, { ...deps, now });
    await repo.init();
    now.mockClear();
    db.beforeDecide.mockImplementation(() => expect(now).toHaveBeenCalledOnce());
    await repo.updateEditorItem('m', { base: {}, patch: { title: 'changed' } });
    expect(now).toHaveBeenCalledOnce();
  });

  it.each([false, true, null])('U-51 only an explicit persistence denial sets the notice state (%s)', async (decision) => {
    const db = memoryDb({ books: [book('default')] });
    db.requestPersist.mockResolvedValue(decision);
    const changed = vi.fn();
    db.repo.subscribe(changed);
    await db.repo.addTextItem('saved');
    expect(db.repo.getSnapshot().persistDenied).toBe(decision === false);
    await db.repo.updateEditorItem(db.repo.getSnapshot().items[0].id, { base: {}, patch: { title: 'changed' } });
    expect(db.requestPersist).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalled();
    await db.repo.dismissStorageNotice();
    const restarted = createNotesRepo(db.adapter, deps);
    await restarted.init();
    expect(restarted.getSnapshot()).toMatchObject({ storageNoticeDismissed: true, persistDenied: false });
  });

  it('U-52 retains every pending tombstone and its blob until the same revision is acknowledged', async () => {
    const old = NOW - RETENTION_MS;
    const key = uuidv7(old, deps.random);
    const uri = 'idb-file:' + key;
    const db = memoryDb({
      meta:{syncWriteV2:freshIds('books:default','books:deleted','items:m','attachments:a')},
      books: [book('default'), book('deleted', { deletedAt: old, isDefault: false, coverLocalUri: uri })],
      items: [memo('m', 'deleted', { deletedAt: old, thumbnailLocalUri: uri })],
      attachments: [attach('a', 'm', { deletedAt: old, localUri: uri })],
    }, [{ key, blob: new Blob(['x']), mimeType: 'image/png', bytes: 1, createdAt: old }]);
    const signal = new AbortController().signal;
    expect(await db.repo.connectSync('user', signal)).toBe(true);
    expect(await db.repo.purgeExpired()).toEqual({ books: 0, items: 0, attachments: 0, files: 0 });
    expect(db.files().has(key)).toBe(true);
    const sent = await db.repo.collectDirty();
    await db.repo.markSynced(
      { books: ['deleted'], items: ['m'], attachments: [], collageStates: [] },
      NOW,
      sent,
      'user',
      signal,
      await ticketFor(db, 'user', signal),
    );
    expect(await db.repo.purgeExpired()).toEqual({ books: 1, items: 1, attachments: 0, files: 0 });
    expect(db.files().has(key)).toBe(true);
    await db.repo.markSynced(
      { books: [], items: [], attachments: ['a'], collageStates: [] },
      NOW,
      sent,
      'user',
      signal,
      await ticketFor(db, 'user', signal),
    );
    expect(await db.repo.purgeExpired()).toEqual({ books: 0, items: 0, attachments: 1, files: 1 });
    expect(db.files().has(key)).toBe(false);
  });

  it('U-95 계정을 바꾸면 행과 파일을 모두 지우고 새 기본 노트만 남긴다', async () => {
    const key = uuidv7(NOW, deps.random);
    const db = memoryDb({
      books: [book('default'), book('gone', { deletedAt: NOW, isDefault: false })],
      items: [memo('m', 'default')],
      attachments: [attach('a', 'm', { localUri: 'idb-file:' + key })],
      collageStates: [collage('default', [])],
      meta: { defaultBookId: 'default', storageNoticeDismissed: true,syncWriteV2:freshIds('books:default','books:gone','items:m','attachments:a','collageStates:default') },
    }, [{ key, blob: new Blob(['x']), mimeType: 'image/png', bytes: 1, createdAt: NOW }]);
    const none = { books: [], items: [], attachments: [], collageStates: [] };
    const signal = new AbortController().signal;
    await db.repo.connectSync('owner', signal);
    const sent = await db.repo.collectDirty();
    await db.repo.markSynced(
      { books: ['default', 'gone'], items: ['m'], attachments: ['a'], collageStates: ['default'] },
      NOW,
      sent,
      'owner',
      signal,
      await ticketFor(db, 'owner', signal),
    );
    expect((await db.repo.getSyncState()).pending).toBe(0);
    // 행은 보냈지만 파일은 이 기기에만 있다.
    expect(await db.repo.countUnsynced()).toBe(1);
    expect(await db.repo.switchAccount('other', 0, none, 0)).toBe(false);
    expect(db.files().size).toBe(1);
    db.failNextWrite();
    await expect(db.repo.switchAccount('other', 1, none, 0)).rejects.toThrow();
    expect(db.read().meta.syncUserId).toBe('owner');

    expect(await db.repo.switchAccount('other', 1, none, 0)).toBe(true);
    const { books, items, attachments, collageStates, meta } = db.read();
    expect(books).toHaveLength(1);
    expect(books[0]).toMatchObject({ isDefault: true, deletedAt: null });
    expect(books[0].id).not.toBe('default');
    expect([items, attachments, collageStates]).toEqual([[], [], []]);
    expect(db.files().size).toBe(0);
    expect(meta).toMatchObject({ syncUserId: 'other', syncCursor: 0, syncAt: null, defaultBookId: books[0].id, storageNoticeDismissed: true });
    expect(db.repo.getSnapshot()).toMatchObject({ items: [], defaultBookId: books[0].id });
    // 다른 탭이 이미 바꿨으면 새 계정의 노트를 지우지 않는다.
    await db.repo.addTextItem('새 계정의 메모');
    expect(await db.repo.switchAccount('other', 0, none, 0)).toBe(true);
    expect(db.read().items).toHaveLength(1);
  });

  it('U-53 applies newer rows, keeps stale local rows and repairs the default pointer', async () => {
    const db = memoryDb({
      books: [book('local')], items: [memo('stale', 'local'), memo('new', 'local')],
      meta: { defaultBookId: 'local',syncUserId:'user',syncDirty:{items:['stale']} },
    });
    const signal = new AbortController().signal;
    await db.repo.connectSync('user', signal);
    await db.repo.applyRemoteChanges({
      books: [book('local', { updatedAt: NOW + 1, isDefault: false }), book('winning')],
      items: [memo('stale', 'local', { updatedAt: NOW - 1, title: 'stale' }),
        memo('new', 'winning', { updatedAt: NOW + 1, title: 'new' })],
      attachments: [],
      collageStates: [],
    }, 12, NOW, 'user', signal);
    const { defaultBookId, books, items } = db.repo.getSnapshot();
    expect(defaultBookId).toBe('winning');
    expect(books.find(({ id }) => id === 'local')?.isDefault).toBe(false);
    expect(items.find(({ id }) => id === 'stale')?.title).toBeNull();
    expect(items.find(({ id }) => id === 'new')).toMatchObject({ title: 'new', bookId: 'winning' });
    expect((await db.repo.getSyncState()).cursor).toBe(12);
    expect((await db.repo.collectDirty()).items.map(({ id }) => id)).toEqual(['stale']);
  });

  it('U-54 keeps user thumbnail and locked type and discards a preview for a previous URL', async () => {
    const url = 'https://example.com/current';
    const db = memoryDb({
      books: [book('default')],
      items: [memo('m', 'default', {
        type: 'text', typeLocked: true, sourceUrl: url, thumbnailSource: 'user', thumbnailLocalUri: 'idb-file:mine',
      })],
    });
    const preview = {
      type: 'video' as const, title: 'metadata', description: null, siteName: null,
      imageUrl: 'https://example.com/preview.png', thumbnailBlob: new Blob(['preview'], { type: 'image/png' }),
    };
    expect(await db.repo.applyLinkPreview('m', 'https://example.com/previous', preview)).toBe(false);
    expect(db.read().items[0].linkMeta).toBeNull();
    expect(await db.repo.applyLinkPreview('m', url, preview)).toBe(true);
    expect(db.repo.getSnapshot().items[0]).toMatchObject({
      type: 'text', typeLocked: true, thumbnailSource: 'user', thumbnailLocalUri: 'idb-file:mine',
      linkMeta: { title: 'metadata' },
    });
    expect(db.files().size).toBe(0);
  });

  it('U-59 checks cancellation inside the queued storage callback before committing a pull', async () => {
    const db = memoryDb({ books: [book('default')] });
    const controller = new AbortController();
    await db.repo.connectSync('user', controller.signal);
    const before = db.read();
    db.beforeDecide.mockImplementationOnce(() => controller.abort());
    await db.repo.applyRemoteChanges({ books: [], items: [memo('late', 'default')], attachments: [], collageStates: [] },
      20, NOW, 'user', controller.signal);
    expect(db.read()).toEqual(before);
  });

  it('U-60 preserves first-file type and thumbnail when a delayed link preview arrives', async () => {
    const url = 'https://example.com/article';
    const db = memoryDb({ books: [book('default')] });
    const item = await db.repo.addTextItem(url);
    await db.repo.insertAttachments(item.id, {
      baseContent: item.content, at: 0, files: [new Blob(['png'], { type: 'image/png' })],
    });
    const preview = {
      type: 'video' as const, title: 'preview', description: null, siteName: null,
      imageUrl: 'https://example.com/preview.png', thumbnailBlob: new Blob(['og'], { type: 'image/png' }),
    };
    expect(await db.repo.applyLinkPreview(item.id, url, preview)).toBe(true);
    expect(db.repo.getSnapshot().items[0]).toMatchObject({
      id: item.id, type: 'image', thumbnailSource: 'procedural', thumbnailLocalUri: null,
      linkMeta: { title: 'preview' },
    });
    expect(db.files().size).toBe(1);
  });

  it('holds pending local cover URI when a newer remote removal has coverRemoteKey null', async () => {
    const db = memoryDb({
      books: [book('default', { coverLocalUri: 'idb-file:pending', coverRemoteKey: null, updatedAt: NOW })],
    });
    const signal = new AbortController().signal;
    await db.repo.connectSync('user', signal);
    await db.repo.applyRemoteChanges({
      books: [book('default', { coverLocalUri: null, coverRemoteKey: null, updatedAt: NOW + 10 })],
      items: [], attachments: [], collageStates: [],
    }, 15, NOW + 10, 'user', signal);
    expect(db.repo.getSnapshot().books[0]).toMatchObject({
      id: 'default',
      coverLocalUri: 'idb-file:pending',
      coverRemoteKey: null,
    });
    expect(await db.repo.getSyncState()).toMatchObject({ writeBlock: 'review', pending: 1 });
  });

  it('reloads snapshots written by another tab and drops stale reloads after a local write', async () => {
    const db = memoryDb({ books: [book('default')] });
    await db.repo.init();
    const changed = vi.fn();
    db.repo.subscribe(changed);

    const popup = createNotesRepo(db.adapter, { ...deps, now: () => NOW + 5 });
    const captured = await popup.createEditorItem({ title: '북마클릿', content: 'https://example.com/captured' });
    await db.repo.init();
    expect(db.repo.getSnapshot().items).toHaveLength(0);

    await db.repo.reload();
    expect(db.repo.getSnapshot().items.map((item) => item.id)).toEqual([captured.id]);
    expect(changed).toHaveBeenCalled();

    let releaseStale!: (got: ReturnType<typeof db.read>) => void;
    const staleSnapshot = db.read();
    db.loadAll.mockImplementationOnce(() => new Promise((resolve) => {
      releaseStale = resolve;
    }));
    const pendingReload = db.repo.reload();
    await Promise.resolve();
    const localItem = await db.repo.createEditorItem({ title: '로컬', content: 'https://example.com/local' });
    releaseStale(staleSnapshot);
    await pendingReload;
    expect(db.repo.getSnapshot().items.map((item) => item.id)).toContain(localItem.id);
  });
});
describe('WP-4-1 collage persistence', () => {
  it('U-78 restores placement from storage and saves seen counters and touch together', async () => {
    const item = memo('placed', 'default');
    const db = memoryDb({ books: [book('default')], items: [item],
      meta: { syncDirty: { books: [], items: [], attachments: [] } } });
    const pose = placement(item.id, { touchedAt: NOW - 1 });
    const saved = await db.repo.saveCollageState('default', { placements: [pose], lastCycleAt: NOW });
    const peer = createNotesRepo(db.adapter, { ...deps, now: () => NOW + 10 });
    await peer.init();
    expect(peer.getSnapshot().collageStates).toEqual([saved]);
    db.failNextWrite();
    await expect(peer.recordItemSeen([item.id], { touchBookId: 'default' })).rejects.toMatchObject({ code: 'quota' });
    expect(db.read().collageStates).toEqual([saved]);
    expect(db.read().items[0].seenCount).toBe(item.seenCount);
    await peer.recordItemSeen([item.id, item.id], { touchBookId: 'default' });
    await db.repo.reload();
    expect(db.repo.getSnapshot().items[0]).toMatchObject({
      seenCount: item.seenCount + 1, lastSeenAt: NOW + 10, updatedAt: item.updatedAt,
    });
    expect((await peer.collectDirty()).items).toEqual([]);
    expect((await peer.collectDirty()).collageStates.map(({ bookId }) => bookId)).toEqual(['default']);
    expect(db.repo.getSnapshot().collageStates[0].placements[0]).toMatchObject({
      ...pose, touchedAt: NOW + 10, updatedAt: NOW + 10,
    });
    expect(db.repo.getSnapshot().collageStates[0].openedAt).toBe(NOW);
    expect((await peer.exportAllData()).collageStates).toEqual(db.read().collageStates);
  });

  it('U-78b drops placements for items not owned by the target book on saveCollageState (DEF-019)', async () => {
    const db = memoryDb({
      books: [book('default'), book('other', { isDefault: false })],
      items: [
        memo('own', 'default'),
        memo('foreign', 'other'),
        memo('deleted', 'default', { deletedAt: NOW - 1 }),
      ],
    });
    await db.repo.init();
    const saved = await db.repo.saveCollageState('default', {
      placements: [placement('own'), placement('foreign'), placement('deleted'), placement('missing')],
      lastCycleAt: NOW,
    });
    expect(saved.placements.map((p) => p.itemId)).toEqual(['own']);
    expect(db.read().collageStates[0].placements.map((p) => p.itemId)).toEqual(['own']);
  });

  it.each(['edit', 'delete'])('U-79 distinguishes a recent move (%s) from a new memo', async (mode) => {
    const db = memoryDb({
      books: [book('default'), book('other', { isDefault: false })],
      items: [memo('stay', 'default'), memo('new', 'default'), memo('move', 'other')],
      collageStates: [collage('default', [placement('stay')], { openedAt: NOW - 100 })],
    });
    await db.repo.init();
    if (mode === 'delete') await db.repo.deleteBook('other', 'move');
    else await db.repo.updateEditorItem('move', { base: { bookId: 'other' }, patch: { bookId: 'default' } });
    const { items, collageStates } = db.repo.getSnapshot();
    const next = openBookCollage('default', items, collageStates[0], { width: 900, height: 600 }, NOW + 1);
    expect(next.placements.filter(p => p.removedAt === null).map(p => p.itemId)).toEqual(['stay', 'new']);
  });

  it('U-79 commits move and delete tombstones atomically and blocks a stale save from restoring a piece', async () => {
    const db = memoryDb({
      books: [book('default'), book('other', { isDefault: false })],
      items: [memo('move', 'other'), memo('delete', 'other')],
      collageStates: [collage('other', [placement('move'), placement('delete')]), collage('default', [])],
    });
    const edit = { base: { bookId: 'other' }, patch: { bookId: 'default' } };
    await db.repo.init();
    db.failNextWrite();
    await expect(db.repo.updateEditorItem('move', edit)).rejects.toMatchObject({ code: 'quota' });
    expect(db.read().items.find(({ id }) => id === 'move')?.bookId).toBe('other');
    expect(db.read().collageStates.find(({ bookId }) => bookId === 'other')?.placements[0].removedAt).toBeNull();
    await db.repo.updateEditorItem('move', edit);
    expect(db.read().items.find(({ id }) => id === 'move')?.bookId).toBe('default');
    expect(db.repo.getSnapshot().collageStates.find(({ bookId }) => bookId === 'default')?.placements).toEqual([]);
    await db.repo.deleteItem('delete');
    await db.repo.saveCollageState('other', { placements: [placement('move'), placement('delete')], lastCycleAt: NOW });
    expect(db.repo.getSnapshot().collageStates.find(({ bookId }) => bookId === 'other')?.placements.map((p) => p.removedAt))
      .toEqual([NOW, NOW]);
    await db.repo.deleteBook('other', 'move');
    expect(db.read().collageStates.find(({ bookId }) => bookId === 'other')?.deletedAt).toBe(NOW);
    expect(db.repo.getSnapshot().collageStates.map(({ bookId }) => bookId)).toEqual(['default']);
    await expect(db.repo.saveCollageState('other', { placements: [], lastCycleAt: NOW }))
      .rejects.toMatchObject({ code: 'book_unavailable' });
  });

  it('U-79 retains a dirty collage tombstone until the server acknowledges it', async () => {
    const gone = NOW - RETENTION_MS;
    const tombstone = collage('gone', [], { deletedAt: gone, updatedAt: gone });
    const db = memoryDb({ books: [book('default'), book('gone', { isDefault: false, deletedAt: gone })],
      collageStates: [tombstone],meta:{syncWriteV2:freshIds('books:default','books:gone','collageStates:gone')} });
    const signal = new AbortController().signal;
    await db.repo.connectSync('owner', signal);
    const sent = await db.repo.collectDirty();
    await db.repo.markSynced(
      { books: ['gone'], items: [], attachments: [], collageStates: [] },
      NOW,
      sent,
      'owner',
      signal,
      await ticketFor(db, 'owner', signal),
    );
    await db.repo.purgeExpired();
    expect(db.read().collageStates).toEqual([tombstone]);
    await db.repo.markSynced(
      { books: [], items: [], attachments: [], collageStates: ['gone'] },
      NOW,
      sent,
      'owner',
      signal,
      await ticketFor(db, 'owner', signal),
    );
    await db.repo.purgeExpired();
    expect(db.read().collageStates).toEqual([]);
  });

  it('U-80 replaces the previous user blob and preserves user thumbnails through automatic updates', async () => {
    const url = 'https://example.com/page';
    const link = memo('link', 'default', { content: url, sourceUrl: url, type: 'link' });
    const db = memoryDb({ books: [book('default')], items: [link] });
    const { item, attachment } = await db.repo.addFileItem(new Blob(['image'], { type: 'image/png' }));
    const red = new Blob(['red'], { type: 'image/png' });
    const blue = new Blob(['blue'], { type: 'image/png' });
    const old = await db.repo.setUserThumbnail(item.id, red);
    const next = await db.repo.setUserThumbnail(item.id, blue);
    const linkWithThumbnail = await db.repo.setUserThumbnail(link.id, red);
    expect(next.thumbnailSource).toBe('user');
    expect(next.thumbnailRemoteKey).toBeNull();
    expect(next.thumbnailLocalUri).not.toBe(old.thumbnailLocalUri);
    expect(await db.repo.readFile(old.thumbnailLocalUri ?? '')).toBeNull();
    await expect(db.repo.setUserThumbnail(item.id, new Blob(['bad'], { type: 'text/plain' })))
      .rejects.toMatchObject({ code: 'invalid' });
    await db.repo.applyMedia(item.id, attachment.id, {
      width: 100, height: 120, durationMs: null, thumbnail: { blob: red, source: 'resize' },
    });
    expect(await db.repo.applyLinkPreview(link.id, url, {
      type: 'link', title: 'Preview', description: null, siteName: null, imageUrl: null, thumbnailBlob: blue,
    })).toBe(true);
    const loaded = db.repo.getSnapshot().items;
    expect(loaded.find(({ id }) => id === item.id)?.thumbnailLocalUri).toBe(next.thumbnailLocalUri);
    expect(loaded.find(({ id }) => id === link.id)?.thumbnailLocalUri).toBe(linkWithThumbnail.thumbnailLocalUri);
    expect(await (await db.repo.readFile(next.thumbnailLocalUri ?? ''))?.text()).toBe('blue');
  });
});

describe('WP-5R-1', () => {
  it('속지 생략은 기존 값 유지, null은 초기화', async () => {
    const { repo } = memoryDb();
    const b = await repo.createBook({ name: '여행', themeId: 'plain' });
    expect(b.themeId).toBe('plain');
    expect((await repo.updateBook(b.id, { name: '산' })).themeId).toBe('plain');
    expect((await repo.updateBook(b.id, { name: '산', themeId: null })).themeId).toBeNull();
  });

  it('삭제 되돌리기는 다른 탭에서 갱신된 메모와 기존 책상 메모를 덮지 않는다', async () => {
    const { repo, adapter, read, a, b, first, second, other } = await deletionFixture();
    let restore!: () => Promise<void>;
    await repo.deleteBook(b.id, 'move', action => { restore = action; });
    await adapter.transact(['items'], { items: [first.id] }, got => ({
      write: { items: [{ ...got.items[0], content: '다른 탭', updatedAt: NOW + 1 }] }, result: null,
    }));
    await restore();
    expect(read().items).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: first.id, bookId: a.id, content: '다른 탭' }),
      expect.objectContaining({ id: second.id, bookId: b.id }), other,
    ]));
    await expect(restore()).rejects.toMatchObject({ code: 'book_unavailable' });
  });
});

describe('WP-5R-3', () => {
  it('U-5R-01 pullDeskItemsToBook은 책상 위 활성 메모만 원자 이동하고 restoreItemsToDesk는 이후 변경된 메모를 덮지 않고 복귀한다', async () => {
    const desk = book('desk', { isDefault: true });
    const target = book('target', { isDefault: false });
    const other = book('other', { isDefault: false });
    const gone = book('gone', { isDefault: false, deletedAt: NOW - 10 });
    const d1 = memo('d1', 'desk', { updatedAt: NOW - 3 });
    const d2 = memo('d2', 'desk', { updatedAt: NOW - 2 });
    const dDeleted = memo('d-del', 'desk', { updatedAt: NOW - 1, deletedAt: NOW - 1 });
    const otherItem = memo('o1', 'other', { updatedAt: NOW - 4 });
    let tick = NOW;
    const fx = memoryDb({
      books: [desk, target, other, gone],
      meta: { defaultBookId: desk.id },
      items: [d1, d2, dDeleted, otherItem],
    });
    const repo = createNotesRepo(fx.adapter, { ...deps, now: () => ++tick });
    await repo.init();

    await expect(repo.pullDeskItemsToBook(desk.id)).rejects.toMatchObject({ code: 'book_unavailable' });
    await expect(repo.pullDeskItemsToBook(gone.id)).rejects.toMatchObject({ code: 'book_unavailable' });
    await expect(repo.pullDeskItemsToBook('missing')).rejects.toMatchObject({ code: 'book_unavailable' });

    fx.transact.mockClear();
    const pulled = await repo.pullDeskItemsToBook(target.id);
    expect(fx.transact).toHaveBeenCalledOnce();
    expect(pulled.movedItemIds.sort()).toEqual(['d1', 'd2']);
    expect(pulled.previousUpdatedAt.get('d1')).toBe(NOW - 3);
    expect(pulled.previousUpdatedAt.get('d2')).toBe(NOW - 2);
    expect(fx.read().items.find(row => row.id === 'd1')?.bookId).toBe(target.id);
    expect(fx.read().items.find(row => row.id === 'd2')?.bookId).toBe(target.id);
    expect(fx.read().items.find(row => row.id === 'd-del')).toEqual(dDeleted);
    expect(fx.read().items.find(row => row.id === 'o1')).toEqual(otherItem);

    // 이동 뒤 d2만 편집되어 updatedAt이 바뀌면 되돌리기 시 d1만 책상 위로 복귀하고 d2는 유지된다.
    await repo.updateEditorItem('d2', { base: { content: 'd2' }, patch: { content: 'd2 수정' } });
    await repo.restoreItemsToDesk(pulled.movedItemIds, target.id, pulled.movedUpdatedAt);
    expect(fx.read().items.find(row => row.id === 'd1')?.bookId).toBe(desk.id);
    expect(fx.read().items.find(row => row.id === 'd2')).toMatchObject({ bookId: target.id, content: 'd2 수정' });
    expect(fx.read().items.find(row => row.id === 'd-del')).toEqual(dDeleted);
    expect(fx.read().items.find(row => row.id === 'o1')).toEqual(otherItem);
  });
});

describe('V5 V6 대기 쓰기 보호', () => {
  const signal = new AbortController().signal;
  const uri = 'idb-file:cover:x:' + uuidv7(NOW - RETENTION_MS, deps.random);
  function pending() {
    return memoryDb(
      {
        books: [book('default'), book('x', { isDefault: false, coverLocalUri: uri })],
        meta: { syncUserId: 'A', syncDirty: { books: ['x'] }, syncCursor: 42, syncAt: 12 },
      },
      [{ key: uri.slice(9), blob: new Blob(['original']), bytes: 8, mimeType: 'image/png', createdAt: NOW - RETENTION_MS }],
    );
  }
  it('교체·정리·용량 부족·ZIP·취소·타 계정에서 원본과 메타를 보호한다', async () => {
    const fx = pending();
    const { repo } = fx;
    await repo.init();
    const before = fx.read();
    fx.failNextWrite();
    await expect(repo.updateBook('x', { name: '교체', coverImage: null })).rejects.toMatchObject({ code: 'quota' });
    expect(fx.read()).toEqual(before);
    await repo.updateBook('x', { name: '교체', coverPreset: 'solid-2', coverImage: null });
    await repo.purgeExpired();
    expect(await (await repo.readFile(uri))?.text()).toBe('original');
    const zip = await repo.exportAllData();
    expect(zip.files).toEqual([]);
    expect(zip).not.toHaveProperty('meta');
    const remote = {
      books: [book('x', { isDefault: false, coverPreset: 'zine-3' })],
      items: [],
      attachments: [],
      collageStates: [],
    };
    const op = { type: 'compare' as const, rows: remote };
    await expect(repo.writeSync('B', signal, 0, op)).rejects.toThrow();
    await expect(repo.writeSync('A', signal, 1, op)).rejects.toThrow();
    const review = (await repo.writeSync('A', signal, 0, op)).reviews![0];
    expect(review.coverChosen).toBe(true);
    const stale = fx.read();
    await expect(repo.writeSync('A', { aborted: true }, 0, { ...op, choice: { review, fields: null } })).rejects.toThrow();
    expect(fx.read()).toEqual(stale);
    await repo.writeSync('A', signal, 0, { ...op, choice: { review, fields: ['coverPreset'] } });
    expect((await repo.collectDirty()).books[0].coverPreset).toBe('solid-2');
    expect(await repo.getSyncState()).toMatchObject({ pending: 1, writeBlock: null, cursor: 42, syncedAt: 12 });
    const batch = await repo.collectDirty();
    const ticket = await ticketFor(fx, 'A', signal);
    expect(ticket.bookBases).toEqual([{ id: 'x', baseUpdatedAt: NOW }]);
    await repo.markSynced({ books: ['x'], items: [], attachments: [], collageStates: [] }, NOW, batch, 'A', signal, ticket);
    expect(await repo.readFile(uri)).toBeNull();
    expect((await repo.getSyncState()).pending).toBe(0);
  });
  it('기준 불명의 대체 표지를 선택할 수 없고 삭제 충돌은 기존 ID를 부활시키지 않는다', async () => {
    const { repo } = pending();
    const rows = {
      books: [book('x', { isDefault: false, coverPreset: 'future' })],
      items: [],
      attachments: [],
      collageStates: [],
    };
    const compare = () => repo.writeSync('A', signal, 0, { type: 'compare', rows });
    const review = (await compare()).reviews![0];
    await expect(
      repo.writeSync('A', signal, 0, { type: 'compare', rows, choice: { review, fields: ['coverPreset'] } }),
    ).rejects.toThrow();
    rows.books[0] = { ...rows.books[0], deletedAt: NOW, updatedAt: NOW + 1 };
    const deletion = (await compare()).reviews![0];
    await repo.writeSync('A', signal, 0, { type: 'compare', rows, choice: { review: deletion, fields: ['copy'] } });
    const [copy] = (await repo.collectDirty()).books;
    expect(copy.id).not.toBe('x');
    expect(copy.coverLocalUri).toBe(uri);
    expect(repo.getSnapshot().books.some((b) => b.id === 'x')).toBe(false);
    expect(await (await repo.readFile(uri))?.text()).toBe('original');
  });
  it('V3 같은 시각에 다른 세대가 저장되면 이전 승인으로 해제하지 않는다', async () => {
    const fx = memoryDb();
    const { repo } = fx;
    await repo.connectSync('A', signal);
    const batch = await repo.collectDirty();
    const ticket = await ticketFor(fx, 'A', signal);
    const id = batch.books[0].id;
    await repo.updateBook(id, { name: batch.books[0].name });
    await fx.adapter.transact(['books'], {}, () => ({ write: { books: batch.books }, result: null }));
    await repo.markSynced({ books: [id], items: [], attachments: [], collageStates: [] }, NOW, batch, 'A', signal, ticket);
    expect((await repo.collectDirty()).books).toEqual(batch.books);
    await expect(
      repo.markSynced({ books: [id], items: [], attachments: [], collageStates: [] }, NOW, batch, 'A', signal, ticket),
    ).rejects.toThrow();
  });
});

describe('V7 표지 쓰기', () => {
  it('명시적 true만 일반 노트에 허용하고 중단 후 기존 원본을 보존한다', async () => {
    try {
      const { repo } = memoryDb();
      for (const flag of ['1', 'TRUE', 'false']) {
        vi.stubEnv('EXPO_PUBLIC_ZINE_WRITE_ENABLED', flag);
        await expect(repo.createBook({ name: 'x', coverPreset: 'zine-1' })).rejects.toThrow('cover_invalid');
      }
      vi.stubEnv('EXPO_PUBLIC_ZINE_WRITE_ENABLED', 'true');
      const desk = repo.getSnapshot().books[0];
      await expect(repo.updateBook(desk.id, { name: 'x', coverPreset: 'zine-1' })).rejects.toThrow('cover_invalid');
      expect((await repo.createBook({ name: '자동' })).coverPreset).toMatch(/^cover-/);
      for (const coverPreset of ['zine-1', 'zine-2', 'zine-3', 'zine-4']) {
        const row = await repo.createBook({ name: 'x', coverPreset, themeId: 'ruled' });
        vi.stubEnv('EXPO_PUBLIC_ZINE_WRITE_ENABLED', 'false');
        expect(await repo.updateBook(row.id, { name: 'y', coverPreset: null })).toMatchObject({ coverPreset, themeId: 'ruled' });
        vi.stubEnv('EXPO_PUBLIC_ZINE_WRITE_ENABLED', 'true');
      }
      const paused = memoryDb({ meta: { syncWriteV2: { ...freshIds(), block: 'paused' } } });
      await paused.repo.init();
      expect(paused.repo.getSnapshot().zinePaused).toBe(true);
      await expect(paused.repo.createBook({ name: 'x', coverPreset: 'zine-2' })).rejects.toThrow('cover_invalid');
    } finally { vi.unstubAllEnvs(); }
  });

  it('열린 뒤 바뀐 필드는 합성하고 겹친 편집은 동일 시각에도 거부한다', async () => {
    const { repo } = memoryDb();
    const original = await repo.createBook({ name: 'A', period: 'a' });
    await repo.updateBook(original.id, { name: 'B', period: 'a', coverPreset: 'solid-5' });
    const edited = await repo.updateBook(original.id, { original, name: 'A', period: 'b' });
    expect(edited).toMatchObject({ name: 'B', period: 'b', coverPreset: 'solid-5' });
    await expect(repo.updateBook(original.id, { original, name: 'C' })).rejects.toThrow('book_changed');
    await expect(repo.updateBook(original.id, { original, name: 'A', coverPreset: 'cover-8' })).rejects.toThrow('book_changed');
  });
});
