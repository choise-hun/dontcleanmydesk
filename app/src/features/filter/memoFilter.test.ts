import { describe, expect, it } from 'vitest';

import type { Attachment, Item } from '@/data/notes';

import { buildMemoIndex, effectiveFilter, EMPTY_FILTER, filterCount, filterKey, matchMemos, type MemoFilter } from './memoFilter';

const item = (id: string, patch: Partial<Item> = {}): Item => ({
  id, bookId: 'book', type: 'text', typeLocked: false, title: null, content: id, sourceUrl: null, linkMeta: null,
  thumbnailLocalUri: null, thumbnailRemoteKey: null, thumbnailSource: 'og', tags: [], color: '', lastSeenAt: null,
  seenCount: 0, embedding: null, createdAt: 0, updatedAt: 0, deletedAt: null, ...patch,
});
const attachment = (itemId: string, kind: Attachment['kind'], deletedAt: number | null = null): Attachment => ({
  id: `${itemId}-${kind}`, itemId, kind, mimeType: '', localUri: null, remoteKey: null, bytes: 1, width: null,
  height: null, durationMs: null, uploadState: 'local', createdAt: 0, updatedAt: 0, deletedAt,
});
const find = (items: Item[], filter: Partial<MemoFilter>, attachments: Attachment[] = []) =>
  matchMemos(buildMemoIndex(items, attachments), { ...EMPTY_FILTER, ...filter }).map((row) => row.id);

describe('WP-6-1 memo filter', () => {
  it('U-6-01 태그 OR, 유형 OR, 서로 AND이며 입력 순서를 지킨다', () => {
    const items = [
      item('c', { tags: ['b'], type: 'link', sourceUrl: 'https://x.test' }),
      item('a', { tags: ['a'] }),
      item('n', { type: 'image' }),
      item('gone', { tags: ['a'], deletedAt: 1 }),
    ];
    expect(find(items, {})).toEqual(['c', 'a', 'n']);
    expect(find(items, { tags: ['a', 'b'] })).toEqual(['c', 'a']);
    expect(find(items, { types: ['text', 'image'] })).toEqual(['a', 'n']);
    expect(find(items, { tags: ['a', 'b'], types: ['link'] })).toEqual(['c']);
    expect(find(items, { tags: ['a', 'b'], types: ['link'], query: 'zzz' })).toEqual([]);
  });

  it('U-6-02 유형은 메모에 들어 있는 것 기준이다', () => {
    const items = [
      item('photoText', { type: 'image' }),
      item('youtube', { type: 'video', sourceUrl: 'https://youtu.be/abc' }),
      item('card', { content: '글\n![[link:https://example.com/a]]' }),
      item('plain'),
      item('deletedMedia'),
    ];
    const media = [attachment('photoText', 'image'), attachment('deletedMedia', 'music', 1)];
    expect(find(items, { types: ['text'] }, media)).toEqual(['card', 'plain', 'deletedMedia']);
    expect(find(items, { types: ['image'] }, media)).toEqual(['photoText']);
    expect(find(items, { types: ['video'] }, media)).toEqual(['youtube']);
    expect(find(items, { types: ['link'] }, media)).toEqual(['youtube', 'card']);
    expect(find(items, { types: ['music'] }, media)).toEqual([]);
  });

  it('U-6-03 NFC·대소문자를 맞추고 낱말은 모두 포함, 정규식 문자는 글자 그대로 찾는다', () => {
    const items = [
      item('nfd', { title: '제주 사진'.normalize('NFD') }),
      item('upper', { content: 'Hello World', tags: ['여행'] }),
      item('symbols', { content: '값 .*[ 그대로' }),
      item('meta', { linkMeta: { title: 'Kotlin Guide' }, sourceUrl: 'https://kotlinlang.org/docs' }),
    ];
    expect(find(items, { query: '제주' })).toEqual(['nfd']);
    expect(find(items, { query: ' world  HELLO ' })).toEqual(['upper']);
    expect(find(items, { query: 'hello 없음' })).toEqual([]);
    expect(find(items, { query: '#여행' })).toEqual(['upper']);
    expect(find(items, { query: '.*[' })).toEqual(['symbols']);
    expect(find(items, { query: 'guide kotlinlang' })).toEqual(['meta']);
  });

  it('U-6-04 파일 토큰과 화면에 없는 링크 설명은 찾지 않는다', () => {
    const items = [
      item('file', { content: '![[0192aaaa-bbbb-cccc]]' }),
      item('desc', { content: '![[link:https://example.com/card]]', linkMeta: { description: '숨은설명', siteName: '숨은사이트' } }),
    ];
    expect(find(items, { query: 'bbbb' })).toEqual([]);
    expect(find(items, { query: '숨은' })).toEqual([]);
    expect(find(items, { query: 'example.com/card' })).toEqual(['desc']);
  });

  it('U-6-05 범위에서 사라진 태그·유형은 조건에서 뺀다', () => {
    const filter: MemoFilter = { query: '', types: ['text', 'video'], tags: ['a', '없음'] };
    const active = effectiveFilter(filter, ['text', 'image'], ['a']);
    expect(active).toEqual({ query: '', types: ['text'], tags: ['a'] });
    expect([filterCount(filter), filterCount(active)]).toEqual([4, 2]);
    expect(filterCount({ ...EMPTY_FILTER, query: '  ' })).toBe(0);
    expect(filterCount({ ...EMPTY_FILTER, query: '말' })).toBe(1);
  });

  it('U-6-06 고른 순서가 달라도 같은 key다', () => {
    expect(filterKey({ query: 'A ', types: ['link', 'text'], tags: ['b', 'a'] }))
      .toBe(filterKey({ query: 'a', types: ['text', 'link'], tags: ['a', 'b'] }));
    expect(filterKey({ ...EMPTY_FILTER, tags: ['a'] })).not.toBe(filterKey({ ...EMPTY_FILTER, tags: ['b'] }));
  });
});
