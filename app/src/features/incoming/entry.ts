import { useEffect, useRef } from 'react';

export const widgetUrl = 'dontcleanmydesk:///?compose=1';
export const shareUrl = 'dontcleanmydesk://expo-sharing';
type Request = 'share' | 'widget';
let inCapture = false;
type Guard = (kind: Request) => void;
let guard: Guard | undefined;
let pending: { kind: Request; resolve: (allow: boolean) => void } | undefined;

export function cancelWidget() {
  if (pending?.kind === 'widget') {
    pending.resolve(false);
    pending = undefined;
  }
}

// 편집기는 정상 종료(저장 포함)된 뒤 보류한 공유를 한 번만 전달한다.
export function useEntryGuard(prompt: Guard, capture = false) {
  const latest = useRef(prompt);
  useEffect(() => { latest.current = prompt; });
  useEffect(() => {
    const registered: Guard = kind => latest.current(kind);
    guard = registered;
    inCapture = capture;
    return () => {
      if (guard !== registered) return;
      guard = undefined;
      inCapture = false;
      pending?.resolve(true);
      pending = undefined;
    };
  }, [capture]);
}

export function permit(kind: Request) {
  if (inCapture && kind === 'share') { cancelWidget(); return false; }
  if (!guard) return true;
  if (pending?.kind === 'share' && kind === 'widget') return false;
  pending?.resolve(false);
  return new Promise<boolean>(resolve => {
    pending = { kind, resolve };
    guard?.(kind);
  });
}
