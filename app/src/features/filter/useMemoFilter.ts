import { useEffect, useMemo, useRef, useState } from 'react';

import { type Attachment, type Item, type ItemType, rankTags } from '@/data/notes';

import {
  buildMemoIndex, effectiveFilter, EMPTY_FILTER, filterConfig, filterCount, filterKey, matchMemos, MEMO_TYPE_LABELS,
  type MemoFilter,
} from './memoFilter';

export interface MemoFilterState {
  filter: MemoFilter;
  types: readonly ItemType[];
  tags: readonly string[];
  matched: readonly Item[];
  matchedIds: ReadonlySet<string>;
  count: number;
  key: string;
  change(next: MemoFilter): void;
  clear(): void;
}

export function useMemoFilter(items: readonly Item[], attachments: readonly Attachment[]): MemoFilterState {
  const [draft, setDraft] = useState<MemoFilter>(EMPTY_FILTER);
  const [applied, setApplied] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const index = useMemo(() => buildMemoIndex(items, attachments), [items, attachments]);
  const tags = useMemo(() => rankTags(items).map(({ tag }) => tag), [items]);
  // 유형이 한 가지뿐이면 고를 것이 없다(D6). 조건에도 남기지 않는다.
  const types = useMemo(() => {
    const present = MEMO_TYPE_LABELS.map(({ type }) => type).filter((type) => index.some((entry) => entry.kinds.has(type)));
    return present.length > 1 ? present : [];
  }, [index]);
  const result = useMemo(() => {
    const active = effectiveFilter({ ...draft, query: applied }, types, tags);
    const matched = matchMemos(index, active);
    return {
      filter: { ...effectiveFilter(draft, types, tags) },
      matched,
      matchedIds: new Set(matched.map((item) => item.id)),
      count: filterCount(active),
      key: filterKey(active),
    };
  }, [index, draft, applied, types, tags]);

  // 마지막 사용처가 사라진 조건은 같은 태그·유형이 다시 생겨도 복원하지 않는다(D7).
  if (result.filter.tags.length !== draft.tags.length || result.filter.types.length !== draft.types.length) {
    setDraft(result.filter);
  }

  function change(next: MemoFilter) {
    clearTimeout(timer.current);
    setDraft(next);
    if (!next.query.trim()) setApplied('');
    else timer.current = setTimeout(() => setApplied(next.query), filterConfig.queryDelayMs);
  }
  function clear() {
    change(EMPTY_FILTER);
  }

  return { ...result, types, tags, change, clear };
}
