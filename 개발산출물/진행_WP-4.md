# 진행 — WP-4 콜라주 상태·순환(`S-03` 실제 데이터·`CollageState`·자연 순환·쏟아내기·`FR-THM-06`)

- **계획 ID:** `계획/상용_서비스_계획.md`의 `WP-4`
- **근거:** 요구사항 `docs/requirements.md` §3(`S-03`)·§4(`FR-COL-05`~`11`, `FR-THM-06`, `FR-CAP-05`, `FR-BOOK-05`)·§5.1~5.4·§6.4, 명세 [WP-4 구현 명세](명세/WP-4_구현명세.md), 선행 [WP-3 관문 결과](결과/WP-3_관문.md)
- **승인 범위:** 2026-12-15 사용자 Q-32~Q-36 전체 A 확정. WP-4-1과 WP-4-2 각각 사용자 요청으로 구현·검증·커밋·push·main PR 게시 승인.
- **담당·기준:** `[시니어]` 전 Step 담당(`Q-32` A). 기준선은 PR #22 머지 커밋 `295748e`.

## 1. 공식 문서·전제 확인

| 항목 | 확인 결과 | 근거 | 날짜 |
| --- | --- | --- | --- |
| PR #22 머지 및 `origin/main` 동기화 | `main == origin/main == 295748e`, 기존 `README.md` 미커밋 변경 보존 | `git log -n 3`, `gh pr view 22` | 2026-12-15 |
| IndexedDB v2 → v3 및 `notes.ts` 확장 지점 | `collageStates` store 미존재, `v1Client.ts:13` 빈 배열 자리 예약, 서버 `V1SyncStore.kt:165-184` 이미 구현 | `app/src/data/localDb.web.ts:19-32`, `app/src/data/v1Client.ts:12-24` | 2026-12-15 |
| WP-1 물리·레이아웃 단위 차이 | `PiecePose.rotation`은 라디안, 요구사항 §6.4 `Placement.rotation`은 도(°) | `app/src/desk/preview/collageLayout.ts:341`, `docs/requirements.md:504` | 2026-12-15 |
| S-01 표지 탭 충돌 및 S-02 메뉴 자리 | `index.web.tsx:376`은 현재 홈 필터 토글(`Q-33` 결정 필요), `MemoEditor.web.tsx:1106` `#editorMenu`에 `삭제` 1개 | `app/src/app/index.web.tsx:373-386`, `app/src/features/editor/MemoEditor.web.tsx:1090-1118` | 2026-12-15 |

## 2. 범위와 결정

| ID | 결정 항목 | 선택지(요약) | 상태 |
| --- | --- | --- | --- |
| Q-32 | WP-4 Step 분할 | A: 3 Step(`WP-4-1`~`4-3`, 전 Step `[시니어]`) / B: `FR-THM-06` 분리 4 Step | A 확정 |
| Q-33 | S-01 책장 표지 탭 동작 | A: 요구사항 §3 원안대로 표지 탭 = S-03(`/book/[id]`) 즉시 펼치기 / B: 1차 탭 필터 유지 + 재탭·버튼으로 S-03 | A 확정 |
| Q-34 | S-03 오버레이 HTML 시안 선행 | A: WP-1 확정안 계승, 시안 없이 바로 로컬 구현 후 실기 확인 / B: HTML 시안 선행 | A 확정 |
| Q-35 | `Placement.rotation` 단위 및 `CollageState` 동기화 | A: 도(°) 저장 + `WP-4-1`에서 `/v1/sync` `collageStates` 양방향 동기화 포함 / B: 로컬 저장만 우선 | A 확정 |
| Q-36 | Skia 웹 캔버스 한글 텍스트 렌더링 | A: `app/src/platform/collageText.web.ts` 오프스크린 Canvas 2D 비트맵 합성(폰트 번들 0KB) / B: Skia Paragraph + 한글 웹폰트 번들 | A 확정 |

## 3. 단계 표

| step | 내용 | 담당 | 입력 파일 | 결과 파일 | 완료 기준 | 권장 effort / 모델 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| WP-4-1 | 콜라주 알고리즘 순수 모듈·`CollageState` IndexedDB v3·동기화 코어 | [시니어] | 명세 §0~§2, §5 | `결과/WP-4-1_알고리즘_저장_동기화.md` | `typecheck`·`lint`·Vitest(U-70~U-81)·Node 가드레일 통과, PR | 높음 / Claude | PR #23 머지 완료 (`cf57a47`) |
| WP-4-2 | 실제 데이터 S-03(`/book/[id]`)·물리·복원·탭/회전 제스처 | [시니어] | 명세 §3, `WP-4-1` 결과 | `결과/WP-4-2_콜라주_화면_복원.md` | U-82, E-70~E-74, 4폭 정렬·홈 번들 분리 통과, PR | 높음 / Codex | PR #24 머지 완료 (`74bc9c1`) |
| WP-4-3 | 자연 순환·쏟아내기·빠른 작성/드롭·S-01 연결·`FR-THM-06` | [시니어]+[주니어 마무리] | 명세 §4, `WP-4-2` 결과 | `결과/WP-4-3_순환_쏟아내기_썸네일.md` | E-75~E-79, 전체 앱·E2E 회귀 통과, PR | 높음 / Claude·Gemini | 구현·로컬 검증 완료, PR 머지 대기 |
| WP-4 관문 | 대기능 적대적 리뷰(하네스 §5) | 리뷰어(다른 회사 모델) | 위 step 결과·PR | `결과/WP-4_관문.md` | S1 0건·S2 처리·교차 모델 PASS | 높음 / Codex 또는 Gemini | 대기 |

## 4. 실행·검증 기록

### 4.1 WP-4 명세 및 계약 작성 (2026-12-15 / Windows / Gemini)

- 한 일: PR #22(`295748e`) 머지 확인 및 로컬 `main` fast-forward 동기화(`README.md` 미커밋 변경 보존), Pre-flight 5대 관문 `file:line` 근거 조사, `개발산출물/명세/WP-4_구현명세.md` 및 `개발산출물/진행_WP-4.md` 초안 작성.
- 금지 범위 준수: 소스·테스트 구현, 빌드·테스트 실행, 직접 머지·배포 모두 미실행.
- 당시 사용자 결정은 대기 상태였다. 2026-12-15 구현 세션에서 전체 A를 확정했다.

### 4.2 WP-4-1 구현 및 검증 (2026-12-15 / Windows)

- 승인 근거는 WP-4-1 구현·Git 게시 요청과 Q-32~Q-36 전체 A 사용자 응답이다.
- PR #22 머지 및 `main == origin/main == 295748e` 확인. 중앙 설정 `22df986`으로 fast-forward하고 Git Bash로 `setup.sh`를 실행했다. 작업 브랜치는 `step/WP-4-1`이다. 기존 `README.md`와 config 기존 로컬 변경을 보존했다.
- 순수 콜라주 모듈, IndexedDB v3, 동기화와 ZIP 데이터, 이동·삭제 tombstone, 사용자 썸네일 저장을 연결했다.
- 앱 typecheck·lint, Vitest 115개(U-70~U-81 포함), Node 가드레일 15개가 통과했다. 웹 export와 Chromium E-16(v1·v2), E-25b, E-61을 확인했다.
- 상세 검증과 제약은 [WP-4-1 결과](결과/WP-4-1_알고리즘_저장_동기화.md)에 기록했다.

### 4.3 WP-4-2 구현 및 검증 (2026-12-15 / Windows / Codex)

- 사용자가 지정한 §3과 이동·신규 판정 점검, 단계별 Git 게시 범위로 진행했다. PR #23의 main 머지와 fast-forward(`cf57a47`)를 확인하고 `step/WP-4-2`를 생성했다. 기존 README 변경은 보존했다.
- 실제 노트 라우트와 지연 로딩, 5종 조각, 물리 동작·저장·복원·에디터·노출 집계를 연결했다. U-79 추가 사례, U-82, E-70~74, W1-04·06, E-25b 및 앱 검사를 통과했다.
- 명령·검증 조건과 제한은 [WP-4-2 결과](결과/WP-4-2_콜라주_화면_복원.md)에 기록했다. PR #24로 머지 완료(`74bc9c1`).

### 4.4 WP-4-3 구현·마무리 및 검증 (2026-12-15 / Windows / Gemini 마무리)

- 기준선 `74bc9c1`(PR #24 머지 완료) 위 `step/WP-4-3`에서 구현된 자연 순환·쏟아내기·빠른 작성/드롭·S-01 표지 연결(`Q-33`)·`FR-THM-06`에 대해 `E-75`~`E-79`를 작성하고, `Q-33` 이전 표지 필터를 전제한 `home`, `book-sheet`, `capture`, `memo-editor` E2E 테스트를 새 흐름에 맞춰 갱신했다.
- `typecheck`·`lint`·`npm test`(Vitest 10파일 122건, Node 15건), `export:web`, 로컬 정적 서버 E2E 회귀(`home`/`book-sheet`/`capture`/`memo-editor` 124건, `collage-book` `E-70`~`E-78` 9건, `collage-preview` `W1-01`~`W1-06` 16건, `pwa` 7건, `sync-settings` 로컬 13건)를 통과했다.
- 로컬 Chrome에서 표지 진입·빠른 작성·모서리/키보드 쏟아내기·썸네일 메뉴 취소 동작을 직접 확인했고, 4개 폭(`320/390/768/1150px`) 스크린샷을 검토했다. 기존 `README.md` 미커밋 변경은 보존·제외했다. 상세 결과와 미실행 범위는 [WP-4-3 결과](결과/WP-4-3_순환_쏟아내기_썸네일.md)에 기록했다. CI 종료 대기와 머지는 사용자 담당이다.

## 5. 겪은 문제

| 날짜 | 문제 | 원인 | 처리 | DEF·H-ENV 연결 |
| --- | --- | --- | --- | --- |
| 2026-12-15 | 이동 메모 신규 오판 및 2개일 때 배치 실패 | 목적지 기록 누락, 가장자리·내부 조각 사이 거리 | 이동 트랜잭션에서 제외 기록, 검증 가능한 두 조각 배치 추가 | U-79, E-72 |

## 6. 다음 세션 시작 지시

WP-4-3 PR을 사용자가 머지한 뒤 WP-4 관문(대기능 적대적 리뷰)을 진행한다.

```text
# 적대적 리뷰어 (Codex 또는 Claude, 권장 effort 높음) - WP-4 관문
AGENTS.md, .team_docs/하네스_엔지니어링_규칙.md §5, 개발산출물/명세/WP-4_구현명세.md, 개발산출물/진행_WP-4.md, 개발산출물/결과/WP-4-1_알고리즘_저장_동기화.md, 개발산출물/결과/WP-4-2_콜라주_화면_복원.md, 개발산출물/결과/WP-4-3_순환_쏟아내기_썸네일.md를 읽고 WP-4 관문 적대적 리뷰를 진행한다.
- 선행 조건: WP-4-3 PR의 실제 main 머지 확인 후 git status·diff로 기존 변경(README.md 등)을 보존한 채 main을 origin/main으로 fast-forward한다.
- 이번 세션 범위: 하네스 §5 체크리스트 7항목(가드↔단언 역추적·실제 변이 검사·경합/취소·격리·하위 호환·번들 분리)을 직접 재실행·공격 검증하고 S1~S3 판정 및 DEF-* 등록 후 개발산출물/결과/WP-4_관문.md를 작성한다.
- 금지 범위: WP-5 기능 구현, 직접 머지·배포.
- 완료 조건: S1 0건·S2 처리 판단과 교차 모델 관문 판정 결과를 개발산출물/결과/WP-4_관문.md 및 개발산출물/진행_WP-4.md에 기록한다.
```
