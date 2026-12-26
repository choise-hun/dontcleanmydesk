import { afterEach, expect, test, vi } from 'vitest';

import { AUTH_KEY } from './authCore';
import { createAuthSession, type SessionCipher } from './authSession';

const saved = (token: string, size = 0) => JSON.stringify({
  access_token: token, refresh_token: 'r-' + token, expires_at: 1, user: { id: 'owner', email: 'owner@example.com' }, pad: 'x'.repeat(size),
});
const cipher: SessionCipher = {
  newKey: async () => 'key-' + Math.random(),
  seal: async (text, key) => key + '|' + btoa(encodeURIComponent(text)),
  async open(sealed, key) {
    const [used, body] = sealed.split('|');
    if (used !== key) throw new Error('bad key');
    return decodeURIComponent(atob(body));
  },
};
function store(initial: string | null = null) {
  let value = initial;
  return {
    get: vi.fn(async () => value),
    set: vi.fn(async (next: string) => { value = next; }),
    remove: vi.fn(async () => { value = null; }),
    value: () => value,
  };
}
function setup(secret = store(), blob = store()) {
  const open = () => createAuthSession({ secret, blob, cipher });
  return { secret, blob, open, session: open() };
}
afterEach(() => { vi.restoreAllMocks(); });

test('T15 2048바이트가 넘어도 다시 열면 그대로이고, 보안 저장소에는 짧은 키만, 밖에는 암호문만 둔다', async () => {
  const fx = setup();
  const text = saved('big', 6000);
  await fx.session.setItem(AUTH_KEY, text);
  await fx.session.setItem(AUTH_KEY + '-code-verifier', 'verifier');
  expect(fx.secret.value()!.length).toBeLessThan(100);
  expect(fx.blob.value()).not.toContain('r-big');
  const reopened = fx.open();
  expect(await reopened.getItem(AUTH_KEY)).toBe(text);
  expect(await reopened.getItem(AUTH_KEY + '-code-verifier')).toBe('verifier');
  expect(reopened.readUser()).toEqual({ id: 'owner', email: 'owner@example.com' });
  // 설정 화면은 useSyncExternalStore로 읽는다. 값이 같으면 같은 객체여야 한다.
  expect(reopened.readUser()).toBe(reopened.readUser());
});

test.each<[string, string | null, string | null]>([
  ['키 없음', null, 'key|' + btoa('{}')], ['다른 키', 'other', 'key|' + btoa('{}')], ['깨진 값', 'key', 'key|%%%'],
])('T15 %s: 로그아웃으로 보고 남은 값을 지운다', async (_, key, sealed) => {
  const fx = setup(store(key), store(sealed));
  await fx.session.load();
  expect(fx.session.readUser()).toBeNull();
  expect(fx.blob.value()).toBeNull();
  await fx.session.setItem(AUTH_KEY, saved('next'));
  expect(await fx.open().getItem(AUTH_KEY)).toBe(saved('next'));
});

test('T15 옛 버전이 남긴 보안 저장소 값만 있으면 로그인하지 않은 상태다', async () => {
  const fx = setup(store(JSON.stringify({ user: { id: 'owner' }, refreshToken: 'old' })));
  await fx.session.load();
  expect(fx.session.readUser()).toBeNull();
  await fx.session.setItem(AUTH_KEY, saved('a'));
  expect(fx.secret.value()).not.toContain('old');
});

test.each(['secret', 'blob'] as const)('T15 %s 읽기 실패는 값을 지우지 않고 다음에 다시 읽는다', async (part) => {
  const fx = setup();
  await fx.session.setItem(AUTH_KEY, saved('a'));
  const session = fx.open();
  fx[part].get.mockRejectedValueOnce(new Error('locked'));
  await expect(session.load()).rejects.toThrow('locked');
  expect(fx.blob.value()).not.toBeNull();
  expect(await session.getItem(AUTH_KEY)).toBe(saved('a'));
});

test('T15 앞선 쓰기가 느려도 마지막 값이 남고, 저장 실패는 토큰을 로그에 남기지 않는다', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const fx = setup();
  await fx.session.load();
  fx.blob.set.mockImplementationOnce(() => new Promise((_, reject) => { setTimeout(() => reject(new Error('r-first')), 5); }));
  await Promise.all([fx.session.setItem(AUTH_KEY, saved('first')), fx.session.setItem(AUTH_KEY, saved('second'))]);
  expect(await fx.open().getItem(AUTH_KEY)).toBe(saved('second'));
  expect(warn).toHaveBeenCalledOnce();
  expect(JSON.stringify(warn.mock.calls)).not.toContain('first');
});

test('T15 지우면 모든 값이 사라지고, 늦게 끝난 읽기가 되살리지 않는다', async () => {
  const fx = setup();
  await fx.session.setItem(AUTH_KEY, saved('a'));
  const session = fx.open();
  const late = Promise.withResolvers<string | null>();
  fx.blob.get.mockReturnValueOnce(late.promise);
  const loading = session.load();
  await session.clear();
  late.resolve((await cipher.seal(JSON.stringify({ [AUTH_KEY]: saved('a') }), fx.secret.value()!)));
  await loading;
  expect(session.readUser()).toBeNull();
  expect(fx.blob.value()).toBeNull();
});
