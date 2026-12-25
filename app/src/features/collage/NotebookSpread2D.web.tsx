import { type PointerEvent, type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';

import { clamp } from '@/core/random';
import { displayTitle, extractLinkCards, isValidLinkUrl, type Book, type CollageState, type Item, type Placement } from '@/data/notes';
import type { Point2D } from '@/desk/preview/collageLayout';
import { useFileUrl } from '@/platform/media.web';
import { collageAlgoConfig } from './collageAlgo';
import { aspect, EMPTY_NOTEBOOK, type SpreadFilter, useNotebookSpread } from './useNotebookSpread';
// @ts-expect-error Expo web CSS module
import rawStyles from './collage2d.module.css';

const styles = rawStyles as Record<string, string>;
const pieceGeometry = {
  text: { width: 'clamp(118px, 18vw, 194px)', verticalMargin: 46 },
  link: { width: 'clamp(134px, 19vw, 208px)', verticalMargin: 58 },
  media: { width: 'clamp(108px, 16vw, 176px)', verticalMargin: 90 },
  imageMargin: 45,
};

function subscribeLeave(leave: () => void) {
  window.addEventListener('pagehide', leave);
  return () => window.removeEventListener('pagehide', leave);
}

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

function Scrap({ page, item, placement, layer, onOpen, onMove }: {
  page: string; item: Item; placement: Placement; layer: number;
  onOpen: (id: string, trigger: HTMLButtonElement) => void;
  onMove: (placement: Placement, point: Point2D) => void;
}) {
  const gesture = useRef<Gesture | null>(null);
  const preventClick = useRef(false);
  const [drag, setDrag] = useState<Point2D | null>(null);
  const [focused, setFocused] = useState(false);
  const caption = `fig. ${String(layer + 1).padStart(2, '0')} p.${page}`;
  const [failed, setFailed] = useState<string | null>(null);
  const kind = item.type === 'text' || item.type === 'link' ? item.type : 'media';
  // 글 조각은 글자만 그리되, 링크 대표 이미지(FR-THM-05)와 사용자가 직접 고른 썸네일은 보인다(FR-THM-06, DEF-030).
  const source = useFileUrl(kind === 'media' || item.type === 'link' || item.thumbnailSource === 'user' ? item.thumbnailLocalUri : null);
  const image = source === failed ? null : source;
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
      {image ? <img src={image} onError={() => setFailed(image)} alt="" draggable={false} />
        : { text: '', link: '', image: '이미지', video: '동영상', music: '오디오' }[item.type]}
    </span>}
    <span className={styles.caption}>{caption}</span>
    {domain && <span className={styles.domain}>{domain}</span>}
    <span className={styles.scrapTitle}>{label}</span>
  </button>;
}

export default function NotebookSpread2D({ ref, issue, pages, book, items, stored, hidden, userId, filter, onClearFilter, onOpen, onError }: {
  issue: string | undefined; pages: ReadonlyMap<string, string>;
  ref?: Ref<NotebookSpreadHandle>; book: Book; items: readonly Item[]; stored: CollageState | null;
  hidden: boolean; userId?: string;
  filter: SpreadFilter | null; onClearFilter: () => void;
  onOpen: (id: string, trigger: HTMLButtonElement) => void; onError: () => void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const { target, visible, byId, pool, shuffles, setWidth, place, shuffle, move, markOpened } = useNotebookSpread({
    bookId: book.id, items, stored, hidden, userId, filter, onError, subscribeLeave,
  });
  const paper = book.themeId === 'plain' || book.themeId === 'ruled' ? book.themeId : 'grid';

  useEffect(() => {
    const surface = canvas.current!;
    const observer = new ResizeObserver(([{ contentRect: { width } }]) => setWidth(width));
    observer.observe(surface);
    return () => observer.disconnect();
  }, [setWidth]);

  useImperativeHandle(ref, () => ({
    place,
    dropPoint(clientX, clientY) {
      const rect = canvas.current?.getBoundingClientRect();
      if (!rect || !rect.width || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
      return bounded({ x: (clientX - rect.left) / rect.width - 0.5, y: ((clientY - rect.top) / rect.height - 0.5) * aspect });
    },
  }));

  return <section id="nbSpread" className={styles.spread} hidden={hidden} aria-label="콜라주">
    <div className={styles.pageHead}>
      <span data-align-group={pool.length ? 'pageHead:center-y' : undefined}>{visible.length} / {pool.length} IN VIEW · {filter ? 'FILTERED' : 'RANDOM'}</span>
      {!!pool.length && <button id="nbShuffleBtn" type="button" onClick={shuffle}
        data-align-group="pageHead:center-y" disabled={!target}>다음 장 넘기기</button>}
    </div>
    <div className={styles.paper} data-paper={paper}>
      <footer className={styles.folios} aria-hidden="true">
        {['01', '02'].map(side => <div key={side}>
          <span>DON’T CLEAN MY DESK{issue && ` — No.${issue}`}</span><b>{side}</b>
        </div>)}
      </footer>
      <span id="nbFold" aria-hidden="true" className={styles.fold} />
      <div className={styles.canvas} ref={canvas}>
        <div key={shuffles} className={styles.pieces} data-shuffled={shuffles > 0}>
          {visible.map((placement, layer) => <Scrap key={placement.itemId} page={pages.get(placement.itemId)!} item={byId.get(placement.itemId)!} layer={layer}
            placement={placement} onMove={move} onOpen={(id, trigger) => {
              markOpened(id);
              onOpen(id, trigger);
            }} />)}
        </div>
        {!items.length && <p className={styles.empty}>{EMPTY_NOTEBOOK}</p>}
        {!hidden && filter && !pool.length && <NoMatches onClear={onClearFilter} />}
      </div>
    </div>
  </section>;
}
