import { useRouter } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { shareBackup } from '@/data/exportFile';
import { useWriteReview } from '@/features/settings/useWriteReview';
import { syncEngine, useSyncStatus } from '@/data/syncEngine';
import { saveMotionPreference, useReduceMotion } from '@/features/settings/reduceMotion';
import { Action, Card, ErrorText, Note, SettingsScreen } from '@/features/settings/SettingsScreen';
import { authSession } from '@/platform/authSession';
import { themed, usePalette } from '@/styles/usePalette';

/** 처리 중에는 다시 부르지 않고, 실패 여부만 남긴다. */
function useTask(work: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function run() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await work();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return { busy, failed, run: () => { void run(); } };
}

function WriteReview() {
  const r = useWriteReview();
  return (
    <>
      <Note>{r.status}</Note>
      {r.canReview && (
        <>
          {r.lines.map((line) => (
            <Note key={line}>{line}</Note>
          ))}
          {r.choices.map((c) => (
            <Action
              key={c.key}
              testID={'review-' + c.key}
              kind="text"
              label={c.label + (c.checked ? ' · 선택됨' : ' · 선택 안 됨')}
              disabled={r.busy}
              onPress={c.toggle}
            />
          ))}
          {!!r.result && <Note>{r.result}</Note>}
          {!!r.warning && <ErrorText>{r.warning}</ErrorText>}
          {!!r.error && <ErrorText>{r.error}</ErrorText>}
          <Action testID="settingsReview" kind={r.review ? 'primary' : 'text'} busy={r.busy} label={r.action} onPress={r.run} />
          {r.review && <Action testID="reviewLater" label="나중에 결정" kind="text" disabled={r.busy} onPress={r.close} />}
        </>
      )}
    </>
  );
}

export default function Settings() {
  const styles = useStyles();
  const tokens = usePalette();
  const router = useRouter();
  const sync = useSyncStatus();
  // 오프라인으로 켜면 로그인을 아직 복원하지 못한다. 그동안에도 로그아웃된 것처럼 보이지 않게 한다.
  const saved = useSyncExternalStore(syncEngine.subscribe, authSession.readUser);
  const account = sync.user ?? saved;
  const reduceMotion = useReduceMotion();
  const syncNow = useTask(() => syncEngine.syncNow());
  const logout = useTask(() => syncEngine.logout());
  const syncing = sync.syncing || syncNow.busy;
  const motion = useTask(() => saveMotionPreference(!reduceMotion));
  const backup = useTask(shareBackup);

  return <SettingsScreen title="SETTINGS" back="/">
    <Card title="계정">
      {account ? <>
        <Note>{account.email}</Note>
        <Action testID="settingsLogout" label="로그아웃" onPress={logout.run} />
      </> : logout.busy ? <Note>로그아웃하는 중…</Note> : <>
        <Note>로그인하면 여러 기기에서 노트를 맞출 수 있어요.</Note>
        <Action testID="settingsLogin" label="로그인" onPress={() => router.navigate('/login')} />
      </>}
      {logout.failed && <ErrorText>이 기기에서 로그아웃했어요. 서버 연결을 종료하지 못했어요.</ErrorText>}
    </Card>
    {account && <Card title="동기화">
      {sync.user ? <>
        <Note>{`마지막 동기화: ${sync.syncedAt === null ? '아직 없음' : new Date(sync.syncedAt).toLocaleString('ko-KR')}`}</Note>
        <Note>{`대기 중인 변경: ${sync.pending}건`}</Note>
        {(!!sync.writeBlock||!!sync.reason)&&<WriteReview key={sync.user.id}/>}
      </> : <Note>서버에 연결되면 이어서 동기화해요.</Note>}
      <Action testID="settingsSyncNow" label={syncing ? '동기화하는 중…' : '지금 동기화'} busy={syncing} disabled={syncing||sync.writeBlock==='upgrade'||sync.writeBlock==='review'||sync.writeBlock==='paused'} onPress={syncNow.run} />
    </Card>}
    {Boolean(sync.error)&&!sync.writeBlock&&!sync.reason && <ErrorText testID="settingsSyncError">동기화하지 못했어요. 잠시 후 다시 시도해 주세요.</ErrorText>}
    <Card title="화면">
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>움직임 줄이기</Text>
        <Switch testID="settingsReduceMotion" accessibilityLabel="움직임 줄이기" value={reduceMotion} disabled={motion.busy}
          trackColor={{ false: tokens.muted, true: tokens.fill1Solid }} thumbColor={tokens.paper} onValueChange={motion.run} />
      </View>
      {motion.failed && <ErrorText>화면 설정을 저장하지 못했어요.</ErrorText>}
    </Card>
    <Card title="데이터">
      <Action testID="settingsExport" label={backup.busy ? '백업을 만드는 중…' : '데이터 내보내기 (ZIP)'} busy={backup.busy} onPress={backup.run} />
      {backup.failed && <ErrorText>백업 파일을 만들지 못했어요.</ErrorText>}
    </Card>
  </SettingsScreen>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  switchRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  switchLabel: { fontFamily: fonts ? 'Pretendard' : undefined, flex: 1, fontSize: 14, color: tokens.ink },
}));
