import { describe, expect, it } from 'vitest';

import { NotesError } from '@/data/notes';

import {
  applyMarkdown, buildUpdate, contentOffset, type EditorBase, errorMessage, insertTokens, isExplicitDraftDirty, joinContentTokens,
  moveToken, parseInline, parseSegment, removeToken, restoreToken, splitContentTokens, toLinkHref,
} from './editorText';

const base: EditorBase = { title: null, content: '본문', tags: ['a'], bookId: 'b1' };
const draft = { title: '', content: '본문', tags: ['a'], bookId: 'b1' };

describe('본문 토큰', () => {
  it.each([
    '', '글만', '![[a1]]', '앞\n![[a1]]\n\n뒤 ', '![[a1]]![[link:https://x.com/a]b]]끝', '모르는 ![[무엇:이든]] ![[]] 토큰',
    '닫히지 않은 ![[a1] 과 [[x]]', '\r\n윈도 줄\r\n![[a1]]\r\n', '<b>태그</b>&amp; **굵게** 👩‍👩‍👧 가',
  ])('나눴다 이으면 글자 하나 바뀌지 않는다: %j', (content) => {
    const { texts, tokens } = splitContentTokens(content);
    expect(texts).toHaveLength(tokens.length + 1);
    expect(joinContentTokens(texts, tokens)).toBe(content);
  });

  it('링크 카드의 주소는 닫는 대괄호 두 개까지 한 덩어리다', () => {
    expect(splitContentTokens('![[link:https://x.com/a]b]]끝')).toEqual({ texts: ['', '끝'], tokens: ['link:https://x.com/a]b'] });
  });

  it('글 조각의 커서를 전체 본문 위치로 바꾸고 조각 길이를 넘지 않는다', () => {
    const parts = splitContentTokens('앞\n![[a1]]\n뒤쪽');
    expect(contentOffset(parts, 0, 1)).toBe(1);
    expect(contentOffset(parts, 1, 2)).toBe('앞\n![[a1]]\n뒤'.length);
    expect(contentOffset(parts, 9, Infinity)).toBe('앞\n![[a1]]\n뒤쪽'.length);
  });

  it('블록은 한 줄을 차지하게 넣는다', () => {
    expect(insertTokens('', 0, ['x'])).toBe('![[x]]');
    expect(insertTokens('앞뒤', 1, ['x', 'y'])).toBe('앞\n![[x]]\n![[y]]\n뒤');
    expect(insertTokens('앞\n\n뒤', 2, ['x'])).toBe('앞\n![[x]]\n뒤');
    expect(insertTokens('앞', 99, ['x'])).toBe('앞\n![[x]]');
  });

  it.each(['앞\n![[a]]\n뒤', '![[a]]', '앞![[a]]뒤', '![[b]]\n가\n![[a]]\n나\n![[c]]'])('뺐다가 되돌리면 원래 본문이다: %j', (content) => {
    const parts = splitContentTokens(content);
    const { content: without, removed } = removeToken(parts, parts.tokens.indexOf('a'));
    expect(without).not.toContain('![[a]]');
    expect(restoreToken(splitContentTokens(without), removed)).toBe(content);
  });

  it('순서를 바꿔도 글은 제자리다', () => {
    expect(moveToken(splitContentTokens('1![[a]]2![[b]]3'), 0, 1)).toBe('1![[b]]2![[a]]3');
  });
});

describe('서식', () => {
  it('고른 글을 감싸고 선택을 유지한다', () => {
    expect(applyMarkdown('가나다', 1, 2, 'bold')).toEqual({ next: '가**나**다', selStart: 3, selEnd: 4 });
    expect(applyMarkdown('', 0, 0, 'italic')).toEqual({ next: '**', selStart: 1, selEnd: 1 });
  });

  it('고른 줄 전체에 목록 기호를 붙인다', () => {
    expect(applyMarkdown('가\n나\n다', 2, 5, 'ol').next).toBe('가\n1. 나\n2. 다');
    expect(applyMarkdown('가\n나', 0, 0, 'ul').next).toBe('- 가\n나');
  });

  it('미리보기는 목록을 묶고, 블록 옆 줄바꿈을 그리지 않고, HTML을 글자로 둔다', () => {
    const { texts } = splitContentTokens('- 가\n- 나\n1. 다\n\n<b>x</b>\n![[a]]\n끝');
    expect(parseSegment(texts, 0)).toEqual([
      { kind: 'ul', lines: ['가', '나'] }, { kind: 'ol', lines: ['다'] }, { kind: 'p', lines: [''] }, { kind: 'p', lines: ['<b>x</b>'] },
    ]);
    expect(parseSegment(texts, 1)).toEqual([{ kind: 'p', lines: ['끝'] }]);
    expect(parseSegment(['\n', ''], 0)).toEqual([]);
    expect(parseInline('가 **나** *다*<i>')).toEqual([
      { text: '가 ', mark: null }, { text: '나', mark: 'bold' }, { text: ' ', mark: null }, { text: '다', mark: 'italic' }, { text: '<i>', mark: null },
    ]);
  });
});

describe('저장할 내용', () => {
  it('고치지 않았으면 저장하지 않는다. 줄바꿈 모양만 다른 옛 본문도 그대로 둔다', () => {
    expect(buildUpdate(draft, base)).toBeNull();
    expect(buildUpdate({ ...draft, content: '가\r\n나' }, { ...base, content: '가\r\n나' })).toBeNull();
    expect(buildUpdate({ ...draft, content: '가\r\n나' }, { ...base, content: '가\n나' })).toBeNull();
    expect(isExplicitDraftDirty(draft, base, '')).toBe(false);
    expect(isExplicitDraftDirty(draft, base, '확정 안 한 태그')).toBe(true);
  });

  it('고친 칸만 처음 본 값과 함께 담는다', () => {
    expect(buildUpdate({ ...draft, title: '새 제목', tags: [] }, base))
      .toEqual({ base: { title: null, tags: ['a'] }, patch: { title: '새 제목', tags: [] } });
    expect(buildUpdate({ ...draft, content: '새 글', bookId: 'b2' }, base))
      .toEqual({ base: { content: '본문', bookId: 'b1' }, patch: { content: '새 글', bookId: 'b2' } });
  });

  it('링크는 http·https만 받고 대괄호를 바꿔 담는다', () => {
    expect(toLinkHref(' https://x.com/a[1] ')).toBe('https://x.com/a%5B1%5D');
    for (const bad of ['', 'x.com', 'javascript:alert(1)', 'file:///etc/passwd', 'intent://x']) expect(toLinkHref(bad)).toBeNull();
  });

  it('충돌·없는 메모·없는 노트를 구분한다', () => {
    expect(errorMessage(new NotesError('invalid', 'editor_conflict'))).toMatchObject({ conflict: true });
    expect(errorMessage(new NotesError('invalid', 'item_unavailable'))).toMatchObject({ missing: true });
    expect(errorMessage(new NotesError('book_unavailable'))).toMatchObject({ bookMissing: true });
    expect(errorMessage(new Error('x')).message).toContain('저장하지 못했어요');
  });
});
