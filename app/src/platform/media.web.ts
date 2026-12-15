// 웹 전용 미디어 후처리(WP-2-3 D15·D16·D25). 저장 트랜잭션 밖에서만 호출한다.
import { useEffect, useState } from 'react';

import { parseId3Cover } from '@/core/id3';
import type { AttachmentKind } from '@/data/capture';
import { COVER_IMAGE_MAX_BYTES, type MediaInfo, notes } from '@/data/notes';

const LONG_EDGE = 512;
const QUALITY = 0.82;
const ID3_SCAN_BYTES = 10 * 1024 * 1024;
const NO_INFO: MediaInfo = { width: null, height: null, durationMs: null, thumbnail: null };

type Source = NonNullable<MediaInfo['thumbnail']>['source'];

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

function once(target: HTMLMediaElement, event: string, ms: number): Promise<void> {
  return withTimeout(new Promise<void>((resolve, reject) => {
    const done = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(target.error ?? new Error('media_error')); };
    const cleanup = () => {
      target.removeEventListener(event, done);
      target.removeEventListener('error', fail);
    };
    target.addEventListener(event, done);
    target.addEventListener('error', fail);
  }), ms);
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));
}

/** 긴 변 512px로 줄여(확대 없음) WebP로 인코딩한다. 테두리·질감은 그리지 않는다(FR-THM-04). */
async function encode(image: CanvasImageSource, width: number, height: number, source: Source) {
  if (!width || !height) return null;
  const scale = Math.min(1, LONG_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  let blob = await toBlob(canvas, 'image/webp');
  // WebP 인코딩을 못 하는 브라우저는 PNG를 돌려준다 → JPEG로 다시 만든다(D15).
  if (blob?.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg');
  return blob ? { blob, source } : null;
}

async function bitmapThumb(blob: Blob, ms: number, source: Source) {
  let timedOut = false;
  const pending = createImageBitmap(blob).then(bitmap => {
    if (timedOut) bitmap.close();
    return bitmap;
  });
  const bitmap = await withTimeout(pending, ms).catch(error => {
    timedOut = true;
    throw error;
  });
  try {
    return { width: bitmap.width, height: bitmap.height, thumbnail: await withTimeout(encode(bitmap, bitmap.width, bitmap.height, source), ms) };
  } finally {
    bitmap.close();
  }
}

/** 사용자 썸네일은 스킨 없이 인코딩하고 선택에 실패하면 기존 썸네일을 유지한다. */
export async function encodeUserThumbnail(file: Blob): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.size === 0 || file.size > COVER_IMAGE_MAX_BYTES) {
    throw new Error('invalid_thumbnail_image');
  }
  const { thumbnail } = await bitmapThumb(file, 8000, 'resize');
  if (!thumbnail || !['image/webp', 'image/jpeg'].includes(thumbnail.blob.type)) {
    throw new Error('thumbnail_encoding_failed');
  }
  return thumbnail.blob;
}

function release(element: HTMLMediaElement, url: string) {
  element.pause();
  element.removeAttribute('src');
  element.load();
  URL.revokeObjectURL(url);
}

async function videoInfo(blob: Blob, ms: number): Promise<MediaInfo> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const info: MediaInfo = { ...NO_INFO };
  try {
    const metadata = once(video, 'loadedmetadata', ms);
    video.src = url;
    await metadata;
    info.width = video.videoWidth || null;
    info.height = video.videoHeight || null;
    if (Number.isFinite(video.duration)) info.durationMs = Math.round(video.duration * 1000);
    const seeked = once(video, 'seeked', ms);
    video.currentTime = Number.isFinite(video.duration) ? Math.min(1, video.duration * 0.25) : 0;
    await seeked;
    info.thumbnail = await withTimeout(encode(video, video.videoWidth, video.videoHeight, 'frame'), ms);
  } catch (cause) {
    console.warn('[thumb]', 'video', cause);
  } finally {
    release(video, url);
  }
  return info;
}

async function musicInfo(blob: Blob, ms: number): Promise<MediaInfo> {
  const info: MediaInfo = { ...NO_INFO };
  try {
    const cover = parseId3Cover(await withTimeout(blob.slice(0, Math.min(blob.size, ID3_SCAN_BYTES)).arrayBuffer(), ms));
    if (cover) {
      const coverBlob = new Blob([cover.data.slice()], { type: cover.mime });
      info.thumbnail = (await bitmapThumb(coverBlob, ms, 'cover')).thumbnail;
    }
  } catch (cause) {
    console.warn('[thumb]', 'cover', cause);
  }
  const url = URL.createObjectURL(blob);
  const audio = document.createElement('audio');
  audio.preload = 'metadata';
  try {
    const metadata = once(audio, 'loadedmetadata', ms);
    audio.src = url;
    await metadata;
    if (Number.isFinite(audio.duration)) info.durationMs = Math.round(audio.duration * 1000);
  } catch (cause) {
    console.warn('[thumb]', 'audio', cause);
  } finally {
    release(audio, url);
  }
  return info;
}

/** 실패·시간 초과여도 reject하지 않고 얻은 값만 돌려준다(D13). */
export async function inspectMedia(blob: Blob, kind: AttachmentKind, opts: { timeoutMs?: number } = {}): Promise<MediaInfo> {
  const ms = opts.timeoutMs ?? 8000;
  if (kind === 'video') return videoInfo(blob, ms);
  if (kind === 'music') return musicInfo(blob, ms);
  try {
    return { ...NO_INFO, ...(await bitmapThumb(blob, ms, 'resize')) };
  } catch (cause) {
    // HEIC 등 디코드 실패는 절차 얼굴로 남긴다.
    console.warn('[thumb]', 'image', cause);
    return NO_INFO;
  }
}

const COVER_LONG_EDGE = 1200;
const COVER_MAX_BYTES = 20 * 1024 * 1024;

/** 사용자 표지: 가운데 기준 3:4로 자르고 긴 변 1200px로 줄여 WebP(미지원 시 JPEG)로 만든다(FR-BOOK-02, Q-16-c). */
export async function cropCover(file: Blob, opts: { timeoutMs?: number } = {}): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.size > COVER_MAX_BYTES) throw new Error('cover_invalid');
  const ms = opts.timeoutMs ?? 8000;
  const bitmap = await withTimeout(createImageBitmap(file), ms);
  try {
    const wide = bitmap.width * 4 > bitmap.height * 3;
    const sw = wide ? Math.floor(bitmap.height * 3 / 4) : bitmap.width;
    const sh = wide ? bitmap.height : Math.floor(bitmap.width * 4 / 3);
    if (sw < 1 || sh < 1) throw new Error('cover_invalid');
    const scale = Math.min(1, COVER_LONG_EDGE / sh);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('cover_invalid');
    context.drawImage(bitmap, Math.floor((bitmap.width - sw) / 2), Math.floor((bitmap.height - sh) / 2), sw, sh,
      0, 0, canvas.width, canvas.height);
    // canvas.toBlob은 미지원 형식이면 PNG를 돌려준다(MDN) → JPEG로 다시 만든다(D15).
    let blob = await toBlob(canvas, 'image/webp');
    if (blob?.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg');
    if (!blob) throw new Error('cover_invalid');
    return blob;
  } finally {
    bitmap.close();
  }
}

/** 저장 blob의 객체 URL. 늦게 온 결과는 버리고 언마운트·URI 변경 때 revoke한다(D25). */
export function useFileUrl(localUri: string | null): string | null {
  const [state, setState] = useState<{ uri: string; url: string } | null>(null);
  useEffect(() => {
    if (!localUri) return;
    let current = true;
    let url: string | null = null;
    notes.readFile(localUri).then((blob) => {
      if (!current || !blob) return;
      url = URL.createObjectURL(blob);
      setState({ uri: localUri, url });
    }).catch((cause: unknown) => console.warn('[thumb]', 'read', cause));
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [localUri]);
  return state && state.uri === localUri ? state.url : null;
}
