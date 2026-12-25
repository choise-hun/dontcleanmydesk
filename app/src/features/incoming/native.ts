import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { clearSharedPayloads, getSharedPayloads } from 'expo-sharing';
import { Platform } from 'react-native';
import { playableExtension } from '@/data/capture';
import { notes, type QuickItemInput } from '@/data/notes';
import { syncEngine } from '@/data/syncEngine';
import { enqueueMedia } from '@/features/capture/mediaQueue';
import { Inbox, InboxIncoming } from './inbox';
import { Incoming, type Local, type Raw } from './session';

function inboxFolder() {
  const group = Paths.appleSharedContainers?.['group.com.choisehun.dontcleanmydesk'];
  if (!group) throw Error('group');
  return new Directory(group, 'share-inbox');
}

function drop(file: Local) {
  try {
    if (file instanceof File && file.uri.startsWith(Paths.cache.uri) && file.exists) file.delete();
  } catch { console.warn('[share] 임시 파일 정리 실패'); }
}

async function copy({ value, mimeType, originalName }: Raw) {
  const url = new URL(value);
  // Android DocumentsProvider의 마지막 부분은 인코딩한 디렉터리까지 포함할 수 있다.
  const name = (Platform.OS === 'ios' ? originalName : decodeURIComponent(url.pathname).split('/').pop()) ?? '';
  if (!name || /[/\\\0]/.test(name) || name === '.' || name === '..') throw Error('path');
  if (Platform.OS === 'android') {
    if (url.protocol !== 'content:' || !url.host || url.hostname.startsWith('com.choisehun.dontcleanmydesk')
      || url.username || url.password) throw Error('source');
  } else if (!value.startsWith(inboxFolder().uri)) throw Error('source');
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

const ports = {
  copy, drop,
  async write(input: QuickItemInput) {
    const { item, attachments } = await notes.addQuickItem(input);
    return () => { void enqueueMedia(item.id, input.files, attachments); };
  },
};

// Android는 SDK가 넘긴 내용을, iOS는 우리 공유 확장이 쓴 수신함을 읽는다.
export const incoming = Platform.OS === 'ios' ? new InboxIncoming(new Inbox({
  names() {
    const folder = inboxFolder();
    return folder.exists ? folder.list().filter(entry => entry instanceof Directory).map(entry => entry.name) : [];
  },
  manifest: id => new File(inboxFolder(), id, 'manifest.json').textSync(),
  uri: (id, file) => new File(inboxFolder(), id, String(file)).uri,
  rename: (from, to) => new Directory(inboxFolder(), from).rename(to),
  remove: name => new Directory(inboxFolder(), name).delete(),
}), ports) : new Incoming({ ...ports, read: getSharedPayloads, clear: clearSharedPayloads });

/**
 * JS가 뜨기 전에 놓친 공유나 저장하지 못한 공유를 앱이 켜질 때 찾는다.
 * Android는 앱이 회수돼도 받은 내용이 프로세스에 남고, iOS는 수신함에 남는다.
 */
export function missedShare() {
  try { return incoming.isUnseen(); } catch { return false; }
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
