import { NotesError, QUICK_FILE_LIMIT } from '@/data/notes';

export function saveMessage(error: unknown): string {
  if (error instanceof NotesError) {
    if (error.message === 'link_invalid') return 'http:// 또는 https:// 주소를 입력해 주세요.';
    if (error.message === 'too_many_attachments') return `첨부는 ${QUICK_FILE_LIMIT}개까지 담을 수 있어요.`;
    if (error.code === 'quota') return '저장 공간이 부족해 저장하지 못했어요.';
    if (error.code === 'book_unavailable') return '노트를 찾지 못해 저장하지 못했어요. 다시 시도해 주세요.';
  }
  return '저장하지 못했어요. 다시 시도해 주세요.';
}
