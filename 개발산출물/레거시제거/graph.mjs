// 읽기 전용: app/src 의 import 그래프를 만들어 "현재 메모앱"(A) / "레거시"(B) 도달 범위를 분류한다.
import fs from 'node:fs';
import path from 'node:path';

// 사용: 저장소 루트에서 `node 개발산출물/레거시제거/graph.mjs <출력.json>`
// 한계: import 그래프만 본다. href="/legacy" 같은 문자열 라우트 링크는 따로 grep 해야 한다.
const APP = path.resolve('app').split(path.sep).join('/');
const SRC = path.join(APP, 'src');
const norm = (p) => p.split(path.sep).join('/');
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(tsx?|css|js|mjs)$/.test(e.name)) files.push(norm(p));
  }
})(SRC);
const fileSet = new Set(files);
const rel = (f) => norm(path.relative(APP, f));

const EXTS = ['', '.web.tsx', '.web.ts', '.native.tsx', '.native.ts', '.tsx', '.ts', '.js', '.css'];
function resolveSpec(spec, from) {
  let base;
  if (spec.startsWith('@/')) base = norm(path.join(SRC, spec.slice(2)));
  else if (spec.startsWith('.')) base = norm(path.resolve(path.dirname(from), spec));
  else return [];
  const out = [];
  for (const ext of EXTS) if (fileSet.has(base + ext)) out.push(base + ext);
  for (const idx of ['/index.web.tsx', '/index.web.ts', '/index.tsx', '/index.ts']) if (fileSet.has(base + idx)) out.push(base + idx);
  if (fileSet.has(base)) out.push(base);
  return [...new Set(out)];
}

const RE = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;
const graph = new Map();
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  const deps = new Set();
  for (const m of src.matchAll(RE)) {
    const spec = m[1] ?? m[2] ?? m[3] ?? m[4];
    for (const r of resolveSpec(spec, f)) deps.add(r);
  }
  graph.set(f, deps);
}
// CSS module 안의 @import 등은 무시

const isTest = (f) => /\.test\.(tsx?|js)$/.test(f);
const appDir = norm(path.join(SRC, 'app')) + '/';
const routeFiles = files.filter((f) => f.startsWith(appDir));
const LEGACY_NAMES = new Set(['legacy', 'desk', 'list', 'legacy-settings']);
const rootsA = [];
const rootsB = [];
for (const f of routeFiles) {
  const name = path.basename(f).replace(/\.(web\.)?tsx$/, '');
  const isWebVariant = /\.web\.tsx$/.test(f);
  if (LEGACY_NAMES.has(name)) rootsB.push(f);
  else if ((name === 'index' || name === 'settings') && !isWebVariant) rootsB.push(f); // 네이티브의 index/settings 는 레거시
  else rootsA.push(f);
}

function reach(roots) {
  const seen = new Set(roots);
  const q = [...roots];
  while (q.length) {
    const f = q.pop();
    for (const d of graph.get(f) ?? []) if (!seen.has(d)) { seen.add(d); q.push(d); }
  }
  return seen;
}
const A = reach(rootsA);
const B = reach(rootsB);

const prod = files.filter((f) => !isTest(f));
const result = { rootsA: rootsA.map(rel), rootsB: rootsB.map(rel), keep: [], legacyOnly: [], orphan: [], tests: [] };
for (const f of prod) {
  if (A.has(f)) result.keep.push(rel(f) + (B.has(f) ? '  [공유]' : ''));
  else if (B.has(f)) result.legacyOnly.push(rel(f));
  else result.orphan.push(rel(f));
}
// 테스트가 import 하는 대상
for (const f of files.filter(isTest)) {
  const deps = [...(graph.get(f) ?? [])];
  result.tests.push({ test: rel(f), imports: deps.map(rel), touchesNonKeep: deps.filter((d) => !A.has(d)).map(rel) });
}
// 레거시 전용 파일을 참조하는 비-레거시(A) 파일이 있는지 = 0 이어야 정상 (A 에서 도달하면 keep 이므로 정의상 없음)
// 대신: B-only 파일 각각의 "누가 참조하나(importers)" 도 출력
const importers = new Map();
for (const [f, ds] of graph) for (const d of ds) { if (!importers.has(d)) importers.set(d, new Set()); importers.get(d).add(f); }
result.importers = {};
for (const r of [...result.legacyOnly, ...result.orphan]) {
  const abs = norm(path.join(APP, r));
  result.importers[r] = [...(importers.get(abs) ?? [])].map(rel);
}
fs.writeFileSync(process.argv[2], JSON.stringify(result, null, 1));
console.log('keep', result.keep.length, 'legacyOnly', result.legacyOnly.length, 'orphan', result.orphan.length, 'tests', result.tests.length);
