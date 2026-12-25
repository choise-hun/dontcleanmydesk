import { contents, issueNumbers } from '@/features/home/zine';
import { useOpenedBook } from '@/features/home/recent';
// @ts-expect-error Expo web CSS side effect
import '@/styles/tokens.css';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type DragEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { displayTitle, extractLinkCards, formatMemoDate, notes, useNotes, type Book, type BookUndo, type Item } from '@/data/notes';
import { syncEngine, useSyncStatus } from '@/data/syncEngine';
import BookSheet from '@/features/books/BookSheet.web';
import TypingDock, { type TypingDockHandle } from '@/features/capture/TypingDock.web';
import { fileMessage, useCapture } from '@/features/capture/useCapture.web';
import NotebookSpread2D, { NoMatches, type NotebookSpreadHandle } from '@/features/collage/NotebookSpread2D.web';
import { EMPTY_NOTEBOOK } from '@/features/collage/useNotebookSpread';
import MemoEditor from '@/features/editor/MemoEditor.web';
import MemoFilterBar, { FilterToggle, useMemoFilter } from '@/features/filter/MemoFilterBar.web';
import IconButton from '@/ui/IconButton.web';
import useUndoNotice, { handoffBookRemoval } from '@/ui/useUndoNotice.web';
// @ts-expect-error Expo web CSS module
import rawStyles from '@/features/collage/collage2d.module.css';

const styles = rawStyles as Record<string, string>;
const mediaLabels = { image: '이미지', video: '동영상', music: '오디오' };

function Compose({ book, onClose, onSaved }: { book: Book; onClose(): void; onSaved(item: Item): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dock = useRef<TypingDockHandle>(null);
  const discard = useRef<HTMLButtonElement>(null);
  const [confirm, setConfirm] = useState(false);

  useLayoutEffect(() => {
    const sheet = dialog.current!;
    sheet.showModal();
    sheet.querySelector('textarea')?.focus();
    return () => { if (sheet.open) sheet.close(); };
  }, []);
  useLayoutEffect(() => {
    if (confirm) discard.current?.focus();
  }, [confirm]);

  function close() {
    dialog.current?.close();
    onClose();
  }
  function attemptClose() {
    const status = dock.current?.closeStatus();
    if (status === 'saving') return;
    if (status === 'dirty') setConfirm(true);
    else close();
  }

  return <dialog id="nbComposeDialog" ref={dialog} className={styles.compose} aria-labelledby="nbComposeTitle"
    onCancel={event => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      event.stopPropagation();
      attemptClose();
    }}>
    <header className={styles.composeHead}>
      <h2 id="nbComposeTitle" data-align-group="nbComposeHead:center-y">빠른 작성</h2>
      <IconButton icon="close" label="닫기" group="nbComposeHead:center-y" onClick={attemptClose} />
    </header>
    {confirm && <div className={styles.discard}>
      <p>수정 중인 내용을 버릴까요?</p>
      <button type="button" onClick={() => {
        setConfirm(false);
        dialog.current?.querySelector('textarea')?.focus();
      }}>계속 작성</button>
      <button ref={discard} type="button" onClick={() => {
        if (dock.current?.closeStatus() !== 'saving') close();
      }}>버리기</button>
    </div>}
    <TypingDock ref={dock} mode="notebook" books={[]} defaultBookId="" selectedBookId={book.id}
      activeBookName={book.isDefault ? '책상 위' : book.name} onSaved={(item, remainingDraft) => {
        onSaved(item);
        if (!remainingDraft) close();
        else setConfirm(false);
      }} />
  </dialog>;
}

function OpenBook({ book, userId }: { book: Book; userId?: string }) {
  const router = useRouter();
  const { books, items, attachments, collageStates, defaultBookId } = useNotes();
  const active = useMemo(() => items.filter(item => item.bookId === book.id), [book.id, items]);
  const issue = useMemo(() => issueNumbers(books).get(book.id), [book.id, books]);
  const pages = useMemo(() => contents(active).pages, [active]);
  const stored = collageStates.find(state => state.bookId === book.id) ?? null;
  const deskCount = items.filter(item => item.bookId === defaultBookId).length;
  const memoFilter = useMemoFilter(active, attachments);
  const filter = memoFilter.count > 0 && active.length > 0 ? { key: memoFilter.key, ids: memoFilter.matchedIds } : null;
  const [filterOpen, setFilterOpen] = useState(false);
  const [list, setList] = useState(false);
  const [openedAt] = useState(Date.now);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [compose, setCompose] = useState(false);
  const [editor, setEditor] = useState<{ id: string; session: number; trigger: HTMLButtonElement } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const editorSeq = useRef(0);
  const operation = useRef(0);
  const operationBusy = useRef(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const sheetTrigger = useRef<HTMLButtonElement | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const spread = useRef<NotebookSpreadHandle>(null);
  const dropQueue = useRef(Promise.resolve());
  const capture = useCapture({ enabled: false, targetBookId: book.id });
  const { offerUndo, undoNotice } = useUndoNotice(styles.notice, 'bookItemUndo');
  const onCollageError = useCallback(() => setError('콜라주 변경을 저장하지 못했어요.'), []);
  const currentUser = () => syncEngine.getStatus().user?.id === userId;

  useEffect(() => () => { operation.current++; }, []);
  useEffect(() => {
    if (!menu) return;
    panel.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !menuButton.current?.contains(target)) setMenu(false);
    }
    window.addEventListener('pointerdown', outside);
    return () => window.removeEventListener('pointerdown', outside);
  }, [menu]);

  function closeMenu() {
    setMenu(false);
    menuButton.current?.focus();
  }
  function clearFilter() {
    memoFilter.clear();
    document.getElementById(filterOpen ? 'nbSearch' : 'nbFilterBtn')?.focus();
  }
  function openEditor(id: string, trigger: HTMLButtonElement) {
    setEditor({ id, session: ++editorSeq.current, trigger });
  }
  function closeEditor() {
    const trigger = editor?.trigger;
    setEditor(null);
    requestAnimationFrame(() => (trigger?.isConnected ? trigger : toggle.current)?.focus());
  }

  function finishDeletion(undo: BookUndo | undefined, path: string) {
    if (!undo || !currentUser() || window.location.pathname !== path) return;
    handoffBookRemoval({
      message: `'${book.name}' 노트를 삭제했어요`, userId,
      undo: async () => { if (currentUser()) await undo(); },
    });
    router.dismissTo('/');
  }

  async function manage(action: 'pull' | 'delete') {
    if (operationBusy.current || !currentUser()) return;
    const request = ++operation.current;
    const path = window.location.pathname;
    operationBusy.current = true;
    setBusy(true);
    setError('');
    setMenu(false);
    try {
      if (action === 'pull') {
        const result = await notes.pullDeskItemsToBook(book.id);
        if (request !== operation.current || !currentUser()) return;
        const { movedItemIds, movedUpdatedAt } = result;
        if (movedItemIds.length) offerUndo(`${movedItemIds.length}개의 메모를 가져왔어요`, async () => {
          if (currentUser()) await notes.restoreItemsToDesk(movedItemIds, book.id, movedUpdatedAt);
        });
      } else {
        let undo: BookUndo | undefined;
        await notes.deleteBook(book.id, 'move', action => { undo = action; });
        finishDeletion(undo, path);
      }
    } catch {
      if (request === operation.current && currentUser()) setError(action === 'pull'
        ? '책상 위 메모를 가져오지 못했어요.' : '노트를 삭제하지 못했어요.');
    } finally {
      operationBusy.current = false;
      if (request === operation.current) {
        setBusy(false);
        requestAnimationFrame(() => menuButton.current?.focus());
      }
    }
  }

  function drop(event: DragEvent<HTMLElement>) {
    const files = Array.from(event.dataTransfer.files);
    if (!files.length || compose) return;
    event.preventDefault();
    const point = spread.current?.dropPoint(event.clientX, event.clientY);
    if (!point || editor || sheet) return;
    const request = operation.current;
    dropQueue.current = dropQueue.current.then(async () => {
      const failures: string[] = [];
      let saved = 0;
      for (const file of files) {
        if (request !== operation.current || !currentUser()) return;
        try {
          const { item, attachment } = await notes.addFileItem(file, book.id);
          if (request !== operation.current || !currentUser()) return;
          spread.current?.place(item, point);
          memoFilter.clear();
          capture.enqueueMedia(item.id, [file], [attachment]);
          saved++;
        } catch (cause) {
          failures.push(fileMessage(file, cause));
        }
      }
      if (request !== operation.current || !currentUser()) return;
      if (failures.length) capture.notify(failures[0] + (failures.length > 1 ? ` 외 ${failures.length - 1}개` : ''));
      else if (saved > 1) capture.notify(`${saved}개를 저장했어요.`);
    });
  }

  const media = new Map<string, Set<string>>();
  if (list) for (const attachment of attachments) {
    const labels = media.get(attachment.itemId) ?? new Set<string>();
    labels.add(mediaLabels[attachment.kind]);
    media.set(attachment.itemId, labels);
  }

  return <main id="notebookView" className={styles.root} onDrop={drop} onDragOver={event => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  }}>
    <header className={styles.header}>
      <IconButton icon="back" label="노트 목록으로" size="back" group="nbHead:center-y" onClick={() => router.dismissTo('/')} />
      {issue && <span data-align-group="nbHead:center-y">No.{issue}</span>}
      <h1 data-align-group="nbHead:center-y" data-layout-ignore="G3: 긴 노트 이름 한 줄 말줄임">{book.isDefault ? '책상 위' : book.name}</h1>
      <FilterToggle id="nbFilterBtn" barId="nbFilterBar" badgeId="nbFilterCount" group="nbHead:center-y"
        open={filterOpen && active.length > 0} count={filter ? memoFilter.count : 0} disabled={!active.length}
        onClick={() => setFilterOpen(!filterOpen)} />
      <IconButton id="nbMoreBtn" ref={menuButton} icon="more" label="더 보기" group="nbHead:center-y" ariaHasPopup="menu"
        ariaControls="nbMenu" ariaExpanded={menu} disabled={busy} onClick={() => setMenu(!menu)} />
      {menu && <div id="nbMenu" ref={panel} className={styles.menu} role="menu" onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); closeMenu(); }
        if (event.key === 'Tab') setMenu(false);
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=menuitem]'));
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
          buttons[(index + buttons.length + (event.key === 'ArrowDown' ? 1 : -1)) % buttons.length]?.focus();
        }
      }}>
        <button type="button" role="menuitem" onClick={() => { sheetTrigger.current = menuButton.current; closeMenu(); setSheet(true); }}>노트 정보·속지 변경</button>
        {!book.isDefault && deskCount > 0 && <button type="button" role="menuitem" onClick={() => void manage('pull')}>
          책상 위 메모 가져오기 ({deskCount})
        </button>}
        {!book.isDefault && <>
          <hr role="separator" />
          <button type="button" role="menuitem" className={styles.danger} onClick={() => void manage('delete')}>노트 삭제</button>
        </>}
      </div>}
    </header>
    <div className={styles.tools}>
      <div role="group" aria-label="보기">
        {[false, true].map(isList => <button key={String(isList)} type="button" data-align-group="nbTools:center-y"
          id={list !== isList ? 'nbToggleViewBtn' : undefined} ref={list === isList ? toggle : undefined}
          aria-pressed={list === isList} onClick={() => { setList(isList); setMenu(false); }}>
          {isList ? '목차' : '스프레드'}
        </button>)}
      </div>
      <button id="nbEdit" type="button" data-align-group="nbTools:center-y" disabled={busy}
        onClick={event => { sheetTrigger.current = event.currentTarget; setMenu(false); setSheet(true); }}>편집</button>
    </div>
    {filterOpen && active.length > 0 && <div className={styles.filterBar}>
      <MemoFilterBar idPrefix="nb" state={memoFilter} focusOnMount />
    </div>}
    <div className={styles.stage}>
      <NotebookSpread2D ref={spread} issue={issue} pages={pages} book={book} items={active} stored={stored} hidden={list} userId={userId}
        filter={filter} onClearFilter={clearFilter} onOpen={openEditor} onError={onCollageError} />
      {list && <section id="nbList" className={styles.list} aria-label="전체 순서 목록">
        {!active.length && <p className={styles.empty}>{EMPTY_NOTEBOOK}</p>}
        {filter && !memoFilter.matched.length && <NoMatches onClear={clearFilter} />}
        {!!memoFilter.matched.length && <ol>{memoFilter.matched.map(item => {
          const label = displayTitle(item);
          const summary = item.content.split('\n').map(line => line.trim())
            .filter(line => line && !line.startsWith('![[') && line !== label).join(' ');
          const badges = new Set(media.get(item.id));
          if (item.sourceUrl || extractLinkCards(item.content).length) badges.add('링크');
          const group = `nbListRow-${item.id}:center-y`;
          return <li key={item.id} data-item-id={item.id}>
            <button type="button" className={styles.row} aria-label={`${label} 열기`} aria-haspopup="dialog"
              onClick={event => {
                void notes.recordItemSeen([item.id], { touchBookId: book.id }).catch(onCollageError);
                openEditor(item.id, event.currentTarget);
              }}>
              <span className={styles.rowContent} data-align-group={group}>
                <strong data-layout-ignore="G3: 목록 제목 한 줄 말줄임">{label}</strong>
                {summary && <span data-layout-ignore="G3: 목록 요약 한 줄 말줄임">{summary}</span>}
                {!!item.tags.length && <span data-layout-ignore="G3: 목록 태그 한 줄 말줄임">{item.tags.map(tag => `#${tag}`).join(' ')}</span>}
              </span>
              <span className={styles.rowMeta} data-align-group={group}>
                {[...badges].map(badge => <span key={badge}>{badge}</span>)}
                <span>p.{pages.get(item.id)}</span>
                <time dateTime={new Date(item.createdAt).toISOString()}>{formatMemoDate(item.createdAt, openedAt)}</time>
              </span>
            </button>
          </li>;
        })}</ol>}
      </section>}
      <div className={styles.fab}><IconButton icon="plus" id="nbQuickAddBtn" ref={addButton} label="이 노트에 메모 추가"
        ariaHasPopup="dialog" ariaControls="nbComposeDialog" onClick={() => setCompose(true)} /></div>
    </div>
    {undoNotice}
    {error && <p className={styles.alert} role="alert">{error}</p>}
    {capture.toast && <p className={styles.alert} role="status">{capture.toast}</p>}
    {compose && <Compose book={book} onClose={() => {
      setCompose(false);
      requestAnimationFrame(() => addButton.current?.focus());
    }} onSaved={item => {
      spread.current?.place(item);
      memoFilter.clear();
      offerUndo('메모를 저장했어요', async () => { if (currentUser()) await notes.deleteItem(item.id); });
    }} />}
    {sheet && <BookSheet open book={book} books={books} showDelete={false} onClose={() => {
      setSheet(false);
      requestAnimationFrame(() => sheetTrigger.current?.focus());
    }} />}
    {editor && <MemoEditor sessionId={editor.session} itemId={editor.id} initialBookId={book.id}
      books={books} items={items} attachments={attachments} onClose={closeEditor}
      onSaved={() => offerUndo('메모를 저장했어요')}
      onDeleted={(id, revision) => offerUndo('메모를 삭제했어요', async () => {
        if (currentUser()) await notes.restoreItem(id, revision);
      })}
      onAttachmentsInserted={(id, files, created) => capture.enqueueMedia(id, files, created)} />}
  </main>;
}

export default function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { status, books } = useNotes();
  const { user } = useSyncStatus();
  useEffect(() => { void notes.init().catch(error => console.warn('Book storage unavailable', error)); }, []);
  const book = books.find(row => row.id === id);
  useOpenedBook(status === 'ready' ? book : undefined, user?.id);
  if (status === 'ready' && book) return <OpenBook book={book} userId={user?.id} key={`${user?.id ?? ''}:${book.id}`} />;
  return <main className={styles.root}>
    <section className={styles.center}>
      {status === 'ready' || status === 'error' ? <>
        <p>{status === 'error' ? '노트를 불러오지 못했어요.' : '이 노트를 찾을 수 없어요.'}</p>
        <a href="/">홈으로 돌아가기</a>
      </> : <p role="status">노트를 펼치는 중…</p>}
    </section>
  </main>;
}
