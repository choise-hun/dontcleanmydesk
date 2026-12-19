import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const disk = new Map<string, { size: number; type: string; bytes?: Uint8Array }>();
  class File {
    uri: string;
    offset = 0;
    constructor(...parts: string[]) { this.uri = parts.join('/'); }
    get name() { return this.uri.slice(this.uri.lastIndexOf('/') + 1); }
    get type() { return disk.get(this.uri)?.type ?? ''; }
    get size() { return disk.get(this.uri)?.size ?? 0; }
    get exists() { return disk.has(this.uri); }
    delete() { disk.delete(this.uri); }
    write(bytes: Uint8Array) { disk.set(this.uri, { size: bytes.length, type: '', bytes }); }
    open() {
      const bytes = disk.get(this.uri)?.bytes ?? new Uint8Array();
      const handle = {
        offset: 0, close: vi.fn(),
        readBytes: async (n: number) => { reads.push(n); const part = bytes.slice(handle.offset, handle.offset + n); handle.offset += n; return part; },
      };
      return handle;
    }
  }
  const reads: number[] = [];
  const bounds: unknown[] = [];
  const crops: unknown[] = [];
  const state = { size: { width: 4000, height: 3000 }, saved: 0, hang: false, removed: 0, released: 0 };
  const image = (width: number, height: number): object => ({
    width, height, release: () => undefined,
    saveAsync: async () => {
      const uri = `file:///cache/out-${++state.saved}.webp`;
      disk.set(uri, { size: 10, type: 'image/webp' });
      return { uri, width, height };
    },
  });
  const manipulate = (_source: unknown, limit?: { maxWidth: number; maxHeight: number }) => {
    if (limit) bounds.push(limit);
    let [width, height] = limit ? [limit.maxWidth, limit.maxHeight] : [0, 0];
    const context = {
      crop(rect: { width: number; height: number }) { crops.push(rect); ({ width, height } = rect); return context; },
      renderAsync: () => state.hang ? new Promise(() => undefined) : Promise.resolve(image(width, height)),
    };
    return context;
  };
  const emitter = (events: Record<string, unknown>) => ({
    addListener(name: string, listener: (value: unknown) => void) {
      if (name in events) queueMicrotask(() => listener(events[name]));
      return { remove: () => { state.removed++; } };
    },
  });
  return { disk, File, reads, bounds, crops, state, manipulate, emitter, video: {} as Record<string, unknown>, applyMedia: vi.fn(),
    pick: vi.fn(), document: vi.fn() };
});

vi.mock('expo-file-system', () => ({ File: h.File, Paths: { cache: { uri: 'file:///cache/', toString: () => 'file:///cache' } } }));
vi.mock('expo-image-manipulator', () => ({ ImageManipulator: { manipulate: h.manipulate }, SaveFormat: { WEBP: 'webp' } }));
vi.mock('expo-video', () => ({ createVideoPlayer: () => ({
  ...h.emitter(h.video), release: () => { h.state.released++; },
  generateThumbnailsAsync: async ([time]: number[]) => [{ width: 288, height: 512, time }],
}) }));
vi.mock('expo-audio', () => ({ createAudioPlayer: () => ({
  ...h.emitter({ playbackStatusUpdate: { isLoaded: true, duration: 12.345 } }), remove: () => { h.state.released++; },
}) }));
vi.mock('react-native', () => ({ Image: { getSize: async () => h.state.size } }));
vi.mock('expo-image-picker', () => ({ launchImageLibraryAsync: h.pick }));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: h.document }));
vi.mock('@/data/notes', () => ({ COVER_IMAGE_MAX_BYTES: 20 * 1024 * 1024, notes: { applyMedia: h.applyMedia } }));

const { cropCover, inspectMedia } = await import('./media');
const { discardTemp, pickAudio, pickMedia } = await import('./pickFiles');
const { enqueueMedia } = await import('@/features/capture/mediaQueue');

function put(name: string, type: string, bytes?: Uint8Array) {
  const uri = `file:///cache/${name}`;
  h.disk.set(uri, { size: bytes?.length ?? 100, type, bytes });
  return new h.File(uri) as unknown as Blob;
}

beforeEach(() => {
  h.disk.clear();
  for (const list of [h.reads, h.bounds, h.crops]) list.length = 0;
  Object.assign(h.state, { size: { width: 4000, height: 3000 }, saved: 0, hang: false, removed: 0, released: 0 });
  for (const key of Object.keys(h.video)) delete h.video[key];
  h.applyMedia.mockReset().mockResolvedValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('네이티브 미디어 후처리', () => {
  it('사진은 원본 크기를 적고 긴 변 512 안에서 읽어 WebP로 만든다', async () => {
    const info = await inspectMedia(put('a.jpg', 'image/jpeg'), 'image');
    expect(info).toMatchObject({ width: 4000, height: 3000, durationMs: null, thumbnail: { source: 'resize' } });
    expect(info.thumbnail?.blob.type).toBe('image/webp');
    expect(h.bounds).toEqual([{ maxWidth: 512, maxHeight: 512 }]);
  });

  it('끝나지 않는 처리는 시간 초과로 빈 결과를 돌려준다', async () => {
    h.state.hang = true;
    expect(await inspectMedia(put('a.heic', 'image/heic'), 'image', { timeoutMs: 5 }))
      .toEqual({ width: null, height: null, durationMs: null, thumbnail: null });
  });

  it('세로로 찍은 영상은 회전한 크기를 적고 플레이어를 놓는다', async () => {
    h.video.sourceLoad = { duration: 8, availableVideoTracks: [{ size: { width: 1920, height: 1080 } }] };
    expect(await inspectMedia(put('a.mov', 'video/quicktime'), 'video'))
      .toMatchObject({ width: 1080, height: 1920, durationMs: 8000, thumbnail: { source: 'frame' } });
    expect(h.state).toMatchObject({ released: 1, removed: 2 });
  });

  it('영상을 열지 못해도 reject하지 않고 플레이어를 놓는다', async () => {
    h.video.statusChange = { status: 'error', error: new Error('codec') };
    expect((await inspectMedia(put('a.mov', 'video/quicktime'), 'video')).thumbnail).toBeNull();
    expect(h.state.released).toBe(1);
  });

  it('음악은 ID3 태그만큼만 읽고 표지와 길이를 얻는다', async () => {
    const picture = [0xff, 0xd8, ...Array<number>(30).fill(1)];
    const frame = [0, ...Buffer.from('image/jpeg'), 0, 3, 0, ...picture];
    const body = [...Buffer.from('APIC'), 0, 0, 0, frame.length, 0, 0, ...frame];
    const song = new Uint8Array(5000);
    song.set([...Buffer.from('ID3'), 3, 0, 0, 0, 0, 0, body.length, ...body]);
    const info = await inspectMedia(put('a.mp3', 'audio/mpeg', song), 'music');
    expect(info).toMatchObject({ durationMs: 12345, thumbnail: { source: 'cover' } });
    expect(h.reads).toEqual([10, body.length + 10]);
    expect([...h.disk.keys()].filter((uri) => uri.includes('cover-'))).toEqual([]);
  });

  it('표지는 3:4로 자르고 긴 변 1200을 넘지 않는다', async () => {
    await cropCover(put('a.jpg', 'image/jpeg'));
    expect(h.bounds).toEqual([{ maxWidth: 1600, maxHeight: 1200 }]);
    expect(h.crops).toEqual([{ originX: 350, originY: 0, width: 900, height: 1200 }]);
    h.state.size = { width: 300, height: 900 };
    await cropCover(put('b.jpg', 'image/jpeg'));
    expect(h.crops[1]).toEqual({ originX: 0, originY: 250, width: 300, height: 400 });
    await expect(cropCover(put('a.mp4', 'video/mp4'))).rejects.toThrow('cover_invalid');
  });
});

describe('선택기', () => {
  it('취소하면 빈 목록이고, 빈 MIME은 원래 이름으로 보완한다', async () => {
    h.pick.mockResolvedValueOnce({ canceled: true, assets: null });
    expect(await pickMedia(10)).toEqual([]);
    h.document.mockResolvedValueOnce({ canceled: true, assets: null });
    expect(await pickAudio()).toEqual([]);
    put('tmp-1', '');
    h.pick.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/tmp-1', fileName: 'IMG_1.HEIC' }] });
    const [file] = await pickMedia(3);
    expect(h.pick).toHaveBeenLastCalledWith(expect.objectContaining({ allowsMultipleSelection: true, selectionLimit: 3 }));
    expect([file.name, file.type, file.size]).toEqual(['IMG_1.HEIC', 'image/heic', 100]);
  });

  it('캐시 폴더 밖의 파일은 지우지 않는다', () => {
    h.disk.set('file:///documents/keep', { size: 1, type: '' });
    discardTemp(new h.File('file:///documents/keep') as unknown as Blob);
    expect(h.disk.has('file:///documents/keep')).toBe(true);
  });
});

describe('후처리 큐', () => {
  it('하나씩 돌고, 첫 파일의 썸네일만 쓰고, 실패해도 다음을 처리하며 임시 파일을 지운다', async () => {
    const log: string[] = [];
    h.applyMedia.mockImplementation(async (_item: string, id: string, info: { thumbnail: unknown }) => {
      log.push(`start ${id} ${info.thumbnail ? 'thumb' : 'none'}`);
      await new Promise((resolve) => setTimeout(resolve, 2));
      log.push(`end ${id}`);
      if (id === 'a') throw new Error('write_failed');
    });
    const rows = ['a', 'b'].map((id) => ({ id, kind: 'image' })) as never;
    void enqueueMedia('one', [put('a.jpg', 'image/jpeg'), put('b.jpg', 'image/jpeg')], rows);
    await enqueueMedia('two', [put('c.jpg', 'image/jpeg')], [{ id: 'c', kind: 'image' }] as never);
    expect(log).toEqual(['start a thumb', 'end a', 'start b none', 'end b', 'start c thumb', 'end c']);
    expect(h.disk.size).toBe(0);
  });
});
