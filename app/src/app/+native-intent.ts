import { permit, shareUrl, widgetUrl } from '@/features/incoming/entry';
import { incoming, missedShare } from '@/features/incoming/native';

// 메일 링크의 복귀 주소. code를 읽고 교환하는 일은 로그인 화면이 한다.
const loginUrl = /^dontcleanmydesk:\/\/\/?login\/?(\?[^#]*)?(?:#.*)?$/;

export async function redirectSystemPath({ path, initial }: { path: string | null; initial: boolean }) {
  // code는 한 번만 쓸 수 있다. 밀린 공유보다 먼저 연다. 공유는 남아 있다가 다음 진입에 열린다.
  const login = path && loginUrl.exec(path);
  if (login) return '/login' + (login[1] ?? '');
  if (path === shareUrl || (initial && missedShare())) {
    incoming.receive();
    return await permit('share') && incoming.snapshot().phase !== 'idle' ? '/capture' : null;
  }
  if (path === widgetUrl) return await permit('widget') ? '/?compose=1' : null;
  if (path && /(?:[?&]compose=|expo-sharing|\/capture(?:$|[?#]))/.test(path)) return null;
  return path;
}
