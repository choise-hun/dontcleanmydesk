import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { soleUrl } from '@/data/capture';
import { LIMITS, notes, NOTES_SYNC_CHANNEL } from '@/data/notes';
import { styles } from '@/features/settings/SettingsScreen.web';

async function saveCapture() {
  const query = new URLSearchParams(window.location.search);
  const url = soleUrl(query.get('url') ?? '');
  if (!url) return 'invalid';
  const title = query.get('title')?.trim().slice(0, LIMITS.itemTitle).replace(/[\uD800-\uDBFF]$/, '') ?? null;
  await notes.createEditorItem({ title, content: url });
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(NOTES_SYNC_CHANNEL);
      channel.postMessage({ type: 'captured' });
      channel.close();
    } catch {
      // BroadcastChannel is best-effort; focus refresh still covers tab return.
    }
  }
  return 'saved';
}

export default function Capture() {
  const [status, setStatus] = useState('saving');
  const save = useRef<ReturnType<typeof saveCapture> | null>(null);
  useEffect(() => {
    let active = true;
    save.current ??= saveCapture();
    void save.current.then((result) => {
      if (active) setStatus(result);
    }).catch(() => {
      if (active) setStatus('failed');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (status !== 'saved') return;
    const timer = window.setTimeout(() => window.close(), 1200);
    return () => window.clearTimeout(timer);
  }, [status]);

  const message = {
    saving: '저장하는 중…',
    saved: '저장했어요.',
    invalid: '저장할 수 있는 링크가 아니에요.',
    failed: '링크를 저장하지 못했어요. 다시 시도해 주세요.',
  }[status];
  return (
    <main id="capture" className={styles.root}>
      <section className={styles.card} aria-label="웹 수집">
        <p id="captureStatus" role="status">{message}</p>
        {status !== 'saving' && <Link href="/" replace className={styles.action}>홈으로 가기</Link>}
      </section>
    </main>
  );
}
