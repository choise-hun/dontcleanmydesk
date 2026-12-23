import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CollageState } from '@/data/notes';

import { collageAlgoConfig } from './collageAlgo';
import { createCollageWriter } from './collageWriter';

const state = (updatedAt: number): CollageState => ({ bookId: 'b1', placements: [], lastCycleAt: 0, updatedAt, deletedAt: null });

function setup() {
  const saved: number[] = [];
  const log: string[] = [];
  const control = { user: 'A', fail: false, gate: Promise.resolve() };
  const optimistic: (number | null)[] = [];
  const onError = vi.fn();
  const writer = createCollageWriter({
    save: async (next) => {
      await control.gate;
      if (control.fail) throw new Error('disk');
      saved.push(next.updatedAt);
      log.push(`save${next.updatedAt}`);
    },
    allowed: () => control.user === 'A',
    onOptimistic: (next) => optimistic.push(next?.updatedAt ?? null),
    onError,
  });
  return { writer, saved, log, control, optimistic, onError };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

describe('createCollageWriter', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('연달아 옮기면 마지막 배치만 지연 뒤 한 번 저장한다', async () => {
    const { writer, saved, optimistic } = setup();
    writer.commit(state(1), true);
    await vi.advanceTimersByTimeAsync(collageAlgoConfig.saveDebounceMs - 1);
    writer.commit(state(2), true);
    // 첫 이동의 지연이 끝나는 시각에는 아직 저장하지 않는다.
    await vi.advanceTimersByTimeAsync(collageAlgoConfig.saveDebounceMs - 1);
    expect(saved).toEqual([]);
    expect(writer.latest()?.updatedAt).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(saved).toEqual([2]);
    expect(optimistic).toEqual([1, 2, null]);
    expect(writer.latest()).toBeNull();
  });

  it('옮긴 직후 화면을 떠나면 기다리지 않고 저장하고, 결과는 화면에 알리지 않는다', async () => {
    const { writer, saved, optimistic } = setup();
    writer.commit(state(1), true);
    writer.flush();
    writer.detach();
    await settle();
    expect(saved).toEqual([1]);
    expect(optimistic).toEqual([1]);
    await vi.advanceTimersByTimeAsync(collageAlgoConfig.saveDebounceMs);
    expect(saved).toEqual([1]);
  });

  it('계정이 바뀐 뒤의 늦은 저장과 기록은 버린다', async () => {
    const { writer, saved, control, onError } = setup();
    const seen = vi.fn(async () => undefined);
    writer.commit(state(1), true);
    writer.after(seen);
    control.user = 'B';
    await vi.advanceTimersByTimeAsync(collageAlgoConfig.saveDebounceMs);
    expect(saved).toEqual([]);
    expect(seen).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('저장하는 동안 또 옮기면 앞 저장이 끝나도 새 배치를 화면에 남긴다', async () => {
    const { writer, saved, control, optimistic } = setup();
    let open = () => undefined as void;
    control.gate = new Promise((resolve) => { open = resolve; });
    writer.commit(state(1));
    await settle();
    writer.commit(state(2), true);
    open();
    await settle();
    expect(saved).toEqual([1]);
    expect(optimistic).toEqual([1, 2]);
    await vi.advanceTimersByTimeAsync(collageAlgoConfig.saveDebounceMs);
    expect(saved).toEqual([1, 2]);
    expect(optimistic).toEqual([1, 2, null]);
  });

  it('실패하면 알리고 배치를 보관했다가 다음 flush에서 다시 저장한다', async () => {
    const { writer, saved, control, onError } = setup();
    control.fail = true;
    writer.commit(state(1));
    await settle();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(writer.latest()?.updatedAt).toBe(1);
    control.fail = false;
    writer.flush();
    await settle();
    expect(saved).toEqual([1]);
  });

  it('본 횟수 기록은 앞선 배치 저장 뒤에 실행한다', async () => {
    const { writer, log } = setup();
    writer.commit(state(1), true);
    writer.flush();
    writer.after(async () => { log.push('seen'); });
    await settle();
    expect(log).toEqual(['save1', 'seen']);
  });
});
