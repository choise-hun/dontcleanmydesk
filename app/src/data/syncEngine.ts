import { useSyncExternalStore } from 'react';

import { transport } from '@/platform/transport';

import { type NoteRows, type NotesRepo, notes, type SyncAsset } from './notes';
import { createV1Client, decodeRows, SYNC_PAGE_SIZE, V1ApiError, type V1Client, type V1User } from './v1Client';

const RETRY_DELAYS = [2_000, 4_000, 8_000, 30_000];
type Timer = ReturnType<typeof setTimeout>;
interface SyncStatus {
  user: V1User | null;
  syncing: boolean;
  pending: number;
  syncedAt: number | null;
  error: unknown;
}
const SIGNED_OUT: SyncStatus = { user: null, syncing: false, pending: 0, syncedAt: null, error: null };

interface Session {
  user: V1User;
  token: string;
  abort: AbortController;
  refresh?: Promise<void>;
  inFlight?: Promise<void>;
  rerun: boolean;
  assetRun?: Promise<void>;
  assetFailures: Set<string>;
}
interface PlatformEvents {
  subscribeFocus(listener: () => void): () => void;
  subscribeOnline(listener: () => void): () => void;
  subscribeSignOut?(listener: () => void): () => void;
  withAuthCookies?<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T>;
  readUser(): V1User | null;
  writeUser(user: V1User | null): void | Promise<void>;
}

function* pushBatches(rows: NoteRows) {
  const { books, items, attachments, collageStates } = rows;
  let b = 0, i = 0, a = 0, c = 0;
  while (b < books.length || i < items.length || a < attachments.length || c < collageStates.length) {
    const bookBatch = books.slice(b, b + SYNC_PAGE_SIZE);
    const itemBatch = items.slice(i, i + SYNC_PAGE_SIZE - bookBatch.length);
    const attachmentBatch = attachments.slice(a, a + SYNC_PAGE_SIZE - bookBatch.length - itemBatch.length);
    const collageBatch = collageStates.slice(c, c + SYNC_PAGE_SIZE - bookBatch.length - itemBatch.length - attachmentBatch.length);
    b += bookBatch.length;
    i += itemBatch.length;
    a += attachmentBatch.length;
    c += collageBatch.length;
    yield { books: bookBatch, items: itemBatch, attachments: attachmentBatch, collageStates: collageBatch };
  }
}

function assetsOf(rows: NoteRows): SyncAsset[] {
  return [
    ...rows.attachments.map((row): SyncAsset => ({ purpose: 'attachment', id: row.id, localUri: row.localUri, remoteKey: row.remoteKey })),
    ...rows.books.map((row): SyncAsset => ({ purpose: 'cover', id: row.id, localUri: row.coverLocalUri, remoteKey: row.coverRemoteKey })),
    ...rows.items.map((row): SyncAsset => ({
      purpose: 'thumbnail', id: row.id, localUri: row.thumbnailLocalUri, remoteKey: row.thumbnailRemoteKey,
    })),
  ].filter((asset) => Boolean(asset.localUri) !== Boolean(asset.remoteKey));
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) { resolve(); return; }
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

function tokenUser(token: string): string | undefined {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).sub;
  } catch {
    return undefined;
  }
}

export function createSyncEngine(repo: NotesRepo, client: V1Client, now = Date.now) {
  let status = SIGNED_OUT;
  let session: Session | undefined;
  let platform: PlatformEvents | undefined;
  let authOperation = Promise.resolve();
  let authAbort: AbortController | undefined;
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

  function forgetUser() {
    void platform?.writeUser(null);
    clearSession();
  }

  function active(current: Session) {
    return session === current && !current.abort.signal.aborted;
  }

  function withAuthCookies<T>(signal: AbortSignal, work: () => Promise<T>) {
    signal.throwIfAborted();
    return platform?.withAuthCookies?.(signal, work) ?? work();
  }

  async function rotateRefresh(signal: AbortSignal) {
    signal.throwIfAborted();
    // Once sent, allow the bounded request to receive its rotated cookie.
    // The caller's signal still cancels queued work and discards the result.
    const result = await client.refresh(new AbortController().signal);
    signal.throwIfAborted();
    return result;
  }

  async function authorized<T>(current: Session, request: (token: string, signal: AbortSignal) => Promise<T>): Promise<T> {
    const signal = current.abort.signal;
    signal.throwIfAborted();
    const original = current.token;
    try {
      return await request(original, signal);
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof V1ApiError) || error.status !== 401) throw error;
    }
    if (original === current.token) {
      current.refresh ??= withAuthCookies(signal, () => rotateRefresh(signal)).then(({ accessToken }) => {
        signal.throwIfAborted();
        if (tokenUser(accessToken) !== current.user.id) {
          if (active(current)) forgetUser();
          throw new Error('sync_account_changed');
        }
        current.token = accessToken;
      }).catch((error: unknown) => {
        // 네트워크·서버 장애로는 로그아웃시키지 않는다. 다음 동기화에서 다시 갱신한다.
        if (active(current) && error instanceof V1ApiError && error.status === 401) forgetUser();
        throw error;
      }).finally(() => { current.refresh = undefined; });
      await current.refresh;
    }
    signal.throwIfAborted();
    try {
      return await request(current.token, signal);
    } catch (error) {
      if (active(current) && error instanceof V1ApiError && error.status === 401) forgetUser();
      throw error;
    }
  }

  async function transfer(asset: SyncAsset, current: Session) {
    const { signal } = current.abort;
    if (asset.remoteKey) {
      const key = asset.remoteKey;
      const mimeType = asset.purpose === 'attachment'
        ? repo.getSnapshot().attachments.find((row) => row.id === asset.id)?.mimeType : undefined;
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
    if (current.assetRun || !active(current)) return;
    current.assetRun = (async () => {
      const rows = repo.getSnapshot();
      for (const asset of assetsOf(rows)) {
        if (!active(current)) return;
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
          publish({ error });
        }
      }
    })().catch((error: unknown) => {
      if (active(current)) publish({ error });
    }).finally(() => { current.assetRun = undefined; });
  }

  function syncOnce(current = session): Promise<void> {
    if (!current || !active(current)) return Promise.resolve();
    if (current.inFlight) {
      current.rerun = true;
      return current.inFlight;
    }
    const { signal } = current.abort;
    const userId = current.user.id;
    current.inFlight = Promise.resolve().then(async () => {
      if (!active(current)) return;
      publish({ syncing: true, error: null });
      const dirty = await repo.collectDirty();
      for (const batch of pushBatches(dirty)) {
        const result = await authorized(current, (token, signal) => client.syncPush(batch, token, signal));
        if (!active(current)) return;
        const conflicts = decodeRows(result.conflicts);
        if (conflicts.books.length || conflicts.items.length || conflicts.attachments.length || conflicts.collageStates.length) {
          await repo.applyRemoteChanges(conflicts, null, now(), userId, signal, batch);
        }
        await repo.markSynced(result.applied, now(), batch, userId, signal);
      }
      // A push cursor is account-wide and can include other devices' unseen changes.
      let { cursor } = await repo.getSyncState();
      for (;;) {
        const pulled = await authorized(current, (token, signal) => client.syncPull(cursor, token, signal));
        if (!active(current)) return;
        if (!Number.isSafeInteger(pulled.nextCursor) || pulled.nextCursor < cursor ||
          (pulled.hasMore && pulled.nextCursor === cursor)) throw new Error('invalid_pull_cursor');
        await repo.applyRemoteChanges(decodeRows(pulled), pulled.nextCursor, now(), userId, signal);
        cursor = pulled.nextCursor;
        if (!pulled.hasMore) break;
      }
      syncAssets(current);
    }).catch((error: unknown) => {
      if (active(current)) publish({ error });
    }).finally(async () => {
      try {
        if (active(current)) {
          const state = await repo.getSyncState();
          if (active(current)) publish({ pending: state.pending, syncedAt: state.syncedAt });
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
    void repo.getSyncState().then(({ pending }) => {
      if (active(current)) publish({ pending });
    }).catch((error: unknown) => {
      if (active(current)) publish({ error });
    });
    clearTimeout(debounce);
    debounce = setTimeout(() => { void syncOnce(current); }, 5_000);
  }

  function scanLinks() {
    const { items } = repo.getSnapshot();
    const wanted = new Map(items.filter((item) => item.sourceUrl && !item.linkMeta?.fetchedAt)
      .map((item) => [item.id, item]));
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
      void client.linkPreview(url, signal, session?.token).then(async (preview) => {
        if (signal.aborted || !(preview.title || preview.description || preview.siteName || preview.imageUrl)) return;
        const thumbnailBlob = preview.imageUrl && item.thumbnailSource !== 'user'
          ? await client.previewImage(preview.imageUrl, signal).catch(() => null)
          : null;
        await repo.applyLinkPreview(item.id, url, { ...preview, thumbnailBlob }, signal);
      }).catch((error: unknown) => {
        if (!signal.aborted) console.debug('[link preview] 절차적 썸네일을 유지합니다.', error);
      }).finally(() => clearTimeout(timeout));
    }
  }

  function runAuth<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    authAbort?.abort();
    const abort = new AbortController();
    authAbort = abort;
    const next = authOperation.then(() => {
      abort.signal.throwIfAborted();
      return operation(abort.signal);
    });
    authOperation = next.then(() => undefined, () => undefined).finally(() => {
      if (authAbort === abort) authAbort = undefined;
    });
    return next;
  }

  async function connect(user: V1User, token: string, signal: AbortSignal) {
    if (!await repo.connectSync(user.id, signal)) {
      signal.throwIfAborted();
      await client.logout(token, signal);
      throw new Error('sync_account_mismatch');
    }
    signal.throwIfAborted();
    const current: Session = { user, token, abort: new AbortController(), rerun: false, assetFailures: new Set() };
    session = current;
    await platform?.writeUser(user);
    const saved = await repo.getSyncState();
    if (!active(current)) return;
    publish({ user, syncing: false, syncedAt: saved.syncedAt, pending: saved.pending, error: null });
    interval = setInterval(() => { void syncOnce(current); }, 60_000);
    scanLinks();
    void syncOnce(current);
  }

  function resumeSession(): Promise<void> {
    if (session || authAbort || !platform?.readUser()) return Promise.resolve();
    return runAuth((signal) => withAuthCookies(signal, async () => {
      const remembered = platform?.readUser();
      if (!remembered) return;
      const { accessToken } = await rotateRefresh(signal);
      if (tokenUser(accessToken) !== remembered.id) {
        forgetUser();
        throw new Error('sync_account_changed');
      }
      await connect(remembered, accessToken, signal);
    }).catch((error: unknown) => {
      if (signal.aborted) return;
      if (error instanceof V1ApiError && error.status === 401) forgetUser();
      publish({ error });
    }));
  }

  function signIn(method: 'login' | 'register', email: string, password: string, caller?: AbortSignal) {
    clearSession();
    return runAuth(async (operationSignal) => {
      const signal = caller ? AbortSignal.any([operationSignal, caller]) : operationSignal;
      await withAuthCookies(signal, async () => {
        signal.throwIfAborted();
        const { user, accessToken } = await client[method](email, password, signal);
        await connect(user, accessToken, signal);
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
      return () => { listeners.delete(listener); };
    },
    start(events: PlatformEvents) {
      platform = events;
      const unsubscribeChanges = repo.subscribeChanges(onChange);
      const unsubscribeSnapshot = repo.subscribe(scanLinks);
      const unsubscribeSignOut = events.subscribeSignOut?.(() => {
        if (!events.readUser()) clearSession();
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
    login: (email: string, password: string, signal?: AbortSignal) => signIn('login', email, password, signal),
    register: (email: string, password: string, signal?: AbortSignal) => signIn('register', email, password, signal),
    logout() {
      const current = session;
      clearSession();
      return runAuth((signal) => withAuthCookies(signal, async () => {
        const remembered = platform?.readUser();
        await platform?.writeUser(null);
        publish(SIGNED_OUT);
        if (!current && !remembered) return;
        if (current) {
          try {
            await client.logout(current.token, signal);
            return;
          } catch (error) {
            if (!(error instanceof V1ApiError) || error.status !== 401) throw error;
          }
        }
        // 접근 토큰이 만료됐거나, 오프라인으로 켜져 아직 복원하지 못한 로그인도 서버에서 끊는다.
        const { accessToken } = await rotateRefresh(signal);
        await client.logout(accessToken, signal);
      }));
    },
    syncNow,
  };
}

export const syncEngine = createSyncEngine(notes, createV1Client(undefined, undefined, transport));

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(syncEngine.subscribe, syncEngine.getStatus, syncEngine.getStatus);
}
