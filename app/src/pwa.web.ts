// 웹 수집 보완: PWA 설치(매니페스트 + 서비스 워커). 설치하면 안드로이드 공유 시트(share_target)에도 뜬다.
import { notes, NOTES_SYNC_CHANNEL } from '@/data/notes';
import { syncEngine } from '@/data/syncEngine';
import type { V1User } from '@/data/v1Client';
import { startMotionPreference } from '@/features/settings/reduceMotion.web';

const SYNC_USER = 'collage-sync-user';
const SYNC_AUTH_LOCK = 'collage-sync-auth';

export function setupPwa() {
  if (typeof document === 'undefined') return;
  if (!document.querySelector('link[rel="manifest"]')) {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = '/manifest.webmanifest';
    document.head.appendChild(link);
  }
  // D-P1: 프로덕션 빌드(expo export)에서만 등록한다. 개발 서버는 오래된 번들 캐시를 막기 위해 제외.
  if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  let channel: BroadcastChannel | undefined;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(NOTES_SYNC_CHANNEL);
      channel.onmessage = () => {
        void notes.reload().catch(() => {});
      };
    } catch {
      channel = undefined;
    }
  }
  const onFocus = () => {
    void notes.reload().catch(() => {});
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') onFocus();
  };
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisible);
  const stopMotion = startMotionPreference();
  const stopSync = syncEngine.start({
    subscribeFocus(listener) {
      const onVisible = () => { if (document.visibilityState === 'visible') listener(); };
      window.addEventListener('focus', listener);
      document.addEventListener('visibilitychange', onVisible);
      return () => {
        window.removeEventListener('focus', listener);
        document.removeEventListener('visibilitychange', onVisible);
      };
    },
    subscribeOnline(listener) {
      window.addEventListener('online', listener);
      return () => window.removeEventListener('online', listener);
    },
    subscribeSignOut(listener) {
      const onStorage = (event: StorageEvent) => {
        if (event.key === SYNC_USER && event.newValue === null && event.storageArea === localStorage) listener();
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    },
    withAuthCookies(signal, work) {
      return navigator.locks ? navigator.locks.request(SYNC_AUTH_LOCK, { signal }, work) : work();
    },
    readUser() {
      try {
        const user = JSON.parse(localStorage.getItem(SYNC_USER) ?? 'null') as V1User | null;
        return user && typeof user.id === 'string' && typeof user.email === 'string' ? user : null;
      } catch {
        return null;
      }
    },
    writeUser(user) {
      try {
        if (user) localStorage.setItem(SYNC_USER, JSON.stringify(user));
        else localStorage.removeItem(SYNC_USER);
      } catch {
        // The in-memory session still works when preference storage is unavailable.
      }
    },
  });
  return () => {
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisible);
    channel?.close();
    stopSync();
    stopMotion();
  };
}
