import { mergeCollageState } from '@/features/collage/collageAlgo';
import type { Book, CollageState, NoteRows, RowDeletes, TxGot, TxWrite } from './notes';

export const kinds = ['books', 'items', 'attachments', 'collageStates'] as const;
type Kind = (typeof kinds)[number];
type Row = NoteRows[Kind][number];
type Base = Row | 'unknown' | 'absent';
export type WriteBlock = 'upgrade' | 'paused' | 'review' | 'unsupported' | null;
interface Entry {
  generation: number;
  base: Base;
  original?: Row;
  remote?: Row | null;
  selected?: string[];
  held?: boolean;
  coverChosen?: boolean;
}
export interface Journal {
  protocol: 2;
  owner: string | null;
  epoch: number;
  block: WriteBlock;
  entries: Record<string, Entry>;
  attempt?: number;
  flight?: number;
  retryAt?: number;
  uncertain?: boolean;
  /** 응답을 받지 못했거나 5xx였다. 서버가 거절했거나 응답이 모순된 것은 아니다. */
  lost?: boolean;
  reason?: number;
}
export interface Review {
  kind: Kind;
  key: string;
  epoch: number;
  generation: number;
  local: Row;
  remote: Row | null;
  original: Row;
  coverChosen?: boolean;
  dependents: string[];
  base: Base;
}
export interface Ticket {
  epoch: number;
  attempt: number;
  generations: Record<string, number>;
  bookBases: { id: string; baseUpdatedAt: number | null }[];
}
export type Operation =
  | { type: 'reserve'; batch: NoteRows }
  | { type: 'fail'; ticket: Ticket; block: WriteBlock; reason?: number; retryAt?: number; uncertain?: boolean; lost?: boolean }
  | { type: 'support'; supported: boolean }
  | { type: 'compare'; rows: NoteRows; choice?: { review: Review; fields: string[] | null } };

export const idOf = (r: Row) => ('id' in r ? r.id : r.bookId);
export const keyOf = (kind: Kind, r: Row) => kind + ':' + idOf(r);
export const uriOf = (r: Row) =>
  'coverLocalUri' in r ? r.coverLocalUri : 'thumbnailLocalUri' in r ? r.thumbnailLocalUri : 'localUri' in r ? r.localUri : null;
const remoteKey = (r: Row) =>
  'coverRemoteKey' in r
    ? r.coverRemoteKey
    : 'thumbnailRemoteKey' in r
      ? r.thumbnailRemoteKey
      : 'remoteKey' in r
        ? r.remoteKey
        : null;
const uploading = (r: Row) => !!uriOf(r) && !remoteKey(r);
const safe = (r: Row) => Number.isSafeInteger(r.updatedAt);
export function journal(meta: TxGot['meta']): Journal {
  const owner = typeof meta.syncUserId === 'string' ? meta.syncUserId : null;
  const stored = meta.syncWriteV2 as Journal | undefined;
  if (stored && (stored.protocol !== 2 || stored.owner !== owner)) throw Error('sync_owner_changed');
  return stored ?? { protocol: 2, owner, epoch: 0, entries: {}, block: null };
}

export function each(rows: Partial<NoteRows>, fn: (kind: Kind, r: Row) => void) {
  for (const k of kinds) for (const r of rows[k] ?? []) fn(k, r);
}
function index(rows: Partial<NoteRows>) {
  const result = new Map<string, Row>();
  each(rows, (k, r) => result.set(keyOf(k, r), r));
  return result;
}
export function hold(entry: Entry, row: Row) {
  entry.original ??= row;
  entry.held = true;
}
export function initialize(j: Journal, rows: Partial<NoteRows>, dirty: RowDeletes) {
  each(rows, (k, row) => {
    const entry = (j.entries[keyOf(k, row)] ??= { base: 'unknown', generation: 0 });
    if (dirty[k]?.includes(idOf(row)) && (entry.base === 'unknown' || !safe(row))) hold(entry, row);
  });
  updateBlock(j);
}
function updateBlock(j: Journal) {
  if (j.block && j.block !== 'review') return;
  j.block = Object.values(j.entries).some((e) => e.held) ? 'review' : null;
}
export function recordLocal(got: TxGot, write: TxWrite) {
  const j = journal(got.meta);
  const before = index(got);
  each(write, (k, row) => {
    const key = keyOf(k, row);
    const e = (j.entries[key] ??= { base: before.has(key) ? 'unknown' : 'absent', generation: 0 });
    e.generation++;
    if (write.meta?.coverChosenId === idOf(row) && k === 'books') e.coverChosen = true;
    if (e.base === 'unknown' || !safe(row) || (typeof e.base !== 'string' && !safe(e.base)) || e.held)
      hold(e, before.get(key) ?? row);
  });
  updateBlock(j);
  write.meta = { ...write.meta, syncWriteV2: j };
  delete write.meta.coverChosenId;
  if (write.deleteFiles) write.deleteFiles = unprotected(j, write.deleteFiles);
}
export function unprotected(j: Journal, files: string[]) {
  const kept = new Set(Object.values(j.entries).map((e) => e.original && uriOf(e.original)));
  return files.filter((key) => !kept.has('idb-file:' + key));
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key, v]) => v != null && !['coverLocalUri', 'thumbnailLocalUri', 'localUri', 'openedAt'].includes(key))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, v]) => [key, canonical(v)]),
    );
  return value ?? null;
}
export const sameWire = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
export const bookFields = ['name', 'period', 'themeId', 'lastView', 'coverPreset'] as const;
function value(row: Book, field: (typeof bookFields)[number]) {
  return field === 'coverPreset' ? [row.coverPreset, row.coverRemoteKey, uploading(row) ? row.coverLocalUri : null] : row[field];
}
function combine(local: Book, remote: Book, fields: string[]) {
  const result = { ...remote };
  for (const field of bookFields)
    if (fields.includes(field)) {
      Object.assign(result, { [field]: local[field] });
      if (field === 'coverPreset')
        Object.assign(result, { coverLocalUri: local.coverLocalUri, coverRemoteKey: local.coverRemoteKey });
    }
  return result;
}
function mergeFields(base: Base, local: Row, remote: Row | null): string[] | null {
  if (typeof base === 'string' || !remote || !('name' in local) || !('name' in remote) || !('name' in base)) return null;
  if ([base, local, remote].some((r) => r.deletedAt !== null || r.isDefault !== base.isDefault || r.createdAt !== base.createdAt))
    return null;
  const fields = [];
  for (const field of bookFields) {
    const b = value(base, field),
      l = value(local, field),
      r = value(remote, field);
    if (sameWire(l, b) || sameWire(l, r)) continue;
    if (!sameWire(r, b)) return null;
    fields.push(field);
  }
  return fields;
}
// 이미 선택해 보관한 표지의 재전송만 허용한다. 구 DB의 불명 기준은 재선택이 필요하다.
export function canReplayCover({ local, base, coverChosen }: Review) {
  if (!('coverPreset' in local)) return false;
  return /^(cover|solid)-[1-8]$/.test(local.coverPreset ?? '') ||
    (!local.isDefault && (base !== 'unknown' || !!coverChosen) && /^zine-[1-4]$/.test(local.coverPreset ?? ''));
}

export function canCopy({ local, remote, base, dependents }: Review) {
  return (
    !!remote &&
    'name' in local &&
    'name' in remote &&
    !local.isDefault &&
    local.deletedAt === null &&
    (remote.deletedAt !== null || base === 'absent' || remote.isDefault) &&
    !dependents.length &&
    (!local.coverPreset || /^(cover|solid)-[1-8]$/.test(local.coverPreset))
  );
}
export function proposal(review: Review, fields: string[] | null): Row | null {
  const { local, remote, base } = review;
  if (!fields) return remote;
  if (fields.includes('copy')) {
    if (!canCopy(review)) throw Error('sync_dependents');
    return local;
  }
  if (!remote) {
    if (!fields.includes('new') || local.deletedAt !== null) throw Error('sync_confirm_new');
    if ('coverPreset' in local && local.coverPreset && !canReplayCover(review))
      throw Error('sync_reselect_cover');
    return local;
  }
  if (local.deletedAt !== remote.deletedAt || local.deletedAt !== null) throw Error('sync_deleted');
  if ('name' in local && 'name' in remote) {
    if (local.isDefault !== remote.isDefault || base === 'absent') throw Error('sync_identity');
    if (
      fields.includes('coverPreset') &&
      ((base === 'unknown' && !review.coverChosen) ||
        (!local.coverRemoteKey && !local.coverLocalUri && !canReplayCover(review)))
    )
      throw Error('sync_reselect_cover');
    return combine(local, remote, fields);
  }
  if ('placements' in local && 'placements' in remote) return mergeCollageState(local, remote, true);
  return local;
}

/**
 * 콜라주는 조각마다 나중 것을 쓴다(FR-SYN-04). 서버도 같은 시각이면 저장된 조각을 남기므로 서버 값에 맞춰야 반복 전송이 없다.
 * 기준 불명(unknown)이거나 한쪽만 삭제됐으면 null이다. 확인이나 되살릴지는 사용자가 정한다.
 */
export function autoMergeCollage(local: Row, remote: Row, base: Base): CollageState | null {
  if (base === 'unknown') return null;
  if (!('placements' in local) || !('placements' in remote)) return null;
  if ((local.deletedAt === null) !== (remote.deletedAt === null)) return null;
  return mergeCollageState(local, remote);
}
const byItem = (row: CollageState) => ({ ...row, placements: [...row.placements].sort((a, b) => a.itemId.localeCompare(b.itemId)) });
export const sameCollageWire = (a: CollageState, b: Row) => 'placements' in b && sameWire(byItem(a), byItem(b));

export function reserve(j: Journal, got: TxGot, batch: NoteRows): Ticket {
  if (j.block || j.flight) throw Error('sync_blocked');
  const current = index(got);
  const ticket: Ticket = { epoch: j.epoch, attempt: (j.attempt ?? 0) + 1, generations: {}, bookBases: [] };
  each(batch, (k, row) => {
    const key = keyOf(k, row),
      entry = j.entries[key];
    if (
      !(got.meta.syncDirty as RowDeletes)?.[k]?.includes(idOf(row)) ||
      !entry ||
      entry.base === 'unknown' ||
      !safe(row) ||
      (typeof entry.base !== 'string' && !safe(entry.base)) ||
      !sameWire(current.get(key), row)
    )
      throw Error('sync_changed');
    entry.original ??= row;
    ticket.generations[key] = entry.generation;
    if (k === 'books')
      ticket.bookBases.push({ id: idOf(row), baseUpdatedAt: entry.base === 'absent' ? null : entry.base.updatedAt });
  });
  j.flight = j.attempt = ticket.attempt;
  return ticket;
}
export function checkTicket(j: Journal, t: Ticket) {
  if (j.epoch !== t.epoch || j.flight !== t.attempt) throw Error('sync_stale');
}
export function finish(j: Journal) {
  delete j.flight;
  delete j.uncertain;
  delete j.lost;
  delete j.reason;
  delete j.retryAt;
  updateBlock(j);
}
export function fail(j: Journal, op: Extract<Operation, { type: 'fail' }>, got: TxGot, dirty: Required<RowDeletes>) {
  checkTicket(j, op.ticket);
  delete j.flight;
  Object.assign(j, { block: op.block, reason: op.reason, retryAt: op.retryAt, uncertain: op.uncertain, lost: op.lost });
  if (op.block)
    each(got, (k, r) => {
      if (dirty[k].includes(idOf(r))) hold(j.entries[keyOf(k, r)], r);
    });
}
export function compare(
  j: Journal,
  got: TxGot,
  dirty: Required<RowDeletes>,
  op: Extract<Operation, { type: 'compare' }>,
  now: number,
  write: TxWrite,
  copyId?: string,
) {
  if (j.block !== 'review' && j.block !== 'paused' && !j.flight) throw Error('sync_stale');
  const server = index(op.rows),
    reviews: Review[] = [];
  const choice = op.choice;
  let found = false;
  const localRows = index(got);
  function active(key: string) {
    const r = server.get(key) ?? localRows.get(key);
    return r && r.deletedAt === null;
  }
  each(got, (kind, local) => {
    if (!dirty[kind].includes(idOf(local))) return;
    const key = keyOf(kind, local),
      e = j.entries[key],
      remote = server.get(key) ?? null;
    if (!e.held && !(j.flight && e.original)) return;
    const id = idOf(local);
    const dependents =
      kind === 'books'
        ? [...got.items, ...got.collageStates].filter((r) => r.bookId === id && r.deletedAt === null).map(idOf)
        : kind === 'items'
          ? got.attachments.filter((r) => r.itemId === id && r.deletedAt === null).map(idOf)
          : [];
    const review: Review = {
      key,
      kind,
      local,
      remote,
      dependents,
      coverChosen: e.coverChosen,
      base: e.base,
      original: e.original ?? local,
      generation: e.generation,
      epoch: j.epoch,
    };
    const selected = choice?.review.key === key ? choice : null;
    if (selected) {
      found = true;
      if (!sameWire(review, selected.review) || e.generation !== selected.review.generation) throw Error('sync_changed');
    }
    e.remote = remote;
    const current = remote && sameWire(local, remote) && !uploading(local) && safe(local);
    const unchanged = e.base === 'absent' ? !remote : sameWire(e.base, remote);
    const autoFields = mergeFields(e.base, local, remote);
    const collage = remote && autoMergeCollage(local, remote, e.base);
    // 응답을 받지 못한 전송(실패 기록 전에 끝난 flight 포함)은 방금 읽은 서버 행과 기준이 맞으면 이어서 보낸다.
    const blocked =
      (!!j.uncertain && !j.lost) || j.block === 'paused' || (j.reason !== undefined && [400, 403, 413].includes(j.reason));
    let result: Row | null = local;
    let accepted = false;
    if (selected) {
      result = proposal(review, selected.fields);
      accepted = !selected.fields;
      if (selected.fields?.includes('copy') && 'name' in local) {
        if (!copyId || server.has('books:' + copyId) || localRows.has('books:' + copyId)) throw Error('sync_identity');
        const copy = { ...local, id: copyId, createdAt: now, updatedAt: now };
        (write.books ??= []).push(copy);
        dirty.books.push(copyId);
        j.entries[keyOf('books', copy)] = { base: 'absent', generation: 1, original: local, selected: ['copy'] };
        result = remote;
        accepted = true;
      }
      if (accepted && (!result || result.deletedAt !== null)) {
        if (dependents.length) throw Error('sync_dependents');
        if ('isDefault' in local && local.isDefault && !got.books.some((b) => b.id !== id && b.isDefault && b.deletedAt === null))
          throw Error('sync_default');
      }
    } else if (current) accepted = true;
    else if (uploading(local) && remote && sameWire(local, remote)) {
      hold(e, local);
      reviews.push(review);
      return;
    } else if (!blocked && unchanged && e.base !== 'unknown') {
      result = local;
    } else if (!blocked && autoFields && remote && 'name' in local && 'name' in remote) {
      result = combine(local, remote, autoFields);
      accepted = !autoFields.length;
    } else if (!blocked && collage && remote) {
      result = collage;
      accepted = sameCollageWire(collage, remote);
    } else {
      hold(e, local);
      reviews.push(review);
      return;
    }
    const missing =
      result &&
      result.deletedAt === null &&
      (('bookId' in result && !active('books:' + result.bookId)) ||
        ('itemId' in result && !active('items:' + result.itemId)) ||
        ('placements' in result && result.placements.some((p) => p.removedAt === null && !active('items:' + p.itemId))) ||
        (uploading(result) && !got.fileKeys?.includes(uriOf(result)!.slice('idb-file:'.length))));
    if (missing || (!accepted && (!safe(local) || (remote && !safe(remote))))) {
      if (selected) throw Error('sync_missing_dependency');
      hold(e, local);
      reviews.push(review);
      return;
    }
    if (accepted) {
      dirty[kind] = dirty[kind].filter((id) => id !== idOf(local));
      if (!result) {
        (write.deleteRows ??= {})[kind] = [idOf(local)];
      }
      j.entries[key] = { base: remote ?? 'absent', generation: e.generation + 1 };
    } else {
      if (result && (selected || !unchanged)) {
        const updatedAt = Math.max(now, local.updatedAt + 1, (remote?.updatedAt ?? -1) + 1);
        if (!Number.isSafeInteger(updatedAt)) {
          hold(e, local);
          reviews.push(review);
          return;
        }
        result = { ...result, updatedAt };
        e.generation++;
      }
      e.base = remote ?? 'absent';
      e.held = false;
      e.selected = selected?.fields ?? autoFields ?? [];
    }
    if (result && result !== local) ((write[kind] ??= []) as Row[]).push(result);
  });
  if (choice && !found) throw Error('sync_stale');
  if (!reviews.length) j.block = null;
  else j.block ??= 'review';
  delete j.flight;
  delete j.uncertain;
  delete j.lost;
  if (!j.block) finish(j);
  return reviews.sort((a, b) => Number(a.dependents.length > 0 && !a.remote) - Number(b.dependents.length > 0 && !b.remote));
}
