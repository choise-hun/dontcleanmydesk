import { beforeEach, expect, it, vi } from 'vitest';

import type { Attachment, Item } from '@/data/notes';

const h = vi.hoisted(() => {
  const disk = new Map<string, string>();
  class File {
    uri: string;
    type = '';
    constructor(...parts: (string | { uri: string })[]) { this.uri = parts.map((part) => typeof part === 'string' ? part : part.uri).join('/'); }
    async copy(to: File) { disk.set(to.uri, disk.get(this.uri) ?? ''); }
  }
  class Directory {
    uri: string;
    constructor(...parts: string[]) { this.uri = parts.join('/'); }
    get exists() { return [...disk.keys()].some((uri) => uri.startsWith(this.uri)); }
    delete() { for (const uri of [...disk.keys()]) if (uri.startsWith(this.uri)) disk.delete(uri); }
    create() { /* 폴더는 따로 두지 않는다 */ }
  }
  return { disk, File, Directory, platform: { OS: 'ios' }, readFile: vi.fn(), enqueue: vi.fn(), attachments: [] as unknown[] };
});

vi.mock('expo-file-system', () => ({ File: h.File, Directory: h.Directory, Paths: { cache: 'file:///cache' } }));
vi.mock('react-native', () => ({ Platform: h.platform }));
vi.mock('@/data/notes', () => ({ notes: { readFile: h.readFile, getSnapshot: () => ({ attachments: h.attachments }) } }));
vi.mock('@/features/capture/mediaQueue', () => ({ enqueueMedia: h.enqueue }));

let { openPlayable } = await import('./playback');
let { queueThumbnails } = await import('@/features/editor/queueThumbnails');

function store(key: string, type: string) {
  const file = Object.assign(new h.File('file:///doc', key), { type });
  h.disk.set(file.uri, key);
  return file;
}

beforeEach(async () => {
  h.disk.clear();
  h.platform.OS = 'ios';
  h.attachments = [];
  h.readFile.mockReset();
  h.enqueue.mockReset().mockResolvedValue(undefined);
  vi.resetModules();
  ({ openPlayable } = await import('./playback'));
  ({ queueThumbnails } = await import('@/features/editor/queueThumbnails'));
});

it('iOS는 영상·음성에 확장자를 붙인 사본을 주고 원본은 그대로 둔다', async () => {
  for (const [type, extension] of [['video/mp4', 'mp4'], ['video/quicktime', 'mov'], ['audio/mpeg', 'mp3'], ['audio/x-m4a', 'm4a'], ['audio/unknown', 'mp3'], ['video/unknown', 'mp4']]) {
    h.readFile.mockResolvedValue(store('k', type));
    const file = await openPlayable('idb-file:k');
    expect(file?.uri).toMatch(new RegExp(`^file:///cache/playback/\\d+\\.${extension}$`));
    expect(file?.type).toBe(type);
  }
  expect(h.disk.has('file:///doc/k')).toBe(true);
});

it('같은 파일을 두 번 열면 사본이 서로 다르다', async () => {
  h.readFile.mockResolvedValue(store('k', 'audio/mpeg'));
  expect((await openPlayable('idb-file:k'))?.uri).not.toBe((await openPlayable('idb-file:k'))?.uri);
});

it('지난 실행에서 남은 사본만 처음 한 번 치운다', async () => {
  h.disk.set('file:///cache/playback/9.mp4', '지난 실행');
  h.readFile.mockResolvedValue(store('k', 'video/mp4'));
  const first = await openPlayable('idb-file:k');
  expect(h.disk.has('file:///cache/playback/9.mp4')).toBe(false);
  await openPlayable('idb-file:k');
  expect(h.disk.has(first?.uri ?? '')).toBe(true);
});

it('Android와 사진은 원본을 그대로 쓰고, 없는 파일은 null이다', async () => {
  const image = store('i', 'image/heic');
  h.readFile.mockResolvedValue(image);
  expect(await openPlayable('idb-file:i')).toBe(image);
  h.platform.OS = 'android';
  const video = store('v', 'video/mp4');
  h.readFile.mockResolvedValue(video);
  expect(await openPlayable('idb-file:v')).toBe(video);
  h.readFile.mockResolvedValue(null);
  expect(await openPlayable('idb-file:x')).toBeNull();
});

const row = (id: string) => ({ id, localUri: `idb-file:${id}` }) as Attachment;
const item = (content: string, patch: Partial<Item> = {}) =>
  ({ id: 'm1', content, thumbnailLocalUri: null, thumbnailSource: 'procedural', ...patch }) as Item;

it('새 첨부를 저장된 첨부 행과 순서대로 짝짓는다', async () => {
  const [first, second] = [new Blob(['1']), new Blob(['2'])];
  h.attachments = [row('old'), row('n2'), row('n1')];
  await queueThumbnails(item('![[n1]]![[old]]![[n2]]'), '![[d1]]![[old]]![[d2]]', new Map([['d2', second], ['d1', first], ['뺀것', new Blob()]]));
  expect(h.enqueue.mock.calls).toEqual([['m1', [first, second], [row('n1'), row('n2')]]]);
});

it('첫 첨부가 바뀌어 썸네일이 비면 새 첫 첨부로 다시 만들고, 사용자 썸네일은 건드리지 않는다', async () => {
  h.attachments = [row('b')];
  h.readFile.mockResolvedValue(store('b', 'video/mp4'));
  await queueThumbnails(item('![[b]]'), '![[b]]', new Map());
  expect(h.enqueue.mock.calls[1]).toMatchObject(['m1', [{ type: 'video/mp4' }], [{ id: 'b' }]]);
  h.enqueue.mockClear();
  await queueThumbnails(item('![[b]]', { thumbnailLocalUri: 'idb-file:t', thumbnailSource: 'user' }), '![[b]]', new Map());
  expect(h.enqueue.mock.calls).toEqual([['m1', [], []]]);
  // 사용자가 고른 썸네일은 파일이 사라져 비어 있어도 자동으로 채우지 않는다.
  await queueThumbnails(item('![[b]]', { thumbnailSource: 'user' }), '![[b]]', new Map());
  expect(h.enqueue).toHaveBeenCalledTimes(2);
});

it('첫 첨부가 새 첨부면 후처리를 한 번만 한다', async () => {
  h.attachments = [row('n1')];
  h.readFile.mockResolvedValue(store('n1', 'image/jpeg'));
  await queueThumbnails(item('![[n1]]'), '![[d1]]', new Map([['d1', new Blob(['1'])]]));
  expect(h.enqueue).toHaveBeenCalledTimes(1);
});
