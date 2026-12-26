import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { syncEngine, useSyncStatus } from '@/data/syncEngine';

import { authMessage, CHECK_FIELDS } from './authMessage';

type Mode = 'login' | 'register' | 'forgot' | 'registerSent' | 'resetSent' | 'newPassword';

const TITLES: Record<Mode, string> = {
  login: '로그인', register: '계정 만들기', forgot: '비밀번호 찾기', registerSent: '메일 확인', resetSent: '메일 확인', newPassword: '새 비밀번호',
};
const SUBMITS: Partial<Record<Mode, string>> = { login: '로그인', register: '계정 만들기', forgot: '링크 보내기', newPassword: '저장' };
const SENT_HINTS: Partial<Record<Mode, string>> = {
  registerSent: '메일이 오지 않으면 이미 가입한 주소일 수 있어요.',
  resetSent: '메일이 오지 않으면 가입하지 않은 주소일 수 있어요.',
};

/** 로그인 화면의 상태. 웹과 앱은 그리는 방법만 다르다. place는 메일 링크를 열 곳이다. */
export function useLoginFlow(mismatch: string, place: '브라우저' | '기기') {
  const router = useRouter();
  const link = useLocalSearchParams<{ code?: string; error?: string }>();
  const linked = link.error ? '/login?error=1' : link.code ? '/login?code=' + encodeURIComponent(link.code) : null;
  const [mode, setMode] = useState<Mode>('login');
  const [returning, setReturning] = useState(linked !== null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const account = useSyncStatus().user?.email ?? '';
  const request = useRef<AbortController | null>(null);

  // 화면을 떠나면 요청을 취소한다.
  useFocusEffect(useCallback(() => {
    setBusy(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, []));

  // 메일 링크로 돌아왔다. 주소에서 code를 먼저 지운다. 교환은 한 번뿐이라 화면을 떠나도 취소하지 않는다.
  useEffect(() => {
    if (!linked) return;
    request.current?.abort();
    request.current = null;
    // 첫 화면이면 라우터가 이 effect 뒤에 처음 주소를 다시 쓴다. 그다음에 지워야 주소창에서도 사라진다.
    setTimeout(() => router.setParams({ code: undefined, error: undefined, error_code: undefined, error_description: undefined, sb: undefined }));
    void (async () => {
      setReturning(true);
      setBusy(false);
      setError('');
      try {
        const recovery = await syncEngine.completeSignIn(linked);
        if (recovery) setMode('newPassword');
        else router.dismissTo('/settings');
      } catch (cause) {
        setMode('login');
        setError(authMessage(cause, mismatch, place));
      } finally {
        setReturning(false);
      }
    })();
  }, [linked, router, mismatch, place]);

  function show(next: Mode) {
    setMode(next);
    setPassword('');
    setError('');
  }

  async function submit() {
    if (request.current) return;
    const address = email.trim();
    if ((mode !== 'newPassword' && !/^[^@\s]+@[^@\s]+$/.test(address)) || (mode !== 'forgot' && password.length < 8)) {
      setError(CHECK_FIELDS);
      return;
    }
    const abort = new AbortController();
    const { signal } = abort;
    request.current = abort;
    setBusy(true);
    setError('');
    try {
      let next: Mode | null = null;
      if (mode === 'login') await syncEngine.login(address, password, signal);
      else if (mode === 'register') next = await syncEngine.register(address, password, signal) ? null : 'registerSent';
      else if (mode === 'forgot') {
        await syncEngine.requestPasswordReset(address, signal);
        next = 'resetSent';
      } else await syncEngine.updatePassword(password, signal);
      if (signal.aborted) return;
      setPassword('');
      if (next) show(next);
      else router.dismissTo('/settings');
    } catch (cause) {
      if (!signal.aborted) setError(authMessage(cause, mismatch, place));
    } finally {
      if (request.current === abort) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return {
    available: syncEngine.canSignIn, mode, returning, busy, error, account, email, setEmail, password, setPassword, show,
    submit: () => { void submit(); },
    title: returning ? TITLES.login : TITLES[mode],
    submitLabel: busy ? '처리하는 중…' : SUBMITS[mode] ?? '',
    sentTo: `${email.trim()}으로 보낸 링크를 이 ${place}에서 열어 주세요.`,
    sentHint: SENT_HINTS[mode],
  };
}
