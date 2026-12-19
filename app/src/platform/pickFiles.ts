import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { launchImageLibraryAsync, type MediaType } from 'expo-image-picker';

import { mimeOf } from '@/data/capture';

// 파일은 경로로만 다루고 JS 메모리에 올리지 않는다. Expo File의 type·name은 임시 파일 이름에서 나와 선택기 값으로 바꾼다.
function pickedFile(uri: string, pickedName: string | null | undefined, mime: string | undefined): File {
  const file = new File(uri);
  const name = pickedName || file.name;
  return Object.defineProperties(file, { name: { value: name }, type: { value: mimeOf(mime ?? file.type, name) } });
}

/** 시스템 사진 선택기. 권한 없이 열리고, 취소하면 빈 목록이다. */
export async function pickMedia(limit: number, mediaTypes: MediaType[] = ['images', 'videos']): Promise<File[]> {
  const { assets } = await launchImageLibraryAsync({
    mediaTypes, allowsMultipleSelection: limit > 1, selectionLimit: limit, orderedSelection: true,
  });
  return (assets ?? []).map((asset) => pickedFile(asset.uri, asset.fileName, asset.mimeType));
}

export async function pickAudio(): Promise<File[]> {
  const { assets } = await getDocumentAsync({ type: 'audio/*', multiple: true });
  return (assets ?? []).map((asset) => pickedFile(asset.uri, asset.name, asset.mimeType));
}

/** 다 쓴 선택기·썸네일 임시 파일을 지운다. 캐시 폴더 밖은 건드리지 않고, 남은 것은 OS가 치운다. */
export function discardTemp(blob: Blob) {
  try {
    if (blob instanceof File && blob.uri.startsWith(Paths.cache.uri) && blob.exists) blob.delete();
  } catch (cause) {
    console.warn('[temp]', cause);
  }
}
