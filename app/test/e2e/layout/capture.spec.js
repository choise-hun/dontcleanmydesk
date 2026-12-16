'use strict';

const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { checkLayout, WIDTHS } = require('../support/layout-check');

const HOME = (process.env.WP2_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const input = (page) => page.locator('#typingInput');
const rows = (page) => page.locator('#memoList > li');
const toast = (page) => page.locator('#captureToast');
const overlay = (page) => page.locator('#dropOverlay');

async function start(page) {
  await page.goto(HOME);
  await expect(page.locator('#memoEmpty')).toBeVisible();
}

async function saveText(page, text) {
  await input(page).fill(text);
  await page.locator('#typingSaveBtn').click();
  await expect(input(page)).toHaveValue('');
}

// 창 드롭은 첨부 목록을 거치지 않고 파일 1개 = 메모 1개로 즉시 저장한다(WP-2B-1 D-C4).
async function dropFiles(page, files) {
  await page.evaluate((list) => {
    const dt = new DataTransfer();
    for (const { name, type, bytes } of list) dt.items.add(new File([new Uint8Array(bytes)], name, { type }));
    document.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
    document.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, files);
}

async function makeMediaBuffers(page) {
  return page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#2d5a7b';
    ctx.fillRect(0, 0, 800, 600);
    ctx.fillStyle = '#e5a93c';
    ctx.fillRect(120, 100, 560, 400);
    const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const pngBytes = Array.from(new Uint8Array(await pngBlob.arrayBuffer()));

    // MediaRecorder webm 1초 미만 클립
    const stream = canvas.captureStream(10);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();
    ctx.fillStyle = '#8b3a3a';
    ctx.fillRect(200, 150, 200, 200);
    await new Promise((resolve) => setTimeout(resolve, 250));
    recorder.stop();
    await stopped;
    for (const track of stream.getTracks()) track.stop();
    const webmBlob = new Blob(chunks, { type: 'video/webm' });
    const webmBytes = Array.from(new Uint8Array(await webmBlob.arrayBuffer()));

    // ID3v2.3 + APIC(PNG) 붙인 mp3 바이트
    const mime = 'image/png';
    const frameBodyLen = 1 + mime.length + 1 + 1 + 1 + pngBytes.length;
    const frameLen = 10 + frameBodyLen;
    const tag = new Uint8Array(10 + frameLen + 4);
    tag[0] = 0x49; tag[1] = 0x44; tag[2] = 0x33; // ID3
    tag[3] = 3; tag[4] = 0; tag[5] = 0;
    tag[6] = (frameLen >> 21) & 0x7f;
    tag[7] = (frameLen >> 14) & 0x7f;
    tag[8] = (frameLen >> 7) & 0x7f;
    tag[9] = frameLen & 0x7f;
    tag.set([0x41, 0x50, 0x49, 0x43], 10); // APIC
    tag[14] = (frameBodyLen >>> 24) & 0xff;
    tag[15] = (frameBodyLen >>> 16) & 0xff;
    tag[16] = (frameBodyLen >>> 8) & 0xff;
    tag[17] = frameBodyLen & 0xff;
    let p = 20;
    tag[p++] = 0; // encoding latin1
    for (let i = 0; i < mime.length; i++) tag[p++] = mime.charCodeAt(i);
    tag[p++] = 0; // mime null
    tag[p++] = 3; // front cover
    tag[p++] = 0; // description null
    tag.set(pngBytes, p);
    // MPEG1 Layer3 dummy frame header
    tag.set([0xff, 0xfb, 0x90, 0x00], 10 + frameLen);

    return { pngBytes, webmBytes, mp3Bytes: Array.from(tag) };
  });
}

for (const version of [1, 2]) {
  test(`E-16 v${version} 저장소를 데이터 손실 없이 v3으로 업그레이드한다`, async ({ page }) => {
    await page.goto(HOME);
    await page.evaluate(async (version) => {
      await new Promise((resolve, reject) => {
        const del = indexedDB.deleteDatabase('collage-notes');
        del.onsuccess = () => resolve();
        del.onerror = () => reject(del.error);
      });
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('collage-notes', version);
        req.onupgradeneeded = () => {
          const d = req.result;
          d.createObjectStore('books', { keyPath: 'id' });
          d.createObjectStore('items', { keyPath: 'id' });
          d.createObjectStore('meta');
          if (version === 2) {
            d.createObjectStore('attachments', { keyPath: 'id' });
            d.createObjectStore('files', { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction(Array.from(db.objectStoreNames), 'readwrite');
        const now = Date.now();
        tx.objectStore('books').put({
          id: 'book-v1', name: '기존 노트', period: null, coverPreset: 'cover-1', coverLocalUri: null,
          coverRemoteKey: null, themeId: null, isDefault: true, lastView: 'collage',
          createdAt: now, updatedAt: now, deletedAt: null,
        });
        tx.objectStore('items').put({
          id: 'item-v1', bookId: 'book-v1', type: 'text', typeLocked: false, title: null,
          content: 'v1 메모', sourceUrl: null, linkMeta: null, thumbnailLocalUri: null,
          thumbnailRemoteKey: null, thumbnailSource: 'procedural', tags: [], color: '#f1eee8',
          lastSeenAt: null, seenCount: 0, embedding: null, createdAt: now, updatedAt: now, deletedAt: null,
        });
        tx.objectStore('meta').put('book-v1', 'defaultBookId');
        if (version === 2) tx.objectStore('files').put({ key: 'existing', blob: new Blob(['old-file']) });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    }, version);

    await page.goto(HOME);
    await expect(page.locator('#homeInitError')).toBeHidden();
    await expect(page.getByRole('radio', { name: '책상 위' })).toBeVisible();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('v1 메모');

    const dbInfo = await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('collage-notes');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const tx = db.transaction(['collageStates', 'files']);
      const keyPath = tx.objectStore('collageStates').keyPath;
      const file = await new Promise((resolve, reject) => {
        const req = tx.objectStore('files').get('existing');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const info = { version: db.version, stores: Array.from(db.objectStoreNames).sort(),
        keyPath, fileText: await file?.blob.text() ?? null };
      db.close();
      return info;
    });
    expect(dbInfo).toEqual({
      version: 3,
      stores: ['attachments', 'books', 'collageStates', 'files', 'items', 'meta'],
      keyPath: 'bookId',
      fileText: version === 2 ? 'old-file' : null,
    });
  });
}

test('E-17 URL 단독 입력 분류와 문장 속 URL 텍스트 저장 및 200ms 이내 반응', async ({ page }) => {
  await start(page);
  await saveText(page, 'https://youtu.be/abc');
  const videoRow = rows(page).first();
  await expect(videoRow).toHaveAttribute('data-type', 'video');
  await expect(videoRow).toContainText('LINK');

  await page.evaluate(() => {
    document.querySelector('#typingSaveBtn').addEventListener('click', () => {
      const startTs = performance.now();
      const observer = new MutationObserver(() => {
        if (document.querySelectorAll('#memoList > li').length < 2) return;
        window.memoCaptureDuration = performance.now() - startTs;
        observer.disconnect();
      });
      observer.observe(document.querySelector('#recentSection'), { childList: true, subtree: true });
    }, { once: true, capture: true });
  });
  await saveText(page, '메모 https://a.com');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toHaveAttribute('data-type', 'text');
  const elapsed = await page.evaluate(() => window.memoCaptureDuration);
  expect(elapsed).toBeGreaterThanOrEqual(0);
  expect(elapsed).toBeLessThanOrEqual(200);
});

test('E-18 첨부 3종 저장 후 절차 얼굴과 썸네일 후처리 및 새로고침 유지', async ({ page }) => {
  await start(page);
  const { pngBytes, webmBytes, mp3Bytes } = await makeMediaBuffers(page);

  await dropFiles(page, [
    { name: 'photo.png', type: 'image/png', bytes: pngBytes },
    { name: 'clip.webm', type: 'video/webm', bytes: webmBytes },
    { name: 'song.mp3', type: 'audio/mpeg', bytes: mp3Bytes },
  ]);

  await expect(rows(page)).toHaveCount(3);
  for (const [type, badge] of [['image', 'IMG'], ['video', 'VID'], ['music', 'AUD']]) {
    const row = page.locator(`#memoList > li[data-type="${type}"]`);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(badge);
  }

  // 10초 안에 IndexedDB 썸네일 blob 긴 변 ≤ 512, MIME webp(또는 jpeg) 후처리 확인
  await expect.poll(async () => page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('collage-notes');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const items = await new Promise((resolve, reject) => {
      const tx = db.transaction(['items'], 'readonly');
      const req = tx.objectStore('items').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.filter(it => it.thumbnailLocalUri?.startsWith('idb-file:')).length;
  }), { timeout: 10000 }).toBe(3);

  // IndexedDB 썸네일 blob 긴 변 ≤ 512, MIME webp(또는 jpeg) 확인
  const thumbs = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('collage-notes');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const items = await new Promise((resolve, reject) => {
      const tx = db.transaction(['items'], 'readonly');
      const req = tx.objectStore('items').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const out = [];
    for (const item of items) {
      if (!item.thumbnailLocalUri) continue;
      const key = item.thumbnailLocalUri.replace('idb-file:', '');
      const stored = await new Promise((resolve, reject) => {
        const tx = db.transaction(['files'], 'readonly');
        const req = tx.objectStore('files').get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const bmp = await createImageBitmap(stored.blob);
      out.push({ type: item.type, mimeType: stored.mimeType, maxDim: Math.max(bmp.width, bmp.height) });
      bmp.close();
    }
    db.close();
    return out;
  });
  expect(thumbs).toHaveLength(3);
  for (const t of thumbs) {
    expect(['image/webp', 'image/jpeg']).toContain(t.mimeType);
    expect(t.maxDim).toBeLessThanOrEqual(512);
  }

  await page.reload();
  await expect(rows(page)).toHaveCount(3);
  for (const [type, badge] of [['image', 'IMG'], ['video', 'VID'], ['music', 'AUD']]) {
    const row = page.locator(`#memoList > li[data-type="${type}"]`);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(badge);
  }
});

test('E-19 붙여넣기: 입력창 밖 이미지·URL 저장과 입력창 안 텍스트 미가로채기', async ({ page }) => {
  await start(page);
  const { pngBytes } = await makeMediaBuffers(page);

  await page.evaluate((bytes) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], 'pasted.png', { type: 'image/png' }));
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    document.querySelector('main#home').dispatchEvent(ev);
  }, pngBytes);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toHaveAttribute('data-type', 'image');

  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'https://vimeo.com/1');
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    document.querySelector('main#home').dispatchEvent(ev);
  });
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toHaveAttribute('data-type', 'video');

  // 입력창 안에서 텍스트 paste는 기본 동작을 막지 않고 행을 추가하지 않는다
  const notPrevented = await page.evaluate(() => {
    const el = document.querySelector('#typingInput');
    el.focus();
    const dt = new DataTransfer();
    dt.setData('text/plain', '입력창 텍스트');
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    return el.dispatchEvent(ev);
  });
  expect(notPrevented).toBe(true);
  await expect(rows(page)).toHaveCount(2);
});

test('E-20 드롭·상한 거부 토스트 및 필터 노트 소속 저장', async ({ page }) => {
  await start(page);
  const { pngBytes } = await makeMediaBuffers(page);

  await page.evaluate((bytes) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], 'ok1.png', { type: 'image/png' }));
    document.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, pngBytes);
  await expect(overlay(page)).toBeVisible();
  await expect(overlay(page)).toHaveText('여기에 놓으면 메모로 저장돼요');

  await page.evaluate((bytes) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(25 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' }));
    dt.items.add(new File([new Uint8Array(1024)], 'doc.pdf', { type: 'application/pdf' }));
    dt.items.add(new File([new Uint8Array(bytes)], 'ok1.png', { type: 'image/png' }));
    dt.items.add(new File([new Uint8Array(bytes)], 'ok2.png', { type: 'image/png' }));
    document.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, pngBytes);

  await expect(overlay(page)).toBeHidden();
  await expect(rows(page)).toHaveCount(2);
  await expect(toast(page)).toContainText('이미지는 20MB까지 저장할 수 있어요.');
  await expect(toast(page)).toContainText('외 1개');

  // 새 노트 생성 후 표지 탭으로 진입해 콜라주에 드롭하면 그 노트에 저장된다
  await page.locator('#homeAddNbBtn').click();
  await page.locator('#bookName').fill('수집 노트');
  await page.locator('#bookSave').click();
  await expect(page.locator('#notebookDialog')).toBeHidden();
  const collectBookId = await page.getByRole('button', { name: '수집 노트', exact: true }).getAttribute('data-book-id');
  await page.getByRole('button', { name: '수집 노트', exact: true }).click();
  await expect(page.locator('#nbSpread')).toBeVisible();

  await page.evaluate((bytes) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], 'dropped-in-book.png', { type: 'image/png' }));
    const canvas = document.querySelector('#nbSpread [data-paper]');
    const rect = canvas.getBoundingClientRect();
    const opts = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
    canvas.dispatchEvent(new DragEvent('dragover', opts));
    canvas.dispatchEvent(new DragEvent('drop', opts));
  }, pngBytes);
  await expect(page.locator('#nbSpread button[data-item-id]')).toHaveCount(1);
  await page.getByRole('button', { name: '노트 목록으로' }).click();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toHaveAttribute('data-book-id', collectBookId);
});

test('E-21 files 쓰기 QuotaExceededError 시 부분 커밋 없이 롤백하고 토스트를 표시한다', async ({ page }) => {
  await start(page);
  const { pngBytes } = await makeMediaBuffers(page);

  await page.evaluate(() => {
    const orig = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'files') throw new DOMException('Full', 'QuotaExceededError');
      return orig.apply(this, args);
    };
  });

  await dropFiles(page, [{ name: 'fail.png', type: 'image/png', bytes: pngBytes }]);

  await expect(toast(page)).toContainText('저장 공간이 부족해 fail.png을(를) 저장하지 못했어요.');
  await expect(page.locator('#memoEmpty')).toBeVisible();
  await page.reload();
  await expect(page.locator('#memoEmpty')).toBeVisible();
});

const chips = (page) => page.locator('#quickAttachments > li');
const done = (page) => page.locator('#typingSaveBtn');

async function attach(page, files) {
  await page.locator('#mediaAddBtn').click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('menuitem', { name: '이미지 추가' }).click(),
  ]);
  await chooser.setFiles(files);
}

test('E-26 Enter는 개행이고 완료 클릭 뒤 200ms 안에 맨 위 행이 생기며 입력 비움·포커스 유지', async ({ page }) => {
  await start(page);
  await done(page).click();
  await expect(rows(page)).toHaveCount(0);
  await expect(input(page)).toBeFocused();
  await input(page).fill('첫 줄');
  await input(page).press('Enter');
  await input(page).pressSequentially('둘째 줄');
  await expect(input(page)).toHaveValue('첫 줄\n둘째 줄');
  await expect(rows(page)).toHaveCount(0);
  await page.evaluate(() => {
    document.querySelector('#typingSaveBtn').addEventListener('click', () => {
      const start = performance.now();
      const observer = new MutationObserver(() => {
        if (!document.querySelector('#memoList > li')) return;
        window.memoDoneDuration = performance.now() - start;
        observer.disconnect();
      });
      observer.observe(document.querySelector('#recentSection'), { childList: true, subtree: true });
    }, { once: true, capture: true });
  });
  await expect(done(page)).toBeEnabled();
  await done(page).click();
  await expect(rows(page)).toHaveCount(1);
  expect(await page.evaluate(() => window.memoDoneDuration)).toBeLessThanOrEqual(200);
  await expect(rows(page).first().locator('p').first()).toHaveText('첫 줄');
  await expect(input(page)).toHaveValue('');
  await expect(input(page)).toBeFocused();
});

test('E-27 첨부 2개를 칩으로 담고 하나 제거한 뒤 설명과 완료로 메모 1개 저장', async ({ page }) => {
  await start(page);
  const { pngBytes } = await makeMediaBuffers(page);
  await input(page).focus();
  await attach(page, [
    { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes) },
    { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes) },
  ]);
  await expect(chips(page)).toHaveCount(2);
  await expect(rows(page)).toHaveCount(0);
  await expect(done(page)).toBeEnabled();
  await page.getByRole('button', { name: 'b.png 제거' }).click();
  await expect(chips(page)).toHaveCount(1);
  await input(page).fill('바다에서');
  await done(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(chips(page)).toHaveCount(0);
  const row = rows(page).first();
  await expect(row).toHaveAttribute('data-type', 'image');
  await expect(row.locator('p').first()).toHaveText('바다에서');
  await expect(row).toContainText('IMG');
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('IMG');
  const counts = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('collage-notes');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const count = (name) => new Promise((resolve, reject) => {
      const req = db.transaction(name).objectStore(name).count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return { items: await count('items'), attachments: await count('attachments') };
  });
  expect(counts).toEqual({ items: 1, attachments: 1 });
});

test('E-28 완료 연타는 메모 1개만 만들고 저장 중 이어 친 글자는 다음 초안으로 남는다', async ({ page }) => {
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
  await done(page).evaluate((button) => {
    for (let n = 0; n < 3; n++) button.click();
  });
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first().locator('p').first()).toHaveText('한 번만');
  await expect(input(page)).toHaveValue('한 번만 이어서');
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
});

test('E-29 창 드롭 파일 2개는 기존처럼 즉시 메모 2개(첨부 목록 미사용)', async ({ page }) => {
  await start(page);
  const { pngBytes } = await makeMediaBuffers(page);
  await dropFiles(page, [
    { name: 'd1.png', type: 'image/png', bytes: pngBytes },
    { name: 'd2.png', type: 'image/png', bytes: pngBytes },
  ]);
  await expect(rows(page)).toHaveCount(2);
  await expect(chips(page)).toHaveCount(0);
});

test('E-29b 입력창 안 파일 붙여넣기는 첨부 목록에 담는다', async ({ page }) => {
  await start(page);
  const { pngBytes } = await makeMediaBuffers(page);
  await input(page).focus();
  await page.evaluate((bytes) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], 'pasted.png', { type: 'image/png' }));
    const event = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    document.querySelector('#typingInput').dispatchEvent(event);
  }, pngBytes);
  await expect(chips(page)).toHaveCount(1);
  await expect(rows(page)).toHaveCount(0);
});

test('E-30 저장 실패(쿼터)면 초안·칩이 남고 오류 글자를 보인다', async ({ page }) => {
  await start(page);
  const { pngBytes } = await makeMediaBuffers(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'files') throw new DOMException('Full', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  await input(page).focus();
  await attach(page, [{ name: 'fail.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes) }]);
  await input(page).fill('남아야 하는 설명');
  await done(page).click();
  await expect(page.locator('#quickError')).toHaveText('저장 공간이 부족해 저장하지 못했어요.');
  await expect(input(page)).toHaveValue('남아야 하는 설명');
  await expect(chips(page)).toHaveCount(1);
  await expect(page.locator('#memoEmpty')).toBeVisible();
  await expect(input(page)).toBeFocused();
});

for (const width of [320, ...WIDTHS]) {
  for (const dark of (width === 390 ? [false, true] : [false])) {
    test(`E-22 다중 입력 배치·접근성 ${width}px${dark ? ' dark' : ''}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      if (dark) await page.emulateMedia({ colorScheme: 'dark' });
      await start(page);
      const { pngBytes } = await makeMediaBuffers(page);

      // 5유형 메모 생성 (text, link, video, music, image)
      await saveText(page, '일반 메모');
      await saveText(page, 'https://example.com/article');
      await saveText(page, 'https://youtu.be/abc');
      await saveText(page, 'https://open.spotify.com/track/1');

      await dropFiles(page, [
        { name: 'ok.png', type: 'image/png', bytes: pngBytes },
        { name: 'bad.pdf', type: 'application/pdf', bytes: [1, 2, 3] },
      ]);

      await expect(rows(page)).toHaveCount(4);
      await page.locator('#openAllRecentBtn').click();
      await expect(page.locator('#allMemoList > li')).toHaveCount(5);
      await page.locator('#allMemosClose').click();
      await expect(page.locator('#memoList > li[data-type="image"]')).toContainText('IMG');
      await expect(toast(page)).toContainText('bad.pdf: 사진·영상·음악 파일만 저장할 수 있어요.');
      await input(page).focus();
      await expect(page.locator('#quickTools')).toBeVisible();

      const attachBox = await page.locator('#mediaAddBtn').boundingBox();
      expect(Math.min(attachBox.width, attachBox.height)).toBeGreaterThanOrEqual(40);

      const toastBox = await toast(page).boundingBox();
      expect(toastBox.width).toBeLessThanOrEqual(448);
      if (width >= 481) {
        const rightMargin = width - toastBox.x - toastBox.width;
        expect(Math.abs(toastBox.x - rightMargin)).toBeLessThanOrEqual(1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

      await page.evaluate(() => document.fonts.ready);
      const { fails, warns } = await checkLayout(page, { width });
      expect(process.env.LAYOUT_STRICT === '1' ? [...fails, ...warns] : fails).toEqual([]);

      if (process.env.LAYOUT_SHOTS === '1') {
        await page.screenshot({
          path: path.join('test-results', 'layout-shots', `capture-${width}${dark ? '-dark' : ''}.png`),
          fullPage: true,
        });
        if (width === 390 && !dark) {
          await page.evaluate((bytes) => {
            const dt = new DataTransfer();
            dt.items.add(new File([new Uint8Array(bytes)], 'shot.png', { type: 'image/png' }));
            document.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
          }, pngBytes);
          await expect(overlay(page)).toBeVisible();
          await page.screenshot({
            path: path.join('test-results', 'layout-shots', 'capture-390-overlay.png'),
            fullPage: true,
          });
        }
      }
    });
  }
}
