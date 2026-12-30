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

async function seedNotebook(page, { books = [], items = [], includePhoto = false, photoItem } = {}) {
  trackErrors(page);
  await page.goto(HOME);
  await expect(page.locator('#memoEmpty')).toBeVisible();
  return page.evaluate(async ({ books, items, includePhoto, photoItem }) => {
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
    const tx = db.transaction(['books', 'items', 'files', 'attachments'], 'readwrite');
    if (photoItem) tx.objectStore('attachments').put({
      id: 'original', itemId: photoItem, kind: 'image', mimeType: 'image/png', localUri: 'idb-file:seed-photo',
      remoteKey: null, bytes: photoBlob.size, width: 160, height: 100, durationMs: null,
      uploadState: 'local', createdAt: 1, updatedAt: 1, deletedAt: null,
    });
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
  }, { books, items, includePhoto, photoItem });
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

  // 최상위 조각을 2D 드래그 → 저장 → 새로고침 후 좌표 복원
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

test('FR-COL-07 손을 놓은 뒤 300ms 안에 DB 저장이 끝난다', async ({ page }) => {
  const before = await openSolo(page);
  await page.evaluate(() => {
    window.__commit = new Promise(resolve => {
      let releasedAt = null;
      addEventListener('pointerup', () => { releasedAt = performance.now(); }, true);
      const open = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (stores, mode, options) {
        const tx = open.call(this, stores, mode, options);
        if (mode === 'readwrite' && [stores].flat().includes('collageStates')) {
          tx.addEventListener('complete', () => { if (releasedAt !== null) resolve(performance.now() - releasedAt); });
        }
        return tx;
      };
    });
  });
  await dragScrap(page, 160);
  expect(await page.evaluate(() => window.__commit)).toBeLessThan(300);
  expect(await storedX(page)).not.toBe(before);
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

for (const width of [...new Set([...WIDTHS, 320])]) {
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
  await expect(page.locator('#nbSpread button[data-item-id="link-og"] img')).toHaveCSS('filter', 'none');
  await expect(page.locator('#nbSpread button[data-item-id="text-plain"] img')).toHaveCount(0);
});

// ── WP-6-2 노트 안 검색·필터 ─────────────────────────────────────────────
const FRUITS = ['사과', '바나나', '수박', '포도', '딸기', '참외', '자두', '앵두', '키위', '망고', '레몬', '체리'];
const pieces = page => page.locator('#nbSpread button[data-item-id]');
const nbToggle = page => page.locator('#nbFilterBtn');
const nbBar = page => page.locator('#nbFilterBar');
const nbSearch = page => page.locator('#nbSearch');
const nbChip = (page, name) => nbBar(page).getByRole('button', { name, exact: true });
/** 조각의 id와 화면 위치. 순서와 무관하게 비교한다. */
const layoutOf = page => pieces(page).evaluateAll(els =>
  els.map(el => [el.dataset.itemId, el.style.left, el.style.top, el.style.transform].join(' ')).sort());
const idsOf = page => pieces(page).evaluateAll(els => els.map(el => el.dataset.itemId).sort());

/** 글 12개. 앞의 8개에 #여행, 마지막 4개에 #생활. 390px 폭이라 6개씩 보인다. */
async function openFruits(page, { extra = [], width = 390, height = 844 } = {}) {
  await page.setViewportSize({ width, height });
  await seedNotebook(page, {
    books: [{ id: 'fruit', name: '과일 노트', themeId: 'plain' }],
    items: [...FRUITS.map((name, i) => ({
      id: `f-${i}`, bookId: 'fruit', title: name, content: `${name} 본문`, tags: [i < 8 ? '여행' : '생활'],
      createdAt: 1_700_000_000_000 + i * 1000, updatedAt: 1_700_000_000_000 + i * 1000,
    })), ...extra],
  });
  await page.goto(`${HOME}/book/fruit`);
  await expect.poll(async () => (await readStoreRow(page, 'collageStates', 'fruit'))?.placements?.length || 0)
    .toBeGreaterThan(0);
}

async function dragTop(page, dx, dy) {
  const top = pieces(page).last();
  const box = await top.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + (x > 195 ? -dx : dx), y + (y > 400 ? -dy : dy), { steps: 5 });
  await page.mouse.up();
}

test('E-6-06 필터 중 옮기고 섞어도 저장된 원래 배치는 그대로다', async ({ page }) => {
  await openFruits(page);
  await expect(pieces(page)).toHaveCount(6);
  const row = await readStoreRow(page, 'collageStates', 'fruit');
  const layout = await layoutOf(page);
  await page.evaluate(() => {
    window.__collagePuts = 0;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'collageStates') window.__collagePuts++;
      return put.apply(this, args);
    };
  });

  await nbToggle(page).click();
  await expect(nbSearch(page)).toBeFocused();
  await nbChip(page, '#여행').click();
  await expect(page.locator('#nbSpread')).toContainText('6 / 8 IN VIEW · FILTERED');
  await expect(pieces(page)).toHaveCount(6);
  expect((await idsOf(page)).every(id => Number(id.slice(2)) < 8)).toBe(true);
  // 원래 보이던 조각은 자리를 지킨다
  const filtered = await layoutOf(page);
  const kept = layout.filter(line => Number(line.split(' ')[0].slice(2)) < 8);
  expect(kept.length).toBeGreaterThan(0);
  expect(filtered).toEqual(expect.arrayContaining(kept));

  await dragTop(page, 70, 60);
  await expect.poll(() => layoutOf(page)).not.toEqual(filtered);
  await expect(page.locator('#memoDialog')).toHaveCount(0);
  const dragged = await idsOf(page);
  await page.locator('#nbShuffleBtn').click();
  await expect.poll(() => idsOf(page)).not.toEqual(dragged);
  expect((await idsOf(page)).every(id => Number(id.slice(2)) < 8)).toBe(true);

  await nbChip(page, '전체').click();
  await expect(page.locator('#nbSpread')).toContainText('6 / 12 IN VIEW · RANDOM');
  expect(await layoutOf(page)).toEqual(layout);
  // 같은 조건을 다시 켜면 임시 배치가 아니라 원래 배치에서 다시 시작한다
  await nbChip(page, '#여행').click();
  expect(await layoutOf(page)).toEqual(filtered);
  await nbChip(page, '#여행').click();

  await page.getByRole('button', { name: '노트 목록으로' }).click();
  await expect(page.locator('#home')).toBeVisible();
  // 떠날 때 남은 저장 예약을 먼저 비우고 본 조각을 기록한다. 기록이 끝났으면 잘못된 저장도 이미 드러난다.
  const seen = layout[0].split(' ')[0];
  await expect.poll(async () => (await readStoreRow(page, 'items', seen)).seenCount).toBe(1);
  expect(await page.evaluate(() => window.__collagePuts)).toBe(0);
  expect(await readStoreRow(page, 'collageStates', 'fruit')).toEqual(row);
});

for (const eventName of ['pointercancel', 'lostpointercapture']) {
  test(`끌기 중 ${eventName} 뒤에는 조각이 원래 위치로 돌아오고 배치가 저장되지 않는다`, async ({ page }) => {
    await openFruits(page);
    const layout = await layoutOf(page);
    const row = await readStoreRow(page, 'collageStates', 'fruit');
    const top = pieces(page).last();
    await top.evaluate(el => el.addEventListener('pointerdown', event => {
      el.dataset.testPointerId = String(event.pointerId);
    }, { once: true }));
    const { x, y, width, height } = await top.boundingBox();
    const cx = x + width / 2;
    const cy = y + height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + (cx > 195 ? -70 : 70), cy + (cy > 400 ? -60 : 60), { steps: 5 });
    await expect(top).toHaveAttribute('data-dragging', 'true');
    const pointerId = Number(await top.getAttribute('data-test-pointer-id'));
    await top.dispatchEvent(eventName, { pointerId, bubbles: true });
    await expect(top).toHaveAttribute('data-dragging', 'false');
    await page.mouse.up();
    expect(await layoutOf(page)).toEqual(layout);

    await page.getByRole('button', { name: '노트 목록으로' }).click();
    await expect(page.locator('#home')).toBeVisible();
    const seen = layout[0].split(' ')[0];
    await expect.poll(async () => (await readStoreRow(page, 'items', seen)).seenCount).toBe(1);
    expect(await readStoreRow(page, 'collageStates', 'fruit')).toEqual(row);
  });
}

test('E-6-07 조건은 막대를 접거나 목록으로 바꿔도 남는다', async ({ page }) => {
  await openFruits(page);
  await expect(nbToggle(page)).toHaveAccessibleName('검색·필터');
  await expect(nbToggle(page)).toHaveAttribute('aria-expanded', 'false');
  await nbToggle(page).click();
  await nbChip(page, '#여행').click();
  await nbToggle(page).click();
  await expect(nbBar(page)).toHaveCount(0);
  await expect(nbToggle(page)).toBeFocused();
  await expect(nbToggle(page)).toHaveAccessibleName('검색·필터, 1개 적용');
  await expect(page.locator('#nbFilterCount')).toHaveText('1');
  const before = await layoutOf(page);

  await page.locator('#nbToggleViewBtn').click();
  await expect(page.locator('#nbList li[data-item-id]')).toHaveCount(8);
  await expect(page.locator('#nbFilterCount')).toHaveText('1');
  await nbToggle(page).click();
  await nbSearch(page).fill('없는말');
  await expect(page.locator('#nbList')).toContainText('조건에 맞는 메모가 없어요.');
  await page.locator('#nbList #nbFilterClear').click();
  await expect(nbSearch(page)).toBeFocused();
  await expect(page.locator('#nbList li[data-item-id]')).toHaveCount(12);
  await nbChip(page, '#여행').click();
  await page.locator('#nbToggleViewBtn').click();
  await expect(page.locator('#nbSpread')).toContainText('6 / 8 IN VIEW · FILTERED');
  expect(await layoutOf(page)).toEqual(before);

  await nbSearch(page).fill('없는말');
  await expect(page.locator('#nbSpread')).toContainText('조건에 맞는 메모가 없어요.');
  await expect(page.locator('#nbShuffleBtn')).toHaveCount(0);
  await nbToggle(page).click();
  await page.locator('#nbSpread #nbFilterClear').click();
  await expect(nbToggle(page)).toBeFocused();
  await expect(page.locator('#nbFilterCount')).toHaveCount(0);
  await expect(pieces(page)).toHaveCount(6);

  // 새로고침하면 조건이 남지 않는다(Q-43)
  await nbToggle(page).click();
  await nbChip(page, '#여행').click();
  await page.reload();
  await expect(page.locator('#nbSpread')).toContainText('6 / 12 IN VIEW · RANDOM');
});

test('E-6-08 필터 중 조각을 열고 닫아도 보이는 조각과 위치가 그대로다', async ({ page }) => {
  await openFruits(page);
  await nbToggle(page).click();
  await nbChip(page, '#여행').click();
  await page.locator('#nbShuffleBtn').click();
  await dragTop(page, 70, 60);
  const before = await layoutOf(page);
  const top = pieces(page).last();
  const id = await top.getAttribute('data-item-id');
  await top.click();
  await expect(page.locator('#memoDialog')).toBeVisible();
  await expect.poll(async () => (await readStoreRow(page, 'items', id)).seenCount).toBe(1);
  await page.locator('#editorBack').click();
  await expect(page.locator('#memoDialog')).toBeHidden();
  expect(await layoutOf(page)).toEqual(before);
});

test('E-6-08b 필터 중 맞는 메모가 늘면 빈 자리에 나타난다', async ({ page }) => {
  await openFruits(page, { extra: [{ id: 'desk-kiwi', bookId: '__DESK__', title: '두리안', content: '두리안' }] });
  await nbToggle(page).click();
  await nbSearch(page).fill('두리안');
  await expect(page.locator('#nbSpread')).toContainText('조건에 맞는 메모가 없어요.');
  await page.locator('#nbMoreBtn').click();
  await expect(nbBar(page)).toBeVisible();
  await page.getByRole('menuitem', { name: '책상 위 메모 가져오기 (1)' }).click();
  await expect(page.locator('#nbSpread')).toContainText('1 / 1 IN VIEW · FILTERED');
  expect(await idsOf(page)).toEqual(['desk-kiwi']);
});

test('E-6-09 필터 중 새 메모를 저장하거나 파일을 놓으면 필터가 풀리고 새 조각이 남는다', async ({ page }) => {
  await openFruits(page);
  await nbToggle(page).click();
  await nbChip(page, '#생활').click();
  await expect(page.locator('#nbSpread')).toContainText('4 / 4 IN VIEW · FILTERED');
  await page.locator('#nbQuickAddBtn').click();
  await page.locator('#nbComposeDialog #typingInput').fill('방금 쓴 메모');
  await page.locator('#nbComposeDialog #typingSaveBtn').click();
  await expect(page.locator('#nbComposeDialog')).toHaveCount(0);
  await expect(page.locator('#nbFilterCount')).toHaveCount(0);
  await expect(page.locator('#nbSpread').getByRole('button', { name: '방금 쓴 메모' })).toBeVisible();
  await expect(page.locator('#nbSpread')).toContainText('6 / 13 IN VIEW · RANDOM');

  await nbChip(page, '#생활').click();
  await expect(page.locator('#nbFilterCount')).toHaveText('1');
  const box = await page.locator('#nbSpread [data-paper]').boundingBox();
  const transfer = await page.evaluateHandle(base64 => {
    const data = new DataTransfer();
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    data.items.add(new File([bytes], 'dropped.png', { type: 'image/png' }));
    return data;
  }, PNG.toString('base64'));
  await page.locator('#nbSpread [data-paper]').dispatchEvent('drop', {
    dataTransfer: transfer, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2,
  });
  await expect(page.locator('#nbFilterCount')).toHaveCount(0);
  await expect(page.locator('#nbSpread')).toContainText('6 / 14 IN VIEW · RANDOM');
  const image = page.locator('#nbSpread button[data-kind="image"]');
  await expect(image).toHaveCount(1);
  const id = await image.getAttribute('data-item-id');
  await expect.poll(async () => (await readStoreRow(page, 'collageStates', 'fruit'))
    .placements.some(p => p.itemId === id && p.removedAt === null)).toBe(true);
  await page.reload();
  await expect(image).toHaveCount(1);
  await expect(page.locator('#nbSpread').getByRole('button', { name: '방금 쓴 메모' })).toBeVisible();
});

test('E-6-10 필터로만 보인 조각은 본 것으로 세지 않는다', async ({ page }) => {
  await openFruits(page);
  await expect(pieces(page)).toHaveCount(6);
  const shown = await idsOf(page);
  const tuckedIndex = FRUITS.findIndex((_, i) => !shown.includes(`f-${i}`));
  await nbToggle(page).click();
  await nbSearch(page).fill(FRUITS[tuckedIndex]);
  await expect(page.locator('#nbSpread')).toContainText('1 / 1 IN VIEW · FILTERED');
  expect(await idsOf(page)).toEqual([`f-${tuckedIndex}`]);
  await page.getByRole('button', { name: '노트 목록으로' }).click();
  await expect(page.locator('#home')).toBeVisible();
  await expect.poll(async () => (await readStoreRow(page, 'items', shown[0])).seenCount).toBe(1);
  expect((await readStoreRow(page, 'items', `f-${tuckedIndex}`)).seenCount).toBe(0);
});

for (const width of [...new Set([...WIDTHS, 320])]) {
  for (const colorScheme of ['light', 'dark']) {
    test(`E-6-11 노트 검색·필터 배치 ${width} ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const tags = ['아주긴태그이름은말줄임표로줄여서보여줘야한다', '운동', '영화', '음악', '사진', '일기', '구상', '구매', '업무', '독서'];
      await openFruits(page, {
        width, height: width === 768 ? 600 : 900,
        extra: [{ id: 'link', bookId: 'fruit', type: 'link', title: '링크 조각', content: 'https://example.org/a', sourceUrl: 'https://example.org/a', tags }],
      });
      async function inspect(name) {
        const result = await checkLayout(page, { width });
        expect([...result.fails, ...result.warns]).toEqual([]);
        if (process.env.LAYOUT_SHOTS === '1') {
          await page.screenshot({ path: path.join('test-results', 'layout-shots', `wp6-2-${name}-${width}-${colorScheme}.png`) });
        }
      }
      await inspect('closed');
      await nbToggle(page).click();
      await inspect('open');
      const forward = nbBar(page).getByRole('button', { name: '다음 필터 보기' });
      if (width === 390) {
        await forward.click();
        await expect(nbBar(page).getByRole('button', { name: '이전 필터 보기' })).toBeVisible();
      }
      await nbChip(page, '#여행').click();
      await expect(page.locator('#nbSpread')).toContainText('/ 8 IN VIEW · FILTERED');
      // 배지는 돋보기 클릭을 가로채지 않는다
      const badge = await page.locator('#nbFilterCount').boundingBox();
      expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.id,
        { x: badge.x + badge.width / 2, y: badge.y + badge.height / 2 })).toBe('nbFilterBtn');
      await inspect('filtered');
      await page.locator('#nbToggleViewBtn').click();
      await inspect('filtered-list');
      await nbSearch(page).fill('없는말');
      await expect(page.locator('#nbFilterClear')).toBeVisible();
      await inspect('empty-list');
      await page.locator('#nbToggleViewBtn').click();
      await expect(page.locator('#nbFilterClear')).toBeVisible();
      await inspect('empty');
    });
  }
}

test('DEF-042 검색 전·중·해제 후에도 같은 펼침 조각의 쪽수를 유지한다', async ({ page }) => {
  await seedNotebook(page, {
    books: [{ id: 'fruit', name: '과일' }],
    items: ['사과', '바나나', '수박'].map((content, i) => ({
      id: `fruit-${i}`, bookId: 'fruit', content, createdAt: i + 1,
    })),
  });
  await page.goto(`${HOME}/book/fruit`);
  const melon = page.locator('#nbSpread button[data-item-id="fruit-2"]');
  await expect(pieces(page)).toHaveCount(3);
  await expect(melon).toContainText('p.003');
  await nbToggle(page).click();
  await nbSearch(page).fill('수박');
  await expect.poll(() => idsOf(page)).toEqual(['fruit-2']);
  await expect(melon).toContainText('p.003');
  await nbSearch(page).clear();
  await expect(pieces(page)).toHaveCount(3);
  await expect(melon).toContainText('p.003');
});

test('DEF-043 사진을 네 모서리로 끌어도 조각 전체가 판 안에 남는다', async ({ page }) => {
  // 날짜별로 달라지는 초기 회전과 위치를 재현한다.
  await page.clock.setFixedTime(new Date('2026-12-30T09:00:00Z'));
  await page.setViewportSize({ width: 390, height: 844 });
  await seedNotebook(page, {
    books: [{ id: 'issue', name: '사진' }], includePhoto: true, photoItem: 'pic',
    items: [{ id: 'pic', bookId: 'issue', type: 'image', content: '바다\n![[original]]', thumbnailLocalUri: 'idb-file:seed-photo' }],
  });
  await page.goto(`${HOME}/book/issue`);
  const photo = page.locator('#nbSpread button[data-item-id="pic"]');
  await expect(photo.locator('img')).toBeVisible();
  const board = await photo.locator('..').boundingBox();
  for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const start = await photo.boundingBox();
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(board.x + x * board.width, board.y + y * board.height, { steps: 5 });
    await expect(photo).toHaveAttribute('data-dragging', 'true');
    await page.mouse.up();
    await expect(photo).toHaveAttribute('data-dragging', 'false');

    // 회전까지 포함한 외곽을 재고, 이동하지 않은 조각도 통과하지 않도록 도착 위치를 확인한다.
    const box = await photo.boundingBox();
    const left = box.x - board.x;
    const top = box.y - board.y;
    const right = board.width - left - box.width;
    const bottom = board.height - top - box.height;
    expect(Math.min(left, top, right, bottom), `모서리 (${x}, ${y}) 최소 여백`).toBeGreaterThanOrEqual(0);
    expect(x ? right : left).toBeLessThan(box.width / 2);
    expect(y ? bottom : top).toBeLessThan(box.height / 2);
  }
});

test('R3 두 면과 한 면에서 같은 사진을 원색으로 편집한다', async ({ page }) => {
  await seedNotebook(page, { books: [{ id: 'issue', name: '여름' }], includePhoto: true, photoItem: 'pic',
    items: [{ id: 'pic', bookId: 'issue', type: 'image', content: '바다\n![[original]]', thumbnailLocalUri: 'idb-file:seed-photo' }] });
  await page.goto(`${HOME}/book/issue`);
  const piece = page.locator('#nbSpread [data-item-id="pic"]');
  await expect(piece).toContainText('fig. 01');
  await expect(piece).toContainText('p.001');
  await expect(page.locator('header')).toContainText('No.01');
  await expect(page.locator('#nbShuffleBtn')).toHaveText('다음 장 넘기기');
  await expect(piece.locator('img')).toHaveCSS('filter', 'grayscale(1)');
  await expect(page.locator('#nbFold')).toBeVisible();
  await expect(page.locator('#nbSpread footer b:visible')).toHaveText(['01', '02']);
  await expect.poll(() => readStoreRow(page, 'collageStates', 'issue')).toBeTruthy();
  const before = await readStoreRow(page, 'collageStates', 'issue');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('#nbFold')).toBeHidden();
  await expect(page.locator('#nbSpread footer b:visible')).toHaveText(['01']);
  await expect(page.locator('#nbToggleViewBtn')).toHaveText('목차');
  await page.locator('#nbToggleViewBtn').click();
  await expect(page.locator('#nbList')).toContainText('p.001');
  await expect(page.locator('#nbToggleViewBtn')).toHaveText('스프레드');
  await page.locator('#nbToggleViewBtn').click();
  expect((await readStoreRow(page, 'items', 'pic')).seenCount).toBe(0);
  expect(await readStoreRow(page, 'collageStates', 'issue')).toEqual(before);
  await piece.click();
  const original = page.locator('#memoDialog img[alt="첨부 이미지"]');
  await expect(original).toBeVisible();
  await expect(original).toHaveCSS('filter', 'none');
  await expect.poll(() => original.evaluate(el => el.naturalWidth)).toBe(160);
  await page.locator('#editorTitle').fill('여름 바다');
  await page.locator('#editorSave').click();
  await expect(piece).toContainText('여름 바다');
  await page.locator('#nbEdit').click();
  await expect(page.locator('#bookName')).toHaveValue('여름');
  await page.keyboard.press('Escape');
  await expect(page.locator('#nbEdit')).toBeFocused();
  await expect(piece.locator('img')).toHaveCSS('filter', 'grayscale(1)');
  await expect.poll(async () => (await readStoreRow(page, 'items', 'pic')).seenCount).toBe(1);
});

test('R3 사진이 깨져도 같은 조각에서 편집을 연다', async ({ page }) => {
  await seedNotebook(page, { books: [{ id: 'issue', name: '사진' }], includePhoto: true,
    items: [{ id: 'pic', bookId: 'issue', type: 'image', content: '모래', thumbnailLocalUri: 'idb-file:seed-photo' }] });
  await page.goto(`${HOME}/book/issue`);
  const piece = page.locator('#nbSpread [data-item-id="pic"]');
  await piece.locator('img').dispatchEvent('error');
  await expect(piece.locator('img')).toHaveCount(0);
  await expect(piece).toContainText('모래');
  await piece.press('Enter');
  await expect(page.locator('#memoDialog')).toBeVisible();
});
