import type { V1User } from '@/data/v1Client';

const KEY = 'dcmd.session';

export interface SecretStorage {
  get(): Promise<string | null>;
  set(value: string): Promise<void>;
  remove(): Promise<void>;
}
interface Stored { user: V1User; refreshToken: string }

function parse(raw: string): Stored | null {
  try {
    const { user, refreshToken } = JSON.parse(raw) as Stored;
    return typeof user.id === 'string' && typeof user.email === 'string' && typeof refreshToken === 'string'
      ? { user: { id: user.id, email: user.email }, refreshToken } : null;
  } catch {
    return null;
  }
}

/** 로그인 정보. 메모리 값이 기준이고 보안 저장소는 다음 실행을 위한 사본이다. 저장 실패는 앱을 막지 않는다. */
export function createAuthSession(storage: SecretStorage) {
  let user: V1User | null = null;
  let token: string | null = null;
  let touched = false;
  let tail: Promise<void> = Promise.resolve();

  // 이전 쓰기가 늦게 끝나 새 토큰을 덮지 않도록 차례로 쓴다. 토큰이 섞일 수 있어 오류 내용은 남기지 않는다.
  function persist(): Promise<void> {
    touched = true;
    const value = user && token ? JSON.stringify({ user, refreshToken: token } satisfies Stored) : null;
    tail = tail.then(() => value ? storage.set(value) : storage.remove())
      .catch(() => console.warn('[auth] 로그인 정보를 기기에 저장하지 못했어요.'));
    return tail;
  }

  return {
    /** iOS는 앱을 지워도 키체인 값이 남는다. 함께 지워지는 로컬 자료의 계정과 다르면 버린다. */
    async load(localUserId: string | null) {
      const raw = await storage.get();
      if (raw === null || touched) return;
      const saved = parse(raw);
      if (!saved || saved.user.id !== localUserId) {
        await persist();
        return;
      }
      user = saved.user;
      token = saved.refreshToken;
    },
    readUser: () => user,
    writeUser(next: V1User | null) {
      user = next;
      return persist();
    },
    readToken: () => token,
    saveToken(next: string | null) {
      token = next;
      return persist();
    },
  };
}

// 이 기기에서만, 잠금을 푼 동안에만 읽는다.
const secureStorage: SecretStorage = {
  async get() { return (await import('expo-secure-store')).getItemAsync(KEY); },
  async set(value) {
    const store = await import('expo-secure-store');
    await store.setItemAsync(KEY, value, { keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  async remove() { await (await import('expo-secure-store')).deleteItemAsync(KEY); },
};

export const authSession = createAuthSession(secureStorage);
