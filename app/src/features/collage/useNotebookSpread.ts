import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { type CollageState, type Item, notes, type Placement } from '@/data/notes';
import { syncEngine } from '@/data/syncEngine';
import { getSpread, type Point2D } from '@/desk/preview/collageLayout';

import {
  filterBookCollage, mergeCollageState, notebookPoint, notebookTarget, openBookCollage, pageSide, placeNewItemOnTop, rearrangeBookCollage, spillBookCollage,
} from './collageAlgo';
import { createCollageWriter } from './collageWriter';

// Keep the coordinate space stable when the paper resizes or when a device rotates.
const layoutSize = { width: 900, height: 600 };
const spread = getSpread(layoutSize);
export const aspect = spread.height / spread.width;
export const EMPTY_NOTEBOOK = '이 노트에 아직 끼워둔 조각이 없어요. + 버튼으로 첫 조각을 붙여보세요.';

export interface SpreadFilter { key: string; ids: ReadonlySet<string> }

export interface NotebookSpreadProps {
  bookId: string;
  items: readonly Item[];
  stored: CollageState | null;
  hidden: boolean;
  userId?: string;
  filter: SpreadFilter | null;
  onError: () => void;
}

/**
 * 노트 콜라주의 배치·저장·임시 배치·본 횟수. 웹과 앱이 함께 쓴다.
 * 노트나 계정이 바뀌면 부르는 화면을 key로 새로 만든다. subscribeLeave와 onError는 바뀌지 않는 함수여야 한다.
 */
export function useNotebookSpread({ bookId, items, stored, hidden, userId, filter, onError, subscribeLeave, debounceMoveSave }: NotebookSpreadProps & {
  subscribeLeave: (leave: () => void) => () => void;
  debounceMoveSave: boolean;
}) {
  const [target, setTarget] = useState(0);
  const [openingTime] = useState(Date.now);
  const [optimistic, setOptimistic] = useState<CollageState | null>(null);
  const [shuffles, setShuffles] = useState(0);
  // 필터 중에만 쓰는 임시 배치(FR-FLT-02). commit·saveCollageState로 보내지 않는다.
  const [trial, setTrial] = useState<{ key: string; state: CollageState } | null>(null);
  const [writer] = useState(() => createCollageWriter({
    save: (state) => notes.saveCollageState(bookId, state),
    allowed: () => syncEngine.getStatus().user?.id === userId,
    onOptimistic: setOptimistic,
    onError,
  }));
  const setWidth = useCallback((width: number) => {
    if (width > 0) setTarget(notebookTarget(width));
  }, []);
  const counted = useRef(new Set<string>());
  const lastVisible = useRef<string[]>([]);
  const byId = useMemo(() => new Map(items.map(item => [item.id, item])), [items]);
  const base = useMemo(() => stored && optimistic ? mergeCollageState(stored, optimistic, false) : optimistic ?? stored,
    [optimistic, stored]);
  const state = useMemo(() => target ? openBookCollage(bookId, items, base, layoutSize, openingTime, undefined, target) : base,
    [base, bookId, items, openingTime, target]);
  const pool = filter ? items.filter(item => filter.ids.has(item.id)) : items;
  const inPool = (p: Placement) => p.removedAt === null && byId.has(p.itemId) && (!filter || filter.ids.has(p.itemId));
  const viewKey = filter && target ? `${filter.key}|${target}` : null;
  let view = state;
  if (viewKey && state) {
    const kept = trial?.key === viewKey ? trial.state : null;
    // 같은 조건에서는 조각을 다시 뽑지 않고, 맞는 메모가 늘거나 빠져 생긴 빈 자리만 채운다.
    if (kept && kept.placements.filter(inPool).length >= Math.min(target, pool.length)) view = kept;
    else {
      view = filterBookCollage(kept ?? state, items, filter!.ids, layoutSize, openingTime, target);
      setTrial({ key: viewKey, state: view });
    }
  } else if (trial) setTrial(null);
  const visible = (view?.placements ?? []).filter(inPool)
    .sort((a, b) => a.z - b.z).slice(-Math.max(1, target));

  useEffect(() => {
    if (!state || state === base || optimistic || hidden) return;
    const task = setTimeout(() => writer.commit(state), 0);
    return () => clearTimeout(task);
  }, [base, hidden, optimistic, state, writer]);

  useEffect(() => {
    if (!hidden && !filter) lastVisible.current = visible.map(p => p.itemId);
  });
  useEffect(() => {
    const visited = counted.current;
    function leave() {
      writer.flush();
      if (syncEngine.getStatus().user?.id !== userId) return;
      const active = new Set(notes.getSnapshot().items.filter(item => item.bookId === bookId).map(item => item.id));
      const ids = lastVisible.current.filter(id => active.has(id) && !visited.has(id));
      for (const id of ids) visited.add(id);
      if (ids.length) void notes.recordItemSeen(ids).catch(onError);
    }
    const unsubscribe = subscribeLeave(leave);
    return () => {
      unsubscribe();
      leave();
      writer.detach();
    };
  }, [bookId, onError, subscribeLeave, userId, writer]);

  /** 필터 중에는 화면의 임시 배치만 바꾸고 저장하지 않는다. */
  function apply(next: CollageState, debounce = false) {
    if (!filter) writer.commit(next, debounce);
    else if (viewKey) setTrial({ key: viewKey, state: next });
  }

  return {
    target, visible, byId, pool, shuffles, setWidth,
    /** 새 메모를 맨 위에 놓는다. */
    place(item: Item, point?: Point2D) {
      if (item.bookId !== bookId || syncEngine.getStatus().user?.id !== userId) return;
      const now = Date.now();
      const unsaved = writer.latest();
      const latest = unsaved && state ? mergeCollageState(state, unsaved) : unsaved ?? state
        ?? openBookCollage(bookId, items, null, layoutSize, now, Math.random, target || 6);
      const occupied = latest.placements.filter(p => p.removedAt === null && p.itemId !== item.id);
      const position = point ?? notebookPoint(occupied, layoutSize, Math.random);
      writer.commit(placeNewItemOnTop(latest, item.id, layoutSize, target || 6, now, Math.random, position));
    },
    shuffle() {
      if (!view || !target) return;
      const now = Date.now();
      const shown = new Set(visible.map(p => p.itemId));
      const trimmed = { ...view, placements: view.placements.map(p => p.removedAt === null && !shown.has(p.itemId)
        ? { ...p, removedAt: now, updatedAt: Math.max(now, p.updatedAt + 1) } : p) };
      const { nextState, shook } = spillBookCollage(trimmed, pool, layoutSize, now, Math.random, target);
      apply(shook ? rearrangeBookCollage(trimmed, pool, layoutSize, now, Math.random) : nextState);
      setShuffles(value => value + 1);
    },
    move(placement: Placement, point: Point2D) {
      const current = view?.placements.find(p => p.itemId === placement.itemId && p.removedAt === null);
      // 같은 조각이 동기화되면 최신 속성 위에 이동을 적용하고, 재배치된 조각은 건드리지 않는다.
      if (!view || !current || current.placedAt !== placement.placedAt || !byId.has(placement.itemId)) return;
      const now = Date.now();
      const moved = { ...current, ...point, pageSide: pageSide(point, aspect), z: Math.max(...visible.map(p => p.z)) + 1,
        updatedAt: Math.max(now, current.updatedAt + 1), touchedAt: now };
      apply({ ...view, placements: view.placements.map(p => p === current ? moved : p) }, debounceMoveSave);
    },
    /** 연 조각의 본 횟수를 센다. 옮긴 배치가 먼저 저장된 뒤에 기록한다. */
    markOpened(id: string) {
      writer.flush();
      counted.current.add(id);
      writer.after(async () => {
        try {
          await notes.recordItemSeen([id], { touchBookId: bookId });
        } catch {
          counted.current.delete(id);
          onError();
        }
      });
    },
  };
}
