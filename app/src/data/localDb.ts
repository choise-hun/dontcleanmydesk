import { createSqliteDb, type FileStore, type SqliteBackend } from './sqliteDb';

// 단위 테스트가 이 파일을 거쳐 notes를 읽는다. 네이티브 모듈은 실제로 열 때만 불러온다.
async function openBackend(): Promise<SqliteBackend> {
  const { Directory, File, Paths } = await import('expo-file-system');
  const { openDatabaseAsync } = await import('expo-sqlite');
  const folder = new Directory(Paths.document, 'collage-files');
  folder.create({ intermediates: true, idempotent: true });

  const files: FileStore = {
    list: async () => folder.list().flatMap((entry) => entry instanceof File ? [entry.name] : []),
    async save(name, blob) {
      const target = new File(folder, name);
      try {
        if (blob instanceof File) await blob.copy(target, { overwrite: true });
        else await target.write(await readBytes(blob));
      } catch (cause) {
        // iOS의 공간 부족 문구는 기기 언어로 나와 글자로 구분할 수 없다.
        if (Paths.availableDiskSpace < blob.size) throw new Error('ENOSPC', { cause });
        throw cause;
      }
    },
    async read(name, mimeType) {
      const file = new File(folder, name);
      // Expo File의 type은 확장자에서 나오는데 저장 이름에는 확장자가 없다.
      return file.exists ? Object.defineProperty(file, 'type', { value: mimeType }) : null;
    },
    async remove(name) {
      const file = new File(folder, name);
      if (file.exists) file.delete();
    },
  };

  const db = await openDatabaseAsync('collage-notes.db');
  return {
    files,
    sql: {
      exec: (sql) => db.execAsync(sql),
      run: (sql, params) => db.runAsync(sql, params),
      all: (sql, params) => db.getAllAsync(sql, params),
      close: () => db.closeAsync(),
    },
  };
}

// React Native Blob에는 arrayBuffer()가 없다.
function readBytes(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

export const localDb = createSqliteDb(openBackend);
