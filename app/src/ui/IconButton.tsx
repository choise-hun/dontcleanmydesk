import { Image, StyleSheet } from 'react-native';

import { tokens } from '@/styles/tokens';
import PressBox from '@/ui/PressBox';

import close from '../../assets/icons/close.png';
import more from '../../assets/icons/more.png';
import paperclip from '../../assets/icons/paperclip.png';
import plus from '../../assets/icons/plus.png';

// 그림은 IconButton.web.tsx의 SVG 경로로 만들었다.
const icons = { close, more, paperclip, plus };

interface IconButtonProps { icon: keyof typeof icons; label: string; testID?: string; disabled?: boolean; onPress: () => void }

export default function IconButton({ icon, label, disabled, ...props }: IconButtonProps) {
  return <PressBox {...props} accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} style={styles.box}>
    <Image source={icons[icon]} style={styles.icon} tintColor={disabled ? tokens.muted : tokens.ink} />
  </PressBox>;
}

const styles = StyleSheet.create({
  box: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 22, height: 22 },
});
