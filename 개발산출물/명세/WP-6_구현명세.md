# WP-6 구현 명세 — 검색·필터 및 노트 속지 프리셋

> **작성:** 2026-12-18, 시니어 1단계(Claude Opus 5.5). 기준선 `main` = `origin/main` = `48c72eb`(PR #31 머지).
> **상태:** 2026-12-18 사용자가 `Q-39`~`Q-41`·`Q-43`·`Q-44`를 확정했다(§2). `Q-42`도 확정했다(`el-all` B, `el-nb` A — §2.1).
> **원천 순서(`H-DOC-06`):** 사용자 확정(`Q-09`·`Q-37`·`Q-38`, 2026-12-15 방향 전환) > [계획](../../계획/상용_서비스_계획.md) `WP-6` > [요구사항](../../docs/requirements.md) > 기존 코드.
> **진행 파일:** [진행_WP-6](../진행_WP-6.md)

## 0. 전제 (직접 열어 확인한 것)

경로는 `app/src/` 기준이다. `index` = `app/index.web.tsx`, `book` = `app/book/[id].web.tsx`, `Spread` = `features/collage/NotebookSpread2D.web.tsx`.

| P# | 전제 | 근거 | 확인 |
| --- | --- | --- | --- |
| P1 | 태그 필터는 전체 메모 모달에만 있고 **태그 1개만** 고른다. 검색과 유형 필터는 없다 | `index:48,55-60`, `features/home/AllMemosDialog.web.tsx:37-41` | 확인 |
| P2 | 노트 화면에는 필터가 없다. 헤더 오른쪽은 보기 전환과 `⋯` 두 개다 | `book:214-217` | 확인 |
| P3 | 속지 3종(`무지/모눈/줄노트`)의 선택·저장·렌더링과 표지 팔레트(단색 8·기본 8·이미지)는 **이미 구현돼 있다**(`WP-5R-1`·`3`) | `data/notes.ts:90-91,100,568`, `features/books/BookSheet.web.tsx:63,109,297-307`, `Spread:146,270`, `collage2d.module.css:109-117` | 확인 |
| P4 | 속지 테스트도 있다: 저장·수정(E-5R-03), 3종 렌더링(E-5R-06), 단위 | `test/e2e/layout/book-sheet.spec.js:108`, `notebook-view.spec.js:116-133`, `data/notes.test.ts:1593` | 확인 |
| P5 | 서버는 `themeId`를 nullable 문자열로 받고 값을 검사하지 않는다 | `server/…/v1/V1SyncModels.kt:54`, `validate()` 145-161행에 `themeId` 없음 | 확인 |
| P6 | `item.type`은 **첫 블록 하나**의 유형이다. 사진+글 메모는 `image`, 유튜브 링크는 `video`다 | `data/notes.ts:805-808,1502`, `data/capture.ts:36-51` | 확인 |
| P7 | 화면 배지는 `type`이 아니라 첨부 종류 + 링크 유무로 만든다. 유튜브 링크는 `type=video`이면서 배지는 `LINK`다 | `index:168-182`, `book:201-205,247-248` | 확인 |
| P8 | 스냅샷의 `items`·`attachments`는 삭제 행을 뺀 값이고, 쓰기·동기화 때만 새 배열이 된다 | `data/notes.ts:708-719` | 확인 |
| P9 | 홈은 60초마다 `setNow`로 다시 그려진다. `items`·`attachments` 참조는 그대로라 `useMemo` 의존성으로 쓸 수 있다 | `index:103-106` | 확인 |
| P10 | `openBookCollage`에 걸러진 `items`를 넘기면 빠진 조각을 `removedAt` 처리하고, 화면이 그 결과를 **자동 저장한다**. 그대로 쓰면 FR-FLT-02가 깨진다 | `features/collage/collageAlgo.ts:185-201`, `Spread:197-201` | 확인 |
| P11 | 조각 위치 저장 경로는 `commit` 하나다. 호출부는 자동 저장·`place`·`shuffle`·`move` 네 곳 | `Spread:187-201,228-263` | 확인 |
| P12 | 떠날 때 `lastVisible`의 조각을 본 것으로 집계한다. 집계는 `seenCount`를 바꿔 `items`를 새 배열로 만든다 | `Spread:203-226`, `data/notes.ts:1070-1090` | 확인 |
| P13 | `OpenBook`은 `사용자:노트` key로 마운트된다. 안에 둔 필터 상태는 노트·계정이 바뀌면 자동으로 비워진다 | `book:302` | 확인 |
| P14 | 기존 E2E가 `role=group` `태그 필터`, 버튼 이름 `#<태그>`, `#allMemoList > li`, `#allMemosDialog`, `#allMemosClose`에 의존한다. **태그가 없으면 `태그 필터` 그룹이 0개**여야 한다 | `memo-editor.spec.js:217-232`, `wp5r-2.spec.js:120-151`, `capture.spec.js:555-557` | 확인 |
| P15 | `IconButton`은 44×44 고정이고 `search` 아이콘이 있다. 오른쪽 꺾쇠와 개수 배지는 없다 | `ui/IconButton.web.tsx:5-38`, `ui/icon.module.css:1-13` | 확인 |
| P16 | 전체 메모 모달은 세로 가운데에 뜨고 높이가 내용에 따라 변한다 | `features/home/home.module.css:185-200` | 확인 |
| P17 | `lastView`는 항상 `'collage'`로 저장되고 읽는 화면이 없다(FR-FLT-05 뒷부분 미구현) | `data/notes.ts:22,772,1570`, `book:84` | 확인 |
| P18 | CI는 E2E를 돌리지 않는다 | 인수인계 메모 §4, `WP-5R_관문.md` §6 | 확인 |
| P19 | 헤드리스가 아닌 실기기에서 한글 조합 중 `input` 이벤트 순서 | — | **미확인**(4단계 뒤 사용자 실기) |

**Pre-flight 5대 관문:** ① 격리·호환: 이미 화면에 있는 본인 데이터만 거른다. 새 API 없음. ② 동시성: 비동기 요청 없음. 위험은 P10(잘못된 저장)과 검색 지연 타이머이며 §4.3·§5.2에서 막는다. ③ 전제: 위 표. ④ 충돌: 열린 PR 0건, 활성 진행 파일은 이 작업뿐. ⑤ 메뉴얼 항목: `Q-40`을 "추가"로 고르지 않는 한 DB·API·저장소 시그니처 변경 **없음**.

### 0.1 원천과 레거시 충돌 (`H-DOC-06`)

| 남아 있는 요소 | 위치 | 처리 |
| --- | --- | --- |
| 침입자(PR-6, FR-FLT-03·04·06, §5.5) | `docs/requirements.md:44,257-264,354-371` | 만들지 않는다. 계획 `WP-6`이 폐기했다 |
| 테마 매니페스트·셰이더·품질 단계·종이 소리(FR-THE-01~06, FR-COL-12) | `docs/requirements.md:253,268-276` | 만들지 않는다. 같은 이유 |
| 구 나무 셰이더·효과음·흔들기 코드 | `desk/shaders.ts`, `desk/layers.tsx`, `fx/sfx*`, `fx/shake*` | `/legacy`·`/desk`에서만 import한다. 새 홈·노트 화면은 쓰지 않는다. `WP-9-1`에서 제거 |
| 구 필터 `matchesFilter`·`Chips` | `desk/filter.ts`, `ui/Chips.tsx`, `app/list.tsx:9` | 레거시 전용. **재사용하지 않는다**(단일 선택, 구 데이터 모델) |
| 요구사항의 구 문장(표지 세로 제목, 어두운 나무 테마 등) | `docs/requirements.md:219,273,511` | 이번 범위 밖. 요구사항 현행화를 별도 문서 작업으로 제안 |

**주의(`WP-9-1` 인계):** `collageAlgo.ts:3`과 `Spread:6`이 격리 대상 `desk/preview/collageLayout.ts`의 순수 함수를 쓴다. 폴더째 지우면 노트 화면이 깨진다.

## 1. Step 분할과 담당

`WP-6-2`의 원래 내용(속지·표지 팔레트)은 P3·P4로 끝나 있다. 남은 차이는 도트 속지 하나이고 예상 60줄 안팎이라 하한(100~150줄) 미만이다. 반대로 필터는 전체 메모와 노트 화면 두 동선이며, 노트 쪽은 저장 경로(P10)를 다룬다. 그래서 개수 2개는 유지하고 경계를 아래처럼 옮긴다(`Q-39`).

| Step | 내용 | 파일(컴포넌트와 그 CSS는 한 묶음) | 예상 diff | 담당 | 판정 ①②③ |
| --- | --- | --- | --- | --- | --- |
| `WP-6-1` | 전체 메모 검색 + 유형·태그 필터. 공용 필터 모듈과 필터 막대를 만든다 | 7묶음 | 450~550줄 | **[시니어]** | 예(P14 DOM·셀렉터 교체) · 예(노트 화면과 부품 공유) · 예(검색 지연) |
| `WP-6-2` | 노트 안(콜라주·목록) 검색·필터. 원래 배치 보존. `Q-40` 승인 시 도트 속지 포함 | 5묶음(도트 포함 시 9) | 350~450줄(도트 +60) | **[시니어]** | 예(헤더·목록 DOM) · 예(공용 막대) · 예(P10~P12 저장·집계 계약) |
| `WP-6 관문` | 대기능 적대적 리뷰(하네스 §5) | — | — | 구현과 다른 회사 모델 | — |

- 두 Step 모두 구현 뒤 게시(커밋·PR·CI/리뷰·결과 파일·전체 회귀)는 주니어 4단계가 맡는다.
- 도트를 승인하면 `WP-6-2`의 파일 수가 상한 7을 넘는다. 하한이 이기므로(협업 설명서 §1.2-2) 따로 떼지 않는다.
- 한 Step으로 합치면 800줄을 넘고 동선이 2개라 나눈다.

## 2. 사용자 결정 항목

**2026-12-18 확정:** `Q-39` 바꾼다 / `Q-40` 도트 속지 추가 안 함 / `Q-41` 메모에 들어 있는 것 기준 / `Q-43` 유지 안 함 / `Q-44` 이번에는 제외. 아래 표는 결정 당시의 질문·추천·이유이며 다섯 건 모두 추천안대로다. `Q-42`는 §2.1에 적는다.

| ID | 질문 | 추천 | 이유 |
| --- | --- | --- | --- |
| `Q-39` | `WP-6-2`를 "노트 안 검색·필터"로 바꿀까? | **바꾼다** | 원래 내용은 구현돼 있다(P3). 승인 뒤 계획 문서 `WP-6` 행을 고친다 |
| `Q-40` | 도트 속지를 추가할까? | **추가하지 않는다** | `Q-37` 확정은 3종이다. `DESIGN.md` §6-5는 도트 바탕이 화이트보드처럼 보였다고 기록했다. 추가하면 `PaperStyle` 계약이 바뀐다 |
| `Q-41` | 유형 필터는 무엇을 기준으로 고를까? | **들어 있는 것 기준**(§3 D3) | `item.type`만 보면 `LINK` 배지가 붙은 유튜브 메모가 `링크`에서 빠진다(P6·P7). FR-FLT-01의 "유형" 해석이라 확인이 필요하다 |
| `Q-42` | 검색·필터를 어디에 어떻게 둘까? | 시안으로 결정 (§2.1) | 새 컨트롤이라 시안이 먼저다 |
| `Q-43` | 노트 필터를 새로고침 뒤에도 유지할까? | **유지하지 않는다** | 표준 `S-07`은 검색어·필터를 URL에 두라고 한다. 다만 주소에 검색어가 남고, 노트는 열 때마다 온전한 콜라주로 시작하는 편이 맞다고 본다. 표준과 달라 확인이 필요하다 |
| `Q-44` | 노트별 마지막 보기(콜라주/목록) 기억을 넣을까? | **이번에는 제외** | `Book`을 쓰면 `updatedAt`이 올라 홈 노트 순서와 동기화에 영향을 준다. 원하면 대기 목록에 올린다 |

### 2.1 시안 (`개발산출물/시안/WP-6_시안.html`)

**2026-12-18 확정(`Q-42`):** `el-all` = **B(머리 돋보기로 검색칸·칩을 펼침)**, `el-nb` = **A(헤더 돋보기)**. 차선 없음. `el-all`은 추천(A)과 다르며, 태그 필터에 누름이 1번 늘어나는 것은 시안 설명에 적혀 있었다.

양식은 `.team_docs/templates/시안.html`이다. 요소마다 후보 3개, 추천 1개, 예외 상태(결과 없음·태그 0개·긴 태그·다크)를 넣는다.

| 요소 | 후보 A (추천) | 후보 B | 후보 C |
| --- | --- | --- | --- |
| `el-all`: 전체 메모의 검색·필터 | 검색칸을 늘 보이고, 아래 한 줄 칩 `전체 · 유형 · #태그` | 머리의 돋보기를 눌러 검색칸을 펼침 | 검색칸 + `필터` 글자 버튼 → 선택 패널 |
| `el-nb`: 노트 화면의 진입 | 헤더 돋보기 아이콘 → 헤더 아래에 같은 막대를 펼침. 적용 중에는 개수 배지 | `⋯` 메뉴의 `검색·필터` 항목 | 내지 머리(`↻ 다른 조각 섞기` 옆)의 글자 버튼 |

- 추천 이유: `el-all`은 찾으러 여는 화면이라 검색이 주 동작이다. `el-nb`는 펼친 노트가 주인공이라 평소에는 아이콘 하나만 남긴다(`frontend-ux.md` §3-4).
- 아래 §3~§7은 **확정안 기준**이다(위 추천 이유는 결정 당시 기록).
- 속지·표지는 구현된 화면이라 시안 대상이 아니다.

## 3. 설계 결정 (D표)

상태가 `기본값(AI)`인 행은 사용자가 바꿀 수 있다.

| D# | 결정 | 근거·상태 |
| --- | --- | --- |
| D1 | 조건 결합: 태그끼리 OR, 유형끼리 OR, 태그·유형·검색어는 서로 AND | FR-FLT-01. 유형 다중 선택은 기본값(AI) |
| D2 | 검색어는 공백으로 나눈 낱말을 **모두** 포함해야 한다. 대상은 제목, 링크 제목(`linkMeta.title`), 본문, `sourceUrl`, 태그(`#태그` 형태). 첨부 토큰 `![[id]]`는 빼고 링크 카드는 주소만 남긴다. 화면에 안 보이는 `linkMeta.description`·`siteName`은 찾지 않는다 | 기본값(AI) |
| D3 | 유형 판정(`Q-41` 추천안): `item.type` + 활성 첨부 종류 + (`sourceUrl` 또는 링크 카드가 있으면 `link`)의 합집합. `글`은 `item.type === 'text'`일 때만 | `Q-41` 확정(2026-12-18) |
| D4 | 비교 전 양쪽을 `normalize('NFC').toLowerCase()` 한다 | macOS 파일 이름은 자모가 분리(NFD)돼 있을 수 있다 |
| D5 | 칩은 누르는 즉시, 검색어는 입력이 150ms 멈추면 적용한다. 검색어를 비우면 즉시 적용한다. `적용` 버튼은 없다 | `S-28`, FR-TAG-04(100ms). 150ms는 기본값(AI) |
| D6 | 유형 칩은 그 범위에 실제로 있는 유형만, 2가지 이상일 때 보인다. 순서는 `글·이미지·동영상·오디오·링크` | 문구는 노트 목록 배지(`book:19`)와 통일. 기본값(AI) |
| D7 | 고른 태그·유형이 범위에서 사라지면 렌더 중에 조건에서 뺀다 | `frontend-state.md` §2, 기존 동작(`index:56`) 유지 |
| D8 | 전체 메모의 조건은 모달을 열 때와 새 메모 저장 때 비운다 | 기존 동작(`index:99,269`) 유지 |
| D9 | 모달 높이를 `min(720px, 100dvh - 32px)`로 고정한다 | P16. 결과가 줄 때 가운데 모달이 줄어 칩이 움직이는 것을 막는다. 기본값(AI) |
| D10 | 칩은 한 줄 가로 스크롤, 스크롤바 숨김, 이동 가능한 쪽에만 `<` `>` 원형 버튼을 겹친다 | 전역 UI 규칙(사용자), `frontend-design.md` §2 |
| D11 | 노트 필터는 **보기만** 바꾼다. 필터 중 이동·섞기는 화면 안 임시 배치에만 반영하고 `commit`을 부르지 않는다 | FR-FLT-02, A-14 |
| D12 | 임시 배치는 지금 보이는 조각 중 맞는 것의 위치를 그대로 두고, 빈 자리를 나머지 맞는 조각에서 가중치로 채운다. 조건이나 폭 구간이 바뀔 때만 다시 만든다. 같은 조건에서 맞는 메모가 늘거나 빠져 자리가 비면 보이던 조각은 두고 빈 자리만 채운다(구현 중 보완, E-6-08b) | P12 때문에 `items` 변화마다 다시 뽑으면 편집을 닫을 때 조각이 바뀐다 |
| D13 | 필터 중 노출은 이탈 집계에 넣지 않는다. 조각을 눌러 연 것은 지금처럼 집계한다(`recordItemSeen`은 `touchedAt`·`seenCount`만 바꾸고 위치는 건드리지 않는다, `data/notes.ts:1067-1095`) | 기본값(AI). 필터로 훑은 것이 가중치를 바꾸지 않게 한다 |
| D14 | 노트에서 새 메모를 저장하거나 파일을 놓으면 필터를 비운다 | D8과 같은 동작(`S-20`). 방금 만든 조각이 숨지 않게 한다 |
| D15 | 막대를 접어도 조건은 남고 돋보기에 개수 배지가 보인다. 콜라주↔목록 전환에도 유지한다 | FR-FLT-01·05 |
| D17 | 전체 메모의 돋보기를 펼치면 검색칸에 포커스한다. 접어도 조건은 남고 배지에 개수가 보인다(D15를 전체 메모에도 적용). 모달을 다시 열면 접힌 상태·조건 없음(D8) | 시안 B, `S-31`, 노트 화면과 같은 동작. 기본값(AI) |
| D16 | Esc는 검색칸에서도 모달을 닫는다. 검색칸은 `type="text"`로 둔다 | `S-03`. `type="search"`는 브라우저가 Esc를 가로채 글자를 지운다 |

## 4. `WP-6-1` — 전체 메모 검색·필터

### 4.1 파일

| 경로 | 구분 | 하는 일 |
| --- | --- | --- |
| `app/src/features/filter/memoFilter.ts` | 신규 | 순수 필터 함수. DOM·React·시계 사용 금지(`H-ARCH-06`) |
| `app/src/features/filter/memoFilter.test.ts` | 신규 | U-6-01~06 |
| `app/src/features/filter/MemoFilterBar.web.tsx` + `filter.module.css` | 신규 | 검색칸·칩 줄·훅 `useMemoFilter` |
| `app/src/features/home/AllMemosDialog.web.tsx` | 수정 | 태그 props 제거, 막대 자리와 빈 결과 추가 |
| `app/src/app/index.web.tsx` + `features/home/home.module.css` | 수정 | `index:48,55-60,99,269,309-315` 교체. `.allFilters` 3줄(210-212행) 삭제, 모달 높이(D9) |
| `app/src/ui/IconButton.web.tsx` | 수정 | `IconName`에 `'forward'`(오른쪽 꺾쇠) 추가 |
| `app/test/e2e/layout/memo-filter.spec.js` | 신규 | E-6-01~05 |

### 4.2 시그니처와 DOM

```ts
// memoFilter.ts
export interface MemoFilter { query: string; types: readonly ItemType[]; tags: readonly string[] }
export interface MemoIndexEntry { item: Item; text: string; kinds: ReadonlySet<ItemType> }
export const EMPTY_FILTER: MemoFilter;
export const MEMO_TYPE_LABELS: readonly { type: ItemType; label: string }[];  // D6 순서·문구
export const filterConfig: { readonly queryDelayMs: 150; readonly queryMaxLength: 80 };
export function memoKinds(item: Item, attachmentKinds: ReadonlySet<ItemType> | undefined): ReadonlySet<ItemType>; // D3
export function buildMemoIndex(items: readonly Item[], attachments: readonly Attachment[]): MemoIndexEntry[];      // D2·D4
export function effectiveFilter(filter: MemoFilter, types: readonly ItemType[], tags: readonly string[]): MemoFilter; // D7
export function matchMemos(index: readonly MemoIndexEntry[], filter: MemoFilter): Item[];  // 입력 순서 유지(최신순)
export function filterCount(filter: MemoFilter): number;  // 유형 수 + 태그 수 + (검색어 있으면 1)
export function filterKey(filter: MemoFilter): string;    // 고른 순서와 무관하게 같은 값

// MemoFilterBar.web.tsx
export interface MemoFilterState {
  filter: MemoFilter;                 // 입력칸에 보이는 값
  types: readonly ItemType[]; tags: readonly string[];  // 고를 수 있는 값. tags는 rankTags 순서
  matched: readonly Item[]; matchedIds: ReadonlySet<string>;
  count: number; key: string;         // 실제 적용된 조건 기준. 조건이 없으면 count 0
  change(next: MemoFilter): void; clear(): void;
}
export function useMemoFilter(items: readonly Item[], attachments: readonly Attachment[]): MemoFilterState;
export default function MemoFilterBar(props: { idPrefix: 'all' | 'nb'; state: MemoFilterState; focusOnMount?: boolean }): JSX.Element;

// AllMemosDialog.web.tsx — tags·activeTag·onFilter 제거, 나머지 유지
{ covered: boolean; filterToggle: ReactNode; filterBar: ReactNode; filtered: boolean; onClearFilter(): void; onClose(): void; children: ReactNode; footer: ReactNode }

// MemoFilterBar.web.tsx — 돋보기 + 개수 배지. WP-6-2 노트 헤더도 같이 쓴다
export function FilterToggle(props: { id: string; barId: string; badgeId: string; open: boolean; count: number;
  disabled?: boolean; group: string; onClick(): void }): JSX.Element;
// 버튼 이름: 조건 없음 `검색·필터` / 있음 `검색·필터, N개 적용`. aria-expanded·aria-controls 부여
```

```text
div.bar#{p}FilterBar [role=search, aria-label="메모 검색·필터"]
├ div.searchRow
│ ├ svg 돋보기 (aria-hidden)
│ ├ input#{p}Search [type=text, inputMode=search, enterKeyHint=search, autoComplete=off, maxLength=80]
│ ├ span#{p}FilterStatus [role=status]          항상 렌더, 조건이 있을 때만 글자
│ └ IconButton#{p}SearchClear close             검색어가 있을 때만
└ div.rail                                      칩이 하나라도 있을 때만
  ├ div.chips (가로 스크롤)
  │ ├ button "전체" [aria-pressed]
  │ ├ div[role=group, aria-label="유형 필터"] > button[aria-pressed]*   D6일 때만
  │ └ div[role=group, aria-label="태그 필터"] > button "#태그"[aria-pressed]*   태그가 있을 때만(P14)
  └ IconButton back / forward                   그 방향으로 더 있을 때만(D10)
```

- 모달 순서: `header.allHeader`(제목 · `#allMemosFilterBtn` 돋보기 + `#allFilterCount` · 닫기) → 펼쳤을 때만 막대(고정) → `div.allBody`(스크롤) → `footer`. 메모가 0개면 돋보기는 `disabled`이고 막대를 그리지 않는다.
- 칩: 높이 44px, `--radius-pill`, 선택 시 `--select-bg` + `--select-line` + 굵은 글자. 기존 `.chip`(`home.module.css:112-130`)과 같은 모양.
- `전체`는 유형·태그만 비운다. 검색어는 검색칸의 X로 지운다.
- 모달을 열 때 포커스는 지금처럼 닫기 버튼이다(돋보기가 헤더의 첫 버튼이 되므로 닫기에 명시해서 준다). 돋보기를 눌러 펼칠 때만 검색칸에 포커스한다(D17).

### 4.3 검색 지연 처리 (`useMemoFilter`)

```text
draft   = change()가 바로 바꾸는 값(입력칸 표시용)
applied = 지연 적용된 검색어
change(next):
  draft = next; 기존 타이머 취소
  next.query.trim() == '' → applied = '' (즉시)
  아니면 150ms 뒤 applied = next.query
clear(): 타이머 취소; draft = EMPTY_FILTER; applied = ''
렌더: types·tags = items에서 계산(useMemo, P9)
      active = effectiveFilter({ ...draft, query: applied }, types, tags)
      matched = matchMemos(index, active)
언마운트: 타이머 취소
```

막아야 할 버그: ① `clear()` 직후 예약된 옛 검색어가 살아나 목록을 다시 거름 ② 비운 뒤 새로 입력할 때 150ms 동안 옛 검색어로 거름 ③ 칩을 눌렀을 때 검색 지연까지 기다림.

### 4.4 문구·상태

| 상태 | 화면 |
| --- | --- |
| 검색칸 | `aria-label="메모 검색"`, placeholder `메모·태그 검색` |
| 지우기 버튼 | label `검색어 지우기`. 누르면 검색칸에 포커스 |
| 이동 버튼 | label `이전 필터 보기` / `다음 필터 보기` |
| 조건 적용 중 | status `N개 찾음` |
| 결과 0개 | `조건에 맞는 메모가 없어요.` + 글자 버튼 `조건 지우기`(`#allFilterClear`). 누르면 `clear()` 후 검색칸(접혀 있으면 돋보기)에 포커스 |
| 메모 0개 | 기존 `아직 쌓인 메모가 없어요.` |
| 편집 뒤 조건에서 벗어난 행 | 목록에서 사라지고 포커스는 닫기 버튼(기존 `index:335-336`) |
| 로딩·실패·비로그인 | 해당 없음. 메모리의 로컬 데이터만 거르며 로그인과 무관하다 |
| 80자 초과 입력 | `maxLength`로 막는다. 정규식 문자(`.*[`)는 글자 그대로 찾는다 |

## 5. `WP-6-2` — 노트 안 검색·필터

### 5.1 파일

| 경로 | 구분 | 하는 일 |
| --- | --- | --- |
| `app/src/app/book/[id].web.tsx` + `features/collage/collage2d.module.css` | 수정 | 돋보기·배지·막대, 목록에 `matched` 적용, D14 |
| `app/src/features/collage/NotebookSpread2D.web.tsx` | 수정 | `filter` prop과 임시 배치 |
| `app/src/features/collage/collageAlgo.ts` | 수정 | `filterBookCollage` 추가. 기존 함수는 고치지 않는다 |
| `app/src/features/collage/collageAlgo.test.ts` | 수정 | U-6-07~09 |
| `app/test/e2e/layout/notebook-view.spec.js` | 수정 | E-6-06~11 추가. 기존 단언은 고치지 않는다 |

`Q-40` 승인 시에만: `data/notes.ts:100,568`에 `'dot'`, `BookSheet.web.tsx:63,109`에 `['dot','도트']`, 같은 파일 304행의 `% 3`과 `2`를 `papers.length` 기준으로, `Spread:146`, `collage2d.module.css`에 `[data-paper='dot']`, 테스트 `data/notes.test.ts`·`book-sheet.spec.js`. DB 버전과 서버는 바꾸지 않는다(P5).

### 5.2 시그니처와 처리 순서

```ts
// collageAlgo.ts — 화면용 값만 만든다. 결과를 저장하지 않는다.
export function filterBookCollage(
  state: CollageState, items: readonly CollageItem[], ids: ReadonlySet<string>,
  size: CanvasSize, now: number, target: number, rng?: Rng,   // 기본 seededRng(dailyBookSeed(bookId, now))
): CollageState;

// NotebookSpread2D — prop 추가
filter: { key: string; ids: ReadonlySet<string> } | null;     // 조건이 없으면 null
onClearFilter: () => void;
```

```text
filterBookCollage:
  matching = activeItems(bookId, items) 중 ids에 있는 것
  kept  = state의 보이는 배치 중 matching에 있는 것, z 순서로 뒤에서 target개 (값 그대로)
  entered = pickWeightedItems(matching − kept, target − kept 수)를 notebookPoint로 빈 자리에 배치
  return { ...state, placements: [...kept, ...entered] }

NotebookSpread2D:
  state = 지금과 같이 전체 items로 계산(변경 금지)                      ← 자동 저장·place()는 계속 이 값만 쓴다
  viewKey = filter && target ? `${filter.key}|${target}` : null
  viewKey가 있고 trial.key와 다르면 렌더 중 setTrial({ key: viewKey, state: filterBookCollage(...) })
  view    = viewKey ? trial.state : state
  visible = view의 보이는 배치 중 byId에 있고 (filter면 ids에도) 있는 것
  move·shuffle: filter면 view를 바꿔 setTrial만, 아니면 기존 commit
    shuffle의 items는 filter면 ids로 거른 목록
  lastVisible 갱신: !hidden && !filter 일 때만(D13)
  filter가 null이 되면 trial을 버리고 state를 그대로 보인다
```

- 필터를 켜기 직전 드래그의 300ms 저장 예약은 취소하지 않는다(원래 배치의 정당한 변경이다).
- `place()`는 필터 중에도 전체 `state`에 얹고 저장한다. 화면은 같은 처리에서 `clear()`를 부른다(D14).
- 실패 표시(`onError`)와 저장 재시도 경로는 바꾸지 않는다.

### 5.3 DOM·문구·상태

| 대상 | 내용 |
| --- | --- |
| 헤더 | `‹ 이름 … [돋보기][보기 전환][⋯]`. `IconButton#nbFilterBtn` icon `search`, `aria-expanded`, `aria-controls="nbFilterBar"` |
| 버튼 이름 | 조건 없음 `검색·필터` / 있음 `검색·필터, N개 적용` |
| 배지 | `span#nbFilterCount`(`aria-hidden`), 조건이 있을 때만 `filterCount` 숫자. `--radius-pill`, 12px, `--ink` 바탕 + `--paper` 글자, 클릭을 가로채지 않음 |
| 막대 | 헤더와 `.stage` 사이의 `MemoFilterBar idPrefix="nb" focusOnMount`. 펼치면 검색칸, 접으면 돋보기로 포커스. 메모 0개면 돋보기 `disabled` |
| 내지 머리 | 필터 중 `M / K IN VIEW · FILTERED`(K = 맞는 조각 수). 평소 `M / N IN VIEW · RANDOM` 유지 |
| 섞기 버튼 | 맞는 조각이 1개 이상일 때만. 문구 유지 |
| 결과 0개 | 콜라주·목록 모두 `조건에 맞는 메모가 없어요.` + `조건 지우기`(`#nbFilterClear`) |
| 빈 노트 | 기존 `EMPTY_NOTEBOOK` 유지 |
| 막대가 열린 채 `⋯` 열기 | 메뉴만 뜨고 막대는 그대로다(막대는 팝오버가 아닌 펼침 영역, `S-26`) |

## 6. 화면 계약·배치 약속

기능 배치와 상호작용은 이 표가 화면 계약을 겸한다(범위상 `화면계약_*.md`를 따로 만들지 않는다).

| 트리거 | 열리는 곳 | 뒤로가기·닫기 | 포커스 | 근거 |
| --- | --- | --- | --- | --- |
| 전체 보기 → 돋보기 | 모달 머리 아래 펼침 | 다시 누르면 접힘(조건 유지). Esc·X는 모달을 닫고 조건을 버린다 | 펼치면 검색칸, 접으면 돋보기 | `S-03` `S-26` `S-28` `S-30` `S-31` |
| 노트 돋보기 | 헤더 아래 펼침 | 다시 누르면 접힘. URL 불변, 뒤로가기는 홈 | 검색칸 ↔ 돋보기 | `S-26` `S-31`, `Q-43` |
| 칩·검색어 | 그 자리 | 다시 누르면 해제 | 유지 | `S-15` `S-28` |
| 조건 지우기 | 그 자리 | — | 검색칸 | `S-18` |

| 화면·상태 | 390 · 768 · 1150 · 1280 배치 | 맞춤 그룹 |
| --- | --- | --- |
| 전체 메모: 접힘·펼침·적용·결과 0 | 단일 열. 펼치면 검색 줄 1행, 칩 줄 1행, 목록만 스크롤 | `allSearch:center-y`(돋보기·입력·상태·X), `allRail:center-y`(칩), 기존 `allHead`·`allRow-<id>` 유지 |
| 노트: 막대 펼침·배지·결과 0 | 단일 열. 막대는 헤더와 같은 최대 폭 1220px | `nbSearch:center-y`, `nbRail:center-y`, 기존 `nbHead`(돋보기 포함)·`pageHead`·`nbListRow-<id>` 유지 |

## 7. 테스트

| 이름 | 준비 → 실행 | 기대 결과 | 잡아야 할 버그 |
| --- | --- | --- | --- |
| U-6-01 | 태그 a, 태그 b, 둘 다 없는 메모. 유형 혼합 | 태그 OR, 유형 OR, 서로 AND. 입력 순서 유지 | 결합 방식 뒤바뀜 |
| U-6-02 | 사진+글, 유튜브 링크, 글 속 링크 카드, 순수 글 | D3 표대로 분류. 유튜브는 `동영상`과 `링크` 모두, 사진+글은 `글`에서 제외 | 배지와 필터 불일치 |
| U-6-03 | NFD 제목, 대문자, `#여행`, 낱말 2개, `.*[` | 정규화·AND·글자 그대로 일치 | NFC 누락, 정규식 오류 |
| U-6-04 | 본문이 `![[<uuid>]]`인 메모를 uuid 일부로 검색. 설명에만 있는 말로 검색 | 0건 | 내부 토큰·안 보이는 값 노출 |
| U-6-05 | 고른 태그·유형이 범위에서 사라짐 | `effectiveFilter`가 빼고 `filterCount` 감소 | 보이지 않는 조건에 갇힘 |
| U-6-06 | 같은 조건을 다른 순서로 선택 | `filterKey` 동일 | 불필요한 재배치 |
| U-6-07 | 보이는 조각 일부만 맞음 | 맞는 조각의 배치 값 동일, 나머지는 target까지 채움, 중복 없음 | 원래 위치 손실 |
| U-6-08 | 같은 입력으로 두 번 호출. 입력 `state` 동결 | 결과 동일, 입력 불변 | 비결정성·원본 변형 |
| U-6-09 | 맞는 조각 0개, 삭제된 메모, 다른 노트의 메모가 ids에 섞임 | 빈 배치 또는 제외 | 격리 누락 |
| E-6-01 | 6개 저장 → 전체 보기(막대 없음) → 돋보기 → 검색 → 지우기. 접었다 펴도 조건 유지·배지 | 걸러짐·`N개 찾음`·전체 복귀 | 검색 미적용 |
| E-6-02 | 태그 2개 + 유형 선택 → `전체` | 결과와 `aria-pressed` 일치 | 단일 선택 잔존 |
| E-6-03 | 검색 직후 150ms 안에 `조건 지우기`·X, 이어서 다른 말 입력 | 옛 검색어로 거른 목록이 한 번도 나오지 않음(`MutationObserver`로 기록) | §4.3의 ①② |
| E-6-04 | 결과 0 → `조건 지우기`(펼침·접힘). 검색칸에서 Esc. 다시 열기 | 안내·포커스 복귀, Esc는 모달 닫힘, 다시 열면 접힘·조건 없음 | 막다른 화면 |
| E-6-05 | 4폭 × 라이트/다크, 태그 12개 | `checkLayout` 실패·경고 0, 이동 버튼 동작, 조건 전후 모달 높이 동일 | 넘침·모달 흔들림 |
| E-6-06 | 12개 노트. 배치 기록 → 필터 → 조각 드래그 → 섞기 → 해제 | IndexedDB `collageStates` 행이 필터 전과 **완전히 같고** 화면 배치도 같음 | P10: 필터 배치 저장 |
| E-6-07 | 필터 → 목록 전환 → 콜라주 | 조건·배지 유지, 목록 수 = K | 보기별 상태 분리 |
| E-6-08 | 필터 중 조각 열기 → 닫기 | 보이는 조각 집합 동일 | P12로 조각이 바뀜 |
| E-6-09 | 필터 중 `+` 저장, 파일 놓기 | 필터 해제, 새 조각이 보이고 새로고침 뒤에도 남음 | 새 조각 숨김·저장 누락 |
| E-6-10 | 필터만 켜고 홈으로 이동 | 필터로만 보인 조각의 `seenCount` 불변 | D13 위반 |
| E-6-11 | 4폭 × 라이트/다크, 막대 펼침·결과 0, 768×600 | `checkLayout` 0건, 배지가 버튼을 가리지 않음 | 좁은 화면 겹침 |
| 기존 | E-24, E-5R-04~10, E-71, E-76~79 | **단언 수정 없이** 통과. 확정안 B 때문에 태그 칩을 누르는 테스트(E-24, E-5R-05 등)에는 돋보기를 누르는 조작만 한 줄 더한다 | 계약 파손(P14) |

가드와 단언 연결: `move`·`shuffle`의 필터 분기 → E-6-06 / `viewKey` 비교 → E-6-08 / `lastVisible`의 `!filter` → E-6-10 / 타이머 취소 → E-6-03 / `effectiveFilter` → U-6-05, E-24. 구현 세션은 이 다섯 곳을 한 번씩 지워 해당 테스트가 실패하는지 확인하고 원본으로 되돌린다.

## 8. 검증 명령과 수용 기준

```bash
# 시니어: 타깃 (app/ 안에서, E2E는 빌드한 dist를 띄운 주소로)
npm run typecheck && npm run lint
npx vitest run src/features/filter src/features/collage/collageAlgo.test.ts
node --test test/design_rules.test.js test/guardrail_checklist.test.js
npm run export:web
WP2_BASE_URL=<주소> LAYOUT_STRICT=1 LAYOUT_SHOTS=1 node node_modules/@playwright/test/cli.js test \
  test/e2e/layout/memo-filter.spec.js test/e2e/layout/notebook-view.spec.js test/e2e/layout/wp5r-2.spec.js
WP2_BASE_URL=<주소> node node_modules/@playwright/test/cli.js test test/e2e/layout/memo-editor.spec.js --grep "E-24"
# 주니어 4단계(Step마다 1회): npm test 전체 + 제품 화면 E2E 전체(H-ENV-05)
```

- [ ] 조건을 바꿔도 DB 쓰기가 없다(E-6-06). 서버·IndexedDB 스키마 diff 0줄
- [ ] 칩 선택 뒤 100ms 안에 목록이 바뀐다(FR-TAG-04)
- [ ] 홈 초기 JS gzip 500KB 이하, 홈·노트 화면의 WASM 요청 0건(`H-ARCH-07`)
- [ ] `DR-1~11`, `G0~G10` 실패 0건. 새 `data-layout-ignore`는 결과 파일에 사유 기록
- [ ] 배치 spec(E-6-*)을 구현보다 먼저 쓰고 실패를 확인한 기록(`.team_docs/rules/frontend-layout.md` 작업 순서 2)
- [ ] 확정 시안 캡처와 구현 캡처를 나란히 놓은 대조표. 판정은 구현자가 아닌 사람이 한다(같은 문서 작업 순서 5)
- [ ] 4폭 스크린샷 Q1~Q13과 흐름 점검 F1~F5. 과업: 전체 메모에서 찾기(목표 3번), 노트에서 태그로 좁히기(목표 2번)
- [ ] 시니어가 로컬 앱을 직접 조작해 확인한 뒤 보고

## 9. 금지 사항

- 걸러진 `items`를 `openBookCollage`에 넘기지 않는다. 필터 결과를 `saveCollageState`에 넘기지 않는다.
- 침입자·셰이더·효과음·테마 매니페스트·새 라이브러리·URL 동기화·검색 기록 저장을 넣지 않는다.
- `desk/filter.ts`·`ui/Chips.tsx`를 재사용하거나 고치지 않는다. 격리 대상(`desk/preview/*`, `BookCollageScene.tsx`, `useBookCollage.web.ts`)을 고치지 않는다.
- 홈 `RECENT` 4줄과 `NOTES` 순서에 필터를 걸지 않는다(`Q-09`).
- 기존 테스트의 셀렉터·단언을 바꿔 통과시키지 않는다. 바꿔야 하면 멈추고 이유를 적는다. 예외: 확정안 B의 "돋보기 펼치기" 조작 추가(사용자 결정 `Q-42`).
