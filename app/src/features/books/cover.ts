// 노트 표지·속지의 선택지와 문구. 웹과 앱이 함께 쓴다.
import { COVER_PRESET_IDS, NotesError, type PaperStyle, SOLID_COVER_IDS } from '@/data/notes';

export type CoverKind = 'solid' | 'preset' | 'image';
export const KINDS: readonly { kind: CoverKind; label: string }[] = [
  { kind: 'solid', label: '단색' }, { kind: 'preset', label: '기본' }, { kind: 'image', label: '이미지' },
];
export const IDS = { solid: SOLID_COVER_IDS, preset: COVER_PRESET_IDS } as const;
export const papers: readonly (readonly [PaperStyle, string])[] = [['plain','무지'],['grid','모눈'],['ruled','줄노트']];

/** 표지 색 번호(0~7). 모르는 값은 첫 색이다. */
export function coverIndex(id: string | null) {
  return Math.max(0, COVER_PRESET_IDS.findIndex(x => x === id), SOLID_COVER_IDS.findIndex(x => x === id));
}

export function zineIndex(id: string | null) {
  return ['zine-1','zine-2','zine-3','zine-4'].indexOf(id ?? '');
}
export function coverColor(id: string | null) {
  if (zineIndex(id) >= 0) return `var(--zine${zineIndex(id)+1})`;
  return `var(--art-${coverIndex(id) + 1})`;
}

export function writeMessage(error: unknown, deleting: boolean) {
  if (error instanceof NotesError) {
    if (error.code === 'quota') return '저장 공간이 부족해 노트를 저장하지 못했어요.';
    if (error.code === 'book_unavailable') return '노트를 찾지 못했어요. 새로고침해 주세요.';
    if (error.code === 'invalid') {
      if (error.message === 'cover_invalid') return '표지 이미지를 쓸 수 없어요. 다른 사진을 골라 주세요.';
      if (error.message === 'name_too_long') return '노트 이름은 40자까지 쓸 수 있어요.';
      if (error.message === 'period_too_long') return '시기 설명은 80자까지 쓸 수 있어요.';
    }
  }
  return deleting ? '노트를 삭제하지 못했어요. 다시 시도해 주세요.'
    : '노트를 저장하지 못했어요. 이름과 표지를 유지했어요.';
}
