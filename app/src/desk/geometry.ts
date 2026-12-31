// 조각 유형별 카드 비율.
import type { SkinKind } from '@/themes/types';

const ASPECT: Record<SkinKind, [number, number]> = {
  memo: [1, 1.05],
  polaroid: [0.9, 1.08],
  cassette: [1.3, 0.84],
  newspaper: [0.95, 1.15],
  film: [1.25, 0.86],
};

export function cardDims(skin: SkinKind, unit: number) {
  const [aw, ah] = ASPECT[skin];
  return { w: unit * aw, h: unit * ah };
}
