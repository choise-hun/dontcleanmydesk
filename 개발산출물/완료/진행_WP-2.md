# 완료 — WP-2 웹 수집 및 노트 MVP

> **완료 2026-12-11** — 마지막 PR #15 (2026-12-15 UI·디자인 전면 개편은 `진행_WP-5R.md`로 전환)

> 새 세션은 **이 파일 + §3 표의 입력 파일**만 읽고 이어 간다. 끝나면 마지막 step PR에서 `git mv 개발산출물/진행_WP-2.md 개발산출물/완료/` + 제목 아래 `> **완료 YYYY-MM-DD** — 마지막 PR #n`.

- **계획 ID:** `계획/상용_서비스_계획.md`의 `WP-2`
- **근거:** [요구사항](../docs/requirements.md) §3(S-01·S-02·S-05)·§4(CAP·CLS·TAG·THM·BOOK·EDT·SYN)·§6·§8(NFR-01·02·05·06)·§9 WP-2·§10, [WP-2 전체 개요 초안](명세/WP-2_구현명세.md)(2026-11-24 Windows/Codex — Step 분할·결정은 이 파일이 우선), [WP-2 시안](시안/WP-2_시안.html), [WP-1 완료](완료/진행_WP-1.md)
- **현재 상태:** WP-2-1~2-4, WP-2B-1~3 및 WP-2C-1~3 구현 머지 완료(PR #7~#10·#13·#15). `main` `476061b` 기준 관문 **조건부 통과**. 잔여 조치와 타사 모델 확인 범위는 [관문 결과](결과/WP-2_관문.md) §6.
- **승인 범위:** 2026-11-25 D-01·D-03·D-04·Q-01/Q-09, 2026-11-30 D-02·D-04·S-01 B·S-02 A·S-05 C·Q-10·Q-11·Q-04·Q-12·Q-13 확정. 2026-12-01 사용자 지시로 Q-14(WP-2-4 편집 코어 먼저 진행, 미디어 편집·삭제/보관·S-01 c/d는 독립 Step으로 WP-2 관문 전 배치)·Q-15(`createEditorItem`·`updateEditorItem`·`NotesError` 재사용·홈 안 전체 화면 `dialog#memoEditor`) 및 WP-2-4 구현·`step/WP-2-4` 커밋/push 승인. 전체 회귀·신규 PR·CI/리뷰·결과 파일은 주니어 4단계 범위이며 머지는 사용자 담당.
- **담당·충돌 파일:** 모든 Step [시니어] 기본 배정(§3). WP-2-2 착수 시 열린 PR 0건. 기존 진행 파일 변경과 로컬 명세 원본을 보존했다.

## 1. 공식 문서·전제 확인

| 항목 | 확인 결과 | 근거 | 날짜 |
| --- | --- | --- | --- |
| 기준선 | `main`·`origin/main` `6249d5c`, PR #3 MERGED, main CI run 45338905904 success, 열린 PR 0, 로컬 미커밋 `.gitignore`(`.team_docs/` 한 줄, 사용자 변경 — 보존) | `git status`, `gh pr view 3`, `gh run list --branch main` | 2026-11-25 mac |
| Windows 인계 | `origin/wip/wp-2-mac-handover@a2102be`(무시 대상 산출물 강제 추가 + `docs/requirements.md` WP-1 확정 diff). 산출물은 로컬·`~/config/dontcleanmydesk/`로 옮겼고 요구사항 diff는 문서 PR로 올린다. 브랜치 삭제는 사용자 판단 | `git log main..origin/wip/wp-2-mac-handover` | 2026-11-25 mac |
| 저장 구조 | 레거시 웹 IndexedDB `messy-room` v1(단일 store 트랜잭션), 모바일 expo-sqlite. 신규 계약(`Book`·`bookId`·UUID v7)과 다름 | `app/src/store/db.web.ts:6-36`, `app/src/store/db.ts:9-21`, `app/src/core/types.ts:27-76` | 2026-11-25 |
| 첫 화면 번들 | WP-1 DEF-001로 홈 `/`의 Skia 미포함·gzip ≤500KB 검사가 있다 | `app/test/e2e/layout/collage-preview.spec.js:331-334` | 2026-11-25 |
| 실행 환경(mac) | `app/node_modules` 없음 → 구현 세션 첫 단계에 `cd app && npm ci`. 웹 실행은 `docker compose up -d --build`(웹 8081) | 디렉터리 확인, 메모리 `run-with-docker` | 2026-11-25 |
| P6 확인 | (a) `index.web.tsx` 웹 선택 확인 완료, (b) Chromium CDP IME(`isComposing`·`keyCode 229`) 차단 확인 완료. macOS Safari 한글 IME 실기기는 Windows 환경 제약으로 미실행 | `결과/WP-2-1_빠른_메모.md` §4 | 2026-11-30 |
| P9 확인 | (a) Chromium 134(Playwright 1.51 번들) `toBlob('image/webp')` → `image/webp`. Safari는 출처 불일치(WebKit 버그 226950은 PNG 반환 보고, 최근 고침 기록 미확인) → D15 JPEG 대체 규칙 유지, 실기기 미실행. (b) Chromium 134에서 `MediaRecorder` webm 1초(1,099B) → `loadedmetadata` 도달, `duration=Infinity`, `currentTime=0`으로 `seeked` 도달 → `media.web.ts`가 무한 길이면 0초 프레임·`durationMs=null`로 처리. (c) 합성 `ClipboardEvent('paste', { clipboardData: DataTransfer })`의 `clipboardData.files.length === 1` → E-19는 합성 이벤트로 검증 가능 | 실행 스크립트(scratchpad `p9.cjs`, 로컬 `PLAYWRIGHT_BROWSERS_PATH=%LOCALAPPDATA%\ms-playwright`), [WebKit 226950](https://bugs.webkit.org/show_bug.cgi?id=226950), [caniuse toBlob webp](https://caniuse.com/mdn-api_htmlcanvaselement_toblob_type_parameter_webp) | 2026-11-30 win |
| P7 확인 | (a) Expo 웹 export에서 Chrome 158의 네이티브 모달, `::backdrop`, 배경 입력 차단, Escape·바깥 클릭·저장/삭제 뒤 포커스 복귀 확인. (b) 390px 화면에서 40자 제목이 `vertical-rl`로 표시되고 넘치는 끝에 말줄임표가 그려짐을 PNG로 확인(스크롤 높이 333px, 표시 높이 128px). Safari는 표준과 지원 문서 대조까지 확인, 실기기 렌더링은 미실행 | [HTML dialog 표준](https://html.spec.whatwg.org/multipage/interactive-elements.html#dom-dialog-showmodal), [CSS 말줄임 표준](https://www.w3.org/TR/css-overflow-3/#text-overflow), [브라우저 지원](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal), §4.4 | 2026-11-30 |

## 2. 범위와 결정

| ID | 결정 | 이유 | 상태 |
| --- | --- | --- | --- |
| Q-01·Q-09 | S-01 하단은 최신순 메모 목록. 태그 탭(WP-2-4)은 메모 목록만 거르고 책장 순서는 유지 | 기획안·요구사항 기본값 | **확정 2026-11-25 사용자** |
| D-01 | 기존 홈을 `/legacy`로 옮겨 보존, `/desk`·`/list`·`/settings` 유지, S-01 `⋮` → `기존 자료`. 새 자료는 별도 DB `collage-notes`, 자동 이관 없음 | 레거시 데이터 모델이 신규 계약과 다름 | **확정 2026-11-25 사용자** |
| D-03 | 웹 로컬 저장은 IndexedDB(요구사항 §8 변경). 모바일 expo-sqlite 어댑터는 WP-7까지 `TODO(stub)` | COOP/COEP·WASM 불필요, 다중 store 원자 트랜잭션 | **확정 2026-11-25 사용자** |
| D-04 | S-01 곡률은 DESIGN.md DR-2(0px 직각 통일). 메모 칸·썸네일·사각형 빠른 입력 박스 모두 0px 직각(키보드 상단 액세서리 바·완료 원형 버튼만 필/원형) | 디자인 규칙 예외를 만들지 않음 + 넓은 입력 공간 확보 | **확정 2026-11-30 사용자** |
| D-02 · S-01 B 수정 | 홈 내 노트 필터(표지 탭 → 해당 노트 필터, 선택된 표지 재탭 또는 상단 `내 노트` 탭 → 전체 복귀). `전체 노트` 버튼·제목 줄·`+`·`↗`·`V` 제거. 넓은 사각형 입력 박스(`0px`) + `Enter` 즉시 저장(개행은 전체화면 S-02). 입력창 우측 상단 확장 버튼 및 포커스 시 키보드 위 압축 도구 바(`IMG_3716` 기반: 체크리스트·첨부·마크업 25px 큰 아이콘 + 우측 전체화면 원형 버튼). 실제 S-03·좌표 드롭은 WP-4 | 모바일앱 일반 UI/UX 기반(`iOS 기본 메모앱 압축 도구 바 UI 기반`) | **확정 2026-11-30 사용자** |
| S-02 A 수정 | `iOS 기본 메모앱(IMG_3713~3715)` 기반 키보드 상단 가로 스와이프 3구간 큰 선형 아이콘 바(높이 56px, 아이콘 25px, `frame.jpeg` 톤): ① 가가·체크리스트·표·첨부·마크업 ② B·I·U·S·형광펜·링크 ③ 내어쓰기·들여쓰기·위로·아래로·인용·글머리. 상단 공유·`⋯`는 감싼 필 없이 아이콘만 배치 | 모바일 손에 익은 도구 배치·선형 아이콘 통일 | **확정 2026-11-30 사용자** |
| S-05 C 수정 | 큰 3:4 표지 미리보기 + 중심 대칭 Cover-Flow 30% 겹침 표지 스택(선택 표지 최상단 `z=20`, 양옆 거리순 `z = 20 - |i - selected|`·바깥쪽 비킴·살짝 축소로 왼쪽 표지 잘림 방지 + 큰 미리보기 애니메이션 전환) | `Apple Books·밀리의서재·리디 커버플로우 표지 스택 UI 기반` | **확정 2026-11-30 사용자** |
| Q-10 | `DESIGN.md` §2의 `#1f1d1b` 차콜 2단 그림자와 나무색을 뺀 저채도 표지 8색. 이 결정을 명세 D5·D7 및 시안·`CLAUDE.md` 불변식 4의 갈색 그림자보다 우선한다. | 2026-11-30 사용자 지시. 시안의 프리셋 구조와 스택 배치 유지 | **확정 2026-11-30 사용자** |
| Q-11 | 웹에서 표지 위 44×44 편집 버튼을 사용한다. 모바일 조작과 길게 누르기는 후속 단계에서 판단한다. | 2026-11-30 사용자 지시, D8 기본안 | **확정 2026-11-30 사용자** |
| Q-04 | (A) 파일과 명시적 링크 카드 합계 10개, 파일만 `Attachment` 행, 첫 유효 블록이 유형 결정 | 개요 초안 §1, WP-2-3 명세 §1.1·D4. WP-2-3 구현은 A·B가 같고 차이는 WP-2-4 | **확정 2026-11-30 사용자(추천안)** |
| Q-12 | (A) WP-2-3 = 수집 코어, 클립보드 제안·PWA/Share Target·사용자 표지 이미지는 `WP-2B`(1 Step 기준, WP-2-4 뒤·WP-2 관문 전) | WP-2-3 명세 §1.2, 협업 §1.2 상한 | **확정 2026-11-30 사용자(추천안)** — 상용 계획 §1에 로컬 반영(2026-12-01). Step 재산정은 Q-16 대기 |
| Q-13 | (a) 확정 시안 압축 도구 바를 도입하되 `첨부`만 노출 | WP-2-3 명세 D21, 시안 S-01 B, §2 원칙 | **확정 2026-11-30 사용자(추천안)** |
| Q-14·Q-15 | WP-2-4 편집 코어 먼저 진행(미디어 편집·삭제/보관·S-01 c/d는 독립 Step으로 WP-2 관문 전 배치), `NotesRepo` 연산 2개(`createEditorItem`·`updateEditorItem`)·`NotesError` 재사용·홈 안 전체 화면 `dialog#memoEditor` 진입 | [WP-2-4 명세 §7](명세/WP-2-4_구현명세.md#7-사용자-결정-및-착수) | **확정 2026-12-01 사용자(추천안)** |
| Q-16 | WP-2B 3 Step 재산정(2B-1 빠른 작성 c·d / 2B-2 설치·공유·클립보드 / 2B-3 표지 a·b), 표지 저장 표현(기존 필드 재사용 `solid-1~8`·`coverLocalUri`), 가운데 3:4 자동 자르기, 이전 표지 blob 즉시 삭제 | [WP-2B 명세 §1·§4·§8](명세/WP-2B_구현명세.md) | **확정 2026-12-10 사용자(추천안 전부, 3 Step)** — 4단계 주니어 인계는 2B-1~3 완료 후 일괄 |
| Q-17 | S-01 빠른 작성 계약 변경: FR-CAP-01 개정(완료 버튼·Ctrl/⌘+Enter 저장, Enter 개행), 첨부 초안 목록, `addQuickItem` 원자 저장 | [WP-2B 명세 §2·§8](명세/WP-2B_구현명세.md) | **확정 2026-12-10 사용자(추천안 §2대로 승인)** |
| Q-18 | 클립보드 URL 제안 권한 방식(FR-CAP-04): 추천 (A) `granted`일 때만 읽기 | [WP-2B 명세 §3.3·§8](명세/WP-2B_구현명세.md) | **확정 2026-12-10 사용자(추천안 A)** |
| Q-19 | `PEND-06`·`PEND-07` 순서(관문 전 WP-2C 추천) | [WP-2B 명세 §8](명세/WP-2B_구현명세.md) | **확정 2026-12-10 사용자(추천안 A: 관문 전 WP-2C)** |
| Q-20 | WP-2C 3 Step 분할(2C-1 삭제·정리 / 2C-2 파일 첨부 편집 / 2C-3 링크 카드·재생), 2C-1 8파일(상한 +1), 4단계 일괄 인계 | [WP-2C 명세 §1·§8](명세/WP-2C_구현명세.md) | **확정 a**(2026-12-11 사용자) |
| Q-21 | 메모 삭제·복구·30일 정리 계약(`⋯`→삭제 즉시+5초 실행 취소 스낵바, `deleteItem`·`restoreItem`·`purgeExpired`, `LocalDb` `fileKeys`·`deleteRows`), b 노트 행 포함, c 무참조 blob 30일 유예 | [WP-2C 명세 §2·§8](명세/WP-2C_구현명세.md) | **확정 §2대로, b A, c A**(2026-12-11 사용자) |
| Q-22 | 링크 카드 문법 `![[link:<url>]]` + 도구 바 `링크` 한 줄 입력 | [WP-2C 명세 §4.1·§8](명세/WP-2C_구현명세.md) | 확정 (추천 A)(2026-12-11 사용자)  |
| Q-23 | S-02 첨부 편집(커서 위치 삽입, 블록 `⋯` 위로·아래로·빼기+되돌리기, 첫 블록 썸네일 추종, `insertAttachments`·`updateEditorItem`·`applyMedia` 규칙 개정) | [WP-2C 명세 §3·§8](명세/WP-2C_구현명세.md) | 확정 (추천 대로) — 2026-12-11 사용자) |
| Q-24 | 재생·확대 시 평상시 `원본 파일 열기` 링크 제거(실패 때만) | [WP-2C 명세 §4.2·§8](명세/WP-2C_구현명세.md) | 확정(추천 A) —(2026-12-11 사용자) |
| 원칙 | 뒤 Step 기능의 버튼·영역은 동작하는 Step에서 노출한다 | 가짜 진입점 방지 | 기본값(AI) |

## 3. 단계 표

상태: `대기` / `진행` / `리뷰 대기 — PR #n, CI 결과; 머지 시 완료` / `완료` / `막힘`. Step 4개는 §1.2 상한(최대 4)이다. 3개로 합치면 WP-2-1·2-2가 각각 상한(7파일·700줄)을 넘는다.

| step | 내용 | 담당(§1.2 ①②③) | 입력 파일 | 결과 파일 | 완료 기준 | 권장 effort / 모델 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| WP-2-1 | 빠른 메모 저장: 로컬 저장소 `collage-notes`·기본 노트·S-01 빠른 작성·메모 목록·레거시 `/legacy` 분리. FR-CAP-01·02, FR-BOOK-03, FR-SYN-01·02 | [시니어] 예·예·예 | [WP-2-1 명세](명세/WP-2-1_구현명세.md), 이 파일 | `결과/WP-2-1_빠른_메모.md` | 명세 §7 U-01~11·E-01~08·W1-04 통과, 4폭+다크 스크린샷 | 높음 / Claude(구현), Gemini(4단계) | 완료 — PR #7 머지 2026-11-30 |
| WP-2-2 | 노트 책장과 S-05: 표지 카드(프리셋 8종·세로 제목·그림자)·최근 수정순(D8 파생), S-05 C 수정(큰 표지+중심 대칭 Cover-Flow 30% 겹침 스택) 생성·편집, 노트 삭제(기본 노트로 옮기기/함께 삭제, 원자적), 표지 탭 → 홈 내 필터(재탭·`내 노트` 탭으로 전체 복귀, D-02 확정). FR-BOOK-01·02(프리셋)·03(편집)·04 | [시니어] 아니오·예(QuickPane 공유)·예(삭제와 진행 중 저장 경합) | [WP-2-2 명세](명세/WP-2-2_구현명세.md), 이 파일 §2·§4.4 | `결과/WP-2-2_노트_책장.md` | 명세 §7 U-12~19·E-08~15 통과, 4폭+다크 스크린샷, 로컬 조작 확인 | 높음 / Codex(구현), 중간 / Gemini(4단계) | 완료 — PR #8 머지 2026-11-30 |
| WP-2-3 | 다중 입력·분류·썸네일(수집 코어): URL 단독 분류, 첨부·드롭·붙여넣기, 상한·토스트, `Attachment`·`files` store(v2), 절차 얼굴과 저장 썸네일. FR-CAP-03·05·06·07, FR-CLS-01~03, FR-THM-01~04 | [시니어] 아니오·예·예 | [WP-2-3 명세](명세/WP-2-3_구현명세.md), 이 파일 §2 | [다중 입력 결과](결과/WP-2-3_다중_입력.md) | 명세 §7 U-20~28·E-16~22·E-08 확장 통과, 4폭+다크 스크린샷, 사용자 로컬 조작 | 높음 / Claude(구현), 중간 / Gemini(4단계) | 완료 — PR #9 머지 2026-11-30 |
| WP-2-4 | Q-14 확정 범위: S-02 텍스트 새 작성·편집(500ms 자동 저장, Markdown 4종, 기존 미디어 참조 보존), 태그·S-01 태그 탭, 노트 이동. 첨부 편집·재생과 삭제/복구·30일 정리·S-01 c/d는 WP-2 관문 전 독립 Step으로 분리 | [시니어] 예·예·예 | [WP-2-4 명세](명세/WP-2-4_구현명세.md), WP-2-3 결과 §5 | [편집 정리 결과](결과/WP-2-4_편집_정리.md) | 명세 §5 U-29~31·E-23~25, 작성/편집→태그 필터→이동→새로고침 최종 상태 | 높음 / Gemini 임시 운용(구현), 중간 / Gemini(4단계) | 완료 — PR #10 머지 |
| WP-2B-1 | S-01 빠른 작성: Enter 개행·`완료` 버튼 저장, 첨부 초안 목록+설명을 메모 1개로 원자 저장(c·d, FR-CAP-01 개정) | [시니어] 예·예·예 | [WP-2B 명세](명세/WP-2B_구현명세.md) §2, 이 파일 | [빠른 작성 결과](결과/WP-2B-1_빠른_작성.md) | U-32~34·E-26~30, 기존 Enter 단언 갱신, 4폭+다크 스크린샷 | 높음 / Claude(구현), 중간 / Gemini(4단계) | 완료 — PR #13 머지 2026-12-10 |
| WP-2B-2 | 설치·오프라인·공유·클립보드: 빌드 생성 서비스 워커 precache·버전 전환, 공유 수신 초안 채우기, 클립보드 URL 제안(FR-CAP-08·04) | [시니어] 아니오·예·예 | WP-2B 명세 §3, WP-2B-1 결과 | [설치 공유 결과](결과/WP-2B-2_설치_공유.md) | U-35·E-31~35·W1-04, 실제 SW 제어 증거 | 높음 / Claude(구현), 중간 / Gemini(4단계) | 완료 — PR #13 머지 2026-12-10 |
| WP-2B-3 | 노트 표지: `단색 / 기본 / 이미지` 세그먼트, 3:4 사용자 표지, `#coverStack` 스크롤바 제거+`<` `>`, 시기 설명 접기(a·b, FR-BOOK-02) | [시니어] 아니오·예·예 | WP-2B 명세 §4, WP-2B-2 결과 | [노트 표지 결과](결과/WP-2B-3_노트_표지.md) | U-36~39·E-36~38, 4폭+다크 스크린샷 | 높음 / Claude(구현), 중간 / Gemini(4단계) | 완료 — PR #13 머지 2026-12-10 |
| WP-2C-1 | 메모 삭제·되살리기·30일 정리: S-02 `⋯`→삭제, 홈 5초 `실행 취소` 스낵바, `deleteItem`·`restoreItem`·`purgeExpired`(행·무참조 blob 30일). FR-EDT-06, FR-SYN-02 | [시니어] 아니오·예·예 | [WP-2C 명세](명세/WP-2C_구현명세.md) §2, 이 파일 | [메모 삭제 결과](결과/WP-2C-1_메모_삭제.md) | U-40~44·E-39~43, 4폭+다크 스크린샷 | 높음 / Claude(구현), 중간 / Gemini(4단계) | 완료 — PR #15 머지 2026-12-11 |
| WP-2C-2 | S-02 파일 첨부 편집: 커서 위치 삽입, 블록 `⋯` 위로·아래로·빼기(되돌리기), 10개 상한, 첫 블록 유형·썸네일 추종. FR-EDT-03(파일)·04 | [시니어] 아니오·예·예 | WP-2C 명세 §3, WP-2C-1 결과 | [첨부 편집 결과](결과/WP-2C-2_첨부_편집.md) | U-45~48·E-44~49 | 높음 / Claude(구현), 중간 / Gemini(4단계) | 완료 — PR #15 머지 2026-12-11 |
| WP-2C-3 | 링크 카드·재생·확대: `![[link:…]]` 카드, 영상·음악 내장 재생(하나만), 이미지 보기 창. FR-EDT-03(링크)·05 | [시니어] 아니오·예·아니오(주니어 가능) | WP-2C 명세 §4, WP-2C-2 결과 | [링크 재생 결과](결과/WP-2C-3_링크_재생.md) | U-49·E-50~53, W1-04 유지 | 중간~높음 / Claude(구현), 중간 / Gemini(4단계) | 완료 — PR #15 머지 2026-12-11 |
| WP-2 관문 | 대기능 적대적 리뷰(하네스 §5) + 여정 E2E(노트 생성→오프라인 저장→태그 필터→편집→새로고침) + NFR-01·02 계측 | 리뷰어는 구현과 다른 모델 | 네 Step·WP-2B·WP-2C 결과와 Q-14 확정 선행 범위 | `결과/WP-2_관문.md` | S1 0건·S2 처리 또는 기한 | 높음 / Claude 또는 Codex(구현 모델과 교차) | **통과(후속 마무리 2026-12-11)** — [결과 §7](결과/WP-2_관문.md#7-후속-마무리-2026-12-11-1145-kst--windows--claude). DEF-009·012는 WP-3 명세 선행 조건 |

크기 점검은 [WP-2-4 명세 §2](명세/WP-2-4_구현명세.md#2-변경-파일과-예상-diff)에 기록했다. 추천 범위는 테스트 포함 7파일·594–689줄, 원래 범위는 최소 10파일·약 944–1,239줄로 추정했다. WP-2B는 별도 대기능(계획 §1)이지만 관문 여정이 의존하므로 이 진행 파일에서 함께 관리한다. 분할·크기 판정은 [WP-2B 명세 §1](명세/WP-2B_구현명세.md#1-step-분할-q-16q-17)에 기록했다(2B-2·2B-3은 8파일로 상한 +1, 빼는 순서 명시). WP-2C(PEND-06·07, Q-19 A)도 관문 선행이라 이 파일에서 관리한다. 분할·크기 판정은 [WP-2C 명세 §1](명세/WP-2C_구현명세.md#1-step-분할-q-20)에 기록했다(2C-1 8파일 상한 +1, 2C-2·2C-3 상한 안).

## 4. 실행·검증 기록

### 4.1 시니어 1단계 (2026-11-25 / mac / Claude)

- 읽은 것: `AGENTS.md`, 인수인계 메모, 계획, 요구사항 §1~§10, `.team_docs/협업_시니어주니어.md` §1.2·§4, `.team_docs/문서_운영.md` §4~§6, 명세·진행 양식, 정렬규격 §3·§5-4·§8, wip 브랜치 산출물 전부, 코드 근거(명세 §0의 file:line).
- 한 일: WP-1 완료 파일(`완료/진행_WP-1.md`)에 완료 표기·mac 재확인 추가, 계획 WP-1 완료·WP-2 Step 4개 반영, 인수인계 메모 갱신, WP-2-1 명세 작성, 이 파일 재작성, 사용자 결정 4건(§2) 받음.
- 요구사항 문서 PR: WP-1 확정 문구(wip diff 그대로)와 2026-11-25 결정(§3 S-01 곡률, §8 웹 로컬 저장, §10 Q-01·Q-09)을 `docs/requirements.md`에 반영 — [PR #4](https://github.com/choise-hun/dontcleanmydesk/pull/4) `docs/wp-2-decisions` → main. CI 결과는 아래 줄.
- PR #4 CI(run 45605096807): app·server 모두 pass. 리뷰 본문·라인 코멘트 0건, 일반 코멘트 1건은 Codex 자동 리뷰 요약(`362b8b4`, 지적 없음)(2026-11-25 확인). 머지는 사용자.
- 미실행: 소스·테스트 구현, 빌드·테스트(명세 단계 금지). 시안 HTML은 Windows 기록(§4.2 원문은 wip 브랜치 진행 파일)만 있고 이번에 다시 실행하지 않았다.

### 4.2 WP-2-1 시니어 0단계 및 주니어 4단계 (2026-11-30 / Claude · Windows Gemini)

- **시니어 0단계 (`cfb7eb9`):** 승인된 10개 파일 구현 및 표적 테스트(`U-01·U-02`, `typecheck`, `lint`, 디자인·가드레일 9건) 통과 후 `step/WP-2-1` push.
- **주니어 4단계 (2026-11-30 / Windows):**
  - 1차 E2E 실행 시 `E-08`(`five`·`dark`)에서 긴 메모 행 넘침(G1·G4) 발견 → `app/src/features/home/home.module.css`의 `.memoRow`에 `min-width: 0;`, `.memoText`에 `flex: 1; min-width: 0;` 적용.
  - 수정 후 최종 검증: `npx vitest run src/data` 11/11, `npm test` (vitest 31/31 + node --test 9/9), `typecheck` 0, `lint` 0, `npm run export:web` 성공, `home.spec.js` (`LAYOUT_SHOTS=1`) **24/24 통과(skip 0)** 및 4폭+다크 16장 스크린샷 Q1~Q9 검토 완료(`○`).
  - `W1-04` 홈 초기 JS 분리(`homeGzipBytes` 311,081B ≤ 500KB, `skia: []`) 통과. `W1-04` 4G warm(17.7s, `PEND-01` nginx 캐시 헤더 미설정)·`W1-07` 60fps(SwiftShader CPU 렌더러 한계)·macOS Safari 한글 IME 실기기(Windows 환경 제약)는 미실행/환경 제약으로 [결과 파일](결과/WP-2-1_빠른_메모.md)에 기록.
  - PR #7 Codex 리뷰(`discussion_r4735577817`, `home.module.css:1` `=.root {` P2) 반영: `.root {`로 수정 후 `typecheck`·`lint`·`npm test`·`export:web`·`home.spec.js` 24/24 재검증 통과.

### 4.3 WP-2-2 시니어 명세 (2026-11-30 / Windows / Claude)

- 선행 확인: PR #7 `MERGED`(2026-11-30T06:22:45Z). 로컬 `main`에 upstream이 없어 `git pull --ff-only`가 거부됨 → 로컬 main이 origin/main의 조상임을 확인하고 `git branch --set-upstream-to=origin/main main` 후 fast-forward(`8b91035..0ec19ae`).
- 읽은 것: `AGENTS.md`, `CLAUDE.md`, 이 파일, `결과/WP-2-1_빠른_메모.md`, `명세/WP-2-1_구현명세.md`, `명세/WP-2_구현명세.md`, 요구사항 §3 S-01·S-05·§4 FR-BOOK·§6.3, `DESIGN.md`, 시안 S-01 B·S-05 C 마크업·CSS, 코드 `notes.ts`·`localDb.web.ts`·`index.web.tsx`·`home.module.css`·`tokens.css`·`home.spec.js`·`notes.test.ts`·`layout-check.js`·`design_rules.test.js`.
- 한 일: [WP-2-2 명세](명세/WP-2-2_구현명세.md) 작성 — D1~D20, 파일 9개(비테스트 6, 예상 560~680줄), 시그니처(`createBook`·`updateBook`·`deleteBook`·`shelfBooks`·`pickCoverPreset`·`normalizeBookInput`, 오류 코드 `invalid`·`default_book` 추가), DOM·문구·상태, 에러 표, 처리 순서, 배치 약속, 테스트 U-12~19·E-08~15. 사용자 확인 항목 Q-10·Q-11을 §2에 추가.
- 계약 변경(승인 필요): `NotesErrorCode` 2개 추가, `NotesRepo` 메서드 3개 추가, `tokens.css` 토큰 9개(`--art-1~8`·`--shadow-warm`) 추가. DB 스키마·`LocalDb`·서버 API는 바뀌지 않는다.
- 미실행: 소스·테스트 구현, 빌드·테스트(명세 단계 금지). P7 (a)(b)는 착수 시 확인.

### 4.4 WP-2-2 시니어 구현 (2026-11-30 / Windows / Codex · Gemini 임시 운용 마무리)

- 선행 확인 — `gh pr view 7 --json state,mergeCommit`으로 PR #7 `MERGED` 확인. `git switch main` → `git pull --ff-only` 결과 `0ec19ae`에서 최신 상태 → `git switch -c step/WP-2-2`. 착수 시 열린 PR 0건.
- 구현 — 명세 §2의 제품 6개 파일과 테스트 3개 파일. 최근 수정순 표지 책장, 필터 노트 빠른 저장, S-05 생성·편집·삭제, 삭제와 빠른 저장의 직렬화. `updateBook`에 프리셋을 생략하면 트랜잭션에서 읽은 행의 값을 보존한다. 스택 회전·미리보기 애니메이션 유지. 디자인 문서의 갈색 그림자 충돌은 §2 Q-10으로 해결했다.
- 검증 — 앱에서 `npx vitest run src/data/notes.test.ts -t 'U-12|U-17'` 2/2 통과(나머지 17건은 필터로 미실행), `npm run typecheck`·`npm run lint` 성공, `node --test test/design_rules.test.js test/guardrail_checklist.test.js` 9/9 통과. `git diff --check`와 명세 §8의 플랫폼 전역 및 어댑터 경계 검사에서 위반 없음(Codex 사용량 제한 중단 후 Gemini 임시 운용 세션에서 동일 표적 테스트·정적·가드레일·경계 검사를 재실행해 전부 통과 확인 후 커밋·push 완료).
- P7 및 로컬 웹 확인 — `npm run export:web -- --output-dir <임시 디렉터리>` 성공. 기존 로컬 8081 웹에서는 E-15 320px가 책장 없음으로 실패했고, 임시 웹 export를 제공한 18082의 Chrome에서 E-13과 E-15 320px가 통과했다. 390px에서 생성→필터→빠른 저장→기본 노트로 이동→새로고침을 직접 조작하고 말줄임표를 PNG에서 확인했다.
- Git 범위 — 명세 §2의 구현·테스트 9개와 이 진행 파일을 작업 브랜치에 게시했다. 착수 전부터 미추적이던 `명세/WP-2-2_구현명세.md`는 원본 그대로 로컬에 있다. 다른 PC에서 인수할 경우 승인 명세 원본도 전달받는다.
- 4단계 잔여 — 전체 회귀, 명세 E-08~15 전체와 W1-04, 4폭·다크 스크린샷과 Q1~Q9, Safari 실기기 및 사용자 로컬 조작 확인, 결과 파일, main 대상 PR·최신 HEAD CI·리뷰 처리.

### 4.5 WP-2-2 주니어 4단계 (2026-11-30 / Windows / Gemini)

- **시니어 구현(`1a05319`) 확인:** 명세 §2 9개 파일과 일치, 저장 어댑터(`localDb.*`, `store`, `sync`) 무수정 및 로컬 명세 원본(`개발산출물/명세/WP-2-2_구현명세.md`) 보존 확인.
- **전체 회귀 및 정적·경계 검증:** `npx vitest run src/data` 19/19(U-01~19), `npm test` (vitest 39/39 + node --test 9/9), `typecheck` 0, `lint` 0, 경계 검사 출력 없음.
- **웹 export · Docker E2E:** `npm run export:web` 성공 후 `docker compose up -d --build web` (`http://localhost:8081`) 기동. `home.spec.js` **29/29**, `book-sheet.spec.js` **12/12**, `collage-preview.spec.js` W1-01~03·W1-06 **17/17** 전부 통과(skip 0).
- **W1-04 · 스크린샷:** `homeGzipBytes` 314,853B(≤500KB)·`skia: []` 통과(`coldMs` 22,908ms / `warmMs` 17,952ms `PEND-01` 제약). `LAYOUT_SHOTS=1` 4폭+다크 스크린샷 Q1~Q9 검토 완료(`○`).
- **미실행 및 사용자 대기:** Docker 웹 8081 사용자 수동 조작 확인 대기, macOS/iOS Safari 실기기는 Windows 11 환경 제약으로 미실행. 상세는 [결과 파일](결과/WP-2-2_노트_책장.md)에 기록.

### 4.6 WP-2-3 시니어 명세 (2026-11-30 / Windows / Claude)

- 선행 확인: `gh pr view 8` → `MERGED`(2026-11-30T07:19:17Z). `step/WP-2-2`에서 `git switch main` → `git pull --ff-only`(`0ec19ae..b7ba05c`). 미추적 `명세/WP-2-2_구현명세.md`는 main에 없어 그대로 보존.
- 읽은 것: `AGENTS.md`, 이 파일, `결과/WP-2-2_노트_책장.md`, 요구사항 §1~§4.4·§4.9·§6·§8~§10, `명세/WP-2_구현명세.md`, `명세/WP-2-2_구현명세.md`, 시안 S-01 B(압축 도구 바)·Q-04 행, 코드 `notes.ts`·`localDb.web.ts`·`localDb.ts`·`index.web.tsx`·`core/classify.ts`·`core/id3.ts`·`thumbs/*`·`pwa.web.ts`·`public/sw.js`·`manifest.webmanifest`·`nginx.conf`·`design_rules.test.js`, 규칙 `frontend-state.md`·`testing-security.md` §2.
- 한 일: [WP-2-3 명세](명세/WP-2-3_구현명세.md) 작성 — 전제 P1~P9, D1~D25, 사용자 결정 Q-04·Q-12·Q-13(§2에 추가), 크기 검토·분리안(§1.2), 파일 7개(+테스트 4), 시그니처, DOM·상태, 에러 표, 처리 순서, 테스트 U-20~28·E-16~22.
- 계약 변경(승인 필요, 명세 §3): IndexedDB `collage-notes` v1→v2(store `attachments`·`files` 추가), `StoreName`·`TxRead`·`TxGot`·`TxWrite`·`LocalDb`(`readFile`)·`NotesSnapshot`(`attachments`) 확장, `NotesRepo`에 `addFileItem`·`applyMedia`·`readFile` 추가, `addTextItem` 분류 동작 변경(URL 단독 → 유형), `deleteBook('delete')` 첨부 연쇄, `displayTitle` 토큰 제거. 서버 API는 바뀌지 않는다.
- 레거시 판단: `core/classify.ts`는 요구사항 표와 달라(도메인 추가·확장자 추정·스킴 없는 URL) 재사용하지 않고, `core/id3.ts`만 import한다. 서비스 워커는 `localhost`에서 등록되지 않아(`pwa.web.ts:10`) Docker 8081 E2E로 오프라인을 검증할 수 없다 → `WP-2B` 명세 때 처리.
- 미실행: 소스·테스트 구현, 빌드·테스트(명세 단계 금지). P9 (a)(b)(c)는 착수 시 확인. 명세·진행 파일은 커밋하지 않았다(사용자 결정 반영 후 구현 브랜치에서 함께 커밋 예정).

### 4.7 WP-2-3 시니어 구현 (2026-11-30 / Windows / Claude)

- 선행 확인: 사용자 입력으로 Q-04·Q-12·Q-13 추천안 확정(명세 수정 불필요). `main`에서 `git pull --ff-only` → `b7ba05c` 최신, `git switch -c step/WP-2-3`. 착수 시 열린 PR 0건.
- 구현(명세 §2 제품 7파일 + 네이티브 stub 1줄): `capture.ts`(신규, 분류·검사·절차 얼굴), `notes.ts`(`Attachment`·`StoredFile`·`MediaInfo`, `addTextItem` 분류, `addFileItem`·`applyMedia`·`readFile`, `deleteBook('delete')` 첨부 연쇄, `displayTitle` 토큰 제거·유형 이름), `localDb.web.ts`(v2 업그레이드, `attachments`·`files`, `loadAll`이 files 제외, `readFile`), `localDb.ts`(`readFile: unavailable` 1줄), `media.web.ts`(신규, `inspectMedia`·`useFileUrl`), `useCapture.web.ts`(신규, paste·drag 리스너·저장/후처리 직렬 큐·토스트), `index.web.tsx`(`#quickTools`·`#quickAttach`·`#quickFile`·`#dropOverlay`·`#captureToast`, `MemoThumb`, `li[data-type]`), `home.module.css`.
- 명세와 다르게 한 점: `deleteBook('move')`는 `attachments` store를 열지 않는다(D23 "move는 첨부를 건드리지 않음", 기존 U-12 트랜잭션 단언 유지). 첨부 버튼은 `pointerdown` 기본 동작을 막아 입력창 포커스를 유지한다(누르는 순간 `:focus-within`이 풀려 도구 바가 사라지는 것 방지). 토스트는 비었을 때 `padding: 0`으로 안 보이게만 하고 DOM·live 영역은 유지한다. 오버레이는 `enabled`가 꺼지면 바로 숨긴다.
- 크기: 제품 추가 약 798줄·삭제 50줄(신규 3파일 430줄 + 수정 368줄)로 명세 예상 620~720줄 초과. 초과분 대부분은 DR-7(정의 안 된 CSS 변수 금지)로 얼굴 무늬를 풀어 쓴 CSS(113줄)와 주석이다. 명세 §1.2 빼기 후보(D20·D22·D16 ID3)는 합쳐 약 25줄이라 빼지 않았다.
- 검증(PowerShell, `C:\` 경로): `npx vitest run src/data` **21/21**(기존 U-01~19 + 표적 U-23·U-25), `npm run typecheck` 0, `npm run lint` 0, `node --test test/design_rules.test.js test/guardrail_checklist.test.js` **9/9**, 명세 §8 경계·네트워크·레거시 무수정 grep 출력 없음, `git diff --check` 출력 없음. 기존 단언 2건(U-04·U-12의 `read()` 전체 비교)에 메모리 DB 새 필드 `attachments: []`를 추가했다(동작 단언 완화 없음).
- 미실행(주니어 4단계): U-20~22·U-24·U-26~28 작성, `npm test` 전체, `export:web`, E2E E-16~22·E-08 확장·회귀, W1-04, 4폭+다크 스크린샷, 사용자 로컬 조작 확인, 결과 파일, PR·CI. 브라우저에서 화면을 실제로 열어 보지 않았다.
- 한계 기록: 탭을 닫아 후처리가 못 돈 아이템은 절차 얼굴로 남고 재시도하지 않는다(D13). 참조 없는 blob 정리는 WP-2-4 30일 정리(D2).

### 4.8 WP-2-3 주니어 4단계 (2026-11-30 / Windows / Gemini)

- **단위 테스트 작성 및 수정:** `app/src/data/capture.test.ts`(U-20~21) 신규 작성, `app/src/data/notes.test.ts`(U-22·U-24·U-26~28) 추가. `E-22` 1차 실행에서 `#quickTools`가 `pane:left`로 인해 `pane:right` 검사(`A1`)에 걸리는 결함 발견 → `app/src/app/index.web.tsx`에서 `tools-left:left`로 분리 수정.
- **최종 정적·단위·가드레일·경계 검증:** `npx vitest run src/data` 28/28(U-01~28), `npm test`(vitest 48/48 + node --test 9/9), `typecheck` 0, `lint` 0, 경계·네트워크·레거시 무수정·`git diff --check` 출력 없음.
- **웹 export · Docker E2E:** `npm run export:web`(홈 초기 JS gzip **307,215B** ≤ 500KB) 후 `docker compose up -d --build web`(`http://localhost:8081`) 기동. `home.spec.js`(36/36, E-08 `tools` 포함) + `book-sheet.spec.js`(12/12) + `capture.spec.js`(12/12, E-16~22) **60/60 전부 통과(skip 0)**. `collage-preview.spec.js` `W1-01~03`·`W1-06` 15/15 통과(`W1-04` 4G 진입·`W1-07` 60fps는 `PEND-01` 및 SwiftShader 환경 제약).
- **스크린샷·문서:** `LAYOUT_SHOTS=1` 4폭+다크+오버레이 스크린샷 Q1~Q9 검토(`○`), [결과 파일](결과/WP-2-3_다중_입력.md) 작성. macOS/iOS Safari 실기기 확인은 Windows 환경 제약으로 미실행.
- **사용자 Docker 8081 피드백 킵([결과 파일](결과/WP-2-3_다중_입력.md) §5):** ① S-05 표지 `단색/기본/이미지` 선택 상자 및 `시기 설명` 하단 접힘 이동 ② S-05 표지 가로 스크롤 제거(스와이프 + 글래스 `< >` 버튼) ③ 첨부 시 즉시 저장 대신 메모 최상단 첨부 + 설명 입력 ④ S-01 개행 허용 + 우측 저장(`V`/완료) 버튼 저장. 계약·설계 변경이 커서 후속 시니어 명세로 이관.

### 4.9 WP-2-4 시니어 1단계 명세 (2026-12-01 / Windows / Codex)

- 선행 확인: 시작 `step/WP-2-3` 작업 트리 깨끗함. `gh pr view 9 --json state` → `MERGED`. `git switch main` → `git pull --ff-only`(`b7ba05c..9afc356`). `HEAD`·`origin/main` 일치, 열린 PR 0건.
- 입력: AGENTS.md, 4단계 템플릿 §1, 문서 운영 §4·§6, 이 파일, WP-2-3 결과 §5, 요구사항 §3 S-02·§4.4~4.7 및 CAP·TAG·데이터 모델, 확정 시안, 로컬 코드와 테스트 셀렉터. 실제 근거와 미확인 항목은 [명세 §0·§4](명세/WP-2-4_구현명세.md)에 기록했다.
- 결과: 명세와 계획을 갱신했다. a·b는 WP-2B의 S-05 표지 작업에 함께 배정하는 안, c·d는 S-01 빠른 작성 개선으로 배정했다. WP-2-4의 원래 크기와 추천 범위, 승인 밖 계약, 후속 완료 기준을 명세에 기록했다. Q-12만 이미 확정된 계획으로 반영했다.
- 승인 범위와 미실행: 사용자 지시는 로컬 명세·진행·WP-2B 계획 반영이다. 소스·테스트 구현, 빌드·테스트·화면 조작, 커밋·push·PR은 수행하지 않았다. 다음 착수 조건은 Q-14·Q-15 결정 및 구현 승인이다.

### 4.10 WP-2-4 시니어 0단계 구현 (2026-12-01 / Windows / Gemini 임시 운용)

- 선행 확인: `main` `9afc356`(PR #9 머지 커밋), 열린 PR 0건 확인. 로컬 변경(`진행_WP-2.md`, `계획/상용_서비스_계획.md`, 미추적 `명세/WP-2-4_구현명세.md`)을 보존한 채 사용자 Q-14·Q-15 확정 및 구현·커밋/push 승인을 받아 `step/WP-2-4` 브랜치를 생성했다.
- 구현(명세 §2 핵심 6파일 — E2E `memo-editor.spec.js`는 주니어 4단계 작성):
  - `app/src/data/notes.ts`: `createEditorItem`, `updateEditorItem`, `normalizeItemTitle`, `normalizeItemContent`, `extractAttachmentTokens`, `normalizeTag`, `normalizeTags`, `rankTags`, `suggestTags` 추가. 변경 필드별 기준값 대조(`editor_conflict`), 최종 노트 활성 확인(`book_unavailable`), 첨부 토큰 순서·개수·소유권 보존(`attachment_token_invalid`), 고아 토큰만 남은 빈 본문 `empty` 차단, 기존 URL·`typeLocked`·사용자 썸네일 보존, 늦은 콜백의 삭제 행 부활 방지 적용.
  - `app/src/features/editor/MemoEditor.web.tsx`·`editor.module.css` (신규): `dialog#memoEditor` 전체 화면 모달, 500ms 자동 저장(IME 조합 차단·직렬 큐·세션/revision 가드·실패 revision 무한 재시도 차단·부모 재렌더 시 타이머 미재시작), 이탈/`visibilitychange` flush, 충돌 재열기/재시도/편집 폐기, Markdown 4종 서식 도구 및 안전 React 미리보기, 세그먼트 편집으로 기존 파일 토큰 읽기 전용 표시(`useFileUrl` 소유권 확인 및 revoke), 태그 추가/제거/자동완성 상위 5개, 노트 이동.
  - `app/src/app/index.web.tsx`·`home.module.css`: `#quickExpand` 버튼, `#memoTags` 태그 필터(책 필터 AND 태그 필터, 0건 태그 `전체` 정규화, 책장 계산 독립), 메모 행 열기 버튼(`.memoOpen`, 기존 `<p>`·`row-<id>:center-y` 유지), 에디터 열림 중 `useCapture` 중지 및 닫힘 후 트리거/`#quickInput` 포커스 복귀.
  - `app/src/data/notes.test.ts`: 표적 단위 테스트 `U-29`, `U-30`, `U-31` 추가.
- 검증(PowerShell, `app/`):
  - `npx vitest run src/data/notes.test.ts -t "U-29|U-30|U-31"`: **3/3 통과** (26 skipped)
  - `npm run typecheck`: 통과 (0 error)
  - `npm run lint`: 통과 (0 error, 0 warning)
  - `node --test test/design_rules.test.js test/guardrail_checklist.test.js`: **9/9 통과**
- 미실행(주니어 4단계 인계): `npm test` 전체 회귀, `app/test/e2e/layout/memo-editor.spec.js`(E-23~25) 작성 및 Docker 웹 8081 E2E(`memo-editor.spec.js`, `home.spec.js`, `capture.spec.js`, `book-sheet.spec.js`), `npm run export:web`, `W1-04` 초기 번들 확인, `LAYOUT_SHOTS=1` 4폭+다크 스크린샷 Q1~Q9 검토, 로컬 조작 확인, 결과 파일(`개발산출물/결과/WP-2-4_편집_정리.md`), `main` 대상 PR 생성 및 최신 HEAD CI·리뷰 처리.

### 4.11 WP-2-4 주니어 4단계 (2026-12-01 / Windows / Gemini)

- **시니어 구현(`6691a14`) 확인:** 명세 §2 핵심 6파일과 일치, 레거시·DB 어댑터·`BookSheet` 무수정 및 로컬 변경(`계획/상용_서비스_계획.md`)·미추적 명세 원본(`명세/WP-2-4_구현명세.md`) 보존 확인.
- **E2E 작성 및 전체 회귀:** `app/test/e2e/layout/memo-editor.spec.js`(E-23~25, 10건) 작성. `npm test`(vitest 51/51 + node --test 9/9), `npm run typecheck`(0), `npm run lint`(0), `npm run export:web` 성공.
- **Docker 8081 E2E · 번들 · 스크린샷:** `docker compose up -d --build web` 기동 후 `memo-editor.spec.js`(10건) + `home.spec.js`(36건) + `capture.spec.js`(12건) + `book-sheet.spec.js`(12건) **70/70 통과(skip 0)**. `W1-04` 홈 초기 JS gzip **326,793 B**(≤ 500KB)·`skia`/`matter-js`/`canvaskit.wasm` 미포함 통과. `LAYOUT_SHOTS=1` 4폭+다크 스크린샷 Q1~Q9 검토 완료(`○`).
- **미실행:** macOS/iOS Safari 실기기 렌더링·한글 IME 및 실제 모바일 키보드·PWA 오프라인(Windows 11 환경 및 WP-2-4 범위 제약). 상세는 [결과 파일](결과/WP-2-4_편집_정리.md)에 기록.

### 4.12 WP-2-4 PR #10 시니어 리뷰 반영 (2026-12-01 / Windows / Codex)

- **기준과 범위:** PR #9 머지 커밋 `9afc356` 위의 `step/WP-2-4`, [PR #10](https://github.com/choise-hun/dontcleanmydesk/pull/10) 리뷰 대상 `dedafa6` 및 그 커밋의 app/server CI 통과를 확인했다. 사용자 요청 범위는 리뷰 수정·로컬 커밋·주니어 인계다. 기존 로컬 계획 변경과 미추적 명세 원본을 보존했다.
- **P1 반영:** 저장 요청 이후 편집하지 않은 필드는 저장 결과로 동기화하고 대기 중 편집은 보존한다. 요청에 포함하지 않은 필드를 대기 중 처음 편집했다면 편집 당시 기준값을 유지해 외부 동시 변경과 충돌을 감지한다. [리뷰](https://github.com/choise-hun/dontcleanmydesk/pull/10#discussion_r4748125273)
- **P2 반영:** `다시 열기`는 `refreshEditorItem`으로 IndexedDB의 현재 행을 읽고 캐시와 편집 기준을 갱신한다. 삭제 행을 제외하고, 늦은 응답이 새 편집이나 다른 세션을 덮지 않게 한다. [리뷰](https://github.com/choise-hun/dontcleanmydesk/pull/10#discussion_r4748125279)
- **P2 반영:** `createEditorItem`의 선택 입력 `tags`를 정규화해 생성 트랜잭션에서 함께 저장한다. 저장 공간 오류 이후 재시도에서도 메모 한 건만 생성된다. [리뷰](https://github.com/choise-hun/dontcleanmydesk/pull/10#discussion_r4748125288)
- **P2 반영:** 저장 또는 충돌 재열기로 확인한 `sourceUrl`을 편집기의 링크 텍스트와 `href`에 반영한다. [리뷰](https://github.com/choise-hun/dontcleanmydesk/pull/10#discussion_r4748125297)
- **P2 반영:** 홈에서 넘긴 비어 있지 않은 새 본문을 첫 저장 대상으로 등록해 500ms 자동저장과 뒤로 가기 flush에서 저장한다. [리뷰](https://github.com/choise-hun/dontcleanmydesk/pull/10#discussion_r4748125307)
- **검증:** `app/`에서 `npm exec --offline vitest -- run src/data/notes.test.ts` 29/29, `npm run typecheck`, `npm run lint`, `npm run export:web -- --output-dir <임시 경로>` 통과. Playwright 1.51.1 Chromium에서 수정 전 웹 export에 리뷰 재현 5건 모두 실패, 수정 후 웹 export에 `memo-editor.spec.js` 14/14 통과. `git diff --check` 통과.
- **주니어 인계:** 최종 앱 전체 회귀, Docker E2E 4종 및 스크린샷, 결과·진행 파일 갱신, 기존 PR #10에 게시 및 새 HEAD CI·리뷰 확인. Safari 실기기·PWA 오프라인은 미확인이다. GitHub 스레드 처리는 별도 지시 범위를 따른다.

### 4.13 WP-2-4 주니어 4단계 최종 정리 (2026-12-01 / Windows / Gemini)

- **선행·인수 확인:** PR #9 `MERGED`(`9afc356`), PR #10 `OPEN`(base `main`, head `step/WP-2-4`). 시니어 리뷰 수정 커밋 `122eee8` 인수 및 기존 로컬 계획 변경(`계획/상용_서비스_계획.md`)·미추적 명세 원본(`개발산출물/명세/WP-2-4_구현명세.md`) 보존 확인.
- **전체 앱 회귀 및 웹 export:** `cd app`에서 `npm test`(vitest 5 files 51/51 + node --test 9/9, skip 0), `npm run typecheck`(0), `npm run lint`(0), `npm run export:web`(성공, web bundles 32) 통과.
- **Docker 8081 E2E · W1-04 · 스크린샷:** `docker compose up -d --build web` 기동 후 `LAYOUT_SHOTS=1`로 `memo-editor.spec.js`(14건) + `home.spec.js`(36건) + `capture.spec.js`(12건) + `book-sheet.spec.js`(12건) **74/74 통과(skip 0, 28.1s)**. `W1-04` 홈 초기 JS gzip **327,090 B**(≤ 500KB, `scriptCount: 10`) 통과. `memo-editor-320/390/768/1150/1280-light.png` 및 `390-dark.png` Q1~Q9 검토 완료(`○`).
- **PR #10 CI 및 리뷰 확인:** 커밋 `ed3f0ce` 기준 GitHub CI(`app (typecheck · lint · test · web export)` pass 1m35s, `server (gradle test · build)` pass 39s) 통과, `dedafa6` 리뷰 5건 이후 새 리뷰 코멘트 0건, `MERGEABLE` 확인. 이후 미추적 상태이던 [WP-2-4 명세](명세/WP-2-4_구현명세.md)와 본 문서 갱신을 커밋·push하여 원격에 동기화했다.
- **미실행:** macOS/iOS Safari 실기기 렌더링·한글 IME 및 실제 모바일 키보드·PWA 오프라인(Windows 11 환경 및 WP-2-4 범위 제약). 상세는 [결과 파일](결과/WP-2-4_편집_정리.md)에 기록.

### 4.14 WP-2B 시니어 1단계 명세 (2026-12-10 / Windows / Claude)

- 선행 확인: `main` `3072caf`(PR #10·#11 머지) = `origin/main`, `git pull --ff-only` Already up to date, 작업 트리 깨끗함, 열린 PR 0건.
- 입력: CLAUDE.md, 이 파일 §2·§3, 상용 계획 §1·§2, WP-2-4 명세 §1·§6·§7, WP-2-3 명세 §1.2·결과 §5, 요구사항 FR-CAP-01·04·08·FR-BOOK-01·02·§6.3, 현재 코드(`index.web.tsx`, `useCapture.web.ts`, `notes.ts`, `localDb.web.ts`, `BookSheet.web.tsx`, `books.module.css`, `pwa.web.ts`, `sw.js`, `manifest.webmanifest`, `Dockerfile`).
- 결과: [WP-2B 명세](명세/WP-2B_구현명세.md) 작성. 3 Step 분할(2B-1 빠른 작성 / 2B-2 설치·공유·클립보드 / 2B-3 표지), Step별 계약·저장소 연산(`addQuickItem`, `BookInput.coverImage`, 내부 `TxWrite.deleteFiles`)·표적 검증 ID(U-32~39, E-26~38)·불변식 대조·미확인 항목, 결정 Q-16·Q-17·Q-18·Q-19 정리. §2·§3 표 갱신, 상용 계획 WP-2B 행·인수인계 메모 반영.
- PR [#12](https://github.com/choise-hun/dontcleanmydesk/pull/12)(`docs/wp-2b-spec` → `main`): CI `CI ok` pass(문서 전용, app·server skip). Codex 리뷰 P2 1건(표지 `coverLocalUri`에 `idb-file:` 접두 필요 — `readFile`이 접두 없는 값은 `null`) 타당 → 명세 §4.2·D-B5·U-36 수정.
- 승인 범위와 미실행: 사용자 지시는 명세·진행 파일 갱신이다. 소스·테스트 구현, 빌드·테스트 실행, 화면 조작, PR 머지는 하지 않았다. 다음 착수 조건은 Q-16·Q-17 결정과 2B-1 구현 승인이다.

### 4.15 WP-2B-1~3 주니어 4단계 일괄 마무리 (2026-12-10 / Windows / Gemini)

- **선행·커밋 확인:** `main` `102d9d4`(PR #12·#11 머지) = `origin/main` 확인, `step/WP-2B-3` 위에서 WP-2B-1(`1eabfb7`), WP-2B-2(`4cbe425`·`d4e0100`), WP-2B-3(`1bb14a0`) 시니어 구현 및 `docs/requirements.md` FR-CAP-01 개정, `manifest.webmanifest` 이름(`dontcleanmydesk`) 확인.
- **전체 단위·정적·가드레일:** `cd app`에서 `npm test`(**vitest 5 files 61/61 + node --test 10/10**, skip 0), `npm run typecheck`(0), `npm run lint`(0) 통과.
- **웹 export · Docker 8081 E2E · 번들 · 스크린샷:** `npm run export:web` 성공(`sw.js: BUILD_ID=70f614ae623a, precache 29개`) 후 `docker build -t wp2b-web ./app` 재기동(`http://localhost:8081`). `book-sheet.spec.js` + `home.spec.js` + `capture.spec.js` + `pwa.spec.js` + `memo-editor.spec.js` **98/98 통과(skip 0, 34.3s)**. `collage-preview.spec.js` `W1-01~03`·`W1-06` 15/15 통과(`W1-04` 4G warm·`W1-07` SwiftShader fps는 기존 환경 한계). 홈 초기 JS gzip **331,677 B**(≤ 500KB, `scriptCount: 10`, `skia: []`, `matter: []`). `LAYOUT_SHOTS=1` 4폭+다크 스크린샷 Q1~Q9 검토 완료(`○`).
- **문서·미실행:** [WP-2B-1 결과](결과/WP-2B-1_빠른_작성.md)·[WP-2B-2 결과](결과/WP-2B-2_설치_공유.md)·[WP-2B-3 결과](결과/WP-2B-3_노트_표지.md) 작성. macOS/iOS Safari 실기기 및 Android/iOS PWA 설치·공유 시트는 Windows 11 환경 제약으로 미실행.

### 4.16 WP-2C 시니어 1단계 명세 (2026-12-10 / Windows / Claude)

- 선행 확인: 작업 트리 깨끗함(`step/WP-2B-3`), PR #13 `MERGED`(2026-12-10T04:26:47Z) → `main` 전환·`git pull --ff-only`로 `6c00386`.
- 입력: AGENTS.md, 이 파일, WP-2B 명세, WP-2-4 결과·명세 §6, WP-2-3 명세 D2·D14·D22·D23, 요구사항 FR-EDT-03~06·S-02·§6·A-18, 현재 코드(`notes.ts`, `localDb.web.ts`, `localDb.ts`, `MemoEditor.web.tsx`, `index.web.tsx`, `useCapture.web.ts`, `media.web.ts`, `capture.ts`), `~/config/rules/ux-standards.md`.
- 결과: [WP-2C 명세](명세/WP-2C_구현명세.md) 작성 — 3 Step 분할(2C-1 삭제·정리 / 2C-2 파일 첨부 편집 / 2C-3 링크 카드·재생), 저장소 연산(`deleteItem`·`restoreItem`·`purgeExpired`·`insertAttachments`), `LocalDb` 확장(`fileKeys`·`deleteRows`), `updateEditorItem`·`applyMedia` 규칙 개정, 오류 메시지(`too_many_attachments`·`link_invalid`, 코드는 `invalid` 재사용), DOM ID, 표적 검증 U-40~49·E-39~53, 결정 Q-20~Q-24. §2·§3 표 갱신.
- 승인 범위와 미실행: 사용자 지시는 명세·진행 파일 갱신이다. 소스·테스트 구현, 빌드·테스트 실행, 화면 조작은 하지 않았다. PR [#14](https://github.com/choise-hun/dontcleanmydesk/pull/14)(`docs/wp-2c-spec` → `main`): CI `CI ok` pass(문서 전용, app·server skip). Codex 리뷰 P2 2건 모두 타당 → 명세 수정: ① `되돌리기`로 첨부가 11개가 되는 경로 — §3.2에 2C-2부터 `updateEditorItem` 상한 재검사, D-M6에 칸이 찼을 때의 되돌리기 동작, U-47·E-47 추가. ② 마지막 링크 카드를 빼도 카드에서 온 `sourceUrl`이 남음 — D-L5a 되돌리기 규칙, U-49·E-50 추가. 다음 착수 조건은 Q-20·Q-21 결정과 2C-1 구현 승인이다.

### 4.17 WP-2C-1 시니어 구현 (2026-12-11 / Windows / Claude)

- 선행: `docs/wp-2c-spec`(PR #14) 머지 확인 → `main` `f2af366`, 새 브랜치 `step/WP-2C-1`. Q-20·Q-21이 진행 파일에 "결정 전"이라 멈추고 물었고, 사용자가 **둘 다 추천안으로 확정**했다.
- §7 미확인: Playwright 1.51 `Clock` 타입 정의로 확인(`install` 뒤 시간이 자연히 흐르고 `pauseAt`·`runFor`·`resume`으로 제어). `getAllKeys`·같은 readwrite 트랜잭션의 `delete`는 구현·E-42(실제 IndexedDB)로 확인했다. APG Menu Button은 Enter·ArrowDown 열기, Esc·바깥 클릭·Tab 닫기, 닫힘 시 `⋯`로 포커스 복귀로 구현했다(공식 문서 본문 재열람은 하지 않았다 — 미확인 범위).
- 구현(8파일, +700줄): `notes.ts`(`deleteItem`·`restoreItem`·`purgeExpired`·`decidePurge`·`fileKeyTime`·`RETENTION_MS`), `localDb.web.ts`(`fileKeys` 읽기·`deleteRows` 쓰기), `MemoEditor.web.tsx`(`#editorMore`·`#editorMenu`·`#editorDelete`, `onDeleted` prop), `editor.module.css`, `index.web.tsx`(`#itemUndo` 스낵바·정리 호출), `home.module.css`, `notes.test.ts`, `memo-editor.spec.js`. §1 "빼는 순서"는 쓰지 않았다(D-U4 포인터·포커스 정지, E-42 모두 구현).
- 명세와 달라진 점: ① 메뉴의 Esc는 `onCancel` 한 곳에서 `menuOpenRef`로 처리한다(keydown과 cancel 이중 처리 시 메뉴 닫기 직후 에디터까지 닫히는 위험). ② 홈의 전역 `button` 규칙(`inline-grid`·가운데 정렬)이 모달 안 버튼에도 걸려 `.menuItem`에서 덮어썼다. ③ E-39는 명세의 "4,999ms"가 아니라 4,000ms에 실행 취소한다(`pauseAt`까지의 지연 수십 ms 때문에 경계 직전 정밀 제어가 불안정). 5,000ms 경계는 E-40이 확인한다.
- 검증(실행): `cd app`에서 `npm run typecheck`(0), `npm run lint`(0), `npm test`(vitest 5 files **66/66** + node --test **10/10**). 표적 단위 U-41·U-41b·U-42·U-43·U-44(notes.test.ts 44/44). `npm run export:web`이 아니라 `expo export --platform web --output-dir <임시>`로 만든 정적 서버(포트 18083)에서 `memo-editor.spec.js` 전체 **18/18**(E-25 5폭+다크, E-25b 번들 포함) 및 E-39~E-42 3회 반복 통과. 390 라이트·다크, 320 라이트 스크린샷으로 `⋯` 메뉴·스낵바를 직접 확인했다(스낵바 높이 44px, `⋯` 44×44).
- 미실행·인계: E-43 배치 단언(`editor-head` 그룹의 `#editorMore`·`#itemUndo` G0~G8 4폭+다크)은 아직 spec에 넣지 않았다(기존 E-25가 헤더 그룹을 통과). Docker 8081 E2E·`home.spec.js`·`capture.spec.js`·`pwa.spec.js` 전체 회귀·`main` PR·CI·결과 파일(`결과/WP-2C-1_메모_삭제.md`)은 주니어 4단계 몫이다. 모바일 `localDb.ts` stub은 그대로이며 새 연산은 웹 구현만 있다. 사용자 직접 조작 확인(Docker 8081)은 대기.
- 후속(WP-3): 미푸시 tombstone 정리 금지 조건은 §5와 명세 §2.3에 이미 적혀 있다.

### 4.18 WP-2C-2 시니어 구현 (2026-12-11 / Windows / Claude)

- 선행: `git status` 깨끗(`step/WP-2C-1` `c010309`), Q-23 확정이 §2에 적혀 있음(진행 파일 미커밋 변경 1줄 — 이번 커밋에 포함). `step/WP-2C-1` 위에서 `step/WP-2C-2` 생성.
- 구현(5파일, 약 +660줄): `notes.ts`(`insertAttachments`, `updateEditorItem` 토큰 규칙 개정 — 순서 변경·빼기 소프트 삭제·되돌리기 복원·남의/처음 보는/중복 토큰 거부·상한 재검사 `too_many_attachments`·첫 블록 변경 시 유형·자동 썸네일 재설정, `applyMedia` 첫 파일 블록 조건), `notes.test.ts`, `MemoEditor.web.tsx`(`#editorAttach`·`#editorFile`, 커서 위치 삽입, 블록 `⋯` 메뉴 `BlockActions`, 뺀 자리표시·`되돌리기`, `#editorNotice`, `onAttachmentsInserted` prop, 첫 블록이 바뀌면 `rethumb`), `editor.module.css`, `index.web.tsx`(`capture.enqueueMedia` 연결). §1 "빼는 순서"는 쓰지 않았다(D-M5 블록 재배치 포함).
- 명세와 달라진 점: ① 아직 저장되지 않은 새 메모(`committedId===null`)는 `#editorAttach`를 `aria-disabled`로 두고 툴팁만 둔다(명세 D-M1이 이 경우를 말하지 않아 `기본값(AI)`로 결정 — 한 번 저장되기 전에는 `insertAttachments` 대상 행이 없음). 사용자가 사진만 있는 새 메모를 바로 만들려는 흐름이 필요하면 별도 결정. ② 삽입 중 `updateDraft`는 무시하고 본문·제목을 `readOnly`로 둔다(기준 본문 어긋남 방지, E-48 "입력 보존"은 입력을 막는 쪽으로 구현 — 보존 방식은 4단계 E2E에서 재확인). ③ 파일 종류·크기 거부는 `checkFile`로 파일별로 미리 가려 `#editorNotice`에 `fileMessage` 문구로 보인다. ④ 자리표시 위치는 빼낸 블록의 순번(ordinal)을 그 순번 글 조각 뒤에 두는 근사다(뺀 뒤 다른 블록 재배치·삽입으로 순번이 밀리면 자리표시도 따라 밀린다). ⑤ react-hooks/refs 린트가 render 중 호출 함수에서 ref 접근을 거부해 블록 메뉴를 모듈 수준 `BlockActions` 컴포넌트로 분리했다.
- 기존 테스트 수정: `notes.test.ts` WP-2-3 편집 테스트의 "토큰 삭제 시도 → attachment_token_invalid"는 새 규칙(토큰 빼기 허용)과 충돌해, 처음 보는 토큰 주입 거부로 바꿨다.
- 검증(실행): `npx tsc --noEmit`(0), `npm run lint`(0), vitest **71/71**(U-45·U-46·U-47·U-47b·U-48 포함), node --test 10/10. 로컬 dev 서버(8081)에서 임시 Playwright 스크립트로 `첨부` 파일 선택 2장 → 줄 끝 커서 위치에 블록 2개 삽입, 블록 `⋯` 메뉴 열기·첫 항목 포커스, `아래로` 순서 교환, `빼기` → 자리표시 → `되돌리기`, 다시 `빼기` 후 닫고 새로고침 → 블록 1개 유지를 통과했다. 390 폭 스크린샷으로 메뉴·자리표시 모양을 확인했다(스크립트는 삭제, 정식 E2E 아님).
- 미실행·인계(주니어 4단계): E-44~E-49 정식 `memo-editor.spec.js` 작성(첫 블록 변경 시 S-01 썸네일·유형 변화, 9/10개 상한, 쿼터 실패 모의, 배치 G0~G8 4폭+다크 44px), 전체 회귀·`main` PR·CI·결과 파일 `결과/WP-2C-2_첨부_편집.md`. 블록 메뉴 Esc·화살표 키 동작과 `#editorAttach` 비활성 안내는 E2E로 확인 필요. 사용자 직접 조작 확인(Docker 8081) 대기.

### 4.19 WP-2C-3 시니어 구현 (2026-12-11 / Windows / Claude)

- 선행: Q-22·Q-24 확정(2026-12-11 사용자, 추천 A·A). 브랜치 `step/WP-2C-3`은 `step/WP-2C-2` 위에서 만들었다(스택, PR은 4단계에서 `step/WP-2C-3` 하나로 main 대상).
- 구현(5파일 + E2E 1줄, 약 +680줄): `notes.ts`(`extractBlocks`·`extractLinkCards`·`isValidLinkUrl` 추가, `extractAttachmentTokens`가 `link:` 토큰 제외, `link_invalid`, 상한을 파일+카드 블록 합계로 재검사, D-L4 첫 블록이 카드면 `type=classifyUrl`·`sourceUrl` 갱신·`linkMeta=null`, D-L5a 카드에서 온 `sourceUrl`이 사라지면 비우고 재판정, `createEditorItem`도 카드 시작 메모를 같은 규칙으로 분류), `notes.test.ts`(U-49a~f), `MemoEditor.web.tsx`(`#editorLink`→`#editorLinkBar` 한 줄 입력·`link_invalid` 안내, 카드 `a[data-block-kind="link"]`, `<video>`·`<audio>` 재생, 하나만 재생(캡처 `play` 리스너), 재생 실패 시 `이 기기에서 재생할 수 없어요`+`원본 파일 열기`, `#mediaViewer` 중첩 dialog·`#mediaViewerClose`, 미리보기에서도 블록 표시, 같은 주소 카드가 있으면 위쪽 `sourceUrl` 줄 숨김), `editor.module.css`, `memo-editor.spec.js`(E-24의 `원본 파일 열기` 단언을 D-V4에 맞춰 교체 — 계약 변경). §1 "빼는 순서"는 쓰지 않았다(D-V2 포함).
- 명세와 달라진 점·결정: ① 링크 입력 주소는 `new URL().href`로 정규화하고 `[`·`]`는 `%5B`·`%5D`로 바꿔 넣는다(명세는 `[`·`]` 금지만 말함, `기본값(AI)`). 스킴 없는 주소(`a.example`)는 안내 문구로 거부한다. ② 아직 저장 안 된 새 메모에도 `링크`는 열어 둔다(카드는 `Attachment` 행이 필요 없고 `createEditorItem`이 처리). ③ 도구 바 간격을 8→4px, 좌우 여백 16→8px로 줄였다(7개 버튼이 되어 390px에서 `미리보기`가 잘려서). ④ 중첩 dialog의 Esc: React가 `cancel`을 트리 위로 올려 에디터가 같이 닫히는 것을 `onCancel`의 `stopPropagation`으로 막았다(실측으로 확인).
- **미해결(사용자 결정 필요): 320px 도구 바 넘침.** `E-25 편집기 배치 320px light`가 G1(`#editorToolbar` 밖으로 `#editorAttach`·`미리보기` 넘침)로 실패한다. 2C-2 직후(`6a24db8`)에도 이미 실패(+9px/+12px)했고 링크 버튼이 더해져 지금 +30px/+20px다(scrollWidth 386 > 320). 간격 축소로도 320에서는 못 맞춘다. 해법 후보: 도구 바 2줄 / 일부를 `⋯`로 / 가로 스크롤+`<` `>` 오버레이(전역 규칙) — 화면 구조 결정이라 구현하지 않았다. 4단계 전에 정해야 CI(E-25)가 통과한다.
- 검증(실행): `npx tsc --noEmit`(0), `npm run lint`(0), `npm test` — vitest **77/77**(U-49 포함), node --test 10/10. 로컬 dev 서버(8081, 파일 감시 켠 상태)에서 임시 Playwright(1.51, 저장소 밖 스크래치)로 잘못된 주소 입력 유지+안내, 카드 `target=_blank`·`rel=noopener noreferrer`, 링크 바 Esc·포커스 복귀, 이미지·webm 영상·webm 음악 삽입, 평상시 `원본 파일 열기` 0개, 오디오 재생 시 영상 자동 정지, 이미지 보기 창 열기·Esc(에디터 유지·포커스가 이미지 버튼으로 복귀)·닫기 버튼, 미리보기에서 블록 4개 표시, 새로고침 뒤 블록 4개 유지와 위쪽 `sourceUrl` 줄 숨김을 통과했다. 기존 `memo-editor.spec.js` 18개 중 16 통과, 실패 2개는 E-25 320px(위)과 E-25b(dev 서버에는 `_expo/static/js`가 없어 `export:web` 빌드 필요 — 이번 변경과 무관).
- 미실행·인계(주니어 4단계, 2C-1~3 일괄): E-50~53 정식 spec 작성(카드 입력·유지·`rel`·위쪽 링크 줄 중복 없음·카드 빼기 후 새로고침, webm/ogg 재생·하나만 재생·닫으면 멈춤, 보기 창 Esc·깨진 blob 대체 문구, 미리보기·4폭+다크 G0~G8·44px), E-44~49(2C-2)·E-25 320px 해소 뒤 전체 회귀, `export:web` 빌드로 E-25b·W1-04 확인, `step/WP-2C-3` → main PR·CI·리뷰 처리, 결과 파일 3개(`WP-2C-1_메모_삭제.md`·`WP-2C-2_첨부_편집.md`·`WP-2C-3_링크_재생.md`). 사용자 직접 조작 확인(Docker 8081) 대기.

### 4.20 WP-2C-1~3 주니어 4단계 일괄 마무리 (2026-12-11 / Windows / Gemini)

- **선행 확인:** `step/WP-2C-3` 최신(`b7f0295`, 2C-1·2C-2 커밋 포함), `git status` 깨끗함 확인.
- **320px 도구 바 넘침 해결:** `MemoEditor.web.tsx`·`editor.module.css`에 전역 규칙(`~/config/claude/CLAUDE.md`, `frontend-layout.md` §5)대로 기본 가로 스크롤바 숨김(`scrollbar-width: none`) + `.toolbarWrap` 좌·우 반투명 글래스모피즘 원형 `<` `>` 오버레이 버튼(`.toolbarNav`, 44×44)을 적용해 `E-25 320px light` G1 넘침을 해소했다.
- **E-43~E-53 보강 및 버그 수정:** `home.spec.js`(E-43)와 `memo-editor.spec.js`(E-44~E-53) 정식 spec 추가. E-43에서 발견된 320px 2줄 토스트와 `#itemUndo` 겹침을 `.toastStack`(`index.web.tsx`·`home.module.css`)으로 해소하고, E-45에서 발견된 `rethumb` `!previous` 가드 누락 버그(`insertFiles` 직후 첫 블록 제거 시 썸네일 미생성)를 1줄 수정했다(계약 변경 없음).
- **전체 단위·정적·가드레일:** `cd app`에서 `npm run typecheck`(0), `npm run lint`(0), `npm test`(vitest 5 files **77/77** + node --test **10/10**, skip 0) 통과.
- **웹 export · Docker 8081 E2E · 번들 · 스크린샷:** `npm run export:web` 성공(`sw.js: BUILD_ID=ffdb20514bd3, precache 29개`) 후 `docker compose up -d --build web` 기동. `memo-editor.spec.js` + `home.spec.js` + `capture.spec.js` + `book-sheet.spec.js` + `pwa.spec.js` **128/128 통과(skip 0, 58.1s)**. `collage-preview.spec.js` `W1-01~03`·`W1-06` **15/15 통과**(`W1-04` 4G warm은 기존 환경 한계). 홈 초기 JS gzip **293,805 B**(≤ 500KB, `E-25b` 통과). `LAYOUT_SHOTS=1` 320/390/768/1150/1280 + 390 다크 스크린샷 Q1~Q9 검토 완료(`○`).
- **문서·미실행:** [WP-2C-1 결과](결과/WP-2C-1_메모_삭제.md)·[WP-2C-2 결과](결과/WP-2C-2_첨부_편집.md)·[WP-2C-3 결과](결과/WP-2C-3_링크_재생.md) 작성. macOS/iOS Safari 실기기 렌더링·한글 IME는 Windows 11 환경 제약으로 미실행.

### 4.21 WP-2 관문 (2026-12-11 / Windows / Codex·GPT)

- PR #15 머지 확인 후 `git switch main`, `git pull --ff-only`. 기준 `476061b`, main CI 성공.
- `npm test` 78+15, typecheck·lint·export 성공. 최신 export Playwright 128/128, SW 제어 상태의 전체 오프라인 여정 통과. NFR-01 첫 진입→저장 866~1,041ms, 재방문→입력 350~385ms(각 5회), NFR-02 339,530B. W1-04 전체와 엄격 레이아웃의 별도 실패는 결과 파일에 기록했다.
- 3곳 변이와 복원 확인. DEF-007 U-47 보강 후 전체 테스트·타입 검사·lint 재통과. **조건부 통과**, S1 0건, S2 4건(로컬 수정 1건, 기한 지정 3건). 수정 커밋 없음. [관문 결과](결과/WP-2_관문.md)에 7항목 명령·증거, DEF-007~014, 타사 모델 확인 범위를 기록했다.

### 4.22 WP-2 관문 후속 마무리 (2026-12-11 / Windows / Claude)

- PR #15 머지·main 동기 확인, DEF-007 로컬 변경 보존·재검증(vitest 78/78, node 15/15, tsc·lint 0). DEF-008: `pwa.spec.js` E-34b 추가(7/7 통과, 변이 2건 실패 확인). WP-2-2·2-4 Codex 구현분 교차 확인에서 신규 S1/S2 없음. 판정 **통과**, WP-3 명세 착수 가능. 상세는 [결과 §7](결과/WP-2_관문.md). 커밋·PR 미게시.

## 5. 겪은 문제

| 날짜 | 문제 | 원인 | 처리 | DEF·H-ENV 연결 |
| --- | --- | --- | --- | --- |
| 2026-12-11 | Git Bash에서 `npx vitest` 첫 실행이 `Cannot read properties of undefined (reading 'config')`로 실패, 재실행하면 통과 | 위 2026-11-30 행과 같은 소문자 경로 이중 로드(간헐) | 재실행·PowerShell 경로 사용. 코드 문제가 아니므로 회귀로 세지 않는다 | — |
| 2026-12-11 | E2E `page.clock.pauseAt(now+1)`이 간헐로 "Cannot fast-forward to the past", 정지한 채 `page.reload()`하면 앱이 로딩을 못 끝냄, 시계 해상도로 `createdAt`이 같아 목록 순서가 뒤바뀜 | 시각을 읽은 뒤에도 시계가 흐름 / 정지 상태에서는 타이머가 안 돎 / 동률은 ID 내림차순 | 여유를 늘려 가며 재시도하는 `freezeClock`, 새로고침 전 `clock.resume()`, 순서는 `data-item-id`로 비교 | — |
| 2026-12-10 | (예정 위험) 30일 물리 정리가 WP-3 동기화 전 tombstone을 지울 수 있음 | 지금은 로컬 전용이라 문제 없음 | WP-3 동기화 계약에 "미푸시 tombstone 정리 금지" 조건 추가([WP-2C 명세 §2.3](명세/WP-2C_구현명세.md)) | — |
| 2026-11-30 | Git Bash(`/c/...`)에서 `npx vitest`가 모든 파일에서 `Cannot read properties of undefined (reading 'config')` | 소문자 드라이브 경로로 vitest 모듈이 두 번 로드됨 | PowerShell(`C:\...`)에서 실행하면 정상. Playwright는 전역 `PLAYWRIGHT_BROWSERS_PATH=D:\ms-playwright`에 브라우저가 없어 `%LOCALAPPDATA%\ms-playwright`로 덮어써 실행 | — |
| 2026-11-30 | Windows 로컬 `main`에서 `git pull --ff-only`가 "no tracking information"으로 거부 | 로컬 main에 upstream 미설정 | 조상 관계 확인 후 `git branch --set-upstream-to=origin/main main` → ff | — |
| 2026-11-25 | Windows 작업 산출물이 `~/config`가 아니라 wip 브랜치에 강제 추가돼 넘어옴 | `개발산출물/`·`계획/`은 `.gitignore` 대상이고 `~/config/dontcleanmydesk/` 복사·`.sync-map` 등록이 빠짐 | mac에서 config로 옮기고 `.sync-map`에 새 파일 등록, 인수인계 메모 §4에 방법 기록 | — |

## 6. 다음 세션 시작 지시

```text
# 시니어 (Claude) - WP-3 명세 착수
CLAUDE.md, 개발산출물/인수인계_메모.md, 개발산출물/결과/WP-2_관문.md §6~§7, 계획/상용_서비스_계획.md의 WP-3, 개발산출물/진행_WP-2.md §5를 읽고 WP-3 구현 명세를 작성한다.
- 선행: 관문 후속 게시 PR(DEF-007·008, 로컬 미커밋)이 머지된 뒤 main을 pull한다.
- 명세에 반드시 넣을 것: DEF-009(FR-SYN-07 persist() 거부→조기 안내), DEF-012(updateEditorItem 시계 호출 경계), 미푸시 tombstone 정리 금지, 서버 링크 미리보기 SSRF(H-ARCH-11).
- 금지: 명세 승인 전 구현, 승인 범위 밖 계약 변경, 머지·배포.
```
