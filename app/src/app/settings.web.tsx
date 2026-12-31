import { Link } from 'expo-router';
import { useState } from 'react';

import { shareBackup } from '@/data/exportFile.web';
import { useWriteReview } from '@/features/settings/useWriteReview';
import { syncEngine, useSyncStatus } from '@/data/syncEngine';
import { saveMotionPreference, useReduceMotion } from '@/features/settings/reduceMotion.web';
import { SettingsScreen, styles } from '@/features/settings/SettingsScreen.web';

const CARD = 'settings-card:left,right';

function setBookmarklet(link: HTMLAnchorElement | null) {
  if (!link) return;
  const target = JSON.stringify(window.location.origin + '/capture?url=');
  // React sanitizes javascript: URLs. This fixed script uses the app origin only.
  link.setAttribute('href', `javascript:(()=>{window.open(${target}+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title),'_blank','width=420,height=320,noopener')})()`);
}

function WriteReview() {
  const r = useWriteReview();
  return (
    <>
      <p role="status">{r.status}</p>
      {r.canReview && (
        <div className={styles.review} id="syncReview">
          {r.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {r.choices.map((c) => (
            <label key={c.key}>
              <input type="checkbox" checked={c.checked} disabled={r.busy} onChange={c.toggle} />
              {c.label}
            </label>
          ))}
          {r.result && <p className={styles.text}>{r.result}</p>}
          {r.warning && <p role="alert">{r.warning}</p>}
          {r.error && (
            <p role="alert" className={styles.error}>
              {r.error}
            </p>
          )}
          <button
            id="settingsReview"
            className={styles.action + ' ' + (r.review ? styles.primary : styles.textAction)}
            type="button"
            data-primary-cta={!!r.review}
            data-align-group="sync-review:left,right"
            disabled={r.busy}
            onClick={r.run}
          >
            {r.action}
          </button>
          {r.review && (
            <button
              type="button"
              className={styles.action + ' ' + styles.textAction}
              data-align-group="sync-review:left,right"
              disabled={r.busy}
              onClick={r.close}
            >
              나중에 결정
            </button>
          )}
        </div>
      )}
    </>
  );
}

export default function Settings() {
  const sync = useSyncStatus();
  const reduceMotion = useReduceMotion();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [savingMotion, setSavingMotion] = useState(false);
  const [motionError, setMotionError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  async function exportData() {
    setExporting(true);
    setExportError(false);
    try {
      await shareBackup();
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  async function changeMotion(value: boolean) {
    setSavingMotion(true);
    setMotionError(false);
    try {
      await saveMotionPreference(value);
    } catch {
      setMotionError(true);
    } finally {
      setSavingMotion(false);
    }
  }

  async function logout() {
    setLoggingOut(true);
    setLogoutError(false);
    try {
      await syncEngine.logout();
    } catch {
      setLogoutError(true);
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <SettingsScreen id="settings" title="설정" back="/">
      <section className={styles.card} aria-labelledby="accountHeading">
        <h2 id="accountHeading">계정</h2>
        {sync.user ? (
          <>
            <p>{sync.user.email}</p>
            <button id="settingsLogout" className={styles.action} data-align-group={CARD} type="button"
              onClick={logout}>로그아웃</button>
          </>
        ) : loggingOut ? <p role="status">로그아웃하는 중…</p> : (
          <>
            <p>로그인하면 여러 기기에서 노트를 맞출 수 있어요.</p>
            <Link id="settingsLogin" href="/login" className={styles.action} data-align-group={CARD}>로그인</Link>
          </>
        )}
        {logoutError && <p role="alert" className={styles.error}>이 기기에서 로그아웃했어요. 서버 연결을 종료하지 못했어요.</p>}
      </section>
      {sync.user && (
        <section className={styles.card} aria-labelledby="syncHeading">
          <h2 id="syncHeading">동기화</h2>
          <dl className={styles.stats}>
            <div><dt>마지막 동기화: </dt><dd>{sync.syncedAt === null ? '아직 없음' :
              <time dateTime={new Date(sync.syncedAt).toISOString()}>{new Date(sync.syncedAt).toLocaleString('ko-KR')}</time>}</dd></div>
            <div><dt>대기 중인 변경: </dt><dd>{sync.pending}건</dd></div>
          </dl>
          {(sync.writeBlock||sync.reason)&&<WriteReview key={sync.user.id}/> }
          <button id="settingsSyncNow" className={styles.action} data-align-group={CARD} type="button"
            disabled={sync.syncing||sync.writeBlock==='upgrade'||sync.writeBlock==='review'||sync.writeBlock==='paused'} aria-busy={sync.syncing}
            onClick={() => { void syncEngine.syncNow(); }}>{sync.syncing ? '동기화하는 중…' : '지금 동기화'}</button>
        </section>
      )}
      {Boolean(sync.error)&&!sync.writeBlock&&!sync.reason && (
        <p id="settingsSyncError" role="alert" className={styles.error}>동기화하지 못했어요. 잠시 후 다시 시도해 주세요.</p>
      )}
      <section className={styles.card} aria-labelledby="displayHeading">
        <h2 id="displayHeading">화면</h2>
        <label className={styles.switch} data-align-group={CARD}>
          움직임 줄이기
          <input id="settingsReduceMotion" type="checkbox" role="switch" checked={reduceMotion} disabled={savingMotion}
            onChange={(event) => { void changeMotion(event.currentTarget.checked); }} />
        </label>
        {motionError && <p role="alert" className={styles.error}>화면 설정을 저장하지 못했어요.</p>}
      </section>
      <section className={styles.card} aria-labelledby="dataHeading">
        <h2 id="dataHeading">데이터</h2>
        <button id="settingsExport" className={styles.action} data-align-group={CARD} type="button"
          disabled={exporting} aria-busy={exporting} onClick={exportData}>
          {exporting ? '백업을 만드는 중…' : '데이터 내보내기 (ZIP)'}
        </button>
        {exportError && <p role="alert" className={styles.error}>백업 파일을 만들지 못했어요.</p>}
      </section>
      <section className={styles.card} aria-labelledby="bookmarkHeading">
        <h2 id="bookmarkHeading">웹 수집 (북마클릿)</h2>
        <p>아래 링크를 북마크 바로 끌어다 놓으세요. 저장할 페이지에서 북마크를 누르면 돼요.</p>
        <a id="settingsBookmarklet" className={`${styles.action} ${styles.bookmarklet}`} data-align-group={CARD}
          href="#settingsBookmarklet" draggable ref={setBookmarklet}
          onClick={(event) => event.preventDefault()}>+ 내 노트에 저장</a>
      </section>
    </SettingsScreen>
  );
}
