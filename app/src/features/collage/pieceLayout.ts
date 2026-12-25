import { clamp } from '@/core/random';
import type { ItemType } from '@/data/notes';
import type { Point2D } from '@/desk/preview/collageLayout';

import { aspect } from './useNotebookSpread';

export interface Area { width: number; height: number }

// NotebookSpread2D.web.tsx의 pieceGeometry와 같은 값이다.
const pieceGeometry = {
  text: { min: 118, ratio: 0.18, max: 194, verticalMargin: 46 },
  link: { min: 134, ratio: 0.19, max: 208, verticalMargin: 58 },
  media: { min: 108, ratio: 0.16, max: 176, verticalMargin: 90 },
};
const imageMargin = 45;
const edge = 5;

export function pieceKind(type: ItemType): keyof typeof pieceGeometry {
  return type === 'text' || type === 'link' ? type : 'media';
}

/** 조각의 폭과, 판 밖으로 나가지 않게 막은 중심(px). 웹의 CSS clamp와 같은 식이다. */
export function pieceFrame(type: ItemType, point: Point2D, area: Area, { windowWidth, fontScale, hasImage }: {
  windowWidth: number; fontScale: number; hasImage: boolean;
}) {
  const kind = pieceKind(type);
  const { min, ratio, max, verticalMargin } = pieceGeometry[kind];
  const width = clamp(windowWidth * ratio, min, max);
  const marginX = width / 2 + edge;
  const marginY = (verticalMargin + (kind !== 'media' && hasImage ? imageMargin : 0)) * Math.max(1, fontScale);
  return {
    width,
    x: clamp((point.x + 0.5) * area.width, marginX, Math.max(marginX, area.width - marginX)),
    y: clamp((point.y / aspect + 0.5) * area.height, Math.min(marginY, area.height / 2), Math.max(area.height / 2, area.height - marginY)),
  };
}

/** 판 안의 px 위치를 저장 좌표로 바꾼다. 판을 벗어난 값은 가장자리로 막는다. */
export function toPoint(x: number, y: number, area: Area): Point2D {
  return {
    x: clamp(x / area.width - 0.5, -0.5, 0.5),
    y: clamp((y / area.height - 0.5) * aspect, -aspect / 2, aspect / 2),
  };
}
