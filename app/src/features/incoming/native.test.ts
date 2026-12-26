import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  user: undefined as { id: string } | undefined,
  localOwner: null as string | null,
  notify: () => {},
  inboxReads: 0,
  raw: [] as { shareType: string; value: string; mimeType?: string }[],
}));
const platform = vi.hoisted(() => ({ OS: 'android' }));
vi.mock('react-native', () => ({ Platform: platform }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'id' }));
vi.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    exists = true;
    size = 1;
    constructor(...parts: (string | { uri: string })[]) { this.uri = parts.map((part) => typeof part === 'string' ? part : part.uri).join(''); }
    async copy() {}
    delete() {}
  },
  Paths: { cache: { uri: 'file:///cache/' }, get appleSharedContainers() { world.inboxReads++; return {}; } },
}));
vi.mock('expo-sharing', () => ({ getSharedPayloads: () => world.raw, clearSharedPayloads: () => { world.raw = []; } }));
vi.mock('@/features/capture/mediaQueue', () => ({ enqueueMedia: vi.fn() }));
vi.mock('@/data/notes', async (original) => ({
  ...await original<typeof import('@/data/notes')>(),
  notes: { addQuickItem: vi.fn(), getSyncState: async () => ({ userId: world.localOwner, syncedAt: null, pending: 0 }) },
}));
vi.mock('@/data/syncEngine', () => ({
  syncEngine: {
    getStatus: () => ({ user: world.user ?? null }),
    subscribe: (listener: () => void) => { world.notify = listener; },
  },
}));

function signedInAs(id?: string) {
  world.user = id ? { id } : undefined;
  world.notify();
}

/** 앱이 꺼진 상태에서 공유로 켜진다. 로그인 복원은 서버 응답 뒤라 공유 화면보다 늦다. */
async function coldShare(localOwner: string | null) {
  world.user = undefined;
  world.localOwner = localOwner;
  world.raw = [{ shareType: 'text', value: 'A' }];
  const { incoming } = await import('./native');
  incoming.receive();
  await vi.waitFor(() => expect(incoming.snapshot().phase).toBe('ready'));
  return incoming;
}

beforeEach(() => { vi.resetModules(); platform.OS = 'android'; world.inboxReads = 0; });

it('같은 계정의 로그인 복원은 받은 내용을 버리지 않는다', async () => {
  const incoming = await coldShare('owner');
  signedInAs('owner');
  expect(incoming.snapshot().draft?.content).toBe('A');
  expect(world.raw).toHaveLength(1);
  signedInAs();
  expect(incoming.snapshot().phase).toBe('idle');
  expect(world.raw).toHaveLength(0);
});

it.each([['처음 로그인', null], ['다른 계정', 'other']])('%s에는 받은 내용을 넘기지 않는다', async (_, localOwner) => {
  const incoming = await coldShare(localOwner);
  signedInAs('owner');
  expect(incoming.snapshot().phase).toBe('idle');
  expect(world.raw).toHaveLength(0);
});

it('영상·음악 임시본은 iOS가 읽을 수 있게 확장자를 남긴다', async () => {
  world.raw = [
    { shareType: 'video', value: 'content://media/1', mimeType: 'video/quicktime' },
    { shareType: 'audio', value: 'content://media/2', mimeType: 'audio/mpeg' },
    { shareType: 'image', value: 'content://media/3', mimeType: 'image/png' },
  ];
  const { incoming } = await import('./native');
  incoming.receive();
  await vi.waitFor(() => expect(incoming.snapshot().phase).toBe('ready'));
  expect(incoming.snapshot().draft?.files.map((file) => (file as unknown as { uri: string }).uri))
    .toEqual(['file:///cache/share-id.mov', 'file:///cache/share-id.mp3', 'file:///cache/share-id']);
});

it('Android에서 앱이 뜨기 전에 놓친 공유는 첫 진입 때 연다', async () => {
  world.user = undefined;
  world.raw = [{ shareType: 'text', value: 'A' }];
  const { redirectSystemPath } = await import('@/app/+native-intent');
  expect(await redirectSystemPath({ path: 'dontcleanmydesk:///', initial: false })).toBe('dontcleanmydesk:///');
  expect(await redirectSystemPath({ path: 'dontcleanmydesk:///', initial: true })).toBe('/capture');
  vi.resetModules();
  platform.OS = 'ios';
  const ios = await import('@/app/+native-intent');
  expect(await ios.redirectSystemPath({ path: 'dontcleanmydesk:///', initial: true })).toBe('dontcleanmydesk:///');
});

it.each([
  ['dontcleanmydesk://login?code=a%2Bb', '/login?code=a%2Bb'], ['dontcleanmydesk://login/?code=x#', '/login?code=x'],
  ['dontcleanmydesk:///login?error=access_denied&error_code=otp_expired', '/login?error=access_denied&error_code=otp_expired'],
  ['dontcleanmydesk://login?error=access_denied#error=access_denied', '/login?error=access_denied'],
  ['dontcleanmydesk://login', '/login'], ['dontcleanmydesk://login-other?code=x', 'dontcleanmydesk://login-other?code=x'],
])('메일 링크 %s는 %s로 연다', async (path, expected) => {
  // 밀린 공유가 있어도 한 번만 쓸 수 있는 code를 먼저 연다.
  world.raw = expected.startsWith('/login') ? [{ shareType: 'text', value: 'A' }] : [];
  const { redirectSystemPath } = await import('@/app/+native-intent');
  for (const initial of [true, false]) expect(await redirectSystemPath({ path, initial })).toBe(expected);
});

it('위젯과 공유 진입은 로그인 주소와 상관없이 그대로 연다', async () => {
  const { redirectSystemPath } = await import('@/app/+native-intent');
  expect(await redirectSystemPath({ path: 'dontcleanmydesk:///?compose=1', initial: false })).toBe('/?compose=1');
  world.raw = [{ shareType: 'text', value: 'A' }];
  expect(await redirectSystemPath({ path: 'dontcleanmydesk://expo-sharing', initial: false })).toBe('/capture');
});

it('Android 시작 때 이미 받은 공유는 다시 열지 않고 새 공유만 연다', async () => {
  const incoming = await coldShare(null);
  const { redirectSystemPath } = await import('@/app/+native-intent');
  const start = { path: 'dontcleanmydesk:///', initial: true };
  expect(await redirectSystemPath(start)).toBe(start.path);
  world.raw = [{ shareType: 'text', value: 'B' }];
  expect(await redirectSystemPath(start)).toBe('/capture');
  expect(incoming.snapshot().draft?.content).toBe('B');
  incoming.discard(incoming.snapshot().id);
  expect(await redirectSystemPath(start)).toBe(start.path);
  expect(world.inboxReads).toBe(0);
});
