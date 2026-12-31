const { test, expect } = require('@playwright/test');
const { checkLayout } = require('../support/layout-check');
const home = process.env.WP2_BASE_URL || 'http://localhost:8081';
const book = {
  id: 'b',
  name: '로컬',
  period: null,
  coverPreset: 'cover-1',
  coverLocalUri: null,
  coverRemoteKey: null,
  themeId: null,
  isDefault: true,
  lastView: 'list',
  createdAt: 1,
  updatedAt: 2,
  deletedAt: null,
};

test('V4 V6 v3 → v4 · 설정 펼침과 보류 보존', async ({ page }) => {
  let remote = { ...book, name: '서버', coverPreset: 'zine-3', updatedAt: 9 };
  const requests = [];
  await page.route('**/v1/sync/**', (route) => {
    const req = route.request();
    const headers = {
      'X-Sync-Write-Version': '2',
      'Access-Control-Expose-Headers': 'X-Sync-Write-Version',
      'Access-Control-Allow-Origin': '*',
    };
    const empty = { books: [], items: [], attachments: [], collageStates: [] };
    if (req.method() === 'POST') {
      requests.push(req.postDataJSON());
      remote = requests.at(-1).books[0];
      return route.fulfill({ headers, json: { applied: { ...empty, books: ['b'] }, conflicts: empty, cursor: 20 } });
    }
    return route.fulfill({ headers, json: { ...empty, books: [remote], nextCursor: 10, hasMore: false } });
  });
  await page.route(home + '/seed', (route) => route.fulfill({ contentType: 'text/html', body: 'seed' }));
  await page.goto(home + '/seed');
  await page.evaluate(
    (row) =>
      new Promise((resolve, reject) => {
        localStorage.setItem(
          'dcmd.auth',
          JSON.stringify({
            access_token: 'local',
            refresh_token: 'test',
            expires_at: 2e9,
            user: { id: 'owner', email: 'a@example.test' },
          }),
        );
        const r = indexedDB.open('collage-notes', 3);
        r.onupgradeneeded = () => {
          for (const name of ['books', 'items', 'attachments', 'collageStates', 'files'])
            r.result.createObjectStore(name, { keyPath: name === 'collageStates' ? 'bookId' : name === 'files' ? 'key' : 'id' });
          const meta = r.result.createObjectStore('meta');
          meta.put('owner', 'syncUserId');
          meta.put({ books: ['b'] }, 'syncDirty');
          r.transaction.objectStore('books').put(row);
          r.transaction.objectStore('files').put({ key: 'test', blob: new Blob(['abc']) });
        };
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          r.result.close();
          resolve();
        };
      }),
    book,
  );
  const old = await page.context().newPage();
  await old.route(home + '/seed', (route) => route.fulfill({ contentType: 'text/html', body: 'old' }));
  await old.goto(home + '/seed');
  await old.evaluate(
    () =>
      new Promise((resolve) => {
        const r = indexedDB.open('collage-notes', 3);
        r.onsuccess = () => {
          window.db = r.result;
          window.db.onversionchange = () => {
            window.waiting = true;
          };
          resolve();
        };
      }),
  );
  await page.goto(home + '/settings');
  await old.waitForFunction(() => window.waiting === true);
  expect(await old.evaluate(() => window.db.version)).toBe(3);
  await old.close();
  await page.reload();
  await expect(page.locator('#settingsReview')).toBeVisible({ timeout: 15000 });
  expect(requests).toHaveLength(0);
  expect(
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const r = indexedDB.open('collage-notes', 4);
          r.onsuccess = () => {
            const q = r.result.transaction('files').objectStore('files').get('test');
            q.onsuccess = async () => {
              resolve(await q.result.blob.text());
              r.result.close();
            };
          };
        }),
    ),
  ).toBe('abc');
  await page.locator('#settingsReview').click();
  await expect(page.locator('#syncReview')).toContainText('슬레이트');
  for (const width of [390, 768, 1150, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const { fails } = await checkLayout(page, { width });
    expect(fails).toEqual([]);
    await page.screenshot({ path: test.info().outputPath('review-' + width + '.png'), fullPage: true });
  }
  await page.getByText('나중에 결정', { exact: true }).click();
  expect(requests).toHaveLength(0);
  await page.locator('#settingsReview').click();
  await page.getByText('이 기기 이름 반영', { exact: true }).click();
  await page.getByText('선택한 변경 반영', { exact: true }).click();
  await page.getByText('버리고 계속', { exact: true }).click();
  await expect.poll(() => requests.length).toBe(1);
  expect(remote).toMatchObject({ name: '로컬', coverPreset: 'zine-3' });
  expect(
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const r = indexedDB.open('collage-notes', 3);
          r.onerror = () => resolve(r.error.name);
          r.onsuccess = () => resolve('opened');
        }),
    ),
  ).toBe('VersionError');
});
