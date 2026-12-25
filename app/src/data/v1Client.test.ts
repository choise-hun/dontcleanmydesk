import { expect, test, vi } from 'vitest';

import { createV1Client, type NativeTransport } from './v1Client';

const BASE = 'https://api.example.com';
const KEY = 'users/owner/attachment/object.png';
const signal = new AbortController().signal;
const user = { id: 'owner', email: 'owner@example.com' };

function setup(respond: (path: string, init: RequestInit) => Response, refreshToken: string | null = 'r1') {
  let token = refreshToken;
  const log: string[] = [];
  const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input));
    log.push(pathname);
    return respond(pathname, init ?? {});
  });
  const native = {
    readRefreshToken: () => token,
    saveRefreshToken: vi.fn(async (next: string | null) => {
      await Promise.resolve();
      token = next;
      log.push('saved');
    }),
    upload: vi.fn<NativeTransport['upload']>(async () => new Response(null, { status: 204 })),
    download: vi.fn<NativeTransport['download']>(async () => new Blob(['x'])),
    discard: vi.fn(async () => undefined),
  };
  const init = (index = 0) => request.mock.calls[index][1] as RequestInit;
  return { client: createV1Client(BASE, request as typeof fetch, native), web: createV1Client(BASE, request as typeof fetch), native, request, log, init, token: () => token };
}

test('앱은 refresh 토큰을 본문으로만 보내고, 새 토큰을 저장한 뒤에 결과를 준다', async () => {
  const fx = setup(() => Response.json({ accessToken: 'a2', refreshToken: 'r2' }));
  await fx.client.refresh(signal).then(() => fx.log.push('returned'));
  expect(fx.log).toEqual(['/v1/auth/refresh', 'saved', 'returned']);
  expect(fx.init()).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error', body: JSON.stringify({ refreshToken: 'r1' }) });
  expect(fx.token()).toBe('r2');
});

test('앱 로그인은 받은 토큰을 저장한다', async () => {
  const fx = setup(() => Response.json({ user, accessToken: 'a1', refreshToken: 'login' }), null);
  await fx.client.login(user.email, 'password', signal);
  expect(fx.token()).toBe('login');
  expect(fx.init().credentials).toBe('omit');
});

test('토큰이 없으면 갱신은 401, 로그아웃은 요청 없이 끝난다(본문 없는 로그아웃은 모든 기기를 끊는다)', async () => {
  const fx = setup(() => new Response(null, { status: 204 }), null);
  await expect(fx.client.refresh(signal)).rejects.toMatchObject({ status: 401 });
  await fx.client.logout('a1', signal);
  expect(fx.request).not.toHaveBeenCalled();
});

test('앱 로그아웃은 자기 토큰만 폐기하고, 실패하면 다시 시도할 수 있게 토큰을 남긴다', async () => {
  let status = 401;
  const fx = setup(() => status === 204 ? new Response(null, { status }) : Response.json({}, { status }));
  await expect(fx.client.logout('a1', signal)).rejects.toMatchObject({ status: 401 });
  expect(fx.token()).toBe('r1');
  status = 204;
  await fx.client.logout('a2', signal);
  expect(fx.init(1).body).toBe(JSON.stringify({ refreshToken: 'r1' }));
  expect(fx.token()).toBeNull();
});

test('웹 인증 요청은 그대로 쿠키만 쓴다', async () => {
  const fx = setup((path) => path.endsWith('refresh') ? Response.json({ accessToken: 'a2', refreshToken: 'r2' }) : new Response(null, { status: 204 }));
  await fx.web.refresh(signal);
  await fx.web.logout('a1', signal);
  expect(fx.init(0)).toMatchObject({ credentials: 'include', body: undefined });
  expect(fx.init(1)).toMatchObject({ credentials: 'include', body: undefined });
  expect(fx.native.saveRefreshToken).not.toHaveBeenCalled();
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
