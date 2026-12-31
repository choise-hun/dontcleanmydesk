'use strict';

const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const input = (page) => page.locator('#typingInput');
const rows = (page) => page.locator('#memoList > li');
const empty = (page) => page.locator('#memoEmpty');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function start(page) {
  await page.goto(HOME);
  await expect(empty(page)).toBeVisible();
}

async function save(page, text) {
  await input(page).fill(text);
  await page.locator('#typingSaveBtn').click();
  await expect(input(page)).toHaveValue('');
}

test('E-01 저장, 포커스, 새로고침 유지', async ({ page }) => {
  await start(page);
  await expect(input(page)).toBeFocused();
  await page.evaluate(() => {
    document.querySelector('#typingSaveBtn').addEventListener('click', () => {
      const start = performance.now();
      const observer = new MutationObserver(() => {
        if (!document.querySelector('#memoList > li')) return;
        window.memoSaveDuration = performance.now() - start;
        observer.disconnect();
      });
      observer.observe(document.querySelector('#recentSection'), { childList: true, subtree: true });
    }, { once: true, capture: true });
  });
  await save(page, '첫 생각');
  const row = rows(page).first();
  await expect(row.locator('p').nth(0)).toHaveText('첫 생각');
  await expect(row.locator('p').nth(1)).toHaveText('방금');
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
    document.querySelector('#typingInput').addEventListener('keydown', (event) => {
      window.memoImeEnter = { key: event.key, isComposing: event.isComposing };
    }, { once: true, capture: true });
  });
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.memoImeEnter)).toEqual({ key: 'Enter', isComposing: true });
  await expect(empty(page)).toBeVisible();
  await expect(page.locator('#typingForm')).toHaveAttribute('aria-busy', 'false');
  // CDP 조합 확정은 환경마다 값이 달라 초안을 알려진 값으로 되돌린 뒤 이어 간다.
  await input(page).fill('한');
  const blocked = await input(page).evaluate((field) => !field.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Enter', keyCode: 229, ctrlKey: true, bubbles: true, cancelable: true,
  })));
  expect(blocked).toBe(true);
  await expect(page.locator('#typingForm')).toHaveAttribute('aria-busy', 'false');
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
  await page.locator('#typingSaveBtn').evaluate((button) => {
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
  await page.locator('#typingSaveBtn').click();
  await expect(page.locator('#quickError')).toHaveText('저장 공간이 부족해 저장하지 못했어요.');
  await expect(input(page)).toHaveValue('지워지면 안 되는 메모');
  await expect(input(page)).toBeFocused();
  await expect(empty(page)).toBeVisible();
});

test('E-07 구 화면 메뉴·주소 제거와 메뉴 키보드 조작', async ({ page }) => {
  await start(page);
  expect(await page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name)))
    .not.toContain('messy-room');
  const menu = page.locator('#homeMoreBtn');
  await menu.focus();
  await menu.press('Space');
  const settings = page.getByRole('menuitem', { name: '설정' });
  await expect(page.getByRole('menuitem').first()).toBeFocused();
  await expect(page.getByRole('menuitem')).toHaveText(['새 노트 만들기', '설정']);
  await settings.focus();
  await settings.press('Escape');
  await expect(menu).toBeFocused();
  await menu.press('Enter');
  await settings.press('Enter');
  await expect(page).toHaveURL(HOME + '/settings');
  // 옛 주소로 들어와도 구 화면이 뜨거나 구 저장소가 만들어지지 않는다.
  for (const old of ['/legacy', '/desk', '/list', '/legacy-settings']) {
    await page.goto(HOME + old);
    await expect(page.getByText('Unmatched Route')).toBeVisible();
    await expect(page.getByLabel('서랍 열어보기')).toHaveCount(0);
  }
  expect(await page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name)))
    .not.toContain('messy-room');
});

for (const width of [320, ...WIDTHS]) {
  for (const state of ['empty', 'five', 'tools', 'chips', 'error', 'shelf', 'dark', 'shelf-dark']) {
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
        // 긴 파일명은 첨부 스트립 안에서만 말줄임한다.
        await page.locator('#quickFile').setInputFiles([
          { name: '아주 긴 파일 이름 '.repeat(6) + '.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') },
          { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') },
        ]);
        await expect(page.locator('#quickAttachments > li')).toHaveCount(2);
        await input(page).focus();
        await expect(page.locator('#quickTools')).toBeVisible();
        await expect(page.locator('#typingSaveBtn')).toBeEnabled();
      }
      if (state === 'five' || state === 'dark') {
        for (const text of ['첫 줄', '둘째 줄', '긴 메모 '.repeat(48), '넷째 줄', '다섯째 줄']) await save(page, text);
        await expect(rows(page)).toHaveCount(4);
      }
      if (state.startsWith('shelf')) {
        const longName = '가'.repeat(40);
        for (const name of ['여행', '산책', '일상', longName]) {
          await page.locator('#homeAddNbBtn').click();
          await page.locator('#bookName').fill(name);
          await page.locator('#bookSave').click();
          await expect(page.locator('#notebookDialog')).toBeHidden();
        }
        const covers = page.locator('#notesStrip li > button[data-book-id]');
        await expect(covers).toHaveCount(4);
        for (const cover of await covers.all()) {
          const { width: w, height: h } = await cover.boundingBox();
          expect(Math.abs(h - w * 4 / 3)).toBeLessThan(1);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
      await page.evaluate(() => document.fonts.ready);
      const root = page.locator('main#home');
      const box = await root.boundingBox();
      expect(box.width).toBe(width);
      expect(Math.abs(box.x - (width - box.x - box.width))).toBeLessThanOrEqual(1);
      const field = await input(page).boundingBox();
      await expect(input(page)).toHaveCSS('background-image','none');
      await expect(input(page)).toHaveCSS('background-color',state.endsWith('dark') ? 'rgb(27, 28, 30)' : 'rgb(248, 249, 249)');
      const dock = await page.locator('#typingForm').boundingBox();
      expect(dock.y + dock.height).toBe(width >= 768 ? 880 : 900);
      await expect(page.locator('[data-align-group="dockFoot:center-y"]')).toHaveCount(2);
      expect(field.height).toBeGreaterThanOrEqual(98);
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
    await expect(page.locator('#memoDialog')).toBeVisible();
    await page.locator('#editorDelete').click();
    await expect(page.locator('#memoDialog')).toBeHidden();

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

test('E-5R-01 NOTES 사용자 노트만, RECENT 네 줄과 전체 개수', async ({page}) => {
  await start(page);
  await expect(page.locator('#notesStrip [data-book-id]')).toHaveCount(0);
  await page.locator('#homeAddNbBtn').click();
  await page.locator('#bookName').fill('여행');
  await page.locator('#bookSave').click();
  const cover = page.locator('#notesStrip button[data-book-id]');
  await expect(cover).toHaveCount(1);
  await expect(cover).toHaveCSS('transform', 'none');
  await expect(cover).toContainText('여행');
  await expect(cover).toContainText('0조각');
  for (let i = 1; i <= 6; i++) {
    await save(page, '조각 ' + i);
    if (i === 4) await expect(page.locator('#openAllRecentBtn')).toHaveCount(0);
  }
  await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).locator('p:first-of-type')).toHaveText(['조각 6','조각 5','조각 4','조각 3']);
  await expect(page.locator('#openAllRecentBtn')).toHaveText('전체 보기 (6) →');
  await page.locator('#homeAddNbBtn').click();
  await page.locator('#bookName').fill('산책');
  await page.locator('#bookSave').click();
  await expect(page.locator('[data-align-group="covers-0:top,bottom"]')).toHaveCount(2);
});

test('E-5R-02 목적지·링크·이미지 일괄 저장과 되돌리기', async ({page}) => {
  await start(page);
  await page.locator('#homeAddNbBtn').click();
  await page.locator('#bookName').fill('바다');
  await page.locator('#bookSave').click();
  await page.getByRole('radio',{name:'바다'}).click();
  await input(page).fill('파도');
  await page.locator('#mediaAddBtn').click();
  await page.getByText('링크 추가',{exact:true}).click();
  await page.locator('#inlineLinkBar input').fill('ftp://example.org');
  await page.locator('#inlineLinkBar button').first().click();
  await expect(page.locator('#quickError')).toContainText('https://');
  await page.locator('#inlineLinkBar input').fill('https://example.org');
  await page.locator('#inlineLinkBar button').first().click();
  await page.locator('#quickFile').setInputFiles({name:'a.png',mimeType:'image/png',buffer:Buffer.from(PNG,'base64')});
  await input(page).press('Control+Enter');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toHaveAttribute('data-fresh','true');
  await expect(rows(page)).toHaveAttribute('data-book-id',await page.locator('#notesStrip button[data-book-id]').getAttribute('data-book-id'));
  await expect(rows(page)).toContainText('IMG');
  await expect(rows(page)).toContainText('LINK');
  await page.locator('#itemUndoAction').click();
  await expect(empty(page)).toBeVisible();
  await page.reload();
  await expect(empty(page)).toBeVisible();
});

test('E-5R-02 저장 연타는 메모 1개만 만들고 저장 중 이어 친 글자는 다음 초안으로 남는다', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'items') {
        const field = document.querySelector('#typingInput');
        // 저장 도중 사용자가 이어 친 글자를 흉내 낸다.
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, field.value + ' 이어서');
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return put.apply(this, args);
    };
  });
  await input(page).fill('한 번만');
  await page.locator('#typingSaveBtn').evaluate((button) => {
    for (let n = 0; n < 3; n++) button.click();
  });
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first().locator('p').first()).toHaveText('한 번만');
  await expect(input(page)).toHaveValue('한 번만 이어서');
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
});

test('R1 격자와 백지 작성, 모드 전환 시 초안 유지', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await start(page);
  await page.screenshot({path:test.info().outputPath('home.png')});
  await expect(page.locator('#notesStrip ul')).toHaveCSS('display','grid',{timeout:1500});
  await expect(page.locator('#homeAddNbBtn')).toContainText('새 호');
  await expect(page.locator('#typingSaveBtn')).toHaveText('넣기');
  await input(page).fill('겨울호 초안');
  for (const colorScheme of ['dark','light']) {
    await page.emulateMedia({colorScheme});
    await expect(page.locator('#home')).toHaveCSS('background-color',colorScheme === 'dark' ? 'rgb(17, 18, 19)' : 'rgb(231, 232, 233)');
    await expect(input(page)).toHaveValue('겨울호 초안');
    await expect(input(page)).toBeFocused();
  }
  for (const [width,n] of [[320,2],[390,2],[768,3],[1150,4],[1280,4]]) {
    await page.setViewportSize({width,height:844});
    expect(await page.locator('#notesStrip ul').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(n);
  }
});
