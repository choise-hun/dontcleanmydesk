// media.web.ts의 네이티브 짝(WP-7-2). 저장 트랜잭션 밖에서만 호출한다. 원본은 경로로 넘겨 JS 메모리에 올리지 않는다.
import { createAudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { createVideoPlayer, type SourceLoadEventPayload } from 'expo-video';
import { useEffect, useState } from 'react';
import { Image } from 'react-native';

import { parseId3Cover } from '@/core/id3';
import type { AttachmentKind } from '@/data/capture';
import { COVER_IMAGE_MAX_BYTES, type MediaInfo, notes } from '@/data/notes';

const LONG_EDGE = 512;
const COVER_LONG_EDGE = 1200;
const QUALITY = 0.82;
const ID3_SCAN_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const NO_INFO: MediaInfo = { width: null, height: null, durationMs: null, thumbnail: null };

type ImageSource = Parameters<typeof ImageManipulator.manipulate>[0];
type Bounds = Parameters<typeof ImageManipulator.manipulate>[1];
type Rendered = Awaited<ReturnType<ReturnType<typeof ImageManipulator.manipulate>['renderAsync']>>;
interface Listening { remove(): void }

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

/** 이벤트 하나를 기다리고, 끝나면(시간 초과 포함) 듣기를 멈춘다. */
async function waitFor<T>(ms: number, listen: (done: (value: T) => void, fail: (cause: unknown) => void) => Listening[]): Promise<T> {
  let listening: Listening[] = [];
  try {
    return await withTimeout(new Promise<T>((resolve, reject) => { listening = listen(resolve, reject); }), ms);
  } finally {
    listening.forEach((entry) => entry.remove());
  }
}

async function saveWebp(image: Rendered): Promise<File> {
  try {
    return new File((await image.saveAsync({ format: SaveFormat.WEBP, compress: QUALITY })).uri);
  } finally {
    image.release();
  }
}

/** 긴 변 512로 줄인다(확대 없음). 읽을 때부터 줄여 큰 사진을 통째로 풀지 않는다. 테두리·질감은 그리지 않는다(FR-THM-04). */
async function shrink(source: ImageSource): Promise<File> {
  return saveWebp(await ImageManipulator.manipulate(source, { maxWidth: LONG_EDGE, maxHeight: LONG_EDGE }).renderAsync());
}

function imageUri(file: Blob, error: string): string {
  if (!(file instanceof File) || !file.type.startsWith('image/') || !file.size || file.size > COVER_IMAGE_MAX_BYTES) throw new Error(error);
  return file.uri;
}

/** 사용자 썸네일은 스킨 없이 인코딩하고 선택에 실패하면 기존 썸네일을 유지한다. */
export async function encodeUserThumbnail(file: Blob): Promise<Blob> {
  return withTimeout(shrink(imageUri(file, 'invalid_thumbnail_image')), TIMEOUT_MS);
}

async function imageInfo(uri: string, ms: number): Promise<MediaInfo> {
  const { width, height } = await withTimeout(Image.getSize(uri), ms);
  return { ...NO_INFO, width, height, thumbnail: { blob: await withTimeout(shrink(uri), ms), source: 'resize' } };
}

async function videoInfo(uri: string, ms: number): Promise<MediaInfo> {
  const info: MediaInfo = { ...NO_INFO };
  const player = createVideoPlayer({ uri });
  try {
    player.muted = true;
    const { duration, availableVideoTracks } = await waitFor<SourceLoadEventPayload>(ms, (done, fail) => [
      player.addListener('sourceLoad', done),
      player.addListener('statusChange', ({ status, error }) => { if (status === 'error') fail(error); }),
    ]);
    const known = Number.isFinite(duration) && duration > 0;
    if (known) info.durationMs = Math.round(duration * 1000);
    const [frame] = await withTimeout(
      player.generateThumbnailsAsync([known ? Math.min(1, duration * 0.25) : 0], { maxWidth: LONG_EDGE, maxHeight: LONG_EDGE }), ms);
    const size = availableVideoTracks[0]?.size;
    if (size) {
      // 트랙 크기는 회전하기 전 값이다. 바로 선 장면과 방향이 다르면 바꾼다.
      const turned = frame && (size.width > size.height) !== (frame.width > frame.height);
      info.width = turned ? size.height : size.width;
      info.height = turned ? size.width : size.height;
    }
    if (frame) info.thumbnail = { blob: await withTimeout(shrink(frame), ms), source: 'frame' };
  } catch (cause) {
    console.warn('[thumb]', 'video', cause);
  } finally {
    player.release();
  }
  return info;
}

/** 앞 10바이트에서 태그 길이를 읽고 태그만 메모리에 올린다. */
async function readId3(file: File): Promise<Uint8Array | null> {
  const handle = file.open();
  try {
    const head = await handle.readBytes(10);
    if (String.fromCharCode(...head.subarray(0, 3)) !== 'ID3') return null;
    const length = 10 + head.subarray(6, 10).reduce((sum, byte) => sum * 128 + (byte & 0x7f), 0);
    handle.offset = 0;
    return await handle.readBytes(Math.min(length, ID3_SCAN_BYTES));
  } finally {
    handle.close();
  }
}

async function musicInfo(file: File, ms: number): Promise<MediaInfo> {
  const info: MediaInfo = { ...NO_INFO };
  try {
    const tag = await withTimeout(readId3(file), ms);
    const cover = tag && parseId3Cover(tag);
    if (cover) {
      const picture = new File(Paths.cache, `cover-${Date.now()}`);
      try {
        picture.write(cover.data);
        info.thumbnail = { blob: await withTimeout(shrink(picture.uri), ms), source: 'cover' };
      } finally {
        if (picture.exists) picture.delete();
      }
    }
  } catch (cause) {
    console.warn('[thumb]', 'cover', cause);
  }
  const player = createAudioPlayer({ uri: file.uri }, { updateInterval: 100 });
  try {
    info.durationMs = Math.round(1000 * await waitFor<number>(ms, (done) => {
      if (player.isLoaded && player.duration > 0) done(player.duration);
      return [player.addListener('playbackStatusUpdate', ({ isLoaded, duration }) => { if (isLoaded && duration > 0) done(duration); })];
    }));
  } catch (cause) {
    console.warn('[thumb]', 'audio', cause);
  } finally {
    player.remove();
  }
  return info;
}

/** 실패·시간 초과여도 reject하지 않고 얻은 값만 돌려준다(D13). */
export async function inspectMedia(blob: Blob, kind: AttachmentKind, opts: { timeoutMs?: number } = {}): Promise<MediaInfo> {
  const ms = opts.timeoutMs ?? TIMEOUT_MS;
  try {
    if (!(blob instanceof File)) throw new Error('not_a_file');
    if (kind === 'video') return await videoInfo(blob.uri, ms);
    if (kind === 'music') return await musicInfo(blob, ms);
    return await imageInfo(blob.uri, ms);
  } catch (cause) {
    console.warn('[thumb]', kind, cause);
    return NO_INFO;
  }
}

/** 사용자 표지: 가운데 기준 3:4로 자르고 긴 변 1200px로 줄여 WebP로 만든다(FR-BOOK-02, Q-16-c). */
export async function cropCover(file: Blob, opts: { timeoutMs?: number } = {}): Promise<Blob> {
  const ms = opts.timeoutMs ?? TIMEOUT_MS;
  const uri = imageUri(file, 'cover_invalid');
  const size = await withTimeout(Image.getSize(uri), ms);
  const scale = Math.min(1, COVER_LONG_EDGE / Math.min(size.height, size.width * 4 / 3));
  const bounds: Bounds = { maxWidth: Math.ceil(size.width * scale), maxHeight: Math.ceil(size.height * scale) };
  const image = await withTimeout(ImageManipulator.manipulate(uri, bounds).renderAsync(), ms);
  try {
    const wide = image.width * 4 > image.height * 3;
    const width = wide ? Math.floor(image.height * 3 / 4) : image.width;
    const height = wide ? image.height : Math.floor(image.width * 4 / 3);
    if (width < 1 || height < 1) throw new Error('cover_invalid');
    const cropped = await withTimeout(ImageManipulator.manipulate(image).crop({
      originX: Math.floor((image.width - width) / 2), originY: Math.floor((image.height - height) / 2), width, height,
    }).renderAsync(), ms);
    return await saveWebp(cropped);
  } finally {
    image.release();
  }
}

/** 저장 파일의 경로. 늦게 온 결과는 버린다(D25). */
export function useFileUrl(localUri: string | null): string | null {
  const [state, setState] = useState<{ uri: string; url: string } | null>(null);
  useEffect(() => {
    if (!localUri) return;
    let current = true;
    notes.readFile(localUri).then((blob) => {
      if (current && blob instanceof File) setState({ uri: localUri, url: blob.uri });
    }).catch((cause: unknown) => console.warn('[thumb]', 'read', cause));
    return () => { current = false; };
  }, [localUri]);
  return state && state.uri === localUri ? state.url : null;
}
