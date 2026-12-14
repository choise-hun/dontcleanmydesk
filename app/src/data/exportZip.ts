import type { NoteRows, StoredFile } from './notes';

const MAX_16 = 0xffff;
const MAX_32 = 0xffffffff;
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

async function checksum(blob: Blob): Promise<number> {
  const reader = blob.stream().getReader();
  let crc = -1;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return (crc ^ -1) >>> 0;
      for (const byte of chunk.value) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff];
    }
  } finally {
    reader.releaseLock();
  }
}

// STORE with UTF-8 names and classic ZIP headers. Keep media as Blob parts to avoid a second full copy.
export async function buildBackupZip({ files, ...rows }: NoteRows & { files: readonly StoredFile[] }): Promise<Blob> {
  if (files.length + 1 >= MAX_16) throw new RangeError('zip_entry_count');
  const encoder = new TextEncoder();
  const entries = [
    { name: 'data.json', blob: new Blob([JSON.stringify(rows)]) },
    ...files.map(({ key, blob }) => {
      if (!key || key === '.' || key === '..' || /[\/\\\x00]/.test(key)) throw new Error('invalid_backup_file_key');
      return { name: `files/${key}`, blob };
    }),
  ];
  const local: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  let centralSize = 0;

  for (const { name, blob } of entries) {
    const filename = encoder.encode(name);
    if (filename.length > MAX_16 || offset + 30 + filename.length + blob.size >= MAX_32) {
      throw new RangeError('zip_entry_size');
    }
    const crc = await checksum(blob);

    const header = new Uint8Array(30);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x0800, true);
    view.setUint16(12, 0x21, true); // DOS date 1980-01-01
    view.setUint32(14, crc, true);
    view.setUint32(18, blob.size, true);
    view.setUint32(22, blob.size, true);
    view.setUint16(26, filename.length, true);
    local.push(header, filename, blob);

    const directory = new Uint8Array(46 + filename.length);
    const entry = new DataView(directory.buffer);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    directory.set(header.subarray(4, 30), 6);
    entry.setUint32(42, offset, true);
    directory.set(filename, 46);
    central.push(directory);
    offset += header.length + filename.length + blob.size;
    centralSize += directory.length;
  }

  if (offset + centralSize + 22 >= MAX_32) throw new RangeError('zip_archive_size');
  const footer = new Uint8Array(22);
  const end = new DataView(footer.buffer);
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...local, ...central, footer], { type: 'application/zip' });
}
