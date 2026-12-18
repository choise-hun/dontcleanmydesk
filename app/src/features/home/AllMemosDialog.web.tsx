import { Children, type ReactNode, useLayoutEffect, useRef } from 'react';

import IconButton from '@/ui/IconButton.web';
// @ts-expect-error Expo web CSS Module import
import rawStyles from './home.module.css';

const styles = rawStyles as Record<string, string>;

export default function AllMemosDialog({ covered, filterToggle, filterBar, filtered, onClearFilter, onClose, children, footer }: {
  covered: boolean;
  filterToggle: ReactNode;
  filterBar: ReactNode;
  filtered: boolean;
  onClearFilter(): void;
  onClose(): void;
  children: ReactNode;
  footer: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // 돋보기가 헤더의 첫 버튼이라 닫기에 포커스를 명시해서 준다.
    dialog?.querySelector<HTMLElement>('#allMemosClose')?.focus();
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
        {filterToggle}
        <IconButton id="allMemosClose" icon="close" label="닫기" group="allHead:center-y" onClick={onClose} />
      </header>
      {filterBar}
      <div className={styles.allBody}>
        {Children.count(children) ? <ul id="allMemoList">{children}</ul>
          : filtered ? <div className={styles.allNone}>
            <p className={styles.empty}>조건에 맞는 메모가 없어요.</p>
            <button id="allFilterClear" type="button" onClick={onClearFilter}>조건 지우기</button>
          </div> : <p className={styles.empty}>아직 쌓인 메모가 없어요.</p>}
      </div>
      {footer}
    </div>
  </dialog>;
}
