// @ts-expect-error Expo web CSS side-effect import
import '@/styles/tokens.css';

import { Link } from 'expo-router';
import type { ReactNode } from 'react';

// @ts-expect-error Expo web CSS Module import
import rawStyles from './settings.module.css';

export const styles = rawStyles as Record<string, string>;

export function SettingsScreen({ id, title, back, children }: {
  id: 'settings' | 'login';
  title: string;
  back: '/' | '/settings';
  children: ReactNode;
}) {
  return (
    <div className={styles.scroll}>
      <main id={id} className={styles.root}>
        <header className={styles.header} data-align-group="head:center-y">
          <Link id={`${id}Back`} href={back} dismissTo className={styles.back} data-align-group="head:center-y"
            aria-label={back === '/' ? '홈으로 돌아가기' : '설정으로 돌아가기'}>
            <span aria-hidden="true">‹</span>
          </Link>
          <h1 data-align-group="head:center-y">{title}</h1>
        </header>
        <div className={styles.stack}>{children}</div>
      </main>
    </div>
  );
}
