import { Image, Platform, StyleSheet, Text, View } from 'react-native';

import { COVER_PRESET_IDS } from '@/data/notes';
import { useFileUrl } from '@/platform/media';
import { coverTints, tokens } from '@/styles/tokens';

import art0 from '../../../assets/covers/art-0.png';
import art1 from '../../../assets/covers/art-1.png';
import art2 from '../../../assets/covers/art-2.png';
import art3 from '../../../assets/covers/art-3.png';
import { coverIndex } from './cover';

// 그림은 BookSheet.web.tsx의 Art와 같은 SVG로 만들었다.
const arts = [art0, art1, art2, art3];
const [topLeft, topRight, bottomRight, bottomLeft] = tokens.radiusCover.split(' ').map(parseFloat);

interface CoverFaceProps {
  preset: string | null;
  /** 저장된 표지 이미지(idb-file:) */
  uri: string | null;
  /** 아직 저장하지 않은 표지 이미지의 경로 */
  pickedUrl?: string;
  name: string;
  count?: number;
  small?: boolean;
}

export default function CoverFace({ preset, uri, pickedUrl, name, count, small }: CoverFaceProps) {
  const saved = useFileUrl(pickedUrl ? null : uri);
  const url = pickedUrl ?? saved;
  const art = COVER_PRESET_IDS.findIndex((id) => id === preset);
  return <View style={[styles.cover, small && styles.small, { backgroundColor: coverTints[coverIndex(preset)] }]}>
    {art >= 0 && <Image source={arts[art % 4]} tintColor={tokens.fill1Ink} resizeMode="stretch" style={[styles.fill, styles.art]} />}
    {url && <Image source={{ uri: url }} resizeMode="cover" style={styles.fill} />}
    <View style={[styles.band, small && styles.bandSmall]}>
      <Text numberOfLines={1} style={[styles.name, small && styles.nameSmall]}>{name}</Text>
      {count !== undefined && <Text numberOfLines={1} style={styles.count}>{count} MEMOS</Text>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  cover: {
    width: 180, height: 232, overflow: 'hidden', boxShadow: tokens.shadowCover, borderTopLeftRadius: topLeft,
    borderTopRightRadius: topRight, borderBottomRightRadius: bottomRight, borderBottomLeftRadius: bottomLeft,
  },
  small: { width: 108, height: 140 },
  fill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  art: { opacity: 0.28 },
  band: {
    position: 'absolute', left: 0, right: 0, bottom: '17%', gap: 4, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: tokens.paper,
  },
  bandSmall: { paddingVertical: 6, paddingHorizontal: 6 },
  name: { fontSize: 16, fontWeight: '700', color: tokens.ink },
  nameSmall: { fontSize: 13 },
  count: {
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 12, letterSpacing: 0.96, color: tokens.muted,
  },
});
