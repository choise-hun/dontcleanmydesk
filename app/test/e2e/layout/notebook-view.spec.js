'use strict';

const path = require('node:path');
const { expect, test } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test.use({ serviceWorkers: 'block' });

const pageErrors = new WeakMap();
test.afterEach(({ page }) => expect(pageErrors.get(page) || []).toEqual([]));

function trackErrors(page) {
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  pageErrors.set(page, errors);
}

async function seedNotebook(page, { books = [], items = [], includePhoto = false } = {}) {
  trackErrors(page);
  await page.goto(HOME);
  await expect(page.locator('#memoEmpty')).toBeVisible();
  return page.evaluate(async ({ books, items, includePhoto }) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('collage-notes');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    let defaultBookId = null;
    {
      const tx = db.transaction('meta');
      const row = await new Promise((resolve, reject) => {
        const req = tx.objectStore('meta').get('defaultBookId');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      defaultBookId = typeof row === 'string' ? row : (row?.value ?? null);
    }
    let photoBlob = null;
    if (includePhoto) {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 100;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#5c6470';
      ctx.fillRect(0, 0, 160, 100);
      photoBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    }
    const tx = db.transaction(['books', 'items', 'files'], 'readwrite');
    if (photoBlob) {
      tx.objectStore('files').put({
        key: 'seed-photo', blob: photoBlob, bytes: photoBlob.size, mimeType: photoBlob.type, createdAt: 1,
      });
    }
    for (const book of books) {
      tx.objectStore('books').put({
        isDefault: false, coverPreset: 'cover-3', themeId: 'grid',
        createdAt: 1, updatedAt: 1, deletedAt: null, ...book,
      });
    }
    for (const item of items) {
      tx.objectStore('items').put({
        type: 'text', typeLocked: false, title: null, tags: [], color: '#5c6470',
        sourceUrl: null, linkMeta: null, thumbnailLocalUri: null, thumbnailRemoteKey: null,
        thumbnailSource: 'procedural', lastSeenAt: null, seenCount: 0, embedding: null,
        createdAt: 100, updatedAt: 100, deletedAt: null,
        ...item,
        bookId: item.bookId === '__DESK__' ? defaultBookId : item.bookId,
      });
    }
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = reject; });
    db.close();
    return { defaultBookId };
  }, { books, items, includePhoto });
}

async function readStoreRow(page, store, key) {
  return page.evaluate(({ store, key }) => new Promise((resolve, reject) => {
    const req = indexedDB.open('collage-notes');
    req.onsuccess = () => {
      const db = req.result;
      const get = db.transaction(store).objectStore(store).get(key);
      get.onsuccess = () => { db.close(); resolve(get.result); };
      get.onerror = () => { db.close(); reject(get.error); };
    };
    req.onerror = () => reject(req.error);
  }), { store, key });
}

test('E-5R-06 WASM 0KB·속지 3종·가중치 랜덤 밀도·다른 조각 섞기·드래그 복원·편집 모달', async ({ page }) => {
  const wasmRequests = [];
  page.on('request', req => {
    const u = req.url();
    if (/canvaskit|\.wasm($|\?)/i.test(u)) wasmRequests.push(u);
  });

  const twelve = Array.from({ length: 12 }, (_, i) => ({
    id: `m-${String(i + 1).padStart(2, '0')}`,
    bookId: 'grid-book',
    type: i === 0 ? 'image' : i === 1 ? 'link' : 'text',
    title: `조각 ${i + 1}`,
    content: i === 1 ? 'https://example.org/clipping\n스크랩 링크 메모' : `제본 노트 랜덤 조각 ${i + 1}`,
    sourceUrl: i === 1 ? 'https://example.org/clipping' : null,
    thumbnailLocalUri: i === 0 ? 'idb-file:seed-photo' : null,
    thumbnailSource: i === 0 ? 'user' : 'procedural',
    createdAt: 1_700_000_000_000 + i * 1000,
    updatedAt: 1_700_000_000_000 + i * 1000,
  }));

  await seedNotebook(page, {
    includePhoto: true,
    books: [
      { id: 'grid-book', name: '모눈 노트', themeId: 'grid' },
      { id: 'plain-book', name: '무지 노트', themeId: 'plain' },
      { id: 'ruled-book', name: '줄노트', themeId: 'ruled' },
    ],
    items: twelve,
  });

  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`${HOME}/book/grid-book`);
  await expect(page.locator('#nbSpread [data-paper="grid"]')).toBeVisible();
  const scraps = page.locator('#nbSpread button[data-item-id]');
  await expect(scraps).toHaveCount(10);
  await expect(page.locator('#nbSpread')).toContainText('10 / 12 IN VIEW · RANDOM');

  // 다른 속지 2종(plain, ruled) 렌더링 확인
  await page.goto(`${HOME}/book/plain-book`);
  await expect(page.locator('#nbSpread [data-paper="plain"]')).toBeVisible();
  await page.goto(`${HOME}/book/ruled-book`);
  await expect(page.locator('#nbSpread [data-paper="ruled"]')).toBeVisible();

  // 다시 12개 노트로 돌아와 ↻ 다른 조각 섞기 동작 확인
  await page.goto(`${HOME}/book/grid-book`);
  await expect(scraps).toHaveCount(10);
  const beforeIds = (await scraps.evaluateAll(els => els.map(el => el.dataset.itemId).sort())).join(',');
  await page.locator('#nbShuffleBtn').click();
  await expect.poll(async () =>
    (await scraps.evaluateAll(els => els.map(el => el.dataset.itemId).sort())).join(',')
  ).not.toBe(beforeIds);
  await expect(scraps).toHaveCount(10);

  // 최상위 조각을 2D 드래그 → 300ms 디바운스 저장 → 새로고침 후 좌표 복원
  await expect.poll(async () => (await readStoreRow(page, 'collageStates', 'grid-book'))?.placements?.length || 0)
    .toBeGreaterThanOrEqual(10);
  const topScrap = scraps.last();
  const draggedId = await topScrap.getAttribute('data-item-id');
  const beforeState = await readStoreRow(page, 'collageStates', 'grid-book');
  const beforePlacement = beforeState.placements.find(p => p.itemId === draggedId && p.removedAt === null);
  const box = await topScrap.boundingBox();
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  const deltaX = startX > 640 ? -110 : 110;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + deltaX, startY + 24, { steps: 6 });
  await page.mouse.up();
  // 드래그 직후에는 편집 모달이 열리지 않는다
  await expect(page.locator('#memoDialog')).toHaveCount(0);

  await expect.poll(async () => {
    const row = await readStoreRow(page, 'collageStates', 'grid-book');
    return row?.placements?.find(p => p.itemId === draggedId && p.removedAt === null)?.x;
  }).not.toBe(beforePlacement.x);
  const savedAfterDrag = (await readStoreRow(page, 'collageStates', 'grid-book'))
    .placements.find(p => p.itemId === draggedId && p.removedAt === null);

  await page.reload();
  await expect(scraps).toHaveCount(10);
  const restoredPlacement = (await readStoreRow(page, 'collageStates', 'grid-book'))
    .placements.find(p => p.itemId === draggedId && p.removedAt === null);
  expect(restoredPlacement.x).toBeCloseTo(savedAfterDrag.x, 5);
  expect(restoredPlacement.y).toBeCloseTo(savedAfterDrag.y, 5);

  // 조각 클릭 시 #memoDialog 오픈 및 seenCount 기록
  await page.locator(`#nbSpread button[data-item-id="${draggedId}"]`).click();
  await expect(page.locator('dialog#memoDialog')).toBeVisible();
  await expect.poll(async () => (await readStoreRow(page, 'items', draggedId))?.seenCount).toBe(1);
  await page.locator('#editorBack').click();
  await expect(page.locator('dialog#memoDialog')).toBeHidden();

  // 전체 여정 동안 CanvasKit / WASM 네트워크 요청 0건
  expect(wasmRequests).toEqual([]);
});

test('E-5R-07 + 빠른 작성 시트·S-04 목록 전환·책상 위 메모 가져오기·노트 삭제 되돌리기', async ({ page }) => {
  await seedNotebook(page, {
    books: [{ id: 'trip', name: '여행 기록', themeId: 'ruled' }],
    items: [
      { id: 'trip-1', bookId: 'trip', title: '바다 메모', content: '바다 메모 본문', createdAt: 1000, updatedAt: 1000 },
      { id: 'desk-1', bookId: '__DESK__', title: '책상 메모 1', content: '책상 위 미분류 1', createdAt: 2000, updatedAt: 2000 },
      { id: 'desk-2', bookId: '__DESK__', title: '책상 메모 2', content: '책상 위 미분류 2', createdAt: 3000, updatedAt: 3000 },
    ],
  });

  await page.goto(`${HOME}/book/trip`);
  await expect(page.locator('#nbSpread button[data-item-id]')).toHaveCount(1);

  // + 버튼 → 빠른 작성 시트 dirty 이탈 보호 확인
  await page.locator('#nbQuickAddBtn').click();
  const compose = page.locator('dialog#nbComposeDialog');
  await expect(compose).toBeVisible();
  await compose.locator('#quickFile').evaluate(input => {
    input.dispatchEvent(new Event('cancel', { bubbles: true, cancelable: true }));
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(compose).toBeVisible();
  await compose.locator('#typingInput').fill('임시 작성 초안');
  await page.keyboard.press('Escape');
  await expect(compose).toContainText('수정 중인 내용을 버릴까요?');
  await compose.getByRole('button', { name: '계속 작성' }).click();
  await expect(compose.locator('#typingInput')).toBeFocused();

  // 텍스트 + 이미지 첨부 저장 → 현재 노트에 즉시 최상위 조각 추가
  await compose.locator('#typingInput').fill('노트 안 새 메모');
  await compose.locator('#mediaAddBtn').click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    compose.getByRole('menu').getByRole('menuitem', { name: '이미지 추가' }).click(),
  ]);
  await chooser.setFiles({
    name: 'clip.png', mimeType: 'image/png', buffer: PNG,
  });
  await compose.locator('#typingSaveBtn').click();
  await expect(compose).toBeHidden();
  await expect(page.locator('#nbSpread button[data-item-id]')).toHaveCount(2);
  await expect(page.locator('#bookItemUndo')).toContainText('메모를 저장했어요');

  // 헤더 목록 전환 아이콘 → S-04 전체 순서 목록 확인
  await page.locator('#nbToggleViewBtn').click();
  await expect(page.locator('#nbList')).toBeVisible();
  await expect(page.locator('#nbList li[data-item-id]')).toHaveCount(2);
  await expect(page.locator('#nbList')).toContainText('노트 안 새 메모');
  await expect(page.locator('#nbList')).toContainText('이미지');
  await page.locator('#nbToggleViewBtn').click();
  await expect(page.locator('#nbSpread')).toBeVisible();

  // ⋯ → 책상 위 메모 가져오기 (2) → 책갈피 유입(총 4개) 및 되돌리기 복원
  await page.locator('#nbMoreBtn').click();
  await page.locator('#nbMenu').getByRole('menuitem', { name: '책상 위 메모 가져오기 (2)' }).click();
  await expect(page.locator('#bookItemUndo')).toContainText('2개의 메모를 가져왔어요');
  await expect(page.locator('#nbSpread')).toContainText('2 / 4 IN VIEW · RANDOM');
  await page.locator('#bookItemUndoAction').click();
  await expect(page.locator('#nbSpread')).toContainText('2 / 2 IN VIEW · RANDOM');

  // ⋯ → 노트 삭제 → 홈 복귀 및 되돌리기 복원
  await page.locator('#nbMoreBtn').click();
  await page.locator('#nbMenu').getByRole('menuitem', { name: '노트 삭제' }).click();
  await expect(page).toHaveURL(`${HOME}/`);
  await expect(page.locator('#itemUndo')).toContainText("'여행 기록' 노트를 삭제했어요");
  await expect(page.locator('#notesStrip li[data-book-id="trip"]')).toHaveCount(0);
  await page.locator('#itemUndoAction').click();
  await expect(page.locator('#notesStrip li[data-book-id="trip"]')).toHaveCount(1);
});

async function dragScrap(page, dx) {
  const box = await page.locator('#nbSpread button[data-item-id="one"]').boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const toX = point.x + (point.x > 640 ? -dx : dx);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(toX, point.y, { steps: 4 });
  await page.mouse.up();
  return { x: toX, y: point.y };
}

const storedX = async page => (await readStoreRow(page, 'collageStates', 'solo'))
  ?.placements.find(p => p.itemId === 'one' && p.removedAt === null)?.x;

async function openSolo(page) {
  await page.setViewportSize({ width: 1280, height: 820 });
  await seedNotebook(page, { books: [{ id: 'solo', name: '한 조각' }], items: [{ id: 'one', bookId: 'solo', title: '조각', content: '조각' }] });
  await page.goto(`${HOME}/book/solo`);
  await expect.poll(() => storedX(page)).toBeDefined();
  return storedX(page);
}

test('E-5R-09 콜라주 저장이 실패하면 변경을 간직했다가 화면을 떠날 때 다시 저장한다', async ({ page }) => {
  const before = await openSolo(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.__restorePut = () => { IDBObjectStore.prototype.put = put; };
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'collageStates') throw new DOMException('Full', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  await dragScrap(page, 160);
  await expect(page.getByRole('alert')).toContainText('콜라주 변경을 저장하지 못했어요.');
  expect(await storedX(page)).toBe(before);
  await page.evaluate(() => window.__restorePut());
  await page.getByRole('button', { name: '노트 목록으로' }).click();
  await expect.poll(() => storedX(page)).not.toBe(before);
});

test('E-5R-10 드래그 직후 같은 조각을 눌러도 옮긴 위치가 유지된다', async ({ page }) => {
  const before = await openSolo(page);
  const point = await dragScrap(page, 160);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('#memoDialog')).toBeVisible();
  await expect.poll(async () => (await readStoreRow(page, 'items', 'one')).seenCount).toBe(1);
  await page.locator('#editorBack').click();
  await page.getByRole('button', { name: '노트 목록으로' }).click();
  await expect(page.locator('#home')).toBeVisible();
  expect(await storedX(page)).not.toBe(before);
});

for (const width of WIDTHS) {
  for (const colorScheme of ['light', 'dark']) {
    test(`E-5R-08 노트 펼침·목록·작성 시트 레이아웃 ${width} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 768 ? 600 : 900 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const items = Array.from({ length: 8 }, (_, i) => ({
        id: `n-${i + 1}`,
        bookId: 'layout-book',
        type: i === 0 ? 'image' : i === 1 ? 'link' : 'text',
        title: `노트 조각 제목 ${i + 1}`,
        content: i === 1
          ? 'https://example.org/design-notes\n제본 노트 링크 스크랩 요약'
          : `노트 조각 제목 ${i + 1}\n짧은 요약 줄`,
        sourceUrl: i === 1 ? 'https://example.org/design-notes' : null,
        thumbnailLocalUri: i === 0 ? 'idb-file:seed-photo' : null,
        thumbnailSource: i === 0 ? 'user' : 'procedural',
        tags: i === 2 ? ['기록', '디자인'] : [],
        createdAt: 1_700_000_000_000 + i * 1000,
        updatedAt: 1_700_000_000_000 + i * 1000,
      }));
      await seedNotebook(page, {
        includePhoto: true,
        books: [{ id: 'layout-book', name: '디자인 아카이브', themeId: 'grid' }],
        items,
      });

      await page.goto(`${HOME}/book/layout-book`);
      await expect(page.locator('#nbSpread button[data-item-id]').first()).toBeVisible();

      async function inspect(name) {
        const result = await checkLayout(page, { width });
        expect([...result.fails, ...result.warns]).toEqual([]);
        const icons = await page.locator('button:visible').evaluateAll(buttons =>
          buttons.filter(button => !button.textContent.trim() && (!button.getAttribute('aria-label') || !button.title))
            .map(button => button.id || button.outerHTML));
        expect(icons).toEqual([]);
        if (process.env.LAYOUT_SHOTS === '1') {
          await page.screenshot({ path: path.join('test-results', 'layout-shots', `wp5r-3-${name}-${width}-${colorScheme}.png`) });
        }
      }

      await inspect('spread');
      await page.locator('#nbToggleViewBtn').click();
      await expect(page.locator('#nbList')).toBeVisible();
      await inspect('list');
      await page.locator('#nbToggleViewBtn').click();
      await page.locator('#nbQuickAddBtn').click();
      await expect(page.locator('dialog#nbComposeDialog')).toBeVisible();
      await inspect('compose');
      await page.keyboard.press('Escape');
    });
  }
}

test('E-5R-10 링크 조각은 자동 수집한 대표 이미지를 보이고 글 조각은 글자만 그린다(DEF-030)', async ({ page }) => {
  await seedNotebook(page, {
    includePhoto: true,
    books: [{ id: 'link-book', name: '링크 노트', themeId: 'plain' }],
    items: [
      {
        id: 'link-og', bookId: 'link-book', type: 'link', title: '대표 이미지 링크',
        content: 'https://example.org/og', sourceUrl: 'https://example.org/og',
        thumbnailLocalUri: 'idb-file:seed-photo', thumbnailSource: 'og',
      },
      { id: 'text-plain', bookId: 'link-book', type: 'text', title: '글 조각', content: '본문' },
    ],
  });
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(`${HOME}/book/link-book`);
  await expect(page.locator('#nbSpread button[data-item-id="link-og"] img')).toBeVisible();
  await expect(page.locator('#nbSpread button[data-item-id="text-plain"] img')).toHaveCount(0);
});