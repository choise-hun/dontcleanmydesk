import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { type Book, type BookUndo, LIMITS, notes, type PaperStyle, pickCoverPreset } from '@/data/notes';
import { cropCover } from '@/platform/media';
import { discardTemp, pickMedia } from '@/platform/pickFiles';
import { inputInk, themed, usePalette, coverTint } from '@/styles/usePalette';
import BottomSheet from '@/ui/BottomSheet';
import PressBox from '@/ui/PressBox';
import { useLateFocus } from '@/ui/useLateFocus';

import { type CoverKind, IDS, KINDS, papers, writeMessage } from './cover';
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
  const fallbackId = book?.coverPreset ?? pickCoverPreset(books);
  const firstBase = fallbackId.startsWith('solid-') ? 'solid' : 'preset';
  const firstKind: CoverKind = book?.coverLocalUri ? 'image' : firstBase;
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
  const mounted = useRef(true);
  const nameInput = useLateFocus(!book);
  const coverId = IDS[base][selected];
  const hasImage = Boolean(picked || book?.coverLocalUri);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  // 표지는 저장할 때 복사되므로 바꾸거나 닫으면 임시 파일을 지운다.
  useEffect(() => () => { if (picked) discardTemp(picked); }, [picked]);

  const [coverChosen, markCover] = useState(false);
  const [paperChosen, markPaper] = useState(false);
  function setSelected(index: number) { markCover(true); selectIndex(index); }
  function setPaper(value: PaperStyle) { markPaper(true); selectPaper(value); }
  const changeCover = !book || (coverChosen && coverId !== book.coverPreset);
  const changePaper = !book || (paperChosen && paper !== book.themeId);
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
          coverImage: kind === 'image' ? picked ?? undefined : book?.coverLocalUri ? null : undefined,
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
    setKind(next);
    if (next !== 'image') { if (base !== next) markCover(true); setBase(next); }
  }

  async function pickImage() {
    setError('');
    setCropping(true);
    try {
      const [file] = await pickMedia(1, ['images']);
      if (!file) return;
      try {
        const cover = await cropCover(file);
        if (mounted.current) setPicked(cover);
        else discardTemp(cover);
      } finally {
        discardTemp(file);
      }
    } catch (cause) {
      console.warn('[cover]', cause);
      setError('이미지를 불러오지 못했어요. 다른 사진을 골라 주세요.');
    } finally {
      setCropping(false);
    }
  }

  return <BottomSheet title={book ? '노트 정보 변경' : '새 노트 만들기'} busy={pending} onClose={attemptClose}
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
        <PressBox testID="bookSave" disabled={pending || cropping} accessibilityLabel={book ? '저장' : '만들기'}
          accessibilityState={{ disabled: pending || cropping, busy: pending }}
          style={[styles.save, (pending || cropping) && styles.saveOff]} onPress={submit}>
          <Text style={[styles.saveText, (pending || cropping) && styles.saveTextOff]}>{book ? '저장' : '만들기'}</Text>
        </PressBox>
      </View>
    </>}>
    <Text style={styles.label}>노트 이름</Text>
    <TextInput ref={nameInput} testID="bookName" accessibilityLabel="노트 이름" maxLength={LIMITS.bookName} value={name} editable={!pending}
      placeholder="예: 산책의 기록" placeholderTextColor={tokens.muted} selectionColor={tokens.ink} style={styles.input}
      onChangeText={(value) => { setName(value); setNameError(false); }} />
    {nameError && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>노트 이름을 입력해 주세요.</Text>}
    <Text style={styles.label}>표지</Text>
    <Segment label="표지" options={kindOptions} value={kind} disabled={pending} onChange={chooseKind} />
    <View style={styles.stage} accessible accessibilityRole="image"
      accessibilityLabel={kind === 'image' && !hasImage ? '표지 이미지 없음' : '선택한 표지 미리보기'}>
      {kind === 'image' && !hasImage ? <View style={styles.previewEmpty} />
        : <CoverFace small preset={changeCover ? coverId : book?.coverPreset ?? null} uri={kind === 'image' ? book?.coverLocalUri ?? null : null}
          pickedUrl={kind === 'image' ? picked?.uri : undefined} name={name.trim() || '새 노트'} />}
    </View>
    {kind === 'image' ? <PressBox testID="coverPick" disabled={pending || cropping} style={styles.textButton} onPress={() => void pickImage()}>
      <Text style={styles.textButtonText}>{cropping ? '이미지 준비 중…' : hasImage ? '다른 이미지' : '이미지 고르기'}</Text>
    </PressBox> : <View accessibilityRole="radiogroup" accessibilityLabel="표지 색" style={styles.swatches}>
      {IDS[base].map((id, index) => <PressBox key={id} accessibilityRole="radio" accessibilityState={{ checked: index === selected && (changeCover || book?.coverPreset === id) }}
        accessibilityLabel={`${base === 'solid' ? '단색' : '기본'} 표지 ${index + 1}`} disabled={pending} style={styles.swatch}
        onPress={() => setSelected(index)}>
        <View style={[styles.dot, { backgroundColor: coverTint(tokens, id) }, index === selected && (changeCover || book?.coverPreset === id) && styles.dotOn]} />
      </PressBox>)}
    </View>}
    <Text style={styles.label}>노트 속지</Text>
    <Segment label="노트 속지" options={papers} value={paper} disabled={pending} onChange={setPaper} />
    <PressBox testID="bookPeriodToggle" accessibilityState={{ expanded: periodOpen }} style={styles.textButton}
      onPress={() => setPeriodOpen(!periodOpen)}>
      <Text style={styles.textButtonText}>{periodOpen ? '− 시기 설명 (선택)' : '+ 시기 설명 (선택)'}</Text>
    </PressBox>
    {periodOpen && <TextInput testID="bookPeriod" accessibilityLabel="시기 설명 (선택)" maxLength={LIMITS.bookPeriod} value={period}
      editable={!pending} placeholder="예: 11월의 산책" placeholderTextColor={tokens.muted} selectionColor={tokens.ink} style={styles.input}
      onChangeText={setPeriod} />}
  </BottomSheet>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: tokens.gutter },
  foot: { borderTopWidth: 1, borderTopColor: tokens.line },
  label: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, color: tokens.ink },
  input: { fontFamily: fonts ? 'Pretendard' : undefined,
    minHeight: 44, paddingHorizontal: 10, borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusBlock,
    backgroundColor: tokens.paper, fontSize: 14, color: inputInk(tokens),
  },
  error: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, color: tokens.bad },
  footError: { paddingVertical: 6, paddingHorizontal: tokens.gutter },
  bad: { color: tokens.bad },
  segment: { flexDirection: 'row', borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusBlock },
  option: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.cream },
  optionOn: { backgroundColor: tokens.ink },
  divider: { borderLeftWidth: 1, borderLeftColor: tokens.line },
  optionText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, color: tokens.muted },
  optionTextOn: { fontWeight: '700', color: tokens.paper },
  stage: { alignSelf: 'center', padding: 6 },
  previewEmpty: { width: 108, height: 140, borderWidth: 1, borderStyle: 'dashed', borderColor: tokens.line },
  swatches: { flexDirection: 'row', flexWrap: 'wrap' },
  swatch: { width: '25%', minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: tokens.line },
  dotOn: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: tokens.ink, outlineOffset: 2 },
  textButton: { minHeight: 44, minWidth: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  textButtonText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '600', color: tokens.ink },
  save: {
    minHeight: 44, marginLeft: 'auto', justifyContent: 'center', paddingHorizontal: 24, borderRadius: tokens.radiusBlock,
    backgroundColor: tokens.fill1Solid,
  },
  saveOff: { backgroundColor: tokens.surface2 },
  saveText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '700', color: tokens.fill1Ink },
  saveTextOff: { color: tokens.ink },
}));
