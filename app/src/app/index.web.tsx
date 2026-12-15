// @ts-expect-error Expo web CSS side-effect import (no global *.css d.ts in repo)
import '@/styles/tokens.css';

import { Link, useLocalSearchParams, usePathname, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';


import {
  type Book, displayTitle, extractLinkCards, formatMemoDate, type Item, notes, NotesError, rankTags, shelfBooks, useNotes,
} from '@/data/notes';
import { useSyncStatus } from '@/data/syncEngine';
import BookSheet, { coverClass, coverColor, CoverFace } from '@/features/books/BookSheet.web';
import TypingDock from '@/features/capture/TypingDock.web';
import { useCapture } from '@/features/capture/useCapture.web';
import { useClipboardSuggest } from '@/features/capture/useClipboardSuggest.web';
import MemoEditor from '@/features/editor/MemoEditor.web';
// @ts-expect-error Expo web CSS Module import (no global *.module.css d.ts in repo)
import rawStyles from '@/features/home/home.module.css';
import IconButton from '@/ui/IconButton.web';

const styles = rawStyles as Record<string, string>;
const UNDO_MS = 5000;
const UNDO_FAIL_MS = 2000;
// 정리는 페이지 로드당 1회다. 홈이 다시 마운트돼도 되풀이하지 않는다(WP-2C-1).
let purgeStarted = false;

interface UndoState {
  key: number;
  run: () => Promise<unknown>;
  message: string;
  fresh?: string;
  busy: boolean;
  note: string;
}

function relative(time: number, now: number) {
  const minutes = Math.floor((now-time)/60000);
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}m`;
  return minutes < 1440 ? `${Math.floor(minutes/60)}h` : formatMemoDate(time,now);
}

function initialize() {
  // The repository reports initialization errors through its snapshot.
  void notes.init().catch(() => undefined);
}

export default function HomeScreen() {
  const router = useRouter();
  const onHome = usePathname() === '/';
  const { url, title, text } = useLocalSearchParams<{ url?: string; title?: string; text?: string }>();
  const shared = url || [title, text].filter(Boolean).join('\n');
  const { status, books, items, attachments, defaultBookId, persistDenied, storageNoticeDismissed } = useNotes();
  const { user } = useSyncStatus();
  const showStorageNotice = !user && !storageNoticeDismissed && (persistDenied || items.length >= 20);
  const [dismissError, setDismissError] = useState(false);
  const [filterTag, setFilterTag] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ book: Book | null; trigger: HTMLButtonElement } | null>(null);
  const [editor, setEditor] = useState<{
    sessionId: number; itemId: string; bookId: string; trigger: HTMLButtonElement;
  } | null>(null);
  const editorSessionSeq = useRef(0);
  const shelf = useMemo(() => shelfBooks(books, items).filter(book => !book.isDefault), [books, items]);
  const tagCounts = useMemo(() => rankTags(items), [items]);
  const effectiveTag = filterTag && tagCounts.some(({ tag }) => tag === filterTag) ? filterTag : null;
  const shown = useMemo(
    () => effectiveTag ? items.filter(item => item.tags.includes(effectiveTag)) : items,
    [items, effectiveTag],
  );

  const drag = useRef<{ start: number; left: number; moved: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const expanded = all && items.length > 4;
  const [dest, setDest] = useState('');
  const selected = shelf.some(book => book.id === dest) ? dest : defaultBookId ?? '';
  const capture = useCapture({ enabled: false, targetBookId: undefined });
  const [clipError, setClipError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const menuButton = useRef<HTMLButtonElement>(null);
  const newBookButton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [undoHover, setUndoHover] = useState(false);
  const [undoFocus, setUndoFocus] = useState(false);
  const undoSeq = useRef(0);
  const undoRemaining = useRef({ ms: UNDO_MS });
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
  }, [setUndoHover, setUndoFocus]);
  // 5초 타이머. 포인터가 위에 있거나 포커스가 안에 있으면 멈추고, 벗어나면 남은 시간부터 다시 센다(WCAG 2.2.1).
  const undoKey = undo?.key;
  const undoTicking = undo !== null && !undo.busy && !undo.note && !undoHover && !undoFocus;
  useEffect(() => {
    if (undoKey === undefined || !undoTicking) return undefined;
    const startedAt = Date.now();
    const remaining = undoRemaining.current;
    const timer = setTimeout(closeUndo, remaining.ms);
    return () => {
      clearTimeout(timer);
      remaining.ms = Math.max(0, remaining.ms - (Date.now() - startedAt));
    };
  }, [undoKey, undoTicking, closeUndo]);
  const undoNote = undo?.note;
  useEffect(() => {
    if (!undoNote) return undefined;
    const timer = setTimeout(closeUndo, UNDO_FAIL_MS);
    return () => clearTimeout(timer);
  }, [undoNote, closeUndo]);


  function offerUndo(message: string, run: UndoState['run'], fresh?: string) {
    undoRemaining.current = { ms: UNDO_MS };
    setUndo({key: ++undoSeq.current, run, message, fresh, busy:false, note:''});
  }
  function saved(item: Item) {
    setNow(Date.now());
    setAll(false);
    setFilterTag(null);
    requestAnimationFrame(() => document.getElementById('recentSection')?.scrollIntoView({block:'nearest'}));
    offerUndo('메모를 저장했어요', () => notes.deleteItem(item.id),item.id);
  }
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()),60000);
    return () => clearInterval(timer);
  },[]);

  async function runUndo() {
    if (!undo || undo.busy) return;
    const target = undo;
    setUndo({ ...target, busy: true });
    try {
      await target.run();
      // 그 사이 새 삭제가 이 스낵바를 대체했다면 건드리지 않는다.
      if (undoSeq.current === target.key) closeUndo();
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
    setClipError('');
    try {
      saved(await notes.addTextItem(url,selected));
    } catch (error) {
      setClipError(error instanceof NotesError && error.code === 'quota' ? '저장 공간이 부족해 저장하지 못했어요.' : '저장하지 못했어요.');
    }
  }
  useEffect(() => {
    if (!menuOpen) return;
    menu.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();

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

  function openSheet(book: Book | null, trigger: HTMLButtonElement) {
    setMenuOpen(false);
    setEditor(null);
    setSheet({ book, trigger });
  }
  function openEditor(itemId: string, trigger: HTMLButtonElement) {
    const targetBookId = defaultBookId ?? books[0]?.id;
    if (!targetBookId) return;
    setMenuOpen(false);
    setSheet(null);
    editorSessionSeq.current += 1;
    setEditor({ sessionId: editorSessionSeq.current, itemId, bookId: targetBookId, trigger });
  }


  const byId = new Map(books.map(book => [book.id,book]));
  const media = new Map<string, Set<string>>();
  for (const attachment of attachments) {
    const codes = media.get(attachment.itemId) ?? new Set<string>();
    codes.add(attachment.kind === 'image' ? 'IMG' : attachment.kind === 'video' ? 'VID' : 'AUD');
    media.set(attachment.itemId, codes);
  }
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.bookId,(counts.get(item.bookId) ?? 0)+1);
  return <main id="home" className={styles.root}>
    <header id="homeHeader" className={styles.header}>
      <h1 data-align-group="homeHead:center-y">DON&apos;T CLEAN MY DESK</h1>
      <IconButton id="homeAddNbBtn" ref={newBookButton} label="새 노트 만들기" icon="plus"
        group="homeHead:center-y" disabled={status !== 'ready'} onClick={e => openSheet(null,e.currentTarget)} />
      <IconButton id="homeMoreBtn" ref={menuButton} label="더 보기" icon="more" ariaHasPopup="menu"
        ariaControls="homeMenu" ariaExpanded={menuOpen} group="homeHead:center-y" onClick={() => setMenuOpen(!menuOpen)} />
      {menuOpen && (
        <div id="homeMenu" ref={menu} role="menu" className={styles.menu} onKeyDown={(event) => {
          const links = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role=menuitem]'));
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
          <button type="button" role="menuitem" disabled={status !== 'ready'}
            onClick={() => openSheet(null,menuButton.current!)}>새 노트 만들기</button>
          <Link id="homeMenuLegacy"  role="menuitem" href="/legacy" onPress={() => setMenuOpen(false)}>기존 자료</Link>
          <Link id="homeMenuSettings" role="menuitem" href="/settings" onPress={() => setMenuOpen(false)}>설정</Link>
        </div>
      )}

    </header>
    <div className={styles.scroll}>
      {status === 'error' ? <div id="homeInitError">이 브라우저에 메모를 저장할 수 없어요.
        <button id="homeRetry" type="button" onClick={initialize}>다시 시도</button>
      </div> : status !== 'ready' ? <p role="status">불러오는 중…</p> : <>
        <section id="notesSection">
          <div className={styles.heading}>
            <h2 data-align-group="notesHead:center-y">NOTES</h2>
            <span data-align-group="notesHead:center-y">{shelf.length}</span>
          </div>
          <div id="notesStrip" role="region" aria-label="노트" className={styles.strip}
            onPointerDown={e => {
              drag.current = e.pointerType === 'mouse' && e.button === 0
                ? { start: e.clientX, left: e.currentTarget.scrollLeft, moved: false } : null;
            }}
            onPointerMove={e => {
              const state = drag.current;
              if (!state || !(e.buttons & 1) || e.currentTarget.scrollWidth <= e.currentTarget.clientWidth) return;
              const dx = e.clientX - state.start;
              if (!state.moved && Math.abs(dx) < 6) return;
              state.moved = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              e.currentTarget.scrollLeft = state.left - dx;
            }}
            onPointerCancel={() => { drag.current = null; }}
            onClickCapture={e => {
              if (drag.current?.moved && e.detail) e.stopPropagation();
              drag.current = null;
            }}>
            {!shelf.length ? <p className={styles.empty}>만든 노트가 없어요. 오른쪽 위 + 버튼으로 첫 노트를 만들어 보세요.</p> :
              <ul>{shelf.map(book => <li key={book.id} className={styles.nbCoverItem} data-book-id={book.id}
                data-align-group={shelf.length > 1 ? 'covers:top,bottom' : undefined}>
                <button data-book-id={book.id} aria-label={book.name} title={book.name}
                  className={`${styles.coverButton} ${coverClass(book.coverPreset)}`}
                  onClick={() => router.navigate({pathname:'/book/[id]',params:{id:book.id}})}>
                  <CoverFace uri={book.coverLocalUri} name={book.name} preset={book.coverPreset} count={counts.get(book.id) ?? 0} />
                </button>
                <IconButton icon="more" label={`${book.name} 편집`} onClick={e => openSheet(book,e.currentTarget)} />
              </li>)}</ul>}
          </div>
        </section>
        <section id="recentSection">
          <div className={styles.heading}>
            <h2 data-align-group="recentHead:center-y">RECENT</h2>
            {items.length > 4 ? <button type="button" id="openAllRecentBtn" data-align-group="recentHead:center-y"
              aria-expanded={expanded} onClick={() => { setAll(!expanded); setFilterTag(null); }}>
              {expanded ? '접기' : `전체 보기 (${items.length}) →`}</button>
              : <span data-align-group="recentHead:center-y">{items.length}</span>}
          </div>
          {expanded && tagCounts.length > 0 && <div className={styles.chips}>
            {tagCounts.map(({tag}) => <button key={tag} aria-pressed={tag === effectiveTag}
              onClick={() => setFilterTag(tag === effectiveTag ? null : tag)}>#{tag}</button>)}
          </div>}
          {!items.length ? <p id="memoEmpty" className={styles.empty}>아직 쌓인 메모가 없어요. 아래 연습장에 바로 적어보세요.</p>
            : <ul id="memoList">{(expanded ? shown : items.slice(0,4)).map(item => {
            const group = `recentRow-${item.id}:center-y`;
            const book = byId.get(item.bookId);
            const title = displayTitle(item);
            const badges = media.get(item.id) ?? new Set<string>();
            if (item.sourceUrl || extractLinkCards(item.content).length) badges.add('LINK');
            return <li key={item.id} data-item-id={item.id} data-type={item.type} data-book-id={item.bookId}
              data-fresh={undo?.fresh === item.id} data-desk={book?.isDefault}>
              <button className={styles.row} aria-label={`${title} 열기`} onClick={event => openEditor(item.id,event.currentTarget)}>
                <span className={styles.dot} data-align-group={group}
                  style={{backgroundColor:book && !book.isDefault ? coverColor(book.coverPreset) : undefined}} />
                <p data-align-group={group} data-layout-ignore="G3: 메모 본문 한 줄 말줄임">{title}</p>
                {[...badges].map(code => <span data-align-group={group} key={code}>{code}</span>)}
                <p data-align-group={group}>{relative(item.createdAt,now)}</p>
              </button>
            </li>;
          })}</ul>}
        </section>
        {showStorageNotice && (
          <aside id="storageNotice" role="status" className={styles.storageNotice}>
            <details><summary>이 기기에 저장된 메모 보관 안내</summary>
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
            </details>
          </aside>
        )}
        {clip.suggestion && (
          <div id="clipSuggest" role="status" className={styles.clipSuggest}>
            <p className={styles.clipText}>복사한 링크를 저장할까요?<small data-layout-ignore="G3: 도메인은 한 줄 말줄임">{clip.suggestion.host}</small></p>
            <button id="clipSave" type="button"
              onClick={() => { void saveSuggested(clip.suggestion?.url ?? ''); }}>저장</button>
            <IconButton id="clipDismiss" label="제안 닫기" icon="close" onClick={clip.dismiss} />
          </div>
        )}
        {clipError && <p role="alert">{clipError}</p>}
      </>}
    </div>
    <div id="itemUndo" role="status" aria-live="polite" className={styles.undo}
      onPointerEnter={() => setUndoHover(true)} onPointerLeave={() => setUndoHover(false)}
      onFocus={() => setUndoFocus(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setUndoFocus(false); }}>
      {undo && (
        <>
          <span>{undo.note || undo.message}</span>
          {!undo.note && (
            <button id="itemUndoAction" type="button" className={styles.undoAction} disabled={undo.busy}
              onClick={() => void runUndo()}>되돌리기</button>
          )}
        </>
      )}
    </div>

    <TypingDock mode="home" books={shelf} defaultBookId={defaultBookId ?? ''} selectedBookId={selected}
      onSelectBookId={setDest} initialSharedText={shared} disabled={status !== 'ready'}
      focusOnReady={status === 'ready' && items.length === 0} captureEnabled={onHome && !sheet && !editor} onSaved={saved} />
    {sheet && <BookSheet open book={sheet.book} books={books}
      onClose={({deletedId,undo:restore}) => {
        if (restore) offerUndo(`'${sheet.book?.name}' 노트를 삭제했어요`,restore);
        setSheet(null);
        (deletedId || !sheet.trigger.isConnected ? newBookButton.current : sheet.trigger)?.focus();
      }} />}
    {editor && <MemoEditor key={editor.sessionId} sessionId={editor.sessionId} itemId={editor.itemId}
      initialBookId={editor.bookId}
      books={books} items={items} attachments={attachments}
      onDeleted={(itemId, revision) => {
        offerUndo('메모를 삭제했어요', () => notes.restoreItem(itemId,revision));
      }}
      onAttachmentsInserted={(itemId, files, created) => capture.enqueueMedia(itemId, files, created)}
      onClose={() => {
        const trigger = editor.trigger;
        setEditor(null);
        setNow(Date.now());
        requestAnimationFrame(() => {
          (trigger.isConnected ? trigger : document.getElementById('typingInput'))?.focus();
        });
      }} />}
  </main>;
}
