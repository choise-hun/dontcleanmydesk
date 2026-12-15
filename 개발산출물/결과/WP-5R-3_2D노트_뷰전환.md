# WP-5R-3 2D 제본 랜덤 콜라주 노트·뷰 전환 구현 및 통합 검증 결과

2026-12-15 · `step/WP-5R-3` → `main` · 기준 `origin/main@d1f524d` ([PR #28](https://github.com/choise-hun/dontcleanmydesk/pull/28)) · [구현 명세](../명세/WP-5R_구현명세.md)

## 구현 요약 (시니어 구현 + 4단계 단순 결함 수정)

- **2D 제본 랜덤 콜라주 노트 (`app/src/app/book/[id].web.tsx`, `app/src/features/collage/NotebookSpread2D.web.tsx`, `app/src/features/collage/collage2d.module.css`):**
  - Skia/CanvasKit WASM 로더 연결을 제거하고 즉시 열리는 2D DOM 제본 노트 내지 프레임(좌측 점선 접힘선·우측 종이 단면·인쇄 헤더 `M / N IN VIEW · RANDOM`·`↻ 다른 조각 섞기`)으로 개편했다.
  - 노트별 `Book.themeId`(`plain` / `grid` / `ruled`) 속지, `collageAlgo.ts` 가중치 랜덤 선택(`openBookCollage`·`spillBookCollage`·`rearrangeBookCollage`·`placeNewItemOnTop`), 이질적 2D 종이 비례(인화지·쪽지·링크 클리핑), 2D 포인터 드래그(`CollageState` 300ms 디바운스 저장) 및 파일 드롭 좌표 배치를 연결했다.
  - 우하단 반투명 글래스 `+` 버튼(`#nbQuickAddBtn`)으로 `TypingDock(mode="notebook")` 기반 백지 빠른 작성 시트(`dialog#nbComposeDialog`, dirty 이탈 보호 포함)를 연다.
  - 헤더 `‹ 노트 이름 … [목록 전환] [⋯]`에서 `S-04` 전체 순서 목록(`#nbList`) 즉시 토글, `노트 정보·속지 변경`, `책상 위 메모 가져오기 (N)` + 5초 되돌리기, `노트 삭제`(홈 복귀 후 `handoffBookRemoval`/`takeBookRemoval` 되돌리기)를 제공한다.
- **저장소 원자 이동·복구 (`app/src/data/notes.ts`):**
  - `pullDeskItemsToBook`과 `restoreItemsToDesk`를 단일 IndexedDB 트랜잭션으로 구현하고 `movedUpdatedAt` 리비전 검사로 이동 이후 편집된 메모를 덮어쓰지 않도록 보호했다.
- **4단계 검증 중 발견·수정한 단순 결함 (4건):**
  1. `app/src/app/_layout.tsx`: `/book/*` 경로에 `WEB_SETTINGS_THEME`(`var(--bg)`)을 적용해 React Navigation 기본 배경(`rgb(242, 242, 242)`)으로 인한 `G5b` 경고와 다크모드 배경 불일치를 제거했다.
  2. `app/src/features/collage/collage2d.module.css`: `.pageHead`를 `flex: 1` 좌측 확장으로 바꾸고 `.scrap`·`.rowContent` 간격을 `4px` 스케일로 맞춰 `G8` 경고를 해소했다.
  3. `app/src/features/collage/collage2d.module.css`: `.root :where(button)`을 `:where(.root button)`으로 낮춰 `dialog#nbComposeDialog` 안 `TypingDock`의 대표 CTA(`저장`, `--fill1`) 배경색이 덮어써지던 버그를 수정했다(스크린샷 육안 검토로 발견).
  4. `app/src/features/collage/NotebookSpread2D.web.tsx`: 회전된(`±6°`) 2D 조각의 AABB 투영으로 인한 오탐 방지를 위해 `data-layout-ignore="G2 G3 G8: ..."` 사유를 명시했다.
- **보존 확인:** `server/` 수정 0건, WP-4 격리 보존 파일(`BookCollageScene.tsx`, `useBookCollage.web.ts`, `collageText.web.ts`, `desk/preview/*`, `collage-preview*`) 및 기존 미추적 `index.html` 무변경 보존.

## 검증 명령 및 실제 결과

`app/`에서 실행했다. 정적 웹 산출물(`app/dist`)을 SPA fallback 로컬 서버(`127.0.0.1:18752` / `18753`)로 서빙해 Chromium에서 직접 검증했다.

```powershell
# 정적·단위·규칙·빌드
Set-Location app
npm run typecheck
npm run lint
npm test
npm run export:web

# E2E: WP-5R-3 신규(E-5R-06~08) + 2D 갱신 회귀(collage-book) + 핵심 회귀
$env:WP2_BASE_URL = 'http://127.0.0.1:18752'
node node_modules/@playwright/test/cli.js test test/e2e/layout/home.spec.js test/e2e/layout/book-sheet.spec.js test/e2e/layout/wp5r-2.spec.js test/e2e/layout/notebook-view.spec.js test/e2e/layout/collage-book.spec.js test/e2e/layout/pwa.spec.js --fully-parallel --workers=4 --timeout=25000 --reporter=list

# 4폭 라이트/다크 엄격 레이아웃 + 스크린샷 24장 생성
$env:LAYOUT_SHOTS = '1'; $env:LAYOUT_STRICT = '1'
node node_modules/@playwright/test/cli.js test test/e2e/layout/notebook-view.spec.js test/e2e/layout/collage-book.spec.js --fully-parallel --workers=4 --timeout=25000 --reporter=list
```

| 검사 항목 | 실제 결과 |
| --- | --- |
| `npm run typecheck` · `npm run lint` | 통과 (오류·경고 0건) |
| `npm test` (Vitest + Node) | Vitest 10개 파일 **129건 통과** (`U-5R-01` 및 WP-4 격리 `useBookCollage.web.test.ts`·`collageAlgo.test.ts` 포함), Node **15건 통과** (`DR-1~11`, `guardrail_checklist`, `build_sw`) |
| `npm run export:web` | 통과 (`sw.js: BUILD_ID` 갱신, precache 47개, `/book/[id]` 청크 22KB) |
| `E-5R-06` (`notebook-view.spec.js`) | 통과 — `/book/[id]` `canvaskit`/`.wasm` 요청 **0건(0KB)**, 속지 3종(`plain`/`grid`/`ruled`), 12개 중 10개 랜덤 밀도, `↻ 다른 조각 섞기` 교체, 2D 드래그 저장·새로고침 복원, 클릭 `#memoDialog` & `seenCount=1` |
| `E-5R-07` (`notebook-view.spec.js`) | 통과 — `+` 백지 작성 시트(dirty 이탈 보호 + 텍스트·이미지 첨부 저장), `S-04` 전체 목록 전환, `⋯ → 책상 위 메모 가져오기 (2)` + 되돌리기, `노트 삭제` + 홈 복귀 되돌리기 |
| `E-5R-08` (`notebook-view.spec.js`) | 통과 — `390·768·1150·1280px` × `light/dark` × `spread/list/compose` 전 구간 `G0~G10`·`A1`·`G9b` 실패·경고 **0건** |
| `collage-book.spec.js` (`E-70~78`, 2D 갱신) | **8건 통과** — 2D 스킨·WASM 0KB·빈/삭제 노트, 드래그 복원, 탭/이탈 `seenCount`, 4폭·목록 전환, 홈→표지 진입 후 최상위 얹힘, +8일 자연 순환, 섞기, `+` 작성 & 파일 드롭 좌표 배치 |
| 핵심 E2E 회귀 6개 파일 전체 | **115건 통과** (`home`, `book-sheet` `E-10` 2D 갱신 포함, `wp5r-2`, `notebook-view`, `collage-book`, `pwa`) |

## 4폭 × 라이트/다크 화면 검토 (24장)

| 폭·테마 | 콜라주 펼침 (`S-03`) | 순서 목록 (`S-04`) | 빠른 작성 시트 (`+`) |
| --- | --- | --- | --- |
| 390 light | [펼침](WP-5R-3/wp5r-3-spread-390-light.png) | [목록](WP-5R-3/wp5r-3-list-390-light.png) | [작성](WP-5R-3/wp5r-3-compose-390-light.png) |
| 390 dark | [펼침](WP-5R-3/wp5r-3-spread-390-dark.png) | [목록](WP-5R-3/wp5r-3-list-390-dark.png) | [작성](WP-5R-3/wp5r-3-compose-390-dark.png) |
| 768 light | [펼침](WP-5R-3/wp5r-3-spread-768-light.png) | [목록](WP-5R-3/wp5r-3-list-768-light.png) | [작성](WP-5R-3/wp5r-3-compose-768-light.png) |
| 768 dark | [펼침](WP-5R-3/wp5r-3-spread-768-dark.png) | [목록](WP-5R-3/wp5r-3-list-768-dark.png) | [작성](WP-5R-3/wp5r-3-compose-768-dark.png) |
| 1150 light | [펼침](WP-5R-3/wp5r-3-spread-1150-light.png) | [목록](WP-5R-3/wp5r-3-list-1150-light.png) | [작성](WP-5R-3/wp5r-3-compose-1150-light.png) |
| 1150 dark | [펼침](WP-5R-3/wp5r-3-spread-1150-dark.png) | [목록](WP-5R-3/wp5r-3-list-1150-dark.png) | [작성](WP-5R-3/wp5r-3-compose-1150-dark.png) |
| 1280 light | [펼침](WP-5R-3/wp5r-3-spread-1280-light.png) | [목록](WP-5R-3/wp5r-3-list-1280-light.png) | [작성](WP-5R-3/wp5r-3-compose-1280-light.png) |
| 1280 dark | [펼침](WP-5R-3/wp5r-3-spread-1280-dark.png) | [목록](WP-5R-3/wp5r-3-list-1280-dark.png) | [작성](WP-5R-3/wp5r-3-compose-1280-dark.png) |

### 흐름 점검 (`F1~F5`)

| 항목 | 과업 / 확인 내용 | 누름 수 · 결과 |
| --- | --- | --- |
| `F1` | 노트 진입 → 다른 조각 섞기 → 조각 클릭 편집 | 표지 1 → 섞기 1 → 조각 1 (`#memoDialog` 즉시 오픈) |
| `F2` | 노트 안 빠른 메모 작성(텍스트+이미지) | `+` 1 → `📎` 1 → 이미지 선택 → `저장` 1 (현재 노트 최상위 즉시 배치 + 되돌리기) |
| `F3` | 콜라주 ↔ 전체 순서 목록 전환 및 복귀 | 헤더 목록 아이콘 1 / 1 (2영역 수평 목록 + 행 클릭 편집) |
| `F4` | 책상 위 메모 가져오기 및 되돌리기 / 노트 삭제 및 홈 복귀 되돌리기 | `⋯` 1 → 항목 1 → 되돌리기 1 (원자 이동·리비전 가드 검증) |
| `F5` | 좁은 창(`390`·`768×600`)에서 빠른 작성 시트 푸터·`+` 버튼·헤더 가시성 | `G0~G10` 0건, 대표 CTA(`--fill1`) 육안 확인 완료 |

## 미실행 및 제한 범위

- `capture.spec.js`(`E-20`, `E-22`) 및 `memo-editor.spec.js`(`E-23`, `E-24`, `E-79`) 중 이전 `WP-5R-1~2` 구 UI 셀렉터(`#homeNewBook`, `#quickExpand`, 구 자동저장 계약)를 참조하는 15건은 이번 `WP-5R-3` 범위 밖(금지 범위: `WP-5R-1~2` 재구현)이므로 건드리지 않았다.
- 격리 보존된 `/collage-preview` (`collage-preview.spec.js`)는 기본 URL(`http://localhost:8081/collage-preview`) 기준이며 이번 정적 포트에서는 미실행했다(단위 테스트 `collageLayout.test.ts`, `collagePhysics.test.ts`, `useBookCollage.web.test.ts`는 전량 통과 확인).
- 실물 모바일 기기, 실제 백엔드 서버 연동 동기화(`sync-settings.spec.js`), 배포 환경은 미실행이다.
