'use strict';

const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const input = (page) => page.locator('#quickInput');
const rows = (page) => page.locator('#memoList > li');
const empty = (page) => page.locator('#memoEmpty');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function start(page) {
  await page.goto(HOME);
  await expect(empty(page)).toBeVisible();
}

async function save(page, text) {
  await input(page).fill(text);
  await page.locator('#quickDone').click();
  await expect(input(page)).toHaveValue('');
}

test('E-01 저장, 포커스, 새로고침 유지', async ({ page }) => {
  await start(page);
  await expect(input(page)).toBeFocused();
  await page.evaluate(() => {
    document.querySelector('#quickDone').addEventListener('click', () => {
      const start = performance.now();
      const observer = new MutationObserver(() => {
        if (!document.querySelector('#memoList > li')) return;
        window.memoSaveDuration = performance.now() - start;
        observer.disconnect();
      });
      observer.observe(document.querySelector('#quickPane'), { childList: true, subtree: true });
    }, { once: true, capture: true });
  });
  await save(page, '첫 생각');
  const row = rows(page).first();
  await expect(row.locator('p').nth(0)).toHaveText('첫 생각');
  await expect(row.locator('p').nth(1)).toHaveText('첫 노트 · 오늘');
  const elapsed = await page.evaluate(() => window.memoSaveDuration);
  expect(elapsed).toBeGreaterThanOrEqual(0);
  expect(elapsed).toBeLessThanOrEqual(200);
  await expect(input(page)).toBeFocused();
  const id = await rows(page).first().getAttribute('data-item-id');
  expect(id).toBeTruthy();
  await page.reload();
  await expect(rows(page).first()).toHaveAttribute('data-item-id', id);
  await expect(input(page)).not.toBeFocused();
});

test('E-02 네트워크 차단 뒤에도 저장', async ({ page, context }) => {
  await start(page);
  await context.setOffline(true);
  await save(page, '오프라인 생각');
  await expect(rows(page)).toHaveCount(1);
  await context.setOffline(false);
  await page.reload();
  await expect(rows(page).first()).toContainText('오프라인 생각');
});

test('E-03 Enter는 개행이고 IME 조합 중 Ctrl+Enter도 저장하지 않는다', async ({ page, context }) => {
  await start(page);
  await input(page).focus();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text: '한', selectionStart: 1, selectionEnd: 1 });
  await page.evaluate(() => {
    document.querySelector('#quickInput').addEventListener('keydown', (event) => {
      window.memoImeEnter = { key: event.key, isComposing: event.isComposing };
    }, { once: true, capture: true });
  });
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.memoImeEnter)).toEqual({ key: 'Enter', isComposing: true });
  await expect(empty(page)).toBeVisible();
  await expect(page.locator('#quickForm')).toHaveAttribute('aria-busy', 'false');
  // CDP 조합 확정은 환경마다 값이 달라 초안을 알려진 값으로 되돌린 뒤 이어 간다.
  await input(page).fill('한');
  const blocked = await input(page).evaluate((field) => !field.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Enter', keyCode: 229, ctrlKey: true, bubbles: true, cancelable: true,
  })));
  expect(blocked).toBe(true);
  await expect(page.locator('#quickForm')).toHaveAttribute('aria-busy', 'false');
  await expect(empty(page)).toBeVisible();
  // 일반 Enter는 개행만 넣고 저장하지 않는다. Ctrl+Enter가 저장한다.
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue(/^한\n+$/);
  await expect(empty(page)).toBeVisible();
  await input(page).press('Control+Enter');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('한');
  await expect(input(page)).toHaveValue('');
  await expect(input(page)).toBeFocused();
});

test('E-04 같은 입력의 연속 완료는 한 번 저장', async ({ page }) => {
  await start(page);
  await input(page).fill('한 번만');
  await page.locator('#quickDone').evaluate((button) => {
    for (let n = 0; n < 2; n++) button.click();
  });
  await expect(input(page)).toHaveValue('');
  await expect(rows(page)).toHaveCount(1);
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
});

test('E-05 두 탭 첫 실행에 기본 노트 한 권', async ({ page, context }) => {
  const peer = await context.newPage();
  await Promise.all([start(page), start(peer)]);
  const books = await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('books');
      const read = tx.objectStore('books').getAll();
      tx.onabort = () => { db.close(); reject(tx.error); };
      tx.oncomplete = () => { db.close(); resolve(read.result); };
    };
  }));
  expect(books).toMatchObject([{ name: '첫 노트', isDefault: true }]);
});

test('E-06 열기 실패에서 재시도', async ({ page }) => {
  await page.addInitScript(() => {
    window.memoIndexedDB = window.indexedDB;
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
  });
  await page.goto(HOME);
  await expect(page.locator('#homeInitError')).toContainText('이 브라우저에 메모를 저장할 수 없어요.');
  await expect(input(page)).toBeDisabled();
  await page.evaluate(() => Object.defineProperty(window, 'indexedDB', { value: window.memoIndexedDB }));
  await page.locator('#homeRetry').click();
  await expect(empty(page)).toBeVisible();
  await expect(input(page)).toBeEnabled();
});

test('E-06 용량 초과 시 입력 보존', async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'items') throw new DOMException('Full', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  await start(page);
  await input(page).fill('지워지면 안 되는 메모');
  await page.locator('#quickDone').click();
  await expect(page.locator('#quickError')).toHaveText('저장 공간이 부족해 저장하지 못했어요.');
  await expect(input(page)).toHaveValue('지워지면 안 되는 메모');
  await expect(input(page)).toBeFocused();
  await expect(empty(page)).toBeVisible();
});

test('E-07 새 홈과 레거시 저장소 격리', async ({ page }) => {
  await start(page);
  expect(await page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name)))
    .not.toContain('messy-room');
  const menu = page.locator('#homeMenuButton');
  await menu.focus();
  await menu.press('Space');
  const legacy = page.getByRole('menuitem', { name: '기존 자료' });
  await expect(legacy).toBeFocused();
  await legacy.press('Escape');
  await expect(menu).toBeFocused();
  await menu.press('Enter');
  await legacy.press('Enter');
  await expect(page).toHaveURL(HOME + '/legacy');
  await expect(page.getByLabel('서랍 열어보기')).toBeVisible();
});

for (const width of [320, ...WIDTHS]) {
  for (const state of ['empty', 'five', 'tools', 'chips', 'error', 'shelf', ...(width === 390 ? ['dark', 'shelf-dark'] : [])]) {
    test(`E-08 홈 배치 ${width}px ${state}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      if (state.endsWith('dark')) await page.emulateMedia({ colorScheme: 'dark' });
      if (state === 'error') {
        await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
        await page.goto(HOME);
        await expect(page.locator('#homeInitError')).toBeVisible();
      } else {
        await start(page);
      }
      if (state === 'tools') {
        await input(page).focus();
        await expect(page.locator('#quickTools')).toBeVisible();
      }
      if (state === 'chips') {
        // 배치 약속: #quickAttachments는 pane:left,right, 완료는 tools-right:right(WP-2B-1).
        await page.locator('#quickFile').setInputFiles([
          { name: '아주 긴 파일 이름 '.repeat(6) + '.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') },
          { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') },
        ]);
        await expect(page.locator('#quickAttachments > li')).toHaveCount(2);
        await input(page).focus();
        await expect(page.locator('#quickTools')).toBeVisible();
        await expect(page.locator('#quickDone')).toBeEnabled();
      }
      if (state === 'five' || state === 'dark') {
        for (const text of ['첫 줄', '둘째 줄', '긴 메모 '.repeat(48), '넷째 줄', '다섯째 줄']) await save(page, text);
        await expect(rows(page)).toHaveCount(5);
      }
      if (state.startsWith('shelf')) {
        const longName = '가'.repeat(40);
        for (const name of ['여행', '산책', '일상', longName]) {
          await page.locator('#homeNewBook').click();
          await page.locator('#bookName').fill(name);
          await page.locator('#bookSave').click();
          await expect(page.locator('#bookSheet')).toBeHidden();
        }
        const covers = page.locator('#shelfList button[aria-pressed]');
        await expect(covers).toHaveCount(5);
        await page.getByRole('button', { name: longName, exact: true }).click();
        await expect(page.locator('#homeTitle small')).toHaveText(`· ${longName}`);
        for (const cover of await covers.all()) {
          const { width: w, height: h } = await cover.boundingBox();
          expect(Math.abs(h - w * 4 / 3)).toBeLessThanOrEqual(1);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
      await page.evaluate(() => document.fonts.ready);
      const root = page.locator('main#home');
      const box = await root.boundingBox();
      expect(box.width).toBe(Math.min(width, 480));
      expect(Math.abs(box.x - (width - box.x - box.width))).toBeLessThanOrEqual(1);
      const field = await input(page).boundingBox();
      expect(field.height).toBeGreaterThanOrEqual(86);
      await expect(input(page)).toHaveCSS('border-radius', '0px');
      for (const control of await root.locator('button:visible, textarea:visible, a[href]:visible').all()) {
        const { width: w, height: h } = await control.boundingBox();
        expect(Math.min(w, h)).toBeGreaterThanOrEqual(44);
      }
      const { fails, warns } = await checkLayout(page, { width });
      expect(process.env.LAYOUT_STRICT === '1' ? [...fails, ...warns] : fails).toEqual([]);
      if (process.env.LAYOUT_SHOTS === '1') {
        await page.screenshot({ path: path.join('test-results', 'layout-shots', `home-${width}-${state}.png`), fullPage: true });
      }
    });
  }
}

for (const [width, colorScheme] of [...[320, ...WIDTHS].map((w) => [w, 'light']), [390, 'dark']]) {
  test(`E-43 삭제 스낵바·토스트 비중첩 배치 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await start(page);
    await save(page, '남길 메모');
    await page.locator('#quickFile').setInputFiles({
      name: 'bad.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not-media'),
    });
    await expect(page.locator('#captureToast')).not.toBeEmpty();

    await rows(page).first().getByRole('button').click();
    await expect(page.locator('#memoEditor')).toBeVisible();
    await page.locator('#editorMore').click();
    await page.locator('#editorDelete').click();
    await expect(page.locator('#memoEditor')).toBeHidden();

    const undo = page.locator('#itemUndo');
    const undoAction = page.locator('#itemUndoAction');
    const toast = page.locator('#captureToast');
    await expect(undoAction).toBeVisible();
    await expect(toast).toBeVisible();

    const actionBox = await undoAction.boundingBox();
    expect(Math.min(actionBox.width, actionBox.height)).toBeGreaterThanOrEqual(44);
    const undoBox = await undo.boundingBox();
    const toastBox = await toast.boundingBox();
    const overlaps = !(
      undoBox.x + undoBox.width <= toastBox.x + 0.5 ||
      toastBox.x + toastBox.width <= undoBox.x + 0.5 ||
      undoBox.y + undoBox.height <= toastBox.y + 0.5 ||
      toastBox.y + toastBox.height <= undoBox.y + 0.5
    );
    expect(overlaps).toBe(false);

    const { fails, warns } = await checkLayout(page, { width });
    expect(process.env.LAYOUT_STRICT === '1' ? [...fails, ...warns] : fails).toEqual([]);
  });
}
