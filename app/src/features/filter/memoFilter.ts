// 전체 메모·노트 안에서 함께 쓰는 순수 필터(WP-6). DOM·React·시계를 쓰지 않는다.
import { type Attachment, extractLinkCards, type Item, type ItemType } from '@/data/notes';

export interface MemoFilter { query: string; types: readonly ItemType[]; tags: readonly string[] }
export interface MemoIndexEntry { item: Item; text: string; kinds: ReadonlySet<ItemType> }

export const EMPTY_FILTER: MemoFilter = { query: '', types: [], tags: [] };
export const MEMO_TYPE_LABELS: readonly { type: ItemType; label: string }[] = [
  { type: 'text', label: '글' },
  { type: 'image', label: '이미지' },
  { type: 'video', label: '동영상' },
  { type: 'music', label: '오디오' },
  { type: 'link', label: '링크' },
];
export const filterConfig = { queryDelayMs: 150, queryMaxLength: 80 } as const;

const normalize = (value: string) => value.normalize('NFC').toLowerCase();
const words = (query: string) => normalize(query).split(/\s+/).filter(Boolean);

/** 메모에 실제로 들어 있는 유형(Q-41). `글`은 첫 블록 유형이 text일 때만 남는다. */
export function memoKinds(item: Item, attachmentKinds: ReadonlySet<ItemType> | undefined): ReadonlySet<ItemType> {
  const kinds = new Set<ItemType>(attachmentKinds);
  kinds.add(item.type);
  if (item.sourceUrl || extractLinkCards(item.content).length) kinds.add('link');
  return kinds;
}

export function buildMemoIndex(items: readonly Item[], attachments: readonly Attachment[]): MemoIndexEntry[] {
  const media = new Map<string, Set<ItemType>>();
  for (const attachment of attachments) {
    if (attachment.deletedAt != null) continue;
    const kinds = media.get(attachment.itemId) ?? new Set<ItemType>();
    kinds.add(attachment.kind);
    media.set(attachment.itemId, kinds);
  }
  return items.filter((item) => item.deletedAt == null).map((item) => ({
    item,
    kinds: memoKinds(item, media.get(item.id)),
    text: normalize([
      item.title ?? '',
      item.linkMeta?.title ?? '',
      // 파일 토큰은 지우고 링크 카드는 주소만 남긴다.
      item.content.replace(/!\[\[link:(.*?)\]\]/g, ' $1 ').replace(/!\[\[[^\]]*\]\]/g, ' '),
      item.sourceUrl ?? '',
      ...item.tags.map((tag) => `#${tag}`),
    ].join('\n')),
  }));
}

/** 지금 고를 수 없는 유형·태그를 조건에서 뺀다. 보이지 않는 조건에 갇히지 않게 한다. */
export function effectiveFilter(filter: MemoFilter, types: readonly ItemType[], tags: readonly string[]): MemoFilter {
  return {
    query: filter.query,
    types: filter.types.filter((type) => types.includes(type)),
    tags: filter.tags.filter((tag) => tags.includes(tag)),
  };
}

/** 유형끼리·태그끼리는 OR, 유형·태그·낱말 사이는 AND. 입력 순서를 유지한다. */
export function matchMemos(index: readonly MemoIndexEntry[], filter: MemoFilter): Item[] {
  const needles = words(filter.query);
  return index.filter(({ item, text, kinds }) =>
    (!filter.types.length || filter.types.some((type) => kinds.has(type)))
    && (!filter.tags.length || filter.tags.some((tag) => item.tags.includes(tag)))
    && needles.every((word) => text.includes(word)),
  ).map((entry) => entry.item);
}

export function filterCount(filter: MemoFilter): number {
  return filter.types.length + filter.tags.length + (filter.query.trim() ? 1 : 0);
}

export function filterKey(filter: MemoFilter): string {
  return JSON.stringify([words(filter.query), [...filter.types].sort(), [...filter.tags].sort()]);
}

export function toggled<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}
