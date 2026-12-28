const pad = (value: number) => String(value).padStart(2, '0');

/** 백업 ZIP의 이름. 날짜는 기기 시간이다. */
export const backupName = (now = new Date()) =>
  `dontcleanmydesk-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.zip`;
