'use strict';
const { test, expect } = require('@playwright/test');

const { checkLayout } = require('../support/layout-check');

for (const width of [320, 390, 768, 1150, 1280]) for (const colorScheme of ['light', 'dark']) {
  test(`V7 ${width} ${colorScheme} 일반 표지 선택과 저장`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme });
    await page.goto(process.env.WP2_BASE_URL || 'http://localhost:8081');
    await page.locator('#homeAddNbBtn').click();
    const radios = page.locator('#coverStack [role=radio]');
    const on = process.env.EXPO_PUBLIC_ZINE_WRITE_ENABLED === 'true';
    await expect(radios).toHaveCount(on ? 12 : 8);
    if (!on) return;
    await expect(radios.nth(8)).toHaveAttribute('aria-checked', 'true');
    for (const [i, name] of ['백지', '콘크리트', '슬레이트', '먹'].entries()) {
      if (i) await page.keyboard.press('ArrowRight');
      else await radios.nth(8).focus();
      const choice = radios.nth(i + 8);
      await expect(choice).toBeFocused();
      await expect(choice).toHaveAccessibleName(name);
      await expect(choice).toHaveAttribute('aria-checked', 'true');
      await expect(choice).toBeInViewport();
    }
    const { fails, warns } = await checkLayout(page, { width });
    expect(process.env.LAYOUT_STRICT === '1' ? [...fails, ...warns] : fails).toEqual([]);
    await page.screenshot({ path: info.outputPath('choices.png') });
    await page.locator('#coverKind-solid').click();
    await expect(radios).toHaveCount(8);
    await expect(page.locator('#coverStack [aria-checked=true]')).toHaveCount(1);
    await page.locator('#coverKind-preset').click();
    await radios.last().click();
    await page.locator('#bookName').fill('먹 시험');
    await page.locator('#bookSave').click();
    await expect(page.locator('#notebookDialog')).toBeHidden();
    await page.reload();
    await expect(page.locator('#notesStrip button[data-book-id]').first()).toHaveClass(/zine4/);
  });
}
