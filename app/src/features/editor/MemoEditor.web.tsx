import { type JSX, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import {
  type Attachment, type Book, type EditorPatch, type Item, isValidLinkUrl, LIMITS, type LinkMeta, normalizeTag, normalizeTags,
  notes, NotesError, QUICK_FILE_LIMIT, suggestTags,
} from '@/data/notes';
import { checkFile } from '@/data/capture';
import { fileMessage } from '@/features/capture/useCapture.web';
import { encodeUserThumbnail, useFileUrl } from '@/platform/media.web';
import IconButton from '@/ui/IconButton.web';
// @ts-expect-error Expo web CSS Module import (no global *.module.css d.ts in repo)
import rawStyles from './editor.module.css';

const styles = rawStyles as Record<string, string>;
const AUTO_SAVE_MS = 500;
const DAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const LIMIT_NOTICE = '첨부는 10개까지예요.';
const LINK_PREFIX = 'link:';
const LINK_HINT = 'http 또는 https 주소를 넣어 주세요';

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

function MarkdownPreview({ texts, renderBlock }: { texts: readonly string[]; renderBlock(index: number): ReactNode }) {
  const blocks: ReactNode[] = [];
  const lastIndex = texts.length - 1;
  texts.forEach((segment, s) => {
    // 글 조각과 블록 사이의 줄바꿈은 블록 경계이므로 빈 줄로 그리지 않는다(D-V5).
    let seg = segment.replace(/\r\n?/g, '\n');
    if (s > 0 && seg.startsWith('\n')) seg = seg.slice(1);
    if (s < lastIndex && seg.endsWith('\n')) seg = seg.slice(0, -1);
    if (seg !== '' || texts.length === 1) {
      const lines = seg.split('\n');
      let i = 0;
      while (i < lines.length) {
        const key = `${s}-${i}`;
        if (/^- /.test(lines[i])) {
          const items: ReactNode[] = [];
          while (i < lines.length && /^- /.test(lines[i])) {
            items.push(<li key={`ul-${s}-${i}`}>{renderInlineMarkdown(lines[i].slice(2), `ul-${s}-${i}`)}</li>);
            i++;
          }
          blocks.push(<ul key={`ulg-${s}-${i}`}>{items}</ul>);
        } else if (/^\d+\. /.test(lines[i])) {
          const items: ReactNode[] = [];
          while (i < lines.length && /^\d+\. /.test(lines[i])) {
            items.push(<li key={`ol-${s}-${i}`}>{renderInlineMarkdown(lines[i].replace(/^\d+\. /, ''), `ol-${s}-${i}`)}</li>);
            i++;
          }
          blocks.push(<ol key={`olg-${s}-${i}`}>{items}</ol>);
        } else {
          blocks.push(<p key={`p-${key}`}>{lines[i] ? renderInlineMarkdown(lines[i], `p-${key}`) : '\u00A0'}</p>);
          i++;
        }
      }
    }
    const block = s < lastIndex ? renderBlock(s) : null;
    if (block) blocks.push(<div key={`blk-${s}`}>{block}</div>);
  });
  return <div className={styles.preview} aria-label="미리보기">{blocks}</div>;
}

function formatDuration(ms: number | null): string {
  if (ms == null || ms < 0) return '';
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function LinkCard({ token, url, title, actions }: { token: string; url: string; title: string | null; actions: ReactNode }) {
  const safe = isValidLinkUrl(url);
  let domain = url;
  if (safe) {
    try {
      domain = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      domain = url;
    }
  }
  return (
    <div className={styles.mediaBlock} data-token-id={token}>
      {actions}
      {safe ? (
        <a className={styles.linkCard} data-block-kind="link" href={url} target="_blank" rel="noopener noreferrer">
          {title && <span className={styles.linkCardTitle}>{title}</span>}
          <span className={styles.linkCardDomain}>{domain}</span>
          <span className={styles.linkCardUrl}>{url}</span>
        </a>
      ) : (
        <p className={styles.mediaMissing}>사용할 수 없는 링크예요</p>
      )}
    </div>
  );
}

function FileBlock({ tokenId, attachment, staged, title, actions, onZoom }: {
  tokenId: string;
  attachment: Attachment | null;
  staged?: { file: File; url: string; kind: Attachment['kind'] };
  title: string;
  actions: ReactNode;
  onZoom(url: string, token: string): void;
}) {
  const localUrl = useFileUrl(attachment?.localUri ?? null);
  const url = staged?.url ?? localUrl;
  // 실패는 그 객체 URL에 대해서만 기억한다(파일이 바뀌면 다시 시도).
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = url !== null && failedUrl === url;
  if (!attachment && !staged) {
    return (
      <div className={styles.mediaBlock} data-token-id={tokenId}>
        {actions}
        <p className={styles.mediaMissing}>첨부를 찾을 수 없어요 (원본 참조 유지)</p>
      </div>
    );
  }
  const ratio = attachment?.width && attachment.height ? attachment.width / attachment.height : undefined;
  const kind = staged?.kind ?? attachment?.kind;
  const fail = () => setFailedUrl(url);
  let body: ReactNode;
  if (!url) {
    body = <p className={styles.mediaMissing}>파일을 불러오는 중…</p>;
  } else if (failed) {
    // D-V4: 평상시에는 원본 링크를 두지 않고 재생·표시에 실패했을 때만 보인다.
    body = (
      <>
        <p className={styles.mediaMissing}>이 기기에서 재생할 수 없어요</p>
        <a className={styles.mediaLink} href={url} target="_blank" rel="noopener noreferrer">원본 파일 열기</a>
      </>
    );
  } else if (kind === 'image') {
    body = (
      <button type="button" data-zoom className={styles.mediaZoom} aria-label="이미지 크게 보기" title="이미지 크게 보기"
        onClick={() => onZoom(url, tokenId)}>
        <img className={styles.mediaImg} src={url} alt="첨부 이미지" onError={fail} />
      </button>
    );
  } else if (kind === 'video') {
    body = (
      <video className={styles.mediaVideo} style={ratio ? { aspectRatio: String(ratio) } : undefined}
        src={url} controls preload="metadata" playsInline aria-label="첨부 영상" onError={fail} />
    );
  } else {
    const length = formatDuration(attachment?.durationMs ?? null);
    body = (
      <>
        <p className={styles.audioLabel}><span>{title.trim() || '음악'}</span>{length && <span>{length}</span>}</p>
        <audio className={styles.mediaAudio} src={url} controls preload="metadata" aria-label="첨부 음악" onError={fail} />
      </>
    );
  }
  return (
    <div className={styles.mediaBlock} data-token-id={tokenId}>
      {actions}
      {body}
    </div>
  );
}

function MediaBlock({ tokenId, attachment, staged, title, linkTitle, actions, onZoom }: {
  tokenId: string;
  attachment: Attachment | null;
  staged?: { file: File; url: string; kind: Attachment['kind'] };
  title: string;
  linkTitle: string | null;
  actions: ReactNode;
  onZoom(url: string, token: string): void;
}) {
  if (tokenId.startsWith(LINK_PREFIX)) {
    return <LinkCard token={tokenId} url={tokenId.slice(LINK_PREFIX.length)} title={linkTitle} actions={actions} />;
  }
  return <FileBlock tokenId={tokenId} attachment={attachment} staged={staged} title={title} actions={actions} onZoom={onZoom} />;
}

/** 이미지 크게 보기(D-V3): 에디터 dialog 안에 중첩한 modal. Esc는 이 창만 닫는다. */
function MediaViewer({ url, onClose }: { url: string; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  return (
    <dialog id="mediaViewer" ref={ref} className={styles.viewer} aria-label="이미지 보기" onClose={onClose}
      // React는 cancel을 트리 위로 올려 보내므로, 보기 창의 Esc가 에디터 닫기로 번지지 않게 막는다(D-V3).
      onCancel={(event) => event.stopPropagation()}
      onClick={(event) => { if (event.target === event.currentTarget) ref.current?.close(); }}>
      <button id="mediaViewerClose" type="button" aria-label="닫기" title="닫기" className={styles.viewerClose}
        onClick={() => ref.current?.close()}>
        <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.75" strokeLinecap="round">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
      <img className={styles.viewerImg} src={url} alt="첨부 이미지 크게 보기" />
    </dialog>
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
  ];
  return (
    <div className={styles.blockTools}>
      {(!first || !last) && <button type="button" data-block-more aria-label="첨부 더 보기" title="첨부 더 보기" aria-haspopup="menu" aria-expanded={open}
        className={styles.iconBtn} disabled={busy} onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' || open) return;
          event.preventDefault();
          onOpen();
        }}>
        <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" />
        </svg>
      </button>}
      <IconButton icon="close" label="첨부 제거" disabled={busy} onClick={onRemove} />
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
      if (error.message === 'link_invalid') return { message: LINK_HINT };
    }
  }
  return { message: '저장하지 못했어요. 다시 시도하거나 편집을 폐기할 수 있어요.' };
}

const MEMO_EDITOR_HISTORY_GUARD = '__memoEditorDirtyGuard';

function readHistoryStateObject(): Record<string, unknown> | null {
  const state = window.history.state;
  return state && typeof state === 'object' ? state as Record<string, unknown> : null;
}

function sameTagList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function isExplicitDraftDirty(
  current: EditorDraft,
  base: EditorBase,
  pendingInput: string,
): boolean {
  return (current.title.trim() || null) !== base.title
    || current.content !== base.content
    || current.bookId !== base.bookId
    || !sameTagList(current.tags, base.tags)
    || Boolean(pendingInput);
}

export default function MemoEditor({
  sessionId, itemId, initialBookId, initialContent = '', books, items, attachments, onClose, onCommittedInitialDraft,
  onDeleted, onSaved, onAttachmentsInserted,
}: {
  sessionId: number;
  itemId: string | null;
  initialBookId: string;
  initialContent?: string;
  books: readonly Book[];
  items: readonly Item[];
  attachments: readonly Attachment[];
  onClose(): void;
  onSaved?(): void;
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
  const [linkMeta, setLinkMeta] = useState<LinkMeta | null>(() => initialItem?.linkMeta ?? null);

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
  const [settingThumb, setSettingThumb] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [notice, setNotice] = useState('');
  // 뺀 블록의 자리표시. ordinal은 뺀 블록의 순번이며, 그 번호의 글 조각 바로 뒤에 보인다(에디터를 닫을 때까지 유지).
  const [removed, setRemoved] = useState<{ token: string; ordinal: number; offset: number; trimmed: boolean }[]>([]);
  const [blockMenu, setBlockMenu] = useState<number | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  const [linkError, setLinkError] = useState('');
  const [viewer, setViewer] = useState<{ url: string; token: string } | null>(null);
  const explicitSave = Boolean(itemId);
  const [discard, setDiscard] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [stagedFiles, setStagedFiles] = useState(() => new Map<string, {
    file: File; url: string; kind: Attachment['kind'];
  }>());
  const stagedUrls = useRef(new Set<string>());
  const discardButton = useRef<HTMLButtonElement>(null);

  const moreRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuOpenRef = useRef(false);
  const deletingRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const thumbInputRef = useRef<HTMLInputElement>(null);
  const settingThumbRef = useRef(false);
  const blockMenuIdRef = useRef<number | null>(null);
  const linkOpenRef = useRef(false);
  const linkInputRef = useRef<HTMLInputElement>(null);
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
  // 렌더에서 읽는 기준값(explicitDirty)은 상태로, 비동기 경로에서 읽는 값은 ref로 둔다. 둘은 commitBase로만 함께 바꾼다.
  const [baseSnapshot, setBaseSnapshot] = useState<EditorBase>(() => ({
    title: initialItem?.title ?? null,
    content: initialItem?.content ?? '',
    tags: initialItem ? [...initialItem.tags] : [],
    bookId: initialItem?.bookId ?? initialBookId,
  }));
  const baseRef = useRef<EditorBase>(baseSnapshot);
  function commitBase(next: EditorBase) {
    baseRef.current = next;
    setBaseSnapshot(next);
  }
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
    const urls = stagedUrls.current;
    if (!dialog.open) dialog.showModal();
    activeBodyRef.current?.focus();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      urls.forEach(url => URL.revokeObjectURL(url));
      urls.clear();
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
    if (explicitSave || unavailable || composingRef.current) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void flush(false);
    }, AUTO_SAVE_MS);
  }

  function updateDraft(next: EditorDraft) {
    // 첨부를 넣는 동안에는 기준 본문이 어긋나지 않도록 변경을 받지 않는다(본문·도구 바는 읽기 전용).
    if (attachingRef.current || savingRef.current || deletingRef.current) return;
    draftRef.current = next;
    revisionRef.current += 1;
    failedRevisionRef.current = -1;
    setDraft(next);
    setDiscard(false);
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
    commitBase({
      title: patch && patch.title === undefined && titleEdited ? previous.title : saved.title,
      content: patch && patch.content === undefined && contentEdited ? previous.content : saved.content,
      tags: patch && patch.tags === undefined && tagsEdited ? previous.tags : saved.tags,
      bookId: patch && patch.bookId === undefined && bookEdited ? previous.bookId : saved.bookId,
    });
    draftRef.current = next;
    setDraft(next);
    setSourceUrl(saved.sourceUrl);
    setLinkMeta(saved.linkMeta);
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
    thumbRef.current = saved.thumbnailLocalUri;
    if (saved.thumbnailLocalUri || saved.thumbnailSource !== 'procedural' || !onAttachmentsInserted) return;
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
        const staged = splitContentTokens(current.content).tokens.flatMap(token => {
          const entry = stagedFiles.get(token);
          return entry ? [{ token, file: entry.file }] : [];
        });
        const draftFiles = new Map(staged.map(({ token, file }) => [token, file]));
        const saved = await notes.updateEditorItem(currentId, { base, patch, draftFiles });
        if (mountedSessionRef.current !== sessionId) return true;
        acceptSave(saved, current, targetRev, patch);
        if (staged.length && onAttachmentsInserted) {
          const submitted = splitContentTokens(current.content).tokens;
          const committed = splitContentTokens(saved.content).tokens;
          const created = new Map(notes.getSnapshot().attachments.map(row => [row.id, row]));
          const entries = staged.flatMap(({ token, file }) => {
            const row = created.get(committed[submitted.indexOf(token)]);
            return row ? [{ row, file }] : [];
          });
          onAttachmentsInserted(saved.id, entries.map(({file}) => file), entries.map(({row}) => row));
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
    });
    queueRef.current = run.catch(() => false);
    return run;
  }

  // 아직 확정하지 않은 태그·링크 입력도 저장하지 않은 변경으로 본다.
  const pendingInput = tagInput.trim() || (linkOpen ? linkValue.trim() : '');
  const pendingInputRef = useRef(pendingInput);
  const unavailableRef = useRef(unavailable);
  useLayoutEffect(() => {
    pendingInputRef.current = pendingInput;
    unavailableRef.current = unavailable;
  });

  function hasExplicitDirty(): boolean {
    if (!explicitSave || unavailableRef.current) return false;
    return isExplicitDraftDirty(draftRef.current, baseRef.current, pendingInputRef.current);
  }

  const explicitDirty = explicitSave && !unavailable
    && isExplicitDraftDirty(draft, baseSnapshot, pendingInput);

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
    if (explicitSave) return;
    function onVisibility() {
      if (document.visibilityState === 'hidden') void flushRef.current(false);
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [explicitSave]);

  // D-V2: 한 번에 하나만 재생한다. 미디어 이벤트는 버블링하지 않으므로 캡처 단계에서 받는다.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    function onPlay(event: Event) {
      dialog?.querySelectorAll<HTMLMediaElement>('video, audio').forEach((media) => {
        if (media !== event.target) media.pause();
      });
    }
    dialog.addEventListener('play', onPlay, true);
    return () => dialog.removeEventListener('play', onPlay, true);
  }, []);

  useEffect(() => {
    if (linkOpen) linkInputRef.current?.focus();
  }, [linkOpen]);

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
    const index = blockMenuIdRef.current;
    blockMenuIdRef.current = null;
    setBlockMenu(null);
    // 같은 주소의 카드가 둘일 수 있어 토큰이 아닌 블록 순번으로 버튼을 찾는다.
    if (restoreFocus && index !== null) {
      dialogRef.current?.querySelectorAll<HTMLElement>('[data-block-more]')[index]?.focus();
    }
  }

  function toggleBlockMenu(index: number) {
    const next = blockMenuIdRef.current === index ? null : index;
    blockMenuIdRef.current = next;
    setBlockMenu(next);
  }

  useEffect(() => {
    if (blockMenu === null) return undefined;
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

  /** 마지막으로 포커스가 있던 본문 조각의 커서 위치(전체 본문 기준). 포커스가 없었으면 본문 끝(D-M2). */
  function currentInsertOffset(): number {
    const parts = splitContentTokens(draftRef.current.content);
    const area = activeBodyRef.current?.isConnected ? activeBodyRef.current : null;
    const seg = Math.min(activeSegmentRef.current, parts.texts.length - 1);
    let offset = 0;
    for (let i = 0; i < seg; i++) offset += parts.texts[i].length + parts.tokens[i].length + 5;
    return focusedOnceRef.current && area
      ? offset + Math.min(area.selectionStart ?? parts.texts[seg].length, parts.texts[seg].length)
      : draftRef.current.content.length;
  }

  function openFilePicker() {
    if (preview || savingRef.current || attachingRef.current || committedIdRef.current === null) return;
    insertAtRef.current = currentInsertOffset();
    fileRef.current?.click();
  }

  function openLinkBar() {
    if (preview || savingRef.current || attachingRef.current) return;
    linkOpenRef.current = true;
    setLinkValue('');
    setLinkError('');
    setNotice('');
    setLinkOpen(true);
  }

  function closeLinkBar(restoreFocus: boolean) {
    linkOpenRef.current = false;
    setLinkOpen(false);
    setLinkError('');
    if (restoreFocus) pendingFocusRef.current = '#editorLink';
  }

  // D-L2: 마지막 커서 위치에 링크 카드 토큰을 넣고 기존 자동 저장 흐름으로 저장한다.
  function submitLink(): boolean {
    const raw = linkValue.trim();
    let href = '';
    try {
      href = new URL(raw).href.replace(/\[/g, '%5B').replace(/\]/g, '%5D');
    } catch {
      href = '';
    }
    if (!raw || !isValidLinkUrl(href)) {
      setLinkError(LINK_HINT);
      return false;
    }
    if (tokens.length >= QUICK_FILE_LIMIT) {
      setLinkError(LIMIT_NOTICE);
      return false;
    }
    const content = draftRef.current.content;
    const at = Math.min(Math.max(0, currentInsertOffset()), content.length);
    const before = content.slice(0, at);
    const after = content.slice(at);
    const inserted = `${before}${before && !before.endsWith('\n') ? '\n' : ''}![[${LINK_PREFIX}${href}]]`
      + `${after && !after.startsWith('\n') ? '\n' : ''}${after}`;
    closeLinkBar(true);
    updateDraft({ ...draftRef.current, content: inserted });
    return true;
  }

  async function insertFiles(files: File[]) {
    const id = committedIdRef.current;
    if (!id || attachingRef.current || savingRef.current || deletingRef.current || files.length === 0) return;
    if (explicitSave) {
      const current = draftRef.current;
      const room = QUICK_FILE_LIMIT - splitContentTokens(current.content).tokens.length;
      const messages: string[] = [];
      const tokens: string[] = [];
      const nextFiles = new Map(stagedFiles);
      for (const file of files.slice(0, room)) {
        const check = checkFile(file);
        if (!check.ok) {
          messages.push(fileMessage(file, new NotesError('invalid', check.reason)));
          continue;
        }
        const token = `draft-${crypto.randomUUID()}`;
        const url = URL.createObjectURL(file);
        stagedUrls.current.add(url);
        nextFiles.set(token, { file, url, kind: check.kind });
        tokens.push(`![[${token}]]`);
      }
      if (files.length > room) messages.push(`첨부는 10개까지예요 (${files.length - room}개 제외)`);
      setNotice(messages.join(' · '));
      if (tokens.length) {
        setStagedFiles(nextFiles);
        const point = Math.min(insertAtRef.current, current.content.length);
        const before = current.content.slice(0, point);
        const after = current.content.slice(point);
        const inserted = `${before}${before && !before.endsWith('\n') ? '\n' : ''}${tokens.join('\n')}`
          + `${after && !after.startsWith('\n') ? '\n' : ''}${after}`;
        updateDraft({ ...current, content: inserted });
      }
      return;
    }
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
        commitBase({ ...baseRef.current, content: item.content });
        draftRef.current = { ...draftRef.current, content: item.content };
        setDraft(draftRef.current);
        setSourceUrl(item.sourceUrl);
        setLinkMeta(item.linkMeta);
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

  async function changeThumbnail(file: File) {
    const id = committedIdRef.current;
    if (!id || settingThumbRef.current || deletingRef.current) return;
    settingThumbRef.current = true;
    setSettingThumb(true);
    setNotice('');
    const isCurrent = () => mountedSessionRef.current === sessionId && committedIdRef.current === id;
    try {
      const blob = await encodeUserThumbnail(file);
      if (!isCurrent() || deletingRef.current) return;
      const saved = await notes.setUserThumbnail(id, blob);
      if (!isCurrent() || deletingRef.current) return;
      thumbRef.current = saved.thumbnailLocalUri;
      setStatusText('썸네일을 바꿨어요');
    } catch {
      if (isCurrent() && !deletingRef.current) setNotice('썸네일을 바꾸지 못했어요. 20MB 이하의 이미지 파일을 선택해 주세요.');
    } finally {
      settingThumbRef.current = false;
      if (isCurrent()) setSettingThumb(false);
    }
  }

  async function deleteMemo() {
    const id = committedIdRef.current;
    if (!id || deletingRef.current || savingRef.current || settingThumbRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteFailed(false);
    closeMenu(false);
    clearTimer();
    try {
      // 삭제 의도가 우선이다. 마지막 변경 저장이 실패해도 삭제는 계속하고, 실행 취소는 마지막 저장본을 되살린다.
      if (!explicitSave) await flush(true);
      const { revision } = await notes.deleteItem(id);
      if (mountedSessionRef.current !== sessionId) return;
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
    if (savingRef.current || deletingRef.current || settingThumbRef.current || attachingRef.current) return;
    clearTimer();
    if (unavailable) {
      onClose();
      return;
    }
    if (explicitSave) {
      if (hasExplicitDirty()) {
        setDiscard(true);
        requestAnimationFrame(() => discardButton.current?.focus());
      } else onClose();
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

  const requestCloseRef = useRef(requestClose);
  const hasExplicitDirtyRef = useRef(hasExplicitDirty);
  const ignorePopCountRef = useRef(0);
  useLayoutEffect(() => {
    requestCloseRef.current = requestClose;
    hasExplicitDirtyRef.current = hasExplicitDirty;
  });

  useEffect(() => {
    if (!explicitDirty) return undefined;
    const currentState = readHistoryStateObject() ?? {};
    if (currentState[MEMO_EDITOR_HISTORY_GUARD] !== sessionId) {
      window.history.pushState({ ...currentState, [MEMO_EDITOR_HISTORY_GUARD]: sessionId }, '', window.location.href);
    }
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!hasExplicitDirtyRef.current()) return;
      event.preventDefault();
      event.returnValue = '';
    }
    function onPopState() {
      if (ignorePopCountRef.current > 0) {
        ignorePopCountRef.current -= 1;
        return;
      }
      if (!hasExplicitDirtyRef.current()) return;
      const state = readHistoryStateObject() ?? {};
      if (state[MEMO_EDITOR_HISTORY_GUARD] !== sessionId) {
        window.history.pushState({ ...state, [MEMO_EDITOR_HISTORY_GUARD]: sessionId }, '', window.location.href);
      }
      void requestCloseRef.current();
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('popstate', onPopState);
      if (readHistoryStateObject()?.[MEMO_EDITOR_HISTORY_GUARD] === sessionId) {
        ignorePopCountRef.current += 1;
        window.history.back();
      }
    };
  }, [explicitDirty, sessionId]);

  async function saveAndClose() {
    if (savingRef.current || deletingRef.current || attachingRef.current || settingThumbRef.current || composingRef.current) return;
    // 입력만 하고 Enter·추가를 누르지 않은 태그와 링크도 함께 저장한다. 잘못된 값이면 안내하고 닫지 않는다.
    if (tagInput.trim() && !addTag(tagInput)) return;
    if (linkOpen && linkValue.trim() && !submitLink()) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const edited = revisionRef.current !== savedRevisionRef.current;
      if (await flush(true) && mountedSessionRef.current === sessionId) {
        if (edited) onSaved?.();
        onClose();
      }
    } finally {
      savingRef.current = false;
      if (mountedSessionRef.current === sessionId) setSaving(false);
    }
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
        commitBase(nextBase);
        draftRef.current = next;
        savedRevisionRef.current = targetRev;
        failedRevisionRef.current = -1;
        setDraft(next);
        setSourceUrl(latest.sourceUrl);
        setLinkMeta(latest.linkMeta);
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
    const trimmed = texts[index].endsWith('\n') && texts[index + 1].startsWith('\n');
    const tail = trimmed ? texts[index + 1].slice(1) : texts[index + 1];
    nextTexts.splice(index, 2, texts[index] + tail);
    nextTokens.splice(index, 1);
    closeBlockMenu(false);
    setNotice('');
    setRemoved((rows) => [...rows, { token, ordinal: index, offset: texts[index].length, trimmed }]);
    pendingFocusRef.current = `[data-removed-token="${CSS.escape(token)}"]`;
    updateDraft({ ...draftRef.current, content: joinContentTokens(nextTexts, nextTokens) });
  }

  function restoreBlock(token: string, ordinal: number, offset: number, trimmed: boolean) {
    if (tokens.length >= QUICK_FILE_LIMIT) {
      // 그사이 빈 칸을 다른 첨부가 채웠다. 자리표시는 그대로 두고 안내만 한다(D-M6).
      setNotice('첨부는 10개까지예요. 다른 첨부를 뺀 뒤 되돌려 주세요.');
      return;
    }
    const at = Math.min(ordinal, tokens.length);
    const nextTexts = texts.slice();
    const nextTokens = tokens.slice();
    nextTokens.splice(at, 0, token);
    // 합쳐진 글을 뺀 자리에서 다시 둘로 가른다(앞뒤 글 사이 원래 위치 유지).
    const merged = texts[at] ?? '';
    const cut = Math.min(offset, merged.length);
    nextTexts.splice(at, 1, merged.slice(0, cut), `${trimmed ? '\n' : ''}${merged.slice(cut)}`);
    setNotice('');
    setRemoved((rows) => rows.filter((row) => row.token !== token));
    pendingFocusRef.current = `[data-token-id="${CSS.escape(token)}"] [aria-label="첨부 제거"]`;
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

  function linkTitleFor(token: string): string | null {
    return sourceUrl !== null && token === `${LINK_PREFIX}${sourceUrl}` ? linkMeta?.title ?? null : null;
  }

  function openViewer(url: string, token: string) {
    setViewer({ url, token });
  }

  function closeViewer() {
    const token = viewer?.token;
    setViewer(null);
    // 닫히면 포커스가 그 이미지 버튼으로 돌아간다(D-V3).
    if (token) pendingFocusRef.current = `[data-token-id="${CSS.escape(token)}"] [data-zoom]`;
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

  function addTag(raw: string): boolean {
    const normalized = normalizeTag(raw);
    if (!normalized) return true;
    try {
      const nextTags = normalizeTags([...draftRef.current.tags, normalized]);
      setTagInput('');
      setTagError('');
      updateDraft({ ...draftRef.current, tags: nextTags });
      return true;
    } catch (cause) {
      setTagError(errorMessage(cause).message);
      return false;
    }
  }

  function removeTag(tag: string) {
    setTagError('');
    updateDraft({ ...draftRef.current, tags: draftRef.current.tags.filter((t) => t !== tag) });
  }

  const suggestions = useMemo(() => suggestTags(items, tagInput, draft.tags), [items, tagInput, draft.tags]);

  return (
    <dialog id="memoDialog" ref={dialogRef} className={styles.dialog} aria-labelledby="memoDialogTitle"
      onCancel={(event) => {
        event.stopPropagation();
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        // 메뉴의 Esc는 에디터 닫기보다 먼저 처리한다.
        if (blockMenuIdRef.current !== null) closeBlockMenu(true);
        else if (linkOpenRef.current) closeLinkBar(true);
        else if (menuOpenRef.current) closeMenu(true);
        else void requestClose();
      }}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <h2 id="memoDialogTitle" data-align-group="dlgHead:center-y">{explicitSave ? '메모 편집' : '메모 작성'}</h2>
          {!unavailable && (
            <button id="editorMore" ref={moreRef} type="button" aria-label="더 보기" title="더 보기" className={styles.iconBtn}
              data-align-group="dlgHead:center-y" aria-haspopup="menu" aria-expanded={menuOpen} disabled={saving || deleting}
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
              onKeyDown={(event) => {
                if (event.key === 'Tab') closeMenu(false);
              }}>
              <button id="editorThumb" type="button" role="menuitem" className={styles.menuItem}
                aria-disabled={committedId === null || settingThumb || deleting} aria-busy={settingThumb}
                onClick={() => {
                  if (!committedId || settingThumbRef.current || deletingRef.current) return;
                  closeMenu(true);
                  thumbInputRef.current?.click();
                }}>썸네일 바꾸기</button>
            </div>
          )}
          <input ref={thumbInputRef} type="file" accept="image/*" aria-label="썸네일 이미지 선택" hidden onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void changeThumbnail(file);
          }} />
          <IconButton id="editorBack" icon="close" label="닫기" group="dlgHead:center-y"
            disabled={saving || deleting || attaching || settingThumb} onClick={() => void requestClose()} />
        </header>

        {unavailable ? (
          <div className={styles.unavailable}>
            <p role="alert">이 메모를 찾을 수 없어요. 삭제되었거나 사용할 수 없는 메모입니다.</p>
          </div>
        ) : (
          <>
            {discard && <div id="memoDiscardWarn" className={styles.discard}>
              <span role="status">수정 중인 내용을 버릴까요?</span>
              <button type="button" className={styles.actionBtn} onClick={() => {
                setDiscard(false);
                activeBodyRef.current?.focus();
              }}>계속 편집</button>
              <button type="button" className={styles.actionBtn} ref={discardButton} onClick={onClose}>버리기</button>
            </div>}
            <div className={styles.dialogBody} aria-busy={saving}>
            <div className={styles.paper} aria-busy={attaching}>
              <p className={styles.date} data-align-group="editor-paper:left,right">{formatFullDate(createdAt)}</p>
              <input id="editorTitle" type="text" className={styles.titleInput}
                data-align-group="editor-paper:left,right"
                placeholder="제목" maxLength={LIMITS.itemTitle} aria-label="메모 제목" readOnly={attaching || saving}
                value={draft.title}
                onCompositionStart={() => { composingRef.current = true; clearTimer(); }}
                onCompositionEnd={() => { composingRef.current = false; scheduleSave(); }}
                onChange={(event) => updateDraft({ ...draftRef.current, title: event.target.value })} />

              {isSafeHttpUrl(sourceUrl) && !tokens.includes(`${LINK_PREFIX}${sourceUrl}`) && (
                <a className={styles.mediaLink} href={sourceUrl} target="_blank" rel="noopener noreferrer"
                  data-align-group="editor-paper:left,right">
                  {sourceUrl}
                </a>
              )}

              {preview ? (
                <div data-align-group="editor-paper:left,right">
                  <MarkdownPreview texts={texts} renderBlock={(index) => (
                    <MediaBlock tokenId={tokens[index]} attachment={ownedAttachments.get(tokens[index]) ?? null}
                      staged={stagedFiles.get(tokens[index])}
                      title={draft.title} linkTitle={linkTitleFor(tokens[index])} actions={null} onZoom={openViewer} />
                  )} />
                </div>
              ) : (
                <>
                  {texts.map((segment, index) => (
                    <div key={`seg-${index}`} className={styles.segment} data-align-group="editor-paper:left,right">
                      <div className={styles.field}>
                      {index === 0 && <span className={styles.label} id="editorBodyLabel">내용</span>}
                      <textarea
                        id={index === 0 ? 'editorBody' : undefined}
                        ref={(el) => { if (index === activeSegmentRef.current || (index === 0 && !activeBodyRef.current)) activeBodyRef.current = el; }}
                        className={`${styles.bodyArea} ${tokens.length > 0 ? styles.segmentArea : ''}`}
                        aria-label={index === 0 ? '메모 본문' : `메모 본문 ${index + 1}`}
                        aria-labelledby={index === 0 ? 'editorBodyLabel' : undefined}
                        placeholder={index === 0 ? '내용을 입력하세요' : '이어서 적기'}
                        value={segment} readOnly={attaching || saving}
                        onFocus={(event) => {
                          focusedOnceRef.current = true;
                          activeSegmentRef.current = index;
                          activeBodyRef.current = event.currentTarget;
                        }}
                        onCompositionStart={() => { composingRef.current = true; clearTimer(); }}
                        onCompositionEnd={() => { composingRef.current = false; scheduleSave(); }}
                        onChange={(event) => updateSegment(index, event.target.value)} />
                      </div>
                      {removed.filter((row) => Math.min(row.ordinal, tokens.length) === index).map((row) => (
                        <div key={row.token} className={styles.removedSlot}>
                          <span>첨부를 뺐어요</span>
                          <button type="button" data-removed-token={row.token} className={styles.actionBtn}
                            onClick={() => restoreBlock(row.token, row.ordinal, row.offset, row.trimmed)}>되돌리기</button>
                        </div>
                      ))}
                      {index < tokens.length && (
                        <MediaBlock tokenId={tokens[index]} attachment={ownedAttachments.get(tokens[index]) ?? null}
                          staged={stagedFiles.get(tokens[index])}
                          title={draft.title} linkTitle={linkTitleFor(tokens[index])} onZoom={openViewer}
                          actions={(
                            <BlockActions open={blockMenu === index} first={index === 0}
                              last={index === tokens.length - 1} busy={attaching || saving}
                              onToggle={() => toggleBlockMenu(index)}
                              onOpen={() => { blockMenuIdRef.current = index; setBlockMenu(index); }}
                              onClose={() => closeBlockMenu(false)}
                              onMove={(delta) => moveBlock(index, delta)}
                              onRemove={() => removeBlock(index)} />
                          )} />
                      )}
                    </div>
                  ))}
                </>
              )}

              <label className={styles.field}>노트 위치
                <select id="editorBook" className={styles.bookSelect} value={draft.bookId} disabled={saving || attaching}
                  onChange={(event) => updateDraft({ ...draftRef.current, bookId: event.target.value })}>
                  {books.map((book) => <option key={book.id} value={book.id}>
                    {book.isDefault ? '책상 위 (미분류)' : book.name}
                  </option>)}
                </select>
              </label>

              <section id="editorTags" className={styles.tagsSection} aria-label="태그"
                data-align-group="editor-paper:left,right">
                <h3>태그</h3>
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
            {linkError && <p id="editorLinkError" role="alert" className={styles.notice}>{linkError}</p>}

            {linkOpen ? (
              <form id="editorLinkBar" aria-label="링크 추가" noValidate className={styles.toolbar}
                onSubmit={(event) => { event.preventDefault(); submitLink(); }}>
                <input id="editorLinkInput" ref={linkInputRef} type="url" aria-label="링크 주소" className={styles.linkInput}
                  placeholder="https://" value={linkValue}
                  aria-describedby={linkError ? 'editorLinkError' : undefined}
                  onChange={(event) => { setLinkValue(event.target.value); setLinkError(''); }} />
                <button type="submit" className={styles.actionBtn}>추가</button>
                <button type="button" className={styles.actionBtn} onClick={() => closeLinkBar(true)}>취소</button>
              </form>
            ) : (
              <div id="editorToolbar" role="toolbar" aria-label="서식 도구"
                className={styles.toolbar}>
                <button id="editorAttach" type="button" aria-label="첨부" className={styles.toolBtn}
                  disabled={preview || attaching} aria-disabled={committedId === null}
                  title={committedId === null ? '메모를 한 번 저장한 뒤 첨부할 수 있어요' : '첨부 미디어 추가'}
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
                <button type="button" aria-label="굵게" title="굵게" className={styles.toolBtn} disabled={preview}
                  onPointerDown={(event) => event.preventDefault()} onClick={() => onFormat('bold')}>
                  <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z" />
                  </svg>
                </button>
                <button type="button" aria-label="기울임" title="기울임" className={styles.toolBtn} disabled={preview}
                  onPointerDown={(event) => event.preventDefault()} onClick={() => onFormat('italic')}>
                  <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                    <path d="M19 4h-9M14 20H5M15 4 9 20" />
                  </svg>
                </button>
                <button id="editorLink" type="button" aria-label="링크" title="링크 추가" className={styles.toolBtn} disabled={preview || attaching}
                  onPointerDown={(event) => event.preventDefault()} onClick={openLinkBar}>
                  <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
                  </svg>
                </button>
                <button type="button" aria-label="글머리 목록" title="글머리 목록" className={styles.toolBtn} disabled={preview}
                  onPointerDown={(event) => event.preventDefault()} onClick={() => onFormat('ul')}>
                  <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                    <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" strokeLinecap="round" />
                  </svg>
                </button>
                <button type="button" aria-label="번호 목록" title="번호 목록" className={styles.toolBtn} disabled={preview}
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
            )}
            </div>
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
                    <button type="button" className={styles.actionBtn}
                      onClick={() => void (explicitSave ? saveAndClose() : flush(true))}>재시도</button>
                  )}
                  {canDiscard && (
                    <button type="button" className={styles.actionBtn} onClick={onClose}>편집 폐기</button>
                  )}
                </>
              )}
            </div>
            <footer className={styles.footer}>
              {committedId && <button id="editorDelete" type="button" className={styles.danger}
                data-align-group="dlgFoot:center-y" disabled={deleting || attaching || saving || settingThumb}
                onClick={() => void deleteMemo()}>삭제</button>}
              <span id="editorStatus" role="status" className={styles.status}
                data-align-group={committedId ? 'dlgFoot:center-y' : undefined}>{statusText}</span>
              <button id="editorSave" type="button" className={styles.primary} data-primary-cta="true"
                data-align-group={committedId ? 'dlgFoot:center-y' : undefined} disabled={saving || deleting || attaching || settingThumb}
                onClick={() => void saveAndClose()}>저장</button>
            </footer>
            {viewer && <MediaViewer url={viewer.url} onClose={closeViewer} />}
          </>
        )}
      </div>
    </dialog>
  );
}
