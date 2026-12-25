import { describe, expect, it } from 'vitest';

import { pieceFrame, toPoint } from './pieceLayout';
import { aspect } from './useNotebookSpread';

const phone = { windowWidth: 390, fontScale: 1, hasImage: false };
const area = { width: 338, height: 560 };

describe('pieceLayout', () => {
  it('저장 좌표와 화면 위치를 왕복해도 같다', () => {
    const point = { x: 0.1, y: -0.2 * aspect };
    const { x, y } = pieceFrame('text', point, area, phone);
    expect(x).toBeCloseTo(0.6 * area.width);
    expect(y).toBeCloseTo(0.3 * area.height);
    expect(toPoint(x, y, area).x).toBeCloseTo(point.x);
    expect(toPoint(x, y, area).y).toBeCloseTo(point.y);
  });

  it('폭은 웹의 clamp와 같고 가장자리에서 판 밖으로 나가지 않는다', () => {
    expect(pieceFrame('text', { x: 0, y: 0 }, area, phone).width).toBe(118);
    expect(pieceFrame('link', { x: 0, y: 0 }, area, { ...phone, windowWidth: 1000 }).width).toBe(190);
    expect(pieceFrame('image', { x: 0, y: 0 }, area, { ...phone, windowWidth: 2000 }).width).toBe(176);
    const corner = pieceFrame('text', { x: 0.5, y: aspect / 2 }, area, phone);
    expect(corner.x).toBe(area.width - 118 / 2 - 5);
    expect(corner.y).toBe(area.height - 46);
    expect(pieceFrame('text', { x: -0.5, y: -aspect / 2 }, area, { ...phone, hasImage: true }).y).toBe(91);
    expect(pieceFrame('text', { x: -0.5, y: -aspect / 2 }, area, { ...phone, fontScale: 2 }).y).toBe(92);
  });

  it('판이 조각보다 낮으면 가운데에 둔다', () => {
    expect(pieceFrame('image', { x: 0, y: aspect / 2 }, { width: 338, height: 100 }, phone).y).toBe(50);
  });

  it('판 밖으로 끈 위치는 가장자리로 막는다', () => {
    expect(toPoint(-40, area.height + 40, area)).toEqual({ x: -0.5, y: aspect / 2 });
  });
});
