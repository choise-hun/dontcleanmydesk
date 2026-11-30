import { type CSSProperties, type FormEvent, type JSX, useLayoutEffect, useRef, useState } from 'react';

import { type Book, type BookDeleteMode, COVER_PRESET_IDS, LIMITS, notes, NotesError, pickCoverPreset } from '@/data/notes';
// @ts-expect-error Expo web CSS Module import
import rawStyles from './books.module.css';

const styles = rawStyles as Record<string, string>;

export function coverClass(id: string | null) {
  const index = COVER_PRESET_IDS.findIndex((preset) => preset === id);
  return `${styles.cover} ${styles[`preset${Math.max(0, index) + 1}`]}`;
}

export function CoverTitle({ name }: { name: string }) {
  return <span className={styles.coverTitle} data-layout-ignore="G3: 세로 제목은 한 줄 말줄임">{name}</span>;
}

function writeMessage(error: unknown, deleting: boolean) {
  if (error instanceof NotesError) {
    if (error.code === 'quota') return '저장 공간이 부족해 노트를 저장하지 못했어요.';
    if (error.code === 'book_unavailable') return '노트를 찾지 못했어요. 새로고침해 주세요.';
    if (error.code === 'invalid') {
      if (error.message === 'name_too_long') return '노트 이름은 40자까지 쓸 수 있어요.';
      if (error.message === 'period_too_long') return '시기 설명은 80자까지 쓸 수 있어요.';
    }
  }
  return deleting ? '노트를 삭제하지 못했어요. 다시 시도해 주세요.'
    : '노트를 저장하지 못했어요. 이름과 표지를 유지했어요.';
}

export default function BookSheet({ open, book, books, itemCount, onClose }: {
  open: boolean;
  book: Book | null;
  books: readonly Book[];
  itemCount: number;
  onClose(result: { deletedId?: string }): void;
}): JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const moveButton = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(false);
  const returningToEdit = useRef(false);
  const backdropDown = useRef(false);
  const [name, setName] = useState(book?.name ?? '');
  const [period, setPeriod] = useState(book?.period ?? '');
  const [selected, setSelected] = useState(() => book
    ? Math.max(0, COVER_PRESET_IDS.findIndex((id) => id === book.coverPreset))
    : COVER_PRESET_IDS.indexOf(pickCoverPreset(books)));
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [nameError, setNameError] = useState(false);
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    const sheet = dialog.current;
    if (!open || !sheet) return;
    sheet.showModal();
    nameField.current?.focus();
    return () => { if (sheet.open) sheet.close(); };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || confirm) return;
    stack.current?.children[selected]?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [open, confirm, selected]);

  useLayoutEffect(() => {
    if (confirm) moveButton.current?.focus();
    else if (returningToEdit.current) {
      returningToEdit.current = false;
      deleteButton.current?.focus();
    }
  }, [confirm]);

  function close(result: { deletedId?: string } = {}) {
    dialog.current?.close();
    onClose(result);
  }

  async function write(mode?: BookDeleteMode) {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError('');
    try {
      if (mode && book) {
        await notes.deleteBook(book.id, mode);
        close({ deletedId: book.id });
      } else {
        const values = { name, period, coverPreset: COVER_PRESET_IDS[selected] };
        if (book) await notes.updateBook(book.id, values);
        else await notes.createBook(values);
        close();
      }
    } catch (cause) {
      setError(writeMessage(cause, Boolean(mode)));
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    if (!name.trim()) {
      setError('');
      setNameError(true);
      nameField.current?.focus();
      return;
    }
    void write();
  }

  return (
    <dialog id="bookSheet" ref={dialog} className={styles.sheet} aria-labelledby="bookSheetTitle" aria-busy={pending}
      onCancel={(event) => { event.preventDefault(); if (!pendingRef.current) close(); }}
      onPointerDown={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        backdropDown.current = event.target === event.currentTarget
          && (event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom);
      }}
      onClick={(event) => {
        if (backdropDown.current && event.target === event.currentTarget && !pendingRef.current) close();
        backdropDown.current = false;
      }}>
      {confirm ? (
        <div className={styles.confirm}>
          <h2 id="bookSheetTitle">이 노트를 삭제할까요?</h2>
          <p>이 노트의 메모 {itemCount}개를 어떻게 할까요?</p>
          <button id="bookDeleteMove" ref={moveButton} type="button" disabled={pending} onClick={() => void write('move')}>
            조각을 기본 노트로 옮기기
          </button>
          <button id="bookDeleteAll" type="button" disabled={pending} onClick={() => void write('delete')}>함께 삭제</button>
          <button id="bookDeleteCancel" type="button" disabled={pending} onClick={() => {
            setError('');
            returningToEdit.current = true;
            setConfirm(false);
          }}>취소</button>
          {error && <p id="bookSheetError" role="alert" className={styles.error}>{error}</p>}
        </div>
      ) : (
        <>
          <div className={styles.sheetHead}>
            <h2 id="bookSheetTitle">{book ? '노트 편집' : '새 노트'}</h2>
            <button id="bookSheetClose" type="button" aria-label="시트 닫기" disabled={pending}
              onClick={() => { if (!pendingRef.current) close(); }}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M5 5l12 12M17 5L5 17" />
              </svg>
            </button>
          </div>
          <form id="bookForm" className={styles.form} noValidate onSubmit={submit}>
            <label htmlFor="bookName">이름</label>
            <input id="bookName" ref={nameField} required maxLength={LIMITS.bookName} value={name} readOnly={pending}
              data-align-group="sheet:left,right"
              placeholder="예: 산책의 기록" aria-invalid={nameError} aria-describedby={nameError ? 'bookNameError' : undefined}
              onChange={(event) => { setName(event.target.value); setNameError(false); }} />
            {nameError && <p id="bookNameError" className={styles.error}>노트 이름을 입력해 주세요.</p>}
            <label htmlFor="bookPeriod">시기 설명 (선택)</label>
            <input id="bookPeriod" maxLength={LIMITS.bookPeriod} value={period} readOnly={pending}
              data-align-group="sheet:left,right"
              placeholder="예: 11월의 산책" onChange={(event) => setPeriod(event.target.value)} />
            <p id="coverLabel">표지</p>
            <div className={styles.previewStage}>
              <div key={selected} id="coverPreview" className={`${styles.preview} ${coverClass(COVER_PRESET_IDS[selected])}`}
                role="img" aria-label="선택한 표지 미리보기"><CoverTitle name={name.trim() || '새 노트'} /></div>
            </div>
            <div id="coverStack" ref={stack} role="radiogroup" aria-labelledby="coverLabel" className={styles.stack}
              data-align-group="sheet:left,right" data-layout-ignore="G2: 30% 겹침 표지 스택">
              {COVER_PRESET_IDS.map((id, index) => (
                <button key={id} type="button" role="radio" aria-checked={index === selected} aria-label={`기본 표지 ${index + 1}`}
                  data-cover={id} tabIndex={index === selected ? 0 : -1} disabled={pending}
                  className={`${styles.stackCard} ${coverClass(id)}`}
                  style={{ '--stack-side': Math.sign(index - selected), '--stack-abs': Math.abs(index - selected) } as CSSProperties}
                  onClick={() => setSelected(index)} onKeyDown={(event) => {
                    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                    event.preventDefault();
                    const next = Math.max(0, Math.min(COVER_PRESET_IDS.length - 1, index + (event.key === 'ArrowLeft' ? -1 : 1)));
                    setSelected(next);
                    (stack.current?.children[next] as HTMLButtonElement | undefined)?.focus({ preventScroll: true });
                  }}><span>{index + 1}</span></button>
              ))}
            </div>
            {error && <p id="bookSheetError" role="alert" className={styles.error}>{error}</p>}
            <div className={styles.actions}>
              {book && !book.isDefault && (
                <button id="bookDelete" ref={deleteButton} type="button" disabled={pending} data-align-group="sheetActions:center-y"
                  onClick={() => { setError(''); setConfirm(true); }}>노트 삭제</button>
              )}
              <button id="bookSave" type="submit" className={styles.save} disabled={pending} data-align-group="sheetActions:center-y">
                {book ? '변경 저장' : '노트 만들기'}
              </button>
            </div>
          </form>
        </>
      )}
    </dialog>
  );
}
