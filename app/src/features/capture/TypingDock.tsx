import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { type Item, notes } from '@/data/notes';
import { saveMessage } from '@/features/capture/saveMessage';
import { tokens } from '@/styles/tokens';
import PressBox from '@/ui/PressBox';

interface TypingDockProps {
  disabled: boolean;
  focusOnReady: boolean;
  bottomInset: number;
  onSaved: (item: Item) => void;
}

/** 하단 백지 연습장. 저장 위치와 첨부는 WP-7-2에서 붙인다. */
export default function TypingDock({ disabled, focusOnReady, bottomInset, onSaved }: TypingDockProps) {
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [focused, setFocused] = useState(false);
  const savingRef = useRef(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => { if (focusOnReady) input.current?.focus(); }, [focusOnReady]);

  async function submit() {
    if (savingRef.current || disabled) return;
    if (!draft.trim()) { input.current?.focus(); return; }
    savingRef.current = true;
    setSaving(true);
    try {
      const { item } = await notes.addQuickItem({ content: draft, files: [] });
      // 저장하는 동안 더 적은 글은 남긴다.
      setDraft((current) => current === draft ? '' : current);
      setSaveError('');
      onSaved(item);
    } catch (error) {
      const message = saveMessage(error);
      setSaveError(message);
      // Android는 accessibilityLiveRegion이 읽어 준다.
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const off = disabled || saving;
  return <View style={[styles.dock, { paddingBottom: bottomInset }]}>
    <View style={[styles.box, focused && styles.boxFocused]}>
      <TextInput ref={input} testID="typingInput" accessibilityLabel="빠른 메모" style={styles.input} multiline
        placeholder="아이디어를 적거나 붙여넣기" placeholderTextColor={tokens.muted} selectionColor={tokens.ink}
        editable={!disabled} value={draft} onChangeText={setDraft}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
      <View accessibilityLiveRegion="assertive">
        {!!saveError && <Text testID="quickError" accessibilityRole="alert" style={styles.error}>{saveError}</Text>}
      </View>
      <View style={styles.foot}>
        <PressBox testID="typingSaveBtn" accessibilityState={{ disabled: off, busy: saving }}
          disabled={off} style={[styles.save, off && styles.saveOff]} onPress={() => void submit()}>
          <Text style={[styles.saveText, off && styles.saveTextOff]}>저장</Text>
        </PressBox>
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  dock: { paddingTop: 8, paddingHorizontal: tokens.gutter, borderTopWidth: 1, borderTopColor: tokens.line },
  box: {
    backgroundColor: tokens.paper, borderWidth: 1, borderColor: tokens.seamHairline, borderRadius: tokens.radiusBlock,
    boxShadow: tokens.shadowAmbient, paddingTop: 4, paddingHorizontal: 10, paddingBottom: 10,
  },
  boxFocused: { borderColor: tokens.selectLine },
  input: {
    minHeight: 98, maxHeight: 150, paddingVertical: 10, paddingHorizontal: 4, textAlignVertical: 'top',
    fontSize: 15, lineHeight: 24, color: tokens.ink,
  },
  error: { paddingVertical: 8, fontSize: 14, color: tokens.bad },
  foot: { flexDirection: 'row', justifyContent: 'flex-end', borderTopWidth: 1, borderTopColor: tokens.line, paddingTop: 6 },
  save: {
    minHeight: 44, justifyContent: 'center', paddingHorizontal: 26, borderRadius: tokens.radiusBlock,
    backgroundColor: tokens.fill1Solid,
  },
  saveOff: { backgroundColor: tokens.surface2 },
  saveText: { fontSize: 15, fontWeight: '700', color: tokens.fill1Ink },
  saveTextOff: { color: tokens.ink },
});
