import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { book, collage, memoryDb, NOW, placement } from '@/data/notes.testSupport';

import { collageAlgoConfig } from './collageAlgo';
import { debounceNotebookMoveSave } from './notebookMoveSave.native';
import { useNotebookSpread } from './useNotebookSpread';

const { platform, save } = vi.hoisted(() => ({
  platform: { OS: 'ios' },
  save: vi.fn(async () => undefined),
}));
vi.mock('react-native', () => ({ Platform: platform }));
vi.mock('@/data/notes', async (importOriginal) => ({
  ...await importOriginal(),
  notes: { saveCollageState: save },
}));
vi.mock('@/data/syncEngine', () => ({ syncEngine: { getStatus: () => ({ user: null }) } }));

const point = { x: -0.2, y: 0.1 };

async function setup(os, filtered = false) {
  platform.OS = os;
  const { repo } = memoryDb({ books: [book('book')] });
  const item = await repo.addTextItem('조각', 'book');
  const before = placement(item.id);
  const stored = collage('book', [before]);
  const filter = filtered ? { key: 'matched', ids: new Set([item.id]) } : null;
  const debounceMoveSave = os === 'web' || debounceNotebookMoveSave();
  let spread;
  function Probe() {
    spread = useNotebookSpread({
      debounceMoveSave, items: [item], bookId: 'book', stored, hidden: false, filter,
      onError: () => undefined, subscribeLeave: () => () => undefined,
    });
    if (spread.target === 0) spread.setWidth(390);
    return null;
  }
  // 저장 타이머만 검증하기 위해 브라우저의 화면 이탈·초기 배치 effect 없이 훅을 렌더한다.
  renderToString(createElement(Probe));
  expect(spread.visible).toEqual([before]);
  return { spread, before };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubEnv('EXPO_OS', undefined);
  save.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it('Android 이동은 지연 타이머 없이 저장 큐에 들어간다', async () => {
  const { spread, before } = await setup('android');
  spread.move(before, point);
  await vi.advanceTimersByTimeAsync(0);
  expect(save).toHaveBeenCalledExactlyOnceWith('book', expect.objectContaining({
    placements: [expect.objectContaining({ ...point, z: before.z + 1 })],
  }));
});

it.each(['web', 'ios'])('%s 이동은 300ms 뒤에 저장한다', async (os) => {
  const { spread, before } = await setup(os);
  spread.move(before, point);
  await vi.advanceTimersByTimeAsync(collageAlgoConfig.saveDebounceMs - 1);
  expect(save).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(save).toHaveBeenCalledExactlyOnceWith('book', expect.objectContaining({
    placements: [expect.objectContaining({ ...point, z: before.z + 1 })],
  }));
});

it.each(['android', 'web', 'ios'])('%s 필터 중 이동·섞기는 배치를 저장하지 않는다', async (os) => {
  const { spread, before } = await setup(os, true);
  spread.move(before, point);
  spread.shuffle();
  await vi.runAllTimersAsync();
  expect(save).not.toHaveBeenCalled();
});
