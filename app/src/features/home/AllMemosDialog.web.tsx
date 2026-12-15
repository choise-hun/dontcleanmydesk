import { Children, type ReactNode, useLayoutEffect, useRef } from 'react';

import IconButton from '@/ui/IconButton.web';
// @ts-expect-error Expo web CSS Module import
import rawStyles from './home.module.css';

const styles = rawStyles as Record<string, string>;

export default function AllMemosDialog({ tags, activeTag, covered, onFilter, onClose, children, footer }: {
  tags: readonly { tag: string }[];
  activeTag: string | null;
  covered: boolean;
  onFilter(tag: string | null): void;
  onClose(): void;
  children: ReactNode;
  footer: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  return <dialog id="allMemosDialog" ref={ref} className={styles.allDialog} data-covered={covered} aria-labelledby="allMemosTitle"
    onCancel={event => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      onClose();
    }}>
    <div className={styles.allShell}>
      <header className={styles.allHeader}>
        <h2 id="allMemosTitle" data-align-group="allHead:center-y">전체 메모</h2>
        <IconButton id="allMemosClose" icon="close" label="닫기" group="allHead:center-y" onClick={onClose} />
      </header>
      <div className={styles.allBody}>
        {tags.length > 0 && <div className={styles.allFilters} role="group" aria-label="태그 필터">
          <button type="button" aria-pressed={activeTag === null} onClick={() => onFilter(null)}>전체</button>
          {tags.map(({tag}) => <button type="button" key={tag} aria-pressed={tag === activeTag}
            onClick={() => onFilter(tag === activeTag ? null : tag)}>#{tag}</button>)}
        </div>}
        {Children.count(children) ? <ul id="allMemoList">{children}</ul>
          : <p className={styles.empty}>아직 쌓인 메모가 없어요.</p>}
      </div>
      {footer}
    </div>
  </dialog>;
}
