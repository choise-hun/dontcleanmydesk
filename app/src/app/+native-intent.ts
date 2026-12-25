import { permit, shareUrl, widgetUrl } from '@/features/incoming/entry';
import { incoming, missedShare } from '@/features/incoming/native';

export async function redirectSystemPath({ path, initial }: { path: string | null; initial: boolean }) {
  if (path === shareUrl || (initial && missedShare())) {
    incoming.receive();
    return await permit('share') && incoming.snapshot().phase !== 'idle' ? '/capture' : null;
  }
  if (path === widgetUrl) return await permit('widget') ? '/?compose=1' : null;
  if (path && /(?:[?&]compose=|expo-sharing|\/capture(?:$|[?#]))/.test(path)) return null;
  return path;
}
