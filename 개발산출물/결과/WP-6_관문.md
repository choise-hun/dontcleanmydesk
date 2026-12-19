# WP-6 검색·필터 관문 리뷰

2026-12-19 17:16~17:22 KST · OpenAI Codex/GPT · 구현 Claude, 게시 Gemini와 교차 검토. [명세](../명세/WP-6_구현명세.md) · [진행](../완료/진행_WP-6.md) · [전체 메모](WP-6-1_전체메모_검색필터.md) · [노트](WP-6-2_노트_검색필터.md)

**통과(DEF-032 수정·D7 회귀 테스트 및 DEF-033 기록 반영, `step/WP-6-gate` PR 머지 시 종결)**. S1 0건, S2 1건 수정·재검증, S3 1건 기록.

## 1. 발견과 반례

- DEF-032 · S2 · D7. 6개 중 유일한 #여행 선택 → 사과에서 태그 삭제 → 6개 복귀 → 바나나에 같은 태그 추가. 선택하지 않았는데 다시 1개로 좁혀졌다. 기존 U-6-05와 E-24는 소멸까지만 검사한다. 새 `app/test/e2e/layout/memo-filter.spec.js:229`에서 수정 전 241행의 aria-pressed 기대 false, 실제 true. `app/src/features/filter/MemoFilterBar.web.tsx:40-54`에서 유효 조건만 표시하고 draft에 이전 선택을 남긴 것이 원인이다. 유형·태그 수가 줄었을 때만 렌더 중 draft를 갱신한다. 검색어와 예약 타이머는 유지한다. 수정 후 false, 6행, 배지 없음 확인. 유형 재등장은 같은 코드 경로이며 별도 브라우저 재현은 하지 않았다.
- DEF-033 · S3 · 명세 §8의 새 G3 예외 기록 누락. §4에 사유를 보완하고 두 결함 모두 하네스 §6에 등록했다.
- 순서상 한계가 있다. 규칙과 진행 기록을 함께 열어 구현 기록이 먼저 노출됐다. 명세 확인 후 구현 테스트를 열기 전에 검색 직후 닫기·재열기, 태그 재등장, 필터 중 폭 전환·이탈, 파일 실패를 반례로 정했다. 실행 결과는 모두 직접 수집했다.

## 2. 하네스 §5 일곱 항목

1. **계약** — `git status -sb`, `git fetch origin main`, `git rev-parse HEAD origin/main`, `git rev-list --reverse 48c72eb..HEAD` 후 각 SHA에 `git show --stat` 실행. #32 dde2e58 제품·테스트 11파일(§4.1, §9 돋보기 조작 2곳), a6c35f7 명세·시안·진행·결과·인계·계획, 8b6732b 결과·진행, 15496c2 머지. #33 c255b61 제품·테스트 6파일(§5.1), 64d2f86 명세·진행·결과·인계, 9d0eced 머지. 범위 밖 제품 변경 없음. FilterToggle·NoMatches는 두 화면의 토글과 빈 상태를 공유한다. `app/src/data/notes.ts:28,60,461,499`의 Item·Attachment·링크·태그와 인덱스 대조. API 경로·DTO·오류 변경 없음.
2. **동시성** — E-6-03의 가상 시계·목록 관찰, E-6-06의 드래그·섞기·이탈 후 IndexedDB put 0회와 원본 행 일치, E-6-08/08b 편집·추가, E-6-09 저장·놓기, E-6-10 노출 제외, E-5R-09 실패 재시도 통과. 추가 실험에서 입력 직후 Esc → 재개방 → 400ms 뒤 6행·배지 없음, 390→1280에서 bad.txt 거절 메시지와 필터 유지 → 390 복귀·해제 후 원래 위치 일치. 신규 서버 쓰기·원격 보상 경로 없음.
3. **인증·격리** — U-59 push/pull 각각 로그아웃 후 늦은 응답 폐기·다른 계정 sync_account_mismatch·추가 push 없음, U-58 401 재시도, U-6-09 삭제·다른 노트 제외 통과. book/[id].web.tsx:82,194-197,319에서 노트 범위·저장 후 계정 재확인·사용자와 노트별 재마운트 대조. 실제 서버 토큰·역할 공격은 대상 라우트 없음. 실계정 브라우저 전환은 미검증.
4. **스키마** — `git diff --numstat 48c72eb HEAD -- server app/src/data app/src/platform docs` 출력 없음. 전체 변경 목록에도 DB·마이그레이션·제약 변경 없음. 빈 DB 왕복은 해당 없음.
5. **테스트 무결성** — `git diff 48c72eb HEAD -- app/test/e2e`와 단위 테스트 대조. 기존 단언 약화·추가 skip·항상 참인 단언 없음. E-6-05/11은 fails와 warns를 함께 검사한다. 실제 변이는 §3. 기존 E-6-02는 두 프레임만 검사하므로 시간은 별도 측정했다.
6. **문서** — 계획 17행, Q-39~44, 두 결과와 진행 §4의 순서·SHA가 이력과 맞는다. 결과 파일의 머지 대기는 당시 기록이다. 진행의 현재 상태는 두 PR 머지로 갱신했다. 인수인계 메모는 #33 머지 전 시점이라 게시 때 현행화한다. FR-FLT-05의 노트별 마지막 보기 기억은 Q-44로 제외, 도트는 Q-40으로 제외. 구현 전 실패 기록은 WP-6-2에만 있고 WP-6-1은 미검증.
7. **불변식·수용 기준** — CLAUDE.md 1~8과 대조. H-ARCH-01·04·11은 외부 I/O·오류·미리보기 서버 변경 없음. 02·03은 위 2~3번, 05는 §4, 06은 순수 TS에 DOM 추가 없음·lint, 07은 홈 진입부터 검색까지 요청 JS gzip 합 363,725B(500KB 이하), 홈·노트 WASM 0건. 08은 U-6-01/02/09 삭제 메모·첨부 제외, 썸네일 경로 불변. 09는 U-6-07/08 시드·시계·동결 입력, 10은 새 비밀값·raw HTML 삽입 없음, 12는 기존 엔티티·비목표 유지. FR-TAG-04는 6개 중 1개로 DOM 변경 0.7ms(Chromium 단일 표본), FR-FLT-01은 U-6-01~06·E-6-01~05, FR-FLT-02는 U-6-07~09·E-6-06/08~10, FR-FLT-05 전환은 E-6-07, 레이아웃은 E-6-05/11 통과.

## 3. 재실행과 실제 변이

app/에서 npm ci 실행. 명세의 로컬 Playwright CLI가 없어 임시 경로에만 설치했다. dist를 127.0.0.1:18766에서 SPA 경로 폴백으로 제공했다.

```bash
npm run typecheck && npm run lint && npm test
npx vitest run src/features/filter src/features/collage/collageAlgo.test.ts
node --test test/design_rules.test.js test/guardrail_checklist.test.js
npm run export:web
d=/tmp/wp6gate
npm install --no-save --package-lock=false --no-audit --prefix "$d" @playwright/test@1.51.1
export NODE_PATH="$d/node_modules" WP2_BASE_URL=http://127.0.0.1:18766 LAYOUT_STRICT=1 LAYOUT_SHOTS=1
node "$NODE_PATH/@playwright/test/cli.js" test --workers=4 test/e2e/layout/{memo-filter,notebook-view,wp5r-2,memo-editor,collage-book,book-sheet,capture,home,pwa}.spec.js --output="$d/fout"
```

기준 빌드 67f314994976에서 앞 6개 spec 118건 통과. D7 단독 추가 후 실패. 최종 b80b0b399cb1의 dist/index.html·sw.js와 브라우저 로드 확인. typecheck·lint 종료 0, Vitest 139, Node 15, 별도 표적 19·14, 제품 9개 spec 202건 통과. 중복 합산하지 않는다. 임시 probe.spec.js 2건은 §2의 시간·재열기·실패·폭 전환 실험이다. sync-settings.spec.js는 8787 서버 미기동으로 미실행. npm ci가 기존 의존성 20건을 보고했고 패키지는 변경하지 않았다.

| 실제 변경 | 재실행 | 실패 단언 |
| --- | --- | --- |
| effectiveFilter 유형 포함 조건을 true로 | npx vitest run src/features/filter/memoFilter.test.ts | U-6-05 text 외 사라진 유형 잔존 |
| needles.every → some | 같은 명령 | U-6-03 빈 배열 대신 upper, U-6-01/02도 실패 |
| filter.tags.some → every | 같은 명령 | U-6-01 c,a 대신 빈 배열 |
| filterBookCollage의 activeItems 우회 | npx vitest run src/features/collage/collageAlgo.test.ts | U-6-09 빈 배치에 gone 등 2개 혼입 |
| change의 clearTimeout 제거 | 변이 빌드 후 위 CLI로 memo-filter.spec.js notebook-view.spec.js -g 'E-6-03\|E-6-06' | E-6-03:140 빈 배열 대신 [1] |
| apply가 필터 중에도 commit | 같은 빌드·명령 | E-6-06:448 드래그 후 임시 위치가 그대로여서 실패. DB 단언 도달 전 |

단위 4곳은 한 번에 하나씩, 웹 2곳은 화면별로 한 빌드에 적용했다. 웹 첫 시도는 dist 교체로 로컬 서버 연결이 끊겨 무효 처리하고 서버 경로 수정 후 단언 실패를 확인했다. 각 원본 복원 후 `git diff --exit-code src` 종료 0을 확인하고 DEF-032만 적용했다. 최종 빌드에서 위 단언 모두 통과. viewKey·lastVisible은 코드와 E-6-08/10 대조만 했다.

## 4. 화면 검토

로컬 `app/test-results/layout-shots/`(Git 제외). 각 비교판 위는 전체 메모 B, 아래는 노트 A이며 왼쪽부터 시안·라이트 펼침·다크 빈 결과다. 시안의 290px 모형 외곽을 해당 폭으로 맞춘 참고 자료이며 실제 제품의 높이·데이터는 다르다. 원본은 `gate-{1,2}-<폭>.png`, `wp6-{1,2}-{open,empty}-<폭>-<light|dark>.png`다.

| 폭·비교판 | Q1~4 위계·여백·정렬 | Q5~6 빈 상태·순서 | Q7~9 색·형태·다크 |
| --- | --- | --- | --- |
| [390](../../app/test-results/layout-shots/gate-pair-390.png) | 검색과 칩 한 줄씩, 양끝 화살표가 끝 칩 일부에 겹침(D10) | 단일 열, 조건 지우기 노출 | 배지와 다크 경계 식별 |
| [768](../../app/test-results/layout-shots/gate-pair-768.png) | 높이 600에서도 헤더·검색 유지 | 목록 스크롤 분리, 빈 안내 노출 | 무채색 바와 둥근 칩 유지 |
| [1150](../../app/test-results/layout-shots/gate-pair-1150.png) | 모달 중앙, 노트 헤더 아래 한 줄 | 빈 내지 중앙에 복귀 행동 | 다크 내지와 배지 구분 |
| [1280](../../app/test-results/layout-shots/gate-pair-1280.png) | 노트 최대 폭과 막대 정렬 | 한 열 유지, 빈 결과에서 섞기 숨김 | 여분의 강조색·좌측 띠 없음 |

공용 태그 버튼(MemoFilterBar.web.tsx:160)의 G3 예외는 긴 이름을 한 줄 말줄임하고 title에 전체 이름을 남기기 위한 것이다. F1 결과 열기, F2 건수·배지, F3 X·전체·조건 지우기, F4 전체 보기→돋보기→태그 3회·노트 2회, F5 빈 결과·긴 이름을 확인했다. Q1~13 사용자 최종 판정, 실기 한글 조합·터치 스와이프는 미검증이다.

## 5. 주니어 4단계 게시 검증 (2026-12-19 / macOS / Gemini)

- 선행 확인: PR #32(`15496c2`)·PR #33(`9d0eced`) `MERGED`, `main` = `origin/main` = `9d0eced`, 열린 PR 0건.
- `app/` 재실행:
  - `npm run typecheck && npm run lint && npm test` → 종료 0 (`Test Files 11 passed (11)`, `Tests 139 passed (139)`, Node `pass 15 / fail 0`)
  - `npm run export:web` → `Exported: dist`, `sw.js: BUILD_ID=b80b0b399cb1, precache 48개`
  - `LAYOUT_STRICT=1 WP2_BASE_URL=http://127.0.0.1:18767` Playwright 제품 9개 spec(`memo-filter` D7 포함, `notebook-view`, `wp5r-2`, `memo-editor`, `collage-book`, `book-sheet`, `capture`, `home`, `pwa`) → `202 passed (59.4s)`
- 미실행: `sync-settings.spec.js`(8787 서버 미기동, 서버/동기화 코드 무변경), 실기기 한글 조합·터치 스와이프, 사용자 시안 최종 판정.
- 주니어 체크리스트(`주니어_체크리스트.md`, `주니어_체크리스트_react.md`) 점검 완료.
