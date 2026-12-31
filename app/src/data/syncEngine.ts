import { useSyncExternalStore } from 'react';

import { AuthFailure, type AuthPort, type AuthResult, isAuthFailure, linkCode } from '@/platform/authCore';
import { authPort } from '@/platform/authPort';
import { transport } from '@/platform/transport';

import { idOf, kinds, type Review, type WriteBlock } from './syncWrite';
import { type NoteRows, type NotesRepo, notes, type SyncAsset } from './notes';
import { createV1Client, decodeRows, SYNC_PAGE_SIZE, V1ApiError, type V1Client, type V1User } from './v1Client';

const RETRY_DELAYS = [2_000, 4_000, 8_000, 30_000];
type Timer = ReturnType<typeof setTimeout>;
interface SyncStatus {
  writeBlock: WriteBlock;
  reason?: number;
  user: V1User | null;
  syncing: boolean;
  pending: number;
  syncedAt: number | null;
  error: unknown;
}
const SIGNED_OUT: SyncStatus = {
  writeBlock: null,
  reason: undefined,
  user: null,
  syncing: false,
  pending: 0,
  syncedAt: null,
  error: null,
};

/** 이 기기의 노트가 다른 계정의 것이다. 새 로그인은 confirmSwitch나 cancelSwitch를 부를 때까지 보류한다. */
export class AccountMismatch extends Error {
  constructor(
    readonly unsynced: number,
    readonly blocked = false,
  ) {
    super('sync_account_mismatch');
    this.name = 'AccountMismatch';
  }
}

interface Session {
  user: V1User;
  /** 마지막으로 받은 접근 토큰. 로그인이 선택인 링크 미리보기에만 그대로 쓴다. */
  token: string;
  abort: AbortController;
  inFlight?: Promise<void>;
  rerun: boolean;
  assetRun?: Promise<void>;
  assetFailures: Set<string>;
  epoch: number;
  supported?: boolean;
  reviewing?: boolean;
}
interface PlatformEvents {
  subscribeFocus(listener: () => void): () => void;
  subscribeOnline(listener: () => void): () => void;
  subscribeSignOut?(listener: () => void): () => void;
  /** 세션을 읽고 쓰는 일이 다른 탭이나 앞선 작업과 겹치지 않게 한다. */
  withSyncLock?<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T>;
  withAuthLock?<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T>;
  /** 저장된 로그인의 계정. SDK를 읽지 않고 바로 답한다. */
  readUser(): V1User | null;
}

function* pushBatches(rows: NoteRows) {
  const { books, items, attachments, collageStates } = rows;
  let b = 0,
    i = 0,
    a = 0,
    c = 0;
  while (b < books.length || i < items.length || a < attachments.length || c < collageStates.length) {
    const bookBatch = books.slice(b, b + SYNC_PAGE_SIZE);
    const itemBatch = items.slice(i, i + SYNC_PAGE_SIZE - bookBatch.length);
    const attachmentBatch = attachments.slice(a, a + SYNC_PAGE_SIZE - bookBatch.length - itemBatch.length);
    const collageBatch = collageStates.slice(
      c,
      c + SYNC_PAGE_SIZE - bookBatch.length - itemBatch.length - attachmentBatch.length,
    );
    b += bookBatch.length;
    i += itemBatch.length;
    a += attachmentBatch.length;
    c += collageBatch.length;
    yield { books: bookBatch, items: itemBatch, attachments: attachmentBatch, collageStates: collageBatch };
  }
}

function validateAck(batch: NoteRows, result: Awaited<ReturnType<V1Client['syncPush']>>) {
  const unconfirmed: string[] = [];
  for (const kind of kinds) {
    const sent = new Set(batch[kind].map(idOf));
    const ids = result.applied[kind];
    const applied = new Set(ids);
    const conflicts = new Set<string>();
    if (applied.size !== ids.length || ids.some((id) => !sent.has(id))) throw Error('invalid_ack');
    for (const row of result.conflicts[kind]) {
      const id = idOf(row as NoteRows[typeof kind][number]);
      const submitted = batch.books.find((b) => b.id === id);
      const demoted =
        kind === 'books' &&
        'isDefault' in row &&
        row.isDefault === false &&
        row.deletedAt == null &&
        Number.isSafeInteger(row.updatedAt) &&
        (!submitted || (submitted.isDefault && applied.has(id) && row.updatedAt > submitted.updatedAt));
      if (conflicts.has(id) || (!sent.has(id) && !demoted) || (applied.has(id) && !demoted && kind !== 'collageStates'))
        throw Error('invalid_conflict');
      conflicts.add(id);
    }
    for (const id of sent) {
      if (applied.has(id) || conflicts.has(id)) continue;
      if (kind !== 'collageStates') throw Error('missing_ack');
      unconfirmed.push(id);
    }
  }
  return unconfirmed;
}

function checkCursor({ nextCursor, hasMore }: { nextCursor: number; hasMore: boolean }, cursor: number) {
  if (
    typeof hasMore !== 'boolean' ||
    !Number.isSafeInteger(nextCursor) ||
    nextCursor < cursor ||
    (hasMore && nextCursor === cursor)
  )
    throw new Error('invalid_pull_cursor');
}

function assetsOf(rows: NoteRows): SyncAsset[] {
  return [
    ...rows.attachments.map((row): SyncAsset => ({
      purpose: 'attachment',
      id: row.id,
      localUri: row.localUri,
      remoteKey: row.remoteKey,
    })),
    ...rows.books.map((row): SyncAsset => ({
      purpose: 'cover',
      id: row.id,
      localUri: row.coverLocalUri,
      remoteKey: row.coverRemoteKey,
    })),
    ...rows.items.map((row): SyncAsset => ({
      purpose: 'thumbnail',
      id: row.id,
      localUri: row.thumbnailLocalUri,
      remoteKey: row.thumbnailRemoteKey,
    })),
  ].filter((asset) => Boolean(asset.localUri) !== Boolean(asset.remoteKey));
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

export function createSyncEngine(repo: NotesRepo, client: V1Client, auth: AuthPort, now = Date.now) {
  let status = SIGNED_OUT;
  let session: Session | undefined;
  let platform: PlatformEvents | undefined;
  let authOperation = Promise.resolve();
  let authAbort: AbortController | undefined;
  let completing: { code: string | null; result: Promise<boolean> } | undefined;
  /** 다른 계정으로 바꿀지 답을 기다리는 로그인 */
  let switching:
    { previous: { userId: string | null; epoch: number }; userId: string; unsynced: number; recovery: boolean } | undefined;
  let debounce: Timer | undefined;
  let interval: ReturnType<typeof setInterval> | undefined;
  const previews = new Map<string, { url: string; abort: AbortController }>();
  const listeners = new Set<() => void>();

  function publish(patch: Partial<SyncStatus>) {
    status = { ...status, ...patch };
    for (const listener of listeners) listener();
  }

  function resetPreviews() {
    for (const preview of previews.values()) preview.abort.abort();
    previews.clear();
  }

  function clearSession() {
    session?.abort.abort();
    session = undefined;
    clearTimeout(debounce);
    clearInterval(interval);
    resetPreviews();
    publish(SIGNED_OUT);
  }

  function active(current: Session) {
    return session === current && !current.abort.signal.aborted;
  }

  function withAuthLock<T>(signal: AbortSignal, work: () => Promise<T>) {
    signal.throwIfAborted();
    return platform?.withAuthLock?.(signal, work) ?? work();
  }

  /** 보낸 갱신은 취소하지 않는다. 회전한 토큰을 저장해야 다음에 쓸 수 있다. */
  function accessToken(current: Session, rejected?: string): Promise<string> {
    const { signal } = current.abort;
    return withAuthLock(signal, async () => {
      let result: AuthResult | null;
      try {
        result = await auth.current();
        if (result && result.accessToken === rejected) result = await auth.refresh();
      } catch (error) {
        if (!isAuthFailure(error, 'signed_out')) throw error;
        result = null;
      }
      signal.throwIfAborted();
      if (result?.user.id !== current.user.id) {
        // 세션이 끝났거나 다른 탭에서 계정이 바뀌었다. 저장된 세션은 건드리지 않고 이 탭만 끝낸다.
        if (active(current)) clearSession();
        throw new Error(result ? 'sync_account_changed' : 'sync_signed_out');
      }
      current.token = result.accessToken;
      return result.accessToken;
    });
  }

  async function authorized<T>(current: Session, request: (token: string, signal: AbortSignal) => Promise<T>): Promise<T> {
    const { signal } = current.abort;
    const token = await accessToken(current);
    try {
      return await request(token, signal);
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof V1ApiError) || error.status !== 401) throw error;
    }
    // 갱신한 토큰도 거절되면 서버 쪽 장애일 수 있다. 오류로 표시하고 로그인은 유지한다.
    return request(await accessToken(current, token), signal);
  }

  async function transfer(asset: SyncAsset, current: Session) {
    const { signal } = current.abort;
    if (asset.remoteKey) {
      const key = asset.remoteKey;
      if (!key.startsWith('users/' + current.user.id + '/')) throw Error('invalid_file_owner');
      const mimeType =
        asset.purpose === 'attachment' ? repo.getSnapshot().attachments.find((row) => row.id === asset.id)?.mimeType : undefined;
      const blob = await authorized(current, (token, signal) => client.downloadFile(key, token, signal, mimeType));
      try {
        await repo.applySyncAsset(asset, { blob }, current.user.id, signal);
      } finally {
        await client.discardFile(blob);
      }
      return;
    }
    if (!asset.localUri) return;
    const blob = await repo.readFile(asset.localUri);
    if (!blob) throw new Error('sync_asset_missing');
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      try {
        const signed = await authorized(current, (token, signal) => client.presignUpload(asset.purpose, blob, token, signal));
        signal.throwIfAborted();
        await client.uploadBinary(signed.uploadUrl, blob, signal);
        await repo.applySyncAsset(asset, { remoteKey: signed.remoteKey }, current.user.id, signal);
        return;
      } catch (error) {
        const delay = RETRY_DELAYS[attempt];
        if (signal.aborted || delay === undefined) throw error;
        await wait(delay, signal);
      }
    }
  }

  function syncAssets(current: Session) {
    if (current.assetRun || !active(current) || status.writeBlock) return;
    current.assetRun = (async () => {
      const rows = repo.getSnapshot();
      for (const asset of assetsOf(rows)) {
        if (!active(current) || status.writeBlock) return;
        const key = JSON.stringify(asset);
        if (current.assetFailures.has(key)) continue;
        try {
          await transfer(asset, current);
        } catch (error) {
          if (!active(current)) return;
          current.assetFailures.add(key);
          if (!asset.remoteKey && asset.purpose === 'attachment') {
            await repo.applySyncAsset(asset, { failed: true }, current.user.id, current.abort.signal);
          }
          if (active(current)) publish({ error });
        }
      }
    })()
      .catch((error: unknown) => {
        if (active(current)) publish({ error });
      })
      .finally(() => {
        current.assetRun = undefined;
      });
  }

  /** 계정의 노트를 모두 읽는다. 읽는 동안 바뀌어 두 번 온 행은 나중 것을 쓴다. */
  async function pullAll(token: string, signal: AbortSignal): Promise<{ rows: NoteRows; cursor: number }> {
    const books = new Map<string, NoteRows['books'][number]>();
    const items = new Map<string, NoteRows['items'][number]>();
    const attachments = new Map<string, NoteRows['attachments'][number]>();
    const collageStates = new Map<string, NoteRows['collageStates'][number]>();
    for (let cursor = 0; ;) {
      const pulled = await client.syncPull(cursor, token, signal);
      signal.throwIfAborted();
      if (!pulled.writeSupported) throw Error('sync_unsupported');
      checkCursor(pulled, cursor);
      const rows = decodeRows(pulled);
      for (const row of rows.books) books.set(row.id, row);
      for (const row of rows.items) items.set(row.id, row);
      for (const row of rows.attachments) attachments.set(row.id, row);
      for (const row of rows.collageStates) collageStates.set(row.bookId, row);
      cursor = pulled.nextCursor;
      if (!pulled.hasMore) {
        return {
          cursor,
          rows: {
            books: [...books.values()],
            items: [...items.values()],
            attachments: [...attachments.values()],
            collageStates: [...collageStates.values()],
          },
        };
      }
    }
  }

  // Keep a second tab from recovering a live request as a lost response.
  function serialized<T>(signal: AbortSignal, work: () => Promise<T>) {
    signal.throwIfAborted();
    return platform?.withSyncLock?.(signal, work) ?? work();
  }
  const sessions = new WeakMap<Review, Session>();
  async function reconcile(current: Session, choice?: { review: Review; fields: string[] | null }) {
    const { signal } = current.abort;
    const { rows } = await authorized(current, (token, s) => pullAll(token, s));
    signal.throwIfAborted();
    const { reviews = [] } = await repo.writeSync(current.user.id, signal, current.epoch, { type: 'compare', rows, choice });
    signal.throwIfAborted();
    for (const r of reviews) sessions.set(r, current);
    return reviews;
  }
  async function reviewChanges(choice?: { review: Review; fields: string[] | null }) {
    const current = session;
    if (!current || current.reviewing || current.inFlight || (choice && sessions.get(choice.review) !== current))
      throw Error('sync_stale');
    current.reviewing = true;
    try {
      const paused = status.writeBlock === 'paused';
      const reviews = await serialized(current.abort.signal, () => reconcile(current, choice));
      const state = await repo.getSyncState();
      current.abort.signal.throwIfAborted();
      publish({ pending: state.pending, writeBlock: state.writeBlock, reason: state.reason, error: null });
      if (!reviews.length) {
        current.reviewing = false;
        await syncOnce(current, paused);
      }
      current.abort.signal.throwIfAborted();
      return reviews;
    } finally {
      current.reviewing = false;
    }
  }

  function syncOnce(current = session, oneBatch = false): Promise<void> {
    if (!current || !active(current) || current.reviewing) return Promise.resolve();
    if (current.inFlight) {
      current.rerun = true;
      return current.inFlight;
    }
    const { signal } = current.abort;
    const userId = current.user.id;
    current.inFlight = Promise.resolve()
      .then(() =>
        serialized(signal, async () => {
          if (!active(current)) return;
          publish({ syncing: true, error: null });
          const { epoch } = current;
          const state = await repo.getSyncState();
          if (state.userId !== userId || epoch !== state.epoch) {
            if (active(current)) clearSession();
            return;
          }
          if (state.writeBlock === 'upgrade' || (state.retryAt && state.retryAt > now())) return;
          if (!current.supported || state.writeBlock === 'unsupported') {
            const probe = await authorized(current, (token, s) => client.syncPull(0, token, s));
            checkCursor(probe, 0);
            current.supported = probe.writeSupported;
            await repo.writeSync(userId, signal, epoch, { type: 'support', supported: current.supported });
            if (!current.supported) return;
          }
          if (state.uncertain) {
            if ((await reconcile(current)).length) return;
          }
          if ((await repo.getSyncState()).writeBlock) return;
          const dirty = await repo.collectDirty();
          for (const batch of pushBatches(dirty)) {
            const { ticket } = await repo.writeSync(userId, signal, epoch, { type: 'reserve', batch });
            if (!ticket) throw Error('missing_ticket');
            let answered = false;
            try {
              const result = await authorized(current, (token, s) => client.syncPush(batch, token, s, ticket.bookBases));
              answered = true;
              signal.throwIfAborted();
              const unconfirmed = validateAck(batch, result);
              const conflicts = decodeRows(result.conflicts);
              // A merged conflict must survive even if persisting its candidate fails.
              const applied = { ...result.applied };
              for (const kind of kinds) {
                if (kind === 'books') continue;
                const disputed = new Set(conflicts[kind].map(idOf));
                applied[kind] = applied[kind].filter((id) => !disputed.has(id));
              }
              // mergeCollage may report neither applied nor conflict for a no-op.
              // Confirm against the server without moving the incremental pull cursor.
              const noOps = new Map<string, NoteRows['collageStates'][number]>();
              if (unconfirmed.length) {
                const { rows } = await authorized(current, (token, s) => pullAll(token, s));
                signal.throwIfAborted();
                const remote = new Map(rows.collageStates.map(row => [row.bookId, row]));
                for (const id of unconfirmed) {
                  const saved = remote.get(id);
                  if (!saved) throw Error('missing_ack');
                  noOps.set(id, saved);
                }
                applied.collageStates.push(...unconfirmed);
              }
              await repo.markSynced(applied, now(), batch, userId, signal, ticket, conflicts, noOps);
            } catch (error) {
              signal.throwIfAborted();
              const api = error instanceof V1ApiError ? error : null;
              const reason = api?.status;
              const validation = api?.code === 'validation_failed';
              const block =
                reason === 429 || reason === 401
                  ? null
                  : validation && reason === 412
                    ? 'upgrade'
                    : validation && reason === 403
                      ? 'paused'
                      : 'review';
              const uncertain = !api || api.status >= 500;
              await repo.writeSync(userId, signal, epoch, {
                type: 'fail',
                ticket,
                block,
                reason,
                uncertain,
                lost: !answered && (!api || api.status >= 500),
                retryAt: reason === 429 ? now() + 1000 * Math.max(1, api?.retryAfter || 60) : undefined,
              });
              throw error;
            }
            if ((await repo.getSyncState()).writeBlock) return;
            if (oneBatch) break;
          }
          // A push cursor is account-wide and can include other devices' unseen changes.
          let { cursor } = await repo.getSyncState();
          for (;;) {
            const pulled = await authorized(current, (token, signal) => client.syncPull(cursor, token, signal));
            if (!active(current)) return;
            checkCursor(pulled, cursor);
            if (!pulled.writeSupported) {
              current.supported = false;
              await repo.writeSync(userId, signal, epoch, { type: 'support', supported: false });
              return;
            }
            await repo.applyRemoteChanges(decodeRows(pulled), pulled.nextCursor, now(), userId, signal, undefined, epoch);
            if ((await repo.getSyncState()).writeBlock) return;
            cursor = pulled.nextCursor;
            if (!pulled.hasMore) break;
          }
          if (active(current)) publish({ writeBlock: null, reason: undefined });
          syncAssets(current);
        }),
      )
      .catch((error: unknown) => {
        if (active(current)) publish({ error });
      })
      .finally(async () => {
        try {
          if (active(current)) {
            const state = await repo.getSyncState();
            if (active(current)) {
              if (state.userId !== userId || state.epoch !== current.epoch) clearSession();
              else
                publish({ pending: state.pending, syncedAt: state.syncedAt, writeBlock: state.writeBlock, reason: state.reason });
            }
          }
        } catch (error) {
          if (active(current)) publish({ error });
        } finally {
          current.inFlight = undefined;
          if (active(current)) {
            publish({ syncing: false });
            if (current.rerun) {
              current.rerun = false;
              void syncOnce(current);
            }
          }
        }
      });
    return current.inFlight;
  }

  function onChange() {
    const current = session;
    if (!current) return;
    void repo
      .getSyncState()
      .then(({ pending, userId, epoch }) => {
        if (active(current) && userId === current.user.id && epoch === current.epoch) publish({ pending });
      })
      .catch((error: unknown) => {
        if (active(current)) publish({ error });
      });
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      void syncOnce(current);
    }, 5_000);
  }

  function scanLinks() {
    const { items } = repo.getSnapshot();
    const wanted = new Map(items.filter((item) => item.sourceUrl && !item.linkMeta?.fetchedAt).map((item) => [item.id, item]));
    for (const [id, preview] of previews) {
      if (wanted.get(id)?.sourceUrl === preview.url) continue;
      preview.abort.abort();
      previews.delete(id);
    }
    for (const item of wanted.values()) {
      const url = item.sourceUrl;
      if (!url || previews.get(item.id)?.url === url) continue;
      const abort = new AbortController();
      previews.set(item.id, { url, abort });
      const timeout = setTimeout(() => abort.abort(), 5_000);
      const { signal } = abort;
      void client
        .linkPreview(url, signal, session?.token)
        .then(async (preview) => {
          if (signal.aborted || !(preview.title || preview.description || preview.siteName || preview.imageUrl)) return;
          const thumbnailBlob =
            preview.imageUrl && item.thumbnailSource !== 'user'
              ? await client.previewImage(preview.imageUrl, signal).catch(() => null)
              : null;
          await repo.applyLinkPreview(item.id, url, { ...preview, thumbnailBlob }, signal);
        })
        .catch((error: unknown) => {
          if (!signal.aborted) console.debug('[link preview] 절차적 썸네일을 유지합니다.', error);
        })
        .finally(() => clearTimeout(timeout));
    }
  }

  function runAuth<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    authAbort?.abort();
    switching = undefined;
    const abort = new AbortController();
    authAbort = abort;
    const next = authOperation.then(() => {
      abort.signal.throwIfAborted();
      return operation(abort.signal);
    });
    authOperation = next
      .then(
        () => undefined,
        () => undefined,
      )
      .finally(() => {
        if (authAbort === abort) authAbort = undefined;
      });
    return next;
  }

  async function connect(
    { user, accessToken: token, recovery = false }: AuthResult & { recovery?: boolean },
    signal: AbortSignal,
    ask = true,
  ) {
    if (signal.aborted || !(await repo.connectSync(user.id, signal))) {
      signal.throwIfAborted();
      const previous = await repo.getSyncState();
      const unsynced = await repo.countUnsynced();
      signal.throwIfAborted();
      if (previous.writeBlock && (previous.pending || unsynced > 0)) {
        await auth.signOut(() => publish(SIGNED_OUT));
        throw new AccountMismatch(0, true);
      }
      if (ask && !signal.aborted) {
        switching = { previous, userId: user.id, unsynced, recovery };
        throw new AccountMismatch(unsynced);
      }
      await auth.signOut().catch(() => undefined);
      signal.throwIfAborted();
      throw new AccountMismatch(unsynced);
    }
    signal.throwIfAborted();
    clearSession();
    const saved = await repo.getSyncState();
    signal.throwIfAborted();
    if (saved.userId !== user.id) throw Error('sync_account_changed');
    const current: Session = {
      epoch: saved.epoch,
      user,
      token,
      abort: new AbortController(),
      rerun: false,
      assetFailures: new Set(),
    };
    session = current;
    if (!active(current)) return;
    publish({
      user,
      writeBlock: saved.writeBlock,
      reason: saved.reason,
      syncing: false,
      syncedAt: saved.syncedAt,
      pending: saved.pending,
      error: null,
    });
    interval = setInterval(() => {
      void syncOnce(current);
    }, 60_000);
    scanLinks();
    void syncOnce(current);
  }

  function resumeSession(): Promise<void> {
    if (session || authAbort || switching || !platform?.readUser()) return Promise.resolve();
    return runAuth((signal) =>
      withAuthLock(signal, async () => {
        const saved = await auth.current();
        signal.throwIfAborted();
        if (saved) await connect(saved, signal, false);
        else publish(SIGNED_OUT);
      }).catch((error: unknown) => {
        // 계정을 바꿀지 답하지 않고 떠난 로그인은 끝낸다. 동기화 오류가 아니다.
        if (error instanceof AccountMismatch) publish(SIGNED_OUT);
        else if (!signal.aborted) publish({ error });
      }),
    );
  }

  /** 로그인됐으면 결과를, 메일 확인을 기다려야 하면 null을 준다. */
  function signInWith<T extends AuthResult>(
    work: (signal: AbortSignal) => Promise<T | null>,
    caller?: AbortSignal,
  ): Promise<T | null> {
    return runAuth((operationSignal) => {
      const signal = caller ? AbortSignal.any([operationSignal, caller]) : operationSignal;
      return withAuthLock(signal, async () => {
        const result = await work(signal);
        if (result) await connect(result, signal);
        return result;
      });
    });
  }

  function syncNow() {
    if (!session) return resumeSession();
    session.assetFailures.clear();
    return syncOnce();
  }

  return {
    getStatus: () => status,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start(events: PlatformEvents) {
      platform = events;
      const unsubscribeChanges = repo.subscribeChanges(onChange);
      const unsubscribeSnapshot = repo.subscribe(scanLinks);
      const unsubscribeSignOut = events.subscribeSignOut?.(() => {
        if (events.readUser()?.id !== session?.user.id) clearSession();
      });
      const unsubscribeFocus = events.subscribeFocus(() => {
        if (session) void syncOnce();
        else void resumeSession();
      });
      const unsubscribeOnline = events.subscribeOnline(() => {
        resetPreviews();
        scanLinks();
        if (session) void syncNow();
        else resumeSession();
      });
      scanLinks();
      void resumeSession();
      return () => {
        unsubscribeChanges();
        unsubscribeSnapshot();
        unsubscribeSignOut?.();
        unsubscribeFocus();
        unsubscribeOnline();
        authAbort?.abort();
        authAbort = undefined;
        clearSession();
        platform = undefined;
      };
    },
    canSignIn: auth.available,
    async login(email: string, password: string, signal?: AbortSignal) {
      clearSession();
      await signInWith((active) => auth.signIn(email, password, active), signal);
    },
    /** 메일의 링크를 열어야 하면 false */
    async register(email: string, password: string, signal?: AbortSignal) {
      clearSession();
      return Boolean(await signInWith((active) => auth.signUp(email, password, active), signal));
    },
    /** Google 로그인 화면을 열고 돌아온 주소를 준다. 화면이 열려 있는 동안 다른 로그인 작업을 막지 않는다. */
    signInWithGoogle: (signal: AbortSignal) => auth.signInWithGoogle(signal),
    /**
     * 메일 링크나 Google에서 돌아온 주소. 비밀번호 재설정이면 true.
     * Android는 같은 주소가 인증 창과 딥링크 두 길로 온다. 따로 처리하면 뒤의 것이 앞의 것을 취소해 로그아웃시킨다.
     */
    completeSignIn(url: string): Promise<boolean> {
      const code = linkCode(url);
      if (!code || completing?.code !== code) {
        completing = { code, result: signInWith(() => auth.complete(url)).then((result) => Boolean(result?.recovery)) };
      }
      return completing.result;
    },
    /** 이 기기의 노트를 비우고 보류한 로그인을 마친다. 비밀번호 재설정이면 true. 그사이 못 보낸 변경이 늘었으면 다시 묻는다. */
    confirmSwitch(): Promise<boolean> {
      const waiting = switching;
      return runAuth((signal) =>
        withAuthLock(signal, async () => {
          const saved = waiting && (await auth.current());
          // 다른 탭이 로그아웃했거나 또 다른 계정으로 로그인했다. 그 세션은 건드리지 않는다.
          if (saved?.user.id !== waiting?.userId || !waiting || !saved) throw new AuthFailure('signed_out');
          signal.throwIfAborted();
          clearSession();
          // 새 계정의 노트를 다 받은 뒤에 비운다. 받지 못하면 지금 노트가 그대로 남는다.
          const { rows, cursor } = await pullAll(saved.accessToken, signal);
          signal.throwIfAborted();
          await repo.switchAccount(waiting.userId, waiting.unsynced, rows, cursor, { ...waiting.previous, signal });
          // 비우지 않았으면 connect가 새 개수로 다시 묻는다.
          await connect({ ...saved, recovery: waiting.recovery }, signal);
          return waiting.recovery;
        }).catch((error: unknown) => {
          if (!signal.aborted && !(error instanceof AccountMismatch) && !isAuthFailure(error, 'signed_out')) switching = waiting;
          throw error;
        }),
      );
    },
    /** 보류한 로그인을 그만둔다. 노트는 그대로다. */
    async cancelSwitch() {
      const waiting = switching;
      if (!waiting) return;
      await runAuth((signal) =>
        withAuthLock(signal, async () => {
          // 다른 탭이 그사이 다른 계정으로 로그인했으면 그 세션을 끝내지 않는다.
          if (platform?.readUser()?.id === waiting.userId) await auth.signOut(() => publish(SIGNED_OUT));
        }),
      );
      // 묻는 동안 미뤄 둔 복원. 다른 탭의 로그인이 남아 있으면 이어 쓴다.
      await authOperation;
      await resumeSession();
    },
    requestPasswordReset: (email: string, signal: AbortSignal) =>
      withAuthLock(signal, () => auth.requestPasswordReset(email, signal)),
    updatePassword: (password: string, signal: AbortSignal) => withAuthLock(signal, () => auth.updatePassword(password, signal)),
    logout() {
      clearSession();
      return runAuth((signal) => withAuthLock(signal, () => auth.signOut(() => publish(SIGNED_OUT))));
    },
    review: () => reviewChanges(),
    resolve: (review: Review, fields: string[] | null) => reviewChanges({ review, fields }),
    syncNow,
  };
}

export const syncEngine = createSyncEngine(notes, createV1Client(undefined, undefined, transport), authPort);

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(syncEngine.subscribe, syncEngine.getStatus, syncEngine.getStatus);
}
