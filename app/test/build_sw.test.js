'use strict';

// WP-2B-2 U-35: precache 목록에 셸은 들어가고 콜라주(Skia·CanvasKit·matter.js)는 빠진다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function fixture() {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-dist-'));
  const js = path.join(dist, '_expo', 'static', 'js', 'web');
  const css = path.join(dist, '_expo', 'static', 'css');
  fs.mkdirSync(js, { recursive: true });
  fs.mkdirSync(css, { recursive: true });
  const write = (file, text) => fs.writeFileSync(file, text);
  write(path.join(dist, 'index.html'),
    '<link href="/_expo/static/css/tokens-aa.css"><script src="/_expo/static/js/web/entry-aa.js" defer></script>');
  for (const name of ['manifest.webmanifest', 'icon-512.png', 'favicon.ico', 'canvaskit.wasm']) write(path.join(dist, name), 'x');
  write(path.join(css, 'tokens-aa.css'), 'a{}');
  write(path.join(js, 'entry-aa.js'), 'entry');
  write(path.join(js, 'index-bb.js'), 'home');
  write(path.join(js, '__shared-cc.js'), 'import CanvasKit from "canvaskit-wasm"');
  write(path.join(js, 'CollageScene-dd.js'), 'matter');
  write(path.join(js, 'index-ee.js'), 'class GoTrueClient{} "Multiple GoTrueClient instances detected"');
  write(path.join(js, '__shared-ff.js'), 'new sdk.GoTrueClient()');
  return dist;
}

test('U-35 precache는 셸을 포함하고 Skia·CanvasKit·콜라주 청크를 제외한다', async () => {
  const { buildServiceWorker } = await import('../scripts/build-sw.mjs');
  const dist = fixture();
  const { precache, output, buildId } = buildServiceWorker(dist, path.join(__dirname, '..', 'public', 'sw.js'));
  assert.ok(precache.includes('/'));
  assert.ok(precache.includes('/_expo/static/js/web/entry-aa.js'));
  assert.ok(precache.includes('/_expo/static/js/web/index-bb.js'));
  assert.ok(precache.includes('/manifest.webmanifest'));
  assert.ok(!precache.some((url) => /canvaskit|CollageScene|__shared-cc/i.test(url)));
  assert.ok(!precache.includes('/_expo/static/js/web/index-ee.js'), '로그인 SDK는 처음 쓸 때 받는다');
  assert.ok(precache.includes('/_expo/static/js/web/__shared-ff.js'), 'SDK를 부르기만 하는 앱 코드는 남긴다');
  assert.match(output, new RegExp(`BUILD_ID = "${buildId}"`));
  assert.ok(!output.includes('__PRECACHE__'));
});
