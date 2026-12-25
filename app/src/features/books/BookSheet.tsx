import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { type Book, type BookUndo, LIMITS, notes, type PaperStyle, pickCoverPreset } from '@/data/notes';
import { cropCover } from '@/platform/media';
import { discardTemp, pickMedia } from '@/platform/pickFiles';
import { inputInk, themed, usePalette, coverTint } from '@/styles/usePalette';
import BottomSheet from '@/ui/BottomSheet';
import PressBox from '@/ui/PressBox';
import { useLateFocus } from '@/ui/useLateFocus';

import { type CoverKind, IDS, KINDS, papers, printProof, writeMessage } from './cover';
import CoverFace from './CoverFace';

interface SegmentProps<T extends string> {
  label: string; options: readonly (readonly [T, string])[]; value: T; disabled: boolean; onChange: (value: T) => void;
}

function Segment<T extends string>({ label, options, value, disabled, onChange }: SegmentProps<T>) {
  const styles = useStyles();
  return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.segment}>
    {options.map(([id, text], index) => <PressBox key={id} accessibilityRole="radio" accessibilityState={{ checked: id === value, disabled }}
      disabled={disabled} style={[styles.option, index > 0 && styles.divider, id === value && styles.optionOn]} onPress={() => onChange(id)}>
      <Text style={[styles.optionText, id === value && styles.optionTextOn]}>{text}</Text>
    </PressBox>)}
  </View>;
}

const kindOptions = KINDS.map(({ kind, label }) => [kind, label] as const);

/** 웹 BookSheet의 네이티브 짝. 새로 만들 때는 book이 null이다. */
export default function BookSheet({ book, books, showDelete = true, onClose }: {
  book: Book | null; books: readonly Book[]; showDelete?: boolean; onClose: (undo?: BookUndo) => void;
}) {
  const styles = useStyles();
  const tokens = usePalette();
  const savedImage = Boolean(book?.coverLocalUri || book?.coverRemoteKey);
  const [fallbackId] = useState(() => book?.coverPreset ?? pickCoverPreset(books));
  const firstBase = fallbackId.startsWith('solid-') ? 'solid' : 'preset';
  const firstKind: CoverKind = savedImage ? 'image' : firstBase;
  const firstPaper: PaperStyle = book?.themeId === 'plain' || book?.themeId === 'ruled' ? book.themeId : 'grid';
  const [name, setName] = useState(book?.name ?? '');
  const [period, setPeriod] = useState(book?.period ?? '');
  const [periodOpen, setPeriodOpen] = useState(Boolean(book?.period));
  const [base, setBase] = useState<'solid' | 'preset'>(firstBase);
  const [kind, setKind] = useState<CoverKind>(firstKind);
  const [selected, selectIndex] = useState(() => Math.max(0, [...IDS[firstBase]].findIndex((id) => id === fallbackId)));
  const [paper, selectPaper] = useState<PaperStyle>(firstPaper);
  const [picked, setPicked] = useState<(Blob & { uri?: string }) | null>(null);
  const [cropping, setCropping] = useState(false);
  const [pending, setPending] = useState(false);
  const [warn, setWarn] = useState(false);
  const [nameError, setNameError] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);
  const cropToken = useRef(0);
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= 960 && fontScale <= 1.3;
  const nameInput = useLateFocus(!book);
  const coverId = IDS[base][selected];
  const hasImage = Boolean(picked || savedImage);

  useEffect(() => () => { cropToken.current++; }, []);
  // 표지는 저장할 때 복사되므로 바꾸거나 닫으면 임시 파일을 지운다.
  useEffect(() => () => { if (picked) discardTemp(picked); }, [picked]);

  const [coverChosen, markCover] = useState(false);
  const [paperChosen, markPaper] = useState(false);
  function setSelected(index: number) { markCover(true); selectIndex(index); }
  function setPaper(value: PaperStyle) { markPaper(true); selectPaper(value); }
  const changeCover = !book || (coverChosen && coverId !== book.coverPreset);
  const changePaper = !book || (paperChosen && paper !== book.themeId);
  const [date] = useState(() => new Date(book?.createdAt ?? Date.now()));
  const preset = changeCover ? coverId : book?.coverPreset ?? null;
  const proof = printProof(books, book, date, preset, kind === 'image', paper);
  function attemptClose() {
    if (busyRef.current) return;
    if (name !== (book?.name ?? '') || period !== (book?.period ?? '') || (book ? changePaper : paper !== 'grid') || (book ? changeCover : coverId !== fallbackId)
      || (kind === 'image') !== (firstKind === 'image') || (kind === 'image' && (picked || cropping))) setWarn(true);
    else onClose();
  }

  async function write(remove: boolean) {
    if (busyRef.current) return;
    busyRef.current = true;
    setPending(true);
    setError('');
    try {
      let undo: BookUndo | undefined;
      if (remove && book) await notes.deleteBook(book.id, 'move', (action) => { undo = action; });
      else {
        const values = {
          name, period, ...(changePaper && { themeId: paper }),
          ...(changeCover && { coverPreset: coverId }),
          // 이미지 종류가 아니면 있던 표지 이미지는 제거(null), 새로 고른 이미지는 교체, 그대로면 유지(생략).
          coverImage: kind === 'image' ? picked ?? undefined : savedImage ? null : undefined,
        };
        if (book) await notes.updateBook(book.id, values);
        else await notes.createBook(values);
      }
      onClose(undo);
    } catch (cause) {
      setError(writeMessage(cause, remove));
    } finally {
      busyRef.current = false;
      setPending(false);
    }
  }

  function submit() {
    if (!name.trim()) setNameError(true);
    else if (kind === 'image' && !hasImage) setError('표지로 쓸 이미지를 골라 주세요.');
    else if (!cropping) void write(false);
  }

  function chooseKind(next: CoverKind) {
    setError('');
    if (next !== kind) {
      cropToken.current++;
      setCropping(false);
    }
    setKind(next);
    if (next !== 'image') { if (base !== next) markCover(true); setBase(next); }
  }

  async function pickImage() {
    const token = ++cropToken.current;
    setError('');
    setCropping(true);
    try {
      const [file] = await pickMedia(1, ['images']);
      if (!file) return;
      try {
        if (token !== cropToken.current) return;
        const cover = await cropCover(file);
        if (token === cropToken.current) setPicked(cover);
        else discardTemp(cover);
      } finally {
        discardTemp(file);
      }
    } catch (cause) {
      if (token !== cropToken.current) return;
      console.warn('[cover]', cause);
      setError('이미지를 불러오지 못했어요. 다른 사진을 골라 주세요.');
    } finally {
      if (token === cropToken.current) setCropping(false);
    }
  }

  return <BottomSheet printLayout title={book ? '노트 편집' : '새 노트'} busy={pending} onClose={attemptClose}
    notice={warn && <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.bar}>
      <Text style={styles.label}>입력한 내용을 버릴까요?</Text>
      <PressBox testID="bookDiscard" disabled={pending} style={styles.textButton} onPress={() => onClose()}>
        <Text style={[styles.textButtonText, styles.bad]}>버리기</Text>
      </PressBox>
    </View>}
    footer={<>
      <View accessibilityLiveRegion="assertive">
        {!!error && <Text testID="bookSheetError" accessibilityRole="alert" style={[styles.error, styles.footError]}>{error}</Text>}
      </View>
      <View style={[styles.bar, styles.foot]}>
        {showDelete && book && !book.isDefault && <PressBox testID="bookDelete" disabled={pending} style={styles.textButton} onPress={() => void write(true)}>
          <Text style={[styles.textButtonText, styles.bad]}>삭제</Text>
        </PressBox>}
        <PressBox testID="bookCancel" disabled={pending} style={styles.textButton} onPress={attemptClose}>
          <Text style={styles.textButtonText}>취소</Text>
        </PressBox>
        <PressBox testID="bookSave" disabled={pending || cropping} accessibilityLabel={book ? '다시 인쇄하기' : '새 호 인쇄하기'}
          accessibilityState={{ disabled: pending || cropping, busy: pending }}
          style={[styles.save, (pending || cropping) && styles.saveOff]} onPress={submit}>
          <Text style={[styles.saveText, (pending || cropping) && styles.saveTextOff]}>{book ? '다시 인쇄하기' : '새 호 인쇄하기'}</Text>
        </PressBox>
      </View>
    </>}>
    <View style={wide ? styles.columns : styles.fields}>
      <View style={[styles.stage, wide && styles.wide]}>
        <View accessible accessibilityRole="image" accessibilityLabel={`표지 미리보기 ${name.trim() || '이름 없는 노트'} No.${proof.issue}`}>
          <CoverFace preset={preset} uri={kind === 'image' ? book?.coverLocalUri ?? null : null}
            pickedUrl={kind === 'image' ? picked?.uri : undefined} name={name.trim() || '이름 없는 노트'}
            issue={proof.issue} wide={wide} caption={kind === 'image' && !hasImage ? '표지 이미지 없음' : undefined} />
        </View>
        <Text style={styles.colophon}>{proof.published}{"\n"}{proof.description}{"\n"}DON&apos;T CLEAN MY DESK 편집부</Text>
      </View>
      <View style={[styles.fields, wide && styles.right]}>
        <Text style={styles.label}>노트 이름</Text>
        <TextInput ref={nameInput} testID="bookName" accessibilityLabel="노트 이름" maxLength={LIMITS.bookName} value={name} editable={!pending}
          placeholder="예: 겨울 산책" placeholderTextColor={tokens.muted} selectionColor={tokens.ink} style={styles.input}
          onChangeText={(value) => { setName(value); setNameError(false); }} />
        {nameError && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>노트 이름을 입력해 주세요.</Text>}
        <Text style={styles.label}>표지</Text>
        <Segment label="표지" options={kindOptions} value={kind} disabled={pending} onChange={chooseKind} />
        {kind === 'image' ? <PressBox testID="coverPick" disabled={pending || cropping} style={styles.textButton} onPress={() => void pickImage()}>
          <Text style={styles.textButtonText}>{cropping ? '이미지 준비 중…' : hasImage ? '다른 이미지' : '이미지 고르기'}</Text>
        </PressBox> : <View accessibilityRole="radiogroup" accessibilityLabel="표지 색" style={styles.swatches}>
          {IDS[base].map((id, index) => <PressBox key={id} accessibilityRole="radio" accessibilityState={{ checked: index === selected && (changeCover || book?.coverPreset === id) }}
            accessibilityLabel={`${base === 'solid' ? '단색' : '기본'} 표지 ${index + 1}`} disabled={pending} style={styles.swatch}
            onPress={() => setSelected(index)}>
            <View style={[styles.dot, { backgroundColor: coverTint(tokens, id) }, index === selected && (changeCover || book?.coverPreset === id) && styles.dotOn]} />
          </PressBox>)}
        </View>}
        <Text style={styles.label}>속지</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="노트 속지" style={styles.paperRow}>
          {papers.map(([id, text]) => <PressBox key={id} accessibilityRole="radio" accessibilityLabel={text}
            accessibilityState={{ checked: paper === id, disabled: pending }} disabled={pending}
            style={[styles.paperCard, paper === id && styles.paperOn]} onPress={() => setPaper(id)}>
            <View style={styles.sample}>
              {id !== 'plain' && [1,2,3].map(n => <View key={n} style={[styles.rule, { top: n * 10 }]} />)}
              {id === 'grid' && Array.from({length: 20}, (_,i) => <View key={i} style={[styles.vertical, { left: (i+1)*10 }]} />)}
            </View>
            <Text style={styles.label}>{text}</Text>
          </PressBox>)}
        </View>
        <PressBox testID="bookPeriodToggle" accessibilityState={{ expanded: periodOpen }} style={styles.textButton}
          onPress={() => setPeriodOpen(!periodOpen)}>
          <Text style={styles.textButtonText}>{periodOpen ? '− 시기 설명 (선택)' : '+ 시기 설명 (선택)'}</Text>
        </PressBox>
        {periodOpen && <TextInput testID="bookPeriod" accessibilityLabel="시기 설명 (선택)" maxLength={LIMITS.bookPeriod} value={period}
          editable={!pending} placeholder="예: 11월의 산책" placeholderTextColor={tokens.muted} selectionColor={tokens.ink} style={styles.input}
          onChangeText={setPeriod} />}
      </View>
    </View>
  </BottomSheet>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: tokens.gutter },
  foot: { flexWrap: 'wrap', gap: 8, borderTopWidth: 1, borderTopColor: tokens.line },
  label: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 16, color: tokens.ink },
  input: { fontFamily: fonts ? 'Pretendard' : undefined,
    minHeight: 44, paddingHorizontal: 2, borderBottomWidth: 1, borderColor: tokens.ink,
    fontSize: 18, fontWeight: '700', color: inputInk(tokens),
  },
  error: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 16, color: tokens.bad },
  footError: { paddingVertical: 6, paddingHorizontal: tokens.gutter },
  bad: { color: tokens.bad },
  paperRow: { flexDirection: 'row', gap: 10, padding: 3 },
  paperCard: { flex: 1, gap: 6, padding: 6, backgroundColor: tokens.paper, borderWidth: 1, borderColor: tokens.line },
  paperOn: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: tokens.ink, outlineOffset: 1 },
  sample: { height: 42, overflow: 'hidden', borderWidth: 1, borderColor: tokens.line },
  rule: { position: 'absolute', height: 1, width: '100%', backgroundColor: tokens.line },
  vertical: { position: 'absolute', width: 1, height: '100%', backgroundColor: tokens.line },
  segment: { flexDirection: 'row', borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusBlock },
  option: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.cream },
  optionOn: { backgroundColor: tokens.ink },
  divider: { borderLeftWidth: 1, borderLeftColor: tokens.line },
  optionText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 16, color: tokens.muted },
  optionTextOn: { fontWeight: '700', color: tokens.paper },
  columns: { flexDirection: 'row', gap: 56 },
  fields: { gap: 8 },
  right: { flex: 1 },
  stage: { alignSelf: 'center', width: 200, maxWidth: '100%', gap: 12 },
  wide: { width: 320, alignSelf: 'flex-start' },
  colophon: { borderTopWidth: 1, borderColor: tokens.line, paddingTop: 8, fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 12, lineHeight: 18, color: tokens.muted },
  swatches: { flexDirection: 'row', flexWrap: 'wrap' },
  swatch: { width: '25%', minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { width: '80%', height: 32, borderWidth: 1, borderColor: tokens.line },
  dotOn: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: tokens.ink, outlineOffset: 2 },
  textButton: { minHeight: 44, minWidth: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  textButtonText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 16, fontWeight: '600', color: tokens.ink },
  save: {
    minHeight: 44, marginLeft: 'auto', justifyContent: 'center', paddingHorizontal: 12, borderRadius: tokens.radiusBlock,
    backgroundColor: tokens.fill1Solid,
  },
  saveOff: { backgroundColor: tokens.surface2 },
  saveText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 16, fontWeight: '700', color: tokens.fill1Ink },
  saveTextOff: { color: tokens.ink },
}));
