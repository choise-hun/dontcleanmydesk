import { useState } from 'react';
import { Pressable, type PressableProps, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';

import { tokens } from '@/styles/tokens';

interface PressBoxProps extends Omit<PressableProps, 'style' | 'onFocus' | 'onBlur'> { style?: StyleProp<ViewStyle> }

/** 앱 버튼의 공통 바탕. 외부 키보드 포커스를 웹과 같은 2px 먹색 외곽선으로, 누름을 Android 물결로 보인다(S-23). */
export default function PressBox({ style, ...props }: PressBoxProps) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" android_ripple={{ color: tokens.selectLine }} {...props}
    style={[style, focused && styles.focused]} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />;
}

const styles = StyleSheet.create({
  focused: { outlineWidth: 2, outlineStyle: 'solid', outlineColor: tokens.ink, outlineOffset: 2 },
});
