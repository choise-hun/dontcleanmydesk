import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

import { coverTints, tokens } from './tokens';

const css = readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8');
const light = new Map([...css.slice(0, css.indexOf('}')).matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));

it('표지 색 8개가 --art-1~8이 가리키는 값과 같다', () => {
  expect(coverTints).toHaveLength(8);
  expect(coverTints).toEqual(coverTints.map((_, i) =>
    light.get(light.get(`art-${i + 1}`)?.match(/^var\(--([\w-]+)\)$/)?.[1] ?? '')));
});

it('네이티브 토큰이 tokens.css 라이트 값과 같다', () => {
  const native = Object.entries(tokens).map(([name, value]) =>
    [name.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`),
      typeof value === 'number' ? `${value}px` : value]);
  expect(native.length).toBeGreaterThan(10);
  expect(native).toEqual(native.map(([name]) => [name, light.get(name)]));
});
