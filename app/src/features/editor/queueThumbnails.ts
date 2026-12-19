import { type Item, notes } from '@/data/notes';
import { enqueueMedia } from '@/features/capture/mediaQueue';
import { openPlayable } from '@/platform/playback';

import { splitContentTokens } from './editorText';

/** 저장 뒤의 미디어 후처리. 새 첨부는 크기·길이·썸네일을 채우고, 첫 첨부가 바뀌어 썸네일이 비었으면 새 첫 첨부로 다시 만든다. */
export async function queueThumbnails(saved: Item, submitted: string, staged: ReadonlyMap<string, Blob>): Promise<void> {
  const committed = splitContentTokens(saved.content).tokens;
  const rows = new Map(notes.getSnapshot().attachments.map((row) => [row.id, row]));
  const added = splitContentTokens(submitted).tokens.flatMap((token, index) => {
    const file = staged.get(token);
    const row = rows.get(committed[index]);
    return file && row ? [{ file, row }] : [];
  });
  void enqueueMedia(saved.id, added.map(({ file }) => file), added.map(({ row }) => row));
  const first = committed.map((token) => rows.get(token)).find(Boolean);
  if (saved.thumbnailLocalUri || saved.thumbnailSource !== 'procedural' || !first?.localUri || added.some(({ row }) => row === first)) return;
  try {
    const file = await openPlayable(first.localUri);
    if (file) await enqueueMedia(saved.id, [file], [first]);
  } catch (cause) {
    console.warn('[thumb]', cause);
  }
}
