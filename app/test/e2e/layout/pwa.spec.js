'use strict';

// WP-2B-2 E-31~E-35: 설치·오프라인·공유 수신·클립보드 제안. Docker 8081(export 산출물)에서 서비스 워커가 실제로 동작한다.
const { test, expect } = require('@playwright/test');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const input = (page) => page.locator('#quickInput');
const rows = (page) => page.locator('#memoList > li');

async function controlled(page) {
  await page.goto(HOME);
  await page.evaluate(() => navigator.serviceWorker.ready);
  // 첫 방문은 제어되지 않으므로 한 번 더 열어 서비스 워커가 페이지를 제어하게 한다.
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await expect(page.locator('#quickInput')).toBeVisible();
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
    await page.locator('#quickDone').click();
    await expect(rows(page).first()).toContainText('오프라인 메모');
    await page.reload();
    await expect(rows(page).first()).toContainText('오프라인 메모');
    // S-02에서 태그를 붙이고(편집) 홈에서 태그로 거른다.
    await rows(page).first().getByRole('button').click();
    const tagInput = page.locator('#editorTags input[aria-label="태그 추가"]');
    await tagInput.fill('off');
    await tagInput.press('Enter');
    await expect(page.locator('#editorTags')).toContainText('#off');
    await page.locator('#editorBack').click();
    await page.reload();
    await page.locator('#memoTags').getByRole('button', { name: '#off' }).click();
    await expect(rows(page)).toHaveCount(1);
    await context.setOffline(false);
  });

  test('E-32 오프라인 공유 진입은 초안에 URL을 채우고 주소에서 지운다', async ({ page, context }) => {
    await controlled(page);
    await context.setOffline(true);
    await page.goto(`${HOME}/?url=${encodeURIComponent('https://example.com/shared-a')}`);
    await expect(input(page)).toHaveValue('https://example.com/shared-a');
    await expect.poll(() => new URL(page.url()).search).toBe('');
    await page.locator('#quickDone').click();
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
