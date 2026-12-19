import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { displayTitle, extractLinkCards, type Item, notes, NotesError, useNotes } from '@/data/notes';
import TypingDock from '@/features/capture/TypingDock';
import { relative } from '@/features/home/relativeTime';
import { tokens } from '@/styles/tokens';
import PressBox from '@/ui/PressBox';
import useUndoNotice from '@/ui/useUndoNotice';

const RECENT_LIMIT = 4;
// 정리는 앱 실행당 1회다.
let purgeStarted = false;

function initialize() {
  // 초기화 오류는 저장소 스냅샷으로 전달된다.
  void notes.init().catch(() => undefined);
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { status, items } = useNotes();
  const { offerUndo, undoNotice, fresh } = useUndoNotice();
  const [now, setNow] = useState(Date.now);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const bottomInset = Math.max(16, insets.bottom);

  useEffect(initialize, []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  // 30일 지난 삭제분과 주인 없는 파일을 치운다. 실패하면 다음 실행에서 다시 시도한다.
  useEffect(() => {
    if (status !== 'ready' || purgeStarted) return;
    purgeStarted = true;
    setTimeout(() => {
      notes.purgeExpired().catch((error: unknown) => {
        console.warn('purge_failed', error instanceof NotesError ? error.code : 'unknown');
      });
    }, 0);
  }, [status]);

  function saved(item: Item) {
    setNow(Date.now());
    list.current?.scrollTo({ y: 0, animated: false });
    offerUndo('메모를 저장했어요', () => notes.deleteItem(item.id), item.id);
  }

  return <KeyboardAvoidingView behavior="padding"
    style={[styles.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}
    // 키보드가 홈 표시줄을 덮는 만큼 아래 여백을 줄인다.
    keyboardVerticalOffset={8 - bottomInset}>
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.title}>DON&apos;T CLEAN MY DESK</Text>
    </View>
    <ScrollView ref={list} style={styles.scroll} contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {status === 'error' ? <View>
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.empty}>이 기기에 메모를 저장할 수 없어요.</Text>
        <PressBox testID="homeRetry" style={styles.retry} onPress={initialize}>
          <Text style={styles.retryText}>다시 시도</Text>
        </PressBox>
      </View> : status !== 'ready' ? <Text style={styles.empty}>불러오는 중…</Text> : <>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={[styles.mono, styles.headingText]}>RECENT</Text>
          <Text style={styles.mono}>{items.length}</Text>
        </View>
        {!items.length ? <Text style={styles.empty}>아직 쌓인 메모가 없어요. 아래 연습장에 바로 적어보세요.</Text>
          : items.slice(0, RECENT_LIMIT).map((item) => {
            const meta = [styles.mono, fresh === item.id && styles.metaFresh];
            return <View key={item.id} testID="recentRow" accessible
              style={[styles.row, fresh === item.id && styles.rowFresh]}>
              <View style={styles.dot} />
              <Text numberOfLines={1} style={styles.rowTitle}>{displayTitle(item)}</Text>
              {(item.sourceUrl || extractLinkCards(item.content).length > 0) && <Text style={meta}>LINK</Text>}
              <Text style={meta}>{relative(item.createdAt, now)}</Text>
            </View>;
          })}
      </>}
    </ScrollView>
    {undoNotice}
    <TypingDock disabled={status !== 'ready'} focusOnReady={status === 'ready' && items.length === 0}
      bottomInset={bottomInset} onSaved={saved} />
  </KeyboardAvoidingView>;
}

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.bg },
  header: {
    minHeight: 52, justifyContent: 'center', paddingHorizontal: tokens.gutter,
    borderBottomWidth: 1, borderBottomColor: tokens.line,
  },
  title: { fontFamily: mono, fontSize: 12, fontWeight: '700', letterSpacing: 0.96, color: tokens.ink },
  mono: { fontFamily: mono, fontSize: 12, fontWeight: '500', letterSpacing: 0.96, color: tokens.muted },
  scroll: { flex: 1 },
  content: { paddingTop: 8, paddingHorizontal: tokens.gutter, paddingBottom: 20 },
  heading: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  headingText: { flex: 1 },
  empty: { paddingTop: 18, paddingBottom: 26, fontSize: 14, lineHeight: 22, color: tokens.muted },
  retry: { minHeight: 44, minWidth: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  retryText: { fontSize: 14, fontWeight: '600', color: tokens.ink },
  row: {
    minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: 10,
    borderTopWidth: 1, borderTopColor: tokens.line,
  },
  rowFresh: { backgroundColor: tokens.selectBg },
  // 선택 면 위의 글자는 대비를 위해 먹색으로 쓴다.
  metaFresh: { color: tokens.ink },
  dot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1, borderColor: tokens.muted },
  rowTitle: { flex: 1, fontSize: 13, color: tokens.ink },
});
