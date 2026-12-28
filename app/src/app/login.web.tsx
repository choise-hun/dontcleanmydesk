import type { FormEvent } from 'react';

import { SettingsScreen, styles } from '@/features/settings/SettingsScreen.web';
import { useLoginFlow } from '@/features/settings/useLoginFlow';

const CARD = 'settings-card:left,right';
const focusHeading = (heading: HTMLHeadingElement | null) => heading?.focus();
const TEXT_ACTION = `${styles.action} ${styles.textAction}`;

/** Google 표준 로고. 색과 비율을 바꾸지 않는다. 앱의 assets/icons/google.png와 같은 그림이다. */
const GOOGLE_MARK = <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48"
  data-layout-ignore="G5b: Google 표준 로고 색">
  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
</svg>;

export default function Login() {
  const flow = useLoginFlow('브라우저');
  const { mode, busy, googleNotice, show } = flow;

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
  } else if (mode === 'switch') {
    content = (
      <section id="loginSwitch" className={styles.card} aria-labelledby="loginSwitchHeading">
        <h2 id="loginSwitchHeading" tabIndex={-1} ref={focusHeading}>다른 계정으로 바꿀까요?</h2>
        <p className={styles.text}>이 {flow.place}의 노트를 비우고 새 계정의 노트를 불러와요.</p>
        <p>이전 계정에 저장된 노트는 그대로 남아요.</p>
        {flow.unsynced > 0 && <>
          <p id="loginSwitchUnsynced" className={styles.error}>아직 저장되지 않은 변경 {flow.unsynced}개는 사라져요.</p>
          <button id="loginSwitchExport" className={styles.action} type="button"
            aria-busy={flow.exporting} disabled={busy} onClick={flow.exportNotes}>
            {flow.exporting ? '백업을 만드는 중…' : 'ZIP으로 내보내기'}</button>
        </>}
        {flow.error && <p id="loginError" className={styles.error} role="alert">{flow.error}</p>}
        <div className={styles.pair}>
          <button id="loginSwitchCancel" className={styles.action} type="button" disabled={busy} onClick={flow.cancelSwitch}>취소</button>
          <button id="loginSwitchConfirm" className={`${styles.action} ${styles.primary}`} type="button" data-primary-cta="true"
            aria-busy={flow.submitting} disabled={busy} onClick={flow.confirmSwitch}>{flow.submitting ? '바꾸는 중…' : '계정 바꾸기'}</button>
        </div>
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
          aria-busy={flow.submitting} disabled={busy}>{flow.submitLabel}</button>
        {mode === 'login' && <>
          <div className={styles.or}>또는</div>
          <button id="loginGoogle" className={`${styles.action} ${styles.google}`} data-align-group={CARD} type="button"
            aria-busy={busy && !flow.submitting} disabled={busy} onClick={flow.google}>{GOOGLE_MARK}{flow.googleLabel}</button>
          {googleNotice && <p id="loginGoogleNotice" className={googleNotice.cancelled ? undefined : styles.error}
            role={googleNotice.cancelled ? 'status' : 'alert'}>{googleNotice.text}</p>}
          <div className={styles.pair}>
            <button id="loginRegister" className={TEXT_ACTION} type="button" disabled={busy} onClick={() => show('register')}>계정 만들기</button>
            <button id="loginForgot" className={TEXT_ACTION} type="button" disabled={busy} onClick={() => show('forgot')}>비밀번호 찾기</button>
          </div>
        </>}
        {(mode === 'register' || mode === 'forgot') && (
          <button id="loginReturn" className={TEXT_ACTION} data-align-group={CARD} type="button" disabled={busy}
            onClick={() => show('login')}>{mode === 'register' ? '이미 계정이 있어요. 로그인' : '로그인으로 돌아가기'}</button>
        )}
      </form>
    );
  }

  return <SettingsScreen id="login" title={flow.title} back="/settings">{content}</SettingsScreen>;
}
