import type { Book, Item } from '@/data/notes';

function creationOrder(a: Pick<Book, 'id' | 'createdAt'>, b: Pick<Book, 'id' | 'createdAt'>) {
  return a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id === b.id ? 0 : 1);
}

export function issueNumbers(books: readonly Book[]) {
  const ordinary = books.filter(b => !b.isDefault && b.deletedAt == null).sort(creationOrder);
  return new Map(ordinary.map((b, i) => [b.id, String(i + 1).padStart(2, '0')]));
}

export function contents(items: readonly Item[]) {
  const pages = new Map<string, string>();
  const totals = new Map<string, number>();
  const latest = new Map<string, number>();
  for (const item of items.filter(i => i.deletedAt == null).sort(creationOrder)) {
    const n = (totals.get(item.bookId) ?? 0) + 1;
    totals.set(item.bookId, n);
    pages.set(item.id, String(n).padStart(3, '0'));
    latest.set(item.bookId, item.createdAt);
  }
  function caption(book: Book) {
    const time = latest.get(book.id) ?? book.createdAt;
    const date = new Date(time);
    const paper = book.themeId === 'plain' ? '무지' : book.themeId === 'ruled' ? '줄' : '모눈';
    return [`${totals.get(book.id) ?? 0}조각`, paper, Number.isFinite(time) && `${date.getMonth()+1}.${date.getDate()}`].filter(Boolean).join(' · ');
  }
  return { pages, caption };
}

export function edition(now: number) {
  const date = new Date(now);
  const season = ['겨울','봄','여름','가을','겨울'][Math.floor((date.getMonth()+1)/3)];
  return `편집부 // ${date.getFullYear()} ${season}`;
}
