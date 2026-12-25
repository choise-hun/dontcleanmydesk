import { cancelWidget, useEntryGuard } from '@/features/incoming/entry';
import { type ComponentRef, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo, AppState, KeyboardAvoidingView, Linking, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  type Attachment, type Book, isValidLinkUrl, type Item, LIMITS, notes, normalizeTag, normalizeTags, QUICK_FILE_LIMIT, suggestTags, uuidv7,
} from '@/data/notes';
import { acceptFiles } from '@/features/capture/saveMessage';
import { useReduceMotion } from '@/features/settings/reduceMotion';
import { encodeUserThumbnail } from '@/platform/media';
import { discardTemp, pickAudio, pickMedia } from '@/platform/pickFiles';
import { fillRandom } from '@/platform/random';
import { inputInk, themed, usePalette } from '@/styles/usePalette';
import BottomSheet from '@/ui/BottomSheet';
import IconButton from '@/ui/IconButton';
import MenuRow from '@/ui/MenuRow';
import PressBox from '@/ui/PressBox';
import { useLateFocus } from '@/ui/useLateFocus';

import { FileBlock, ImageViewer, LinkBlock, MarkdownPreview, type StagedFile } from './EditorBlocks';
import {
  applyMarkdown, buildUpdate, contentOffset, type EditorBase, type EditorDraft, errorMessage, type FormatKind, formatFullDate,
  insertTokens, isExplicitDraftDirty, isSafeHttpUrl, joinContentTokens, LIMIT_NOTICE, LINK_HINT, LINK_PREFIX, moveToken,
  type RemovedBlock, removeToken, RESTORE_LIMIT_NOTICE, restoreToken, splitContentTokens, toLinkHref,
} from './editorText';
import { queueThumbnails } from './queueThumbnails';

type Busy = 'save' | 'delete' | 'attach' | 'thumbnail';
type Sheet = 'more' | 'attach' | 'book' | { block: number };
interface Failure { message: string; conflict?: boolean; retry: 'save' | 'delete' }

const bookLabel = (book: Book | undefined) => !book ? '' : book.isDefault ? '책상 위 (미분류)' : book.name;
const baseOf = (item: Item | null): EditorBase =>
  ({ title: item?.title ?? null, content: item?.content ?? '', tags: item?.tags ?? [], bookId: item?.bookId ?? '' });
const draftOf = (base: EditorBase): EditorDraft => ({ ...base, title: base.title ?? '' });

function TextButton({ label, testID, bad, disabled, onPress }: {
  label: string; testID?: string; bad?: boolean; disabled?: boolean; onPress: () => void;
}) {
  const styles = useStyles();
  return <PressBox testID={testID} disabled={disabled} accessibilityState={{ disabled }} style={[styles.textButton, disabled && styles.off]} onPress={onPress}>
    <Text style={[styles.textButtonText, bad && styles.bad]}>{label}</Text>
  </PressBox>;
}

/** 웹 MemoEditor의 네이티브 짝. 저장된 메모만 고치며, 저장을 눌러야 쓴다. */
export default function MemoEditor({ itemId, books, items, attachments, onSaved, onDeleted, onClose }: {
  itemId: string;
  books: readonly Book[];
  items: readonly Item[];
  attachments: readonly Attachment[];
  onSaved: () => void;
  /** revision으로 되살린다(restoreItem). */
  onDeleted: (itemId: string, revision: number) => void;
  onClose: () => void;
}) {
  const styles = useStyles();
  const theme = usePalette();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [item, setItem] = useState(() => items.find((row) => row.id === itemId) ?? null);
  const [base, setBase] = useState(() => baseOf(item));
  const [draft, setDraft] = useState(() => draftOf(base));
  const [staged, setStaged] = useState<ReadonlyMap<string, StagedFile>>(new Map());
  const [removed, setRemoved] = useState<readonly RemovedBlock[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [tagError, setTagError] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState<Failure | null>(null);
  const [status, setStatus] = useState('');
  const [discard, setDiscard] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  // 이벤트가 겹쳐도 마지막 값을 읽도록 초안과 잠금은 ref로도 둔다.
  const draftRef = useRef(draft);
  const busyRef = useRef<Busy | null>(null);
  const tempFiles = useRef(new Set<Blob>());
  const inputs = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);
  const selections = useRef<({ start: number; end: number } | undefined)[]>([]);
  const activeSegment = useRef<number | null>(null);
  const pendingSelection = useRef<{ index: number; start: number; end: number } | null>(null);
  const linkInput = useLateFocus(link !== null);

  const { texts, tokens } = useMemo(() => splitContentTokens(draft.content), [draft.content]);
  const owned = useMemo(() => new Map(attachments.filter((row) => row.itemId === itemId && row.deletedAt == null)
    .map((row) => [row.id, row])), [attachments, itemId]);
  const suggestions = useMemo(() => suggestTags(items, tagInput, draft.tags), [items, tagInput, draft.tags]);
  const dirty = isExplicitDraftDirty(draft, base, tagInput.trim() || link?.trim() || '');
  const locked = busy !== null;
  const spoken = discard ? '수정 중인 내용을 버릴까요?' : failure?.message || notice || status;

  useEffect(() => {
    // Android는 accessibilityLiveRegion이 읽어 준다.
    if (spoken && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);
  // 앱이 뒤로 가면 재생을 멈추고 플레이어를 놓는다. 화면을 닫을 때는 블록이 사라지며 놓는다.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'background') setPlaying(null); });
    return () => subscription.remove();
  }, []);
  // 저장하지 않은 선택기 임시 파일을 치운다.
  useEffect(() => {
    const files = tempFiles.current;
    return () => files.forEach(discardTemp);
  }, []);
  // 서식을 넣은 글이 화면에 반영된 뒤에 선택 범위를 옮긴다.
  useEffect(() => {
    const target = pendingSelection.current;
    if (!target) return;
    pendingSelection.current = null;
    inputs.current[target.index]?.focus();
    inputs.current[target.index]?.setSelection(target.start, target.end);
  }, [draft.content]);

  function update(change: Partial<EditorDraft>) {
    if (busyRef.current === 'save' || busyRef.current === 'delete') return;
    draftRef.current = { ...draftRef.current, ...change };
    setDraft(draftRef.current);
    setDiscard(false);
    setFailure(null);
  }

  /** 블록을 넣고 빼고 옮긴다. 자리가 바뀐 블록은 새로 그려져 처음부터 재생되므로 먼저 멈춘다. */
  function restructure(content: string) {
    setPlaying(null);
    update({ content });
  }

  /** 한 번에 하나만 돈다. 끝날 때까지 닫기·저장·삭제가 막힌다. */
  async function run(kind: Busy, task: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = kind;
    setBusy(kind);
    setFailure(null);
    setStatus(kind === 'save' ? '저장 중…' : '');
    try {
      await task();
    } finally {
      busyRef.current = null;
      setBusy(null);
      setStatus((current) => current === '저장 중…' ? '' : current);
    }
  }

  function requestClose() {
    if (busyRef.current) return;
    if (item && dirty) setDiscard(true);
    else onClose();
  }

  useEntryGuard(() => {
    setSheet(null);
    setViewer(null);
    requestClose();
  });

  function save() {
    if (busyRef.current) return;
    // 확정하지 않은 태그와 링크도 함께 저장한다. 잘못된 값이면 안내하고 닫지 않는다.
    if (tagInput.trim() && !addTag(tagInput)) return;
    if (link?.trim() && !submitLink()) return;
    const current = draftRef.current;
    const change = buildUpdate(current, base);
    if (!change) { onClose(); return; }
    void run('save', async () => {
      try {
        const saved = await notes.updateEditorItem(itemId, { ...change, draftFiles: staged });
        // 후처리가 끝나면 큐가 임시 파일을 지운다.
        for (const token of splitContentTokens(current.content).tokens) tempFiles.current.delete(staged.get(token) as Blob);
        void queueThumbnails(saved, current.content, staged);
        onSaved();
        onClose();
      } catch (cause) {
        const { message, conflict, missing } = errorMessage(cause);
        if (missing) setItem(null);
        else setFailure({ message, conflict, retry: 'save' });
      }
    });
  }

  function remove() {
    void run('delete', async () => {
      try {
        const { revision } = await notes.deleteItem(itemId);
        onDeleted(itemId, revision);
        onClose();
      } catch (cause) {
        if (errorMessage(cause).missing) setItem(null);
        else setFailure({ message: '삭제하지 못했어요. 다시 시도해 주세요.', retry: 'delete' });
      }
    });
  }

  function reloadLatest() {
    void run('attach', async () => {
      try {
        const latest = await notes.refreshEditorItem(itemId);
        setItem(latest);
        if (!latest) return;
        const next = baseOf(latest);
        setBase(next);
        draftRef.current = draftOf(next);
        setDraft(draftRef.current);
        setRemoved([]);
        setStatus('최신 내용을 불러왔어요');
      } catch {
        setFailure({ message: '최신 내용을 불러오지 못했어요. 다시 열어 주세요.', conflict: true, retry: 'save' });
      }
    });
  }

  /** 마지막으로 쓰던 글 조각의 커서 자리. 아직 쓰지 않았으면 본문 끝이다. */
  function insertAtCursor(added: readonly string[]) {
    const { content } = draftRef.current;
    const index = activeSegment.current;
    const at = index === null ? content.length
      : contentOffset(splitContentTokens(content), index, selections.current[index]?.start ?? Infinity);
    restructure(insertTokens(content, at, added));
  }

  async function attach(pick: (room: number) => Promise<StagedFile[]>) {
    const room = QUICK_FILE_LIMIT - tokens.length;
    if (room <= 0) { setSheet(null); setNotice(LIMIT_NOTICE); return; }
    await run('attach', async () => {
      try {
        const picked = await pick(room);
        const { accepted, rejected } = acceptFiles(picked, room);
        picked.filter((file) => !accepted.includes(file)).forEach(discardTemp);
        if (picked.length) setNotice(rejected);
        if (!accepted.length) return;
        const added = accepted.map((file) => [`draft-${uuidv7(Date.now(), fillRandom)}`, file] as const);
        accepted.forEach((file) => tempFiles.current.add(file));
        setStaged((current) => new Map([...current, ...added]));
        insertAtCursor(added.map(([token]) => token));
      } catch (cause) {
        console.warn('[pick]', cause);
        setNotice('파일을 불러오지 못했어요. 다시 골라 주세요.');
      } finally {
        setSheet(null);
      }
    });
  }

  function changeThumbnail() {
    void run('thumbnail', async () => {
      const temps: Blob[] = [];
      try {
        const [file] = await pickMedia(1, ['images']);
        if (!file) return;
        temps.push(file);
        const image = await encodeUserThumbnail(file);
        temps.push(image);
        await notes.setUserThumbnail(itemId, image);
        setNotice('');
        setStatus('썸네일을 바꿨어요');
      } catch (cause) {
        console.warn('[thumb]', cause);
        setNotice('썸네일을 바꾸지 못했어요. 20MB 이하의 이미지 파일을 선택해 주세요.');
      } finally {
        temps.forEach(discardTemp);
        setSheet(null);
      }
    });
  }

  function submitLink(): boolean {
    const href = toLinkHref(link ?? '');
    const message = !href ? LINK_HINT : tokens.length >= QUICK_FILE_LIMIT ? LIMIT_NOTICE : '';
    setNotice(message);
    if (!href || message) return false;
    insertAtCursor([LINK_PREFIX + href]);
    setLink(null);
    return true;
  }

  function closeLink() {
    setLink(null);
    setNotice('');
  }

  function openLink(url: string) {
    if (!isValidLinkUrl(url)) return;
    Linking.openURL(url).catch(() => setNotice('링크를 열지 못했어요.'));
  }

  function addTag(raw: string): boolean {
    if (!normalizeTag(raw)) return true;
    try {
      update({ tags: normalizeTags([...draftRef.current.tags, raw]) });
      setTagInput('');
      setTagError('');
      return true;
    } catch (cause) {
      setTagError(errorMessage(cause).message);
      return false;
    }
  }

  function removeBlock(index: number) {
    const { content, removed: row } = removeToken({ texts, tokens }, index);
    setNotice('');
    setRemoved((rows) => [...rows, row]);
    restructure(content);
  }

  function restoreBlock(row: RemovedBlock) {
    if (tokens.length >= QUICK_FILE_LIMIT) { setNotice(RESTORE_LIMIT_NOTICE); return; }
    setNotice('');
    setRemoved((rows) => rows.filter((other) => other !== row));
    restructure(restoreToken({ texts, tokens }, row));
  }

  function format(kind: FormatKind) {
    const index = Math.min(activeSegment.current ?? 0, texts.length - 1);
    const { start, end } = selections.current[index] ?? { start: Infinity, end: Infinity };
    const size = texts[index].length;
    const { next, selStart, selEnd } = applyMarkdown(texts[index], Math.min(start, size), Math.min(end, size), kind);
    // 목록은 커서를 줄 끝에 둔다. 줄 전체를 고른 채로 두면 이어서 친 글자가 본문을 지운다.
    const selection = { start: kind === 'ul' || kind === 'ol' ? selEnd : selStart, end: selEnd };
    selections.current[index] = selection;
    pendingSelection.current = { index, ...selection };
    update({ content: joinContentTokens(texts.map((text, at) => at === index ? next : text), tokens) });
  }

  function renderBlock(index: number, actions: ReactNode) {
    const token = tokens[index];
    if (token.startsWith(LINK_PREFIX)) {
      const url = token.slice(LINK_PREFIX.length);
      return <LinkBlock url={url} title={url === item?.sourceUrl ? item.linkMeta?.title ?? null : null} actions={actions} onOpen={openLink} />;
    }
    return <FileBlock key={token} attachment={owned.get(token) ?? null} staged={staged.get(token)} title={draft.title} actions={actions}
      playing={playing === token} onPlay={() => setPlaying(token)} onStop={() => setPlaying(null)} onZoom={setViewer} />;
  }

  const side = { paddingLeft: insets.left + theme.gutter, paddingRight: insets.right + theme.gutter };
  const sourceUrl = item?.sourceUrl ?? null;
  return <Modal presentationStyle="overFullScreen" statusBarTranslucent navigationBarTranslucent animationType={reduceMotion ? 'none' : 'fade'}
    // Android 뒤로가기. 링크 입력 줄이 열려 있으면 그것부터 닫는다.
    onRequestClose={() => { if (link !== null && !busyRef.current) closeLink(); else requestClose(); }}>
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={-insets.bottom} accessibilityViewIsModal
      style={[styles.root, { paddingTop: insets.top }]}>
      <View style={[styles.head, { paddingLeft: insets.left + theme.gutter, paddingRight: insets.right + 8 }]}>
        <Text accessibilityRole="header" style={styles.heading}>메모 편집</Text>
        {item && <IconButton testID="editorMore" icon="more" label="더 보기" disabled={locked} onPress={() => setSheet('more')} />}
        <IconButton testID="editorClose" icon="close" label="닫기" disabled={locked} onPress={requestClose} />
      </View>
      {!item ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[styles.unavailable, side]}>
        이 메모를 찾을 수 없어요. 삭제되었거나 사용할 수 없는 메모입니다.
      </Text> : <>
        {discard && <View accessibilityLiveRegion="assertive" style={[styles.bar, side]}>
          <Text style={styles.barText}>수정 중인 내용을 버릴까요?</Text>
          <TextButton testID="discardKeep" label="계속 편집" onPress={() => { cancelWidget(); setDiscard(false); }} />
          <TextButton testID="discardConfirm" label="버리기" bad onPress={onClose} />
        </View>}
        <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, side]} keyboardShouldPersistTaps="handled">
          <Text style={styles.date}>{formatFullDate(item.createdAt)}</Text>
          <TextInput testID="editorTitle" accessibilityLabel="메모 제목" placeholder="제목" placeholderTextColor={theme.muted}
            selectionColor={theme.ink} maxLength={LIMITS.itemTitle} editable={!locked} style={styles.title} value={draft.title}
            onChangeText={(title) => update({ title })} />
          {isSafeHttpUrl(sourceUrl) && !tokens.includes(LINK_PREFIX + sourceUrl) && <PressBox testID="sourceLink" accessibilityRole="link"
            style={styles.source} onPress={() => openLink(sourceUrl)}><Text style={styles.sourceText}>{sourceUrl}</Text></PressBox>}
          {preview ? <MarkdownPreview texts={texts} renderBlock={(index) => renderBlock(index, null)} /> : texts.map((text, index) => {
            const blockActions = <View style={styles.blockTools}>
              {tokens.length > 1 && <IconButton icon="more" label="첨부 더 보기" disabled={locked} onPress={() => setSheet({ block: index })} />}
              <IconButton testID="blockRemove" icon="close" label="첨부 제거" disabled={locked} onPress={() => removeBlock(index)} />
            </View>;
            return <View key={index} style={styles.segment}>
              {index === 0 && <Text style={styles.label}>내용</Text>}
              <TextInput ref={(node) => { inputs.current[index] = node; }} testID={`editorBody${index}`} multiline scrollEnabled={false}
                accessibilityLabel={index === 0 ? '메모 본문' : `메모 본문 ${index + 1}`} placeholder={index === 0 ? '내용을 입력하세요' : '이어서 적기'}
                placeholderTextColor={theme.muted} selectionColor={theme.ink} editable={!locked} value={text}
                style={[styles.body, tokens.length > 0 && styles.bodyShort]} onFocus={() => { activeSegment.current = index; }}
                onSelectionChange={({ nativeEvent }) => { selections.current[index] = nativeEvent.selection; }}
                onChangeText={(value) => update({ content: joinContentTokens(texts.map((other, at) => at === index ? value : other), tokens) })} />
              {removed.filter((row) => Math.min(row.ordinal, tokens.length) === index).map((row, at) => <View key={at} style={styles.removed}>
                <Text style={styles.removedText}>첨부를 뺐어요</Text>
                <TextButton testID="blockRestore" label="되돌리기" disabled={locked} onPress={() => restoreBlock(row)} />
              </View>)}
              {index < tokens.length && renderBlock(index, blockActions)}
            </View>;
          })}

          <Text style={styles.label}>노트 위치</Text>
          <PressBox testID="editorBook" accessibilityLabel={`노트 위치, ${bookLabel(books.find(({ id }) => id === draft.bookId))}`} disabled={locked}
            style={styles.select} onPress={() => setSheet('book')}>
            <Text numberOfLines={1} style={styles.selectText}>{bookLabel(books.find(({ id }) => id === draft.bookId))}</Text>
            <Text style={styles.label}>▾</Text>
          </PressBox>

          <View style={styles.tags}>
            <Text accessibilityRole="header" style={styles.label}>태그</Text>
            {draft.tags.length > 0 && <View style={styles.wrap}>{draft.tags.map((tag) => <View key={tag} style={styles.tag}>
              <Text style={styles.tagText}>#{tag}</Text>
              <IconButton icon="close" label={`${tag} 태그 제거`} disabled={locked}
                onPress={() => update({ tags: draftRef.current.tags.filter((other) => other !== tag) })} />
            </View>)}</View>}
            <View style={styles.inputRow}>
              <TextInput testID="editorTag" accessibilityLabel="태그 추가" placeholder="태그 입력" placeholderTextColor={theme.muted}
                selectionColor={theme.ink} autoCapitalize="none" autoCorrect={false} submitBehavior="submit" editable={!locked}
                style={styles.input} value={tagInput} onSubmitEditing={() => addTag(tagInput)}
                onChangeText={(value) => {
                  setTagInput(value);
                  setTagError('');
                  setDiscard(false);
                  if (value.endsWith(',') && !addTag(value.slice(0, -1))) setTagInput(value.slice(0, -1));
                }} />
              <TextButton testID="editorTagAdd" label="추가" disabled={locked} onPress={() => addTag(tagInput)} />
            </View>
            {!!tagError && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{tagError}</Text>}
            {suggestions.length > 0 && <View accessibilityLabel="태그 추천" style={styles.wrap}>
              {suggestions.map((tag) => <TextButton key={tag} label={`#${tag}`} disabled={locked} onPress={() => addTag(tag)} />)}
            </View>}
          </View>
        </ScrollView>

        <View accessibilityLiveRegion="polite">
          {!!notice && <Text testID="editorNotice" style={[styles.notice, side]}>{notice}</Text>}
          {failure && <View style={[styles.bar, side]}>
            <Text testID="editorError" accessibilityRole="alert" style={[styles.barText, styles.bad]}>{failure.message}</Text>
            {failure.conflict ? <TextButton testID="editorReload" label="다시 열기" onPress={reloadLatest} />
              : <TextButton testID="editorRetry" label="재시도" onPress={failure.retry === 'save' ? save : remove} />}
            {failure.retry === 'save' && <TextButton label="편집 폐기" onPress={onClose} />}
          </View>}
        </View>
        {link !== null ? <View style={[styles.tools, styles.inputRow, side]}>
          <TextInput ref={linkInput} testID="editorLinkInput" accessibilityLabel="링크 주소" placeholder="https://" placeholderTextColor={theme.muted}
            selectionColor={theme.ink} autoCapitalize="none" autoCorrect={false} keyboardType="url" submitBehavior="submit" editable={!locked}
            style={styles.input} value={link} onChangeText={(value) => { setLink(value); setNotice(''); setDiscard(false); }} onSubmitEditing={submitLink} />
          <TextButton testID="editorLinkAdd" label="추가" disabled={locked} onPress={submitLink} />
          <TextButton label="취소" disabled={locked} onPress={closeLink} />
        </View> : <View accessibilityRole="toolbar" accessibilityLabel="서식 도구"
          style={[styles.tools, styles.wrap, { paddingLeft: insets.left + 8, paddingRight: insets.right + 8 }]}>
          <IconButton testID="editorAttach" icon="paperclip" label="첨부" disabled={preview || locked} onPress={() => setSheet('attach')} />
          <IconButton testID="formatBold" icon="bold" label="굵게" disabled={preview || locked} onPress={() => format('bold')} />
          <IconButton icon="italic" label="기울임" disabled={preview || locked} onPress={() => format('italic')} />
          <IconButton testID="editorLink" icon="link" label="링크" disabled={preview || locked} onPress={() => { setNotice(''); setLink(''); }} />
          <IconButton testID="formatList" icon="ul" label="글머리 목록" disabled={preview || locked} onPress={() => format('ul')} />
          <IconButton icon="ol" label="번호 목록" disabled={preview || locked} onPress={() => format('ol')} />
          <TextButton testID="editorPreviewToggle" label={preview ? '편집' : '미리보기'} onPress={() => { setPlaying(null); setPreview(!preview); }} />
        </View>}
        <View style={[styles.foot, side, { paddingBottom: insets.bottom + 8 }]}>
          <TextButton testID="editorDelete" label="삭제" bad disabled={locked} onPress={remove} />
          <Text testID="editorStatus" accessibilityLiveRegion="polite" numberOfLines={1} style={styles.status}>{status}</Text>
          <PressBox testID="editorSave" accessibilityLabel="저장" accessibilityState={{ disabled: locked, busy: busy === 'save' }} disabled={locked}
            style={[styles.save, locked && styles.saveOff]} onPress={save}>
            <Text style={[styles.saveText, locked && styles.saveTextOff]}>저장</Text>
          </PressBox>
        </View>
      </>}
    </KeyboardAvoidingView>

    {sheet === 'more' && <BottomSheet title="메모 더 보기" busy={locked} onClose={() => { if (!busyRef.current) setSheet(null); }}>
      <MenuRow testID="editorThumbnail" label="썸네일 바꾸기" disabled={locked} onPress={changeThumbnail} />
    </BottomSheet>}
    {sheet === 'attach' && <BottomSheet title="첨부" busy={locked} onClose={() => { if (!busyRef.current) setSheet(null); }}>
      <MenuRow label="사진·동영상 추가" disabled={locked} onPress={() => void attach(pickMedia)} />
      <MenuRow label="음성 추가" disabled={locked} onPress={() => void attach(pickAudio)} />
    </BottomSheet>}
    {sheet === 'book' && <BottomSheet title="노트 위치" onClose={() => setSheet(null)}>
      {books.map((book) => <MenuRow key={book.id} testID="bookOption" label={bookLabel(book)} checked={book.id === draft.bookId}
        onPress={() => { update({ bookId: book.id }); setSheet(null); }} />)}
    </BottomSheet>}
    {typeof sheet === 'object' && sheet && <BottomSheet title="첨부 더 보기" onClose={() => setSheet(null)}>
      {([['위로', -1], ['아래로', 1]] as const).map(([label, delta]) => <MenuRow key={label} label={label}
        disabled={!tokens[sheet.block + delta]}
        onPress={() => { restructure(moveToken({ texts, tokens }, sheet.block, delta)); setSheet(null); }} />)}
    </BottomSheet>}
    {viewer && <ImageViewer uri={viewer} onClose={() => setViewer(null)} />}
  </Modal>;
}

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });
const useStyles = themed((theme, fonts) => StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.surface },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: 1, borderBottomColor: theme.line },
  heading: { fontFamily: mono, flex: 1, fontSize: 12, fontWeight: '700', color: theme.ink },
  unavailable: { fontFamily: fonts ? 'Pretendard' : undefined, paddingTop: 24, fontSize: 14, lineHeight: 22, color: theme.ink },
  bar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, backgroundColor: theme.cream },
  barText: { fontFamily: fonts ? 'Pretendard' : undefined, flexGrow: 1, flexShrink: 1, fontSize: 14, color: theme.ink },
  textButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  textButtonText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '600', color: theme.ink },
  off: { opacity: 0.4 },
  bad: { color: theme.bad },
  scroll: { flex: 1 },
  content: { paddingVertical: 16, gap: 12 },
  date: { fontFamily: mono, fontSize: 12, color: theme.muted },
  title: { fontFamily: fonts ? 'Pretendard' : undefined, minHeight: 44, paddingVertical: 8, paddingHorizontal: 0, borderBottomWidth: 1, borderBottomColor: theme.line, fontSize: 18, fontWeight: '700', color: inputInk(theme) },
  source: { minHeight: 44, justifyContent: 'center' },
  sourceText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '700', color: theme.ink },
  segment: { gap: 8 },
  label: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, color: theme.ink },
  body: { fontFamily: fonts ? 'Pretendard' : undefined,
    minHeight: 116, padding: 12, borderWidth: 1, borderColor: theme.line, borderRadius: theme.radiusBlock, backgroundColor: theme.paper,
    textAlignVertical: 'top', fontSize: 16, lineHeight: 26, color: inputInk(theme),
  },
  bodyShort: { minHeight: 88 },
  blockTools: { flexDirection: 'row', alignSelf: 'flex-end', gap: 4 },
  removed: {
    flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderStyle: 'dashed',
    borderColor: theme.line, borderRadius: theme.radiusBlock,
  },
  removedText: { fontFamily: fonts ? 'Pretendard' : undefined, flex: 1, fontSize: 14, color: theme.muted },
  select: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: theme.line,
    borderRadius: theme.radiusBlock,
  },
  selectText: { fontFamily: fonts ? 'Pretendard' : undefined, flexShrink: 1, flexGrow: 1, fontSize: 14, color: theme.ink },
  tags: { gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.line },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 },
  tag: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12, borderWidth: 1, borderColor: theme.line, borderRadius: theme.radiusPill },
  tagText: { fontFamily: fonts ? 'Pretendard' : undefined, flexShrink: 1, fontSize: 13, color: theme.ink },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { fontFamily: fonts ? 'Pretendard' : undefined,
    flex: 1, minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: theme.line, borderRadius: theme.radiusBlock,
    fontSize: 14, color: inputInk(theme),
  },
  error: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 13, color: theme.bad },
  notice: { fontFamily: fonts ? 'Pretendard' : undefined, paddingVertical: 6, fontSize: 13, color: theme.muted },
  tools: { paddingVertical: 4, borderTopWidth: 1, borderTopColor: theme.line, backgroundColor: theme.bg },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.line },
  status: { fontFamily: fonts ? 'Pretendard' : undefined, flex: 1, fontSize: 12, color: theme.muted },
  save: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 24, borderRadius: theme.radiusBlock, backgroundColor: theme.fill1Solid },
  saveOff: { backgroundColor: theme.surface2 },
  saveText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '700', color: theme.fill1Ink },
  saveTextOff: { color: theme.ink },
}));
