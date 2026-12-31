import { describe, expect, it } from 'vitest';

import { parseId3Cover } from './id3';

describe('ID3 커버', () => {
  it('APIC 프레임에서 이미지를 꺼낸다', () => {
    const jpeg = [0xff, 0xd8, ...Array(30).fill(7)];
    const mime = [...'image/jpeg'].map((c) => c.charCodeAt(0));
    const body = [0, ...mime, 0, 3, 0, ...jpeg]; // enc, mime\0, type, desc\0, data
    const frame = [...'APIC'].map((c) => c.charCodeAt(0)).concat([0, 0, 0, body.length, 0, 0], body);
    const size = frame.length;
    const tag = [0x49, 0x44, 0x33, 3, 0, 0, 0, 0, (size >> 7) & 0x7f, size & 0x7f, ...frame];
    const cover = parseId3Cover(new Uint8Array(tag));
    expect(cover?.mime).toBe('image/jpeg');
    expect(cover?.data.length).toBe(jpeg.length);
  });
});
