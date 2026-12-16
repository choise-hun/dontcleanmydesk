# 진행 — WP-5R 쿨 라이트 디자인 전환 · 3D/과잉 연출 제거 · 2D 평면 메모/콜라주 노트 전면 개편

- **계획 ID:** [상용 서비스 계획](../계획/상용_서비스_계획.md)의 `WP-5R` (선행 `WP-1`~`WP-4` PR #26 `6ee6cc9` 머지 완료)
- **근거 문서:**
  1. 2026-12-15 사용자 방향 전환 지시 및 첨부 UX 프로토타입 (`L0`)
  2. [WP-5R 기획 시안 (모눈 입력창 & 콜라주 노트 화면 구체화)](시안/WP-5R_노트화면_모눈_시안.html) (`Q-37`, `Q-38`)
  3. [DESIGN.md](../DESIGN.md) 및 [`.team_docs/rules/frontend-design.md`](../.team_docs/rules/frontend-design.md) (`doloop` / `~/config/redo` 최신 규칙 통합 + 앱 고유 불편·오답 보존 §6)
  4. [WP-5R 구현 명세](명세/WP-5R_구현명세.md) 및 [개정 요구사항 정의서](../docs/requirements.md)
- **현재 상태:** `WP-5R-1`~`3` 머지 완료(`86236ca`). 관문 적대적 리뷰 **조건부 통과**(2026-12-16). 사용자 결정 2건(DEF-028·030)과 실기 확인 대기.

## 1. 공식 문서·기준선 확인

| 항목 | 확인 결과 | 근거 | 날짜 |
| --- | --- | --- | --- |
| Git 기준선 | `main == origin/main == 6ee6cc9` (PR #26 머지 반영 완료), 열린 PR 0건, 기존 `README.md` 미커밋 변경 보존 | `git status`, `gh pr list` | 2026-12-15 |
| 디자인 규칙 통합 | `doloop` 로컬 및 `~/config/redo` 원격 기준 `DESIGN.md`, `frontend-design.md`, `frontend-state.md`, `프론트_정렬규격.md` 통합 완료. 본 앱 고유 오답·불편 6건은 `DESIGN.md` §6에 보존 | `~/config/dontcleanmydesk/*` 심볼릭 링크 확인 | 2026-12-15 |
| 데이터 하위 호환 | `책상 위`(미분류) = 기존 `Book.isDefault === true`(`defaultBookId`) 1:1 매핑으로 서버 `/v1/sync` 및 IndexedDB v3 스키마 변경 0건 | `app/src/data/notes.ts:13-30`, `WP-5R_구현명세.md` §0.1 | 2026-12-15 |
| 기구현 `WP-4` 활용·보존 | 순수 랜덤·배치 모듈(`collageAlgo.ts`)과 `CollageState`는 `WP-5R-3` 핵심 엔진으로 정식 재사용. 미채택 Skia/물리 모듈(`BookCollageScene.tsx`, `useBookCollage.web.ts`, `collageText.web.ts`, `desk/preview/*`)은 보존 후 출시 전 `WP-9-1`(`PEND-08`)에서 제거 | `계획/상용_서비스_계획.md` §1·§2 | 2026-12-15 |

## 2. 기획 결정 항목 (`Q-37` · `Q-38` 확정)

| ID | 결정 항목 | 확정 내용 ([확정 반영 시안 HTML](시안/WP-5R_노트화면_모눈_시안.html)) | 상태 |
| --- | --- | --- | --- |
| `Q-37` | 입력 연습장 배경 & 노트별 속지 선택 | 1. **입력창(`scratchpad-box`·빠른 작성창)은 모눈을 제거하고 깨끗한 백지(`--paper` 무지) 배경으로 고정.**<br>2. **노트 섹션(`S-05` 노트 생성·편집 모달)에서 기존 노트의 3분할 세그먼트 선택 방식으로 속지(`무지 plain` · `모눈 grid` · `줄노트 ruled`)를 노트별 선택** (`Book.themeId` 저장, 서버 무수정 호환). | **확정 (2026-12-15 사용자)** |
| `Q-38` | 노트 클릭 시 펼침 화면(`S-03`) 구성 & 랜덤·작성 | 1. **후보 2-A 기반:** 제본 노트 내지 프레임(좌측 점선 접힘선·우측 종이 단면·인쇄 헤더 + 노트별 지정 속지) + 유형별 이질적 2D 종이 비례(인화지·쪽지·링크 클리핑, 상단 중앙 테이프 일률 반복 제거).<br>2. **조각의 랜덤 핵심 적용:** `WP-4-1` `collageAlgo.ts`의 가중치 랜덤 선택·랜덤 클러스터 좌표/미세 기울기(`±6°`) 및 `↻ 다른 조각 섞기`(`0.16s` 2D 페이드) 필수 적용.<br>3. **노트 내 메모 작성 `+` 버튼:** 노트 화면에서는 상시 하단 도크를 두지 않고 **우하단 반투명 글래스 `+` 버튼(기본 추천) 또는 우상단 헤더 테두리 없는 `+` 버튼**을 눌러 백지 빠른 작성 시트(미디어 첨부 포함)를 연다. | **확정 (2026-12-15 사용자)** |

## 3. 단계 표 (총 3 Step + 대기능 관문)

| step | 내용 | 담당 | 입력 파일 | 결과 파일 | 완료 기준 | 권장 effort / 모델 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `WP-5R-1` | 쿨 라이트 `tokens.css`·`design_rules.test.js`·공통 `IconButton` 전환 + 홈(`S-01`: 평면 2D 표지 `NOTES` + 최대 4줄 `RECENT` + 하단 고정 **백지** `TypingDock`) + 3D 제거 및 **노트별 속지(`무지/모눈/줄노트`) 세그먼트 선택** 노트 모달(`S-05`) | `[시니어]` | `명세/WP-5R_구현명세.md` §0~§5, 확정 시안 | `결과/WP-5R-1_홈_토큰_평면표지.md` | `typecheck`·`lint`·`npm test`·`DR-1~11`·E2E(`E-5R-01~03`)·4폭+다크 `G0~G10` 통과, 로컬 실기 확인, PR | 높음 / Claude 또는 시니어 | [PR #27 머지](https://github.com/choise-hun/dontcleanmydesk/pull/27), `d5cd580` |
| `WP-5R-2` | 메모 편집 모달(`S-02` `<dialog>`: 백지 내용·노트 위치·미디어·태그·버림 확인·삭제 되돌리기) + `전체 보기` 모달 + 설정/로그인(`S-06`·`S-07`) 쿨 라이트 정렬 | `[시니어]` | `명세/WP-5R_구현명세.md` §3~§5, `5R-1` 결과 | `결과/WP-5R-2_편집모달_전체목록.md` | `typecheck`·`lint`·`npm test`·E2E(`E-5R-04~05`)·4폭+다크 `G0~G10` 통과, PR | 높음 / 시니어 | [PR #28 머지](https://github.com/choise-hun/dontcleanmydesk/pull/28), `d1f524d` |
| `WP-5R-3` | 2-A 제본 2D **가중치 랜덤 콜라주** 노트 펼침 화면(`/book/[id]`, 지정 속지 반영·`↻ 다른 조각 섞기`·`+` 백지 빠른 작성 시트·`S-04` 목록 전환·`책상 위 메모 가져오기`) 및 `collageAlgo.ts` 연결(Skia/Matter 격리 보존) | `[시니어]` + 4단계 마무리 | `명세/WP-5R_구현명세.md` §3~§5, 확정 시안, `5R-2` 결과 | `결과/WP-5R-3_2D노트_뷰전환.md` | `U-5R-01`, `E-5R-06~07`, `/book/[id]` WASM 0KB 확인, 전체 회귀·4폭+다크·`F1~F5` 통과, PR | 높음 / Codex + Gemini | [PR #29 머지](https://github.com/choise-hun/dontcleanmydesk/pull/29), `86236ca` |
| `WP-5R 관문` | 대기능 적대적 리뷰(하네스 §5) + 사용자 로컬 실기 감성·조작감 최종 확인 | 교차 모델 리뷰어 | `5R-1~3` 결과·PR | `결과/WP-5R_관문.md` | S1 0건·S2 처리·교차 모델 PASS | 높음 / Claude Opus 5.5 | 조건부 통과 2026-12-16. DEF-028·030 사용자 결정 대기 |

## 4. 단계별 실행·검증 명령 (공통)

```bash
cd app && npm run typecheck && npm run lint && npm test
node --test app/test/design_rules.test.js app/test/guardrail_checklist.test.js
cd app && npm run export:web
# E2E 및 4개 폭 스크린샷 검토:
cd app && LAYOUT_SHOTS=1 npx playwright test test/e2e/layout/
```

## 5. 겪은 문제 및 주의 사항

| 날짜 | 항목 | 내용 및 대응 |
| --- | --- | --- |
| 2026-12-15 | 1세대 `WP-2`~`WP-4`의 3D·물리·애니메이션 과잉 | Cover-Flow 회전 스택·세로 표지 제목·Skia/Matter.js·600ms 흔들기 연출을 전면 폐기하고 `DESIGN.md` §6에 영구 재발 방지 기록으로 보존 |
| 2026-12-15 | 노트 펼침 화면의 화이트보드+포스트잇 인상 | 전체 도트 보드 + 균일 폭 조각 + 상단 중앙 스카치테이프 일률 반복을 금지하고 `Q-38` 시안 확정 구조로 구현 |

## WP-5R-2 배치 약속

2026-12-15 구현 세션 지시에서 구현·검증·커밋·push·main PR을 승인했다. 깨끗한 `step/WP-5R-1@ab384cd`에서 PR #27의 머지 커밋 `d5cd580`을 확인한 후 main을 fast-forward하고 `step/WP-5R-2`를 분기했다.

| 화면·상태 | 390 · 768 · 1150 · 1280 배치 | 맞춤 그룹 |
| --- | --- | --- |
| 메모 편집: 기존 메모, 초안, 파일 선택 취소, 버림·오류 | 중앙 단일 열. 본문만 스크롤하고 제목·닫기 및 삭제·저장 고정 | `dlgHead:center-y`, `dlgFoot:center-y` |
| 전체 보기: 목록, 태그 선택, 편집 복귀 | 중앙 단일 열. 태그 아래 전체 스크롤, 홈 최근 4행 유지 | `allHead:center-y`, `allRow-<id>:center-y` |
| 설정·로그인: 게스트, 로그인 폼·가입, 로그인 후 설정 | 단일 열. 같은 머리선과 본문 너비를 유지 | `head:center-y`, `settings-card:left,right` |

## 6. 관문 결과와 다음 세션 시작 지시

2026-12-16 Claude Opus 5.5가 하네스 §5의 일곱 항목을 재실행했다. **조건부 통과**이며 명령·변이·결함은 [WP-5R 관문 결과](결과/WP-5R_관문.md)가 원본이다.

- S1 0건. S2 중 DEF-022~026을 수정했고 S3 DEF-027·029·031도 정리했다.
- 사용자 결정 대기(기한 `WP-6-1` 착수 전): DEF-028 대표 버튼 글자 대비 3.51:1, DEF-030 링크 대표 이미지 표시 여부.
- 사용자 확인 대기: Q1~Q13·F1~F5 최종 판정과 실기 조작감. 관문 수정 [PR #30](https://github.com/choise-hun/dontcleanmydesk/pull/30)은 CI와 Codex 자동 리뷰를 통과했고(`4dbdb72`) 머지 대기다.

```text
# WP-5R 관문 후속 — DEF-028·DEF-030 결정 반영과 WP-5R 마감 (권장 effort 중간 / 추천 모델: Codex 또는 Gemini)
먼저 읽어: 개발산출물/인수인계_메모.md, 개발산출물/결과/WP-5R_관문.md §4~§6, DESIGN.md §2~§3
- 선행 조건: PR #30(step/WP-5R-gate)의 실제 머지를 확인하고 main을 git pull --ff-only로 동기화한 뒤 step/WP-5R-close를 만든다. 미추적 index.html을 보존한다.
- 시작하기 전에 확인: DEF-028(대표 버튼 색)과 DEF-030(링크 대표 이미지)의 사용자 결정. 결정이 없으면 먼저 묻는다.
- 범위: 결정된 색·표시만 반영하고 관련 E2E와 4개 폭 라이트·다크 화면을 확인한다.
- 금지 범위: server/ 계약 변경, WP-4 격리 파일 삭제, WP-6 기능 착수, 직접 머지·배포.
- 완료 조건: DEF-028·030 종결, 전체 E2E 통과, 진행_WP-5R.md를 개발산출물/완료/로 이동, 인수인계·계획 갱신, 커밋·push·main PR.
```
