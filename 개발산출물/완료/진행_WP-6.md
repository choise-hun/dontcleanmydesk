# 진행 — WP-6 검색·필터 및 노트 속지 프리셋

- **계획 ID:** [상용 서비스 계획](../../계획/상용_서비스_계획.md)의 `WP-6` (선행 `WP-5R` PR #31 머지 완료)
- **근거:** [WP-6 구현 명세](../명세/WP-6_구현명세.md), [요구사항](../../docs/requirements.md) FR-TAG-04·FR-FLT-01·02·05, [DESIGN.md](../../DESIGN.md), [완료/진행_WP-5R](진행_WP-5R.md)
- **명세 착수 당시 승인 범위:** 2026-12-18 사용자가 명세·진행 파일·인수인계 현행화만 승인했다. 제품 코드·테스트·커밋·push·PR은 **미승인**이다.
- **현재 상태:** `WP-6-1` 완료(PR #32 머지). `WP-6-2` 완료(PR #33 머지). **관문 통과**(DEF-032 수정·재현 테스트 및 DEF-033 기록 검증·게시, `step/WP-6-gate` PR 머지 시 종결).
- **WP-6-1 승인 범위:** 2026-12-18 사용자가 시안 확정 뒤 명세 §4 구현·타깃 테스트·로컬 확인까지 승인했다. 커밋·push·PR은 주니어 4단계 몫이다.
- **담당·충돌 파일:** 열린 PR 없음, 다른 활성 진행 파일 없음(2026-12-18 확인)

## 1. 전제 확인

| 항목 | 확인 결과 | 근거 | 날짜 |
| --- | --- | --- | --- |
| Git 기준선 | `main` = `origin/main` = `48c72eb`. PR #31 `MERGED`(2026-12-16). 열린 PR 0건 | `git fetch`, `git status`, `gh pr list`, `gh pr view 31` | 2026-12-18 |
| 사용자 파일 | 추적되지 않은 `Step_기록.md` 1개. 기존 내용을 지우지 않고 기록만 더했다 | `git status --short` | 2026-12-18 |
| 속지·표지 팔레트 | 속지 3종과 표지 팔레트는 이미 구현·테스트돼 있다. 계획과 남은 차이는 도트 속지뿐이다 | 명세 §0 P3·P4 | 2026-12-18 |
| DB·API | 추천안대로면 변경 없음 | 명세 §0 P5, §2 `Q-40` | 2026-12-18 |
| WP-5R 잔여 | 사용자 실기 확인(Q1~Q13·F1~F5) 결과는 기록된 것이 없다. 명세에 반영할 이슈도 없어 분리해 둔다 | [WP-5R 관문](../결과/WP-5R_관문.md) §6 | 2026-12-18 |

## 2. 사용자 결정

내용과 이유의 원본은 명세 §2다.

| ID | 질문 | 추천 | 상태 |
| --- | --- | --- | --- |
| `Q-39` | `WP-6-2`를 "노트 안 검색·필터"로 바꿀까 | 바꾼다 | **확정: 바꾼다** (2026-12-18) |
| `Q-40` | 도트 속지를 추가할까 (`PaperStyle` 계약 변경) | 추가하지 않는다 | **확정: 추가 안 함** (2026-12-18) |
| `Q-41` | 유형 필터 기준 | 메모에 들어 있는 것 기준 | **확정: 들어 있는 것 기준** (2026-12-18) |
| `Q-42` | 검색·필터 배치 | 시안 2요소로 결정, A안 추천 | **확정: 전체 메모 B, 노트 화면 A** (2026-12-18, [시안](../시안/WP-6_시안.html)) |
| `Q-43` | 노트 필터를 새로고침 뒤에도 유지할까 | 유지하지 않는다 | **확정: 유지 안 함** (2026-12-18) |
| `Q-44` | 노트별 마지막 보기 기억 | 이번에는 제외 | **확정: 제외** (2026-12-18) |

## 3. 단계 표

| step | 내용 | 담당 | 입력 파일 | 결과 파일 | 완료 기준 | 권장 effort / 모델 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `WP-6` 명세 | 세부 명세·Step 확정·담당 판정 | [시니어] | 계획, 요구사항, 실제 코드 | [명세](../명세/WP-6_구현명세.md) | §2 결정과 구현 범위가 명확함 | 높음 / Claude | 완료 |
| `WP-6-1` | 시안 확정 후 전체 메모 검색 + 유형·태그 필터, 공용 필터 막대 | **[시니어]** 구현 + [주니어] 4단계 | 명세 §0~§4·§6~§9, 확정 시안 | [결과](../결과/WP-6-1_전체메모_검색필터.md) | U-6-01~06, E-6-01~05, 기존 계약 테스트, 4폭·다크, PR | 높음 / Claude, 마무리 Gemini | 완료 — PR #32 머지(2026-12-18) |
| `WP-6-2` | 노트 안(콜라주·목록) 검색·필터, 원래 배치 보존. `Q-40` 승인 시 도트 속지 | **[시니어]** 구현 + [주니어] 4단계 | 명세 §0·§5~§9, `WP-6-1` 결과 | [결과](../결과/WP-6-2_노트_검색필터.md) | U-6-07~09, E-6-06~11, 저장 배치 불변, PR | 높음 / Claude, 마무리 Gemini | 완료 — PR #33 머지(9d0eced) |
| `WP-6` 관문 | 대기능 적대적 리뷰(하네스 §5) | 구현과 다른 회사 모델 | 두 Step 결과·PR | [관문 결과](../결과/WP-6_관문.md) | S1 0건, S2 처리 | 높음 / Codex·GPT | 통과 — `step/WP-6-gate` PR 리뷰·머지 시 완료 |

**담당 판정 근거(협업 설명서 §1.2):** 두 Step 모두 세 질문에 해당한다. `WP-6-1`은 기존 E2E가 쓰는 모달 DOM을 바꾸고, 노트 화면과 함께 쓸 부품을 만들며, 검색 지연을 다룬다. `WP-6-2`는 필터된 배치가 저장되면 사용자의 원래 콜라주가 바뀌는 저장 경로를 다룬다. 도트 속지만 떼면 주니어에게 맞지만 크기가 하한 미만이라 합쳤다.

## 4. 실행·검증 기록

### 4.1 명세 작성 (2026-12-18 / win / Claude Opus 5.5)

- 만든 파일: `명세/WP-6_구현명세.md`, 이 파일. 고친 파일: `인수인계_메모.md`, `Step_기록.md`.
- 실행: Git·PR 조회와 파일 열람만. 빌드·테스트·앱 실행은 범위 밖이라 하지 않았다.
- Git: 커밋·push 없음. 위 파일은 `main` 작업 트리에 미커밋 상태다.
- 계획 문서의 `WP-6` 행은 고치지 않았다. `Q-39` 승인 뒤 맞춘다.

### 4.2 `WP-6-1` 구현 (2026-12-18 / win / Claude Sonnet 5.5)

- **시안:** [WP-6_시안](../시안/WP-6_시안.html). 사용자 선택 `el-all` B, `el-nb` A. 명세 §2·§4·§6·§7을 확정안에 맞췄다.
- **브랜치:** `step/WP-6-1`(기준 `48c72eb`, 열린 PR 0건). 커밋·push·PR 없음, 모두 미커밋.
- **신규:** `app/src/features/filter/{memoFilter.ts, memoFilter.test.ts, MemoFilterBar.web.tsx, filter.module.css}`, `app/test/e2e/layout/memo-filter.spec.js`
- **수정:** `app/src/app/index.web.tsx`, `app/src/features/home/{AllMemosDialog.web.tsx, home.module.css}`, `app/src/ui/IconButton.web.tsx`
- **기존 테스트:** `memo-editor.spec.js`(E-24)·`wp5r-2.spec.js`(E-5R-05)에 돋보기 클릭 1줄씩 추가. 단언 변경 0.
- **명세와 다른 점:** `FilterToggle` export를 더했다(돋보기+개수 배지, `WP-6-2` 재사용). 유형이 1종이면 유형 조건 자체를 무효로 본다(D6·D7).

| 실행 (`app/`) | 결과 |
| --- | --- |
| `npm run typecheck`, `npm run lint` | 통과(종료 0) |
| `npx vitest run src/features/filter src/features/collage/collageAlgo.test.ts` | 16 passed |
| `node --test test/design_rules.test.js test/guardrail_checklist.test.js` | pass 14 / fail 0 |
| `npm run export:web` 뒤 `memo-filter.spec.js` (`LAYOUT_STRICT=1`, 4폭×라이트/다크) | 12 passed |
| `wp5r-2`·`memo-editor`·`home`·`capture` spec | 123 passed |
| `notebook-view.spec.js` | 13 passed |
| 변이: 타이머 취소 제거 + `effectiveFilter` 무력화 | U-6-05·E-24·E-6-03 실패 확인 → 원복 후 통과 |
| 로컬 빌드를 Playwright로 조작(390px, 키보드 이동·사진 메모·편집 복귀·태그 제거) | 이상 없음, 콘솔 오류 0 |

- **흐름 점검:** F1 검색·칩 뒤 목록에서 바로 열기 / F2 `N개 찾음`·배지·빈 결과 안내 / F3 `조건 지우기`·`전체`·X / F4 태그로 좁히기 3번(전체 보기→돋보기→태그) / F5 결과 0·태그 0개·긴 태그.
- **미실행:** 전체 회귀(주니어), E2E를 구현 전에 돌려 실패를 확인한 기록(작성은 구현보다 먼저, 실행은 뒤), 시안 대조 판정(구현자 외), 실기기 한글 조합 입력(P19), 터치 스와이프 실기.

### 4.3 `WP-6-1` 주니어 4단계 마무리 (2026-12-18 / win / Gemini)

- **전체 회귀 (`app/`):** `npm run typecheck`, `npm run lint`, `npm test`(Vitest 11파일 136건 + Node 15건) 전부 통과.
- **`npm run export:web` + E2E 전체 (`LAYOUT_STRICT=1 LAYOUT_SHOTS=1`):** `book-sheet`, `capture`, `collage-book`, `home`, `memo-editor`, `memo-filter`, `notebook-view`, `pwa`, `wp5r-2` 9개 spec 187건 전부 통과 (`http://127.0.0.1:18760`).
- **미실행:** `sync-settings.spec.js`(8787 서버 미기동, 서버/동기화 코드 무변경), 실기기 한글 조합 입력(P19), 사람의 시안 대조 판정.
- **결과 파일:** [WP-6-1 결과](../결과/WP-6-1_전체메모_검색필터.md) 작성.
- **PR·CI·리뷰:** [PR #32](https://github.com/choise-hun/dontcleanmydesk/pull/32) 생성(기능 `dde2e58`, 문서 `a6c35f7`), `pr-wait.sh 32`로 체크 4개 전부 통과 및 자동 리뷰 지적 0건 확인.

### 4.4 `WP-6-2` 구현 (2026-12-18 / win / Claude Opus 5.5)

- **브랜치:** `step/WP-6-2`(기준 `main` = `15496c2`, PR #32 머지 확인). 커밋·push·PR 없음, 모두 미커밋.
- **제품 코드:** `app/src/app/book/[id].web.tsx`, `app/src/features/collage/{NotebookSpread2D.web.tsx, collageAlgo.ts, collage2d.module.css}`
- **테스트:** `app/src/features/collage/collageAlgo.test.ts`(U-6-07~09), `app/test/e2e/layout/notebook-view.spec.js`(E-6-06~11, E-6-08b). 기존 단언 변경 0.
- **DB·API·저장소 시그니처 변경 없음.** 필터 중 이동·섞기는 컴포넌트 안 임시 배치(`trial`)에만 반영하고 `commit`을 부르지 않는다.
- **명세와 다른 점:**
  - D12 보완: 같은 조건에서도 맞는 메모가 늘거나 빠져 자리가 비면 그 자리만 채운다. 채우지 않으면 결과 0개 상태에서 `책상 위 메모 가져오기`를 했을 때 `0 / 1`인 빈 종이가 남는다(E-6-08b). 보이던 조각은 바뀌지 않는다.
  - `#nbList`의 스크롤을 안쪽 `ol`로 옮겼다. 카드 자체가 스크롤 상자라 768×600에서 막대를 펼치면 G1이 실패했다. 새 `data-layout-ignore`는 없다.
  - 결과 0개면 `pageHead` 맞춤 그룹을 붙이지 않는다(섞기 버튼이 없어 구성원이 1개).

| 실행 (`app/`) | 결과 |
| --- | --- |
| 구현 전: 새 단위 3건, 새 E2E 14건 | 모두 실패 확인(기존 13건은 통과) |
| `npm run typecheck`, `npm run lint` | 통과 |
| `npx vitest run src/features/filter src/features/collage` | 22 passed |
| `node --test test/design_rules.test.js test/guardrail_checklist.test.js` | pass 14 / fail 0 |
| `npm run export:web` 뒤 `notebook-view`·`memo-filter`·`wp5r-2`·`memo-editor`·`book-sheet`·`collage-book` (`LAYOUT_STRICT=1`) | 118 passed (`BUILD_ID=dd38297641f7`) |
| 노트 ID를 무작위로 바꿔 E-6-06~10 12회 반복(배치 시드가 날짜·노트 ID에 따라 달라짐) | 72 passed |
| 로컬 빌드를 390px 터치·키보드로 조작(검색 → 조각 열고 닫기 → 목록 → 결과 0 → 조건 지우기 → Tab·Enter로 칩 선택) | 이상 없음, 콘솔 오류 0, WASM 요청 0 |
| 홈 초기 JS gzip | 약 294KB(상한 500KB) |

| 변이(무력화한 가드) | 실패한 테스트 |
| --- | --- |
| 필터 중에도 `commit` | E-6-06 |
| `items`가 바뀌면 임시 배치를 다시 뽑음 | E-6-08 |
| `lastVisible`의 `!filter` 제거 | E-6-10 |
| 빈 자리 채우기 제거 | E-6-08b |
| 저장·파일 놓기 때 필터 해제 제거 | E-6-09 |

변이는 모두 원본으로 되돌렸다. 검색 타이머·`effectiveFilter` 변이는 §4.2에서 확인했고 그 코드는 바뀌지 않았다.

- **흐름 점검:** F1 걸러진 조각을 바로 열기 / F2 `M / K IN VIEW · FILTERED`·배지·`N개 찾음` / F3 `조건 지우기`·`전체`·X로 원래 콜라주 복귀 / F4 돋보기 → 태그 2번 / F5 결과 0·빈 노트(돋보기 비활성)·긴 태그.
- **캡처:** `app/test-results/layout-shots/wp6-2-{closed,open,filtered,filtered-list,empty-list,empty}-<폭>-<light|dark>.png`(git 제외).
- **미실행:** 전체 회귀(주니어), 시안 대조 판정(구현자 외 사람), 실기기 한글 조합 입력(P19)·터치 스와이프.

### 4.5 `WP-6-2` 주니어 4단계 마무리 (2026-12-18 / win / Gemini)

- **전체 회귀 (`app/`):** `npm run typecheck`, `npm run lint`, `npm test`(Vitest 11파일 139건 + Node 15건) 전부 통과.
- **`npm run export:web` + E2E 전체 (`LAYOUT_STRICT=1 LAYOUT_SHOTS=1`):** `book-sheet`, `capture`, `collage-book`, `home`, `memo-editor`, `memo-filter`, `notebook-view`, `pwa`, `wp5r-2` 9개 spec 201건 전부 통과 (`http://127.0.0.1:18761`, `BUILD_ID=dd38297641f7`).
- **미실행:** `sync-settings.spec.js`(8787 서버 미기동, 서버/동기화 코드 무변경), 실기기 한글 조합 입력(P19)·터치 스와이프, 사람의 시안 대조 판정.
- **결과 파일:** [WP-6-2 결과](../결과/WP-6-2_노트_검색필터.md) 작성.
- **PR·CI·리뷰:** [PR #33](https://github.com/choise-hun/dontcleanmydesk/pull/33) 생성(기능 `c255b61`), `pr-wait.sh 33`으로 체크 4개 전부 통과 및 자동 리뷰 지적 0건 확인.

### 4.6 WP-6 관문 (2026-12-19 17:16~17:22 KST / macOS / OpenAI Codex·GPT)

- 사용자 지시로 두 PR을 교차 검토하고 S1·S2 재현·최소 수정과 기록만 수행. `git status -sb`, `git fetch origin main`, `git rev-parse HEAD origin/main`에서 main = origin/main = 9d0eced. 미추적 Step_기록.md SHA-1 불변. 커밋·push·PR 없음.
- [관문 결과](../결과/WP-6_관문.md) §1~4에 7항목·명령·실패 단언·4폭 비교판 기록. 진행 기록을 반례 선정 전에 열었으며 테스트 실행은 독립적으로 했다. `git show --stat` 7커밋 확인. 실제 변이 6곳 모두 실패 확인·원복.
- **통과**. S1 0건. DEF-032(S2) 마지막 태그 재등장 시 재선택을 `app/test/e2e/layout/memo-filter.spec.js` D7에서 재현하고 `app/src/features/filter/MemoFilterBar.web.tsx`의 무효 선택 제거로 수정. DEF-033(S3) 태그 말줄임 G3 예외 기록 보완. 하네스 §6 등록. 수정과 문서 5파일 모두 미커밋.
- app/에서 `npm run typecheck`, `npm run lint`, `npm test`(139+15), 표적 Vitest 19·Node 14, `npm run export:web`(b80b0b399cb1), `LAYOUT_STRICT=1 LAYOUT_SHOTS=1` Playwright 제품 9개 spec 202건, 임시 경계 실험 2건 통과. sync-settings 서버 E2E·실기 한글/터치·사용자 시안 판정 미실행. WP-6-1 구현 전 E2E 실패 증거 없음.

### 4.7 `WP-6` 관문 수정 게시 (2026-12-19 / macOS / Gemini 주니어 4단계)

- **선행 확인:** PR #32(`15496c2`)·PR #33(`9d0eced`) `MERGED` 확인, `main` = `origin/main` = `9d0eced`, 열린 PR 0건. 사용자 `Step_기록.md` 보존(커밋 제외), `~/config`의 하네스 `DEF-032`·`DEF-033` 변경 보존.
- **검증 (`app/`):** `npm run typecheck`, `npm run lint`, `npm test`(Vitest 11파일 139건 + Node 15건), `npm run export:web`(`BUILD_ID=b80b0b399cb1`, precache 48개) 통과.
- **E2E 전체 (`LAYOUT_STRICT=1`, `http://127.0.0.1:18767`):** `memo-filter`(D7 포함)·`notebook-view`·`wp5r-2`·`memo-editor`·`collage-book`·`book-sheet`·`capture`·`home`·`pwa` 9개 spec **202 passed** (59.4s).
- **미실행:** `sync-settings.spec.js`(8787 서버 미기동, 서버/동기화 코드 무변경), 실기기 한글 조합·터치 스와이프, 사람의 시안 최종 판정.
- **문서·PR:** 이 파일을 `개발산출물/완료/진행_WP-6.md`로 이동하고 [관문 결과](../결과/WP-6_관문.md)·[인수인계 메모](../인수인계_메모.md)·[상용 서비스 계획](../../계획/상용_서비스_계획.md)을 현행화해 `step/WP-6-gate` 브랜치로 게시한다.

## 5. 겪은 문제

| 날짜 | 문제 | 원인 | 처리 | 연결 |
| --- | --- | --- | --- | --- |
| 2026-12-18 | 계획의 `WP-6-2`가 이미 구현된 내용을 담고 있다 | `WP-5R-1`이 속지 선택을 먼저 흡수했는데 계획을 고치지 않았다 | Step 경계 변경을 `Q-39`로 제안 | `H-DOC-02` |
| 2026-12-18 | 계획은 속지를 "방안/도트/줄노트", 확정 결정은 "무지/모눈/줄노트"로 적었다 | 계획 문구가 `Q-37` 확정과 맞지 않는다 | 확정 결정을 우선하고 도트는 `Q-40`으로 분리 | `H-DOC-06` |
| 2026-12-18 | Windows에서 vitest가 `Cannot read properties of undefined (reading 'config')`로 테스트를 수집하지 못함 | 셸 현재 경로가 소문자 `c:`로 잡힌 상태에서 발생. 드라이브 문자 때문에 모듈이 두 벌 로드된 것으로 추정 | `cd 'C:/…/app'`처럼 대문자로 들어가 실행하면 통과 | 인수인계 §5 |

## 6. 다음 세션 시작 지시

```text
# Claude(시니어) — WP-7 세부 명세

.team_docs/프롬프트_템플릿_4단계.md 1단계 템플릿을 사용한다.
목표: 계획/상용_서비스_계획.md의 WP-7(모바일 앱화: Expo 네이티브 2D 화면 이식·expo-sqlite 저장 어댑터·시스템 공유 시트·홈 화면 빠른 작성 위젯)을 구현 가능한 골디락스 Step(3개 이하 권장, 최대 4개)으로 분할하고 세부 명세와 담당([시니어]/[주니어])을 확정한다.
기준: 계획/상용_서비스_계획.md, docs/requirements.md, DESIGN.md, 개발산출물/인수인계_메모.md, 개발산출물/완료/진행_WP-6.md, app/ 실제 코드.
선행 조건: WP-6 관문 수정 PR(step/WP-6-gate)의 사용자 머지 확인 및 git status·fetch 후 main 안전 동기화. 사용자 Step_기록.md와 ~/config 변경을 보존한다.
범위: 명세 작성과 실제 코드 근거 조사(file:line), 사용자 결정 항목 분리, 개발산출물/진행_WP-7.md 생성 및 인수인계 현행화. 구현·테스트 실행은 이번 단계 범위에 포함하지 않는다.
Git 처리: 로컬 문서 변경만(커밋·push·PR·머지·배포 금지).
완료 기준: 세부 명세(담당 [시니어] Step은 인계물 5칸, [주니어] Step은 상세 명세 양식)와 근거가 준비되고, 계약·불변식 사용자 승인 항목과 다음 단계 시작 멘트가 명확하다.
권장 effort / 추천 모델: 높음 / Claude.
```
