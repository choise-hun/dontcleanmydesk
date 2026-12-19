import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { playableExtension } from '@/data/capture';
import { notes } from '@/data/notes';

let seq = 0;

function copyFolder(): Directory {
  const folder = new Directory(Paths.cache, 'playback');
  // 재생 중에 앱이 꺼지면 사본이 남는다. 이번 실행에서 처음 쓸 때 치운다.
  if (!seq && folder.exists) folder.delete();
  folder.create({ intermediates: true, idempotent: true });
  return folder;
}

/**
 * 저장한 파일을 재생기가 열 수 있는 모양으로 준비한다. 파일이 없으면 null이다.
 * iOS는 확장자 없는 영상·음성을 열지 못하는데 저장 이름에는 확장자가 없다. 그래서 확장자를 붙인 사본을 캐시에 둔다
 * (같은 볼륨의 복사라 APFS가 내용을 공유한다). 다 쓰면 discardTemp로 지운다. Android는 내용으로 형식을 알아내 원본을 그대로 쓴다.
 */
export async function openPlayable(localUri: string): Promise<File | null> {
  const stored = await notes.readFile(localUri);
  if (!(stored instanceof File)) return null;
  const { type } = stored;
  if (Platform.OS !== 'ios' || type.startsWith('image/')) return stored;
  const copy = new File(copyFolder(), `${++seq}.${playableExtension(type)}`);
  await stored.copy(copy, { overwrite: true });
  return Object.defineProperty(copy, 'type', { value: type });
}
