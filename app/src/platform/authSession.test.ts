import { afterEach, expect, test, vi } from 'vitest';

import { createAuthSession } from './authSession';

const user = { id: 'owner', email: 'owner@example.com' };
const stored = (refreshToken: string) => JSON.stringify({ user, refreshToken });

function setup(initial: string | null = null) {
  let value = initial;
  const storage = {
    get: vi.fn(async () => value),
    set: vi.fn(async (next: string) => { value = next; }),
    remove: vi.fn(async () => { value = null; }),
  };
  return { storage, session: createAuthSession(storage), value: () => value };
}

afterEach(() => { vi.restoreAllMocks(); });

test('같은 계정의 로컬 자료가 있으면 로그인을 이어 간다', async () => {
  const { session } = setup(stored('r1'));
  await session.load('owner');
  expect(session.readUser()).toEqual(user);
  expect(session.readToken()).toBe('r1');
});

test.each([['재설치로 로컬 자료가 없음', null], ['다른 계정의 자료', 'other']])('%s: 남은 토큰을 버린다', async (_, localUser) => {
  const { session, value } = setup(stored('r1'));
  await session.load(localUser);
  expect(session.readUser()).toBeNull();
  expect(session.readToken()).toBeNull();
  expect(value()).toBeNull();
});

test('깨진 값은 버리고, 읽기 실패는 값을 지우지 않은 채 다시 시도할 수 있다', async () => {
  const broken = setup('{');
  await broken.session.load('owner');
  expect(broken.value()).toBeNull();

  const locked = setup(stored('r1'));
  locked.storage.get.mockRejectedValueOnce(new Error('locked'));
  await expect(locked.session.load('owner')).rejects.toThrow('locked');
  expect(locked.session.readUser()).toBeNull();
  await locked.session.load('owner');
  expect(locked.session.readToken()).toBe('r1');
});

test('늦게 읽은 값이 그사이의 로그인을 덮지 않는다', async () => {
  const { session, storage } = setup();
  const late = Promise.withResolvers<string | null>();
  storage.get.mockReturnValueOnce(late.promise);
  const loading = session.load('owner');
  await session.saveToken('new');
  await session.writeUser(user);
  late.resolve(stored('old'));
  await loading;
  expect(session.readToken()).toBe('new');
});

test('토큰은 계정과 함께일 때만 저장하고, 로그아웃하면 저장소에서 먼저 지우되 요청에 쓸 값은 남긴다', async () => {
  const { session, value } = setup();
  await session.saveToken('r1');
  expect(value()).toBeNull();
  await session.writeUser(user);
  expect(value()).toBe(stored('r1'));
  await session.writeUser(null);
  expect(value()).toBeNull();
  expect(session.readToken()).toBe('r1');
});

test('앞선 쓰기가 느려도 마지막 토큰이 남고, 저장 실패는 토큰을 로그에 남기지 않는다', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { session, storage, value } = setup();
  await session.writeUser(user);
  storage.set.mockImplementationOnce(() => new Promise((_, reject) => { setTimeout(() => reject(new Error('secret-r1')), 5); }));
  const first = session.saveToken('secret-r1');
  await Promise.all([first, session.saveToken('secret-r2')]);
  expect(value()).toBe(stored('secret-r2'));
  expect(warn).toHaveBeenCalledOnce();
  expect(JSON.stringify(warn.mock.calls)).not.toContain('secret');
});
