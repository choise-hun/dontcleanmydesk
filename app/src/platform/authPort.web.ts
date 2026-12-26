import { AUTH_KEY, type AuthStorage, createAuthPort } from '@/platform/authCore';

// 저장소를 쓸 수 없는 브라우저에서도 이 탭의 로그인은 유지한다.
const memory = new Map<string, string>();

const storage: AuthStorage = {
  getItem(key) {
    try {
      return memory.get(key) ?? localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      localStorage.setItem(key, value);
      memory.delete(key);
    } catch {
      memory.set(key, value);
    }
  },
  removeItem(key) {
    memory.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      // 저장된 값이 없다.
    }
  },
  clear() {
    memory.clear();
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith(AUTH_KEY)) localStorage.removeItem(key);
    } catch {
      // 저장된 값이 없다.
    }
  },
};

export const readAuthItem = () => storage.getItem(AUTH_KEY) as string | null;

export const authPort = createAuthPort({
  url: process.env.EXPO_PUBLIC_SUPABASE_URL,
  publishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  redirectTo: typeof location === 'undefined' ? '' : location.origin + '/login',
  storage,
});
