import type { V1User } from '@/data/v1Client';
import { AUTH_KEY, type AuthStorage, storedUser } from '@/platform/authCore';

const KEY_NAME = 'dcmd.session';
const BLOB_NAME = 'dcmd.auth';

export interface TextStorage {
  get(): Promise<string | null>;
  set(value: string): Promise<void>;
  remove(): Promise<void>;
}
export interface SessionCipher {
  newKey(): Promise<string>;
  seal(text: string, key: string): Promise<string>;
  /** 키가 다르거나 값이 깨졌으면 거절한다. */
  open(sealed: string, key: string): Promise<string>;
}

/**
 * 로그인 정보. 보안 저장소는 큰 값을 거절할 수 있어 암호문은 따로 두고 키만 넣는다.
 * 메모리 값이 기준이고 저장소는 다음 실행을 위한 사본이다. 저장 실패는 앱을 막지 않는다.
 */
export function createAuthSession({ secret, blob, cipher }: { secret: TextStorage; blob: TextStorage; cipher: SessionCipher }) {
  let items: Record<string, string> = {};
  let key: string | null = null;
  let loading: Promise<void> | undefined;
  let clears = 0;
  let shown: { raw: string | null; user: V1User | null } = { raw: null, user: null };
  let tail: Promise<void> = Promise.resolve();

  /** 읽기 자체가 실패하면(기기 잠금 등) 값을 지우지 않고 거절한다. 다음 호출이 다시 읽는다. */
  function load(): Promise<void> {
    const started = clears;
    loading ??= (async () => {
      const sealed = await blob.get();
      if (sealed === null) return;
      const saved = await secret.get();
      try {
        if (saved === null) throw new Error('no_key');
        const opened = JSON.parse(await cipher.open(sealed, saved)) as Record<string, string>;
        // 읽는 사이에 로그아웃했으면 되살리지 않는다.
        if (started !== clears) return;
        items = opened;
        key = saved;
      } catch {
        if (started !== clears) return;
        items = {};
        await persist();
      }
    })().catch((error: unknown) => {
      if (started === clears) loading = undefined;
      throw error;
    });
    return loading;
  }

  // 이전 쓰기가 늦게 끝나 새 값을 덮지 않도록 차례로 쓴다. 토큰이 섞일 수 있어 오류 내용은 남기지 않는다.
  function persist(): Promise<void> {
    const text = Object.keys(items).length ? JSON.stringify(items) : null;
    tail = tail.then(async () => {
      if (text === null) return blob.remove();
      if (key === null) {
        const next = await cipher.newKey();
        await secret.set(next);
        key = next;
      }
      await blob.set(await cipher.seal(text, key));
    }).catch(() => console.warn('[auth] 로그인 정보를 기기에 저장하지 못했어요.'));
    return tail;
  }

  return {
    load,
    /** 값이 그대로면 같은 객체를 준다. 화면이 useSyncExternalStore로 읽으므로 매번 새로 만들면 끝없이 다시 그린다. */
    readUser(): V1User | null {
      const raw = items[AUTH_KEY] ?? null;
      if (raw !== shown.raw) shown = { raw, user: storedUser(raw) };
      return shown.user;
    },
    async getItem(name: string) {
      await load();
      return items[name] ?? null;
    },
    async setItem(name: string, value: string) {
      await load();
      items = { ...items, [name]: value };
      await persist();
    },
    async removeItem(name: string) {
      await load();
      if (!(name in items)) return;
      const { [name]: _, ...rest } = items;
      items = rest;
      await persist();
    },
    clear() {
      clears++;
      items = {};
      loading = Promise.resolve();
      return persist();
    },
  } satisfies AuthStorage & { load(): Promise<void>; readUser(): V1User | null };
}

// 이 기기에서만, 잠금을 푼 동안에만 읽는다.
const secret: TextStorage = {
  async get() { return (await import('expo-secure-store')).getItemAsync(KEY_NAME); },
  async set(value) {
    const store = await import('expo-secure-store');
    await store.setItemAsync(KEY_NAME, value, { keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  async remove() { await (await import('expo-secure-store')).deleteItemAsync(KEY_NAME); },
};

const kv = async () => (await import('expo-sqlite/kv-store')).default;
const blob: TextStorage = {
  async get() { return (await kv()).getItemAsync(BLOB_NAME); },
  async set(value) { await (await kv()).setItemAsync(BLOB_NAME, value); },
  async remove() { await (await kv()).removeItemAsync(BLOB_NAME); },
};

const cipher: SessionCipher = {
  async newKey() {
    const { AESEncryptionKey } = await import('expo-crypto');
    return (await AESEncryptionKey.generate()).encoded('base64');
  },
  async seal(text, key) {
    const { AESEncryptionKey, aesEncryptAsync } = await import('expo-crypto');
    const sealed = await aesEncryptAsync(new TextEncoder().encode(text), await AESEncryptionKey.import(key, 'base64'));
    return sealed.combined('base64');
  },
  async open(sealed, key) {
    const { AESEncryptionKey, aesDecryptAsync, AESSealedData } = await import('expo-crypto');
    return new TextDecoder().decode(await aesDecryptAsync(AESSealedData.fromCombined(sealed), await AESEncryptionKey.import(key, 'base64')));
  },
};

export const authSession = createAuthSession({ secret, blob, cipher });
