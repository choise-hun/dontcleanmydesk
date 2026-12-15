'use strict';

const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { test, expect } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const quickInput = (page) => page.locator('#typingInput');
const rows = (page) => page.locator('#memoList > li');
const editor = (page) => page.locator('#memoDialog');

async function start(page) {
  await page.goto(HOME);
  await expect(page.locator('#memoEmpty')).toBeVisible();
}

async function saveQuick(page, text) {
  await quickInput(page).fill(text);
  await page.locator('#typingSaveBtn').click();
  await expect(quickInput(page)).toHaveValue('');
}

async function readItemsFromDb(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('items');
      const req = tx.objectStore('items').getAll();
      tx.onabort = () => { db.close(); reject(tx.error); };
      tx.oncomplete = () => { db.close(); resolve(req.result); };
    };
  }));
}

function makePngBuffer() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2z0AAAAASUVORK5CYII=',
    'base64',
  );
}

test('E-23 리뷰: 전달된 초안은 추가 편집 없이 이탈 또는 자동저장으로 저장된다', async ({ page }) => {
  await start(page);
  await quickInput(page).fill('전달된 초안');
  await page.locator('#quickExpand').click();
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();
  expect(await readItemsFromDb(page)).toMatchObject([{ content: '전달된 초안' }]);
  await expect(quickInput(page)).toHaveValue('');

  await quickInput(page).fill('추가 편집 없는 자동저장');
  await page.locator('#quickExpand').click();
  await expect(page.locator('#editorStatus')).toHaveText('저장됨');
  expect(await readItemsFromDb(page)).toMatchObject([
    { content: '전달된 초안' },
    { content: '추가 편집 없는 자동저장' },
  ]);
});

test('E-23 리뷰: 새 메모와 초기 태그는 실패 시 함께 롤백되고 재시도로 한 번 저장된다', async ({ page }) => {
  await page.clock.install({ time: 0 });
  await start(page);
  await page.clock.pauseAt(60_000);
  await quickInput(page).fill('태그 있는 초안');
  await page.locator('#quickExpand').click();
  const tag = page.getByRole('textbox', { name: '태그 추가' });
  await tag.fill('여행');
  await tag.press('Enter');
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (row, ...args) {
      if (this.name === 'items' && row.tags.includes('여행')) {
        IDBObjectStore.prototype.put = put;
        throw new DOMException('Full', 'QuotaExceededError');
      }
      return put.call(this, row, ...args);
    };
  });
  await page.locator('#editorBack').click();
  await expect(page.locator('#editorError')).toContainText('저장 공간이 부족해');
  expect(await readItemsFromDb(page)).toHaveLength(0);
  await page.getByRole('button', { name: '재시도' }).click();
  await expect(page.locator('#editorStatus')).toHaveText('저장됨');
  expect(await readItemsFromDb(page)).toMatchObject([{ content: '태그 있는 초안', tags: ['여행'] }]);
});

test('E-23 리뷰: 저장 응답에서 외부 제목을 반영하고 대기 중 입력한 본문을 보존한다', async ({ page, context }) => {
  await start(page);
  await saveQuick(page, '기존 본문');
  await quickInput(page).blur();
  await rows(page).first().locator('button').click();
  await expect(editor(page)).toBeVisible();
  const otherTab = await context.newPage();
  await otherTab.goto(HOME);
  await rows(otherTab).first().locator('button').click();
  await otherTab.locator('#editorTitle').fill('다른 탭 제목');
  await otherTab.locator('#editorBack').click();
  await expect(editor(otherTab)).toBeHidden();
  await otherTab.close();

  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, ...args) {
      const tx = transaction.call(this, stores, mode, ...args);
      if (mode === 'readwrite' && stores.includes('items')) {
        IDBDatabase.prototype.transaction = transaction;
        tx.addEventListener('complete', (event) => {
          const handler = tx.oncomplete;
          tx.oncomplete = null;
          window.__releaseEditorSave = () => handler.call(tx, event);
        }, { once: true });
      }
      return tx;
    };
  });
  const body = page.locator('#editorBody');
  await body.fill('첫 본문 변경');
  await page.waitForFunction(() => typeof window.__releaseEditorSave === 'function');
  await body.fill('응답 대기 중 입력한 본문');
  await page.evaluate(() => window.__releaseEditorSave());
  await expect(page.locator('#editorTitle')).toHaveValue('다른 탭 제목');
  await expect(body).toHaveValue('응답 대기 중 입력한 본문');
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();
  expect(await readItemsFromDb(page)).toMatchObject([
    { title: '다른 탭 제목', content: '응답 대기 중 입력한 본문' },
  ]);
});

test('E-24 리뷰: 본문 URL을 저장하면 같은 편집 세션에서 링크가 갱신된다', async ({ page }) => {
  await start(page);
  await saveQuick(page, '텍스트 메모');
  await quickInput(page).blur();
  await rows(page).first().locator('button').click();
  await expect(editor(page)).toBeVisible();
  for (const url of ['https://example.com/first', 'https://example.com/replacement']) {
    await page.locator('#editorBody').fill(url);
    await expect(editor(page).getByRole('link')).toHaveAttribute('href', url);
    await expect(editor(page).getByRole('link')).toHaveText(url);
  }
});

test('E-23 작성·자동저장 타이밍·IME·이탈 flush·실패 재시도·동시성 가드', async ({ page }) => {
  await page.clock.install();
  await page.goto(HOME);
  await page.clock.runFor(50);
  await expect(page.locator('#memoEmpty')).toBeVisible();

  // 1. 홈 초안을 확장 버튼으로 전달 → 499ms 미저장 / 500ms 저장
  await quickInput(page).fill('확장 초안');
  await page.locator('#quickExpand').click();
  await expect(editor(page)).toBeVisible();
  await expect(page.locator('#editorBody')).toHaveValue('확장 초안');

  await page.locator('#editorBody').fill('자동 저장 본문');
  await page.clock.runFor(499);
  expect(await readItemsFromDb(page)).toHaveLength(0);
  await expect(page.locator('#editorStatus')).not.toHaveText('저장됨');

  await page.clock.runFor(10);
  await expect(page.locator('#editorStatus')).toHaveText('저장됨');
  expect(await readItemsFromDb(page)).toHaveLength(1);
  // 커밋된 초안은 홈 입력에서 비워진다.
  await expect(quickInput(page)).toHaveValue('');

  // 2. IME 조합 중에는 500ms가 지나도 저장하지 않고 조합 종료 후 500ms에 저장
  await page.locator('#editorBody').evaluate((el) => {
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
  });
  await page.locator('#editorBody').fill('자동 저장 본문 조합중');
  await page.clock.runFor(600);
  let stored = await readItemsFromDb(page);
  expect(stored[0].content).toBe('자동 저장 본문');

  await page.locator('#editorBody').evaluate((el) => {
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
  });
  await page.clock.runFor(510);
  await expect(page.locator('#editorStatus')).toHaveText('저장됨');
  stored = await readItemsFromDb(page);
  expect(stored[0].content).toBe('자동 저장 본문 조합중');

  // 3. 빠른 연속 입력에도 중복 행이 생기지 않는다
  for (const text of ['연속 1', '연속 2', '연속 3']) {
    await page.locator('#editorBody').fill(text);
    await page.clock.runFor(100);
  }
  await page.clock.runFor(510);
  stored = await readItemsFromDb(page);
  expect(stored).toHaveLength(1);
  expect(stored[0].content).toBe('연속 3');

  // 4. 500ms 이전 뒤로 이탈 시 즉시 flush 후 닫힘
  await page.locator('#editorBody').fill('이탈 flush 본문');
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('이탈 flush 본문');
});

test('E-23b 저장 실패 재시도·편집 폐기·충돌·늦은 응답 격리', async ({ page }) => {
  await start(page);
  await saveQuick(page, '메모 A');
  await saveQuick(page, '메모 B');
  await expect(rows(page)).toHaveCount(2);
  await quickInput(page).blur();

  // 1. 저장 실패 시 모달 유지·재시도·편집 폐기
  await page.evaluate(() => {
    window.__origPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'items') throw new DOMException('Full', 'QuotaExceededError');
      return window.__origPut.apply(this, args);
    };
  });
  await rows(page).nth(1).locator('button').click();
  await expect(editor(page)).toBeVisible();
  await page.locator('#editorBody').fill('실패할 수정');
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeVisible();
  await expect(page.locator('#editorError')).toContainText('저장 공간이 부족해 저장하지 못했어요.');
  await expect(page.getByRole('button', { name: '재시도' })).toBeVisible();
  await page.getByRole('button', { name: '편집 폐기' }).click();
  await expect(editor(page)).toBeHidden();
  await expect(rows(page).nth(1)).toContainText('메모 A');
  await rows(page).nth(1).locator('button').click();
  await page.locator('#editorBody').fill('실패할 수정');
  await page.locator('#editorBack').click();
  await expect(page.locator('#editorError')).toContainText('저장 공간이 부족해 저장하지 못했어요.');

  // 복구 후 재시도
  await page.evaluate(() => { IDBObjectStore.prototype.put = window.__origPut; });
  await page.getByRole('button', { name: '재시도' }).click();
  await expect(page.locator('#editorStatus')).toHaveText('저장됨');
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();

  // 2. 편집 충돌(editor_conflict) 시 다시 열기 안내
  const itemAId = await rows(page).nth(1).getAttribute('data-item-id');
  await rows(page).nth(1).locator('button').click();
  await expect(editor(page)).toBeVisible();
  await page.evaluate((id) => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('items', 'readwrite');
      const store = tx.objectStore('items');
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const row = getReq.result;
        row.content = '외부 수정본';
        row.updatedAt += 1000;
        store.put(row);
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), itemAId);
  await page.locator('#editorBody').fill('내 충돌 수정');
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeVisible();
  await expect(page.locator('#editorError')).toContainText('다른 곳에서 이 메모가 수정되었어요.');
  await expect(page.getByRole('button', { name: '다시 열기' })).toBeVisible();
  await page.getByRole('button', { name: '다시 열기' }).click();
  await expect(page.locator('#editorBody')).toHaveValue('외부 수정본');
  await expect(rows(page).filter({ hasText: '외부 수정본' })).toHaveCount(1);
  await page.locator('#editorBody').fill('최신 내용에서 다시 수정');
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();
  expect((await readItemsFromDb(page)).find((item) => item.id === itemAId).content).toBe('최신 내용에서 다시 수정');
  await page.reload();
  await expect(rows(page)).toHaveCount(2);

  // 3. A 저장 중 닫고 B를 열어도 A 응답이 B 초안을 덮어쓰지 않는다
  await page.evaluate(() => {
    const orig = IDBObjectStore.prototype.put;
    window.__delayNextItemsPut = true;
    window.__putDone = new Promise((resolve) => {
      window.__resolvePutDone = resolve;
    });
    IDBObjectStore.prototype.put = function (...args) {
      const req = orig.apply(this, args);
      if (this.name === 'items' && window.__delayNextItemsPut) {
        window.__delayNextItemsPut = false;
        setTimeout(() => window.__resolvePutDone?.(), 50);
      }
      return req;
    };
  });
  await rows(page).nth(1).locator('button').click();
  await expect(editor(page)).toBeVisible();
  await page.locator('#editorBody').fill('지연 저장 A');
  await expect(page.locator('#editorStatus')).toHaveText('저장됨');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toBeHidden();
  await rows(page).nth(0).locator('button').click();
  await expect(editor(page)).toBeVisible();
  await page.locator('#editorBody').fill('메모 B 새 초안');
  await page.evaluate(() => window.__putDone);
  await expect(page.locator('#editorBody')).toHaveValue('메모 B 새 초안');
});

test('E-24 키보드 진입·서식·태그 필터·노트 이동·첨부/URL·포커스 복귀', async ({ page }) => {
  await start(page);

  // 새 노트 '여행' 생성
  await page.locator('#homeNewBook').click();
  await page.locator('#bookName').fill('여행');
  await page.locator('#bookSave').click();
  await expect(page.locator('#bookSheet')).toBeHidden();

  // 메모 2개(텍스트 + 단독 URL) + 파일 첨부 1개 생성
  await saveQuick(page, '바다 메모');
  await saveQuick(page, 'https://example.com');
  await page.locator('#quickFile').setInputFiles({
    name: 'pixel.png',
    mimeType: 'image/png',
    buffer: makePngBuffer(),
  });
  await page.locator('#typingSaveBtn').click();
  await expect(rows(page)).toHaveCount(3);

  // 1. 키보드 진입 후 제목·Markdown 4종·미리보기·태그·노트 이동
  const targetRowBtn = rows(page).nth(2).locator('button');
  await targetRowBtn.focus();
  await page.keyboard.press('Enter');
  await expect(editor(page)).toBeVisible();

  await page.locator('#editorTitle').fill('제주 일정');
  const body = page.locator('#editorBody');
  await body.fill('굵게');
  await body.evaluate((el) => el.setSelectionRange(0, 2));
  await page.getByRole('button', { name: '굵게' }).click();
  await expect(body).toHaveValue('**굵게**');

  await page.getByRole('button', { name: '기울임' }).click();
  await expect(body).toHaveValue('***굵게***');

  await page.getByRole('button', { name: '글머리 목록' }).click();
  await expect(body).toHaveValue('- ***굵게***');

  await body.fill('첫째\n둘째');
  await body.evaluate((el) => el.setSelectionRange(0, el.value.length));
  await page.getByRole('button', { name: '번호 목록' }).click();
  await expect(body).toHaveValue('1. 첫째\n2. 둘째');

  await body.fill('**강조** 및 *기울임*\n- 항목1\n1. 순서1');
  await page.getByRole('button', { name: '미리보기' }).click();
  const preview = page.locator('[aria-label="미리보기"]');
  await expect(preview.locator('strong')).toHaveText('강조');
  await expect(preview.locator('em')).toHaveText('기울임');
  await expect(preview.locator('ul > li')).toHaveText('항목1');
  await expect(preview.locator('ol > li')).toHaveText('순서1');
  await page.getByRole('button', { name: '미리보기' }).click();

  // 태그 추가·제거·추천
  const tagInput = page.locator('#editorTags input[aria-label="태그 추가"]');
  await tagInput.fill('Travel');
  await tagInput.press('Enter');
  await expect(page.locator('#editorTags')).toContainText('#travel');
  await page.locator('#editorBook').selectOption({ label: '여행' });
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();

  // 2. 태그 탭 100ms 이내 목록 갱신 & 책장 순서 유지
  const shelfBeforeTag = await page.locator('#shelfList > li').evaluateAll((els) => els.map((e) => e.getAttribute('data-book-id')));
  const elapsed = await page.evaluate(async () => {
    const btn = Array.from(document.querySelectorAll('#memoTags button')).find((b) => b.textContent === '#travel');
    const t0 = performance.now();
    btn.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return performance.now() - t0;
  });
  expect(elapsed).toBeLessThanOrEqual(100);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('제주 일정');
  const shelfAfterTag = await page.locator('#shelfList > li').evaluateAll((els) => els.map((e) => e.getAttribute('data-book-id')));
  expect(shelfAfterTag).toEqual(shelfBeforeTag);

  // 태그 필터 해제 시 전체 3건 복원
  await page.locator('#memoTags button', { hasText: '전체' }).click();
  await expect(rows(page)).toHaveCount(3);

  // 3. 기존 파일 메모 열기 & 토큰 앞뒤 편집·보존
  const fileBtn = rows(page).first().locator('button');
  await fileBtn.click();
  await expect(editor(page)).toBeVisible();
  await expect(page.locator('[data-token-id]')).toHaveCount(1);
  // WP-2C-3 D-V4: 평상시에는 원본 링크 없이 이미지를 크게 볼 수 있는 버튼만 보인다.
  await expect(page.getByRole('button', { name: '이미지 크게 보기' })).toBeVisible();
  await expect(page.getByRole('link', { name: /원본 파일 열기/ })).toHaveCount(0);
  await page.locator('#editorBody').fill('사진 설명');
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();
  // 일반 닫기 후 트리거 포커스 복귀
  await expect(fileBtn).toBeFocused();

  // 4. 단독 URL 메모 외부 링크 확인
  await rows(page).nth(1).locator('button').click();
  await expect(page.locator('#memoDialog a[href="https://example.com"]')).toBeVisible();
  await page.locator('#editorBack').click();

  // 5. 태그 필터 중 태그 제거로 트리거가 사라진 경우 #typingInput 포커스 복귀 + 노트 이동 유지
  await rows(page).first().locator('button').click();
  await expect(editor(page)).toBeVisible();
  const secondTagInput = page.locator('#editorTags input[aria-label="태그 추가"]');
  await secondTagInput.fill('travel');
  await secondTagInput.press('Enter');
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();

  await page.locator('#memoTags button', { hasText: '#travel' }).click();
  await expect(rows(page)).toHaveCount(2);
  await rows(page).filter({ hasNotText: '제주 일정' }).locator('button').click();
  await expect(editor(page)).toBeVisible();
  await page.locator('#editorTags button[aria-label="travel 태그 제거"]').click();
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();
  await expect(quickInput(page)).toBeFocused();
  await expect(rows(page)).toHaveCount(1);

  await rows(page).first().locator('button').click();
  await page.locator('#editorBook').selectOption({ label: '첫 노트' });
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();

  // 6. 새로고침 후 최종 상태 유지
  await page.reload();
  await page.locator('#memoTags button', { hasText: '#travel' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('제주 일정');
  await expect(rows(page).first()).toContainText('첫 노트');
});

for (const [width, colorScheme] of [...[320, ...WIDTHS].map((w) => [w, 'light']), [390, 'dark']]) {
  test(`E-25 편집기 배치 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await start(page);
    await saveQuick(page, '초기 메모');
    await quickInput(page).blur();
    await rows(page).first().locator('button').click();
    await expect(editor(page)).toBeVisible();
    await page.locator('#editorTitle').fill('반응형 제목 확인');
    await page.locator('#editorBody').fill('줄 1\n'.repeat(30));
    const tagInput = page.locator('#editorTags input[aria-label="태그 추가"]');
    await tagInput.fill('layout');
    await tagInput.press('Enter');

    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    for (const control of await editor(page).locator('button:visible, input:visible, textarea:visible, select:visible, a[href]:visible').all()) {
      const { width: w, height: h } = await control.boundingBox();
      expect(Math.min(w, h)).toBeGreaterThanOrEqual(44);
    }

    const bodyOverflow = await page.locator('#memoDialog [class*="dialogBody"]').evaluate((el) => getComputedStyle(el).overflowY);
    expect(bodyOverflow).toBe('auto');
    await page.getByRole('button', { name: '미리보기' }).click();
    const bodyScrollable = await page.locator('#memoDialog [class*="dialogBody"]').evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(bodyScrollable).toBe(true);
    await page.getByRole('button', { name: '미리보기' }).click();

    const { fails, warns } = await checkLayout(page, { width });
    expect(process.env.LAYOUT_STRICT === '1' ? [...fails, ...warns] : fails).toEqual([]);

    if (process.env.LAYOUT_SHOTS === '1') {
      await page.screenshot({
        path: path.join('test-results', 'layout-shots', `memo-editor-${width}-${colorScheme}.png`),
        fullPage: true,
      });
    }
  });
}

test('E-25b 홈 초기 JS gzip <= 500KB 및 Skia·matter-js 미포함', async ({ page }) => {
  const homeRequests = [];
  const homeScripts = [];
  page.on('request', (req) => homeRequests.push(req.url()));
  page.on('response', (res) => {
    if (/\/_expo\/static\/js\/.*\.js$/.test(res.url())) {
      homeScripts.push({ url: res.url(), body: res.text() });
    }
  });
  await page.goto(HOME, { waitUntil: 'networkidle' });
  expect(homeRequests.some((u) => /canvaskit\.wasm/i.test(u))).toBe(false);
  const scripts = await Promise.all(homeScripts.map(async ({ url, body }) => ({
    name: new URL(url).pathname.split('/').pop(), code: await body,
  })));
  expect(scripts.length).toBeGreaterThan(0);
  expect(scripts.filter(({ code }) => /matter-js/.test(code))).toEqual([]);
  expect(scripts.filter(({ code }) => /MakeWebGLCanvasSurface/.test(code))).toEqual([]);
  const homeGzipBytes = scripts.reduce((total, { code }) => total + gzipSync(code).length, 0);
  expect(homeGzipBytes).toBeLessThanOrEqual(500_000);
});

// ---- WP-2C-1 메모 삭제·실행 취소·30일 정리 (E-39~E-42) ----
// 시계는 install 뒤 자연히 흐르므로, 삭제 직후 pauseAt으로 멈추고 runFor로 5초 경계를 제어한다.
const undoBar = (page) => page.locator('#itemUndo');

async function openRow(page, index) {
  await rows(page).nth(index).getByRole('button').click();
  await expect(editor(page)).toBeVisible();
}

async function deleteOpened(page) {
  await page.locator('#editorDelete').click();
  await expect(editor(page)).toBeHidden();
}

// 시각을 읽은 뒤 시계가 더 흐르면 pauseAt이 과거로 판정되므로, 여유를 늘려 가며 다시 시도한다.
async function freezeClock(page) {
  for (let margin = 25; ; margin *= 4) {
    const now = await page.evaluate(() => Date.now());
    try {
      await page.clock.pauseAt(now + margin);
      return;
    } catch (error) {
      if (!/past/.test(String(error.message)) || margin > 400) throw error;
    }
  }
}

async function dbRows(page, store) {
  return page.evaluate((name) => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const req = db.transaction(name).objectStore(name).getAll();
      req.onsuccess = () => { db.close(); resolve(req.result); };
      req.onerror = () => { db.close(); reject(req.error); };
    };
  }), store);
}

test('E-39 편집 모달 → 삭제 → 스낵바, 5초 안에 실행 취소하면 원래 자리로 돌아오고 새로고침 뒤에도 유지된다', async ({ page }) => {
  await page.clock.install();
  await start(page);
  await saveQuick(page, '먼저 쓴 메모');
  await saveQuick(page, '지울 메모');
  await expect(rows(page)).toHaveCount(2);
  // 시계 해상도로 createdAt이 같을 수 있어 글자가 아니라 행 ID로 원래 자리를 비교한다.
  const ids = await rows(page).evaluateAll((list) => list.map((li) => li.getAttribute('data-item-id')));
  await openRow(page, 0);
  await deleteOpened(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(undoBar(page)).toContainText('메모를 삭제했어요');
  await expect(quickInput(page)).toBeFocused();
  await freezeClock(page);
  // 정지까지의 지연(수십 ms)이 있으므로 경계 직전은 4,000ms로 잡는다. 5,000ms 경계는 E-40이 확인한다.
  await page.clock.runFor(4000);
  await page.locator('#itemUndoAction').click();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toHaveAttribute('data-item-id', ids[0]);
  await expect(undoBar(page)).toBeEmpty();
  await page.clock.resume();
  await page.reload();
  await expect(rows(page)).toHaveCount(2);
  expect(await rows(page).evaluateAll((list) => list.map((li) => li.getAttribute('data-item-id')))).toEqual(ids);
});

test('E-40 5,000ms에 스낵바가 사라지고 새로고침 뒤에도 없다, 포인터가 위에 있으면 남고, 연속 삭제는 마지막 것만 되살린다', async ({ page }) => {
  await page.clock.install();
  await start(page);
  await saveQuick(page, '가');
  await saveQuick(page, '나');
  await saveQuick(page, '다');
  await saveQuick(page, '라');
  await openRow(page, 0);
  await deleteOpened(page);
  await freezeClock(page);
  await page.clock.runFor(5000);
  await expect(undoBar(page)).toBeEmpty();
  await page.clock.resume();
  await page.reload();
  await expect(rows(page)).toHaveCount(3);

  await openRow(page, 0);
  await deleteOpened(page);
  await freezeClock(page);
  await page.locator('#itemUndo').hover();
  await page.clock.runFor(20000);
  await expect(page.locator('#itemUndoAction')).toBeVisible();
  await page.mouse.move(5, 5);
  await page.clock.runFor(5000);
  await expect(undoBar(page)).toBeEmpty();
  await page.clock.resume();

  await openRow(page, 0);
  await deleteOpened(page);
  await openRow(page, 0);
  await deleteOpened(page);
  await expect(rows(page)).toHaveCount(0);
  await page.locator('#itemUndoAction').click();
  await expect(rows(page)).toHaveCount(1);
  const dead = (await dbRows(page, 'items')).filter((row) => row.deletedAt != null);
  expect(dead).toHaveLength(3);
});

test('E-41 미저장 초안은 삭제 되돌리기에서 제외되며 더 보기 메뉴는 키보드로 닫힌다', async ({ page }) => {
  await page.clock.install();
  await start(page);
  await saveQuick(page, '마지막 저장본');
  await openRow(page, 0);
  const more = page.locator('#editorMore');
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#editorMenu')).toBeVisible();
  await expect(page.locator('#editorThumb')).toBeFocused();
  // Esc는 메뉴만 닫고 에디터는 유지, 포커스는 ⋯로 돌아간다
  await page.keyboard.press('Escape');
  await expect(page.locator('#editorMenu')).toBeHidden();
  await expect(editor(page)).toBeVisible();
  await expect(more).toBeFocused();
  await page.locator('#editorBack').click();
  await expect(rows(page)).toHaveCount(1);

  await openRow(page, 0);
  await page.locator('#editorBody').fill('마지막 입력까지');
  await deleteOpened(page);
  await expect(rows(page)).toHaveCount(0);
  await freezeClock(page);
  await page.locator('#itemUndoAction').click();
  await expect(rows(page)).toHaveCount(1);
  const [row] = await dbRows(page, 'items');
  expect(row).toMatchObject({ content: '마지막 저장본', deletedAt: null });
});

test('E-42 30일 지난 삭제 행은 새로고침 때 사라지고 29일짜리는 남는다', async ({ page }) => {
  await start(page);
  await saveQuick(page, '살아 있는 메모');
  const [live] = await dbRows(page, 'items');
  const DAY = 24 * 60 * 60 * 1000;
  const now = await page.evaluate(() => Date.now());
  await page.evaluate(({ rowsToPut }) => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('items', 'readwrite');
      for (const row of rowsToPut) tx.objectStore('items').put(row);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), {
    rowsToPut: [
      { ...live, id: 'expired-31d', deletedAt: now - 31 * DAY },
      { ...live, id: 'recent-29d', deletedAt: now - 29 * DAY },
    ],
  });
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(async () => (await dbRows(page, 'items')).map((row) => row.id).sort())
    .toEqual([live.id, 'recent-29d'].sort());
});

// ---- WP-2C-2 파일 첨부 편집 (E-44~E-49) & WP-2C-3 링크 카드·재생·확대 (E-50~E-53) ----

function pngInput(name = 'photo.png', buffer = makePngBuffer()) {
  return { name, mimeType: 'image/png', buffer };
}

async function makePngBytes(page, color = '#cc4444') {
  return page.evaluate(async (fill) => {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 32, 32);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }, color);
}

async function makeMediaBuffers(page) {
  return page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const vStream = canvas.captureStream(10);
    const vRec = new MediaRecorder(vStream, { mimeType: 'video/webm' });
    const vChunks = [];
    vRec.ondataavailable = (e) => { if (e.data.size > 0) vChunks.push(e.data); };
    const vStop = new Promise((resolve) => { vRec.onstop = resolve; });
    vRec.start();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#336699' : '#339966';
      ctx.fillRect(0, 0, 64, 64);
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    vRec.stop();
    await vStop;
    for (const t of vStream.getTracks()) t.stop();
    const videoBytes = Array.from(new Uint8Array(await new Blob(vChunks, { type: 'video/webm' }).arrayBuffer()));

    const audioCtx = new AudioContext();
    const osc = audioCtx.createOscillator();
    const dest = audioCtx.createMediaStreamDestination();
    osc.connect(dest);
    const aRec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm' });
    const aChunks = [];
    aRec.ondataavailable = (e) => { if (e.data.size > 0) aChunks.push(e.data); };
    const aStop = new Promise((resolve) => { aRec.onstop = resolve; });
    osc.start();
    aRec.start();
    await new Promise((resolve) => setTimeout(resolve, 350));
    aRec.stop();
    await aStop;
    osc.stop();
    await audioCtx.close();
    const audioBytes = Array.from(new Uint8Array(await new Blob(aChunks, { type: 'audio/webm' }).arrayBuffer()));

    return { videoBytes, audioBytes };
  });
}

test('E-44 글 두 줄 사이에 커서를 두고 첨부하면 그 자리에 블록이 들어가고 새로고침과 S-01 썸네일이 유지된다', async ({ page }) => {
  await start(page);
  const pngBytes = await makePngBytes(page);
  await saveQuick(page, '첫 줄\n둘째 줄');
  await openRow(page, 0);

  const body = page.locator('#editorBody');
  await body.focus();
  await body.evaluate((el) => el.setSelectionRange(4, 4));
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#editorAttach').click(),
  ]);
  await chooser.setFiles(pngInput('inline.png', Buffer.from(pngBytes)));

  await expect(editor(page).locator('[data-token-id]')).toHaveCount(1);
  await expect(editor(page).locator('textarea[aria-label^="메모 본문"]')).toHaveCount(2);
  await expect(editor(page).locator('textarea[aria-label^="메모 본문"]').nth(0)).toHaveValue('첫 줄\n');
  await expect(editor(page).locator('textarea[aria-label^="메모 본문"]').nth(1)).toHaveValue('\n둘째 줄');
  await page.locator('#editorSave').click();
  await expect(editor(page)).toBeHidden();
  await expect.poll(async () => (await readItemsFromDb(page))[0]?.thumbnailLocalUri).toBeTruthy();

  await page.reload();
  await expect(rows(page).first()).toContainText('IMG');
  await openRow(page, 0);
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(1);
  await expect(editor(page).locator('textarea[aria-label^="메모 본문"]').nth(0)).toHaveValue('첫 줄\n');
  await expect(editor(page).locator('textarea[aria-label^="메모 본문"]').nth(1)).toHaveValue('\n둘째 줄');
});

test('E-45 블록 빼기 후 되돌리기로 같은 자리에 복원되고, 빼고 닫으면 새 첫 파일 썸네일로 바뀐다', async ({ page }) => {
  await start(page);
  const pngA = await makePngBytes(page, '#cc4444');
  const pngB = await makePngBytes(page, '#336699');
  await saveQuick(page, '본문');
  await openRow(page, 0);

  await page.locator('#editorFile').setInputFiles([
    pngInput('a.png', Buffer.from(pngA)),
    pngInput('b.png', Buffer.from(pngB)),
  ]);
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(2);
  await page.locator('#editorSave').click();
  await expect(editor(page)).toBeHidden();
  await expect.poll(async () => (await readItemsFromDb(page))[0]?.thumbnailLocalUri).toBeTruthy();
  const firstThumb = (await readItemsFromDb(page))[0].thumbnailLocalUri;
  await openRow(page, 0);
  const firstToken = await editor(page).locator('[data-token-id]').nth(0).getAttribute('data-token-id');
  const secondToken = await editor(page).locator('[data-token-id]').nth(1).getAttribute('data-token-id');

  await editor(page).getByRole('button', { name: '첨부 제거' }).first().click();
  await expect(editor(page).locator(`[data-removed-token="${firstToken}"]`)).toBeVisible();
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(1);

  await editor(page).locator(`[data-removed-token="${firstToken}"]`).click();
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(2);
  expect(await editor(page).locator('[data-token-id]').nth(0).getAttribute('data-token-id')).toBe(firstToken);

  await editor(page).getByRole('button', { name: '첨부 제거' }).first().click();
  await page.locator('#editorSave').click();
  await expect(editor(page)).toBeHidden();
  await expect(rows(page).first()).toContainText('IMG');

  await page.reload();
  await expect(rows(page).first()).toContainText('IMG');
  await expect.poll(async () => (await readItemsFromDb(page))[0]?.thumbnailLocalUri).not.toBe(firstThumb);
  await openRow(page, 0);
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(1);
  expect(await editor(page).locator('[data-token-id]').nth(0).getAttribute('data-token-id')).toBe(secondToken);
});

test('E-46 위로·아래로로 두 블록 순서를 바꾸면 새로고침 뒤 유지되고 첫 블록 종류에 따라 유형이 바뀐다', async ({ page }) => {
  await start(page);
  const { videoBytes } = await makeMediaBuffers(page);
  await saveQuick(page, '순서 바꿀 메모');
  await openRow(page, 0);

  await page.locator('#editorFile').setInputFiles([
    pngInput('first.png'),
    { name: 'second.webm', mimeType: 'video/webm', buffer: Buffer.from(videoBytes) },
  ]);
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(2);
  const firstId = await editor(page).locator('[data-token-id]').nth(0).getAttribute('data-token-id');
  const secondId = await editor(page).locator('[data-token-id]').nth(1).getAttribute('data-token-id');

  await editor(page).locator('[data-block-more]').nth(0).click();
  await expect(editor(page).getByRole('menuitem', { name: '위로' })).toBeDisabled();
  await editor(page).getByRole('menuitem', { name: '아래로' }).click();

  expect(await editor(page).locator('[data-token-id]').nth(0).getAttribute('data-token-id')).toBe(secondId);
  expect(await editor(page).locator('[data-token-id]').nth(1).getAttribute('data-token-id')).toBe(firstId);
  await page.locator('#editorSave').click();
  await expect(editor(page)).toBeHidden();

  await page.reload();
  const [item] = await readItemsFromDb(page);
  expect(item.type).toBe('video');
  await openRow(page, 0);
  await expect(editor(page).locator('[data-token-id]').nth(0).locator('video')).toBeVisible();
  await expect(editor(page).locator('[data-token-id]').nth(1).locator('img')).toBeVisible();
});

test('E-47 9개+3개 선택은 1개만 들어가고 2개 제외, 10개에서 빼고 삽입 후 되돌리기는 상한으로 막힌다', async ({ page }) => {
  await start(page);
  await saveQuick(page, '상한 확인');
  await openRow(page, 0);

  const nine = Array.from({ length: 9 }, (_, i) => pngInput(`p-${i}.png`));
  await page.locator('#editorFile').setInputFiles(nine);
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(9);

  await page.locator('#editorFile').setInputFiles([pngInput('x1.png'), pngInput('x2.png'), pngInput('x3.png')]);
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(10);
  await expect(page.locator('#editorNotice')).toContainText('2개 제외');

  await page.locator('#editorFile').setInputFiles(pngInput('over.png'));
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(10);
  await expect(page.locator('#editorNotice')).toContainText('첨부는 10개까지예요');

  const removedId = await editor(page).locator('[data-token-id]').nth(0).getAttribute('data-token-id');
  await editor(page).getByRole('button', { name: '첨부 제거' }).first().click();
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(9);

  await page.locator('#editorFile').setInputFiles(pngInput('fill.png'));
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(10);

  await editor(page).locator(`[data-removed-token="${removedId}"]`).click();
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(10);
  await expect(editor(page).locator(`[data-removed-token="${removedId}"]`)).toBeVisible();
  await expect(page.locator('#editorNotice')).toContainText('첨부는 10개까지예요. 다른 첨부를 뺀 뒤 되돌려 주세요.');
});

test('E-48 쿼터 실패 시 본문과 초안 첨부를 유지하고 재시도로 첨부 한 개만 저장한다', async ({ page }) => {
  await start(page);
  await saveQuick(page, '원본 본문');
  await openRow(page, 0);

  // 쿼터 초과 모의: 본문과 첨부가 그대로 남고 오류 안내가 표시된다.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'files') {
        IDBObjectStore.prototype.put = put;
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      }
      return put.apply(this, args);
    };
  });
  await page.locator('#editorFile').setInputFiles(pngInput('quota.png'));
  await page.locator('#editorSave').click();
  await expect(page.locator('#editorError')).toContainText('저장 공간이 부족해');
  await expect(editor(page).locator('[data-token-id]')).toHaveCount(1);
  await expect(await dbRows(page, 'attachments')).toHaveLength(0);
  await expect((await dbRows(page, 'items'))[0].content).toBe('원본 본문');

  await page.locator('#editorError').getByRole('button', { name: '재시도' }).click();
  await expect(editor(page)).toBeHidden();
  await expect(await dbRows(page, 'attachments')).toHaveLength(1);
});

for (const [width, colorScheme] of [...[320, ...WIDTHS].map((w) => [w, 'light']), [390, 'dark']]) {
  test(`E-49 도구 바 첨부 위치와 블록 ⋯·자리표시 배치 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await start(page);
    await saveQuick(page, '배치 테스트');
    await openRow(page, 0);

    const firstToolId = await page.locator('#editorToolbar > button').first().getAttribute('id');
    expect(firstToolId).toBe('editorAttach');

    await page.locator('#editorFile').setInputFiles([pngInput('1.png'), pngInput('2.png')]);
    await expect(editor(page).locator('[data-token-id]')).toHaveCount(2);
    await editor(page).getByRole('button', { name: '첨부 제거' }).first().click();
    await expect(editor(page).locator('[data-removed-token]')).toBeVisible();

    for (const control of await editor(page).locator('[data-block-more], [data-removed-token]').all()) {
      const { width: w, height: h } = await control.boundingBox();
      expect(Math.min(w, h)).toBeGreaterThanOrEqual(44);
    }

    const { fails, warns } = await checkLayout(page, { width });
    expect(process.env.LAYOUT_STRICT === '1' ? [...fails, ...warns] : fails).toEqual([]);
  });
}

test('E-50 링크 카드 입력·유지·rel·잘못된 주소 안내·중복 숨김·빼기 후 미노출', async ({ page }) => {
  await start(page);
  await saveQuick(page, '위\n아래');
  await openRow(page, 0);

  await page.locator('#editorLink').click();
  await expect(page.locator('#editorLinkBar')).toBeVisible();
  await page.locator('#editorLinkInput').fill('not-a-url');
  await page.locator('#editorLinkBar').getByRole('button', { name: '추가' }).click();
  await expect(page.locator('#editorLinkInput')).toHaveValue('not-a-url');
  await expect(page.locator('#editorLinkError')).toContainText('http 또는 https 주소를 넣어 주세요');

  await page.locator('#editorLinkInput').fill('https://example.com/watch?v=1');
  await page.locator('#editorLinkBar').getByRole('button', { name: '추가' }).click();
  await expect(page.locator('#editorLinkBar')).toBeHidden();

  const card = editor(page).locator('a[data-block-kind="link"]');
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute('target', '_blank');
  await expect(card).toHaveAttribute('rel', 'noopener noreferrer');
  // 위쪽 sourceUrl 링크 줄이 중복으로 보이지 않아야 한다.
  await expect(editor(page).locator('a[href="https://example.com/watch?v=1"]')).toHaveCount(1);
  await page.locator('#editorSave').click();
  await expect(editor(page)).toBeHidden();

  await page.reload();
  await openRow(page, 0);
  await expect(editor(page).locator('a[data-block-kind="link"]')).toHaveCount(1);
  await expect(editor(page).locator('a[href="https://example.com/watch?v=1"]')).toHaveCount(1);

  await editor(page).getByRole('button', { name: '첨부 제거' }).first().click();
  await page.locator('#editorSave').click();
  await expect(editor(page)).toBeHidden();

  await page.reload();
  await openRow(page, 0);
  await expect(editor(page).locator('a[data-block-kind="link"]')).toHaveCount(0);
  await expect(editor(page).locator('a[href="https://example.com/watch?v=1"]')).toHaveCount(0);
});

test('E-51 webm 영상·webm 음악 재생과 하나만 재생·닫으면 멈춤', async ({ page }) => {
  await start(page);
  const { videoBytes, audioBytes } = await makeMediaBuffers(page);
  await saveQuick(page, '미디어 재생');
  await openRow(page, 0);

  await page.locator('#editorFile').setInputFiles([
    { name: 'clip.webm', mimeType: 'video/webm', buffer: Buffer.from(videoBytes) },
    { name: 'sound.webm', mimeType: 'audio/webm', buffer: Buffer.from(audioBytes) },
  ]);

  const video = editor(page).locator('video');
  const audio = editor(page).locator('audio');
  await expect(video).toBeVisible();
  await expect(audio).toBeVisible();

  await video.evaluate((el) => { el.loop = true; return el.play(); });
  await expect.poll(() => video.evaluate((el) => !el.paused && el.currentTime > 0)).toBe(true);

  await audio.evaluate((el) => el.play());
  await expect.poll(() => audio.evaluate((el) => !el.paused)).toBe(true);
  await expect.poll(() => video.evaluate((el) => el.paused)).toBe(true);

  await page.locator('#editorBack').click();
  await editor(page).getByRole('button', { name: '버리기', exact: true }).click();
  await expect(editor(page)).toBeHidden();
  await expect(audio).toHaveCount(0);
});

test('E-52 이미지 보기 창 Esc·포커스 복귀와 깨진 blob 재생 실패 대체 문구', async ({ page }) => {
  await start(page);
  await saveQuick(page, '보기 창');
  await openRow(page, 0);

  await page.locator('#editorFile').setInputFiles(pngInput('zoom.png'));
  const zoomBtn = editor(page).locator('[data-zoom]');
  await expect(zoomBtn).toBeVisible();
  // 평상시에는 원본 파일 열기 링크가 없다(D-V4).
  await expect(editor(page).getByRole('link', { name: '원본 파일 열기' })).toHaveCount(0);

  await zoomBtn.click();
  await expect(page.locator('#mediaViewer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#mediaViewer')).toBeHidden();
  await expect(editor(page)).toBeVisible();
  await expect(zoomBtn).toBeFocused();
  await page.locator('#editorSave').click();
  await expect(editor(page)).toBeHidden();

  // 깨진 blob으로 교체 후 새로고침하면 대체 문구와 원본 파일 열기 링크만 보인다.
  await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('collage-notes');
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(['attachments', 'files'], 'readwrite');
      const getAll = tx.objectStore('attachments').getAll();
      getAll.onsuccess = () => {
        for (const row of getAll.result) {
          if (row.localUri?.startsWith('idb-file:')) {
            tx.objectStore('files').put({
              key: row.localUri.slice('idb-file:'.length),
              blob: new Blob(['broken'], { type: 'image/png' }),
            });
          }
        }
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }));

  await page.reload();
  await openRow(page, 0);
  await expect(editor(page)).toContainText('이 기기에서 재생할 수 없어요');
  await expect(editor(page).getByRole('link', { name: '원본 파일 열기' })).toBeVisible();
});

for (const [width, colorScheme] of [...[320, ...WIDTHS].map((w) => [w, 'light']), [390, 'dark']]) {
  test(`E-53 미리보기 블록 표시와 링크 바·카드·플레이어 배치 ${width}px ${colorScheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await start(page);
    const { videoBytes } = await makeMediaBuffers(page);
    await saveQuick(page, '미리보기 확인');
    await openRow(page, 0);

    await page.locator('#editorFile').setInputFiles([
      pngInput('preview.png'),
      { name: 'preview.webm', mimeType: 'video/webm', buffer: Buffer.from(videoBytes) },
    ]);
    await expect(editor(page).locator('[data-token-id]')).toHaveCount(2);

    await page.locator('#editorLink').click();
    await expect(page.locator('#editorLinkBar')).toBeVisible();
    const linkLayout = await checkLayout(page, { width });
    expect(process.env.LAYOUT_STRICT === '1' ? [...linkLayout.fails, ...linkLayout.warns] : linkLayout.fails).toEqual([]);

    await page.locator('#editorLinkInput').fill('https://example.com/article');
    await page.locator('#editorLinkBar').getByRole('button', { name: '추가' }).click();
    await expect(editor(page).locator('a[data-block-kind="link"]')).toHaveCount(1);

    const previewBtn = editor(page).getByRole('button', { name: '미리보기', exact: true });
    await previewBtn.scrollIntoViewIfNeeded();
    await previewBtn.click();
    await expect(editor(page).locator('[data-zoom]')).toBeVisible();
    await expect(editor(page).locator('video')).toBeVisible();
    await expect(editor(page).locator('a[data-block-kind="link"]')).toBeVisible();

    const { fails, warns } = await checkLayout(page, { width });
    expect(process.env.LAYOUT_STRICT === '1' ? [...fails, ...warns] : fails).toEqual([]);
  });
}

test('E-79 ⋮ 메뉴에서 썸네일을 바꾸면 512px 이하로 저장되고 새로고침 후 홈·콜라주에 반영된다', async ({ page }) => {
  await start(page);

  // 미저장 새 메모에서는 썸네일 바꾸기가 비활성(aria-disabled=true)이다.
  await page.locator('#quickExpand').click();
  await expect(editor(page)).toBeVisible();
  await page.locator('#editorMore').click();
  await expect(page.locator('#editorThumb')).toHaveAttribute('aria-disabled', 'true');
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();

  await saveQuick(page, '사용자 썸네일 메모');
  await openRow(page, 0);

  // 이미지가 아닌 파일은 거부하고 기존 상태를 유지한다.
  const thumbInput = page.locator('input[aria-label="썸네일 이미지 선택"]');
  await thumbInput.setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('not-image') });
  await expect(page.locator('#editorNotice')).toContainText('썸네일을 바꾸지 못했어요');
  expect((await readItemsFromDb(page))[0].thumbnailSource).toBe('procedural');

  // 800x600 이미지를 선택하면 512px 이하 webp/jpeg로 인코딩되어 user 소스로 저장된다.
  const largePng = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#2d5a7b';
    ctx.fillRect(0, 0, 800, 600);
    ctx.fillStyle = '#e5a93c';
    ctx.fillRect(160, 120, 480, 360);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });

  await page.locator('#editorMore').click();
  await expect(page.locator('#editorThumb')).toHaveAttribute('aria-disabled', 'false');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#editorThumb').click(),
  ]);
  await chooser.setFiles({ name: 'custom-thumb.png', mimeType: 'image/png', buffer: Buffer.from(largePng) });
  await expect(page.locator('#editorStatus')).toHaveText('썸네일을 바꿨어요');

  const stored = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('collage-notes');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const item = await new Promise((resolve, reject) => {
      const req = db.transaction('items').objectStore('items').getAll();
      req.onsuccess = () => resolve(req.result[0]);
      req.onerror = () => reject(req.error);
    });
    const key = item.thumbnailLocalUri?.replace('idb-file:', '');
    const file = await new Promise((resolve, reject) => {
      const req = db.transaction('files').objectStore('files').get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const bmp = await createImageBitmap(file.blob);
    const info = {
      thumbnailSource: item.thumbnailSource,
      thumbnailLocalUri: item.thumbnailLocalUri,
      mimeType: file.mimeType,
      maxDim: Math.max(bmp.width, bmp.height),
    };
    bmp.close();
    db.close();
    return info;
  });
  expect(stored.thumbnailSource).toBe('user');
  expect(stored.thumbnailLocalUri).toMatch(/^idb-file:thumb:/);
  expect(['image/webp', 'image/jpeg']).toContain(stored.mimeType);
  expect(stored.maxDim).toBeLessThanOrEqual(512);

  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();

  await page.reload();
  const homeImg = rows(page).first().locator('img');
  await expect(homeImg).toBeVisible();
  await expect.poll(() => homeImg.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true);

  await page.locator('#shelfList li > button[data-book-id]').first().click();
  await expect(page.locator('#book-collage canvas')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-collage-surface]')).toHaveAttribute('aria-busy', 'false');
});

test('E-25c explicitSave dirty 상태에서 beforeunload·뒤로가기 이탈을 막는다', async ({ page }) => {
  await start(page);
  await saveQuick(page, '이탈 가드 원본 메모');
  await quickInput(page).blur();

  await rows(page).first().locator('button').click();
  await expect(editor(page)).toBeVisible();

  const cleanPrevented = await page.evaluate(() => {
    const ev = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(ev);
    return ev.defaultPrevented;
  });
  expect(cleanPrevented).toBe(false);

  await page.locator('#editorTitle').fill('수정된 제목');

  const dirtyPrevented = await page.evaluate(() => {
    const ev = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(ev);
    return ev.defaultPrevented;
  });
  expect(dirtyPrevented).toBe(true);

  await page.goBack();
  await expect(editor(page)).toBeVisible();
  await expect(page.locator('#memoDiscardWarn')).toBeVisible();

  await page.locator('#memoDiscardWarn').getByRole('button', { name: '버리기' }).click();
  await expect(editor(page)).toBeHidden();
  await expect(rows(page).first()).toContainText('이탈 가드 원본 메모');
});
