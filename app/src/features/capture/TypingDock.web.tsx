import { type FormEvent, type Ref, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';

import { checkFile } from '@/data/capture';
import { type Book, type Item, isValidLinkUrl, notes, NotesError, QUICK_FILE_LIMIT } from '@/data/notes';
import { coverColor } from '@/features/books/BookSheet.web';
import { fileMessage, useCapture } from '@/features/capture/useCapture.web';
// @ts-expect-error Expo web CSS Module import
import rawStyles from '@/features/home/home.module.css';
import IconButton from '@/ui/IconButton.web';

const styles = rawStyles as Record<string, string>;

interface DraftFile { key: number; file: File }

// 초안 첨부 칩: 사진은 미리보기, 영상·음악은 글자 하나로 구분한다(WP-2B-1 D-C3).
function DraftChip({ draft, onRemove, disabled }: { draft: DraftFile; onRemove: () => void; disabled?: boolean }) {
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
      <IconButton icon="close" label={`${name} 제거`} onClick={onRemove} disabled={disabled} />
    </li>
  );
}

function saveMessage(error: unknown): string {
  if (error instanceof NotesError) {
    if (error.message === 'link_invalid') return 'http:// 또는 https:// 주소를 입력해 주세요.';
    if (error.message === 'too_many_attachments') return `첨부는 ${QUICK_FILE_LIMIT}개까지 담을 수 있어요.`;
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

export interface TypingDockProps {
  ref?: Ref<TypingDockHandle>;
  disabled?: boolean;
  captureEnabled?: boolean;
  focusOnReady?: boolean;
  mode: 'home' | 'notebook';
  books: readonly Book[];           // 사용자 노트 목록 (isDefault 제외)
  defaultBookId: string;            // '책상 위' 매핑 ID
  selectedBookId: string;           // 현재 선택된 목적지 ID (notebook 모드에서는 열린 book.id)
  onSelectBookId?: (bookId: string) => void;
  activeBookName?: string;          // notebook 모드 placeholder 표기용
  initialSharedText?: string;       // PWA 공유 수신 텍스트
  onSaved: (createdItem: Item, remainingDraft: boolean) => void;
}

export interface TypingDockHandle {
  closeStatus(): 'saving' | 'dirty' | 'clean';
}

export default function TypingDock({ref, mode, books, defaultBookId, selectedBookId, onSelectBookId,
  activeBookName, initialSharedText: shared = '', onSaved, disabled, captureEnabled = true, focusOnReady}: TypingDockProps) {
  const [previousShare, setPreviousShare] = useState(shared);
  const [draft, setDraft] = useState(shared);
  if (shared !== previousShare) {
    setPreviousShare(shared);
    if (shared) setDraft((current) => appendShared(current, shared));
  }

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const savingRef = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const draftRef = useRef(draft);
  const fileInput = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<DraftFile[]>([]);
  const draftsRef = useRef(drafts);
  const draftSeq = useRef(0);
  const notifyRef = useRef<(message: string) => void>(() => undefined);

  const [links, setLinks] = useState<string[]>([]);
  const [address, setAddress] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const tools = useRef<HTMLDivElement>(null);
  const urlField = useRef<HTMLInputElement>(null);
  const linkCount = useRef(0);
  useLayoutEffect(() => { linkCount.current = links.length; },[links]);
  useLayoutEffect(() => { draftRef.current = draft; }, [draft]);
  useImperativeHandle(ref, () => ({
    closeStatus() {
      if (savingRef.current) return 'saving';
      return draftRef.current || draftsRef.current.length || links.length || address ? 'dirty' : 'clean';
    },
  }), [links, address]);
  useEffect(() => { if (focusOnReady) input.current?.focus(); },[focusOnReady]);
  useEffect(() => {
    if (!menu) return;
    tools.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    function outside(e: PointerEvent) {
      if (!tools.current?.contains(e.target as Node)) setMenu(false);
    }
    document.addEventListener('pointerdown',outside);
    return () => document.removeEventListener('pointerdown',outside);
  },[menu]);
  useLayoutEffect(() => { draftsRef.current = drafts; }, [drafts]);
  const addDraftFiles = useCallback((files: File[]) => {
    const accepted: File[] = [];
    let rejected = '';
    for (const file of files) {
      const check = checkFile(file);
      if (!check.ok) {
        rejected ||= fileMessage(file, new NotesError('invalid', check.reason));
      } else if (draftsRef.current.length + linkCount.current + accepted.length >= QUICK_FILE_LIMIT) {
        rejected ||= `첨부는 ${QUICK_FILE_LIMIT}개까지 담을 수 있어요.`;
      } else {
        accepted.push(file);
      }
    }
    if (accepted.length) {
      const rows = accepted.map(file => ({ key: ++draftSeq.current, file }));
      draftsRef.current = [...draftsRef.current, ...rows];
      setDrafts(current => [...current, ...rows]);
    }
    if (rejected) notifyRef.current(rejected);
  }, []);
  const capture = useCapture({
    enabled: captureEnabled && !disabled, targetBookId: selectedBookId, onDraftFiles: addDraftFiles,
  });
  useLayoutEffect(() => { notifyRef.current = capture.notify; }, [capture.notify]);


  function addLink() {
    const url = address?.trim() ?? '';
    if (!isValidLinkUrl(url)) {
      setSaveError('http:// 또는 https:// 주소를 입력해 주세요.');
      return;
    }
    if (links.length + drafts.length >= QUICK_FILE_LIMIT) {
      setSaveError(`첨부는 ${QUICK_FILE_LIMIT}개까지 담을 수 있어요.`);
      return;
    }
    setLinks(current => [...current,url]);
    setAddress(null);
    setSaveError('');
    input.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current || disabled) return;
    const pendingUrl = address?.trim();
    if (pendingUrl && (!isValidLinkUrl(pendingUrl) || links.length + drafts.length >= QUICK_FILE_LIMIT)) {
      addLink();
      return;
    }
    const submittedLinks = pendingUrl ? [...links,pendingUrl] : links;
    if (!draft.trim() && !drafts.length && !submittedLinks.length) { input.current?.focus(); return; }
    savingRef.current = true;
    setSaving(true);
    try {
      const files = drafts.map(row => row.file);
      const content = [draft,...submittedLinks.map(url => `![[link:${url}]]`)].join('\n');
      const {item, attachments} = await notes.addQuickItem({content,files,bookId:selectedBookId});
      if (files.length) capture.enqueueMedia(item.id,files,attachments);
      setDraft(current => current === draft ? '' : current);
      setDrafts(current => current.filter(row => !drafts.includes(row)));
      setLinks([]);
      setAddress(current => current === address ? null : current);
      setSaveError('');
      onSaved(item, draftRef.current !== draft || draftsRef.current.some(row => !drafts.includes(row)));
    } catch (error) {
      setSaveError(saveMessage(error));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function chooseFiles(accept: string) {
    setMenu(false);
    if (fileInput.current) {
      fileInput.current.accept = accept;
      fileInput.current.click();
    }
  }

  return <form id="typingForm" className={styles.dock} data-mode={mode} aria-busy={saving} onSubmit={submit}>
    {mode === 'home' && <div className={styles.chips} role="radiogroup" aria-label="저장 위치">
      {[{id: defaultBookId, name: '책상 위', coverPreset: null}, ...books].map(book =>
        <label key={book.id} className={styles.chip}>
          <input type="radio" name="destination" checked={book.id === selectedBookId}
            disabled={disabled} onChange={() => onSelectBookId?.(book.id)} />
          {book.id !== defaultBookId && <i className={styles.dot} style={{backgroundColor: coverColor(book.coverPreset)}} />}
          <span data-layout-ignore="G3: 긴 노트 이름 한 줄 말줄임">{book.name}</span>
        </label>)}
    </div>}
    <div className={styles.scratchpadBox}>
      <textarea id="typingInput" ref={input} className={styles.input} aria-label="빠른 메모"
        placeholder={activeBookName ? `${activeBookName}에 적기` : '아이디어를 적거나 붙여넣기'}
        autoComplete="off" enterKeyHint="enter" aria-describedby="quickError" disabled={disabled}
        value={draft} onChange={event => {
          draftRef.current = event.target.value;
          setDraft(event.target.value);
        }}
        onKeyDown={event => {
          if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
          event.preventDefault();
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          event.currentTarget.form?.requestSubmit();
        }} />
      {(drafts.length > 0 || links.length > 0) &&
        <ul id="quickAttachments" className={styles.draftList} aria-label="첨부">
          {drafts.map(row => <DraftChip key={row.key} draft={row} disabled={mode === 'notebook' && saving}
            onRemove={() => setDrafts(current => current.filter(other => other !== row))} />)}
          {links.map((url,i) => <li className={styles.draftChip} key={i}>
            <span className={styles.draftName} data-layout-ignore="G3: 긴 주소 한 줄 말줄임">{url}</span>
            <IconButton label="링크 제거" disabled={saving} icon="close"
              onClick={() => setLinks(current => current.filter((_,j) => i !== j))} />
          </li>)}
        </ul>}
      {address !== null && <div id="inlineLinkBar" className={styles.linkBar}>
        <input ref={urlField} aria-label="링크 주소" placeholder="https://" value={address} disabled={saving}
          onChange={e => setAddress(e.target.value)} onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); addLink(); }
          }} />
        <button type="button" disabled={saving} onClick={addLink}>추가</button>
        <IconButton icon="close" label="링크 입력 닫기" disabled={mode === 'notebook' && saving}
          onClick={() => { setAddress(null); setSaveError(''); }} />
      </div>}
      {saveError && <p id="quickError" role="alert" className={styles.error}>{saveError}</p>}
      <div className={styles.foot}>
        <div ref={tools} id="quickTools" onKeyDown={e => {
          if (menu && e.key === 'Escape') {
            e.stopPropagation();
            setMenu(false);
            document.getElementById('mediaAddBtn')?.focus();
          }
        }}>
          <IconButton icon="paperclip" id="mediaAddBtn" label="미디어 추가" group="dockFoot:center-y"
            ariaHasPopup="menu" ariaExpanded={menu} disabled={disabled || saving} onClick={() => setMenu(!menu)} />
          {menu && <div className={styles.menu} role="menu">
            <button type="button" role="menuitem" onClick={() => {
              setAddress(address ?? ''); setMenu(false); requestAnimationFrame(() => urlField.current?.focus());
            }}>링크 추가</button>
            <button type="button" role="menuitem" onClick={() => chooseFiles('image/*')}>이미지 추가</button>
            <button type="button" role="menuitem" onClick={() => chooseFiles('video/*,audio/*')}>동영상·음성 추가</button>
          </div>}
        </div>
        <input id="quickFile" type="file" hidden multiple ref={fileInput} disabled={disabled}
          onChange={e => { addDraftFiles(Array.from(e.currentTarget.files ?? [])); e.currentTarget.value = ''; }} />
        <button id="typingSaveBtn" className={styles.save} type="submit" data-primary-cta="true"
          data-align-group="dockFoot:center-y" disabled={disabled || saving}
          onPointerDown={e => e.preventDefault()}>저장</button>
      </div>
    </div>
    {capture.dragging && <div id="dropOverlay" className={styles.dropOverlay}>여기에 놓으면 메모로 저장돼요</div>}
    <div id="captureToast" className={styles.toast} role="status" aria-live="polite">{capture.toast}</div>
  </form>;
}
