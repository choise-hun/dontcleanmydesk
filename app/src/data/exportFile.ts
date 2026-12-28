import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';
import { Platform } from 'react-native';

import { backupName } from './backupName';
import { writeBackupZip } from './exportZip';
import { notes } from './notes';

const CHUNK_BYTES = 512 * 1024;
const folder = () => new Directory(Paths.cache, 'backup');

/** 지난 백업을 지운다. 못 지운 것은 OS가 캐시와 함께 치운다. */
export async function clearBackups() {
  try {
    if (folder().exists) folder().delete();
  } catch {
    console.warn('[backup] 지난 백업 파일을 지우지 못했어요.');
  }
}

async function* readFile(blob: Blob) {
  if (!(blob instanceof File)) throw new Error('not_a_file');
  const handle = blob.open(FileMode.ReadOnly);
  try {
    for (;;) {
      const chunk = await handle.readBytes(CHUNK_BYTES);
      if (!chunk.length) return;
      yield chunk;
    }
  } finally {
    handle.close();
  }
}

/** 백업 ZIP을 임시 파일에 쓰고 시스템 공유 창을 연다. 공유 창을 닫으면 끝난다. */
export async function shareBackup() {
  await clearBackups();
  folder().create({ intermediates: true, idempotent: true });
  const file = new File(folder(), backupName());
  try {
    file.create();
    const handle = file.open(FileMode.ReadWrite);
    try {
      await writeBackupZip(handle, await notes.exportAllData(), readFile);
    } finally {
      handle.close();
    }
    await shareAsync(file.uri, { mimeType: 'application/zip', UTI: 'public.zip-archive', dialogTitle: '데이터 내보내기' });
  } catch (cause) {
    await clearBackups();
    throw cause;
  }
  // Android는 받는 앱이 읽기 전에 공유 창이 먼저 닫힌다. 다음 내보내기나 앱 시작 때 지운다.
  if (Platform.OS === 'ios') await clearBackups();
}
