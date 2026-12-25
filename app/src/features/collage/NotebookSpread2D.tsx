import { memo, type Ref, useImperativeHandle, useRef, useState } from 'react';
import {
  Animated, AppState, type GestureResponderEvent, Image, Platform, StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';

import { clamp } from '@/core/random';
import { displayTitle, extractLinkCards, isValidLinkUrl, type Item, type PaperStyle, type Placement } from '@/data/notes';
import type { Point2D } from '@/desk/preview/collageLayout';
import { useReduceMotion } from '@/features/settings/reduceMotion';
import { useFileUrl } from '@/platform/media';
import { themed } from '@/styles/usePalette';
import PressBox from '@/ui/PressBox';

import { collageAlgoConfig } from './collageAlgo';
import { type Area, pieceFrame, pieceKind, toPoint } from './pieceLayout';
import { EMPTY_NOTEBOOK, type NotebookSpreadProps, useNotebookSpread } from './useNotebookSpread';

const MEDIA_LABELS = { image: '이미지', video: '동영상', music: '오디오' } as const;

function subscribeLeave(leave: () => void) {
  const subscription = AppState.addEventListener('change', (state) => { if (state !== 'active') leave(); });
  return () => subscription.remove();
}

/** 필터 결과가 0개일 때 콜라주와 목록이 함께 쓰는 안내 */
export function NoMatches({ onClear }: { onClear: () => void }) {
  const styles = useStyles();
  return <View style={styles.none}>
    <Text style={styles.empty}>조건에 맞는 메모가 없어요.</Text>
    <PressBox testID="filterClear" style={styles.textButton} onPress={onClear}><Text style={styles.textButtonText}>조건 지우기</Text></PressBox>
  </View>;
}

export interface NotebookSpreadHandle { place(item: Item): void }

interface Gesture { touch: string | number; pageX: number; pageY: number; x: number; y: number; placement: Placement; point: Point2D | null }

function Scrap({ page, item, placement, layer, area, onOpen, onMove }: {
  page: string; item: Item; placement: Placement; layer: number; area: Area;
  onOpen: (id: string) => void; onMove: (placement: Placement, point: Point2D) => void;
}) {
  const styles = useStyles();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const gesture = useRef<Gesture | null>(null);
  const [drag, setDrag] = useState<Point2D | null>(null);
  const caption = `fig. ${String(layer + 1).padStart(2, '0')} p.${page}`;
  const [failed, setFailed] = useState<string | null>(null);
  const kind = pieceKind(item.type);
  // 글 조각은 글자만 그리되, 링크 대표 이미지(FR-THM-05)와 사용자가 직접 고른 썸네일은 보인다(FR-THM-06, DEF-030).
  const source = useFileUrl(kind === 'media' || item.type === 'link' || item.thumbnailSource === 'user' ? item.thumbnailLocalUri : null);
  const image = source === failed ? null : source;
  const label = displayTitle(item);
  const url = item.sourceUrl ?? extractLinkCards(item.content)[0];
  const domain = item.type === 'link' && url && isValidLinkUrl(url) ? new URL(url).hostname : null;
  const frame = pieceFrame(item.type, drag ?? placement, area, { windowWidth, fontScale, hasImage: Boolean(image) });
  const angle = clamp(placement.rotation / 2, -collageAlgoConfig.notebookRotationDeg, collageAlgoConfig.notebookRotationDeg);

  /** 처음 닿은 손가락만 따라간다. 8 미만이면 아직 탭이다. */
  function follow({ nativeEvent }: GestureResponderEvent): Point2D | null {
    const active = gesture.current;
    const touch = active && nativeEvent.touches.find(({ identifier }) => identifier === active.touch);
    if (!active || !touch) return null;
    const dx = touch.pageX - active.pageX;
    const dy = touch.pageY - active.pageY;
    if (!active.point && Math.hypot(dx, dy) < collageAlgoConfig.tapMaxDistancePx) return null;
    active.point = toPoint(active.x + dx, active.y + dy, area);
    return active.point;
  }

  function end(save: boolean) {
    const active = gesture.current;
    gesture.current = null;
    setDrag(null);
    if (save && active?.point) onMove(active.placement, active.point);
  }

  return <View testID="scrap" style={[styles.scrapBox, {
    width: frame.width, left: frame.x - frame.width / 2, top: frame.y, zIndex: drag ? 11 : layer,
    transform: [{ translateY: '-50%' }, { rotate: `${angle}deg` }],
  }]}
    onStartShouldSetResponderCapture={({ nativeEvent }) => {
      if (nativeEvent.touches.length === 1) {
        const [{ identifier, pageX, pageY }] = nativeEvent.touches;
        gesture.current = { touch: identifier, pageX, pageY, x: frame.x, y: frame.y, placement, point: null };
      }
      return false;
    }}
    // 끌기로 넘어가면 안쪽 버튼의 누름이 취소되어 편집 화면이 열리지 않는다.
    onMoveShouldSetResponderCapture={(event) => follow(event) !== null}
    onResponderTerminationRequest={() => false}
    onResponderMove={(event) => { const point = follow(event); if (point) setDrag(point); }}
    onResponderRelease={() => end(true)} onResponderTerminate={() => end(false)}>
    <PressBox accessibilityLabel={label} style={[styles.scrap, item.type !== 'text' && styles.scrapPlain, kind === 'media' && styles.scrapMedia, drag && styles.scrapLifted]}
      onPress={() => onOpen(item.id)}>
      {(kind === 'media' || image) && <View style={[styles.preview, { height: clamp(windowWidth * 0.09, 52, 86) }]}>
        {image ? <View style={[StyleSheet.absoluteFill, item.type === 'image' && styles.photo]}>
          <Image source={{ uri: image }} onError={() => setFailed(image)} resizeMode="cover" style={StyleSheet.absoluteFill} />
          {item.type === 'image' && Platform.OS === 'ios' && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.desaturate]} />}
        </View>
          : item.type !== 'text' && item.type !== 'link' && <Text style={styles.previewText}>{MEDIA_LABELS[item.type]}</Text>}
      </View>}
      <Text style={styles.caption}>{caption}</Text>
      {domain && <Text numberOfLines={1} style={styles.domain}>{domain}</Text>}
      <Text numberOfLines={2} style={styles.scrapTitle}>{label}</Text>
    </PressBox>
  </View>;
}

/** 속지 무늬. 웹과 같은 20 모눈, 24 줄 간격이다. */
const Paper = memo(function Paper({ paper, width, height }: Area & { paper: PaperStyle }) {
  const styles = useStyles();
  if (paper === 'plain') return null;
  const gap = paper === 'grid' ? 20 : 24;
  const rows = Array.from({ length: Math.floor(height / gap) }, (_, index) => index);
  const columns = paper === 'grid' ? Array.from({ length: Math.ceil(width / gap) }, (_, index) => index) : [];
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: paper === 'grid' ? 1 : 0.52 }]}>
    {rows.map((row) => <View key={`r${row}`} style={[styles.rule, paper === 'grid' && styles.gridLine, { top: paper === 'grid' ? row * gap : (row + 1) * gap - 1 }]} />)}
    {columns.map((column) => <View key={`c${column}`} style={[styles.ruleDown, styles.gridLine, { left: column * gap }]} />)}
  </View>;
});

export default function NotebookSpread2D({ ref, issue, pages, themeId, onOpen, onClearFilter, ...props }: NotebookSpreadProps & {
  issue: string | undefined; pages: ReadonlyMap<string, string>;
  ref?: Ref<NotebookSpreadHandle>; themeId: string | null; onOpen: (id: string) => void; onClearFilter: () => void;
}) {
  const styles = useStyles();
  const { items, filter, hidden } = props;
  const wide = useWindowDimensions().width >= 960;
  const { target, visible, byId, pool, setWidth, place, shuffle, move, markOpened } = useNotebookSpread({ ...props, subscribeLeave });
  const [area, setArea] = useState<Area | null>(null);
  const [sheet, setSheet] = useState<Area>({ width: 0, height: 0 });
  const reduceMotion = useReduceMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  useImperativeHandle(ref, () => ({ place }));

  function mix() {
    shuffle();
    if (reduceMotion) return;
    opacity.setValue(0.4);
    Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
  }

  return <View testID="spread" accessibilityLabel="콜라주" style={[styles.spread, hidden && styles.hidden]}>
    <View style={styles.pageHead}>
      <Text maxFontSizeMultiplier={2} style={styles.count}>{visible.length} / {pool.length} IN VIEW · {filter ? 'FILTERED' : 'RANDOM'}</Text>
      {pool.length > 0 && <PressBox testID="shuffleBtn" accessibilityLabel="다음 장 넘기기" disabled={!target} style={styles.shuffle} onPress={mix}>
        <Text style={styles.shuffleText}>다음 장 넘기기</Text>
      </PressBox>}
    </View>
    <View style={styles.paper} onLayout={({ nativeEvent: { layout } }) => { if (layout.width > 0) setSheet({ width: layout.width, height: layout.height }); }}>
      <Paper paper={themeId === 'plain' || themeId === 'ruled' ? themeId : 'grid'} width={sheet.width} height={sheet.height} />
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.folios}>
        {(wide ? ['01', '02'] : ['01']).map(side => <View key={side} style={styles.folio}>
          <Text maxFontSizeMultiplier={2} numberOfLines={1} style={styles.imprint}>DON’T CLEAN MY DESK{issue && ` — No.${issue}`}</Text>
          <Text maxFontSizeMultiplier={2} style={styles.side}>{side}</Text>
        </View>)}
      </View>
      {wide && <View pointerEvents="none" style={styles.fold} />}
      <View style={styles.canvas} onLayout={({ nativeEvent: { layout } }) => {
        if (layout.width <= 0) return;
        setArea({ width: layout.width, height: layout.height });
        setWidth(layout.width);
      }}>
        {area && <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>
          {visible.map((placement, layer) => <Scrap key={placement.itemId} page={pages.get(placement.itemId)!} item={byId.get(placement.itemId)!} layer={layer}
            placement={placement} area={area} onMove={move} onOpen={(id) => { markOpened(id); onOpen(id); }} />)}
        </Animated.View>}
        {!items.length && <View pointerEvents="none" style={styles.center}><Text style={styles.empty}>{EMPTY_NOTEBOOK}</Text></View>}
        {filter && !pool.length && <NoMatches onClear={onClearFilter} />}
      </View>
    </View>
    <View pointerEvents="none" style={styles.seam}><View style={styles.seamDash} /></View>
    <View pointerEvents="none" style={styles.pageEdge} />
  </View>;
}

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });
const useStyles = themed((tokens, fonts) => StyleSheet.create({
  spread: {
    flex: 1, backgroundColor: tokens.paper, borderWidth: 1, borderColor: tokens.seamHairline, boxShadow: tokens.shadowCover, overflow: 'hidden',
    borderTopLeftRadius: 0, borderTopRightRadius: 0, borderBottomRightRadius: 0, borderBottomLeftRadius: 0,
  },
  hidden: { display: 'none' },
  // 한쪽 변만 점선으로 그리면 플랫폼마다 달라서 점선 상자의 왼쪽 변만 보인다.
  seam: { position: 'absolute', top: 5, bottom: 5, left: 16, width: 1, overflow: 'hidden' },
  seamDash: { position: 'absolute', top: -2, bottom: -2, left: 0, width: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: tokens.seamHairline },
  pageEdge: { position: 'absolute', top: 5, bottom: 5, right: 3, width: 1, backgroundColor: tokens.seamHairline },
  pageHead: {
    minHeight: 46, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', columnGap: 4, paddingLeft: 26, paddingRight: 12,
    borderBottomWidth: 1, borderBottomColor: tokens.line,
  },
  // 큰 글자에서는 섞기 버튼이 다음 줄로 내려간다.
  count: { flexGrow: 1, flexShrink: 1, fontFamily: mono, fontSize: 12, fontWeight: '700', color: tokens.muted },
  shuffle: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, backgroundColor: tokens.fill1Solid },
  shuffleText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 12, fontWeight: '700', color: tokens.fill1Ink },
  paper: { flex: 1, paddingHorizontal: 18, paddingBottom: 58 },
  rule: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: tokens.line },
  gridLine: { backgroundColor: tokens.grid },
  ruleDown: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: tokens.line },
  // iOS의 grayscale 필터는 RN 기본(Stable) 빌드에서 꺼져 있어, 채도 없는 판을 saturation으로 겹쳐 흑백을 만든다. 회전한 가장자리에 판이 비치므로 조각 바탕색을 쓴다.
  photo: Platform.OS === 'ios' ? { isolation: 'isolate' } : { filter: [{ grayscale: 1 }] },
  desaturate: { backgroundColor: tokens.surface, mixBlendMode: 'saturation' },
  folios: { position: 'absolute', left: 0, right: 0, bottom: 12, flexDirection: 'row' },
  folio: { flex: 1, marginHorizontal: 18, paddingTop: 4, borderTopWidth: 1, borderTopColor: tokens.line, flexDirection: 'row', alignItems: 'center' },
  imprint: { flex: 1, fontFamily: mono, fontSize: 12, color: tokens.muted },
  side: { marginRight: 56, fontFamily: mono, fontSize: 14, fontWeight: '700', color: tokens.ink },
  fold: { position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, backgroundColor: tokens.muted },
  caption: { fontFamily: mono, fontSize: 12, lineHeight: 16, color: tokens.ink },
  canvas: { flex: 1 },
  scrapBox: { position: 'absolute' },
  scrap: {
    minHeight: 44, gap: 4, paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: tokens.seamHairline, borderRadius: tokens.radiusCard,
    backgroundColor: tokens.cream, boxShadow: tokens.shadowAmbient,
  },
  scrapPlain: { backgroundColor: tokens.surface },
  scrapMedia: { paddingTop: 6, paddingHorizontal: 6, paddingBottom: 10 },
  scrapLifted: { boxShadow: tokens.shadowLift },
  scrapTitle: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 12, lineHeight: 17, color: tokens.ink },
  domain: { fontFamily: mono, fontSize: 12, color: tokens.muted },
  preview: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: tokens.surface2 },
  previewText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 12, color: tokens.ink },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 16 },
  // 검색 중에는 아래쪽이 키보드에 가리므로 위에 붙인다.
  none: { alignItems: 'center', paddingTop: 24, paddingHorizontal: 16 },
  empty: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, lineHeight: 22, textAlign: 'center', color: tokens.muted },
  textButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  textButtonText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '700', color: tokens.ink },
}));
