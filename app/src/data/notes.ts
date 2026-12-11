import { useSyncExternalStore } from 'react';

import type { ItemType } from '@/core/types';

import { type AttachmentKind, checkFile, classifyText } from './capture';
import { localDb } from './localDb';

export type { ItemType } from '@/core/types';
export type ThumbnailSource =
  | 'user' | 'og' | 'oembed' | 'frame' | 'cover' | 'waveform' | 'resize' | 'procedural' | 'generated';

export interface Book {
  id: string;
  name: string;
  period: string | null;
  coverPreset: string | null;
  coverLocalUri: string | null;
  coverRemoteKey: string | null;
  themeId: string | null;
  isDefault: boolean;
  lastView: 'collage' | 'list';
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface Item {
  id: string;
  bookId: string;
  type: ItemType;
  typeLocked: boolean;
  title: string | null;
  content: string;
  sourceUrl: string | null;
  linkMeta: LinkMeta | null;
  thumbnailLocalUri: string | null;
  thumbnailRemoteKey: string | null;
  thumbnailSource: ThumbnailSource;
  tags: string[];
  color: string;
  lastSeenAt: number | null;
  seenCount: number;
  embedding: number[] | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface LinkMeta {
  title?: string;
  description?: string;
  siteName?: string;
  imageUrl?: string;
  fetchedAt?: number;
}

export const FILE_URI_PREFIX = 'idb-file:';

export interface Attachment {
  id: string;
  itemId: string;
  kind: AttachmentKind;
  mimeType: string;
  localUri: string | null;
  remoteKey: string | null;
  bytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  uploadState: 'local' | 'uploading' | 'uploaded' | 'failed';
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

/** blob 보관함 행(엔티티 아님). 원본과 썸네일 모두 여기에 둔다(D2). */
export interface StoredFile { key: string; blob: Blob; mimeType: string; bytes: number; createdAt: number }

export interface MediaInfo {
  width: number | null;
  height: number | null;
  durationMs: number | null;
  thumbnail: { blob: Blob; source: 'resize' | 'frame' | 'cover' } | null;
}

export const LIMITS = { bookName: 40, bookPeriod: 80, itemTitle: 120, tagLength: 20, tagCount: 10 } as const;
export const DEFAULT_BOOK_NAME = '첫 노트';
export const COVER_PRESET_IDS = ['cover-1', 'cover-2', 'cover-3', 'cover-4', 'cover-5', 'cover-6', 'cover-7', 'cover-8'] as const;
export const SOLID_COVER_IDS = ['solid-1', 'solid-2', 'solid-3', 'solid-4', 'solid-5', 'solid-6', 'solid-7', 'solid-8'] as const;
export const COVER_IMAGE_MAX_BYTES = 20 * 1024 * 1024;
export const CONTENT_COLORS: readonly string[] = [
  '#c8a88b', '#aab1a0', '#c5ac95', '#ac99a0', '#a9b8bd', '#cebb87', '#c5a29a', '#b2a9a0',
];

export type NotesErrorCode = 'unavailable' | 'quota' | 'book_unavailable' | 'empty' | 'write_failed' | 'invalid' | 'default_book';
export type CoverPresetId = typeof COVER_PRESET_IDS[number];
/** coverImage: Blob이면 교체, null이면 제거, 생략이면 유지(D-B5). coverPreset은 이미지가 없을 때·읽기 실패 때의 대체 표지다. */
export interface BookInput { name: string; period?: string | null; coverPreset?: string | null; coverImage?: Blob | null }
export interface QuickItemInput { content: string; files: readonly (Blob & { name?: string })[]; bookId?: string }
export const QUICK_FILE_LIMIT = 10;
export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export interface PurgeCounts { items: number; attachments: number; books: number; files: number }
export type BookDeleteMode = 'move' | 'delete';
export interface EditorCreateInput { title: string | null; content: string; bookId?: string; tags?: readonly string[] }
export interface EditorPatch { title?: string | null; content?: string; tags?: string[]; bookId?: string }
export interface EditorUpdateInput { base: EditorPatch; patch: EditorPatch }

export class NotesError extends Error {
  constructor(readonly code: NotesErrorCode, message: string = code, readonly cause?: unknown) {
    super(message, { cause });
    this.name = 'NotesError';
  }
}

export type StoreName = 'books' | 'items' | 'meta' | 'attachments' | 'files';
export interface TxRead {
  books?: 'all' | string[];
  items?: 'all' | string[];
  attachments?: 'all' | string[];
  meta?: string[];
  /** files store의 키 목록만 읽는다(blob 값은 읽지 않는다). 30일 정리 전용. */
  fileKeys?: boolean;
}
export interface TxGot {
  books: Book[];
  items: Item[];
  attachments: Attachment[];
  meta: Record<string, unknown>;
  fileKeys?: string[];
}
export interface RowDeletes { books?: string[]; items?: string[]; attachments?: string[] }
export interface TxWrite {
  books?: Book[];
  items?: Item[];
  attachments?: Attachment[];
  files?: StoredFile[];
  /** files store 키 물리 삭제. 표지 교체·제거와 30일 정리에서만 쓴다(D-B5, WP-2C-1). */
  deleteFiles?: string[];
  /** 행 물리 삭제. 30일 정리에서만 쓴다(WP-2C-1). */
  deleteRows?: RowDeletes;
  meta?: Record<string, unknown>;
}
export interface LocalDb {
  open(): Promise<void>;
  /** books·items·attachments·meta만 읽는다. files(blob)는 readFile로 따로 읽는다(D24). */
  loadAll(): Promise<TxGot>;
  transact<R>(stores: StoreName[], read: TxRead, decide: (got: TxGot) => { write: TxWrite; result: R }): Promise<R>;
  requestPersist(): void;
  readFile(key: string): Promise<StoredFile | null>;
}
export interface NotesSnapshot {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: NotesError | null;
  books: Book[];
  items: Item[];
  attachments: Attachment[];
  defaultBookId: string | null;
}
export interface NotesRepo {
  init(): Promise<void>;
  getSnapshot(): NotesSnapshot;
  subscribe(listener: () => void): () => void;
  addTextItem(content: string, bookId?: string): Promise<Item>;
  createEditorItem(input: EditorCreateInput): Promise<Item>;
  updateEditorItem(id: string, input: EditorUpdateInput): Promise<Item>;
  refreshEditorItem(id: string): Promise<Item | null>;
  createBook(input: BookInput): Promise<Book>;
  updateBook(id: string, input: BookInput): Promise<Book>;
  deleteBook(id: string, mode: BookDeleteMode): Promise<{ moved: number; deleted: number }>;
  /** 메모와 소유 첨부를 소프트 삭제한다. revision은 이번 삭제의 deletedAt이며 restoreItem에 그대로 넘긴다. */
  deleteItem(id: string): Promise<{ item: Item; revision: number }>;
  restoreItem(id: string, revision: number): Promise<Item>;
  purgeExpired(): Promise<PurgeCounts>;
  addFileItem(file: Blob & { name?: string }, bookId?: string): Promise<{ item: Item; attachment: Attachment }>;
  addQuickItem(input: QuickItemInput): Promise<{ item: Item; attachments: Attachment[] }>;
  applyMedia(itemId: string, attachmentId: string, info: MediaInfo): Promise<boolean>;
  readFile(localUri: string): Promise<Blob | null>;
}

export function uuidv7(now: number, random: (bytes: Uint8Array<ArrayBuffer>) => void): string {
  const bytes = new Uint8Array(16);
  random(bytes);
  for (let offset = 5; offset >= 0; offset--) {
    bytes[offset] = now % 256;
    now = Math.floor(now / 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function contentColor(content: string): string {
  const normalized = content.normalize('NFC');
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash = Math.imul(hash ^ normalized.charCodeAt(i), 0x01000193);
  }
  return CONTENT_COLORS[(hash >>> 0) % CONTENT_COLORS.length];
}

const TYPE_NAMES: Partial<Record<ItemType, string>> = { image: '사진', video: '영상', music: '음악' };

export function displayTitle(item: Pick<Item, 'title' | 'content'> & { type?: ItemType }): string {
  return item.title?.trim()
    || item.content.replace(/!\[\[[^\]]*\]\]/g, '').split(/\r\n?|\n/).map((line) => line.trim()).find(Boolean)
    || (item.type && TYPE_NAMES[item.type])
    || '제목 없음';
}

export function formatMemoDate(ts: number, now: number): string {
  const date = new Date(ts);
  const today = new Date(now);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  if (year !== today.getFullYear()) return `${year}년 ${month}월 ${day}일`;
  return month === today.getMonth() + 1 && day === today.getDate() ? '오늘' : `${month}월 ${day}일`;
}

function byId(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : Number(a.id > b.id);
}

function newestItem(a: Item, b: Item): number {
  return b.createdAt - a.createdAt || byId(b, a);
}

function active<T extends { deletedAt: number | null }>(row: T): boolean {
  return row.deletedAt == null;
}

type NewItemValues = Pick<Item, 'type' | 'title' | 'content' | 'sourceUrl' | 'color'> & Partial<Pick<Item, 'tags'>>;

function newItem(id: string, bookId: string, now: number, values: NewItemValues): Item {
  return {
    id,
    bookId,
    typeLocked: false,
    linkMeta: null,
    thumbnailLocalUri: null,
    thumbnailRemoteKey: null,
    thumbnailSource: 'procedural',
    tags: [],
    lastSeenAt: null,
    seenCount: 0,
    embedding: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...values,
  };
}

function newestBook(a: Book, b: Book): number {
  return b.updatedAt - a.updatedAt || byId(b, a);
}

export function normalizeItemTitle(title: string | null | undefined): string | null {
  if (title == null) return null;
  const trimmed = title.trim();
  if (!trimmed) return null;
  if (trimmed.length > LIMITS.itemTitle) throw new NotesError('invalid', 'title_too_long');
  return trimmed;
}

export function normalizeItemContent(content: string): string {
  return content.replace(/\r\n?/g, '\n');
}

export function extractAttachmentTokens(content: string): string[] {
  return Array.from(content.matchAll(/!\[\[([^\]]*)\]\]/g), (match) => match[1]);
}

export function normalizeTag(raw: string): string {
  return raw.trim().replace(/[A-Z]/g, (ch) => ch.toLowerCase());
}

export function normalizeTags(tags: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of tags) {
    const tag = normalizeTag(raw);
    if (!tag) continue;
    if (tag.length > LIMITS.tagLength) throw new NotesError('invalid', 'tag_too_long');
    if (seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length > LIMITS.tagCount) throw new NotesError('invalid', 'too_many_tags');
  }
  return out;
}

export function rankTags(items: readonly Item[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.deletedAt != null) continue;
    for (const tag of new Set(item.tags)) {
      if (!tag) continue;
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts, ([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : Number(a.tag > b.tag)));
}

export function suggestTags(items: readonly Item[], query: string, exclude: readonly string[] = []): string[] {
  const normalized = normalizeTag(query);
  if (!normalized) return [];
  const excluded = new Set(exclude.map(normalizeTag).filter(Boolean));
  return rankTags(items)
    .filter(({ tag }) => tag.startsWith(normalized) && !excluded.has(tag))
    .slice(0, 5)
    .map(({ tag }) => tag);
}

function sameTags(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function sameTokens(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function normalizeBookInput(input: BookInput, fallbackPreset: CoverPresetId) {
  const name = input.name.trim();
  const period = input.period?.trim() || null;
  const wanted = input.coverPreset ?? fallbackPreset;
  const coverPreset = [...COVER_PRESET_IDS, ...SOLID_COVER_IDS].find((id) => id === wanted);
  if (!name) throw new NotesError('invalid', 'name_required');
  if (name.length > LIMITS.bookName) throw new NotesError('invalid', 'name_too_long');
  if (period && period.length > LIMITS.bookPeriod) throw new NotesError('invalid', 'period_too_long');
  if (!coverPreset) throw new NotesError('invalid', 'cover_invalid');
  const image = input.coverImage;
  if (image && (!image.type.startsWith('image/') || image.size === 0 || image.size > COVER_IMAGE_MAX_BYTES)) {
    throw new NotesError('invalid', 'cover_invalid');
  }
  return { name, period, coverPreset };
}

function coverFile(bookId: string, blob: Blob, key: string, now: number): StoredFile {
  return { key: `cover:${bookId}:${key}`, blob, mimeType: blob.type, bytes: blob.size, createdAt: now };
}

/** 이전 표지 blob 키. 이 노트의 표지 형식이 아니면 지우지 않는다(D-B5). */
function ownCoverKey(book: Book): string | null {
  const uri = book.coverLocalUri;
  if (!uri?.startsWith(FILE_URI_PREFIX)) return null;
  const key = uri.slice(FILE_URI_PREFIX.length);
  return key.startsWith(`cover:${book.id}:`) ? key : null;
}

export function pickCoverPreset(books: readonly Book[]): CoverPresetId {
  const counts = new Map<string, number>();
  for (const book of books) {
    if (book.deletedAt != null || !book.coverPreset) continue;
    counts.set(book.coverPreset, (counts.get(book.coverPreset) ?? 0) + 1);
  }
  return COVER_PRESET_IDS.reduce((best, id) => (counts.get(id) ?? 0) < (counts.get(best) ?? 0) ? id : best);
}

function recentItems(items: readonly Item[]): Map<string, number> {
  const recent = new Map<string, number>();
  for (const item of items) {
    if (item.deletedAt != null) continue;
    recent.set(item.bookId, Math.max(recent.get(item.bookId) ?? -Infinity, item.updatedAt));
  }
  return recent;
}

export function bookRecentAt(book: Book, items: readonly Item[]): number {
  return Math.max(book.updatedAt, recentItems(items).get(book.id) ?? -Infinity);
}

export function shelfBooks(books: readonly Book[], items: readonly Item[]): Book[] {
  const recent = recentItems(items);
  const timestamp = (book: Book) => Math.max(book.updatedAt, recent.get(book.id) ?? -Infinity);
  return books.filter((book) => book.deletedAt == null)
    .sort((a, b) => timestamp(b) - timestamp(a) || byId(b, a));
}

const UUID_V7 = /^([0-9a-f]{8})-([0-9a-f]{4})-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** files 키에서 생성 시각(ms)을 읽는다. 표지 키(`cover:<bookId>:<uuid>`)는 마지막 `:` 뒤를 읽는다. 읽을 수 없으면 null. */
export function fileKeyTime(key: string): number | null {
  const match = UUID_V7.exec(key.slice(key.lastIndexOf(':') + 1));
  return match ? parseInt(match[1] + match[2], 16) : null;
}

function fileKeyOf(uri: string | null): string | null {
  return uri?.startsWith(FILE_URI_PREFIX) ? uri.slice(FILE_URI_PREFIX.length) : null;
}

/** 30일 정리 판정. 시계를 주입받는 순수 함수다(불변식 8). 경계는 `>=`이다. */
export function decidePurge(
  got: Pick<TxGot, 'books' | 'items' | 'attachments'> & { fileKeys?: string[] }, now: number,
): { rows: Required<RowDeletes>; files: string[]; counts: PurgeCounts } {
  const expired = (row: { deletedAt: number | null }) => row.deletedAt != null && now - row.deletedAt >= RETENTION_MS;
  const books = got.books.filter((book) => expired(book) && !book.isDefault);
  const items = got.items.filter(expired);
  const goneItems = new Set(items.map((item) => item.id));
  const attachments = got.attachments.filter((at) => expired(at) || goneItems.has(at.itemId));
  const goneBooks = new Set(books.map((book) => book.id));
  const goneAttachments = new Set(attachments.map((at) => at.id));
  const referenced = new Set<string>();
  const keep = (uri: string | null) => {
    const key = fileKeyOf(uri);
    if (key) referenced.add(key);
  };
  for (const book of got.books) if (!goneBooks.has(book.id)) keep(book.coverLocalUri);
  for (const item of got.items) if (!goneItems.has(item.id)) keep(item.thumbnailLocalUri);
  for (const at of got.attachments) if (!goneAttachments.has(at.id)) keep(at.localUri);
  const files = (got.fileKeys ?? []).filter((key) => {
    if (referenced.has(key)) return false;
    const created = fileKeyTime(key);
    return created !== null && now - created >= RETENTION_MS;
  });
  return {
    rows: { books: books.map((b) => b.id), items: items.map((i) => i.id), attachments: attachments.map((a) => a.id) },
    files,
    counts: { items: items.length, attachments: attachments.length, books: books.length, files: files.length },
  };
}

function decideDefault(got: TxGot, candidate: Book): { write: TxWrite; result: string } {
  const defaults = got.books.filter((book) => book.deletedAt == null && book.isDefault);
  const current = defaults.find((book) => book.id === got.meta.defaultBookId);
  if (current) return { write: {}, result: current.id };

  const first = defaults.sort((a, b) => a.createdAt - b.createdAt || byId(a, b))[0];
  const defaultBookId = first?.id ?? candidate.id;
  const write: TxWrite = { meta: { defaultBookId } };
  if (!first) write.books = [candidate];
  return { write, result: defaultBookId };
}

export function createNotesRepo(db: LocalDb, deps: { now(): number; random(bytes: Uint8Array<ArrayBuffer>): void }): NotesRepo {
  const listeners = new Set<() => void>();
  let snapshot: NotesSnapshot = { status: 'idle', error: null, books: [], items: [], attachments: [], defaultBookId: null };
  let inflight: Promise<void> | null = null;
  let persistAsked = false;

  function askPersist() {
    if (persistAsked) return;
    persistAsked = true;
    db.requestPersist();
  }

  function emit() {
    for (const listener of listeners) listener();
  }

  function init(): Promise<void> {
    if (inflight) return inflight;
    snapshot = { ...snapshot, status: 'loading', error: null };
    inflight = Promise.resolve().then(async () => {
      await db.open();
      const now = deps.now();
      const candidate: Book = {
        id: uuidv7(now, deps.random),
        name: DEFAULT_BOOK_NAME,
        period: null,
        coverPreset: COVER_PRESET_IDS[0],
        coverLocalUri: null,
        coverRemoteKey: null,
        themeId: null,
        isDefault: true,
        lastView: 'collage',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      const defaultBookId = await db.transact(['books', 'meta'], { books: 'all', meta: ['defaultBookId'] },
        (got) => decideDefault(got, candidate));
      const all = await db.loadAll();
      snapshot = {
        status: 'ready',
        error: null,
        books: all.books.filter((book) => book.deletedAt == null).sort(newestBook),
        items: all.items.filter(active).sort(newestItem),
        attachments: all.attachments.filter(active),
        defaultBookId,
      };
    }).catch((cause: unknown) => {
      const error = cause instanceof NotesError ? cause : new NotesError('unavailable', undefined, cause);
      snapshot = { ...snapshot, status: 'error', error };
      throw error;
    }).finally(() => {
      if (snapshot.status === 'error') inflight = null;
      emit();
    });
    emit();
    return inflight;
  }

  async function writeTextRecord(title: string | null, content: string, bookId?: string, tags: string[] = []): Promise<Item> {
    await init();
    const target = bookId ?? snapshot.defaultBookId;
    if (target === null) throw new NotesError('book_unavailable');
    const { type, sourceUrl } = classifyText(content);
    const now = deps.now();
    const item = newItem(uuidv7(now, deps.random), target, now, {
      type, title, content, sourceUrl, color: contentColor(sourceUrl ?? content), tags,
    });
    await db.transact(['books', 'items'], { books: [target] }, ({ books }) => {
      if (!books[0] || books[0].deletedAt != null) throw new NotesError('book_unavailable');
      return { write: { items: [item] }, result: item };
    });
    snapshot = { ...snapshot, items: [item, ...snapshot.items].sort(newestItem) };
    emit();
    askPersist();
    return item;
  }

  return {
    init,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async addTextItem(content, bookId) {
      const text = content.trim();
      if (!text) throw new NotesError('empty');
      return writeTextRecord(null, text, bookId);
    },
    async createEditorItem(input) {
      const title = normalizeItemTitle(input.title);
      const content = normalizeItemContent(input.content);
      if (!content.trim()) throw new NotesError('empty');
      if (extractAttachmentTokens(content).length > 0) throw new NotesError('invalid', 'attachment_token_invalid');
      return writeTextRecord(title, content, input.bookId, normalizeTags(input.tags ?? []));
    },
    async refreshEditorItem(id) {
      await init();
      const previous = snapshot.items.find((row) => row.id === id);
      const latest = await db.transact(['items'], { items: [id] }, ({ items }) => {
        const row = items[0];
        return { write: {}, result: row && active(row) ? row : null };
      });
      const cached = snapshot.items.find((row) => row.id === id);
      // A local write or deletion can publish while the refresh is pending.
      if (cached !== previous) return cached ?? null;
      if (cached) {
        snapshot = {
          ...snapshot,
          items: latest
            ? snapshot.items.map((row) => row.id === id ? latest : row)
            : snapshot.items.filter((row) => row.id !== id),
        };
        emit();
      }
      return latest;
    },
    async updateEditorItem(id, { base, patch }) {
      const hasTitle = Object.prototype.hasOwnProperty.call(patch, 'title');
      const hasContent = Object.prototype.hasOwnProperty.call(patch, 'content');
      const hasTags = Object.prototype.hasOwnProperty.call(patch, 'tags');
      const hasBookId = Object.prototype.hasOwnProperty.call(patch, 'bookId');
      const nextTitle = hasTitle ? normalizeItemTitle(patch.title) : undefined;
      const nextContent = hasContent ? normalizeItemContent(patch.content ?? '') : undefined;
      const nextTags = hasTags ? normalizeTags(patch.tags ?? []) : undefined;
      const nextBookId = hasBookId ? patch.bookId : undefined;
      if (hasBookId && !nextBookId) throw new NotesError('book_unavailable');
      await init();
      const baseTokens = hasContent && typeof base.content === 'string'
        ? extractAttachmentTokens(normalizeItemContent(base.content)) : [];
      const nextTokens = hasContent && nextContent !== undefined ? extractAttachmentTokens(nextContent) : [];
      const attachmentIds = hasContent ? Array.from(new Set(baseTokens.filter(Boolean))) : [];
      const stores: StoreName[] = attachmentIds.length > 0 ? ['books', 'items', 'attachments'] : ['books', 'items'];
      const read: TxRead = {
        books: hasBookId && nextBookId ? [nextBookId] : 'all',
        items: [id],
        attachments: attachmentIds.length > 0 ? attachmentIds : undefined,
      };
      const outcome = await db.transact<{ item: Item; changed: boolean }>(stores, read, (got) => {
        const current = got.items[0];
        if (!current || !active(current)) throw new NotesError('invalid', 'item_unavailable');
        if (hasTitle && Object.prototype.hasOwnProperty.call(base, 'title') && current.title !== (base.title ?? null)) {
          throw new NotesError('invalid', 'editor_conflict');
        }
        if (hasContent && Object.prototype.hasOwnProperty.call(base, 'content')
          && current.content !== normalizeItemContent(base.content ?? '')) {
          throw new NotesError('invalid', 'editor_conflict');
        }
        if (hasTags && Object.prototype.hasOwnProperty.call(base, 'tags') && !sameTags(current.tags, base.tags ?? [])) {
          throw new NotesError('invalid', 'editor_conflict');
        }
        if (hasBookId && Object.prototype.hasOwnProperty.call(base, 'bookId') && current.bookId !== base.bookId) {
          throw new NotesError('invalid', 'editor_conflict');
        }
        const finalBookId = hasBookId && nextBookId ? nextBookId : current.bookId;
        const targetBook = got.books.find((book) => book.id === finalBookId);
        if (!targetBook || !active(targetBook)) throw new NotesError('book_unavailable');

        let finalType = current.type;
        let finalSourceUrl = current.sourceUrl;
        let finalLinkMeta = current.linkMeta;
        if (hasContent && nextContent !== undefined) {
          const currentTokens = extractAttachmentTokens(current.content);
          if (!sameTokens(currentTokens, nextTokens)) throw new NotesError('invalid', 'attachment_token_invalid');
          const hasValidAttachment = currentTokens.length > 0 && got.attachments.some(
            (at) => active(at) && at.itemId === current.id && currentTokens.includes(at.id),
          );
          const textOnly = nextContent.replace(/!\[\[[^\]]*\]\]/g, '').trim();
          if (!textOnly && !hasValidAttachment && !current.sourceUrl) throw new NotesError('empty');
          if (!hasValidAttachment) {
            const classified = classifyText(nextContent);
            if (classified.sourceUrl) {
              if (!current.typeLocked) finalType = classified.type;
              if (classified.sourceUrl !== current.sourceUrl) {
                finalSourceUrl = classified.sourceUrl;
                finalLinkMeta = null;
              }
            } else if (!current.sourceUrl && !current.typeLocked) {
              finalType = 'text';
            }
          }
        }
        const finalTitle = hasTitle ? (nextTitle ?? null) : current.title;
        const finalContent = hasContent ? (nextContent ?? '') : current.content;
        const finalTags = hasTags ? (nextTags ?? []) : current.tags;
        const changed = finalTitle !== current.title
          || finalContent !== current.content
          || !sameTags(finalTags, current.tags)
          || finalBookId !== current.bookId
          || finalType !== current.type
          || finalSourceUrl !== current.sourceUrl
          || finalLinkMeta !== current.linkMeta;
        if (!changed) return { write: {}, result: { item: current, changed: false } };
        const updated: Item = {
          ...current,
          bookId: finalBookId,
          type: finalType,
          title: finalTitle,
          content: finalContent,
          sourceUrl: finalSourceUrl,
          linkMeta: finalLinkMeta,
          tags: finalTags,
          updatedAt: deps.now(),
        };
        return { write: { items: [updated] }, result: { item: updated, changed: true } };
      });
      if (!outcome.changed) return outcome.item;
      // 삭제된 행을 늦은 콜백이 되살리지 않도록 현재 snapshot에 행이 있을 때만 갱신한다.
      if (snapshot.items.some((row) => row.id === outcome.item.id)) {
        snapshot = {
          ...snapshot,
          items: snapshot.items.map((row) => row.id === outcome.item.id ? outcome.item : row),
        };
        emit();
      }
      return outcome.item;
    },
    async addFileItem(file, bookId) {
      // 검사는 init·시계·난수·트랜잭션 전에 한다(D9).
      const check = checkFile(file);
      if (!check.ok) throw new NotesError('invalid', check.reason);
      await init();
      const target = bookId ?? snapshot.defaultBookId;
      if (target === null) throw new NotesError('book_unavailable');
      const now = deps.now();
      const key = uuidv7(now, deps.random);
      const attachmentId = uuidv7(now, deps.random);
      const itemId = uuidv7(now, deps.random);
      const mimeType = file.type.toLowerCase();
      const title = file.name?.trim().slice(0, LIMITS.itemTitle) || null;
      const stored: StoredFile = { key, blob: file, mimeType, bytes: file.size, createdAt: now };
      const attachment: Attachment = {
        id: attachmentId, itemId, kind: check.kind, mimeType, localUri: FILE_URI_PREFIX + key, remoteKey: null,
        bytes: file.size, width: null, height: null, durationMs: null, uploadState: 'local',
        createdAt: now, updatedAt: now, deletedAt: null,
      };
      const item = newItem(itemId, target, now, {
        type: check.kind, title, content: `![[${attachmentId}]]`, sourceUrl: null,
        color: contentColor(`${title ?? ''}\n${mimeType}\n${file.size}`),
      });
      // 원본 blob·첨부·메모를 한 트랜잭션에 쓴다(D10).
      await db.transact(['books', 'items', 'attachments', 'files'], { books: [target] }, ({ books }) => {
        if (!books[0] || books[0].deletedAt != null) throw new NotesError('book_unavailable');
        return { write: { items: [item], attachments: [attachment], files: [stored] }, result: null };
      });
      snapshot = {
        ...snapshot,
        items: [item, ...snapshot.items].sort(newestItem),
        attachments: [...snapshot.attachments, attachment],
      };
      emit();
      askPersist();
      return { item, attachment };
    },
    async addQuickItem({ content, files, bookId }) {
      const text = normalizeItemContent(content).trim();
      if (files.length === 0) {
        if (!text) throw new NotesError('empty');
        return { item: await writeTextRecord(null, text, bookId), attachments: [] };
      }
      // 검사는 init·시계·난수·트랜잭션 전에 한다(D9).
      if (files.length > QUICK_FILE_LIMIT) throw new NotesError('invalid', 'too_many_files');
      const checks = files.map((file) => {
        const check = checkFile(file);
        if (!check.ok) throw new NotesError('invalid', check.reason);
        return check;
      });
      await init();
      const target = bookId ?? snapshot.defaultBookId;
      if (target === null) throw new NotesError('book_unavailable');
      const now = deps.now();
      const itemId = uuidv7(now, deps.random);
      const stored: StoredFile[] = [];
      const attachments = files.map((file, index): Attachment => {
        const key = uuidv7(now, deps.random);
        const mimeType = file.type.toLowerCase();
        stored.push({ key, blob: file, mimeType, bytes: file.size, createdAt: now });
        return {
          id: uuidv7(now, deps.random), itemId, kind: checks[index].kind, mimeType, localUri: FILE_URI_PREFIX + key,
          remoteKey: null, bytes: file.size, width: null, height: null, durationMs: null, uploadState: 'local',
          createdAt: now, updatedAt: now, deletedAt: null,
        };
      });
      const tokens = attachments.map((at) => `![[${at.id}]]`).join('\n');
      const title = text ? null : (files[0].name?.trim().slice(0, LIMITS.itemTitle) || null);
      const item = newItem(itemId, target, now, {
        type: checks[0].kind, title, content: text ? `${tokens}\n${text}` : tokens, sourceUrl: null,
        color: contentColor(`${text}\n${attachments.map((at) => `${at.mimeType}:${at.bytes}`).join(',')}`),
      });
      // 메모·첨부·원본 blob을 한 트랜잭션에 쓴다. 하나라도 실패하면 전부 쓰지 않는다.
      await db.transact(['books', 'items', 'attachments', 'files'], { books: [target] }, ({ books }) => {
        if (!books[0] || books[0].deletedAt != null) throw new NotesError('book_unavailable');
        return { write: { items: [item], attachments, files: stored }, result: null };
      });
      snapshot = {
        ...snapshot,
        items: [item, ...snapshot.items].sort(newestItem),
        attachments: [...snapshot.attachments, ...attachments],
      };
      emit();
      askPersist();
      return { item, attachments };
    },
    async applyMedia(itemId, attachmentId, info) {
      await init();
      const now = deps.now();
      const thumbKey = info.thumbnail ? uuidv7(now, deps.random) : null;
      const changed = await db.transact<{ at: Attachment; it: Item | null } | null>(['items', 'attachments', 'files'],
        { items: [itemId], attachments: [attachmentId] }, (got) => {
          const it = got.items[0];
          const at = got.attachments[0];
          // 후처리 중 삭제·불일치면 쓰지 않는다(삭제 행 부활 방지, D14).
          if (!it || !active(it) || !at || !active(at) || at.itemId !== itemId) return { write: {}, result: null };
          const nextAt: Attachment = {
            ...at, width: info.width, height: info.height, durationMs: info.durationMs, updatedAt: now,
          };
          // 사용자 지정 등 자동 썸네일이 아닌 값은 덮어쓰지 않는다(불변식 7).
          if (!info.thumbnail || thumbKey === null || it.thumbnailSource !== 'procedural') {
            return { write: { attachments: [nextAt] }, result: { at: nextAt, it: null } };
          }
          const { blob, source } = info.thumbnail;
          const nextIt: Item = { ...it, thumbnailLocalUri: FILE_URI_PREFIX + thumbKey, thumbnailSource: source, updatedAt: now };
          const file: StoredFile = { key: thumbKey, blob, mimeType: blob.type, bytes: blob.size, createdAt: now };
          return { write: { items: [nextIt], attachments: [nextAt], files: [file] }, result: { at: nextAt, it: nextIt } };
        });
      if (!changed) return false;
      const { at, it } = changed;
      snapshot = {
        ...snapshot,
        items: it ? snapshot.items.map((row) => row.id === it.id ? it : row) : snapshot.items,
        attachments: snapshot.attachments.map((row) => row.id === at.id ? at : row),
      };
      emit();
      return true;
    },
    async readFile(localUri) {
      if (!localUri.startsWith(FILE_URI_PREFIX)) return null;
      await init();
      return (await db.readFile(localUri.slice(FILE_URI_PREFIX.length)))?.blob ?? null;
    },
    async createBook(input) {
      await init();
      const values = normalizeBookInput(input, pickCoverPreset(snapshot.books));
      const now = deps.now();
      const id = uuidv7(now, deps.random);
      const cover = input.coverImage ? coverFile(id, input.coverImage, uuidv7(now, deps.random), now) : null;
      const book: Book = {
        ...values,
        id,
        coverLocalUri: cover ? FILE_URI_PREFIX + cover.key : null,
        coverRemoteKey: null,
        themeId: null,
        isDefault: false,
        lastView: 'collage',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await db.transact(['books', 'files'], {}, () => ({
        write: { books: [book], files: cover ? [cover] : undefined }, result: book,
      }));
      snapshot = { ...snapshot, books: [book, ...snapshot.books].sort(newestBook) };
      emit();
      return book;
    },
    async updateBook(id, input) {
      await init();
      const values = normalizeBookInput(input, COVER_PRESET_IDS[0]);
      const keepCoverPreset = input.coverPreset == null;
      const now = deps.now();
      const cover = input.coverImage ? coverFile(id, input.coverImage, uuidv7(now, deps.random), now) : null;
      const updated = await db.transact(['books', 'files'], { books: [id] }, ({ books }) => {
        const book = books[0];
        if (!book || book.deletedAt != null) throw new NotesError('book_unavailable');
        const row = {
          ...book, ...values, coverPreset: keepCoverPreset ? book.coverPreset : values.coverPreset, updatedAt: now,
        };
        // 새 blob 쓰기·행 갱신·이전 blob 삭제를 한 트랜잭션에 둔다(D-B5).
        const replaced = input.coverImage !== undefined ? ownCoverKey(book) : null;
        if (input.coverImage !== undefined) row.coverLocalUri = cover ? FILE_URI_PREFIX + cover.key : null;
        return {
          write: { books: [row], files: cover ? [cover] : undefined, deleteFiles: replaced ? [replaced] : undefined },
          result: row,
        };
      });
      snapshot = { ...snapshot, books: [updated, ...snapshot.books.filter((book) => book.id !== id)].sort(newestBook) };
      emit();
      return updated;
    },
    async deleteItem(id) {
      await init();
      const now = deps.now();
      const { item, attachments } = await db.transact(['items', 'attachments'], { items: [id], attachments: 'all' },
        (got) => {
          const row = got.items[0];
          if (!row || !active(row)) throw new NotesError('invalid', 'item_unavailable');
          const gone: Item = { ...row, deletedAt: now, updatedAt: now };
          // 소유한 활성 첨부만 같은 시각으로 지운다. blob은 30일 정리가 맡는다(복구 보호).
          const owned = got.attachments.filter((at) => active(at) && at.itemId === id)
            .map((at) => ({ ...at, deletedAt: now, updatedAt: now }));
          return { write: { items: [gone], attachments: owned }, result: { item: gone, attachments: owned } };
        });
      snapshot = {
        ...snapshot,
        items: snapshot.items.filter((row) => row.id !== id),
        attachments: snapshot.attachments.filter((at) => !attachments.some((gone) => gone.id === at.id)),
      };
      emit();
      return { item, revision: now };
    },
    async restoreItem(id, revision) {
      await init();
      const now = deps.now();
      const { item, attachments } = await db.transact(['books', 'items', 'attachments'],
        { books: 'all', items: [id], attachments: 'all' }, (got) => {
          const row = got.items[0];
          // 영구 삭제됐거나, 이미 되살렸거나, 다른 삭제(노트 연쇄 등)의 리비전이면 되살리지 않는다.
          if (!row || active(row) || row.deletedAt !== revision) throw new NotesError('invalid', 'item_unavailable');
          const home = got.books.find((book) => book.id === row.bookId);
          if (!home || !active(home)) throw new NotesError('book_unavailable');
          const back: Item = { ...row, deletedAt: null, updatedAt: now };
          const owned = got.attachments.filter((at) => at.itemId === id && at.deletedAt === revision)
            .map((at) => ({ ...at, deletedAt: null, updatedAt: now }));
          return { write: { items: [back], attachments: owned }, result: { item: back, attachments: owned } };
        });
      snapshot = {
        ...snapshot,
        items: [item, ...snapshot.items.filter((row) => row.id !== id)].sort(newestItem),
        attachments: [...snapshot.attachments.filter((at) => !attachments.some((back) => back.id === at.id)), ...attachments],
      };
      emit();
      return item;
    },
    async purgeExpired() {
      await init();
      const now = deps.now();
      // 읽기·판정·삭제를 한 트랜잭션에 둔다. 하나라도 실패하면 아무것도 지우지 않는다.
      return db.transact(['books', 'items', 'attachments', 'files'],
        { books: 'all', items: 'all', attachments: 'all', fileKeys: true }, (got) => {
          const { rows, files, counts } = decidePurge(got, now);
          return { write: { deleteRows: rows, deleteFiles: files }, result: counts };
        });
    },
    async deleteBook(id, mode) {
      await init();
      const now = deps.now();
      const { items, attachments } = await db.transact(
        mode === 'delete' ? ['books', 'items', 'attachments', 'meta'] : ['books', 'items', 'meta'],
        { books: 'all', items: 'all', attachments: mode === 'delete' ? 'all' : undefined, meta: ['defaultBookId'] },
        ({ books, items, attachments, meta }) => {
          const target = books.find((book) => book.id === id);
          if (!target || target.deletedAt != null) throw new NotesError('book_unavailable');
          if (target.isDefault || target.id === meta.defaultBookId) throw new NotesError('default_book');
          const fallback = books.find((book) => book.id === meta.defaultBookId && book.isDefault && book.deletedAt == null);
          if (!fallback) throw new NotesError('unavailable');
          const changed = items.filter((item) => item.bookId === id && item.deletedAt == null)
            .map((item) => mode === 'move'
              ? { ...item, bookId: fallback.id, updatedAt: now }
              : { ...item, deletedAt: now, updatedAt: now });
          const book = { ...target, deletedAt: now, updatedAt: now };
          // 함께 삭제는 사라지는 메모의 활성 첨부도 같은 트랜잭션에서 지운다(D23). blob은 남긴다.
          const gone = new Set(mode === 'delete' ? changed.map((item) => item.id) : []);
          const cascaded = attachments.filter((at) => active(at) && gone.has(at.itemId))
            .map((at) => ({ ...at, deletedAt: now, updatedAt: now }));
          return {
            write: { books: [book], items: changed, attachments: cascaded },
            result: { items: changed, attachments: cascaded },
          };
        },
      );
      const changedIds = new Set(items.map((item) => item.id));
      const remaining = snapshot.items.filter((item) => !changedIds.has(item.id));
      snapshot = {
        ...snapshot,
        books: snapshot.books.filter((book) => book.id !== id),
        items: (mode === 'move' ? [...remaining, ...items] : remaining).sort(newestItem),
        attachments: snapshot.attachments.filter((at) => !attachments.some((gone) => gone.id === at.id)),
      };
      emit();
      return { moved: mode === 'move' ? items.length : 0, deleted: mode === 'delete' ? items.length : 0 };
    },
  };
}

export const notes = createNotesRepo(localDb, { now: Date.now, random: (bytes) => globalThis.crypto.getRandomValues(bytes) });

export function useNotes(): NotesSnapshot {
  return useSyncExternalStore(notes.subscribe, notes.getSnapshot, notes.getSnapshot);
}
