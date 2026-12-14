import { afterEach, describe, expect, it, vi } from 'vitest';

const reloadMock = vi.fn(async () => undefined);
const startSyncMock = vi.fn(() => () => undefined);
const startMotionMock = vi.fn(() => () => undefined);

vi.mock('@/data/notes', () => ({
  NOTES_SYNC_CHANNEL: 'collage-notes-sync',
  notes: { reload: reloadMock },
}));

vi.mock('@/data/syncEngine', () => ({
  syncEngine: { start: startSyncMock },
}));

vi.mock('@/features/settings/reduceMotion.web', () => ({
  startMotionPreference: startMotionMock,
}));

describe('setupPwa cross-tab refresh', () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('reloads notes on broadcast messages and focus/visibility return, then cleans up', async () => {
    const winListeners = new Map<string, Set<() => void>>();
    const docListeners = new Map<string, Set<() => void>>();
    const channels: { name: string; onmessage: ((e: MessageEvent) => void) | null; close: ReturnType<typeof vi.fn> }[] = [];
    const doc = {
      visibilityState: 'hidden',
      querySelector: vi.fn(() => ({})),
      head: { appendChild: vi.fn() },
      addEventListener: vi.fn((type: string, fn: () => void) => {
        const set = docListeners.get(type) ?? new Set();
        set.add(fn);
        docListeners.set(type, set);
      }),
      removeEventListener: vi.fn((type: string, fn: () => void) => {
        docListeners.get(type)?.delete(fn);
      }),
    };
    const win = {
      addEventListener: vi.fn((type: string, fn: () => void) => {
        const set = winListeners.get(type) ?? new Set();
        set.add(fn);
        winListeners.set(type, set);
      }),
      removeEventListener: vi.fn((type: string, fn: () => void) => {
        winListeners.get(type)?.delete(fn);
      }),
    };
    class FakeBroadcastChannel {
      onmessage: ((e: MessageEvent) => void) | null = null;
      close = vi.fn();
      constructor(readonly name: string) {
        channels.push(this);
      }
    }

    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);

    const { setupPwa } = await import('./pwa.web');
    const stop = setupPwa();

    expect(channels).toHaveLength(1);
    expect(channels[0].name).toBe('collage-notes-sync');

    channels[0].onmessage?.({ data: { type: 'captured' } } as MessageEvent);
    expect(reloadMock).toHaveBeenCalledTimes(1);

    for (const fn of winListeners.get('focus') ?? []) fn();
    expect(reloadMock).toHaveBeenCalledTimes(2);

    doc.visibilityState = 'hidden';
    for (const fn of docListeners.get('visibilitychange') ?? []) fn();
    expect(reloadMock).toHaveBeenCalledTimes(2);

    doc.visibilityState = 'visible';
    for (const fn of docListeners.get('visibilitychange') ?? []) fn();
    expect(reloadMock).toHaveBeenCalledTimes(3);

    stop?.();
    expect(channels[0].close).toHaveBeenCalledOnce();
    expect(winListeners.get('focus')?.size).toBe(0);
    expect(docListeners.get('visibilitychange')?.size).toBe(0);
  });
});
