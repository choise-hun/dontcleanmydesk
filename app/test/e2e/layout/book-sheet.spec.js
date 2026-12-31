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
  await paper('줄').click();
  await page.locator('#coverKind-image').click();
  await page.locator('#coverFile').dispatchEvent('cancel',{bubbles:true});
  await expect(page.locator('#nbDiscardWarn')).toHaveCount(0);
  await expect(nameField(page)).toHaveValue('여행');
  await page.locator('#coverKind-preset').click();
  await page.locator('#bookSave').click();
  await expect(cover(page,'여행')).toBeVisible();
  await page.reload();
  await edit(page,'여행').click();
  await expect(paper('줄')).toHaveAttribute('aria-checked','true');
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
    expect(box.width).toBe(Math.min(width-32,1000));
    expect(Math.abs(box.x*2+box.width-width)).toBeLessThan(1);
    for (const selected of [1,5,8]) {
      await radio(page,selected).click();
      await expect(radio(page,selected)).toHaveAttribute('aria-checked','true');
      await expect(page.locator('#bookSave')).toBeInViewport({ratio:1});
      await expect(page.locator('[data-align-group="dlgFoot:center-y"]')).toHaveCount(3);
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

async function storedBooks(page, changes) {
  return page.evaluate(changes => new Promise((resolve,reject) => {
    const open = indexedDB.open('collage-notes');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('books',changes ? 'readwrite' : 'readonly');
      const store = tx.objectStore('books');
      const read = store.getAll();
      read.onsuccess = () => {
        if (changes) for (const row of read.result) {
          if (!row.isDefault) store.put({...row,...changes[row.name]});
        }
      };
      tx.onabort = () => { db.close(); reject(tx.error); };
      tx.oncomplete = () => { db.close(); resolve(read.result.filter(b=>!b.isDefault)); };
    };
  }),changes);
}

test('R1 표지 읽기와 이름만 수정, 최근 한 권과 새로고침', async ({page}) => {
  await start(page);
  const values = ['zine-1','zine-2','zine-3','zine-4','future-1',null];
  const changes = {};
  for (const [i,coverPreset] of values.entries()) {
    const name = '겨울'+i;
    await create(page,name);
    changes[name] = {coverPreset,themeId:i%2 ? 'future-paper' : null};
  }
  await storedBooks(page,changes);
  await page.reload();
  for (const [i,name] of Object.keys(changes).entries()) {
    const b = cover(page,name);
    if (i<4) await expect(b).toHaveCSS('background-color',
      ['rgb(255, 255, 255)','rgb(217, 219, 221)','rgb(69, 74, 82)','rgb(23, 24, 26)'][i]);
    const color = await b.evaluate(el => getComputedStyle(el).backgroundColor);
    await expect(page.getByRole('radio',{name,exact:true}).locator('..').locator('i')).toHaveCSS('background-color',color);
    await edit(page,name).click();
    await expect(page.locator('#coverPreview')).toHaveCSS('background-color',color);
    await expect(page.locator('#coverStack [data-cover]')).toHaveCount(8);
    await expect(page.locator('#coverStack [data-cover^="zine-"]')).toHaveCount(0);
    if (i<4) await expect(page.locator('#bookEdition')).toContainText(['백지','콘크리트','슬레이트','먹'][i]);
    await nameField(page).fill(name+'호');
    await page.locator('#bookSave').click();
    await expect(sheet(page)).toBeHidden();
    expect((await storedBooks(page)).find(row=>row.name===name+'호')).toMatchObject(changes[name]);
  }
  await expect(page.getByText('최근에 열었음')).toHaveCount(0);
  for (const name of ['겨울0호','겨울3호']) {
    await cover(page,name).click();
    await expect(page.locator('#nbSpread')).toBeVisible();
    await page.getByRole('button',{name:'노트 목록으로'}).click();
    await expect(page.getByText('최근에 열었음')).toHaveCount(1);
    await expect(cover(page,name)).toContainText('최근에 열었음');
  }
  await page.emulateMedia({colorScheme:'dark'});
  await expect(cover(page,'겨울3호')).toContainText('최근에 열었음');
  await edit(page,'겨울3호').click();
  await page.locator('#bookDelete').click();
  await expect(covers(page)).toHaveCount(5);
  await page.locator('#itemUndoAction').click();
  await expect(covers(page)).toHaveCount(6);
  await expect(page.getByText('최근에 열었음')).toHaveCount(0);
  await cover(page,'겨울0호').click();
  await expect(page.locator('#nbSpread')).toBeVisible();
  await page.getByRole('button',{name:'노트 목록으로'}).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('최근에 열었음')).toHaveCount(1);
  await page.reload();
  await expect(covers(page)).toHaveCount(6);
  await expect(page.getByText('최근에 열었음')).toHaveCount(0);
});

test('R1 40자 제목과 최근 표시가 표지 안에 함께 들어간다', async ({ page }) => {
  const name = '서울산책'.repeat(10);
  await start(page);
  await create(page, name);
  const button = cover(page, name);
  await button.click();
  await page.getByRole('button', { name: '노트 목록으로' }).click();
  await expect(button).toContainText('최근에 열었음');
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 768, 1150, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const overflow = await button.evaluate(el => el.scrollHeight - el.clientHeight);
    expect(overflow, String(width)).toBeLessThanOrEqual(1);
  }
});

test.describe('R1 외부 글꼴 없이 첫 방문', () => {
  test.use({ serviceWorkers: 'block' });
  test('대체 서체에서도 최근 배지가 표지 밖으로 밀리지 않는다', async ({ page }) => {
    await page.route('**/*.woff2', route => route.abort());
    await page.setViewportSize({ width: 320, height: 844 });
    await start(page);
    for (const title of ['봄', '여름', '가을']) await create(page, title);
    const name = '늦은 겨울 이야기'.repeat(4);
    await create(page, name);
    const button = cover(page, name);
    await button.click();
    await page.getByRole('button', { name: '노트 목록으로' }).click();
    const badge = button.getByText('최근에 열었음');
    await expect(badge).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const edge = el => el.getBoundingClientRect().bottom;
    expect(await badge.evaluate(edge)).toBeLessThan(await button.evaluate(edge));
  });
});

test('R1 모드 전환과 취소는 원본을 건드리지 않고 이름만 바꿔도 사용자 표지 파일을 보존한다', async ({ page }) => {
  await start(page);
  await newBook(page).click();
  await nameField(page).fill('이미지 원본');
  await page.getByRole('radio', { name: '이미지', exact: true }).click();
  await page.locator('#coverFile').setInputFiles({
    name: 'cover.png', mimeType: 'image/png', buffer: await pngBuffer(page),
  });
  await expect(page.locator('#coverPreview img')).toHaveCount(1);
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
  await storedBooks(page, { '이미지 원본': { coverPreset: 'zine-3', themeId: null } });
  await page.reload();
  const image = covers(page).first().locator('img');
  const digest = () => image.evaluate(async img => {
    const bytes = await (await fetch(img.src)).arrayBuffer();
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))];
  });
  const hash = await digest();
  const [before] = await storedBooks(page);
  expect(before.coverLocalUri).toBeTruthy();
  await edit(page, before.name).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  expect(await storedBooks(page)).toEqual([before]);
  await edit(page, before.name).click();
  await nameField(page).fill('제목만 수정');
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
  await page.reload();
  await expect(cover(page, '제목만 수정')).toBeVisible();
  expect(await digest()).toEqual(hash);
  expect((await storedBooks(page))[0]).toMatchObject({
    id: before.id, coverLocalUri: before.coverLocalUri, coverPreset: 'zine-3', themeId: null,
  });
});

test('R2 발행 정보와 반응형 미리보기, 인쇄와 취소', async ({page}) => {
  await start(page);
  await newBook(page).click();
  await expect(page.locator('#bookSheetTitle')).toHaveText('새 노트');
  await expect(page.locator('#bookSave')).toHaveText('새 호 인쇄하기');
  await nameField(page).fill('겨울 산책');
  await radio(page, 6).click();
  await page.getByRole('radio',{name:'줄',exact:true}).click();
  for (const width of [320,...WIDTHS]) {
    await page.setViewportSize({width,height:844});
    const proof = page.locator('#coverPreview');
    await expect(proof).toContainText('겨울 산책');
    await expect(proof).toContainText('No.01');
    await expect(page.locator('#bookEdition')).toContainText('표지 기본 6 · 속지 줄');
    const a = await proof.boundingBox(), b = await page.locator('#bookFields').boundingBox();
    expect(a.width/a.height).toBeCloseTo(.75);
    if (width >= 960) {
      expect(a.width).toBe(320);
      expect(b.x-a.x-a.width).toBe(56);
    } else expect(b.y).toBeGreaterThan(a.y+a.height);
  }
  await page.locator('#bookSave').click();
  await edit(page,'겨울 산책').click();
  await expect(page.locator('#bookSheetTitle')).toHaveText('노트 편집');
  await expect(page.locator('#bookSave')).toHaveText('다시 인쇄하기');
  await page.locator('#bookCancel').click();
  await expect(sheet(page)).toBeHidden();
});

test('R2 이미지 준비 중 종류 전환·취소 후 늦은 요청을 버린다', async ({page}) => {
  await start(page);
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = file => file.name === 'late.png'
      ? new Promise(resolve => {
        window.finishLate = async () => {
          const bitmap = await decode(file);
          return new Promise(done => {
            const close = bitmap.close.bind(bitmap);
            bitmap.close = () => { close(); done(); };
            resolve(bitmap);
          });
        };
      })
      : decode(file);
  });
  const buffer = await pngBuffer(page);
  const pick = name => page.locator('#coverFile').setInputFiles({name,mimeType:'image/png',buffer});
  const image = page.locator('#coverPreview img');
  const late = async () => {
    await page.locator('#coverKind-image').click();
    await pick('late.png');
    await expect(page.locator('#bookSave')).toBeDisabled();
  };
  await newBook(page).click();
  await late();
  await page.locator('#coverKind-solid').click();
  await page.locator('#coverKind-image').click();
  await expect(page.locator('#bookSave')).toBeEnabled();
  await pick('current.png');
  await expect(image).toHaveCount(1);
  const current = await image.getAttribute('src');
  await page.evaluate(() => window.finishLate());
  await expect(image).toHaveAttribute('src',current);
  await late();
  await page.locator('#bookCancel').click();
  await page.locator('#nbDiscardWarn button').click();
  await newBook(page).click();
  await page.locator('#coverKind-image').click();
  await page.evaluate(() => window.finishLate());
  await expect(image).toHaveCount(0);
  await expect(page.locator('#coverPick')).toHaveText('이미지 고르기');
  await expect(covers(page)).toHaveCount(0);
});

test('R2 원격 표지 보존과 명시 제거', async ({page}) => {
  await start(page);
  await create(page,'원격');
  const initial = { coverPreset: 'zine-2', coverRemoteKey: 'remote-key', coverLocalUri: null, period: '봄'.repeat(80) };
  await storedBooks(page,{ 원격: initial });
  await page.reload();
  await edit(page,'원격').click();
  await expect(page.locator('#coverKind-image')).toHaveAttribute('aria-checked','true');
  await nameField(page).fill('보존');
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
  expect((await storedBooks(page))[0]).toMatchObject(initial);
  await edit(page,'보존').click();
  await page.locator('#coverKind-preset').click();
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
  expect((await storedBooks(page))[0]).toMatchObject({...initial,coverRemoteKey:null});
});

test('R2 20 MiB 초과 이미지는 디코딩 전에 거부하고 직전 선택을 유지한다', async ({ page }) => {
  await start(page);
  await newBook(page).click();
  await nameField(page).fill('용량');
  await page.locator('#coverKind-image').click();
  await page.locator('#coverFile').setInputFiles({name:'ok.png',mimeType:'image/png',buffer:await pngBuffer(page)});
  const image = page.locator('#coverPreview img');
  await expect(image).toHaveCount(1);
  const url = await image.getAttribute('src');
  await page.locator('#coverFile').evaluate(input => {
    window.decodeCount = 0;
    window.createImageBitmap = () => { window.decodeCount++; throw new Error('unexpected decode'); };
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(20*1024*1024+1)],'large.png',{type:'image/png'}));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await expect(page.locator('#bookSheetError')).toContainText('이미지를 불러오지 못했어요');
  expect(await page.evaluate(() => window.decodeCount)).toBe(0);
  await expect(image).toHaveAttribute('src',url);
  await expect(nameField(page)).toHaveValue('용량');
  await expect(page.locator('#bookSave')).toBeEnabled();
});

test('R2 펼침의 더 보기에서 편집하고 같은 노트로 돌아온다', async ({page}) => {
  await start(page);
  await create(page,'산책',4);
  await cover(page,'산책').click();
  await page.locator('#nbMoreBtn').click();
  await page.getByRole('menuitem',{name:'노트 정보·속지 변경'}).click();
  await expect(page.locator('#bookDelete')).toHaveCount(0);
  await expect(page.locator('#coverPreview')).toHaveClass(/preset4/);
  const url = page.url();
  await nameField(page).fill('저녁 산책');
  await page.locator('#bookSave').click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('h1[data-align-group="nbHead:center-y"]')).toHaveText('저녁 산책');
  expect(page.url()).toBe(url);
  await page.getByRole('button',{name:'노트 목록으로'}).click();
  await expect(cover(page,'저녁 산책')).toHaveClass(/preset4/);
});

test('R2 표지 팔레트 9색이 양 모드의 선택·미리보기·책장·칩에 일치한다', async ({page}) => {
  await start(page);
  const common = ['#D8D6C9','#CDCDCB','#303236','#EF8E01','#E65416','#FA2D1A','#0032AC','#015551'];
  for (const kind of ['preset','solid']) {
    await newBook(page).click();
    await page.locator('#coverKind-'+kind).click();
    const colors = common.map((hex,i) => kind === 'solid' && i === 3 ? '#1E223D' : hex);
    const rgb = colors.map(hex => 'rgb('+hex.slice(1).match(/../g).map(n=>parseInt(n,16)).join(', ')+')');
    const swatches = page.locator('#coverStack button');
    for (const colorScheme of ['light','dark']) {
      await page.emulateMedia({colorScheme});
      expect(await swatches.evaluateAll(els => els.map(el => getComputedStyle(el,'::after').backgroundColor))).toEqual(rgb);
      for (const i of [0,1,2,4,5,6,7,3]) {
        await swatches.nth(i).click();
        await expect(page.locator('#coverPreview')).toHaveCSS('background-color',rgb[i]);
      }
    }
    await nameField(page).fill(kind);
    await page.locator('#bookSave').click();
    await expect(sheet(page)).toBeHidden();
    await page.reload();
    for (const colorScheme of ['dark','light']) {
      await page.emulateMedia({colorScheme});
      await expect(cover(page,kind)).toHaveCSS('background-color',rgb[3]);
      await expect(page.getByRole('radio',{name:kind,exact:true}).locator('..').locator('i')).toHaveCSS('background-color',rgb[3]);
    }
  }
});
