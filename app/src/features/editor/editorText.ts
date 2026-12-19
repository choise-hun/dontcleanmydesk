// 메모 본문·편집 규칙의 순수 함수. 웹·앱 편집 화면이 함께 쓴다(WP-7-3). DOM·네이티브 모듈을 쓰지 않는다.
import { type EditorPatch, isValidLinkUrl, LIMITS, NotesError } from '@/data/notes';

const DAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;
export const LIMIT_NOTICE = '첨부는 10개까지예요.';
export const RESTORE_LIMIT_NOTICE = '첨부는 10개까지예요. 다른 첨부를 뺀 뒤 되돌려 주세요.';
export const LINK_PREFIX = 'link:';
export const LINK_HINT = 'http 또는 https 주소를 넣어 주세요';

export type FormatKind = 'bold' | 'italic' | 'ul' | 'ol';

export interface EditorDraft { title: string; content: string; tags: string[]; bookId: string }
export interface EditorBase { title: string | null; content: string; tags: string[]; bookId: string }

export function formatFullDate(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 ${DAYS[date.getDay()]}요일`;
}

export function formatDuration(ms: number | null): string {
  if (ms == null || ms < 0) return '';
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function isSafeHttpUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function linkDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** 입력한 주소를 링크 카드에 넣을 수 있는 모양으로 바꾼다. 쓸 수 없으면 null. */
export function toLinkHref(raw: string): string | null {
  try {
    const href = new URL(raw.trim()).href.replace(/\[/g, '%5B').replace(/\]/g, '%5D');
    return isValidLinkUrl(href) ? href : null;
  } catch {
    return null;
  }
}

export interface ContentParts { texts: string[]; tokens: string[] }

export function splitContentTokens(content: string): ContentParts {
  const texts: string[] = [];
  const tokens: string[] = [];
  // 링크 카드(`link:<url>`)는 `]]` 까지 읽어 저장소 extractBlocks 와 같은 경계로 나눈다.
  const regex = /!\[\[(link:.*?|[^\]]*)\]\]/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    texts.push(content.slice(last, match.index));
    tokens.push(match[1]);
    last = match.index + match[0].length;
  }
  texts.push(content.slice(last));
  return { texts, tokens };
}

export function joinContentTokens(texts: readonly string[], tokens: readonly string[]): string {
  let out = texts[0] ?? '';
  for (let i = 0; i < tokens.length; i++) {
    out += `![[${tokens[i]}]]${texts[i + 1] ?? ''}`;
  }
  return out;
}

/** `index`번째 글 조각의 `cursor` 위치를 전체 본문 위치로 바꾼다. */
export function contentOffset({ texts, tokens }: ContentParts, index: number, cursor: number): number {
  const segment = Math.min(index, texts.length - 1);
  let offset = 0;
  for (let i = 0; i < segment; i++) offset += texts[i].length + tokens[i].length + 5;
  return offset + Math.min(cursor, texts[segment].length);
}

/** 블록은 한 줄을 차지한다. 앞뒤 글이 붙어 있으면 줄바꿈을 넣는다. */
export function insertTokens(content: string, at: number, tokens: readonly string[]): string {
  const point = Math.min(Math.max(0, at), content.length);
  const before = content.slice(0, point);
  const after = content.slice(point);
  return `${before}${before && !before.endsWith('\n') ? '\n' : ''}${tokens.map((token) => `![[${token}]]`).join('\n')}`
    + `${after && !after.startsWith('\n') ? '\n' : ''}${after}`;
}

/** 뺀 블록의 자리. ordinal은 뺀 블록의 순번이며, 그 번호의 글 조각 바로 뒤에 보인다. */
export interface RemovedBlock { token: string; ordinal: number; offset: number; trimmed: boolean }

export function removeToken({ texts, tokens }: ContentParts, index: number): { content: string; removed: RemovedBlock } {
  // 빈 줄이 두 겹이 되지 않게 앞 조각이 줄바꿈으로 끝나면 뒤 조각의 첫 줄바꿈을 하나 덜어 낸다.
  const trimmed = texts[index].endsWith('\n') && texts[index + 1].startsWith('\n');
  const tail = trimmed ? texts[index + 1].slice(1) : texts[index + 1];
  return {
    content: joinContentTokens(
      [...texts.slice(0, index), texts[index] + tail, ...texts.slice(index + 2)], tokens.filter((_, i) => i !== index)),
    removed: { token: tokens[index], ordinal: index, offset: texts[index].length, trimmed },
  };
}

/** 합쳐진 글을 뺀 자리에서 다시 둘로 갈라 블록을 되돌린다(앞뒤 글 사이 원래 위치 유지). */
export function restoreToken({ texts, tokens }: ContentParts, { token, ordinal, offset, trimmed }: RemovedBlock): string {
  const at = Math.min(ordinal, tokens.length);
  const merged = texts[at] ?? '';
  const cut = Math.min(offset, merged.length);
  return joinContentTokens(
    [...texts.slice(0, at), merged.slice(0, cut), `${trimmed ? '\n' : ''}${merged.slice(cut)}`, ...texts.slice(at + 1)],
    [...tokens.slice(0, at), token, ...tokens.slice(at)]);
}

export function moveToken({ texts, tokens }: ContentParts, index: number, delta: -1 | 1): string {
  const next = tokens.slice();
  [next[index], next[index + delta]] = [next[index + delta], next[index]];
  return joinContentTokens(texts, next);
}

export function applyMarkdown(value: string, start: number, end: number, kind: FormatKind): { next: string; selStart: number; selEnd: number } {
  if (kind === 'bold' || kind === 'italic') {
    const mark = kind === 'bold' ? '**' : '*';
    const selected = value.slice(start, end);
    const next = `${value.slice(0, start)}${mark}${selected}${mark}${value.slice(end)}`;
    return { next, selStart: start + mark.length, selEnd: end + mark.length };
  }
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEndIndex = value.indexOf('\n', end);
  const lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;
  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  const prefixed = lines.map((line, idx) => `${kind === 'ul' ? '- ' : `${idx + 1}. `}${line}`).join('\n');
  const next = `${value.slice(0, lineStart)}${prefixed}${value.slice(lineEnd)}`;
  return { next, selStart: lineStart, selEnd: lineStart + prefixed.length };
}

export interface InlineRun { text: string; mark: 'bold' | 'italic' | null }

export function parseInline(line: string): InlineRun[] {
  return line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).flatMap((text, index): InlineRun[] => {
    if (index % 2 === 0) return text ? [{ text, mark: null }] : [];
    return text.startsWith('**') ? [{ text: text.slice(2, -2), mark: 'bold' }] : [{ text: text.slice(1, -1), mark: 'italic' }];
  });
}

export interface MarkdownBlock { kind: 'p' | 'ul' | 'ol'; lines: string[] }

/** 미리보기용으로 `index`번째 글 조각을 문단과 목록으로 나눈다. HTML은 해석하지 않고 글자로 둔다. */
export function parseSegment(texts: readonly string[], index: number): MarkdownBlock[] {
  // 글 조각과 블록 사이의 줄바꿈은 블록 경계이므로 빈 줄로 그리지 않는다(D-V5).
  let segment = texts[index].replace(/\r\n?/g, '\n');
  if (index > 0 && segment.startsWith('\n')) segment = segment.slice(1);
  if (index < texts.length - 1 && segment.endsWith('\n')) segment = segment.slice(0, -1);
  if (segment === '' && texts.length > 1) return [];
  const blocks: MarkdownBlock[] = [];
  for (const line of segment.split('\n')) {
    const kind = /^- /.test(line) ? 'ul' : /^\d+\. /.test(line) ? 'ol' : 'p';
    const text = kind === 'p' ? line : line.replace(/^(- |\d+\. )/, '');
    const last = blocks[blocks.length - 1];
    if (kind !== 'p' && last?.kind === kind) last.lines.push(text);
    else blocks.push({ kind, lines: [text] });
  }
  return blocks;
}

export function sameTagList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export function isExplicitDraftDirty(current: EditorDraft, base: EditorBase, pendingInput: string): boolean {
  return (current.title.trim() || null) !== base.title
    || current.content !== base.content
    || current.bookId !== base.bookId
    || !sameTagList(current.tags, base.tags)
    || Boolean(pendingInput);
}

/** 고친 칸만 담는다. 하나도 고치지 않았으면 null이고 저장하지 않는다. */
export function buildUpdate(current: EditorDraft, saved: EditorBase): { base: EditorPatch; patch: EditorPatch } | null {
  const base: EditorPatch = {};
  const patch: EditorPatch = {};
  if ((current.title.trim() || null) !== saved.title) {
    base.title = saved.title;
    patch.title = current.title;
  }
  if (current.content !== saved.content && current.content.replace(/\r\n?/g, '\n') !== saved.content) {
    base.content = saved.content;
    patch.content = current.content;
  }
  if (!sameTagList(current.tags, saved.tags)) {
    base.tags = saved.tags;
    patch.tags = current.tags;
  }
  if (current.bookId !== saved.bookId) {
    base.bookId = saved.bookId;
    patch.bookId = current.bookId;
  }
  return Object.keys(patch).length ? { base, patch } : null;
}

export function errorMessage(error: unknown): { message: string; conflict?: boolean; missing?: boolean; bookMissing?: boolean } {
  if (error instanceof NotesError) {
    if (error.code === 'empty') return { message: '본문을 입력해 주세요.' };
    if (error.code === 'quota') return { message: '저장 공간이 부족해 저장하지 못했어요.' };
    if (error.code === 'book_unavailable') {
      return { message: '선택한 노트를 찾을 수 없어요. 다른 노트를 고르거나 다시 열어 주세요.', bookMissing: true };
    }
    if (error.code === 'invalid') {
      if (error.message === 'editor_conflict') {
        return { message: '다른 곳에서 이 메모가 수정되었어요. 다시 열어 최신 내용을 확인해 주세요.', conflict: true };
      }
      if (error.message === 'item_unavailable') return { message: '이 메모를 찾을 수 없어요.', missing: true };
      if (error.message === 'title_too_long') return { message: `제목은 ${LIMITS.itemTitle}자까지 쓸 수 있어요.` };
      if (error.message === 'tag_too_long') return { message: `태그는 ${LIMITS.tagLength}자까지 쓸 수 있어요.` };
      if (error.message === 'too_many_tags') return { message: `태그는 최대 ${LIMITS.tagCount}개까지 붙일 수 있어요.` };
      if (error.message === 'attachment_token_invalid') return { message: '첨부 참조를 변경할 수 없어요.' };
      if (error.message === 'too_many_attachments') return { message: LIMIT_NOTICE };
      if (error.message === 'link_invalid') return { message: LINK_HINT };
    }
  }
  return { message: '저장하지 못했어요. 다시 시도하거나 편집을 폐기할 수 있어요.' };
}
