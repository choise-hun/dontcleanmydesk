import { createContext, useContext } from 'react';
import { DynamicColorIOS, Platform, useColorScheme } from 'react-native';

import { coverIndex, zineIndex } from '@/features/books/cover';
import { coverTints, darkCoverTints, darkTokens, type Palette, tokens } from './tokens';

export const FontReady = createContext(false);

export function usePalette() {
  return useColorScheme() === 'dark' ? darkTokens : tokens;
}

export function coverTint(palette: Palette, id: string | null) {
  if (id === 'solid-4') return palette.coverNavy;
  const zine = zineIndex(id);
  return zine >= 0 ? [palette.zine1,palette.zine2,palette.zine3,palette.zine4][zine]
    : (palette === darkTokens ? darkCoverTints : coverTints)[coverIndex(id)];
}

// 모드와 글꼴 준비 상태별로 한 번만 생성해 리렌더 때 스타일 참조를 유지한다.
export function themed<T>(make: (colors: Palette, fonts: boolean) => T) {
  const cache = new Map<string, T>();
  return function useStyles() {
    const palette = usePalette();
    const ready = useContext(FontReady);
    const key = palette.bg + ready;
    if (!cache.has(key)) cache.set(key, make(palette, ready));
    return cache.get(key)!;
  };
}

// iOS는 이미 입력된 문자열에 원래 색을 붙여 둔다. 선택·조합을 건드리지 않고
// UIKit이 같은 문자열을 새 외관의 잉크로 그리게 한다.
const dynamicInk = Platform.OS === 'ios'
  ? DynamicColorIOS({ light: tokens.ink, dark: darkTokens.ink }) : undefined;
export function inputInk(palette: Palette) {
  return dynamicInk ?? palette.ink;
}
