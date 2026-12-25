import { contents, issueNumbers } from '@/features/home/zine';
import { useOpenedBook } from '@/features/home/recent';
import { cancelWidget, useEntryGuard } from '@/features/incoming/entry';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type Attachment, type Book, type BookUndo, displayTitle, extractLinkCards, formatMemoDate, type Item, notes, useNotes } from '@/data/notes';
import { syncEngine, useSyncStatus } from '@/data/syncEngine';
import BookSheet from '@/features/books/BookSheet';
import TypingDock, { type TypingDockHandle } from '@/features/capture/TypingDock';
import NotebookSpread2D, { NoMatches, type NotebookSpreadHandle } from '@/features/collage/NotebookSpread2D';
import { EMPTY_NOTEBOOK } from '@/features/collage/useNotebookSpread';
import MemoEditor from '@/features/editor/MemoEditor';
import MemoFilterBar, { FilterToggle } from '@/features/filter/MemoFilterBar';
import { useMemoFilter } from '@/features/filter/useMemoFilter';
import { themed } from '@/styles/usePalette';
import BottomSheet from '@/ui/BottomSheet';
import IconButton from '@/ui/IconButton';
import MenuRow from '@/ui/MenuRow';
import PressBox from '@/ui/PressBox';
import useUndoNotice, { handoffBookRemoval } from '@/ui/useUndoNotice';

const MEDIA_LABELS = { image: '이미지', video: '동영상', music: '오디오' } as const;

function TextButton({ label, testID, bad, onPress }: { label: string; testID: string; bad?: boolean; onPress: () => void }) {
  const styles = useStyles();
  return <PressBox testID={testID} style={styles.textButton} onPress={onPress}>
    <Text style={[styles.textButtonText, bad && styles.bad]}>{label}</Text>
  </PressBox>;
}

function Compose({ bookId, name, onClose, onSaved }: { bookId: string; name: string; onClose: () => void; onSaved: (item: Item) => void }) {
  const styles = useStyles();
  const dock = useRef<TypingDockHandle>(null);
  const [confirm, setConfirm] = useState(false);

  useEntryGuard(attemptClose);

  function attemptClose() {
    const status = dock.current?.closeStatus();
    if (status === 'saving') return;
    if (status === 'dirty') setConfirm(true);
    else onClose();
  }

  return <BottomSheet title="빠른 작성" onClose={attemptClose}
    notice={confirm && <View accessibilityLiveRegion="assertive" style={styles.confirm}>
      <Text accessibilityRole="alert" style={styles.confirmText}>수정 중인 내용을 버릴까요?</Text>
      <TextButton testID="composeKeep" label="계속 작성" onPress={() => { cancelWidget(); setConfirm(false); }} />
      <TextButton testID="composeDiscard" label="버리기" bad onPress={() => {
        if (dock.current?.closeStatus() === 'saving') return;
        dock.current?.discard();
        onClose();
      }} />
    </View>}>
    <TypingDock ref={dock} selectedBookId={bookId} notebookName={name} onSaved={(item, remainingDraft) => {
      onSaved(item);
      if (remainingDraft) setConfirm(false);
      else onClose();
    }} />
  </BottomSheet>;
}

function MemoRow({ item, page, attachments, openedAt, onPress }: { item: Item; page: string; attachments: readonly Attachment[]; openedAt: number; onPress: () => void }) {
  const styles = useStyles();
  const label = displayTitle(item);
  const summary = item.content.split('\n').map((line) => line.trim())
    .filter((line) => line && !line.startsWith('![[') && line !== label).join(' ');
  const badges = new Set<string>(attachments.filter((row) => row.itemId === item.id).map((row) => MEDIA_LABELS[row.kind]));
  if (item.sourceUrl || extractLinkCards(item.content).length) badges.add('링크');
  return <PressBox testID="listRow" style={styles.row} onPress={onPress}>
    <View style={styles.rowContent}>
      <Text numberOfLines={1} style={styles.rowTitle}>{label}</Text>
      {!!summary && <Text numberOfLines={1} style={styles.rowSub}>{summary}</Text>}
      {!!item.tags.length && <Text numberOfLines={1} style={styles.rowSub}>{item.tags.map((tag) => `#${tag}`).join(' ')}</Text>}
    </View>
    <View style={styles.rowMeta}>
      {[...badges].map((badge) => <Text key={badge} style={styles.rowSub}>{badge}</Text>)}
      <Text style={styles.rowDate}>p.{page}</Text>
      <Text style={styles.rowDate}>{formatMemoDate(item.createdAt, openedAt)}</Text>
    </View>
  </PressBox>;
}

function OpenBook({ book, userId, onRemoving }: { book: Book; userId?: string; onRemoving: (removing: boolean) => void }) {
  const styles = useStyles();
  const router = useRouter();
  const navigation = useNavigation();
  const { books, items, attachments, collageStates, defaultBookId } = useNotes();
  const active = useMemo(() => items.filter((item) => item.bookId === book.id), [book.id, items]);
  const issue = useMemo(() => issueNumbers(books).get(book.id), [book.id, books]);
  const pages = useMemo(() => contents(active).pages, [active]);
  const stored = collageStates.find((state) => state.bookId === book.id) ?? null;
  const deskCount = items.filter((item) => item.bookId === defaultBookId).length;
  const memoFilter = useMemoFilter(active, attachments);
  const filter = memoFilter.count > 0 && active.length > 0 ? { key: memoFilter.key, ids: memoFilter.matchedIds } : null;
  const [filterOpen, setFilterOpen] = useState(false);
  const [list, setList] = useState(false);
  const [openedAt] = useState(Date.now);
  const [panel, setPanel] = useState<'menu' | 'sheet' | 'compose' | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const spread = useRef<NotebookSpreadHandle>(null);
  const { offerUndo, undoNotice } = useUndoNotice();
  const onCollageError = useCallback(() => setError('콜라주 변경을 저장하지 못했어요.'), []);
  const currentUser = () => syncEngine.getStatus().user?.id === userId;
  const name = book.isDefault ? '책상 위' : book.name;

  async function manage(action: 'pull' | 'delete') {
    if (busyRef.current || !currentUser()) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setPanel(null);
    try {
      if (action === 'pull') {
        const { movedItemIds, movedUpdatedAt } = await notes.pullDeskItemsToBook(book.id);
        if (movedItemIds.length && currentUser()) offerUndo(`${movedItemIds.length}개의 메모를 가져왔어요`, async () => {
          if (currentUser()) await notes.restoreItemsToDesk(movedItemIds, book.id, movedUpdatedAt);
        });
      } else {
        onRemoving(true);
        let undo: BookUndo | undefined;
        await notes.deleteBook(book.id, 'move', (run) => { undo = run; });
        // 지우는 동안 이미 화면을 떠났으면 홈으로 보내지 않는다.
        if (!undo || !currentUser() || !navigation.isFocused()) return;
        const run = undo;
        handoffBookRemoval({ message: `'${book.name}' 노트를 삭제했어요`, userId, undo: async () => { if (currentUser()) await run(); } });
        router.dismissTo('/');
      }
    } catch {
      onRemoving(false);
      if (currentUser()) setError(action === 'pull' ? '책상 위 메모를 가져오지 못했어요.' : '노트를 삭제하지 못했어요.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return <Frame title={issue ? `No.${issue}  ${name}` : name} actions={<>
    <FilterToggle open={filterOpen && active.length > 0} count={filter ? memoFilter.count : 0} disabled={!active.length}
      onPress={() => setFilterOpen(!filterOpen)} />
    <IconButton testID="bookMore" icon="more" label="더 보기" disabled={busy} onPress={() => setPanel('menu')} />
  </>}>
    {/* 콜라주에서는 조각 끌기가 iOS의 쓸어서 뒤로가기와 겹친다. */}
    <Stack.Screen options={{ gestureEnabled: list }} />
    <View style={styles.tools}>
      {[false, true].map(isList => <PressBox key={String(isList)} testID={list !== isList ? 'toggleView' : undefined}
        accessibilityState={{ selected: list === isList }} onPress={() => setList(isList)}
        style={[styles.tool, list === isList && styles.selected]}>
        <Text style={[styles.toolText, list === isList && styles.strong]}>{isList ? '목차' : '스프레드'}</Text>
      </PressBox>)}
      <PressBox testID="bookEdit" disabled={busy} style={[styles.tool, styles.edit]} onPress={() => setPanel('sheet')}>
        <Text style={styles.toolText}>편집</Text>
      </PressBox>
    </View>
    {filterOpen && active.length > 0 && <MemoFilterBar state={memoFilter} />}
    <View style={styles.stage}>
      <NotebookSpread2D ref={spread} issue={issue} pages={pages} bookId={book.id} themeId={book.themeId} items={active} stored={stored} hidden={list} userId={userId}
        filter={filter} onClearFilter={memoFilter.clear} onOpen={setEditing} onError={onCollageError} />
      {list && <View style={styles.list}>
        {!active.length ? <Text style={styles.empty}>{EMPTY_NOTEBOOK}</Text>
          : !memoFilter.matched.length ? <NoMatches onClear={memoFilter.clear} />
            : <FlatList testID="bookList" data={memoFilter.matched} keyExtractor={(item) => item.id} contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" renderItem={({ item }) =>
                <MemoRow item={item} page={pages.get(item.id)!} attachments={attachments} openedAt={openedAt} onPress={() => {
                  void notes.recordItemSeen([item.id], { touchBookId: book.id }).catch(onCollageError);
                  setEditing(item.id);
                }} />} />}
      </View>}
      <View style={styles.fab}><IconButton testID="bookAdd" icon="plus" label="이 노트에 메모 추가" onPress={() => setPanel('compose')} /></View>
    </View>
    {undoNotice}
    {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text>}
    {panel === 'menu' && <BottomSheet title={name} onClose={() => setPanel(null)}>
      <MenuRow testID="menuInfo" label="노트 정보·속지 변경" onPress={() => setPanel('sheet')} />
      {!book.isDefault && deskCount > 0 && <MenuRow testID="menuPull" label={`책상 위 메모 가져오기 (${deskCount})`} onPress={() => void manage('pull')} />}
      {!book.isDefault && <TextButton testID="menuDelete" label="노트 삭제" bad onPress={() => void manage('delete')} />}
    </BottomSheet>}
    {panel === 'sheet' && <BookSheet book={book} books={books} showDelete={false} onClose={() => setPanel(null)} />}
    {panel === 'compose' && <Compose bookId={book.id} name={name} onClose={() => setPanel(null)} onSaved={(item) => {
      spread.current?.place(item);
      memoFilter.clear();
      offerUndo('메모를 저장했어요', async () => { if (currentUser()) await notes.deleteItem(item.id); });
    }} />}
    {editing && <MemoEditor key={editing} itemId={editing} books={books} items={items} attachments={attachments}
      onSaved={() => offerUndo('메모를 저장했어요')}
      onDeleted={(id, revision) => offerUndo('메모를 삭제했어요', async () => { if (currentUser()) await notes.restoreItem(id, revision); })}
      onClose={() => setEditing(null)} />}
  </Frame>;
}

function Frame({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
    <View style={styles.header}>
      <IconButton testID="bookBack" icon="back" label="노트 목록으로" onPress={() => router.dismissTo('/')} />
      <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</Text>
      {actions}
    </View>
    {children}
  </View>;
}

export default function BookScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { status, books } = useNotes();
  const { user } = useSyncStatus();
  const router = useRouter();
  // 노트를 지우고 홈으로 넘어가는 동안 "찾을 수 없어요"가 비치지 않게 한다.
  const [removing, setRemoving] = useState(false);
  useEffect(() => { void notes.init().catch((error: unknown) => console.warn('Book storage unavailable', error)); }, []);
  const book = books.find((row) => row.id === id);
  useOpenedBook(status === 'ready' ? book : undefined, user?.id);
  if (status === 'ready' && book) return <OpenBook book={book} userId={user?.id} onRemoving={setRemoving} key={`${user?.id ?? ''}:${book.id}`} />;
  return <Frame title="">
    {!removing && <View style={styles.center}>
      {status === 'ready' || status === 'error' ? <>
        <Text accessibilityRole="alert" style={styles.empty}>{status === 'error' ? '노트를 불러오지 못했어요.' : '이 노트를 찾을 수 없어요.'}</Text>
        <TextButton testID="bookHome" label="홈으로 돌아가기" onPress={() => router.dismissTo('/')} />
      </> : <Text style={styles.empty}>노트를 펼치는 중…</Text>}
    </View>}
  </Frame>;
}

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });
const useStyles = themed((tokens, fonts) => StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.bg },
  header: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: tokens.line,
  },
  title: { flex: 1, fontFamily: mono, fontSize: 12, fontWeight: '700', letterSpacing: 0.96, color: tokens.ink },
  tools: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: tokens.line },
  tool: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, justifyContent: 'center' },
  toolText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, color: tokens.ink },
  strong: { fontWeight: '700' },
  selected: { backgroundColor: tokens.selectBg },
  edit: { marginLeft: 'auto' },
  stage: { flex: 1, paddingTop: 12, paddingHorizontal: 10, paddingBottom: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  empty: { fontFamily: fonts ? 'Pretendard' : undefined, padding: 16, fontSize: 14, lineHeight: 22, textAlign: 'center', color: tokens.muted },
  list: { flex: 1, backgroundColor: tokens.paper, borderWidth: 1, borderColor: tokens.seamHairline, borderRadius: tokens.radiusBlock, overflow: 'hidden' },
  // 마지막 행이 + 버튼에 가리지 않게 한다.
  listContent: { paddingHorizontal: 10, paddingBottom: 76 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, paddingVertical: 8, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: tokens.line },
  rowContent: { flex: 1, gap: 4 },
  rowTitle: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '700', color: tokens.ink },
  rowSub: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 12, color: tokens.muted },
  rowMeta: { maxWidth: 112, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', columnGap: 8, rowGap: 4 },
  rowDate: { fontFamily: mono, fontSize: 12, color: tokens.muted },
  fab: {
    position: 'absolute', right: 22, bottom: 24, width: 48, height: 48, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: tokens.seamHairline, borderRadius: tokens.radiusPill, backgroundColor: tokens.panelFrosted, boxShadow: tokens.shadowLift,
  },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: tokens.gutter, backgroundColor: tokens.cream },
  confirmText: { fontFamily: fonts ? 'Pretendard' : undefined, flex: 1, fontSize: 14, color: tokens.ink },
  textButton: { minHeight: 48, minWidth: 44, justifyContent: 'center' },
  textButtonText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '600', color: tokens.ink },
  bad: { color: tokens.bad },
  error: { fontFamily: fonts ? 'Pretendard' : undefined, paddingVertical: 8, paddingHorizontal: tokens.gutter, fontSize: 14, color: tokens.bad, backgroundColor: tokens.cream },
}));
