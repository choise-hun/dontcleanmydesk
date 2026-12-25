import { StyleSheet, Text } from 'react-native';

import { themed } from '@/styles/usePalette';
import PressBox from '@/ui/PressBox';

interface MenuRowProps { label: string; testID?: string; disabled?: boolean; checked?: boolean; onPress: () => void }

/** 하단 시트 안의 한 줄. checked를 주면 여럿 중 하나를 고르는 줄이 된다. */
export default function MenuRow({ label, testID, disabled, checked, onPress }: MenuRowProps) {
  const styles = useStyles();
  return <PressBox testID={testID} accessibilityRole={checked === undefined ? 'button' : 'radio'} accessibilityState={{ disabled, checked }}
    disabled={disabled} style={[styles.row, checked && styles.on]} onPress={onPress}>
    <Text style={[styles.text, checked && styles.textOn, disabled && styles.textOff]}>{label}</Text>
  </PressBox>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  row: { minHeight: 48, justifyContent: 'center' },
  on: { backgroundColor: tokens.selectBg },
  text: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 15, color: tokens.ink },
  textOn: { fontWeight: '700' },
  textOff: { color: tokens.muted },
}));
