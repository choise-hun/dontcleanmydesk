'use strict';

const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const home = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const covers = (page) => page.locator('#shelfList li > button[data-book-id]');
const cover = (page, name) => page.getByRole('button', { name, exact: true });
const edit = (page, name) => cover(page, `${name} 편집`);
const rows = (page) => page.locator('#memoList > li');
const nameField = (page) => page.locator('#bookName');
const sheet = (page) => page.locator('#bookSheet');
const radio = (page, n) => page.getByRole('radio', { name: `기본 표지 ${n}` });
const newBook = (page) => page.locator('#homeNewBook');

async function start(page) {
  await page.goto(home);
  await expect(covers(page)).toHaveCount(1);
}

async function create(page, name, preset) {
  await newBook(page).click();
  await nameField(page).fill(name);
  if (preset) await radio(page, preset).click();
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
}

async function save(page, content) {
  const input = page.locator('#quickInput');
  await input.fill(content);
  await page.locator('#quickDone').click();
  await expect(input).toHaveValue('');
}

test('E-09 새 노트의 표지와 최근순이 새로고침 뒤에도 유지된다', async ({ page }) => {
  await start(page);
  await create(page, '여행', 5);
  await expect(newBook(page)).toBeFocused();
  await expect(covers(page)).toHaveCount(2);
  await expect(covers(page).first()).toHaveText('여행');
  await expect(covers(page).first()).toHaveClass(/preset5/);
  await page.reload();
  await expect(covers(page)).toHaveCount(2);
  await expect(covers(page).first()).toHaveText('여행');
  await expect(covers(page).first()).toHaveClass(/preset5/);
});

test('E-10 표지를 탭하면 콜라주로 이동하고 그 안의 빠른 작성이 해당 노트에 저장된다', async ({ page }) => {
  await start(page);
  await create(page, '여행');
  await save(page, '기본 노트 메모');
  await expect(covers(page).first()).toHaveText('첫 노트');
  const tripId = await cover(page, '여행').getAttribute('data-book-id');
  await cover(page, '여행').click();
  await expect(page).toHaveURL(new RegExp(`/book/${tripId}$`));
  await expect(page.locator('#book-collage canvas')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('첫 조각을 끼워 보세요')).toBeVisible();
  await page.getByRole('button', { name: '메모 추가' }).click();
  await expect(page.locator('#bookQuick')).toBeVisible();
  await page.locator('#bookQuick textarea').fill('바다');
  await page.locator('#bookQuick button[type="submit"]').click();
  await expect(page.locator('#bookQuick')).toBeHidden();
  await page.getByRole('button', { name: '홈으로' }).click();
  await expect(page).toHaveURL(home + '/');
  await expect(covers(page).first()).toHaveText('여행');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first().locator('p').nth(0)).toHaveText('바다');
  await expect(rows(page).first().locator('p').nth(1)).toHaveText('여행 · 오늘');
  await page.reload();
  await expect(rows(page)).toHaveCount(2);
});

test('E-11 기본 노트 편집은 메모와 표지에 반영되고 삭제 버튼은 숨긴다', async ({ page }) => {
  await start(page);
  await save(page, '생각');
  await edit(page, '첫 노트').click();
  await expect(nameField(page)).toHaveValue('첫 노트');
  await expect(page.locator('#bookDelete')).toHaveCount(0);
  await nameField(page).fill('일상');
  await radio(page, 2).click();
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
  await expect(edit(page, '일상')).toBeFocused();
  await expect(covers(page).first()).toHaveText('일상');
  await expect(covers(page).first()).toHaveClass(/preset2/);
  await expect(rows(page).first().locator('p').nth(1)).toHaveText('일상 · 오늘');
});

for (const mode of ['move', 'delete']) {
  test(`E-12 노트 삭제 ${mode} 결과가 새로고침 뒤에도 유지된다`, async ({ page }) => {
    await start(page);
    await create(page, '여행');
    for (const text of ['바다', '산']) {
      await save(page, text);
      await rows(page).first().getByRole('button').click();
      await expect(page.locator('#memoEditor')).toBeVisible();
      await page.locator('#editorBook').selectOption({ label: '여행' });
      await page.locator('#editorBack').click();
      await expect(page.locator('#memoEditor')).toBeHidden();
    }
    await edit(page, '여행').click();
    await page.locator('#bookDelete').click();
    await expect(sheet(page)).toContainText('이 노트의 메모 2개를 어떻게 할까요?');
    await expect(page.locator('#bookDeleteMove')).toBeFocused();
    await page.locator('#bookDeleteCancel').click();
    await expect(page.locator('#bookDelete')).toBeFocused();
    await page.locator('#bookDelete').click();
    await page.locator(mode === 'move' ? '#bookDeleteMove' : '#bookDeleteAll').click();
    await expect(sheet(page)).toBeHidden();
    await expect(newBook(page)).toBeFocused();
    await page.reload();
    await expect(covers(page)).toHaveCount(1);
    await expect(covers(page).first()).toHaveText('첫 노트');
    if (mode === 'move') {
      await expect(rows(page)).toHaveCount(2);
      await expect(rows(page).locator('p:nth-child(2)')).toHaveText(['첫 노트 · 오늘', '첫 노트 · 오늘']);
    } else {
      await expect(page.locator('#memoEmpty')).toBeVisible();
    }
  });
}

test('E-13 시트 모달·키보드·이름 검증·포커스 복귀', async ({ page }) => {
  await start(page);
  await newBook(page).click();
  await expect(sheet(page)).toHaveJSProperty('open', true);
  expect(await sheet(page).evaluate((dialog) => dialog.matches(':modal'))).toBe(true);
  await expect(nameField(page)).toBeFocused();
  await nameField(page).press('Enter');
  await expect(page.locator('#bookNameError')).toHaveText('노트 이름을 입력해 주세요.');
  await expect(nameField(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(nameField(page)).toBeFocused();
  await radio(page, 2).focus();
  await page.keyboard.press('ArrowRight');
  await expect(radio(page, 3)).toBeFocused();
  await expect(radio(page, 3)).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#coverStack [tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await expect(newBook(page)).toBeFocused();
  await expect(covers(page)).toHaveCount(1);
});

test('E-14 용량 초과 시 이름과 선택 표지를 보존한다', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'books') throw new DOMException('Full', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  await newBook(page).click();
  await nameField(page).fill('여행');
  await radio(page, 5).click();
  await page.locator('#bookSave').click();
  await expect(page.locator('#bookSheetError')).toHaveText('저장 공간이 부족해 노트를 저장하지 못했어요.');
  await expect(sheet(page)).toBeVisible();
  await expect(nameField(page)).toHaveValue('여행');
  await expect(radio(page, 5)).toHaveAttribute('aria-checked', 'true');
  await expect(covers(page)).toHaveCount(1);
});

for (const [width, colorScheme] of [...[320, ...WIDTHS].map((width) => [width, 'light']), [390, 'dark']]) {
  test(`E-15 시트 배치 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await start(page);
    await newBook(page).click();
    const box = await sheet(page).boundingBox();
    expect(box.width).toBe(Math.min(width, 480));
    expect(Math.abs(box.x - (width - box.x - box.width))).toBeLessThanOrEqual(1);
    const stack = page.locator('#coverStack');
    for (const selected of [1, 4, 8]) {
      await radio(page, selected).click();
      await expect(radio(page, selected)).toHaveAttribute('aria-checked', 'true');
      const cards = await stack.evaluate((element) => {
        const left = element.getBoundingClientRect().left - element.scrollLeft;
        return Array.from(element.children, (card) => {
          const box = card.getBoundingClientRect();
          return {
            z: Number(getComputedStyle(card).zIndex),
            width: box.width, height: box.height,
            fits: box.left >= left - 1 && box.right <= left + element.scrollWidth + 1,
          };
        });
      });
      expect(cards[selected - 1].z).toBe(20);
      expect(cards.filter(({ z }) => z === 20)).toHaveLength(1);
      expect(cards.every(({ fits, width, height }) => fits && Math.min(width, height) >= 44)).toBe(true);
      const { fails, warns } = await checkLayout(page, { width });
      expect(process.env.LAYOUT_STRICT === '1' ? [...fails, ...warns] : fails).toEqual([]);
      if (process.env.LAYOUT_SHOTS === '1' && selected !== 4) {
        await page.screenshot({
          path: path.join('test-results', 'layout-shots', `book-sheet-${width}-${colorScheme}-${selected}.png`),
        });
      }
    }
    if (process.env.LAYOUT_SHOTS === '1') {
      await page.keyboard.press('Escape');
      await create(page, '여행');
      await edit(page, '여행').click();
      await page.locator('#bookDelete').click();
      await expect(page.locator('#bookDeleteMove')).toBeFocused();
      await page.screenshot({
        path: path.join('test-results', 'layout-shots', `book-sheet-${width}-${colorScheme}-confirm.png`),
      });
    }
  });
}

async function pngBuffer(page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 80;
    canvas.height = 40;
    const context = canvas.getContext('2d');
    context.fillStyle = '#6a8';
    context.fillRect(0, 0, 80, 40);
    context.fillStyle = '#c33';
    context.fillRect(25, 0, 30, 40);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(base64, 'base64');
}

test('E-36 단색·기본·이미지 표지를 고르고 3:4 이미지가 책장과 새로고침 뒤에 유지된다', async ({ page }) => {
  await start(page);
  await newBook(page).click();
  const kind = (label) => page.getByRole('radio', { name: label, exact: true });
  await expect(kind('기본')).toHaveAttribute('aria-checked', 'true');
  await kind('단색').click();
  await expect(page.getByRole('radio', { name: '단색 표지 3' })).toBeVisible();
  await page.getByRole('radio', { name: '단색 표지 3' }).click();
  await kind('이미지').click();
  await expect(page.locator('#coverPick')).toHaveText('이미지 고르기');
  await expect(page.locator('#coverStack')).toHaveCount(0);
  await nameField(page).fill('사진첩');
  await page.locator('#bookSave').click();
  await expect(page.locator('#bookSheetError')).toHaveText('표지로 쓸 이미지를 골라 주세요.');
  await page.locator('#coverFile').setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: await pngBuffer(page) });
  await expect(page.locator('#coverPreview img')).toHaveCount(1);
  await expect(page.locator('#coverPick')).toHaveText('다른 이미지');
  const ratio = await page.locator('#coverPreview img').evaluate((img) => img.naturalWidth / img.naturalHeight);
  expect(ratio).toBeCloseTo(0.75, 1);
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
  const shelfImage = covers(page).first().locator('img');
  await expect(shelfImage).toHaveCount(1);
  await page.reload();
  await expect(covers(page).first().locator('img')).toHaveCount(1);
  await edit(page, '사진첩').click();
  await expect(kind('이미지')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#coverPreview img')).toHaveCount(1);
  await kind('단색').click();
  await expect(page.getByRole('radio', { name: '단색 표지 3' })).toHaveAttribute('aria-checked', 'true');
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
  await expect(covers(page).first().locator('img')).toHaveCount(0);
  await expect(covers(page).first()).toHaveClass(/solid3/);
});

for (const width of [320, ...WIDTHS]) {
  test(`E-37 표지 스택 ${width}px 스크롤바 없음, 끝에서 화살표가 사라지고 이동한다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await start(page);
    await newBook(page).click();
    const stack = page.locator('#coverStack');
    expect(await stack.evaluate((el) => el.offsetHeight - el.clientHeight)).toBe(0);
    expect(await stack.evaluate((el) => getComputedStyle(el).scrollbarWidth)).toBe('none');
    await radio(page, 1).click();
    await expect(page.locator('#coverPrev')).toHaveCount(0);
    const checked = (n) => expect(radio(page, n)).toHaveAttribute('aria-checked', 'true');
    await page.locator('#coverNext').click();
    await checked(2);
    await expect(page.locator('#coverPrev')).toBeVisible();
    await radio(page, 2).focus();
    await page.keyboard.press('ArrowRight');
    await checked(3);
    await radio(page, 8).click();
    await expect(page.locator('#coverNext')).toHaveCount(0);
    await page.locator('#coverPrev').click();
    await checked(7);
  });
}

test('E-38 시기 설명 토글은 값을 유지·저장하고 값이 있으면 열린 채 시작한다', async ({ page }) => {
  await start(page);
  await newBook(page).click();
  const toggle = page.locator('#bookPeriodToggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#bookPeriod')).toBeHidden();
  await toggle.click();
  await page.locator('#bookPeriod').fill('11월의 산책');
  await toggle.click();
  await expect(page.locator('#bookPeriod')).toBeHidden();
  await toggle.click();
  await expect(page.locator('#bookPeriod')).toHaveValue('11월의 산책');
  await toggle.click();
  await nameField(page).fill('산책');
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
  await edit(page, '산책').click();
  await expect(page.locator('#bookPeriodToggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#bookPeriod')).toHaveValue('11월의 산책');
});
