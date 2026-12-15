import { DefaultTheme, Stack, ThemeProvider, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setupPwa } from '@/pwa';
import { store } from '@/store/store';
import { startAutoSync } from '@/sync/sync';

const LEGACY_ROUTES = new Set(['legacy', 'desk', 'list', 'legacy-settings']);
const WEB_SETTINGS_ROUTES = new Set(['index', 'settings', 'login', 'capture']);
const WEB_SETTINGS_THEME = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: 'var(--bg)' } };

function isLegacyRoute(name: string) {
  return LEGACY_ROUTES.has(name) || (Platform.OS !== 'web' && (name === 'index' || name === 'settings'));
}

export default function RootLayout() {
  const pathname = usePathname();
  const routeName = pathname === '/' ? 'index' : pathname.slice(1);
  const isLegacy = isLegacyRoute(routeName);
  const theme = Platform.OS === 'web' && (WEB_SETTINGS_ROUTES.has(routeName) || routeName.startsWith('book/'))
    ? WEB_SETTINGS_THEME
    : DefaultTheme;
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
      <StatusBar style="dark" />
      <ThemeProvider value={theme}>
        <Stack
          screenOptions={{ headerShown: false, animation: 'fade' }}
          screenLayout={({ route, children }) => (
            !ready && isLegacyRoute(route.name) ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#e9c99b' }}>
                <ActivityIndicator color="#7a4a26" />
              </View>
            ) : <>{children}</>
          )}
        />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
