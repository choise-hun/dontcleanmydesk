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
    window.frame = poses.map(p => ({ ...p, px: spread.cx + p.x * spread.width, py: spread.cy + p.y * spread.width }));
  }));
}

async function row(page, id = 'trip') {
  return page.evaluate(key => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onsuccess = () => {
      const store = key === 'trip' ? 'collageStates' : 'items';
      const request = open.result.transaction(store).objectStore(store).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = reject;
      open.result.close();
    };
  }), id);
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
  await expect(page.locator('#memoEditor')).toHaveCount(0);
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
  await expect(page.locator('#memoEditor')).toHaveCount(0);
  expect((await row(page, top.id)).seenCount).toBe(0);
  await page.mouse.click(top.px, top.py);
  await expect(page.locator('#memoEditor')).toBeVisible();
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
  await expect(page.getByRole('status')).toHaveText('콜라주를 불러오지 못해 목록으로 보여드려요.');
  // CanvasKit reports the injected network failure independently of its rejected boot promise.
  const injectedError = await abort;
  expect(pageErrors.get(page).shift()).toBe(injectedError.message);
  const first = page.locator('#book-collage li button').first();
  await expect(first).toHaveText('여행 link');
  await first.click();
  await expect(page.locator('#memoEditor')).toBeVisible();
});
