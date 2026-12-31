// 노트 표지·속지의 선택지와 문구. 웹과 앱이 함께 쓴다.
import { issueNumbers } from '../home/zine';
import { type Book, ZINE_IDS, COVER_PRESET_IDS, NotesError, type PaperStyle, SOLID_COVER_IDS } from '@/data/notes';

export type CoverKind = 'solid' | 'preset' | 'image';
export const KINDS: readonly { kind: CoverKind; label: string }[] = [
  { kind: 'solid', label: '단색' }, { kind: 'preset', label: '기본' }, { kind: 'image', label: '이미지' },
];
export const IDS = { solid: SOLID_COVER_IDS, preset: COVER_PRESET_IDS } as const;
export const papers: readonly (readonly [PaperStyle, string])[] = [['plain','무지'],['grid','모눈'],['ruled','줄']];

/** 표지 색 번호(0~7). 모르는 값은 첫 색이다. */
export function coverIndex(id: string | null) {
  return Math.max(0, COVER_PRESET_IDS.findIndex(x => x === id), SOLID_COVER_IDS.findIndex(x => x === id));
}

export function zineIndex(id: string | null) {
  return ZINE_IDS.findIndex(value => value === id);
}
const zineNames = ['백지', '콘크리트', '슬레이트', '먹'];
export function coverLabel(id: string, base: 'solid' | 'preset', index: number) {
  return zineNames[zineIndex(id)] ?? `${base === 'solid' ? '단색' : '기본'} 표지 ${index + 1}`;
}

export function coverColor(id: string | null) {
  if (id === 'solid-4') return 'var(--cover-navy)';
  if (zineIndex(id) >= 0) return `var(--zine${zineIndex(id)+1})`;
  return `var(--art-${coverIndex(id) + 1})`;
}

export function writeMessage(error: unknown, deleting: boolean) {
  if (error instanceof NotesError) {
    if (error.code === 'quota') return '저장 공간이 부족해 노트를 저장하지 못했어요.';
    if (error.code === 'book_unavailable') return '노트를 찾지 못했어요. 새로고침해 주세요.';
    if (error.code === 'invalid') {
      if (error.message === 'book_changed') return '다른 변경이 있어요. 노트를 다시 열어 확인해 주세요.';
      if (error.message === 'cover_invalid') return '표지 이미지를 쓸 수 없어요. 다른 사진을 골라 주세요.';
      if (error.message === 'name_too_long') return '노트 이름은 40자까지 쓸 수 있어요.';
      if (error.message === 'period_too_long') return '시기 설명은 80자까지 쓸 수 있어요.';
    }
  }
  return deleting ? '노트를 삭제하지 못했어요. 다시 시도해 주세요.'
    : '노트를 저장하지 못했어요. 이름과 표지를 유지했어요.';
}


export function printProof(books: readonly Book[], book: Book | null, date: Date,
  preset: string | null, image: boolean, paper: PaperStyle) {
  const numbers = issueNumbers(books);
  const issue = book ? numbers.get(book.id) ?? '—' : String(numbers.size + 1).padStart(2, '0');
  const zine = zineNames[zineIndex(preset)];
  const kind = KINDS.find(k => k.kind !== 'image' && IDS[k.kind].some(id => id === preset));
  const cover = image ? '이미지' : zine ?? (kind ? `${kind.label} ${coverIndex(preset)+1}` : '대체 표시');
  const page = papers.find(([id]) => id === paper)?.[1];
  const published = [date.getFullYear(), date.getMonth()+1, date.getDate()].map(n => String(n).padStart(2,'0')).join('.');
  return { issue, published: `발행 ${published}`, description: `표지 ${cover} · 속지 ${page}` };
}
