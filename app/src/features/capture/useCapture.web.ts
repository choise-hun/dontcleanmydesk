// S-01 다중 입력(WP-2-3 D13·D18~D22): 첨부·드롭·붙여넣기를 같은 저장 큐로 보낸다.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { type Attachment, notes, NotesError } from '@/data/notes';
import { inspectMedia } from '@/platform/media.web';

const TOAST_MS = 5000;
const LIMIT_TEXT = { image: '이미지는 20MB', music: '음악은 50MB', video: '영상은 200MB' } as const;

export function fileMessage(file: File, error: unknown): string {
  const name = file.name || '파일';
  if (error instanceof NotesError) {
    if (error.message === 'file_unsupported') return `${name}: 사진·영상·음악 파일만 저장할 수 있어요.`;
    if (error.message === 'file_empty') return `${name}: 빈 파일은 저장할 수 없어요.`;
    if (error.message === 'file_too_large') {
      const kind = file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'music' : 'image';
      return `${name}: ${LIMIT_TEXT[kind]}까지 저장할 수 있어요.`;
    }
    if (error.code === 'quota') return `저장 공간이 부족해 ${name}을(를) 저장하지 못했어요.`;
    if (error.code === 'book_unavailable') return `노트를 찾지 못해 ${name}을(를) 저장하지 못했어요.`;
  }
  return `${name}을(를) 저장하지 못했어요. 다시 시도해 주세요.`;
}

function editable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement
    && (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement || target.isContentEditable);
}

function hasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

function droppedText(data: DataTransfer): string {
  const uri = data.getData('text/uri-list').split(/\r?\n/).map((line) => line.trim()).find((line) => line && !line.startsWith('#'));
  return (uri || data.getData('text/plain')).trim();
}

export function useCapture(opts: {
  enabled: boolean;
  targetBookId: string | undefined;
  /** 입력창에 포커스가 있을 때 붙여넣은 파일을 초안 첨부 목록으로 보낸다(WP-2B-1 D-C4). */
  onDraftFiles?: (files: File[]) => void;
}): {
  dragging: boolean;
  toast: string;
  captureFiles(files: readonly File[]): void;
  notify(message: string): void;
  enqueueMedia(itemId: string, files: readonly File[], attachments: readonly Attachment[]): void;
} {
  const { enabled, targetBookId } = opts;
  const draftFilesRef = useRef(opts.onDraftFiles);
  useLayoutEffect(() => { draftFilesRef.current = opts.onDraftFiles; }, [opts.onDraftFiles]);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState('');
  const targetRef = useRef(targetBookId);
  const mounted = useRef(true);
  const saveQueue = useRef(Promise.resolve());
  const mediaQueue = useRef(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useLayoutEffect(() => { targetRef.current = targetBookId; }, [targetBookId]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  const show = useCallback((message: string) => {
    if (!mounted.current) return;
    clearTimeout(timer.current);
    setToast(message);
    if (message) timer.current = setTimeout(() => { if (mounted.current) setToast(''); }, TOAST_MS);
  }, []);

  // 후처리는 저장 커밋 뒤 직렬 큐 하나에서 돈다(D13). 메모 썸네일은 첫 파일 결과만 쓴다.
  const enqueueMedia = useCallback((itemId: string, files: readonly File[], attachments: readonly Attachment[]) => {
    files.forEach((file, index) => {
      const attachment = attachments[index];
      mediaQueue.current = mediaQueue.current
        .then(async () => {
          const info = await inspectMedia(file, attachment.kind);
          await notes.applyMedia(itemId, attachment.id, index === 0 ? info : { ...info, thumbnail: null });
        })
        .catch((cause: unknown) => console.warn('[thumb]', cause));
    });
  }, []);

  const captureFiles = useCallback((files: readonly File[]) => {
    const list = [...files];
    if (!list.length) return;
    // 제스처 시점의 대상 노트를 고정한다(D18).
    const target = targetRef.current;
    saveQueue.current = saveQueue.current.then(async () => {
      const failures: string[] = [];
      let saved = 0;
      for (const [index, file] of list.entries()) {
        if (list.length >= 2) show(`저장 중… (${index + 1}/${list.length})`);
        try {
          const { item, attachment } = await notes.addFileItem(file, target);
          saved++;
          // 후처리는 저장 커밋 뒤 직렬 큐 하나에서 돈다(D13).
          mediaQueue.current = mediaQueue.current
            .then(async () => { await notes.applyMedia(item.id, attachment.id, await inspectMedia(file, attachment.kind)); })
            .catch((cause: unknown) => console.warn('[thumb]', cause));
        } catch (error) {
          failures.push(fileMessage(file, error));
        }
      }
      if (failures.length) show(failures[0] + (failures.length > 1 ? ` 외 ${failures.length - 1}개` : ''));
      else show(saved >= 2 ? `${saved}개를 저장했어요.` : '');
    });
  }, [show]);

  const captureText = useCallback((text: string) => {
    if (!text) return;
    const target = targetRef.current;
    saveQueue.current = saveQueue.current.then(async () => {
      try {
        await notes.addTextItem(text, target);
      } catch (error) {
        show(error instanceof NotesError && error.code === 'quota'
          ? '저장 공간이 부족해 저장하지 못했어요.' : '저장하지 못했어요. 다시 시도해 주세요.');
      }
    });
  }, [show]);

  useEffect(() => {
    if (!enabled) return;
    let depth = 0;
    const reset = () => {
      depth = 0;
      setDragging(false);
    };

    function onPaste(event: ClipboardEvent) {
      const data = event.clipboardData;
      if (!data) return;
      const files = Array.from(data.files);
      if (files.length) {
        event.preventDefault();
        const toDraft = draftFilesRef.current;
        if (toDraft && event.target instanceof HTMLElement && event.target.id === 'typingInput') toDraft(files);
        else captureFiles(files);
        return;
      }
      if (editable(event.target)) return;
      const text = data.getData('text/plain').trim();
      if (!text) return;
      event.preventDefault();
      captureText(text);
    }
    function onDragEnter(event: DragEvent) {
      if (!hasFiles(event)) return;
      depth++;
      setDragging(true);
    }
    function onDragOver(event: DragEvent) {
      if (hasFiles(event) || !editable(event.target)) event.preventDefault();
    }
    function onDragLeave(event: DragEvent) {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    }
    function onDrop(event: DragEvent) {
      reset();
      const data = event.dataTransfer;
      if (!data) return;
      const files = Array.from(data.files);
      if (!files.length && editable(event.target)) return;
      event.preventDefault();
      if (files.length) captureFiles(files);
      else captureText(droppedText(data));
    }

    document.addEventListener('paste', onPaste);
    document.addEventListener('dragenter', onDragEnter);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('drop', onDrop);
    document.addEventListener('dragend', reset);
    return () => {
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('dragenter', onDragEnter);
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('dragleave', onDragLeave);
      document.removeEventListener('drop', onDrop);
      document.removeEventListener('dragend', reset);
      setDragging(false);
    };
  }, [enabled, captureFiles, captureText]);

  // 시트가 열리거나 오류 상태가 되면 오버레이를 남기지 않는다.
  return { dragging: enabled && dragging, toast, captureFiles, notify: show, enqueueMedia };
}
