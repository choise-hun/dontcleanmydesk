/// <reference types="node" />
import { crc32 } from 'node:zlib';
import { expect, test } from 'vitest';

import { buildBackupZip, writeBackupZip, type ZipTarget } from './exportZip';
import type { NoteRows, StoredFile } from './notes';

const EMPTY: NoteRows = { books: [], items: [], attachments: [], collageStates: [] };

function storedFile(key: string, bytes: Uint8Array<ArrayBuffer>): StoredFile {
  return { key, bytes: bytes.length, mimeType: 'application/octet-stream', createdAt: 0, blob: new Blob([bytes]) };
}

async function readZip(zip: Blob) {
  const buffer = await zip.arrayBuffer();
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const u16 = (offset: number) => view.getUint16(offset, true);
  const u32 = (offset: number) => view.getUint32(offset, true);
  const end = bytes.length - 22;
  expect(u32(end)).toBe(0x06054b50);
  const centralStart = u32(end + 16);
  expect(centralStart + u32(end + 12)).toBe(end);
  expect(u16(end + 8)).toBe(u16(end + 10));
  let directory = centralStart;
  let localEnd = 0;
  const output = new Map<string, Uint8Array>();
  for (let index = 0; index < u16(end + 10); index++) {
    expect(u32(directory)).toBe(0x02014b50);
    const local = u32(directory + 42);
    expect(local).toBe(localEnd);
    expect(u32(local)).toBe(0x04034b50);
    expect(u16(directory + 8)).toBe(0x800);
    expect(u16(local + 6)).toBe(0x800);
    expect(u16(local + 8)).toBe(0);
    expect(u16(directory + 10)).toBe(0);
    const nameLength = u16(directory + 28);
    expect(u16(local + 26)).toBe(nameLength);
    const name = bytes.subarray(local + 30, local + 30 + nameLength);
    expect(name).toEqual(bytes.subarray(directory + 46, directory + 46 + nameLength));
    const start = local + 30 + nameLength + u16(local + 28);
    const size = u32(directory + 20);
    expect(u32(directory + 24)).toBe(size);
    expect(u32(local + 18)).toBe(size);
    expect(u32(local + 22)).toBe(size);
    localEnd = start + size;
    const data = bytes.subarray(start, localEnd);
    expect(u32(directory + 16)).toBe(crc32(data));
    expect(u32(local + 14)).toBe(crc32(data));
    output.set(new TextDecoder().decode(name), data);
    directory += 46 + nameLength + u16(directory + 30) + u16(directory + 32);
  }
  expect(localEnd).toBe(centralStart);
  expect(directory).toBe(end);
  return output;
}

test('U-61 ZIP 헤더·UTF-8·CRC32·JSON과 미디어 바이트를 보존한다', async () => {
  const content = new Uint8Array([0, 255, 128, 13, 10, 80, 75]);
  const rows: NoteRows = {
    ...EMPTY,
    collageStates: [{ bookId: 'book', placements: [], lastCycleAt: 1, updatedAt: 1, deletedAt: null }],
    books: [{
      id: 'book', name: '한글 노트', period: null, coverPreset: null, coverLocalUri: null,
      coverRemoteKey: null, themeId: null, isDefault: true, lastView: 'collage',
      createdAt: 1, updatedAt: 1, deletedAt: null,
    }],
  };
  const output = await readZip(await buildBackupZip({ ...rows, files: [storedFile('한글.png', content)] }));
  expect([...output.keys()]).toEqual(['data.json', 'files/한글.png']);
  expect(output.get('data.json')).toEqual(new TextEncoder().encode(JSON.stringify(rows)));
  expect(output.get('files/한글.png')).toEqual(content);
});

test('U-62 빈 백업·빈 파일·대용량 파일과 뒤따르는 파일의 오프셋을 처리한다', async () => {
  const noFiles = await readZip(await buildBackupZip({ ...EMPTY, files: [] }));
  expect([...noFiles.keys()]).toEqual(['data.json']);
  expect(new TextDecoder().decode(noFiles.get('data.json'))).toBe(JSON.stringify(EMPTY));
  const media = Uint8Array.from({ length: 9 * 1024 * 1024 }, (_, i) => i % 251);
  const tail = new Uint8Array([1, 2, 3]);
  const output = await readZip(await buildBackupZip({ ...EMPTY, files: [
    storedFile('large', media), storedFile('empty', new Uint8Array()), storedFile('tail', tail),
  ] }));
  expect(Buffer.compare(output.get('files/large') ?? new Uint8Array(), media)).toBe(0);
  expect(output.get('files/empty')).toHaveLength(0);
  expect(output.get('files/tail')).toEqual(tail);
});

/** 파일 핸들처럼 현재 위치에 쓰고 위치를 옮긴다. */
function memoryTarget() {
  const bytes: number[] = [];
  const target: ZipTarget = {
    offset: 0,
    async writeBytes(chunk) {
      const start = target.offset ?? 0;
      chunk.forEach((byte, index) => { bytes[start + index] = byte; });
      target.offset = start + chunk.length;
    },
  };
  return { target, bytes: () => Uint8Array.from(bytes) };
}

async function* inPieces(blob: Blob) {
  const all = new Uint8Array(await blob.arrayBuffer());
  for (let at = 0; at < all.length; at += 3) yield all.subarray(at, at + 3);
}

test('WP-7B-1 앱의 이어 쓰기 ZIP은 웹 ZIP과 바이트까지 같다', async () => {
  const files = [storedFile('attachment:사진:1', new Uint8Array([0, 255, 128, 13, 10, 80, 75])), storedFile('empty', new Uint8Array())];
  const { target, bytes } = memoryTarget();
  await writeBackupZip(target, { ...EMPTY, files }, inPieces);
  expect(bytes()).toEqual(new Uint8Array(await (await buildBackupZip({ ...EMPTY, files })).arrayBuffer()));
});

test('WP-7B-1 읽는 동안 크기가 달라진 파일은 백업을 실패시킨다', async () => {
  const files = [storedFile('short', new Uint8Array([1, 2, 3]))];
  await expect(writeBackupZip(memoryTarget().target, { ...EMPTY, files }, async function* () { yield new Uint8Array([1]); }))
    .rejects.toThrow('backup_file_changed');
});

test('R2 웹·앱 ZIP은 표지 ID·시기·속지와 표지 파일을 함께 보존한다', async () => {
  const covers = ['zine-1','zine-2','zine-3','zine-4','future',null];
  const books = covers.map((coverPreset,i) => ({
    id: String(i), name: '겨울', period: '12월', coverPreset, coverLocalUri: `idb-file:cover:${i}:test`,
    coverRemoteKey: null, themeId: i%2 ? 'future' : null, isDefault: false, lastView: 'collage' as const,
    createdAt: 1, updatedAt: 1, deletedAt: null,
  }));
  const files = books.map((b,i) => storedFile(b.coverLocalUri.slice(9), new Uint8Array([137,80,78,71,i])));
  const data = { ...EMPTY, books, files };
  const web = await buildBackupZip(data);
  const {target,bytes} = memoryTarget();
  await writeBackupZip(target,data,inPieces);
  expect(bytes()).toEqual(new Uint8Array(await web.arrayBuffer()));
  const zip = await readZip(web);
  expect(JSON.parse(new TextDecoder().decode(zip.get('data.json'))).books).toEqual(books);
  for (const [i,file] of files.entries()) expect(zip.get('files/'+file.key)).toEqual(new Uint8Array([137,80,78,71,i]));
});
