import { useFocusEffect, useRouter } from 'expo-router';
import { type ComponentRef, useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { syncEngine } from '@/data/syncEngine';
import { authMessage, CHECK_FIELDS } from '@/features/settings/authMessage';
import { Action, Card, ErrorText, SettingsScreen } from '@/features/settings/SettingsScreen';
import { inputInk, themed } from '@/styles/usePalette';

const MISMATCH = '이 기기의 노트는 다른 계정에 연결되어 있어요. 처음 연결한 계정으로 로그인해 주세요.';

export default function Login() {
  const styles = useStyles();
  const router = useRouter();
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const label = register ? '계정 만들기' : '로그인';

  // 화면을 떠나면 요청을 취소한다.
  useFocusEffect(useCallback(() => {
    setBusy(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, []));

  async function submit() {
    if (request.current) return;
    const address = email.trim();
    if (!/^[^@\s]+@[^@\s]+$/.test(address) || password.length < 8) {
      setError(CHECK_FIELDS);
      return;
    }
    const abort = new AbortController();
    request.current = abort;
    setBusy(true);
    setError('');
    try {
      await (register ? syncEngine.register : syncEngine.login)(address, password, abort.signal);
      if (!abort.signal.aborted) {
        setPassword('');
        router.dismissTo('/settings');
      }
    } catch (cause) {
      if (!abort.signal.aborted) setError(authMessage(cause, MISMATCH));
    } finally {
      if (request.current === abort) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return <SettingsScreen title={label} back="/settings">
    <Card>
      <View style={styles.group}>
        <Text style={styles.label}>이메일</Text>
        <TextInput testID="loginEmail" accessibilityLabel="이메일" style={styles.field} value={email} onChangeText={setEmail} editable={!busy}
          keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username"
          returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordInput.current?.focus()} />
      </View>
      <View style={styles.group}>
        <Text style={styles.label}>비밀번호</Text>
        <TextInput testID="loginPassword" ref={passwordInput} accessibilityLabel="비밀번호" style={styles.field} value={password}
          onChangeText={setPassword} editable={!busy} secureTextEntry autoCapitalize="none" autoCorrect={false}
          autoComplete={register ? 'new-password' : 'current-password'} textContentType={register ? 'newPassword' : 'password'}
          returnKeyType="done" onSubmitEditing={() => void submit()} />
      </View>
      {!!error && <ErrorText testID="loginError">{error}</ErrorText>}
      <Action testID="loginSubmit" kind="primary" label={busy ? '처리하는 중…' : label} busy={busy} onPress={() => void submit()} />
      <Action testID="loginModeToggle" kind="text" disabled={busy}
        label={register ? '이미 계정이 있어요. 로그인' : '계정이 없으신가요? 만들기'}
        onPress={() => { setPassword(''); setRegister(!register); setError(''); }} />
    </Card>
  </SettingsScreen>;
}

const useStyles = themed((tokens, fonts) => StyleSheet.create({
  group: { gap: 4 },
  label: { fontFamily: fonts ? 'Pretendard' : undefined, fontSize: 14, color: tokens.ink },
  field: { fontFamily: fonts ? 'Pretendard' : undefined,
    minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: tokens.line, borderRadius: tokens.radiusBlock,
    backgroundColor: tokens.surface, fontSize: 14, color: inputInk(tokens),
  },
}));
