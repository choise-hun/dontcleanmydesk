import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthFailure, type AuthPort, type AuthResult } from '@/platform/authCore';

import { book, collage, deps, memoryDb, NOW, placement } from './notes.testSupport';
import { createSyncEngine } from './syncEngine';
import { createV1Client, type V1User, type WireRows } from './v1Client';

const user = { id: 'owner', email: 'owner@example.com' };
const token = (id: string, rev: string) => 'header.' + btoa(JSON.stringify({ sub: id })).replace(/=+$/, '') + '.' + rev;
const emptyRows: WireRows = { books: [], items: [], attachments: [], collageStates: [] };
const json = (body: unknown, status = 200) => Response.json(body, { status });

/** 저장된 세션 하나를 가진 가짜 로그인. 실제 SDK 동작은 authCore.test.ts가 본다. */
function setup(initialUser: V1User | null = null, onFirstCurrent?: () => Promise<AuthResult | null>) {
  const db = memoryDb({ books: [book('default')] });
  let focus = () => {};
  let online = () => {};
  let stored: AuthResult | null = initialUser && { user: initialUser, accessToken: token(initialUser.id, 'old') };
  const pull = vi.fn<(cursor: number, signal: AbortSignal) => Response | Promise<Response>>(
    (cursor) => json({ ...emptyRows, nextCursor: cursor, hasMore: false }),
  );
  const push = vi.fn<(rows: WireRows, signal: AbortSignal) => Response | Promise<Response>>((rows) => json({
    applied: {
      books: rows.books.map(({ id }) => id), items: rows.items.map(({ id }) => id),
      attachments: rows.attachments.map(({ id }) => id), collageStates: rows.collageStates.map(({ bookId }) => bookId),
    },
    conflicts: emptyRows,
    cursor: 999,
  }));
  const refresh = vi.fn(async (): Promise<AuthResult> => ({ user, accessToken: token(user.id, 'new') }));
  const current = vi.fn(async () => stored);
  if (onFirstCurrent) current.mockImplementationOnce(onFirstCurrent);
  const signIn = vi.fn(async (_email: string, _password: string, _signal?: AbortSignal): Promise<AuthResult> =>
    ({ user, accessToken: token(user.id, 'old') }));
  const signUp = vi.fn(async (): Promise<AuthResult | null> => null);
  const complete = vi.fn(async () => ({ user, accessToken: token(user.id, 'link'), recovery: true }));
  const revoke = vi.fn(async () => {});
  const keep = <T extends AuthResult | null>(result: T) => {
    if (result) stored = result;
    return result;
  };
  const auth: AuthPort = {
    available: true, current,
    signIn: async (...args) => keep(await signIn(...args)),
    signUp: async () => keep(await signUp()),
    complete: async () => keep(await complete()),
    async refresh() {
      try {
        return keep(await refresh());
      } catch (error) {
        if (error instanceof AuthFailure && error.code === 'signed_out') stored = null;
        throw error;
      }
    },
    signInWithGoogle: vi.fn(async () => 'dontcleanmydesk://login?code=google'),
    requestPasswordReset: vi.fn(async () => {}), updatePassword: vi.fn(async () => {}),
    async signOut(cleared) {
      stored = null;
      cleared?.();
      await revoke();
    },
  };
  const put = vi.fn<() => Response>(() => new Response(null, { status: 204 }));
  const preview = vi.fn<(url: string) => Response>(() => json({
    type: 'link', title: 'preview', description: null, siteName: null, imageUrl: 'https://example.com/image.png',
  }));
  const fetcher: typeof fetch = vi.fn(async (input, init) => {
    const url = new URL(String(input));
    const signal = init?.signal as AbortSignal;
    switch (url.pathname) {
      case '/v1/sync/push': return push(JSON.parse(String(init?.body)), signal);
      case '/v1/sync/pull': return pull(Number(url.searchParams.get('cursor')), signal);
      case '/v1/uploads/presign': return json({
        remoteKey: 'users/owner/attachment/object.png', uploadUrl: '/v1/uploads/direct/signed',
      });
      case '/v1/uploads/direct/signed': return put();
      case '/v1/link-preview': return preview(url.searchParams.get('url') ?? '');
      case '/api/image': return new Response(new Blob(['png'], { type: 'image/png' }));
      default: throw new Error('Unexpected request ' + url.pathname);
    }
  });
  const engine = createSyncEngine(db.repo, createV1Client('https://api.example.com', fetcher), auth);
  const stop = engine.start({
    subscribeFocus(listener) { focus = listener; return () => {}; },
    subscribeOnline(listener) { online = listener; return () => {}; },
    readUser: () => stored?.user ?? null,
  });
  return {
    ...db, engine, stop, pull, push, refresh, current, signIn, signUp, complete, revoke, put, preview, auth, fetcher,
    focus: () => focus(), online: () => online(), stored: () => stored, store: (next: AuthResult | null) => { stored = next; },
    async login() {
      await engine.login(user.email, 'example-password');
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

describe('WP-3-3 sync engine', () => {
  beforeEach(() => vi.useFakeTimers({ now: NOW }));
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('R2 두 로컬 저장소가 pull → 이름 수정 → push → 재수신 뒤 원래 표지와 속지를 유지한다', async () => {
    const first = setup();
    const second = setup();
    const originals = ['zine-1','zine-2','zine-3','zine-4','future',null].map((coverPreset,i) =>
      book('issue-'+i, { isDefault: false, coverPreset, themeId: i%2 ? 'future' : null, period: '겨울', updatedAt: NOW-1 }));
    first.pull.mockImplementationOnce(() => json({ ...emptyRows, books: originals, nextCursor: 1, hasMore: false }));
    await first.login();
    for (const row of originals) await first.repo.updateBook(row.id,{name:row.id,period:row.period});
    await first.engine.syncNow();
    const sent = first.push.mock.calls.flatMap(([rows]) => rows.books).filter(b => !b.isDefault);
    expect(sent).toHaveLength(originals.length);
    second.pull.mockImplementationOnce(() => json({ ...emptyRows, books: sent, nextCursor: 2, hasMore: false }));
    await second.login();
    for (const {id, period, themeId, coverPreset} of originals) {
      expect(second.repo.getSnapshot().books.find(b => b.id === id)).toMatchObject({ id, name:id, period, themeId, coverPreset });
    }
    first.stop();
    second.stop();
  });

  it('U-81 batches collage rows and preserves placements across a push conflict and pull', async () => {
    const fx = setup();
    const local = await fx.repo.addTextItem('local collage item');
    const state = await fx.repo.saveCollageState('default', { placements: [placement(local.id)], lastCycleAt: NOW });
    await fx.adapter.transact(['collageStates'], {}, () => ({
      write: { collageStates: Array.from({ length: 500 }, (_, index) => collage('other-' + index, [])) },
      result: undefined,
    }));
    const remote = collage('default', [placement(local.id, { x: 0.4 }),
      placement('remote-piece', { updatedAt: NOW + 2, removedAt: NOW + 2 })], { updatedAt: NOW + 2 });
    fx.push.mockImplementationOnce(async (rows) => {
      await fx.repo.saveCollageState('default', {
        lastCycleAt: NOW, placements: [placement(local.id, { x: 0.35, updatedAt: NOW + 1 })],
      });
      return json({
        applied: {
          books: rows.books.map(({ id }) => id), items: rows.items.map(({ id }) => id),
          attachments: [], collageStates: rows.collageStates.filter(({ bookId }) => bookId !== 'default').map(({ bookId }) => bookId),
        },
        conflicts: { ...emptyRows, collageStates: [remote] }, cursor: 700,
      });
    });
    fx.pull.mockImplementationOnce(() => json({
      ...emptyRows, nextCursor: 5, hasMore: false, collageStates: [{
        ...remote, deletedAt: undefined, placements: [...remote.placements, { ...placement('pulled'), removedAt: undefined }],
      }],
    }));
    await fx.login();
    const batches = fx.push.mock.calls.map(([rows]) => rows);
    expect(batches.map((rows) => rows.books.length + rows.items.length + rows.attachments.length + rows.collageStates.length))
      .toEqual([500, 3]);
    expect(batches.flatMap((rows) => rows.collageStates)).toContainEqual((({ openedAt: _, ...wire }) => wire)(state));
    const merged = fx.repo.getSnapshot().collageStates.find(({ bookId }) => bookId === 'default');
    expect(merged?.placements).toEqual([
      placement(local.id, { x: 0.35, updatedAt: NOW + 1 }),
      remote.placements[1],
      placement('pulled'),
    ]);
    expect(merged?.deletedAt).toBeNull();
    expect((await fx.repo.collectDirty()).collageStates).toEqual([merged]);
    expect((await fx.repo.getSyncState()).cursor).toBe(5);
    await fx.engine.syncNow();
    expect(fx.push.mock.calls.at(-1)?.[0].collageStates).toEqual([(({ openedAt: _, ...wire }) => wire)(merged!)]);
    expect((await fx.repo.collectDirty()).collageStates).toEqual([]);
    const otherUser = new AbortController().signal;
    expect(await fx.repo.connectSync('other-user', otherUser)).toBe(false);
    await fx.repo.applyRemoteChanges({ ...emptyRows, books: [], items: [], attachments: [],
      collageStates: [collage('default', [], { deletedAt: NOW + 5, updatedAt: NOW + 5 })] },
    10, NOW, 'other-user', otherUser);
    expect(fx.repo.getSnapshot().collageStates.find(({ bookId }) => bookId === 'default')).toEqual(merged);
    await fx.repo.connectSync('owner', new AbortController().signal);
    const tiedRemote = { ...merged!, deletedAt: NOW + 9 };
    await fx.repo.applyRemoteChanges({ ...emptyRows, books: [], items: [], attachments: [], collageStates: [tiedRemote] },
      11, NOW, 'owner', new AbortController().signal, { books: [], items: [], attachments: [], collageStates: [merged!] });
    expect(fx.repo.getSnapshot().collageStates.find(({ bookId }) => bookId === 'default')).toBeUndefined();
    expect((await fx.repo.collectDirty()).collageStates).toEqual([]);
    // DEF-020 (M12): an unsent local edit made after the submitted revision wins equal-revision placement ties.
    const baseState = await fx.repo.saveCollageState('default', {
      placements: [placement(local.id, { x: 0.1, updatedAt: NOW + 20 })], lastCycleAt: NOW,
    });
    const unsentEdit = await fx.repo.saveCollageState('default', {
      placements: [placement(local.id, { x: 0.33, updatedAt: NOW + 25 })], lastCycleAt: NOW,
    });
    const remoteTied = {
      ...baseState, updatedAt: unsentEdit.updatedAt,
      placements: [placement(local.id, { x: 0.44, updatedAt: NOW + 25 })],
    };
    await fx.repo.applyRemoteChanges({ ...emptyRows, books: [], items: [], attachments: [], collageStates: [remoteTied] },
      12, NOW, 'owner', new AbortController().signal, { books: [], items: [], attachments: [], collageStates: [baseState] });
    expect(fx.repo.getSnapshot().collageStates.find(({ bookId }) => bookId === 'default')?.placements[0].x).toBe(0.33);
    fx.stop();
  });

  it('DEF-018 does not let local seen-only viewing overwrite a newer remote edit via LWW', async () => {
    let clock = NOW;
    const fx = setup();
    const original = await fx.repo.addTextItem('원래 본문');
    await fx.login();
    fx.push.mockClear();
    fx.pull.mockClear();

    // Device A edited content at T+10s and pushed to server.
    const remoteEdited = { ...original, content: '고친 본문', updatedAt: clock + 10_000 };
    // Device B (before pulling) only viewed the item at T+20s.
    clock += 20_000;
    vi.setSystemTime(clock);
    await fx.repo.recordItemSeen([original.id]);
    expect(fx.repo.getSnapshot().items[0]).toMatchObject({
      id: original.id, content: '원래 본문', seenCount: 1, updatedAt: original.updatedAt,
    });
    expect((await fx.repo.collectDirty()).items).toEqual([]);

    fx.pull.mockImplementationOnce(() => json({
      ...emptyRows, items: [remoteEdited], nextCursor: 2, hasMore: false,
    }));
    await fx.engine.syncNow();

    // Device B must not push the stale content, must accept Device A's newer edit, and must keep its local seenCount.
    expect(fx.push).not.toHaveBeenCalled();
    expect(fx.repo.getSnapshot().items[0]).toMatchObject({
      id: original.id, content: '고친 본문', updatedAt: remoteEdited.updatedAt, seenCount: 1,
    });
    expect(fx.repo.getSnapshot().items[0].lastSeenAt).not.toBeNull();
    fx.stop();
  });

  it('U-55 debounces changes for five seconds and pulls on focus and every 60 seconds', async () => {
    const fx = setup();
    await fx.login();
    expect(fx.pull).toHaveBeenCalledTimes(1);
    fx.push.mockClear();
    const item = await fx.repo.addTextItem('first');
    await vi.advanceTimersByTimeAsync(0);
    expect(fx.engine.getStatus().pending).toBe(1);
    await vi.advanceTimersByTimeAsync(3_000);
    await fx.repo.updateEditorItem(item.id, { base: {}, patch: { title: 'second' } });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(fx.push).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fx.push).toHaveBeenCalledTimes(1);
    expect(fx.push.mock.calls[0][0].items[0].title).toBe('second');
    expect(fx.engine.getStatus().pending).toBe(0);
    fx.focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(fx.pull).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(52_000);
    expect(fx.pull).toHaveBeenCalledTimes(4);
    fx.stop();
  });

  it('U-56 pushes the existing dataset exactly once and resumes at the last applied pull page', async () => {
    const fx = setup();
    const local = await fx.repo.addTextItem('offline note');
    fx.pull.mockImplementationOnce(() => json({
      ...emptyRows, items: [{ ...local, id: 'other-device', title: 'other device' }], nextCursor: 4, hasMore: true,
    })).mockImplementationOnce(() => json({ error: { code: 'internal', message: 'retry' } }, 500));
    await fx.login();
    expect(fx.push).toHaveBeenCalledTimes(1);
    const sent = fx.push.mock.calls[0][0];
    expect(sent.items.map(({ id }) => id)).toEqual([local.id]);
    expect(sent.items[0]).not.toHaveProperty('thumbnailLocalUri');
    expect(sent.books[0]).not.toHaveProperty('coverLocalUri');
    expect(fx.pull.mock.calls.map(([cursor]) => cursor)).toEqual([0, 4]);
    expect((await fx.repo.getSyncState()).cursor).toBe(4);
    expect(fx.repo.getSnapshot().items.some(({ id }) => id === 'other-device')).toBe(true);
    await fx.engine.syncNow();
    expect(fx.pull.mock.calls.map(([cursor]) => cursor)).toEqual([0, 4, 4]);
    expect(fx.push).toHaveBeenCalledTimes(1);
    fx.stop();
  });

  it('U-56 splits the first push at 500 and requeues a revision edited in flight', async () => {
    const fx = setup();
    await fx.repo.init();
    const local = await fx.repo.addTextItem('edited later');
    await fx.adapter.transact(['items'], {}, () => ({
      write: { items: Array.from({ length: 500 }, (_, index) => ({ ...local, id: 'seed-' + index })) },
      result: undefined,
    }));
    const firstPush = fx.push.getMockImplementation()!;
    fx.push.mockImplementationOnce(async (rows, signal) => {
      await fx.repo.updateEditorItem(local.id, { base: {}, patch: { title: 'new while pending' } });
      return firstPush(rows, signal);
    });
    await fx.login();
    expect(fx.push.mock.calls.map(([rows]) => rows.books.length + rows.items.length)).toEqual([500, 2]);
    expect((await fx.repo.collectDirty()).items).toMatchObject([{ id: local.id, title: 'new while pending' }]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fx.push.mock.calls[2][0].items[0].title).toBe('new while pending');
    expect((await fx.repo.collectDirty()).items).toEqual([]);
    fx.stop();
  });

  it('U-57 retries upload after 2, 4 and 8 seconds and pushes the assigned key', async () => {
    const fx = setup();
    const { attachment } = await fx.repo.addFileItem(new Blob(['png'], { type: 'image/png' }));
    for (let i = 0; i < 3; i++) fx.put.mockReturnValueOnce(new Response(null, { status: 503 }));
    await fx.login();
    expect(fx.put).toHaveBeenCalledTimes(1);
    for (const [index, delay] of [2_000, 4_000, 8_000].entries()) {
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(fx.put).toHaveBeenCalledTimes(index + 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fx.put).toHaveBeenCalledTimes(index + 2);
    }
    const remoteKey = 'users/owner/attachment/object.png';
    expect(fx.repo.getSnapshot().attachments[0]).toMatchObject({ id: attachment.id, uploadState: 'uploaded', remoteKey });
    await vi.advanceTimersByTimeAsync(5_000);
    const uploaded = fx.push.mock.calls.at(-1)?.[0].attachments[0];
    expect(uploaded).toMatchObject({ remoteKey });
    expect(uploaded).not.toHaveProperty('localUri');
    fx.stop();
  });

  it('U-57 stops after five attempts and leaves the attachment available locally', async () => {
    const fx = setup();
    const { attachment } = await fx.repo.addFileItem(new Blob(['png'], { type: 'image/png' }));
    fx.put.mockImplementation(() => new Response(null, { status: 503 }));
    await fx.login();
    await vi.advanceTimersByTimeAsync(43_999);
    expect(fx.put).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(5_001);
    expect(fx.put).toHaveBeenCalledTimes(5);
    expect(fx.repo.getSnapshot().attachments[0]).toMatchObject({ uploadState: 'failed', remoteKey: null });
    expect(await fx.repo.readFile(attachment.localUri!)).toBeInstanceOf(Blob);
    fx.stop();
  });

  it('U-58 refreshes once on 401 and signs out if the session is gone', async () => {
    const fx = setup();
    const unauthorized = () => json({ error: { code: 'unauthorized', message: 'expired' } }, 401);
    fx.pull.mockImplementationOnce(unauthorized);
    await fx.login();
    expect(fx.refresh).toHaveBeenCalledOnce();
    expect(fx.pull).toHaveBeenCalledTimes(2);
    const requests = vi.mocked(fx.fetcher).mock.calls.filter(([url]) => String(url).includes('/v1/sync/pull'));
    expect(requests.map(([, init]) => new Headers(init?.headers).get('Authorization')))
      .toEqual(['Bearer ' + token(user.id, 'old'), 'Bearer ' + token(user.id, 'new')]);
    fx.pull.mockImplementationOnce(unauthorized);
    fx.refresh.mockRejectedValueOnce(new AuthFailure('signed_out'));
    await fx.engine.syncNow();
    expect(fx.engine.getStatus().user).toBeNull();
    expect(fx.refresh).toHaveBeenCalledTimes(2);
    expect(fx.pull).toHaveBeenCalledTimes(3);
    fx.stop();
  });

  it('WP-7B-1 keeps the session when a refresh fails for a reason other than a finished session', async () => {
    const fx = setup();
    await fx.login();
    const expired = () => json({ error: { code: 'unauthorized', message: 'expired' } }, 401);
    fx.pull.mockImplementationOnce(expired);
    fx.refresh.mockRejectedValueOnce(new AuthFailure('connection'));
    await fx.engine.syncNow();
    expect(fx.engine.getStatus()).toMatchObject({ user, syncing: false, error: expect.any(Error) });
    // 새 토큰도 거절되면 서버 설정 문제일 수 있다. 로그인은 남긴다.
    fx.pull.mockImplementationOnce(expired).mockImplementationOnce(expired);
    await fx.engine.syncNow();
    expect(fx.engine.getStatus()).toMatchObject({ user, error: expect.any(Error) });
    fx.pull.mockImplementationOnce(expired);
    await fx.engine.syncNow();
    expect(fx.engine.getStatus()).toMatchObject({ user, error: null });
    fx.stop();
  });

  it('WP-7B-1 signs out when a refresh returns another account', async () => {
    const fx = setup();
    await fx.login();
    fx.pull.mockImplementationOnce(() => json({ error: { code: 'unauthorized', message: 'expired' } }, 401));
    fx.refresh.mockResolvedValueOnce({ user: { id: 'other', email: 'other@example.com' }, accessToken: token('other', 'new') });
    await fx.engine.syncNow();
    expect(fx.engine.getStatus().user).toBeNull();
    fx.stop();
  });

  it.each(['push', 'pull'] as const)('U-59 aborts an in-flight %s and discards its late response', async (path) => {
    const fx = setup();
    const local = await fx.repo.addTextItem('owner only');
    const delayed = Promise.withResolvers<Response>();
    if (path === 'push') fx.push.mockReturnValueOnce(delayed.promise);
    else fx.pull.mockReturnValueOnce(delayed.promise);
    await fx.login();
    const signal = path === 'push' ? fx.push.mock.calls[0][1] : fx.pull.mock.calls[0][1];
    const before = fx.read();
    await fx.engine.logout();
    expect(signal.aborted).toBe(true);
    const rows = { ...emptyRows, items: [{ ...local, title: 'late', updatedAt: NOW + 10 }] };
    delayed.resolve(json(path === 'pull'
      ? { ...rows, nextCursor: 10, hasMore: false }
      : { applied: { books: ['default'], items: [local.id], attachments: [] }, conflicts: rows, cursor: 10 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(fx.read()).toEqual(before);
    expect(fx.engine.getStatus().user).toBeNull();
    fx.signIn.mockResolvedValueOnce({ user: { id: 'other', email: 'other@example.com' }, accessToken: token('other', 'login') });
    const pushCount = fx.push.mock.calls.length;
    await expect(fx.engine.login('other@example.com', 'password')).rejects.toThrow('sync_account_mismatch');
    expect(fx.push).toHaveBeenCalledTimes(pushCount);
    // 바꿀지 답할 때까지 새 로그인도 노트도 건드리지 않는다. 창을 다시 봐도 그대로다.
    fx.focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(fx.stored()?.user.id).toBe('other');
    expect(fx.engine.getStatus().user).toBeNull();
    expect(fx.read()).toEqual(before);
    await fx.engine.cancelSwitch();
    expect(fx.revoke).toHaveBeenCalledTimes(2);
    expect(fx.stored()).toBeNull();
    expect(fx.repo.getSnapshot().items.map(({ id }) => id)).toEqual([local.id]);
    fx.stop();
  });

  describe('AK-6e 계정 바꾸기', () => {
    let seed = 0;
    // 기본 난수는 고정값이라 새로 만든 행의 ID가 모두 같다.
    beforeEach(() => { vi.spyOn(deps, 'random').mockImplementation((bytes) => bytes.fill(++seed)); });
    afterEach(() => { vi.mocked(deps.random).mockRestore(); });

    const other = { user: { id: 'other', email: 'other@example.com' }, accessToken: token('other', 'login') };
    /** owner의 노트가 남은 기기에서 other로 로그인해 확인을 기다린다. */
    async function mismatch({ offline = false } = {}) {
      const fx = setup();
      const memo = await fx.repo.addTextItem('owner의 메모');
      await fx.login();
      await fx.engine.logout();
      if (offline) await fx.repo.addTextItem('로그아웃한 뒤 쓴 메모');
      fx.push.mockClear();
      fx.pull.mockClear();
      fx.signIn.mockResolvedValueOnce(other);
      const error = await fx.engine.login('other@example.com', 'password').catch((cause: unknown) => cause);
      return { fx, memo, error };
    }

    it('U-90 확인하면 노트를 비우고 새 계정에는 앞 계정의 노트를 하나도 보내지 않는다', async () => {
      const { fx, memo, error } = await mismatch();
      expect(error).toMatchObject({ message: 'sync_account_mismatch', unsynced: 0 });
      fx.pull.mockImplementationOnce(() => json({ ...emptyRows, books: [book('others-book', { isDefault: false })], nextCursor: 7, hasMore: false }));
      expect(await fx.engine.confirmSwitch()).toBe(false);
      await vi.advanceTimersByTimeAsync(0);
      expect(fx.engine.getStatus().user).toEqual(other.user);
      expect(fx.pull.mock.calls[0][0]).toBe(0);
      const sent = JSON.stringify(fx.push.mock.calls.map(([rows]) => rows));
      expect(sent).not.toContain(memo.id);
      expect(sent).not.toContain('"default"');
      expect(fx.repo.getSnapshot().items).toEqual([]);
      expect(fx.repo.getSnapshot().books.map(({ id }) => id)).toContain('others-book');
      expect(await fx.repo.getSyncState()).toMatchObject({ userId: 'other', cursor: 7, pending: 0 });
      fx.stop();
    });

    it('U-96 계정에 기본 노트가 있으면 그것을 쓰고 새 기본 노트를 올리지 않는다', async () => {
      const { fx } = await mismatch();
      const desk = book('others-default');
      fx.pull.mockImplementationOnce(() => json({ ...emptyRows, books: [desk], nextCursor: 3, hasMore: true }));
      fx.pull.mockImplementationOnce(() => json({ ...emptyRows, books: [{ ...desk, name: '나중 값' }], nextCursor: 5, hasMore: false }));
      await fx.engine.confirmSwitch();
      await vi.advanceTimersByTimeAsync(0);
      expect(fx.push).not.toHaveBeenCalled();
      expect(fx.repo.getSnapshot()).toMatchObject({ defaultBookId: desk.id, books: [{ id: desk.id, name: '나중 값' }] });
      expect((await fx.repo.addTextItem('바로 쓴 메모')).bookId).toBe(desk.id);
      fx.stop();
    });

    it('U-91 보내지 못한 변경을 세어 알리고, 묻는 동안 늘었으면 지우지 않고 다시 묻는다', async () => {
      const { fx, error } = await mismatch({ offline: true });
      expect(error).toMatchObject({ unsynced: 1 });
      await fx.repo.addTextItem('묻는 동안 다른 탭에서 쓴 메모');
      await expect(fx.engine.confirmSwitch()).rejects.toMatchObject({ unsynced: 2 });
      expect(fx.repo.getSnapshot().items).toHaveLength(3);
      expect(await fx.engine.confirmSwitch()).toBe(false);
      expect(fx.repo.getSnapshot().items).toEqual([]);
      fx.stop();
    });

    it('U-92 답하기 전에 로그인이 끝났거나 연결에 실패하면 노트를 지우지 않는다', async () => {
      const { fx } = await mismatch();
      fx.current.mockRejectedValueOnce(new AuthFailure('connection'));
      await expect(fx.engine.confirmSwitch()).rejects.toMatchObject({ code: 'connection' });
      fx.pull.mockImplementationOnce(() => { throw new TypeError('offline'); });
      await expect(fx.engine.confirmSwitch()).rejects.toThrow();
      expect(fx.repo.getSnapshot().items).toHaveLength(1);
      fx.store(null);
      await expect(fx.engine.confirmSwitch()).rejects.toMatchObject({ code: 'signed_out' });
      await expect(fx.engine.confirmSwitch()).rejects.toMatchObject({ code: 'signed_out' });
      expect(fx.repo.getSnapshot().items).toHaveLength(1);
      expect((await fx.repo.getSyncState()).userId).toBe('owner');
      fx.stop();
    });

    it('U-93 답하지 않고 새로 열면 새 로그인을 끝내고 노트를 유지한다. 원래 계정은 묻지 않고 이어 쓴다', async () => {
      const { fx } = await mismatch();
      fx.engine.start({ subscribeFocus: () => () => {}, subscribeOnline: () => () => {}, readUser: () => fx.stored()?.user ?? null });
      await fx.engine.cancelSwitch();
      fx.store(other);
      fx.focus();
      await vi.advanceTimersByTimeAsync(0);
      expect(fx.stored()).toBeNull();
      expect(fx.engine.getStatus()).toMatchObject({ user: null, error: null });
      expect(fx.repo.getSnapshot().items).toHaveLength(1);
      await fx.login();
      expect(fx.engine.getStatus().user).toEqual(user);
      expect(fx.repo.getSnapshot().items).toHaveLength(1);
      fx.stop();
    });

    it('U-97 묻는 동안 다른 탭이 원래 계정으로 로그인했으면 취소해도 그 세션을 끝내지 않고 이어 쓴다', async () => {
      const { fx } = await mismatch();
      fx.revoke.mockClear();
      fx.store({ user, accessToken: token('owner', 'other-tab') });
      await fx.engine.cancelSwitch();
      expect(fx.revoke).not.toHaveBeenCalled();
      expect(fx.stored()?.user).toEqual(user);
      expect(fx.engine.getStatus().user).toEqual(user);
      expect(fx.repo.getSnapshot().items).toHaveLength(1);
      fx.stop();
    });

    it('U-94 재설정 링크로 들어온 다른 계정은 바꾼 뒤 새 비밀번호로 이어진다', async () => {
      const { fx } = await mismatch();
      fx.complete.mockResolvedValueOnce({ ...other, recovery: true });
      await expect(fx.engine.completeSignIn('/login?code=recovery')).rejects.toThrow('sync_account_mismatch');
      expect(await fx.engine.confirmSwitch()).toBe(true);
      expect(fx.engine.getStatus().user).toEqual(other.user);
      fx.stop();
    });
  });

  it('U-60 collects link previews on save and retains a procedural thumbnail through failure', async () => {
    const fx = setup();
    await fx.login();
    fx.preview.mockImplementationOnce(() => { throw new TypeError('offline'); });
    const url = 'https://example.com/article';
    const item = await fx.repo.addTextItem(url);
    await vi.advanceTimersByTimeAsync(0);
    expect(fx.preview).toHaveBeenCalledWith(url);
    expect(fx.repo.getSnapshot().items[0]).toMatchObject({ id: item.id, thumbnailSource: 'procedural' });
    expect(fx.engine.getStatus()).toMatchObject({ user, error: null });
    fx.online();
    await vi.waitFor(() => expect(fx.repo.getSnapshot().items[0].thumbnailSource).toBe('og'));
    const saved = fx.repo.getSnapshot().items[0];
    expect(saved).toMatchObject({ id: item.id, thumbnailSource: 'og', linkMeta: { title: 'preview' } });
    expect(await fx.repo.readFile(saved.thumbnailLocalUri!)).toBeInstanceOf(Blob);
    expect(vi.mocked(fx.fetcher).mock.calls.every(([url]) => new URL(String(url)).hostname === 'api.example.com')).toBe(true);
    fx.stop();
  });

  it('WP-7B-1 revokes the saved session when logging out before it is restored', async () => {
    const fx = setup(user, async () => { throw new AuthFailure('connection'); });
    await vi.advanceTimersByTimeAsync(0);
    expect(fx.engine.getStatus()).toMatchObject({ user: null, error: expect.any(Error) });
    fx.revoke.mockRejectedValueOnce(new AuthFailure('connection'));
    await expect(fx.engine.logout()).rejects.toThrow('auth_connection');
    fx.focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(fx.current).toHaveBeenCalledOnce();
    expect(fx.engine.getStatus().user).toBeNull();
    fx.stop();
  });

  it('T14 다른 탭에서 계정이 바뀌면 옛 탭은 새 토큰으로 요청하지 않고 새 세션도 지우지 않는다', async () => {
    const fx = setup();
    await fx.login();
    const requests = vi.mocked(fx.fetcher).mock.calls.length;
    const other = { user: { id: 'other', email: 'other@example.com' }, accessToken: token('other', 'tab') };
    fx.store(other);
    await fx.repo.addTextItem('옛 탭의 글');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(vi.mocked(fx.fetcher).mock.calls).toHaveLength(requests);
    expect(fx.engine.getStatus().user).toBeNull();
    expect(fx.stored()).toBe(other);
    expect(fx.revoke).not.toHaveBeenCalled();
    fx.stop();
  });

  it('T14 다른 탭이 갱신해 둔 토큰은 다시 갱신하지 않고 쓴다', async () => {
    const fx = setup();
    await fx.login();
    fx.pull.mockImplementationOnce(() => {
      fx.store({ user, accessToken: token(user.id, 'tab') });
      return json({ error: { code: 'unauthorized', message: 'expired' } }, 401);
    });
    await fx.engine.syncNow();
    expect(fx.refresh).not.toHaveBeenCalled();
    expect(fx.engine.getStatus()).toMatchObject({ user, error: null });
    fx.stop();
  });

  it('AK-6b 가입은 메일 확인 전에는 로그인하지 않고, 메일 링크로 돌아오면 동기화를 시작한다', async () => {
    const fx = setup();
    expect(await fx.engine.register('owner@example.com', 'password')).toBe(false);
    expect(fx.engine.getStatus().user).toBeNull();
    expect(await fx.engine.completeSignIn('/login?code=once')).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(fx.engine.getStatus().user).toEqual(user);
    expect(fx.push).toHaveBeenCalledOnce();
    fx.stop();
  });

  it('AK-6c Android에서 같은 복귀 주소가 두 번 와도 한 번만 처리하고 로그인을 유지한다', async () => {
    const fx = setup();
    const returned = await fx.engine.signInWithGoogle(new AbortController().signal);
    const results = Promise.all([fx.engine.completeSignIn(returned), fx.engine.completeSignIn('/login?code=google')]);
    await vi.advanceTimersByTimeAsync(0);
    await results;
    await fx.engine.completeSignIn('/login?code=google');
    expect(fx.complete).toHaveBeenCalledOnce();
    expect(fx.revoke).not.toHaveBeenCalled();
    expect(fx.engine.getStatus().user).toEqual(user);
    expect(fx.stored()).not.toBeNull();
    fx.stop();
  });

  it('WP-7B-1 tells listeners after the saved account is gone', async () => {
    for (const signOut of ['refresh', 'logout'] as const) {
      const fx = setup();
      await fx.login();
      let shown: V1User | null = user;
      fx.engine.subscribe(() => { shown = fx.stored()?.user ?? null; });
      if (signOut === 'logout') await fx.engine.logout();
      else {
        const expired = () => json({ error: { code: 'unauthorized', message: 'expired' } }, 401);
        fx.pull.mockImplementationOnce(expired);
        fx.refresh.mockRejectedValueOnce(new AuthFailure('signed_out'));
        await fx.engine.syncNow();
      }
      expect(shown, signOut).toBeNull();
      fx.stop();
    }
  });

  it('retries session restoration on focus and syncNow after transient startup failure', async () => {
    const fx = setup(user, async () => { throw new AuthFailure('connection'); });
    await vi.advanceTimersByTimeAsync(0);
    expect(fx.current).toHaveBeenCalledTimes(1);
    expect(fx.engine.getStatus().user).toBeNull();
    expect(fx.pull).not.toHaveBeenCalled();

    fx.focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(fx.engine.getStatus().user).toEqual(user);
    expect(fx.pull).toHaveBeenCalledTimes(1);
    fx.stop();

    const fx2 = setup(user, async () => { throw new AuthFailure('connection'); });
    await vi.advanceTimersByTimeAsync(0);
    expect(fx2.engine.getStatus().user).toBeNull();
    await fx2.engine.syncNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(fx2.engine.getStatus().user).toEqual(user);
    expect(fx2.pull).toHaveBeenCalledTimes(1);
    fx2.stop();
  });
});
