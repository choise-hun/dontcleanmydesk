import { Image, StyleSheet } from 'react-native';

import { tokens } from '@/styles/tokens';
import PressBox from '@/ui/PressBox';

import bold from '../../assets/icons/bold.png';
import close from '../../assets/icons/close.png';
import italic from '../../assets/icons/italic.png';
import link from '../../assets/icons/link.png';
import more from '../../assets/icons/more.png';
import ol from '../../assets/icons/ol.png';
import paperclip from '../../assets/icons/paperclip.png';
import plus from '../../assets/icons/plus.png';
import ul from '../../assets/icons/ul.png';

// 그림은 IconButton.web.tsx와 MemoEditor.web.tsx 서식 도구의 SVG 경로로 만들었다.
const icons = { bold, close, italic, link, more, ol, paperclip, plus, ul };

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
