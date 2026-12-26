import { createAuthPort } from '@/platform/authCore';
import { authSession } from '@/platform/authSession';

/** React Native에는 globalThis.crypto가 없다. 비워 두면 SDK가 예측할 수 있는 값으로 PKCE를 plain까지 낮춘다. */
export async function fillCrypto() {
  if (globalThis.crypto?.subtle) return;
  const { digest, getRandomValues } = await import('expo-crypto');
  const subtle = { digest: (name: string, data: BufferSource) => digest(name as Parameters<typeof digest>[0], data) };
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { getRandomValues, subtle } });
}

async function openLogin(url: string, redirectTo: string) {
  const { openAuthSessionAsync } = await import('expo-web-browser');
  const result = await openAuthSessionAsync(url, redirectTo);
  return 'url' in result ? result.url : null;
}

export const authPort = createAuthPort({
  url: process.env.EXPO_PUBLIC_SUPABASE_URL,
  publishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  redirectTo: 'dontcleanmydesk://login',
  storage: authSession,
  prepare: fillCrypto,
  openLogin,
});
