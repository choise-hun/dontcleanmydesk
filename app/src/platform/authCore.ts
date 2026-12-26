import type { AuthError, GoTrueClient, Session } from '@supabase/auth-js';

import type { V1User } from '@/data/v1Client';

export const AUTH_KEY = 'dcmd.auth';
/** 접근 토큰이 이만큼 남으면 미리 갱신한다. SDK의 기준과 같다. */
const MARGIN = 90_000;

export type AuthResult = { user: V1User; accessToken: string };
export interface AuthPort {
  /** 로그인 설정이 든 빌드인지 */
  available: boolean;
  signIn(email: string, password: string, signal?: AbortSignal): Promise<AuthResult>;
  /** 메일 확인이 필요하면 null. 이미 있는 주소도 구별하지 않는다. */
  signUp(email: string, password: string, signal?: AbortSignal): Promise<AuthResult | null>;
  /**
   * Google 로그인 화면을 열고 돌아온 주소를 준다. 주소는 complete로 처리한다. 닫으면 google_cancelled로 끝난다.
   * 웹은 페이지가 이동하므로, 뒤로가기로 이 화면이 되살아날 때만 끝난다.
   */
  signInWithGoogle(signal?: AbortSignal): Promise<string>;
  requestPasswordReset(email: string, signal?: AbortSignal): Promise<void>;
  updatePassword(password: string, signal?: AbortSignal): Promise<void>;
  /** 메일 링크와 Google의 복귀 주소를 처리한다. 같은 code는 한 번만 교환한다. */
  complete(url: string): Promise<AuthResult & { recovery: boolean }>;
  /** 저장된 세션. 없으면 null. 만료가 가까우면 갱신한다. */
  current(): Promise<AuthResult | null>;
  refresh(): Promise<AuthResult>;
  /** 이 기기만 로그아웃한다. 기기의 세션을 먼저 지우고 cleared를 부른 뒤 서버에 알린다. */
  signOut(cleared?: () => void): Promise<void>;
}

type FailureCode = 'connection' | 'signed_out' | 'unavailable' | 'invalid_credentials' | 'invalid_fields' | 'email_not_confirmed'
  | 'email_not_authorized' | 'weak_password' | 'same_password' | 'rate_limited' | 'link_expired' | 'other_device'
  | 'google_cancelled' | 'google_failed';
/** 토큰·주소·code가 섞일 수 있어 원래 오류 문구는 담지 않는다. */
export class AuthFailure extends Error {
  constructor(readonly code: FailureCode) {
    super('auth_' + code);
    this.name = 'AuthFailure';
  }
}
export const isAuthFailure = (error: unknown, code: FailureCode) => error instanceof AuthFailure && error.code === code;

export interface AuthStorage {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
  /** 세션과 메일 링크용 값을 모두 지운다. */
  clear(): void | Promise<void>;
}

// 세션이 끝났다는 분명한 답. 이 밖의 실패로는 로그아웃시키지 않는다.
const GONE = new Set(['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired',
  'user_not_found', 'user_banned']);
const FAILURES: Record<string, FailureCode> = {
  invalid_credentials: 'invalid_credentials',
  email_not_confirmed: 'email_not_confirmed',
  email_address_not_authorized: 'email_not_authorized',
  email_address_invalid: 'invalid_fields',
  validation_failed: 'invalid_fields',
  weak_password: 'weak_password',
  same_password: 'same_password',
  pkce_code_verifier_not_found: 'other_device',
  bad_code_verifier: 'link_expired',
  flow_state_not_found: 'link_expired',
  flow_state_expired: 'link_expired',
  otp_expired: 'link_expired',
};

const paramsOf = (address: string) => new URL(address, 'https://login.invalid').searchParams;
/** 복귀 주소의 일회용 code. 없으면 null */
export const linkCode = (address: string) => paramsOf(address).get('code');

/** code 없이 돌아온 이유. Google에서 취소하면 error_code 없이 access_denied만 온다. */
function linkFailure(address: string): AuthFailure {
  const params = paramsOf(address);
  const error = params.get('error');
  const code = params.get('error_code');
  if (!error) return new AuthFailure('link_expired');
  if (!code) return new AuthFailure(error === 'access_denied' ? 'google_cancelled' : 'google_failed');
  return new AuthFailure(FAILURES[code] ?? 'google_failed');
}

function failure({ name, status, code = '' }: AuthError) {
  if (status === 429) return new AuthFailure('rate_limited');
  if (GONE.has(code) || name === 'AuthSessionMissingError') return new AuthFailure('signed_out');
  return new AuthFailure(FAILURES[code] ?? 'connection');
}

function take<R extends { data: unknown; error: AuthError | null }>({ data, error }: R): R['data'] {
  if (error) throw failure(error);
  return data;
}

function parseSession(raw: string | null): Session | null {
  try {
    const session = JSON.parse(raw ?? 'null') as Session | null;
    return session && typeof session.access_token === 'string' && typeof session.refresh_token === 'string'
      && typeof session.expires_at === 'number' && typeof session.user?.id === 'string' ? session : null;
  } catch {
    return null;
  }
}

const userOf = ({ user }: Session): V1User => ({ id: user.id, email: user.email ?? '' });

/** 저장된 값에서 계정만 읽는다. SDK를 불러오지 않는다. */
export function storedUser(raw: string | null): V1User | null {
  const session = parseSession(raw);
  return session && userOf(session);
}

function resultOf(session: Session | null): AuthResult {
  if (!session) throw new AuthFailure('signed_out');
  return { user: userOf(session), accessToken: session.access_token };
}

export function memoryStorage(entries: [string, string][] = []): AuthStorage {
  const items = new Map(entries);
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem(key, value) { items.set(key, value); },
    removeItem(key) { items.delete(key); },
    clear() { items.clear(); },
  };
}

/** 갱신 응답은 새 세션이거나 세션이 끝났다는 답일 때만 SDK에 넘긴다. 나머지를 넘기면 SDK가 세션을 지운다. */
async function checkRefresh(response: Response): Promise<Response> {
  const text = await response.text();
  const body = JSON.parse(text);
  const code = typeof body?.code === 'string' ? body.code : body?.error_code;
  if (response.ok ? !body?.access_token : response.status === 429 || response.status >= 500 || !GONE.has(code)) {
    throw new Error('unexpected_refresh_response');
  }
  return new Response(text, { status: response.status, headers: response.headers });
}

/** SDK는 받은 세션을 통째로 저장한다. Google의 토큰은 쓰지 않으므로 저장하기 전에 뺀다. */
const withoutProviderTokens = (json: string) => JSON.stringify(JSON.parse(json), (key, value) =>
  key === 'provider_token' || key === 'provider_refresh_token' ? undefined : value);

let instances = 0;

export function createAuthPort({ url, publishableKey, redirectTo, storage, prepare, openLogin, request = (...args) => fetch(...args) }: {
  url: string | undefined;
  publishableKey: string | undefined;
  redirectTo: string;
  storage: AuthStorage;
  /** SDK를 읽기 전에 환경을 채운다. */
  prepare?: () => Promise<void>;
  /** 로그인 화면을 열고 redirectTo로 돌아온 주소를 준다. 사용자가 닫으면 null */
  openLogin: (url: string, redirectTo: string) => Promise<string | null>;
  request?: typeof fetch;
}): AuthPort {
  const available = Boolean(url && publishableKey);
  let completed: { code: string; result: Promise<AuthResult & { recovery: boolean }> } | undefined;

  /**
   * 작업마다 SDK를 새로 연다. 연결에 실패하면 SDK는 약 25초 재시도하고 60초 동안 그 실패를 되풀이해 주므로,
   * 첫 실패에서 끝내고 닫는다. 닫힌 SDK는 요청도 저장도 하지 못한다.
   */
  async function open<T>(work: (client: GoTrueClient) => Promise<T>, { signal, store = storage }: {
    signal?: AbortSignal; store?: AuthStorage;
  } = {}): Promise<T> {
    if (!url || !publishableKey) throw new AuthFailure('unavailable');
    signal?.throwIfAborted();
    await prepare?.();
    const sdk = await import('@supabase/auth-js').catch(() => { throw new AuthFailure('connection'); });
    signal?.throwIfAborted();
    const closed = new AbortController();
    let fail: (reason: unknown) => void = () => {};
    const failed = new Promise<never>((_, reject) => { fail = reject; });
    const onAbort = () => {
      fail(signal?.reason);
      closed.abort();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    // 이름이 겹치면 SDK가 경고하고 다른 탭으로 세션을 방송한다. 저장할 때만 공통 이름으로 바꾼다.
    const storageKey = `dcmd-auth-${++instances}`;
    const keyOf = (key: string) => key.replace(storageKey, AUTH_KEY);
    const client = new sdk.GoTrueClient({
      url: url.replace(/\/$/, '') + '/auth/v1',
      headers: { apikey: publishableKey },
      storageKey,
      flowType: 'pkce',
      detectSessionInUrl: false,
      autoRefreshToken: false,
      storage: {
        getItem: (key) => store.getItem(keyOf(key)),
        async setItem(key, value) { if (!closed.signal.aborted) await store.setItem(keyOf(key), withoutProviderTokens(value)); },
        async removeItem(key) { if (!closed.signal.aborted) await store.removeItem(keyOf(key)); },
      },
      async fetch(input, init) {
        try {
          const response = await request(input, {
            ...init, credentials: 'omit', redirect: 'error', signal: AbortSignal.any([closed.signal, AbortSignal.timeout(30_000)]),
          });
          return String(input).includes('grant_type=refresh_token') ? await checkRefresh(response) : response;
        } catch (cause) {
          fail(new AuthFailure('connection'));
          throw cause;
        }
      },
    });
    try {
      return await Promise.race([work(client), failed]);
    } finally {
      signal?.removeEventListener('abort', onAbort);
      closed.abort();
      void client.dispose();
    }
  }

  const stored = async () => parseSession(await storage.getItem(AUTH_KEY));

  return {
    available,
    signIn: (email, password, signal) =>
      open(async (client) => resultOf(take(await client.signInWithPassword({ email, password })).session), { signal }),
    signUp: (email, password, signal) => open(async (client) => {
      const { data, error } = await client.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
      // 메일 확인을 끈 프로젝트만 이렇게 답한다. 이미 가입한 주소인지 알려 주지 않는다.
      if (error?.code === 'user_already_exists' || error?.code === 'email_exists') return null;
      if (error) throw failure(error);
      return data.session && resultOf(data.session);
    }, { signal }),
    async signInWithGoogle(signal) {
      // 계정을 고르게 한다. 그러지 않으면 다른 계정으로 바꾸려 해도 Google이 앞서 쓴 계정으로 바로 돌려보낸다.
      const { url: address } = await open(async (client) => take(await client.signInWithOAuth({
        provider: 'google', options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
      })), { signal });
      signal?.throwIfAborted();
      const returned = address && await openLogin(address, redirectTo).catch(() => { throw new AuthFailure('google_failed'); });
      if (!returned) throw new AuthFailure('google_cancelled');
      return returned;
    },
    requestPasswordReset: (email, signal) =>
      open(async (client) => { take(await client.resetPasswordForEmail(email, { redirectTo })); }, { signal }),
    updatePassword: (password, signal) =>
      open(async (client) => { take(await client.updateUser({ password })); }, { signal }),
    async complete(address) {
      const code = linkCode(address);
      if (!code) throw linkFailure(address);
      if (completed?.code !== code) {
        completed = { code, result: open(async (client) => {
          const data = take(await client.exchangeCodeForSession(code)) as { session: Session | null; redirectType?: string | null };
          return { ...resultOf(data.session), recovery: data.redirectType === 'recovery' };
        }) };
      }
      return completed.result;
    },
    async current() {
      const session = await stored();
      if (!session) return null;
      const left = (session.expires_at ?? 0) * 1000 - Date.now();
      if (left >= MARGIN) return resultOf(session);
      try {
        return await open(async (client) => resultOf(take(await client.getSession()).session));
      } catch (error) {
        if (isAuthFailure(error, 'signed_out')) return null;
        if (left > 0 && isAuthFailure(error, 'connection')) return resultOf(session);
        throw error;
      }
    },
    async refresh() {
      try {
        return await open(async (client) => resultOf(take(await client.refreshSession()).session));
      } catch (error) {
        // 접근 토큰의 기한이 남아 있으면 SDK는 끝난 세션을 지우지 않는다.
        if (isAuthFailure(error, 'signed_out')) await storage.clear();
        throw error;
      }
    },
    async signOut(cleared) {
      const session = await stored().catch(() => null);
      await storage.clear();
      cleared?.();
      if (!session) return;
      await open(async (client) => {
        const { error } = await client.signOut({ scope: 'local' });
        if (error && failure(error).code !== 'signed_out') throw failure(error);
      }, { store: memoryStorage([[AUTH_KEY, JSON.stringify(session)]]) });
    },
  };
}
