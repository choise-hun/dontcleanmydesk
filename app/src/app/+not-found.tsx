import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Action, Card, Note } from '@/features/settings/SettingsScreen';
import { themed } from '@/styles/usePalette';

export default function NotFound() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return <View testID="notFound" style={[styles.root, { paddingTop: insets.top + 12, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}>
    <Card title="페이지를 찾을 수 없어요">
      <Note>주소가 바뀌었거나 없어진 페이지예요.</Note>
      <Action testID="notFoundHome" kind="primary" label="홈으로 가기" onPress={() => router.replace('/')} />
    </Card>
  </View>;
}

const useStyles = themed((tokens) => StyleSheet.create({ root: { flex: 1, backgroundColor: tokens.bg } }));
