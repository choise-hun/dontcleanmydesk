// WP-2B-2 D-P1~P5: 앱 셸 precache + 오프라인 내비게이션. 이 파일은 템플릿이며
// scripts/build-sw.mjs가 export 뒤 dist/sw.js로 BUILD_ID·PRECACHE를 채워 넣는다.
const BUILD_ID = '__BUILD_ID__';
const PRECACHE = /* __PRECACHE__ */ [];
const PREFIX = 'dontcleanmydesk-shell-';
const SHELL = PREFIX + BUILD_ID;
const RUNTIME = 'dontcleanmydesk-runtime-' + BUILD_ID;
const NAV_TIMEOUT_MS = 3000;

// 즉시 활성화(대기 건너뛰기) 호출 없음: 새 버전은 열린 탭이 모두 닫힌 뒤 다음 실행에 활성화된다(D-P5).
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key !== SHELL && key !== RUNTIME).map((key) => caches.delete(key)),
    )),
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

async function navigate(request) {
  try {
    return await Promise.race([fetch(request), timeout(NAV_TIMEOUT_MS)]);
  } catch {
    // 공유 진입 `/?url=…`도 같은 셸을 연다(D-P4).
    const cached = await caches.match('/', { ignoreSearch: true, cacheName: SHELL });
    return cached || Response.error();
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) (await caches.open(RUNTIME)).put(request, response.clone());
  return response;
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) (await caches.open(RUNTIME)).put(request, response.clone());
    return response;
  } catch (error) {
    const hit = await caches.match(request);
    if (hit) return hit;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  // 다른 출처·/v1 API는 가로채지 않는다(불변식 2).
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/v1')) return;
  if (request.mode === 'navigate') {
    event.respondWith(navigate(request));
  } else if (url.pathname.startsWith('/_expo/static/')) {
    event.respondWith(cacheFirst(request));
  } else {
    event.respondWith(networkFirst(request));
  }
});
