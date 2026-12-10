# WP-2B 구현 명세 — 빠른 작성 개선·설치·공유·노트 표지

> 2026-12-10 · 시니어 1단계(Claude) · 검토안. 기준선은 PR #10·#11 머지 뒤 `main` `3072caf`다. §8의 Q-16·Q-17·Q-18 결정 후 Step별로 착수한다. 이 문서는 명세만 담고 소스·테스트 구현과 빌드·테스트 실행은 하지 않았다.

## 0. 전제와 원천 대조

| ID | 확인한 전제 | 근거 |
| --- | --- | --- |
| P1 | S-01 `#quickInput`은 `textarea`지만 `Enter`를 막고 `requestSubmit()`으로 즉시 저장한다(IME 조합 중 제외). `#quickAttach`는 숨은 `#quickFile`을 열고, 고른 파일은 `captureFiles`가 **파일 1개 = 메모 1개**로 즉시 저장한다(`addFileItem`). 문서 레벨 드롭·붙여넣기도 같은 `captureFiles`를 쓴다. | `app/src/app/index.web.tsx:208-245`, `app/src/features/capture/useCapture.web.ts:42,69-100,122,151`, `app/src/data/notes.ts:437,570` |
| P2 | 저장소는 IndexedDB `collage-notes` v2(`books·items·meta·attachments·files`)다. `TxWrite`에는 행 `put`만 있고 물리 삭제가 없다. 초기 로드는 `files`(blob)를 읽지 않는다. | `app/src/data/localDb.web.ts:5-31,55-60`, `app/src/data/notes.ts:77,108-130` |
| P3 | `Book`에는 요구사항 §6.3 그대로 `coverPreset`·`coverLocalUri`·`coverRemoteKey`가 있다. `coverLocalUri`는 항상 `null`로 생성되고, `BookInput`은 `coverPreset`만 받는다. 프리셋은 `cover-1~8`(base·band·corner 3색 무늬)이다. | `app/src/data/notes.ts:12-25,88,95,296-317,644-680`, `app/src/features/books/books.module.css:1-19`, `docs/requirements.md:476-487` |
| P4 | S-05 `#coverStack`은 CSS `overflow-x:auto`로 기본 가로 스크롤바가 보이고, 선택 카드를 `scrollIntoView`로 맞춘다. 전역 규칙은 가로 레일의 기본 스크롤바를 숨기고 스와이프 + 내부 좌·우 오버레이 원형 `<` `>`(이동 가능한 방향만, 라이트 모드 글래스)로 처리한다. | `app/src/features/books/books.module.css:108-135`, `app/src/features/books/BookSheet.web.tsx:59-67`, 전역 `CLAUDE.md` 프론트 UI 공통 규칙 |
| P5 | 서비스 워커는 17줄 런타임 캐시(`messy-room-v1`, 레거시 이름)이며 precache·버전 교체·오래된 캐시 삭제가 없다. 오프라인 내비게이션은 `caches.match(req)`로 쿼리까지 비교해 `/?url=…` 공유 진입은 캐시를 못 찾고 `/`로 떨어진다. `skipWaiting`+`clients.claim`이라 새 버전이 열린 탭의 지연 청크를 바꿀 수 있다. | `app/public/sw.js:1-17` |
| P6 | 등록은 `location.hostname !== 'localhost'`일 때만 한다. 그래서 Docker 8081(`localhost`) E2E에서는 서비스 워커가 없다. 매니페스트는 `share_target`(GET `/`, `title·text·url`)를 이미 선언한다. 이름은 레거시 `어질러진 방`이다. | `app/src/pwa.web.ts:1-13`, `app/public/manifest.webmanifest:1-16` |
| P7 | 홈은 `url`이 있으면 그것을, 없으면 `title`+`text`를 초안에 채우고, 소비 뒤 `router.setParams`로 주소에서 지운다(WP-2-1 D14: 자동 저장 없이 미리 채우기). | `app/src/app/index.web.tsx:44-53,84-89,130-135` |
| P8 | 웹 빌드는 `expo export --platform web` → `app/dist`(`index.html`, `_expo/static/...`, `canvaskit.wasm`, `sw.js`)이며 Docker는 `dist/`를 nginx로 그대로 서빙한다. 빌드 산출물 목록을 서비스 워커에 넣는 단계는 없다. | `app/package.json:42`, `app/Dockerfile:1-4` |
| P9 | 요구사항: FR-CAP-01(Enter 저장·200ms·포커스 유지), FR-CAP-04(포커스 시 클립보드 URL 제안·같은 URL 1회·권한 없으면 조용히 생략), FR-CAP-08(매니페스트·서비스 워커·오프라인 S-01·Share Target URL/텍스트), FR-BOOK-01·02(기본 표지 또는 사용자 이미지, 업로드 이미지는 3:4로 자름, 세로 제목). WP-2 관문 여정은 "오프라인에서 노트 생성→메모 저장→태그 필터→편집→새로고침 유지"다. | `docs/requirements.md:207-214,259-260,643` |

원천 우선순위는 사용자 최신 피드백(WP-2-3 결과 §5 a~d) → 확정 시안(S-01 B·S-05 C)·요구사항 → 현재 코드다. S-01·S-05는 이미 로컬 구현된 화면이므로 이번 UI 개선은 별도 HTML 시안 없이 로컬 환경에서 반영·조작해 확인한다(`CLAUDE.md` 시안 규칙). 새 화면 요소 중 사용자에게 처음 보이는 것(클립보드 제안 줄)은 Q-18에서 묻는다.

## 1. Step 분할 (Q-16·Q-17)

원래 Q-12는 WP-2B를 "설치·공유·표지 이미지 1 Step(구현 7파일·350~450줄)"으로 잡았다. 이후 a·b(S-05 개선)와 c·d(S-01 빠른 작성)가 들어오면서 사용자 여정이 셋으로 갈렸다. 서로 다른 여정이고, 각 범위가 상한(테스트 포함 7파일·700줄) 근처라 한 Step으로 합치면 상한을 넘는다. 협업 §1.2의 권장 상한(대기능당 3 Step) 안에서 다음과 같이 나눈다.

| Step | 여정 | FR·피드백 | 핵심 파일(예상) | 예상 diff | 담당 추천 |
| --- | --- | --- | --- | --- | --- |
| **WP-2B-1** 빠른 작성(첨부+설명·완료 버튼) | S-01에서 사진을 고르고 설명을 여러 줄로 쓴 뒤 `완료` 한 번에 메모 1개로 저장 | FR-CAP-01 개정, c·d (`PEND-05`) | `index.web.tsx`, `home.module.css`, `notes.ts`, `useCapture.web.ts`, `notes.test.ts`, `home.spec.js`·`capture.spec.js`(기존 단언 갱신) | 480~620줄 / 7파일 | [시니어] 예·예·예(홈 셀렉터 변경·다중 파일 원자 저장·이중 제출 경합) |
| **WP-2B-2** 설치·오프라인·공유·클립보드 | 앱을 설치하고, 오프라인에서 열어 메모를 쓰고, 다른 앱에서 공유한 링크를 받아 저장 | FR-CAP-08, FR-CAP-04 | `public/sw.js`(템플릿), `scripts/build-sw.mjs`(신규), `package.json`, `pwa.web.ts`, `manifest.webmanifest`, `index.web.tsx`, `features/capture/useClipboardSuggest.web.ts`(신규), `pwa.spec.js`(신규) | 520~680줄 / 8파일 | [시니어] 아니오·예·예(버전 전환·오프라인 캐시 경합) |
| **WP-2B-3** 노트 표지(단색·기본·이미지) | S-05에서 표지 종류를 고르고 내 사진을 3:4로 넣어 저장, 책장에서 그 표지로 다시 찾기 | FR-BOOK-01·02 완료, a·b | `BookSheet.web.tsx`, `books.module.css`, `notes.ts`, `localDb.web.ts`, `media.web.ts`, `index.web.tsx`(책장 표지 렌더), `notes.test.ts`, `book-sheet.spec.js` | 560~700줄 / 8파일 | [시니어] 아니오·예·예(표지 blob 교체 원자성) |

- **순서(추천):** 2B-1 → 2B-2 → 2B-3. 공유·클립보드로 들어온 값은 S-01 초안으로 들어가므로, 초안의 저장 계약(완료 버튼·첨부 목록)을 먼저 바꿔야 2B-2의 공유 E2E를 한 번만 쓴다. 2B-3은 앞 두 Step과 파일이 `notes.ts`·`index.web.tsx`만 겹치고 여정이 독립이라 마지막에 둔다(병행 금지: 같은 파일을 두 줄에서 동시에 고치지 않는다).
- **크기 판정:** 2B-1은 상한 안. 2B-2·2B-3은 줄 수는 상한 안이지만 **파일 수가 8개로 상한을 1개 넘는다.** 아래 ①을 빼면 각각 7파일이 된다(2B-2는 `useClipboardSuggest.web.ts`, 2B-3은 `localDb.web.ts`가 빠짐). 상한 초과를 그대로 승인할지, ①을 미리 빼고 시작할지는 Q-16에서 함께 정한다.
- **상한 초과 시 빼는 순서(빼면 진행 파일에 적고 계획 대기 목록으로 넘긴다):**
  - 2B-1: ① 입력창 안 파일 붙여넣기를 초안에 붙이는 동작(§2.3 D-C4) → 기존 즉시 수집 유지
  - 2B-2: ① 클립보드 제안 FR-CAP-04 → `PEND-08`(신규)로 분리 ② 매니페스트 이름 교체
  - 2B-3: ① 이전 표지 blob 즉시 삭제(§4.3 D-B5) → `PEND-07` 무참조 blob 정리로 넘김(그때까지 고아 blob 허용)
- **이번 WP-2B 밖:** `PEND-06`(S-02 미디어 편집·재생), `PEND-07`(메모 삭제·복구·30일 정리). 둘은 WP-2 관문 전에 별도 순서 결정이 필요하다(§8 Q-19).

## 2. WP-2B-1 — S-01 빠른 작성(c·d)

### 2.1 동작 계약

| ID | 계약 | 근거 |
| --- | --- | --- |
| D-C1 | `Enter`는 개행이다(IME 조합 포함 브라우저 기본 동작). 저장은 입력 박스 오른쪽 아래 **`완료` 원형 버튼**(44×44, 체크 선형 아이콘, `aria-label="완료"`)과 `Ctrl/⌘+Enter`. `enterKeyHint`는 `enter`로 바꾼다. | 피드백 d, 결정 D-04("완료 원형 버튼만 원형"), S-14 |
| D-C2 | 초안이 비었고 첨부도 0개면 `완료`는 `disabled`. 저장 중에는 `aria-busy`·버튼 안 처리 중 표시, 두 번째 누름·단축키는 무시(이중 제출 1건). 저장 중에 이어 친 글자는 보존해 다음 초안으로 남긴다(제출 시점 스냅샷만 저장). | S-14, 피드백 d |
| D-C3 | `#quickAttach`로 고른 파일은 **즉시 저장하지 않고** 입력 박스 위 `#quickAttachments` 목록(가로 썸네일 칩, 각 칩에 44×44 `제거`)에 쌓는다. 설명은 그 아래 `#quickInput`. 파일 선택 취소는 목록을 바꾸지 않는다. 목록은 메모리에만 두고 새로고침하면 사라진다(입력 초안과 동일). | 피드백 c, WP-2-4 명세 §1 c |
| D-C4 | 입력창에 포커스가 있을 때의 파일 붙여넣기는 초안 목록에 붙인다. 창 드롭과 입력창 밖 붙여넣기는 기존처럼 즉시 수집(파일 1개 = 메모 1개)한다. 텍스트 드롭(D20)도 기존 경로 유지. | WP-2-4 명세 §1 c("창 드롭과 바깥 붙여넣기의 즉시 수집은 기존 경로 유지") |
| D-C5 | 첨부는 Q-04 A를 따른다: 파일 + 본문 안 명시 링크 합계 10개, 파일 크기·MIME 상한은 WP-2-3 `capture.ts` 검증을 재사용. 11번째 선택분은 목록에 넣지 않고 기존 토스트 문구로 알린다. | Q-04, FR-CAP-05·06 |
| D-C6 | 저장 성공: 목록 맨 위에 새 메모 1개, 초안·첨부 목록 비움, `#quickInput` 포커스 유지, 미디어 후처리(`applyMedia`)는 파일별로 기존과 같이 트랜잭션 밖에서 이어진다. 실패: 초안·첨부 목록 그대로, `#quickError`에 원인 글자(S-16). | FR-CAP-01, S-16, 불변식 1 |
| D-C7 | 전체 화면 확장(`#quickExpand`)은 이번에도 텍스트만 넘긴다. 첨부가 1개 이상이면 확장 버튼을 `disabled`로 두고 툴팁 대신 `aria-describedby`로 "첨부가 있으면 여기서 저장해 주세요"를 연결한다. (S-02 첨부 편집은 `PEND-06`.) | 원칙 "동작하는 Step에서 노출", WP-2-4 Q-15 |

### 2.2 FR-CAP-01 개정안(승인 대상 — Q-17)

> **FR-CAP-01** S-01 빠른 작성 입력창에서 텍스트를 여러 줄로 입력하고 `완료` 버튼(또는 `Ctrl/⌘+Enter`)으로 저장한다. 수용 기준: 앱 로드 완료 후 입력창 포커스까지 탭 1회 이하. **`완료`를 누른 뒤** 200ms 안에 목록 맨 위에 행이 나타난다. 입력창은 비워지고 포커스를 유지한다. `Enter`는 개행이다.

반영 위치: `docs/requirements.md` §4 FR-CAP-01 행(2B-1 구현 PR에서 함께 수정). 기존 E2E `E-01·03·04`의 `press('Enter')` 저장 단언은 `완료` 클릭으로 바꾸고, `Enter`가 개행임을 새로 단언한다(단언 완화 아님 — 계약 변경).

### 2.3 저장소 계약

```ts
// app/src/data/notes.ts — NotesRepo에 1개 추가(Q-17 승인 대상)
addQuickItem(input: { content: string; files: readonly File[]; bookId?: string }): Promise<{
  item: Item;
  attachments: Attachment[];   // files 순서와 같다
}>;
```

- 한 트랜잭션(`books·items·attachments·files`)에서 대상 노트 활성 확인 → 메모 1행 + `Attachment` N행 + 원본 blob N개를 쓴다. 하나라도 실패하면 전부 쓰지 않는다(부분 커밋 금지).
- 본문 구성: 파일 토큰 `![[attachmentId]]`을 **본문 맨 앞**에 선택 순서대로 줄바꿈으로 놓고, 그 아래 설명 텍스트. 이는 S-02의 기존 토큰 보존 규칙(WP-2-4)과 호환된다.
- 유형 결정: 기존 규칙 "첫 유효 블록" 그대로 → 첫 파일의 종류(`image/video/audio`). 파일 0개면 `addTextItem`과 같은 결과(단독 URL 판정 포함).
- 표시 제목: 설명 첫 줄(최대 `LIMITS.itemTitle`), 설명이 없으면 첫 파일 이름. 기존 `normalizeItemTitle` 재사용.
- 썸네일: 첫 파일의 후처리 결과만 메모 썸네일로 쓴다(나머지 파일은 `Attachment` 메타만). `thumbnailSource=user`·`typeLocked`는 덮어쓰지 않는다(불변식 7).
- 오류: 기존 `NotesError`(`quota`·`book_unavailable`·`empty`·`invalid`) 재사용, 새 코드 없음.
- 파일이 0개인 기존 경로(`addTextItem`)·드롭/바깥 붙여넣기(`addFileItem`)는 그대로 둔다.

### 2.4 표적 검증(완료 기준)

| ID | 확인 | 종류 |
| --- | --- | --- |
| U-32 | `addQuickItem` 파일 3개+설명 → 메모 1·첨부 3·blob 3, 토큰 순서 = 선택 순서, 유형 = 첫 파일 | 단위 |
| U-33 | blob 쓰기 중 `QuotaExceededError` → 메모·첨부·blob 0건(원자성), `quota` 오류 | 단위 |
| U-34 | 비활성(삭제된) 노트 대상 → `book_unavailable`, 쓰기 0건 | 단위 |
| E-26 | `Enter`는 개행, `완료` 클릭 후 200ms 내 목록 맨 위 행, 입력 비움·포커스 유지 | E2E |
| E-27 | 클립으로 2개 선택 → 칩 2개, 하나 제거 → 1개, 설명 입력 후 `완료` → 메모 1개(썸네일 있음), 새로고침 후 유지 | E2E |
| E-28 | `완료` 연타 → 메모 1개, 저장 중 이어 친 글자 보존 | E2E |
| E-29 | 창 드롭 파일 2개 → 메모 2개(기존 즉시 수집 회귀) | E2E |
| E-30 | 저장 실패(쿼터 모의) → 초안·칩 유지, 오류 글자 표시 | E2E |

기존 `home.spec.js`·`capture.spec.js`·`book-sheet.spec.js`의 `Enter` 저장 단언은 `완료` 클릭으로 갱신한다. 배치 약속: `#quickAttachments`는 `pane:left,right` 그룹, `완료`는 `tools-right:right`(신규)로 `test/e2e/layout/home.spec.js`에 먼저 실패 단언을 넣는다(`.team_docs/프론트_정렬규격.md`).

## 3. WP-2B-2 — 설치·오프라인·공유·클립보드

### 3.1 서비스 워커·빌드

| ID | 계약 | 이유 |
| --- | --- | --- |
| D-P1 | 등록 조건을 `localhost` 제외 → **프로덕션 빌드에서만 등록**(`process.env.NODE_ENV === 'production'`)으로 바꾼다. `expo start` 개발 서버에서는 등록하지 않는다. Docker 8081(export 산출물)에서는 등록되어 E2E로 실제 제어(`navigator.serviceWorker.controller`)를 확인할 수 있다. | P6. 개발 중 오래된 번들 캐시 방지 + 검증 가능성 |
| D-P2 | `scripts/build-sw.mjs`를 `export:web` 뒤에 실행(`"export:web": "expo export --platform web && node scripts/build-sw.mjs"`)해 `dist/sw.js`를 생성한다. 입력은 `public/sw.js` 템플릿, 치환값은 `BUILD_ID`(산출물 해시)와 **앱 셸 precache 목록**: `/`(index.html), `manifest.webmanifest`, `icon-512.png`, `favicon.ico`, 홈 초기 진입 JS·CSS(`dist/_expo/static/**`의 엔트리·홈 청크). | P5·P8. 오프라인 첫 진입 보장 |
| D-P3 | precache에서 **`canvaskit.wasm`과 S-03 지연 청크(Skia·matter.js)는 제외**한다. WP-2 관문 오프라인 여정(S-01·S-02·S-05)에 필요 없고 NFR-02·불변식 6의 초기 부담을 늘리지 않는다. 런타임에 한 번 받은 것은 런타임 캐시에 남는다. | 불변식 6, NFR-02 |
| D-P4 | 캐시 전략: 내비게이션 = 네트워크 우선 3초 타임아웃 → 실패 시 precache `/`를 **`ignoreSearch: true`**로 반환(오프라인 `/?url=` 공유 진입 대응). `/_expo/static/` 해시 자산 = 캐시 우선. 그 밖 같은 출처 GET = 네트워크 우선 + 런타임 캐시. 다른 출처·`/v1` API는 가로채지 않는다. | P5, 불변식 2(비밀·API 응답 캐시 금지) |
| D-P5 | 버전 전환: `skipWaiting`·`clients.claim` 자동 호출을 **없앤다**. 새 버전은 열린 탭이 모두 닫힌 뒤 다음 실행에 활성화되고, `activate`에서 `dontcleanmydesk-shell-<BUILD_ID>`가 아닌 이전 캐시(레거시 `messy-room-v1` 포함)를 지운다. 새 버전 알림 UI는 두지 않는다(기본값(AI), S-12). | P5. 열린 탭의 지연 청크 해시 불일치 방지 |
| D-P6 | 매니페스트 `name`·`short_name`·`description`을 현재 서비스 이름으로 교체하고(문구는 2B-2 착수 때 사용자 확인 — 핵심 문구), `start_url`은 `/`, `id`는 `/`로 고정한다. `share_target`은 현행 GET `title·text·url` 유지(파일 공유 POST는 FR 밖). | P6, 핵심 문구는 묻기 |

### 3.2 공유 수신(Share Target)

| ID | 계약 |
| --- | --- |
| D-S1 | 현행 D14 유지: 공유 값은 **자동 저장하지 않고 초안에 채운다**. 사용자는 2B-1의 `완료`로 저장한다. `url`이 있으면 `url`만, 없으면 `title`·`text`를 줄바꿈으로 잇는다(P7 그대로). |
| D-S2 | 초안에 이미 글이나 첨부가 있으면 덮지 않고 본문 끝에 줄바꿈 후 덧붙인다(첨부 목록 유지). 같은 공유 값이 다시 들어와(새로고침 등) 이미 초안 끝에 있으면 다시 붙이지 않는다. |
| D-S3 | 소비 뒤 주소에서 공유 파라미터를 지운다(현행 `router.setParams` 유지) — 새로고침·뒤로가기로 재주입되지 않는다. |
| D-S4 | 오프라인에서 공유를 받아도 D-P4로 S-01이 열리고 초안 채우기·저장이 로컬에서 끝난다. |

### 3.3 클립보드 URL 제안(FR-CAP-04) — 방식은 Q-18

| ID | 계약(추천안 기준) |
| --- | --- |
| D-K1 | 확인 시점: `window` `focus`와 `visibilitychange`(visible). 같은 포커스 안에서 1회. S-02·S-05가 열려 있으면 확인하지 않는다. |
| D-K2 | 권한: `navigator.permissions.query({ name: 'clipboard-read' })`가 `granted`일 때만 `navigator.clipboard.readText()`를 부른다. 질의 미지원·`prompt`·`denied`·예외는 조용히 생략(권한 창을 앱이 먼저 띄우지 않는다). |
| D-K3 | 대상: 텍스트 전체가 `http(s)` URL 하나(앞뒤 공백 제거)일 때만. 이미 활성 메모의 `sourceUrl`과 같거나, 이전에 제안한 URL이면 생략. 제안 이력은 `meta` store `clipboardSuggested`(최근 50개, URL 문자열의 SHA-256 앞 16자)로 기기에 남긴다(클립보드 원문을 저장하지 않음). |
| D-K4 | 표시: `#quickPane` 위 한 줄 `#clipSuggest`(`role="status"`): "복사한 링크를 저장할까요?" + 링크 도메인 + `저장` 버튼 + 닫기(44×44). `저장` → 즉시 URL 메모 저장(`addTextItem`, 기존 단독 URL 분류). 닫기·저장·다른 URL 제안 시 사라지고, 어느 경우든 그 URL은 다시 제안하지 않는다. |

### 3.4 표적 검증(완료 기준)

Docker 8081은 `localhost`라 보안 컨텍스트로 인정되어 서비스 워커·클립보드 권한을 Playwright Chromium에서 검증할 수 있다. 기존 WP-2-1~2-4의 Docker evidence(서비스 워커 미등록 상태)는 PWA 증거로 쓰지 않는다.

| ID | 확인 | 종류 |
| --- | --- | --- |
| U-35 | `build-sw.mjs`가 만든 precache 목록에 index·엔트리 JS 포함, `canvaskit.wasm`·Skia 청크 미포함 | 단위(node --test) |
| E-31 | 첫 방문 뒤 `navigator.serviceWorker.controller` 존재, `context.setOffline(true)` 후 새로고침 → S-01 열림·메모 저장·태그 필터·S-02 편집·새로고침 유지(관문 여정 선행 확인) | E2E `pwa.spec.js` |
| E-32 | 오프라인에서 `/?url=https://example.com/a` 진입 → 초안에 URL, 주소에서 파라미터 제거, `완료` → URL 메모 | E2E |
| E-33 | 초안에 글이 있는 상태에서 공유 진입 → 덧붙임(덮어쓰기 없음) | E2E |
| E-34 | 새 빌드 배포 뒤 열린 탭은 이전 버전 유지, 탭을 닫고 다시 열면 새 `BUILD_ID` 캐시만 남음(레거시 캐시 삭제) | E2E |
| E-35 | `clipboard-read` 권한 부여 + URL 복사 → 포커스 시 `#clipSuggest` 1회, `저장` → 메모, 같은 URL 재포커스 시 미표시. 권한 미부여 → 미표시·오류 없음 | E2E |
| W1-04 | 홈 초기 JS gzip ≤ 500KB·`skia` 미포함 유지(서비스 워커 등록 코드 추가 후) | 기존 E2E |

실기기(Android Chrome 설치·공유 시트, iOS Safari 홈 화면 추가)는 Windows 환경에서 미실행 가능 — 결과 파일에 미확인으로 남긴다.

## 4. WP-2B-3 — 노트 표지(a·b·FR-BOOK-02)

### 4.1 화면 계약

| ID | 계약 | 근거 |
| --- | --- | --- |
| D-B1 | 큰 3:4 미리보기 위에 `단색 / 기본 / 이미지` 세그먼트(직각 0px, `role="radiogroup"`, 선택 `--ink` 바탕·`--accent-ink` 글자, 미선택 `--surface2` 바탕·1px `--line`). 기본 선택: 새 노트 `기본`, 편집은 현재 표지 종류. | 피드백 a(사용자 지정 값), D-04 |
| D-B2 | `기본`: 현행 8종 프리셋 Cover-Flow 스택(S-05 C 확정) 그대로. `단색`: 같은 스택 컴포넌트에 단색 8종(Q-10 저채도 8색 중 각 프리셋의 base 색, 무늬 없음). `이미지`: 스택 대신 큰 미리보기 자리에 이미지(없으면 점선 없는 `--surface2` 3:4 칸 + `이미지 고르기` 버튼), 고른 뒤에는 미리보기 아래 `다른 이미지` 텍스트 버튼. | 피드백 a, Q-10, S-18(빈 상태에 첫 행동 하나) |
| D-B3 | `#coverStack`: 기본 가로 스크롤바 숨김(`scrollbar-width:none`, `::-webkit-scrollbar{display:none}`), 터치/트랙패드 스와이프, 스택 내부 좌·우 끝 오버레이 원형 `<` `>`(이동 가능한 방향만, 라이트 모드 반투명 글래스, 44×44). 버튼은 선택을 이전/다음 표지로 옮긴다. 좌·우 화살표 키도 같은 동작. 카드 정렬 `align-items:flex-start`. 30% 겹침·`z = 20 - |i - selected|`·축소 모션(`prefers-reduced-motion`이면 즉시)은 유지. | 피드백 b, 전역 프론트 UI 규칙, S-05 C |
| D-B4 | `시기 설명 (선택)`은 시트 맨 아래 1px 구분선 아래로 옮기고, 왼쪽 라벨 + 오른쪽 `+ 시기 설명` 접힘 토글(`aria-expanded`). 값이 있으면 열린 채 시작하고, 접어도 값은 유지·저장된다. | 피드백 a, S-26 |

### 4.2 데이터 계약(Q-16 승인 대상)

| 표지 종류 | `coverPreset` | `coverLocalUri` | 비고 |
| --- | --- | --- | --- |
| 기본 | `cover-1`~`cover-8` | `null` | 현행. 기존 행은 모두 `기본`으로 읽힌다(이관 없음) |
| 단색 | `solid-1`~`solid-8`(신규 ID) | `null` | `COVER_PRESET_IDS`와 별도 `SOLID_COVER_IDS`. 렌더는 base 색 단일 면 + 세로 제목 |
| 이미지 | 직전 기본/단색 ID 유지(대체 표지) | `idb-file:cover:<bookId>:<uuidv7>` (`FILE_URI_PREFIX` + `files` store 키 `cover:<bookId>:<uuidv7>`) | 요구사항 §6.3 "사용자 이미지가 있으면 `coverPreset` 무시". 이미지 읽기 실패 시 `coverPreset`으로 그린다 |

- **스키마 변경 없음:** 새 필드·새 store 없이 기존 `coverPreset`·`coverLocalUri`만 쓴다. IndexedDB 버전은 v2 유지. `coverRemoteKey`는 동기화(WP-6 이후)까지 `null`.
- **`BookInput` 확장(공개 계약 변경):** `{ name; period?; coverPreset?; coverImage?: Blob | null }`. `coverImage`가 `Blob`이면 새 이미지로 교체, `null`이면 이미지 제거(단색/기본으로 전환), 생략이면 유지. `coverPreset`은 `cover-*`·`solid-*`만 허용하고 그 밖은 기존 `invalid`(`cover_invalid`).
- **이미지 처리(불변식 1·8):** S-05에서 이미지 선택 즉시 `media.web.ts`의 신규 `cropCover(file): Promise<Blob>`가 **가운데 기준 3:4 자동 자르기** + 긴 변 1200px 축소 + WebP(미지원 시 JPEG, WP-2-3 D15)로 만든다. 저장 버튼 전까지 메모리에만 두고 시트를 닫으면 버린다. 위치 조정 UI는 두지 않는다(Q-16-c). 허용 MIME `image/*`, 원본 20MB 상한(WP-2-3 이미지 상한 재사용).
- **URI 규칙:** 메모 썸네일과 같이 `coverLocalUri`에는 `FILE_URI_PREFIX`(`idb-file:`)를 붙인 값을 저장하고, `files` store에는 접두를 뗀 키로 저장한다. `notes.readFile`은 접두가 없으면 `null`을 반환하므로(`app/src/data/notes.ts:57,639-642`) 접두를 빼면 이미지가 항상 대체 표지로 그려진다.
- **책장 렌더:** 홈 책장·S-05 미리보기 모두 `coverLocalUri`가 있으면 `useFileUrl`로 이미지를 `object-fit:cover` 3:4에 그리고 세로 제목을 그 위에 둔다(그림자는 Q-10 차콜 2단 그대로).

### 4.3 표지 blob 수명주기

| ID | 계약 |
| --- | --- |
| D-B5 | 이미지 교체·이미지 제거 저장 시 **같은 트랜잭션에서** 새 blob 쓰기 + `books` 행 갱신 + 이전 표지 blob 물리 삭제. 이를 위해 내부 인터페이스 `TxWrite`에 `deleteFiles?: string[]`를 추가하고 `localDb.web.ts`가 `files` store `delete`로 처리한다. 삭제 대상은 그 노트의 이전 `coverLocalUri`에서 `idb-file:` 접두를 뗀 `files` 키 하나로 한정하고, 그 키가 `cover:<bookId>:`로 시작하는지 검증한다(접두가 없거나 형식이 다르면 삭제하지 않는다). |
| D-B6 | 노트 삭제(소프트 삭제)는 표지 blob을 지우지 않는다 — 30일 복구 기간 보호. 영구 정리는 `PEND-07`에서 메모 첨부와 함께 처리한다. |
| D-B7 | 저장 실패(쿼터 등) 시 이전 표지·행 그대로, 시트는 고른 이미지·이름을 유지하고 기존 `writeMessage` 문구를 쓴다. |

### 4.4 표적 검증(완료 기준)

| ID | 확인 | 종류 |
| --- | --- | --- |
| U-36 | `createBook({coverImage})` → `coverLocalUri`가 `idb-file:cover:<bookId>:` 형식이고 `notes.readFile(coverLocalUri)`가 blob을 돌려줌, `coverPreset`은 대체 표지로 유지 | 단위 |
| U-37 | 이미지 교체 → 새 blob 있음·이전 blob 없음, 한 트랜잭션. 쓰기 실패 주입 → 이전 blob·행 그대로 | 단위 |
| U-38 | `solid-3` 저장·재읽기, `cover-9`·`solid-0` → `cover_invalid` | 단위 |
| U-39 | 기존 v2 행(`cover-*`, `coverLocalUri=null`)은 `기본`으로 읽힘(이관 없음) | 단위 |
| E-36 | S-05에서 `단색 / 기본 / 이미지` 전환, 이미지 선택 → 3:4 미리보기, 저장 → 책장 표지 이미지, 새로고침 후 유지, 편집 재열기 시 `이미지` 선택 상태 | E2E |
| E-37 | `#coverStack` 4폭 모두 가로 스크롤바 없음, 첫 표지에서 `<` 없음·마지막에서 `>` 없음, `>` 클릭/오른쪽 화살표 → 다음 표지 선택 | E2E |
| E-38 | `시기 설명` 토글 열고 닫아도 값 유지·저장, 값 있는 노트 편집 시 열린 채 시작 | E2E |

## 5. 공통 불변식 대조

| 불변식 | 이번 범위에서 지킬 것 |
| --- | --- |
| 1 트랜잭션 밖 외부 I/O | 이미지 자르기·미디어 후처리는 트랜잭션 전/후. 트랜잭션 안에서는 이미 만든 Blob을 `put`만 한다 |
| 2 데이터 격리·비밀 | 서비스 워커는 같은 출처 정적 자산만 캐시, `/v1`·다른 출처 미가로챔. 클립보드 원문 미저장(해시만) |
| 4 디자인 토큰 | 세그먼트·칩·`완료`·`<` `>` 글래스는 토큰 색만. 44px 터치, 대비 4.5:1 |
| 5 플랫폼 경계 | `navigator.clipboard`·`serviceWorker`·`permissions`는 `*.web.ts`(`pwa.web.ts`, `useClipboardSuggest.web.ts`) 안에서만 |
| 6 초기 번들 | 서비스 워커 precache에 Skia·CanvasKit·matter.js 제외, W1-04 유지 |
| 7 소프트 삭제·순수 데이터 | 노트 소프트 삭제 시 표지 blob 보존, `thumbnailSource=user`·`typeLocked` 보존 |
| 10 비목표 | 공유 피드·소셜 없음. Share Target은 수신만 |

## 6. 담당·Git 처리

- 세 Step 모두 [시니어] 직접 구현 추천(§1 표 ①②③). 시니어는 핵심 구현 + 표적 테스트 1~2개 + 커밋·`step/WP-2B-<n>` push까지, 전체 회귀·E2E 작성 보강·`main` 대상 PR·CI·결과 파일은 Gemini 주니어 4단계(`.team_docs/문서_운영.md` §6).
- 결과 파일: `개발산출물/결과/WP-2B-1_빠른_작성.md`, `WP-2B-2_설치_공유.md`, `WP-2B-3_노트_표지.md`.
- 각 Step 구현 PR에서 `docs/requirements.md`의 바뀐 FR 행(FR-CAP-01 등)과 `진행_WP-2.md` §3 상태를 함께 맞춘다.
- WP-2B 세 Step이 끝나면 WP-2 관문(교차 모델 적대적 리뷰 + 오프라인 여정 E2E)으로 넘어간다. 관문 여정은 E-31을 확장해 쓴다.

## 7. 미확인(착수 전 공식 문서로 확인)

| 항목 | 확인할 곳 | 영향 |
| --- | --- | --- |
| `clipboard-read` 권한 질의 지원 범위(Chromium/Firefox/Safari)와 Playwright `grantPermissions(['clipboard-read'])` 동작 | MDN `Permissions API`·`Clipboard.readText`, Playwright `BrowserContext.grantPermissions` | D-K2·E-35 |
| Web Share Target GET 수신 지원 브라우저(Android Chrome 설치 PWA) | MDN `share_target`, web.dev Web Share Target | D-S1·실기기 미확인 범위 |
| Expo SDK의 `expo export --platform web` 산출 경로·청크 이름 규칙(엔트리/홈 청크 식별 방법) | Expo 공식 문서 `export`, `app/AGENTS.md` | D-P2·U-35 |
| Playwright에서 서비스 워커 제어·`setOffline` 시 내비게이션 처리 | Playwright `Service Workers`·`BrowserContext.setOffline` | E-31·E-32 |
| `createImageBitmap`/`OffscreenCanvas` WebP 인코딩 Safari 지원 | MDN `HTMLCanvasElement.toBlob` | `cropCover` 대체 포맷 |

## 8. 사용자 결정

| ID | 결정할 것 | 선택지 | 추천 |
| --- | --- | --- | --- |
| **Q-16** | WP-2B Step 재산정과 S-05 표지 데이터 계약 | (a) §1처럼 3 Step(2B-1 빠른 작성 / 2B-2 설치·공유·클립보드 / 2B-3 표지)으로 재산정 (b) Q-12 원안대로 설치·공유·표지만 WP-2B(2 Step), c·d는 `PEND-05`로 별도 | **(a)** — 공유 수신이 S-01 초안 저장 계약에 의존해 함께 순서를 잡아야 재작업이 없다. 2B-2·2B-3의 8파일(상한 +1)은 착수 시 그대로 진행하고, 구현 중 700줄을 넘을 근거가 생기면 §1의 ①을 뺀다 |
| Q-16-b | 단색·이미지 저장 표현 | (A) 기존 필드 재사용: 단색 `solid-1~8` ID, 이미지 `coverLocalUri`+대체 `coverPreset`, 스키마·DB 버전 변경 없음 (B) `coverKind` 필드 추가(요구사항 §6.3 변경) | **(A)** — 요구사항 모델 그대로, 이관 없음 |
| Q-16-c | 사용자 이미지 자르기 | (A) 가운데 기준 3:4 자동 자르기(조정 UI 없음) (B) 위치 조정(드래그) UI | **(A)** — FR-BOOK-02 "3:4로 자른다" 충족, 2B-3 상한 유지. (B)는 필요 시 후속 |
| Q-16-d | 이전 표지 blob 처리 | (A) 교체·제거 저장 트랜잭션에서 즉시 삭제(`TxWrite.deleteFiles` 내부 추가) (B) 남겨 두고 `PEND-07` 정리 때 회수 | **(A)** — 활성 노트의 교체된 표지는 복구 대상이 아니어서 남길 이유가 없다 |
| **Q-17** | S-01 빠른 작성 계약 변경(c·d) | §2 전체: FR-CAP-01 개정(완료 버튼·`Ctrl/⌘+Enter` 저장, Enter 개행), 첨부 초안 목록, `addQuickItem` 원자 저장, 입력창 안 파일 붙여넣기만 초안으로(드롭·바깥 붙여넣기는 즉시 수집 유지), 첨부 있을 때 전체 화면 확장 비활성 | **§2대로 승인** |
| **Q-18** | 클립보드 URL 제안 권한 방식(FR-CAP-04) | (A) 권한이 이미 `granted`일 때만 읽기, 앱이 권한 창을 먼저 띄우지 않음 (B) 포커스 때마다 `readText` 호출(브라우저가 권한 창/붙여넣기 말풍선을 띄움) (C) `⋮`에 "복사한 링크 제안" 켜기 항목을 두고 켤 때 사용자 동작으로 권한 요청, 이후 (A) | **(A)** — 요구사항 "권한 없으면 조용히 생략"과 일치하고 맥락 없는 권한 요청(NN/g)을 피한다. 대신 실제로는 사용자가 사이트 권한을 허용한 Chromium에서만 동작한다는 한계가 있다. 노출을 늘리려면 (C) |
| Q-18-b | 제안 줄 문구·동작 | "복사한 링크를 저장할까요?" + `저장`(즉시 저장) / 닫기 | 이 문구·즉시 저장으로 확정(바꾸면 알려 주세요) |
| **Q-19** | `PEND-06`(S-02 미디어 편집)·`PEND-07`(삭제·복구·30일 정리)의 순서 | (A) WP-2B 뒤·WP-2 관문 전 각각 독립 Step(WP-2C로 묶기) (B) 관문 뒤로 미룸(관문은 현재 범위로 통과 판정) | 이번 세션에서 결정 불필요 — WP-2B-3 착수 전까지 정하면 된다. 추천은 **(A)** (FR-EDT-03~06이 WP-2 완료 기준에 포함) |

결정 뒤 착수 순서: Q-16·Q-17 확정 → 2B-1 구현 승인 → 시니어 0단계(템플릿 §0) 구현·표적 테스트·`step/WP-2B-1` push → 주니어 4단계. Q-18은 2B-2 착수 전까지만 정하면 된다.
