import { type JSX, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  type Attachment, type Book, type EditorPatch, type Item, LIMITS, normalizeTag, normalizeTags, notes, NotesError,
  QUICK_FILE_LIMIT, suggestTags,
} from '@/data/notes';
import { checkFile } from '@/data/capture';
import { fileMessage } from '@/features/capture/useCapture.web';
import { useFileUrl } from '@/platform/media.web';
// @ts-expect-error Expo web CSS Module import (no global *.module.css d.ts in repo)
import rawStyles from './editor.module.css';

const styles = rawStyles as Record<string, string>;
const AUTO_SAVE_MS = 500;
const DAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const LIMIT_NOTICE = '첨부는 10개까지예요.';

type FormatKind = 'bold' | 'italic' | 'ul' | 'ol';

interface EditorDraft {
  title: string;
  content: string;
  tags: string[];
  bookId: string;
}

interface EditorBase {
  title: string | null;
  content: string;
  tags: string[];
  bookId: string;
}

function formatFullDate(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 ${DAYS[date.getDay()]}요일`;
}

function isSafeHttpUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function splitContentTokens(content: string): { texts: string[]; tokens: string[] } {
  const texts: string[] = [];
  const tokens: string[] = [];
  const regex = /!\[\[([^\]]*)\]\]/g;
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

function joinContentTokens(texts: readonly string[], tokens: readonly string[]): string {
  let out = texts[0] ?? '';
  for (let i = 0; i < tokens.length; i++) {
    out += `![[${tokens[i]}]]${texts[i + 1] ?? ''}`;
  }
  return out;
}

function applyMarkdown(value: string, start: number, end: number, kind: FormatKind): { next: string; selStart: number; selEnd: number } {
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

function renderInlineMarkdown(line: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let index = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > last) nodes.push(line.slice(last, match.index));
    const token = match[0];
    if (token.startsWith('**')) nodes.push(<strong key={`${keyPrefix}-b-${index}`}>{token.slice(2, -2)}</strong>);
    else nodes.push(<em key={`${keyPrefix}-i-${index}`}>{token.slice(1, -1)}</em>);
    last = match.index + token.length;
    index++;
  }
  if (last < line.length) nodes.push(line.slice(last));
  return nodes;
}

function MarkdownPreview({ content }: { content: string }) {
  const cleaned = content.replace(/!\[\[[^\]]*\]\]/g, '').replace(/\r\n?/g, '\n');
  const lines = cleaned.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    if (/^- /.test(lines[i])) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^- /.test(lines[i])) {
        items.push(<li key={`ul-${i}`}>{renderInlineMarkdown(lines[i].slice(2), `ul-${i}`)}</li>);
        i++;
      }
      blocks.push(<ul key={`ulg-${i}`}>{items}</ul>);
    } else if (/^\d+\. /.test(lines[i])) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^\d+\. /.test(lines[i])) {
        items.push(<li key={`ol-${i}`}>{renderInlineMarkdown(lines[i].replace(/^\d+\. /, ''), `ol-${i}`)}</li>);
        i++;
      }
      blocks.push(<ol key={`olg-${i}`}>{items}</ol>);
    } else {
      blocks.push(<p key={`p-${i}`}>{lines[i] ? renderInlineMarkdown(lines[i], `p-${i}`) : '\u00A0'}</p>);
      i++;
    }
  }
  return <div className={styles.preview} aria-label="미리보기">{blocks}</div>;
}

function MediaBlock({ tokenId, attachment, actions }: { tokenId: string; attachment: Attachment | null; actions: ReactNode }) {
  const url = useFileUrl(attachment?.localUri ?? null);
  if (!attachment) {
    return (
      <div className={styles.mediaBlock} data-token-id={tokenId}>
        {actions}
        <p className={styles.mediaMissing}>첨부를 찾을 수 없어요 (원본 참조 유지)</p>
      </div>
    );
  }
  return (
    <div className={styles.mediaBlock} data-token-id={tokenId}>
      {actions}
      {attachment.kind === 'image' && url && <img className={styles.mediaImg} src={url} alt="첨부 이미지" />}
      {url ? (
        <a className={styles.mediaLink} href={url} target="_blank" rel="noopener noreferrer">
          원본 파일 열기 ({attachment.kind})
        </a>
      ) : (
        <p className={styles.mediaMissing}>파일을 불러오는 중…</p>
      )}
    </div>
  );
}

function BlockActions({ open, first, last, busy, onToggle, onOpen, onClose, onMove, onRemove }: {
  open: boolean;
  first: boolean;
  last: boolean;
  busy: boolean;
  onToggle(): void;
  onOpen(): void;
  onClose(): void;
  onMove(delta: -1 | 1): void;
  onRemove(): void;
}) {
  const items: { label: string; disabled: boolean; run(): void }[] = [
    { label: '위로', disabled: first, run: () => onMove(-1) },
    { label: '아래로', disabled: last, run: () => onMove(1) },
    { label: '빼기', disabled: false, run: onRemove },
  ];
  return (
    <div className={styles.blockTools}>
      <button type="button" data-block-more aria-label="첨부 더 보기" aria-haspopup="menu" aria-expanded={open}
        className={styles.iconBtn} disabled={busy} onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' || open) return;
          event.preventDefault();
          onOpen();
        }}>
        <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" />
        </svg>
      </button>
      {open && (
        <div data-block-menu role="menu" aria-label="첨부 더 보기" className={styles.blockMenu}
          onKeyDown={(event) => {
            const nodes = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
            const at = nodes.indexOf(document.activeElement as HTMLElement);
            const go = (to: number) => { event.preventDefault(); nodes[(to + nodes.length) % nodes.length]?.focus(); };
            if (event.key === 'ArrowDown') go(at + 1);
            else if (event.key === 'ArrowUp') go(at - 1);
            else if (event.key === 'Home') go(0);
            else if (event.key === 'End') go(nodes.length - 1);
            else if (event.key === 'Tab') onClose();
          }}>
          {items.map((item) => (
            <button key={item.label} type="button" role="menuitem" className={styles.menuItem}
              aria-disabled={item.disabled} onClick={() => { if (!item.disabled) item.run(); }}>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function errorMessage(error: unknown): { message: string; conflict?: boolean; missing?: boolean; bookMissing?: boolean } {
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
    }
  }
  return { message: '저장하지 못했어요. 다시 시도하거나 편집을 폐기할 수 있어요.' };
}

function sameTagList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export default function MemoEditor({
  sessionId, itemId, initialBookId, initialContent = '', books, items, attachments, onClose, onCommittedInitialDraft,
  onDeleted, onAttachmentsInserted,
}: {
  sessionId: number;
  itemId: string | null;
  initialBookId: string;
  initialContent?: string;
  books: readonly Book[];
  items: readonly Item[];
  attachments: readonly Attachment[];
  onClose(): void;
  onCommittedInitialDraft?(draft: string): void;
  /** 삭제가 커밋된 뒤, 에디터가 닫히기 직전에 불린다. revision으로 실행 취소(restoreItem)한다. */
  onDeleted?(itemId: string, revision: number): void;
  /** 첨부가 커밋된 뒤(트랜잭션 밖) 호출된다. 홈이 미디어 후처리(치수·썸네일)를 잇는다. */
  onAttachmentsInserted?(itemId: string, files: readonly File[], attachments: readonly Attachment[]): void;
}): JSX.Element {
  const initialItem = useMemo(() => (itemId ? items.find((row) => row.id === itemId) ?? null : null), [itemId, items]);
  const [unavailable, setUnavailable] = useState(() => Boolean(itemId && !initialItem));
  const [committedId, setCommittedId] = useState<string | null>(() => initialItem?.id ?? null);
  const [createdAt] = useState(() => initialItem?.createdAt ?? Date.now());
  const [sourceUrl, setSourceUrl] = useState(() => initialItem?.sourceUrl ?? null);

  const [draft, setDraft] = useState<EditorDraft>(() => ({
    title: initialItem?.title ?? '',
    content: initialItem?.content ?? initialContent,
    tags: initialItem ? [...initialItem.tags] : [],
    bookId: initialItem?.bookId ?? initialBookId,
  }));
  const [tagInput, setTagInput] = useState('');
  const [tagError, setTagError] = useState('');
  const [preview, setPreview] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [saveError, setSaveError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [canDiscard, setCanDiscard] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [notice, setNotice] = useState('');
  // 뺀 블록의 자리표시. ordinal은 뺀 블록의 순번이며, 그 번호의 글 조각 바로 뒤에 보인다(에디터를 닫을 때까지 유지).
  const [removed, setRemoved] = useState<{ token: string; ordinal: number }[]>([]);
  const [blockMenu, setBlockMenu] = useState<string | null>(null);

  const moreRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuOpenRef = useRef(false);
  const deletingRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const blockMenuIdRef = useRef<string | null>(null);
  const attachingRef = useRef(false);
  const insertAtRef = useRef(0);
  const focusedOnceRef = useRef(false);
  const pendingFocusRef = useRef<string | null>(null);
  const thumbRef = useRef<string | null>(initialItem?.thumbnailLocalUri ?? null);
  const attachmentsRef = useRef(attachments);
  useLayoutEffect(() => { attachmentsRef.current = attachments; });
  const activeBodyRef = useRef<HTMLTextAreaElement | null>(null);
  const activeSegmentRef = useRef(0);
  const mountedSessionRef = useRef(sessionId);
  const committedIdRef = useRef<string | null>(initialItem?.id ?? null);
  const baseRef = useRef<EditorBase>({
    title: initialItem?.title ?? null,
    content: initialItem?.content ?? '',
    tags: initialItem ? [...initialItem.tags] : [],
    bookId: initialItem?.bookId ?? initialBookId,
  });
  const draftRef = useRef<EditorDraft>(draft);
  const revisionRef = useRef(!itemId && initialContent.trim() ? 1 : 0);
  const savedRevisionRef = useRef(0);
  const failedRevisionRef = useRef(-1);
  const composingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const initialDraftDeliveredRef = useRef(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    activeBodyRef.current?.focus();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (dialog.open) dialog.close();
    };
  }, []);

  function clearTimer() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function scheduleSave() {
    clearTimer();
    if (unavailable || composingRef.current) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void flush(false);
    }, AUTO_SAVE_MS);
  }

  function updateDraft(next: EditorDraft) {
    // 첨부를 넣는 동안에는 기준 본문이 어긋나지 않도록 변경을 받지 않는다(본문·도구 바는 읽기 전용).
    if (attachingRef.current) return;
    draftRef.current = next;
    revisionRef.current += 1;
    failedRevisionRef.current = -1;
    setDraft(next);
    setSaveError('');
    setConflict(false);
    setCanDiscard(false);
    scheduleSave();
  }

  function acceptSave(saved: Item, sent: EditorDraft, targetRev: number, patch?: EditorPatch) {
    const pending = draftRef.current;
    const titleEdited = pending.title !== sent.title;
    const contentEdited = pending.content !== sent.content;
    const tagsEdited = !sameTagList(pending.tags, sent.tags);
    const bookEdited = pending.bookId !== sent.bookId;
    const next: EditorDraft = {
      title: titleEdited ? pending.title : saved.title ?? '',
      content: contentEdited ? pending.content : saved.content,
      tags: tagsEdited ? pending.tags : saved.tags,
      bookId: bookEdited ? pending.bookId : saved.bookId,
    };
    // A field first edited in flight still needs to detect conflicts against the value the user saw.
    const previous = baseRef.current;
    baseRef.current = {
      title: patch && patch.title === undefined && titleEdited ? previous.title : saved.title,
      content: patch && patch.content === undefined && contentEdited ? previous.content : saved.content,
      tags: patch && patch.tags === undefined && tagsEdited ? previous.tags : saved.tags,
      bookId: patch && patch.bookId === undefined && bookEdited ? previous.bookId : saved.bookId,
    };
    draftRef.current = next;
    setDraft(next);
    setSourceUrl(saved.sourceUrl);
    rethumb(saved);
    savedRevisionRef.current = targetRev;
    setStatusText('저장됨');
    setSaveError('');
    setConflict(false);
    setCanDiscard(false);
    if (revisionRef.current > targetRev) scheduleSave();
  }

  // 첫 블록이 바뀌어 저장소가 자동 썸네일을 비웠으면, 새 첫 파일로 후처리를 다시 건다(D-M7).
  function rethumb(saved: Item) {
    const previous = thumbRef.current;
    thumbRef.current = saved.thumbnailLocalUri;
    if (!previous || saved.thumbnailLocalUri || saved.thumbnailSource !== 'procedural' || !onAttachmentsInserted) return;
    const owned = attachmentsRef.current.filter((at) => at.itemId === saved.id && at.deletedAt == null);
    const first = splitContentTokens(saved.content).tokens.map((token) => owned.find((at) => at.id === token)).find(Boolean);
    if (!first?.localUri) return;
    void notes.readFile(first.localUri).then((blob) => {
      if (blob) onAttachmentsInserted(saved.id, [new File([blob], first.id, { type: first.mimeType })], [first]);
    });
  }

  function flush(manual: boolean): Promise<boolean> {
    clearTimer();
    const run = queueRef.current.then(async (): Promise<boolean> => {
      if (mountedSessionRef.current !== sessionId || unavailable) return true;
      const targetRev = revisionRef.current;
      if (targetRev === savedRevisionRef.current) return true;
      if (!manual && targetRev === failedRevisionRef.current) return false;

      const current = draftRef.current;
      const currentId = committedIdRef.current;

      if (!currentId) {
        if (!current.content.trim()) {
          // 제목만 있거나 빈 새 초안은 저장 대상으로 삼지 않는다.
          savedRevisionRef.current = targetRev;
          return true;
        }
        setStatusText('저장 중…');
        try {
          const saved = await notes.createEditorItem({
            title: current.title,
            content: current.content,
            bookId: current.bookId,
            tags: current.tags,
          });
          if (mountedSessionRef.current !== sessionId) return true;
          committedIdRef.current = saved.id;
          setCommittedId(saved.id);
          acceptSave(saved, current, targetRev);
          if (initialContent && !initialDraftDeliveredRef.current) {
            initialDraftDeliveredRef.current = true;
            onCommittedInitialDraft?.(initialContent);
          }
          return true;
        } catch (cause) {
          if (mountedSessionRef.current !== sessionId) return false;
          failedRevisionRef.current = targetRev;
          const parsed = errorMessage(cause);
          setStatusText('');
          setSaveError(parsed.message);
          setConflict(Boolean(parsed.conflict));
          setCanDiscard(true);
          if (parsed.missing) setUnavailable(true);
          return false;
        }
      }

      const base: EditorPatch = {};
      const patch: EditorPatch = {};
      const trimmedTitle = current.title.trim() || null;
      const normalizedContent = current.content.replace(/\r\n?/g, '\n');
      if (trimmedTitle !== baseRef.current.title) {
        base.title = baseRef.current.title;
        patch.title = current.title;
      }
      if (normalizedContent !== baseRef.current.content) {
        base.content = baseRef.current.content;
        patch.content = current.content;
      }
      if (!sameTagList(current.tags, baseRef.current.tags)) {
        base.tags = baseRef.current.tags;
        patch.tags = current.tags;
      }
      if (current.bookId !== baseRef.current.bookId) {
        base.bookId = baseRef.current.bookId;
        patch.bookId = current.bookId;
      }
      if (Object.keys(patch).length === 0) {
        savedRevisionRef.current = targetRev;
        return true;
      }

      setStatusText('저장 중…');
      try {
        const saved = await notes.updateEditorItem(currentId, { base, patch });
        if (mountedSessionRef.current !== sessionId) return true;
        acceptSave(saved, current, targetRev, patch);
        return true;
      } catch (cause) {
        if (mountedSessionRef.current !== sessionId) return false;
        failedRevisionRef.current = targetRev;
        const parsed = errorMessage(cause);
        setStatusText('');
        setSaveError(parsed.message);
        setConflict(Boolean(parsed.conflict));
        setCanDiscard(true);
        if (parsed.missing) setUnavailable(true);
        return false;
      }
    });
    queueRef.current = run.catch(() => false);
    return run;
  }

  const flushRef = useRef(flush);
  useLayoutEffect(() => { flushRef.current = flush; });

  useLayoutEffect(() => {
    mountedSessionRef.current = sessionId;
    if (revisionRef.current !== savedRevisionRef.current) {
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void flushRef.current(false);
      }, AUTO_SAVE_MS);
    }
    return () => {
      mountedSessionRef.current = -1;
    };
  }, [sessionId]);

  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState === 'hidden') void flushRef.current(false);
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  function closeMenu(restoreFocus: boolean) {
    menuOpenRef.current = false;
    setMenuOpen(false);
    if (restoreFocus) moreRef.current?.focus();
  }

  // APG Menu Button: 열면 첫 항목으로 포커스, Esc·바깥 클릭으로 닫고 버튼으로 돌아간다.
  useEffect(() => {
    if (!menuOpen) return undefined;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    function onOutside(event: MouseEvent) {
      const target = event.target;
      if (target instanceof Node && !menuRef.current?.contains(target) && !moreRef.current?.contains(target)) {
        closeMenu(false);
      }
    }
    document.addEventListener('click', onOutside);
    return () => document.removeEventListener('click', onOutside);
  }, [menuOpen]);

  function closeBlockMenu(restoreFocus: boolean) {
    const token = blockMenuIdRef.current;
    blockMenuIdRef.current = null;
    setBlockMenu(null);
    if (restoreFocus && token) {
      dialogRef.current?.querySelector<HTMLElement>(`[data-token-id="${CSS.escape(token)}"] [data-block-more]`)?.focus();
    }
  }

  function toggleBlockMenu(token: string) {
    const next = blockMenuIdRef.current === token ? null : token;
    blockMenuIdRef.current = next;
    setBlockMenu(next);
  }

  useEffect(() => {
    if (!blockMenu) return undefined;
    dialogRef.current?.querySelector<HTMLElement>('[data-block-menu] [role="menuitem"]')?.focus();
    function onOutside(event: MouseEvent) {
      const target = event.target;
      if (target instanceof Element && !target.closest('[data-block-menu], [data-block-more]')) {
        closeBlockMenu(false);
      }
    }
    document.addEventListener('click', onOutside);
    return () => document.removeEventListener('click', onOutside);
  }, [blockMenu]);

  // 순서 변경·빼기 뒤에 렌더가 끝나면 약속한 요소로 포커스를 옮긴다(S-03).
  useEffect(() => {
    const selector = pendingFocusRef.current;
    if (!selector) return;
    pendingFocusRef.current = null;
    dialogRef.current?.querySelector<HTMLElement>(selector)?.focus();
  });

  function openFilePicker() {
    if (preview || attachingRef.current || committedIdRef.current === null) return;
    const parts = splitContentTokens(draftRef.current.content);
    const area = activeBodyRef.current?.isConnected ? activeBodyRef.current : null;
    const seg = Math.min(activeSegmentRef.current, parts.texts.length - 1);
    let offset = 0;
    for (let i = 0; i < seg; i++) offset += parts.texts[i].length + parts.tokens[i].length + 5;
    insertAtRef.current = focusedOnceRef.current && area
      ? offset + Math.min(area.selectionStart ?? parts.texts[seg].length, parts.texts[seg].length)
      : draftRef.current.content.length;
    fileRef.current?.click();
  }

  async function insertFiles(files: File[]) {
    const id = committedIdRef.current;
    if (!id || attachingRef.current || files.length === 0) return;
    attachingRef.current = true;
    setAttaching(true);
    setNotice('');
    clearTimer();
    const slow = setTimeout(() => setStatusText('첨부하는 중…'), 1000);
    try {
      if (!(await flush(true))) return;
      const baseContent = baseRef.current.content;
      const room = QUICK_FILE_LIMIT - splitContentTokens(baseContent).tokens.length;
      if (room <= 0) {
        setNotice(LIMIT_NOTICE);
        return;
      }
      const picked = files.slice(0, room);
      // 종류·크기 거부는 어느 파일인지 알 수 있게 파일별로 미리 가려 안내한다(WP-2-3 문구 재사용).
      const failed: string[] = [];
      const good = picked.filter((file) => {
        const check = checkFile(file);
        if (!check.ok) failed.push(fileMessage(file, new NotesError('invalid', check.reason)));
        return check.ok;
      });
      if (good.length > 0) {
        let saved: { item: Item; attachments: Attachment[] };
        try {
          saved = await notes.insertAttachments(id, { baseContent, at: insertAtRef.current, files: good });
        } catch (cause) {
          if (mountedSessionRef.current !== sessionId) return;
          const parsed = errorMessage(cause);
          if (parsed.missing) setUnavailable(true);
          setNotice(parsed.message);
          return;
        }
        if (mountedSessionRef.current !== sessionId) return;
        const { item, attachments: created } = saved;
        baseRef.current = { ...baseRef.current, content: item.content };
        draftRef.current = { ...draftRef.current, content: item.content };
        setDraft(draftRef.current);
        setSourceUrl(item.sourceUrl);
        thumbRef.current = item.thumbnailLocalUri;
        setStatusText('저장됨');
        onAttachmentsInserted?.(item.id, good, created);
      }
      const skipped = files.length - picked.length;
      if (failed.length > 0) setNotice(failed[0] + (failed.length > 1 ? ` 외 ${failed.length - 1}개` : ''));
      else if (skipped > 0) setNotice(`첨부는 10개까지예요 (${skipped}개 제외)`);
    } catch (cause) {
      if (mountedSessionRef.current === sessionId) setNotice(errorMessage(cause).message);
    } finally {
      clearTimeout(slow);
      attachingRef.current = false;
      setAttaching(false);
    }
  }

  async function deleteMemo() {
    const id = committedIdRef.current;
    if (!id || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteFailed(false);
    closeMenu(false);
    clearTimer();
    try {
      // 삭제 의도가 우선이다. 마지막 변경 저장이 실패해도 삭제는 계속하고, 실행 취소는 마지막 저장본을 되살린다.
      await flush(true);
      const { revision } = await notes.deleteItem(id);
      onDeleted?.(id, revision);
      onClose();
    } catch (cause) {
      if (mountedSessionRef.current !== sessionId) return;
      if (errorMessage(cause).missing) setUnavailable(true);
      else setDeleteFailed(true);
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  }

  async function requestClose() {
    clearTimer();
    if (unavailable) {
      onClose();
      return;
    }
    const ok = await flush(true);
    if (!ok) return;
    if (revisionRef.current !== savedRevisionRef.current) {
      const ok2 = await flush(true);
      if (!ok2) return;
    }
    onClose();
  }

  function reloadLatest(): void {
    const id = committedIdRef.current;
    if (!id) return;
    clearTimer();
    const targetRev = revisionRef.current;
    const isCurrent = () => mountedSessionRef.current === sessionId && revisionRef.current === targetRev;
    queueRef.current = queueRef.current.then(async () => {
      if (!isCurrent()) return false;
      try {
        const latest = await notes.refreshEditorItem(id);
        if (!isCurrent()) return false;
        if (!latest) {
          setUnavailable(true);
          return false;
        }
        const nextBase: EditorBase = {
          title: latest.title, content: latest.content, tags: latest.tags, bookId: latest.bookId,
        };
        const next: EditorDraft = { ...nextBase, title: latest.title ?? '' };
        baseRef.current = nextBase;
        draftRef.current = next;
        savedRevisionRef.current = targetRev;
        failedRevisionRef.current = -1;
        setDraft(next);
        setSourceUrl(latest.sourceUrl);
        setSaveError('');
        setConflict(false);
        setCanDiscard(false);
        setStatusText('최신 내용을 불러왔어요');
        return true;
      } catch {
        if (isCurrent()) setSaveError('최신 내용을 불러오지 못했어요. 다시 열어 주세요.');
        return false;
      }
    });
  }

  const { texts, tokens } = useMemo(() => splitContentTokens(draft.content), [draft.content]);
  const ownedAttachments = useMemo(() => new Map(
    attachments
      .filter((at) => at.deletedAt == null && committedId != null && at.itemId === committedId)
      .map((at) => [at.id, at]),
  ), [attachments, committedId]);

  function updateSegment(index: number, value: string) {
    const nextTexts = texts.slice();
    nextTexts[index] = value;
    updateDraft({ ...draftRef.current, content: joinContentTokens(nextTexts, tokens) });
  }

  function removeBlock(index: number) {
    const token = tokens[index];
    const nextTexts = texts.slice();
    const nextTokens = tokens.slice();
    // 빈 줄이 두 겹이 되지 않게 앞 조각이 줄바꿈으로 끝나면 뒤 조각의 첫 줄바꿈을 하나 덜어 낸다.
    const tail = texts[index].endsWith('\n') && texts[index + 1].startsWith('\n') ? texts[index + 1].slice(1) : texts[index + 1];
    nextTexts.splice(index, 2, texts[index] + tail);
    nextTokens.splice(index, 1);
    closeBlockMenu(false);
    setNotice('');
    setRemoved((rows) => [...rows, { token, ordinal: index }]);
    pendingFocusRef.current = `[data-removed-token="${CSS.escape(token)}"]`;
    updateDraft({ ...draftRef.current, content: joinContentTokens(nextTexts, nextTokens) });
  }

  function restoreBlock(token: string, ordinal: number) {
    if (tokens.length >= QUICK_FILE_LIMIT) {
      // 그사이 빈 칸을 다른 첨부가 채웠다. 자리표시는 그대로 두고 안내만 한다(D-M6).
      setNotice('첨부는 10개까지예요. 다른 첨부를 뺀 뒤 되돌려 주세요.');
      return;
    }
    const at = Math.min(ordinal, tokens.length);
    const nextTexts = texts.slice();
    const nextTokens = tokens.slice();
    nextTokens.splice(at, 0, token);
    nextTexts.splice(at + 1, 0, '');
    setNotice('');
    setRemoved((rows) => rows.filter((row) => row.token !== token));
    pendingFocusRef.current = `[data-token-id="${CSS.escape(token)}"] [data-block-more]`;
    updateDraft({ ...draftRef.current, content: joinContentTokens(nextTexts, nextTokens) });
  }

  function moveBlock(index: number, delta: -1 | 1) {
    const to = index + delta;
    if (to < 0 || to >= tokens.length) return;
    const nextTokens = tokens.slice();
    [nextTokens[index], nextTokens[to]] = [nextTokens[to], nextTokens[index]];
    closeBlockMenu(false);
    pendingFocusRef.current = `[data-token-id="${CSS.escape(tokens[index])}"] [data-block-more]`;
    updateDraft({ ...draftRef.current, content: joinContentTokens(texts, nextTokens) });
  }

  function onFormat(kind: FormatKind) {
    const target = activeBodyRef.current;
    const segIdx = activeSegmentRef.current;
    const segText = texts[segIdx] ?? '';
    const start = target?.selectionStart ?? segText.length;
    const end = target?.selectionEnd ?? segText.length;
    const { next, selStart, selEnd } = applyMarkdown(segText, start, end, kind);
    updateSegment(segIdx, next);
    requestAnimationFrame(() => {
      if (!target) return;
      target.focus();
      target.setSelectionRange(selStart, selEnd);
    });
  }

  function addTag(raw: string) {
    const normalized = normalizeTag(raw);
    if (!normalized) return;
    try {
      const nextTags = normalizeTags([...draftRef.current.tags, normalized]);
      setTagInput('');
      setTagError('');
      updateDraft({ ...draftRef.current, tags: nextTags });
    } catch (cause) {
      setTagError(errorMessage(cause).message);
    }
  }

  function removeTag(tag: string) {
    setTagError('');
    updateDraft({ ...draftRef.current, tags: draftRef.current.tags.filter((t) => t !== tag) });
  }

  const suggestions = useMemo(() => suggestTags(items, tagInput, draft.tags), [items, tagInput, draft.tags]);

  return (
    <dialog id="memoEditor" ref={dialogRef} className={styles.dialog} aria-label="메모 편집기"
      onCancel={(event) => {
        event.preventDefault();
        // 메뉴의 Esc는 에디터 닫기보다 먼저 처리한다.
        if (blockMenuIdRef.current) closeBlockMenu(true);
        else if (menuOpenRef.current) closeMenu(true);
        else void requestClose();
      }}>
      <div className={styles.shell}>
        <header className={styles.header} data-align-group="editor-head:center-y">
          <button id="editorBack" type="button" aria-label="뒤로" className={styles.iconBtn}
            data-align-group="editor-head:center-y" onClick={() => void requestClose()}>
            <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          {!unavailable && (
            <select id="editorBook" aria-label="노트 이동" className={styles.bookSelect}
              data-align-group="editor-head:center-y" value={draft.bookId}
              onChange={(event) => updateDraft({ ...draftRef.current, bookId: event.target.value })}>
              {books.map((book) => <option key={book.id} value={book.id}>{book.name}</option>)}
            </select>
          )}
          <span id="editorStatus" role="status" aria-live="polite" className={styles.status}>{statusText}</span>
          {!unavailable && (
            <button id="editorMore" ref={moreRef} type="button" aria-label="더 보기" className={styles.iconBtn}
              data-align-group="editor-head:center-y" aria-haspopup="menu" aria-expanded={menuOpen}
              aria-controls="editorMenu"
              onClick={() => { menuOpenRef.current = !menuOpen; setMenuOpen(!menuOpen); }}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowDown' || menuOpen) return;
                event.preventDefault();
                menuOpenRef.current = true;
                setMenuOpen(true);
              }}>
              <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" />
              </svg>
            </button>
          )}
          {menuOpen && (
            <div id="editorMenu" ref={menuRef} role="menu" aria-label="메모 더 보기" className={styles.menu}
              onKeyDown={(event) => { if (event.key === 'Tab') closeMenu(false); }}>
              <button id="editorDelete" type="button" role="menuitem" className={styles.menuItem}
                aria-disabled={committedId === null || deleting} aria-busy={deleting}
                aria-describedby={committedId === null ? 'editorDeleteHint' : undefined}
                onClick={() => { if (committedId !== null) void deleteMemo(); }}>
                삭제
              </button>
              {committedId === null && (
                <span id="editorDeleteHint" className={styles.menuHint}>저장된 메모만 삭제할 수 있어요</span>
              )}
            </div>
          )}
        </header>

        {unavailable ? (
          <div className={styles.unavailable}>
            <p role="alert">이 메모를 찾을 수 없어요. 삭제되었거나 사용할 수 없는 메모입니다.</p>
          </div>
        ) : (
          <>
            <div className={styles.paper} aria-busy={attaching}>
              <p className={styles.date} data-align-group="editor-paper:left,right">{formatFullDate(createdAt)}</p>
              <input id="editorTitle" type="text" className={styles.titleInput}
                data-align-group="editor-paper:left,right"
                placeholder="제목" maxLength={LIMITS.itemTitle} aria-label="메모 제목" readOnly={attaching}
                value={draft.title}
                onCompositionStart={() => { composingRef.current = true; clearTimer(); }}
                onCompositionEnd={() => { composingRef.current = false; scheduleSave(); }}
                onChange={(event) => updateDraft({ ...draftRef.current, title: event.target.value })} />

              {isSafeHttpUrl(sourceUrl) && (
                <a className={styles.mediaLink} href={sourceUrl} target="_blank" rel="noopener noreferrer"
                  data-align-group="editor-paper:left,right">
                  {sourceUrl}
                </a>
              )}

              {preview ? (
                <div data-align-group="editor-paper:left,right">
                  <MarkdownPreview content={draft.content} />
                </div>
              ) : (
                <>
                  {texts.map((segment, index) => (
                    <div key={`seg-${index}`} data-align-group="editor-paper:left,right">
                      <textarea
                        id={index === 0 ? 'editorBody' : undefined}
                        ref={(el) => { if (index === activeSegmentRef.current || (index === 0 && !activeBodyRef.current)) activeBodyRef.current = el; }}
                        className={`${styles.bodyArea} ${tokens.length > 0 ? styles.segmentArea : ''}`}
                        aria-label={index === 0 ? '메모 본문' : `메모 본문 ${index + 1}`}
                        placeholder={index === 0 ? '내용을 입력하세요' : '이어서 적기'}
                        value={segment} readOnly={attaching}
                        onFocus={(event) => {
                          focusedOnceRef.current = true;
                          activeSegmentRef.current = index;
                          activeBodyRef.current = event.currentTarget;
                        }}
                        onCompositionStart={() => { composingRef.current = true; clearTimer(); }}
                        onCompositionEnd={() => { composingRef.current = false; scheduleSave(); }}
                        onChange={(event) => updateSegment(index, event.target.value)} />
                      {removed.filter((row) => Math.min(row.ordinal, tokens.length) === index).map((row) => (
                        <div key={row.token} className={styles.removedSlot}>
                          <span>첨부를 뺐어요</span>
                          <button type="button" data-removed-token={row.token} className={styles.actionBtn}
                            onClick={() => restoreBlock(row.token, row.ordinal)}>되돌리기</button>
                        </div>
                      ))}
                      {index < tokens.length && (
                        <MediaBlock tokenId={tokens[index]} attachment={ownedAttachments.get(tokens[index]) ?? null}
                          actions={(
                            <BlockActions open={blockMenu === tokens[index]} first={index === 0}
                              last={index === tokens.length - 1} busy={attaching}
                              onToggle={() => toggleBlockMenu(tokens[index])}
                              onOpen={() => { blockMenuIdRef.current = tokens[index]; setBlockMenu(tokens[index]); }}
                              onClose={() => closeBlockMenu(false)}
                              onMove={(delta) => moveBlock(index, delta)}
                              onRemove={() => removeBlock(index)} />
                          )} />
                      )}
                    </div>
                  ))}
                </>
              )}

              <section id="editorTags" className={styles.tagsSection} aria-label="태그"
                data-align-group="editor-paper:left,right">
                {draft.tags.length > 0 && (
                  <ul className={styles.tagList}>
                    {draft.tags.map((tag) => (
                      <li key={tag} className={styles.tagChip}>
                        <span>#{tag}</span>
                        <button type="button" className={styles.tagRemove} aria-label={`${tag} 태그 제거`}
                          onClick={() => removeTag(tag)}>×</button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className={styles.tagRow}>
                  <input type="text" className={styles.tagInput} aria-label="태그 추가"
                    placeholder="태그 입력 후 Enter" value={tagInput}
                    aria-describedby={tagError ? 'editorTagError' : undefined}
                    onChange={(event) => { setTagInput(event.target.value); setTagError(''); }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ',') return;
                      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
                      event.preventDefault();
                      addTag(tagInput);
                    }} />
                  <button type="button" className={styles.actionBtn} onClick={() => addTag(tagInput)}>추가</button>
                </div>
                {tagError && <p id="editorTagError" role="alert" className={styles.errorBox}>{tagError}</p>}
                {suggestions.length > 0 && (
                  <div className={styles.suggestions} role="group" aria-label="태그 추천">
                    {suggestions.map((tag) => (
                      <button key={tag} type="button" className={styles.actionBtn} onClick={() => addTag(tag)}>
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <p id="editorNotice" role="status" className={styles.notice}>{notice}</p>

            <div id="editorError" role="alert" className={styles.errorBox}>
              {deleteFailed && (
                <>
                  <span>삭제하지 못했어요. 다시 시도해 주세요.</span>
                  <button type="button" className={styles.actionBtn} onClick={() => void deleteMemo()}>재시도</button>
                </>
              )}
              {saveError && (
                <>
                  <span>{saveError}</span>
                  {conflict ? (
                    <button type="button" className={styles.actionBtn} onClick={reloadLatest}>다시 열기</button>
                  ) : (
                    <button type="button" className={styles.actionBtn} onClick={() => void flush(true)}>재시도</button>
                  )}
                  {canDiscard && (
                    <button type="button" className={styles.actionBtn} onClick={onClose}>편집 폐기</button>
                  )}
                </>
              )}
            </div>

            <div id="editorToolbar" role="toolbar" aria-label="서식 도구" className={styles.toolbar}>
              <button id="editorAttach" type="button" aria-label="첨부" className={styles.toolBtn}
                disabled={preview || attaching} aria-disabled={committedId === null}
                title={committedId === null ? '메모를 한 번 저장한 뒤 첨부할 수 있어요' : undefined}
                onPointerDown={(event) => event.preventDefault()} onClick={openFilePicker}>
                <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m21 11-8.5 8.5a5 5 0 0 1-7-7l9-9a3.3 3.3 0 0 1 4.7 4.7l-9 9a1.7 1.7 0 0 1-2.4-2.4l8.2-8.2" />
                </svg>
              </button>
              <input id="editorFile" ref={fileRef} type="file" multiple accept="image/*,video/*,audio/*" hidden
                onChange={(event) => {
                  const picked = Array.from(event.currentTarget.files ?? []);
                  // 같은 파일을 다시 고를 수 있게 선택값을 비운다.
                  event.currentTarget.value = '';
                  void insertFiles(picked);
                }} />
              <button type="button" aria-label="굵게" className={styles.toolBtn} disabled={preview}
                onPointerDown={(event) => event.preventDefault()} onClick={() => onFormat('bold')}>
                <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z" />
                </svg>
              </button>
              <button type="button" aria-label="기울임" className={styles.toolBtn} disabled={preview}
                onPointerDown={(event) => event.preventDefault()} onClick={() => onFormat('italic')}>
                <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M19 4h-9M14 20H5M15 4 9 20" />
                </svg>
              </button>
              <button type="button" aria-label="글머리 목록" className={styles.toolBtn} disabled={preview}
                onPointerDown={(event) => event.preventDefault()} onClick={() => onFormat('ul')}>
                <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" strokeLinecap="round" />
                </svg>
              </button>
              <button type="button" aria-label="번호 목록" className={styles.toolBtn} disabled={preview}
                onPointerDown={(event) => event.preventDefault()} onClick={() => onFormat('ol')}>
                <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M10 6h10M10 12h10M10 18h10M4 6h2v4M4 10h2M4 15h2l-2 3h2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button type="button" aria-label="미리보기" aria-pressed={preview} className={styles.toolBtn}
                onClick={() => setPreview((v) => !v)}>
                {preview ? '편집' : '미리보기'}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
