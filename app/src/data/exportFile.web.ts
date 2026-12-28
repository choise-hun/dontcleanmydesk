import { backupName } from './backupName';
import { notes } from './notes';

/** 백업 ZIP을 내려받는다. ZIP 코드는 처음 쓸 때 받는다. */
export async function shareBackup() {
  const { buildBackupZip } = await import('./exportZip');
  const url = URL.createObjectURL(await buildBackupZip(await notes.exportAllData()));
  const link = document.createElement('a');
  link.href = url;
  link.download = backupName();
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
