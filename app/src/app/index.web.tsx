// @ts-expect-error Expo web CSS side-effect import (no global *.css d.ts in repo)
import '@/styles/tokens.css';

import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { type FormEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { checkFile, proceduralFace } from '@/data/capture';
import {
  type Book, displayTitle, formatMemoDate, type Item, notes, NotesError, QUICK_FILE_LIMIT, rankTags, shelfBooks, useNotes,
} from '@/data/notes';
import { useSyncStatus } from '@/data/syncEngine';
import BookSheet, { coverClass, CoverFace } from '@/features/books/BookSheet.web';
import { fileMessage, useCapture } from '@/features/capture/useCapture.web';
import { useClipboardSuggest } from '@/features/capture/useClipboardSuggest.web';
import MemoEditor from '@/features/editor/MemoEditor.web';
// @ts-expect-error Expo web CSS Module import (no global *.module.css d.ts in repo)
import rawStyles from '@/features/home/home.module.css';
import { useFileUrl } from '@/platform/media.web';

const styles = rawStyles as Record<string, string>;
const UNDO_MS = 5000;
const UNDO_FAIL_MS = 2000;
// 정리는 페이지 로드당 1회다. 홈이 다시 마운트돼도 되풀이하지 않는다(WP-2C-1).
let purgeStarted = false;

interface UndoState { key: number; itemId: string; revision: number; busy: boolean; note: string }

function MemoThumb({ item, alignment }: { item: Item; alignment: string }) {
  const { pattern, glyph } = proceduralFace(item);
  const url = useFileUrl(item.thumbnailLocalUri);
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className={`${styles.memoThumb} ${styles[`face${pattern}`]}`} aria-hidden="true"
      style={{ backgroundColor: item.color }} data-align-group={alignment}
      data-layout-ignore="G5b: 메모 본문에서 결정한 썸네일 색">
      <span className={styles.faceGlyph}>{glyph}</span>
      {url && broken !== url && <img className={styles.thumbImg} src={url} alt="" onError={() => setBroken(url)} />}
    </span>
  );
}

interface DraftFile { key: number; file: File }

// 초안 첨부 칩: 사진은 미리보기, 영상·음악은 글자 하나로 구분한다(WP-2B-1 D-C3).
function DraftChip({ draft, onRemove }: { draft: DraftFile; onRemove: () => void }) {
  const { file } = draft;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file.type.startsWith('image/')) return undefined;
    let current = true;
    let objectUrl: string | null = null;
    void Promise.resolve().then(() => {
      if (!current) return;
      objectUrl = URL.createObjectURL(file);
      setUrl(objectUrl);
    });
    return () => {
      current = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file]);
  const name = file.name || '파일';
  return (
    <li className={styles.draftChip} data-align-group="chips:center-y">
      <span className={styles.draftThumb} aria-hidden="true" data-align-group="chips:center-y">
        {url ? <img src={url} alt="" /> : file.type.startsWith('video/') ? 'V' : 'M'}
      </span>
      <span className={styles.draftName} data-layout-ignore="G3: 첨부 이름은 한 줄 말줄임">{name}</span>
      <button type="button" className={styles.draftRemove} aria-label={`${name} 제거`} onClick={onRemove}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.75" strokeLinecap="round">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </li>
  );
}

function saveMessage(error: unknown): string {
  if (error instanceof NotesError) {
    if (error.code === 'quota') return '저장 공간이 부족해 저장하지 못했어요.';
    if (error.code === 'book_unavailable') return '노트를 찾지 못해 저장하지 못했어요. 다시 시도해 주세요.';
  }
  return '저장하지 못했어요. 다시 시도해 주세요.';
}

// 공유로 들어온 값은 초안을 덮지 않고 끝에 덧붙인다. 이미 끝에 있으면 다시 붙이지 않는다(WP-2B-2 D-S2).
function appendShared(current: string, shared: string): string {
  if (!current.trim()) return shared;
  if (current.trimEnd().endsWith(shared)) return current;
  return `${current.trimEnd()}\n${shared}`;
}

function initialize() {
  // The repository reports initialization errors through its snapshot.
  void notes.init().catch(() => undefined);
}

export default function HomeScreen() {
  const router = useRouter();
  const { url, title, text } = useLocalSearchParams<{ url?: string; title?: string; text?: string }>();
  const shared = url || [title, text].filter(Boolean).join('\n');
  const [previousShare, setPreviousShare] = useState(shared);
  const [draft, setDraft] = useState(shared);
  if (shared !== previousShare) {
    setPreviousShare(shared);
    if (shared) setDraft((current) => appendShared(current, shared));
  }

  const { status, books, items, attachments, defaultBookId, persistDenied, storageNoticeDismissed } = useNotes();
  const { user } = useSyncStatus();
  const showStorageNotice = !user && !storageNoticeDismissed && (persistDenied || items.length >= 20);
  const [dismissError, setDismissError] = useState(false);
  const [filterBookId, setFilterBookId] = useState<string | null>(null);
  const [filterTag, setFilterTag] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ book: Book | null; trigger: HTMLButtonElement } | null>(null);
  const [editor, setEditor] = useState<{
    sessionId: number; itemId: string | null; bookId: string; initialContent?: string; trigger: HTMLButtonElement;
  } | null>(null);
  const editorSessionSeq = useRef(0);
  const activeBook = books.find((book) => book.id === filterBookId);
  const effectiveFilter = activeBook?.id;
  const shelf = useMemo(() => shelfBooks(books, items), [books, items]);
  const tagCounts = useMemo(() => rankTags(items), [items]);
  const effectiveTag = filterTag && tagCounts.some(({ tag }) => tag === filterTag) ? filterTag : null;
  const shown = useMemo(
    () => items.filter((item) => (!effectiveFilter || item.bookId === effectiveFilter)
      && (!effectiveTag || item.tags.includes(effectiveTag))),
    [items, effectiveFilter, effectiveTag],
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const savingRef = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const newBookButton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const firstReady = useRef(true);
  const latestShare = useRef(shared);
  const fileInput = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<DraftFile[]>([]);
  const draftsRef = useRef(drafts);
  const draftSeq = useRef(0);
  const notifyRef = useRef<(message: string) => void>(() => undefined);
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [undoHover, setUndoHover] = useState(false);
  const [undoFocus, setUndoFocus] = useState(false);
  const undoSeq = useRef(0);
  const undoRemaining = useRef(UNDO_MS);
  useLayoutEffect(() => { draftsRef.current = drafts; }, [drafts]);
  const addDraftFiles = useCallback((files: File[]) => {
    const accepted: File[] = [];
    let rejected = '';
    for (const file of files) {
      const check = checkFile(file);
      if (!check.ok) {
        rejected ||= fileMessage(file, new NotesError('invalid', check.reason));
      } else if (draftsRef.current.length + accepted.length >= QUICK_FILE_LIMIT) {
        rejected ||= `첨부는 ${QUICK_FILE_LIMIT}개까지 담을 수 있어요.`;
      } else {
        accepted.push(file);
      }
    }
    if (accepted.length) {
      setDrafts((current) => [...current, ...accepted.map((file) => ({ key: ++draftSeq.current, file }))]);
    }
    if (rejected) notifyRef.current(rejected);
  }, []);
  const capture = useCapture({
    enabled: status !== 'error' && !sheet && !editor, targetBookId: effectiveFilter, onDraftFiles: addDraftFiles,
  });
  useLayoutEffect(() => { notifyRef.current = capture.notify; }, [capture.notify]);

  useEffect(initialize, []);
  // 30일 지난 삭제분 정리. 첫 화면을 막지 않도록 다음 이벤트 루프로 미루고, 실패는 다음 실행에서 다시 시도한다.
  useEffect(() => {
    if (status !== 'ready' || purgeStarted) return;
    purgeStarted = true;
    setTimeout(() => {
      notes.purgeExpired().catch((error: unknown) => {
        // 사용자에게 보일 필요가 없는 백그라운드 정리다. 원인만 남긴다.
        console.warn('purge_failed', error instanceof NotesError ? error.code : 'unknown');
      });
    }, 0);
  }, [status]);

  const closeUndo = useCallback(() => {
    setUndo(null);
    setUndoHover(false);
    setUndoFocus(false);
  }, []);
  // 5초 타이머. 포인터가 위에 있거나 포커스가 안에 있으면 멈추고, 벗어나면 남은 시간부터 다시 센다(WCAG 2.2.1).
  const undoKey = undo?.key;
  const undoTicking = undo !== null && !undo.busy && !undo.note && !undoHover && !undoFocus;
  useEffect(() => {
    if (undoKey === undefined || !undoTicking) return undefined;
    const startedAt = Date.now();
    const timer = setTimeout(closeUndo, undoRemaining.current);
    return () => {
      clearTimeout(timer);
      // 새 삭제가 이미 이 스낵바를 대체했다면(undoSeq 가 앞서 있음) 새로 채운 5초를 깎지 않는다.
      if (undoSeq.current === undoKey) {
        undoRemaining.current = Math.max(0, undoRemaining.current - (Date.now() - startedAt));
      }
    };
  }, [undoKey, undoTicking, closeUndo]);
  const undoNote = undo?.note;
  useEffect(() => {
    if (!undoNote) return undefined;
    const timer = setTimeout(closeUndo, UNDO_FAIL_MS);
    return () => clearTimeout(timer);
  }, [undoNote, closeUndo]);

  async function runUndo() {
    if (!undo || undo.busy) return;
    const target = undo;
    setUndo({ ...target, busy: true });
    try {
      await notes.restoreItem(target.itemId, target.revision);
      // 그 사이 새 삭제가 이 스낵바를 대체했다면 건드리지 않는다.
      setUndo((current) => current?.key === target.key ? null : current);
      setUndoHover(false);
      setUndoFocus(false);
    } catch (error) {
      const gone = error instanceof NotesError && error.code === 'book_unavailable';
      setUndo((current) => current?.key === target.key
        ? { ...target, busy: false, note: gone ? '노트가 삭제되어 되살릴 수 없어요' : '되살리지 못했어요' } : current);
    }
  }
  // D-S3: 공유 값을 초안에 옮긴 뒤 주소에서 지워 새로고침·뒤로가기로 다시 들어오지 않게 한다.
  useEffect(() => {
    if (!shared) return undefined;
    // 라우터가 마운트된 뒤에 지워야 첫 진입에서도 반영된다.
    const timer = setTimeout(() => router.setParams({ url: undefined, title: undefined, text: undefined }), 0);
    return () => clearTimeout(timer);
  }, [shared, router]);
  const knownUrls = useMemo(() => items.flatMap((item) => item.sourceUrl ? [item.sourceUrl] : []), [items]);
  const clip = useClipboardSuggest({ enabled: status === 'ready' && !sheet && !editor, knownUrls });
  async function saveSuggested(url: string) {
    clip.dismiss();
    try {
      await notes.addTextItem(url, effectiveFilter);
      setNow(Date.now());
    } catch (error) {
      setSaveError(saveMessage(error));
    }
  }
  useLayoutEffect(() => { latestShare.current = shared; }, [shared]);

  useEffect(() => {
    if (status !== 'ready' || !firstReady.current) return;
    firstReady.current = false;
    if (!items.length) input.current?.focus();
  }, [status, items.length]);

  useEffect(() => {
    if (!menuOpen) return;
    menu.current?.querySelector('a')?.focus();

    function closeMenu() {
      setMenuOpen(false);
      menuButton.current?.focus();
    }
    function onOutsideClick(event: MouseEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target) && !menuButton.current?.contains(event.target)) {
        closeMenu();
      }
    }
    function onEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeMenu();
    }
    document.addEventListener('click', onOutsideClick);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('click', onOutsideClick);
      document.removeEventListener('keydown', onEscape);
    };
  }, [menuOpen]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft;
    const saved = drafts;
    if (savingRef.current || (!text.trim() && !saved.length)) return;
    savingRef.current = true;
    setSaving(true);
    try {
      if (saved.length) {
        const files = saved.map(({ file }) => file);
        const { item, attachments } = await notes.addQuickItem({ content: text, files, bookId: effectiveFilter });
        capture.enqueueMedia(item.id, files, attachments);
      } else {
        await notes.addTextItem(text, effectiveFilter);
      }
      // 저장 중에 이어 친 글자·추가한 첨부는 다음 초안으로 남긴다.
      setDraft((current) => current === text ? '' : current);
      setDrafts((current) => current.filter((row) => !saved.includes(row)));
      setSaveError('');
      setNow(Date.now());
      if (shared && latestShare.current === shared && input.current) {
        router.setParams({ url: undefined, title: undefined, text: undefined });
      }
    } catch (error) {
      setSaveError(saveMessage(error));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const bookNames = new Map(books.map((book) => [book.id, book.name]));
  function openSheet(book: Book | null, trigger: HTMLButtonElement) {
    setMenuOpen(false);
    setEditor(null);
    setSheet({ book, trigger });
  }
  function openEditor(itemId: string | null, trigger: HTMLButtonElement, initialContent?: string) {
    const targetBookId = effectiveFilter ?? defaultBookId ?? books[0]?.id;
    if (!targetBookId) return;
    setMenuOpen(false);
    setSheet(null);
    editorSessionSeq.current += 1;
    setEditor({ sessionId: editorSessionSeq.current, itemId, bookId: targetBookId, initialContent, trigger });
  }

  return <div className={styles.scroll}>
    <main id="home" className={styles.root}>
      <header id="homeHeader" className={styles.header} data-align-group="head:center-y">
        <h1 id="homeTitle" data-align-group="head:center-y">
          <button id="homeAllBooks" type="button" aria-label="내 노트 전체 보기" className={styles.allBooks}
            onClick={() => setFilterBookId(null)}>
            내 노트{activeBook && <small data-layout-ignore="G3: 필터 이름은 한 줄 말줄임">· {activeBook.name}</small>}
          </button>
        </h1>
        <button id="homeNewBook" ref={newBookButton} type="button" aria-label="새 노트" className={styles.newBook}
          data-align-group="head:center-y" disabled={status !== 'ready'}
          onClick={(event) => openSheet(null, event.currentTarget)}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M11 4v14M4 11h14" />
          </svg>
        </button>
        <button id="homeMenuButton" ref={menuButton} type="button" aria-label="메뉴"
          aria-haspopup="menu" aria-expanded={menuOpen} aria-controls="homeMenu" className={styles.menuButton}
          data-align-group="head:center-y" onClick={() => setMenuOpen(!menuOpen)}>⋮</button>
        {menuOpen && (
          <div id="homeMenu" ref={menu} role="menu" className={styles.menu} onKeyDown={(event) => {
            const links = Array.from(event.currentTarget.querySelectorAll('a'));
            const index = links.indexOf(document.activeElement as HTMLAnchorElement);
            const target = {
              ArrowDown: (index + 1) % links.length,
              ArrowUp: (index + links.length - 1) % links.length,
              Home: 0,
              End: links.length - 1,
            }[event.key];
            if (target === undefined) return;
            event.preventDefault();
            links[target]?.focus();
          }}>
            <Link id="homeMenuLegacy" role="menuitem" href="/legacy" onPress={() => setMenuOpen(false)}>기존 자료</Link>
            <Link id="homeMenuSettings" role="menuitem" href="/settings" onPress={() => setMenuOpen(false)}>설정</Link>
          </div>
        )}
      </header>
      {status === 'ready' && (
        <section id="shelf" aria-labelledby="shelfLabel">
          <h2 id="shelfLabel" className={styles.visuallyHidden}>노트 책장</h2>
          <ul id="shelfList" className={styles.shelf} aria-label="최근 수정한 노트">
            {shelf.map((book) => (
              <li key={book.id} data-book-id={book.id} className={styles.bookTile} data-align-group="shelf:top,bottom">
                <button type="button" data-book-id={book.id} aria-pressed={effectiveFilter === book.id}
                  className={`${styles.coverButton} ${coverClass(book.coverPreset)}`}
                  onClick={() => setFilterBookId(effectiveFilter === book.id ? null : book.id)}>
                  <CoverFace uri={book.coverLocalUri} name={book.name} />
                </button>
                <button type="button" aria-label={`${book.name} 편집`} className={styles.coverEdit}
                  onClick={(event) => openSheet(book, event.currentTarget)}>
                  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="currentColor">
                    <circle cx="5" cy="11" r="1.5" /><circle cx="11" cy="11" r="1.5" /><circle cx="17" cy="11" r="1.5" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section id="quickPane" className={styles.pane} aria-labelledby="quickPaneLabel">
        <h2 id="quickPaneLabel" className={styles.visuallyHidden}>메모</h2>
        {showStorageNotice && (
          <aside id="storageNotice" role="status" className={styles.storageNotice} data-align-group="pane:left,right">
            <p>{persistDenied
              ? '브라우저가 영구 저장을 허용하지 않아 데이터가 지워질 수 있어요. 로그인해 동기화하거나 백업해 두세요.'
              : '브라우저가 로컬 데이터를 지울 수 있어요. 로그인해 동기화하거나 설정에서 백업해 두세요.'}</p>
            <div className={styles.storageActions}>
              <Link id="storageNoticeAction" href="/settings">설정으로 가기</Link>
              <button id="storageNoticeDismiss" type="button" onClick={() => {
                setDismissError(false);
                void notes.dismissStorageNotice().catch(() => setDismissError(true));
              }}>닫기</button>
            </div>
            {dismissError && <p role="alert">안내를 닫지 못했어요. 다시 시도해 주세요.</p>}
          </aside>
        )}
        {clip.suggestion && (
          <div id="clipSuggest" role="status" className={styles.clipSuggest} data-align-group="pane:left,right">
            <p className={styles.clipText}>복사한 링크를 저장할까요?<small data-layout-ignore="G3: 도메인은 한 줄 말줄임">{clip.suggestion.host}</small></p>
            <button id="clipSave" type="button" className={styles.clipSave}
              onClick={() => { void saveSuggested(clip.suggestion?.url ?? ''); }}>저장</button>
            <button id="clipDismiss" type="button" aria-label="제안 닫기" className={styles.draftRemove} onClick={clip.dismiss}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.75" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
        )}
        <form id="quickForm" className={styles.quickForm} aria-busy={saving} onSubmit={submit}
          data-align-group="pane:left,right;tools-left:left;tools-right:right">
          {drafts.length > 0 && (
            <ul id="quickAttachments" aria-label="첨부할 파일" className={styles.draftList}
              data-align-group="pane:left,right">
              {drafts.map((row) => (
                <DraftChip key={row.key} draft={row}
                  onRemove={() => setDrafts((current) => current.filter((other) => other !== row))} />
              ))}
            </ul>
          )}
          <div className={styles.inputWrap}>
            <label htmlFor="quickInput" className={styles.visuallyHidden}>빠른 메모</label>
            <textarea id="quickInput" ref={input} className={styles.input}
              placeholder="아이디어를 적거나 붙여넣기" autoComplete="off" enterKeyHint="enter"
              aria-describedby="quickError" disabled={status === 'error'} value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // Enter는 개행이다. 저장은 완료 버튼 또는 Ctrl/⌘+Enter.
                if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
                event.preventDefault();
                if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
                event.currentTarget.form?.requestSubmit();
              }}
            />
            <button id="quickExpand" type="button" aria-label="전체 화면으로 작성" className={styles.expandButton}
              disabled={status !== 'ready' || drafts.length > 0}
              aria-describedby={drafts.length > 0 ? 'quickExpandHint' : undefined}
              onClick={(event) => openEditor(null, event.currentTarget, draft)}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
              </svg>
            </button>
            <span id="quickExpandHint" className={styles.visuallyHidden}>첨부가 있으면 여기서 저장해 주세요</span>
          </div>
          <div id="quickBar" className={styles.quickBar}>
            <div id="quickTools" role="toolbar" aria-label="빠른 입력 도구" className={styles.quickTools}
              data-align-group="tools-left:left">
              {/* 누르는 동안 입력창 포커스를 유지해 도구 바가 닫히지 않게 한다. */}
              <button id="quickAttach" type="button" aria-label="첨부" className={styles.toolButton}
                disabled={status === 'error'} onPointerDown={(event) => event.preventDefault()}
                onClick={() => fileInput.current?.click()}>
                <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20.5 11.5 12.6 19.4a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" />
                </svg>
              </button>
            </div>
            {/* 누르는 동안 입력창 포커스를 유지해 입력 도구가 닫히지 않게 한다. */}
            <button id="quickDone" type="submit" aria-label="완료" className={styles.doneButton}
              data-align-group="tools-right:right" aria-busy={saving}
              disabled={status !== 'ready' || (!draft.trim() && drafts.length === 0)}
              onPointerDown={(event) => event.preventDefault()}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5 10 17.5 19 7" />
              </svg>
            </button>
          </div>
          <input id="quickFile" ref={fileInput} type="file" multiple accept="image/*,video/*,audio/*" hidden
            tabIndex={-1} aria-hidden="true" onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              // 같은 파일을 다시 고를 수 있게 값을 비운다.
              event.currentTarget.value = '';
              addDraftFiles(files);
            }} />
        </form>
          <p id="quickError" role="alert" className={styles.error}>{status !== 'error' && saveError}</p>
          {status === 'ready' && tagCounts.length > 0 && (
            <div id="memoTags" role="group" aria-label="태그 필터" className={styles.memoTags}
              data-align-group="pane:left,right">
              <button type="button" aria-pressed={effectiveTag === null} className={styles.tagButton}
                onClick={() => setFilterTag(null)}>전체</button>
              {tagCounts.map(({ tag }) => (
                <button key={tag} type="button" aria-pressed={effectiveTag === tag} className={styles.tagButton}
                  onClick={() => setFilterTag(effectiveTag === tag ? null : tag)}>#{tag}</button>
              ))}
            </div>
          )}
          {(status === 'idle' || status === 'loading') && <p id="homeLoading" role="status">불러오는 중…</p>}
          {status === 'error' && (
            <div id="homeInitError" role="alert" className={styles.initError}>
              <p>이 브라우저에 메모를 저장할 수 없어요.</p>
              <button id="homeRetry" type="button" onClick={initialize}>다시 시도</button>
            </div>
          )}
          {status === 'ready' && (shown.length === 0 ? (
            <p id="memoEmpty" className={styles.empty} data-align-group="pane:left,right">
              {effectiveTag
                ? `#${effectiveTag} 태그가 붙은 메모가 없습니다.`
                : activeBook ? '이 노트에는 아직 메모가 없습니다.' : '아직 메모가 없어요. 위 입력창에 첫 아이디어를 적어 보세요.'}
            </p>
          ) : (
            <ul id="memoList" aria-label="메모 목록" className={styles.list} data-align-group="pane:left,right">
              {shown.map((item) => {
                const alignment = `row-${item.id}:center-y`;
                const title = displayTitle(item);
                return (
                  <li key={item.id} className={styles.memoRow} data-item-id={item.id} data-type={item.type}
                    data-align-group={alignment}>
                    <MemoThumb item={item} alignment={alignment} />
                    <div className={styles.memoText} data-align-group={alignment}>
                      <p className={styles.memoTitle} data-layout-ignore="G3: 메모 제목은 한 줄로 표시">{title}</p>
                      <p className={styles.memoMeta}>
                        {bookNames.get(item.bookId) ?? '노트 없음'} · {formatMemoDate(item.createdAt, now)}
                      </p>
                    </div>
                    <button type="button" className={styles.memoOpen} aria-label={`${title} 열기`}
                      onClick={(event) => openEditor(item.id, event.currentTarget)} />
                  </li>
                );
              })}
            </ul>
          ))}
        </section>
        {capture.dragging && (
          <div id="dropOverlay" className={styles.dropOverlay} aria-hidden="true">
            <p>여기에 놓으면 메모로 저장돼요</p>
          </div>
        )}
        <div className={styles.toastStack}>
          {/* 영역은 항상 DOM에 둔다(aria-live). 포커스를 빼앗지 않는다. */}
          <div id="itemUndo" role="status" aria-live="polite" className={styles.undo}
            onPointerEnter={() => setUndoHover(true)} onPointerLeave={() => setUndoHover(false)}
            onFocus={() => setUndoFocus(true)}
            onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setUndoFocus(false); }}>
            {undo && (
              <>
                <span>{undo.note || '메모를 삭제했어요'}</span>
                {!undo.note && (
                  <button id="itemUndoAction" type="button" className={styles.undoAction} disabled={undo.busy}
                    onClick={() => void runUndo()}>실행 취소</button>
                )}
              </>
            )}
          </div>
          <div id="captureToast" role="status" aria-live="polite" className={styles.toast}>{capture.toast}</div>
        </div>
        {sheet && <BookSheet open book={sheet.book} books={books}
          itemCount={sheet.book ? items.filter((item) => item.bookId === sheet.book?.id).length : 0}
          onClose={({ deletedId }) => {
            if (deletedId) setFilterBookId(null);
            setSheet(null);
            (deletedId || !sheet.trigger.isConnected ? newBookButton.current : sheet.trigger)?.focus();
          }} />}
        {editor && <MemoEditor key={editor.sessionId} sessionId={editor.sessionId} itemId={editor.itemId}
          initialBookId={editor.bookId} initialContent={editor.initialContent}
          books={books} items={items} attachments={attachments}
          onDeleted={(itemId, revision) => {
            // 새 삭제가 이전 삭제의 실행 취소 기회를 대신한다(한 번에 하나).
            undoRemaining.current = UNDO_MS;
            undoSeq.current += 1;
            setUndo({ key: undoSeq.current, itemId, revision, busy: false, note: '' });
          }}
          onAttachmentsInserted={(itemId, files, created) => capture.enqueueMedia(itemId, files, created)}
          onCommittedInitialDraft={(committed) => {
            setDraft((current) => current === committed ? '' : current);
          }}
          onClose={() => {
            const trigger = editor.trigger;
            setEditor(null);
            setNow(Date.now());
            requestAnimationFrame(() => {
              (trigger.isConnected ? trigger : input.current)?.focus();
            });
          }} />}
    </main>
  </div>;
  }
