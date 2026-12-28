import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { themed } from '@/styles/usePalette';
import IconButton from '@/ui/IconButton';
import PressBox from '@/ui/PressBox';

/** 설정·로그인의 공통 틀. SettingsScreen.web.tsx의 네이티브 짝. */
export function SettingsScreen({ title, back, children }: { title: string; back: '/' | '/settings'; children: ReactNode }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return <KeyboardAvoidingView behavior="padding"
    style={[styles.root, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
    <View style={styles.header}>
      <IconButton testID="settingsBack" icon="back" label={back === '/' ? '홈으로 돌아가기' : '설정으로 돌아가기'}
        onPress={() => router.dismissTo(back)} />
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={styles.title}>{title}</Text>
    </View>
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(24, insets.bottom) }]}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">{children}</ScrollView>
  </KeyboardAvoidingView>;
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.card}>
    {title && <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text>}
    {children}
  </View>;
}

export function Note({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.note}>{children}</Text>;
}

export function ErrorText({ testID, children }: { testID?: string; children: string }) {
  const styles = useStyles();
  return <Text testID={testID} accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{children}</Text>;
}

export function Action({ label, testID, busy, disabled = busy, kind = 'plain', onPress }: {
  label: string; testID: string; busy?: boolean; disabled?: boolean; kind?: 'plain' | 'primary' | 'text'; onPress: () => void;
}) {
  const styles = useStyles();
  return <PressBox testID={testID} disabled={disabled} accessibilityState={{ busy, disabled }} onPress={onPress}
    style={[styles.action, kind === 'primary' && styles.primary, kind === 'text' && styles.textAction, disabled && kind !== 'text' && styles.off]}>
    <Text style={[styles.actionText, kind === 'primary' && styles.primaryText, disabled && styles.offText]}>{label}</Text>
  </PressBox>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.bg },
  header: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: tokens.line,
  },
  title: {
    flex: 1, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 12, fontWeight: '700', letterSpacing: 0.96,
    color: tokens.ink,
  },
  content: { gap: 12, paddingTop: 12, paddingHorizontal: tokens.gutter },
  card: {
    gap: 10, padding: 16, borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusCard, backgroundColor: tokens.surface,
  },
  cardTitle: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 16, fontWeight: '700', color: tokens.ink },
  note: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, lineHeight: 21, color: tokens.muted },
  error: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, lineHeight: 21, color: tokens.bad },
  // 한 줄에 놓은 두 버튼의 높이를 맞춘다.
  action: {
    flexGrow: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 12,
    borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusBlock, backgroundColor: tokens.surface,
  },
  actionText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, textAlign: 'center', color: tokens.ink },
  primary: { minHeight: 48, borderColor: tokens.fill1Solid, backgroundColor: tokens.fill1Solid },
  primaryText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 17, fontWeight: '700', color: tokens.fill1Ink },
  textAction: { borderColor: 'transparent', backgroundColor: 'transparent' },
  off: { borderColor: tokens.line, backgroundColor: tokens.surface2 },
  offText: { color: tokens.muted },
}));
