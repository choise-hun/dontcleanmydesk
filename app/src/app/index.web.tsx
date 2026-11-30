// @ts-expect-error Expo web CSS side-effect import (no global *.css d.ts in repo)
import '@/styles/tokens.css';

import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { displayTitle, formatMemoDate, notes, NotesError, useNotes } from '@/data/notes';
// @ts-expect-error Expo web CSS Module import (no global *.module.css d.ts in repo)
import rawStyles from '@/features/home/home.module.css';

const styles = rawStyles as Record<string, string>;

function saveMessage(error: unknown): string {
  if (error instanceof NotesError) {
    if (error.code === 'quota') return '저장 공간이 부족해 저장하지 못했어요.';
    if (error.code === 'book_unavailable') return '노트를 찾지 못해 저장하지 못했어요. 다시 시도해 주세요.';
  }
  return '저장하지 못했어요. 다시 시도해 주세요.';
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
    if (shared) setDraft(shared);
  }

  const { status, books, items } = useNotes();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const savingRef = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const firstReady = useRef(true);
  const latestShare = useRef(shared);

  useEffect(initialize, []);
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
    if (savingRef.current || !draft.trim()) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await notes.addTextItem(draft);
      setDraft((current) => current === draft ? '' : current);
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
  return (
    <main id="home" className={styles.root}>
      <header id="homeHeader" className={styles.header} data-align-group="head:center-y">
        <h1 id="homeTitle" data-align-group="head:center-y">내 노트</h1>
        <button id="homeMenuButton" ref={menuButton} type="button" aria-label="메뉴"
          aria-haspopup="menu" aria-expanded={menuOpen} aria-controls="homeMenu" className={styles.menuButton}
          data-align-group="head:center-y" onClick={() => setMenuOpen(!menuOpen)}>⋮</button>
        {menuOpen && (
          <div id="homeMenu" ref={menu} role="menu" className={styles.menu}>
            <Link id="homeMenuLegacy" role="menuitem" href="/legacy" onPress={() => setMenuOpen(false)}>기존 자료</Link>
          </div>
        )}
      </header>
      <section id="quickPane" className={styles.pane} aria-labelledby="quickPaneLabel">
        <h2 id="quickPaneLabel" className={styles.visuallyHidden}>메모</h2>
        <form id="quickForm" aria-busy={saving} onSubmit={submit} data-align-group="pane:left,right">
          <label htmlFor="quickInput" className={styles.visuallyHidden}>빠른 메모</label>
          <textarea id="quickInput" ref={input} className={styles.input}
            placeholder="아이디어를 적거나 붙여넣기" autoComplete="off" enterKeyHint="done"
            aria-describedby="quickError" disabled={status === 'error'} value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
              event.currentTarget.form?.requestSubmit();
            }}
          />
        </form>
        <p id="quickError" role="alert" className={styles.error}>{status !== 'error' && saveError}</p>
        {(status === 'idle' || status === 'loading') && <p id="homeLoading" role="status">불러오는 중…</p>}
        {status === 'error' && (
          <div id="homeInitError" role="alert" className={styles.initError}>
            <p>이 브라우저에 메모를 저장할 수 없어요.</p>
            <button id="homeRetry" type="button" onClick={initialize}>다시 시도</button>
          </div>
        )}
        {status === 'ready' && (items.length === 0 ? (
          <p id="memoEmpty" className={styles.empty} data-align-group="pane:left,right">
            아직 메모가 없어요. 위 입력창에 첫 아이디어를 적어 보세요.
          </p>
        ) : (
          <ul id="memoList" aria-label="메모 목록" className={styles.list} data-align-group="pane:left,right">
            {items.map((item) => {
              const alignment = `row-${item.id}:center-y`;
              return (
                <li key={item.id} className={styles.memoRow} data-item-id={item.id} data-align-group={alignment}>
                  <span className={styles.memoThumb} aria-hidden="true" style={{ backgroundColor: item.color }}
                    data-align-group={alignment} data-layout-ignore="G5b: 메모 본문에서 결정한 썸네일 색" />
                  <div className={styles.memoText} data-align-group={alignment}>
                    <p className={styles.memoTitle} data-layout-ignore="G3: 메모 제목은 한 줄로 표시">{displayTitle(item)}</p>
                    <p className={styles.memoMeta}>
                      {bookNames.get(item.bookId) ?? '노트 없음'} · {formatMemoDate(item.createdAt, now)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        ))}
      </section>
    </main>
  );
}
