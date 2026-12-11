# WP-2 관문 리뷰

- **판정 — 조건부 통과.** 실제 제품에서 재현된 S1 차단 결함은 0건이다. S2 4건 중 1건은 로컬 회귀 테스트로 보강했고 3건에 처리 기한을 정했다. 기존 Codex 구현 구간의 타사 모델 확인이 남아 있다.
- **리뷰어·일시:** Codex/GPT, 2026-12-11 11:26 KST 착수, Windows. WP-2-1~2-4, WP-2B-1~3, WP-2C-1~3을 재검증했다. [진행 파일](../진행_WP-2.md) §3의 구현 모델 기록과 WP-2-4의 `122eee8`을 기준으로 WP-2-2 및 WP-2-4 Codex 수정분에는 타사 모델 확인을 남긴다.
- **기준:** [PR #15](https://github.com/choise-hun/dontcleanmydesk/pull/15) 2026-12-11 11:17 KST 머지, PR HEAD `5d88221`. 깨끗한 작업 트리에서 `git switch main`, `git pull --ff-only` 후 `main == origin/main == 476061b71d592c462f767d9bb8e115f4211c80b1`. [main CI](https://github.com/choise-hun/dontcleanmydesk/actions/runs/48696939233) 전체 성공.
- **수정:** `notes.test.ts` U-47에 다른 메모의 삭제된 첨부와 거부 후 DB 무변경 단언을 추가했다. 제품 소스 변이는 원복했다. 리뷰 변경은 로컬 작업 트리에 있으며 수정 커밋은 없다.

## 1. 하네스 §5 직접 재실행

| 항목 | 명령·검증 결과 |
| --- | --- |
| 1. 계약 대조 | `git log --first-parent --oneline`, `git rev-list --no-merges 8b91035..476061b`, 47개 커밋에 `git -c core.quotepath=false show --stat --format='%h %s' <SHA>`. WP-2-1~4의 개별 명세와 WP-2B §1·2~4, WP-2C §1·2~4의 파일·계약을 대조했다. WP-2B-1 `1eabfb7`에 예상 목록 외 `book-sheet.spec.js`, `memo-editor.spec.js`, `requirements.md`가 있으며, 2B-2 `4cbe425`에 `home.module.css`, `build_sw.test.js`가 추가됐다. 각각 저장 계약 개정에 따른 호출자·명세 갱신, 제안 UI·precache 검사다(DEF-011). `git diff --stat 8b91035..476061b -- server`는 출력 0. 신규 HTTP 경로·상태 코드·서버 DTO 대조는 해당 없음. |
| 2. 경합·원자성 | 실제 export에서 E-04/05 연타·두 탭 기본 노트, E-21 files 쓰기 실패 롤백, E-28 연타와 후속 초안 보존, E-30 쿼터, E-23 편집 충돌·지연 저장, E-39~42 삭제·복구·정리를 재실행했다. U-25/30/33/37/43/44/46도 통과. `localDb.web.ts:74-110`은 최종 요청 콜백 안에서 쓰기를 등록하고 abort에서 거부한다. `notes.ts:673`의 편집용 시계 호출은 WP-2-1 D5와 차이가 있다(DEF-012). 원격 자원 보상과 계정 전환은 해당 없음. |
| 3. 인증·격리 | WP-2는 로그인·신규 서버 접근 경로가 없는 로컬 단계다. JWT/역할/탈퇴/타인 계정 HTTP 응답은 WP-3. 새 Chromium 컨텍스트에서 다른 컨텍스트의 노트와 메모가 보이지 않았고 E-07 레거시 DB 격리 및 U-47 메모 간 첨부 격리를 확인했다. SW fetch가 동일 출처 GET만 처리하고 `/v1`을 제외하는 조건은 정적으로 확인했다(`app/public/sw.js:62-70`). |
| 4. 스키마·마이그레이션 | E-16의 실제 IndexedDB v1→v2 업그레이드에서 기존 노트·메모 보존. 빈 브라우저 컨텍스트에서 v2 직접 생성 후 `books/items/attachments`의 키 `id`, `files`의 키 `key`, `meta`의 외부 키를 조회했다. 5개 store 모두 autoIncrement 비활성, 보조 인덱스 0개로 명세 일치(`localDb.web.ts:18-29`). 같은 브라우저 실행에서 격리 DB 삭제→v1 생성→v2 재적용까지 확인했다. IndexedDB에는 SQL CHECK/FK나 v2→v1 다운그레이드가 없어 키 제약과 저장소의 참조 검사를 대조했다. |
| 5. 테스트 무결성 | `npm test`의 Vitest 78/78과 Node 15/15 통과. `rg -n 'test\.(skip\|fixme\|only)\|\.todo\(' app/test app/src -g '*.test.ts' -g '*.spec.js'`에 대상 결과 없음. 밑의 변이 3곳은 실제 실행했다. E-34는 신규 컨텍스트 한 버전만 확인하므로 전환 단언이 부족하다. 별도 브라우저에서 두 SW 빌드의 대기·활성화·구 캐시 정리·오프라인 재진입을 확인했다(DEF-008). |
| 6. 문서 정합 | 계획·진행·결과의 단계 순서, `gh pr view 15 --json state,mergedAt,mergeCommit,baseRefName,headRefOid`, `git log` 및 위 스키마 출력 대조. 현재 상태의 PR #15 머지 대기를 갱신했다. 개별 결과의 테스트 숫자는 해당 시점 증거로 두고, 최종 머지 검증 수치는 이 문서에 적었다. 예상 파일 목록과 실제 차이, 계획의 PEND-06/07 및 W1-04 로그 기준 차이는 DEF-011·013에 기록했다. API 관련 문서와 등록 라우트 대조는 항목 1과 같은 이유로 해당 없음. |
| 7. 불변식·수용 기준 | 아래 불변식·요구사항 표 및 네 폭 시각 검토 참조. `npm run typecheck`, `npm run lint`, `npm run export:web` 성공. 현재 export의 BUILD_ID `048a45c5e45e`, precache 29개. 기본 브라우저 회귀 128/128 성공, 추가 엄격 레이아웃은 2/34 성공(아래). |

## 2. 실제 변이

`app/`에서 각 가드를 하나씩 바꾼 후 `node node_modules/vitest/vitest.mjs run src/data/notes.test.ts -t '<ID>'`로 실행했다. 각 시도 뒤 원본 바이트를 복원하고 같은 명령을 다시 실행했다. 종료 전 `git diff --exit-code -- app/src/data/notes.ts`로 제품 소스 원복을 확인했다.

| 가드 | 일시 변경 | 변이 결과 | 복원·보강 결과 |
| --- | --- | --- | --- |
| `notes.ts:810` 첨부 삽입 기준 본문 | `current.content !== base`를 `false`로 대체 | U-46 `notes.test.ts:1132`에서 `editor_conflict` 거부 기대, 성공으로 반환되어 실패(exit 1) | U-46 1/1(exit 0) |
| `notes.ts:1049` 삭제 리비전 | `row.deletedAt !== revision` 제거 | U-41 `revision + 1`이 복구되어 실패, U-41b 연쇄 삭제 리비전에 `item_unavailable` 대신 `book_unavailable`로 실패(exit 1) | U-41·41b 2/2(exit 0) |
| `notes.ts:681` 첨부 소유 메모 | `at.itemId === current.id`를 `true`로 대체 | 기존 U-47 1/1(exit 0). 활성 상태인 타 메모 첨부는 별도의 현재 본문 가드로 거부됐다. 다른 메모의 삭제 첨부를 심으면 변이본은 성공을 반환해 보강 단언이 실패(exit 1) | 원본 가드에서 보강 U-47 통과. 네 종류 거부 후 전체 DB 스냅샷 동일 단언 추가. 전체 `npm test`, 타입 검사, lint 재통과(DEF-007). |

정적 가드 대조에는 `applyMedia`의 활성·소유·첫 블록·사용자 썸네일 조건(U-25/44/48), 편집 세션의 지연 결과 처리(E-23), 단위 및 브라우저 저장 실패 시 쓰기 무변경(E-21/30)이 포함된다. 이 셋은 위 실제 변이 횟수에 포함하지 않았다.

## 3. 오프라인 여정 · NFR 계측

- **환경:** Node 26.8.1, Playwright 1.51.0, headless Chromium 134.0.6998.35. 별도 로컬 Docker nginx에 최신 `app/dist`를 읽기 전용으로 마운트하고 `http://localhost:18382`를 사용했다. 기존 8081 앱은 그대로 두었다.
- **기본 회귀:** `WP2_BASE_URL=http://localhost:18382`와 `LAYOUT_SHOTS=1`을 설정하고 `app/`에서 `node node_modules/@playwright/test/cli.js test test/e2e/layout/{home,book-sheet,capture,memo-editor,pwa}.spec.js --workers=2 --reporter=line` 실행(중괄호는 5개 경로를 각각 전달하는 표기). 128/128, skip 0, 1.7분.
- **관문 여정:** `node .expo/wp2-gate-probe.cjs`. SW가 실제 제어한 뒤 `setOffline(true)` → 홈 리로드 → 새 노트 생성 및 선택 → 태그 메모와 비교 메모 저장 → 태그로 한 건만 선택 → 본문 편집 후 이탈 저장 → 오프라인 리로드 → 같은 노트와 태그 선택 → 편집 본문 확인. 외부 출처 요청 0, 격리 컨텍스트에서 해당 데이터 0건. 태그 클릭 요청부터 단일 행 단언까지 32ms(한 표본, Playwright 호출 포함).
- **추가 검증:** `node .expo/wp2-gate-schema.cjs`는 빈 DB 스키마·첫 저장 시 영구 저장 요청·Markdown의 리터럴 HTML 표시를 확인했다. `node .expo/wp2-gate-sw.cjs`는 두 버전으로 이전 빌드/레거시 캐시가 대기 중 유지되고, 구 탭을 닫은 후 새 빌드만 남는 것을 확인했다. 재실행 스크립트는 로컬 `app/.expo/`에 있다.

| 항목 | 방법 | 결과 |
| --- | --- | --- |
| NFR-01 첫 진입→저장 ≤3,000ms | 390×900, 캐시·IDB가 새 Chromium 컨텍스트 5개, 로컬 네트워크 제한 없음, navigation time origin→자동 입력 후 새 행 DOM 관찰. 사람 입력 시간 별도 | 976.4 / 1041.4 / 928.9 / 882.8 / 865.6ms. 5/5 통과 |
| NFR-01 재방문→입력 가능 ≤1,500ms | 같은 컨텍스트의 SW 제어 리로드, 활성 입력 DOM까지 | 357.8 / 354.6 / 355.2 / 349.5 / 384.5ms. 5/5 통과 |
| FR-CAP-01 완료→상단 행 ≤200ms | 클릭 캡처 이벤트→상단 행 DOM 관찰 | 2.7 / 3.7 / 3.5 / 3.1 / 3.0ms. 5/5 통과 |
| NFR-02 gzip ≤500,000B 및 Skia·CanvasKit·matter.js 분리 | 첫 페이지가 요청한 JS 응답 본문 10개를 각각 gzip 합산. JS 표식과 WASM 요청 검사. W1-04의 홈 부분 및 미리보기에서 실제 지연 로딩도 대조 | **339,530B**, 홈 표식·WASM 요청 0, 미리보기에서 `canvaskit.wasm`과 `CollageScene-*.js` 확인 |
| W1-04 부수 NFR-03 | Docker nginx에서 preview warm canvas 미확인으로 30초 실패. `npx --no-install serve -s dist -l tcp://127.0.0.1:18383` 재실행, 4/1Mbit/s·50ms·SW 차단 | cold 9,843ms(확정 10,000ms 충족), warm 1,440ms(1,000ms 미달, W1-04 실패). 기존 DEF-004/PEND-01. 로그의 `coldGoalMet`은 아직 3,000ms 비교(DEF-013). |

## 4. 수용 기준 및 불변식

| 요구사항 | 직접 재실행 증거와 남은 범위 |
| --- | --- |
| CAP-01·02 | E-01/04/26~28, 관문 계측. 포커스·개행·바로 저장·기본 노트·복합 저장 검증. 실제 모바일 IME·키보드는 미검증. |
| CAP-03·04 | E-17/35/35b, U-20. URL/문장·클립보드 허용 및 권한 없음 확인. |
| CAP-05~07 | E-19~21/29/29b, U-21/24/32c. 홈 드롭, 붙여넣기, 거부 및 롤백 확인. S-03 좌표 배치는 WP-4. |
| CAP-08 | E-31~35, 관문 여정과 두 SW 버전 직접 검증. OS 설치·Android 공유 시트 실제 호출 및 iOS 홈 화면 추가 미검증. |
| CLS-01~03 | U-20/21, E-17/18. MIME·도메인 테이블 및 분류 순수성 확인. |
| TAG-01~04 | U-31, E-24, 관문 여정. 추가·삭제·정규화·자동완성·필터, 관문 표본 32ms. |
| THM-01~04 | E-17/18/22, U-21/25/48 및 4폭 캡처에서 텍스트·이미지·영상·음악·링크 얼굴 확인. 실제 blob과 MIME·크기 및 저장 출처 대조. THM-02의 기기별 50ms 상한과 테마 교체 실제 동작은 미검증. |
| BOOK-01~04 | U-01~19/26/36~39, E-05/09~16/36~38, 오프라인 노트 생성. 이미지 3:4, 기본 노트, 두 삭제 모드 확인. |
| BOOK-05 | U-30/E-24의 노트 이동 및 새로고침 보존. 실제 `CollageState`의 배치 이관은 WP-4. |
| EDT-01·02 | U-29/30, E-23/24, 오프라인 본문·이탈 저장. Chromium Markdown 네 종류 및 HTML 리터럴 확인. 실제 모바일 리치 텍스트·강제 종료는 미검증. |
| EDT-03~06 | U-40~49, E-39~53. 삽입, 합산 상한, 첫 유형·썸네일, 링크, 동시 재생 제한, 삭제/복구/30일 정리 확인. Safari 코덱과 실기기는 미검증. |
| SYN-01·02 / NFR-05·06 | E-02/07/16/21/31/39~42 및 오프라인 여정. 새 WP-2 기능의 로컬 읽기·쓰기 확인. 첫 저장 영구 저장은 1회 요청, 거부 안내는 WP-3 연결 필요(DEF-009). NFR-05 전체 콜라주와 동기화 대기열은 WP-4·WP-3 범위. |

| H-ARCH | 대조 |
| --- | --- |
| 01·03 | 파일 미디어 처리와 IDB 쓰기를 분리했고 실제 롤백과 편집 지연 응답을 확인했다. 외부 HTTP와 코루틴은 해당 없음. |
| 02·04 | 서버 소유권·404·공통 HTTP 에러는 WP-3. 브라우저 격리, 메모 첨부 소유권, `NotesError`와 쿼터 UI는 위 결과 참조. |
| 05 | DR-2~11 및 기본 레이아웃 통과. `node .expo/wp2-gate-a11y.cjs`에서 390px 홈 주요 버튼 5개 모두 44×44, `ink/surface` 라이트 15.99·다크 13.59, `muted/surface` 6.54·7.20. 모든 상태·텍스트 대비를 계측한 범위는 아니다. S-03 그림자 파일의 WP-2 변경은 없다. |
| 06 | `rg -n 'indexedDB\|navigator\|document\|window\|createObjectURL' app/src/data/notes.ts app/src/data/capture.ts` 호스트 참조 없음. DB와 미디어는 웹 분기, 네이티브는 WP-7 경계. |
| 07 | NFR-02 통과. |
| 08·09 | 실제 v1→v2, 삭제·복구·정리, 사용자 썸네일과 유형 잠금, 자동 분류 표·절차 얼굴을 검증했다. WP-2는 콜라주 알고리즘을 변경하지 않았다. |
| 10 | 새 경로 프런트 소스 및 번들 경계 대조, Markdown 원문 HTML 렌더 금지 브라우저 확인. 운영 비밀 스캔·배포 환경 검증은 범위 밖이다. |
| 11·12 | WP-2에 서버 링크 미리보기 수집 경로가 없어 WP-3 보안 검증 대상으로 남겼다. 용어와 비목표에 해당하는 신규 기능이 diff에 없다. |

## 5. 시각 검토

`app/test-results/layout-shots/`의 390·768·1150·1280px 홈/다중 입력/에디터/책장 대표 상태를 열었다. 다크·빈 상태도 별도 확인했다. 채택 시안 [WP-2 HTML](../시안/WP-2_시안.html)과 같은 브라우저 폭의 실구현 비교 PNG 12장은 `app/.expo/wp2-gate-pair-{home,editor,sheet}-{390,768,1150,1280}.png`에 있다. 시안의 화면 영역과 실구현 전체 프레임을 나란히 둔 비교이며, 메모·노트 수 등 fixture 차이가 있다.

| 폭 | Q1~Q9 관찰 |
| --- | --- |
| 390 | Q1/4 빠른 입력 및 에디터 제목의 우선순위가 보인다. 책장 시트는 표지 탭과 생성 버튼 모두 진한 채움이라 Q1 추가 확인. Q2/3 기준선 정렬, Q6 정보 순서대로 단일 열. Q5 빈 홈에 입력 안내. Q7 구조는 무채색, 표지에 콘텐츠 색. Q8 홈 헤더 원형 컨트롤 및 에디터 노트 선택 필은 시안의 상자 없는 헤더와 차이가 있다. Q9 에디터·책장 다크 글/입력 경계를 육안 확인했다. |
| 768 | Q1~4 주요 내용 순서는 390과 같고 에디터 본문과 태그 줄이 같은 기준선을 따른다. Q5 공통 빈 상태, Q6 단일 열을 유지한다. Q7/8 모서리·색 차이는 390 관찰과 동일. Q9 신규 다크 캡처는 390만 확인. |
| 1150·1280 | Q1~4 홈 본문은 중앙 최대 폭으로 두고 넓은 여백을 대칭 배치한다. 에디터의 큰 하단 빈 공간은 긴 화면과 고정 도구 바에서 생긴다. Q5 공통 빈 상태, Q6 단일 열. Q7/8 콘텐츠 색 및 좌측 띠 없는 카드 확인. Q9 신규 다크 캡처는 390만 확인. |

S-01 완료 버튼·개행 및 S-05 표지 종류·시기 설명 접기는 후속 승인 계약을 적용한 시안 차이다. S-02 도구는 구현된 기능 기준으로 노출한다. Q10~Q13의 최종 시각 판정은 사용자 검토에 남긴다. 추가로 `LAYOUT_STRICT=1`에서 390/768px 레이아웃 34건을 실행했으며 32건에 경고가 있었다. 주로 Expo 외곽 배경 G5b, `space-between` 간격 G8, 보이는 그룹 1개 A1, S-05 21px 폼 라벨 G7b였다. 기본 회귀의 실패와 구분해 DEF-014에 기록했다.

## 6. 결함 및 후속 처리

| ID | 등급 | 현상·원인 | 담당 및 기한 |
| --- | --- | --- | --- |
| DEF-007 | S2 | U-47이 다른 메모의 활성 첨부만 검사하여 소유자 변이를 놓침 | **해소** — 보강 U-47 보존·재검증(§7). 후속 게시 PR에 포함. H-ARCH-08, 테스트 규칙 §1.1 |
| DEF-008 | S2 | E-34가 실제 구버전→대기→탭 종료→신버전을 실행하지 않음 | **해소** — `pwa.spec.js` E-34b 추가·변이 2건 검증(§7). 테스트 규칙 §1.1 |
| DEF-009 | S2 | NFR-06 `persist()` 거부 조기 안내 미구현. D15가 결과를 버리도록 지정하며 안내 본체는 FR-SYN-07 | WP-3 시니어가 FR-SYN-07 명세에 거부→조기 안내 조건을 포함하고 해당 Step 완료 전 검증. H-ARCH-08 |
| DEF-010 | S3 | 진행·인수인계가 PR #15 머지 전 상태로 남음 | 현행 문서 갱신. H-DOC-02 |
| DEF-011 | S3 | WP-2B 파일 예상표 및 계획 PEND-06/07 처리 상태가 실제 diff·결정과 다름 | 다음 문서 갱신에 예상표를 실제 범위와 대조. PEND-06/07 관계는 §1에 근거 기록. H-DOC-02·06 |
| DEF-012 | S2 | WP-2-1 D5는 `decide` 전에 시계 값을 만들도록 지정하나 `updateEditorItem`에서 `deps.now()`를 내부 호출 | WP-3 동기화 계약 확정 전 시니어가 호출 경계를 일치시키거나 승인 계약을 갱신. H-ARCH-01·09 |
| DEF-013 | S3 | W1-04 `coldGoalMet` 출력이 최신 10초 계약 대신 3초를 비교함 | 기존 DEF-004/PEND-01 처리에서 함께 동기화. NFR-03 warm 미달은 DEF-004로 추적. |
| DEF-014 | S3 | 기본 배치 테스트는 통과했으나 엄격 모드에서 G5b/G7b/G8/A1 경고가 반복되고 헤더 모양의 시안 차이가 남음 | 다음 화면 변경 때 실제 접근성 문제와 규격 오탐을 대조. Q10~Q13 최종 판정은 사용자. H-ARCH-05 |

§6 원본 레지스트리는 `.team_docs/하네스_엔지니어링_규칙.md`에 갱신했다. 해당 파일은 이 체크아웃에서 Git 제외 대상이므로 위 표가 추적 가능한 관문 기록이다. 실기기·OS 설치/공유, 외부 링크 실제 재생·서버 인증/동기화, WP-4 콜라주 연결, 운영 배포 검증은 미실행이다.

## 7. 후속 마무리 (2026-12-11 11:45 KST / Windows / Claude)

- **판정 — 통과(WP-3 명세 착수 가능).** S1 0건. S2 DEF-007·008 해소, 타사 모델 교차 확인 완료·신규 S1/S2 없음. 남은 S2 DEF-009·012는 아래 선행 조건으로 WP-3 명세에 넣는다(WP-3 *구현*이 아니라 명세 착수를 막지 않음). 수행 모델 Claude는 WP-2-2·2-4 Codex 구현분의 구현 모델이 아니므로 교차 확인으로 센다.
- **기준 확인:** PR #15 `MERGED`(merge `476061b`), 로컬 `main == origin/main`(`git fetch` 후 동기). 관문 기록(`WP-2_관문.md` 미추적)·`진행`·`인수인계` 변경과 DEF-007 `notes.test.ts` 변경을 그대로 보존했다.
- **DEF-007:** `notes.test.ts` U-47 보강(다른 메모의 삭제 첨부 `deleted-other` 거부, 거부 뒤 DB 스냅샷 동일) 보존. `npm test` vitest 78/78·node 15/15, `npx tsc --noEmit` 0, `npm run lint` 0.
- **DEF-008:** `app/test/e2e/layout/pwa.spec.js`에 **E-34b** 추가. 같은 서버를 중계하며 `sw.js`의 BUILD_ID만 바꾸는 테스트 내 프록시(Chromium은 SW 스크립트 요청을 `page.route`로 가로채지 못해 context.route 시도는 실패했다)로 구버전 설치·제어 → 신버전 `update()` → 구 탭이 열린 동안 `waiting`·두 셸 캐시 공존·구 셸 오프라인 재진입 → 모든 탭 종료 → 새 탭에서 신 셸 하나만 남고(`messy-room-v1` 포함 구 캐시 삭제) 오프라인 재진입을 단언한다.
  - 실행: `WP2_BASE_URL=http://127.0.0.1:18391`(`serve -s dist`)에서 `pwa.spec.js` 7/7 통과.
  - 변이(생성물 `dist/sw.js`, 복원 후 해시·재통과 확인): ① activate의 구 캐시 삭제 필터를 `false`로 → E-34b 실패(구 캐시 +2 잔존) ② `install`에 `skipWaiting()` 추가 → E-34b 실패(`waiting` 단계 미관찰).
- **교차 검증(WP-2-2 `1a05319`, WP-2-4 `6691a14`·`122eee8`) — 정적 대조 + 위 전체 실행:**
  - `notes.ts` `createBook/updateBook/deleteBook`: 쓰기·소프트 삭제·표지 blob 교체가 각각 단일 `db.transact`, 행 존재·삭제 여부는 트랜잭션 안에서 판정, 기본 노트 삭제 차단(`default_book`)·`deleteBook('delete')` 첨부 연쇄 확인. `refreshEditorItem`의 늦은 응답 폐기(`cached !== previous`), `updateEditorItem`의 필드별 기준값 충돌(`editor_conflict`)·최종 노트 활성 확인 확인. `BookSheet` `write()`는 `pendingRef` 재진입 차단과 `finally` 복구 확인. `MemoEditor`는 `queueRef` 직렬화·세션/revision 가드 확인.
  - 발견: S1·S2 없음. DEF-012(`updateEditorItem` 트랜잭션 콜백 안 `deps.now()`, notes.ts:673)는 재확인 — 콜백은 순수하고 부작용 없어 실제 오작동은 없으나 계약 표기 차이이므로 WP-3 선행 조건 유지.
  - 한계: 이번 교차 확인은 새 변이 시험을 이 구간에 하지 않았다(변이는 관문의 3곳 + E-34b 2곳). 실기기·Safari는 미검증.
- **WP-3 착수 선행 조건(명세 단계에서 처리):** ① DEF-009 FR-SYN-07 명세에 `persist()` 거부→조기 안내 조건 ② DEF-012 시계 호출 경계 일치 또는 계약 갱신 ③ 미푸시 tombstone 정리 금지(진행 §5). DEF-013은 DEF-004/PEND-01과 함께, DEF-014는 다음 화면 변경 때.
- **Git:** 로컬 변경만 있고 커밋·push·PR은 하지 않았다(범위 밖 지시 없음). 게시 대상: `notes.test.ts`(DEF-007), `pwa.spec.js`(DEF-008), 문서 4종.
