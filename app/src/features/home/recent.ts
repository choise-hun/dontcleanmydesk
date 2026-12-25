import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

import { type Book, notes } from '@/data/notes';
import { syncEngine } from '@/data/syncEngine';

let recent: { id: string; userId?: string } | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function snapshot() { return recent?.id; }
function publish(value: typeof recent) {
  recent = value;
  listeners.forEach(fn => fn());
}

export function useRecent() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

// 홈이 해제된 동안 삭제 후 복구되더라도 이전 배지를 되살리지 않는다.
export function useRecentLifetime() {
  useEffect(() => {
    function check() {
      if (recent && (recent.userId !== syncEngine.getStatus().user?.id ||
        !notes.getSnapshot().books.some(b => b.id === recent?.id && b.deletedAt == null))) publish(undefined);
    }
    const offNotes = notes.subscribe(check);
    const offSync = syncEngine.subscribe(check);
    check();
    return () => { offNotes(); offSync(); };
  }, []);
}

// 계정 변경으로 OpenBook이 재생성돼도 같은 경로를 새 열람으로 세지 않는다.
export function useOpenedBook(book: Book | undefined, userId?: string) {
  const id = book && !book.isDefault ? book.id : undefined;
  const entry = useRef<{ id: string; userId?: string } | null>(null);
  useFocusEffect(useCallback(() => {
    if (!id || syncEngine.getStatus().user?.id !== userId) return;
    if (entry.current?.id === id && entry.current.userId !== userId) return;
    if (!notes.getSnapshot().books.some(b => b.id === id && b.deletedAt == null)) return;
    entry.current = { id, userId };
    publish(entry.current);
  }, [id, userId]));
}
