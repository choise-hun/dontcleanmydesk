import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import IconButton from '@/ui/IconButton.web';
// @ts-expect-error Expo web CSS Module import
import rawStyles from './filter.module.css';
import { filterConfig, MEMO_TYPE_LABELS, toggled } from './memoFilter';
import { type MemoFilterState, useMemoFilter } from './useMemoFilter';

const styles = rawStyles as Record<string, string>;

export { useMemoFilter };

export function FilterToggle({ id, barId, badgeId, open, count, disabled, group, onClick }: {
  id: string; barId: string; badgeId: string; open: boolean; count: number;
  disabled?: boolean; group: string; onClick(): void;
}) {
  return <span className={styles.toggle}>
    <IconButton id={id} icon="search" label={count ? `검색·필터, ${count}개 적용` : '검색·필터'} group={group}
      ariaExpanded={open} ariaControls={barId} disabled={disabled} onClick={onClick} />
    {count > 0 && <span id={badgeId} className={styles.badge} aria-hidden="true">{count}</span>}
  </span>;
}

export default function MemoFilterBar({ idPrefix, state, focusOnMount }: {
  idPrefix: 'all' | 'nb'; state: MemoFilterState; focusOnMount?: boolean;
}) {
  const { filter, types, tags, count, matched, change } = state;
  const input = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const pressed = useRef<'back' | 'forward' | null>(null);
  const [edge, setEdge] = useState({ back: false, forward: false });
  const hasChips = types.length > 0 || tags.length > 0;
  const group = `${idPrefix}Rail:center-y`;
  const searchGroup = `${idPrefix}Search:center-y`;

  useLayoutEffect(() => {
    if (focusOnMount) input.current?.focus();
  }, [focusOnMount]);

  const measure = useCallback(() => {
    const rail = scroller.current;
    if (!rail) return;
    const back = rail.scrollLeft > 1;
    const forward = rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 1;
    setEdge((prev) => prev.back === back && prev.forward === forward ? prev : { back, forward });
  }, []);
  useLayoutEffect(() => {
    measure();
    const rail = scroller.current;
    if (!rail) return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [measure, types, tags]);
  // 누르던 이동 버튼이 끝에 닿아 사라지면 포커스를 반대쪽 버튼으로 넘긴다.
  useLayoutEffect(() => {
    const direction = pressed.current;
    if (!direction || edge[direction]) return;
    pressed.current = null;
    if (document.activeElement === document.body || document.activeElement?.tagName === 'DIALOG') {
      document.getElementById(`${idPrefix}Rail${direction === 'back' ? 'Forward' : 'Back'}`)?.focus();
    }
  }, [edge, idPrefix]);

  function move(direction: 'back' | 'forward') {
    const rail = scroller.current;
    if (!rail) return;
    pressed.current = direction;
    rail.scrollBy({ left: Math.round(rail.clientWidth * 0.7) * (direction === 'back' ? -1 : 1) });
    measure();
  }

  return <div id={`${idPrefix}FilterBar`} className={styles.bar} role="search" aria-label="메모 검색·필터">
    <div className={styles.searchRow}>
      <svg aria-hidden="true" data-align-group={searchGroup} width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
        <path d="M17 10a7 7 0 11-14 0 7 7 0 0114 0M15 15l6 6" />
      </svg>
      <input ref={input} id={`${idPrefix}Search`} data-align-group={searchGroup} type="text" inputMode="search"
        enterKeyHint="search" autoComplete="off" maxLength={filterConfig.queryMaxLength} aria-label="메모 검색"
        placeholder="메모·태그 검색" value={filter.query}
        onChange={(event) => change({ ...filter, query: event.target.value })} />
      <span id={`${idPrefix}FilterStatus`} role="status" data-align-group={searchGroup}>
        {count ? `${matched.length}개 찾음` : ''}
      </span>
      {filter.query && <IconButton id={`${idPrefix}SearchClear`} icon="close" label="검색어 지우기" group={searchGroup}
        onClick={() => { change({ ...filter, query: '' }); input.current?.focus(); }} />}
    </div>
    {hasChips && <div className={styles.rail}>
      <div ref={scroller} className={styles.chips} onScroll={measure}>
        <button type="button" data-align-group={group} aria-pressed={!filter.types.length && !filter.tags.length}
          onClick={() => change({ ...filter, types: [], tags: [] })}>전체</button>
        {types.length > 0 && <div className={styles.group} role="group" aria-label="유형 필터">
          {MEMO_TYPE_LABELS.filter(({ type }) => types.includes(type)).map(({ type, label }) =>
            <button type="button" key={type} data-align-group={group} aria-pressed={filter.types.includes(type)}
              onClick={() => change({ ...filter, types: toggled(filter.types, type) })}>{label}</button>)}
        </div>}
        {tags.length > 0 && <div className={styles.group} role="group" aria-label="태그 필터">
          {tags.map((tag) => <button type="button" key={tag} title={`#${tag}`} data-align-group={group}
            data-layout-ignore="G3: 긴 태그는 한 줄 말줄임, 전체 이름은 title"
            aria-pressed={filter.tags.includes(tag)}
            onClick={() => change({ ...filter, tags: toggled(filter.tags, tag) })}>#{tag}</button>)}
        </div>}
      </div>
      {edge.back && <span className={`${styles.arrow} ${styles.back}`}>
        <IconButton id={`${idPrefix}RailBack`} icon="back" label="이전 필터 보기" onClick={() => move('back')} />
      </span>}
      {edge.forward && <span className={`${styles.arrow} ${styles.forward}`}>
        <IconButton id={`${idPrefix}RailForward`} icon="forward" label="다음 필터 보기" onClick={() => move('forward')} />
      </span>}
    </div>}
  </div>;
}
