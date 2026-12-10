import { type CSSProperties, type FormEvent, type JSX, useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  type Book, type BookDeleteMode, COVER_PRESET_IDS, LIMITS, notes, NotesError, pickCoverPreset, SOLID_COVER_IDS,
} from '@/data/notes';
import { cropCover, useFileUrl } from '@/platform/media.web';
// @ts-expect-error Expo web CSS Module import
import rawStyles from './books.module.css';

const styles = rawStyles as Record<string, string>;

type CoverKind = 'solid' | 'preset' | 'image';
const KINDS: readonly { kind: CoverKind; label: string }[] = [
  { kind: 'solid', label: '단색' }, { kind: 'preset', label: '기본' }, { kind: 'image', label: '이미지' },
];
const IDS = { solid: SOLID_COVER_IDS, preset: COVER_PRESET_IDS } as const;

export function coverClass(id: string | null) {
  const solid = SOLID_COVER_IDS.findIndex((preset) => preset === id);
  if (solid >= 0) return `${styles.cover} ${styles.solid} ${styles[`solid${solid + 1}`]}`;
  const index = COVER_PRESET_IDS.findIndex((preset) => preset === id);
  return `${styles.cover} ${styles[`preset${Math.max(0, index) + 1}`]}`;
}

/** 사용자 표지 이미지(있으면 대체 표지 위에 3:4로 채운다). 읽기 실패 땐 대체 표지가 그대로 보인다. */
export function CoverFace({ uri, name }: { uri: string | null; name: string }) {
  const url = useFileUrl(uri);
  return (
    <>
      {url && <img className={styles.coverImage} src={url} alt="" draggable={false} />}
      <CoverTitle name={name} />
    </>
  );
}

export function CoverTitle({ name }: { name: string }) {
  return <span className={styles.coverTitle} data-layout-ignore="G3: 세로 제목은 한 줄 말줄임">{name}</span>;
}

function writeMessage(error: unknown, deleting: boolean) {
  if (error instanceof NotesError) {
    if (error.code === 'quota') return '저장 공간이 부족해 노트를 저장하지 못했어요.';
    if (error.code === 'book_unavailable') return '노트를 찾지 못했어요. 새로고침해 주세요.';
    if (error.code === 'invalid') {
      if (error.message === 'cover_invalid') return '표지 이미지를 쓸 수 없어요. 다른 사진을 골라 주세요.';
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
  const fallbackId = book?.coverPreset ?? pickCoverPreset(books);
  const [base, setBase] = useState<'solid' | 'preset'>(fallbackId.startsWith('solid-') ? 'solid' : 'preset');
  const [kind, setKind] = useState<CoverKind>(book?.coverLocalUri ? 'image' : base);
  const [selected, setSelected] = useState(() => Math.max(0, [...IDS[base]].findIndex((id) => id === fallbackId)));
  const [pickedCover, setPickedCover] = useState<{ blob: Blob; url: string } | null>(null);
  const pickedRef = useRef<string | null>(null);
  const [cropping, setCropping] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(Boolean(book?.period));
  const cropToken = useRef(0);
  const picked = pickedCover?.blob ?? null;
  const pickedUrl = pickedCover?.url ?? null;
  const savedUrl = useFileUrl(kind === 'image' && !picked ? book?.coverLocalUri ?? null : null);
  const hasImage = Boolean(picked || book?.coverLocalUri);
  const ids = IDS[base];
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [nameError, setNameError] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => { if (pickedRef.current) URL.revokeObjectURL(pickedRef.current); }, []);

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
  }, [open, confirm, selected, kind]);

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
        const values = {
          name, period, coverPreset: ids[selected],
          // 이미지 종류가 아니면 있던 표지 이미지는 제거(null), 새로 고른 이미지는 교체, 그대로면 유지(생략).
          coverImage: kind === 'image' ? picked ?? undefined : book?.coverLocalUri ? null : undefined,
        };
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
    if (cropping) return;
    if (kind === 'image' && !hasImage) {
      setError('표지로 쓸 이미지를 골라 주세요.');
      return;
    }
    void write();
  }

  function chooseKind(next: CoverKind) {
    setError('');
    setKind(next);
    if (next !== 'image') setBase(next);
  }

  function chooseSelected(next: number) {
    setSelected(Math.max(0, Math.min(ids.length - 1, next)));
  }

  async function pickImage(file: File | undefined) {
    if (!file) return;
    const token = ++cropToken.current;
    setError('');
    setCropping(true);
    try {
      const blob = await cropCover(file);
      if (token === cropToken.current) {
        if (pickedRef.current) URL.revokeObjectURL(pickedRef.current);
        pickedRef.current = URL.createObjectURL(blob);
        setPickedCover({ blob, url: pickedRef.current });
      }
    } catch {
      if (token === cropToken.current) setError('이미지를 불러오지 못했어요. 다른 사진을 골라 주세요.');
    } finally {
      if (token === cropToken.current) setCropping(false);
    }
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
            <p id="coverLabel">표지</p>
            <div id="coverKind" role="radiogroup" aria-labelledby="coverLabel" className={styles.kinds}>
              {KINDS.map(({ kind: id, label }) => (
                <button key={id} id={`coverKind-${id}`} type="button" role="radio" aria-checked={kind === id}
                  tabIndex={kind === id ? 0 : -1} disabled={pending} className={styles.kind}
                  onClick={() => chooseKind(id)} onKeyDown={(event) => {
                    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                    event.preventDefault();
                    const at = KINDS.findIndex((entry) => entry.kind === id);
                    const next = KINDS[(at + (event.key === 'ArrowLeft' ? KINDS.length - 1 : 1)) % KINDS.length].kind;
                    chooseKind(next);
                    document.getElementById(`coverKind-${next}`)?.focus();
                  }}>{label}</button>
              ))}
            </div>
            <div className={styles.previewStage}>
              {kind === 'image' && !hasImage ? (
                <div id="coverPreview" className={styles.previewEmpty} role="img" aria-label="표지 이미지 없음" />
              ) : (
                <div key={kind === 'image' ? 'image' : selected} id="coverPreview"
                  className={`${styles.preview} ${coverClass(ids[selected])}`} role="img" aria-label="선택한 표지 미리보기">
                  {kind === 'image' && (pickedUrl ?? savedUrl) && (
                    <img className={styles.coverImage} src={(pickedUrl ?? savedUrl) as string} alt="" draggable={false} />
                  )}
                  <CoverTitle name={name.trim() || '새 노트'} />
                </div>
              )}
            </div>
            {kind === 'image' ? (
              <>
                <input id="coverFile" type="file" accept="image/*" hidden disabled={pending}
                  onChange={(event) => { void pickImage(event.target.files?.[0]); event.target.value = ''; }} />
                <button id="coverPick" type="button" className={hasImage ? styles.textButton : styles.pickButton}
                  disabled={pending || cropping} data-align-group="sheet:left,right"
                  onClick={() => document.getElementById('coverFile')?.click()}>
                  {cropping ? '이미지 준비 중…' : hasImage ? '다른 이미지' : '이미지 고르기'}
                </button>
              </>
            ) : (
              <div className={styles.stackWrap} data-align-group="sheet:left,right">
                {selected > 0 && (
                  <button id="coverPrev" type="button" aria-label="이전 표지" className={`${styles.stackNav} ${styles.navPrev}`}
                    disabled={pending} onClick={() => chooseSelected(selected - 1)}>
                    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 4l-6 6 6 6" /></svg>
                  </button>
                )}
                <div id="coverStack" ref={stack} role="radiogroup" aria-labelledby="coverLabel" className={styles.stack}
                  data-layout-ignore="G2: 30% 겹침 표지 스택">
                  {ids.map((id, index) => (
                    <button key={id} type="button" role="radio" aria-checked={index === selected}
                      aria-label={`${base === 'solid' ? '단색' : '기본'} 표지 ${index + 1}`}
                      data-cover={id} tabIndex={index === selected ? 0 : -1} disabled={pending}
                      className={`${styles.stackCard} ${coverClass(id)}`}
                      style={{ '--stack-side': Math.sign(index - selected), '--stack-abs': Math.abs(index - selected) } as CSSProperties}
                      onClick={() => setSelected(index)} onKeyDown={(event) => {
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                        event.preventDefault();
                        const next = Math.max(0, Math.min(ids.length - 1, index + (event.key === 'ArrowLeft' ? -1 : 1)));
                        setSelected(next);
                        (stack.current?.children[next] as HTMLButtonElement | undefined)?.focus({ preventScroll: true });
                      }}><span>{index + 1}</span></button>
                  ))}
                </div>
                {selected < ids.length - 1 && (
                  <button id="coverNext" type="button" aria-label="다음 표지" className={`${styles.stackNav} ${styles.navNext}`}
                    disabled={pending} onClick={() => chooseSelected(selected + 1)}>
                    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M8 4l6 6-6 6" /></svg>
                  </button>
                )}
              </div>
            )}
            <div className={styles.periodRow}>
              <label id="bookPeriodLabel" htmlFor="bookPeriod">시기 설명 (선택)</label>
              <button id="bookPeriodToggle" type="button" className={styles.textButton} aria-expanded={periodOpen}
                aria-controls="bookPeriod" onClick={() => setPeriodOpen((value) => !value)}>
                {periodOpen ? '− 시기 설명' : '+ 시기 설명'}
              </button>
            </div>
            <input id="bookPeriod" hidden={!periodOpen} maxLength={LIMITS.bookPeriod} value={period} readOnly={pending}
              data-align-group={periodOpen ? 'sheet:left,right' : undefined}
              placeholder="예: 11월의 산책" onChange={(event) => setPeriod(event.target.value)} />
            {error && <p id="bookSheetError" role="alert" className={styles.error}>{error}</p>}
            <div className={styles.actions}>
              {book && !book.isDefault && (
                <button id="bookDelete" ref={deleteButton} type="button" disabled={pending} data-align-group="sheetActions:center-y"
                  onClick={() => { setError(''); setConfirm(true); }}>노트 삭제</button>
              )}
              <button id="bookSave" type="submit" className={styles.save} disabled={pending || cropping} data-align-group="sheetActions:center-y">
                {book ? '변경 저장' : '노트 만들기'}
              </button>
            </div>
          </form>
        </>
      )}
    </dialog>
  );
}
