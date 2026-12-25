import { Image, StyleSheet } from 'react-native';

import { themed, usePalette } from '@/styles/usePalette';
import PressBox from '@/ui/PressBox';

import back from '../../assets/icons/back.png';
import bold from '../../assets/icons/bold.png';
import close from '../../assets/icons/close.png';
import grid from '../../assets/icons/grid.png';
import italic from '../../assets/icons/italic.png';
import link from '../../assets/icons/link.png';
import list from '../../assets/icons/list.png';
import more from '../../assets/icons/more.png';
import ol from '../../assets/icons/ol.png';
import paperclip from '../../assets/icons/paperclip.png';
import plus from '../../assets/icons/plus.png';
import search from '../../assets/icons/search.png';
import ul from '../../assets/icons/ul.png';

// 그림은 IconButton.web.tsx와 MemoEditor.web.tsx 서식 도구의 SVG 경로로 만들었다.
const icons = { back, bold, close, grid, italic, link, list, more, ol, paperclip, plus, search, ul };

interface IconButtonProps {
  icon: keyof typeof icons; label: string; testID?: string; disabled?: boolean; onPress: () => void;
  /** 펼치는 버튼이면 지금 펼쳐졌는지 */
  expanded?: boolean;
}

export default function IconButton({ icon, label, disabled, expanded, ...props }: IconButtonProps) {
  const styles = useStyles();
  const tokens = usePalette();
  return <PressBox {...props} accessibilityLabel={label} accessibilityState={{ disabled, expanded }} disabled={disabled}
    style={[styles.box, expanded && styles.expanded]}>
    <Image source={icons[icon]} style={styles.icon} tintColor={disabled ? tokens.muted : tokens.ink} />
  </PressBox>;
}

const useStyles = themed((tokens) => StyleSheet.create({
  box: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  expanded: { backgroundColor: tokens.surface2 },
  icon: { width: 22, height: 22 },
}));
