import { describe, expect, it } from 'vitest';

import { acceptFiles } from '@/features/capture/saveMessage';

import {
  checkFile, classifyMime, classifyText, classifyUrl, FILE_LIMIT_BYTES, LINK_HOSTS, mimeOf, proceduralFace, soleUrl,
} from './capture';

describe('WP-2-3 capture', () => {
  it('U-20 분류 표 전체와 유사 도메인·비허용 스킴을 규칙대로 판정한다', () => {
    for (const host of LINK_HOSTS.video) {
      expect(classifyUrl(`https://${host}/watch?v=1`)).toBe('video');
      expect(classifyUrl(`https://www.${host}/watch?v=1`)).toBe('video');
      expect(classifyUrl(`https://m.${host}/watch?v=1`)).toBe('video');
      expect(classifyText(`https://${host}/abc`)).toEqual({ type: 'video', sourceUrl: `https://${host}/abc` });
    }
    for (const host of LINK_HOSTS.music) {
      expect(classifyUrl(`https://${host}/track/1`)).toBe('music');
      expect(classifyUrl(`https://www.${host}/track/1`)).toBe('music');
      expect(classifyUrl(`https://m.${host}/track/1`)).toBe('music');
      expect(classifyText(`https://${host}/track/1`)).toEqual({ type: 'music', sourceUrl: `https://${host}/track/1` });
    }

    expect(classifyText('https://youtube.com.evil.com/x')).toEqual({
      type: 'link', sourceUrl: 'https://youtube.com.evil.com/x',
    });
    expect(classifyText('https://evil-youtube.com/x')).toEqual({
      type: 'link', sourceUrl: 'https://evil-youtube.com/x',
    });
    expect(classifyText('https://spotify.com/track/1')).toEqual({
      type: 'link', sourceUrl: 'https://spotify.com/track/1',
    });
    expect(classifyText('https://music.youtube.com/watch?v=1')).toEqual({
      type: 'video', sourceUrl: 'https://music.youtube.com/watch?v=1',
    });
    expect(classifyText('HTTPS://WWW.YOUTUBE.COM./watch?v=1')).toEqual({
      type: 'video', sourceUrl: 'HTTPS://WWW.YOUTUBE.COM./watch?v=1',
    });
    expect(soleUrl('  https://youtu.be/x  ')).toBe('https://youtu.be/x');
    expect(classifyText('  https://youtu.be/x  ')).toEqual({ type: 'video', sourceUrl: 'https://youtu.be/x' });

    for (const text of [
      '메모 https://youtu.be/x',
      'www.x.com',
      'ftp://example.com/a',
      'javascript:alert(1)',
      'https://a.com https://b.com',
      '   ',
    ]) {
      expect(soleUrl(text)).toBeNull();
      expect(classifyText(text)).toEqual({ type: 'text', sourceUrl: null });
    }
  });

  it('U-21 파일 MIME·크기 경계 검사와 결정적 절차 얼굴을 확인한다', () => {
    expect(classifyMime('image/png')).toBe('image');
    expect(classifyMime('VIDEO/MP4')).toBe('video');
    expect(classifyMime('Audio/MPEG')).toBe('music');
    expect(classifyMime('')).toBeNull();
    expect(classifyMime('application/pdf')).toBeNull();
    expect(classifyMime('text/plain')).toBeNull();

    for (const [kind, mime, limit] of [
      ['image', 'image/jpeg', FILE_LIMIT_BYTES.image],
      ['music', 'audio/mp3', FILE_LIMIT_BYTES.music],
      ['video', 'video/webm', FILE_LIMIT_BYTES.video],
    ] as const) {
      expect(checkFile({ type: mime, size: limit - 1 })).toEqual({ ok: true, kind });
      expect(checkFile({ type: mime, size: limit })).toEqual({ ok: true, kind });
      expect(checkFile({ type: mime, size: limit + 1 })).toEqual({ ok: false, reason: 'file_too_large', kind });
      expect(checkFile({ type: mime, size: 0 })).toEqual({ ok: false, reason: 'file_empty', kind });
    }
    expect(checkFile({ type: 'application/pdf', size: 100 })).toEqual({
      ok: false, reason: 'file_unsupported', kind: null,
    });
    expect(checkFile({ type: 'text/plain', size: 0 })).toEqual({
      ok: false, reason: 'file_unsupported', kind: null,
    });

    const sample = { type: 'video' as const, content: 'https://youtu.be/x', title: null, sourceUrl: 'https://youtu.be/x' };
    const face1 = proceduralFace(sample);
    const face2 = proceduralFace(sample);
    expect(face1).toEqual(face2);
    expect(face1).toEqual({ pattern: face1.pattern, glyph: 'Y' });
    expect([0, 1, 2, 3]).toContain(face1.pattern);

    expect(proceduralFace({ type: 'text', content: '가나다', title: null, sourceUrl: null }).glyph).toBe('가');
    expect(proceduralFace({ type: 'text', content: '   ', title: null, sourceUrl: null }).glyph).toBe('T');
    expect(proceduralFace({ type: 'image', content: '![[1]]', title: null, sourceUrl: null }).glyph).toBe('I');
    expect(proceduralFace({ type: 'music', content: '![[1]]', title: null, sourceUrl: null }).glyph).toBe('M');
    expect(proceduralFace({ type: 'link', content: '', title: null, sourceUrl: null }).glyph).toBe('L');

    const imgFace = proceduralFace({ type: 'image', content: 'same', title: 'same', sourceUrl: null });
    const vidFace = proceduralFace({ type: 'video', content: 'same', title: 'same', sourceUrl: null });
    expect(imgFace).not.toEqual(vidFace);

    const start = performance.now();
    for (let i = 0; i < 1000; i++) {
      proceduralFace({ type: 'text', content: `메모 ${i}`, title: null, sourceUrl: null });
    }
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(50);
  });

  it('MIME이 비거나 뭉뚱그려 오면 확장자로 보완하고, 모르는 파일은 그대로 거절된다', () => {
    expect(mimeOf('', 'IMG_0001.HEIC')).toBe('image/heic');
    expect(mimeOf(undefined, 'clip.mov')).toBe('video/quicktime');
    expect(mimeOf('application/octet-stream', 'song.m4a')).toBe('audio/mp4');
    expect(mimeOf('Image/JPEG', 'photo.png')).toBe('image/jpeg');
    for (const name of ['doc.pdf', 'README', 'x.constructor']) expect(checkFile({ type: mimeOf('', name), size: 1 }).ok).toBe(false);
  });

  it('첨부는 남은 자리만큼만 받고 빠진 첫 이유를 알린다', () => {
    const photo = (name: string, size = 1) => ({ name, type: 'image/png', size });
    expect(acceptFiles([photo('a'), photo('b')], 2)).toEqual({ accepted: [photo('a'), photo('b')], rejected: '' });
    expect(acceptFiles([photo('a'), photo('b')], 1)).toEqual({ accepted: [photo('a')], rejected: '첨부는 10개까지 담을 수 있어요.' });
    const big = photo('큰 사진', FILE_LIMIT_BYTES.image + 1);
    expect(acceptFiles([big, photo('a')], 1)).toEqual({ accepted: [photo('a')], rejected: '큰 사진: 이미지는 20MB까지 저장할 수 있어요.' });
  });
});
