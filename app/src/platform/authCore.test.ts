import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AUTH_KEY, createAuthPort, isAuthFailure, memoryStorage, storedUser } from './authCore';

const URL_BASE = 'https://auth.example.test';
const base64 = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
const now = () => Math.floor(Date.now() / 1000);
function session(rev: string, expiresIn = 3600, id = 'owner') {
  const expires_at = now() + expiresIn;
  return {
    access_token: [base64({ alg: 'ES256', typ: 'JWT' }), base64({ sub: id, exp: expires_at, rev }), 'c2ln'].join('.'),
    refresh_token: 'refresh-' + rev, token_type: 'bearer', expires_in: expiresIn, expires_at,
    user: { id, email: id + '@example.com', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' },
  };
}
const json = (body: unknown, status = 200) => Response.json(body, { status });
// 실제 서버처럼 이 헤더가 있어야 SDK가 code를 읽는다.
const errorOf = (code: string, status = 400) => Response.json({ code, message: 'server text with secret-token' },
  { status, headers: { 'X-Supabase-Api-Version': '2024-01-01' } });

function setup(respond: (url: URL, init: RequestInit) => Response | Promise<Response>, saved?: ReturnType<typeof session>,
  openLogin = vi.fn(async (): Promise<string | null> => null)) {
  const storage = memoryStorage(saved ? [[AUTH_KEY, JSON.stringify(saved)]] : []);
  const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => respond(new URL(String(input)), init ?? {}));
  const port = createAuthPort({
    url: URL_BASE, publishableKey: 'sb_publishable_test', redirectTo: 'https://desk.example.test/login', storage, openLogin,
    request: request as typeof fetch,
  });
  const bodyOf = (index = 0) => JSON.parse(String(request.mock.calls[index][1]?.body));
  return { port, storage, request, bodyOf, saved: () => storage.getItem(AUTH_KEY) as string | null };
}
const codeOf = (promise: Promise<unknown>) => promise.then(() => 'ok', (error) => error.code ?? error.name);

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe('AK-6b T13 갱신', () => {
  const failures: [string, () => Response][] = [
    ['연결 실패', () => { throw new TypeError('Failed to fetch'); }],
    ['429', () => errorOf('over_request_rate_limit', 429)],
    ['500', () => json({}, 500)],
    ['540', () => json({ message: 'paused' }, 540)],
    ['HTML 200', () => new Response('<html></html>', { status: 200, headers: { 'Content-Type': 'text/html' } })],
    ['HTML 400', () => new Response('<html></html>', { status: 400, headers: { 'Content-Type': 'text/html' } })],
    ['세션 없는 200', () => json({})],
    ['모르는 400', () => errorOf('something_new')],
  ];
  it.each(failures)('만료된 토큰의 갱신이 %s이면 세션을 지우지 않고 다음 시도는 바로 다시 요청한다', async (_, respond) => {
    const saved = session('old', -10);
    let down = true;
    const fx = setup(() => down ? respond() : json(session('new')), saved);
    expect(await codeOf(fx.port.current())).toBe('connection');
    expect(fx.request).toHaveBeenCalledOnce();
    expect(fx.saved()).toBe(JSON.stringify(saved));
    down = false;
    expect(await fx.port.current()).toMatchObject({ user: { id: 'owner' } });
    expect(JSON.parse(fx.saved()!).refresh_token).toBe('refresh-new');
  });

  it.each(['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired', 'user_not_found', 'user_banned'])(
    '%s 응답에서만 로그아웃한다', async (code) => {
      const fx = setup(() => errorOf(code), session('old', -10));
      expect(await fx.port.current()).toBeNull();
      expect(fx.saved()).toBeNull();
      const valid = setup(() => errorOf(code), session('old'));
      expect(await codeOf(valid.port.refresh())).toBe('signed_out');
      expect(valid.saved()).toBeNull();
    });

  it('기한이 넉넉하면 요청하지 않고, 90초 안이면 갱신하되 실패하면 남은 토큰을 쓴다', async () => {
    const fresh = setup(() => { throw new Error('unexpected'); }, session('old'));
    expect(await fresh.port.current()).toMatchObject({ user: { id: 'owner', email: 'owner@example.com' } });
    expect(fresh.request).not.toHaveBeenCalled();
    const saved = session('old', 60);
    const fx = setup(() => json({}, 503), saved);
    expect((await fx.port.current())?.accessToken).toBe(saved.access_token);
    expect(fx.saved()).toBe(JSON.stringify(saved));
  });

  it('깨진 저장값은 로그인하지 않은 것으로 본다', async () => {
    for (const raw of ['{', 'null', '{}', '[]', JSON.stringify({ access_token: 1 })]) expect(storedUser(raw)).toBeNull();
    const fx = setup(() => json({}));
    await fx.storage.setItem(AUTH_KEY, '{');
    expect(await fx.port.current()).toBeNull();
    expect(fx.request).not.toHaveBeenCalled();
  });
});

describe('AK-6b 로그인·가입·재설정', () => {
  it('로그인하면 공통 이름 하나로 저장하고 쿠키 없이 공개용 키만 보낸다', async () => {
    const fx = setup(() => json(session('one')));
    expect(await fx.port.signIn('owner@example.com', 'password')).toMatchObject({ user: { id: 'owner' } });
    expect(storedUser(fx.saved())).toEqual({ id: 'owner', email: 'owner@example.com' });
    const [input, init] = fx.request.mock.calls[0];
    expect(String(input)).toBe(URL_BASE + '/auth/v1/token?grant_type=password');
    expect(init).toMatchObject({ credentials: 'omit', redirect: 'error' });
    expect(new Headers(init?.headers).get('apikey')).toBe('sb_publishable_test');
  });

  it.each([
    ['invalid_credentials', 400, 'invalid_credentials'], ['email_not_confirmed', 400, 'email_not_confirmed'],
    ['over_request_rate_limit', 429, 'rate_limited'], ['email_address_not_authorized', 400, 'email_not_authorized'],
    ['new_code', 400, 'connection'], ['unexpected_failure', 500, 'connection'],
  ])('서버 오류 %s(%i)는 %s로만 알린다', async (code, status, expected) => {
    const fx = setup(() => errorOf(code, status));
    const error = await fx.port.signIn('owner@example.com', 'password').catch((cause) => cause);
    expect(isAuthFailure(error, expected as 'connection')).toBe(true);
    expect(String(error.stack)).not.toContain('secret-token');
    expect(fx.saved()).toBeNull();
  });

  it('가입은 메일 확인을 기다리고, 이미 있는 주소도 같은 답을 준다', async () => {
    const pending = setup(() => json({ id: 'new', email: 'new@example.com', identities: [] }));
    expect(await pending.port.signUp('new@example.com', 'password')).toBeNull();
    expect(new URL(String(pending.request.mock.calls[0][0])).searchParams.get('redirect_to')).toBe('https://desk.example.test/login');
    expect(pending.bodyOf()).toMatchObject({ code_challenge_method: 's256', code_challenge: expect.stringMatching(/^[\w-]{43}$/) });
    expect(await setup(() => errorOf('user_already_exists', 422)).port.signUp('new@example.com', 'password')).toBeNull();
  });

  it('메일 링크의 code는 한 번만 교환하고 재설정 여부를 알려 준다', async () => {
    const fx = setup((url) => url.pathname.endsWith('/recover') ? json({}) : json(session('link')));
    await fx.port.requestPasswordReset('owner@example.com');
    const link = 'https://desk.example.test/login?code=once';
    const [first, second] = await Promise.all([fx.port.complete(link), fx.port.complete(link)]);
    expect(first).toEqual(second);
    expect(first).toMatchObject({ user: { id: 'owner' }, recovery: true });
    expect(fx.request).toHaveBeenCalledTimes(2);
    expect(fx.bodyOf(1)).toMatchObject({ auth_code: 'once', code_verifier: expect.any(String) });
  });

  it('다른 브라우저, 만료, 오류 주소를 구별한다', async () => {
    const other = setup(() => json(session('x')));
    expect(await codeOf(other.port.complete('/login?code=once'))).toBe('other_device');
    expect(other.request).not.toHaveBeenCalled();
    expect(await codeOf(other.port.complete('/login?error=access_denied&error_code=otp_expired'))).toBe('link_expired');
    const expired = setup((url) => url.pathname.endsWith('/signup') ? json({ id: 'new' }) : errorOf('flow_state_expired'));
    await expired.port.signUp('new@example.com', 'password');
    expect(await codeOf(expired.port.complete('/login?code=late'))).toBe('link_expired');
  });

  it('취소하면 요청을 끊고, 늦게 온 응답을 저장하지 않는다', async () => {
    const late = Promise.withResolvers<Response>();
    const fx = setup(() => late.promise);
    const abort = new AbortController();
    const signing = codeOf(fx.port.signIn('owner@example.com', 'password', abort.signal));
    await vi.waitFor(() => expect(fx.request).toHaveBeenCalledOnce());
    abort.abort();
    expect(await signing).not.toBe('ok');
    expect((fx.request.mock.calls[0][1]?.signal as AbortSignal).aborted).toBe(true);
    late.resolve(json(session('late')));
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(fx.saved()).toBeNull();
  });

  it('로그아웃은 기기를 먼저 지우고 이 기기의 세션만 끊는다. 서버 실패는 알린다', async () => {
    const saved = session('one');
    const order: string[] = [];
    const fx = setup((url, init) => {
      order.push('request:' + (fx.saved() === null));
      expect(url.searchParams.get('scope')).toBe('local');
      expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + saved.access_token);
      return new Response(null, { status: 204 });
    }, saved);
    await fx.port.signOut(() => order.push('cleared'));
    expect(order).toEqual(['cleared', 'request:true']);
    const offline = setup(() => { throw new TypeError('Failed to fetch'); }, saved);
    expect(await codeOf(offline.port.signOut())).toBe('connection');
    expect(offline.saved()).toBeNull();
  });

  it('설정이 없는 빌드는 요청하지 않는다', async () => {
    const port = createAuthPort({ url: undefined, publishableKey: undefined, redirectTo: '', storage: memoryStorage(), openLogin: async () => null });
    expect(port.available).toBe(false);
    expect(await port.current()).toBeNull();
    expect(await codeOf(port.signIn('a@b', 'password'))).toBe('unavailable');
  });
});

describe('AK-6c Google 로그인', () => {
  const REDIRECT = 'https://desk.example.test/login';

  it('T18 로그인 주소에 S256 PKCE와 복귀 주소를 넣고, 받은 code를 한 번만 교환한다', async () => {
    const openLogin = vi.fn(async (_url: string, redirectTo: string): Promise<string | null> => redirectTo + '?code=google');
    const fx = setup(() => json({ ...session('google'), provider_token: 'secret-provider', provider_refresh_token: 'secret-provider-refresh' }),
      undefined, openLogin as never);
    const returned = await fx.port.signInWithGoogle();
    const [address, redirectTo] = openLogin.mock.calls[0];
    const url = new URL(address);
    expect(url.origin + url.pathname).toBe(URL_BASE + '/auth/v1/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      provider: 'google', redirect_to: REDIRECT, prompt: 'select_account',
      code_challenge_method: 's256', code_challenge: expect.stringMatching(/^[\w-]{43}$/),
    });
    expect(redirectTo).toBe(REDIRECT);
    expect(fx.request).not.toHaveBeenCalled();
    // Android는 인증 창과 딥링크로 같은 code가 두 번 온다.
    const [first, second] = await Promise.all([fx.port.complete(returned), fx.port.complete('/login?code=google')]);
    expect(first).toEqual(second);
    expect(first).toMatchObject({ user: { id: 'owner' }, recovery: false });
    expect(fx.request).toHaveBeenCalledOnce();
    // A10: Google의 토큰은 저장하지 않는다.
    expect(JSON.parse(fx.saved()!)).toMatchObject({ refresh_token: 'refresh-google', user: { id: 'owner' } });
    expect(fx.saved()).not.toContain('provider');
    expect(JSON.stringify(first)).not.toContain('secret-provider');
  });

  it('창을 닫으면 취소, 창을 열지 못하면 실패로 알린다', async () => {
    expect(await codeOf(setup(() => json({})).port.signInWithGoogle())).toBe('google_cancelled');
    const broken = setup(() => json({}), undefined, vi.fn(async () => { throw new Error('secret-token'); }));
    expect(await codeOf(broken.port.signInWithGoogle())).toBe('google_failed');
  });

  it('화면을 떠났으면 창을 열지 않는다', async () => {
    const openLogin = vi.fn(async () => null);
    const abort = new AbortController();
    const signing = codeOf(setup(() => json({}), undefined, openLogin).port.signInWithGoogle(abort.signal));
    abort.abort();
    expect(await signing).not.toBe('ok');
    expect(openLogin).not.toHaveBeenCalled();
  });

  it.each([
    ['?error=access_denied&error_description=denied', 'google_cancelled'],
    ['?error=access_denied&error_code=', 'google_cancelled'],
    ['?error=server_error&error_code=unexpected_failure', 'google_failed'],
    ['?error=access_denied&error_code=signup_disabled', 'google_failed'],
    ['?error=invalid_request&error_code=bad_oauth_state', 'google_failed'],
    ['?error=access_denied&error_code=otp_expired', 'link_expired'],
    ['', 'link_expired'],
  ])('복귀 주소 %s는 %s로 알린다', async (query, expected) => {
    const fx = setup(() => json({}));
    expect(await codeOf(fx.port.complete(REDIRECT + query))).toBe(expected);
    expect(fx.request).not.toHaveBeenCalled();
  });
});

afterEach(() => { expect(JSON.stringify(warn.mock.calls)).not.toMatch(/refresh-|secret/); });
