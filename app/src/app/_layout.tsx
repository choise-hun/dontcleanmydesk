import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { setupPwa } from '@/pwa';
import { useRecentLifetime } from '@/features/home/recent';
import { FontReady, usePalette } from '@/styles/usePalette';
import { useLocalFonts } from '@/styles/useLocalFonts';
import { darkTokens } from '@/styles/tokens';
import { useStackAnimation } from '@/ui/useStackAnimation';

const WEB_THEME = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: 'var(--bg)' } };

export default function RootLayout() {
  useRecentLifetime();
  const fonts = useLocalFonts();
  const tokens = usePalette();
  const dark = tokens === darkTokens;
  const nativeTheme = { ...DefaultTheme, dark, colors: { ...DefaultTheme.colors, background: tokens.bg,
    card: tokens.paper, text: tokens.ink, primary: tokens.ink, border: tokens.line } };
  const animation = useStackAnimation();
  const theme = Platform.OS === 'web' ? WEB_THEME : nativeTheme;

  useEffect(() => setupPwa(), []);

  return (
    <SafeAreaProvider>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <FontReady.Provider value={fonts}>
      <ThemeProvider value={theme}>
        <Stack screenOptions={{ headerShown: false, animation }} />
      </ThemeProvider>
      </FontReady.Provider>
    </SafeAreaProvider>
  );
}
