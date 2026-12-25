'use strict';

// WP-2B-2 E-31~E-35: 설치·오프라인·공유 수신·클립보드 제안. Docker 8081(export 산출물)에서 서비스 워커가 실제로 동작한다.
const http = require('node:http');
const { test, expect } = require('@playwright/test');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const input = (page) => page.locator('#typingInput');
const rows = (page) => page.locator('#memoList > li');

async function controlled(page) {
  await page.goto(HOME);
  await page.evaluate(() => navigator.serviceWorker.ready);
  // 첫 방문은 제어되지 않으므로 한 번 더 열어 서비스 워커가 페이지를 제어하게 한다.
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await expect(page.locator('#typingInput')).toBeVisible();
}

// focus 이벤트를 보내고 권한 질의 Promise가 끝나 다음 렌더 프레임이 지날 때까지 기다린다.
async function focusAndSettle(page) {
  await page.evaluate(async () => {
    window.dispatchEvent(new Event('focus'));
    await navigator.permissions.query({ name: 'clipboard-read' }).catch(() => undefined);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

test.describe('PWA', () => {
  test('E-31 오프라인에서 S-01 열기·저장·새로고침 유지', async ({ page, context }) => {
    await controlled(page);
    await context.setOffline(true);
    await page.reload();
    await expect(input(page)).toBeVisible();
    const text = `오프라인 메모 ${Date.now()}`;
    await input(page).fill(text);
    await page.locator('#typingSaveBtn').click();
    await expect(rows(page).first()).toContainText('오프라인 메모');
    await page.reload();
    await expect(rows(page).first()).toContainText('오프라인 메모');
    // S-02에서 태그를 붙이고(편집) 새로고침 뒤에도 유지되는지 확인한다.
    await rows(page).first().getByRole('button').click();
    const tagInput = page.locator('#editorTags input[aria-label="태그 추가"]');
    await tagInput.fill('off');
    await tagInput.press('Enter');
    await expect(page.locator('#editorTags')).toContainText('#off');
    await page.locator('#editorSave').click();
    await expect(page.locator('#memoDialog')).toBeHidden();
    await page.reload();
    await rows(page).first().getByRole('button').click();
    await expect(page.locator('#editorTags')).toContainText('#off');
    await page.locator('#editorBack').click();
    await context.setOffline(false);
  });

  test('E-32 오프라인 공유 진입은 초안에 URL을 채우고 주소에서 지운다', async ({ page, context }) => {
    await controlled(page);
    await context.setOffline(true);
    await page.goto(`${HOME}/?url=${encodeURIComponent('https://example.com/shared-a')}`);
    await expect(input(page)).toHaveValue('https://example.com/shared-a');
    await expect.poll(() => new URL(page.url()).search).toBe('');
    await page.locator('#typingSaveBtn').click();
    await expect(rows(page).first()).toBeVisible();
    await context.setOffline(false);
  });

  test('E-33 글이 있는 초안에 공유가 들어오면 덧붙이고 같은 값은 다시 붙이지 않는다', async ({ page }) => {
    await page.goto(HOME);
    await input(page).fill('먼저 쓴 글');
    const share = async () => {
      await page.evaluate(() => {
        window.history.pushState({}, '', `/?url=${encodeURIComponent('https://example.com/b')}`);
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
    };
    await share();
    await expect(input(page)).toHaveValue('먼저 쓴 글\nhttps://example.com/b');
    await expect.poll(() => new URL(page.url()).search).toBe('');
    await share();
    await expect.poll(() => new URL(page.url()).search).toBe('');
    await expect(input(page)).toHaveValue('먼저 쓴 글\nhttps://example.com/b');
  });

  test('E-34 새 버전 캐시는 다음 실행에 활성화되고 이전·레거시 캐시는 지워진다', async ({ page }) => {
    await controlled(page);
    const names = await page.evaluate(() => caches.keys());
    expect(names.filter((name) => name.startsWith('dontcleanmydesk-shell-'))).toHaveLength(1);
    expect(names).not.toContain('messy-room-v1');
    const hasSkipWaiting = await page.evaluate(async () => (await (await fetch('/sw.js', { cache: 'no-store' })).text()).includes('skipWaiting'));
    expect(hasSkipWaiting).toBe(false);
  });

  // DEF-008: E-34는 한 버전만 본다. 같은 서버를 중계하며 sw.js의 BUILD_ID만 바꿔 두 빌드를 흉내 낸다
  // (Chromium은 서비스 워커 스크립트 요청을 page.route로 가로채지 못한다).
  test('E-34b 실제 구버전→대기→모든 탭 종료→신버전 활성화, 구·레거시 캐시 정리', async ({ browser }) => {
    let buildId = 'e34b-old';
    const proxy = http.createServer(async (req, res) => {
      try {
        const upstream = await fetch(HOME + req.url, { headers: { accept: req.headers.accept || '*/*' } });
        let body = Buffer.from(await upstream.arrayBuffer());
        const headers = { 'content-type': upstream.headers.get('content-type') || 'application/octet-stream', 'cache-control': 'no-store' };
        if (new URL(req.url, 'http://x').pathname === '/sw.js') {
          body = Buffer.from(body.toString('utf8').replace(/const BUILD_ID = (['"])[^'"]*\1;/, () => `const BUILD_ID = '${buildId}';`));
          headers['content-type'] = 'text/javascript';
        }
        res.writeHead(upstream.status, headers);
        res.end(body);
      } catch {
        res.writeHead(502);
        res.end();
      }
    });
    await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${proxy.address().port}`;
    const context = await browser.newContext();
    const shells = async (page) => page.evaluate(async () => (await caches.keys()).sort());
    const first = await context.newPage();
    await first.goto(base);
    await first.evaluate(() => navigator.serviceWorker.ready);
    await first.reload();
    await expect.poll(() => first.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await first.evaluate(async () => {
      await caches.open('messy-room-v1');
      await caches.open('dontcleanmydesk-runtime-e34b-old');
    });
    expect(await shells(first)).toEqual(expect.arrayContaining([
      'dontcleanmydesk-shell-e34b-old', 'dontcleanmydesk-runtime-e34b-old', 'messy-room-v1',
    ]));

    // 새 빌드 배포: 같은 주소의 sw.js가 다른 BUILD_ID를 돌려준다. 구 탭이 열려 있는 동안은 대기만 한다.
    buildId = 'e34b-new';
    await first.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration.update();
    });
    await expect.poll(() => first.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration()).waiting))).toBe(true);
    expect(await first.evaluate(async () => (await navigator.serviceWorker.getRegistration()).active.scriptURL.endsWith('/sw.js'))).toBe(true);
    const waitingNames = await shells(first);
    expect(waitingNames).toEqual(expect.arrayContaining([
      'dontcleanmydesk-shell-e34b-old', 'dontcleanmydesk-runtime-e34b-old', 'dontcleanmydesk-shell-e34b-new', 'messy-room-v1',
    ]));
    // 구 탭에서 오프라인으로도 구 셸이 계속 열려야 한다(대기 중 활성화되지 않음).
    await context.setOffline(true);
    await first.reload();
    await expect(first.locator('#typingInput')).toBeVisible();
    await context.setOffline(false);

    // 새 탭의 리소스 요청은 신버전 런타임 캐시를 만들 수 있다. 구 셸·런타임과 레거시 캐시는 사라져야 한다.
    await first.close();
    const second = await context.newPage();
    await second.goto(base);
    await expect.poll(async () => (await shells(second)).filter((name) => name !== 'dontcleanmydesk-runtime-e34b-new'),
      { timeout: 15000 }).toEqual(['dontcleanmydesk-shell-e34b-new']);
    await expect(second.locator('#typingInput')).toBeVisible();
    await context.setOffline(true);
    await second.reload();
    await expect(second.locator('#typingInput')).toBeVisible();
    await context.setOffline(false);
    await context.close();
    await new Promise((resolve) => proxy.close(resolve));
  });

  test('E-35 clipboard-read 권한이 있으면 링크를 1회 제안하고 저장한다', async ({ browser }) => {
    const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    await page.goto(HOME);
    await expect(input(page)).toBeVisible();
    const url = `https://example.com/clip-${Date.now()}`;
    await page.evaluate((value) => navigator.clipboard.writeText(value), url);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.locator('#clipSuggest')).toContainText('example.com');
    await page.locator('#clipSave').click();
    await expect(page.locator('#clipSuggest')).toHaveCount(0);
    await expect(rows(page).first()).toBeVisible();
    await focusAndSettle(page);
    await expect(page.locator('#clipSuggest')).toHaveCount(0);
    await context.close();
  });

  test('E-35b 권한이 없으면 조용히 생략한다', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(HOME);
    await expect(input(page)).toBeVisible();
    await focusAndSettle(page);
    await expect(page.locator('#clipSuggest')).toHaveCount(0);
    expect(errors).toEqual([]);
    await context.close();
  });
});
