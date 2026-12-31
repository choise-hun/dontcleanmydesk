import { Link } from 'expo-router';

import { styles } from '@/features/settings/SettingsScreen.web';

export default function NotFound() {
  return (
    <div className={styles.scroll}>
      <main id="notFound" className={styles.root}>
        <section className={styles.card} aria-labelledby="notFoundTitle">
          <h1 id="notFoundTitle" className={styles.title}>페이지를 찾을 수 없어요</h1>
          <p>주소가 바뀌었거나 없어진 페이지예요.</p>
          <Link href="/" replace className={`${styles.action} ${styles.primary}`} data-primary-cta="true">홈으로 가기</Link>
        </section>
      </main>
    </div>
  );
}
