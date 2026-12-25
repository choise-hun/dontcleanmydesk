import type { NoteRows, StoredFile } from './notes';

const MAX_16 = 0xffff;
const MAX_32 = 0xffffffff;
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

function crc32(crc: number, bytes: Uint8Array): number {
  for (const byte of bytes) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff];
  return crc;
}

async function checksum(blob: Blob): Promise<number> {
  const reader = blob.stream().getReader();
  let crc = -1;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return (crc ^ -1) >>> 0;
      crc = crc32(crc, chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
}

function mediaName({ key }: StoredFile) {
  if (!key || key === '.' || key === '..' || /[\/\\\x00]/.test(key)) throw new Error('invalid_backup_file_key');
  return `files/${key}`;
}

/** STORE with UTF-8 names and classic ZIP headers. `add` returns the bytes that precede an entry's data. */
function createZipIndex(count: number) {
  if (count >= MAX_16) throw new RangeError('zip_entry_count');
  const encoder = new TextEncoder();
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  let centralSize = 0;
  return {
    get offset() { return offset; },
    prefixSize: (name: string) => 30 + encoder.encode(name).length,
    add(name: string, size: number, crc: number): Uint8Array<ArrayBuffer>[] {
      const filename = encoder.encode(name);
      if (filename.length > MAX_16 || offset + 30 + filename.length + size >= MAX_32) {
        throw new RangeError('zip_entry_size');
      }
      const header = new Uint8Array(30);
      const view = new DataView(header.buffer);
      view.setUint32(0, 0x04034b50, true);
      view.setUint16(4, 20, true);
      view.setUint16(6, 0x0800, true);
      view.setUint16(12, 0x21, true); // DOS date 1980-01-01
      view.setUint32(14, crc, true);
      view.setUint32(18, size, true);
      view.setUint32(22, size, true);
      view.setUint16(26, filename.length, true);

      const directory = new Uint8Array(46 + filename.length);
      const entry = new DataView(directory.buffer);
      entry.setUint32(0, 0x02014b50, true);
      entry.setUint16(4, 20, true);
      directory.set(header.subarray(4, 30), 6);
      entry.setUint32(42, offset, true);
      directory.set(filename, 46);
      central.push(directory);
      offset += header.length + filename.length + size;
      centralSize += directory.length;
      return [header, filename];
    },
    finish(): Uint8Array<ArrayBuffer>[] {
      if (offset + centralSize + 22 >= MAX_32) throw new RangeError('zip_archive_size');
      const footer = new Uint8Array(22);
      const end = new DataView(footer.buffer);
      end.setUint32(0, 0x06054b50, true);
      end.setUint16(8, central.length, true);
      end.setUint16(10, central.length, true);
      end.setUint32(12, centralSize, true);
      end.setUint32(16, offset, true);
      return [...central, footer];
    },
  };
}

type Backup = NoteRows & { files: readonly StoredFile[] };

// Keep media as Blob parts to avoid a second full copy.
export async function buildBackupZip({ files, ...rows }: Backup): Promise<Blob> {
  const zip = createZipIndex(files.length + 1);
  const entries = [
    { name: 'data.json', blob: new Blob([JSON.stringify(rows)]) },
    ...files.map((file) => ({ name: mediaName(file), blob: file.blob })),
  ];
  const parts: BlobPart[] = [];
  for (const { name, blob } of entries) parts.push(...zip.add(name, blob.size, await checksum(blob)), blob);
  return new Blob([...parts, ...zip.finish()], { type: 'application/zip' });
}

export interface ZipTarget { offset: number | null; writeBytes(bytes: Uint8Array): Promise<void> }

/** 앱용. 파일에 차례로 쓰고, 자료를 한 번만 읽도록 CRC가 든 머리는 나중에 채운다. 결과는 buildBackupZip과 같다. */
export async function writeBackupZip(
  target: ZipTarget, { files, ...rows }: Backup, read: (blob: Blob) => AsyncIterable<Uint8Array>,
) {
  const zip = createZipIndex(files.length + 1);
  async function write(name: string, size: number, chunks: AsyncIterable<Uint8Array> | Uint8Array[]) {
    const start = zip.offset;
    target.offset = start;
    await target.writeBytes(new Uint8Array(zip.prefixSize(name)));
    let crc = -1;
    let written = 0;
    for await (const chunk of chunks) {
      crc = crc32(crc, chunk);
      written += chunk.length;
      await target.writeBytes(chunk);
    }
    if (written !== size) throw new Error('backup_file_changed');
    const head = zip.add(name, size, (crc ^ -1) >>> 0);
    target.offset = start;
    for (const part of head) await target.writeBytes(part);
  }
  const data = new TextEncoder().encode(JSON.stringify(rows));
  await write('data.json', data.length, [data]);
  for (const file of files) await write(mediaName(file), file.blob.size, read(file.blob));
  target.offset = zip.offset;
  for (const part of zip.finish()) await target.writeBytes(part);
}
