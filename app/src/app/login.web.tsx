import type { FormEvent } from 'react';

import { SettingsScreen, styles } from '@/features/settings/SettingsScreen.web';
import { useLoginFlow } from '@/features/settings/useLoginFlow';

const MISMATCH = '이 브라우저의 노트는 다른 계정에 연결되어 있어요. 다른 계정은 별도 브라우저 프로필에서 사용해 주세요.';
const CARD = 'settings-card:left,right';
const TEXT_ACTION = `${styles.action} ${styles.textAction}`;

export default function Login() {
  const flow = useLoginFlow(MISMATCH, '브라우저');
  const { mode, busy, show } = flow;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    flow.submit();
  }

  let content;
  if (!flow.available) {
    content = <section className={styles.card}><p className={styles.text}>지금은 로그인할 수 없어요. 노트는 이 기기에 그대로 저장돼요.</p></section>;
  } else if (flow.returning) {
    content = <section className={styles.card}><p id="loginReturning" className={styles.text} role="status">로그인하는 중…</p></section>;
  } else if (mode === 'registerSent' || mode === 'resetSent') {
    content = (
      <section id="loginSent" className={styles.card} role="status">
        <h2>메일을 보냈어요</h2>
        <p className={styles.text}>{flow.sentTo}</p>
        <p>{flow.sentHint}</p>
        <button id="loginReturn" className={TEXT_ACTION} type="button" onClick={() => show('login')}>로그인으로 돌아가기</button>
      </section>
    );
  } else {
    content = (
      <form id="loginForm" className={styles.card} onSubmit={submit}>
        {mode === 'forgot' && <p>가입한 이메일로 재설정 링크를 보내요.</p>}
        {mode === 'newPassword' ? <>
          <p id="loginAccount">{flow.account}</p>
          <input type="email" name="email" autoComplete="username" value={flow.account} readOnly hidden />
        </> : (
          <label className={styles.label} data-align-group={CARD}>
            이메일
            <input id="loginEmail" name="email" type="email" autoComplete="email" required readOnly={busy} className={styles.field}
              value={flow.email} onChange={(event) => flow.setEmail(event.currentTarget.value)} />
          </label>
        )}
        {mode !== 'forgot' && (
          <label className={styles.label} data-align-group={CARD}>
            {mode === 'login' ? '비밀번호' : mode === 'register' ? '비밀번호 (8자 이상)' : '새 비밀번호 (8자 이상)'}
            <input key={mode} id="loginPassword" name="password" type="password" minLength={8} required readOnly={busy}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} className={styles.field}
              value={flow.password} onChange={(event) => flow.setPassword(event.currentTarget.value)} />
          </label>
        )}
        {flow.error && <p id="loginError" className={styles.error} role="alert">{flow.error}</p>}
        <button id="loginSubmit" className={`${styles.action} ${styles.primary}`} data-align-group={CARD} type="submit" data-primary-cta="true"
          aria-busy={busy} disabled={busy}>{flow.submitLabel}</button>
        {mode === 'login' && (
          <div className={styles.pair}>
            <button id="loginRegister" className={TEXT_ACTION} type="button" disabled={busy} onClick={() => show('register')}>계정 만들기</button>
            <button id="loginForgot" className={TEXT_ACTION} type="button" disabled={busy} onClick={() => show('forgot')}>비밀번호 찾기</button>
          </div>
        )}
        {(mode === 'register' || mode === 'forgot') && (
          <button id="loginReturn" className={TEXT_ACTION} data-align-group={CARD} type="button" disabled={busy}
            onClick={() => show('login')}>{mode === 'register' ? '이미 계정이 있어요. 로그인' : '로그인으로 돌아가기'}</button>
        )}
      </form>
    );
  }

  return <SettingsScreen id="login" title={flow.title} back="/settings">{content}</SettingsScreen>;
}
