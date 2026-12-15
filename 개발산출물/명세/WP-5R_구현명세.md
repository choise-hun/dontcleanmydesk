# WP-5R 구현 명세 — 쿨 라이트 디자인 전환 · 3D/과잉 연출 제거 · 2D 평면 메모/콜라주 노트 전면 개편

> **작성일:** 2026-12-15 · 시니어 1단계 기획·명세 전면 개정 (기준선: `main` `6ee6cc9`, PR #26 머지 완료)
> **원천 근거 (`H-DOC-06`):** 사용자 2026-12-15 방향 전환 지시 & 첨부 UX 프로토타입 > [기획 시안](../시안/WP-5R_노트화면_모눈_시안.html)(`Q-37`·`Q-38`) > [DESIGN.md](../../DESIGN.md) & [`.team_docs/rules/frontend-design.md`](../../.team_docs/rules/frontend-design.md)(`doloop`/`redo` 동기화본) > [요구사항 정의서](../../docs/requirements.md) > 기존 `WP-1`~`WP-4` 코드.

---

## 0. 설계 Pre-flight 5대 관문 및 기존 작성 코드 전수 감사 (`file:line`)

### 0.1 Pre-flight 5대 관문 점검 결과

| 관문 | 확인 내용 및 강제 규칙 |
| --- | --- |
| **① 격리·호환 (`H-ARCH-02`, `04`, `07`, `08`, `12`)** | • 백엔드(`server/`) `/v1` API, IndexedDB `collage-notes` v3 스키마(`books`, `items`, `attachments`, `files`, `collageStates`, `meta`), 양방향 LWW 동기화(`syncEngine.ts`, `v1Client.ts`)는 **스키마·와이어 포맷 변경 없이 100% 하위 호환**한다.<br>• 첨부 프로토타입의 **`책상 위`(미분류 보관함)**는 이미 존재하는 유일 기본 노트(`Book.isDefault === true`, `defaultBookId`)에 1:1 매핑한다(`PEND-04` 호환). 따라서 서버 `Item.bookId: String` NOT NULL 제약을 깨지 않고 `NOTES` 표지 스트립에서는 `book.isDefault === false`인 사용자 노트만 노출한다.<br>• 홈(`/`)과 개편된 `/book/[id]` 모두 표준 2D DOM으로 렌더링하므로 초기 번들에 Skia·CanvasKit WASM·`matter.js`가 포함되지 않는다(`H-ARCH-07`, `W1-04` 자동 충족). |
| **② 동시성·트랜잭션 (`H-ARCH-01`, `03`, `06`)** | • 하단 연습장(`TypingDock`) 저장 시 `savingRef` 중복 제출 잠금 + 저장 도중 새로 이어 친 초안 보존(`index.web.tsx:285-298` 검증 패턴 계승)을 유지한다.<br>• `책상 위 메모 가져오기` 일괄 이동과 노트 삭제(`책상 위`로 이동 + 되돌리기 토스트)는 단일 IndexedDB 트랜잭션으로 원자 처리하고, 요청 세대 번호(`seq`)로 지연 응답 덮어쓰기를 차단한다(`frontend-state.md` §1~§2).<br>• 모든 `<dialog onCancel>` 첫 줄에 `if (event.target !== event.currentTarget) return;` 및 `event.stopPropagation()`을 두어 `<input type="file">` 취소 버블링으로 상위 모달이 닫히지 않게 한다(`frontend-state.md` §7). |
| **③ 전제 실재성 (`file:line` 직접 열람)** | 아래 §0.2의 모든 기존 코드 문제 지점과 재사용 심볼을 직접 열람해 줄 번호까지 확인했다. |
| **④ 작업 줄 충돌** | `main == origin/main == 6ee6cc9` (PR #26 머지 완료), 열린 `step/*` PR 0건, 워킹 트리 `README.md` 미커밋 변경 보존 확인. |
| **⑤ 메뉴얼 게이트 (변경 항목·이유·검증)** | • DB 스키마·서버 API 변경: **없음** (`Book.themeId` 기존 컬럼에 노트별 속지 `'plain' \| 'grid' \| 'ruled'` 저장; `BookInput`에 선택 필드 `themeId?: PaperStyle \| null` 추가 및 `pullDeskItemsToBook` 클라이언트 헬퍼 추가).<br>• 디자인 토큰(`app/src/styles/tokens.css`, `--panel-frosted`·`--radius-cover` 포함) 및 곡률 검사(`app/test/design_rules.test.js`): 사용자 명시 요청(항목 1·2 및 `Q-37`·`Q-38` 확정)으로 승인 완료. |

### 0.2 이미 작성된 코드(`WP-1`~`WP-4`) 전수 감사 및 처분 명세 (`file:line`)

사용자 지시(항목 1~4)에 따라 기존 코드를 **① 전면 교체/개편(UI·토큰·3D 제거)**, **② 그대로 재사용(저장·동기화·보안 코어)**, **③ 격리 보존 후 `WP-5R-3` 활용 판정 → 출시 전(`WP-9`) 제거** 3가지로 명확히 분류한다.

| 분류 | 대상 파일 (`file:line`) | 현재 구현 상태 및 문제점 | `WP-5R` 처분 명세 |
| --- | --- | --- | --- |
| **① 개편** | `app/src/styles/tokens.css:1-72` | 구 웜 베이지(`--bg: #f0eeea`, `--surface: #faf9f6`, `--point: #c4622d`, `--art-1~8`) 팔레트 | `doloop`/`redo` 쿨 라이트 체계(`--bg: #ECEEF0`, `--surface`/`--paper: #F1F4F7`, `--cream: #EDF0F3`, `--surface2: #DCE0E5`, `--line`/`--seam-hairline: #C7CCD3`, `--fill1: #E64D01`, `--point-text: #B83D00`, `--select-bg`, `--select-line`, `--cover-terracotta/olive/slate/sand`, `--radius-cover: 5px 9px 9px 5px`, 다크 2블록 동일값)로 전면 교체 (`WP-5R-1`) |
| **① 개편** | `app/test/design_rules.test.js:31-35,87-96` | `ALLOWED_RADIUS`에 `--radius-cover` 미포함, `DR-5`가 구 `--point`만 검사 | `ALLOWED_RADIUS`에 `'var(--radius-cover)'` 추가, `DR-5`가 `color: var(--fill1)` 본문 글자 오용도 함께 차단하도록 보강 (`WP-5R-1`) |
| **① 신규 공통** | `app/src/ui/IconButton.web.tsx` (신규, `design_rules.test.js:223-226` 예약 경로) | 각 화면이 인라인 `<svg>`·유니코드(`⋮`, `←`, `+`)·테두리 필 버튼을 제각각 렌더링 | `DR-10` 지정 경로에 `lucide-react`(또는 단일 선형 아이콘 맵) 기반 상자 없는 `IconButton` 공통 부품 신설 (`aria-label`·`title` 필수 강제, `WP-5R-1`) |
| **① 개편** | `app/src/features/books/books.module.css:42-57,120-129,184-239` & `BookSheet.web.tsx` | • `.coverTitle` 세로쓰기(`writing-mode: vertical-rl`)<br>• `.preview` `coverPop` 바운스 애니메이션<br>• `.stackCard` Cover-Flow 30% 중첩·회전(`rotate`)·축소(`scale`) 3D 느낌 스택 | • 세로쓰기·Cover-Flow 스택·`coverPop` 전면 제거<br>• 평면 2D 노트 표지 부품(`NotebookCover`: `--radius-cover`, 우측 `peek-tabs`, 가로 종이 띠지 `Belly-band` + `N MEMOS`, 기하 표지 그래픽/사용자 표지 이미지)과 간결한 `<dialog>` 노트 생성/변경 모달(표지 선택 + **기존 3분할 세그먼트 방식의 노트 속지 선택 `무지 / 모눈 / 줄노트` (`Book.themeId`)** + 버림 확인 배너)로 교체 (`WP-5R-1`) |
| **① 개편** | `app/src/app/index.web.tsx:327-577` & `app/src/features/home/home.module.css:1-582` | • `max-width: 480px` 고정 기둥, 필 테두리 버튼 남발(`home.module.css:68-82`)<br>• `108px` 작은 세로 제목 표지 + 표지 위 편집 버튼 중첩<br>• 입력창이 상단/중간에 위치하고 `.quickTools`가 `:focus-within`일 때만 숨어 나타남<br>• 전체 메모가 홈 아래에 끝없이 나열됨 | 첨부 프로토타입 + `Q-37` 확정 구조로 전면 개편 (`WP-5R-1`):<br>1. `S-29` 헤더(`DON'T CLEAN MY DESK` + `+` + `⋯`)<br>2. `NOTES` 평면 2D 표지 가로 스와이프(`180×232` / `200×256`)<br>3. `RECENT` 최대 4줄 컴팩트 스캔 리스트 + `전체 보기 (N) →` 모달<br>4. 화면 최하단 고정 **백지(`--paper` 무지)** 연습장 `TypingDock`(목적지 필 칩 `책상 위`/노트 + 백지 입력창 + 첨부 스트립 + 인라인 링크 바 + 위로 열리는 `📎` 미디어 팝오버 + 우측 단일 `저장` `--fill1` CTA) |
| **① 개편** | `app/src/features/editor/MemoEditor.web.tsx` & `editor.module.css` | 전체화면 무거운 위지윅 시트 및 3구간 대형 툴바로 빠른 메모 확인·수정이 무거움 | 쿨 라이트 표준 `<dialog>` 편집 모달(`S-02`: 내용 편집, `책상 위`/노트 위치 `<select>`, 첨부 미디어 추가/제거/미리보기/재생, 태그 칩, 수정 중 닫기 시 버림 확인 배너, 좌측 `삭제` `--bad` 글자 버튼 + 5초 `되돌리기` 토스트, 우측 `저장` `--fill1` CTA)로 경량 개편 (`WP-5R-2`) |
| **① 개편** | `app/src/app/settings.web.tsx`, `SettingsScreen.web.tsx`, `settings.module.css`, `login.web.tsx`, `capture.web.tsx` | 구 `--point`·직각/필 혼용 토큰 참조 | 기능·동기화·인증 로직은 무수정 유지하고 쿨 라이트 토큰·`‹ SETTINGS` 표준 헤더(`S-29`)·버튼 위계만 정렬 (`WP-5R-2`) |
| **① 개편** | `app/src/app/book/[id].web.tsx:16-177` & `app/src/features/collage/collage.module.css:1-106` | `LoadSkiaWeb`(CanvasKit WASM) 로딩 대기 화면, 무거운 물리 충돌·600ms 흔들기, 투박한 텍스트 작성 팝업 | Skia 동적 로더 연결을 끊고 **즉시 열리는 2D DOM 제본 랜덤 콜라주 노트(`Q-38` 확정안)**로 교체 (`WP-5R-3`):<br>• 헤더 `‹ 노트 이름 … [목록 전환 아이콘] [⋯]` (`노트 정보·속지 변경`, `책상 위 메모 가져오기 (N)`, `노트 삭제`)<br>• 본문: 노트별 속지(`무지/모눈/줄노트`)가 깔린 제본 노트 내지 + 이질적 종이 비례(인화지·쪽지·클리핑) + **`collageAlgo.ts` 기반 가중치 랜덤 노출 및 `↻ 다른 조각 섞기`** ↔ `S-04` 전체 순서 목록 즉시 토글<br>• 작성 진입: 상시 하단 도크 없이 **우하단 반투명 글래스 `+` 버튼(또는 우상단 헤더 테두리 없는 `+`)**으로 백지 빠른 작성 시트(미디어 첨부 포함, 현재 노트에 즉시 새 랜덤 조각으로 추가) 오픈 |
| **② 재사용** | `app/src/data/*`, `app/src/features/collage/collageAlgo.ts` (`collageAlgo.test.ts`), `platform/media.web.ts`, `pwa.web.ts`, `server/**` | • 로컬 우선 IndexedDB v3, `/v1` 서버 동기화·인증·링크 미리보기·업로드·ZIP<br>• **`WP-4-1` 순수 콜라주 알고리즘(`collageAlgo.ts`: 가중치 랜덤 `computeWeight`·`pickWeightedItems`, 초기 배치 `openBookCollage`, 다른 조각 섞기 `spillBookCollage`, 신규 얹기 `placeNewItemOnTop`, `mergeCollageState`)** | **핵심 엔진으로 100% 유지·재사용.** (`notes.ts`의 `BookInput`에 `themeId?: PaperStyle \| null` 반영 및 `pullDeskItemsToBook` 원자 이동 헬퍼만 추가; `collageAlgo.ts`는 Skia/물리 없이 2D DOM 랜덤 콜라주 엔진으로 직결) |
| **③ 격리 보존 (`PEND-08`)** | • `app/src/features/collage/BookCollageScene.tsx`<br>• `app/src/features/collage/useBookCollage.web.ts` (`useBookCollage.web.test.ts`)<br>• `app/src/platform/collageText.web.ts`<br>• `app/src/desk/preview/*` & `app/src/app/collage-preview*.tsx` | WP-1·WP-4에서 작성된 Skia 6레이어 렌더러, 오프스크린 비트맵 텍스트, `matter.js` 물리 엔진, 600ms 슬라이드/흔들기 모션 | **사용자 지시 항목 4 엄수:**<br>1. `WP-5R` 진행 중 **삭제 금지** (기존 테스트 보존).<br>2. 랜덤·좌표 코어는 위 `collageAlgo.ts`로 이미 2D 화면에 흡수되므로, 남은 무거운 Skia·CanvasKit·`matter.js` 렌더러와 패키지 의존성은 출시 직전 **`WP-9-1`(`PEND-08`)에서 일괄 제거**한다. |

---

## 1. `WP-5R` Step 분할 및 배정 판정 (협업 설명서 §1.2 준수 — 총 3 Step)

대기능 `WP-5R`을 독립 검증 가능한 **3개 Step**으로 나눈다(4개 이하 원칙 및 골디락스 크기 준수). 세 Step 모두 기존 화면의 DOM 구조·CSS 모듈·E2E 셀렉터를 전면 교체하고 공유 저장소(`notes.ts`)와 맞물리므로 협업 설명서 §1.2 배정 판정 질문 ①·②·③에 해당하여 **`[시니어]` 직접 구현**(대분류 마지막 통합 마감만 주니어 4단계 인계 가능)으로 배정한다.

| Step | 목표 및 사용자 여정 | 변경 파일 수 (비테스트/테스트) | 예상 diff | 선행 조건 | 담당 |
| --- | --- | --- | --- | --- | --- |
| **`WP-5R-1`** | **쿨 라이트 토큰·공통 부품 전환 + 홈(`S-01`) 3단 구조(백지 입력 도크) + 평면 2D 표지 & 노트별 속지 선택 모달(`S-05`) 개편:** 홈에서 평면 2D 표지를 스와이프하고, 최대 4줄 `RECENT`를 스캔하며, 하단 고정 **백지(`--paper`)** 연습장(`TypingDock`)에서 목적지(`책상 위`/노트)와 미디어(링크·이미지·동영상)를 골라 즉시 저장·되돌리기 한다. `+`로 3D 없는 새 노트 모달을 열어 표지와 속지(`무지 / 모눈 / 줄노트`)를 선택한다. | 8파일 (`tokens.css`, `notes.ts`(`BookInput.themeId`), `IconButton.web.tsx`, `TypingDock.web.tsx`, `BookSheet.web.tsx`+`books.module.css`, `index.web.tsx`+`home.module.css`, 테스트 `design_rules.test.js`·`home.spec.js`·`book-sheet.spec.js`) | 600~700줄 | `Q-37`·`Q-38` 확정 완료 | **[시니어]** |
| **`WP-5R-2`** | **메모 편집 모달(`S-02`) · 전체 메모 보기 모달 · 설정/로그인(`S-06`·`S-07`) 쿨 라이트 통합:** `RECENT` 행이나 `전체 보기 (N) →` 모달에서 메모를 클릭해 깔끔한 `<dialog>` 편집 모달(백지 내용·노트 위치·미디어·태그·버림 확인·삭제 되돌리기)로 수정하고, `⋯ → 설정` 화면까지 쿨 라이트 디자인 일관성을 완성한다. | 7파일 (비테스트 5 / 테스트 2: `MemoEditor.web.tsx`+`editor.module.css`, `AllMemosDialog.web.tsx`, `SettingsScreen.web.tsx`+`settings.module.css`, `memo-editor.spec.js`, `capture.spec.js`) | 500~650줄 | `WP-5R-1` PR 머지 | **[시니어]** |
| **`WP-5R-3`** | **2-A 제본 2D 랜덤 콜라주 노트 펼침 화면(`S-03`·`S-04`, `/book/[id]`) 개편:** 표지를 클릭하면 WASM 대기 없이 지정된 속지(`무지/모눈/줄노트`)의 제본 노트 2D 콜라주가 열리고, **`collageAlgo.ts` 가중치 랜덤으로 선택된 이질적 종이 조각**들이 놓인다. `↻ 다른 조각 섞기`, 2D 드래그 위치 저장, 콜라주↔전체 목록 전환, `책상 위 메모 가져오기`, 그리고 **`+` 버튼(우하단 글래스 `+` 또는 우상단 헤더 `+`)을 통한 백지 빠른 작성 시트**가 동작한다. | 7파일 (`notes.ts`, `book/[id].web.tsx`, `NotebookSpread2D.web.tsx`, `collage2d.module.css`, `collageAlgo.ts`, `notes.test.ts`, `notebook-view.spec.js`) | 520~660줄 | `WP-5R-2` PR 머지 | **[시니어]** + 대분류 마감 시 주니어 4단계 |

---

## 2. 핵심 설계 결정 표 (`D-5R-*`) — 생략 없는 전수 열거

| ID | 결정 항목 | 확정 내용 | 근거 |
| --- | --- | --- | --- |
| `D-5R-01` | 쿨 라이트 팔레트 일원화 | 라이트 `--bg:#ECEEF0`, `--surface`/`--paper:#F1F4F7`, `--cream:#EDF0F3`, `--surface2:#DCE0E5`, `--line`/`--seam-hairline:#C7CCD3`, `--ink:#1D1D1F`, `--muted:#61656C`, `--fill1:#E64D01`, `--fill1-ink:#F1F4F7`, `--point-text:#B83D00`; 다크 `--bg:#141619`, `--surface`/`--paper:#1C1F24`, `--cream:#22262C`, `--surface2:#2A2F37`, `--line`/`--seam-hairline:#343A44`, `--ink:#ECEEF0`, `--muted:#9AA0A8`, `--fill1:#E64D01`, `--fill1-ink:#F1F4F7`, `--point-text:#FF8A50` | 첨부 프로토타입 & `doloop`/`redo` `frontend-design.md` §1 |
| `D-5R-02` | 저채도 표지 팔레트 매핑 | 기본 표지 색 토큰 4종(`--cover-terracotta:#C34811`, `--cover-olive:#6E7861`, `--cover-slate:#5C6470`, `--cover-sand:#C9BFA9`, 다크 `#9A3B10`/`#545D49`/`#444B55`/`#8C826D`) + 보조 에디토리얼 4종을 `tokens.css`에 정의해 기존 `cover-1~8` / `solid-1~8` 저장 데이터와 하위 호환 매핑한다. 2D 기하 표지 아트는 `waves`, `blocks`, `dots`, `arcs` 4종 평면 SVG 패턴을 사용한다 | 첨부 프로토타입 `COVER_PALETTES` + 기존 `Book.coverPreset` 호환 |
| `D-5R-03` | `책상 위`(미분류) 저장 계약 | 별도 nullable `bookId`를 만들지 않고 `Book.isDefault === true`(`defaultBookId`)를 UI에서 **`책상 위`**로 표기한다. 홈 `NOTES` 스트립은 `books.filter(b => !b.isDefault)`만 렌더링하고, 하단 목적지 칩 첫 번째에 `책상 위`(선택 시 `defaultBookId`로 저장)를 고정 노출한다 | 서버 `/v1/sync` 무수정 호환 + 첨부 프로토타입 `selectedDest === 'desk'` |
| `D-5R-04` | 홈 `RECENT` 4줄 상한 & 전체 모달 | 홈 `RECENT` 섹션은 최신 메모 최대 **4개**만 한 줄 행으로 보여 주어 상단 `NOTES`와 하단 `TypingDock`이 한 화면 안에서 균형을 이루게 한다. 전체 메모가 5개 이상이면 섹션 우측에 `전체 보기 (N) →` 글자 버튼을 노출해 `AllMemosDialog`(태그 필터·전체 스크롤)를 연다 | 첨부 프로토타입 `state.memos.slice(0, 4)` + 기존 태그 필터 기능 보존 |
| `D-5R-05` | 백지 연습장 `TypingDock` (홈 하단 고정 & 노트 작성 시트 공용) | 홈 하단 고정 도크(`mode='home'`: 목적지 칩 표시)와 노트 펼침 화면의 `+` 빠른 작성 시트(`mode='sheet'`: 목적지 칩 숨김, 열린 노트로 고정)가 **단일 백지(`--paper` 무지) `TypingDock.web.tsx` 컴포넌트**를 공유한다(`S-20`). 내부 구성: 백지 `textarea`(`15px`, `min-height: 98px`, `max-height: 150px`) + `attach-strip` + 조건부 `inline-link-bar` + 푸터(`📎` 미디어 팝오버: `링크 추가`·`이미지 추가`·`동영상/음성 추가` + 우측 `저장` `--fill1` CTA) | 사용자 `Q-37-1` & `Q-38-3` 확정 |
| `D-5R-06` | 저장·삭제 피드백 & 되돌리기 | 메모 신규 저장·메모 삭제·노트 삭제(`책상 위`로 소속 메모 이동)·`책상 위 메모 가져오기` 실행 시 화면을 가리지 않는 상태 토스트(`role="status"`, `aria-live="polite"`)와 **`되돌리기`** 글자 버튼을 5초간(포커스/호버 시 일시정지, WCAG 2.2.1) 제공한다 | 첨부 프로토타입 `toast-bar` + 기존 `WP-2C-1` WCAG 타이머 장점 결합 |
| `D-5R-07` | 모달 이탈 보호 (`S-04`) & 버블링 방어 | `MemoEditor` 모달, `NotebookDialog` 모달, 노트 내 빠른 작성 시트는 입력값이 원본과 달라진(`dirty`) 상태에서 `X` 클릭·`Esc` 취소 시 즉시 닫지 않고 상단에 인라인 확인 배너(`수정 중인 내용을 버릴까요?` + `[버리기]`)를 띄운다. 하위 `<input type="file">` 취소 이벤트는 `e.target !== e.currentTarget`로 무시한다 | 첨부 프로토타입 `attemptCloseMemoDialog` + `frontend-state.md` §7 |
| `D-5R-08` | 입력창 백지 고정 & 노트별 속지 선택 (`Q-37` 확정) | 모든 입력창은 모눈을 제거한 깨끗한 백지(`--paper`)로 통일한다. 대신 `S-05` 노트 생성/편집 모달에 기존 노트 표지 종류 선택과 동일한 **3분할 세그먼트(`무지 / 모눈 / 줄노트`)**를 두어 `Book.themeId`에 `'plain' \| 'grid' \| 'ruled'`(기본 `'grid'`)를 저장하고, 해당 노트를 열었을 때 제본 내지 배경에 반영한다 | 사용자 `Q-37` 확정 (2026-12-15) |
| `D-5R-09` | 2-A 제본 노트 + 가중치 랜덤 콜라주 + `+` 작성 (`Q-38` 확정) | ① **2-A 제본 내지 프레임**(좌측 점선 접힘선·우측 종이 단면·인쇄 헤더 `M / N IN VIEW · RANDOM`) + **이질적 2D 종이 비례**(사진 인화지·쪽지·링크 클리핑, 상단 중앙 테이프 반복 제거).<br>② **조각 랜덤 핵심 적용:** `WP-4-1` `collageAlgo.ts`의 가중치 랜덤 선택(`openBookCollage`)으로 화면 밀도(`6~10개`)만큼 랜덤 추출·클러스터 배치(`±6°` 미세 회전)하고, 내지 상단 `↻ 다른 조각 섞기`(`spillBookCollage` / 랜덤 리셔플, `0.16s` 2D 페이드)로 책갈피 속 조각과 랜덤 교체한다. 2D 포인터 드래그 위치는 `CollageState`에 300ms 디바운스 저장한다.<br>③ **노트 내 메모 작성:** 상시 하단 도크 없이 **우하단 반투명 글래스 `+` 플로팅 버튼(`48×48`, `--panel-frosted`, `backdrop-filter: blur(12px)`, `1px solid var(--seam-hairline)`)**(또는 우상단 헤더 테두리 없는 `+` 버튼)을 눌러 백지 작성 시트를 열고, 저장 시 `placeNewItemOnTop`으로 현재 콜라주 최상단 랜덤 위치에 즉시 얹는다 | 사용자 `Q-38` 확정 (2026-12-15) |
| `D-5R-10` | `WP-4` 기능 활용 및 보존 경계 | `CollageState` 저장소·동기화와 순수 랜덤·배치 모듈 **`collageAlgo.ts`는 `WP-5R-3`의 핵심 엔진으로 정식 재사용**한다. 반면 미채택된 무거운 `LoadSkiaWeb`, `BookCollageScene.tsx`, `useBookCollage.web.ts`(Matter.js 물리·600ms 흔들기), `collageText.web.ts`, `desk/preview/*`는 수정·삭제하지 않고 보존한 뒤 출시 전 **`WP-9-1`(`PEND-08`)**에서 제거한다 | 사용자 지시 항목 4 & `Q-38-2` 확정 |

---

## 3. 컴포넌트 시그니처 · 저장소 추가 계약 · DOM/문구 · 에러 표

### 3.1 저장소 추가·확장 시그니처 (`app/src/data/notes.ts` — 서버 변경 없음)

```ts
export type PaperStyle = 'plain' | 'grid' | 'ruled';

// BookInput 확장 (WP-5R-1: 기존 Book.themeId 필드에 'plain' | 'grid' | 'ruled' 저장)
export interface BookInput {
  name: string;
  period?: string | null;
  coverPreset?: string | null;
  coverImage?: Blob | null;
  themeId?: PaperStyle | null;
}

export interface PullDeskResult {
  movedItemIds: string[];
  previousUpdatedAt: ReadonlyMap<string, number>;
}

// '책상 위'(defaultBookId)에 있는 활성 메모들을 지정한 사용자 노트(targetBookId)로 원자 이동한다 (WP-5R-3).
pullDeskItemsToBook(targetBookId: string): Promise<PullDeskResult>;

// '책상 위 메모 가져오기' 되돌리기용: 방금 옮긴 메모들을 다시 defaultBookId로 복귀시킨다 (WP-5R-3).
restoreItemsToDesk(movedItemIds: readonly string[], fromBookId: string): Promise<void>;
```

### 3.2 주요 UI 컴포넌트 시그니처

```ts
// app/src/ui/IconButton.web.tsx (WP-5R-1)
export type IconName =
  | 'back' | 'plus' | 'more' | 'close' | 'paperclip' | 'list' | 'grid'
  | 'link' | 'image' | 'video' | 'settings' | 'trash' | 'edit' | 'search' | 'check';

export interface IconButtonProps {
  id?: string;
  icon: IconName;
  label: string;          // aria-label 및 title 동시 부여 (G9b 필수)
  size?: 'back' | 'default' | 'compact'; // 44x44 | 40x40 | 36x36 (모바일 터치 영역 보장)
  active?: boolean;
  disabled?: boolean;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  ariaHasPopup?: 'menu' | 'dialog';
  ariaExpanded?: boolean;
  ariaControls?: string;
}

// app/src/features/capture/TypingDock.web.tsx (WP-5R-1, 홈·노트 펼침 공용)
export interface TypingDockProps {
  mode: 'home' | 'notebook';
  books: readonly Book[];           // 사용자 노트 목록 (isDefault 제외)
  defaultBookId: string;            // '책상 위' 매핑 ID
  selectedBookId: string;           // 현재 선택된 목적지 ID (notebook 모드에서는 열린 book.id)
  onSelectBookId?: (bookId: string) => void;
  activeBookName?: string;          // notebook 모드 placeholder 표기용
  initialSharedText?: string;       // PWA 공유 수신 텍스트
  onSaved: (createdItem: Item) => void;
}
```

### 3.3 화면별 핵심 DOM · 문구 · 상태 표 (전수 열거)

| 화면 | 영역 / ID | 태그 · 역할 | 표시 문구 / 규칙 | 상태별 동작 |
| --- | --- | --- | --- | --- |
| **홈 (`S-01`)** | `#homeHeader` | `<header>` | 좌측 `DON'T CLEAN MY DESK`(`12px` 모노), 우측 `#homeAddNbBtn`(`새 노트 만들기`, `Plus`), `#homeMoreBtn`(`더 보기`, `Ellipsis`) | `⋯` 메뉴: `새 노트 만들기`, `설정`(`href="/settings"`), `기존 자료`(`href="/legacy"`) |
| **홈 (`S-01`)** | `#notesSection` | `<section>` | 머리 `NOTES` + 우측 권수 모노 숫자. 가로 목록 `#notesStrip`(`role="region"`) 안 `.nbCoverItem`(`data-book-id`) | 사용자 노트 0권: `만든 노트가 없어요. 오른쪽 위 + 버튼으로 첫 노트를 만들어 보세요.` |
| **홈 (`S-01`)** | `#recentSection` | `<section>` | 머리 `RECENT` + (4개 이하: 개수 모노 숫자 / 5개 이상: `#openAllRecentBtn` `전체 보기 (N) →`) | 메모 0개: `아직 쌓인 메모가 없어요. 아래 연습장에 바로 적어보세요.` / 행 구성: 노트 색 점(`8px`, 미분류는 테두리 빈 원) + 본문 1줄 말줄임(`13px`) + 미디어 배지(`IMG`/`LINK`/`VID`/`AUD`) + 상대 시각(`12px` 모노) |
| **공통 도크** | `#typingForm` | `<form>` | (홈 전용) 목적지 `radiogroup`(`책상 위` + 사용자 노트 칩) → 백지 `.scratchpadBox`(`background: var(--paper)` 무지 `#typingInput` + 첨부 스트립 + 조건부 `#inlineLinkBar`) → 푸터(`#mediaAddBtn` 위로 열리는 메뉴: `링크 추가`/`이미지 추가`/`동영상·음성 추가` + 우측 `#typingSaveBtn` `저장` `data-primary-cta="true"`) | 빈 입력 & 첨부 0개일 때 `저장` 클릭 시 `#typingInput` 포커스(또는 비활성), 저장 중 중복 클릭 차단, 성공 시 `메모를 저장했어요` + `되돌리기` 토스트 |
| **노트 모달 (`S-05`)** | `#notebookDialog` | `<dialog>` | 머리 `새 노트 만들기` / `노트 정보 변경` + 우상단 `X`(`닫기`), 필드 `노트 이름`(`maxLength=40`) + `표지`(`단색/기본/이미지` 세그먼트 및 저채도 스와치) + **`노트 속지` 3분할 세그먼트(`무지 / 모눈 / 줄노트`, `role="radiogroup"`)**, 푸터 우측 `만들기` / `저장` | 수정 중 `X`/`Esc` 시 `#nbDiscardWarn` (`입력한 내용을 버릴까요?` + `버리기`) |
| **메모 모달 (`S-02`)** | `#memoDialog` | `<dialog>` | 머리 `메모 편집` + 우상단 `X`(`닫기`), 필드 백지 `내용`(`textarea`), `노트 위치`(`책상 위 (미분류)` + 사용자 노트 `<select>`), `첨부 미디어` 리스트(미리보기/재생/제거/추가), `태그` 칩 줄, 푸터 좌측 `삭제`(`--bad` 글자 버튼) + 우측 `저장`(`data-primary-cta="true"`) | 수정 중 `X`/`Esc` 시 `#memoDiscardWarn` (`수정 중인 내용을 버릴까요?` + `버리기`), `삭제` 클릭 시 모달 닫고 `메모를 삭제했어요` + `되돌리기` 토스트 |
| **노트 펼침 (`S-03`·`S-04`)** | `#notebookView` | `<main>` | 헤더 `‹`(`노트 목록으로`, `44×44`) + 노트 이름(`12px` 모노) + 우측 `#nbToggleViewBtn`(`목록 보기로 전환` / `콜라주로 전환`) + `#nbMoreBtn`(`노트 정보·속지 변경`, 미분류 존재 시 `책상 위 메모 가져오기 (N)`, 구분선, 위험 항목 `노트 삭제`) + **`#nbQuickAddBtn` 작성 `+` 트리거(우하단 글래스 `+` `48×48` 또는 우상단 헤더 테두리 없는 `+`)** | 빈 노트: `이 노트에 아직 끼워둔 조각이 없어요. + 버튼으로 첫 조각을 붙여보세요.` / 메모 존재: `Book.themeId` 속지(`plain`/`grid`/`ruled`) 위 가중치 랜덤 2D 조각 + 인쇄 헤더 `↻ 다른 조각 섞기` (`#nbShuffleBtn`) + `+` 클릭 시 백지 빠른 작성 시트(`dialog#nbComposeDialog`) 오픈 |

### 3.4 검증 · 에러 처리 표

| 조건 | 처리 및 사용자 표시 |
| --- | --- |
| IndexedDB 초기화 실패 (`status === 'error'`) | 홈 본문에 `이 브라우저에 메모를 저장할 수 없어요.` + `다시 시도` 사각 버튼 노출, 입력 도크 비활성화 |
| 파일 크기 상한 초과(이미지 20MB / 음악 50MB / 영상 200MB) 또는 미지원 MIME, 첨부 10개 초과 | 해당 파일만 제외하고 기존 `fileMessage` 규격으로 도크 상단 토스트 안내(작성 중 본문·기존 첨부 유지) |
| 인라인 링크 바에 `http://` 또는 `https://`가 아닌 잘못된 URL 입력 | 입력값 유지 + 링크 입력칸 옆/토스트 1줄 안내(`http:// 또는 https:// 주소를 입력해 주세요.`) |
| 저장 시 `NotesError('quota')` 발생 | 초안 텍스트·첨부 100% 보존 + `저장 공간이 부족해 저장하지 못했어요.` 오류 안내 |
| 모달 내부 파일 선택 창에서 시스템 `취소` 클릭 (`input[type="file"]` `cancel` 이벤트) | `event.target !== event.currentTarget` 가드로 무시하여 상위 모달과 작성 중 내용이 절대 닫히지 않음 |
| 노트 삭제 실행 | 확인 없이 즉시 소프트 삭제(`mode='move'`로 소속 메모 전부를 `책상 위`로 안전 이동) 후 홈으로 복귀하며 `'{노트명}' 노트를 삭제했어요` + 5초 `되돌리기` 토스트 제공(실제 영구 정리는 30일 뒤) |

---

## 4. 배치 약속 (`data-align-group`) 및 레이아웃·디자인 검사 계획

| 화면 | 폭 구간 (`390` · `768` · `1150` · `1280`) | `data-align-group` 약속 |
| --- | --- | --- |
| **홈 (`S-01`)** | 전 폭 단일 세로 흐름(`NOTES` 가로 스트립 → `RECENT` 최대 4행 → 하단 고정 `TypingDock`), `≥768px` 좌우 패딩 `28px`·표지 `200×256px` | • `homeHead:center-y` (헤더 타이틀 · `+` · `⋯`)<br>• `notesHead:center-y` (`NOTES` 라벨 · 권수 카운트)<br>• `covers:top,bottom` (표지 카드 윗선·아랫선 일치)<br>• `recentHead:center-y` (`RECENT` 라벨 · `전체 보기` 버튼)<br>• `recentRow-<id>:center-y` (색 점 · 본문 1줄 · 미디어 배지 · 시간)<br>• `dockFoot:center-y` (`📎` 미디어 버튼 · `저장` 대표 CTA) |
| **노트 펼침 (`S-03`·`S-04`)** | 전 폭 상단 헤더(`52px`) → 중앙 가변 노트 영역(`flex: 1`) → 하단 고정 `TypingDock`. `S-04` 목록 모드 시 `≥768px`에서 좌측 콘텐츠 열 / 우측 메타·행동 열 2영역 수평 배치 | • `nbHead:center-y` (`‹` 복귀 · 노트 이름 · 뷰 전환 아이콘 · `⋯`)<br>• `pageHead:center-y` (노트 내지 인쇄 페이지 번호 · 조각 수)<br>• `nbListRow-<id>:center-y` (순서 보기 행 정렬)<br>• `dockFoot:center-y` (`📎` 미디어 버튼 · `저장` 대표 CTA) |
| **모달 (`S-02`·`S-05`)** | 중앙 `<dialog>` (`min(420px, calc(100% - 32px))`), 낮은 창(`768×600`)에서도 `.dialogBody` 내부 스크롤로 푸터 뷰포트 내 유지(`F5`) | • `dlgHead:center-y` (모달 제목 · 우상단 `X`)<br>• `dlgFoot:center-y` (좌측 `삭제` 위험 글자 버튼 · 우측 `저장` 대표 CTA, 곡률 혼용 0건 `G9a`) |

---

## 5. 표적 테스트 계획 (가드↔단언 역추적 기준 포함)

| 테스트 ID | Step | 검증 시나리오 및 기대 결과 | 잡아야 할 버그 |
| --- | --- | --- | --- |
| `DR-2`·`DR-5` 확장 | `5R-1` | `design_rules.test.js`: 쿨 라이트 `tokens.css` 3블록 일치(`DR-8`), `--radius-cover` 외 임의 곡률 0건, 원시 색 0건(`DR-4`), `--fill1` 글자색 오용 0건, 좌측 색 띠 0건(`DR-11`) | 구 웜 베이지 잔존, 인라인 hex 하드코딩, 좌측 책등 색 띠 유입 |
| `E-5R-01` | `5R-1` | 홈 초기 렌더링: `NOTES`에 기본 노트(`책상 위`)가 표지로 나오지 않고 사용자 노트만 평면 2D 가로 띠지 표지로 표시되며, `RECENT`는 메모 6개일 때 정확히 4줄 + `전체 보기 (6) →`만 노출됨 | 기본 노트가 표지 카드로 중복 노출되거나 홈 최근 목록이 5줄 이상 늘어나 입력 도크를 밀어냄 |
| `E-5R-02` | `5R-1` | 하단 `TypingDock`: 목적지 칩(`책상 위` ↔ 특정 노트) 선택 후 텍스트 + 인라인 링크 + 이미지 첨부를 한 번에 `저장`(`Ctrl+Enter` 포함) → `RECENT` 첫 줄 강조 + 되돌리기 클릭 시 원상 복구 | 첨부가 낱개 메모로 쪼개지거나 목적지 칩 선택이 무시되어 엉뚱한 노트에 저장됨 |
| `E-5R-03` | `5R-1` | `S-05` 노트 생성/변경 모달: 새 노트 생성 시 **속지 세그먼트(`무지 / 모눈 / 줄노트`)** 선택값이 `Book.themeId`에 저장되고, 수정 중 `Esc` 입력 시 버림 확인 배너 표시 후 `버리기` 클릭 시에만 닫혀 `+`로 포커스 복귀 | 속지 선택값이 유실되거나 입력 중 실수로 `Esc`를 눌렀을 때 내용이 경고 없이 증발함(`S-04` 위반) |
| `E-5R-04` | `5R-2` | `S-02` 메모 편집 모달: 하위 `<input type="file">`에서 버블링 `cancel` 이벤트 디스패치 시 상위 `#memoDialog`가 닫히지 않고 내용 유지; 노트 위치를 `책상 위` → 사용자 노트로 변경 저장 시 소속 점 색 즉시 갱신 | 파일 선택 창 취소 시 모달이 통째로 닫혀 수정본 유실(`frontend-state.md` §7) |
| `E-5R-05` | `5R-2` | `전체 보기 (N) →` 모달 및 `S-06` 설정 화면: 4개 폭(`390/768/1150/1280`) + 다크 모드 `G0~G10` 실패 0건, 아이콘 버튼 `aria-label`·`title` 누락 0건(`G9b`) | 데스크톱 목록 위계 붕괴, 다크 모드 대비 불량, 구 토큰 참조 에러 |
| `U-5R-01` | `5R-3` | `notes.test.ts`: `pullDeskItemsToBook` 호출 시 `defaultBookId`의 활성 메모만 대상 노트로 원자 이동되고 타 노트 메모·삭제 메모는 불변이며, `restoreItemsToDesk` 호출 시 원래대로 복귀됨 | `책상 위 메모 가져오기`가 다른 노트의 메모까지 끌어오거나 삭제된 메모를 되살림 |
| `E-5R-06` | `5R-3` | `/book/[id]` 진입: `canvaskit.wasm`·Skia 요청 0건(`W1-04`), 노트에 지정된 속지(`plain`/`grid`/`ruled`) 렌더링, **메모 12개 중 밀도 상한(`6~10개`)만 가중치 랜덤 노출 + `↻ 다른 조각 섞기` 클릭 시 책갈피 속 다른 조각으로 즉시 교체**, 드래그 후 새로고침 시 `CollageState` 위치 복원, 조각 클릭 시 `#memoDialog` 오픈 | 랜덤 추출이 빠지고 고정 나열되거나, 무거운 WASM 로딩 잔존, 드래그/탭 오판 |
| `E-5R-07` | `5R-3` | 노트 펼침 화면 `+` 버튼 → 백지 빠른 작성 시트(텍스트+미디어 첨부) 저장 시 현재 콜라주 최상단 랜덤 위치에 새 조각 즉시 추가 + 헤더 `List` 아이콘으로 `S-04` 전체 목록 전환 + `⋯ → 책상 위 메모 가져오기` 및 `노트 삭제`(되돌리기 복원 포함) | 열린 노트가 아닌 `책상 위`로 잘못 저장되거나 노트 화면에서 새 메모 작성이 막힘 |

---

## 6. 금지 사항 체크리스트 (`WP-5R` 전 Step 공통)

- [ ] Cover-Flow 3D 회전/축소 스택, 세로쓰기 표지 제목(`writing-mode: vertical-rl`), `coverPop` 바운스, 400ms+ 슬라이드/흔들기 애니메이션 재도입 금지
- [ ] 순백(`#fff`), 구 웜 베이지(`#f0eeea`), 나무 질감, 구식 링크 파랑, 좌측 `≥2px` 색 띠(`DR-11`, `G10`), 허용 외 곡률(`4~16px`) 사용 금지
- [ ] 노트 펼침 화면에 모든 카드 똑같은 폭 + 상단 중앙 스카치테이프(`.scrap-tape`) 일률 반복 + `DRAG TO ARRANGE` 보드 문구 방치 금지
- [ ] 기존 `WP-1`·`WP-4` 격리 보존 파일(`BookCollageScene.tsx`, `useBookCollage.web.ts`, `collageText.web.ts`, `desk/preview/*`)을 `WP-5R`에서 임의 삭제 금지 (`WP-9-1` 출시 전 제거 전까지 보존)
- [ ] 서버(`server/`) 스키마·`/v1` API 계약 임의 변경 금지
