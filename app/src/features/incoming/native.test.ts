import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  user: undefined as { id: string } | undefined,
  localOwner: null as string | null,
  notify: () => {},
  raw: [] as { shareType: string; value: string }[],
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'id' }));
vi.mock('expo-file-system', () => ({ File: class {}, Paths: { cache: { uri: 'file:///cache/' } } }));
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

beforeEach(() => { vi.resetModules(); });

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
