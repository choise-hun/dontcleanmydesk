'use strict';

const { randomUUID } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const { gzipSync } = require('node:zlib');
const { test, expect } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
// 가짜 인증 서버(test/e2e/support/fake-auth.js). 웹 빌드와 desk 서버도 이 주소로 띄운다.
const AUTH = process.env.FAKE_AUTH_URL || 'http://localhost:9998';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PASSWORD = 'local-sync-settings-password';
const rows = (page) => page.locator('#memoList > li');

async function openHome(page) {
  await page.goto(HOME);
  await expect(page.locator('#memoEmpty').or(page.locator('#memoList'))).toBeVisible();
}

async function openSettings(page) {
  await page.locator('#homeMoreBtn').click();
  await page.locator('#homeMenuSettings').click();
  await expect(page.locator('#settings')).toBeVisible();
}

async function saveMemo(page, content) {
  const field = page.locator('#typingInput');
  await field.fill(content);
  await page.locator('#typingSaveBtn').click();
  await expect(field).toHaveValue('');
}

async function thumbnailSource(page, sourceUrl) {
  return page.evaluate((url) => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = open.result.transaction('items').objectStore('items').getAll();
      request.onsuccess = () => { open.result.close(); resolve(request.result.find((item) => item.sourceUrl === url)?.thumbnailSource); };
      request.onerror = () => { open.result.close(); reject(request.error); };
    };
  }), sourceUrl);
}

async function loginForm(page, email, password = PASSWORD) {
  await page.locator('#loginEmail').fill(email);
  await page.locator('#loginPassword').fill(password);
  await page.locator('#loginSubmit').click();
}

/** 가장 최근 메일의 링크 */
async function mailLink(page, email) {
  let link;
  await expect.poll(async () => {
    link = (await (await page.request.get(`${AUTH}/__test/mail?email=${encodeURIComponent(email)}`)).json()).at(-1);
    return link;
  }).toBeTruthy();
  return link;
}

/** 로그인 화면에서 가입하고 메일의 링크로 돌아온다. */
async function signUp(page, email) {
  await page.locator('#loginRegister').click();
  await loginForm(page, email);
  await expect(page.locator('#loginSent')).toContainText(`${email}으로 보낸 링크를 이 브라우저에서 열어 주세요.`);
  await page.goto(await mailLink(page, email));
  await expect(page.locator('#settings')).toContainText(email);
}

const savedAuth = (page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('dcmd.auth')));

/** 저장된 접근 토큰을 만료된 것으로 바꾼다. */
const expireToken = (page) => page.evaluate(() => {
  const session = JSON.parse(localStorage.getItem('dcmd.auth'));
  localStorage.setItem('dcmd.auth', JSON.stringify({ ...session, expires_at: 1 }));
});

async function syncNow(page) {
  const button = page.locator('#settingsSyncNow');
  const pull = page.waitForResponse((response) => new URL(response.url()).pathname === '/v1/sync/pull' && response.ok());
  await button.click();
  await pull;
  await expect(button).toBeEnabled();
  await expect(page.locator('#settingsSyncError')).toBeHidden();
}

test('E-54 가입·로그인·새로고침과 두 기기 양방향 동기화, 로그아웃 후 계정 격리', async ({ page: a, browser }) => {
  test.setTimeout(60_000);
  const email = `wp34-${randomUUID()}@example.test`;
  const otherEmail = `wp34-${randomUUID()}@example.test`;
  const bContext = await browser.newContext();
  const cContext = await browser.newContext();
  try {
    await openHome(a);
    await openSettings(a);
    await a.locator('#settingsLogin').click();
    await loginForm(a, email, 'wrong-password');
    await expect(a.locator('#loginError')).toHaveText('이메일 또는 비밀번호가 맞지 않아요.');
    await signUp(a, email);
    await expect(a.locator('#settingsSyncNow')).toBeEnabled();

    await a.locator('#settingsBack').click();
    await a.locator('#homeAddNbBtn').click();
    await a.locator('#bookName').fill('양방향 노트');
    await a.locator('#bookSave').click();
    await expect(a.locator('#bookName')).toBeHidden();
    await saveMemo(a, 'A에서 처음 작성');
    await openSettings(a);
    await syncNow(a);
    await expect(a.locator('#settings time')).toBeVisible();
    await a.reload();
    await expect(a.locator('#settings')).toContainText(email);
    const viewport = a.viewportSize();
    await a.setViewportSize({ width: 390, height: 700 });
    await a.locator('#settingsBookmarklet').scrollIntoViewIfNeeded();
    await expect(a.locator('#settingsBookmarklet')).toBeInViewport();
    const layout = await checkLayout(a, { width: 390 });
    expect([...layout.fails, ...layout.warns]).toEqual([]);
    await a.setViewportSize(viewport);

    const b = await bContext.newPage();
    await openHome(b);
    await openSettings(b);
    await b.locator('#settingsLogin').click();
    await loginForm(b, email);
    await expect(b.locator('#settings')).toContainText(email);
    await b.locator('#settingsBack').click();
    await expect(b.locator('#notesStrip')).toContainText('양방향 노트');
    await b.getByRole('button', { name: 'A에서 처음 작성 열기' }).click();
    await b.locator('#editorTitle').fill('B에서 수정한 제목');
    await b.locator('#editorSave').click();
    await expect(rows(b)).toContainText('B에서 수정한 제목');
    await openSettings(b);
    await syncNow(b);
    await syncNow(a);
    await a.locator('#settingsBack').click();
    await expect(rows(a)).toContainText('B에서 수정한 제목');

    const c = await cContext.newPage();
    await c.goto(`${HOME}/login`);
    await signUp(c, otherEmail);
    await c.locator('#settingsBack').click();
    await expect(c.locator('#memoEmpty')).toBeVisible();

    await b.locator('#settingsLogout').click();
    await expect(b.locator('#settingsLogin')).toBeVisible();
    expect(await savedAuth(b)).toEqual([]);
    await b.locator('#settingsLogin').click();
    await loginForm(b, otherEmail);
    // 다른 계정이면 먼저 묻는다. 취소하면 노트가 그대로다.
    await expect(b.getByRole('heading', { name: '다른 계정으로 바꿀까요?' })).toBeFocused();
    await expect(b.locator('#loginSwitchUnsynced')).toBeHidden();
    await b.locator('#loginSwitchCancel').click();
    await expect(b.locator('#loginEmail')).toHaveValue(otherEmail);
    await expect.poll(() => savedAuth(b)).toEqual([]);
    await b.locator('#loginBack').click();
    await b.locator('#settingsBack').click();
    await expect(rows(b)).toContainText('B에서 수정한 제목');
    await expect(rows(b)).toHaveCount(1);

    // B의 로그아웃은 A를 끊지 않는다. A는 토큰을 갱신해 이어 쓴다.
    await expireToken(a);
    await a.reload();
    await openSettings(a);
    await syncNow(a);
  } finally {
    await Promise.all([bContext.close(), cContext.close()]);
  }
});

test('E-55 링크 미리보기 제목·이미지를 표시하고 차단 응답에서는 절차 썸네일을 유지한다', async ({ page }) => {
  const source = 'https://example.test/article';
  const imageUrl = 'https://example.test/cover.png';
  const failedSource = 'http://localhost/private-preview';
  await page.route((url) => url.pathname === '/v1/link-preview' && url.searchParams.get('url') === source, (route) =>
    route.fulfill({ json: { url: source, title: '미리보기 제목', description: '링크 설명', siteName: '출처', imageUrl } }));
  await page.route((url) => url.pathname === '/api/image' && url.searchParams.get('url') === imageUrl, (route) =>
    route.fulfill({ contentType: 'image/png', body: PNG }));
  await openHome(page);
  await openSettings(page);
  await page.locator('#settingsLogin').click();
  await signUp(page, `wp34-preview-${randomUUID()}@example.test`);
  await expect(page.locator('#settingsSyncNow')).toBeEnabled();
  await page.locator('#settingsBack').click();
  await saveMemo(page, source);
  const row = rows(page).filter({ hasText: '미리보기 제목' });
  await expect(row).toBeVisible();
  // 홈 행은 배지만 보인다. 서버가 수집한 이미지는 저장소의 썸네일로 확인한다.
  await expect.poll(() => thumbnailSource(page, source)).toBe('og');

  const failed = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/v1/link-preview' && url.searchParams.get('url') === failedSource;
  });
  await saveMemo(page, failedSource);
  expect((await failed).status()).toBe(400);
  const fallback = rows(page).filter({ hasText: failedSource });
  await expect(fallback).toBeVisible();
  expect(await thumbnailSource(page, failedSource)).toBe('procedural');
  await openSettings(page);
  await expect(page.locator('#settingsSyncError')).toBeHidden();
});

test('E-54 응답 대기 중 설정으로 돌아가면 로그인 요청을 취소한다', async ({ page }) => {
  const pattern = '**/auth/v1/token?grant_type=password';
  let intercepted;
  const started = new Promise((resolve) => { intercepted = resolve; });
  let release;
  const finish = new Promise((resolve) => { release = resolve; });
  await page.route(pattern, async (route) => {
    intercepted();
    await finish;
    await route.fulfill({ status: 400, json: { code: 'invalid_credentials' } });
  });
  try {
    await page.goto(`${HOME}/login`);
    await loginForm(page, 'aborted@example.test');
    await started;
    const aborted = page.waitForEvent('requestfailed', (request) => request.url().endsWith('/auth/v1/token?grant_type=password'));
    await expect(page.locator('#loginSubmit')).toHaveAttribute('aria-busy', 'true');
    await page.locator('#loginBack').click();
    expect((await aborted).failure().errorText).toBe('net::ERR_ABORTED');
    await expect(page.locator('#settingsLogin')).toBeVisible();
  } finally {
    release();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

test('E-64 같은 프로필의 두 탭이 동시에 세션을 복원하고 함께 로그아웃한다', async ({ page: first, context }) => {
  const email = `wp3-tabs-${randomUUID()}@example.test`;
  await first.goto(`${HOME}/login`);
  await signUp(first, email);
  await expect(first.locator('#settingsSyncNow')).toBeEnabled();
  const second = await context.newPage();

  const refreshPath = '**/auth/v1/token?grant_type=refresh_token';
  const matchingRefresh = (response) => response.request().method() === 'POST' &&
    response.url().endsWith('/auth/v1/token?grant_type=refresh_token');
  let requests = 0;
  let refreshGate = Promise.withResolvers();
  await context.route(refreshPath, async (route) => {
    requests++;
    await refreshGate.promise;
    await route.continue();
  });
  try {
    await expireToken(first);
    const refreshed = first.waitForResponse(matchingRefresh);
    await first.reload();
    await expect.poll(() => requests).toBe(1);
    await second.goto(`${HOME}/settings`);
    await expect.poll(() => second.evaluate(async () => (await navigator.locks.query()).pending.length)).toBe(1);
    refreshGate.resolve();
    expect((await refreshed).status()).toBe(200);
    for (const tab of [first, second]) {
      await expect(tab.locator('#settings')).toContainText(email);
      await expect(tab.locator('#settingsSyncNow')).toBeEnabled();
    }
    // 둘째 탭은 첫 탭이 갱신해 둔 토큰을 쓴다.
    expect(requests).toBe(1);

    refreshGate = Promise.withResolvers();
    await expireToken(second);
    const rotating = second.waitForResponse(matchingRefresh);
    await second.reload();
    await expect.poll(() => requests).toBe(2);
    const logout = first.waitForResponse((response) => response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/auth/v1/logout');
    await first.locator('#settingsLogout').click();
    await expect(first.getByRole('status')).toHaveText('로그아웃하는 중…');
    await expect.poll(() => first.evaluate(async () => (await navigator.locks.query()).pending.length)).toBe(1);
    refreshGate.resolve();
    expect((await rotating).status()).toBe(200);
    expect((await logout).status()).toBe(204);
    await expect(first.locator('#settingsLogin')).toBeVisible();
    await expect(second.locator('#settingsLogin')).toBeVisible();
    await second.reload();
    await expect(second.locator('#settingsLogin')).toBeVisible();
    expect(await savedAuth(second)).toEqual([]);
  } finally {
    refreshGate.resolve();
    await context.unrouteAll({ behavior: 'wait' });
  }
});

test('E-65 가입 링크: 주소창에 code를 남기지 않고, 다른 브라우저와 다시 연 링크를 안내한다', async ({ page, browser }) => {
  const email = `ak6b-link-${randomUUID()}@example.test`;
  const otherContext = await browser.newContext();
  try {
    const addresses = [];
    page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) addresses.push(frame.url()); });
    await page.goto(`${HOME}/login`);
    await page.locator('#loginRegister').click();
    await loginForm(page, email);
    await expect(page.locator('#loginSent')).toContainText('메일이 오지 않으면 이미 가입한 주소일 수 있어요.');
    const link = await mailLink(page, email);

    // 확인 전에는 로그인할 수 없다.
    await page.locator('#loginReturn').click();
    await expect(page.locator('#loginEmail')).toHaveValue(email);
    await loginForm(page, email);
    await expect(page.locator('#loginError')).toHaveText('메일로 보낸 확인 링크를 먼저 열어 주세요.');

    const other = await otherContext.newPage();
    await other.goto(link);
    await expect(other.locator('#loginError')).toHaveText('링크는 요청한 브라우저에서 열어야 해요. 가입 확인은 끝났으니 바로 로그인할 수 있어요.');
    await expect(other).toHaveURL(`${HOME}/login`);
    await loginForm(other, email);
    await expect(other.locator('#settings')).toContainText(email);

    await page.goto(link);
    await expect(page.locator('#loginError')).toHaveText('링크가 만료됐거나 이미 사용됐어요. 다시 요청해 주세요.');
    await expect(page).toHaveURL(`${HOME}/login`);

    // 같은 주소로 다시 가입해도 이미 있는 주소인지 알려 주지 않는다.
    await page.locator('#loginRegister').click();
    await loginForm(page, email);
    await expect(page.locator('#loginSent')).toContainText('메일을 보냈어요');

    const fresh = `ak6b-fresh-${randomUUID()}@example.test`;
    await page.locator('#loginReturn').click();
    await signUp(page, fresh);
    await expect(page).toHaveURL(`${HOME}/settings`);
    await page.goBack();
    expect(page.url()).not.toContain('code=');
    expect(addresses.at(-1)).not.toContain('code=');
  } finally {
    await otherContext.close();
  }
});

test('E-66 비밀번호 재설정 링크로 돌아와 새 비밀번호를 정하고 그 비밀번호로 로그인한다', async ({ page }) => {
  const email = `ak6b-reset-${randomUUID()}@example.test`;
  const next = 'local-new-password';
  await page.goto(`${HOME}/login`);
  await signUp(page, email);
  await page.locator('#settingsLogout').click();
  await page.locator('#settingsLogin').click();
  await page.locator('#loginEmail').fill(email);
  await page.locator('#loginForgot').click();
  await expect(page.locator('#loginEmail')).toHaveValue(email);
  await expect(page.locator('#loginPassword')).toBeHidden();
  await page.locator('#loginSubmit').click();
  await expect(page.locator('#loginSent')).toContainText('메일이 오지 않으면 가입하지 않은 주소일 수 있어요.');
  await page.goto(await mailLink(page, email));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('새 비밀번호');
  await expect(page.locator('#loginAccount')).toHaveText(email);
  await expect(page).toHaveURL(`${HOME}/login`);
  await page.locator('#loginPassword').fill(PASSWORD);
  await page.locator('#loginSubmit').click();
  await expect(page.locator('#loginError')).toHaveText('지금 쓰는 비밀번호와 다르게 정해 주세요.');
  await page.locator('#loginPassword').fill(next);
  await page.locator('#loginSubmit').click();
  await expect(page.locator('#settings')).toContainText(email);

  await page.locator('#settingsLogout').click();
  await page.locator('#settingsLogin').click();
  await loginForm(page, email);
  await expect(page.locator('#loginError')).toHaveText('이메일 또는 비밀번호가 맞지 않아요.');
  await loginForm(page, email, next);
  await expect(page.locator('#settings')).toContainText(email);
});

test('E-68 Google 로그인: 이동과 복귀, 로그인 전 노트 유지, Google 토큰 미저장', async ({ page }) => {
  const email = `ak6c-${randomUUID()}@example.test`;
  const addresses = [];
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) addresses.push(frame.url()); });
  await openHome(page);
  await saveMemo(page, '로그인 전에 쓴 메모');
  await openSettings(page);
  await page.locator('#settingsLogin').click();
  await page.locator('#loginGoogle').click();
  await expect(page).toHaveURL((url) => url.pathname === '/auth/v1/authorize' && url.searchParams.get('code_challenge_method') === 's256');
  await page.locator('#account').fill(email);
  await page.locator('#continue').click();
  await expect(page.locator('#settings')).toContainText(email);
  await expect(page).toHaveURL(`${HOME}/settings`);
  await syncNow(page);
  const saved = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(saved).toContain('refresh_token');
  expect(saved).not.toContain('provider_token');
  expect(saved).not.toContain('fake-google-provider-token');
  await page.locator('#settingsBack').click();
  await expect(rows(page)).toContainText('로그인 전에 쓴 메모');
  await page.reload();
  await openSettings(page);
  await expect(page.locator('#settings')).toContainText(email);
  await page.goBack();
  expect(page.url()).not.toContain('code=');
  expect(addresses.at(-1)).not.toContain('code=');
});

test('E-68 Google 로그인 취소, 오류, 뒤로가기를 안내하고 노트와 이메일 로그인을 유지한다', async ({ page }) => {
  await openHome(page);
  await saveMemo(page, '취소해도 남는 메모');
  await page.goto(`${HOME}/login`);
  const notice = page.locator('#loginGoogleNotice');
  const returnWith = async (button) => {
    await page.locator('#loginGoogle').click();
    await page.locator(button).click();
  };
  await returnWith('#cancel');
  await expect(notice).toHaveText('Google 로그인을 취소했어요.');
  await expect(notice).toHaveRole('status');
  await expect(page).toHaveURL(`${HOME}/login`);
  await returnWith('#broken');
  await expect(notice).toHaveText('Google 로그인을 마치지 못했어요. 잠시 후 다시 시도해 주세요.');
  await expect(notice).toHaveRole('alert');
  await expect(page).toHaveURL(`${HOME}/login`);
  await expect(page.locator('#loginError')).toBeHidden();

  await page.locator('#loginGoogle').click();
  await expect(page.locator('#cancel')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#loginGoogle')).toBeEnabled();
  await loginForm(page, 'nobody@example.test');
  await expect(page.locator('#loginError')).toHaveText('이메일 또는 비밀번호가 맞지 않아요.');
  await expect(notice).toBeHidden();
  await page.locator('#loginRegister').click();
  await expect(page.locator('#loginGoogle')).toBeHidden();
  expect(await savedAuth(page)).not.toContain('dcmd.auth');
  await openHome(page);
  await expect(rows(page)).toContainText('취소해도 남는 메모');
});

test('E-68 같은 이메일이면 Google과 이메일 로그인이 한 계정이다', async ({ page }) => {
  const email = `ak6c-same-${randomUUID()}@example.test`;
  await page.goto(`${HOME}/login`);
  await signUp(page, email);
  await expect(page.locator('#settingsSyncNow')).toBeEnabled();
  await page.locator('#settingsLogout').click();
  await page.locator('#settingsLogin').click();
  await page.locator('#loginGoogle').click();
  await page.locator('#account').fill(email);
  await page.locator('#continue').click();
  await expect(page.locator('#settings')).toContainText(email);
  await syncNow(page);

  // 다른 계정이면 묻는다. 답하지 않고 새로고침하면 새 로그인만 끝난다.
  await page.locator('#settingsLogout').click();
  await page.locator('#settingsLogin').click();
  await page.locator('#loginGoogle').click();
  await page.locator('#account').fill(`other-${email}`);
  await page.locator('#continue').click();
  await expect(page.locator('#loginSwitch')).toBeVisible();
  await page.reload();
  await expect(page.locator('#loginForm')).toBeVisible();
  await expect.poll(() => savedAuth(page)).toEqual([]);
});

test('E-69 다른 계정으로 바꾸면 노트가 섞이지 않고, 돌아오면 앞 계정의 노트를 다시 받는다', async ({ page }) => {
  test.setTimeout(60_000);
  const first = `ak6e-first-${randomUUID()}@example.test`;
  const second = `ak6e-second-${randomUUID()}@example.test`;
  await openHome(page);
  await saveMemo(page, '첫 계정의 메모');
  await page.goto(`${HOME}/login`);
  await signUp(page, first);
  await syncNow(page);
  await page.locator('#settingsLogout').click();
  await page.locator('#settingsBack').click();
  await saveMemo(page, '올리지 못한 메모');

  await page.goto(`${HOME}/login`);
  await page.locator('#loginGoogle').click();
  await page.locator('#account').fill(second);
  await page.locator('#continue').click();
  await expect(page.locator('#loginSwitchUnsynced')).toContainText(/아직 저장되지 않은 변경 [1-9]\d*개는 사라져요\./);
  const download = page.waitForEvent('download');
  await page.locator('#loginSwitchExport').click();
  expect((await download).suggestedFilename()).toMatch(/^dontcleanmydesk-backup-\d{8}\.zip$/);
  await page.locator('#loginSwitchConfirm').click();
  await expect(page.locator('#settings')).toContainText(second);
  await syncNow(page);
  await page.locator('#settingsBack').click();
  await expect(page.locator('#memoEmpty')).toBeVisible();
  await saveMemo(page, '둘째 계정의 메모');
  await openSettings(page);
  await syncNow(page);
  await page.locator('#settingsLogout').click();

  await page.locator('#settingsLogin').click();
  await loginForm(page, first);
  await expect(page.locator('#loginSwitch')).toBeVisible();
  await expect(page.locator('#loginSwitchUnsynced')).toBeHidden();
  await page.locator('#loginSwitchConfirm').click();
  await expect(page.locator('#settings')).toContainText(first);
  await syncNow(page);
  await page.locator('#settingsBack').click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('첫 계정의 메모');
  // 바꿀 때마다 빈 노트가 늘지 않는다.
  await expect(page.locator('#notesStrip')).not.toContainText('첫 노트');
});

test('E-67 갱신 서버가 멈춰도 로그인과 노트를 유지하고, 풀리면 이어서 동기화한다', async ({ page }) => {
  const email = `ak6b-down-${randomUUID()}@example.test`;
  const refreshPath = '**/auth/v1/token?grant_type=refresh_token';
  await page.goto(`${HOME}/login`);
  await signUp(page, email);
  await expect(page.locator('#settingsSyncNow')).toBeEnabled();
  await expireToken(page);
  let hits = 0;
  await page.route(refreshPath, (route) => {
    hits++;
    return route.fulfill({ status: 540, contentType: 'text/html', body: '<html>paused</html>' });
  });
  await page.reload();
  await expect(page.locator('#settingsSyncError')).toBeVisible();
  expect(hits).toBeGreaterThan(0);
  expect(await savedAuth(page)).toContain('dcmd.auth');
  await page.unroute(refreshPath);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#settings')).toContainText(email);
  await syncNow(page);
});

test('E-63 오프라인에 저장한 첨부가 연결 복구 후 두 번째 기기에 원본으로 도착한다', async ({ page: first, browser }) => {
  test.setTimeout(60_000);
  const email = `wp3-media-${randomUUID()}@example.test`;
  const secondContext = await browser.newContext();
  try {
    await openHome(first);
    await openSettings(first);
    await first.locator('#settingsLogin').click();
    await signUp(first, email);
    await expect(first.locator('#settingsSyncNow')).toBeEnabled();
    await first.locator('#settingsBack').click();

    await first.context().setOffline(true);
    await first.locator('#quickFile').setInputFiles({ name: 'gate.png', mimeType: 'image/png', buffer: PNG });
    await saveMemo(first, '첨부 동기화 확인');
    await expect(rows(first)).toContainText('첨부 동기화 확인');

    const attachmentPush = first.waitForResponse((response) => {
      if (new URL(response.url()).pathname !== '/v1/sync/push' || !response.ok()) return false;
      return response.request().postDataJSON().attachments.some((row) => row.remoteKey);
    });
    await first.context().setOffline(false);
    const pushed = await attachmentPush;
    const { remoteKey } = pushed.request().postDataJSON().attachments.find((row) => row.remoteKey);

    const second = await secondContext.newPage();
    await second.goto(`${HOME}/login`);
    const download = second.waitForResponse((response) => {
      const { pathname } = new URL(response.url());
      return response.ok() && response.request().method() === 'GET' && pathname.startsWith('/v1/files/direct/')
        && new URL(response.request().redirectedFrom()?.url() ?? HOME).pathname === `/v1/files/${remoteKey}`;
    });
    await loginForm(second, email);
    await download;
    await second.locator('#settingsBack').click();
    await expect(rows(second)).toContainText('첨부 동기화 확인');
    await expect.poll(() => second.evaluate(async (key) => {
      const requestResult = (request) => new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const db = await requestResult(indexedDB.open('collage-notes'));
      try {
        const tx = db.transaction(['attachments', 'files'], 'readonly');
        const attachments = await requestResult(tx.objectStore('attachments').getAll());
        const uri = attachments.find((row) => row.remoteKey === key)?.localUri;
        if (!uri) return null;
        const file = await requestResult(tx.objectStore('files').get(uri.replace(/^idb-file:/, '')));
        return file ? [...new Uint8Array(await file.blob.arrayBuffer())] : null;
      } finally {
        db.close();
      }
    }, remoteKey)).toEqual([...PNG]);
  } finally {
    await secondContext.close();
  }
});

test('E-56 영구 저장 거부 직후 안내하고 닫은 상태를 유지한다', async ({ page }) => {
  await page.addInitScript(() => { navigator.storage.persist = async () => false; });
  await openHome(page);
  await expect(page.locator('#storageNotice')).toBeHidden();
  await saveMemo(page, '첫 메모');
  await page.locator('#storageNotice summary').click();
  await expect(page.locator('#storageNotice')).toContainText('브라우저가 영구 저장을 허용하지 않아');
  await expect(page.locator('#storageNoticeAction')).toHaveAttribute('href', '/settings');
  await page.locator('#storageNoticeDismiss').click();
  await expect(page.locator('#storageNotice')).toBeHidden();
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await saveMemo(page, '새로고침 뒤 메모');
  await expect(rows(page)).toHaveCount(2);
  await expect(page.locator('#storageNotice')).toBeHidden();
});

test('E-57 영구 저장을 허용한 경우 20건부터 백업을 안내한다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(() => { navigator.storage.persist = async () => true; });
  await openHome(page);
  for (let i = 1; i <= 19; i++) await saveMemo(page, `메모 ${i}`);
  await expect(rows(page)).toHaveCount(4);
  await expect(page.locator('#openAllRecentBtn')).toHaveText('전체 보기 (19) →');
  await expect(page.locator('#storageNotice')).toBeHidden();
  await saveMemo(page, '스무 번째 메모');
  await expect(rows(page)).toHaveCount(4);
  await expect(page.locator('#openAllRecentBtn')).toHaveText('전체 보기 (20) →');
  await page.locator('#storageNotice summary').click();
  await expect(page.locator('#storageNotice')).toContainText('브라우저가 로컬 데이터를 지울 수 있어요.');
  await rows(page).last().scrollIntoViewIfNeeded();
  await expect(rows(page).last()).toBeInViewport();
  await page.locator('#storageNoticeAction').click();
  await expect(page.locator('#settingsExport')).toBeVisible();
});

test('E-58 북마클릿이 제목과 URL을 저장하고 유효하지 않은 URL을 거부한다', async ({ page, context }) => {
  await page.goto(`${HOME}/settings`);
  const href = await page.locator('#settingsBookmarklet').getAttribute('href');
  expect(href).toMatch(/^javascript:/);
  await expect(page.locator('#settingsBookmarklet')).toHaveAttribute('draggable', 'true');
  // Run the exact bookmark URL on a separate source origin as a saved browser bookmark would.
  const sourceUrl = 'https://source.example.test/read?q=%25&ref=a%2Bb';
  await context.route('https://source.example.test/**', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<title>수집 제목 &amp; 메모</title>' }));
  await page.goto(sourceUrl);
  await page.evaluate((bookmark) => {
    const link = document.createElement('a');
    link.id = 'runBookmark';
    link.href = bookmark;
    link.textContent = '북마크 실행';
    document.body.append(link);
  }, href);
  const captured = context.waitForEvent('page', (popup) => popup !== page);
  await page.locator('#runBookmark').click();
  const popup = await captured;
  await expect(popup.locator('#captureStatus')).toHaveText('저장했어요.');
  await expect.poll(() => popup.isClosed()).toBe(true);

  await page.goto(`${HOME}/capture?url=javascript%3Aalert(1)`);
  await expect(page.locator('#captureStatus')).toHaveText('저장할 수 있는 링크가 아니에요.');
  await page.getByRole('link', { name: '홈으로 가기' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('수집 제목 & 메모');
  await rows(page).getByRole('button').click();
  await expect(page.locator('#editorBody')).toHaveValue(sourceUrl);
});

test('E-59 설정에서 로컬 데이터를 ZIP으로 내려받는다', async ({ page }) => {
  await openHome(page);
  await page.locator('#quickFile').setInputFiles({ name: 'backup.png', mimeType: 'image/png', buffer: PNG });
  await saveMemo(page, '백업에 들어갈 메모');
  await openSettings(page);
  const result = page.waitForEvent('download');
  await page.locator('#settingsExport').click();
  const download = await result;
  expect(download.suggestedFilename()).toMatch(/^dontcleanmydesk-backup-\d{8}\.zip$/);
  const zip = await readFile(await download.path());
  expect(zip.readUInt32LE(0)).toBe(0x04034b50);
  expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
  const nameEnd = 30 + zip.readUInt16LE(26);
  expect(zip.subarray(30, nameEnd).toString()).toBe('data.json');
  const data = JSON.parse(zip.subarray(nameEnd, nameEnd + zip.readUInt32LE(18)).toString());
  expect(data.items).toEqual([expect.objectContaining({ content: expect.stringContaining('백업에 들어갈 메모') })]);
  const key = data.attachments[0].localUri.replace(/^idb-file:/, '');
  let bytes;
  for (let offset = nameEnd + zip.readUInt32LE(18); zip.readUInt32LE(offset) === 0x04034b50;) {
    const fileStart = offset + 30 + zip.readUInt16LE(offset + 26);
    const fileEnd = fileStart + zip.readUInt32LE(offset + 18);
    if (zip.subarray(offset + 30, fileStart).toString() === `files/${key}`) {
      bytes = zip.subarray(fileStart, fileEnd);
      break;
    }
    offset = fileEnd;
  }
  expect(bytes).toEqual(PNG);
});

const LONG_EMAIL = 'a-very-long-address-that-should-wrap-without-breaking-the-card@example-company.test';
const VIEWS = {
  settings: (page) => page.goto(`${HOME}/settings`),
  login: (page) => page.goto(`${HOME}/login`),
  register: (page) => page.locator('#loginRegister').click(),
  async registerSent(page) {
    await loginForm(page, LONG_EMAIL);
    await expect(page.locator('#loginSent')).toBeVisible();
  },
  async forgot(page) {
    await page.locator('#loginReturn').click();
    await page.locator('#loginForgot').click();
  },
  async error(page) {
    await page.goto(`${HOME}/login?error=access_denied&error_code=otp_expired`);
    await expect(page.locator('#loginError')).toBeVisible();
  },
  async newPassword(page) {
    const email = `ak6b-layout-${randomUUID()}@example.test`;
    await signUp(page, email);
    await page.locator('#settingsLogout').click();
    await page.locator('#settingsLogin').click();
    await page.locator('#loginForgot').click();
    await page.locator('#loginEmail').fill(email);
    await page.locator('#loginSubmit').click();
    await expect(page.locator('#loginSent')).toBeVisible();
    await page.goto(await mailLink(page, email));
    await expect(page.locator('#loginAccount')).toHaveText(email);
  },
  async switch(page) {
    await page.goto(`${HOME}/settings`);
    await page.locator('#settingsLogout').click();
    await page.locator('#settingsBack').click();
    await saveMemo(page, '올리지 못한 메모');
    await page.goto(`${HOME}/login`);
    await page.locator('#loginGoogle').click();
    await page.locator('#account').fill(`ak6e-layout-${randomUUID()}@example.test`);
    await page.locator('#continue').click();
    await expect(page.locator('#loginSwitchUnsynced')).toBeVisible();
  },
};

for (const width of [...WIDTHS, 320, 'dark']) {
  test(`E-60 설정·로그인 배치 ${width}`, async ({ page }, testInfo) => {
    const pixels = width === 'dark' ? 390 : width;
    await page.setViewportSize({ width: pixels, height: 950 });
    if (width === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
    for (const [view, open] of Object.entries(VIEWS)) {
      await open(page);
      const screen = page.locator(view === 'settings' ? '#settings' : '#login');
      await expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const { fails, warns } = await checkLayout(page, { width: pixels });
      expect([...fails, ...warns], view).toEqual([]);
      const box = await screen.boundingBox();
      expect(box.width).toBeLessThanOrEqual(480);
      expect(Math.abs(box.x - (pixels - box.width) / 2)).toBeLessThanOrEqual(1);
      for (const control of await screen.locator('a, button, input:not([hidden])').all()) {
        const rect = await control.boundingBox();
        expect(rect.width).toBeGreaterThanOrEqual(44);
        expect(rect.height).toBeGreaterThanOrEqual(44);
      }
      if (process.env.LAYOUT_SHOTS === '1') {
        await page.screenshot({ path: testInfo.outputPath(`${view}-${width}.png`), fullPage: true });
      }
    }
  });
}

test('E-61 홈 초기 JS가 gzip 500KB 이내이고 ZIP 빌더와 로그인 SDK를 받지 않는다', async ({ page }, testInfo) => {
  const responses = [];
  page.on('response', (response) => {
    if (/\/_expo\/static\/js\/.*\.js$/.test(response.url())) responses.push(response.body());
  });
  const authRequests = [];
  page.on('request', (request) => { if (request.url().startsWith(AUTH)) authRequests.push(request.url()); });
  await page.goto(HOME, { waitUntil: 'networkidle' });
  await expect(page.locator('#memoEmpty')).toBeVisible();
  expect(authRequests).toEqual([]);
  const chunks = await Promise.all(responses);
  expect(chunks.length).toBeGreaterThan(0);
  expect(chunks.some((chunk) => chunk.includes('zip_archive_size'))).toBe(false);
  expect(chunks.some((chunk) => chunk.includes('Multiple GoTrueClient instances'))).toBe(false);
  const bytes = chunks.reduce((total, chunk) => total + gzipSync(chunk).length, 0);
  await testInfo.attach('홈 초기 JS gzip bytes', { body: String(bytes), contentType: 'text/plain' });
  expect(bytes).toBeLessThanOrEqual(500_000);
});

test('E-62 비로그인 로컬 저장·설정 이용과 기기 움직임 설정 보존', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHome(page);
  await page.locator('#homeMoreBtn').press('Enter');
  await page.getByRole('menuitem', { name: '새 노트 만들기' }).press('ArrowDown');
  await expect(page.locator('#homeMenuLegacy')).toBeFocused();
  await page.locator('#homeMenuLegacy').press('ArrowDown');
  await expect(page.locator('#homeMenuSettings')).toBeFocused();
  await page.locator('#homeMenuSettings').press('Enter');
  await expect(page.locator('#settingsLogin')).toHaveAttribute('href', '/login');
  await expect(page.locator('#settingsSyncNow')).toBeHidden();
  const motion = page.locator('#settingsReduceMotion');
  await expect(motion).toBeChecked();
  await motion.click();
  await expect(motion).not.toBeChecked();
  await page.reload();
  await expect(motion).not.toBeChecked();
  await expect(page.locator('html')).not.toHaveAttribute('data-reduce-motion', '');
  await page.locator('#settingsBack').click();
  await saveMemo(page, '로그인 없이 저장');
  await expect(rows(page)).toContainText('로그인 없이 저장');
});
