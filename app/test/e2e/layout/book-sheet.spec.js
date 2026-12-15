'use strict';

const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const home = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const covers = (page) => page.locator('#notesStrip li > button[data-book-id]');
const cover = (page, name) => page.getByRole('button', { name, exact: true });
const edit = (page, name) => cover(page, `${name} 편집`);
const rows = (page) => page.locator('#memoList > li');
const nameField = (page) => page.locator('#bookName');
const sheet = (page) => page.locator('#notebookDialog');
const radio = (page, n) => page.getByRole('radio', { name: `기본 표지 ${n}` });
const newBook = (page) => page.locator('#homeAddNbBtn');

async function start(page) {
  await page.goto(home);
  await expect(page.locator('#notesStrip')).toBeVisible();
}

async function create(page, name, preset) {
  await newBook(page).click();
  await nameField(page).fill(name);
  if (preset) await radio(page, preset).click();
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
}

async function save(page, content) {
  const input = page.locator('#typingInput');
  await input.fill(content);
  await page.locator('#typingSaveBtn').click();
  await expect(input).toHaveValue('');
}

test('E-09 새 노트의 표지와 최근순이 새로고침 뒤에도 유지된다', async ({ page }) => {
  await start(page);
  await create(page, '여행', 5);
  await expect(newBook(page)).toBeFocused();
  await expect(covers(page)).toHaveCount(1);
  await expect(covers(page).first()).toContainText('여행');
  await expect(covers(page).first()).toHaveClass(/preset5/);
  await page.reload();
  await expect(covers(page)).toHaveCount(1);
  await expect(covers(page).first()).toContainText('여행');
  await expect(covers(page).first()).toHaveClass(/preset5/);
});

test('E-10 표지를 탭하면 콜라주로 이동하고 그 안의 빠른 작성이 해당 노트에 저장된다', async ({ page }) => {
  await start(page);
  await create(page, '여행');
  await save(page, '기본 노트 메모');
  await expect(covers(page).first()).toContainText('여행');
  const tripId = await cover(page, '여행').getAttribute('data-book-id');
  await cover(page, '여행').click();
  await expect(page).toHaveURL(new RegExp(`/book/${tripId}$`));
  await expect(page.locator('#nbSpread')).toBeVisible();
  await expect(page.getByText('이 노트에 아직 끼워둔 조각이 없어요. + 버튼으로 첫 조각을 붙여보세요.')).toBeVisible();
  await page.locator('#nbQuickAddBtn').click();
  await expect(page.locator('#nbComposeDialog')).toBeVisible();
  await page.locator('#nbComposeDialog #typingInput').fill('바다');
  await page.locator('#nbComposeDialog #typingSaveBtn').click();
  await expect(page.locator('#nbComposeDialog')).toBeHidden();
  await page.getByRole('button', { name: '노트 목록으로' }).click();
  await expect(page).toHaveURL(home + '/');
  await expect(covers(page).first()).toContainText('여행');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first().locator('p').nth(0)).toHaveText('바다');
  await expect(rows(page).first()).toHaveAttribute('data-book-id',tripId);
  await page.reload();
  await expect(rows(page)).toHaveCount(2);
});

test('E-11 사용자 노트 편집과 기본 노트 보호', async ({ page }) => {
  await start(page);
  await expect(edit(page,'첫 노트')).toHaveCount(0);
  await create(page,'여행');
  await edit(page,'여행').click();
  await nameField(page).fill('일상');
  await radio(page,2).click();
  await page.locator('#bookSave').click();
  await expect(edit(page,'일상')).toBeFocused();
  await expect(covers(page).first()).toHaveClass(/preset2/);
});

test('E-12 삭제할 때 책상 위로 이동하고 되돌리면 소속도 복원', async ({page}) => {
  await start(page);
  await create(page,'여행');
  await page.getByRole('radio',{name:'여행'}).click();
  await save(page,'바다');
  const id = await covers(page).first().getAttribute('data-book-id');
  await edit(page,'여행').click();
  await page.locator('#bookDelete').click();
  await expect(covers(page)).toHaveCount(0);
  await expect(rows(page)).toHaveAttribute('data-desk','true');
  await page.locator('#itemUndoAction').click();
  await expect(covers(page)).toHaveCount(1);
  await page.reload();
  await expect(rows(page)).toHaveAttribute('data-book-id',id);
  await edit(page,'여행').click();
  await page.locator('#bookDelete').click();
  await expect(covers(page)).toHaveCount(0);
  await page.reload();
  await expect(rows(page)).toHaveAttribute('data-desk','true');
});

test('E-5R-03 속지 저장·수정과 Esc 버림 보호', async ({ page }) => {
  await start(page);
  await newBook(page).click();
  const paper = name => page.getByRole('radio',{name, exact:true});
  await expect(paper('모눈')).toHaveAttribute('aria-checked','true');
  await nameField(page).fill('여행');
  await paper('줄노트').click();
  await page.locator('#coverKind-image').click();
  await page.locator('#coverFile').dispatchEvent('cancel',{bubbles:true});
  await expect(page.locator('#nbDiscardWarn')).toHaveCount(0);
  await expect(nameField(page)).toHaveValue('여행');
  await page.locator('#coverKind-preset').click();
  await page.locator('#bookSave').click();
  await expect(cover(page,'여행')).toBeVisible();
  await page.reload();
  await edit(page,'여행').click();
  await expect(paper('줄노트')).toHaveAttribute('aria-checked','true');
  await paper('무지').click();
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
  await page.reload();
  await edit(page,'여행').click();
  await expect(paper('무지')).toHaveAttribute('aria-checked','true');
  await page.keyboard.press('Escape');
  await newBook(page).click();
  await paper('무지').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#nbDiscardWarn')).toBeVisible();
  await page.getByText('버리기',{exact:true}).click();
  await expect(newBook(page)).toBeFocused();
});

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
  await page.locator('#nbDiscardWarn button').click();
  await expect(sheet(page)).toBeHidden();
  await expect(newBook(page)).toBeFocused();
  await expect(covers(page)).toHaveCount(0);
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
  await expect(covers(page)).toHaveCount(0);
});

for (const width of [320,...WIDTHS]) for (const colorScheme of ['light','dark']) {
  test(`E-15 모달 배치 ${width}px ${colorScheme}`,async ({page})=>{
    await page.setViewportSize({width,height:width===768?600:900});
    await page.emulateMedia({colorScheme});
    await start(page);
    await create(page,'산책');
    await edit(page,'산책').click();
    const box = await sheet(page).boundingBox();
    expect(box.width).toBe(Math.min(width-32,420));
    expect(Math.abs(box.x*2+box.width-width)).toBeLessThan(1);
    for (const selected of [1,5,8]) {
      await radio(page,selected).click();
      await expect(radio(page,selected)).toHaveAttribute('aria-checked','true');
      await expect(page.locator('#bookSave')).toBeInViewport({ratio:1});
      await expect(page.locator('[data-align-group="dlgFoot:center-y"]')).toHaveCount(2);
      const {fails,warns}=await checkLayout(page,{width});
      expect(process.env.LAYOUT_STRICT==='1'?[...fails,...warns]:fails).toEqual([]);
    }
    if(process.env.LAYOUT_SHOTS==='1') await page.screenshot({path:path.join('test-results','layout-shots',`book-${width}-${colorScheme}.png`)});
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

for (const width of [320,...WIDTHS]) {
  test(`E-37 평면 스와치 터치 영역과 키보드 이동 ${width}`,async ({page})=>{
    await page.setViewportSize({width,height:900});
    await start(page);
    await newBook(page).click();
    await radio(page,1).focus();
    for(let i=1;i<=8;i++){
      const card=radio(page,i);
      await expect(card).toBeFocused();
      await expect(card).toHaveCSS('transform','none');
      const box=await card.boundingBox();
      expect(Math.min(box.width,box.height)).toBeGreaterThanOrEqual(44);
      await card.press('ArrowRight');
    }
    await expect(page.locator('#coverStack')).toHaveCSS('scrollbar-width','none');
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
