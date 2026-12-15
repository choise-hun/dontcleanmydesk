// @ts-expect-error Expo web CSS side effect
import '@/styles/tokens.css';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Component, type ReactNode, useCallback, useEffect, useRef, useState, type ComponentType, type DragEvent, type FormEvent } from 'react';

import { displayTitle, notes, NotesError, useNotes, type Book } from '@/data/notes';
import { coverClass, CoverFace } from '@/features/books/BookSheet.web';
import { fileMessage, useCapture } from '@/features/capture/useCapture.web';
import type { BookSceneHandle, BookSceneProps } from '@/features/collage/useBookCollage.web';
import MemoEditor from '@/features/editor/MemoEditor.web';
import useUndoNotice from '@/ui/useUndoNotice.web';
// @ts-expect-error Expo CSS module
import rawStyles from '@/features/collage/collage.module.css';

const styles = rawStyles as Record<string, string>;

async function loadScene() {
  const { LoadSkiaWeb } = await import('@shopify/react-native-skia/lib/module/web');
  await LoadSkiaWeb({ locateFile: (file: string) => '/' + file });
  return (await import('@/features/collage/BookCollageScene')).default;
}

class SceneBoundary extends Component<{ children: ReactNode; onFailure: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function OpenBook({ book }: { book: Book }) {
  const router = useRouter();
  const { books, items, attachments } = useNotes();
  const active = items.filter(item => item.bookId === book.id);
  const [Scene, setScene] = useState<ComponentType<BookSceneProps> | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState(false);
  const [editor, setEditor] = useState<string | null>(null);
  const { offerUndo, undoNotice } = useUndoNotice(styles.notice, 'bookItemUndo');
  const capture = useCapture({ enabled: false, targetBookId: book.id });
  const stage = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BookSceneHandle>(null);
  const quick = useRef<HTMLDialogElement>(null);
  const quickBusy = useRef(false);
  const dropQueue = useRef(Promise.resolve());
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [quickError, setQuickError] = useState('');
  const [size, setSize] = useState<BookSceneProps['size'] | null>(null);
  const onError = useCallback(() => setError(true), []);
  const openQuick = useCallback(() => {
    const dialog = quick.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    let alive = true;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      const { width, height } = contentRect;
      if (width && height) setSize({ width, height });
    });
    observer.observe(stage.current!);
    void loadScene().then(component => {
      if (alive) setScene(() => component);
    }).catch(() => { if (alive) setFailed(true); });
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, []);

  async function submitQuick(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const scene = sceneRef.current;
    if (!scene || !draft.trim() || quickBusy.current) return;
    const dialog = quick.current;
    quickBusy.current = true;
    setSaving(true);
    setQuickError('');
    try {
      const { item } = await notes.addQuickItem({ content: draft, files: [], bookId: book.id });
      await (sceneRef.current ?? scene).placeItem(item);
      if (quick.current === dialog) {
        setDraft('');
        dialog?.close();
      }
    } catch (cause) {
      if (quick.current === dialog) setQuickError(cause instanceof NotesError && cause.code === 'quota'
        ? '저장 공간이 부족해요.' : '메모를 저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      quickBusy.current = false;
      if (quick.current === dialog) setSaving(false);
    }
  }

  function drop(event: DragEvent<HTMLElement>) {
    const files = Array.from(event.dataTransfer.files);
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    const scene = sceneRef.current;
    if (!scene || editor || quick.current?.open || !stage.current?.contains(event.target as Node)) return;
    const point = scene.dropPoint({ x: event.clientX, y: event.clientY });
    if (!point) return;
    dropQueue.current = dropQueue.current.then(async () => {
      const failures: string[] = [];
      let saved = 0;
      for (const file of files) {
        try {
          const { item, attachment } = await notes.addFileItem(file, book.id);
          const offset = files.length === 1 ? 0 : 0.03 * (1 - 2 * (saved % 5) / 4);
          await (sceneRef.current ?? scene).placeItem(item, { x: point.x + offset, y: point.y - offset });
          capture.enqueueMedia(item.id, [file], [attachment]);
          saved++;
        } catch (cause) {
          failures.push(fileMessage(file, cause));
        }
      }
      if (failures.length) capture.notify(failures[0] + (failures.length > 1 ? ` 외 ${failures.length - 1}개` : ''));
      else if (saved > 1) capture.notify(`${saved}개를 저장했어요.`);
    });
  }

  return (
    <main id="book-collage" className={styles.root} onDrop={drop} onDragOver={event => {
      if (event.dataTransfer.types.includes('Files')) event.preventDefault();
    }}>
      <div className={styles.stage} ref={stage}>
        {!failed && Scene && size &&
          <SceneBoundary onFailure={() => setFailed(true)}>
            <Scene size={size} bookId={book.id} items={active} open={setEditor} openQuick={openQuick}
              onError={onError} sceneRef={sceneRef} />
          </SceneBoundary>}
      </div>
      {failed ? (
        <section className={styles.list}>
          <p role="status">콜라주를 불러오지 못해 목록으로 보여드려요.</p>
          <ol>{active.sort((a, b) => b.createdAt - a.createdAt).map(item =>
            <li key={item.id}><button data-align-group="bookRows:left,width" onClick={() => {
              void notes.recordItemSeen([item.id], { touchBookId: book.id }).catch(onError);
              setEditor(item.id);
            }}>{displayTitle(item)}</button></li>)}</ol>
        </section>
      ) : !Scene || !size ? (
        <section className={styles.center} role="status">
          <div className={styles.cover + ' ' + coverClass(book.coverPreset)}>
            <CoverFace uri={book.coverLocalUri} name={book.name} />
          </div>
          <p>노트를 펼치는 중…</p>
        </section>
      ) : !active.length && <p className={styles.empty}>첫 조각을 끼워 보세요</p>}
      <button className={styles.back} aria-label="홈으로" data-align-group="bookControls:width,height"
        onClick={() => router.dismissTo('/')}>←</button>
      {!failed && <button className={styles.add} aria-label="메모 추가" disabled={!Scene || !size}
        onClick={openQuick}
        data-align-group="bookControls:width,height">+</button>}
      {error && <p className={styles.notice} role="alert">콜라주 변경을 반영하지 못했어요.</p>}
      {undoNotice}
      <p className={styles.toast} role="status">{capture.toast}</p>
      <dialog id="bookQuick" ref={quick} className={styles.quick} aria-labelledby="bookQuickTitle"
        onCancel={event => {
          event.stopPropagation();
          if (event.target !== event.currentTarget || quickBusy.current) event.preventDefault();
        }}>
        <form onSubmit={submitQuick}>
          <h2 id="bookQuickTitle">빠른 작성</h2>
          <textarea aria-label="메모 내용" autoFocus rows={4} value={draft}
            readOnly={saving} onChange={event => setDraft(event.target.value)} />
          {quickError && <p role="alert">{quickError}</p>}
          <div className={styles.quickActions}>
            <button type="button" disabled={saving} onClick={() => quick.current?.close()}>닫기</button>
            <button type="submit" disabled={saving || !draft.trim()}>{saving ? '저장 중…' : '저장'}</button>
          </div>
        </form>
      </dialog>
      {editor && <MemoEditor sessionId={1} itemId={editor} initialBookId={book.id}
        books={books} items={items} attachments={attachments} onClose={() => setEditor(null)}
        onSaved={() => offerUndo('메모를 저장했어요')}
        onDeleted={(id, revision) => offerUndo('메모를 삭제했어요', () => notes.restoreItem(id, revision))}
        onAttachmentsInserted={(id, files, created) => capture.enqueueMedia(id, files, created)} />}
    </main>
  );
}

export default function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { status, books } = useNotes();
  useEffect(() => { void notes.init().catch(error => console.warn('Book storage unavailable', error)); }, []);
  const book = books.find(b => b.id === id);
  if (status === 'ready' && book) return <OpenBook book={book} key={book.id} />;
  return <main className={styles.root}>
    <section className={styles.center}>
      {status === 'ready' || status === 'error' ? <>
        <p>{status === 'error' ? '노트를 불러오지 못했어요.' : '이 노트를 찾을 수 없어요.'}</p>
        <a href="/">홈으로 돌아가기</a>
      </> : <p role="status">노트를 펼치는 중…</p>}
    </section>
  </main>;
}
