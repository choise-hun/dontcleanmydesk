// 가짜 Supabase Auth. 로그인 E2E가 실제 프로젝트와 메일을 쓰지 않게 한다. 저장은 메모리에만 한다.
// 실행: node test/e2e/support/fake-auth.js  (포트는 FAKE_AUTH_PORT, 기본 9998)
// 서버는 SUPABASE_URL, 웹 빌드는 EXPO_PUBLIC_SUPABASE_URL에 http://localhost:9998을 넣는다.
// 보낸 메일은 GET /__test/mail?email=… 으로 읽는다.
// Google 로그인(authorize)은 계정 선택 화면을 흉내 낸 페이지를 준다. 계정은 그 화면의 입력칸에서 바꾼다.
'use strict';

const { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } = require('node:crypto');
const http = require('node:http');

const PORT = Number(process.env.FAKE_AUTH_PORT || 9998);
const ISSUER = `http://localhost:${PORT}/auth/v1`;
const TTL = 3600;
const KID = randomUUID();
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwks = { keys: [{ ...publicKey.export({ format: 'jwk' }), alg: 'ES256', use: 'sig', kid: KID }] };

const users = new Map(); // 이메일 → 계정
const sessions = new Map(); // 세션 → 계정
const refreshTokens = new Map(); // 토큰 → { session, used }
const mails = new Map(); // 이메일 → 링크 목록
const links = new Map(); // 메일 토큰 → { user, challenge, redirect }
const codes = new Map(); // code → { user, challenge, google }
const flows = new Map(); // Google 로그인 상태 → { challenge, redirect }

const PROVIDER_TOKEN = 'fake-google-provider-token';
const escapeHtml = (value) => value.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const publicUser = (user) => ({
  id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email, app_metadata: { provider: 'email' }, user_metadata: {},
  identities: [{ id: user.id, provider: 'email' }], created_at: user.createdAt, updated_at: user.createdAt,
  email_confirmed_at: user.confirmed ? user.createdAt : undefined,
});

function fail(status, code) {
  throw Object.assign(new Error(code), { status, code });
}

function issue(user, session = randomUUID()) {
  const now = Math.floor(Date.now() / 1000);
  sessions.set(session, user);
  const body = [{ alg: 'ES256', typ: 'JWT', kid: KID }, {
    iss: ISSUER, aud: 'authenticated', role: 'authenticated', sub: user.id, email: user.email, session_id: session,
    is_anonymous: false, iat: now, exp: now + TTL, jti: randomUUID(),
  }].map(base64url).join('.');
  const signature = sign('sha256', Buffer.from(body), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  const refresh = randomBytes(9).toString('base64url');
  refreshTokens.set(refresh, { session, used: false });
  return {
    access_token: `${body}.${signature}`, token_type: 'bearer', expires_in: TTL, expires_at: now + TTL, refresh_token: refresh,
    user: publicUser(user),
  };
}

function mail(user, { code_challenge: challenge }, redirect) {
  if (!challenge) fail(400, 'validation_failed');
  const token = randomBytes(16).toString('hex');
  links.set(token, { user, challenge, redirect });
  const url = `${ISSUER}/verify?token=${token}&redirect_to=${encodeURIComponent(redirect)}`;
  mails.set(user.email, [...(mails.get(user.email) ?? []), url]);
}

function bearer(request) {
  const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
  const payload = token?.split('.')[1];
  const session = payload && JSON.parse(Buffer.from(payload, 'base64url')).session_id;
  const user = sessions.get(session);
  if (!user) fail(403, 'session_not_found');
  return { session, user };
}

const checkPassword = (password) => { if (typeof password !== 'string' || password.length < 8) fail(422, 'weak_password'); };

/** 실제 서버처럼 오류를 쿼리와 # 뒤에 함께 붙인다. */
function withError(redirect, error) {
  const target = new URL(redirect);
  for (const [name, value] of Object.entries(error)) target.searchParams.set(name, value);
  target.hash = new URLSearchParams(error).toString();
  return { redirect: target.href };
}

const routes = {
  'GET /auth/v1/.well-known/jwks.json': () => jwks,
  'GET /__test/mail': ({ url }) => mails.get(url.searchParams.get('email')) ?? [],
  'POST /auth/v1/signup'({ url, body }) {
    checkPassword(body.password);
    const existing = users.get(body.email);
    // 확인을 마친 주소면 메일을 보내지 않고 새 계정처럼 답한다.
    if (existing?.confirmed) return { ...publicUser(existing), id: randomUUID(), identities: [] };
    const user = existing ?? { id: randomUUID(), email: body.email, createdAt: new Date().toISOString(), confirmed: false };
    user.password = body.password;
    users.set(user.email, user);
    mail(user, body, url.searchParams.get('redirect_to'));
    return publicUser(user);
  },
  'POST /auth/v1/recover'({ url, body }) {
    const user = users.get(body.email);
    if (user) mail(user, body, url.searchParams.get('redirect_to'));
    return {};
  },
  'GET /auth/v1/verify'({ url }) {
    const token = url.searchParams.get('token');
    const link = links.get(token);
    const target = new URL(link?.redirect ?? url.searchParams.get('redirect_to'));
    links.delete(token);
    if (link) {
      link.user.confirmed = true;
      const code = randomUUID();
      codes.set(code, link);
      target.searchParams.set('code', code);
    } else {
      const error = { error: 'access_denied', error_code: 'otp_expired', error_description: 'Email link is invalid or has expired' };
      for (const [name, value] of Object.entries(error)) target.searchParams.set(name, value);
    }
    return { redirect: target.href };
  },
  'GET /auth/v1/authorize'({ url }) {
    const query = Object.fromEntries(url.searchParams);
    if (query.provider !== 'google' || query.code_challenge_method !== 's256' || !query.code_challenge) fail(400, 'validation_failed');
    const state = randomUUID();
    flows.set(state, { challenge: query.code_challenge, redirect: query.redirect_to });
    const field = (name, value) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
    return { html: `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>시험용 계정 선택</title><style>body{font:16px system-ui;padding:24px}form{display:grid;gap:12px}input,button{font:inherit;padding:12px}</style>
<h1>시험용 계정 선택</h1><p>실제 Google 화면이 아닙니다.</p>
<form action="/auth/v1/callback">${field('state', state)}<input id="account" name="email" value="google@example.test" aria-label="계정">
<button id="continue" name="result" value="ok">계속</button><button id="cancel" name="result" value="cancel">취소</button>
<button id="broken" name="result" value="broken">오류</button></form></html>` };
  },
  'GET /auth/v1/callback'({ url }) {
    const { state, result, email } = Object.fromEntries(url.searchParams);
    const flow = flows.get(state);
    if (!flow) fail(400, 'bad_oauth_state');
    flows.delete(state);
    if (result === 'cancel') return withError(flow.redirect, { error: 'access_denied', error_description: 'The user denied the request' });
    if (result !== 'ok') {
      return withError(flow.redirect, { error: 'server_error', error_code: 'unexpected_failure', error_description: 'Unable to exchange external code' });
    }
    // 같은 이메일이면 이메일 로그인과 한 계정이다.
    const user = users.get(email) ?? { id: randomUUID(), email, createdAt: new Date().toISOString() };
    user.confirmed = true;
    users.set(email, user);
    const code = randomUUID();
    codes.set(code, { user, challenge: flow.challenge, google: true });
    const target = new URL(flow.redirect);
    target.searchParams.set('code', code);
    return { redirect: target.href };
  },
  'POST /auth/v1/token'({ url, body }) {
    switch (url.searchParams.get('grant_type')) {
      case 'password': {
        const user = users.get(body.email);
        if (!user || user.password !== body.password) fail(400, 'invalid_credentials');
        if (!user.confirmed) fail(400, 'email_not_confirmed');
        return issue(user);
      }
      case 'pkce': {
        const code = codes.get(body.auth_code);
        if (!code) fail(404, 'flow_state_not_found');
        if (createHash('sha256').update(body.code_verifier ?? '').digest('base64url') !== code.challenge) fail(400, 'bad_code_verifier');
        codes.delete(body.auth_code);
        return { ...issue(code.user), ...(code.google && { provider_token: PROVIDER_TOKEN, provider_refresh_token: PROVIDER_TOKEN }) };
      }
      case 'refresh_token': {
        const token = refreshTokens.get(body.refresh_token);
        const user = token && sessions.get(token.session);
        if (!user) fail(400, 'refresh_token_not_found');
        if (token.used) fail(400, 'refresh_token_already_used');
        token.used = true;
        return issue(user, token.session);
      }
      default: return fail(400, 'validation_failed');
    }
  },
  'PUT /auth/v1/user'({ request, body }) {
    const { user } = bearer(request);
    checkPassword(body.password);
    if (user.password === body.password) fail(422, 'same_password');
    user.password = body.password;
    return publicUser(user);
  },
  'GET /auth/v1/user': ({ request }) => publicUser(bearer(request).user),
  'POST /auth/v1/logout'({ request, url }) {
    // 이 기기만 끊는지 확인한다. 다른 범위로 부르면 실패한다.
    if (url.searchParams.get('scope') !== 'local') fail(400, 'validation_failed');
    sessions.delete(bearer(request).session);
    return undefined;
  },
};

http.createServer(async (request, response) => {
  const url = new URL(request.url, ISSUER);
  response.setHeader('Access-Control-Allow-Origin', request.headers.origin ?? '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', request.headers['access-control-request-headers'] ?? '*');
  response.setHeader('Access-Control-Expose-Headers', 'X-Supabase-Api-Version');
  response.setHeader('X-Supabase-Api-Version', '2024-01-01');
  const send = (status, body) => {
    response.statusCode = status;
    if (body === undefined) return response.end();
    response.setHeader('Content-Type', 'application/json');
    return response.end(JSON.stringify(body));
  };
  if (request.method === 'OPTIONS') return send(204);
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const route = routes[`${request.method} ${url.pathname}`];
    if (!route) return send(404, { code: 'not_found' });
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};
    const result = route({ request, url, body });
    if (result?.html) {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      return response.end(result.html);
    }
    if (result?.redirect) {
      response.setHeader('Location', result.redirect);
      return send(303);
    }
    return send(result === undefined ? 204 : 200, result);
  } catch (error) {
    return send(error.status ?? 500, { code: error.code ?? 'unexpected_failure', message: error.message });
  }
}).listen(PORT, () => console.log(`fake auth: ${ISSUER}`));
