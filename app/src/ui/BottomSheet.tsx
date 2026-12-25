import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReduceMotion } from '@/features/settings/reduceMotion';
import { themed } from '@/styles/usePalette';
import IconButton from '@/ui/IconButton';

interface BottomSheetProps { printLayout?: boolean; title: string; busy?: boolean; onClose: () => void; notice?: ReactNode; footer?: ReactNode; children: ReactNode }

/** 하단 시트(S-02). 바깥 누르기·✕·Android 뒤로가기가 모두 onClose로 간다. 움직임 없이 흐리게만 바뀐다. */
export default function BottomSheet({ printLayout, title, busy = false, onClose, notice, footer, children }: BottomSheetProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const side = { paddingLeft: insets.left, paddingRight: insets.right };
  return <Modal transparent statusBarTranslucent navigationBarTranslucent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onClose}>
    <KeyboardAvoidingView behavior="padding" style={[styles.root, { paddingTop: insets.top }]} keyboardVerticalOffset={-insets.bottom}>
      <Pressable style={[StyleSheet.absoluteFill, styles.scrim]} accessible={false} onPress={onClose} />
      <View accessibilityViewIsModal style={[styles.panel, printLayout && styles.printPanel, side, { paddingBottom: insets.bottom }]}>
        <View style={styles.head}>
          {printLayout && <IconButton testID="sheetClose" icon="back" label="뒤로" disabled={busy} onPress={onClose} />}
          <Text accessibilityRole="header" style={[styles.title, printLayout && styles.printTitle]}>{title}</Text>
          {!printLayout && <IconButton testID="sheetClose" icon="close" label="닫기" disabled={busy} onPress={onClose} />}
        </View>
        {notice}
        <ScrollView style={styles.body} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag">{children}</ScrollView>
        {footer}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: tokens.scrim },
  panel: {
    maxHeight: '90%', backgroundColor: tokens.surface, borderTopWidth: 1, borderColor: tokens.seamHairline,
    borderTopLeftRadius: tokens.radiusBlock, borderTopRightRadius: tokens.radiusBlock,
  },
  printPanel: { width: '100%', maxWidth: 1000, alignSelf: 'center' },
  printTitle: { fontFamily: fonts ? 'NotoSerifKR' : undefined, fontSize: 26, fontWeight: '900' },
  head: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingLeft: tokens.gutter, paddingRight: 8,
    borderBottomWidth: 1, borderBottomColor: tokens.line,
  },
  title: { fontFamily: fonts ? 'Pretendard' : undefined, flex: 1, fontSize: 18, fontWeight: '700', color: tokens.ink },
  body: { flexGrow: 0 },
  content: { paddingHorizontal: tokens.gutter, paddingVertical: 12, gap: 8 },
}));
