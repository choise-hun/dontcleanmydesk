import { type FormEvent, type JSX, useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  type Book, type BookDeleteMode, type BookUndo, type PaperStyle, COVER_PRESET_IDS, LIMITS, notes, pickCoverPreset, SOLID_COVER_IDS,
} from '@/data/notes';
import IconButton from '@/ui/IconButton.web';
import { cropCover, useFileUrl } from '@/platform/media.web';
import { type CoverKind, coverColor, zineIndex, IDS, KINDS, papers, printProof, writeMessage } from './cover';
// @ts-expect-error Expo web CSS Module import
import rawStyles from './books.module.css';

// @ts-expect-error Expo web CSS Module import
import homeStyles from '../home/home.module.css';
const home = homeStyles as Record<string, string>;
const styles = rawStyles as Record<string, string>;

export { coverColor };

export function coverClass(id: string | null) {
  if (zineIndex(id) >= 0) return `${styles.cover} ${styles[`zine${zineIndex(id)+1}`]}`;
  const solid = SOLID_COVER_IDS.findIndex((preset) => preset === id);
  if (solid >= 0) return `${styles.cover} ${styles[`solid${solid + 1}`]}`;
  const index = COVER_PRESET_IDS.findIndex((preset) => preset === id);
  return `${styles.cover} ${styles[`preset${Math.max(0, index) + 1}`]}`;
}

function Art({ id }: { id: string | null }) {
  const index = COVER_PRESET_IDS.findIndex(x => x === id);
  if (index < 0) return null;
  return <svg className={styles.art} viewBox="0 0 200 256" aria-hidden="true" preserveAspectRatio="none">
    {index % 4 === 0 && Array.from({length: 31}, (_,i) =>
      <path key={i} d={`M-20 ${i*10} q70 -70 125 0 t125 0`} stroke="currentColor" fill="none" strokeWidth="3" />)}
    {index % 4 === 1 && <path fill="currentColor" d="M0 0h100v84H0zM100 84h100v88H100zM0 172h100v84H0z" />}
    {index % 4 === 2 && Array.from({length: 48}, (_,i) =>
      <circle key={i} cx={17+i%6*33} cy={16+Math.floor(i/6)*32} r={5+i%4*2} fill="currentColor" />)}
    {index % 4 === 3 && Array.from({length: 12}, (_,i) =>
      <circle key={i} cx="0" cy="256" r={20+i*26} fill="none" stroke="currentColor" strokeWidth="12" />)}
  </svg>;
}

export function CoverFace({ uri, name, preset = null, count }: {
  uri: string | null; name: string; preset?: string | null; count?: number;
}) {
  return <>
    <CoverArtwork uri={uri} preset={preset} />
    <CoverTitle name={name} count={count} />
  </>;
}

export function CoverArtwork({ uri, preset }: { uri: string | null; preset: string | null }) {
  const url = useFileUrl(uri);
  return <>
    <Art id={preset} />
    {url && <img className={styles.coverImage} src={url} onError={e => { e.currentTarget.hidden = true; }} key={url} alt="" draggable={false} />}
  </>;
}

export function CoverTitle({ name, count }: { name: string; count?: number }) {
  return <span className={styles.band}>
    <strong data-layout-ignore="G3: 긴 표지 제목 한 줄 말줄임">{name}</strong>
    {count !== undefined && <small>{count} MEMOS</small>}
  </span>;
}

export default function BookSheet({ open, book, books, onClose, showDelete = true }: {
  open: boolean;
  book: Book | null;
  books: readonly Book[];
  showDelete?: boolean;
  onClose(result: { deletedId?: string; undo?: BookUndo }): void;
}): JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const pendingRef = useRef(false);

  const backdropDown = useRef(false);
  const [name, setName] = useState(book?.name ?? '');
  const [period, setPeriod] = useState(book?.period ?? '');
  const savedImage = Boolean(book?.coverLocalUri || book?.coverRemoteKey);
  const [fallbackId] = useState(() => book?.coverPreset ?? pickCoverPreset(books));
  const [base, setBase] = useState<'solid' | 'preset'>(fallbackId.startsWith('solid-') ? 'solid' : 'preset');
  const [kind, setKind] = useState<CoverKind>(savedImage ? 'image' : base);
  const [selected, selectIndex] = useState(() => Math.max(0, [...IDS[base]].findIndex((id) => id === fallbackId)));
  const [pickedCover, setPickedCover] = useState<{ blob: Blob; url: string } | null>(null);
  const pickedRef = useRef<string | null>(null);
  const [cropping, setCropping] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(Boolean(book?.period));
  const cropToken = useRef(0);
  const picked = pickedCover?.blob ?? null;
  const pickedUrl = pickedCover?.url ?? null;
  const savedUrl = useFileUrl(kind === 'image' && !picked ? book?.coverLocalUri ?? null : null);
  const hasImage = Boolean(picked || savedImage);
  const ids = IDS[base];
  const [pending, setPending] = useState(false);
  const originalPaper = book?.themeId === 'plain' || book?.themeId === 'ruled' ? book.themeId : 'grid';
  const [paper, selectPaper] = useState<PaperStyle>(originalPaper);
  const [warn, setWarn] = useState(false);
  const [coverChosen, markCover] = useState(false);
  const [paperChosen, markPaper] = useState(false);
  function setSelected(index: number) { markCover(true); selectIndex(index); }
  function setPaper(value: PaperStyle) { markPaper(true); selectPaper(value); }
  const changeCover = !book || (coverChosen && ids[selected] !== book.coverPreset);
  const changePaper = !book || (paperChosen && paper !== book.themeId);
  const [date] = useState(() => new Date(book?.createdAt ?? Date.now()));
  const preset = changeCover ? ids[selected] : book?.coverPreset ?? null;
  const proof = printProof(books, book, date, preset, kind === 'image', paper);
  function attemptClose() {
    if (pendingRef.current) return;
    if (name !== (book?.name ?? '') || period !== (book?.period ?? '') || (book ? changePaper : paper !== 'grid')
        || (book ? changeCover : ids[selected] !== fallbackId) || (kind === 'image') !== savedImage
        || (kind === 'image' && (picked || cropping))) setWarn(true);
    else close();
  }
  const [nameError, setNameError] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => { cropToken.current++; if (pickedRef.current) URL.revokeObjectURL(pickedRef.current); }, []);

  useLayoutEffect(() => {
    const sheet = dialog.current;
    if (!open || !sheet) return;
    sheet.showModal();
    nameField.current?.focus();
    return () => { if (sheet.open) sheet.close(); };
  }, [open]);

  function close(result: { deletedId?: string; undo?: BookUndo } = {}) {
    cropToken.current++;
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
        let undo: BookUndo | undefined;
        await notes.deleteBook(book.id, mode, action => { undo = action; });
        close({ deletedId: book.id, undo });
      } else {
        const values = {
          name, period, ...(changePaper && { themeId: paper }),
          ...(changeCover && { coverPreset: ids[selected] }),
          // 이미지 종류가 아니면 있던 표지 이미지는 제거(null), 새로 고른 이미지는 교체, 그대로면 유지(생략).
          coverImage: kind === 'image' ? picked ?? undefined : savedImage ? null : undefined,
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
    if (next !== kind) {
      cropToken.current++;
      setCropping(false);
    }
    setKind(next);
    if (next !== 'image') { if (base !== next) markCover(true); setBase(next); }
  }

  async function pickImage(file: File | undefined) {
    if (!file || pendingRef.current || kind !== 'image') return;
    const token = ++cropToken.current;
    setError('');
    setCropping(true);
    try {
      const blob = await cropCover(file);
      if (token === cropToken.current) {
        const url = URL.createObjectURL(blob);
        if (pickedRef.current) URL.revokeObjectURL(pickedRef.current);
        pickedRef.current = url;
        setPickedCover({ blob, url: pickedRef.current });
      }
    } catch {
      if (token === cropToken.current) setError('이미지를 불러오지 못했어요. 다른 사진을 골라 주세요.');
    } finally {
      if (token === cropToken.current) setCropping(false);
    }
  }

  return (
    <dialog id="notebookDialog" ref={dialog} className={styles.sheet} aria-labelledby="bookSheetTitle" aria-busy={pending}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.stopPropagation();
        event.preventDefault();
        attemptClose();
       }}
      onPointerDown={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        backdropDown.current = event.target === event.currentTarget
          && (event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom);
      }}
      onClick={(event) => {
        if (backdropDown.current && event.target === event.currentTarget ) attemptClose();
        backdropDown.current = false;
      }}>
      <div className={styles.sheetHead}>
        <IconButton label="뒤로" icon="back" size="back" group="dlgHead:center-y" disabled={pending} onClick={attemptClose} />
        <h2 id="bookSheetTitle" data-align-group="dlgHead:center-y">{book ? '노트 편집' : '새 노트'}</h2>
      </div>
      {warn && <div id="nbDiscardWarn" role="alert" className={styles.warning}>
        입력한 내용을 버릴까요?
        <button type="button" disabled={pending} onClick={() => close()}>버리기</button>
      </div>}
      <form id="bookForm" className={styles.form} noValidate onSubmit={submit}>
          <div className={styles.dialogBody}>
            <div className={styles.previewStage}>
              <div id="coverPreview" className={`${styles.preview} ${home.coverButton} ${coverClass(preset)}`}
                data-label={kind === 'image' || zineIndex(preset) < 0} role="img"
                aria-label={`표지 미리보기 ${name.trim() || '이름 없는 노트'} No.${proof.issue}`}>
                <Art id={preset} />
                {kind === 'image' && (pickedUrl ?? savedUrl) && (
                  <img className={styles.coverImage} key={pickedUrl ?? savedUrl} onError={e => { e.currentTarget.hidden = true; }} src={(pickedUrl ?? savedUrl) as string} alt="" draggable={false} />
                )}
                <div className={styles.titleArea}><strong className={home.coverTitle} data-layout-ignore="G3: 표지 제목 두 줄 말줄임">{name.trim() || '이름 없는 노트'}</strong></div>
                <span className={home.details}>
                  <span className={home.issue} data-long={proof.issue.length > 2}><span>No.</span>{proof.issue}</span>
                  {kind === 'image' && !hasImage ? '표지 이미지 없음' : null}
                </span>
              </div>
              <p id="bookEdition">{proof.published}<br />{proof.description}<br />DON&apos;T CLEAN MY DESK 편집부</p>
            </div>
            <div id="bookFields" className={styles.fields}>
              <label htmlFor="bookName">노트 이름</label>
              <input id="bookName" ref={nameField} required maxLength={LIMITS.bookName} value={name} readOnly={pending}
                data-align-group={periodOpen || kind === 'image' ? 'sheet:left,right' : undefined}
                placeholder="예: 겨울 산책" aria-invalid={nameError} aria-describedby={nameError ? 'bookNameError' : undefined}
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
              {kind === 'image' ? (
                <>
                  <input id="coverFile" type="file" accept="image/*" hidden disabled={pending}
                    onChange={(event) => { void pickImage(event.target.files?.[0]); event.target.value = ''; }} />
                  <button id="coverPick" type="button"
                    disabled={pending || cropping} data-align-group="sheet:left,right"
                    onClick={() => document.getElementById('coverFile')?.click()}>
                    {cropping ? '이미지 준비 중…' : hasImage ? '다른 이미지' : '이미지 고르기'}
                  </button>
                </>
              ) : (
                <div id="coverStack" ref={stack} role="radiogroup" aria-label="표지 색" className={styles.swatches}>
                    {ids.map((id, index) => (
                      <button key={id} type="button" role="radio" aria-checked={index === selected && (changeCover || book?.coverPreset === id)}
                        aria-label={`${base === 'solid' ? '단색' : '기본'} 표지 ${index + 1}`}
                        data-cover={id} tabIndex={index === selected ? 0 : -1} disabled={pending}
                        className={`${styles.swatch} ${coverClass(id)}`} title={`표지 ${index + 1}`}
                        onClick={() => setSelected(index)} onKeyDown={(event) => {
                          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                          event.preventDefault();
                          const next = Math.max(0, Math.min(ids.length - 1, index + (event.key === 'ArrowLeft' ? -1 : 1)));
                          setSelected(next);
                          (stack.current?.children[next] as HTMLButtonElement | undefined)?.focus({ preventScroll: true });
                        }} />
                    ))}
                </div>
              )}
              <p>속지</p>
              <div role="radiogroup" aria-label="노트 속지" className={styles.paperRow}>
                {papers.map(([value,label],i) => <button key={value} type="button" role="radio"
                  aria-checked={paper === value} tabIndex={paper === value ? 0 : -1}
                  disabled={pending} className={styles.paperCard} onClick={() => setPaper(value)}
                  onKeyDown={event => {
                    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
                    event.preventDefault();
                    const next = (i + (['ArrowLeft','ArrowUp'].includes(event.key) ? 2 : 1)) % 3;
                    setPaper(papers[next][0]);
                    (event.currentTarget.parentElement?.children[next] as HTMLButtonElement).focus();
                  }}><span className={styles.sample} data-paper={value} aria-hidden="true" />{label}</button>)}
              </div>
              <div className={styles.periodRow}>
                <label id="bookPeriodLabel" htmlFor="bookPeriod">시기 설명 (선택)</label>
                <button id="bookPeriodToggle" type="button" aria-expanded={periodOpen}
                  aria-controls="bookPeriod" onClick={() => setPeriodOpen((value) => !value)}>
                  {periodOpen ? '− 시기 설명' : '+ 시기 설명'}
                </button>
              </div>
              <input id="bookPeriod" hidden={!periodOpen} maxLength={LIMITS.bookPeriod} value={period} readOnly={pending}
                data-align-group={periodOpen ? 'sheet:left,right' : undefined}
                placeholder="예: 11월의 산책" onChange={(event) => setPeriod(event.target.value)} />
            </div>
          </div>
          {error && <p id="bookSheetError" role="alert" className={styles.error}>{error}</p>}
          <div className={styles.actions}>
            <div>{showDelete && book && !book.isDefault && <button id="bookDelete" type="button" disabled={pending}
              data-align-group="dlgFoot:center-y" onClick={() => void write('move')}>삭제</button>}</div>
            <button id="bookCancel" type="button" disabled={pending} data-align-group="dlgFoot:center-y" onClick={attemptClose}>취소</button>
            <button id="bookSave" type="submit" data-primary-cta="true" className={styles.save}
              disabled={pending || cropping} data-align-group="dlgFoot:center-y">{book ? '다시 인쇄하기' : '새 호 인쇄하기'}</button>
          </div>
      </form>
    </dialog>
  );
}
