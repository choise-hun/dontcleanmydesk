import { useFocusEffect, useRouter } from 'expo-router';
import { type FormEvent, useCallback, useRef, useState } from 'react';

import { syncEngine } from '@/data/syncEngine';
import { V1ApiError } from '@/data/v1Client';
import { SettingsScreen, styles } from '@/features/settings/SettingsScreen.web';

function authMessage(error: unknown) {
  if (error instanceof V1ApiError) {
    if (error.status === 401) return '이메일 또는 비밀번호가 맞지 않아요.';
    if (error.status === 409 && error.code === 'validation_failed') return '이미 사용 중인 이메일이에요.';
    if (error.status === 400 && error.code === 'validation_failed') return '이메일 형식과 비밀번호(8자 이상)를 확인해 주세요.';
    if (error.status === 429) return '시도 횟수가 많아요. 잠시 후 다시 시도해 주세요.';
  }
  if (error instanceof Error && error.message === 'sync_account_mismatch') {
    return '이 브라우저의 노트는 다른 계정에 연결되어 있어요. 다른 계정은 별도 브라우저 프로필에서 사용해 주세요.';
  }
  return '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

export default function Login() {
  const router = useRouter();
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const label = register ? '계정 만들기' : '로그인';
  const card = 'settings-card:left,right';

  useFocusEffect(useCallback(() => {
    setBusy(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, []));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    const fields = new FormData(event.currentTarget);
    const abort = new AbortController();
    request.current = abort;
    setBusy(true);
    setError('');
    try {
      const signIn = register ? syncEngine.register : syncEngine.login;
      await signIn(String(fields.get('email')).trim(), String(fields.get('password')), abort.signal);
      if (!abort.signal.aborted) {
        if (passwordInput.current) passwordInput.current.value = '';
        router.dismissTo('/settings');
      }
    } catch (cause) {
      if (!abort.signal.aborted) setError(authMessage(cause));
    } finally {
      if (request.current === abort) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <SettingsScreen id="login" title={label} back="/settings">
      <form id="loginForm" className={styles.card} onSubmit={submit}>
        <label className={styles.label} data-align-group={card}>
          이메일
          <input id="loginEmail" name="email" type="email" autoComplete="email" required readOnly={busy} className={styles.field} />
        </label>
        <label className={styles.label} data-align-group={card}>
          비밀번호
          <input id="loginPassword" name="password" type="password" ref={passwordInput} minLength={8} required readOnly={busy}
            autoComplete={register ? 'new-password' : 'current-password'} className={styles.field} />
        </label>
        {error && <p id="loginError" className={styles.error} role="alert">{error}</p>}
        <button id="loginSubmit" className={`${styles.action} ${styles.primary}`} data-align-group={card} type="submit" data-primary-cta="true"
          aria-busy={busy} disabled={busy}>{busy ? '처리하는 중…' : label}</button>
        <button id="loginModeToggle" className={`${styles.action} ${styles.textAction}`} data-align-group={card} type="button"
          disabled={busy} onClick={() => {
            if (passwordInput.current) passwordInput.current.value = '';
            setRegister(!register);
            setError('');
          }}>{register ? '이미 계정이 있어요. 로그인' : '계정이 없으신가요? 만들기'}</button>
      </form>
    </SettingsScreen>
  );
}
