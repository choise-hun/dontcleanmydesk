'use strict';

const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const OLD_PATHS = ['/legacy', '/desk', '/list', '/legacy-settings', '/collage-preview'];
const databases = (page) => page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name));

// 구 화면이 만들던 것과 같은 이름·버전의 DB에 자료 한 건을 넣는다. hold면 연결을 열어 둔다.
const seedOldDb = (page, hold = false) => page.evaluate((keep) => new Promise((resolve, reject) => {
  const request = indexedDB.open('messy-room', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('items');
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result;
    const tx = db.transaction('items', 'readwrite');
    tx.objectStore('items').put({ id: 'old' }, 'old');
    tx.oncomplete = () => {
      if (keep) window.heldDb = db;
      else db.close();
      resolve();
    };
  };
}), hold);

async function saveMemo(page, text) {
  await page.locator('#typingInput').fill(text);
  await page.locator('#typingSaveBtn').click();
  await expect(page.locator('#memoList > li').first()).toContainText(text);
}

for (const width of [320, ...WIDTHS]) {
  for (const colorScheme of ['light', 'dark']) {
    test(`E-80 없는 주소 안내 배치 ${width} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto(`${HOME}/legacy`);
      const screen = page.locator('main#notFound');
      await expect(screen.getByRole('heading', { level: 1 })).toHaveText('페이지를 찾을 수 없어요');
      await expect(screen.getByRole('link')).toHaveCount(1);
      const { fails, warns } = await checkLayout(page, { width });
      expect([...fails, ...warns]).toEqual([]);
      if (process.env.LAYOUT_SHOTS === '1') {
        await page.screenshot({ path: path.join('test-results', 'layout-shots', `not-found-${width}-${colorScheme}.png`) });
      }
    });
  }
}

test('E-81 옛 주소와 없는 주소는 모두 안내로 열리고 홈으로 돌아간다', async ({ page }) => {
  await page.goto(HOME);
  await expect(page.locator('#memoEmpty')).toBeVisible();
  for (const old of [...OLD_PATHS, '/no/such/page?url=https://example.com']) {
    await page.goto(HOME + old);
    await expect(page.locator('main#notFound')).toBeVisible();
    await expect(page.getByText('Unmatched Route')).toHaveCount(0);
  }
  await page.getByRole('link', { name: '홈으로 가기' }).press('Enter');
  await expect(page).toHaveURL(`${HOME}/`);
  await expect(page.locator('#typingInput')).toBeVisible();
  // 안내 화면을 기록에 남기지 않는다. 뒤로 가도 방금 떠난 막다른 화면이 다시 나오지 않는다.
  await page.goBack();
  await expect(page).not.toHaveURL(/no\/such\/page/);
});

test('E-82 구 저장소만 지우고 지금 메모는 남긴다', async ({ page }) => {
  await page.goto(HOME);
  await saveMemo(page, '남아야 하는 메모');
  await seedOldDb(page);
  expect(await databases(page)).toContain('messy-room');
  await page.reload();
  await expect(page.locator('#memoList > li').first()).toContainText('남아야 하는 메모');
  await expect.poll(() => databases(page)).toEqual(['collage-notes']);
});

test('E-83 다른 탭이 구 저장소를 잡고 있어도 앱은 열리고 그 탭이 닫히면 지운다', async ({ context }) => {
  const old = await context.newPage();
  await old.goto(HOME);
  await expect(old.locator('#typingInput')).toBeVisible();
  await seedOldDb(old, true);
  const page = await context.newPage();
  await page.goto(HOME);
  await saveMemo(page, '막히지 않는다');
  expect(await databases(page)).toContain('messy-room');
  await old.close();
  await expect.poll(() => databases(page)).not.toContain('messy-room');
});
