// @ts-expect-error Expo web CSS side effect
import '@/styles/tokens.css';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Component, type ReactNode, useCallback, useEffect, useRef, useState, type ComponentType } from 'react';

import { displayTitle, notes, useNotes, type Book } from '@/data/notes';
import { coverClass, CoverFace } from '@/features/books/BookSheet.web';
import { useCapture } from '@/features/capture/useCapture.web';
import type { BookSceneProps } from '@/features/collage/useBookCollage.web';
import MemoEditor from '@/features/editor/MemoEditor.web';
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
  const capture = useCapture({ enabled: false, targetBookId: book.id });
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<BookSceneProps['size'] | null>(null);
  const onError = useCallback(() => setError(true), []);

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

  return (
    <main id="book-collage" className={styles.root}>
      <div className={styles.stage} ref={stage}>
        {!failed && Scene && size &&
          <SceneBoundary onFailure={() => setFailed(true)}>
            <Scene size={size} bookId={book.id} items={active} open={setEditor} onError={onError} />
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
      ) : !active.length && <p className={styles.center}>첫 조각을 끼워 보세요</p>}
      <button className={styles.back} aria-label="홈으로" data-align-group="bookControls:width,height"
        onClick={() => router.replace('/')}>←</button>
      {!failed && <button className={styles.add} aria-label="메모 추가" disabled
        data-align-group="bookControls:width,height">+</button>}
      {error && <p className={styles.notice} role="alert">콜라주 변경을 반영하지 못했어요.</p>}
      {editor && <MemoEditor sessionId={1} itemId={editor} initialBookId={book.id}
        books={books} items={items} attachments={attachments} onClose={() => setEditor(null)}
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
