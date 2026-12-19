import { type Attachment, notes } from '@/data/notes';
import { inspectMedia } from '@/platform/media';
import { discardTemp } from '@/platform/pickFiles';

let tail: Promise<void> = Promise.resolve();

/** 저장 커밋 뒤의 후처리. 앱 전체에서 한 번에 하나만 돌고, 실패는 다음 파일로 번지지 않는다. 메모 썸네일은 첫 파일 결과만 쓴다. */
export function enqueueMedia(itemId: string, files: readonly Blob[], attachments: readonly Attachment[]): Promise<void> {
  files.forEach((file, index) => {
    tail = tail.then(async () => {
      const { id, kind } = attachments[index];
      const info = await inspectMedia(file, kind);
      try {
        await notes.applyMedia(itemId, id, index === 0 ? info : { ...info, thumbnail: null });
      } finally {
        discardTemp(file);
        if (info.thumbnail) discardTemp(info.thumbnail.blob);
      }
    }).catch((cause: unknown) => console.warn('[thumb]', cause));
  });
  return tail;
}
