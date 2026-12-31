import { useSyncExternalStore } from 'react';

import type { ItemType } from '@/core/types';
import { mergeCollageState } from '@/features/collage/collageAlgo';
import { fillRandom } from '@/platform/random';

import { type AttachmentKind, checkFile, classifyText, classifyUrl } from './capture';
import {
  autoMergeCollage,
  journal,
  recordLocal,
  initialize,
  keyOf,
  each,
  checkTicket,
  compare,
  fail,
  finish,
  hold,
  reserve,
  sameWire,
  unprotected,
  uriOf,
  type Operation,
  type Ticket,
  type Review,
  type WriteBlock,
} from './syncWrite';
import { localDb } from './localDb';
import { NotesError } from './notesError';

export { NotesError, type NotesErrorCode } from './notesError';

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
export const NOTES_SYNC_CHANNEL = 'collage-notes-sync';
export const DEFAULT_BOOK_NAME = '첫 노트';
export const COVER_PRESET_IDS = ['cover-1', 'cover-2', 'cover-3', 'cover-4', 'cover-5', 'cover-6', 'cover-7', 'cover-8'] as const;
export const SOLID_COVER_IDS = ['solid-1', 'solid-2', 'solid-3', 'solid-4', 'solid-5', 'solid-6', 'solid-7', 'solid-8'] as const;
export const COVER_IMAGE_MAX_BYTES = 20 * 1024 * 1024;
export const CONTENT_COLORS: readonly string[] = [
  '#c8a88b', '#aab1a0', '#c5ac95', '#ac99a0', '#a9b8bd', '#cebb87', '#c5a29a', '#b2a9a0',
];

export type CoverPresetId = typeof COVER_PRESET_IDS[number];
/** coverImage: Blob이면 교체, null이면 제거, 생략이면 유지(D-B5). coverPreset은 이미지가 없을 때·읽기 실패 때의 대체 표지다. */
export type PaperStyle = 'plain' | 'grid' | 'ruled';
export type BookUndo = () => Promise<void>;
export interface BookInput { original?: Readonly<Book>; themeId?: PaperStyle | null; name: string; period?: string | null; coverPreset?: string | null; coverImage?: Blob | null }
export interface QuickItemInput { content: string; files: readonly (Blob & { name?: string })[]; bookId?: string }
export const QUICK_FILE_LIMIT = 10;
export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export interface PurgeCounts { items: number; attachments: number; books: number; files: number }
export type BookDeleteMode = 'move' | 'delete';
export interface EditorCreateInput { title: string | null; content: string; bookId?: string; tags?: readonly string[] }
export interface EditorPatch { title?: string | null; content?: string; tags?: string[]; bookId?: string }
export interface InsertAttachmentsInput { baseContent: string; at: number; files: readonly (Blob & { name?: string })[] }
export interface EditorUpdateInput {
  base: EditorPatch;
  patch: EditorPatch;
  draftFiles?: ReadonlyMap<string, Blob & { name?: string }>;
}

export type PageSide = 'left' | 'right' | 'desk';
export interface Placement {
  itemId: string;
  pageSide: PageSide;
  x: number;
  y: number;
  rotation: number;
  z: number;
  scale: number;
  placedAt: number;
  touchedAt: number;
  updatedAt: number;
  removedAt: number | null;
}
export interface CollageState {
  bookId: string;
  placements: Placement[];
  lastCycleAt: number;
  updatedAt: number;
  openedAt?: number;
  deletedAt: number | null;
}

export type StoreName = 'books' | 'items' | 'meta' | 'attachments' | 'files' | 'collageStates';
export interface TxRead {
  books?: 'all' | string[];
  items?: 'all' | string[];
  attachments?: 'all' | string[];
  collageStates?: 'all' | string[];
  meta?: string[];
  /** files store의 키 목록만 읽는다(blob 값은 읽지 않는다). 30일 정리와 계정 바꾸기 전용. */
  fileKeys?: boolean;
  files?: boolean;
}
export interface TxGot {
  books: Book[];
  items: Item[];
  attachments: Attachment[];
  collageStates: CollageState[];
  meta: Record<string, unknown>;
  fileKeys?: string[];
  files?: StoredFile[];
}
export interface RowDeletes { books?: string[]; items?: string[]; attachments?: string[]; collageStates?: string[] }
export interface TxWrite {
  books?: Book[];
  items?: Item[];
  attachments?: Attachment[];
  collageStates?: CollageState[];
  files?: StoredFile[];
  /** files store 키 물리 삭제. 표지 교체·제거와 30일 정리, 계정 바꾸기에서만 쓴다(D-B5, WP-2C-1, AK-6e). */
  deleteFiles?: string[];
  /** 행 물리 삭제. 30일 정리와 계정 바꾸기에서만 쓴다(WP-2C-1, AK-6e). */
  deleteRows?: RowDeletes;
  meta?: Record<string, unknown>;
}
export interface LocalDb {
  open(): Promise<void>;
  /** books·items·attachments·collageStates·meta만 읽는다. files(blob)는 readFile로 따로 읽는다(D24). */
  loadAll(): Promise<TxGot>;
  transact<R>(stores: StoreName[], read: TxRead, decide: (got: TxGot) => { write: TxWrite; result: R }): Promise<R>;
  requestPersist(): Promise<boolean | null>;
  exportAll(): Promise<NoteRows & { files: StoredFile[] }>;
  readFile(key: string): Promise<StoredFile | null>;
}
export interface NotesSnapshot {
  zinePaused?: boolean;
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: NotesError | null;
  books: Book[];
  items: Item[];
  attachments: Attachment[];
  collageStates: CollageState[];
  defaultBookId: string | null;
  persistDenied: boolean;
  storageNoticeDismissed: boolean;
}
export interface NoteRows { books: Book[]; items: Item[]; attachments: Attachment[]; collageStates: CollageState[] }
export interface LinkPreview {
  type: ItemType;
  title: string | null;
  description: string | null;
  siteName: string | null;
  imageUrl: string | null;
  thumbnailBlob?: Blob | null;
  thumbnailSource?: 'og' | 'oembed';
}
export type SyncAsset = {
  purpose: 'attachment' | 'thumbnail' | 'cover';
  id: string;
  localUri: string | null;
  remoteKey: string | null;
};
type SyncGuard = Pick<AbortSignal, 'aborted'>;
const ROW_NAMES = ['books', 'items', 'attachments', 'collageStates'] as const;
const ALL_ROWS = { books: 'all', items: 'all', attachments: 'all', collageStates: 'all' } as const;
const SYNC_STORES: StoreName[] = [...ROW_NAMES, 'meta'];
const SYNC_META = ['syncWriteV2', 'syncDirty', 'syncUserId', 'syncCursor', 'defaultBookId'];
function readDirty(meta: TxGot['meta']): Required<RowDeletes> {
  const stored = meta.syncDirty as RowDeletes | undefined;
  return {
    books: stored?.books ?? [], items: stored?.items ?? [], attachments: stored?.attachments ?? [],
    collageStates: stored?.collageStates ?? [],
  };
}

/** 비우면 되돌릴 수 없는 것의 수. 보내지 못한 변경과, 행은 보냈지만 파일을 올리지 못한 것을 센다. */
function countUnsynced(got: Pick<TxGot, (typeof ROW_NAMES)[number] | 'meta'>): number {
  const dirty = readDirty(got.meta);
  const waiting = {
    books: got.books.filter((row) => active(row) && row.coverLocalUri && !row.coverRemoteKey),
    items: got.items.filter((row) => active(row) && row.thumbnailLocalUri && !row.thumbnailRemoteKey),
    attachments: got.attachments.filter((row) => active(row) && row.localUri && !row.remoteKey),
    collageStates: [],
  };
  return ROW_NAMES.reduce((count, name) => count + new Set([...dirty[name], ...waiting[name].map(rowId)]).size, 0);
}

const rowId = (row: NoteRows[keyof NoteRows][number]) => 'id' in row ? row.id : row.bookId;

function samePlacement(a: Placement, b: Placement) {
  return a.itemId === b.itemId && a.updatedAt === b.updatedAt && a.removedAt === b.removedAt
    && a.touchedAt === b.touchedAt && a.placedAt === b.placedAt && a.pageSide === b.pageSide
    && a.x === b.x && a.y === b.y && a.rotation === b.rotation && a.z === b.z && a.scale === b.scale;
}

function sameCollage(a: CollageState, b: CollageState) {
  const remote = new Map(b.placements.map((p) => [p.itemId, p]));
  return a.updatedAt === b.updatedAt && a.lastCycleAt === b.lastCycleAt && a.deletedAt === b.deletedAt
    && a.placements.length === b.placements.length && a.placements.every((p) => {
      const other = remote.get(p.itemId);
      return other !== undefined && samePlacement(p, other);
    });
}

// An item created after the last opening would otherwise be mistaken for a new capture.
function tuckMoves(states: CollageState[], bookId: string, moved: Item[], now: number): CollageState[] {
  const state = states.find(row => row.bookId === bookId && active(row));
  if (!state) return [];
  const openedAt = state.openedAt ?? state.updatedAt;
  const recorded = new Set(state.placements.map(p => p.itemId));
  const markers = moved.filter(item => item.createdAt > openedAt && !recorded.has(item.id))
    .map((item): Placement => ({
      itemId: item.id, pageSide: 'desk', x: 0, y: 0, rotation: 0, scale: 1, z: 0,
      placedAt: now, touchedAt: now, updatedAt: now, removedAt: now,
    }));
  return markers.length ? [{ ...state, openedAt, updatedAt: Math.max(state.updatedAt + 1, now),
    placements: [...state.placements, ...markers] }] : [];
}

function removePlacements(states: CollageState[], bookId: string, items: readonly Pick<Item, 'id'>[], now: number): CollageState[] {
  const state = states.find((row) => row.bookId === bookId && active(row));
  if (!state || !items.length) return [];
  const ids = new Set(items.map(item => item.id));
  const removed = state.placements.filter(p => p.removedAt === null && ids.has(p.itemId));
  if (!removed.length) return [];
  const updatedAt = removed.reduce((at, p) => Math.max(at, p.updatedAt + 1), Math.max(now, state.updatedAt + 1));
  const removedIds = new Set(removed.map(p => p.itemId));
  return [{ ...state, updatedAt, placements: state.placements.map((p) =>
    removedIds.has(p.itemId) ? { ...p, removedAt: now, updatedAt } : p) }];
}

function isCurrent(meta: TxGot['meta'], userId: string, signal: SyncGuard) {
  return !signal.aborted && meta.syncUserId === userId;
}

function samePendingOrRemote(
  beforeRemote: string | null, rowRemote: string | null,
  beforeUpdatedAt: number, rowUpdatedAt: number,
): boolean {
  return rowRemote !== null ? beforeRemote === rowRemote : beforeRemote === null && beforeUpdatedAt === rowUpdatedAt;
}

function mergeRows<T extends { id: string; updatedAt: number }>(
  current: T[], incoming: T[], sent: T[], dirty: Set<string>,
  preserveFile: (row: T, before?: T) => T,
) {
  const existing = new Map(current.map((row) => [row.id, row]));
  const submitted = new Map(sent.map((row) => [row.id, row.updatedAt]));
  return incoming.flatMap((row) => {
    const before = existing.get(row.id);
    if (before && (before.updatedAt > row.updatedAt ||
      (dirty.has(row.id) && before.updatedAt !== submitted.get(row.id) && before.updatedAt === row.updatedAt))) {
      return [];
    }
    dirty.delete(row.id);
    return [preserveFile(row, before)];
  });
}

export interface NotesRepo {
  init(): Promise<void>;
  reload(): Promise<void>;
  getSnapshot(): NotesSnapshot;
  subscribe(listener: () => void): () => void;
  addTextItem(content: string, bookId?: string): Promise<Item>;
  createEditorItem(input: EditorCreateInput): Promise<Item>;
  updateEditorItem(id: string, input: EditorUpdateInput): Promise<Item>;
  refreshEditorItem(id: string): Promise<Item | null>;
  createBook(input: BookInput): Promise<Book>;
  updateBook(id: string, input: BookInput): Promise<Book>;
  deleteBook(id: string, mode: BookDeleteMode, offerUndo?: (undo: BookUndo) => void): Promise<{ moved: number; deleted: number }>;
  pullDeskItemsToBook(targetBookId: string): Promise<PullDeskResult>;
  restoreItemsToDesk(movedItemIds: readonly string[], fromBookId: string, movedUpdatedAt?: ReadonlyMap<string, number>): Promise<void>;
  /** 메모와 소유 첨부를 소프트 삭제한다. revision은 이번 삭제의 deletedAt이며 restoreItem에 그대로 넘긴다. */
  deleteItem(id: string): Promise<{ item: Item; revision: number }>;
  restoreItem(id: string, revision: number): Promise<Item>;
  purgeExpired(): Promise<PurgeCounts>;
  addFileItem(file: Blob & { name?: string }, bookId?: string): Promise<{ item: Item; attachment: Attachment }>;
  addQuickItem(input: QuickItemInput): Promise<{ item: Item; attachments: Attachment[] }>;
  /** 저장된 메모 본문의 `at`(문자 오프셋) 위치에 파일 블록을 넣는다. baseContent는 에디터가 마지막으로 저장한 본문이다(WP-2C-2). */
  insertAttachments(id: string, input: InsertAttachmentsInput): Promise<{ item: Item; attachments: Attachment[] }>;
  applyMedia(itemId: string, attachmentId: string, info: MediaInfo): Promise<boolean>;
  saveCollageState(bookId: string, input: { placements: Placement[]; lastCycleAt: number; openedAt?: number }): Promise<CollageState>;
  recordItemSeen(itemIds: readonly string[], options?: { touchBookId?: string }): Promise<void>;
  setUserThumbnail(itemId: string, blob: Blob): Promise<Item>;
  subscribeChanges(listener: () => void): () => void;
  applyLinkPreview(itemId: string, sourceUrl: string, preview: LinkPreview, signal?: SyncGuard): Promise<boolean>;
  writeSync(userId: string, signal: SyncGuard, epoch: number, op: Operation): Promise<{ ticket?: Ticket; reviews?: Review[] }>;
  getSyncState(): Promise<{
    epoch: number;
    writeBlock: WriteBlock;
    retryAt?: number;
    uncertain?: boolean;
    reason?: number;
    userId: string | null;
    cursor: number;
    pending: number;
    syncedAt: number | null;
  }>;
  connectSync(userId: string, signal: SyncGuard): Promise<boolean>;
  countUnsynced(): Promise<number>;
  /**
   * 이 기기의 노트와 파일을 모두 지우고 userId의 노트(remote)로 바꾼다. 되돌릴 수 없으므로 사용자가 확인한 뒤에만 부른다.
   * 확인한 것보다 보내지 못한 변경이 늘었으면 지우지 않고 false를 준다.
   */
  switchAccount(
    userId: string,
    confirmedUnsynced: number,
    remote: NoteRows,
    cursor: number,
    expected?: { userId: string | null; epoch: number; signal: SyncGuard },
  ): Promise<boolean>;
  collectDirty(all?: boolean): Promise<NoteRows>;
  markSynced(applied: Required<RowDeletes>, syncedAt: number, sent: NoteRows, userId: string, signal: SyncGuard, ticket: Ticket, conflicts?: NoteRows, noOps?: ReadonlyMap<string, CollageState>): Promise<void>;
  applyRemoteChanges(changes: NoteRows, cursor: number | null, syncedAt: number,
    userId?: string, signal?: SyncGuard, sent?: NoteRows, epoch?:number): Promise<void>;
  markAttachmentUpload(attachmentId: string, state: Attachment['uploadState'], remoteKey?: string | null): Promise<void>;
  applySyncAsset(asset: SyncAsset, update: { remoteKey: string } | { blob: Blob } | { failed: true },
    userId: string, signal: SyncGuard): Promise<void>;
  dismissStorageNotice(): Promise<void>;
  exportAllData(): Promise<NoteRows & { files: StoredFile[] }>;
  readFile(localUri: string): Promise<Blob | null>;
}

export interface PullDeskResult {
  movedItemIds: string[];
  previousUpdatedAt: ReadonlyMap<string, number>;
  movedUpdatedAt: ReadonlyMap<string, number>;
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

export function displayTitle(item: Pick<Item, 'title' | 'content'> & Partial<Pick<Item, 'type' | 'linkMeta'>>): string {
  return item.title?.trim()
    || item.linkMeta?.title?.trim()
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

function nextDefaultBookId(got: TxGot, changes: Book[], removed: string[] = []) {
  const books = new Map([...got.books, ...changes].map(book => [book.id, book]));
  for (const id of removed) books.delete(id);
  const defaults = [...books.values()].filter(book => active(book) && book.isDefault);
  return defaults.find(book => book.id === got.meta.defaultBookId)?.id
    ?? defaults.sort((a, b) => a.createdAt - b.createdAt || byId(a, b))[0]?.id ?? null;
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

/** 본문 블록 토큰: 파일(`![[<id>]]`)과 링크 카드(`![[link:<url>]]`, D-L1). 본문 순서대로 돌려준다. */
export type BlockToken = { kind: 'file'; token: string } | { kind: 'link'; url: string };

const LINK_PREFIX = 'link:';

export function extractBlocks(content: string): BlockToken[] {
  const out: BlockToken[] = [];
  // 링크 분기는 `]` 가 든 주소도 `]]` 까지 읽어 link_invalid 로 잡히게 한다. 줄바꿈이 낀 형태는 파일 분기로 떨어지므로 `link:` 접두를 다시 본다.
  for (const match of content.matchAll(/!\[\[link:(.*?)\]\]|!\[\[([^\]]*)\]\]/g)) {
    if (match[1] !== undefined) out.push({ kind: 'link', url: match[1] });
    else if (match[2].startsWith(LINK_PREFIX)) out.push({ kind: 'link', url: match[2].slice(LINK_PREFIX.length) });
    else out.push({ kind: 'file', token: match[2] });
  }
  return out;
}

export function extractAttachmentTokens(content: string): string[] {
  return extractBlocks(content).flatMap((block) => block.kind === 'file' ? [block.token] : []);
}

export function extractLinkCards(content: string): string[] {
  return extractBlocks(content).flatMap((block) => block.kind === 'link' ? [block.url] : []);
}

/** 링크 카드 주소 검사: `new URL()` 로 읽히는 http(s) 이고 공백·`[`·`]` 가 없어야 한다. */
export function isValidLinkUrl(url: string): boolean {
  if (!url || /[\s[\]]/.test(url)) return false;
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname !== '';
  } catch {
    return false;
  }
}

function assertLinkCards(content: string): void {
  if (extractLinkCards(content).some((url) => !isValidLinkUrl(url))) throw new NotesError('invalid', 'link_invalid');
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

/** 첫 유효 블록 = 본문 순서상 처음 나오는, 이 메모가 소유한 활성 첨부(D-M7). */
function firstBlockAttachment(content: string, rows: readonly Attachment[], itemId: string): Attachment | null {
  for (const token of extractAttachmentTokens(content)) {
    const at = rows.find((row) => row.id === token && row.itemId === itemId && active(row));
    if (at) return at;
  }
  return null;
}

type FirstBlock = { kind: 'file'; attachment: Attachment } | { kind: 'link'; url: string } | null;

/** 첫 유효 블록(파일 또는 링크 카드). 소유 활성 첨부가 아닌 파일 토큰은 건너뛴다(D-L4). */
function firstBlock(content: string, rows: readonly Attachment[], itemId: string): FirstBlock {
  for (const block of extractBlocks(content)) {
    if (block.kind === 'link') return { kind: 'link', url: block.url };
    const at = rows.find((row) => row.id === block.token && row.itemId === itemId && active(row));
    if (at) return { kind: 'file', attachment: at };
  }
  return null;
}

function sameBlock(a: FirstBlock, b: FirstBlock): boolean {
  if (!a || !b) return a === b;
  if (a.kind === 'file' && b.kind === 'file') return a.attachment.id === b.attachment.id;
  return a.kind === 'link' && b.kind === 'link' && a.url === b.url;
}

/** 첫 블록이 바뀌면 자동 썸네일(resize·frame·cover)을 비운다. user·og 등은 건드리지 않는다(불변식 7). */
function resetAutoThumbnail(item: Item): Item {
  if (item.thumbnailSource !== 'resize' && item.thumbnailSource !== 'frame' && item.thumbnailSource !== 'cover') return item;
  return { ...item, thumbnailLocalUri: null, thumbnailRemoteKey: null, thumbnailSource: 'procedural' };
}

export const ZINE_IDS = ['zine-1', 'zine-2', 'zine-3', 'zine-4'] as const;

export function zineEnabled() {
  return process.env.EXPO_PUBLIC_ZINE_WRITE_ENABLED === 'true';
}

function checkZineWrite(id: string | null | undefined, meta: TxGot['meta'], isDefault: boolean) {
  if (ZINE_IDS.some(value => value === id) && (isDefault || !zineEnabled() || journal(meta).block === 'paused')) {
    throw new NotesError('invalid', 'cover_invalid');
  }
}

export function normalizeBookInput(input: BookInput, fallbackPreset: CoverPresetId) {
  const name = input.name.trim();
  const period = input.period?.trim() || null;
  const wanted = input.coverPreset ?? fallbackPreset;
  const coverPreset = [...COVER_PRESET_IDS, ...SOLID_COVER_IDS, ...(zineEnabled() ? ZINE_IDS : [])].find((id) => id === wanted);
  if (!name) throw new NotesError('invalid', 'name_required');
  if (name.length > LIMITS.bookName) throw new NotesError('invalid', 'name_too_long');
  if (period && period.length > LIMITS.bookPeriod) throw new NotesError('invalid', 'period_too_long');
  if (!coverPreset) throw new NotesError('invalid', 'cover_invalid');
  if (input.themeId != null && !['plain', 'grid', 'ruled'].includes(input.themeId)) {
    throw new NotesError('invalid', 'paper_invalid');
  }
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
export interface PurgeOptions {
  protectedIds?: { [K in keyof NoteRows]?: ReadonlySet<string> };
}

export function decidePurge(
  got: Pick<TxGot, 'books' | 'items' | 'attachments'> & Partial<Pick<TxGot, 'collageStates' | 'fileKeys'>>, now: number, options?: PurgeOptions,
): { rows: Required<RowDeletes>; files: string[]; counts: PurgeCounts } {
  const expired = (row: { deletedAt: number | null }) => row.deletedAt != null && now - row.deletedAt >= RETENTION_MS;
  const protectedIds = options?.protectedIds;
  const books = got.books.filter((book) => expired(book) && !book.isDefault && !protectedIds?.books?.has(book.id));
  const items = got.items.filter((item) => expired(item) && !protectedIds?.items?.has(item.id));
  const goneItems = new Set(items.map((item) => item.id));
  const attachments = got.attachments.filter((at) => !protectedIds?.attachments?.has(at.id) && (expired(at) || goneItems.has(at.itemId)));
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
    rows: {
      books: books.map(rowId), items: items.map(rowId), attachments: attachments.map(rowId),
      collageStates: (got.collageStates ?? []).filter((row) =>
        !protectedIds?.collageStates?.has(row.bookId) && (expired(row) || goneBooks.has(row.bookId))).map(rowId),
    },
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
  const changes = new Set<() => void>();
  let snapshot: NotesSnapshot = {
    status: 'idle', error: null, books: [], items: [], attachments: [], collageStates: [], defaultBookId: null,
    persistDenied: false, storageNoticeDismissed: false,
  };
  let inflight: Promise<void> | null = null;
  let persistAsked = false;
  let reloadSeq = 0;
  let localWriteSeq = 0;

  async function askPersist() {
    if (persistAsked) return;
    persistAsked = true;
    if (await db.requestPersist().catch(() => null) === false) {
      snapshot = { ...snapshot, persistDenied: true };
      emit();
    }
  }

  function emit() {
    for (const listener of listeners) listener();
  }

  function showRows(all: TxGot) {
    const books = all.books.filter(active).sort(newestBook);
    const liveBooks = new Set(books.map(rowId));
    snapshot = {
      ...snapshot,
      books,
      zinePaused: journal(all.meta).block === 'paused',
      items: all.items.filter(active).sort(newestItem),
      attachments: all.attachments.filter(active),
      collageStates: all.collageStates.filter((row) => active(row) && liveBooks.has(row.bookId)),
      defaultBookId: (all.meta.defaultBookId as string | undefined) ?? null,
      storageNoticeDismissed: all.meta.storageNoticeDismissed === true,
    };
  }

  async function transactLocal<R>(stores: StoreName[], read: TxRead,
    decide: (got: TxGot) => { write: TxWrite; result: R }): Promise<R> {
    let wroteRows = false;
    const result = await db.transact(stores.includes('meta') ? stores : [...stores, 'meta'],
      { ...read, meta: [...new Set([...(read.meta ?? []), 'syncDirty', 'syncUserId', 'syncLocalAt', 'syncWriteV2'])] }, (got) => {
        const decision = decide(got);
        const { write } = decision;
        wroteRows = ROW_NAMES.some((name) => write[name]?.length);
        if (!wroteRows) return decision;
        const dirty = readDirty(got.meta);
        let localAt = Number(got.meta.syncLocalAt ?? 0);
        for (const name of ROW_NAMES) {
          const ids = new Set(dirty[name]);
          for (const row of write[name] ?? []) {
            if (got.meta.syncUserId) {
              row.updatedAt = Math.max(
                row.updatedAt, localAt + 1, (got[name].find((before) => rowId(before) === rowId(row))?.updatedAt ?? -1) + 1,
              );
              localAt = row.updatedAt;
            }
            ids.add(rowId(row));
          }
          dirty[name] = [...ids];
        }
        write.meta = { ...write.meta, syncDirty: dirty, syncLocalAt: localAt };
        recordLocal(got, write);
        return decision;
      });
    if (wroteRows) {
      localWriteSeq++;
      void askPersist();
      for (const listener of changes) listener();
    }
    return result;
  }

  function newDefaultBook(): Book {
    const now = deps.now();
    return {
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
  }

  function init(): Promise<void> {
    if (inflight) return inflight;
    snapshot = { ...snapshot, status: 'loading', error: null };
    inflight = Promise.resolve().then(async () => {
      await db.open();
      const candidate = newDefaultBook();
      await db.transact(SYNC_STORES, { ...ALL_ROWS, meta: SYNC_META }, (got) => {
        const decision = decideDefault(got, candidate);
        const j=journal(got.meta);
        initialize(j,got,readDirty(got.meta));
        if(decision.write.books?.length) j.entries[keyOf('books',candidate)]={generation:1,base:'absent'};
        decision.write.meta={...decision.write.meta,syncWriteV2:j};
        if (decision.write.books?.length && got.meta.syncUserId) {
          const syncDirty = readDirty(got.meta);
          syncDirty.books = [...new Set([...syncDirty.books, candidate.id])];
          decision.write.meta = { ...decision.write.meta, syncDirty };
        }
        return decision;
      });
      showRows(await db.loadAll());
      snapshot = { ...snapshot, status: 'ready', error: null };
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
    // 새 메모에는 파일 블록이 없으므로 첫 블록이 링크 카드면 그 주소가 유형·sourceUrl 을 정한다(D-L4).
    const firstCard = extractLinkCards(content)[0];
    const { type, sourceUrl } = firstCard
      ? { type: classifyUrl(firstCard), sourceUrl: firstCard }
      : classifyText(content);
    const now = deps.now();
    const item = newItem(uuidv7(now, deps.random), target, now, {
      type, title, content, sourceUrl, color: contentColor(sourceUrl ?? content), tags,
    });
    await transactLocal(['books', 'items'], { books: [target] }, ({ books }) => {
      if (!books[0] || books[0].deletedAt != null) throw new NotesError('book_unavailable');
      return { write: { items: [item] }, result: item };
    });
    snapshot = { ...snapshot, items: [item, ...snapshot.items].sort(newestItem) };
    emit();
    return item;
  }

  async function refreshSnapshot(signal?: SyncGuard) {
    const all = await db.loadAll();
    if (signal?.aborted) return;
    showRows(all);
    emit();
  }

  async function reload() {
    if (!inflight) {
      await init();
      return;
    }
    await init();
    const seq = ++reloadSeq;
    const writeSeq = localWriteSeq;
    const all = await db.loadAll();
    if (seq !== reloadSeq || writeSeq !== localWriteSeq) return;
    showRows(all);
    emit();
  }

  return {
    init,
    reload,
    getSnapshot: () => snapshot,
    subscribeChanges(listener) {
      changes.add(listener);
      return () => { changes.delete(listener); };
    },
    async writeSync(userId, signal, epoch, op) {
      await init();
      const now = deps.now();
      const copyId = op.type === 'compare' && op.choice?.fields?.includes('copy') ? uuidv7(now, deps.random) : undefined;
      const result = await db.transact(
        [...SYNC_STORES, 'files'],
        { ...ALL_ROWS, meta: SYNC_META, fileKeys: op.type === 'compare' },
        (got) => {
          const j = journal(got.meta);
          if (!isCurrent(got.meta, userId, signal) || j.epoch !== epoch) throw new NotesError('invalid', 'sync_stale');
          const dirty = readDirty(got.meta);
          const write: TxWrite = { meta: { syncWriteV2: j, syncDirty: dirty } };
          const result: { ticket?: Ticket; reviews?: Review[] } = {};
          switch (op.type) {
            case 'support':
              if (!op.supported) {
                if (!j.block || j.block === 'review') j.block = 'unsupported';
              } else if (j.block === 'unsupported') {
                j.block = null;
                initialize(j, got, dirty);
              }
              break;
            case 'reserve':
              result.ticket = reserve(j, got, op.batch);
              break;
            case 'fail':
              fail(j, op, got, dirty);
              break;
            case 'compare': {
              const oldFiles = new Set<string>();
              for (const e of Object.values(j.entries)) {
                const key = e.original && fileKeyOf(uriOf(e.original));
                if (key) oldFiles.add(key);
              }
              result.reviews = compare(j, got, dirty, op, now, write, copyId);
              if (write.books?.length || write.deleteRows?.books?.length) {
                write.meta!.defaultBookId = nextDefaultBookId(got, write.books ?? [], write.deleteRows?.books);
              }
              const live = new Set<string | null>();
              each(got, (k, r) => {
                if (!write.deleteRows?.[k]?.includes(rowId(r)) && !write[k]?.some((next) => rowId(next) === rowId(r)))
                  live.add(fileKeyOf(uriOf(r)));
              });
              each(write, (_, r) => live.add(fileKeyOf(uriOf(r))));
              write.deleteFiles = unprotected(
                j,
                [...oldFiles].filter((key) => !live.has(key)),
              );
              break;
            }
          }
          return { write, result };
        },
      );
      if (op.type === 'fail' && op.block === 'paused' && !signal.aborted) {
        snapshot = { ...snapshot, zinePaused: true };
        emit();
      }
      if (op.type === 'compare') await refreshSnapshot(signal);
      return result;
    },
    async getSyncState() {
      await init();
      const { meta } = await db.loadAll();
      const dirty = readDirty(meta);
      const j = journal(meta);
      return {
        epoch: j.epoch,
        writeBlock: j.block ?? (j.flight ? 'review' : null),
        retryAt: j.retryAt,
        uncertain: j.uncertain || !!j.flight,
        reason: j.reason,
        userId: (meta.syncUserId as string | undefined) ?? null,
        cursor: Number(meta.syncCursor ?? 0),
        pending: ROW_NAMES.reduce((count, name) => count + dirty[name].length, 0),
        syncedAt: (meta.syncAt as number | undefined) ?? null,
      };
    },
    async connectSync(userId, signal) {
      await init();
      return db.transact(SYNC_STORES, { ...ALL_ROWS, meta: SYNC_META }, (got) => {
        if (signal.aborted || (got.meta.syncUserId && got.meta.syncUserId !== userId)) {
          return { write: {}, result: false };
        }
        if (got.meta.syncUserId === userId) return { write: {}, result: true };
        const syncDirty = {
          books: got.books.map(({ id }) => id), items: got.items.map(({ id }) => id),
          attachments: got.attachments.map(rowId), collageStates: got.collageStates.map(rowId),
        };
        const j = journal(got.meta);
        j.owner = userId;
        j.epoch++;
        initialize(j, got, syncDirty);
        return { write: { meta: { syncWriteV2: j, syncUserId: userId, syncDirty, syncCursor: 0 } }, result: true };
      });
    },
    async countUnsynced() {
      await init();
      return countUnsynced(await db.loadAll());
    },
    async switchAccount(userId, confirmedUnsynced, remote, cursor, expected) {
      await init();
      // 파일은 동기화가 이어서 받는다.
      const incoming = {
        ...remote,
        attachments: remote.attachments.map((row): Attachment => ({ ...row, uploadState: row.remoteKey ? 'uploaded' : 'local' })),
      };
      const existing = incoming.books.filter((row) => active(row) && row.isDefault).sort((a, b) => a.createdAt - b.createdAt || byId(a, b))[0];
      const candidate = newDefaultBook();
      const switched = await db.transact([...SYNC_STORES, 'files'], { ...ALL_ROWS, meta: SYNC_META, fileKeys: true }, (got) => {
        // 다른 탭이 먼저 바꿨으면 새 계정의 노트를 지우지 않는다.
        if (got.meta.syncUserId === userId) return { write: {}, result: true };
        const prior = journal(got.meta);
        if (
          prior.flight ||
          (prior.block && countUnsynced(got) > 0) ||
          countUnsynced(got) !== confirmedUnsynced ||
          (expected && (expected.signal.aborted || prior.owner !== expected.userId || prior.epoch !== expected.epoch))
        )
          return { write: {}, result: false };
        const next = journal({ syncUserId: userId });
        next.epoch = prior.epoch + 1;
        each(incoming, (k, r) => {
          next.entries[keyOf(k, r)] = { base: r, generation: 0 };
        });
        if (!existing) next.entries[keyOf('books', candidate)] = { base: 'absent', generation: 1 };
        const stale = (name: (typeof ROW_NAMES)[number]) => {
          const kept = new Set(incoming[name].map(rowId));
          return got[name].map(rowId).filter((id) => !kept.has(id));
        };
        return {
          write: {
            ...incoming,
            // 계정에 기본 노트가 있는데 또 올리면 서버가 빈 일반 노트로 남긴다. 없을 때만 만든다.
            books: existing ? incoming.books : [...incoming.books, candidate],
            deleteRows: {
              books: stale('books'), items: stale('items'), attachments: stale('attachments'), collageStates: stale('collageStates'),
            },
            deleteFiles: got.fileKeys ?? [],
            meta: {
              syncWriteV2: next,
              syncUserId: userId,
              syncCursor: cursor,
              syncAt: null,
              syncLocalAt: 0,
              defaultBookId: (existing ?? candidate).id,
              syncDirty: { books: existing ? [] : [candidate.id], items: [], attachments: [], collageStates: [] },
            },
          },
          result: true,
        };
      });
      if (switched) await refreshSnapshot();
      return switched;
    },
    async collectDirty(all = false) {
      await init();
      const got = await db.loadAll();
      const dirty = readDirty(got.meta);
      function select<K extends keyof NoteRows>(name: K): NoteRows[K] {
        if (all) return got[name];
        const ids = new Set(dirty[name]);
        return got[name].filter((row) => ids.has(rowId(row))) as NoteRows[K];
      }
      return { books: select('books'), items: select('items'), attachments: select('attachments'), collageStates: select('collageStates') };
    },
    async markSynced(applied, _syncedAt, sent, userId, signal, ticket, conflicts, noOps) {
      await db.transact([...SYNC_STORES, 'files'], { ...ALL_ROWS, meta: SYNC_META }, (got) => {
        if (!isCurrent(got.meta, userId, signal)) return { write: {}, result: undefined };
        const j = journal(got.meta),
          syncDirty = readDirty(got.meta);
        checkTicket(j, ticket);
        const released: string[] = [];
        const write: TxWrite = { meta: { syncDirty, syncWriteV2: j } };
        each(sent, (kind, row) => {
          const key = keyOf(kind, row),
            id = rowId(row);
          if (!applied[kind].includes(id)) return;
          const e = j.entries[key];
          const current = got[kind].find((r) => rowId(r) === id);
          if (!current || !e) return;

          const saved = kind === 'collageStates' ? noOps?.get(id) : undefined;
          // Only the two clocks may advance independently of the submitted collage.
          if (saved && (!('placements' in row) || saved.updatedAt < row.updatedAt ||
              saved.lastCycleAt < row.lastCycleAt ||
              !sameCollage(saved, { ...row, updatedAt: saved.updatedAt, lastCycleAt: saved.lastCycleAt }))) throw Error('missing_ack');
          const base = saved ?? row;
          e.base = base;
          if (ticket.generations[key] !== e.generation) return;
          // DEF-018 updates only local viewing counters without creating an edit.
          const comparable = 'seenCount' in current && 'seenCount' in row
            ? { ...current, seenCount: row.seenCount, lastSeenAt: row.lastSeenAt }
            : current;
          if (!sameWire(comparable, row)) return;
          const file = e.original && fileKeyOf(uriOf(e.original));
          if (file) released.push(file);
          if (saved && 'placements' in current) {
            (write.collageStates ??= []).push({ ...saved, openedAt: current.openedAt });
          }
          j.entries[key] = { generation: e.generation, base };
          syncDirty[kind] = syncDirty[kind].filter((v) => v !== id);
        });
        if (conflicts)
          each(conflicts, (k, r) => {
            const key = keyOf(k, r);
            const e = (j.entries[key] ??= { generation: 0, base: 'unknown' });
            const local = got[k].find((v) => rowId(v) === rowId(r));
            const collage = local && syncDirty[k].includes(rowId(r)) ? autoMergeCollage(local, r, e.base) : null;
            if (collage && 'placements' in r) {
              (write.collageStates ??= []).push(collage);
              j.entries[key] = { generation: e.generation + 1, base: r };
              if (sameCollage(collage, r)) syncDirty[k] = syncDirty[k].filter((id) => id !== rowId(r));
            } else if (local && syncDirty[k].includes(rowId(r))) {
              hold(e, local);
              e.remote = r;
            } else if ('isDefault' in r && (!local || local.updatedAt <= r.updatedAt)) {
              e.base = r;
              const book = got.books.find((b) => b.id === r.id);
              (write.books ??= []).push({
                ...r,
                coverLocalUri: book && book.coverRemoteKey === r.coverRemoteKey ? book.coverLocalUri : null,
              });
            }
          });
        if (write.books?.length) write.meta!.defaultBookId = nextDefaultBookId(got, write.books);
        finish(j);
        const live = new Set<string | null>();
        each(got, (_, r) => live.add(fileKeyOf(uriOf(r))));
        write.deleteFiles = unprotected(
          j,
          released.filter((k) => !live.has(k)),
        );
        return { write, result: undefined };
      });
      if ((conflicts?.books.length || conflicts?.collageStates.length || noOps?.size) && !signal.aborted) await refreshSnapshot(signal);
    },
    async applyRemoteChanges(incoming, cursor, syncedAt, userId, signal, sent, epoch) {
      await init();
      const changed = await db.transact(SYNC_STORES, { ...ALL_ROWS, meta: SYNC_META }, (got) => {
        if (signal?.aborted || (userId && got.meta.syncUserId !== userId) ||
          (cursor !== null && cursor < Number(got.meta.syncCursor ?? 0))) return { write: {}, result: false };
        const dirty = readDirty(got.meta);
        const j = journal(got.meta);
        if (epoch !== undefined && epoch !== j.epoch) return { write: {}, result: false };
        const clean: NoteRows = { books: [], items: [], attachments: [], collageStates: [] };
        each(incoming, (k, r) => {
          const key = keyOf(k, r);
          const e = (j.entries[key] ??= { generation: 0, base: 'unknown' });
          const before = got[k].find((v) => rowId(v) === rowId(r));
          // A confirmed row may still have an upload pending. A subsequent pull
          // must not orphan its only file before the matching remote key arrives.
          if (before && uriOf(before) && !sameWire(e.base,r) && before.deletedAt===null &&
             (('coverRemoteKey' in before && !before.coverRemoteKey) ||
              ('thumbnailRemoteKey' in before && !before.thumbnailRemoteKey) ||
              ('remoteKey' in before && !before.remoteKey)) && !dirty[k].includes(rowId(r))) {
            dirty[k].push(rowId(r));
          }
          if (before && dirty[k].includes(rowId(r))) {
            if (!sameWire(e.base, r)) {
              if (autoMergeCollage(before, r, e.base)) {
                j.entries[key] = { generation: e.generation + 1, base: r };
                (clean[k] as (typeof r)[]).push(r);
                return;
              }
              hold(e, before);
              e.remote = r;
              j.block ??= 'review';
            }
            return;
          }
          if (!before || before.updatedAt <= r.updatedAt) e.base = r;
          (clean[k] as (typeof r)[]).push(r);
        });
        incoming = clean;
        const booksDirty = new Set(dirty.books);
        const itemsDirty = new Set(dirty.items);
        const attachmentsDirty = new Set(dirty.attachments);
        const books = mergeRows(got.books, incoming.books, sent?.books ?? [], booksDirty, (row, before) => ({
          ...row,
          coverLocalUri: before && samePendingOrRemote(before.coverRemoteKey, row.coverRemoteKey, before.updatedAt, row.updatedAt)
            ? before.coverLocalUri : null,
        }));
        const items = mergeRows(got.items, incoming.items, sent?.items ?? [], itemsDirty, (row, before) => ({
          ...row,
          seenCount: Math.max(before?.seenCount ?? 0, row.seenCount),
          lastSeenAt: before?.lastSeenAt != null && row.lastSeenAt != null
            ? Math.max(before.lastSeenAt, row.lastSeenAt)
            : (before?.lastSeenAt ?? row.lastSeenAt),
          thumbnailLocalUri: before && samePendingOrRemote(before.thumbnailRemoteKey, row.thumbnailRemoteKey, before.updatedAt, row.updatedAt)
            && before.thumbnailSource === row.thumbnailSource && before.sourceUrl === row.sourceUrl ? before.thumbnailLocalUri : null,
        }));
        const attachments = mergeRows<Attachment>(got.attachments, incoming.attachments, sent?.attachments ?? [], attachmentsDirty, (row, before) => ({
          ...row,
          localUri: before && samePendingOrRemote(before.remoteKey, row.remoteKey, before.updatedAt, row.updatedAt)
            ? before.localUri : null,
          uploadState: row.remoteKey ? 'uploaded' : before?.uploadState === 'failed' ? 'failed' : 'local',
        }));
        const collagesDirty = new Set(dirty.collageStates);
        const savedCollages = new Map(got.collageStates.map((row) => [row.bookId, row]));
        const submitted = new Map(sent?.collageStates.map((row) => [row.bookId, row.updatedAt]));
        const collageStates = incoming.collageStates.map((row) => {
          const before = savedCollages.get(row.bookId);
          if (!before) return row;
          // A conflict acknowledges the submitted revision, not an edit made during the request.
          const unsent = collagesDirty.has(row.bookId) && before.updatedAt !== submitted.get(row.bookId);
          const merged = mergeCollageState(before, row, unsent);
          if (sameCollage(merged, row)) collagesDirty.delete(row.bookId);
          return merged;
        });
        const defaultBookId = nextDefaultBookId(got, books);
        const meta = {
          defaultBookId,syncWriteV2:j,
          syncDirty: { books: [...booksDirty], items: [...itemsDirty], attachments: [...attachmentsDirty], collageStates: [...collagesDirty] },
          ...(cursor === null ? {} : { syncCursor: cursor,...(!j.block?{syncAt:syncedAt}:{}) }),
        };
        return { write: { books, items, attachments, collageStates, meta }, result: Boolean(books.length || items.length || attachments.length || collageStates.length) };
      });
      if (changed) await refreshSnapshot(signal);
    },
    async applyLinkPreview(itemId, sourceUrl, preview, signal) {
      await init();
      const now = deps.now();
      const key = preview.thumbnailBlob ? uuidv7(now, deps.random) : null;
      const changed = await transactLocal(['items', 'attachments', 'files'], { items: [itemId], attachments: 'all' }, ({ items, attachments }) => {
        const item = items[0];
        if (signal?.aborted || !item || !active(item) || item.sourceUrl !== sourceUrl) {
          return { write: {}, result: false };
        }
        const first = firstBlock(item.content, attachments, item.id);
        const keepFirstFile = first?.kind === 'file';
        const linkMeta = {
          title: preview.title ?? undefined, description: preview.description ?? undefined,
          siteName: preview.siteName ?? undefined, imageUrl: preview.imageUrl ?? undefined, fetchedAt: now,
        };
        const next = {
          ...item,
          linkMeta,
          type: item.typeLocked || keepFirstFile ? item.type : preview.type,
          updatedAt: now,
        };
        const blob = preview.thumbnailBlob;
        const write: TxWrite = { items: [next] };
        if (blob && key && item.thumbnailSource !== 'user' && !keepFirstFile) {
          next.thumbnailLocalUri = FILE_URI_PREFIX + key;
          next.thumbnailRemoteKey = null;
          next.thumbnailSource = preview.thumbnailSource ?? 'og';
          write.files = [{ key, blob, mimeType: blob.type, bytes: blob.size, createdAt: now }];
        }
        return { write, result: true };
      });
      if (changed) await refreshSnapshot(signal);
      return changed;
    },
    async markAttachmentUpload(id, uploadState, remoteKey) {
      await init();
      const now = deps.now();
      const changed = await transactLocal(['attachments'], { attachments: [id] }, ({ attachments }) => {
        const current = attachments[0];
        if (!current || !active(current)) return { write: {}, result: false };
        const row = { ...current, uploadState, remoteKey: remoteKey === undefined ? current.remoteKey : remoteKey, updatedAt: now };
        return { write: { attachments: [row] }, result: true };
      });
      if (changed) await refreshSnapshot();
    },
    async applySyncAsset(asset, update, userId, signal) {
      await init();
      const now = deps.now();
      const key = 'blob' in update ? `${asset.purpose}:${asset.id}:${uuidv7(now, deps.random)}` : null;
      const store = asset.purpose === 'cover' ? 'books' : asset.purpose === 'thumbnail' ? 'items' : 'attachments';
      const read = { [store]: [asset.id], meta: SYNC_META };
      const decide = (got: TxGot) => {
        const write: TxWrite = {};
        if (!isCurrent(got.meta, userId, signal) || journal(got.meta).block) return { write, result: false };
        const localUri = key ? FILE_URI_PREFIX + key : asset.localUri;
        const remoteKey = 'remoteKey' in update ? update.remoteKey : asset.remoteKey;
        const updatedAt = 'remoteKey' in update ? now : undefined;
        const matches = (row: Book | Item | Attachment, local: string | null, remote: string | null) =>
          active(row) && local === asset.localUri && remote === asset.remoteKey;
        const book = got.books[0], item = got.items[0], at = got.attachments[0];
        if (book && matches(book, book.coverLocalUri, book.coverRemoteKey)) {
          write.books = [{ ...book, coverLocalUri: localUri, coverRemoteKey: remoteKey, updatedAt: updatedAt ?? book.updatedAt }];
        } else if (item && matches(item, item.thumbnailLocalUri, item.thumbnailRemoteKey)) {
          write.items = [{ ...item, thumbnailLocalUri: localUri, thumbnailRemoteKey: remoteKey, updatedAt: updatedAt ?? item.updatedAt }];
        } else if (at && matches(at, at.localUri, at.remoteKey)) {
          write.attachments = [{ ...at, localUri, remoteKey, uploadState: remoteKey ? 'uploaded' : 'failed', updatedAt: updatedAt ?? at.updatedAt }];
        } else {
          return { write, result: false };
        }
        if (key && 'blob' in update) {
          write.files = [{ key, blob: update.blob, mimeType: update.blob.type, bytes: update.blob.size, createdAt: now }];
        }
        return { write, result: true };
      };
      const changed = 'remoteKey' in update
        ? await transactLocal([store, 'meta'], read, decide)
        : await db.transact([store, 'meta', 'files'], read, decide);
      if (changed) await refreshSnapshot(signal);
    },
    async dismissStorageNotice() {
      await init();
      await db.transact(['meta'], {}, () => ({ write: { meta: { storageNoticeDismissed: true } }, result: undefined }));
      snapshot = { ...snapshot, storageNoticeDismissed: true };
      emit();
    },
    async exportAllData() {
      await init();
      const { books, items, attachments, collageStates, files } = await db.exportAll();
      const rows = { books, items, attachments, collageStates };
      const referenced = new Set<string | null>();
      each(rows, (_, r) => referenced.add(fileKeyOf(uriOf(r))));
      return { ...rows, files: files.filter((file) => referenced.has(file.key)) };
    },
    async saveCollageState(bookId, { placements, lastCycleAt, openedAt }) {
      await init();
      if (new Set(placements.map((p) => p.itemId)).size !== placements.length) {
        throw new NotesError('invalid', 'duplicate_placement');
      }
      const now = deps.now();
      const state = await transactLocal(['books', 'items', 'collageStates'], {
        books: [bookId], items: placements.map((p) => p.itemId), collageStates: [bookId],
      }, ({ books, items, collageStates }) => {
        if (!books.some(active)) throw new NotesError('book_unavailable');
        const owned = new Set(items.filter((item) => active(item) && item.bookId === bookId).map((item) => item.id));
        const before = collageStates[0];
        const updatedAt = Math.max(now, (before?.updatedAt ?? -1) + 1);
        const incoming: CollageState = {
          bookId, lastCycleAt, updatedAt, openedAt: openedAt ?? before?.openedAt ?? now, deletedAt: null,
          placements: placements.filter((p) => p.removedAt !== null || owned.has(p.itemId)),
        };
        const next = before ? mergeCollageState(before, incoming, true) : incoming;
        return { write: { collageStates: [next] }, result: next };
      });
      await refreshSnapshot();
      return state;
    },
    async recordItemSeen(itemIds, { touchBookId } = {}) {
      if (!itemIds.length) return;
      await init();
      const now = deps.now();
      const stores: StoreName[] = touchBookId ? ['items', 'collageStates', 'meta'] : ['items'];
      const outcome = await db.transact(stores, {
        items: [...new Set(itemIds)],
        collageStates: touchBookId ? [touchBookId] : undefined,
        meta: touchBookId ? ['syncDirty', 'syncUserId', 'syncLocalAt', 'syncWriteV2'] : undefined,
      }, ({ items, collageStates, meta }) => {
        const seen = items.filter(active).map((item) => ({
          ...item, seenCount: item.seenCount + 1, lastSeenAt: Math.max(now, item.lastSeenAt ?? 0),
        }));
        const touched = new Set(seen.filter((item) => item.bookId === touchBookId).map((item) => item.id));
        const state = collageStates.find(active);
        const write: TxWrite = seen.length ? { items: seen } : {};
        let touchedCollage = false;
        if (state?.placements.some((p) => touched.has(p.itemId) && p.removedAt === null)) {
          let localAt = Number(meta.syncLocalAt ?? 0);
          let nextUpdatedAt = Math.max(now, state.updatedAt + 1);
          if (meta.syncUserId) {
            nextUpdatedAt = Math.max(nextUpdatedAt, localAt + 1);
            localAt = nextUpdatedAt;
          }
          const dirty = readDirty(meta);
          dirty.collageStates = [...new Set([...dirty.collageStates, state.bookId])];
          write.collageStates = [{
            ...state, updatedAt: nextUpdatedAt,
            placements: state.placements.map((p) => touched.has(p.itemId) && p.removedAt === null
              ? { ...p, touchedAt: Math.max(now, p.touchedAt), updatedAt: Math.max(now, p.updatedAt + 1) } : p),
          }];
          write.meta = { syncDirty: dirty, syncLocalAt: localAt };
          const j=journal(meta);
          const entry=j.entries[keyOf('collageStates',state)]??={base:'unknown',generation:0};
          entry.generation++;
          if(entry.base==='unknown'){hold(entry,state);j.block??='review';}
          write.meta.syncWriteV2=j;
          touchedCollage = true;
        }
        return { write, result: { changed: seen.length > 0, touchedCollage } };
      });
      if (outcome.changed) {
        localWriteSeq++;
        void askPersist();
        if (outcome.touchedCollage) {
          for (const listener of changes) listener();
        }
        await refreshSnapshot();
      }
    },
    async setUserThumbnail(itemId, blob) {
      if (!blob.type.startsWith('image/') || !blob.size || blob.size > COVER_IMAGE_MAX_BYTES) {
        throw new NotesError('invalid', 'invalid_thumbnail_image');
      }
      await init();
      const now = deps.now();
      const prefix = `thumb:${itemId}:`;
      const next = await transactLocal(['items', 'files'], { items: [itemId] }, ({ items }) => {
        const item = items.find(active);
        if (!item) throw new NotesError('invalid', 'item_unavailable');
        const previous = fileKeyOf(item.thumbnailLocalUri);
        const key = prefix + uuidv7(Math.max(now, item.updatedAt + 1), deps.random);
        const updated: Item = {
          ...item, thumbnailLocalUri: FILE_URI_PREFIX + key, thumbnailRemoteKey: null,
          thumbnailSource: 'user', updatedAt: Math.max(now, item.updatedAt + 1),
        };
        const file: StoredFile = { key, blob, mimeType: blob.type, bytes: blob.size, createdAt: now };
        const deleteFiles = previous?.startsWith(prefix) && previous !== key ? [previous] : [];
        return { write: { items: [updated], files: [file], deleteFiles }, result: updated };
      });
      await refreshSnapshot();
      return next;
    },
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
      assertLinkCards(content);
      if (extractLinkCards(content).length > QUICK_FILE_LIMIT) throw new NotesError('invalid', 'too_many_attachments');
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
    async updateEditorItem(id, { base, patch, draftFiles }) {
      const hasTitle = Object.prototype.hasOwnProperty.call(patch, 'title');
      const hasContent = Object.prototype.hasOwnProperty.call(patch, 'content');
      const hasTags = Object.prototype.hasOwnProperty.call(patch, 'tags');
      const hasBookId = Object.prototype.hasOwnProperty.call(patch, 'bookId');
      const nextTitle = hasTitle ? normalizeItemTitle(patch.title) : undefined;
      let nextContent = hasContent ? normalizeItemContent(patch.content ?? '') : undefined;
      const nextTags = hasTags ? normalizeTags(patch.tags ?? []) : undefined;
      const nextBookId = hasBookId ? patch.bookId : undefined;
      if (hasBookId && !nextBookId) throw new NotesError('book_unavailable');
      await init();
      const now = deps.now();
      const stored: StoredFile[] = [];
      const created: Attachment[] = [];
      if (nextContent !== undefined && draftFiles?.size) {
        const tokens = new Set(extractAttachmentTokens(nextContent));
        const replacements = new Map<string, string>();
        for (const [token, file] of draftFiles) {
          if (!tokens.has(token)) continue;
          const check = checkFile(file);
          if (!check.ok) throw new NotesError('invalid', check.reason);
          const key = uuidv7(now, deps.random);
          const attachmentId = uuidv7(now, deps.random);
          const mimeType = file.type.toLowerCase();
          stored.push({ key, blob: file, mimeType, bytes: file.size, createdAt: now });
          created.push({
            id: attachmentId, itemId: id, kind: check.kind, mimeType, localUri: FILE_URI_PREFIX + key,
            remoteKey: null, bytes: file.size, width: null, height: null, durationMs: null, uploadState: 'local',
            createdAt: now, updatedAt: now, deletedAt: null,
          });
          replacements.set(token, attachmentId);
        }
        nextContent = nextContent.replace(/!\[\[([^\]]*)\]\]/g, (block, token: string) => {
          const replacement = replacements.get(token);
          return replacement ? `![[${replacement}]]` : block;
        });
      }
      const baseTokens = hasContent && typeof base.content === 'string'
        ? extractAttachmentTokens(normalizeItemContent(base.content)) : [];
      const nextTokens = hasContent && nextContent !== undefined ? extractAttachmentTokens(nextContent) : [];
      // 첨부 토큰을 빼거나 되살릴 수 있으므로 토큰이 있는 저장은 소유 첨부 전체를 읽는다(WP-2C-2).
      const needAttachments = hasContent && (baseTokens.length > 0 || nextTokens.length > 0);
      const stores: StoreName[] = needAttachments ? ['books', 'items', 'attachments'] : ['books', 'items'];
      if (hasBookId) stores.push('collageStates');
      if (created.length) stores.push('files');
      const read: TxRead = {
        collageStates: hasBookId ? 'all' : undefined,
        books: hasBookId && nextBookId ? [nextBookId] : 'all',
        items: [id],
        attachments: needAttachments ? 'all' : undefined,
      };
      const newIds = new Set(created.map((row) => row.id));
      const outcome = await transactLocal<{ item: Item; changed: boolean; removed: string[]; restored: Attachment[] }>(stores, read, (got) => {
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
        let removedRows: Attachment[] = [];
        let restoredRows: Attachment[] = [];
        let resetThumb = false;
        if (hasContent && nextContent !== undefined) {
          const currentTokens = extractAttachmentTokens(current.content);
          // 기준 본문 없이 첨부가 있는 메모를 저장하면 소유 첨부를 읽지 않았으므로 판정할 수 없다.
          if (!needAttachments && currentTokens.length > 0) throw new NotesError('invalid', 'editor_conflict');
          const owned = got.attachments.filter((at) => at.itemId === current.id);
          const nextSet = new Set(nextTokens);
          if (nextSet.size !== nextTokens.length) throw new NotesError('invalid', 'attachment_token_invalid');
          const currentSet = new Set(currentTokens);
          for (const token of nextTokens) {
            if (newIds.has(token)) continue;
            const at = owned.find((row) => row.id === token);
            // 저장하는 초안 파일 외에는 이 메모의 기존 토큰만 허용한다.
            if (!at || (active(at) && !currentSet.has(token))) throw new NotesError('invalid', 'attachment_token_invalid');
            if (!active(at)) restoredRows.push({ ...at, deletedAt: null, updatedAt: now });
          }
          assertLinkCards(nextContent);
          if (extractBlocks(nextContent).length > QUICK_FILE_LIMIT) throw new NotesError('invalid', 'too_many_attachments');
          removedRows = owned
            .filter((at) => active(at) && currentSet.has(at.id) && !nextSet.has(at.id))
            .map((at) => ({ ...at, deletedAt: now, updatedAt: now }));
          const nextRows = [...owned.map((at) => restoredRows.find((row) => row.id === at.id) ?? at), ...created];
          const fileBefore = firstBlockAttachment(current.content, got.attachments, current.id);
          const fileAfter = firstBlockAttachment(nextContent, nextRows, current.id);
          const blockBefore = firstBlock(current.content, got.attachments, current.id);
          const blockAfter = firstBlock(nextContent, nextRows, current.id);
          // D-L5a: 카드에서 온 sourceUrl 인데 그 카드가 사라졌으면 비우고 새 본문으로 다시 판정한다.
          const cardGone = current.sourceUrl !== null
            && extractLinkCards(current.content).includes(current.sourceUrl)
            && !extractLinkCards(nextContent).includes(current.sourceUrl);
          const baseSourceUrl = cardGone ? null : current.sourceUrl;
          const textOnly = nextContent.replace(/!\[\[[^\]]*\]\]/g, '').trim();
          if (!textOnly && !blockAfter && !baseSourceUrl) throw new NotesError('empty');
          if (fileAfter?.id !== fileBefore?.id) resetThumb = true;
          if (cardGone) {
            finalSourceUrl = null;
            finalLinkMeta = null;
          }
          if (blockAfter?.kind === 'link') {
            // D-L4: 첫 블록이 카드면 유형·sourceUrl 이 그 주소를 따른다.
            if (!current.typeLocked) finalType = classifyUrl(blockAfter.url);
            if (blockAfter.url !== current.sourceUrl) {
              finalSourceUrl = blockAfter.url;
              finalLinkMeta = null;
            }
          } else if (blockAfter?.kind === 'file') {
            if ((cardGone || !sameBlock(blockBefore, blockAfter)) && !current.typeLocked) {
              finalType = blockAfter.attachment.kind;
            }
          } else {
            const classified = classifyText(nextContent);
            if (classified.sourceUrl) {
              if (!current.typeLocked) finalType = classified.type;
              if (classified.sourceUrl !== baseSourceUrl) {
                finalSourceUrl = classified.sourceUrl;
                finalLinkMeta = null;
              }
            } else if (!baseSourceUrl && !current.typeLocked) {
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
        if (!changed) return { write: {}, result: { item: current, changed: false, removed: [], restored: [] } };
        const merged: Item = {
          ...current,
          bookId: finalBookId,
          type: finalType,
          title: finalTitle,
          content: finalContent,
          sourceUrl: finalSourceUrl,
          linkMeta: finalLinkMeta,
          tags: finalTags,
          updatedAt: now,
        };
        const updated = resetThumb ? resetAutoThumbnail(merged) : merged;
        const attachmentWrites = [...removedRows, ...restoredRows, ...created];
        const collageStates = finalBookId !== current.bookId ? [
          ...removePlacements(got.collageStates, current.bookId, [current], now),
          ...tuckMoves(got.collageStates, finalBookId, [updated], now),
        ] : [];
        return {
          write: { items: [updated], attachments: attachmentWrites.length > 0 ? attachmentWrites : undefined,
            files: stored.length ? stored : undefined, collageStates },
          result: { item: updated, changed: true, removed: removedRows.map((at) => at.id), restored: [...restoredRows, ...created] },
        };
      });
      if (!outcome.changed) return outcome.item;
      if (hasBookId) {
        await refreshSnapshot();
        return outcome.item;
      }
      // 삭제된 행을 늦은 콜백이 되살리지 않도록 현재 snapshot에 행이 있을 때만 갱신한다.
      if (snapshot.items.some((row) => row.id === outcome.item.id)) {
        const gone = new Set(outcome.removed);
        const back = new Set(outcome.restored.map((at) => at.id));
        snapshot = {
          ...snapshot,
          items: snapshot.items.map((row) => row.id === outcome.item.id ? outcome.item : row),
          attachments: [
            ...snapshot.attachments.filter((at) => !gone.has(at.id) && !back.has(at.id)),
            ...outcome.restored,
          ],
        };
        emit();
      }
      return outcome.item;
    },
    async insertAttachments(id, { baseContent, at, files }) {
      if (files.length === 0) throw new NotesError('empty');
      // 검사는 init·시계·난수·트랜잭션 전에 한다(D9).
      const checks = files.map((file) => {
        const check = checkFile(file);
        if (!check.ok) throw new NotesError('invalid', check.reason);
        return check;
      });
      await init();
      const now = deps.now();
      const base = normalizeItemContent(baseContent);
      const stored: StoredFile[] = [];
      const created = files.map((file, index): Attachment => {
        const key = uuidv7(now, deps.random);
        const mimeType = file.type.toLowerCase();
        stored.push({ key, blob: file, mimeType, bytes: file.size, createdAt: now });
        return {
          id: uuidv7(now, deps.random), itemId: id, kind: checks[index].kind, mimeType, localUri: FILE_URI_PREFIX + key,
          remoteKey: null, bytes: file.size, width: null, height: null, durationMs: null, uploadState: 'local',
          createdAt: now, updatedAt: now, deletedAt: null,
        };
      });
      const block = created.map((row) => `![[${row.id}]]`).join('\n');
      const updated = await transactLocal(['books', 'items', 'attachments', 'files'],
        { books: 'all', items: [id], attachments: 'all' }, (got) => {
          const current = got.items[0];
          if (!current || !active(current)) throw new NotesError('invalid', 'item_unavailable');
          if (current.content !== base) throw new NotesError('invalid', 'editor_conflict');
          const book = got.books.find((row) => row.id === current.bookId);
          if (!book || !active(book)) throw new NotesError('book_unavailable');
          if (extractBlocks(current.content).length + created.length > QUICK_FILE_LIMIT) {
            throw new NotesError('invalid', 'too_many_attachments');
          }
          // 토큰 안을 가리키는 위치는 그 토큰 끝으로 옮긴다.
          let point = Math.min(Math.max(0, Math.trunc(at)), current.content.length);
          for (const match of current.content.matchAll(/!\[\[[^\]]*\]\]/g)) {
            const start = match.index ?? 0;
            if (point > start && point < start + match[0].length) point = start + match[0].length;
          }
          const before = current.content.slice(0, point);
          const after = current.content.slice(point);
          const content = `${before}${before && !before.endsWith('\n') ? '\n' : ''}${block}`
            + `${after && !after.startsWith('\n') ? '\n' : ''}${after}`;
          // 링크 카드도 첫 블록으로 센다(updateEditorItem 과 같은 기준). 카드가 앞에 있으면 유형은 그대로다.
          const firstBefore = firstBlock(current.content, got.attachments, id);
          const firstAfter = firstBlock(content, [...got.attachments, ...created], id);
          let next: Item = { ...current, content, updatedAt: now };
          if (!sameBlock(firstBefore, firstAfter)) {
            if (firstAfter?.kind === 'file' && !current.typeLocked) next = { ...next, type: firstAfter.attachment.kind };
            next = resetAutoThumbnail(next);
          }
          return { write: { items: [next], attachments: created, files: stored }, result: next };
        });
      if (snapshot.items.some((row) => row.id === id)) {
        snapshot = {
          ...snapshot,
          items: snapshot.items.map((row) => row.id === id ? updated : row),
          attachments: [...snapshot.attachments, ...created],
        };
        emit();
      }
      return { item: updated, attachments: created };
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
      await transactLocal(['books', 'items', 'attachments', 'files'], { books: [target] }, ({ books }) => {
        if (!books[0] || books[0].deletedAt != null) throw new NotesError('book_unavailable');
        return { write: { items: [item], attachments: [attachment], files: [stored] }, result: null };
      });
      snapshot = {
        ...snapshot,
        items: [item, ...snapshot.items].sort(newestItem),
        attachments: [...snapshot.attachments, attachment],
      };
      emit();
      return { item, attachment };
    },
    async addQuickItem({ content, files, bookId }) {
      const text = normalizeItemContent(content).trim();
      if (files.length > QUICK_FILE_LIMIT) throw new NotesError('invalid', 'too_many_files');
      assertLinkCards(text);
      if (extractLinkCards(text).length + files.length > QUICK_FILE_LIMIT) {
        throw new NotesError('invalid', 'too_many_attachments');
      }
      if (files.length === 0) {
        if (!text) throw new NotesError('empty');
        return { item: await writeTextRecord(null, text, bookId), attachments: [] };
      }
      // 검사는 init·시계·난수·트랜잭션 전에 한다(D9).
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
      await transactLocal(['books', 'items', 'attachments', 'files'], { books: [target] }, ({ books }) => {
        if (!books[0] || books[0].deletedAt != null) throw new NotesError('book_unavailable');
        return { write: { items: [item], attachments, files: stored }, result: null };
      });
      snapshot = {
        ...snapshot,
        items: [item, ...snapshot.items].sort(newestItem),
        attachments: [...snapshot.attachments, ...attachments],
      };
      emit();
      return { item, attachments };
    },
    async applyMedia(itemId, attachmentId, info) {
      await init();
      const now = deps.now();
      const thumbKey = info.thumbnail ? uuidv7(now, deps.random) : null;
      const changed = await transactLocal<{ at: Attachment; it: Item | null } | null>(['items', 'attachments', 'files'],
        { items: [itemId], attachments: [attachmentId] }, (got) => {
          const it = got.items[0];
          const at = got.attachments[0];
          // 후처리 중 삭제·불일치면 쓰지 않는다(삭제 행 부활 방지, D14).
          if (!it || !active(it) || !at || !active(at) || at.itemId !== itemId) return { write: {}, result: null };
          const nextAt: Attachment = {
            ...at, width: info.width, height: info.height, durationMs: info.durationMs, updatedAt: now,
          };
          // 사용자 지정 등 자동 썸네일이 아닌 값은 덮어쓰지 않는다(불변식 7).
          // 썸네일은 현재 본문의 첫 파일 블록일 때만 쓴다. 먼저 끝난 다른 파일이 대표가 되는 경합을 막는다(WP-2C-2).
          if (!info.thumbnail || thumbKey === null || it.thumbnailSource !== 'procedural'
            || extractAttachmentTokens(it.content)[0] !== attachmentId) {
            return { write: { attachments: [nextAt] }, result: { at: nextAt, it: null } };
          }
          const { blob, source } = info.thumbnail;
          const nextIt: Item = { ...it, thumbnailLocalUri: FILE_URI_PREFIX + thumbKey, thumbnailRemoteKey: null, thumbnailSource: source, updatedAt: now };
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
        themeId: input.themeId ?? null,
        isDefault: false,
        lastView: 'collage',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await transactLocal(['books', 'files'], {}, ({ meta }) => {
        checkZineWrite(book.coverPreset, meta, false);
        return { write: { books: [book], files: cover ? [cover] : undefined }, result: book };
      });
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
      const updated = await transactLocal(['books', 'files'], { books: [id] }, ({ books, meta }) => {
        const book = books[0];
        if (!book || book.deletedAt != null) throw new NotesError('book_unavailable');
        checkZineWrite(input.coverPreset, meta, book.isDefault);
        // 시트가 열린 동안의 동기화와 편집을 같은 읽기 트랜잭션에서 비교한다.
        const before = input.original;
        const nameEdited = !before || input.name !== before.name;
        const periodEdited = !before || (input.period !== undefined && (input.period ?? '') !== (before.period ?? ''));
        const coverEdited = !keepCoverPreset || input.coverImage !== undefined;
        if (before && (before.id !== id ||
          (nameEdited && before.name !== book.name && values.name !== book.name) ||
          (periodEdited && before.period !== book.period && values.period !== book.period) ||
          (input.themeId !== undefined && before.themeId !== book.themeId && input.themeId !== book.themeId) ||
          (coverEdited && (before.coverPreset !== book.coverPreset ||
            before.coverLocalUri !== book.coverLocalUri || before.coverRemoteKey !== book.coverRemoteKey)))) {
          throw new NotesError('invalid', 'book_changed');
        }
        const row = {
          ...book, name: nameEdited ? values.name : book.name, period: periodEdited ? values.period : book.period,
          themeId: input.themeId === undefined ? book.themeId : input.themeId,
          coverPreset: keepCoverPreset ? book.coverPreset : values.coverPreset, updatedAt: now,
        };
        // 새 blob 쓰기·행 갱신·이전 blob 삭제를 한 트랜잭션에 둔다(D-B5).
        const replaced = input.coverImage !== undefined ? ownCoverKey(book) : null;
        if (input.coverImage !== undefined) {
          row.coverLocalUri = cover ? FILE_URI_PREFIX + cover.key : null;
          row.coverRemoteKey = null;
        }
        return {
          write: {
            books: [row],
            meta: { coverChosenId: !keepCoverPreset || input.coverImage !== undefined ? id : undefined },
            files: cover ? [cover] : undefined,
            deleteFiles: replaced ? [replaced] : undefined,
          },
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
      const item = await transactLocal(['items', 'attachments', 'collageStates'], { items: [id], attachments: 'all', collageStates: 'all' },
        (got) => {
          const row = got.items[0];
          if (!row || !active(row)) throw new NotesError('invalid', 'item_unavailable');
          const gone: Item = { ...row, deletedAt: now, updatedAt: now };
          // 소유한 활성 첨부만 같은 시각으로 지운다. blob은 30일 정리가 맡는다(복구 보호).
          const owned = got.attachments.filter((at) => active(at) && at.itemId === id)
            .map((at) => ({ ...at, deletedAt: now, updatedAt: now }));
          const collageStates = removePlacements(got.collageStates, row.bookId, [row], now);
          return { write: { items: [gone], attachments: owned, collageStates }, result: gone };
        });
      await refreshSnapshot();
      return { item, revision: now };
    },
    async restoreItem(id, revision) {
      await init();
      const now = deps.now();
      const { item, attachments } = await transactLocal(['books', 'items', 'attachments'],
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
      return db.transact([...SYNC_STORES, 'files'],
        { ...ALL_ROWS, fileKeys: true, meta: SYNC_META }, (got) => {
          const dirty = readDirty(got.meta);
          const protectedIds = got.meta.syncUserId
            ? { books: new Set(dirty.books), items: new Set(dirty.items), attachments: new Set(dirty.attachments), collageStates: new Set(dirty.collageStates) }
            : undefined;
          const { rows, files, counts } = decidePurge(got, now, { protectedIds });
          for (const name of ROW_NAMES) {
            const removed = new Set(rows[name]);
            dirty[name] = dirty[name].filter((id) => !removed.has(id));
          }
          const j=journal(got.meta);
          const deleteFiles=unprotected(j,files);
          for(const k of ROW_NAMES)for(const id of rows[k])delete j.entries[k+':'+id];
          return { write: { deleteRows: rows, deleteFiles, meta: { syncDirty: dirty,syncWriteV2:j } }, result: {...counts,files:deleteFiles.length} };
        });
    },
    async pullDeskItemsToBook(targetBookId) {
      await init();
      const now = deps.now();
      const { moved, previousUpdatedAt } = await transactLocal(['books', 'items', 'collageStates'], {
        books: 'all', items: 'all', collageStates: 'all', meta: ['defaultBookId'],
      }, ({ books, items, collageStates, meta }) => {
        const desk = books.find(book => active(book) && book.isDefault && book.id === meta.defaultBookId);
        const target = books.find(book => active(book) && !book.isDefault && book.id === targetBookId);
        if (!desk || !target) throw new NotesError('book_unavailable');
        const sources = items.filter(item => active(item) && item.bookId === desk.id);
        const moved = sources.map(item => ({ ...item, bookId: target.id, updatedAt: Math.max(now, item.updatedAt + 1) }));
        return {
          write: { items: moved, collageStates: [
            ...removePlacements(collageStates, desk.id, moved, now),
            ...tuckMoves(collageStates, target.id, moved, now),
          ] },
          result: { moved, previousUpdatedAt: new Map(sources.map(item => [item.id, item.updatedAt])) },
        };
      });
      if (moved.length) await refreshSnapshot();
      return {
        movedItemIds: moved.map(item => item.id),
        previousUpdatedAt,
        movedUpdatedAt: new Map(moved.map(item => [item.id, item.updatedAt])),
      };
    },
    async restoreItemsToDesk(movedItemIds, fromBookId, movedUpdatedAt) {
      if (!movedItemIds.length) return;
      await init();
      const now = deps.now();
      await transactLocal(['books', 'items', 'collageStates'], {
        books: 'all', items: [...new Set(movedItemIds)], collageStates: 'all', meta: ['defaultBookId'],
      }, ({ books, items, collageStates, meta }) => {
        const desk = books.find(book => active(book) && book.isDefault && book.id === meta.defaultBookId);
        const source = books.find(book => active(book) && !book.isDefault && book.id === fromBookId);
        if (!desk || !source) throw new NotesError('book_unavailable');
        const restored = items.filter(item => active(item) && item.bookId === source.id
          && (!movedUpdatedAt || movedUpdatedAt.get(item.id) === item.updatedAt))
          .map(item => ({ ...item, bookId: desk.id, updatedAt: Math.max(now, item.updatedAt + 1) }));
        return {
          write: { items: restored, collageStates: [
            ...removePlacements(collageStates, source.id, restored, now),
            ...tuckMoves(collageStates, desk.id, restored, now),
          ] },
          result: null,
        };
      });
      await refreshSnapshot();
    },
    async deleteBook(id, mode, offerUndo) {
      await init();
      const now = deps.now();
      const deletion = await transactLocal(
        mode === 'delete' ? ['books', 'items', 'attachments', 'collageStates', 'meta'] : ['books', 'items', 'collageStates', 'meta'],
        { books: 'all', items: 'all', attachments: mode === 'delete' ? 'all' : undefined, collageStates: 'all', meta: ['defaultBookId'] },
        ({ books, items, attachments, collageStates, meta }) => {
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
          const deletedCollages = collageStates.filter(row => row.bookId === id && active(row)).map((row) =>
            ({ ...row, deletedAt: now, updatedAt: Math.max(now, row.updatedAt + 1) }));
          return {
            write: { books: [book], items: changed, attachments: cascaded, collageStates: mode === 'move'
              ? [...deletedCollages, ...tuckMoves(collageStates, fallback.id, changed, now)] : deletedCollages },
            result: { changed, book, deletedCollages, deskId: fallback.id },
          };
        },
      );
      await refreshSnapshot();
      const { changed: items, book, deletedCollages, deskId } = deletion;
      if (mode === 'move' && offerUndo) {
        // 삭제 트랜잭션에서 실제로 옮긴 행만 복원한다. 그 뒤의 편집·다른 탭 이동은 덮지 않는다.
        offerUndo(async () => {
          const at = deps.now();
          const moved = new Map(items.map(row => [row.id, row.updatedAt]));
          await transactLocal(['books', 'items', 'collageStates'],
            { books: [id], items: [...moved.keys()], collageStates: 'all' }, got => {
              const current = got.books[0];
              if (!current || current.deletedAt !== book.deletedAt || current.updatedAt !== book.updatedAt) {
                throw new NotesError('book_unavailable');
              }
              const back = got.items.filter(row => active(row) && row.bookId === deskId && moved.get(row.id) === row.updatedAt)
                .map(row => ({ ...row, bookId: id, updatedAt: Math.max(at, row.updatedAt + 1) }));
              const states = got.collageStates.filter(row => deletedCollages.some(old =>
                old.bookId === row.bookId && old.updatedAt === row.updatedAt && old.deletedAt === row.deletedAt))
                .map(row => ({ ...row, deletedAt: null, updatedAt: Math.max(at, row.updatedAt + 1) }));
              return { write: {
                books: [{ ...current, deletedAt: null, updatedAt: Math.max(at, current.updatedAt + 1) }],
                items: back, collageStates: states,
              }, result: null };
            });
          await refreshSnapshot();
        });
      }
      return { moved: mode === 'move' ? items.length : 0, deleted: mode === 'delete' ? items.length : 0 };
    },
  };
}

export const notes = createNotesRepo(localDb, { now: Date.now, random: fillRandom });

export function useNotes(): NotesSnapshot {
  return useSyncExternalStore(notes.subscribe, notes.getSnapshot, notes.getSnapshot);
}
