import { type ComponentRef, useEffect, useRef } from 'react';
import { AccessibilityInfo, Image, Keyboard, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { inputInk, themed, usePalette } from '@/styles/usePalette';
import IconButton from '@/ui/IconButton';
import PressBox from '@/ui/PressBox';

import search from '../../../assets/icons/search.png';
import { filterConfig, MEMO_TYPE_LABELS, toggled } from './memoFilter';
import type { MemoFilterState } from './useMemoFilter';

export function FilterToggle({ open, count, disabled, onPress }: { open: boolean; count: number; disabled: boolean; onPress: () => void }) {
  const styles = useStyles();
  return <View>
    <IconButton testID="filterToggle" icon="search" label={count ? `검색·필터, ${count}개 적용` : '검색·필터'} expanded={open} disabled={disabled} onPress={onPress} />
    {count > 0 && <View pointerEvents="none" style={styles.badge}><Text accessible={false} maxFontSizeMultiplier={1.2} style={styles.badgeText}>{count}</Text></View>}
  </View>;
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const styles = useStyles();
  return <PressBox testID="filterChip" accessibilityState={{ selected: on }} style={[styles.chip, on && styles.chipOn]}
    // 키보드가 고른 결과를 가리지 않게 내린다.
    onPress={() => { Keyboard.dismiss(); onPress(); }}>
    <Text numberOfLines={1} style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
  </PressBox>;
}

/** 웹 MemoFilterBar의 네이티브 짝. 칩 줄은 밀어서 넘긴다. */
export default function MemoFilterBar({ state }: { state: MemoFilterState }) {
  const styles = useStyles();
  const tokens = usePalette();
  const { filter, types, tags, count, matched, change } = state;
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const status = count ? `${matched.length}개 찾음` : '';
  useEffect(() => {
    // Android는 accessibilityLiveRegion이 읽어 준다.
    if (status && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(status);
  }, [status]);

  return <View accessibilityLabel="메모 검색·필터" style={styles.bar}>
    <View style={styles.searchRow}>
      <Image source={search} tintColor={tokens.muted} style={styles.searchIcon} />
      <TextInput ref={input} testID="filterSearch" autoFocus accessibilityLabel="메모 검색" placeholder="메모·태그 검색" placeholderTextColor={tokens.muted}
        selectionColor={tokens.ink} returnKeyType="search" autoCorrect={false} autoCapitalize="none" maxLength={filterConfig.queryMaxLength}
        style={styles.input} value={filter.query} onChangeText={(query) => change({ ...filter, query })} />
      <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text>
      {!!filter.query && <IconButton icon="close" label="검색어 지우기" onPress={() => { change({ ...filter, query: '' }); input.current?.focus(); }} />}
    </View>
    {types.length + tags.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      style={styles.rail} contentContainerStyle={styles.chips}>
      <Chip label="전체" on={!filter.types.length && !filter.tags.length} onPress={() => change({ ...filter, types: [], tags: [] })} />
      {MEMO_TYPE_LABELS.filter(({ type }) => types.includes(type)).map(({ type, label }) =>
        <Chip key={type} label={label} on={filter.types.includes(type)} onPress={() => change({ ...filter, types: toggled(filter.types, type) })} />)}
      {tags.map((tag) => <Chip key={`#${tag}`} label={`#${tag}`} on={filter.tags.includes(tag)}
        onPress={() => change({ ...filter, tags: toggled(filter.tags, tag) })} />)}
    </ScrollView>}
  </View>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  bar: { gap: 8, paddingVertical: 8, paddingHorizontal: tokens.gutter, borderBottomWidth: 1, borderBottomColor: tokens.line },
  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 10, borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusBlock,
  },
  searchIcon: { width: 20, height: 20 },
  input: { fontFamily: fonts ? 'Pretendard' : undefined, flex: 1, minHeight: 44, paddingVertical: 0, fontSize: 16, color: inputInk(tokens) },
  status: { fontFamily: fonts ? 'Pretendard' : undefined, paddingRight: 10, fontSize: 12, color: tokens.muted },
  // 칩은 화면 끝까지 밀리고, 첫 칩만 검색 칸에 맞춘다.
  rail: { flexGrow: 0, marginHorizontal: -tokens.gutter },
  chips: { gap: 8, paddingHorizontal: tokens.gutter },
  chip: {
    minWidth: 44, maxWidth: 180, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16,
    borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusPill,
  },
  chipOn: { backgroundColor: tokens.selectBg, borderColor: tokens.selectLine },
  chipText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 13, color: tokens.ink },
  chipTextOn: { fontWeight: '700' },
  badge: {
    position: 'absolute', top: 2, right: 0, minWidth: 18, alignItems: 'center', paddingHorizontal: 4, borderRadius: tokens.radiusPill, backgroundColor: tokens.ink,
  },
  badgeText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 12, lineHeight: 18, color: tokens.paper },
}));
