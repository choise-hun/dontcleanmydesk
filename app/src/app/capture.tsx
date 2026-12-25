import { Stack, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { notes, NotesError, useNotes } from '@/data/notes';
import { saveMessage } from '@/features/capture/saveMessage';
import { cancelWidget, useEntryGuard } from '@/features/incoming/entry';
import { incoming } from '@/features/incoming/native';
import { reasons } from '@/features/incoming/session';
import { themed } from '@/styles/usePalette';
import PressBox from '@/ui/PressBox';

export default function Capture() {
  const styles = useStyles();
  const router = useRouter();
  const inset = useSafeAreaInsets();
  const { status, books, defaultBookId } = useNotes();
  const { id, phase, draft, error, clearFailed } = useSyncExternalStore(incoming.subscribe, incoming.snapshot);
  const [choice, choose] = useState<{ id: number; book: string }>();
  const [panel, show] = useState<{ id: number; kind: 'books' | 'discard' }>();
  const active = panel?.id === id ? panel.kind : undefined;
  const selected = choice?.id === id ? choice.book : defaultBookId;
  const available = books.filter(b => b.deletedAt == null).map(b => b.isDefault ? { ...b, name: '책상 위' } : b);
  const book = available.find(b => b.id === selected);
  const saving = phase === 'saving';
  const done = phase === 'saved' || phase === 'discarded' || phase === 'idle';
  const count = draft?.display.length ?? 0;
  const missing = error instanceof NotesError && error.code === 'book_unavailable' && choice?.id !== id;
  const canSave = (phase === 'ready' || phase === 'failed') && !missing && !!book && !!count && status === 'ready';
  const retry = phase === 'copyError' || status === 'error';
  const title = book?.name ?? '노트를 선택해 주세요';
  const [completed, setCompleted] = useState('');

  function init() {
    void notes.init().catch(() => { /* useNotes의 error 상태에서 다시 시도한다. */ });
  }
  useEffect(init, []);
  useEffect(() => {
    if (phase === 'saved') AccessibilityInfo.announceForAccessibility(completed);
    if (!done || clearFailed) return;
    const timer = setTimeout(() => {
      if (incoming.snapshot().id !== id) return;
      if (router.canGoBack()) router.back();
      else router.replace('/');
    }, phase === 'saved' ? 950 : 0);
    return () => clearTimeout(timer);
  }, [phase, clearFailed, completed, done, id, router]);

  function close() {
    if (saving) return;
    if (active === 'books') { show(undefined); return; }
    if (active === 'discard') { cancelWidget(); show(undefined); return; }
    if (count || phase === 'copyError' || phase === 'loading') show({ id, kind: 'discard' });
    else incoming.discard(id);
  }
  usePreventRemove(!done, close);
  // 공유로 앱이 켜지면 이 화면이 첫 화면이라 Android 뒤로가기가 위 확인을 거치지 않고 앱을 닫는다.
  const back = useEffectEvent(() => {
    if (done) return false;
    close();
    return true;
  });
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => back());
    return () => subscription.remove();
  }, []);
  useEntryGuard(() => {
    if (saving) cancelWidget();
    else if (!done) show({ id, kind: 'discard' });
  }, true);

  function save() {
    if (status === 'error') { init(); return; }
    if (phase === 'copyError') { incoming.retry(); return; }
    if (!canSave || !book) return;
    setCompleted(`${book.name}에 저장했어요.`);
    void incoming.save(id, book.id);
  }

  const label = saving ? '저장 중' : retry || phase === 'failed' ? '다시 시도'
    : count && draft?.reasons.length ? `${count}개만 저장` : '저장';
  const disabled = saving || (!retry && !canSave);
  return <View style={[styles.root, { paddingTop: inset.top }]}>
    <Stack.Screen options={{ gestureEnabled: false }} />
    <View style={[styles.sheet, { paddingBottom: Math.max(16, inset.bottom) }]}>
      <Text accessibilityRole="header" style={styles.title}>공유로 담기</Text>
      {done ? <>
        <Text accessibilityLiveRegion="polite" style={styles.text}>{phase === 'saved' ? completed : '닫는 중'}</Text>
        {clearFailed && <>
          <Text style={styles.error}>공유 목록을 비우지 못했어요.</Text>
          <PressBox style={styles.button} onPress={() => router.canGoBack() ? router.back() : router.replace('/')}>
            <Text style={styles.text}>닫기</Text>
          </PressBox>
        </>}
      </> : active === 'discard' ? <>
        <Text accessibilityRole="alert" style={styles.text}>받은 내용을 버릴까요?</Text>
        <View style={styles.row}>
          <PressBox style={styles.button} onPress={close}><Text style={styles.text}>계속 담기</Text></PressBox>
          <PressBox style={styles.button} onPress={() => incoming.discard(id)}><Text style={styles.error}>버리기</Text></PressBox>
        </View>
      </> : active === 'books' ? <>
        <ScrollView>
          {available.map(b => <PressBox key={b.id} accessibilityRole="radio" accessibilityState={{ checked: selected === b.id }}
            accessibilityLabel={b.name} style={styles.button} onPress={() => { choose({ id, book: b.id }); show(undefined); }}>
            <Text style={styles.text} numberOfLines={1}>{selected === b.id ? '✓ ' : ''}{b.name}</Text>
          </PressBox>)}
        </ScrollView>
        <PressBox style={styles.button} onPress={close}><Text style={styles.text}>닫기</Text></PressBox>
      </> : <>
        <PressBox testID="shareBook" style={styles.row} accessibilityLabel={`저장할 노트, ${title}`}
          disabled={saving || status !== 'ready'} onPress={() => show({ id, kind: 'books' })}>
          <Text style={styles.text}>저장할 노트</Text>
          <Text style={[styles.text, styles.name]} numberOfLines={1}>{title} ▾</Text>
        </PressBox>
        <ScrollView key={id} testID="shareContents" contentContainerStyle={styles.contents}>
          <Text style={styles.text}>받은 내용 · {count}개 (파일 {draft?.files.length ?? 0}개)</Text>
          {draft?.display.map((value, i) => <Text key={i} style={styles.text}>{value}</Text>)}
          {!!draft?.reasons.length && <Text style={styles.error} accessibilityLiveRegion="polite">
            {draft.reasons[0].startsWith('too_many') ? '' : `${draft.reasons.length}개 제외\n`}
            {draft.reasons.map(r => reasons[r]).join('\n')}
          </Text>}
          {(phase === 'loading' || status === 'loading') && <Text style={styles.text}>준비 중</Text>}
          {(retry || error != null || (status === 'ready' && !book)) && <Text accessibilityRole="alert"
            accessibilityLiveRegion="assertive" style={styles.error}>
            {phase === 'copyError' ? '파일을 읽지 못했어요. 접근 권한을 확인해 주세요.'
              : missing || (!book && status === 'ready') ? '저장할 노트를 다시 선택해 주세요.' : saveMessage(error)}
          </Text>}
        </ScrollView>
        <View style={styles.row}>
          <PressBox testID="shareCancel" style={styles.button} disabled={saving} onPress={close}><Text style={styles.text}>취소</Text></PressBox>
          <PressBox testID="shareSave" disabled={disabled} accessibilityState={{ disabled, busy: saving }}
            style={[styles.button, styles.primary, disabled && styles.disabled]} onPress={save}>
            <Text style={styles.primaryText}>{label}</Text>
          </PressBox>
        </View>
      </>}
    </View>
  </View>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: tokens.bg },
  sheet: { maxHeight: '100%', padding: 16, gap: 10, backgroundColor: tokens.paper, borderRadius: tokens.radiusBlock },
  title: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 16, fontWeight: '700', color: tokens.ink },
  text: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 15, color: tokens.ink },
  name: { flexShrink: 1 },
  contents: { gap: 10, paddingVertical: 12 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  button: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, justifyContent: 'center', flexShrink: 1 },
  primary: { backgroundColor: tokens.fill1Solid, borderRadius: tokens.radiusBlock },
  primaryText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, color: tokens.fill1Ink, fontWeight: '700' },
  disabled: { backgroundColor: tokens.muted },
  error: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 15, color: tokens.bad },
}));
