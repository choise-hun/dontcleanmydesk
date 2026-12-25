import { expect, it } from 'vitest';

import type { Book, Item } from '@/data/notes';
import { contents, edition, issueNumbers } from './zine';

const book = (id: string, createdAt = 1) => ({ id, createdAt, deletedAt: null } as Book);
const item = (id: string, bookId = 'a') => ({ id, bookId, createdAt: 1, deletedAt: null } as Item);

it('활동순·기본 책상과 무관하게 생성·ID순으로 번호를 매기고 삭제·복원하면 재계산한다', () => {
  const shelf = [book('new', 2), book('b'), book('a'), { ...book('desk', 0), isDefault: true }];
  expect([...issueNumbers(shelf)]).toEqual([['a','01'],['b','02'],['new','03']]);
  shelf[2].deletedAt = 3;
  expect(issueNumbers(shelf).get('b')).toBe('01');
  shelf[2].deletedAt = null;
  expect(issueNumbers(shelf).get('b')).toBe('02');
  expect(issueNumbers(Array.from({length:100},(_,i) => book(String(i),i))).get('99')).toBe('100');
});

it('목차 순번은 노트별로 계산하고 이동·삭제 뒤에도 원래 정렬을 바꾸지 않는다', () => {
  const rows = [item('c'), item('b','desk'), item('a')];
  expect(contents(rows).pages.get('c')).toBe('002');
  expect(contents(rows).pages.get('b')).toBe('001');
  expect(rows[0].id).toBe('c');
  rows[2].bookId = 'desk';
  expect(contents(rows).pages.get('c')).toBe('001');
  expect(contents(rows).pages.get('b')).toBe('002');
  rows[2].deletedAt = 2;
  expect(contents(rows).pages.get('b')).toBe('001');
  expect(contents(rows).caption(book('a'))).toContain('1조각 · 모눈');
  expect(edition(new Date(2026, 11, 1).getTime())).toBe('편집부 // 2026 겨울');
});
