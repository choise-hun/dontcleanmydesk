import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setupPwa } from '@/pwa';
import { store } from '@/store/store';
import { startAutoSync } from '@/sync/sync';

const LEGACY_ROUTES = new Set(['legacy', 'desk', 'list', 'settings']);

function isLegacyRoute(name: string) {
  return LEGACY_ROUTES.has(name) || (Platform.OS !== 'web' && name === 'index');
}

export default function RootLayout() {
  const pathname = usePathname();
  const isLegacy = isLegacyRoute(pathname === '/' ? 'index' : pathname.slice(1));
  const [legacyWanted, setLegacyWanted] = useState(isLegacy);
  const [ready, setReady] = useState(store.ready);
  if (isLegacy && !legacyWanted) setLegacyWanted(true);

  useEffect(() => { setupPwa(); }, []);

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
    </SafeAreaProvider>
  );
}
