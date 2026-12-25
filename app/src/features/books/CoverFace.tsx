import { Image, StyleSheet, Text, View } from 'react-native';

import { COVER_PRESET_IDS } from '@/data/notes';
import { useFileUrl } from '@/platform/media';
import { themed, usePalette, coverTint } from '@/styles/usePalette';

import art0 from '../../../assets/covers/art-0.png';
import art1 from '../../../assets/covers/art-1.png';
import art2 from '../../../assets/covers/art-2.png';
import art3 from '../../../assets/covers/art-3.png';
import { zineIndex } from './cover';

// 그림은 BookSheet.web.tsx의 Art와 같은 SVG로 만들었다.
const arts = [art0, art1, art2, art3];

interface CoverFaceProps {
  preset: string | null;
  /** 저장된 표지 이미지(idb-file:) */
  uri: string | null;
  /** 아직 저장하지 않은 표지 이미지의 경로 */
  pickedUrl?: string;
  name: string;
  issue?: string;
  caption?: string;
  recent?: boolean;
  wide?: boolean;
  small?: boolean;
}

export default function CoverFace({ preset, uri, pickedUrl, name, issue, caption, recent, wide, small }: CoverFaceProps) {
  const styles = useStyles();
  const tokens = usePalette();
  const saved = useFileUrl(pickedUrl ? null : uri);
  const url = pickedUrl ?? saved;
  const art = COVER_PRESET_IDS.findIndex((id) => id === preset);
  const zine = zineIndex(preset);
  const text = url || zine < 0 ? styles.label : zine < 2 ? styles.dark : styles.light;
  return <View style={[styles.cover, small && styles.small, { backgroundColor: coverTint(tokens, preset) }]}>
    {art >= 0 && <Image source={arts[art % 4]} tintColor={tokens.fill1Ink} resizeMode="stretch" style={[styles.fill, styles.art]} />}
    {url && <Image source={{ uri: url }} resizeMode="cover" style={styles.fill} />}
    {!small ? <>
      <Text numberOfLines={2} style={[styles.title, text]}>{name}</Text>
      <View style={styles.info}>
        <Text adjustsFontSizeToFit maxFontSizeMultiplier={1} numberOfLines={1} style={[styles.issue, wide && styles.wide, text]}><Text style={{ fontSize: 32 }}>No.</Text>{issue}</Text>
        {caption && <Text style={[styles.caption, text]}>{caption}</Text>}
        {recent && <Text style={styles.badge}>최근에 열었음</Text>}
      </View>
    </> : <View style={[styles.band, small && styles.bandSmall]}>
      <Text numberOfLines={1} style={[styles.name, small && styles.nameSmall]}>{name}</Text>
    </View>}
  </View>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  cover: {
    width: '100%', aspectRatio: 3/4, justifyContent: 'space-between', padding: 10, borderColor: tokens.ink, borderWidth: 1, boxShadow: tokens.shadowCover, borderTopLeftRadius: 0,
    borderTopRightRadius: 0, borderBottomRightRadius: 0, borderBottomLeftRadius: 0,
  },
  small: { width: 108, height: 140, aspectRatio: 108/140 },
  title: { flexShrink: 1, alignSelf: 'flex-start', fontFamily: fonts ? 'NotoSerifKR' : undefined, fontWeight: '900', fontSize: 19 },
  issue: { flexShrink: 1, fontFamily: fonts ? 'InstrumentSerif' : undefined, fontSize: 76, lineHeight: 78, letterSpacing: -3 },
  wide: { fontSize: 96, lineHeight: 98 },
  caption: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 12 },
  info: { gap: 3, flexShrink: 1 },
  badge: { fontFamily: fonts ? 'Pretendard' : undefined, alignSelf: 'flex-start', padding: 3, fontSize: 12, backgroundColor: tokens.recentBadge, color: tokens.recentInk, borderWidth: 1, borderColor: tokens.coverLight },
  dark: { color: tokens.coverDark },
  light: { color: tokens.coverLight },
  label: { color: tokens.ink, backgroundColor: tokens.paper },
  fill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  art: { opacity: 0.28 },
  band: {
    position: 'absolute', left: 0, right: 0, bottom: '17%', gap: 4, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: tokens.paper,
  },
  bandSmall: { paddingVertical: 6, paddingHorizontal: 6 },
  name: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 16, fontWeight: '700', color: tokens.ink },
  nameSmall: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 13 },
}));
