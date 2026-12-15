'use strict';

const { test, expect } = require('@playwright/test');
const { checkLayout } = require('../support/layout-check');
const home = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const url = home + '/book/trip';

test.use({ serviceWorkers: 'block' });

const pageErrors = new WeakMap();
test.afterEach(({ page }) => expect(pageErrors.get(page)).toEqual([]));

async function seed(page, types = ['text']) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  pageErrors.set(page, errors);
  await page.goto(home);
  await expect(page.locator('#memoEmpty')).toBeVisible();
  await page.evaluate(async types => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open('collage-notes');
      request.onsuccess = () => resolve(request.result);
    });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#36a8b9';
    ctx.fillRect(0, 0, 300, 150);
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    const tx = db.transaction(['books', 'items', 'files'], 'readwrite');
    tx.objectStore('files').put({ key: 'photo', blob, bytes: blob.size, mimeType: blob.type, createdAt: 1 });
    for (const id of ['trip', 'empty', 'deleted']) {
      tx.objectStore('books').put({
        id, name: '여행', isDefault: false, coverPreset: 'cover-3', themeId: 'grid',
        createdAt: 1, updatedAt: 1, deletedAt: id === 'deleted' ? Date.now() : null,
      });
    }
    types.forEach((type, i) => tx.objectStore('items').put({
      id: type, type, bookId: 'trip', content: '겨울 바다에서 들었던 노래와 그날의 기억', title: '여행 ' + type,
      tags: [], color: '#a9b8bd', sourceUrl: type === 'link' ? 'https://example.org/story' : null,
      thumbnailLocalUri: type === 'text' ? null : 'idb-file:photo', thumbnailSource: 'user',
      createdAt: 1 + i, updatedAt: 1 + i, deletedAt: null, seenCount: 0, lastSeenAt: null,
    }));
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = reject; });
    db.close();
  }, types);
}

async function row(page, id = 'trip', store = id === 'trip' ? 'collageStates' : 'items') {
  return page.evaluate(({ key, store }) => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onsuccess = () => {
      const request = open.result.transaction(store).objectStore(store).get(key);
      request.onsuccess = () => { open.result.close(); resolve(request.result); };
      request.onerror = () => { open.result.close(); reject(request.error); };
    };
  }), { key: id, store });
}

async function ready(page) {
  await expect(page.locator('#nbSpread button[data-item-id]').first()).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => (await row(page, 'trip'))?.placements?.length || 0).toBeGreaterThan(0);
  return (await row(page, 'trip')).placements.filter(p => p.removedAt === null).sort((a, b) => a.z - b.z);
}

test('E-70 2D skins, WASM 0KB, empty and missing', async ({ page }) => {
  const wasmRequests = [];
  page.on('request', req => { if (/canvaskit|\.wasm($|\?)/i.test(req.url())) wasmRequests.push(req.url()); });
  await seed(page, ['image', 'text', 'music', 'video', 'link']);
  await page.goto(url);
  await ready(page);
  await expect.poll(() => page.locator('#nbSpread button[data-item-id]').evaluateAll(els => els.map(el => el.dataset.itemId).sort()))
    .toEqual(['image', 'link', 'music', 'text', 'video']);
  expect(wasmRequests).toEqual([]);
  await page.goto(home + '/book/empty');
  await expect(page.getByText('이 노트에 아직 끼워둔 조각이 없어요. + 버튼으로 첫 조각을 붙여보세요.')).toBeVisible();
  for (const id of ['deleted', 'missing']) {
    await page.goto(home + '/book/' + id);
    await expect(page.getByText('이 노트를 찾을 수 없어요.')).toBeVisible();
    await expect(page.getByText('홈으로 돌아가기')).toHaveAttribute('href', '/');
  }
});

test('E-71 drag, persist and restore', async ({ page }) => {
  await seed(page);
  await page.goto(url);
  const [p] = await ready(page);
  const scrap = page.locator(`#nbSpread button[data-item-id="${p.itemId}"]`);
  const box = await scrap.boundingBox();
  const sx = box.x + box.width / 2;
  const sy = box.y + box.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx > 600 ? sx - 90 : sx + 90, sy, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await row(page))?.placements[0].z).toBeGreaterThan(p.z);
  const saved = (await row(page)).placements[0];
  expect(saved.x).not.toBe(p.x);
  expect(saved.touchedAt).toBeGreaterThanOrEqual(saved.placedAt);
  await expect(page.locator('#memoDialog')).toHaveCount(0);
  await page.reload();
  const [restored] = await ready(page);
  expect(restored.x).toBeCloseTo(saved.x, 5);
  expect(restored.y).toBeCloseTo(saved.y, 5);
  expect(restored.z).toBe(saved.z);
});

test('E-72 tap counts once, exit counts only untapped', async ({ page }) => {
  await seed(page, ['text', 'image']);
  await page.goto(url);
  const visible = await ready(page);
  const top = visible[visible.length - 1];
  const other = visible[0];
  await page.locator(`#nbSpread button[data-item-id="${top.itemId}"]`).click();
  await expect(page.locator('#memoDialog')).toBeVisible();
  await expect.poll(async () => (await row(page, top.itemId)).seenCount).toBe(1);
  const seen = (await row(page, top.itemId)).lastSeenAt;
  expect(seen).toBeGreaterThan(0);
  await page.locator('#editorBack').click();
  await page.getByRole('button', { name: '노트 목록으로' }).click();
  await expect.poll(async () => (await row(page, other.itemId)).seenCount).toBe(1);
  expect((await row(page, top.itemId)).seenCount).toBe(1);
});

test('E-74 list toggle and four widths', async ({ page }) => {
  await seed(page, ['image', 'text', 'music', 'video', 'link']);
  await page.goto(url);
  await ready(page);
  for (const width of [390, 768, 1150, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    expect((await checkLayout(page, { width })).fails).toEqual([]);
  }
  await page.locator('#nbToggleViewBtn').click();
  await expect(page.locator('#nbList')).toBeVisible();
  const first = page.locator('#nbList li button').first();
  await expect(first).toContainText('여행 link');
  await first.click();
  await expect(page.locator('#memoDialog')).toBeVisible();
});

async function seedMany(page, count, bookId = 'trip', baseTime = 1_700_000_000_000) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  pageErrors.set(page, errors);
  await page.goto(home);
  await expect(page.locator('#memoEmpty')).toBeVisible();
  await page.evaluate(async ({ count, bookId, baseTime }) => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open('collage-notes');
      request.onsuccess = () => resolve(request.result);
    });
    const tx = db.transaction(['books', 'items'], 'readwrite');
    tx.objectStore('books').put({
      id: bookId, name: '다량 노트', isDefault: false, coverPreset: 'cover-4', themeId: 'grid',
      createdAt: baseTime, updatedAt: baseTime, deletedAt: null,
    });
    for (let i = 0; i < count; i++) {
      tx.objectStore('items').put({
        id: `${bookId}-item-${String(i).padStart(2, '0')}`,
        type: 'text',
        bookId,
        content: `조각 메모 번호 ${i + 1}`,
        title: `메모 ${i + 1}`,
        tags: [],
        color: '#a9b8bd',
        sourceUrl: null,
        thumbnailLocalUri: null,
        thumbnailSource: 'procedural',
        createdAt: baseTime + i * 1000,
        updatedAt: baseTime + i * 1000,
        deletedAt: null,
        seenCount: 0,
        lastSeenAt: null,
      });
    }
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = reject; });
    db.close();
  }, { count, bookId, baseTime });
}

test('E-75 S-01 표지 탭으로 진입하고 홈에서 새 메모 추가 후 재진입 시 최상위에 얹힌다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  pageErrors.set(page, errors);

  await page.goto(home);
  await expect(page.locator('#memoEmpty')).toBeVisible();
  await page.locator('#homeAddNbBtn').click();
  await page.locator('#bookName').fill('여행');
  await page.locator('#bookSave').click();
  await expect(page.locator('#notebookDialog')).toBeHidden();
  await page.getByRole('radio', { name: '여행' }).check();
  for (const text of ['기존 메모 하나', '기존 메모 둘']) {
    await page.locator('#typingInput').fill(text);
    await page.locator('#typingSaveBtn').click();
    await expect(page.locator('#typingInput')).toHaveValue('');
  }
  const coverBtn = page.locator('#notesStrip li > button[data-book-id]').first();
  const bookId = await coverBtn.getAttribute('data-book-id');
  await coverBtn.click();
  await expect(page).toHaveURL(new RegExp(`/book/${bookId}$`));
  await expect(page.locator('#nbSpread button[data-item-id]')).toHaveCount(2);
  await expect.poll(async () => (await row(page, bookId, 'collageStates'))?.placements?.length || 0).toBe(2);
  const before = (await row(page, bookId, 'collageStates')).placements.filter(p => p.removedAt === null);
  const maxZBefore = Math.max(...before.map(p => p.z));

  await page.getByRole('button', { name: '노트 목록으로' }).click();
  await expect(page.locator('#typingInput')).toBeVisible();
  await page.getByRole('radio', { name: '여행' }).check();
  await page.locator('#typingInput').fill('새로 끼운 메모');
  await page.locator('#typingSaveBtn').click();
  await expect(page.locator('#typingInput')).toHaveValue('');
  const newItemId = await page.locator('#memoList > li').first().getAttribute('data-item-id');

  await page.locator(`#notesStrip li > button[data-book-id="${bookId}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/book/${bookId}$`));
  await expect(page.locator('#nbSpread button[data-item-id]')).toHaveCount(3);
  await expect.poll(async () => (await row(page, bookId, 'collageStates'))?.placements?.filter(p => p.removedAt === null).length)
    .toBe(3);
  const after = (await row(page, bookId, 'collageStates')).placements.filter(p => p.removedAt === null);
  const added = after.find(p => p.itemId === newItemId);
  expect(added).toBeTruthy();
  expect(added.z).toBeGreaterThan(maxZBefore);
  for (const prev of before) {
    const kept = after.find(p => p.itemId === prev.itemId);
    expect(kept.x).toBeCloseTo(prev.x, 5);
    expect(kept.y).toBeCloseTo(prev.y, 5);
  }
});

test('E-76 시계 +8일 재진입 시 자연 순환 교체가 일어나고 같은 날 재진입은 재순환하지 않는다', async ({ page }) => {
  const day0 = Date.UTC(2026, 0, 1, 12, 0, 0);
  const day8 = day0 + 8 * 86_400_000;
  await seedMany(page, 16, 'trip', day0 - 3_600_000);
  await page.clock.setFixedTime(day0);

  await page.goto(url);
  await ready(page);
  await expect.poll(async () => (await row(page, 'trip'))?.lastCycleAt).toBe(day0);
  const state0 = await row(page, 'trip');
  const active0 = state0.placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
  expect(active0.length).toBeLessThan(16);

  await page.clock.setFixedTime(day8);
  await page.reload();
  await ready(page);
  await expect.poll(async () => (await row(page, 'trip'))?.lastCycleAt).toBe(day8);
  const state1 = await row(page, 'trip');
  const active1 = state1.placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
  const entered = active1.filter(id => !active0.includes(id));
  const exited = active0.filter(id => !active1.includes(id));
  expect(entered.length).toBeGreaterThanOrEqual(1);
  expect(entered.length).toBeLessThanOrEqual(Math.ceil(active0.length * 0.3));
  expect(exited.length).toBe(entered.length);

  await page.clock.setFixedTime(day8 + 60_000);
  await page.reload();
  await ready(page);
  const state2 = await row(page, 'trip');
  const active2 = state2.placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
  expect(state2.lastCycleAt).toBe(day8);
  expect(active2).toEqual(active1);
});

test('E-77 다른 조각 섞기 교체와 빈 책갈피 조각 수 불변', async ({ page }) => {
  await seedMany(page, 16, 'trip');
  await page.goto(url);
  await ready(page);
  const initialActive = (await row(page, 'trip')).placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
  const limit = initialActive.length;

  await page.locator('#nbShuffleBtn').click();
  await expect.poll(async () =>
    (await row(page, 'trip')).placements.filter(p => p.removedAt === null).map(p => p.itemId).sort().join(',')
  ).not.toBe(initialActive.join(','));
  const afterShuffle = (await row(page, 'trip')).placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
  expect(afterShuffle.length).toBeLessThanOrEqual(limit);

  // 책갈피가 비어 있는 노트에서는 섞기 시 조각 집합과 수가 변하지 않는다.
  await page.evaluate(async () => {
    const db = await new Promise(resolve => {
      const req = indexedDB.open('collage-notes');
      req.onsuccess = () => resolve(req.result);
    });
    const tx = db.transaction(['books', 'items'], 'readwrite');
    tx.objectStore('books').put({ id: 'few', name: '적은 노트', isDefault: false, coverPreset: 'cover-2', themeId: 'grid', createdAt: 1, updatedAt: 1, deletedAt: null });
    for (let i = 0; i < 2; i++) {
      tx.objectStore('items').put({
        id: 'few-' + i, type: 'text', bookId: 'few', content: '적은 조각 ' + i, title: '적은 ' + i,
        tags: [], color: '#a9b8bd', sourceUrl: null, thumbnailLocalUri: null, thumbnailSource: 'procedural',
        createdAt: 10 + i, updatedAt: 10 + i, deletedAt: null, seenCount: 0, lastSeenAt: null,
      });
    }
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = reject; });
    db.close();
  });
  await page.goto(home + '/book/few');
  await expect(page.locator('#nbSpread button[data-item-id]')).toHaveCount(2);
  await expect.poll(async () => (await row(page, 'few', 'collageStates'))?.placements.length).toBe(2);
  const fewBefore = (await row(page, 'few', 'collageStates')).placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
  await page.locator('#nbShuffleBtn').click();
  await expect(page.locator('#nbSpread button[data-item-id]')).toHaveCount(2);
  const fewAfter = (await row(page, 'few', 'collageStates')).placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
  expect(fewAfter).toEqual(fewBefore);
});

test('E-78 + 빠른 작성 최상위 추가와 S-03 파일 드롭 좌표 배치', async ({ page }) => {
  await seed(page, ['text']);
  await page.goto(url);
  const [first] = await ready(page);

  await page.locator('#nbQuickAddBtn').click();
  const compose = page.locator('dialog#nbComposeDialog');
  await expect(compose).toBeVisible();
  await compose.locator('#typingInput').fill('플러스 버튼 추가');
  await compose.locator('#typingSaveBtn').click();
  await expect(compose).toBeHidden();
  await expect(page.locator('#nbSpread button[data-item-id]')).toHaveCount(2);
  await expect.poll(async () => (await row(page, 'trip'))?.placements?.filter(p => p.removedAt === null).length).toBe(2);
  const afterButton = (await row(page, 'trip')).placements.filter(p => p.removedAt === null).sort((a, b) => b.z - a.z);
  expect(afterButton[0].z).toBeGreaterThan(first.z);

  // S-03 2D 캔버스 특정 좌표에 이미지 파일 드롭 → 해당 좌표 근처 최상위 배치 및 현재 노트 소속 저장
  const dropInfo = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    canvas.getContext('2d').fillStyle = '#36a8b9';
    canvas.getContext('2d').fillRect(0, 0, 64, 64);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const surface = document.querySelector('#nbSpread [data-paper] > div');
    const rect = surface.getBoundingClientRect();
    const clientX = rect.left + rect.width * 0.65;
    const clientY = rect.top + rect.height * 0.4;
    const expectedX = (clientX - rect.left) / rect.width - 0.5;
    const expectedY = ((clientY - rect.top) / rect.height - 0.5) * (600 / 900);
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'drop-spot.png', { type: 'image/png' }));
    const opts = { dataTransfer: dt, bubbles: true, cancelable: true, clientX, clientY };
    const main = document.querySelector('#notebookView');
    main.dispatchEvent(new DragEvent('dragover', opts));
    main.dispatchEvent(new DragEvent('drop', opts));
    return { expectedX, expectedY };
  });

  await expect(page.locator('#nbSpread button[data-item-id]')).toHaveCount(3);
  await expect.poll(async () => (await row(page, 'trip'))?.placements?.filter(p => p.removedAt === null).length).toBe(3);
  const state = await row(page, 'trip');
  const topPlacement = [...state.placements].filter(p => p.removedAt === null).sort((a, b) => b.z - a.z)[0];
  expect(topPlacement.x).toBeCloseTo(dropInfo.expectedX, 1);
  expect(topPlacement.y).toBeCloseTo(dropInfo.expectedY, 1);
  const droppedItem = await row(page, topPlacement.itemId);
  expect(droppedItem.bookId).toBe('trip');
  expect(droppedItem.type).toBe('image');
});
