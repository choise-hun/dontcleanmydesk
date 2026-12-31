# WP-7R-4 결과 — 새 표지 쓰기와 동기화 호환성 (PEND-09)

> [세부 명세](../명세/WP-7R-4_구현명세.md) · [진행 §12](../진행_WP-7R.md) · 기준 `main` `e449750` (PR #57 머지 확인)

## §4a WP-7R-4a 서버 최소 쓰기 버전 강제

- **대상:** 브랜치 `step/WP-7R-4a`, 기준 `main` `e449750`, 코드 커밋 `cb40ff0`, [PR #58](https://github.com/choise-hun/dontcleanmydesk/pull/58) (최소 step 마감)
- **환경:** macOS(기준 소스) → 원격 빌드 서버 Linux `6.8.0-155-generic`, 전용 loopback PostgreSQL `17.12` 컨테이너 및 별도 H2 메모리 DB, Ktor `testApplication` (브라우저·SW `BUILD_ID` 해당 없음), `ZINE_WRITE_ENABLED` 기본 OFF(시험 store에서만 ON), 합성 UUID 계정 별칭 `A`/`B`
- **수행:** 시니어 §0 구현·타깃 검증(2026-12-30) + 주니어 4단계 검토·문서·PR/CI 마무리(2026-12-30)
- **원본 증거:** `~/Documents/RemoteBuild/evidence/20261230-173237-WP-7R-4a/` (`sources.sha256`, `artifacts.txt`, `red.{log,xml}`, `first.{log,xml}`, `full.{log,xml}`, `version.{log,xml}`, `base.{log,xml}`, `h2.{log,xml}`, `h2-auth.xml`, `green.{log,xml}`, `green-auth.xml`)

### 1. 바꾼 파일

| 경로 | 변경 | 줄 수 |
| --- | --- | --- |
| `server/src/main/kotlin/desk/room/Application.kt` | CORS에 `X-Sync-Write-Version`(`SYNC_VERSION_HEADER`) `allowHeader`·`exposeHeader` 추가 | +3 |
| `server/src/main/kotlin/desk/room/v1/V1Auth.kt` | `V1Services.create`에서 `env["ZINE_WRITE_ENABLED"] == "true"`일 때만 `zineWriteEnabled` ON 주입 | +1 / -1 |
| `server/src/main/kotlin/desk/room/v1/V1SyncModels.kt` | `MAX_SAFE_TIME`, `BookBase`, 요청 전용 `SyncWriteRequest`(`explicitNulls = true`, 문자열·소수·범위 외 정수 거부, `books`↔`bookBases` 1:1 검증) 추가, 응답 `conflicts`용 `SyncPushRequest` 유지 | +43 / -1 |
| `server/src/main/kotlin/desk/room/v1/V1SyncStore.kt` | `/sync/push` 인증→버전(`2`)→파싱 순서 강제(412), `/sync/pull` 성공 응답에 `X-Sync-Write-Version: 2` 추가, 계정 잠금 뒤 첫 write·`nextval` 전 `applyBooks`(기준·표지·기본 책상 강등 시각 `checkDefaultTimes` 검사) 적용 | +89 / -2 |
| `server/src/test/kotlin/desk/room/V1AuthTest.kt` | 정상 대조군 `/v1/sync/push` 호출에 `X-Sync-Write-Version: 2` 헤더 및 `"bookBases":[]` 추가 | +2 / -1 |
| `server/src/test/kotlin/desk/room/V1SyncTest.kt` | `@AfterTest closePool()`, `batch`/`requestPush` 헬퍼 갱신, `S-12` sentinel 계정별 분리, V1~V3 검증 테스트 추가(총 15건) | +294 / -7 |
| `개발산출물/명세/WP-7R-4_구현명세.md` | WP-7R-4 세부 명세 및 §7 A~D 승인·4a 서버 V1~3 타깃 통과 기록 | 신규(120줄) |
| `개발산출물/결과/WP-7R-4_새표지쓰기.md` | §4a 검증·증거·CI/리뷰 기록 | 신규 |
| `개발산출물/진행_WP-7R.md` | §12·12.1 4a 진행·4단계 마감 상태 반영 | 갱신 |
| `개발산출물/인수인계_메모.md` | 4a PR 마감 상태 및 4b 선행 조건 현행화 | 갱신 |

- **주니어 SHA-256 대조 (2026-12-30):** 로컬 6개 서버 파일의 SHA-256이 원격 증거 `sources.sha256`와 모두 일치하고 `server/build.gradle.kts` 원복(`63411128...`) 및 `git diff --check` 통과를 확인했다. 이후 서버 코드 변경이 없어 타깃 테스트를 중복 재실행하지 않았다.

### 2. 확인 명령과 출력

공통 명령: `~/Documents/RemoteBuild/desk backend` → `bash gradlew build --no-daemon --max-workers=2 -Pkotlin.compiler.execution.strategy=in-process --console=plain` (실행 중에만 `tasks.test.filter.includeTestsMatching("desk.room.V1SyncTest")` 및 `"desk.room.V1AuthTest.T1*"` 지정 후 `build.gradle.kts` 원복, PostgreSQL은 `WP32_TEST_POSTGRES_URL` 주입).

```text
# PostgreSQL 17.12 최종 (green.log, 2026-12-30 17:32:37 KST, rc 0)
> Task :test
> Task :check
> Task :build

BUILD SUCCESSFUL in 8s
8 actionable tasks: 1 executed, 7 up-to-date
# green.xml: desk.room.V1SyncTest tests="15" skipped="0" failures="0" errors="0"
# green-auth.xml: desk.room.V1AuthTest tests="1" skipped="0" failures="0" errors="0"
```

```text
# H2 메모리 최종 (h2.log, 2026-12-30 17:32:22 KST, rc 0)
> Task :test
> Task :check
> Task :build

BUILD SUCCESSFUL in 18s
8 actionable tasks: 7 executed, 1 up-to-date
# h2.xml: desk.room.V1SyncTest tests="15" skipped="0" failures="0" errors="0"
# h2-auth.xml: desk.room.V1AuthTest tests="1" skipped="0" failures="0" errors="0"
```

- **산출물 확인 (`artifacts.txt`):** `build/libs/messy-room-server-0.1.0.jar` SHA-256 `1e621439c721d3ecb9dcf78dc01bea70b6060cf46dbef6c052c7a08f4d7acda6`, 신규 클래스(`SyncWriteRequest`, `BookBase`, `V1SyncStore`, `ApplicationKt`) 및 distributions ZIP/TAR 내부 JAR 바이트 일치·CRC OK 확인.

### 3. V1~V9 검증 판정표

| ID | 대상·조건 | 빌드/환경·시각 | 명령·종료 코드 | 기대 / 실제 (Red→Green·변이 포함) | 판정·증거 |
| --- | --- | --- | --- | --- | --- |
| V1 | 버전 누락·우회·오분류, 인증 우선, OPTIONS·pull 헤더 노출 | `e449750`+4a, Linux/PG17.12·H2, Ktor `testApplication`(브라우저/SW 해당 없음), OFF, 계정 A, 2026-12-30 17:28~17:32 KST | `desk backend` 타깃 필터 (`V1SyncTest`+`V1AuthTest.T1*`) · Red rc 1 / 변이(`version`) rc 1 / Green·H2 rc 0 | Red: 기존 코드 412→400. 변이(버전 누락 허용): `V1` 412 기대 vs 400 실패(`version.xml`). 복원 후 401 우선·모든 거절값/중복/대체 412·깨진 본문 400·정상 200·CORS/pull `X-Sync-Write-Version: 2` 통과 | **통과(서버)** · `E/red.xml`, `E/version.xml`, `E/green.xml`, `E/h2.xml` |
| V2 | 최신 시각의 낡은 기준·부분 커밋·타 계정 격리·OFF/ON 표지 게이트·기본 책상 강등 시각 | 동일 (`e449750`+4a, PG17.12·H2, 기본 OFF/시험 store ON, 계정 A·B, 17:28~17:32 KST) | 동일 · Red rc 1 / Green·H2 rc 0 | Red: 낡은 기준 409 기대 vs 200 실패(`red.xml`). 복원 후 409/403/400 거절 전후 A·B 4테이블 payload·seq·기본값·시퀀스·pull 불변, 정상 변경·삭제·복원 통과 | **통과(서버)** · `E/red.xml`, `E/green.xml`, `E/h2.xml` |
| V3 | 동시 경합(`FOR UPDATE` 잠금 대기 1→2)·취소 전파·중간 예외 rollback·응답 유실 재조회 | 동일 (`e449750`+4a, PG17.12 `pg_blocking_pids`·H2, OFF, 계정 A, 17:31~17:32 KST) | 동일 · 변이(`base`) rc 1 / Green·H2 rc 0 | 변이(기준 검사 제거): `[200, 409]` 기대 vs `[200, 200]` 실패(`base.xml`). 복원 후 200/409 1건씩, 커밋 전 취소·S-12 SQL 예외 rollback, 응답 폐기 후 재조회·재전송 중복 없음 통과(실제망 단절은 모사) | **통과(서버)** · `E/base.xml`, `E/green.xml`, `E/h2.xml` |
| V4~V9 | 구 탭·캐시·구 앱·오프라인(V4), 대기 유실·재시도(V5), 재조정·타 계정 노출(V6), 선택·저장·중단(V7), 독립 기기 복원(V8), ZIP 내보내기(V9) | — | 미실행 | 4b·4c 클라이언트 구현 범위 | **미실행 (4b·4c 예정)** |

- **미실행 범위:**
  - 전체 회귀 미실행 — 중간 step 끝(`WP-7R-4c` 4단계)에서 1회 일괄 실행 예정.
  - `WP-7R-4b`·`WP-7R-4c` 클라이언트 변경, V4~V9, 실제망 응답 단절·운영 프록시 헤더 전달·실기기 확인, 신규 표지 쓰기 개방(`ZINE_WRITE_ENABLED=true` 운영 전환), 12/14 사진 가로 이탈(`−0.159px`) 수정.

### 4. 리뷰·CI

| 지적(링크) | 판단(반영/미반영/이미 해소/범위 밖) | 근거·검증 |
| --- | --- | --- |
| [`chatgpt-codex-connector[bot]`](https://github.com/choise-hun/dontcleanmydesk/pull/58#issuecomment-8215233557) (`cb40ff0`) | 지적 없음 | `status: completed`, `has_any_findings: false`, `has_unresolved_findings: false`, 미해결 리뷰 스레드 0건 |

- 코드 head(`cb40ff0`) CI: [Actions run #52713489306](https://github.com/choise-hun/dontcleanmydesk/actions/runs/52713489306) — 4/4 통과 (`CI ok`, `Detect code changes`, `app`, `server`)
- 주니어 체크리스트 점검: `.team_docs/주니어_체크리스트.md` 및 `.team_docs/주니어_체크리스트_kotlin-ktor.md` 대조 완료(기존 에러 envelope·401→412→400→409/403 순서·안전 정수 파싱·`FOR UPDATE` 잠금 후 조회·취소 전파 및 롤백·사전 거절 DB/시퀀스 무변경 단언·비밀값/원격 DB URL 부재·UTF-8/LF 확인).

### 5. 명세와 달라진 점

- 없음. 세부 명세 §3(4a 서버 계약안 A)과 I1~I3, V1~V3를 그대로 충족했다.

### 6. 다음 step에 넘길 것

- 다음 단계는 `WP-7R-4b`(대기 쓰기 보존·재조정안 B, 시니어 §0).
- **선행 조건:** 사용자가 4a PR을 머지하고 로컬 `main`을 안전하게 동기화한 뒤 착수한다.
- 신규 표지 쓰기(`ZINE_WRITE_ENABLED`)는 기본 OFF, R-2 전체 수용은 V1~V9 실증 완료 전까지 보류를 유지한다.

---

## §4b WP-7R-4b 대기 쓰기 보존·재조정안 B

- **대상:** 브랜치 `step/WP-7R-4b`, 기준 `main` `b7e06ce` (PR #58 머지 확인), [PR #59](https://github.com/choise-hun/dontcleanmydesk/pull/59) (최소 step 마감, 초기 head `ec61636` + 시니어 3-P P2 4건 보완)
- **환경:** macOS Darwin `27.2.0` arm64, Node `v24.16.0`, Chromium `161.0.8219.4`, 원격 빌드 서버(`~/Documents/RemoteBuild/desk`, Android x86_64 에뮬레이터 `emulator-5564` 및 웹 export), 격리 iOS 시뮬레이터(iPhone Duo `27.2`), `EXPO_PUBLIC_ZINE_WRITE_ENABLED` 기본 OFF, 합성 계정 별칭 `A`/`B`·`owner`/`other`, 운영 접속 없음
- **수행:** 시니어 §0 구현·타깃 검증(2026-12-30) → 주니어 4단계 PR #59 게시(2026-12-30) → 시니어 3-P P2 4건 핀포인트 수정·타깃 검증(2026-12-31) → 주니어 4단계 검토·문서·PR/CI 마무리(2026-12-31)
- **원본 증거:**
  - 원격 빌드·Android 증거: `~/Documents/RemoteBuild/evidence/20261230-181433/` (1차), `~/Documents/RemoteBuild/evidence/20261231-091939/` (3-P: `inputs.json`, `android.log`, `apk.sha256`, `ui.log`, `home/more/menu/settings/back/return.{png,xml}`), APK `~/Documents/RemoteBuild/artifacts/20261231-091944/desk-debug.apk`
  - Mac 일시 증거(Git 미포함): `/tmp/wp74b/` (1차), `/tmp/desk59.V9rU1y/` (3-P: `red`, `redNewer`, `redDeleted`, `finalP2`, `finalSuites`, `typesFinal`, `lintFinal`, `web`, `android`)

### 1. 바꾼 파일

| 경로 | 변경 | 줄 수 |
| --- | --- | --- |
| `app/src/data/localDb.web.ts` | IndexedDB `collage-notes` v3→4, `onblocked` 시 기존 DB 삭제 없이 다른 탭 종료 안내 | +2 / -2 |
| `app/src/data/sqliteDb.ts` | SQLite `SCHEMA_VERSION` 1→2, 기존 DB(v1)는 테이블 재생성 없이 `PRAGMA user_version = 2`만 이관 | +2 / -2 |
| `app/src/data/syncWrite.ts` | `syncWriteV2` 메타·소유자/계정 세대·로컬 변경 세대·기준(`base`/`absent`/`unknown`)·보류 후보/제안·복사 가능 판정(`canCopy`, `proposal` 등) 신규 | 신규(374줄) |
| `app/src/data/notes.ts` | `init` 내 구 DB 메타 이관, 쓰기 트랜잭션 세대 갱신, 보류 파일 참조 보호, `markSynced`(3-P: `noOps` 검증·DEF-018 열람값 비교 제외)·`applyRemoteChanges`·`compare` 내 `nextDefaultBookId` 원자 갱신·`switchAccount` 세대/소유자 검사 | +277 / -36 |
| `app/src/data/v1Client.ts` | `/v1/sync/push`에 `X-Sync-Write-Version: 2`·`bookBases` 전송, `/v1/sync/pull`에 `cache: 'no-store'` 및 응답 `writeSupported` 헤더 판독 | +10 / -3 |
| `app/src/data/syncEngine.ts` | 지원 확인·미해결 보류 검사·500행 분할 및 응답 집합 검증(3-P: 누락 collage `pullAll` no-op 재확인)·push cursor 무시·`writeBlock` 상태·계정 전환 차단 시 `countUnsynced` 포함 검사·확인 직전 재조회 | +381 / -139 |
| `app/src/pwa.web.ts` | `withSyncLock`(Web Locks) 추가 및 `AUTH_KEY` 변경 감지로 탭 간 계정 전환·송신 직렬화 | +4 / -1 |
| `app/src/features/settings/useWriteReview.ts` | 설정 검토 상태 훅(`useWriteReview`): 원격 기본 비교·선택·결과·대상 1건 폐기 재확인·요청 순번(`seq`) 취소 처리 | 신규(161줄) |
| `app/src/features/settings/useLoginFlow.ts` | `AccountMismatch`의 `cause.blocked` 시 기존 계정 검토 안내 후 로그인 화면 유지 | +1 |
| `app/src/features/settings/settings.module.css` | `.review`·`.review label` 스타일(15px 본문, 44px 이상 터치 영역) 추가 | +3 |
| `app/src/app/settings.web.tsx` | A안 동기화 카드 내 `WriteReview` 펼침(`key={sync.user.id}`), 기존 `syncHeading`·`settingsSyncNow`·`settingsSyncError` 유지 | +53 / -4 |
| `app/src/app/settings.tsx` | 네이티브 설정 동기화 카드 내 `WriteReview` 펼침(`key={sync.user.id}`), 기존 `settingsSyncNow`·`settingsSyncError` 유지 | +33 / -4 |
| `app/src/data/notes.test.ts` | 보류·세대·소유자·계정 교체 차단 단위 테스트 추가 및 기존 자동 덮어쓰기 기대를 보존 단언으로 갱신 | +172 / -28 |
| `app/src/data/sqliteDb.test.ts` | SQLite v1→v2 무파괴 이관 및 데이터 보존 테스트 추가 | +22 |
| `app/src/data/syncEngine.test.ts` | V3·V5·V6 경합·거절·재시도 억제·재조정·계정 격리 단위 테스트 + 3-P P2 4건 회귀 테스트(8케이스) 추가 | +309 / -27 |
| `app/src/data/v1Client.test.ts` | `X-Sync-Write-Version: 2` 요청/응답 헤더 및 `bookBases` 전송 테스트 추가 | +18 |
| `app/test/e2e/layout/write-review.spec.js` | V4·V6 v3→v4 업그레이드·blocked·파일 보존·A안 4폭 레이아웃 검사·검토/반영 E2E 신규 | 신규(133줄) |
| `개발산출물/시안/WP-7R-4b_시안.html` | §4.2.5 A/B/C 시안 후보 보존(사용자 A안 확정) | 신규(27줄) |
| `개발산출물/명세/WP-7R-4_구현명세.md` | §4.2.5 시안 A 확정 기록 추가 | +2 |
| `개발산출물/진행_WP-7R.md` | §12.2 4b 시니어 구현·검증 및 4단계 마감 기록 | 갱신 |
| `개발산출물/결과/WP-7R-4_새표지쓰기.md` | §4b 검증·증거·CI/리뷰 기록 추가 | 갱신 |
| `개발산출물/인수인계_메모.md` | 4b PR 마감 상태 및 4c 선행 조건 현행화 | 갱신 |

- **주니어 대조 (2026-12-30 / 2026-12-31 3-P):**
  - 1차(2026-12-30): `evidence/20261230-181433/inputs.json` 기준 `app/` 274개 파일 SHA-256 0건 불일치 확인.
  - 3-P(2026-12-31): `evidence/20261231-091939/inputs.json` 기준 `app/` 274개 파일 SHA-256 현재 작업 트리와 **0건 불일치** 확인. `desk-debug.apk`·`apk.sha256` 일치(`2564d3ca...`), `ui.log` PASS(`pid 1654`), `/tmp/desk59.V9rU1y/` Red→Green(`red`, `redNewer`, `redDeleted` rc 1 → `finalP2` 8/8, `finalSuites` 134/134, `typesFinal`, `lintFinal`, `web` `BUILD_ID=0c2a163178fa` rc 0) 대조 완료.
  - 3-P 변경 파일 UTF-8(BOM 없음)·LF·비밀값 부재·`git diff --check` 통과 및 디자인·가드레일 규칙 검사(15/15) 재통과 확인.

### 2. 확인 명령과 출력

```text
# 1차 시니어 타깃 단위 테스트 (/tmp/wp74b/green10, 2026-12-30 18:03:08 KST, rc 0)
# cd app && node_modules/.bin/vitest run src/data/{sqliteDb,syncEngine,notes,localDb,v1Client,exportZip}.test.ts
 Test Files  6 passed (6)
      Tests  167 passed (167)
   Duration  652ms

# 3-P 시니어 타깃 단위 테스트 (/tmp/desk59.V9rU1y/{finalP2,finalSuites}, 2026-12-31 09:18:24 KST, rc 0)
# cd app && node_modules/.bin/vitest run src/data/syncEngine.test.ts -t P2
 Test Files  1 passed (1)
      Tests  8 passed | 43 skipped (51)
# cd app && node_modules/.bin/vitest run src/data/{syncEngine,notes}.test.ts
 Test Files  2 passed (2)
      Tests  134 passed (134)

# 3-P typecheck / lint (/tmp/desk59.V9rU1y/{typesFinal,lintFinal}, rc 0)
> messy-room@1.0.0 typecheck -> tsc --noEmit (rc 0)
> node_modules/.bin/eslint src/data/{syncEngine,syncEngine.test,notes}.ts (rc 0)
```

```text
# 주니어 추가 타깃 가드레일 검사 (2026-12-31, rc 0)
# cd app && node --test test/design_rules.test.js test/guardrail_checklist.test.js
ℹ tests 15
ℹ pass 15
ℹ fail 0
```

- **웹 표준 빌드 (`~/Documents/RemoteBuild/desk web`, 2026-12-31 3-P, rc 0):** 274파일 입력 검증 SHA-256 `0ab1a7b8775788132c268d32b731846f85b00e1dd60dad5993cd79fea4c3c16c`, SW `0c2a163178fa` (precache 67).
- **Android 표준 빌드·설치 (`~/Documents/RemoteBuild/desk android` & `apk`, 2026-12-31 3-P, rc 0):** `assembleDebug` x86_64 `BUILD SUCCESSFUL` (376 tasks), `desk-debug.apk`·`apk.sha256` 일치(`2564d3ca328d7cb59cd70f5a7eee4ce8491feb4c752f6843fbfb0dcddb24f1c0`), `ui.log`: `PASS: home > menu > settings > home, pid 1654` (비로그인 기본 동선).
- **웹 A안 4폭 스크린샷 확인 (`prod-review-{390,768,1150,1280}.png`, `write-review.spec.js` `checkLayout` fails=0):** 390/768/1150/1280 폭 모두 1열 설정 카드 안 동기화 대기 수 아래 펼침, 이 기기/서버 값 비교·체크박스·결과·단일 주 행동(`서버 값 유지`)·보조 행동(`나중에 결정`)·`지금 동기화` 비활성, 가로 넘침·겹침·44px 미만 버튼 0건.

### 3. V3~V6 검증 판정표 (4b 클라이언트 범위)

| ID | 대상·조건 | 빌드/환경·시각 | 명령·종료 코드 | 기대 / 실제 (Red→Green·변이 포함) | 판정·증거 |
| --- | --- | --- | --- | --- | --- |
| V3 (클라이언트) | 응답 유실 재조회·증분 pull·지연 응답 무효화·양쪽 필드 합성(+1 단조 증가) | `b7e06ce`+4b, macOS Node 24, 합성 계정, OFF, 2026-12-30 17:46~18:07 KST | `vitest` 6파일(167건)·`4b supplemental`(5건) · Red rc 1 / 변이 0·4 rc 1 / Green rc 0 | Red: V3~6 8건 실패. 변이 0(로컬 세대 비교 제거)·4(후보 재확인 제거) 각 rc 1 검출 후 복원 167/167 통과 | **통과(클라이언트 단위)** · `/tmp/wp74b/{red,green10,mutation0,mutation4,extra}` |
| V4 (웹·iOS 이관) | 웹 구 캐시 셸(SW `2294cd4b8d4e`, IDB v3) 오프라인→412→v4 업그레이드·blocked·구 탭 저장 거부·4b 교체, iOS v1→v2 무파괴 이관 | Chromium 161 / 격리 iOS Duo 27.2 Debug, 2026-12-30 17:55~18:05 KST | `old.js`·`round.js`·`e2eprod`·`ios` · 모두 rc 0 (Red `redUI` rc 1) | 구 탭 blocked 뒤 닫고 재시도 시 `files` `abc` 유지·v3 재개방 `VersionError`, 4b 교체 후 `zine-3` 유지·이름만 1회 전송·`A.zip` 확인. iOS v1→2에서 `issue`·cursor 42·파일 SHA-256 유지 및 `unknown`/`review` 확인 | **부분 통과(로컬 대역·Debug 이관)** · `/tmp/wp74b/{oldlog,roundlog,e2eprod,before,after}` (배포 구 앱·실제 서버 왕복은 4c 미실행) |
| V5 | 거절 표시 없는 dirty·파일 이관, 1001건 2배치 409 시 미확인 501건 보존, 400/403/412/413/429/503·quota·재시도 폭주 방지 | `b7e06ce`+4b, macOS Node 24, OFF, 2026-12-30 18:03~18:07 KST | `vitest` 167건·`mut.py` 변이 1·2·5 · 변이 rc 1 / Green rc 0 | 변이 1(지원 헤더 무조건 true)·2(dirty 격리 우회→`mergeRows` 원본 소실)·5(기존 Book 기준 null) 모두 rc 1 검출, 복원 후 재접속·타이머·재로그인 추가 push 0 및 거절 기록 실패 후 재조회 확인 | **통과(단위·변이)** · `/tmp/wp74b/{green10,mutation1,mutation2,mutation5,extra}` |
| V6 | 원격 기본 비교·이름만 반영·표지 재선택·삭제 사본·연결 항목 보류·계정 A→B→A 교체 차단·타 계정 ZIP/파일 비노출 | `b7e06ce`+4b, Node 24 / 웹 표준 빌드 Chromium 161, 2026-12-30 18:03~18:06 KST | `vitest` 167건·`V6 owner`·`e2eprod`·변이 3 · 변이 rc 1 / Green rc 0 | 변이 3(계정 교체 차단 제거) rc 1 검출, `V6 owner` 실제 ZIP 생성/해제에서 타 계정 파일·후보 비노출 확인, 웹 A안 4폭 레이아웃 실패 0 및 검토 취소/반영 통과 | **통과(웹 E2E·단위·변이)** · `/tmp/wp74b/{green10,mutation3,ziptest,e2eprod,prod-review-*.png}` (로그인 네이티브 UI 직접 조작은 미실행) |
| V7~V9 | S-05 신규 선택·저장·중단(V7), 독립 기기 복원(V8), 웹/앱 ZIP 내보내기 통합(V9) | — | 미실행 | 4c 범위 | **미실행 (4c 예정)** |

- **미실행 범위:**
  - **전체 회귀 미실행 — 중간 step 끝(`WP-7R-4c` 4단계)에서 1회 일괄 실행 예정.**
  - 실제 배포된 구 앱과 운영/실제 서버 간 왕복, 운영 프록시 헤더 전달, 독립 두 기기(웹↔앱) 왕복(V8), 로그인된 네이티브(Android/iOS) 설정 검토 화면 직접 조작, 실기기 검증, 사용자 A안 적용본 직접 조작 판정.
  - `WP-7R-4c` 구현, 신규 표지 선택 개방(`EXPO_PUBLIC_ZINE_WRITE_ENABLED=true`), 12/14 사진 가로 이탈(`−0.159px`) 수정, 머지·배포.

### 4. 리뷰·CI

- [PR #59](https://github.com/choise-hun/dontcleanmydesk/pull/59) 자동 리뷰(`chatgpt-codex-connector[bot]`, 초기 head `ec61636`) P2 4건(`5097680649`·`5097680662`·`5097680664`·`5097680667`) 전원 반영 완료(시니어 3-P 수정 및 8케이스 Red→Green·134/134 통과). 각 지적의 상세 근거·검증·해결 판정은 PR #59 개별 스레드 답글에 기록.
- 초기 head(`ec61636`) CI: [Actions run #52742758172](https://github.com/choise-hun/dontcleanmydesk/actions/runs/52742758172) 통과(이전 head 기록이며 3-P 수정 커밋의 최신 CI·신규 리뷰는 `pr-wait.sh 59`로 별도 확인).

### 5. 명세와 달라진 점

- 없음. 세부 명세 §3~4(4b 대기 쓰기 보존·재조정안 B)과 §4.2.5 확정 시안(A 설정에서 펼침), I1~I5·V3~V6 클라이언트 범위를 그대로 충족했다.

### 6. 다음 step에 넘길 것

- 다음 단계는 `WP-7R-4c`(선택·저장·복원안 C, V1~V9 통합 실증, 시니어 §0).
- **선행 조건:** 사용자가 4b PR을 머지하고 로컬 `main`을 안전하게 동기화한 뒤 착수한다.
- 신규 표지 선택(`EXPO_PUBLIC_ZINE_WRITE_ENABLED`)·서버 쓰기(`ZINE_WRITE_ENABLED`)는 기본 OFF, R-2 전체 수용은 4c V1~V9 통합 실증 완료 전까지 보류를 유지한다.
