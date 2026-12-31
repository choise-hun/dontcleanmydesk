// WP-2B-2 D-P2: expo export 산출물(dist)로 dist/sw.js를 만든다.
// 사용: node scripts/build-sw.mjs [distDir] [templatePath]
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// D-P3: 무거운 그래픽·물리 청크는 precache에서 뺀다(불변식 6). Skia·matter.js는 WP-9-1에서 지웠고 다시 들어올 때를 막는 검사로 남긴다.
const HEAVY_CONTENT = /canvaskit|skia|matter-js|matter\.js/i;
// 로그인하지 않은 사람은 로그인 SDK를 받지 않는다. 처음 쓸 때 받아 런타임 캐시에 남는다.
// 클래스 이름은 SDK를 부르는 앱 코드에도 있으므로 SDK 안에만 있는 문장으로 찾는다.
const AUTH_SDK = /Multiple GoTrueClient instances/;
const HEAVY_NAME = /collage|desk/i;
const STATIC_FILES = ['/manifest.webmanifest', '/icon-512.png', '/favicon.ico'];

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]
  ));
}

export function buildPrecache(distDir) {
  const toUrl = (file) => `/${relative(distDir, file).split(sep).join('/')}`;
  const html = readFileSync(join(distDir, 'index.html'), 'utf8');
  // index.html이 직접 읽는 스크립트·스타일은 무겁더라도 셸이므로 항상 넣는다.
  const referenced = new Set(
    [...html.matchAll(/(?:src|href)="(\/_expo\/static\/[^"]+)"/g)].map((match) => match[1]),
  );
  const urls = new Set(['/', ...STATIC_FILES, ...referenced]);
  for (const file of walk(join(distDir, '_expo', 'static'))) {
    const url = toUrl(file);
    if (urls.has(url)) continue;
    if (url.endsWith('.css')) urls.add(url);
    else if (url.endsWith('.js') && !HEAVY_NAME.test(url)) {
      const code = readFileSync(file, 'utf8');
      if (!HEAVY_CONTENT.test(code) && !AUTH_SDK.test(code)) urls.add(url);
    }
  }
  const fonts = join(distDir, 'fonts');
  if (existsSync(fonts)) {
    for (const file of walk(fonts)) if (file.endsWith('.woff2')) urls.add(toUrl(file));
  }
  const list = [...urls].sort();
  const missing = list.filter((url) => url !== '/' && !walkExists(distDir, url));
  if (missing.length) throw new Error(`precache 파일이 dist에 없습니다: ${missing.join(', ')}`);
  return list;
}

function walkExists(distDir, url) {
  try {
    readFileSync(join(distDir, url));
    return true;
  } catch {
    return false;
  }
}

export function buildServiceWorker(distDir, templatePath) {
  const precache = buildPrecache(distDir);
  const hash = createHash('sha256');
  hash.update(readFileSync(join(distDir, 'index.html')));
  for (const url of precache) if (url !== '/') hash.update(url);
  const buildId = hash.digest('hex').slice(0, 12);
  const template = readFileSync(templatePath, 'utf8');
  const output = template
    .replace("'__BUILD_ID__'", JSON.stringify(buildId))
    .replace('/* __PRECACHE__ */ []', JSON.stringify(precache));
  if (output === template) throw new Error('sw.js 템플릿 치환 자리표시자를 찾지 못했습니다.');
  return { buildId, precache, output };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const distDir = resolve(process.argv[2] ?? join(root, 'dist'));
  const templatePath = resolve(process.argv[3] ?? join(root, 'public', 'sw.js'));
  const { buildId, precache, output } = buildServiceWorker(distDir, templatePath);
  writeFileSync(join(distDir, 'sw.js'), output);
  console.log(`sw.js: BUILD_ID=${buildId}, precache ${precache.length}개`);
}
