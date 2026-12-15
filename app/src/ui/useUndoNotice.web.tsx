import { useCallback, useEffect, useRef, useState } from 'react';

import { NotesError } from '@/data/notes';
// @ts-expect-error Expo web CSS Module import
import rawStyles from '@/features/home/home.module.css';

const styles = rawStyles as Record<string, string>;
const UNDO_MS = 5000;
const UNDO_FAIL_MS = 2000;

interface BookRemovalNotice {
  message: string;
  userId: string | undefined;
  undo: () => Promise<unknown>;
}

let bookRemovalNotice: BookRemovalNotice | null = null;

export function handoffBookRemoval(notice: BookRemovalNotice) {
  bookRemovalNotice = notice;
}

export function takeBookRemoval(userId: string | undefined) {
  const notice = bookRemovalNotice;
  bookRemovalNotice = null;
  return notice?.userId === userId ? notice : null;
}

interface UndoState {
  key: number;
  run?: () => Promise<unknown>;
  message: string;
  fresh?: string;
  busy: boolean;
  note: string;
}

export default function useUndoNotice(className = '', id = 'itemUndo') {
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [undoHover, setUndoHover] = useState(false);
  const [undoFocus, setUndoFocus] = useState(false);
  const undoSeq = useRef(0);
  const undoRemaining = useRef({ ms: UNDO_MS });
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


  function offerUndo(message: string, run?: UndoState['run'], fresh?: string) {
    undoRemaining.current = { ms: UNDO_MS };
    setUndo({key: ++undoSeq.current, run, message, fresh, busy:false, note:''});
  }
  async function runUndo() {
    if (!undo?.run || undo.busy) return;
    const target = undo;
    setUndo({ ...target, busy: true });
    try {
      await undo.run();
      // 그 사이 새 삭제가 이 스낵바를 대체했다면 건드리지 않는다.
      if (undoSeq.current === target.key) closeUndo();
    } catch (error) {
      const gone = error instanceof NotesError && error.code === 'book_unavailable';
      setUndo((current) => current?.key === target.key
        ? { ...target, busy: false, note: gone ? '노트가 삭제되어 되살릴 수 없어요' : '되살리지 못했어요' } : current);
    }
  }
  const undoNotice = <div id={id} role="status" aria-live="polite" className={`${styles.undo} ${className}`}
    onPointerEnter={() => setUndoHover(true)} onPointerLeave={() => setUndoHover(false)}
    onFocus={() => setUndoFocus(true)}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setUndoFocus(false); }}>
    {undo && <>
      <span>{undo.note || undo.message}</span>
      {!undo.note && undo.run && <button id={`${id}Action`} type="button" className={styles.undoAction} disabled={undo.busy}
        onClick={() => void runUndo()}>되돌리기</button>}
    </>}
  </div>;

  function resetInteraction() {
    setUndoHover(false);
    setUndoFocus(false);
  }

  return { offerUndo, undoNotice, fresh: undo?.fresh, resetInteraction };
}
