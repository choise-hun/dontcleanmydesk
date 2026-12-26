// pwa.web.ts의 네이티브 짝. 앱에는 PWA가 없고 동기화 신호와 움직임 설정만 잇는다.
import { addNetworkStateListener } from 'expo-network';
import { AppState } from 'react-native';

import { clearBackups } from '@/data/exportFile';
import { syncEngine } from '@/data/syncEngine';
import { startMotionPreference } from '@/features/settings/reduceMotion';
import { authSession } from '@/platform/authSession';

/** 읽지 못했으면(기기 잠금 등) 다음 신호에서 다시 시도한다. */
const loadSession = () => authSession.load().catch(() => undefined);

let authTail: Promise<unknown> = Promise.resolve();

export function setupPwa() {
  void clearBackups();
  const stopMotion = startMotionPreference();
  const stopSync = syncEngine.start({
    subscribeFocus(listener) {
      let active = true;
      const wake = () => { void loadSession().then(() => { if (active) listener(); }); };
      wake();
      const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') wake(); });
      return () => {
        active = false;
        subscription.remove();
      };
    },
    subscribeOnline(listener) {
      // 오프라인으로 켜지면 처음 받는 신호가 곧 복구다.
      let connected = false;
      const subscription = addNetworkStateListener(({ isConnected = false }) => {
        if (isConnected && !connected) listener();
        connected = isConnected;
      });
      return () => subscription.remove();
    },
    // 웹의 navigator.locks 자리. 토큰 갱신과 로그아웃·로그인이 겹치면 끝난 세션이 되살아날 수 있다.
    withAuthLock(signal, work) {
      const next = authTail.then(() => {
        signal.throwIfAborted();
        return work();
      });
      authTail = next.catch(() => undefined);
      return next;
    },
    readUser: authSession.readUser,
  });
  return () => {
    stopSync();
    stopMotion();
  };
}
