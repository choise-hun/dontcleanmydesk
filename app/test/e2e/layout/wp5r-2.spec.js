'use strict';

const path = require('node:path');
const { expect, test } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function saveMemo(page, value) {
  await page.locator('#typingInput').fill(value);
  await page.locator('#typingSaveBtn').click();
  await expect(page.locator('#typingInput')).toHaveValue('');
}

async function start(page) {
  await page.goto(HOME);
  await expect(page.locator('#memoEmpty')).toBeVisible();
}

test('E-5R-04 파일 취소·버림·노트 이동·삭제 되돌리기', async ({ page }) => {
  await start(page);
  await page.locator('#homeAddNbBtn').click();
  await page.locator('#bookName').fill('여행');
  await page.locator('#bookSave').click();
  const cover = page.locator('#notesStrip li[data-book-id]');
  await expect(cover).toHaveCount(1);
  await saveMemo(page, '원래 메모');
  const row = page.locator('#memoList > li');
  const dot = row.locator('button > span').first();
  const originalColor = await dot.evaluate(element => getComputedStyle(element).backgroundColor);
  await row.getByRole('button').click();
  const dialog = page.locator('dialog#memoDialog');
  const body = dialog.locator('#editorBody');
  // 고치지 않은 상태에서 검사해야 파일 취소가 닫기 경로로 새는 것을 잡는다.
  const cancelFile = () => dialog.locator('#editorFile').evaluate(input => {
    input.dispatchEvent(new Event('cancel', { bubbles: true, cancelable: true }));
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await cancelFile();
  await expect(dialog).toBeVisible();
  await body.fill('보존할 초안');
  await cancelFile();
  await expect(dialog.locator('#memoDiscardWarn')).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(body).toHaveValue('보존할 초안');
  await dialog.locator('#editorBack').click();
  await expect(dialog.locator('#memoDiscardWarn')).toBeVisible();
  await dialog.getByRole('button', { name: '계속 편집' }).click();
  await expect(body).toBeFocused();
  await dialog.locator('#editorFile').setInputFiles({name: 'memo.png', mimeType: 'image/png', buffer: PNG});
  await expect(dialog.locator('img[alt="첨부 이미지"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog.locator('#memoDiscardWarn')).toBeVisible();
  await dialog.getByRole('button', { name: '버리기', exact: true }).click();
  await expect(row.getByRole('button')).toBeFocused();
  await row.getByRole('button').click();
  await expect(body).toHaveValue('원래 메모');
  await expect(dialog.locator('[data-token-id]')).toHaveCount(0);
  await dialog.locator('#editorBook').selectOption({ label: '여행' });
  await dialog.locator('#editorFile').setInputFiles({name: 'memo.png', mimeType: 'image/png', buffer: PNG});
  await dialog.getByRole('button', { name: '저장', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toHaveAttribute('data-book-id', await cover.getAttribute('data-book-id'));
  await expect(row).toHaveAttribute('data-desk', 'false');
  await expect.poll(() => dot.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(originalColor);
  await expect(row).toContainText('IMG');
  await row.getByRole('button').click();
  await dialog.getByRole('button', { name: '삭제', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#itemUndo')).toContainText('메모를 삭제했어요');
  await page.locator('#itemUndoAction').click();
  await expect(row).toContainText('원래 메모');
  await expect(row).toContainText('IMG');
});

test('E-5R-04b 확정하지 않은 태그·링크 입력은 저장에 포함되고 닫을 때 버림을 확인한다', async ({ page }) => {
  await start(page);
  await saveMemo(page, '메모');
  const trigger = page.locator('#memoList > li').getByRole('button');
  const dialog = page.locator('dialog#memoDialog');
  await trigger.click();
  await dialog.locator('#editorLink').click();
  await dialog.locator('#editorLinkInput').fill('https://example.com/a');
  await dialog.locator('#editorBack').click();
  await expect(dialog.locator('#memoDiscardWarn')).toBeVisible();
  await dialog.getByRole('button', { name: '계속 편집' }).click();

  await dialog.locator('#editorLinkInput').fill('주소 아님');
  await dialog.locator('#editorSave').click();
  await expect(dialog.locator('#editorLinkError')).toBeVisible();

  await dialog.locator('#editorLinkInput').fill('https://example.com/a');
  await dialog.getByRole('textbox', { name: '태그 추가' }).fill('여행');
  await dialog.locator('#editorSave').click();
  await expect(dialog).toBeHidden();
  await trigger.click();
  await expect(dialog.locator('#editorTags')).toContainText('#여행');
  await expect(dialog.locator('[data-token-id="link:https://example.com/a"]')).toBeVisible();
});

for (const width of WIDTHS) {
  for (const colorScheme of ['light', 'dark']) {
    test(`E-5R-05 전체 보기·편집·설정·로그인 ${width} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 768 ? 600 : 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await start(page);
      for (let index = 1; index <= 6; index++) {
        await saveMemo(page, `메모 ${index}`);
        if (index === 1) {
          await page.getByRole('button', {name: '메모 1 열기'}).click();
          await page.getByRole('textbox', {name: '태그 추가'}).fill('여행');
          await page.getByRole('textbox', {name: '태그 추가'}).press('Enter');
          await page.locator('#editorSave').click();
          await expect(page.locator('#memoDialog')).toBeHidden();
        }
      }
      const trigger = page.locator('#openAllRecentBtn');
      await trigger.click();
      const all = page.locator('dialog#allMemosDialog');
      await expect(all).toBeVisible();
      await expect(page.locator('#memoList > li')).toHaveCount(4);
      await expect(all.locator('li[data-item-id]')).toHaveCount(6);
      async function inspect(name) {
        const result = await checkLayout(page, { width });
        expect([...result.fails, ...result.warns]).toEqual([]);
        const icons = await page.locator('button:visible').evaluateAll(buttons =>
          buttons.filter(button => !button.textContent.trim() && (!button.getAttribute('aria-label') || !button.title))
            .map(button => button.id || button.outerHTML));
        expect(icons).toEqual([]);
        if (process.env.LAYOUT_SHOTS === '1') {
          await page.screenshot({path: path.join('test-results', 'layout-shots', `wp5r-2-${name}-${width}-${colorScheme}.png`)});
        }
      }
      await inspect('all');
      await all.locator('#allMemosFilterBtn').click();
      await all.getByRole('button', {name: '#여행', exact: true}).click();
      const memo = all.getByRole('button', {name: /메모 1.*열기/});
      await expect(all.locator('li[data-item-id]')).toHaveCount(1);
      await memo.click();
      const editor = page.locator('#memoDialog');
      await expect(editor.getByRole('button', {name: '저장', exact: true})).toBeInViewport();
      await inspect('editor');
      await page.keyboard.press('Escape');
      await expect(memo).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await page.locator('#homeMoreBtn').click();
      await page.locator('#homeMenuSettings').click();
      await expect(page.locator('#settings h1')).toHaveText('SETTINGS');
      await inspect('settings');
      await page.locator('#settingsLogin').click();
      await expect(page.locator('#login [data-primary-cta]')).toHaveText('로그인');
      await inspect('login');
      await page.locator('#loginModeToggle').click();
      await expect(page.locator('#login [data-primary-cta]')).toHaveText('계정 만들기');
      const signupLayout = await checkLayout(page, { width });
      expect([...signupLayout.fails, ...signupLayout.warns]).toEqual([]);
    });
  }
}
