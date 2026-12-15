import { API_URL } from '@/api/client';

import type { Attachment, Book, CollageState, Item, LinkPreview, NoteRows, RowDeletes, SyncAsset } from './notes';

export const SYNC_PAGE_SIZE = 500;
export interface V1User { id: string; email: string }
interface AuthResponse { user: V1User; accessToken: string }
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

export function createV1Client(base = API_URL, request: typeof fetch = (...args) => fetch(...args)) {
  const origin = new URL(base).origin;
  const json = async <T>(path: string, options: { body?: object; token?: string; method?: string; signal: AbortSignal }): Promise<T> => {
    const headers = new Headers();
    if (options.token) headers.set('Authorization', 'Bearer ' + options.token);
    if (options.body !== undefined) headers.set('Content-Type', 'application/json');
    const response = await checkResponse(await request(origin + path, {
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(30_000)]),
      headers, method: options.method ?? (options.body ? 'POST' : 'GET'), redirect: 'error',
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: path.startsWith('/v1/auth/') ? 'include' : 'omit',
    }));
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  };

  const auth = (path: 'register' | 'login', email: string, password: string, signal: AbortSignal) =>
    json<AuthResponse>('/v1/auth/' + path, { body: { email, password }, signal });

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
    refresh: (signal: AbortSignal) => json<{ accessToken: string }>('/v1/auth/refresh', { method: 'POST', signal }),
    logout: (token: string, signal: AbortSignal) => json<void>('/v1/auth/logout', { method: 'POST', token, signal }),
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
      const signed = new URL(url, origin);
      if (signed.origin !== origin || !signed.pathname.startsWith('/v1/uploads/direct/')) {
        throw new Error('invalid_upload_url');
      }
      await checkResponse(await request(signed, {
        method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob,
        signal: AbortSignal.any([signal, AbortSignal.timeout(300_000)]), credentials: 'omit', redirect: 'error',
      }));
    },
    fileDownloadUrl,
    async downloadFile(key: string, token: string, signal: AbortSignal) {
      const response = await checkResponse(await request(fileDownloadUrl(key), {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.any([signal, AbortSignal.timeout(300_000)]), credentials: 'omit',
      }));
      return response.blob();
    },
  };
}

export type V1Client = ReturnType<typeof createV1Client>;
