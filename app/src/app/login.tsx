import { type ComponentRef, useRef } from 'react';
import { Image, StyleSheet, Text, TextInput, View } from 'react-native';

import { Action, Card, ErrorText, Note, SettingsScreen } from '@/features/settings/SettingsScreen';
import { useLoginFlow } from '@/features/settings/useLoginFlow';
import { inputInk, themed } from '@/styles/usePalette';
import PressBox from '@/ui/PressBox';

import google from '../../assets/icons/google.png';

export default function Login() {
  const styles = useStyles();
  const flow = useLoginFlow('기기');
  const { mode, busy, googleNotice, show } = flow;
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);

  let content;
  if (!flow.available) {
    content = <Text style={styles.text}>지금은 로그인할 수 없어요. 노트는 이 기기에 그대로 저장돼요.</Text>;
  } else if (flow.returning) {
    content = <Text style={styles.text}>로그인하는 중…</Text>;
  } else if (mode === 'registerSent' || mode === 'resetSent') {
    content = <>
      <Text style={styles.text}>{flow.sentTo}</Text>
      <Note>{flow.sentHint}</Note>
      <Action testID="loginReturn" kind="text" label="로그인으로 돌아가기" onPress={() => show('login')} />
    </>;
  } else if (mode === 'switch') {
    content = <>
      <Text style={styles.text}>이 {flow.place}의 노트를 비우고 새 계정의 노트를 불러와요.</Text>
      <Note>이전 계정에 저장된 노트는 그대로 남아요.</Note>
      {flow.unsynced > 0 && <>
        <ErrorText testID="loginSwitchUnsynced">{`아직 저장되지 않은 변경 ${flow.unsynced}개는 사라져요.`}</ErrorText>
        <Action testID="loginSwitchExport" label={flow.exporting ? '백업을 만드는 중…' : 'ZIP으로 내보내기'} busy={flow.exporting}
          disabled={busy} onPress={flow.exportNotes} />
      </>}
      {!!flow.error && <ErrorText testID="loginError">{flow.error}</ErrorText>}
      <View style={styles.pair}>
        <View style={styles.half}><Action testID="loginSwitchCancel" disabled={busy} label="취소" onPress={flow.cancelSwitch} /></View>
        <View style={styles.half}><Action testID="loginSwitchConfirm" kind="primary" busy={flow.submitting} disabled={busy}
          label={flow.submitting ? '바꾸는 중…' : '계정 바꾸기'} onPress={flow.confirmSwitch} /></View>
      </View>
    </>;
  } else {
    const passwordLabel = mode === 'login' ? '비밀번호' : mode === 'register' ? '비밀번호 (8자 이상)' : '새 비밀번호 (8자 이상)';
    content = <>
      {mode === 'forgot' && <Note>가입한 이메일로 재설정 링크를 보내요.</Note>}
      {mode === 'newPassword' ? <Note>{flow.account}</Note> : <View style={styles.group}>
        <Text style={styles.label}>이메일</Text>
        <TextInput testID="loginEmail" accessibilityLabel="이메일" style={styles.field} value={flow.email} onChangeText={flow.setEmail}
          editable={!busy} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email"
          textContentType="username" returnKeyType={mode === 'forgot' ? 'done' : 'next'} submitBehavior="submit"
          onSubmitEditing={() => { if (mode === 'forgot') flow.submit(); else passwordInput.current?.focus(); }} />
      </View>}
      {mode !== 'forgot' && <View style={styles.group}>
        <Text style={styles.label}>{passwordLabel}</Text>
        <TextInput key={mode} testID="loginPassword" ref={passwordInput} accessibilityLabel={passwordLabel} style={styles.field}
          value={flow.password} onChangeText={flow.setPassword} editable={!busy} secureTextEntry autoCapitalize="none" autoCorrect={false}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'} textContentType={mode === 'login' ? 'password' : 'newPassword'}
          returnKeyType="done" onSubmitEditing={flow.submit} />
      </View>}
      {!!flow.error && <ErrorText testID="loginError">{flow.error}</ErrorText>}
      <Action testID="loginSubmit" kind="primary" label={flow.submitLabel} busy={flow.submitting} disabled={busy} onPress={flow.submit} />
      {mode === 'login' && <>
        <View style={styles.or}><View style={styles.rule} /><Note>또는</Note><View style={styles.rule} /></View>
        <PressBox testID="loginGoogle" disabled={busy} accessibilityState={{ busy: busy && !flow.submitting, disabled: busy }}
          onPress={flow.google} style={[styles.google, busy && styles.dim]}>
          <Image source={google} style={styles.mark} />
          <Text style={styles.googleText}>{flow.googleLabel}</Text>
        </PressBox>
        {googleNotice && (googleNotice.cancelled ? <Note>{googleNotice.text}</Note>
          : <ErrorText testID="loginGoogleNotice">{googleNotice.text}</ErrorText>)}
        <View style={styles.pair}>
          <View style={styles.half}><Action testID="loginRegister" kind="text" disabled={busy} label="계정 만들기" onPress={() => show('register')} /></View>
          <View style={styles.half}><Action testID="loginForgot" kind="text" disabled={busy} label="비밀번호 찾기" onPress={() => show('forgot')} /></View>
        </View>
      </>}
      {(mode === 'register' || mode === 'forgot') && <Action testID="loginReturn" kind="text" disabled={busy}
        label={mode === 'register' ? '이미 계정이 있어요. 로그인' : '로그인으로 돌아가기'} onPress={() => show('login')} />}
    </>;
  }

  const sent = mode === 'registerSent' || mode === 'resetSent';
  return <SettingsScreen title={flow.title} back="/settings">
    <Card title={flow.returning ? undefined : sent ? '메일을 보냈어요' : mode === 'switch' ? '다른 계정으로 바꿀까요?' : undefined}>{content}</Card>
  </SettingsScreen>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  group: { gap: 4 },
  pair: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  or: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rule: { flex: 1, height: 1, backgroundColor: tokens.line },
  google: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 12,
    borderWidth: 1, borderColor: tokens.googleLine, borderRadius: tokens.radiusBlock, backgroundColor: tokens.googleBg,
  },
  mark: { width: 18, height: 18 },
  googleText: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, fontWeight: '500', color: tokens.googleInk },
  dim: { opacity: 0.7 },
  text: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, lineHeight: 21, color: tokens.ink },
  label: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, color: tokens.ink },
  field: { fontFamily: fonts ? 'Pretendard' : undefined,
    minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusBlock,
    backgroundColor: tokens.surface, fontSize: 14, color: inputInk(tokens),
  },
}));
