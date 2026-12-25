import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { book, collage, memoryDb, NOW, placement } from '@/data/notes.testSupport';

import { useNotebookSpread } from './useNotebookSpread';

const { save } = vi.hoisted(() => ({ save: vi.fn(async () => undefined) }));
vi.mock('@/data/notes', async (importOriginal) => ({
  ...await importOriginal(),
  notes: { saveCollageState: save },
}));
vi.mock('@/data/syncEngine', () => ({ syncEngine: { getStatus: () => ({ user: null }) } }));

const point = { x: -0.2, y: 0.1 };

async function setup(filtered = false, overrides = {}) {
  const { repo } = memoryDb({ books: [book('book')] });
  const item = await repo.addTextItem('조각', 'book');
  const before = placement(item.id, overrides);
  const stored = collage('book', [before]);
  const filter = filtered ? { key: 'matched', ids: new Set([item.id]) } : null;
  let spread;
  function Probe() {
    spread = useNotebookSpread({
      items: [item], bookId: 'book', stored, hidden: false, filter,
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
  save.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

it('이동은 기다리지 않고 저장해 300ms 안에 끝난다(FR-COL-07)', async () => {
  const done = vi.fn();
  // 저장 자체가 250ms 걸려도 기준 안에 끝나야 한다. 앞에 지연을 두면 넘친다.
  save.mockImplementationOnce(() => new Promise((resolve) => { setTimeout(() => { done(); resolve(); }, 250); }));
  const { spread, before } = await setup();
  spread.move(before, point);
  await vi.advanceTimersByTimeAsync(300);
  expect(save).toHaveBeenCalledExactlyOnceWith('book', expect.objectContaining({
    placements: [expect.objectContaining({ ...point, z: before.z + 1 })],
  }));
  expect(done).toHaveBeenCalledOnce();
});

it('필터 중 이동·섞기는 배치를 저장하지 않는다', async () => {
  const { spread, before } = await setup(true);
  spread.move(before, point);
  spread.shuffle();
  await vi.runAllTimersAsync();
  expect(save).not.toHaveBeenCalled();
});

it('끄는 중 같은 조각이 동기화돼도 손을 놓은 위치를 최신 배치에 반영한다', async () => {
  const { spread, before } = await setup(false, { updatedAt: NOW + 1 });
  // 시작 때 잡은 배치는 이전 버전이고, 놓을 때 훅이 보는 before는 동기화된 최신 버전이다.
  const start = { ...before, updatedAt: before.updatedAt - 1, rotation: before.rotation + 1 };
  spread.move(start, point);
  await vi.runAllTimersAsync();
  expect(save).toHaveBeenCalledExactlyOnceWith('book', expect.objectContaining({
    placements: [expect.objectContaining({ ...point, rotation: before.rotation, updatedAt: before.updatedAt + 1 })],
  }));
});

it('끌기 시작 후 빠졌다가 새로 배치된 조각에는 이전 이동을 적용하지 않는다', async () => {
  const { spread, before } = await setup(false, { placedAt: NOW + 1, updatedAt: NOW + 1 });
  spread.move({ ...before, placedAt: NOW, updatedAt: NOW }, point);
  spread.move({ ...before, itemId: 'gone' }, point);
  await vi.runAllTimersAsync();
  expect(save).not.toHaveBeenCalled();
});
