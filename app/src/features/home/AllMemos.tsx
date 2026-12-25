import { type ReactElement, type ReactNode, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Attachment, Item } from '@/data/notes';
import { NoMatches } from '@/features/collage/NotebookSpread2D';
import MemoFilterBar, { FilterToggle } from '@/features/filter/MemoFilterBar';
import { useMemoFilter } from '@/features/filter/useMemoFilter';
import { useReduceMotion } from '@/features/settings/reduceMotion';
import { themed } from '@/styles/usePalette';
import IconButton from '@/ui/IconButton';

/** 홈의 `전체 보기`. children은 이 화면 위에 뜨는 편집 화면이다(iOS는 창 위의 창을 안쪽에서만 띄울 수 있다). */
export default function AllMemos({ items, attachments, renderRow, footer, onClose, children }: {
  items: readonly Item[]; attachments: readonly Attachment[]; renderRow: (item: Item) => ReactElement;
  footer: ReactNode; onClose: () => void; children: ReactNode;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const state = useMemoFilter(items, attachments);
  const [open, setOpen] = useState(false);
  const side = { paddingLeft: insets.left, paddingRight: insets.right };

  return <Modal presentationStyle="overFullScreen" statusBarTranslucent navigationBarTranslucent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onClose}>
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={-insets.bottom} accessibilityViewIsModal
      style={[styles.root, side, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>전체 메모</Text>
        <FilterToggle open={open && items.length > 0} count={state.count} disabled={!items.length} onPress={() => setOpen(!open)} />
        <IconButton testID="allClose" icon="close" label="닫기" onPress={onClose} />
      </View>
      {open && items.length > 0 && <MemoFilterBar state={state} />}
      <View style={styles.body}>
        {!items.length ? <Text style={styles.empty}>아직 쌓인 메모가 없어요.</Text>
          : !state.matched.length ? <NoMatches onClear={state.clear} />
            : <FlatList testID="allList" data={state.matched} keyExtractor={(item) => item.id} renderItem={({ item }) => renderRow(item)}
              contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" />}
      </View>
      {footer}
    </KeyboardAvoidingView>
    {children}
  </Modal>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.bg },
  head: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingLeft: tokens.gutter, paddingRight: 8,
    borderBottomWidth: 1, borderBottomColor: tokens.line,
  },
  title: { flex: 1, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 12, fontWeight: '700', letterSpacing: 0.96, color: tokens.ink },
  body: { flex: 1 },
  list: { paddingHorizontal: tokens.gutter, paddingBottom: 20 },
  empty: { fontFamily: fonts ? 'Pretendard' : undefined, padding: tokens.gutter, fontSize: 14, lineHeight: 22, color: tokens.muted },
}));
