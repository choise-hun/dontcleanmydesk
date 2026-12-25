import { mimeOf } from '@/data/capture';
import type { NativeTransport } from '@/data/v1Client';
import { authSession } from '@/platform/authSession';

// 단위 테스트가 syncEngine을 거쳐 이 파일을 읽는다. 네이티브 모듈은 쓸 때 불러온다.
const fileSystem = () => import('expo-file-system');
let seq = 0;

/** fetch는 본문을 통째로 메모리에 올린다. 앱은 파일을 디스크에서 바로 주고받는다. */
export const transport: NativeTransport = {
  readRefreshToken: () => authSession.readToken(),
  saveRefreshToken: (token) => authSession.saveToken(token),
  async upload(url, blob, signal) {
    const { File } = await fileSystem();
    if (!(blob instanceof File)) throw new Error('not_a_file');
    // 설치된 expo-file-system은 iOS 백그라운드 전송을 시작할 때 앱이 종료될 수 있다(58.0.16에서 수정).
    const { status, body, headers } = await blob.upload(url, {
      httpMethod: 'PUT', headers: { 'Content-Type': blob.type }, sessionType: 'foreground', signal,
    });
    return new Response(body || null, { status, headers });
  },
  async download(url, key, mimeType, signal) {
    const { File, Paths } = await fileSystem();
    const target = new File(Paths.cache, `sync-${Date.now()}-${++seq}`);
    try {
      const file = await File.downloadFileAsync(url, target, { idempotent: true, signal });
      return Object.defineProperty(file, 'type', { value: mimeType ?? mimeOf(null, key) });
    } catch (cause) {
      // Android는 끊긴 파일을 남긴다.
      if (target.exists) target.delete();
      throw cause;
    }
  },
  async discard(blob) {
    const { File, Paths } = await fileSystem();
    if (blob instanceof File && blob.uri.startsWith(Paths.cache.uri) && blob.exists) blob.delete();
  },
};
