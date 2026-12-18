import { type PointerEvent, type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';

import { clamp } from '@/core/random';
import { displayTitle, extractLinkCards, isValidLinkUrl, notes, type Book, type CollageState, type Item, type Placement } from '@/data/notes';
import { syncEngine } from '@/data/syncEngine';
import { getSpread, type Point2D } from '@/desk/preview/collageLayout';
import { useFileUrl } from '@/platform/media.web';
import {
  collageAlgoConfig, filterBookCollage, mergeCollageState, notebookPoint, notebookTarget, openBookCollage, pageSide, placeNewItemOnTop, rearrangeBookCollage, spillBookCollage,
} from './collageAlgo';
// @ts-expect-error Expo web CSS module
import rawStyles from './collage2d.module.css';

const styles = rawStyles as Record<string, string>;
// Keep the coordinate space stable when the paper resizes or when a device rotates.
const layoutSize = { width: 900, height: 600 };
const spread = getSpread(layoutSize);
const aspect = spread.height / spread.width;
const pieceGeometry = {
  text: { width: 'clamp(118px, 18vw, 194px)', verticalMargin: 39 },
  link: { width: 'clamp(134px, 19vw, 208px)', verticalMargin: 39 },
  media: { width: 'clamp(108px, 16vw, 176px)', verticalMargin: 68 },
  imageMargin: 45,
};
export const EMPTY_NOTEBOOK = '이 노트에 아직 끼워둔 조각이 없어요. + 버튼으로 첫 조각을 붙여보세요.';

/** 필터 결과가 0개일 때 콜라주와 목록이 함께 쓰는 안내 */
export function NoMatches({ onClear }: { onClear: () => void }) {
  return <div className={styles.noMatches}>
    <p>조건에 맞는 메모가 없어요.</p>
    <button id="nbFilterClear" type="button" onClick={onClear}>조건 지우기</button>
  </div>;
}

interface Gesture {
  pointerId: number;
  startX: number;
  startY: number;
  placement: Placement;
  moved: boolean;
}

export interface NotebookSpreadHandle {
  place(item: Item, point?: Point2D): void;
  dropPoint(clientX: number, clientY: number): Point2D | undefined;
}

function bounded({ x, y }: Point2D): Point2D {
  return { x: clamp(x, -0.5, 0.5), y: clamp(y, -aspect / 2, aspect / 2) };
}

function Scrap({ item, placement, layer, onOpen, onMove }: {
  item: Item; placement: Placement; layer: number;
  onOpen: (id: string, trigger: HTMLButtonElement) => void;
  onMove: (placement: Placement, point: Point2D) => void;
}) {
  const gesture = useRef<Gesture | null>(null);
  const preventClick = useRef(false);
  const [drag, setDrag] = useState<Point2D | null>(null);
  const [focused, setFocused] = useState(false);
  const kind = item.type === 'text' || item.type === 'link' ? item.type : 'media';
  // 글 조각은 글자만 그리되, 링크 대표 이미지(FR-THM-05)와 사용자가 직접 고른 썸네일은 보인다(FR-THM-06, DEF-030).
  const image = useFileUrl(kind === 'media' || item.type === 'link' || item.thumbnailSource === 'user' ? item.thumbnailLocalUri : null);
  const label = displayTitle(item);
  const url = item.sourceUrl ?? extractLinkCards(item.content)[0];
  const domain = item.type === 'link' && url && isValidLinkUrl(url) ? new URL(url).hostname : null;
  const point = bounded(drag ?? placement);
  const angle = clamp(placement.rotation / 2, -collageAlgoConfig.notebookRotationDeg, collageAlgoConfig.notebookRotationDeg);
  const { width } = pieceGeometry[kind];
  const verticalMargin = pieceGeometry[kind].verticalMargin + (kind !== 'media' && image ? pieceGeometry.imageMargin : 0);

  function move(event: PointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    if (!active.moved && Math.hypot(dx, dy) < collageAlgoConfig.tapMaxDistancePx) return;
    const area = event.currentTarget.parentElement!;
    active.moved = true;
    setDrag(bounded({ x: active.placement.x + dx / area.clientWidth, y: active.placement.y + dy / area.clientHeight * aspect }));
  }

  function end(event: PointerEvent<HTMLButtonElement>, save: boolean) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    gesture.current = null;
    preventClick.current = active.moved;
    setDrag(null);
    if (save && active.moved) {
      const area = event.currentTarget.parentElement!;
      onMove(active.placement, bounded({
        x: active.placement.x + (event.clientX - active.startX) / area.clientWidth,
        y: active.placement.y + (event.clientY - active.startY) / area.clientHeight * aspect,
      }));
    }
  }

  return <button type="button" className={styles.scrap} data-item-id={item.id} data-kind={item.type}
    data-dragging={!!drag} aria-label={label} data-layout-ignore="G2 G3 G8: 회전된 2D 콜라주 조각은 제한된 줄 수와 기울어진 투영으로 표시"
    style={{
      width,
      left: `clamp(${width} / 2 + 5px, ${50 + point.x * 100}%, 100% - ${width} / 2 - 5px)`,
      top: `clamp(min(${verticalMargin}px, 50%), ${50 + point.y / aspect * 100}%, max(50%, 100% - ${verticalMargin}px))`,
      zIndex: drag || focused ? 11 : layer,
      transform: `translate(-50%, -50%) rotate(${angle}deg)`,
    }}
    onFocus={event => setFocused(event.currentTarget.matches(':focus-visible'))}
    onBlur={() => setFocused(false)}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      preventClick.current = false;
      const center = event.currentTarget.offsetParent!.getBoundingClientRect();
      const element = event.currentTarget;
      const start = {
        ...placement, x: element.offsetLeft / center.width - 0.5,
        y: (element.offsetTop / center.height - 0.5) * aspect,
      };
      gesture.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, placement: start, moved: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={move} onPointerUp={event => end(event, true)}
    onPointerCancel={event => end(event, false)} onLostPointerCapture={event => end(event, false)}
    onClick={event => {
      if (event.detail > 0 && preventClick.current) { preventClick.current = false; return; }
      onOpen(item.id, event.currentTarget);
    }}>
    {(kind === 'media' || image) && <span className={styles.preview} aria-hidden="true">
      {image ? <img src={image} alt="" draggable={false} />
        : { text: '', link: '', image: '이미지', video: '동영상', music: '오디오' }[item.type]}
    </span>}
    {domain && <span className={styles.domain}>{domain}</span>}
    <span className={styles.scrapTitle}>{label}</span>
  </button>;
}

export default function NotebookSpread2D({ ref, book, items, stored, hidden, userId, filter, onClearFilter, onOpen, onError }: {
  ref?: Ref<NotebookSpreadHandle>; book: Book; items: readonly Item[]; stored: CollageState | null;
  hidden: boolean; userId?: string;
  filter: { key: string; ids: ReadonlySet<string> } | null; onClearFilter: () => void;
  onOpen: (id: string, trigger: HTMLButtonElement) => void; onError: () => void;
}) {
  const bookId = book.id;
  const canvas = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState(0);
  const [openingTime] = useState(Date.now);
  const [optimistic, setOptimistic] = useState<CollageState | null>(null);
  const [shuffles, setShuffles] = useState(0);
  // 필터 중에만 쓰는 임시 배치(FR-FLT-02). commit·saveCollageState로 보내지 않는다.
  const [trial, setTrial] = useState<{ key: string; state: CollageState } | null>(null);
  const pending = useRef<CollageState | null>(null);
  const latestCommit = useRef<CollageState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const writes = useRef(Promise.resolve());
  const seq = useRef(0);
  const counted = useRef(new Set<string>());
  const lastVisible = useRef<string[]>([]);
  const paper = book.themeId === 'plain' || book.themeId === 'ruled' ? book.themeId : 'grid';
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
    const surface = canvas.current!;
    const observer = new ResizeObserver(([{ contentRect: { width } }]) => {
      if (width > 0) setTarget(notebookTarget(width));
    });
    observer.observe(surface);
    return () => observer.disconnect();
  }, []);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const change = pending.current;
    if (!change) return;
    pending.current = null;
    const request = seq.current;
    writes.current = writes.current.then(async () => {
      if (syncEngine.getStatus().user?.id !== userId) return;
      try {
        await notes.saveCollageState(bookId, change);
        if (request === seq.current) {
          latestCommit.current = null;
          setOptimistic(null);
        }
      } catch {
        if (request === seq.current) {
          pending.current ??= change;
          onError();
        }
      }
    });
  }, [bookId, onError, userId]);

  const commit = useCallback((next: CollageState, debounce = false) => {
    seq.current++;
    pending.current = next;
    latestCommit.current = next;
    setOptimistic(next);
    clearTimeout(timer.current);
    if (debounce) timer.current = setTimeout(flush, collageAlgoConfig.saveDebounceMs);
    else flush();
  }, [flush]);

  useEffect(() => {
    if (!state || state === base || optimistic || hidden) return;
    const task = setTimeout(() => commit(state), 0);
    return () => clearTimeout(task);
  }, [base, commit, hidden, optimistic, state]);

  useEffect(() => {
    if (!hidden && !filter) lastVisible.current = visible.map(p => p.itemId);
  });
  useEffect(() => {
    const visited = counted.current;
    function invalidateWrites() {
      seq.current++;
    }
    function leave() {
      flush();
      if (syncEngine.getStatus().user?.id !== userId) return;
      const active = new Set(notes.getSnapshot().items.filter(item => item.bookId === bookId).map(item => item.id));
      const ids = lastVisible.current.filter(id => active.has(id) && !visited.has(id));
      for (const id of ids) visited.add(id);
      if (ids.length) void notes.recordItemSeen(ids).catch(onError);
    }
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
      invalidateWrites();
    };
  }, [bookId, flush, onError, userId]);

  useImperativeHandle(ref, () => ({
    place(item, point) {
      if (item.bookId !== bookId || syncEngine.getStatus().user?.id !== userId) return;
      const now = Date.now();
      const latest = latestCommit.current && state ? mergeCollageState(state, latestCommit.current) : latestCommit.current ?? state
        ?? openBookCollage(bookId, items, null, layoutSize, now, Math.random, target || 6);
      const occupied = latest.placements.filter(p => p.removedAt === null && p.itemId !== item.id);
      const position = point ?? notebookPoint(occupied, layoutSize, Math.random);
      commit(placeNewItemOnTop(latest, item.id, layoutSize, target || 6, now, Math.random, position));
    },
    dropPoint(clientX, clientY) {
      const rect = canvas.current?.getBoundingClientRect();
      if (!rect || !rect.width || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
      return bounded({ x: (clientX - rect.left) / rect.width - 0.5, y: ((clientY - rect.top) / rect.height - 0.5) * aspect });
    },
  }), [bookId, commit, items, state, target, userId]);

  /** 필터 중에는 화면의 임시 배치만 바꾸고 저장하지 않는다. */
  function apply(next: CollageState, debounce = false) {
    if (!filter) commit(next, debounce);
    else if (viewKey) setTrial({ key: viewKey, state: next });
  }

  function shuffle() {
    if (!view || !target) return;
    const now = Date.now();
    const shown = new Set(visible.map(p => p.itemId));
    const trimmed = { ...view, placements: view.placements.map(p => p.removedAt === null && !shown.has(p.itemId)
      ? { ...p, removedAt: now, updatedAt: Math.max(now, p.updatedAt + 1) } : p) };
    const { nextState, shook } = spillBookCollage(trimmed, pool, layoutSize, now, Math.random, target);
    apply(shook ? rearrangeBookCollage(trimmed, pool, layoutSize, now, Math.random) : nextState);
    setShuffles(value => value + 1);
  }

  function move(placement: Placement, point: Point2D) {
    const current = view?.placements.find(p => p.itemId === placement.itemId && p.removedAt === null);
    if (!view || !current || current.updatedAt !== placement.updatedAt || !byId.has(placement.itemId)) return;
    const now = Date.now();
    const moved = { ...current, ...point, pageSide: pageSide(point, aspect), z: Math.max(...visible.map(p => p.z)) + 1,
      updatedAt: Math.max(now, current.updatedAt + 1), touchedAt: now };
    apply({ ...view, placements: view.placements.map(p => p === current ? moved : p) }, true);
  }

  return <section id="nbSpread" className={styles.spread} hidden={hidden} aria-label="콜라주">
    <div className={styles.pageHead}>
      <span data-align-group={pool.length ? 'pageHead:center-y' : undefined}>{visible.length} / {pool.length} IN VIEW · {filter ? 'FILTERED' : 'RANDOM'}</span>
      {!!pool.length && <button id="nbShuffleBtn" type="button" onClick={shuffle}
        data-align-group="pageHead:center-y" disabled={!target}>↻ 다른 조각 섞기</button>}
    </div>
    <div className={styles.paper} data-paper={paper}>
      <div className={styles.canvas} ref={canvas}>
        <div key={shuffles} className={styles.pieces} data-shuffled={shuffles > 0}>
          {visible.map((placement, layer) => <Scrap key={placement.itemId} item={byId.get(placement.itemId)!} layer={layer}
            placement={placement} onMove={move} onOpen={(id, trigger) => {
              flush();
              counted.current.add(id);
              writes.current = writes.current.then(async () => {
                if (syncEngine.getStatus().user?.id !== userId) return;
                try {
                  await notes.recordItemSeen([id], { touchBookId: bookId });
                } catch {
                  counted.current.delete(id);
                  onError();
                }
              });
              onOpen(id, trigger);
            }} />)}
        </div>
        {!items.length && <p className={styles.empty}>{EMPTY_NOTEBOOK}</p>}
        {!hidden && filter && !pool.length && <NoMatches onClear={onClearFilter} />}
      </div>
    </div>
  </section>;
}
