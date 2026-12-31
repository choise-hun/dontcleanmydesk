import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { shareBackup } from '@/data/exportFile';
import { AccountMismatch, syncEngine, useSyncStatus } from '@/data/syncEngine';
import { isAuthFailure } from '@/platform/authCore';

import { authMessage, CHECK_FIELDS } from './authMessage';

type Mode = 'login' | 'register' | 'forgot' | 'registerSent' | 'resetSent' | 'newPassword' | 'switch';

const TITLES: Record<Mode, string> = {
  login: '로그인', register: '계정 만들기', forgot: '비밀번호 찾기', registerSent: '메일 확인', resetSent: '메일 확인', newPassword: '새 비밀번호',
  switch: '계정 바꾸기',
};
const SUBMITS: Partial<Record<Mode, string>> = { login: '로그인', register: '계정 만들기', forgot: '링크 보내기', newPassword: '저장' };
const SENT_HINTS: Partial<Record<Mode, string>> = {
  registerSent: '메일이 오지 않으면 이미 가입한 주소일 수 있어요.',
  resetSent: '메일이 오지 않으면 가입하지 않은 주소일 수 있어요.',
};

/** 로그인 화면의 상태. 웹과 앱은 그리는 방법만 다르다. place는 메일 링크를 열 곳이다. */
export function useLoginFlow(place: '브라우저' | '기기') {
  const router = useRouter();
  const link = useLocalSearchParams<{ code?: string; error?: string; error_code?: string }>();
  const linked = link.error ? '/login?' + new URLSearchParams({ error: link.error, error_code: link.error_code ?? '' })
    : link.code ? '/login?code=' + encodeURIComponent(link.code) : null;
  const [mode, setMode] = useState<Mode>('login');
  const [returning, setReturning] = useState(linked !== null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'form' | 'google' | 'export' | null>(null);
  const [error, setError] = useState('');
  const [googleNotice, setGoogleNotice] = useState<{ text: string; cancelled: boolean } | null>(null);
  const [unsynced, setUnsynced] = useState(0);
  const focused = useRef(false);
  const account = useSyncStatus().user?.email ?? '';
  const request = useRef<AbortController | null>(null);

  // 화면을 떠나면 요청을 취소한다.
  useFocusEffect(useCallback(() => {
    focused.current = true;
    setBusy(null);
    setMode((now) => now === 'switch' ? 'login' : now);
    return () => {
      focused.current = false;
      // 답하지 않고 떠나면 바꾸지 않는다.
      syncEngine.cancelSwitch().catch(() => undefined);
      request.current?.abort();
      request.current = null;
    };
  }, []));

  const fail = useCallback((cause: unknown, google = false) => {
    if (cause instanceof AccountMismatch) {
      if (cause.blocked) { setMode("login"); setError("기존 계정으로 로그인해 설정에서 대기 중인 변경을 먼저 확인해 주세요."); return; }
      if (!focused.current) {
        syncEngine.cancelSwitch().catch(() => undefined);
        return;
      }
      setPassword('');
      setUnsynced(cause.unsynced);
      setMode('switch');
      return;
    }
    const text = authMessage(cause, place);
    const cancelled = isAuthFailure(cause, 'google_cancelled');
    if (google || cancelled || isAuthFailure(cause, 'google_failed')) setGoogleNotice({ text, cancelled });
    else setError(text);
  }, [place]);

  // 교환은 한 번뿐이라 화면을 떠나도 취소하지 않는다.
  const complete = useCallback(async (address: string, google = false) => {
    request.current?.abort();
    request.current = null;
    setReturning(true);
    setBusy(null);
    setError('');
    setGoogleNotice(null);
    try {
      const recovery = await syncEngine.completeSignIn(address);
      if (recovery) setMode('newPassword');
      else router.dismissTo('/settings');
    } catch (cause) {
      setMode('login');
      fail(cause, google);
    } finally {
      setReturning(false);
    }
  }, [router, fail]);

  // 메일 링크나 Google에서 돌아왔다. 주소에서 code를 먼저 지운다.
  useEffect(() => {
    if (!linked) return;
    // 첫 화면이면 라우터가 이 effect 뒤에 처음 주소를 다시 쓴다. 그다음에 지워야 주소창에서도 사라진다.
    setTimeout(() => router.setParams({
      code: undefined, error: undefined, error_code: undefined, error_description: undefined, sb: undefined, '#': undefined,
    }));
    void (async () => { await complete(linked); })();
  }, [linked, router, complete]);

  function show(next: Mode) {
    setMode(next);
    setPassword('');
    setError('');
    setGoogleNotice(null);
  }

  async function submit() {
    if (request.current) return;
    setGoogleNotice(null);
    const address = email.trim();
    if ((mode !== 'newPassword' && !/^[^@\s]+@[^@\s]+$/.test(address)) || (mode !== 'forgot' && password.length < 8)) {
      setError(CHECK_FIELDS);
      return;
    }
    const abort = new AbortController();
    const { signal } = abort;
    request.current = abort;
    setBusy('form');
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
      if (!signal.aborted) fail(cause);
    } finally {
      if (request.current === abort) {
        request.current = null;
        setBusy(null);
      }
    }
  }

  async function confirmSwitch() {
    if (busy) return;
    setBusy('form');
    setError('');
    try {
      if (await syncEngine.confirmSwitch()) show('newPassword');
      else if (focused.current) router.dismissTo('/settings');
    } catch (cause) {
      if (isAuthFailure(cause, 'signed_out')) setMode('login');
      fail(cause);
    } finally {
      setBusy(null);
    }
  }

  function cancelSwitch() {
    syncEngine.cancelSwitch().catch(() => undefined);
    show('login');
  }

  async function exportNotes() {
    if (busy) return;
    setBusy('export');
    setError('');
    try {
      await shareBackup();
    } catch {
      setError('백업 파일을 만들지 못했어요.');
    } finally {
      setBusy(null);
    }
  }

  async function signInWithGoogle() {
    if (request.current) return;
    const abort = new AbortController();
    request.current = abort;
    setBusy('google');
    setError('');
    setGoogleNotice(null);
    try {
      const address = await syncEngine.signInWithGoogle(abort.signal);
      // 딥링크로 먼저 돌아왔으면 그쪽에서 처리하고 있다.
      if (!abort.signal.aborted) await complete(address, true);
    } catch (cause) {
      if (!abort.signal.aborted) fail(cause, true);
    } finally {
      if (request.current === abort) {
        request.current = null;
        setBusy(null);
      }
    }
  }

  return {
    available: syncEngine.canSignIn, mode, returning, busy: busy !== null, submitting: busy === 'form', error, googleNotice, account,
    email, setEmail, password, setPassword, show,
    place, unsynced, exporting: busy === 'export', cancelSwitch,
    confirmSwitch: () => { void confirmSwitch(); },
    exportNotes: () => { void exportNotes(); },
    submit: () => { void submit(); },
    google: () => { void signInWithGoogle(); },
    googleLabel: busy === 'google' ? 'Google로 이동하는 중…' : 'Google로 계속하기',
    title: returning ? TITLES.login : TITLES[mode],
    submitLabel: busy === 'form' ? '처리하는 중…' : SUBMITS[mode] ?? '',
    sentTo: `${email.trim()}으로 보낸 링크를 이 ${place}에서 열어 주세요.`,
    sentHint: SENT_HINTS[mode],
  };
}
