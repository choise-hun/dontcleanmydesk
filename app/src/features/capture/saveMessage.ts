import { checkFile } from '@/data/capture';
import { NotesError, QUICK_FILE_LIMIT } from '@/data/notes';

export const LIMIT_MESSAGE = `첨부는 ${QUICK_FILE_LIMIT}개까지 담을 수 있어요.`;

export function saveMessage(error: unknown): string {
  if (error instanceof NotesError) {
    if (error.message === 'link_invalid') return 'http:// 또는 https:// 주소를 입력해 주세요.';
    if (error.message === 'too_many_attachments') return LIMIT_MESSAGE;
    if (error.code === 'quota') return '저장 공간이 부족해 저장하지 못했어요.';
    if (error.code === 'book_unavailable') return '노트를 찾지 못해 저장하지 못했어요. 다시 시도해 주세요.';
  }
  return '저장하지 못했어요. 다시 시도해 주세요.';
}

const LIMIT_TEXT = { image: '이미지는 20MB', music: '음악은 50MB', video: '영상은 200MB' } as const;

export function fileMessage(file: { name?: string; type: string }, error: unknown): string {
  const name = file.name || '파일';
  if (error instanceof NotesError) {
    if (error.message === 'file_unsupported') return `${name}: 사진·영상·음악 파일만 저장할 수 있어요.`;
    if (error.message === 'file_empty') return `${name}: 빈 파일은 저장할 수 없어요.`;
    if (error.message === 'file_too_large') {
      const kind = file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'music' : 'image';
      return `${name}: ${LIMIT_TEXT[kind]}까지 저장할 수 있어요.`;
    }
    if (error.code === 'quota') return `저장 공간이 부족해 ${name}을(를) 저장하지 못했어요.`;
    if (error.code === 'book_unavailable') return `노트를 찾지 못해 ${name}을(를) 저장하지 못했어요.`;
  }
  return `${name}을(를) 저장하지 못했어요. 다시 시도해 주세요.`;
}

/** 담을 수 있는 파일만 순서대로 고른다. 빠진 것이 있으면 첫 이유를 글로 돌려준다. */
export function acceptFiles<T extends { name?: string; type: string; size: number }>(files: readonly T[], room: number) {
  const accepted: T[] = [];
  let rejected = '';
  for (const file of files) {
    const check = checkFile(file);
    if (!check.ok) rejected ||= fileMessage(file, new NotesError('invalid', check.reason));
    else if (accepted.length >= room) rejected ||= LIMIT_MESSAGE;
    else accepted.push(file);
  }
  return { accepted, rejected };
}
