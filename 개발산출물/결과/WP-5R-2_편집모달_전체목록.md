# WP-5R-2 메모 편집·전체 보기·설정/로그인 구현 결과

2026-12-15 · `step/WP-5R-2` → `main` · 기준 `origin/main@d5cd580` · [PR #27](https://github.com/choise-hun/dontcleanmydesk/pull/27) · [구현 명세](../명세/WP-5R_구현명세.md)

## 구현과 결정

- `app/src/features/editor/MemoEditor.web.tsx:987,1151`의 `#memoDialog`는 420px 이내에서 내용만 스크롤하고 삭제·저장을 하단에 둔다. 제목·본문·노트 위치·태그·첨부를 저장 버튼으로 확정한다. 변경 후 X·Esc로 닫으면 버림 여부를 확인한다. 파일 선택 취소 이벤트는 모달의 닫기 경로에서 제외했다.
- `app/src/data/notes.ts:1162`의 `updateEditorItem`은 선택적으로 받는 `draftFiles`를 기존 필드별 충돌 검사 및 첨부 소유권 검사에 연결한다. 실제 저장 시 파일·첨부·메모·노트 이동을 한 트랜잭션으로 쓴다. 저장에 실패하면 미리보기와 편집 내용을 유지한다. 메모 안의 기존 첨부 순서와 서식·재생·썸네일 지정 동작을 보존했다.
- `app/src/features/home/AllMemosDialog.web.tsx:25`의 전체 보기에는 활성 메모와 태그 필터를 표시한다. 홈의 최신 목록은 계속 최대 4개다. 편집을 닫으면 필터링된 목록과 원래 행으로 복귀한다. 홈·전체 보기·노트에서의 삭제는 `app/src/ui/useUndoNotice.web.tsx`의 5초 되돌리기를 사용한다. 되돌리기는 마지막으로 저장한 메모를 복원한다.
- `app/src/features/settings/SettingsScreen.web.tsx:18`과 `settings.module.css:81`에 단일 열과 44px 선형 뒤로 가기, 설정의 `SETTINGS` 및 로그인/가입의 화면 제목을 적용했다. 로그인·가입의 대표 버튼에 쿨 라이트 채움 토큰을 연결했다.

## 검증 명령

`app/`에서 실행했다. 정적 웹 산출물을 Chromium으로 직접 열고 메모 저장·편집과 실제 설정/로그인 화면 전환을 조작했다.

```powershell
npm run typecheck
npm run lint
npm test
npm run export:web
# 별도 터미널에서 정적 산출물 제공
python -m http.server 18751 --bind 127.0.0.1 --directory dist
$env:WP2_BASE_URL = 'http://127.0.0.1:18751'
$env:LAYOUT_SHOTS = '1'
$env:LAYOUT_STRICT = '1'
node node_modules/@playwright/test/cli.js test test/e2e/layout/wp5r-2.spec.js test/e2e/layout/memo-editor.spec.js test/e2e/layout/home.spec.js test/e2e/layout/book-sheet.spec.js test/e2e/layout/pwa.spec.js --grep 'E-5R-0[1-5]|E-3[19]|E-4[0-9]|E-5[012]' --fully-parallel --workers=4 --timeout=18000 --output=test-results/wp5r2-final --reporter=list
```

| 검사 | 실제 결과 |
| --- | --- |
| TypeScript·린트·웹 빌드 | 통과. SW 빌드 `43719c08942e` |
| `npm test` | Vitest 10개 파일 128건, Node 15건 통과 |
| Chromium 표적 회귀 | 38건 통과. E-5R-01~05, E-31, E-39~52 중 명령에 해당하는 케이스 포함 |
| E-5R-04 | 파일 선택 취소, X·Esc, 이어서 편집, 첨부 초안 버림, 저장 직후 노트 색 갱신, 삭제와 복원 통과 |
| E-5R-05 | 390·768·1150·1280 라이트/다크에서 G0~G10·A1 실패·경고 0건. 768×600 편집 푸터 노출, 전체 보기 ↔ 편집 포커스 복귀, 비로그인 설정과 로그인/가입 화면 포함 |

구현 전 E-5R-04는 기존 빌드에서 `#memoDialog`를 찾지 못해 실패했다. 명시적 저장으로 전환한 이전 회귀의 저장 시점 단언도 함께 갱신했다. E-48에서 용량 오류 뒤 메모·파일이 커밋되지 않고 다음 저장에 한 번만 첨부되는 것을 확인했다. E-49에서 첨부 제거와 되돌리기 자리의 간격을 고친 뒤 엄격 검사로 통과했다.

## 같은 폭 화면 검토

명세 §3.3과 §4에 정의된 필드 순서, 제목·닫기 및 삭제·저장의 중심 정렬, 낮은 창에서의 푸터 위치를 같은 폭의 실제 산출물과 비교했다. 이 화면들의 기준은 구현 명세이며 기존 확정 HTML은 노트 화면과 노트 모달의 시안이다.

| 폭·테마 | 전체 보기 | 메모 편집 | 설정 | 로그인 |
| --- | --- | --- | --- | --- |
| 390 light | [전체](WP-5R-2/wp5r-2-all-390-light.png) | [편집](WP-5R-2/wp5r-2-editor-390-light.png) | [설정](WP-5R-2/wp5r-2-settings-390-light.png) | [로그인](WP-5R-2/wp5r-2-login-390-light.png) |
| 390 dark | [전체](WP-5R-2/wp5r-2-all-390-dark.png) | [편집](WP-5R-2/wp5r-2-editor-390-dark.png) | [설정](WP-5R-2/wp5r-2-settings-390-dark.png) | [로그인](WP-5R-2/wp5r-2-login-390-dark.png) |
| 768 light | [전체](WP-5R-2/wp5r-2-all-768-light.png) | [편집](WP-5R-2/wp5r-2-editor-768-light.png) | [설정](WP-5R-2/wp5r-2-settings-768-light.png) | [로그인](WP-5R-2/wp5r-2-login-768-light.png) |
| 768 dark | [전체](WP-5R-2/wp5r-2-all-768-dark.png) | [편집](WP-5R-2/wp5r-2-editor-768-dark.png) | [설정](WP-5R-2/wp5r-2-settings-768-dark.png) | [로그인](WP-5R-2/wp5r-2-login-768-dark.png) |
| 1150 light | [전체](WP-5R-2/wp5r-2-all-1150-light.png) | [편집](WP-5R-2/wp5r-2-editor-1150-light.png) | [설정](WP-5R-2/wp5r-2-settings-1150-light.png) | [로그인](WP-5R-2/wp5r-2-login-1150-light.png) |
| 1150 dark | [전체](WP-5R-2/wp5r-2-all-1150-dark.png) | [편집](WP-5R-2/wp5r-2-editor-1150-dark.png) | [설정](WP-5R-2/wp5r-2-settings-1150-dark.png) | [로그인](WP-5R-2/wp5r-2-login-1150-dark.png) |
| 1280 light | [전체](WP-5R-2/wp5r-2-all-1280-light.png) | [편집](WP-5R-2/wp5r-2-editor-1280-light.png) | [설정](WP-5R-2/wp5r-2-settings-1280-light.png) | [로그인](WP-5R-2/wp5r-2-login-1280-light.png) |
| 1280 dark | [전체](WP-5R-2/wp5r-2-all-1280-dark.png) | [편집](WP-5R-2/wp5r-2-editor-1280-dark.png) | [설정](WP-5R-2/wp5r-2-settings-1280-dark.png) | [로그인](WP-5R-2/wp5r-2-login-1280-dark.png) |

| 검토 항목 | 확인할 근거 | 판정 |
| --- | --- | --- |
| Q1~Q4 | 한 줄 헤더, 목록 행과 필드 정렬, 조작 여백, 본문 크기 | 사용자 대기 |
| Q5~Q9 | 단일 열, 좁은 화면 푸터 노출, 대표 버튼 및 쿨 라이트/다크 표면 | 사용자 대기 |
| Q10~Q13 | 위 폭별 화면, 배경 중첩과 편집기 복귀, 필터·설정 진입 | 사용자 대기 |

| 과업 | 조작 경로 | 누름 수(값 입력 제외) |
| --- | --- | --- |
| 화면 F1~F5 · 오래된 메모 이동 | 전체 보기 → 메모 → 노트 위치 선택 → 저장 | 목록 1, 메모 1, 선택, 저장 1 |
| 화면 F1~F5 · 수정 취소 | 메모 → 변경 → X 또는 Esc → 버리기 | 열기 1, 닫기 1, 버리기 1 |
| 화면 F1~F5 · 로그인 진입 | 홈 ⋯ → 설정 → 로그인 | 3 |

편집을 열 때 전체 보기 배경이 중첩되던 현상은 목록 상태를 유지하고 배경만 숨기는 방식으로 수정했다. `G3` 예외는 홈과 전체 보기의 동일한 메모 행에서 의도한 한 줄 말줄임이다. 최종 사용성 평가는 사용자에게 남긴다.

## 범위

G0~G10의 G5는 팔레트 사용을 검사한다. 명세에 지정된 대표 버튼의 `#E64D01` 배경과 `#F1F4F7` 글자 대비는 약 3.51:1로, 일반 크기 텍스트 4.5:1 기준에 미달한다. 이 단계에서는 지정된 버튼 색을 적용했다. [WCAG 2.2 대비 기준](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

전체 브라우저 E2E, 실물 모바일, 실제 서버에 로그인한 계정의 동기화·배포 환경은 미검증이다.
