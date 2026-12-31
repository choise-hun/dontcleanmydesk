import { expect, test, vi } from 'vitest';

import { createV1Client, type NativeTransport } from './v1Client';

const BASE = 'https://api.example.com';
const KEY = 'users/owner/attachment/object.png';
const signal = new AbortController().signal;

function setup(respond: (path: string, init: RequestInit) => Response) {
  const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input));
    return respond(pathname, init ?? {});
  });
  const native = {
    upload: vi.fn<NativeTransport['upload']>(async () => new Response(null, { status: 204 })),
    download: vi.fn<NativeTransport['download']>(async () => new Blob(['x'])),
    discard: vi.fn(async () => undefined),
  };
  const init = (index = 0) => request.mock.calls[index][1] as RequestInit;
  return { client: createV1Client(BASE, request as typeof fetch, native), web: createV1Client(BASE, request as typeof fetch), native, request, init };
}

test('웹과 앱 모두 쿠키를 보내지 않고 접근 토큰만 쓴다', async () => {
  const fx = setup(() => Response.json({ nextCursor: 0, hasMore: false }));
  await fx.client.syncPull(0, 'a1', signal);
  await fx.web.syncPull(0, 'a1', signal);
  for (const index of [0, 1]) {
    expect(fx.init(index)).toMatchObject({ credentials: 'omit', redirect: 'error' });
    expect(new Headers(fx.init(index).headers).get('Authorization')).toBe('Bearer a1');
  }
});

test('앱 내려받기는 리다이렉트를 직접 확인하고 서명 주소만 넘긴다', async () => {
  let location = '/v1/files/direct/signed';
  const fx = setup(() => new Response(null, { status: 302, headers: { Location: location } }));
  await fx.client.downloadFile(KEY, 'a1', signal, 'image/png');
  expect(fx.init()).toMatchObject({ redirect: 'manual', credentials: 'omit' });
  expect(fx.native.download).toHaveBeenCalledWith(BASE + location, KEY, 'image/png', expect.any(AbortSignal));
  for (location of ['https://evil.example/v1/files/direct/x', '/v1/auth/refresh', 'http://api.example.com/v1/files/direct/x']) {
    await expect(fx.client.downloadFile(KEY, 'a1', signal)).rejects.toThrow('invalid_download_url');
  }
  expect(fx.native.download).toHaveBeenCalledOnce();
});

test.each([401, 403, 404])('앱 내려받기의 %s는 상태 코드를 유지한다', async (status) => {
  const fx = setup(() => Response.json({ error: { code: 'x', message: 'y' } }, { status }));
  await expect(fx.client.downloadFile(KEY, 'a1', signal)).rejects.toMatchObject({ status, code: 'x' });
});

test('앱 올리기는 파일 전송에 맡기고 서버 오류를 같은 형식으로 알린다', async () => {
  const fx = setup(() => new Response());
  const blob = new Blob(['x'], { type: 'image/png' });
  await fx.client.uploadBinary('/v1/uploads/direct/signed', blob, signal);
  expect(fx.native.upload).toHaveBeenCalledWith(BASE + '/v1/uploads/direct/signed', blob, expect.any(AbortSignal));
  fx.native.upload.mockResolvedValueOnce(Response.json({ error: { code: 'payload_too_large', message: '' } }, { status: 413 }));
  await expect(fx.client.uploadBinary('/v1/uploads/direct/signed', blob, signal)).rejects.toMatchObject({ code: 'payload_too_large' });
  await expect(fx.client.uploadBinary('https://evil.example/v1/uploads/direct/x', blob, signal)).rejects.toThrow('invalid_upload_url');
  expect(fx.request).not.toHaveBeenCalled();
});

test('V4 버전 2 단일 헤더·bookBases와 캐시 없는 확인, 로컬 필드 제외', async () => {
  const fx = setup(() => Response.json({}, { headers: { 'X-Sync-Write-Version': '2' } }));
  expect((await fx.web.syncPull(0, 'a1', signal)).writeSupported).toBe(true);
  expect(fx.init().cache).toBe('no-store');
  expect(new Headers(fx.init().headers).has('X-Sync-Write-Version')).toBe(false);
  const { book } = await import('./notes.testSupport');
  const bases = [{ id: 'b', baseUpdatedAt: null }];
  await fx.client.syncPush(
    { books: [book('b', { coverLocalUri: 'private' })], items: [], attachments: [], collageStates: [] },
    'a1',
    signal,
    bases,
  );
  expect(new Headers(fx.init(1).headers).get('X-Sync-Write-Version')).toBe('2');
  expect(JSON.parse(String(fx.init(1).body)).bookBases).toEqual(bases);
  expect(String(fx.init(1).body)).not.toContain('private');
});
