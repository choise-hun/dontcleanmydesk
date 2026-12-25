import { expect, it, vi } from 'vitest';

vi.mock('./notes', () => {
  throw new Error('localDb 초기화 중 notes를 다시 불러왔습니다.');
});

it('네이티브 DB는 notes 저장소를 불러오지 않고 초기화된다', async () => {
  const { localDb } = await import('./localDb');
  expect(localDb.open).toBeTypeOf('function');
});

it('웹 DB는 notes 저장소를 불러오지 않고 초기화된다', async () => {
  const { localDb } = await import('./localDb.web');
  expect(localDb.open).toBeTypeOf('function');
});
