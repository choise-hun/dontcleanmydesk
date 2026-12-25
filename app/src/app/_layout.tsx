import { DefaultTheme, Redirect, Stack, ThemeProvider, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setupPwa } from '@/pwa';
import { store } from '@/store/store';
import { useRecentLifetime } from '@/features/home/recent';
import { FontReady, usePalette } from '@/styles/usePalette';
import { useLocalFonts } from '@/styles/useLocalFonts';
import { darkTokens } from '@/styles/tokens';
import { startAutoSync } from '@/sync/sync';
import { useStackAnimation } from '@/ui/useStackAnimation';

const LEGACY_ROUTES = new Set(['legacy', 'desk', 'list', 'legacy-settings']);
const WEB_SETTINGS_ROUTES = new Set(['index', 'settings', 'login', 'capture']);
const WEB_SETTINGS_THEME = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: 'var(--bg)' } };

// 구 화면은 웹에만 남긴다(Q-50). 앱은 주소로 들어와도 홈으로 보낸다.
function isLegacyRoute(name: string) {
  return Platform.OS === 'web' && LEGACY_ROUTES.has(name);
}

export default function RootLayout() {
  useRecentLifetime();
  const fonts = useLocalFonts();
  const tokens = usePalette();
  const dark = tokens === darkTokens;
  const nativeTheme = { ...DefaultTheme, dark, colors: { ...DefaultTheme.colors, background: tokens.bg,
    card: tokens.paper, text: tokens.ink, primary: tokens.ink, border: tokens.line } };
  const pathname = usePathname();
  const animation = useStackAnimation();
  const routeName = pathname === '/' ? 'index' : pathname.slice(1);
  const isLegacy = isLegacyRoute(routeName);
  const theme = Platform.OS !== 'web' ? nativeTheme
    : WEB_SETTINGS_ROUTES.has(routeName) || routeName.startsWith('book/') ? WEB_SETTINGS_THEME : DefaultTheme;
  const [legacyWanted, setLegacyWanted] = useState(isLegacy);
  const [ready, setReady] = useState(store.ready);
  if (isLegacy && !legacyWanted) setLegacyWanted(true);

  useEffect(() => setupPwa(), []);

  useEffect(() => {
    if (!legacyWanted) return;
    let active = true;
    let stop: (() => void) | undefined;
    store.init().then(() => {
      if (!active) return;
      setReady(true);
      stop = startAutoSync();
    }).catch((error: unknown) => {
      if (active) console.warn('[legacy] 초기화 실패', error);
    });
    return () => {
      active = false;
      stop?.();
    };
  }, [legacyWanted]);

  return (
    <SafeAreaProvider>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <FontReady.Provider value={fonts}>
      <ThemeProvider value={theme}>
        <Stack
          screenOptions={{ headerShown: false, animation }}
          screenLayout={({ route, children }) => (
            Platform.OS !== 'web' && LEGACY_ROUTES.has(route.name) ? <Redirect href="/" /> : !ready && isLegacyRoute(route.name) ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#e9c99b' }}>
                <ActivityIndicator color="#7a4a26" />
              </View>
            ) : <>{children}</>
          )}
        />
      </ThemeProvider>
      </FontReady.Provider>
    </SafeAreaProvider>
  );
}
