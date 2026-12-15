'use strict';

const { test, expect } = require('@playwright/test');
const { checkLayout } = require('../support/layout-check');
const home = process.env.WP2_BASE_URL || 'http://localhost:8081';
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
      tx.objectStore('books').put({ id, name: '여행', isDefault: false, coverPreset: 'cover-3',
        createdAt: 1, updatedAt: 1, deletedAt: id === 'deleted' ? Date.now() : null });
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
  await page.addInitScript(() => document.addEventListener('collage-poses', ({ detail }) => {
    const { poses, spread } = detail;
    window.lastSpread = spread;
    window.frame = poses.map(p => ({ ...p, px: spread.cx + p.x * spread.width, py: spread.cy + p.y * spread.width }));
  }));
}

async function row(page, id = 'trip', store = id === 'trip' ? 'collageStates' : 'items') {
  return page.evaluate(({ key, store }) => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onsuccess = () => {
      const request = open.result.transaction(store).objectStore(store).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
      open.result.close();
    };
  }), { key: id, store });
}

async function ready(page) {
  await expect(page.locator('#book-collage canvas')).toBeVisible({ timeout: 15000 });
  await page.waitForFunction(() => window.frame?.length);
  return page.evaluate(() => window.frame[0]);
}

async function restore(page, saved) {
  await page.reload();
  const pose = await ready(page);
  expect(pose).toMatchObject({ x: saved.x, y: saved.y, scale: saved.scale, z: saved.z });
  expect(pose.rotation * 180 / Math.PI).toBeCloseTo(saved.rotation, 6);
}

test('E-70 real skins, loading, empty and missing', async ({ page }) => {
  await seed(page, ['image', 'text', 'music', 'video', 'link']);
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  await page.route('**/canvaskit.wasm', async route => { await gate; await route.continue(); });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('노트를 펼치는 중…')).toBeVisible();
  resume();
  await ready(page);
  await expect(page.locator('[data-collage-surface]')).toHaveAttribute('aria-busy', 'false');
  await expect.poll(() => page.evaluate(() => window.frame.map(p => p.id).sort()))
    .toEqual(['image', 'link', 'music', 'text', 'video']);
  await page.goto(home + '/book/empty');
  await expect(page.getByText('첫 조각을 끼워 보세요')).toBeVisible();
  for (const id of ['deleted', 'missing']) {
    await page.goto(home + '/book/' + id);
    await expect(page.getByText('이 노트를 찾을 수 없어요.')).toBeVisible();
    await expect(page.getByText('홈으로 돌아가기')).toHaveAttribute('href', '/');
  }
});

test('E-71 drag, persist and restore', async ({ page }) => {
  await seed(page);
  await page.goto(url);
  const p = await ready(page);
  await page.mouse.move(p.px, p.py);
  await page.mouse.down();
  await page.mouse.move(p.px > 600 ? p.px - 90 : p.px + 90, p.py, { steps: 6 });
  // Release at rest, outside the 80ms throw sample window.
  await page.waitForFunction(start => window.frame[0].lift === 1 && performance.now() - start > 80,
    await page.evaluate(() => performance.now()));
  await page.mouse.up();
  await expect.poll(async () => (await row(page))?.placements[0].z, { intervals: [30], timeout: 300 }).toBeGreaterThan(p.z);
  const saved = (await row(page)).placements[0];
  expect(saved.x).not.toBe(p.x);
  expect(saved.touchedAt).toBeGreaterThan(saved.placedAt);
  await expect(page.locator('#memoDialog')).toHaveCount(0);
  await restore(page, saved);
});

test('E-72 tap counts once, exit counts only untapped', async ({ page }) => {
  await seed(page, ['text', 'image']);
  await page.goto(url);
  await ready(page);
  const [top, other] = await page.evaluate(() => [...window.frame].sort((a,b) => b.z - a.z));
  await page.mouse.move(top.px, top.py);
  await page.mouse.down();
  await page.waitForFunction(start => performance.now() - start >= 250, await page.evaluate(() => performance.now()));
  await page.mouse.up();
  await expect(page.locator('#memoDialog')).toHaveCount(0);
  expect((await row(page, top.id)).seenCount).toBe(0);
  await page.mouse.click(top.px, top.py);
  await expect(page.locator('#memoDialog')).toBeVisible();
  await expect.poll(async () => (await row(page, top.id)).seenCount).toBe(1);
  const seen = (await row(page, top.id)).lastSeenAt;
  expect(seen).toBeGreaterThan(0);
  expect((await row(page)).placements.find(p => p.itemId === top.id).touchedAt).toBe(seen);
  await page.locator('#editorBack').click();
  await page.getByRole('button', { name: '홈으로' }).click();
  await expect.poll(async () => (await row(page, other.id)).seenCount).toBe(1);
  expect((await row(page, top.id)).seenCount).toBe(1);
});

test('E-73 wheel rotates and shift scales', async ({ page }) => {
  await seed(page);
  await page.goto(url);
  const p = await ready(page);
  await page.mouse.move(p.px, p.py);
  await page.mouse.wheel(0, -100);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await row(page))?.placements[0].scale).toBeCloseTo(p.scale + 0.05, 6);
  const saved = (await row(page)).placements[0];
  expect(saved.rotation).toBeCloseTo(p.rotation * 180 / Math.PI + 5, 6);
  await restore(page, saved);
});

test('E-74 fallback list and four widths', async ({ page }) => {
  await seed(page, ['image', 'text', 'music', 'video', 'link']);
  await page.setViewportSize({ width: 320, height: 820 });
  await page.goto(url);
  await ready(page);
  for (const width of [320, 390, 768, 1150]) {
    await page.setViewportSize({ width, height: 820 });
    await expect.poll(() => page.locator('#book-collage canvas').first().evaluate(e => e.clientWidth)).toBe(width);
    expect((await checkLayout(page, { width })).fails).toEqual([]);
    await page.waitForFunction(() => document.querySelector('[data-collage-surface]').ariaBusy === 'false');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({ path: 'test-results/layout-shots/book-' + width + '.png' });
  }
  const abort = page.waitForEvent('pageerror', error =>
    error.message.startsWith('Aborted(both async and sync fetching of the wasm failed)'));
  await page.route('**/canvaskit.wasm', route => route.abort());
  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: '콜라주를 불러오지 못해 목록으로 보여드려요.' })).toBeVisible();
  // CanvasKit reports the injected network failure independently of its rejected boot promise.
  const injectedError = await abort;
  expect(pageErrors.get(page).shift()).toBe(injectedError.message);
  const first = page.locator('#book-collage li button').first();
  await expect(first).toHaveText('여행 link');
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
      id: bookId, name: '다량 노트', isDefault: false, coverPreset: 'cover-4',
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
  await page.addInitScript(() => document.addEventListener('collage-poses', ({ detail }) => {
    const { poses, spread } = detail;
    window.lastSpread = spread;
    window.frame = poses.map(p => ({ ...p, px: spread.cx + p.x * spread.width, py: spread.cy + p.y * spread.width }));
  }));
}

test('E-75 S-01 표지 탭으로 진입하고 홈에서 새 메모 추가 후 재진입 시 최상위에 얹힌다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  pageErrors.set(page, errors);
  await page.addInitScript(() => document.addEventListener('collage-poses', ({ detail }) => {
    const { poses, spread } = detail;
    window.lastSpread = spread;
    window.frame = poses.map(p => ({ ...p, px: spread.cx + p.x * spread.width, py: spread.cy + p.y * spread.width }));
  }));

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
  const defaultBookId = await coverBtn.getAttribute('data-book-id');
  await coverBtn.click();
  await expect(page).toHaveURL(new RegExp(`/book/${defaultBookId}$`));
  await ready(page);
  await expect.poll(() => page.evaluate(() => window.frame.length)).toBe(2);
  const before = await page.evaluate(() => window.frame.map(p => ({ id: p.id, x: p.x, y: p.y, z: p.z })));
  const maxZBefore = Math.max(...before.map(p => p.z));

  await page.getByRole('button', { name: '홈으로' }).click();
  await expect(page.locator('#typingInput')).toBeVisible();
  await page.getByRole('radio', { name: '여행' }).check();
  await page.locator('#typingInput').fill('새로 끼운 메모');
  await page.locator('#typingSaveBtn').click();
  await expect(page.locator('#typingInput')).toHaveValue('');
  const newItemId = await page.locator('#memoList > li').first().getAttribute('data-item-id');

  await page.locator(`#notesStrip li > button[data-book-id="${defaultBookId}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/book/${defaultBookId}$`));
  await ready(page);
  await expect.poll(() => page.evaluate(() => window.frame.length)).toBe(3);
  const after = await page.evaluate(() => window.frame.map(p => ({ id: p.id, x: p.x, y: p.y, z: p.z })));
  const added = after.find(p => p.id === newItemId);
  expect(added).toBeTruthy();
  expect(added.z).toBeGreaterThan(maxZBefore);
  for (const prev of before) {
    const kept = after.find(p => p.id === prev.id);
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

  // +8일 시계로 재진입하면 7일 이상 지난 조각 일부가 책갈피 속 조각과 교체된다.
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

  // 같은 날 재진입 시 재순환하지 않고 배치가 동일하게 유지된다.
  await page.clock.setFixedTime(day8 + 60_000);
  await page.reload();
  await ready(page);
  const state2 = await row(page, 'trip');
  const active2 = state2.placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
  expect(state2.lastCycleAt).toBe(day8);
  expect(active2).toEqual(active1);
});

test('E-77 구석 끌어당기기·Shift+S 쏟아내기와 800ms 연타 방어, 빈 책갈피 불변', async ({ page }) => {
  await seedMany(page, 16, 'trip');
  await page.goto(url);
  await ready(page);
  await expect.poll(async () => (await row(page, 'trip'))?.placements.length).toBeGreaterThan(0);

  const initialActive = (await row(page, 'trip')).placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
  const limit = initialActive.length;

  // 4개 모서리 64x64 영역 중 조각이 덮지 않은 시작점을 찾아 56px 안쪽으로 끌어당긴다.
  const pull = await page.evaluate(() => {
    const s = window.lastSpread;
    const left = Math.max(0, s.cx - s.width / 2);
    const right = s.cx + s.width / 2;
    const top = s.cy - s.height / 2;
    const bottom = s.cy + s.height / 2;
    const corners = [
      { x: left, y: top, sx: 1, sy: 1 },
      { x: right, y: top, sx: -1, sy: 1 },
      { x: left, y: bottom, sx: 1, sy: -1 },
      { x: right, y: bottom, sx: -1, sy: -1 },
    ];
    for (const c of corners) {
      for (const offset of [6, 18, 34, 50]) {
        const x = c.x + c.sx * offset;
        const y = c.y + c.sy * offset;
        const hit = window.frame.some(p => Math.hypot(p.px - x, p.py - y) < 80);
        if (!hit) return { startX: x, startY: y, endX: x + c.sx * 60, endY: y + c.sy * 60 };
      }
    }
    const c = corners[0];
    return { startX: c.x + 6, startY: c.y + 6, endX: c.x + 66, endY: c.y + 66 };
  });

  await page.mouse.move(pull.startX, pull.startY);
  await page.mouse.down();
  await page.mouse.move(pull.endX, pull.endY, { steps: 6 });
  await page.mouse.up();

  await expect.poll(async () => {
    const active = (await row(page, 'trip')).placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
    return active.join(',');
  }).not.toBe(initialActive.join(','));

  const afterPull = (await row(page, 'trip')).placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
  expect(afterPull.length).toBeLessThanOrEqual(limit);

  // 800ms 경과 후 Shift+S를 연속 두 번 누르면 첫 번째만 발동하고 800ms 쿨다운 내 두 번째는 무시된다.
  await page.waitForFunction(start => performance.now() - start >= 850, await page.evaluate(() => performance.now()));
  await page.locator('[data-collage-surface]').focus();
  const spillEvents = await page.evaluate(() => {
    let count = 0;
    const surface = document.querySelector('[data-collage-surface]');
    const onPoses = () => { count++; };
    document.addEventListener('collage-poses', onPoses);
    surface.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', shiftKey: true, bubbles: true, cancelable: true }));
    surface.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', shiftKey: true, bubbles: true, cancelable: true }));
    document.removeEventListener('collage-poses', onPoses);
    return count;
  });
  expect(spillEvents).toBe(1);
  await expect.poll(async () => {
    const active = (await row(page, 'trip')).placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
    return active.join(',');
  }).not.toBe(afterPull.join(','));
  const afterKey = (await row(page, 'trip')).placements.filter(p => p.removedAt === null).map(p => p.itemId).sort();
  expect(afterKey.length).toBeLessThanOrEqual(limit);

  // 책갈피가 비어 있는 노트에서는 쏟아내기 발동 시 조각 수와 상태가 변하지 않는다.
  await page.evaluate(async () => {
    const db = await new Promise(resolve => {
      const req = indexedDB.open('collage-notes');
      req.onsuccess = () => resolve(req.result);
    });
    const tx = db.transaction(['books', 'items'], 'readwrite');
    tx.objectStore('books').put({ id: 'few', name: '적은 노트', isDefault: false, coverPreset: 'cover-2', createdAt: 1, updatedAt: 1, deletedAt: null });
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
  await ready(page);
  await expect.poll(async () => (await row(page, 'few', 'collageStates'))?.placements.length).toBe(2);
  const fewBefore = await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onsuccess = () => {
      const req = open.result.transaction('collageStates').objectStore('collageStates').get('few');
      req.onsuccess = () => resolve(req.result);
      req.onerror = reject;
      open.result.close();
    };
  }));
  await page.locator('[data-collage-surface]').focus();
  await page.keyboard.press('Shift+S');
  await page.waitForFunction(start => performance.now() - start >= 300, await page.evaluate(() => performance.now()));
  const fewAfter = await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onsuccess = () => {
      const req = open.result.transaction('collageStates').objectStore('collageStates').get('few');
      req.onsuccess = () => resolve(req.result);
      req.onerror = reject;
      open.result.close();
    };
  }));
  expect(fewAfter.placements.filter(p => p.removedAt === null).map(p => p.itemId).sort())
    .toEqual(fewBefore.placements.filter(p => p.removedAt === null).map(p => p.itemId).sort());
  expect(fewAfter.updatedAt).toBe(fewBefore.updatedAt);
});

test('E-78 빈 책상 더블 탭·+ 빠른 작성 최상위 추가와 S-03 파일 드롭 좌표 배치', async ({ page }) => {
  await seed(page, ['text']);
  await page.goto(url);
  const first = await ready(page);

  // 조각이 없는 빈 영역 좌표를 찾아 더블 탭한다.
  const emptySpot = await page.evaluate(() => {
    const rect = document.querySelector('[data-collage-surface]').getBoundingClientRect();
    const candidates = [
      { x: rect.left + 90, y: rect.top + 90 },
      { x: rect.right - 90, y: rect.top + 90 },
      { x: rect.left + 90, y: rect.bottom - 90 },
    ];
    return candidates.find(pt => window.frame.every(p => Math.hypot(p.px - (pt.x - rect.left), p.py - (pt.y - rect.top)) > 120)) || candidates[0];
  });
  await page.mouse.click(emptySpot.x, emptySpot.y);
  await page.mouse.click(emptySpot.x, emptySpot.y);
  await expect(page.locator('#bookQuick')).toBeVisible();
  await page.locator('#bookQuick textarea').fill('더블 탭으로 추가');
  await page.locator('#bookQuick button[type="submit"]').click();
  await expect(page.locator('#bookQuick')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.frame.length)).toBe(2);
  const afterDoubleTap = await page.evaluate(() => [...window.frame].sort((a, b) => b.z - a.z));
  expect(afterDoubleTap[0].z).toBeGreaterThan(first.z);

  // + 버튼 빠른 작성으로 최상위 조각 추가
  await page.getByRole('button', { name: '메모 추가' }).click();
  await expect(page.locator('#bookQuick')).toBeVisible();
  await page.locator('#bookQuick textarea').fill('플러스 버튼 추가');
  await page.locator('#bookQuick button[type="submit"]').click();
  await expect(page.locator('#bookQuick')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.frame.length)).toBe(3);
  const afterButton = await page.evaluate(() => [...window.frame].sort((a, b) => b.z - a.z));
  expect(afterButton[0].z).toBeGreaterThan(afterDoubleTap[0].z);

  // S-03 캔버스 특정 좌표에 이미지 파일 드롭 → 해당 좌표 근처 최상위 배치 및 현재 노트 소속 저장
  const dropInfo = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    canvas.getContext('2d').fillStyle = '#36a8b9';
    canvas.getContext('2d').fillRect(0, 0, 64, 64);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const surface = document.querySelector('[data-collage-surface]');
    const rect = surface.getBoundingClientRect();
    const clientX = rect.left + rect.width * 0.65;
    const clientY = rect.top + rect.height * 0.4;
    const expectedX = ((clientX - rect.left) - window.lastSpread.cx) / window.lastSpread.width;
    const expectedY = ((clientY - rect.top) - window.lastSpread.cy) / window.lastSpread.width;
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'drop-spot.png', { type: 'image/png' }));
    const opts = { dataTransfer: dt, bubbles: true, cancelable: true, clientX, clientY };
    surface.dispatchEvent(new DragEvent('dragover', opts));
    surface.dispatchEvent(new DragEvent('drop', opts));
    return { expectedX, expectedY };
  });

  await expect.poll(() => page.evaluate(() => window.frame.length)).toBe(4);
  const state = await row(page, 'trip');
  const topPlacement = [...state.placements].filter(p => p.removedAt === null).sort((a, b) => b.z - a.z)[0];
  expect(topPlacement.x).toBeCloseTo(dropInfo.expectedX, 1);
  expect(topPlacement.y).toBeCloseTo(dropInfo.expectedY, 1);
  const droppedItem = await row(page, topPlacement.itemId);
  expect(droppedItem.bookId).toBe('trip');
  expect(droppedItem.type).toBe('image');
});
