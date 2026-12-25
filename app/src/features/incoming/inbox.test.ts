import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Inbox, InboxIncoming, type Folder } from './inbox';
import type { QuickItemInput } from '@/data/notes';
import type { Raw } from './session';

const DAY = 24 * 60 * 60 * 1000;
const START = 1_800_000_000_000;
let root = '';
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-'));
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  expect(JSON.stringify(warn.mock.calls)).not.toMatch(/\d{13}|inbox-/);
  warn.mockRestore();
  fs.rmSync(root, { recursive: true, force: true });
});

const id = (n: number, at = START + n) => `${at}-00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const names = () => fs.readdirSync(root).sort();
function put(name: string, payloads: object[] | string, ...files: string[]) {
  fs.mkdirSync(path.join(root, name));
  files.forEach((bytes, i) => fs.writeFileSync(path.join(root, name, String(i)), bytes));
  fs.writeFileSync(path.join(root, name, 'manifest.json'),
    typeof payloads === 'string' ? payloads : JSON.stringify({ v: 1, payloads }));
  return name;
}
const text = (value: string) => [{ type: 'text', value, mimeType: 'text/plain' }];
const photo = (file: unknown = 0) => ({ type: 'image', file, mimeType: 'image/jpeg', originalName: 'same.jpg' });

function harness() {
  const clock = { now: START };
  const folder: Folder = {
    names,
    manifest: name => fs.readFileSync(path.join(root, name, 'manifest.json'), 'utf8'),
    uri: (name, file) => path.join(root, name, String(file)),
    rename: vi.fn((from, to) => fs.renameSync(path.join(root, from), path.join(root, to))),
    remove: vi.fn(name => fs.rmSync(path.join(root, name), { recursive: true })),
  };
  const read: string[] = [];
  const copy = vi.fn(async ({ value, mimeType, originalName }: Raw) => {
    read.push(fs.readFileSync(value, 'utf8'));
    return { size: 1, type: mimeType, name: originalName } as File;
  });
  const write = vi.fn(async (_: QuickItemInput) => vi.fn<() => void>() as () => void);
  const flow = new InboxIncoming(new Inbox(folder, () => clock.now), { copy, drop: vi.fn(), write });
  const settle = (phase = 'ready') => vi.waitFor(() => expect(flow.snapshot().phase).toBe(phase));
  async function receive(...args: Parameters<typeof put>) { put(...args); flow.receive(); await settle(); }
  const save = () => flow.save(flow.snapshot().id, 'default');
  const content = () => flow.snapshot().draft?.content;
  return { clock, folder, read, copy, write, flow, settle, receive, save, content };
}

it('T1·T2 동명 파일은 각자의 바이트로 담기고 A 정리가 B를 건드리지 않는다', async () => {
  const { flow, read, receive, settle, save } = harness();
  await receive(id(1), [photo(0), photo(1)], 'A0', 'A1');
  expect(read).toEqual(['A0', 'A1']);
  expect(flow.snapshot().draft?.files.map(f => f.name)).toEqual(['same.jpg', 'same.jpg']);
  put(id(2), [photo()], 'B');
  await save();
  await settle();
  expect(names()).toEqual([id(2)]);
  expect(read).toEqual(['A0', 'A1', 'B']);
});

it('T3 실패한 A는 B·C가 와도 남고 재시도 성공 뒤 A만 지우며 C를 연다', async () => {
  const { flow, write, receive, save, content } = harness();
  await receive(id(1), text('A'));
  write.mockRejectedValueOnce(Error('db'));
  await save();
  for (const [n, value] of [[2, 'B'], [3, 'C']] as const) {
    put(id(n), text(value));
    flow.receive();
    expect(flow.snapshot().phase).toBe('failed');
    expect(names()).toEqual([id(1), id(n)]);
  }
  await save();
  expect(write.mock.calls.map(([input]) => input.content)).toEqual(['A', 'A']);
  await vi.waitFor(() => expect(content()).toBe('C'));
  expect(names()).toEqual([id(3)]);
});

it('T4 A를 지우는 순간 확정된 B는 시각이 더 일러도 남아 이어서 열린다', async () => {
  const { flow, folder, receive, save, content } = harness();
  await receive(id(5), text('A'));
  vi.mocked(folder.rename).mockImplementationOnce((from, to) => {
    put(id(2), text('B'));
    fs.renameSync(path.join(root, from), path.join(root, to));
  });
  await save();
  await vi.waitFor(() => expect(content()).toBe('B'));
  expect(names()).toEqual([id(2)]);
  flow.discard(flow.snapshot().id);
  expect(names()).toEqual([]);
});

it('T5·T16 버리기는 그 건만 지우고 같은 글의 새 공유는 다른 건으로 연다', async () => {
  const { flow, folder, receive } = harness();
  await receive(id(1), text('같은 글'));
  flow.receive();
  expect(folder.rename).not.toHaveBeenCalled();
  flow.discard(flow.snapshot().id);
  expect(flow.snapshot().phase).toBe('discarded');
  await receive(id(2), text('같은 글'));
  await receive(id(3), text('같은 글'));
  expect(names()).toEqual([id(3)]);
});

it('T6 계정 전환은 못 본 건까지 지우고 그 뒤 확정된 B만 보인다', async () => {
  const { flow, folder, receive, content } = harness();
  await receive(id(1), text('A'));
  put(id(2), text('A2'));
  vi.mocked(folder.rename).mockImplementationOnce((from, to) => {
    put(id(3), text('B'));
    fs.renameSync(path.join(root, from), path.join(root, to));
  });
  flow.ownerChanged();
  expect(flow.snapshot().phase).toBe('idle');
  expect(names()).toEqual([id(3)]);
  flow.receive();
  await vi.waitFor(() => expect(content()).toBe('B'));
});

it.each(['rename', 'names'] as const)('T7 전환 때 %s에 실패해도 이전 건은 보이지 않고 다음 정리에서 지워진다', async (method) => {
  const { flow, folder, receive, write, save } = harness();
  await receive(id(0), text('A'));
  const real = folder[method];
  folder[method] = () => { throw Error('io'); };
  flow.ownerChanged();
  if (method === 'rename') flow.receive();
  expect(flow.snapshot().phase).toBe('idle');
  await save();
  expect(write).not.toHaveBeenCalled();
  Object.assign(folder, { [method]: real });
  flow.receive();
  expect(flow.snapshot().phase).toBe('idle');
  expect(names()).toEqual([]);
});

it('T9·T10·T11·T12 다시 켜면 최신 건을 열고 만료·미완성·폐기분은 보이지 않는다', async () => {
  const { flow, clock, receive, content } = harness();
  put('.w-' + id(1, START), text('쓰는 중'));
  put('.x-' + id(2), text('폐기'));
  put('ExpoWidgets', text('위젯'));
  expect(flow.isUnseen()).toBe(false);
  expect(names()).toEqual(['.w-' + id(1, START), 'ExpoWidgets']);
  put(id(3, START), text('경계'));
  clock.now = START + DAY - 1;
  expect(flow.isUnseen()).toBe(true);
  for (const now of [START + DAY, START - DAY]) {
    clock.now = now;
    expect(flow.isUnseen()).toBe(false);
    expect(names()).toEqual(['ExpoWidgets']);
    put(id(3, START), text('경계'));
  }
  clock.now = START;
  await receive(id(4), text('최신'));
  expect(content()).toBe('최신');
  clock.now = START + 2 * DAY;
  flow.receive();
  expect(names()).toEqual([id(4), 'ExpoWidgets']);
});

it('T13 저장 뒤 정리에 실패하면 안내만 하고 다시 열거나 쓰지 않는다', async () => {
  const { flow, folder, receive, write, save } = harness();
  await receive(id(1), text('A'));
  vi.mocked(folder.rename).mockImplementation(() => { throw Error('io'); });
  await save();
  expect(flow.snapshot()).toMatchObject({ phase: 'saved', clearFailed: true });
  flow.receive();
  await save();
  expect(flow.snapshot().phase).toBe('saved');
  expect(write).toHaveBeenCalledTimes(1);
});

it.each<Parameters<typeof put>[1]>(['{', '{"v":2,"payloads":[]}',
  ...['../x', '/etc/hosts', -1, 0.5, 7].map(file => [photo(file)]),
])('T14 잘못된 manifest %j는 읽기 실패로 알리고 버릴 수 있다', async (manifest) => {
  const { flow, copy, read, settle } = harness();
  put(id(1), manifest);
  flow.receive();
  await settle('copyError');
  flow.retry();
  await settle('copyError');
  copy.mock.calls.forEach(([raw]) => expect(raw.value).toBe(path.join(root, id(1), '7')));
  expect(read).toEqual([]);
  expect(names()).toEqual([id(1)]);
  flow.discard(flow.snapshot().id);
  expect(names()).toEqual([]);
});
