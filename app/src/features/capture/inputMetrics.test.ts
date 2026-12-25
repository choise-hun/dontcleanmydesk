import { expect, it } from 'vitest';

import { inputMetrics } from './inputMetrics';

it('기본 글자에서는 확정된 크기를 그대로 쓴다', () => {
  expect(inputMetrics(1)).toEqual({ lineHeight: 24, height: 98, maxHeight: 150 });
});

// 2: Android 최대, 3.571: iOS 손쉬운 사용 최대
it.each([0.8, 1.353, 2, 2.143, 3.143, 3.571])('글자 %s배에서도 두 줄이 들어가고 글자보다 줄이 높다', (scale) => {
  const { lineHeight, height, maxHeight } = inputMetrics(scale);
  expect(height - 20).toBeGreaterThanOrEqual(lineHeight * scale * 2);
  expect(maxHeight).toBeGreaterThanOrEqual(height);
  expect(lineHeight).toBeGreaterThanOrEqual(15 * 1.3);
});
