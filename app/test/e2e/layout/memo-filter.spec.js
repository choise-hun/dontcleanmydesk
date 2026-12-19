'use strict';

const path = require('node:path');
const { expect, test } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const dialog = (page) => page.locator('dialog#allMemosDialog');
const list = (page) => page.locator('#allMemoList > li');
const toggle = (page) => page.locator('#allMemosFilterBtn');
const bar = (page) => page.locator('#allFilterBar');
const search = (page) => page.locator('#allSearch');
const badge = (page) => page.locator('#allFilterCount');
const chip = (page, name) => bar(page).getByRole('button', { name, exact: true });

async function start(page) {
  await page.goto(HOME);
  await expect(page.locator('#memoEmpty')).toBeVisible();
}

async function save(page, value) {
  await page.locator('#typingInput').fill(value);
  await page.locator('#typingSaveBtn').click();
  await expect(page.locator('#typingInput')).toHaveValue('');
}

async function addTags(page, title, tags) {
  await page.getByRole('button', { name: `${title} 열기` }).first().click();
  const input = page.getByRole('textbox', { name: '태그 추가' });
  for (const tag of tags) {
    await input.fill(tag);
    await input.press('Enter');
  }
  await page.locator('#editorSave').click();
  await expect(page.locator('#memoDialog')).toBeHidden();
}

/** 글 4개 + 링크 1개 + 동영상 링크 1개. 태그: 사과→여행, 바나나→생활 */
async function seed(page) {
  await start(page);
  await save(page, '사과 메모');
  await addTags(page, '사과 메모', ['여행']);
  await save(page, '바나나 메모');
  await addTags(page, '바나나 메모', ['생활']);
  await save(page, '수박 메모');
  await save(page, '포도 메모');
  await save(page, 'https://example.com/article');
  await save(page, 'https://youtu.be/abc');
}

async function openAll(page) {
  await page.locator('#openAllRecentBtn').click();
  await expect(dialog(page)).toBeVisible();
  await expect(list(page)).toHaveCount(6);
}

test('E-6-01 돋보기로 펼쳐 검색하고 접어도 조건과 개수가 남는다', async ({ page }) => {
  await seed(page);
  await openAll(page);
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator('#allMemosClose')).toBeFocused();
  await expect(toggle(page)).toHaveAccessibleName('검색·필터');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');

  await toggle(page).click();
  await expect(search(page)).toBeFocused();
  await search(page).fill('바나나');
  await expect(list(page)).toHaveCount(1);
  await expect(page.locator('#allFilterStatus')).toHaveText('1개 찾음');
  await expect(badge(page)).toHaveText('1');

  await toggle(page).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(list(page)).toHaveCount(1);
  await expect(toggle(page)).toHaveAccessibleName('검색·필터, 1개 적용');
  await toggle(page).click();
  await expect(search(page)).toHaveValue('바나나');

  await page.locator('#allSearchClear').click();
  await expect(search(page)).toBeFocused();
  await expect(list(page)).toHaveCount(6);
  await expect(badge(page)).toHaveCount(0);
});

test('E-6-02 태그·유형을 여러 개 고르고 전체로 푼다', async ({ page }) => {
  await seed(page);
  await openAll(page);
  await toggle(page).click();
  await chip(page, '#여행').click();
  await expect(list(page)).toHaveCount(1);
  await chip(page, '#생활').click();
  await expect(list(page)).toHaveCount(2);
  await expect(chip(page, '#여행')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, '#생활')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, '전체')).toHaveAttribute('aria-pressed', 'false');
  await expect(badge(page)).toHaveText('2');
  await chip(page, '링크').click();
  await expect(list(page)).toHaveCount(0);

  // 칩은 검색 지연을 기다리지 않는다(FR-TAG-04)
  const afterTwoFrames = await page.evaluate(async () => {
    [...document.querySelectorAll('#allFilterBar button')].find((b) => b.textContent === '전체').click();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return document.querySelectorAll('#allMemoList > li').length;
  });
  expect(afterTwoFrames).toBe(6);
  await expect(chip(page, '전체')).toHaveAttribute('aria-pressed', 'true');
  await chip(page, '링크').click();
  await expect(list(page)).toHaveCount(2);
  await chip(page, '동영상').click();
  await expect(list(page)).toHaveCount(2);
});

test('E-6-03 지운 뒤에는 예약된 옛 검색어가 목록을 거르지 않는다', async ({ page }) => {
  // 지연 타이머를 직접 흘려 보내 타이밍에 기대지 않는다
  await page.clock.install();
  await seed(page);
  await openAll(page);
  await toggle(page).click();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60000));

  const type = (value) => page.evaluate((next) => {
    const input = document.querySelector('#allSearch');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, next);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  const record = () => page.evaluate(() => {
    window.__counts = [];
    window.__observer?.disconnect();
    window.__observer = new MutationObserver(() => window.__counts.push(document.querySelectorAll('#allMemoList > li').length));
    window.__observer.observe(document.querySelector('#allMemosDialog'), { childList: true, subtree: true });
  });
  const counts = () => page.evaluate(() => window.__counts);

  // ① 적용 전에 지운다
  await record();
  await type('사과');
  await page.locator('#allSearchClear').click();
  await page.clock.runFor(400);
  expect((await counts()).filter((n) => n !== 6)).toEqual([]);

  // ② 적용된 뒤 지우고 곧바로 다른 말을 친다
  await type('사과');
  await page.clock.runFor(200);
  await expect(list(page)).toHaveCount(1);
  await page.locator('#allSearchClear').click();
  await expect(list(page)).toHaveCount(6);
  await record();
  await type('메모');
  await page.clock.runFor(50);
  await expect(list(page)).toHaveCount(6);
  await page.clock.runFor(200);
  await expect(list(page)).toHaveCount(4);
  expect((await counts()).filter((n) => n !== 6 && n !== 4)).toEqual([]);
});

test('E-6-04 결과 0개에서 조건 지우기, Esc, 다시 열기', async ({ page }) => {
  await seed(page);
  await openAll(page);
  await toggle(page).click();
  await search(page).fill('없는말');
  await expect(dialog(page)).toContainText('조건에 맞는 메모가 없어요.');
  await page.locator('#allFilterClear').click();
  await expect(search(page)).toBeFocused();
  await expect(list(page)).toHaveCount(6);

  await search(page).fill('없는말');
  await expect(list(page)).toHaveCount(0);
  await toggle(page).click();
  await page.locator('#allFilterClear').click();
  await expect(toggle(page)).toBeFocused();
  await expect(list(page)).toHaveCount(6);

  await toggle(page).click();
  await search(page).fill('바나나');
  await expect(list(page)).toHaveCount(1);
  await search(page).press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('#openAllRecentBtn')).toBeFocused();
  await openAll(page);
  await expect(bar(page)).toHaveCount(0);
  await expect(badge(page)).toHaveCount(0);
});

for (const width of WIDTHS) {
  for (const colorScheme of ['light', 'dark']) {
    test(`E-6-05 전체 메모 검색·필터 배치 ${width} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 768 ? 600 : 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await seed(page);
      await addTags(page, '수박 메모', ['아주긴태그이름은말줄임표로줄여서보여줘야한다', '운동', '영화', '음악', '사진', '일기', '구상', '구매', '업무', '독서']);
      await openAll(page);
      async function inspect(name) {
        const result = await checkLayout(page, { width });
        expect([...result.fails, ...result.warns]).toEqual([]);
        if (process.env.LAYOUT_SHOTS === '1') {
          await page.screenshot({ path: path.join('test-results', 'layout-shots', `wp6-1-${name}-${width}-${colorScheme}.png`) });
        }
      }
      const height = async () => (await dialog(page).boundingBox()).height;
      const before = await height();
      await inspect('closed');
      await toggle(page).click();
      await inspect('open');

      const back = bar(page).getByRole('button', { name: '이전 필터 보기' });
      const forward = bar(page).getByRole('button', { name: '다음 필터 보기' });
      await expect(back).toHaveCount(0);
      await forward.click();
      await expect(back).toBeVisible();
      for (let step = 0; step < 30 && await forward.count(); step++) await forward.click();
      await expect(forward).toHaveCount(0);
      await inspect('rail-end');
      await back.click();
      await expect(forward).toBeVisible();

      await search(page).fill('바나나');
      await expect(list(page)).toHaveCount(1);
      expect(await height()).toBe(before);
      await inspect('filtered');
      await search(page).fill('없는말');
      await expect(list(page)).toHaveCount(0);
      expect(await height()).toBe(before);
      await inspect('empty');
    });
  }
}

test('D7 마지막 태그를 없앤 뒤 같은 이름을 다시 붙여도 해제된 조건은 돌아오지 않는다', async ({ page }) => {
  await seed(page);
  await openAll(page);
  await toggle(page).click();
  await chip(page, '#여행').click();
  await expect(list(page)).toHaveCount(1);
  await list(page).first().locator('button').click();
  await page.getByRole('button', { name: '여행 태그 제거' }).click();
  await page.locator('#editorSave').click();
  await expect(chip(page, '#여행')).toHaveCount(0);
  await expect(list(page)).toHaveCount(6);
  await addTags(page, '바나나 메모', ['여행']);
  await expect(chip(page, '#여행')).toHaveAttribute('aria-pressed', 'false');
  await expect(list(page)).toHaveCount(6);
  await expect(badge(page)).toHaveCount(0);
});
