import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';

import { themed } from '@/styles/usePalette';
import PressBox from '@/ui/PressBox';

const UNDO_MS = 5000;
const UNDO_FAIL_MS = 2000;

interface BookRemovalNotice { message: string; userId: string | undefined; undo: () => Promise<unknown> }

let bookRemovalNotice: BookRemovalNotice | null = null;

/** 노트 화면에서 지운 노트의 되돌리기를 홈으로 넘긴다. */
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
  message: string;
  /** 없으면 되돌리기 없이 안내만 한다. */
  run?: () => Promise<unknown>;
  fresh?: string;
  busy: boolean;
  failed: boolean;
}

/** 웹 useUndoNotice의 네이티브 짝. 화면 낭독기를 쓰는 동안에는 저절로 사라지지 않는다(WCAG 2.2.1). */
export default function useUndoNotice() {
  const styles = useStyles();
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [reader, setReader] = useState(false);
  const seq = useRef(0);
  const running = useRef(0);

  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setReader);
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setReader);
    return () => subscription.remove();
  }, []);

  const text = undo && (undo.failed ? '되살리지 못했어요' : undo.message);
  const key = undo?.key;
  useEffect(() => {
    // Android는 accessibilityLiveRegion이 읽어 준다.
    if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, [key, text]);

  const ticking = undo !== null && !undo.busy && (undo.failed || !reader);
  const delay = undo?.failed ? UNDO_FAIL_MS : UNDO_MS;
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = setTimeout(() => setUndo(null), delay);
    return () => clearTimeout(timer);
  }, [key, ticking, delay]);

  const offerUndo = useCallback((message: string, run?: UndoState['run'], fresh?: string) => {
    setUndo({ key: ++seq.current, message, run, fresh, busy: false, failed: false });
  }, []);

  async function runUndo(target: UndoState) {
    if (!target.run || running.current === target.key) return;
    running.current = target.key;
    setUndo({ ...target, busy: true });
    let failed = false;
    try { await target.run(); } catch { failed = true; }
    // 그 사이 새 저장이 이 안내를 대체했다면 건드리지 않는다.
    setUndo((current) => current?.key !== target.key ? current : failed ? { ...target, failed } : null);
  }

  const undoNotice = <View accessibilityLiveRegion="polite">
    {undo && <View style={styles.bar}>
      <Text maxFontSizeMultiplier={2} style={styles.text}>{text}</Text>
      {undo.run && !undo.failed && <PressBox testID="itemUndoAction" disabled={undo.busy}
        accessibilityState={{ busy: undo.busy }} style={[styles.action, undo.busy && styles.busy]}
        onPress={() => void runUndo(undo)}>
        <Text maxFontSizeMultiplier={2} style={styles.actionText}>되돌리기</Text>
      </PressBox>}
    </View>}
  </View>;

  return { offerUndo, undoNotice, fresh: undo?.fresh };
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: tokens.gutter, backgroundColor: tokens.cream,
  },
  text: { fontFamily: fonts ? 'Pretendard' : undefined, flex: 1, fontSize: 13, color: tokens.ink },
  action: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  busy: { opacity: 0.4 },
  actionText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '600', color: tokens.ink },
}));
