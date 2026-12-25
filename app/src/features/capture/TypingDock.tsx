import { issueNumbers } from '@/features/home/zine';
import { type ComponentRef, type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Image, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { type Book, type Item, isValidLinkUrl, notes, QUICK_FILE_LIMIT } from '@/data/notes';
import { inputMetrics } from '@/features/capture/inputMetrics';
import { enqueueMedia } from '@/features/capture/mediaQueue';
import { acceptFiles, LIMIT_MESSAGE, saveMessage } from '@/features/capture/saveMessage';
import { discardTemp, pickAudio, pickMedia } from '@/platform/pickFiles';
import { inputInk, themed, usePalette, coverTint } from '@/styles/usePalette';
import BottomSheet from '@/ui/BottomSheet';
import IconButton from '@/ui/IconButton';
import MenuRow from '@/ui/MenuRow';
import PressBox from '@/ui/PressBox';
import { useLateFocus } from '@/ui/useLateFocus';

type DraftFile = Awaited<ReturnType<typeof pickMedia>>[number];

export interface TypingDockHandle {
  closeStatus(): 'saving' | 'dirty' | 'clean';
  /** 고른 파일의 임시 사본을 지운다. 초안을 버리고 닫을 때 부른다. */
  discard(): void;
}

interface TypingDockProps {
  ref?: Ref<TypingDockHandle>;
  disabled?: boolean;
  focusOnReady?: boolean;
  composeRequest?: () => void;
  bottomInset?: number;
  /** 사용자 노트(책상 위 제외) */
  books?: readonly Book[];
  defaultBookId?: string;
  selectedBookId: string;
  onSelectBookId?: (id: string) => void;
  /** 노트 화면의 작성 시트에서 쓴다. 저장 위치 칩 없이 이 노트에만 적는다. */
  notebookName?: string;
  /** remainingDraft: 저장하는 동안 더 적은 글이 남아 있다. */
  onSaved: (item: Item, remainingDraft: boolean) => void;
}

/** 하단 백지 연습장. 저장 위치를 고르고 글·링크·파일을 함께 담는다. */
export default function TypingDock({
  ref, composeRequest, disabled = false, focusOnReady = false, bottomInset = 0, books = [], defaultBookId = '', selectedBookId, onSelectBookId, notebookName, onSaved,
}: TypingDockProps) {
  const styles = useStyles();
  const tokens = usePalette();
  const issues = useMemo(() => issueNumbers(books), [books]);
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<readonly DraftFile[]>([]);
  const [links, setLinks] = useState<readonly string[]>([]);
  const [address, setAddress] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [focused, setFocused] = useState(false);
  const savingRef = useRef(false);
  const pickingRef = useRef(false);
  const draftRef = useRef('');
  const extras = useRef<ComponentRef<typeof ScrollView>>(null);
  const { fontScale, width } = useWindowDimensions();
  const { lineHeight, height, maxHeight } = inputMetrics(fontScale);
  const input = useLateFocus(notebookName !== undefined);
  const linkInput = useLateFocus(address !== null);
  useEffect(() => { if (focusOnReady) input.current?.focus(); }, [focusOnReady, input]);
  useEffect(() => {
    if (!composeRequest || disabled) return;
    const timer = setTimeout(() => {
      // Android에서 키보드만 닫은 경우에도 다시 연다.
      input.current?.blur();
      input.current?.focus();
      input.current?.setSelection(draftRef.current.length, draftRef.current.length);
      composeRequest();
    }, 350);
    return () => clearTimeout(timer);
  }, [composeRequest, disabled, input]);
  useImperativeHandle(ref, () => ({
    closeStatus: () => savingRef.current ? 'saving' : draft || files.length || links.length || address ? 'dirty' : 'clean',
    discard: () => files.forEach(discardTemp),
  }), [draft, files, links, address]);

  function changeDraft(text: string) {
    draftRef.current = text;
    setDraft(text);
  }

  function showError(message: string) {
    setError(message);
    // Android는 accessibilityLiveRegion이 읽어 준다.
    if (message && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }

  const showLatest = () => extras.current?.scrollToEnd({ animated: false });
  const room = QUICK_FILE_LIMIT - files.length - links.length;

  async function pick(open: () => Promise<DraftFile[]>) {
    if (pickingRef.current) return;
    if (room <= 0) { setMenu(false); showError(LIMIT_MESSAGE); return; }
    pickingRef.current = true;
    try {
      const picked = await open();
      const { accepted, rejected } = acceptFiles(picked, room);
      picked.filter((file) => !accepted.includes(file)).forEach(discardTemp);
      setFiles((current) => [...current, ...accepted]);
      if (picked.length) showError(rejected);
    } catch (cause) {
      console.warn('[pick]', cause);
      showError('파일을 불러오지 못했어요. 다시 골라 주세요.');
    } finally {
      pickingRef.current = false;
      setMenu(false);
    }
  }

  function addLink() {
    const url = address?.trim() ?? '';
    if (!isValidLinkUrl(url)) { showError('http:// 또는 https:// 주소를 입력해 주세요.'); return; }
    if (room <= 0) { showError(LIMIT_MESSAGE); return; }
    setLinks([...links, url]);
    setAddress(null);
    setError('');
    input.current?.focus();
  }

  async function submit() {
    if (savingRef.current || disabled) return;
    const pendingUrl = address?.trim();
    if (pendingUrl && (!isValidLinkUrl(pendingUrl) || room <= 0)) { addLink(); return; }
    const allLinks = pendingUrl ? [...links, pendingUrl] : links;
    if (!draft.trim() && !files.length && !allLinks.length) { input.current?.focus(); return; }
    savingRef.current = true;
    setSaving(true);
    try {
      const content = [draft, ...allLinks.map((url) => `![[link:${url}]]`)].join('\n');
      const { item, attachments } = await notes.addQuickItem({ content, files, bookId: selectedBookId });
      void enqueueMedia(item.id, files, attachments);
      // 저장하는 동안 더 적은 글은 남긴다.
      const remainingDraft = draftRef.current !== draft;
      if (!remainingDraft) changeDraft('');
      setFiles([]);
      setLinks([]);
      setAddress((current) => current === address ? null : current);
      setError('');
      onSaved(item, remainingDraft);
    } catch (cause) {
      showError(saveMessage(cause));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const off = disabled || saving;
  return <View style={notebookName === undefined && [styles.dock, { paddingBottom: width >= 768 ? Math.max(20, bottomInset) : bottomInset }]}>
    {notebookName === undefined && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="radiogroup"
      accessibilityLabel="저장 위치" style={styles.bleed} contentContainerStyle={styles.chips}>
      {[{ id: defaultBookId, name: '책상 위', coverPreset: null }, ...books].map((book) => {
        const checked = book.id === selectedBookId;
        return <PressBox key={book.id} testID="destChip" accessibilityRole="radio" accessibilityState={{ checked, disabled }} disabled={disabled}
          style={[styles.chip, checked && styles.chipOn]} onPress={() => onSelectBookId?.(book.id)}>
          {book.id !== defaultBookId && <View style={[styles.dot, { backgroundColor: coverTint(tokens, book.coverPreset) }]} />}
          <Text maxFontSizeMultiplier={2} numberOfLines={1} style={[styles.chipText, checked && styles.chipTextOn]}>{issues.has(book.id) && `투고처 No.${issues.get(book.id)} · `}{book.name}</Text>
        </PressBox>;
      })}
    </ScrollView>}
    <View style={[styles.box, focused && styles.boxFocused]}>
      {/* 받침이 기본 높이를 정한다. 키보드와 큰 글자로 자리가 모자라면 입력창부터 줄고 저장 줄은 남는다. */}
      <View style={[styles.inputRow, { maxHeight }]}>
        <View style={{ height }} />
        <TextInput ref={input} testID="typingInput" accessibilityLabel="빠른 메모" style={[styles.input, { lineHeight }]} multiline
          placeholder={notebookName ? `${notebookName}에 적기` : '떠오른 걸 바로 적기'} placeholderTextColor={tokens.muted} selectionColor={tokens.ink}
          editable={!disabled} value={draft} onChangeText={changeDraft}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
      </View>
      {/* 자리가 모자라면 이 안에서 밀린다. 방금 더한 첨부·주소 칸·오류가 보이게 끝을 맞춘다. */}
      <ScrollView ref={extras} style={styles.extras} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false} onLayout={showLatest} onContentSizeChange={showLatest}>
        {files.length + links.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          accessibilityLabel="첨부" contentContainerStyle={styles.drafts}>
          {files.map((file) => <View key={file.uri} testID="draftChip" style={styles.draft}>
            {file.type.startsWith('image/') ? <Image source={{ uri: file.uri }} style={styles.thumb} />
              : <View style={styles.thumb}><Text style={styles.thumbText}>{file.type.startsWith('video/') ? 'V' : 'M'}</Text></View>}
            <Text numberOfLines={1} style={styles.draftName}>{file.name}</Text>
            <IconButton icon="close" label={`${file.name} 제거`} disabled={saving} onPress={() => {
              setFiles(files.filter((other) => other !== file));
              discardTemp(file);
            }} />
          </View>)}
          {links.map((url, index) => <View key={index} testID="draftChip" style={styles.draft}>
            <Text numberOfLines={1} style={styles.draftName}>{url}</Text>
            <IconButton icon="close" label="링크 제거" disabled={saving} onPress={() => setLinks(links.filter((_, other) => other !== index))} />
          </View>)}
        </ScrollView>}
        {address !== null && <View style={styles.linkBar}>
          <TextInput ref={linkInput} testID="linkInput" accessibilityLabel="링크 주소" placeholder="https://" placeholderTextColor={tokens.muted}
            selectionColor={tokens.ink} style={styles.linkInput} autoCapitalize="none" autoCorrect={false} keyboardType="url"
            submitBehavior="submit" value={address} editable={!saving} onChangeText={setAddress} onSubmitEditing={addLink} />
          <PressBox disabled={saving} style={styles.linkAdd} onPress={addLink}><Text style={styles.linkAddText}>추가</Text></PressBox>
          <IconButton icon="close" label="링크 입력 닫기" disabled={saving} onPress={() => { setAddress(null); setError(''); }} />
        </View>}
        <View accessibilityLiveRegion="assertive">
          {!!error && <Text testID="quickError" maxFontSizeMultiplier={2} accessibilityRole="alert" style={styles.error}>{error}</Text>}
        </View>
      </ScrollView>
      <View style={styles.foot}>
        <IconButton testID="mediaAddBtn" icon="paperclip" label="미디어 추가" disabled={off} onPress={() => setMenu(true)} />
        {/* 이름을 직접 적지 않으면 Android에서 busy가 풀린 뒤에도 낭독 이름이 busy로 남는다. */}
        <PressBox testID="typingSaveBtn" accessibilityLabel="넣기" accessibilityState={{ disabled: off, busy: saving }}
          disabled={off} style={[styles.save, off && styles.saveOff]} onPress={() => void submit()}>
          <Text maxFontSizeMultiplier={2} style={[styles.saveText, off && styles.saveTextOff]}>넣기</Text>
        </PressBox>
      </View>
    </View>
    {menu && <BottomSheet title="미디어 추가" onClose={() => setMenu(false)}>
      <MenuRow label="링크 추가" onPress={() => { setAddress(address ?? ''); setMenu(false); }} />
      <MenuRow label="사진·동영상 추가" onPress={() => void pick(() => pickMedia(room))} />
      <MenuRow label="음성 추가" onPress={() => void pick(pickAudio)} />
    </BottomSheet>}
  </View>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  dock: { alignSelf: 'center', width: '100%', maxWidth: 760, backgroundColor: tokens.paper, flexShrink: 1, paddingTop: 8, paddingHorizontal: tokens.gutter, borderTopWidth: 1, borderTopColor: tokens.line },
  // 가로 목록은 화면 끝까지 밀리고, 첫 항목만 본문 여백에 맞춘다.
  bleed: { flexGrow: 0, flexShrink: 0, marginHorizontal: -tokens.gutter },
  chips: { gap: 8, paddingTop: 2, paddingBottom: 10, paddingHorizontal: tokens.gutter },
  chip: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 44, maxWidth: 180, minHeight: 44,
    paddingHorizontal: 16, borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusPill,
  },
  chipOn: { backgroundColor: tokens.selectBg, borderColor: tokens.ink },
  chipText: { fontFamily: fonts ? 'Pretendard' : undefined, flexShrink: 1, fontSize: 13, color: tokens.ink },
  chipTextOn: { fontWeight: '700' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  box: {
    flexShrink: 1, backgroundColor: tokens.paper, borderWidth: 1, borderColor: tokens.seamHairline, borderRadius: tokens.radiusBlock,
    boxShadow: tokens.shadowAmbient, paddingTop: 4, paddingHorizontal: 10, paddingBottom: 10,
  },
  boxFocused: { borderColor: tokens.ink },
  inputRow: { flexDirection: 'row', flexShrink: 10, minHeight: 44 },
  input: { fontFamily: fonts ? 'Pretendard' : undefined, flex: 1, paddingVertical: 10, paddingHorizontal: 4, textAlignVertical: 'top', fontSize: 15, color: inputInk(tokens) },
  extras: { flexGrow: 0, flexShrink: 1 },
  drafts: { gap: 8, paddingTop: 2, paddingBottom: 10 },
  draft: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 210, backgroundColor: tokens.cream },
  thumb: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  thumbText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, color: tokens.ink },
  draftName: { fontFamily: fonts ? 'Pretendard' : undefined, flexShrink: 1, fontSize: 14, color: tokens.ink },
  linkBar: { flexDirection: 'row', alignItems: 'center' },
  linkInput: { fontFamily: fonts ? 'Pretendard' : undefined,
    flex: 1, minHeight: 44, paddingHorizontal: 10, borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusBlock,
    fontSize: 14, color: inputInk(tokens),
  },
  linkAdd: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkAddText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '600', color: tokens.ink },
  error: { fontFamily: fonts ? 'Pretendard' : undefined, paddingVertical: 8, fontSize: 14, color: tokens.bad },
  foot: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: tokens.line, paddingTop: 6 },
  save: {
    minHeight: 44, justifyContent: 'center', paddingHorizontal: 26, borderRadius: tokens.radiusBlock,
    backgroundColor: tokens.fill1Solid,
  },
  saveOff: { backgroundColor: tokens.surface2 },
  saveText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 15, fontWeight: '700', color: tokens.fill1Ink },
  saveTextOff: { color: tokens.ink },
}));
