import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { expect, it, vi } from 'vitest';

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

it('OS·명시 다크와 네이티브 다크의 색과 표지 8종이 같다', async () => {
  const { darkTokens, darkCoverTints } = await import('./tokens');
  const blocks = css.split('}').slice(1,3).map(block => new Map(
    [...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m => [m[1],m[2]])));
  expect(blocks[0]).toEqual(blocks[1]);
  expect(Object.keys(darkTokens)).toEqual(Object.keys(tokens));
  for (const [key,value] of Object.entries(darkTokens)) {
    const name = key.replace(/[A-Z]/g, c => '-'+c.toLowerCase());
    expect(blocks[0].get(name)).toBe(typeof value === 'number' ? `${value}px` : value);
  }
  expect(darkCoverTints).toEqual(coverTints.map((_,i) =>
    blocks[0].get(blocks[0].get(`art-${i+1}`)!.slice(6,-1))));
  for (const palette of [tokens,darkTokens]) {
    expect(Object.keys(palette).filter(k => palette[k as keyof typeof tokens] === '#FFFFFF')).toEqual(['recentInk','zine1']);
  }
});

it('본문·보조 글자·양쪽 표지·최근 배지의 글자 대비는 두 외관에서 4.5 이상이다', async () => {
  const { darkTokens } = await import('./tokens');
  function luminance(hex: string) {
    const [r, g, b] = [1, 3, 5].map(start => {
      const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  for (const p of [tokens, darkTokens]) {
    for (const [fg, bg] of [
      [p.ink, p.bg], [p.muted, p.bg], [p.ink, p.paper], [p.muted, p.paper],
      [p.fill1Ink, p.fill1Solid], [p.recentInk, p.recentBadge],
      [p.coverDark, p.zine1], [p.coverDark, p.zine2],
      [p.coverLight, p.zine3], [p.coverLight, p.zine4],
    ]) {
      const [a, b] = [luminance(fg), luminance(bg)];
      expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), fg + ' / ' + bg).toBeGreaterThanOrEqual(4.5);
    }
  }
});

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

it('표지 16종은 두 모드에서 같은 9색을 쓰며 4번 무늬와 단색을 구분한다', async () => {
  const { darkTokens } = await import('./tokens');
  const { coverTint } = await import('./usePalette');
  const art = ['#D8D6C9','#CDCDCB','#303236','#EF8E01','#E65416','#FA2D1A','#0032AC','#015551'];
  for (const palette of [tokens, darkTokens]) {
    for (const [i,color] of art.entries()) {
      expect(coverTint(palette, `cover-${i+1}`)).toBe(color);
      expect(coverTint(palette, `solid-${i+1}`)).toBe(i === 3 ? '#1E223D' : color);
    }
  }
});
