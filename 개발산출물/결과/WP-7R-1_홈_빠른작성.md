# WP-7R-1 홈·빠른 작성·공통 토큰 결과

- **마감:** 중간 step 끝, 4단계(2026-12-25, macOS, Gemini 주니어). 기준 `main` `5940045` (PR #47 머지 확인), 작업 브랜치 `step/WP-7R-1-home`.
- **명세:** [WP-7R 구현명세](../명세/WP-7R_구현명세.md) §3~7의 R-1 · [영향 목록](../명세/WP-7R_영향목록.md). 시니어 0단계 구현·타깃·기기 검증 기록은 [진행 §4](../진행_WP-7R.md).
- **제외 범위:** 신규 표지 ID(`zine-1~4`) 쓰기·선택기(R-2) 및 펼침/상세 개편·사진 흑백 처리(R-3) 제외. 서버·DB·API·오류·권한·라우트 변경 없음.
- **게시 범위:** [진행 §4.1](../진행_WP-7R.md#41-변경-파일과-의미로직문구)의 `desk` 69개 경로, 4단계 수정 `app/test/e2e/layout/wp5r-2.spec.js`, 그리고 이 결과 파일(총 71개). 기존 미커밋 `계획/상용_서비스_계획.md`, `개발산출물/명세/WP-7R_{구현명세,영향목록}.md` 원문과 `~/config/dontcleanmydesk/` 중앙 설정 변경은 커밋하지 않고 보존한다.

## 1. 바뀐 것

- **토큰·글꼴·셸:** `app/app.json`, `package.json`/`package-lock.json`, `manifest.webmanifest`, `scripts/build-sw.mjs`, `src/styles/{tokens.css,tokens.ts,tokens.test.ts,useLocalFonts.ts,useLocalFonts.web.ts,usePalette.ts}`, `src/app/_layout.tsx`. Pretendard·Instrument Serif·Noto Serif KR(OFL 1.1 동봉) 로컬 번들·선캐시, 양 모드(라이트/다크) 리소 진 토큰과 네이티브 OS 자동 전환, `expo-font 58.0.9`·`expo-system-ui 58.0.6`.
- **홈·빠른 작성·표지 읽기·최근 배지:** `index.{tsx,web.tsx}`, `home.module.css`, `zine.{ts,test.ts}`, `recent.ts`, `TypingDock.{tsx,web.tsx}`, `cover.ts`, `CoverFace.tsx`, `books.module.css`, `BookSheet.{tsx,web.tsx}`. 3:4 표지 격자·가로 제목·`No.01`/`p.001` 재계산·세션 메모리 최근 한 권 코발트 배지·`zine-1~4` 읽기 전용 지원·미변경 `coverPreset`/`themeId` 생략 보존.
- **주변 화면·위젯·검사·문서:** `capture`, `login`, `settings`, `SettingsScreen`, `MemoFilterBar`, `AllMemos`, `EditorBlocks`, `MemoEditor`, `NotebookSpread2D`, `collage2d.module.css`, `src/ui/*`, `QuickMemo.{android,ios}.tsx`, `test/{design_rules,quick_memo}.test.js`, `test/e2e/layout/{home,book-sheet}.spec.js`, `docs/requirements.md`, `계획/요구사항_정의서.md`, 화면계약 5종, `인수인계_메모.md`, `진행_WP-7R.md`.
- **4단계 추가 수정 (1줄):** `app/test/e2e/layout/wp5r-2.spec.js:30`에서 `p.{번호}` span 추가로 첫 번째 `span`이 `.dot`이 아니게 된 셀렉터를 `row.locator('button > span').first()` → `.nth(1)`로 수정해 `E-5R-04` 통과 확인.

## 2. 전체 회귀 (중간 step 끝, 1회)

| 명령 | 결과 |
| --- | --- |
| `cd app && npm run typecheck` (`tsc --noEmit`) | 통과 (종료 0) |
| `cd app && npm run lint` (`expo lint`) | 통과 (종료 0) |
| `cd app && npm test` | 통과. Vitest 27파일 288건(실패·스킵 0), Node 테스트 19건(실패·스킵 0) |
| Playwright E2E 10개 spec (`/tmp/r1desk/dist`, `BUILD_ID=c9fcb8db2d1d`, 3 workers) | 228건 중 **226건 통과**, 초기 실패 2건: `E-5R-04`는 셀렉터 `.nth(1)` 수정 후 단독 재실행 통과(1.1s). `W1-04`(`/collage-preview` 레거시 화면)는 아래 참조 |

실행 출력 끝부분:
```text
Test Files  27 passed (27)
     Tests  288 passed (288)
ℹ tests 19 / pass 19 / fail 0
E2E: 226 passed, 2 failed (initial) -> E-5R-04 re-run: 1 passed (1.5s)
W1-04: homeGzipBytes=366255 (<=500000), skia=[], coldMs=22291, warmMs=16937 (expect.soft <=1000 fail)
```

- **`W1-04` 실패 판정:** `app/test/e2e/layout/collage-preview.spec.js:367`의 `expect.soft(warm <= 1000)`만 실패. 초기 홈 JS gzip `366,255 B`·`skia=[]`·`matter-js` 및 `canvaskit.wasm` 분리는 모두 통과. 임시 Node 정적 서버(`Cache-Control` 추가 재실행에서도 `warmMs=16,937`, `serviceWorkers: 'block'` + CDP 4G 시뮬레이션 환경에서 8MB `canvaskit.wasm` 재로드) 및 레거시 `/collage-preview`(`WP-9-1` 제거 예정) 특성상 단언 완화 없이 미통과(soft fail)로 기록한다. 제품 S-03 2D 펼침 측정치는 시니어 §4.3 기록(`cold/warm 1580/104 ms`)을 참조.

## 3. 시니어 0단계 검증 요약 ([진행 §4.2](../진행_WP-7R.md#42-배치-약속과-검증-증거))

- **웹 빌드·SW·E2E:** `~/Documents/RemoteBuild/desk web` exit 0, `sw.js BUILD_ID=c9fcb8db2d1d`(67개, 로컬 woff2 3개 포함), 5개 spec 125/125 통과, 양 모드 5폭 40장 화면 대조.
- **iOS:** 격리 사본 `expo prebuild` → `pod install` → `xcodebuild` Debug arm64 Simulator 성공, iPhone Duo iOS 27.2 `DeskR1` XCUITest 2경로 성공(양 모드·키보드·외관 전환 초안 보존·설정 왕복·`compose=1`).
- **Android:** `~/Documents/RemoteBuild/desk android` exit 0, `emulator-5564` `desk-debug.apk`(SHA-256 `3641b08a…`) smoke PASS 및 `droid.py`로 `compose=1`·키보드·외관 전환 초안·최근 낭독 레이블 확인.
- **성능 표본(시니어 §4.3):** 초기 요청 JS gzip 23개 372,095 B(Skia/CanvasKit/matter.js 없음), S-03 텍스트 1개 `cold/warm 1580/104 ms`, 저장→행 DOM 1.2~2.8 ms.

## 4. 미실행·미검증 범위

- `server/` Gradle 테스트: 백엔드 변경 없음(미실행).
- `sync-settings.spec.js`(로컬 8787 서버·`CORS_ORIGINS` 필요), `example.spec.js`(양식): 미실행.
- 사용자 시각 판정(`Q1~Q13`), 실기기(서명된 iPhone App Group·`DEF-040` 잔여 T1/T9/200MB·실물 위젯·VoiceOver/TalkBack·실기 한글 조합/회전/큰 글자), 두 기기 동기화·구버전 쓰기 차단·ZIP 원본/복원 왕복: 미실행(후속 R-2·R-3·관문·실기기 확인 대상).
- `~/config/dontcleanmydesk/` 중앙 설정 변경 5개는 별도 저장소 미커밋으로 보존.

## 5. PR·CI·리뷰 판정

- `step/WP-7R-1-home → main` PR 생성 후 `bash ~/config/bin/pr-wait.sh <PR 번호>`로 최신 head CI 종료와 리뷰 코멘트를 확인·판정한다(최종 링크·커밋·CI·리뷰 결과는 완료 보고에 기록).
