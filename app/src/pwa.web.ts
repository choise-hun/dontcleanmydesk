// 웹 수집 보완: PWA 설치(매니페스트 + 서비스 워커). 설치하면 안드로이드 공유 시트(share_target)에도 뜬다.
import { notes, NOTES_SYNC_CHANNEL } from '@/data/notes';
import { syncEngine } from '@/data/syncEngine';
import { startMotionPreference } from '@/features/settings/reduceMotion.web';
import { AUTH_KEY, storedUser } from '@/platform/authCore';
import { readAuthItem } from '@/platform/authPort.web';

const SYNC_AUTH_LOCK = 'collage-sync-auth';

// 구 화면(어질러진 방)의 저장소. 화면을 없애면서 남은 자료도 지운다(2026-12-31 사용자 결정).
// 구버전 탭이 열려 있으면 그 탭이 닫힌 뒤 브라우저가 지운다. 기다리지 않으므로 앱 시작을 막지 않는다.
function dropLegacyDb() {
  try {
    indexedDB.deleteDatabase('messy-room');
  } catch {
    // 저장소를 쓸 수 없는 브라우저는 홈이 따로 알린다.
  }
}

export function setupPwa() {
  if (typeof document === 'undefined') return;
  dropLegacyDb();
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
        if (event.key === AUTH_KEY && event.storageArea === localStorage) listener();
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    },
    withSyncLock(signal, work) {
      return navigator.locks ? navigator.locks.request('collage-sync-write', { signal }, work) : work();
    },
    withAuthLock(signal, work) {
      return navigator.locks ? navigator.locks.request(SYNC_AUTH_LOCK, { signal }, work) : work();
    },
    readUser: () => storedUser(readAuthItem()),
  });
  return () => {
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisible);
    channel?.close();
    stopSync();
    stopMotion();
  };
}
