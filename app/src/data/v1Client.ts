import { API_URL } from '@/api/client';

import type { Attachment, Book, CollageState, Item, LinkPreview, NoteRows, RowDeletes, SyncAsset } from './notes';

export const SYNC_PAGE_SIZE = 500;
export interface V1User { id: string; email: string }
interface RefreshResponse { accessToken: string; refreshToken: string }
interface AuthResponse extends RefreshResponse { user: V1User }
/** 쿠키와 fetch 본문을 쓸 수 없는 앱의 길. 웹은 넘기지 않는다. */
export interface NativeTransport {
  readRefreshToken(): string | null;
  /** 저장이 끝난 뒤에 풀린다. */
  saveRefreshToken(token: string | null): Promise<void>;
  upload(url: string, blob: Blob, signal: AbortSignal): Promise<Response>;
  download(url: string, key: string, mimeType: string | undefined, signal: AbortSignal): Promise<Blob>;
  /** 받아서 저장소로 옮긴 임시 파일을 지운다. */
  discard(blob: Blob): Promise<void>;
}
export interface WireRows {
  books: Omit<Book, 'coverLocalUri'>[];
  items: Omit<Item, 'thumbnailLocalUri'>[];
  attachments: Omit<Attachment, 'localUri'>[];
  collageStates: CollageState[];
}
interface PushResponse { applied: Required<RowDeletes>; conflicts: WireRows; cursor: number }
interface PullResponse extends WireRows { nextCursor: number; hasMore: boolean }

export function encodeRows({ books, items, attachments, collageStates }: NoteRows): WireRows {
  return {
    books: books.map(({ coverLocalUri: _, ...row }) => row),
    items: items.map(({ thumbnailLocalUri: _, ...row }) => row),
    attachments: attachments.map(({ localUri: _, ...row }) => row),
    collageStates: collageStates.map(({ openedAt: _, ...row }) => row),
  };
}

// Ktor may omit nullable fields. Restore the local row shape at the boundary.
export function decodeRows({ books, items, attachments, collageStates }: WireRows): NoteRows {
  return {
    books: books.map((row) => ({
      ...row, coverLocalUri: null, period: row.period ?? null, coverPreset: row.coverPreset ?? null,
      coverRemoteKey: row.coverRemoteKey ?? null, themeId: row.themeId ?? null, deletedAt: row.deletedAt ?? null,
    })),
    items: items.map((row) => ({
      ...row, thumbnailLocalUri: null, thumbnailRemoteKey: row.thumbnailRemoteKey ?? null, title: row.title ?? null,
      sourceUrl: row.sourceUrl ?? null, linkMeta: row.linkMeta ?? null, deletedAt: row.deletedAt ?? null,
      lastSeenAt: row.lastSeenAt ?? null, embedding: row.embedding ?? null,
    })),
    attachments: attachments.map((row) => ({
      ...row, localUri: null, remoteKey: row.remoteKey ?? null, deletedAt: row.deletedAt ?? null,
      width: row.width ?? null, height: row.height ?? null, durationMs: row.durationMs ?? null,
    })),
    collageStates: collageStates.map((row) => ({
      ...row, deletedAt: row.deletedAt ?? null,
      placements: row.placements.map((placement) => ({ ...placement, removedAt: placement.removedAt ?? null })),
    })),
  };
}

export class V1ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly retryAfter: number | null) {
    super(message);
    this.name = 'V1ApiError';
  }
}

async function checkResponse(response: Response) {
  if (response.ok) return response;
  const body = await response.json().catch(() => null);
  const error = body?.error;
  const retryAfter = response.headers.get('Retry-After');
  throw new V1ApiError(response.status, error?.code ?? 'http_error', error?.message ?? response.statusText,
    retryAfter === null ? null : Number(retryAfter));
}

export function createV1Client(base = API_URL, request: typeof fetch = (...args) => fetch(...args), native?: NativeTransport) {
  const origin = new URL(base).origin;
  const json = async <T>(path: string, options: { body?: object; token?: string; method?: string; signal: AbortSignal }): Promise<T> => {
    const headers = new Headers();
    if (options.token) headers.set('Authorization', 'Bearer ' + options.token);
    if (options.body !== undefined) headers.set('Content-Type', 'application/json');
    const response = await checkResponse(await request(origin + path, {
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(30_000)]),
      headers, method: options.method ?? (options.body ? 'POST' : 'GET'), redirect: 'error',
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: !native && path.startsWith('/v1/auth/') ? 'include' : 'omit',
    }));
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  };

  // 서버는 쓴 refresh 토큰을 바로 폐기한다. 새 토큰을 저장한 뒤에야 다음 요청으로 넘어간다.
  const keepRefresh = async <T extends RefreshResponse>(result: T): Promise<T> => {
    await native?.saveRefreshToken(result.refreshToken);
    return result;
  };
  const auth = async (path: 'register' | 'login', email: string, password: string, signal: AbortSignal) =>
    keepRefresh(await json<AuthResponse>('/v1/auth/' + path, { body: { email, password }, signal }));
  const signedUrl = (url: string | null, prefix: string, error: string) => {
    const signed = new URL(url ?? '', origin);
    if (signed.origin !== origin || !signed.pathname.startsWith(prefix)) throw new Error(error);
    return signed;
  };

  const fileDownloadUrl = (key: string) => {
    const parts = key.split('/');
    if (parts[0] !== 'users' || parts.length !== 4 || parts.some((part) => !part || part === '.' || part === '..')) {
      throw new Error('invalid_file_key');
    }
    return origin + '/v1/files/' + parts.map(encodeURIComponent).join('/');
  };

  return {
    register: (email: string, password: string, signal: AbortSignal) => auth('register', email, password, signal),
    login: (email: string, password: string, signal: AbortSignal) => auth('login', email, password, signal),
    async refresh(signal: AbortSignal): Promise<{ accessToken: string }> {
      if (!native) return json('/v1/auth/refresh', { method: 'POST', signal });
      const refreshToken = native.readRefreshToken();
      if (!refreshToken) throw new V1ApiError(401, 'unauthorized', 'no_refresh_token', null);
      return keepRefresh(await json<RefreshResponse>('/v1/auth/refresh', { body: { refreshToken }, signal }));
    },
    async logout(token: string, signal: AbortSignal) {
      if (!native) return json<void>('/v1/auth/logout', { method: 'POST', token, signal });
      // 토큰 없이 보내면 서버가 이 계정의 모든 기기를 로그아웃시킨다.
      const refreshToken = native.readRefreshToken();
      if (!refreshToken) return;
      await json<void>('/v1/auth/logout', { body: { refreshToken }, token, signal });
      await native.saveRefreshToken(null);
    },
    linkPreview: (url: string, signal: AbortSignal, token?: string) =>
      json<LinkPreview & { url: string }>('/v1/link-preview?url=' + encodeURIComponent(url), { token, signal }),
    async previewImage(url: string, signal: AbortSignal) {
      // The existing image proxy fetches the image server-side.
      const response = await checkResponse(await request(origin + '/api/image?url=' + encodeURIComponent(url), {
        signal, credentials: 'omit', redirect: 'error',
      }));
      const blob = await response.blob();
      return blob.type.startsWith('image/') && blob.size > 0 && blob.size <= 5 * 1024 * 1024 ? blob : null;
    },
    syncPush: (rows: NoteRows, token: string, signal: AbortSignal) =>
      json<PushResponse>('/v1/sync/push', { body: encodeRows(rows), token, signal }),
    syncPull: (cursor: number, token: string, signal: AbortSignal) =>
      json<PullResponse>('/v1/sync/pull?cursor=' + cursor, { token, signal }),
    presignUpload: (purpose: SyncAsset['purpose'], blob: Blob, token: string, signal: AbortSignal) =>
      json<{ uploadUrl: string; remoteKey: string; expiresAt: number }>('/v1/uploads/presign', {
        body: { purpose, mimeType: blob.type, bytes: blob.size }, token, signal,
      }),
    async uploadBinary(url: string, blob: Blob, signal: AbortSignal) {
      const signed = signedUrl(url, '/v1/uploads/direct/', 'invalid_upload_url');
      const limit = AbortSignal.any([signal, AbortSignal.timeout(300_000)]);
      await checkResponse(await (native ? native.upload(signed.href, blob, limit) : request(signed, {
        method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob,
        signal: limit, credentials: 'omit', redirect: 'error',
      })));
    },
    fileDownloadUrl,
    async downloadFile(key: string, token: string, signal: AbortSignal, mimeType?: string) {
      const limit = AbortSignal.any([signal, AbortSignal.timeout(300_000)]);
      const init: RequestInit = { headers: { Authorization: 'Bearer ' + token }, signal: limit, credentials: 'omit' };
      if (!native) return (await checkResponse(await request(fileDownloadUrl(key), init))).blob();
      // 옮겨 갈 주소를 직접 확인하고, 토큰 없이 서명 주소에서만 받는다.
      const response = await request(fileDownloadUrl(key), { ...init, redirect: 'manual' });
      if (response.status !== 302) await checkResponse(response);
      const signed = signedUrl(response.headers.get('Location'), '/v1/files/direct/', 'invalid_download_url');
      return native.download(signed.href, key, mimeType, limit);
    },
    async discardFile(blob: Blob) {
      await native?.discard(blob).catch(() => undefined);
    },
  };
}

export type V1Client = ReturnType<typeof createV1Client>;
