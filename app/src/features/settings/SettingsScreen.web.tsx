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
  const backLabel = back === '/' ? '홈으로 돌아가기' : '설정으로 돌아가기';
  return (
    <div className={styles.scroll}>
      <main id={id} className={styles.root}>
        <header className={styles.header}>
          <Link href={back} dismissTo asChild>
            <a id={`${id}Back`} className={styles.back} data-align-group="head:center-y" aria-label={backLabel} title={backLabel}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </a>
          </Link>
          <h1 data-align-group="head:center-y">{id === 'settings' ? 'SETTINGS' : title}</h1>
        </header>
        <div className={styles.stack}>{children}</div>
      </main>
    </div>
  );
}
