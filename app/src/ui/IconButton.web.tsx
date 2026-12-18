// @ts-expect-error Expo web CSS Module import
import raw from './icon.module.css';
const styles = raw as Record<string, string>;

export type IconName =
  | 'back' | 'plus' | 'more' | 'close' | 'paperclip' | 'list' | 'grid'
  | 'link' | 'image' | 'video' | 'settings' | 'trash' | 'edit' | 'search' | 'check' | 'forward';

export interface IconButtonProps {
  id?: string;
  ref?: React.Ref<HTMLButtonElement>;
  group?: string;
  icon: IconName;
  label: string;          // aria-label 및 title 동시 부여 (G9b 필수)
  size?: 'back' | 'default' | 'compact'; // 44x44 | 40x40 | 36x36 (모바일 터치 영역 보장)
  active?: boolean;
  disabled?: boolean;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  ariaHasPopup?: 'menu' | 'dialog';
  ariaExpanded?: boolean;
  ariaControls?: string;
}

const paths: Record<IconName, string> = {
  back: 'M15 5l-7 7 7 7', forward: 'M9 5l7 7-7 7', plus: 'M12 4v16M4 12h16',
  more: 'M5 12h.5M12 12h.5M19 12h.5', close: 'M5 5l14 14M19 5L5 19',
  paperclip: 'M20 11l-8 8a6 6 0 01-8.5-8.5l8-8a4 4 0 015.7 5.7l-8 8a2 2 0 01-2.8-2.8l7.5-7.5',
  list: 'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  link: 'M10 14l4-4M8 10l-4 4a4 4 0 006 6l4-4M10 8l4-4a4 4 0 016 6l-4 4',
  image: 'M3 3h18v18H3zM3 18l6-6 4 4 4-4 4 4M8 8h1',
  video: 'M3 5h12v14H3zM15 10l6-4v12l-6-4',
  settings: 'M3 7h18M3 17h18M8 4v6M16 14v6',
  trash: 'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3',
  edit: 'M4 16L17 3l4 4-13 13-5 1zM14 6l4 4',
  search: 'M17 10a7 7 0 11-14 0 7 7 0 0114 0M15 15l6 6', check: 'M4 12l5 5L20 6',
};

export default function IconButton({ id, ref, icon, label, group, size = 'default', active, disabled,
  onClick, ariaHasPopup, ariaExpanded, ariaControls }: IconButtonProps) {
  return <button type="button" id={id} ref={ref} className={styles.icon} data-size={size}
    aria-label={label} title={label} data-align-group={group} aria-pressed={active}
    disabled={disabled} onClick={onClick} aria-haspopup={ariaHasPopup} aria-expanded={ariaExpanded}
    aria-controls={ariaControls}>
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={icon === 'more' ? 3 : 1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[icon]} />
    </svg>
  </button>;
}
