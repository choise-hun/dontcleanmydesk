import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { clearSharedPayloads, getSharedPayloads } from 'expo-sharing';
import { Platform } from 'react-native';
import { playableExtension } from '@/data/capture';
import { notes } from '@/data/notes';
import { syncEngine } from '@/data/syncEngine';
import { enqueueMedia } from '@/features/capture/mediaQueue';
import { Incoming, type Local, type Raw } from './session';

function drop(file: Local) {
  try {
    if (file instanceof File && file.uri.startsWith(Paths.cache.uri) && file.exists) file.delete();
  } catch { console.warn('[share] 임시 파일 정리 실패'); }
}

async function copy({ value, mimeType }: Raw) {
  const url = new URL(value);
  // Android DocumentsProvider의 마지막 부분은 인코딩한 디렉터리까지 포함할 수 있다.
  const name = decodeURIComponent(url.pathname).split('/').pop() ?? '';
  if (!name || /[/\\\0]/.test(name) || name === '.' || name === '..') throw Error('path');
  if (Platform.OS === 'android') {
    if (url.protocol !== 'content:' || !url.host || url.hostname.startsWith('com.choisehun.dontcleanmydesk')
      || url.username || url.password) throw Error('source');
  } else {
    const group = Paths.appleSharedContainers['group.com.choisehun.dontcleanmydesk'];
    if (!group || url.protocol !== 'file:' || new File(group, name).uri !== value) throw Error('source');
  }
  const source = new File(value);
  // iOS는 확장자가 없으면 영상·음악의 길이와 장면을 읽지 못한다.
  const extension = mimeType && !/^image\//i.test(mimeType) ? '.' + playableExtension(mimeType) : '';
  const target = new File(Paths.cache, 'share-' + randomUUID() + extension);
  try {
    await source.copy(target);
    if (!target.exists || !Number.isSafeInteger(target.size) || target.size < 0) throw Error('copy');
    return Object.defineProperties(target, { name: { value: name }, type: { value: mimeType?.toLowerCase() } });
  } catch (error) { drop(target); throw error; }
}

export const incoming = new Incoming({
  read: getSharedPayloads, clear: clearSharedPayloads, copy, drop,
  async write(input) {
    const { item, attachments } = await notes.addQuickItem(input);
    return () => { void enqueueMedia(item.id, input.files, attachments); };
  },
});

/** Android가 백그라운드 앱을 회수한 뒤의 공유는 JS가 뜨기 전에 알림이 지나간다. 받은 내용은 이 프로세스에 남아 있다. */
export function missedShare() {
  if (Platform.OS !== 'android') return false;
  try { return incoming.isUnseen(getSharedPayloads()); } catch { return false; }
}

let owner = syncEngine.getStatus().user?.id;
let localOwner: string | null = null;
void notes.getSyncState().then(({ userId }) => { localOwner = userId; })
  .catch(() => { /* 로컬 계정을 모르면 전환으로 보고 버린다. */ });
syncEngine.subscribe(() => {
  const next = syncEngine.getStatus().user?.id;
  if (next === owner) return;
  // 켤 때의 로그인 복원은 서버 응답 뒤에 온다. 로컬 자료와 같은 계정이면 전환이 아니다.
  const restored = owner === undefined && next === localOwner;
  owner = next;
  if (!restored) incoming.ownerChanged();
});
