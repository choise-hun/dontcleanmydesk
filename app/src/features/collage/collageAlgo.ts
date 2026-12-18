import { hashString, range, seededRng, type Rng } from '@/core/random';
import type { CollageState, Item, Placement } from '@/data/notes';
import { collageConfig, getDensity, getSpread, placePieces, type CanvasSize, type Point2D } from '@/desk/preview/collageLayout';

export const collageAlgoConfig = {
  notebookRotationDeg: 6,
  notebookColumns: [-0.32, 0, 0.32],
  notebookRows: [-0.32, -0.11, 0.11, 0.32],
  notebookJitter: 0.055,
  notebookDensity: [{ below: 560, target: 6 }, { below: 900, target: 8 }, { below: Infinity, target: 10 }],
  dayMs: 86_400_000,
  recencyWeight: 2,
  recencyHalfLifeDays: 7,
  stalenessPeriodDays: 30,
  stalenessMaxExtra: 2,
  fatigueFactor: 0.3,
  sinkStartDays: 3,
  replaceStartDays: 7,
  edgeShiftPerDay: 0.02,
  maxEdgeShift: 0.15,
  maxReplaceRatio: 0.3,
  deskThreshold: 0.45,
  cycleJitter: 0.04,
  newItemMinX: -0.12,
  newItemMaxX: 0.28,
  newItemYSpan: 0.2,
  spillFoldSpan: 0.32,
  spillMinX: 0.16,
  spillMaxX: 0.38,
  enterMs: 600,
  exitMs: 400,
  cooldownMs: 800,
  cornerAreaPx: 64,
  cornerPullThresholdPx: 48,
  shakeMs: 240,
  shakePx: 6,
  reducedMotionMs: 150,
  tapMaxDistancePx: 8,
  tapMaxDurationMs: 250,
  saveDebounceMs: 300,
  wheelRotateStepDeg: 5,
  wheelScaleStep: 0.05,
  minUserScale: 0.6,
  maxUserScale: 1.8,
  doubleTapMaxMs: 320,
} as const;

type CollageItem = Pick<Item, 'id' | 'bookId' | 'type' | 'createdAt' | 'lastSeenAt' | 'seenCount' | 'deletedAt'>;
type WeightInput = Pick<Item, 'createdAt' | 'lastSeenAt' | 'seenCount'>;

const days = (elapsedMs: number) => Math.max(0, elapsedMs / collageAlgoConfig.dayMs);
const utcDay = (time: number) => Math.floor(time / collageAlgoConfig.dayMs);
const byId = (a: string, b: string) => (a < b ? -1 : Number(a > b));
export const toDegrees = (radians: number) => radians * 180 / Math.PI;
export const toRadians = (degrees: number) => degrees * Math.PI / 180;

export function dailyBookSeed(bookId: string, now: number): number {
  return hashString(bookId + ':' + new Date(now).toISOString().slice(0, 10));
}

function recency(item: WeightInput, now: number): number {
  const { recencyWeight, recencyHalfLifeDays } = collageAlgoConfig;
  return 1 + recencyWeight * Math.exp(-days(now - item.createdAt) / recencyHalfLifeDays);
}

export function computeWeight(item: WeightInput, now: number): number {
  const { stalenessPeriodDays, stalenessMaxExtra, fatigueFactor } = collageAlgoConfig;
  const idleDays = days(now - (item.lastSeenAt ?? item.createdAt));
  return recency(item, now) * (1 + Math.min(idleDays / stalenessPeriodDays, stalenessMaxExtra))
    / (1 + fatigueFactor * Math.max(0, item.seenCount));
}

export function pickWeightedItems<T extends WeightInput & { id: string }>(
  items: readonly T[], count: number, now: number, rng: Rng,
): T[] {
  const pool = [...items].sort((a, b) => byId(a.id, b.id)).map((item) => ({ item, weight: computeWeight(item, now) }));
  const picked: T[] = [];
  while (picked.length < count && pool.length) {
    let ticket = rng() * pool.reduce((sum, entry) => sum + entry.weight, 0);
    const index = pool.findIndex(({ weight }) => (ticket -= weight) < 0);
    picked.push(pool.splice(index < 0 ? pool.length - 1 : index, 1)[0].item);
  }
  return picked;
}

export function orderLayerZ<T extends WeightInput & { id: string }>(items: readonly T[], now: number, rng: Rng): T[] {
  return items.map((item) => ({ item, score: recency(item, now) + rng() }))
    .sort((a, b) => a.score - b.score || byId(a.item.id, b.item.id))
    .map(({ item }) => item);
}

function activeItems(bookId: string, items: readonly CollageItem[]) {
  return items.filter((item) => item.bookId === bookId && item.deletedAt === null);
}

export function pageSide({ x, y }: Point2D, aspectY: number): Placement['pageSide'] {
  const limit = collageAlgoConfig.deskThreshold;
  return Math.abs(x) >= limit || Math.abs(y) >= limit * aspectY ? 'desk' : x < 0 ? 'left' : 'right';
}

function nextZ(placements: readonly Placement[]) {
  return Math.max(0, ...placements.filter((p) => p.removedAt === null).map((p) => p.z)) + 1;
}

function createPlacement(itemId: string, point: Point2D, aspectY: number, z: number, now: number, rng: Rng): Placement {
  return {
    itemId, ...point, pageSide: pageSide(point, aspectY), z,
    rotation: range(rng, -collageConfig.maxRotationDeg, collageConfig.maxRotationDeg),
    scale: range(rng, collageConfig.scaleMin, collageConfig.scaleMax),
    placedAt: now, touchedAt: now, updatedAt: now, removedAt: null,
  };
}

const oldestFirst = (a: Placement, b: Placement) =>
  a.touchedAt - b.touchedAt || a.placedAt - b.placedAt || byId(a.itemId, b.itemId);

function updatePlacements(
  placements: readonly Placement[], entered: readonly Placement[], exited: readonly Placement[], now: number,
): Placement[] {
  const next = new Map(placements.map((p) => [p.itemId, p]));
  for (const p of exited) next.set(p.itemId, { ...p, removedAt: now, updatedAt: Math.max(now, p.updatedAt + 1) });
  for (const p of entered) {
    const previous = next.get(p.itemId);
    next.set(p.itemId, previous ? { ...p, updatedAt: Math.max(p.updatedAt, previous.updatedAt + 1) } : p);
  }
  return [...next.values()];
}

function newItemPoint(spread: ReturnType<typeof getSpread>, rng: Rng): Point2D {
  const { newItemMinX, newItemMaxX, newItemYSpan } = collageAlgoConfig;
  return {
    x: range(rng, spread.pages === 1 ? -newItemMinX : newItemMinX, newItemMaxX),
    y: range(rng, -newItemYSpan, newItemYSpan) * spread.height / spread.width,
  };
}

export function notebookTarget(width: number): number {
  return collageAlgoConfig.notebookDensity.find(({ below }) => width < below)!.target;
}

export function notebookPoint(occupied: readonly Point2D[], size: CanvasSize, rng: Rng): Point2D {
  const spread = getSpread(size);
  const aspect = spread.height / spread.width;
  const { notebookColumns, notebookRows, notebookJitter } = collageAlgoConfig;
  const candidates = notebookRows.flatMap(row => notebookColumns.map(column => ({
    x: column + range(rng, -notebookJitter, notebookJitter),
    y: (row + range(rng, -notebookJitter, notebookJitter)) * aspect,
  })));
  const scored = candidates.map(point => ({
    point,
    score: Math.min(1, ...occupied.map(other => Math.hypot(point.x - other.x, (point.y - other.y) / aspect))) + rng() * notebookJitter,
  }));
  return scored.reduce((best, candidate) => candidate.score > best.score ? candidate : best).point;
}

export function placeNewItemOnTop(
  state: CollageState, itemId: string, size: CanvasSize, target: number, now: number,
  rng = seededRng(dailyBookSeed(state.bookId, now)), point?: Point2D,
): CollageState {
  if (target < 1 || state.deletedAt !== null) return state;
  const spread = getSpread(size);
  const aspectY = spread.height / spread.width;
  const visible = state.placements.filter((p) => p.removedAt === null && p.itemId !== itemId);
  const pose = point ?? newItemPoint(spread, rng);
  const entered = createPlacement(itemId, pose, aspectY, nextZ(state.placements), now, rng);
  const exited = visible.sort(oldestFirst).slice(0, Math.max(0, visible.length + 1 - target));
  return { ...state, placements: updatePlacements(state.placements, [entered], exited, now), updatedAt: Math.max(state.updatedAt, now) };
}

function sink(p: Placement, aspectY: number, lastCycleAt: number, now: number): Placement {
  const { sinkStartDays, maxEdgeShift, edgeShiftPerDay } = collageAlgoConfig;
  if (days(now - p.touchedAt) < sinkStartDays) return p;
  const shiftBy = (time: number) => Math.min(maxEdgeShift,
    edgeShiftPerDay * Math.max(0, Math.floor(days(time - p.touchedAt)) - sinkStartDays + 1));
  const distance = shiftBy(now) - shiftBy(lastCycleAt);
  const gapX = Math.max(0, 0.5 - Math.abs(p.x));
  const gapY = Math.max(0, aspectY * 0.5 - Math.abs(p.y));
  const point = gapX <= gapY
    ? { x: p.x + (p.x < 0 ? -1 : 1) * Math.min(gapX, distance), y: p.y }
    : { x: p.x, y: p.y + (p.y < 0 ? -1 : 1) * Math.min(gapY, distance) };
  const elapsed = Math.max(1, Math.floor(days(now - lastCycleAt)));
  return { ...p, ...point, pageSide: pageSide(point, aspectY), z: p.z - elapsed, updatedAt: Math.max(now, p.updatedAt + 1) };
}

export function openBookCollage(
  bookId: string, items: readonly CollageItem[], state: CollageState | null, size: CanvasSize, now: number,
  rng = seededRng(dailyBookSeed(bookId, now)),
  targetOverride?: number,
): CollageState {
  if (state?.deletedAt != null) return state;
  const matching = activeItems(bookId, items);
  const target = targetOverride ?? getDensity(size, matching.length).target;
  const visible = Math.min(target, matching.length);
  const spread = getSpread(size);
  const aspectY = spread.height / spread.width;
  const ids = new Set(matching.map((item) => item.id));
  let placements = state?.placements ?? [];
  const invalid = placements.filter((p) => p.removedAt === null && !ids.has(p.itemId));
  if (invalid.length) placements = updatePlacements(placements, [], invalid, now);
  if (!placements.some((p) => p.removedAt === null)) {
    const picked = orderLayerZ(pickWeightedItems(matching, visible, now, rng), now, rng);
    const pieces = picked.map(({ id, type }) => ({ id, type, title: '', caption: '', seed: hashString(id) }));
    const entered: Placement[] = [];
    if (targetOverride !== undefined) {
      for (const { id } of pieces) entered.push(createPlacement(id, notebookPoint(entered, size, rng), aspectY, entered.length + 1, now, rng));
    } else {
      for (const { id, x, y, rotation, z, scale } of placePieces(size, pieces, dailyBookSeed(bookId, now))) {
        entered.push({
          itemId: id, x, y, rotation: toDegrees(rotation), pageSide: pageSide({ x, y }, aspectY), z, scale,
          placedAt: now, touchedAt: now, updatedAt: now, removedAt: null,
        });
      }
    }
    if (!state || entered.length || invalid.length) {
      return {
        bookId, placements: updatePlacements(placements, entered, [], now),
        lastCycleAt: Math.max(state?.lastCycleAt ?? 0, now), updatedAt: Math.max(state?.updatedAt ?? 0, now),
        openedAt: Math.max(state?.openedAt ?? 0, now), deletedAt: null,
      };
    }
  }
  if (!state) return { bookId, placements, lastCycleAt: now, updatedAt: now, openedAt: now, deletedAt: null };
  let lastCycleAt = state.lastCycleAt;
  const watermark = state.openedAt ?? state.updatedAt;
  const recorded = new Set(placements.map((p) => p.itemId));
  const fresh = matching.filter((item) => !recorded.has(item.id) && item.createdAt > watermark)
    .sort((a, b) => a.createdAt - b.createdAt || byId(a.id, b.id));
  if (utcDay(now) > utcDay(lastCycleAt)) {
    const freshIds = new Set(fresh.map((item) => item.id));
    const visibleIds = new Set(placements.filter((p) => p.removedAt === null).map((p) => p.itemId));
    const tucked = matching.filter((item) => !visibleIds.has(item.id) && !freshIds.has(item.id));
    placements = placements.map((p) => p.removedAt === null ? sink(p, aspectY, lastCycleAt, now) : p);
    const candidates = placements.filter((p) => p.removedAt === null && days(now - p.touchedAt) >= collageAlgoConfig.replaceStartDays)
      .sort(oldestFirst).slice(0, Math.ceil(target * collageAlgoConfig.maxReplaceRatio));
    const choices = pickWeightedItems(tucked, candidates.length, now, rng);
    const entered = choices.map((item, i) => createPlacement(item.id, {
      x: candidates[i].x + range(rng, -collageAlgoConfig.cycleJitter, collageAlgoConfig.cycleJitter),
      y: candidates[i].y + range(rng, -collageAlgoConfig.cycleJitter, collageAlgoConfig.cycleJitter),
    }, aspectY, candidates[i].z, now, rng));
    placements = updatePlacements(placements, entered, candidates.slice(0, choices.length), now);
    lastCycleAt = now;
  }
  let next = placements === state.placements && lastCycleAt === state.lastCycleAt ? state
    : { ...state, placements, lastCycleAt, updatedAt: Math.max(state.updatedAt, now), openedAt: watermark };
  if (fresh.length) {
    const before = next.placements.filter((p) => p.removedAt === null).sort(oldestFirst);
    const excess = Math.max(0, before.length + fresh.length - target);
    const exited = before.slice(0, excess);
    const top = nextZ(before);
    const entered = fresh.slice(Math.max(0, excess - exited.length)).map(({ id }, index) =>
      createPlacement(id, newItemPoint(spread, rng), aspectY, top + index, now, rng));
    next = {
      ...next, placements: updatePlacements(next.placements, entered, exited, now),
      updatedAt: Math.max(state.updatedAt, now), openedAt: Math.max(watermark, now),
    };
  }
  return next;
}

export function spillBookCollage(
  state: CollageState, items: readonly CollageItem[], size: CanvasSize, now: number,
  rng = seededRng(dailyBookSeed(state.bookId, now)),
  targetOverride?: number,
) {
  const matching = activeItems(state.bookId, items);
  const ids = new Set(matching.map((item) => item.id));
  const visible = state.placements.filter((p) => p.removedAt === null && ids.has(p.itemId));
  const visibleIds = new Set(visible.map((p) => p.itemId));
  const tucked = matching.filter((item) => !visibleIds.has(item.id));
  if (!tucked.length || state.deletedAt !== null) return { nextState: state, entered: [], exited: [], shook: true };
  const target = targetOverride ?? getDensity(size, matching.length).target;
  const count = tucked.length >= 2 && rng() >= 0.5 ? 2 : 1;
  const spread = getSpread(size);
  const aspectY = spread.height / spread.width;
  const top = nextZ(visible);
  const chosen = pickWeightedItems(tucked, Math.min(count, target), now, rng);
  const exited = visible.sort(oldestFirst).slice(0, Math.max(0, visible.length + chosen.length - target));
  const occupied = visible.slice(exited.length);
  const entered: Placement[] = [];
  for (const item of chosen) {
    const point = targetOverride !== undefined ? notebookPoint([...occupied, ...entered], size, rng) : {
      x: range(rng, collageAlgoConfig.spillMinX, collageAlgoConfig.spillMaxX) * (spread.pages === 1 || rng() >= 0.5 ? 1 : -1),
      y: range(rng, -collageAlgoConfig.spillFoldSpan, collageAlgoConfig.spillFoldSpan) * aspectY,
    };
    entered.push(createPlacement(item.id, point, aspectY, top + entered.length, now, rng));
  }
  const invalid = state.placements.filter((p) => p.removedAt === null && !ids.has(p.itemId));
  const placements = updatePlacements(state.placements, entered, [...exited, ...invalid], now);
  const byItem = new Map(placements.map((p) => [p.itemId, p]));
  return {
    nextState: { ...state, placements, updatedAt: Math.max(state.updatedAt, now) },
    entered: entered.map((p) => byItem.get(p.itemId) ?? p),
    exited: exited.map((p) => byItem.get(p.itemId) ?? p),
    shook: false,
  };
}

export function rearrangeBookCollage(
  state: CollageState, items: readonly CollageItem[], size: CanvasSize, now: number, rng: Rng,
): CollageState {
  const ids = new Set(activeItems(state.bookId, items).map(item => item.id));
  const visible = state.placements.filter(p => p.removedAt === null && ids.has(p.itemId));
  const spread = getSpread(size);
  const aspect = spread.height / spread.width;
  const moved: Placement[] = [];
  for (const placement of visible) {
    const point = notebookPoint([...moved, placement], size, rng);
    moved.push({ ...placement, ...point, pageSide: pageSide(point, aspect),
      rotation: range(rng, -collageConfig.maxRotationDeg, collageConfig.maxRotationDeg), touchedAt: now, updatedAt: now });
  }
  return { ...state, placements: updatePlacements(state.placements, moved, [], now), updatedAt: Math.max(state.updatedAt, now) };
}

/** 노트 필터용 임시 배치(WP-6-2). 맞는 조각은 제자리에 두고 빈 자리만 채운다. 화면 전용이라 결과를 저장하지 않는다. */
export function filterBookCollage(
  state: CollageState, items: readonly CollageItem[], ids: ReadonlySet<string>, size: CanvasSize, now: number,
  target: number, rng = seededRng(dailyBookSeed(state.bookId, now)),
): CollageState {
  const matching = activeItems(state.bookId, items).filter((item) => ids.has(item.id));
  const matchingIds = new Set(matching.map((item) => item.id));
  const kept = state.placements.filter((p) => p.removedAt === null && matchingIds.has(p.itemId))
    .sort((a, b) => a.z - b.z).slice(-Math.max(1, target));
  const keptIds = new Set(kept.map((p) => p.itemId));
  const spread = getSpread(size);
  const aspectY = spread.height / spread.width;
  const placements = [...kept];
  for (const { id } of pickWeightedItems(matching.filter((item) => !keptIds.has(item.id)), target - kept.length, now, rng)) {
    placements.push(createPlacement(id, notebookPoint(placements, size, rng), aspectY, nextZ(placements), now, rng));
  }
  return { ...state, placements };
}

export function mergeCollageState(local: CollageState, remote: CollageState, localDirty = false): CollageState {
  const placements = new Map(local.placements.map((p) => [p.itemId, p]));
  for (const p of remote.placements) {
    const saved = placements.get(p.itemId);
    if (!saved || p.updatedAt > saved.updatedAt || (p.updatedAt === saved.updatedAt && !localDirty)) {
      placements.set(p.itemId, p);
    }
  }
  const openedAt = local.openedAt !== undefined || remote.openedAt !== undefined
    ? Math.max(local.openedAt ?? 0, remote.openedAt ?? 0) : undefined;
  return {
    bookId: local.bookId,
    placements: [...placements.values()],
    lastCycleAt: Math.max(local.lastCycleAt, remote.lastCycleAt),
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    ...(openedAt !== undefined ? { openedAt } : {}),
    deletedAt: remote.updatedAt > local.updatedAt || (remote.updatedAt === local.updatedAt && !localDirty)
      ? remote.deletedAt : local.deletedAt,
  };
}
