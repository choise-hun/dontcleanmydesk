'use strict';

const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { test, expect } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const quickInput = (page) => page.locator('#quickInput');
const rows = (page) => page.locator('#memoList > li');
const editor = (page) => page.locator('#memoEditor');

async function start(page) {
  await page.goto(HOME);
  await expect(page.locator('#memoEmpty')).toBeVisible();
}

async function saveQuick(page, text) {
  await quickInput(page).fill(text);
  await page.locator('#quickDone').click();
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
  await page.locator('#quickDone').click();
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

  // 책 필터('첫 노트') AND 태그 필터('travel') 교집합 0건 → 태그 빈 문구
  await page.locator('#shelfList button[aria-pressed]', { hasText: '첫 노트' }).click();
  await expect(page.locator('#memoEmpty')).toHaveText('#travel 태그가 붙은 메모가 없습니다.');
  await page.locator('#homeAllBooks').click();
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
  await expect(page.locator('#memoEditor a[href="https://example.com"]')).toBeVisible();
  await page.locator('#editorBack').click();

  // 5. 이동으로 트리거가 사라진 경우 #quickInput 포커스 복귀
  await page.locator('#shelfList button[aria-pressed]', { hasText: '여행' }).click();
  await expect(rows(page)).toHaveCount(1);
  await rows(page).first().locator('button').click();
  await page.locator('#editorBook').selectOption({ label: '첫 노트' });
  await page.locator('#editorBack').click();
  await expect(editor(page)).toBeHidden();
  await expect(quickInput(page)).toBeFocused();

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

    const paperOverflow = await page.locator('#memoEditor [class*="paper"]').evaluate((el) => getComputedStyle(el).overflowY);
    expect(paperOverflow).toBe('auto');
    await page.getByRole('button', { name: '미리보기' }).click();
    const paperScrollable = await page.locator('#memoEditor [class*="paper"]').evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(paperScrollable).toBe(true);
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
  await page.locator('#editorMore').click();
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

test('E-39 ⋯ → 삭제 → 스낵바, 5초 안에 실행 취소하면 원래 자리로 돌아오고 새로고침 뒤에도 유지된다', async ({ page }) => {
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

test('E-41 저장 전 새 메모는 삭제 비활성, 입력 직후 삭제해도 마지막 입력까지 되살아나고, 메뉴 키보드가 동작한다', async ({ page }) => {
  await page.clock.install();
  await start(page);
  await quickInput(page).fill('초안');
  await page.locator('#quickExpand').click();
  // 새 메모: 저장 전에는 비활성
  const more = page.locator('#editorMore');
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#editorMenu')).toBeVisible();
  await expect(page.locator('#editorDelete')).toHaveAttribute('aria-disabled', 'true');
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
  expect(row).toMatchObject({ content: '마지막 입력까지', deletedAt: null });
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
