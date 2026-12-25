import { useRecent } from '@/features/home/recent';
import { edition, issueNumbers, contents } from '@/features/home/zine';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  type Book, type BookUndo, displayTitle, extractLinkCards, type Item, notes, NotesError, shelfBooks, useNotes,
} from '@/data/notes';
import { syncEngine } from '@/data/syncEngine';
import BookSheet from '@/features/books/BookSheet';
import CoverFace from '@/features/books/CoverFace';
import TypingDock from '@/features/capture/TypingDock';
import { saveMessage } from '@/features/capture/saveMessage';
import { useClipboardSuggest } from '@/features/capture/useClipboardSuggest';
import MemoEditor from '@/features/editor/MemoEditor';
import AllMemos from '@/features/home/AllMemos';
import { relative } from '@/features/home/relativeTime';
import { themed, usePalette, coverTint } from '@/styles/usePalette';
import BottomSheet from '@/ui/BottomSheet';
import IconButton from '@/ui/IconButton';
import MenuRow from '@/ui/MenuRow';
import PressBox from '@/ui/PressBox';
import useUndoNotice, { takeBookRemoval } from '@/ui/useUndoNotice';

const RECENT_LIMIT = 4;
const KIND_CODE = { image: 'IMG', video: 'VID', music: 'AUD' } as const;
// 정리는 앱 실행당 1회다.
let purgeStarted = false;

function initialize() {
  // 초기화 오류는 저장소 스냅샷으로 전달된다.
  void notes.init().catch(() => undefined);
}

export default function HomeScreen() {
  const styles = useStyles();
  const tokens = usePalette();
  const insets = useSafeAreaInsets();
  const recent = useRecent();
  const { width, fontScale } = useWindowDimensions();
  const available = width - insets.left - insets.right;
  const wide = available >= 1150;
  const columns = fontScale > 1.5 && available < 480 ? 1 : wide ? 4 : available >= 768 ? 3 : 2;
  const gap = wide ? 18 : 12;
  const gutter = columns > 2 ? 40 : 16;
  const contentWidth = Math.min(1160, available - gutter * 2);
  const cell = Math.floor((contentWidth - (wide ? 380 : 0) - gap * (columns - 1)) / columns);
  const router = useRouter();
  const { compose } = useLocalSearchParams<{ compose?: string }>();
  const consumeCompose = useCallback(() => router.setParams({ compose: undefined }), [router]);
  const { status, books, items, attachments, defaultBookId } = useNotes();
  const { offerUndo, undoNotice, fresh } = useUndoNotice();
  const [now, setNow] = useState(Date.now);
  const [sheet, setSheet] = useState<{ book: Book | null } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [menu, setMenu] = useState(false);
  const [dest, setDest] = useState('');
  const [clipError, setClipError] = useState('');
  const clip = useClipboardSuggest(status === 'ready');
  const shelf = useMemo(() => shelfBooks(books, items).filter((book) => !book.isDefault), [books, items]);
  const numbers = useMemo(() => issueNumbers(shelf), [shelf]);
  const { caption, pages } = useMemo(() => contents(items), [items]);
  // 고른 노트가 지워지면 책상 위로 돌아간다.
  const selected = shelf.some((book) => book.id === dest) ? dest : defaultBookId ?? '';
  // 위젯으로 들어오면 입력이 없는 창은 닫는다. 편집기와 노트 만들기는 사용자가 끝낼 때까지 기다린다.
  const composing = compose === '1' && !editing && !sheet;
  if (composing && (all || menu)) {
    setAll(false);
    setMenu(false);
  }
  const offsets = useRef({ columns: 0, recent: 0 });
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const bottomInset = Math.max(16, insets.bottom);

  useEffect(initialize, []);
  // 노트 화면에서 노트를 지우고 돌아오면 되돌리기를 여기서 잇는다.
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    const removal = takeBookRemoval(syncEngine.getStatus().user?.id);
    if (removal) offerUndo(removal.message, removal.undo);
  }, [offerUndo]));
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
    requestAnimationFrame(() => {
      const { columns, recent } = offsets.current;
      list.current?.scrollTo({ y: columns + recent, animated: false });
    });
    offerUndo('메모를 저장했어요', () => notes.deleteItem(item.id), item.id);
  }

  function closeSheet(undo?: BookUndo) {
    if (undo) offerUndo(`'${sheet?.book?.name}' 노트를 삭제했어요`, undo);
    setSheet(null);
  }

  async function saveSuggested() {
    setClipError('');
    try {
      const url = await clip.read();
      if (!url) setClipError('복사한 링크를 읽지 못했어요. 붙여넣기를 허용했는지 확인해 주세요.');
      else if (items.some((item) => item.sourceUrl === url)) setClipError('이미 저장한 링크예요.');
      else saved(await notes.addTextItem(url, selected));
    } catch (error) {
      setClipError(saveMessage(error));
    }
  }

  function codesOf(item: Item) {
    const codes = new Set<string>(attachments.filter((row) => row.itemId === item.id).map((row) => KIND_CODE[row.kind]));
    if (item.sourceUrl || extractLinkCards(item.content).length > 0) codes.add('LINK');
    return [...codes];
  }

  function renderRow(item: Item) {
    const meta = [styles.mono, fresh === item.id && styles.metaFresh];
    const book = shelf.find((row) => row.id === item.bookId);
    return <PressBox key={item.id} testID="recentRow" style={[styles.row, fresh === item.id && styles.rowFresh]}
      onPress={() => setEditing(item.id)}>
      <Text style={meta}>p.{pages.get(item.id)}</Text>
      <View style={[styles.dot, book && { borderWidth: 0, backgroundColor: coverTint(tokens, book.coverPreset) }]} />
      <Text numberOfLines={1} style={styles.rowTitle}>{displayTitle(item)}</Text>
      {codesOf(item).map((code) => <Text key={code} style={meta}>{code}</Text>)}
      <Text style={meta}>{relative(item.createdAt, now)}</Text>
    </PressBox>;
  }

  const editor = editing && <MemoEditor key={editing} itemId={editing} books={books} items={items} attachments={attachments}
    onSaved={() => offerUndo('메모를 저장했어요')}
    onDeleted={(id, revision) => offerUndo('메모를 삭제했어요', () => notes.restoreItem(id, revision))}
    onClose={() => { setEditing(null); setNow(Date.now()); }} />;

  return <KeyboardAvoidingView behavior="padding"
    style={[styles.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}
    // 키보드가 홈 표시줄을 덮는 만큼 아래 여백을 줄인다.
    keyboardVerticalOffset={8 - bottomInset}>
    {/* 큰 글자에서는 목록 자리가 없어 여기를 눌러야 키보드를 닫을 수 있다. */}
    <View style={styles.header} onStartShouldSetResponder={() => true} onResponderRelease={() => Keyboard.dismiss()}>
      <Text style={styles.title}>{edition(now)}</Text>
      <Text style={styles.mono}>{shelf.length}권 · {items.length}조각</Text>
      <IconButton testID="homeMore" icon="more" label="더 보기" onPress={() => setMenu(true)} />
    </View>
    <ScrollView ref={list} style={styles.scroll} contentContainerStyle={[styles.content, { width: contentWidth, alignSelf: 'center' }]}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {status === 'error' ? <View>
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.empty}>이 기기에 메모를 저장할 수 없어요.</Text>
        <PressBox testID="homeRetry" style={styles.retry} onPress={initialize}>
          <Text style={styles.retryText}>다시 시도</Text>
        </PressBox>
      </View> : status !== 'ready' ? <Text style={styles.empty}>불러오는 중…</Text> : <>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} adjustsFontSizeToFit numberOfLines={2} style={[styles.mast, wide && styles.mastWide]}>Don&apos;t clean{'\n'}my desk</Text>
        <View style={wide && styles.columns} onLayout={e => { offsets.current.columns = e.nativeEvent.layout.y; }}>
        <View style={wide && { flex: 1 }}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={[styles.mono, styles.headingText]}>NOTES</Text>
          <Text style={styles.mono}>{shelf.length}</Text>
        </View>
        <View style={[styles.grid, { gap }]}>
          {shelf.map(book => {
            const last = book.id === recent;
            const issue = numbers.get(book.id);
            return <View key={book.id} testID="bookCover" style={{ width: cell }}>
              <PressBox testID="openBook" accessibilityLabel={`${book.name}, No.${issue}, ${caption(book)}${last ? ', 최근에 열었음' : ''}`}
                onPress={() => router.navigate({ pathname: '/book/[id]', params: { id: book.id } })}>
                <CoverFace preset={book.coverPreset} uri={book.coverLocalUri} name={book.name}
                  issue={issue} caption={caption(book)} recent={last} wide={wide} />
              </PressBox>
              <View style={styles.coverMore}><IconButton icon="more" label={`${book.name} 편집`} onPress={() => setSheet({ book })} /></View>
            </View>;
          })}
          <PressBox testID="homeAddBook" accessibilityLabel="새 노트 만들기" style={[styles.newIssue,{ width: cell }]} onPress={() => setSheet({ book: null })}>
            <Text style={styles.newTitle}>+ 새 호</Text><Text style={styles.mono}>노트 만들기</Text>
          </PressBox>
        </View>
        </View>
        <View style={wide && { width: 340 }} onLayout={e => { offsets.current.recent = e.nativeEvent.layout.y; }}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={[styles.mono, styles.headingText]}>RECENT</Text>
          <Text style={styles.mono}>목차 </Text>
          {items.length > RECENT_LIMIT ? <PressBox testID="openAll" style={styles.openAll} onPress={() => setAll(true)}>
            <Text style={styles.mono}>{`전체 보기 (${items.length}) →`}</Text>
          </PressBox> : <Text style={styles.mono}>{items.length}</Text>}
        </View>
        {!items.length ? <Text style={styles.empty}>아직 쌓인 메모가 없어요. 아래 연습장에 바로 적어보세요.</Text>
          : items.slice(0, RECENT_LIMIT).map(renderRow)}
        </View>
        </View>
        {clip.offered && <View accessibilityLiveRegion="polite" style={styles.clip}>
          <Text style={styles.clipText}>복사한 링크를 저장할까요?</Text>
          <PressBox testID="clipSave" style={styles.clipSave} onPress={() => void saveSuggested()}><Text style={styles.retryText}>저장</Text></PressBox>
          <IconButton testID="clipDismiss" icon="close" label="제안 닫기" onPress={clip.dismiss} />
        </View>}
        {!!clipError && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.clipError}>{clipError}</Text>}
      </>}
    </ScrollView>
    {!all && undoNotice}
    <TypingDock composeRequest={composing && !menu && !all ? consumeCompose : undefined}
      disabled={status !== 'ready'} focusOnReady={status === 'ready' && items.length === 0}
      bottomInset={bottomInset} books={shelf} defaultBookId={defaultBookId ?? ''} selectedBookId={selected} onSelectBookId={setDest} onSaved={saved} />
    {menu && <BottomSheet title="더 보기" onClose={() => setMenu(false)}>
      <MenuRow testID="menuSettings" label="설정" onPress={() => { setMenu(false); router.navigate('/settings'); }} />
    </BottomSheet>}
    {sheet && <BookSheet book={sheet.book} books={books} onClose={closeSheet} />}
    {all ? <AllMemos items={items} attachments={attachments} renderRow={renderRow} footer={undoNotice} onClose={() => setAll(false)}>{editor}</AllMemos>
      : editor}
  </KeyboardAvoidingView>;
}

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });
const useStyles = themed((tokens, fonts) => StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.bg },
  header: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingLeft: tokens.gutter, paddingRight: 8,
    borderBottomWidth: 1, borderBottomColor: tokens.line,
  },
  title: { flex: 1, fontFamily: mono, fontSize: 12, fontWeight: '700', letterSpacing: 0.96, color: tokens.ink },
  mono: { fontFamily: mono, fontSize: 12, fontWeight: '500', letterSpacing: 0.96, color: tokens.muted },
  scroll: { flex: 1 },
  content: { paddingTop: 8, paddingBottom: 20 },
  heading: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  headingText: { flex: 1 },
  columns: { flexDirection: 'row', gap: 40 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  newIssue: { aspectRatio: 3/4, borderStyle: 'dashed', borderWidth: 1, borderColor: tokens.ink, alignItems: 'center', justifyContent: 'center' },
  newTitle: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 18, color: tokens.ink },
  mast: { fontFamily: fonts ? 'InstrumentSerif' : undefined, fontSize: 60, lineHeight: 64, color: tokens.ink, marginBottom: 20 },
  mastWide: { fontSize: 118, lineHeight: 124 },
  coverMore: { alignSelf: 'flex-end' },
  openAll: { minHeight: 44, justifyContent: 'center' },
  clip: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8, backgroundColor: tokens.surface },
  clipText: { fontFamily: fonts ? 'Pretendard' : undefined, flex: 1, fontSize: 14, color: tokens.ink },
  clipSave: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  clipError: { fontFamily: fonts ? 'Pretendard' : undefined, paddingVertical: 8, fontSize: 14, color: tokens.bad },
  empty: { fontFamily: fonts ? 'Pretendard' : undefined, paddingTop: 18, paddingBottom: 26, fontSize: 14, lineHeight: 22, color: tokens.muted },
  retry: { minHeight: 44, minWidth: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  retryText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '600', color: tokens.ink },
  row: {
    minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: 5,
    borderTopWidth: 1, borderTopColor: tokens.line,
  },
  rowFresh: { backgroundColor: tokens.selectBg },
  // 선택 면 위의 글자는 대비를 위해 먹색으로 쓴다.
  metaFresh: { color: tokens.ink },
  dot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1, borderColor: tokens.muted },
  rowTitle: { fontFamily: fonts ? 'Pretendard' : undefined, flex: 1, fontSize: 13, color: tokens.ink },
}));
