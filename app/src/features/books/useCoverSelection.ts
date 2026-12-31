import { useState } from 'react';
import { type Book, pickCoverPreset, useNotes, ZINE_IDS, zineEnabled } from '@/data/notes';
import { IDS, type CoverKind } from './cover';

const expanded = [...IDS.preset, ...ZINE_IDS];

export function useCoverSelection(book: Book | null, books: readonly Book[]) {
  const { zinePaused } = useNotes();
  const enabled = zineEnabled() && !book?.isDefault && !zinePaused;
  const [fallbackId] = useState(() => !book && enabled ? ZINE_IDS[0] : book?.coverPreset ?? pickCoverPreset(books));
  const savedImage = Boolean(book?.coverLocalUri || book?.coverRemoteKey);
  const [base, setBase] = useState<'solid' | 'preset'>(fallbackId.startsWith('solid-') ? 'solid' : 'preset');
  const [kind, setKind] = useState<CoverKind>(savedImage ? 'image' : base);
  const [chosen, choose] = useState<string | null>(null);
  const ids: readonly string[] = base === 'preset' && enabled ? expanded : IDS[base];
  const coverId = chosen ?? fallbackId;
  const selected = Math.max(0, ids.indexOf(coverId));
  const changeCover = !book || (chosen !== null && chosen !== book.coverPreset);

  function switchKind(next: CoverKind) {
    if (next !== 'image' && next !== base) {
      choose(IDS[next][selected] ?? IDS[next][0]);
      setBase(next);
    }
    setKind(next);
  }
  return { fallbackId, savedImage, kind, base, ids, selected, coverId, changeCover,
    preset: changeCover ? coverId : book?.coverPreset ?? null,
    switchKind, setSelected: (index: number) => choose(ids[index]) };
}
