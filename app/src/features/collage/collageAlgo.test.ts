import { describe, expect, it } from 'vitest';

import { hashString, seededRng } from '@/core/random';
import { collage, NOW, placement } from '@/data/notes.testSupport';
import { getDensity, getSpread, placePieces } from '@/desk/preview/collageLayout';

import { collageAlgoConfig, computeWeight, dailyBookSeed, filterBookCollage, mergeCollageState, notebookTarget, openBookCollage, pickWeightedItems,
  placeNewItemOnTop, spillBookCollage, toDegrees, toRadians } from './collageAlgo';

const day = collageAlgoConfig.dayMs;
const size = { width: 1440, height: 900 };
const target = getDensity(size, 100).target;
const item = (id: string, createdAt = NOW - day, bookId = 'book') =>
  ({ id, bookId, type: 'text' as const, createdAt, lastSeenAt: null, seenCount: 0, deletedAt: null });
const sample = (count: number) => Array.from({ length: count }, (_, i) => item('item-' + i));
const visible = (state: ReturnType<typeof collage>) => state.placements.filter((p) => p.removedAt === null);
const onTable = (count: number) => sample(count).map(({ id }, i) => placement(id, { z: i + 1 }));

describe('WP-4-1 collage algorithm', () => {
  it('U-70 caps density and derives a stable UTC daily seed', () => {
    expect([getDensity({ width: 390, height: 844 }, 100).target, getDensity({ width: 768, height: 1024 }, 100).target,
      target, getDensity(size, 4).visible]).toEqual([12, 9, 11, 4]);
    const midnight = Date.UTC(2026, 11, 15);
    expect(dailyBookSeed('book', midnight)).toBe(dailyBookSeed('book', midnight + day - 1));
    expect(dailyBookSeed('book', midnight)).not.toBe(dailyBookSeed('book', midnight - 1));
    expect(dailyBookSeed('book', midnight)).not.toBe(dailyBookSeed('other', midnight));
  });

  it('U-5R-02 속지 폭별 조각 수 경계', () => {
    expect([1, 559, 560, 899, 900, 4000].map(notebookTarget)).toEqual([6, 6, 8, 8, 10, 10]);
  });

  it('U-71 combines recency, capped staleness and fatigue, and picks without replacement', () => {
    expect(computeWeight(item('future', NOW + day), NOW)).toBe(3);
    expect(computeWeight({ ...item('old', NOW - 100 * day), seenCount: 10 }, NOW))
      .toBeCloseTo((1 + 2 * Math.exp(-100 / 7)) * 3 / 4, 10);
    expect(computeWeight({ ...item('old', NOW - 100 * day), lastSeenAt: NOW }, NOW))
      .toBeCloseTo(1 + 2 * Math.exp(-100 / 7), 10);
    const items = sample(6);
    const chosen = pickWeightedItems(items, 10, NOW, seededRng(10));
    expect(new Set(chosen.map((entry) => entry.id)).size).toBe(6);
    expect(pickWeightedItems([...items].reverse(), 6, NOW, seededRng(10))).toEqual(chosen);
  });

  it('U-72 creates the interior/desk split, stores degrees and restores the initial layout', () => {
    const items = sample(15);
    const state = openBookCollage('book', items, null, size, NOW);
    expect(visible(state)).toHaveLength(target);
    expect(visible(state).filter((p) => p.pageSide === 'desk')).toHaveLength(Math.round(target * 0.3));
    expect(visible(state).map((p) => p.z)).toEqual(Array.from({ length: target }, (_, i) => i + 1));
    for (const p of visible(state)) {
      expect(Math.abs(p.rotation)).toBeLessThanOrEqual(12);
      expect(p.scale).toBeGreaterThanOrEqual(0.85);
      expect(p.scale).toBeLessThanOrEqual(1.15);
    }
    // placePieces only returns candidates that pass its occlusion and overlap checks.
    const checked = placePieces(size, state.placements.map(({ itemId: id }) => ({
      id, type: 'text', title: '', caption: '', seed: hashString(id),
    })), dailyBookSeed('book', NOW));
    expect(state.placements.map(({ itemId: id, x, y, z, scale, rotation }) => ({ id, x, y, z, scale, rotation })))
      .toEqual(checked.map((pose) => ({ ...pose, rotation: toDegrees(pose.rotation) })));
    expect(toDegrees(toRadians(12))).toBeCloseTo(12);
    expect(openBookCollage('book', [...items].reverse(), null, size, NOW)).toEqual(state);
    expect(openBookCollage('book', items, state, size, NOW + 100)).toBe(state);
  });

  it('U-73 puts a fresh item above the stack and tucks the most idle item', () => {
    const starting = onTable(target);
    starting[4] = { ...starting[4], touchedAt: NOW - day };
    const state = collage('book', starting);
    const items = [...sample(target), item('new', NOW + 1), item('moved', NOW - day), item('wrong', NOW + 1, 'other')];
    const result = openBookCollage('book', items, state, size, NOW + 10);
    expect(visible(result)).toHaveLength(target);
    expect(result.placements.find((p) => p.itemId === 'new')?.z).toBe(target + 1);
    expect(result.placements.find((p) => p.itemId === starting[4].itemId)?.removedAt).toBe(NOW + 10);
    expect(result.placements.filter((p) => ['moved', 'wrong'].includes(p.itemId))).toEqual([]);
    expect(result.placements[3]).toEqual(starting[3]);
    const touchedOnly = { ...state, openedAt: NOW, updatedAt: NOW + 50 };
    const afterSeen = openBookCollage('book', [...sample(target), item('fresh-after-seen', NOW + 10)], touchedOnly, size, NOW + 60);
    expect(afterSeen.placements.find((p) => p.itemId === 'fresh-after-seen')?.z).toBe(target + 1);
    expect(afterSeen.openedAt).toBe(NOW + 60);
  });

  it('U-74 sinks once per UTC day with a cumulative 15% cap', () => {
    const items = sample(1);
    const state = collage('book', [placement(items[0].id, { x: 0.25, z: 10 })]);
    const later = openBookCollage('book', items, state, size, NOW + 4 * day);
    expect(later.placements[0]).toMatchObject({ z: 6, y: 0 });
    expect(later.placements[0].x).toBeCloseTo(0.29);
    expect(openBookCollage('book', items, later, size, NOW + 4 * day + 100)).toBe(later);
    const capped = openBookCollage('book', items, later, size, NOW + 15 * day);
    expect(capped.placements[0].x).toBeCloseTo(0.4);
    expect(openBookCollage('book', items, capped, size, NOW + 18 * day).placements[0].x).toBeCloseTo(0.4);
  });

  it('U-75 replaces at most 30% of the target and leaves all pieces when the bookmark is empty', () => {
    const items = sample(target * 2);
    const state = collage('book', onTable(target));
    const later = NOW + 8 * day;
    const cycled = openBookCollage('book', items, state, size, later);
    const replaced = Math.ceil(target * 0.3);
    expect(cycled.placements.filter((p) => p.removedAt === later)).toHaveLength(replaced);
    expect(visible(cycled).filter((p) => p.placedAt === later)).toHaveLength(replaced);
    expect(visible(cycled)).toHaveLength(target);
    expect(visible(openBookCollage('book', items.slice(0, target), state, size, later))).toHaveLength(target);
  });

  it('U-76 spills one or two pieces, evicts the oldest and shakes without modifying an empty bookmark', () => {
    const state = collage('book', onTable(target));
    for (const [tucked, draw, random] of [[2, 1, 0.25], [2, 2, 0.75], [1, 1, 0.75]]) {
      const result = spillBookCollage(state, sample(target + tucked), size, NOW + day, () => random);
      expect(result.entered).toHaveLength(draw);
      expect(result.exited).toHaveLength(draw);
      expect(result.exited[0]).toMatchObject({ itemId: 'item-0', removedAt: NOW + day });
      expect(result.entered[0].z).toBe(target + 1);
      expect(Math.abs(result.entered[0].y)).toBeLessThanOrEqual(getSpread(size).height / getSpread(size).width * 0.32);
      expect(visible(result.nextState)).toHaveLength(target);
    }
    const empty = spillBookCollage(state, sample(target), size, NOW + day);
    expect(empty).toEqual({ nextState: state, entered: [], exited: [], shook: true });
    expect(empty.nextState).toBe(state);
    // DEF-020 (M3): spillBookCollage removes invalid/ghost placements whose items are no longer active.
    const withGhost = collage('book', [...onTable(target), placement('ghost', { z: target + 5 })]);
    const cleaned = spillBookCollage(withGhost, sample(target + 2), size, NOW + day, () => 0.25);
    expect(cleaned.nextState.placements.find((p) => p.itemId === 'ghost')?.removedAt).toBe(NOW + day);
  });

  it('U-76b evicts the oldest piece when placeNewItemOnTop exceeds N and increments tombstone revision (DEF-019, DEF-020)', () => {
    const starting = onTable(target);
    starting[2] = { ...starting[2], touchedAt: NOW - 2 * day, updatedAt: NOW + 50 };
    const state = collage('book', starting);
    const next = placeNewItemOnTop(state, 'quick-new', size, target, NOW + 10);
    expect(visible(next)).toHaveLength(target);
    expect(next.placements.find((p) => p.itemId === 'quick-new')?.z).toBe(target + 1);
    const evicted = next.placements.find((p) => p.itemId === starting[2].itemId);
    expect(evicted?.removedAt).toBe(NOW + 10);
    expect(evicted?.updatedAt).toBe(NOW + 51);
  });

  it('U-77 merges disjoint placements, newer tombstones and equal-revision conflicts', () => {
    const local = collage('book', [placement('a'), placement('same'), placement('gone')]);
    const remote = collage('book', [
      placement('b'), placement('same', { x: 0.4 }), placement('gone', { updatedAt: NOW + 1, removedAt: NOW + 1 }),
    ], { lastCycleAt: NOW + day, updatedAt: NOW + day });
    const merged = mergeCollageState(local, remote);
    expect(merged.placements.map((p) => p.itemId)).toEqual(['a', 'same', 'gone', 'b']);
    expect(merged.placements[1].x).toBe(0.4);
    expect(merged.placements[2].removedAt).toBe(NOW + 1);
    expect(merged.lastCycleAt).toBe(NOW + day);
    expect(mergeCollageState(local, remote, true).placements[1].x).toBe(0.25);
    const localActive = collage('book', [placement('a')], { updatedAt: NOW + 5, deletedAt: null });
    const remoteDeleted = collage('book', [placement('a')], { updatedAt: NOW + 5, deletedAt: NOW + 5 });
    expect(mergeCollageState(localActive, remoteDeleted, false).deletedAt).toBe(NOW + 5);
    expect(mergeCollageState(localActive, remoteDeleted, true).deletedAt).toBeNull();
  });
});

describe('WP-6-2 filterBookCollage', () => {
  const view = { width: 900, height: 600 };
  const original = () => collage('book', [
    ...onTable(6), placement('item-8', { removedAt: NOW - day, x: -0.4 }),
  ]);
  const freeze = (state: ReturnType<typeof collage>) => {
    state.placements.forEach((p) => Object.freeze(p));
    Object.freeze(state.placements);
    return Object.freeze(state);
  };

  it('U-6-07 맞는 조각은 제자리에 두고 빈 자리만 나머지 맞는 조각으로 채운다', () => {
    const state = original();
    const ids = new Set(['item-1', 'item-4', 'item-6', 'item-7', 'item-8', 'item-9']);
    const shown = visible(filterBookCollage(state, sample(12), ids, view, NOW, 5));
    expect(shown).toHaveLength(5);
    expect(new Set(shown.map((p) => p.itemId)).size).toBe(5);
    expect(shown.every((p) => ids.has(p.itemId))).toBe(true);
    for (const id of ['item-1', 'item-4']) {
      expect(shown.find((p) => p.itemId === id)).toBe(state.placements.find((p) => p.itemId === id));
    }
    // 새로 들어온 조각은 서로와 기존 조각을 피해 놓인다
    const entered = shown.filter((p) => !['item-1', 'item-4'].includes(p.itemId));
    const spots = [...entered, shown[0]].map((p) => `${p.x},${p.y}`);
    expect(new Set(spots).size).toBe(4);
    // 자리보다 맞는 조각이 많으면 위에 있던 것부터 남긴다
    const tight = visible(filterBookCollage(state, sample(12), new Set(sample(12).map(({ id }) => id)), view, NOW, 2));
    expect(tight.map((p) => p.itemId)).toEqual(['item-4', 'item-5']);
  });

  it('U-6-08 같은 입력이면 결과가 같고 원본을 바꾸지 않는다', () => {
    const state = freeze(original());
    const before = structuredClone(state);
    const ids = new Set(['item-2', 'item-7', 'item-9', 'item-10']);
    const first = filterBookCollage(state, sample(12), ids, view, NOW, 3);
    expect(filterBookCollage(state, [...sample(12)].reverse(), ids, view, NOW, 3)).toEqual(first);
    expect(state).toEqual(before);
  });

  it('U-6-09 맞는 조각이 없거나 삭제·다른 노트의 메모면 넣지 않는다', () => {
    const items = [...sample(6), { ...item('gone'), deletedAt: NOW }, item('other', NOW - day, 'other-book')];
    const state = collage('book', [...onTable(6), placement('gone', { z: 20 }), placement('other', { z: 21 })]);
    expect(filterBookCollage(state, items, new Set(), view, NOW, 6).placements).toEqual([]);
    expect(filterBookCollage(state, items, new Set(['gone', 'other']), view, NOW, 6).placements).toEqual([]);
    expect(filterBookCollage(state, items, new Set(['gone', 'item-3', 'other']), view, NOW, 6).placements.map((p) => p.itemId))
      .toEqual(['item-3']);
  });
});
