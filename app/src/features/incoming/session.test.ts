import { expect, it, vi } from 'vitest';
import { memoryDb } from '@/data/notes.testSupport';
import { FILE_LIMIT_BYTES } from '@/data/capture';
import { Incoming, prepare, type Raw } from './session';

const text = (value: string): Raw => ({ shareType: 'text', value });
const photo: Raw = { shareType: 'image', value: 'content://photos/a', mimeType: 'image/jpeg' };
const file = (size: number, type = 'image/jpeg') => ({ size, type, name: 'same.jpg' }) as File;
const drop = vi.fn();
it('분류, 토큰, URL, 개수, 실제 크기 경계', async () => {
  const copy = vi.fn(async () => file(1));
  const result = await prepare([text('A'), text('![[x]]'), text('B'), { shareType: 'url', value: 'file:///x' },
    { shareType: 'url', value: 'https://example.org' }, photo, photo], copy, drop);
  expect(result.content).toBe('A\nB\n![[link:https://example.org]]');
  expect(result.reasons).toEqual(['token', 'link_invalid']);
  expect(result.files[0]).not.toBe(result.files[1]);
  for (const n of [9, 10, 11]) {
    const r = await prepare(Array(n).fill(photo), copy, drop);
    expect(r.files).toHaveLength(n > 10 ? 0 : n);
    if (n > 10) expect(r.reasons).toEqual(['too_many_files']);
  }
  for (const [kind, limit] of Object.entries(FILE_LIMIT_BYTES)) {
    const mime = kind === 'music' ? 'audio/mpeg' : kind + '/mp4';
    for (const size of [0, limit, limit + 1]) {
      const r = await prepare([{ ...photo, shareType: 'file', mimeType: mime }], async () => file(size, mime), drop);
      expect(r.reasons).toEqual(size === limit ? [] : [size ? 'file_too_large' : 'file_empty']);
    }
  }
});

function harness() {
  let raw = [text('A')];
  const clear = vi.fn(() => { raw = []; });
  const copy = vi.fn(async (_p: Raw) => file(1));
  const release = vi.fn();
  const write = vi.fn(async (_input: import('@/data/notes').QuickItemInput) => vi.fn() as () => void);
  const flow = new Incoming({ read: () => raw, clear, copy, drop: release, write });
  function send(...items: Raw[]) { raw = items; flow.receive(); }
  return { flow, send, clear, copy, release, write };
}

it('복사 완료 역전·권한 실패·계정 전환에서 임시본만 정리한다', async () => {
  const { flow, send, copy, release, write } = harness();
  const slow = Promise.withResolvers<File>();
  copy.mockReturnValueOnce(slow.promise);
  send(photo);
  send(text('B'));
  slow.resolve(file(4));
  await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(1));
  expect(flow.snapshot().draft?.content).toBe('B');
  copy.mockResolvedValueOnce(file(1)).mockRejectedValueOnce(Error('permission'));
  send(photo, photo);
  await vi.waitFor(() => expect(flow.snapshot().phase).toBe('copyError'));
  expect(release).toHaveBeenCalledTimes(2);
  flow.retry();
  await vi.waitFor(() => expect(flow.snapshot().phase).toBe('ready'));
  flow.ownerChanged();
  expect(release).toHaveBeenCalledTimes(4);
  expect(flow.snapshot().draft).toBeUndefined();
  expect(write).not.toHaveBeenCalled();
});

it('저장 연타, 동일 재수신, 최신 공유 보류, clear 실패 뒤 재쓰기 방지', async () => {
  const { flow, send, clear, write } = harness();
  const wait = Promise.withResolvers<() => void>();
  write.mockReturnValueOnce(wait.promise);
  send(text('A'));
  await Promise.resolve();
  const id = flow.snapshot().id;
  const first = flow.save(id, 'default');
  send(text('A'));
  await flow.save(id, 'default');
  send(text('B'));
  send(text('C'));
  expect(write).toHaveBeenCalledTimes(1);
  wait.resolve(vi.fn<() => void>());
  await first;
  expect(clear).not.toHaveBeenCalled();
  expect(flow.snapshot().draft?.content).toBe('C');
  clear.mockImplementationOnce(() => { throw Error('clear'); });
  await flow.save(flow.snapshot().id, 'default');
  expect(flow.snapshot()).toMatchObject({ phase: 'saved', clearFailed: true });
  flow.receive();
  await flow.save(flow.snapshot().id, 'default');
  expect(write).toHaveBeenCalledTimes(2);
});

it('실패한 A는 재선택과 재시도 전까지 B로 교체되지 않으며 DB에 잔여가 없다', async () => {
  const db = memoryDb();
  await db.repo.init();
  const bookId = db.repo.getSnapshot().defaultBookId!;
  const { flow, send, write, clear } = harness();
  write.mockImplementation(async input => { await db.repo.addQuickItem(input); return vi.fn<() => void>(); });
  send(photo);
  await vi.waitFor(() => expect(flow.snapshot().phase).toBe('ready'));
  const id = flow.snapshot().id;
  await flow.save(id, 'deleted');
  expect(flow.snapshot().error).toMatchObject({ code: 'book_unavailable' });
  db.failNextWrite();
  await flow.save(id, bookId);
  send(text('B'));
  expect(flow.snapshot().phase).toBe('failed');
  expect(db.read().items).toHaveLength(0);
  expect(db.read().attachments).toHaveLength(0);
  expect(db.files().size).toBe(0);
  await flow.save(id, bookId);
  expect(db.read().items).toHaveLength(1);
  expect(db.read().attachments).toHaveLength(1);
  expect(db.files().size).toBe(1);
  expect(flow.snapshot().draft?.content).toBe('B');
  expect(clear).not.toHaveBeenCalled();
});

it('계정 변경 후 늦은 저장 결과는 새 건을 닫거나 후처리하지 않는다', async () => {
  const { flow, send, write, clear } = harness();
  const wait = Promise.withResolvers<() => void>();
  write.mockReturnValueOnce(wait.promise);
  send(text('A'));
  await Promise.resolve();
  const first = flow.save(flow.snapshot().id, 'default');
  flow.ownerChanged();
  send(text('B'));
  const after = vi.fn();
  wait.resolve(after);
  await first;
  expect(after).not.toHaveBeenCalled();
  expect(flow.snapshot().draft?.content).toBe('B');
  expect(clear).toHaveBeenCalledTimes(1);
});

it('MIME 불일치·빈 입력·전체 제외에서 복사와 저장을 막고 취소 뒤 같은 새 공유는 허용한다', async () => {
  const { flow, send, copy, clear, write } = harness();
  const network = vi.spyOn(globalThis, 'fetch');
  try {
    send({ ...photo, mimeType: 'audio/mpeg' }, { ...photo, mimeType: 'image/*' }, text(' '));
    await Promise.resolve();
    expect(flow.snapshot().draft?.reasons).toEqual(['file_unsupported', 'file_unsupported', 'empty']);
    await flow.save(flow.snapshot().id, 'default');
    expect(write).not.toHaveBeenCalled();
    expect(copy).not.toHaveBeenCalled();
    flow.discard(flow.snapshot().id);
    expect(clear).toHaveBeenCalledTimes(1);
    send(text('again'));
    await Promise.resolve();
    await flow.save(flow.snapshot().id, 'default');
    send(text('again'));
    await Promise.resolve();
    expect(flow.snapshot().phase).toBe('ready');
    expect(network).not.toHaveBeenCalled();
  } finally { network.mockRestore(); }
});

it('계정 전환 때 clear 실패 후 재전달된 이전 입력은 새 계정에 보이지 않는다', async () => {
  const { flow, send, clear, write } = harness();
  send(text('A'));
  await Promise.resolve();
  clear.mockImplementationOnce(() => { throw Error('clear'); });
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    flow.ownerChanged();
    expect(warning).toHaveBeenCalledOnce();
  } finally { warning.mockRestore(); }
  flow.receive();
  await Promise.resolve();
  expect(flow.snapshot().phase).toBe('idle');
  await flow.save(flow.snapshot().id, 'default');
  expect(write).not.toHaveBeenCalled();
  send(text('B'));
  await Promise.resolve();
  expect(flow.snapshot().draft?.content).toBe('B');
});
