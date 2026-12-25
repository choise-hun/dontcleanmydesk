// 디자인 규칙 정적 검사 (.team_docs/rules/frontend-design.md §4)
// app/src 아래 모든 CSS를 본다. 새 CSS 파일도 자동으로 포함된다.
// 외부 의존성 없이 Node 내장 모듈만 사용한다.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CSS_ROOT = path.join(ROOT, 'src');
const TOKENS = 'src/styles/tokens.css';

function walkCss(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkCss(p, out);
    else if (e.name.endsWith('.css')) out.push(p);
  }
  return out;
}

const cssFiles = walkCss(CSS_ROOT)
  .map((abs) => ({
    rel: path.relative(ROOT, abs).split(path.sep).join('/'),
    // 주석 안의 예시 값은 검사하지 않는다
    src: fs.readFileSync(abs, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
  }))
  .sort((a, b) => a.rel.localeCompare(b.rel));

const ALLOWED_RADIUS = new Set([
  '0', '0px', '50%', '9999px',
  'var(--radius-cover)', 'var(--radius-pill)', 'var(--radius-block)', 'var(--radius-block, 3px)', 'var(--radius-card)', 'var(--radius-card, 0)',
]);

// 토큰 밖 색은 0으로 시작한다. 예외는 사용자 결정 후 frontend-design.md §1 "알려진 예외"에 사유와 함께 적는다.
const KNOWN_RAW_COLORS = {};

function countRawColors(src) {
  const hex = src.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  const fn = src.match(/\b(?:rgba?|hsla?)\(/g) || [];
  return hex.length + fn.length;
}

test('DR-1: 검사 대상 CSS가 실제로 수집된다', () => {
  assert.ok(cssFiles.length >= 1, 'frontend/src CSS 파일 수가 예상보다 적음: ' + cssFiles.length);
  assert.ok(cssFiles.some((f) => f.rel === TOKENS), TOKENS + '가 대상에 없음');
});

test('DR-2: 모든 CSS에서 곡률은 필(9999px)·직각(0)·표지·원(50%)만 쓴다', () => {
  const bad = [];
  for (const { rel, src } of cssFiles) {
    for (const m of src.matchAll(/border(?:-[a-z]+){0,2}-radius\s*:\s*([^;!}]+)/gi)) {
      const val = m[1].trim();
      if (!ALLOWED_RADIUS.has(val)) bad.push(rel + ' → ' + m[0].trim());
    }
  }
  assert.deepEqual(bad, [], '허용되지 않은 곡률');
});

function invalidWhite(rel, css) {
  if (rel === TOKENS) css = css.replace(/--(?:recent-ink|zine1):\s*#FFFFFF;/g, '');
  if (rel === 'src/features/books/books.module.css')
    css = css.replace(/\.zine1\s*\{\s*--cover-base:\s*var\(--zine1\);/g, '');
  if (rel === 'src/features/home/home.module.css')
    css = css.replace(/\.recentBadge\s*\{[^{}]*?;\s*color:\s*var\(--recent-ink\);/g,
      match => match.slice(0, match.lastIndexOf('color:')));
  return /#(?:ffffff|fff)\b|var\(\s*--(?:recent-ink|zine1)\b/i.test(css);
}

test('DR-3: 백지 표지와 최근 배지 글자 외 순백 금지', () => {
  for (const {rel, src} of cssFiles) assert.equal(invalidWhite(rel, src), false, rel);
  assert.equal(invalidWhite(TOKENS, '--zine1: #FFFFFF; --recent-ink: #FFFFFF;'), false);
  for (const value of ['--paper: #FFFFFF;', '--fill1-ink: #fff;', '--other: var(--zine1);'])
    assert.ok(invalidWhite(TOKENS, value));
  for (const value of ['.dock { color: var(--recent-ink); }', '.save { background: var(--zine1); }'])
    assert.ok(invalidWhite('src/features/home/home.module.css', value));
});

test('DR-4: tokens.css 밖에서 hex·rgb()·hsl()을 쓰지 않는다', () => {
  const over = [];
  const stale = [];
  for (const { rel, src } of cssFiles) {
    if (rel === TOKENS) continue;
    const n = countRawColors(src);
    const allowed = KNOWN_RAW_COLORS[rel] || 0;
    if (n > allowed) over.push(rel + ' → ' + n + '개 (허용 ' + allowed + ')');
    if (n < allowed) stale.push(rel + ' → 실제 ' + n + '개, 표는 ' + allowed);
  }
  assert.deepEqual(over, [], '토큰 밖 색이 늘었다. tokens.css 변수나 color-mix()를 쓴다');
  assert.deepEqual(stale, [], '토큰 밖 색이 줄었다. KNOWN_RAW_COLORS의 숫자를 실제 값으로 내린다');
  for (const rel of Object.keys(KNOWN_RAW_COLORS)) {
    assert.ok(cssFiles.some((f) => f.rel === rel), 'KNOWN_RAW_COLORS에 없는 파일이 적혀 있음: ' + rel);
  }
});

function pointText(src) {
  return [...src.matchAll(/(?:^|[\s;{])color\s*:\s*var\(\s*--(?:point|fill1|recent-badge)\s*\)/g)];
}

test('DR-5: 포인트 색(--point/--fill1)을 본문 글자색으로 쓰지 않는다', () => {
  const bad = [];
  for (const { rel, src } of cssFiles) {
    if (rel === TOKENS) continue;
    for (const m of pointText(src)) {
      bad.push(rel + ' → ' + m[0].trim());
    }
  }
  assert.deepEqual(bad, [], '포인트 색(--point/--fill1)을 글자색으로 사용 (대비 4.5:1 미만 금지)');
});

// 글자 크기 단계 (docs/rules/frontend-design.md §3)
const FONT_STEPS = new Set([
  '12px', '13px', '14px', '15px', '16px', '17px', '18px', '24px', '32px',
  'clamp(24px, 5vw, 38px)', 'clamp(36px, 7vw, 56px)', 'clamp(48px, 10vw, 96px)',
]);
const SMALL_TEXT = new Set(['6px', '8px', '9px', '10px', '11px']);
// 11px 이하는 다이어그램·썸네일·요일 칸처럼 공간이 정해진 표기에만 쓴다.
// 본문용으로 이 표에 파일을 추가하거나 숫자를 올리지 않는다.
const KNOWN_SMALL_TEXT = {};
// 실행 중에 스크립트가 넣는 변수(tokens.css에 정의가 없다)
const RUNTIME_VARS = [];

function walkFiles(dir, exts, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(p, exts, out);
    else if (exts.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
}

function displaySize(rel, selector, value) {
  if (rel !== 'src/features/home/home.module.css') return false;
  return ({
    '.mast': ['var(--mast-size)', 'var(--mast-wide)'],
    '.issue': ['var(--issue-size)', 'var(--issue-wide)'],
    '.coverTitle': ['var(--title-size)'],
  })[selector]?.includes(value) === true;
}

test('DR-2·5·6 역할 제한', () => {
  assert.equal(pointText('p { color:var(--ink) }').length,0);
  for (const name of ['fill1','point','recent-badge']) assert.equal(pointText(`p{color:var(--${name})}`).length,1);
  assert.ok(ALLOWED_RADIUS.has('0') && !ALLOWED_RADIUS.has('5px'));
  const home = 'src/features/home/home.module.css';
  assert.ok(displaySize(home,'.mast','var(--mast-size)'));
  assert.ok(!displaySize(home,'.row','var(--mast-size)'));
  assert.ok(!displaySize(home,'.mast','60px'));
});

test('DR-6: 글자 크기는 단계 값만 쓰고 11px 이하는 허용 표의 파일에만 있다', () => {
  const offStep = [];
  const shorthand = [];
  const over = [];
  const stale = [];
  for (const { rel, src } of cssFiles) {
    let small = 0;
    for (const m of src.matchAll(/(?:^|[\s;{])font-size\s*:\s*([^;}]+)/g)) {
      const val = m[1].replace(/!important/i, '').trim().replace(/\s+/g, ' ');
      if (SMALL_TEXT.has(val)) small += 1;
      else if (!FONT_STEPS.has(val) && !displaySize(rel,
        src.slice(0,m.index+1).split('{').at(-2)?.split('}').at(-1).trim(),val)) offStep.push(rel + ' → font-size: ' + val);
    }
    for (const m of src.matchAll(/(?:^|[\s;{])font\s*:\s*([^;}]+)/g)) {
      if (/\d(?:px|rem|em|pt|%)/.test(m[1])) shorthand.push(rel + ' → font: ' + m[1].trim());
    }
    const allowed = KNOWN_SMALL_TEXT[rel] || 0;
    if (small > allowed) over.push(rel + ' → ' + small + '개 (허용 ' + allowed + ')');
    if (small < allowed) stale.push(rel + ' → 실제 ' + small + '개, 표는 ' + allowed);
  }
  assert.deepEqual(offStep, [], '단계 밖 글자 크기. 12·13·14·15·16·17·18·24·32px 또는 정해진 clamp() 3가지만 쓴다');
  assert.deepEqual(shorthand, [], 'font: 축약으로 글자 크기를 정하지 않는다');
  assert.deepEqual(over, [], '11px 이하 글자가 늘었다. 본문은 12px 이상으로 쓴다');
  assert.deepEqual(stale, [], '11px 이하 글자가 줄었다. KNOWN_SMALL_TEXT의 숫자를 실제 값으로 내린다');
  for (const rel of Object.keys(KNOWN_SMALL_TEXT)) {
    assert.ok(cssFiles.some((f) => f.rel === rel), 'KNOWN_SMALL_TEXT에 없는 파일이 적혀 있음: ' + rel);
  }
});

test('DR-7: 정의하지 않은 CSS 변수를 쓰지 않는다', () => {
  const tokens = cssFiles.find((f) => f.rel === TOKENS);
  assert.ok(tokens, TOKENS + '가 대상에 없음');
  const defined = new Set();
  for (const m of tokens.src.matchAll(/(?:^|[\s;{])(--[\w-]+)\s*:/g)) defined.add(m[1]);
  assert.ok(defined.size >= 10, 'tokens.css에서 모은 변수 수가 예상보다 적음: ' + defined.size);

  const bad = [];
  for (const { rel, src } of cssFiles) {
    for (const m of src.matchAll(/var\(\s*(--[\w-]+)/g)) {
      if (!defined.has(m[1]) && !RUNTIME_VARS.includes(m[1])) bad.push(rel + ' → ' + m[1]);
    }
  }
  assert.deepEqual(bad, [], 'tokens.css에 없는 변수. 있는 토큰으로 바꾸거나 선언을 지운다');

  const scripts = walkFiles(CSS_ROOT, ['.tsx', '.ts']).map((p) => fs.readFileSync(p, 'utf8')).join('\n');
  for (const name of RUNTIME_VARS) {
    assert.ok(scripts.includes("setProperty('" + name + "'"), 'RUNTIME_VARS의 ' + name + '를 넣는 코드(setProperty)가 없음');
  }
});

function blockBody(src, startIdx) {
  const open = src.indexOf('{', startIdx);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  throw new Error('닫는 괄호를 찾지 못함: ' + startIdx);
}

function varMap(body) {
  const map = new Map();
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) map.set(m[1], m[2].trim());
  return map;
}

test('DR-8: 다크 두 블록(OS 다크·수동 다크)의 토큰 이름과 값이 같다', () => {
  const tokens = cssFiles.find((f) => f.rel === TOKENS);
  assert.ok(tokens, TOKENS + '가 대상에 없음');
  const src = tokens.src;

  const lightIdx = src.search(/(^|\n):root\s*\{/);
  const mediaIdx = src.indexOf('@media (prefers-color-scheme: dark)');
  const manualIdx = src.indexOf(':root[data-theme="dark"]');
  assert.ok(lightIdx >= 0 && mediaIdx >= 0 && manualIdx >= 0, '라이트·OS 다크·수동 다크 블록을 모두 찾아야 함');

  const mediaBody = blockBody(src, mediaIdx);
  const innerIdx = mediaBody.indexOf(':root:not([data-theme="light"])');
  assert.ok(innerIdx >= 0, 'OS 다크 블록 안의 :root:not([data-theme="light"])를 찾아야 함');

  const light = varMap(blockBody(src, lightIdx));
  assert.equal(light.get('--bg'), '#E7E8E9');
  assert.equal(light.get('--paper'), '#F8F9F9');
  assert.equal(light.get('--fill1'), '#141516');
  assert.equal(light.get('--radius-cover'), '0px 0px 0px 0px');
  assert.ok(light.has('--panel-frosted'));
  for (const [name,value] of Object.entries({'mast-size':'60px','mast-wide':'118px','title-size':'19px','issue-size':'76px','issue-wide':'96px','recent-badge':'#2A2C9C','recent-ink':'#FFFFFF',zine1:'#FFFFFF','radius-block':'0px'})) {
    assert.equal(light.get('--'+name),value);
    assert.equal(varMap(blockBody(src, manualIdx)).get('--'+name),value);
  }
  const osDark = varMap(blockBody(mediaBody, innerIdx));
  assert.deepEqual([...light.keys()].sort(), [...osDark.keys()].sort());
  assert.equal(osDark.get('--bg'), '#111213');
  const manualDark = varMap(blockBody(src, manualIdx));

  assert.deepEqual(
    Object.fromEntries([...osDark].sort()),
    Object.fromEntries([...manualDark].sort()),
    'OS 다크와 수동 다크 블록의 토큰 이름·값이 달라졌다. 두 블록을 같이 고친다',
  );
});

// G5b(layout-check.js parseColor)는 rgb()·color(srgb)만 읽는다. oklab·oklch·lab·lch 색은 검사에서 빠지므로 쓰지 않는다.
test('DR-9: CSS에서 oklab·oklch·lab·lch 색 공간을 쓰지 않는다', () => {
  const bad = [];
  for (const { rel, src } of cssFiles) {
    for (const m of src.matchAll(/\bin\s+(?:oklab|oklch|lab|lch)\b|\b(?:oklab|oklch|lab|lch)\(/gi)) {
      bad.push(rel + ' → ' + m[0]);
    }
  }
  assert.deepEqual(bad, [], 'G5b가 읽지 못하는 색 공간. hex 파생 토큰이나 color-mix(in srgb, …)로 바꾼다');
});

// 아이콘 라이브러리는 공통 아이콘 부품을 통해서만 쓴다(.team_docs/rules/frontend-design.md §2).
const ICON_MODULES = new Set([
  'src/ui/IconButton.tsx',
  'src/ui/IconButton.web.tsx',
]);

test('DR-10: lucide-react import는 공통 아이콘 부품 파일에서만 허용한다', () => {
  const bad = [];
  for (const abs of walkFiles(CSS_ROOT, ['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs', '.cts', '.cjs'])) {
    const rel = path.relative(ROOT, abs).split(path.sep).join('/');
    if (ICON_MODULES.has(rel)) continue;
    const src = fs.readFileSync(abs, 'utf8');
    if (/(?:from\s*|import\s*\(\s*|require\s*\(\s*|import\s+)['"]lucide-react(?:\/[^'"]*)?['"]/.test(src)) bad.push(rel);
  }
  assert.deepEqual(bad, [], 'lucide-react를 직접 import했다. 공통 IconButton 부품을 통해서만 쓴다');
});

// 왼쪽에만 있는 2px 이상 세로 선(좌측 색 띠)을 두지 않는다(.team_docs/rules/frontend-design.md §2).
const toPx = (v) => {
  const m = /^(-?[\d.]+)(px|rem|em)?$/.exec(v);
  if (m) return Number(m[1]) * (m[2] === 'rem' || m[2] === 'em' ? 16 : 1);
  return { thin: 1, medium: 3, thick: 5 }[v];
};
const splitTop = (value, sep) => value.trim().split(sep === ',' ? /,(?![^(]*\))/ : /\s+(?![^(]*\))/);

function leftBars(src) {
  const bad = [];
  for (const m of src.matchAll(/(?:^|[\s;{])(border-(?:left|inline-start)(?:-width)?|border-(?:inline-)?width|box-shadow)\s*:\s*([^;}]+)/g)) {
    const prop = m[1];
    const value = m[2].replace(/!important/i, '').trim();
    let hit = false;
    if (prop === 'box-shadow') {
      hit = splitTop(value, ',').some((part) => {
        const words = splitTop(part, ' ');
        if (!words.includes('inset')) return false;
        const [x = 0, y = 0, , spread = 0] = words.map(toPx).filter((n) => n !== undefined);
        return spread + x >= 2 && spread - x < 2 && Math.abs(y) + spread < 2;
      });
    } else if (/^border-(?:inline-)?width$/.test(prop)) {
      const w = splitTop(value, ' ').map(toPx);
      const [left, right] = prop === 'border-width' ? [w[3] ?? w[1] ?? w[0], w[1] ?? w[0]] : [w[0], w[1] ?? w[0]];
      hit = left >= 2 && left > (right ?? 0);
    } else {
      hit = splitTop(value, ' ').map(toPx).some((n) => n >= 2);
    }
    if (hit) bad.push(prop + ': ' + value);
  }
  for (const m of src.matchAll(/--(?:section-spine|spine-width)\b/g)) bad.push(m[0]);
  return bad;
}

test('DR-11: 왼쪽 전용 2px 이상 세로 띠와 옛 띠 토큰을 쓰지 않는다', () => {
  // 판정식 자체 확인: 띠는 잡고 1px 구분선·밑줄·네 변 테두리는 통과
  for (const css of [
    'a{border-left:3px solid red}', 'a{border-inline-start: 2px solid red}', 'a{border-left-width:4px}',
    'a{border-width:1px 1px 1px 3px}', 'a{box-shadow:inset 4px 0 0 var(--ink)}', 'a{box-shadow:0 1px 2px red, var(--ink) 2px 0 0 inset}',
    'a{border-left:var(--spine-width) solid red}',
  ]) assert.ok(leftBars(css).length > 0, '띠를 놓침: ' + css);
  for (const css of [
    'a{border-left:1px solid red}', 'a{border-left:0}', 'a{border-width:2px}', 'a{border-width:1px 2px}',
    'a{box-shadow:inset 0 -2px 0 var(--ink)}', 'a{box-shadow:inset 0 0 0 2px var(--ink)}', 'a{box-shadow:4px 0 0 red}',
  ]) assert.deepEqual(leftBars(css), [], '띠가 아닌데 잡음: ' + css);

  const bad = cssFiles.flatMap(({ rel, src }) => leftBars(src).map((b) => rel + ' → ' + b));
  assert.deepEqual(bad, [], '왼쪽 색 띠. 카드는 네 변 1px --line, 선택은 옅은 면을 쓴다');
});
