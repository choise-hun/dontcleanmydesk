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

---

## §4c WP-7R-4c 선택·저장·복원안 C 및 V1~V9 통합 실증 (중간 step 끝)

- **대상:** 브랜치 `step/WP-7R-4c`, 기준 `main` `39270e0` (PR #59 MERGED 확인), 코드 커밋 `b603eee`, [PR #60](https://github.com/choise-hun/dontcleanmydesk/pull/60) (마감 종류: 중간 step 끝)
- **환경:** macOS Darwin `27.2.1` arm64, Node `v24.16.0`, Chromium `161.0.8219.4` / Playwright `1.66.1`, 원격 빌드 서버(`~/Documents/RemoteBuild/desk`, Linux PostgreSQL `17` 격리 컨테이너·Android API 35 x86_64 에뮬레이터·웹 export), iOS `27.2` Duo 시뮬레이터, 일반 빌드 `EXPO_PUBLIC_ZINE_WRITE_ENABLED` 기본 OFF(격리 검증용 빌드에서만 ON), 합성 계정만 사용
- **수행:** 시니어 §0 구현·V1~V9 통합 타깃 검증(2026-12-31) + 주니어 4단계 검토·전체 회귀 1회·문서·PR/CI 마무리(2026-12-31)
- **원본 증거:**
  - 원격 빌드·Android 증거: `~/Documents/RemoteBuild/evidence/20261231-123512/` (`inputs.json`, `apk.sha256`, `ui.log`, `*.png`, `*.xml`), APK `~/Documents/RemoteBuild/artifacts/20261231-123513/desk-debug.apk`
  - Mac 일시 증거(Git 미포함): `/tmp/wp74c/` (`g2`, `types2`, `lint2`, `mut0~3`, `restored`, `pg.{log,xml}`, `pg-auth.xml`, `probe.log`, `realold.log`, `old-ios.json`, `new-ios.json`, `review.log`, `finalOff.log`, `finalOn.log`, `R2.log`, `delta.log`, `last.log`, `finalverify`, `{omega,sigma}-{ios,web}.zip`, `iosLight/iosDark/andLight/andDark.png`, `andLight/andDark.xml`)

### 1. 바꾼 파일

| 경로 | 변경 | 담당 |
| --- | --- | --- |
| `app/src/data/notes.ts` | `ZINE_IDS`, `zineEnabled()`(문자열 `'true'`만 허용), `checkZineWrite`(기본 책상·OFF·`zinePaused` 거절), 재기동 시 `zinePaused` 복원, `BookInput.original` 선택적 필드 경합 검사(`book_changed`) | 시니어 |
| `app/src/data/syncWrite.ts` | `canReplayCover` 추가 및 `proposal`에서 보관 zine 재전송 기준 일치·기준 불명 재선택 가드 유지 | 시니어 |
| `app/src/data/syncEngine.ts` | `paused` 중단 검토 완료 후 첫 재시도 한 배치(`oneBatch`) 제한 | 시니어 |
| `app/src/features/books/useCoverSelection.ts` | 신규(30줄): 시트 최초 대상·선택 ID 고정, ON 일반 신규 백지 기본, 12→8 전환 시 범위 초과 방지, 미선택 원값 보존 | 시니어 |
| `app/src/features/books/BookSheet.tsx` | `useCoverSelection` 연결, `coverLabel` 접근성 라벨, `updateBook`에 `original: book` 전달 | 시니어 |
| `app/src/features/books/BookSheet.web.tsx` | `useCoverSelection` 연결, `coverLabel` 접근성 라벨, 방향키 포커스 스크롤 허용, `updateBook`에 `original: book` 전달 | 시니어 |
| `app/src/features/books/cover.ts` | `ZINE_IDS` 공유, `coverLabel`(백지/콘크리트/슬레이트/먹), `book_changed` 오류 안내 문구 추가 | 시니어 |
| `app/src/features/settings/useWriteReview.ts` | 검토 UI의 표지 재전송 허용 기준을 `canReplayCover`와 일치 | 시니어 |
| `app/src/data/notes.test.ts` | V7 명시적 `true`·기본 책상·중단·기존 원본 보존·동일 시각 필드 합성/경합(`book_changed`) 단위 테스트 추가 | 시니어 |
| `app/src/data/syncEngine.test.ts` | V7 중단 검토 후 보관 zine 재시도 1배치 단위 테스트 추가 | 시니어 |
| `app/test/e2e/layout/zine-write.spec.js` | 신규(40줄): V7 5폭(320/390/768/1150/1280) × 양 모드 OFF/ON 표지 선택·방향키·접근성 이름·그룹 전환·저장 후 재실행 E2E | 시니어 |
| `app/test/e2e/layout/capture.spec.js` | 전체 회귀 중 발견된 E-16 IDB 업그레이드 기대값 `version: 3`→`4` 갱신(WP-7R-4b 스키마 v4 반영) | 주니어 4단계 |
| `app/test/e2e/layout/book-sheet.spec.js` | 전체 회귀 중 발견된 R1 `노트 목록으로` 클릭 후 `page.reload()` 전 `/` URL 복귀 대기(`toHaveURL(/\/$/)`) 보강 | 주니어 4단계 |
| `개발산출물/진행_WP-7R.md` | §1·§12.3 4c 시니어 구현 및 주니어 4단계 전체 회귀·PR 마감 상태 반영 | 시니어·주니어 |
| `개발산출물/결과/WP-7R-4_새표지쓰기.md` | §4c 통합 검증·전체 회귀·스크린샷 검토·CI/리뷰 기록 추가 | 주니어 4단계 |
| `개발산출물/인수인계_메모.md` | 4c 중간 step 끝 마감 상태 및 다음 행동 현행화 | 주니어 4단계 |

- **주니어 SHA-256 대조 (2026-12-31):** `~/Documents/RemoteBuild/evidence/20261231-123512/inputs.json` 기준 `app/` 276개 파일 SHA-256 **0건 불일치**, `apk.sha256`과 `artifacts/20261231-123513/desk-debug.apk` 일치(`8be4bebd9011def7be8c1809b59ff325486a0a29a2cdb516b521e9bf56020a5a`), `ui.log` PASS(`pid 1656`) 확인. 주니어 4단계에서 수정한 파일은 E2E 테스트 2건(`capture.spec.js`, `book-sheet.spec.js`)뿐이며 제품 소스 변경 없음.

### 2. 확인 명령과 출력 (중간 step 끝 전체 회귀 1회 포함)

```text
# 주니어 4단계 전체 회귀 — app/ 타입·린트·단위·규칙 (2026-12-31, rc 0)
# cd app && npm run typecheck && npm run lint && npx vitest run && node --test test/design_rules.test.js test/guardrail_checklist.test.js test/build_sw.test.js test/quick_memo.test.js
> tsc --noEmit (rc 0)
> expo lint (rc 0)
 Test Files  28 passed (28)
      Tests  379 passed (379)
   Duration  969ms
ℹ tests 18
ℹ pass 18
ℹ fail 0
```

```text
# 주니어 4단계 전체 회귀 — server/ 전체 (2026-12-31, rc 0)
# ~/Documents/RemoteBuild/desk backend
server 46 files 86d4134103b6197549a042806eca55e252410ca2ac9aa3d16ebae15ceb6379e4
Verified 46 source files
> Task :test
> Task :check
> Task :build
BUILD SUCCESSFUL in 18s
```

```text
# 주니어 4단계 전체 회귀 — 웹 E2E (표준 OFF 빌드 /tmp/wp74c/off, SW 9e18fc6bb402)
# 1차 11개 spec (236건): 225 passed, 11 failed
#   - capture.spec.js E-16 (2건): IDB v3→v4 기대값 미갱신 → 수정 후 19/19 통과
#   - book-sheet.spec.js R1 (1건): reload 전 URL 복귀 대기 누락 → 수정 후 34/34 (단독 1/1) 통과
#   - wp5r-2.spec.js E-5R-05 로그인 구간 (8건): 표준 OFF 빌드에 EXPO_PUBLIC_SUPABASE_URL 미주입(로그인 비활성, 환경 조건 차이)
# 수정 후 오프라인/비로그인 대상 228/228 통과 + guardrail_checklist.test.js 3/3 통과
```

- **시니어 표준 빌드 (`~/Documents/RemoteBuild/desk web` · `android` · `apk`, 2026-12-31, rc 0):**
  - 웹 기본 OFF `sw.js` `BUILD_ID=9e18fc6bb402` (precache 67), 격리 검증용 ON `d444ba0fe6a6` (precache 67).
  - Android `assembleDebug` x86_64 376 tasks 성공, `desk-debug.apk` SHA-256 `8be4bebd...` 일치, `ui.log`: `PASS: home > menu > settings > home, pid 1656`.
  - iOS 네이티브 변경 없음, 격리 워크스페이스 `xcodebuild Debug iphonesimulator arm64` 성공(`DONTCLEANMYDESK.app` 확인).

### 3. V1~V9 통합 검증 판정표

| ID | 대상·조건 | 빌드/환경·시각 | 명령·종료 코드 | 기대 / 실제 (Red→Green·변이 포함) | 판정·증거 |
| --- | --- | --- | --- | --- | --- |
| V1 | 버전 누락·우회·오분류, 인증 우선, OPTIONS·pull 헤더 노출 | `39270e0`+4c, Linux PG17 격리, OFF, 계정 A/B, 2026-12-31 12:24 KST | `desk backend` 필터 (`V1SyncTest` 15/15 + `V1AuthTest.T1*` 1/1) · rc 0 / Chromium `probe.log` · rc 0 | 401 우선·무버전 412·OPTIONS/pull 헤더·push 200 통과(4a 변이 결과는 §4a 참조) | **통과(격리 서버·웹)** · `/tmp/wp74c/{pg.log,pg.xml,pg-auth.xml,probe.log}` |
| V2 | 최신 시각 낡은 기준·부분 커밋·타 계정 격리·OFF/ON 표지 게이트·기본 책상 | 동일 (`39270e0`+4c, PG17 격리, OFF/ON, 12:24~12:37 KST) | 동일 · rc 0 | 거절 전후 4테이블 불변, 정상 변경·삭제·복원 통과 | **통과(격리 서버)** · `/tmp/wp74c/{pg.xml,delta.log}` |
| V3 | 동시 잠금 경합·취소 전파·중간 예외 rollback·응답 유실 재조회 | 동일 + macOS Node 24 (`g2`), 12:24~12:32 KST | `desk backend` + `vitest` 6파일(178/178) · rc 0 | 잠금 대기 1→2·200/409·rollback·응답 유실 재조회 통과 | **통과(서버·클라이언트)** · `/tmp/wp74c/{pg.xml,g2}` |
| V4 | 구 웹 SW(`2294cd4b8d4e`, IDB v3) 오프라인→412→v4 업그레이드·구 탭 거부·4c 교체, 설치 iOS 구 JS(`b7e06ce`)→412→4c 교체 | Chromium 161 / iOS 27.2 Duo Debug + Ktor 격리 서버, 12:32~12:38 KST | `old.js`·`round.js`·`realold.js`·iOS 교체·`verify.py` · rc 0 | 구 웹·구 iOS 모두 실제 Ktor 412 2회, dirty·28,156 B·파일 SHA·cursor 유지, 4c 교체 후 `user_version 1→2`·`review` 보류 확인, 강제 `cover-1` 손실 요청 412 확인 | **통과(로컬·격리 실서버)** · `/tmp/wp74c/{realold.log,old-ios.json,new-ios.json,prevdb,afterdb,finalverify}` |
| V5 | v3/v1 이관·다중 배치 중간 409 시 501건 보존·오류/재시도 폭주 방지 | macOS Node 24, 12:32 KST | `vitest` 178/178 (`g2`) · rc 0 | 이관·부분 실패 보존·재접속/타이머/재로그인 추가 push 0 통과(4b 변이 증거 §4b 참조) | **통과(단위·4b 변이)** · `/tmp/wp74c/{g2,review.log}` |
| V6 | 원격 기본 비교·재조정·검토 취소·계정 A→B→A 차단·타 계정 비노출 | Node 24 / Chromium 161, 12:32~12:38 KST | `vitest` 178/178 + `write-review.spec.js` 1/1 · rc 0 | v3 blocked·검토 취소/선택 반영·타 계정 파일 403 통과(웹 로그인 대역) | **통과(웹 E2E·단위)** · `/tmp/wp74c/{g2,review.log,finalverify}` |
| V7 | OFF 거절·ON 일반 신규 백지 기본 및 4종 선택·기존 16종/이미지/속지 보존·ON→OFF 중단·중단 해제 1배치 재시도 | Chromium 161(5폭 × 양 모드)·iOS 27.2·Android API 35·Node 24, 12:25~12:39 KST | `zine-write.spec.js` OFF 10/10·ON 10/10, `book-sheet.spec.js -g R2` 6/6, `mut0~3` rc 1 → `restored` 2/2, `directIOS/Android`, `retry.sh` · rc 0 | Red 2실패·`redUI` 8≠12·`redretry` `sync_reselect_cover` 확인 후 통과. 변이 4건(`mut0~3`) 전부 검출. 웹 접근성 이름·방향키, Android XML `checked`·터치, iOS 화면·키보드 확인. **실제 VoiceOver/TalkBack 음성 낭독·iOS 직접 손 조작·물리 기기는 미실행** | **부분 통과(자동·에뮬레이터 완료 / 음성 낭독·iOS 손 조작 미실행)** · `/tmp/wp74c/{finalOff.log,finalOn.log,R2.log,mut0~3,iosLight.png,iosDark.png,andLight.xml,andDark.xml,delta.log}` |
| V8 | 독립 기기 복원(A 4종+속지 3종+zine-3 이미지 업로드 → 빈 B cursor 0 전체 pull·이미지 표시 → B 이름만 수정·push → A 증분 pull·재시작 대조), iOS→웹(`omega`)·웹→iOS(`sigma`) 양방향 | 웹 번들 `c75d55184025` ↔ iOS Debug Metro + Ktor·격리 PG, ON, 12:39~12:40 KST | `bash /tmp/wp74c/last` + `python3 verify.py omega sigma` · rc 0 | `omega` iOS→웹 `1329→1335`, `sigma` 웹→iOS `1341→1347`, 각 `pending 0`·재시작 후 서버 행 일치(일반 로그인 화면 대신 시험 진입점으로 합성 세션 주입) | **통과(격리 양방향 실서버)** · `/tmp/wp74c/{last.log,lastrc,finalverify,omega-*.json,sigma-*.json}` |
| V9 | 웹·iOS 각각 ZIP 실제 생성·해제, `data.json`·원본 이미지 크기(28,156 B)·SHA-256 일치, 타 계정 자료 0·파일 GET 403 | V8 동일 시각·명령, 12:39~12:40 KST | `{omega,sigma}-{ios,web}.zip` 해제·대조 · rc 0 | 4개 ZIP 모두 `data.json`·파일 28,156 B·SHA-256 `fe6d8649...` 일치, 교차 계정 0건·타 소유 파일 403 확인(ZIP 가져오기·시스템 공유 성공과는 별개) | **통과(웹·iOS ZIP 해제 대조)** · `/tmp/wp74c/{finalverify,omega-*.zip,sigma-*.zip}` |

### 4. V7 스크린샷 시각 검토 (주니어 4단계 열람)

대상: `/tmp/wp74c/finalOn/` 내 `390 light`·`1280 dark` `choices.png` 및 `zine-write.spec.js` `checkLayout` 10/10 (`fails=0`).

| 항목 | 390 light | 1280 dark | 판정 |
| --- | --- | --- | --- |
| Q1~Q4 배치·격자·말줄임 | 1열 상단 3:4 표지 미리보기(`이름 없는 노트`, `No.01`, `표지 먹 · 속지 모눈`), 하단 `단색/기본/이미지` 아래 4열 × 3행(12색) 스와치, 12번 `먹` 선택 이중 테두리 명확 | 좌 320px 표지 미리보기 + 우 입력·12색(8+4 2행) 스와치·`무지/모눈/줄` 속지 카드·`+ 시기 설명` 균형 배치 | 통과 |
| Q5~Q9 대비·직각·CTA | 백지 스와치 테두리 식별 가능, 직각 모서리, 하단 우측 `취소` + 단일 잉크 주 행동 `새 호 인쇄하기` 44px 이상 | 다크 배경에서 먹 스와치 흰 테두리·선택 윤곽 명확, 순백 CTA 대비 충족, 가로 넘침·겹침 0건 | 통과 |

### 5. 미실행·보류 범위

- **V7 미검증:** 실제 VoiceOver/TalkBack 음성 낭독, iOS 시뮬레이터 직접 손 조작(`idb` 미설치), 물리 실기기 검증, 운영 로그인 화면·운영 배포.
- **전체 회귀 E2E 환경 제약:** `wp5r-2.spec.js` E-5R-05 로그인 구간 8건(표준 OFF 빌드에 `EXPO_PUBLIC_SUPABASE_URL` 미주입), `sync-settings.spec.js`(9998 가짜 인증 + 8787 서버 + Supabase env 별도 빌드 필요), `collage-preview.spec.js`(레거시 W1-04), `example.spec.js`(양식).
- **정책 보류 유지:** 일반 배포본 신규 표지 쓰기·선택 기본 OFF(`ZINE_WRITE_ENABLED`/`EXPO_PUBLIC_ZINE_WRITE_ENABLED`) 유지, R-2 전체 수용 보류 유지(운영 전환 전 별도 결정 필요), 12/14 사진 가로 이탈(`−0.159px`) 임의 수정 금지, WP-8 미착수, 배포 금지.

### 6. 리뷰·CI

| 지적(링크) | 판단(반영/미반영/이미 해소/범위 밖) | 근거·검증 |
| --- | --- | --- |
| [`chatgpt-codex-connector[bot]`](https://github.com/choise-hun/dontcleanmydesk/pull/60#issuecomment-8243566494) (`b603eee`) | 지적 없음 | `status: completed`, `has_any_findings: false`, `has_unresolved_findings: false`, 미해결 리뷰 스레드 0건 |

- 코드 head(`b603eee`) CI: [Actions run #52897479154](https://github.com/choise-hun/dontcleanmydesk/actions/runs/52897479154) — 통과 (`CI ok`·`Detect code changes`·`app` SUCCESS, `server` SKIPPED; 서버 전체 회귀는 `~/Documents/RemoteBuild/desk backend`로 별도 통과 확인)
- 주니어 체크리스트 점검: `.team_docs/주니어_체크리스트.md` 및 `.team_docs/주니어_체크리스트_react.md` 대조 완료(렌더 타임 유효 범위 보장·`switchKind` 원자 갱신·`book_changed` 경합 거부·`original` 고정·단언 완화 없음·`waitForTimeout` 미사용·비밀값 부재·UTF-8/LF 확인).

### 7. 명세와 달라진 점

- 제품 코드 변경은 세부 명세 §5~§7(4c 선택·저장·복원안 C) 및 I1~I5를 그대로 충족했다.
- 주니어 4단계 전체 회귀 중 기존 E2E 2건(`capture.spec.js` E-16의 IDB v3→v4 기대값, `book-sheet.spec.js` R1의 `reload` 전 `/` URL 복귀 대기)을 보완해 통과시켰다.

### 8. 다음 step에 넘길 것

- 사용자가 `WP-7R-4c` PR을 머지하고 `main`을 안전 동기화한 뒤, `WP-7R-4`(4a~4c) 전체에 대한 독립 적대적 관문 리뷰(또는 R-2 수용·운영 개방 순서 결정) 및 이후 `WP-8` 착수 여부를 결정한다.
- 일반 신규 표지 쓰기·선택 OFF와 R-2 전체 수용 보류, 12/14 사진 가로 이탈(`−0.159px`) 미수정은 사용자 결정 전까지 유지한다.

## §5 WP-7R-4 독립 적대적 관문 (2026-12-31)

**조건부 통과** — S1 0건, S2 4건(모두 수정, 그중 DEF-046·047은 사용자 결정 후), S3 1건. 결함 원본은 [진행 §12.4](../진행_WP-7R.md)다. 리뷰 모델은 Claude Opus 5.6(새 세션), 구현 모델은 Claude(시니어)다. 대상은 `main` `e0b7eac`(PR #58~#60)이고 수정분은 미커밋이다.

### 1. 7항목 결과

| 항목 | 직접 확인한 것 | 결과 |
| --- | --- | --- |
| 1 계약 대조 | 명세 §3~5와 서버·클라이언트 코드 전체, 커밋 파일 목록 | 헤더·상태 코드·기준값·표지 스위치 일치. DEF-046·047은 명세와 요구사항이 서로 달라 사용자 결정으로 맞췄다 |
| 2 동시성·원자성 | PostgreSQL 17에서 잠금 경합·취소·부분 실패, 클라이언트 공격 A1~A6 | 서버 통과. 클라이언트 DEF-044·046·047(모두 수정) |
| 3 인증·격리 | 위조·만료 토큰, 타 계정 동일 ID와 그 기준값 사용, 타 계정 파일 키 | 401·409, 상대 행 불변. 파일 키 가드는 시험이 없었다(DEF-045) |
| 4 스키마 왕복 | 새 테이블·열 없음. IndexedDB v3→v4는 E2E, SQLite v1→v2는 단위 시험으로 재실행 | 통과. 실제 iOS 이관은 구현자 증거만 있다 |
| 5 테스트 무결성 | 변이 22개(아래) | 처음에 3개 미검출 → 시험 추가 후 모두 검출 |
| 6 문서 정합 | 요구사항 7장, 진행·결과·커밋 대조 | DEF-048. 보관된 빌드 입력 276개는 이후 고친 E2E 2개만 다르고, ZIP 4개의 이미지 해시가 서로 같다 |
| 7 불변식 | 프로젝트 불변식 1~10, I1~I5 | 위반 없음. FR-SYN-03은 DEF-044로 어긋났다가 수정 |

### 2. 명령과 결과

| 명령(수정 후) | 결과 |
| --- | --- |
| `cd app && npx vitest run` | 28파일 391/391 (수정 전 기준선 379/379). DEF-046·047의 사용자 결정에 따라 `U-81`과 V5의 5xx 기대값을 바꿨다 |
| `npm run typecheck` · `npm run lint` | 0 · 0 |
| `node --test test/design_rules.test.js test/guardrail_checklist.test.js` | 15/15 (최종 코드에서 재실행) |
| `gradlew test` 전체, 격리 사본 + 전용 PostgreSQL 17 | 45/45, 건너뜀 0 |
| 웹 빌드 OFF `a46ea7e7f511` · ON `f0790755dd74`(DEF-044·045 수정 뒤), OFF `ad56425e303b`(최종 코드) | 성공 |
| Playwright `write-review` 1 · `zine-write` OFF 10 · ON 10 | 21/21 (DEF-044·045 수정 뒤). 최종 코드에서는 `write-review` 1/1만 재실행 |
| 실제 Chromium 오프라인 메모 → 온라인 복귀(`offline.spec.js`, HTTP 대역) | 1/1, 자동 전송·대기 0건 (최종 코드에서 재실행) |
| 실제 Chromium 두 기기 콜라주 충돌 · 503 뒤 복구(`two.spec.js`, HTTP 대역) | 최종 코드 2/2(충돌 1건 발생, 검토 없음, 대기 0건). `e0b7eac`의 동기화 코드로 만든 빌드에서는 2/2 실패 |

### 3. 변이 (격리 사본, 복원 후 통과 확인)

| 변이 | 검출 |
| --- | --- |
| 서버: 버전 검사 · 기준값 비교 · 표지 중단 스위치 · 조회의 소유자 조건 · 계정 잠금 · 기준 배열 1:1 | 6/6 기존 시험이 검출 |
| 서버: 새 표지 노트의 기본 책상 승격 허용 | 기존 시험 미검출 → DEF-045 시험이 검출 |
| 클라이언트: 세대 비교 · 보류 계정 교체 차단 · 중단 중 저장 · 확인 직전 재검사 | 4/4 기존 시험이 검출 |
| 클라이언트: pull 충돌 검토 전환 · 타 계정 파일 경로 거절 | 기존 시험 미검출 → DEF-045 시험이 검출 |
| 클라이언트(DEF-044 수정분): 서버 기준 확인 · 모순된 응답 구분 | 2/2 검출 |
| 클라이언트(DEF-046·047 수정분): 한쪽 삭제 구분 · 같은 시각은 서버 값 · 병합 세 경로 · 5xx 재개 · 병합 뒤 남은 편집 유지 | 7/7 검출 |

서버 변이의 첫 실행은 시험 DB 연결 고갈로 대조군까지 실패해 무효로 처리했다. 연결 한도를 늘려 다시 실행했고 대조군 26/26을 확인했다.

### 4. 주니어 4단계 전체 회귀·문서 반영 (2026-12-31, 브랜치 `step/WP-7R-4-gate`)

- **DEF-048 반영:** `계획/요구사항_정의서.md`·`docs/requirements.md` 7장 표(`POST /v1/sync/push`, `GET /v1/sync/pull`) 및 동작 규칙에 `X-Sync-Write-Version: 2`·`bookBases`·`412/409/403`(`validation_failed`)·`collageStates` 동일 시각 서버 우선 규칙 반영.
- **전체 회귀 1회 실행 결과 (2026-12-31):**
  - **앱 (`app/`):** `npm run typecheck`(rc 0), `npm run lint`(rc 0), `npx vitest run`(28파일 **393/393** 통과 — PR #61 P1 반영 후 재검증 포함), `node --test test/design_rules.test.js test/guardrail_checklist.test.js test/build_sw.test.js test/quick_memo.test.js test/api_url_guard.test.js`(**19/19** 통과).
  - **서버 (`server/`):** `~/Documents/RemoteBuild/desk backend`(46파일 `be48e776...`, `BUILD SUCCESSFUL in 29s`, rc 0).
  - **웹 빌드:** `~/Documents/RemoteBuild/desk web`(276파일 `ec8ebd44...`, rc 0) 및 로컬 표준 OFF `cd app && npm run export:web`(`BUILD_ID=9b440e0aaa0d`, precache 67, rc 0).
  - **웹 E2E (`app/test/e2e/layout/`, 로컬 표준 OFF `9b440e0aaa0d`):** 오프라인/비로그인 대상 11개 spec(`book-sheet`, `capture`, `collage-book`, `home`, `memo-editor`, `memo-filter`, `notebook-view`, `pwa`, `write-review`, `zine-write` 226/226 + `wp5r-2` 비로그인 2/2) **228/228** 통과.
  - **Android (`~/Documents/RemoteBuild/desk verify` → `desk android` → `desk smoke`):** 276파일 `ec8ebd44...` 검증, `tests.log` 통과, `assembleDebug` x86_64 `BUILD SUCCESSFUL`(`apk.sha256` `7073cbc307e5ffec903d9889d9a26d7c47b9373139a9cb2cb46d89b520637622`), `evidence/20261231-150520`·`151212`에서 에뮬레이터 부팅 직후 `System UI isn't responding` ANR 팝업이 홈을 가린 것을 `failure.png`·`home.xml`로 확인하고 팝업 닫은 뒤 `desk smoke` 실행 → `evidence/20261231-151446/` `ui.log` `PASS: home > menu > settings > home, pid 2776`, `home.png`·`settings.png` 정상 확인.

### 5. 미검증·보류

- DEF-044·046·047 수정본의 iOS 실실행 및 Android 로그인·동기화 UI 직접 조작(`desk verify`/`smoke`는 비로그인 기본 동선만 확인).
- 구 앱·구 서비스 워커와 실제 서버 왕복(V4), 두 기기 복원(V8)은 다시 실행하지 않고 보관된 구현자 증거만 대조했다.
- VoiceOver/TalkBack 음성 낭독, iOS 손 조작, 물리 기기, 운영 로그인·배포.
- 웹 E2E 환경 분리 대상: `wp5r-2.spec.js` 로그인 구간 8건(표준 OFF 빌드에 `EXPO_PUBLIC_SUPABASE_URL` 미주입), `sync-settings.spec.js`(9998 가짜 인증·8787 서버·Supabase env 별도 빌드 필요), `collage-preview.spec.js`(레거시 W1-04), `example.spec.js`(양식).
- 유지: 일반 신규 표지 OFF, R-2 전체 수용 보류, 12/14 사진 가로 이탈(−0.159px) 미수정, WP-8 미착수, 배포 금지.

### 6. 리뷰·CI

| 지적(링크) | 판단(반영/미반영/이미 해소/범위 밖) | 근거·검증 |
| --- | --- | --- |
| [`chatgpt-codex-connector[bot]`](https://github.com/choise-hun/dontcleanmydesk/pull/61#discussion_r5106651258) (`9248595`, P1) | 반영 | `WP-7R-4_구현명세.md` §4.2-4(DEF-046)의 `unknown` 기준 콜라주 검토 예외 누락 확인. `autoMergeCollage(local, remote, base)`에 `base === 'unknown'` 가드를 추가하고 `compare`·`markSynced`·`applyRemoteChanges` 3곳에 전달, `syncEngine.test.ts`에 `review`·`pull` 회귀 테스트 2건 추가 후 `typecheck`·`lint`·`vitest run`(28파일 393/393)·`node --test`(19/19) 통과. |

- 이전 head(`9248595`) CI: 4/4 통과 (`pr-wait.sh 61` 확인). P1 수정 반영 후 최신 head CI·리뷰는 `pr-wait.sh 61` 재실행으로 확인한다.

---

## §6 R-2 전체 수용 실증 (2026-12-31, `main` `5b70885`)

- **대상:** 기준 `main` `5b70885` (PR #58~#62 머지 확인), 문서 게시 브랜치 `step/WP-7R-4-accept` ([진행 §12.5](../진행_WP-7R.md) · [명세 §7](../명세/WP-7R-4_구현명세.md))
- **판정:** **R-2 전체 수용 보류 유지, 일반 신규 표지 OFF 유지.** R1~R3 통과, R4는 네 표지 낭독까지 확인했고 iPhone 직접 손 조작 및 VoiceOver 두 번 두드리기 선택이 남았다. 표지·동기화의 새 결함은 없으나 앱 전체의 iOS VoiceOver 역할/상태 영어 낭독 문제(D3)를 새로 발견했다.
- **환경:** 합성 계정·격리 서버(운영 접속·배포 없음), 웹 4종 빌드(ON·OFF·시험용 ON·구버전 `b7e06ce`), iOS 시뮬레이터(XCUITest·VoiceOver 자막), Android API 35 에뮬레이터(TalkBack 15)
- **원본 증거:** `~/Documents/RemoteBuild/evidence/20261231-WP-7R-4-accept/` (`README.md`에 읽는 순서 및 무효 자료 구분 명시)

### 1. R1~R4 실증 판정표

| 항목 | 판정 | 확인한 내용·한계 | 원본 증거 |
| --- | --- | --- | --- |
| R1 (V8 양방향) | **통과** | `5b70885` ON 빌드로 iOS→웹(cursor 18→24)·웹→iOS(30→36) 양방향 왕복. 네 표지·속지·이미지·이름 변경 재시작 후 서버 일치, 대기 0건. ZIP 4개 이미지 크기·해시 일치, 타 계정 파일 403, 버전 없는 `cover-1` push OFF/ON 서버 모두 412 | `v8.log`, `omega-*`, `sigma-*`, `*.zip`, `v8.sh`, `verify.py` |
| R2 웹 (V4) | **통과** | 구 빌드(`b7e06ce`) 오프라인 재시작 → 412, 서버 불변·미전송분과 파일 유지 → 같은 주소에서 새 빌드 교체(IndexedDB v3→v4) → 설정 화면 "이 기기 이름 반영" → 이름만 변경, 표지·사진·속지 유지 | `v4web.log`, `v4web-review.png`, `v4web.js`, `gweb-A.json` |
| R2 iOS (V4) | **통과(한계 있음)** | 구 앱 코드 412 → 같은 앱 데이터에 새 코드 교체 → 확인 전 push 0 → 보류 해결 뒤 push 1회·대기 0, 표지·속지·이미지 유지. 단, 보류 해결은 설정 화면이 아니라 **엔진 API 호출**로 수행 | `gios-old.json`, `gios-new.json`, `newios.tsx` |
| R3 (V7 E2E) | **통과** | `zine-write.spec.js` ON 10/10·OFF 10/10, `write-review` ON 1/1 | `r3-on.log`, `r3-off.log`, `r3-on/`, `r3-off/` |
| R4 iOS 터치 | **자동 터치 통과** | 시뮬레이터 XCUITest로 네 표지 각각 선택 → 저장 → 앱 재시작 → 재편집 유지(터치 영역 87×44). **사람 손 조작 아님** | `uit/run.log`, `uit/r.xcresult`, `uit/ios-*.png`, `uit/T.swift` |
| R4 iOS VoiceOver | **낭독 확인, 선택 미확인** | 쓸기 초점 이동 시 백지·콘크리트·슬레이트·먹과 선택 여부 낭독 확인(자막). 두 번 두드리기 선택은 시험 도구가 VoiceOver에 전달 못함(iOS 설정 앱에서도 동일 무반응, 앱 결함 증거 아님). `uit/act1`·`uit/key1`은 VoiceOver 우회로 **무효** | `uit/flick1/sheet.png`, `uit/syn1/sheet.png`, `uit/ctl1/full.png`, `uit/V.swift`, `uit/H.m` |
| R4 Android TalkBack | **통과** | API 35, TalkBack 15. 한 번 만지면 이름·선택 여부 낭독, 두 번 두드리면 선택(네 표지 모두). `먹` 선택 직후 "선택 안됨" 1회 표시됐으나 8회 반복 미재현. `tbs/`·`tb3.sh`·`tb4.sh`는 `adb input` 우회로 **무효** | `hw1~hw3/`, `hw*.py` |

### 2. 점검 시 실행·미실행 범위

- **실행:** PR #62 MERGED 확인 및 `main` `5b70885` ff-only 동기화, 데이터 계층 타깃 단위 테스트 `cd app && node_modules/.bin/vitest run src/data/{sqliteDb,syncEngine,notes,localDb,v1Client,exportZip}.test.ts` **192/192 통과(rc 0)**, 위 R1~R4 실증, 4단계 문서 링크·인코딩(UTF-8/LF)·`git diff --check` 검증.
- **미실행:** 제품 코드·설정 변경이 없어 앱·서버 전체 회귀는 실행하지 않음(4c·관문·WP-9-1 전체 회귀 기록 유지). 낭독은 자막·음성 출력 기록으로 확인했으며 사람이 직접 듣지 않음. Android 로그인·동기화, iPhone 실기기 손 조작 및 VoiceOver 두 번 두드리기 선택, 운영 프록시·운영 배포 미실행.

### 3. 새로 찾은 문제와 대기 결정

- **새로 찾은 문제(미수정, D3 대기):** iOS VoiceOver가 표지 이름은 한국어로, 역할·상태는 `radio button, checked`·`Button`·`Heading`처럼 영어로 낭독(같은 기기 설정 앱은 "버튼"). 앱 번들에 `ko.lproj`·`CFBundleLocalizations`가 없고 `CFBundleDevelopmentRegion`이 `en`인 것이 원인으로 추정되며 앱 전체에 해당한다(`app.json` 변경 필요).
- **남은 확인(iPhone 표지 ON 빌드):** ① 네 표지 손 조작 선택·저장 후 재실행 유지 ② VoiceOver 쓸기 낭독 및 두 번 두드리기 "선택됨" 전환.
- **대기 중인 사용자 결정 ([진행 §12.5](../진행_WP-7R.md)):** R5(R-2 수용 시점), D3(iOS 낭독 언어 수정 시점), D2(개방 순서 O1~O5 시점). 일반 신규 표지 OFF·R-2 보류·12/14 사진 가로 이탈(`−0.159px`) 미수정·WP-8 미착수·배포 금지를 유지한다.

---

## §7 WP-7R-4-D3 iOS 한국어 낭독 수정 및 실기 검증 (최소 step)

- **대상:** 브랜치 `step/WP-7R-4-D3`, 기준 `main` `081afae` (PR #63 MERGED 확인), [명세 §8](../명세/WP-7R-4_구현명세.md), [진행 §12.6~12.8](../진행_WP-7R.md)
- **판정:** **D3 실기 VoiceOver 출력 기준 통과** (최신 판정은 진행 §12.8 기준, §12.7의 `radio button`/`checked` 영어 잔존은 수정 전 기록). 단, **실제 사람의 손 조작·음성 청취는 미확인**이므로 R5에 따른 **R-2 수용 보류**, 일반 신규 표지 **OFF**, D2 개방은 **WP-9-2 O1~O5** 순서 유지.
- **환경:** macOS + Xcode 27.3, React Native `0.88.0`, 실제 기기 iPhone 17 (`iOS 27.2.1`, `ko-KR`, 다크 모드, 개인 팀 개발 서명 Release 표지 ON · **App Groups 제외**), iOS 시뮬레이터 `DeskD3` (`iOS 27.2`, 기본 OFF 확인용), 운영 연결·배포 없음
- **원본 증거:** `~/Documents/RemoteBuild/evidence/20270102-WP-7R-4-D3-mqquwR/iphone-ko/` (`koSwipe.txt`, `koSwipe-compare.png`, `persist.txt`, `reopened.png`, `node2.log`, `phone.verify`, `unsigned.verify`, `off.verify`, `ipa.sha256`, `restore.txt`, `T.swift`, `checkVO.py`), 무서명 확인용 IPA `~/Downloads/Desk-WP-7R-4-D3-ko-radio-ON-mqquwR.ipa` (SHA-256 `d1c572d5ce58f81f04e7bcdd22bcef921fcde4921074d882fdc605f5998deaa7`)

### 1. 바꾼 파일

| 경로 | 변경 | 담당 |
| --- | --- | --- |
| `app/app.json` | 본 앱 `expo.ios.infoPlist`에 `CFBundleDevelopmentRegion: "ko"`, `CFBundleLocalizations: ["ko"]` 추가 및 `./scripts/withKoreanVoiceOver` 플러그인 등록 | 시니어 |
| `app/scripts/withKoreanVoiceOver.js` | 신규(20줄): 본 앱 타깃에 `Localize React Native VoiceOver in Korean` 빌드 단계를 `[CP] Embed Pods Frameworks` 앞에 1회만 삽입(중복 실행 방지) | 시니어 |
| `app/scripts/ios/korean-voiceover.sh` | 신규(16줄): CocoaPods 빌드 중간 산출물(`RCTI18nStrings.bundle/ko.lproj/Localizable.strings`)에서 RN 0.88.0 누락 키 3개(`-klAA4UZ`=`라디오 버튼`, `fQm6AybK`=`선택됨`, `pOmNq0xe`=`선택 안 됨`)만 미존재 시 추가(기존 번역·타 키 보존, 원본 XCFramework·서명 앱 무수정) | 시니어 |
| `app/test/ios_voiceover.test.js` | 신규(35줄): `app.json` `ko` 선언·플러그인 중복 없음·RN `0.88.0` 버전 고정 및 `withKoreanVoiceOver` 빌드 단계 순서·멱등성 단위 테스트 | 시니어 |
| `app/package.json` | `scripts.test`에 `test/ios_voiceover.test.js` 연결(CI `npm test` 실행 포함, 의존성 변경 없음) | 주니어 4단계 |
| `개발산출물/명세/WP-7R-4_구현명세.md` | §8 R5·D3·D2 결정·수정 명세(§12.6 보존) 및 §8.6 후속 승인 범위 보완·D3 판정 기록 | 시니어·주니어 |
| `개발산출물/진행_WP-7R.md` | §12.6~12.8 결정·구현·실기 검증 및 4단계 마감 기록 | 시니어·주니어 |
| `개발산출물/결과/WP-7R-4_새표지쓰기.md` | §7 WP-7R-4-D3 검증·증거·CI/리뷰 기록 추가 | 주니어 4단계 |
| `개발산출물/인수인계_메모.md` | WP-7R-4-D3 마감 상태 및 다음 작업 시작 멘트 현행화 | 주니어 4단계 |

### 2. 확인 명령과 출력 (타깃 검증 · 전체 회귀 미실행)

```text
# 주니어 4단계 타깃 검증 — app/ (2027-01-02, rc 0)
# cd app && node --test test/ios_voiceover.test.js test/quick_memo.test.js && npm run typecheck && npm run lint
✔ D3 본 앱 언어와 React Native 한국어 낭독 플러그인을 함께 유지한다
✔ D3 번역 단계는 본 앱의 프레임워크 삽입 전에 한 번만 실행한다
✔ QuickMemo uses one fixed small target on each platform
✔ DEF-040 공유 확장 교체는 SDK 템플릿과 플러그인 순서가 맞을 때만 된다
ℹ tests 4 / pass 4 / fail 0
> tsc --noEmit (rc 0)
> expo lint (rc 0)
```

- **주니어 독립 스크립트·번역 키 대조 (2027-01-02, rc 0):**
  - `RCTViewComponentView.mm:1587–1610`의 `radio button`·`checked`·`unchecked` 원문 및 설명과 `korean-voiceover.sh` 키 3개 대조, `sh -n` 문법·UTF-8(BOM 없음)/LF·`git diff --check` 통과 확인.
  - 임시 디렉터리에서 `korean-voiceover.sh` 5종 시나리오 실행: ① 빈 바이너리 plist에 3개 키 추가(출력 SHA-256 `a077070a53345be04a361f8943aa1abd65828d1e9944c471d811de1f45cea84f` — 시니어 `phone.verify`·`unsigned.verify`·`off.verify`와 바이트 일치) ② 재실행 바이트 동일 ③ 기존 번역(`fQm6AybK`)·타 키(`otherKey`) 보존 ④ 파일 누락 시 비정상 종료 ⑤ `PODS_XCFRAMEWORKS_BUILD_DIR` 미설정 시 비정상 종료.

### 3. 실기·시뮬레이터 검증 대조 (원본 증거 기준)

| 항목 | 대상·환경 | 판정 | 원본 증거 대조 내용 |
| --- | --- | --- | --- |
| 번들 언어·리소스 | Release `iphoneos`(서명·무서명 ON) 및 `iphonesimulator`(OFF) | **통과** | `phone.verify`·`unsigned.verify`·`off.verify`: `com.choisehun.dontcleanmydesk` 1.0.0(1), `ko`·`['ko']`, `ExpoWidgetsTarget`·`expo-sharing-extension` 포함, `Localizable.strings` 347 B(`a077070a...`, 3개 키) 일치 |
| 기본 OFF 미노출 | 시뮬레이터 `DeskD3` (`iOS 27.2`, 기본 OFF) | **통과** | `koOff/testOff` rc 0: 신규 노트 기존 8번 표지 노출, 신규 4종 미노출 |
| VoiceOver 낭독·쓸기·두 번 탭 | iPhone 17 (`iOS 27.2.1`, 개인 팀 서명 ON · App Groups 제외) | **통과(자동 출력 기준)** | `koSwipe.txt`·`koSwipe-compare.png`: ‘뒤로 버튼’, ‘노트 편집 머리말’ 유지. 콘크리트→슬레이트→먹→백지 4/4 쓸기 시 `라디오 버튼, 선택 안 됨`, 두 번 탭 후 `라디오 버튼, 선택됨`, 이전 항목 `선택 안 됨` 해제 확인(영어 `radio button`/`checked` 0건). `restore.txt` VO OFF 복구 확인 |
| 저장·완전 종료·재실행·재편집 | iPhone 17 (동일 시험본, 시험 노트 `7082328`) | **통과(자동 조작 기준)** | `persist.txt`·`reopened.png`: 백지→콘크리트→슬레이트→먹→백지 4/4 저장·완전 종료·재실행·재편집 32개 값 및 미리보기·표지명·선택 테두리 일치 |
| 사람 직접 손 조작·음성 청취 | iPhone 17 | **미확인** | 자동화(`XCUITest`/`XCUIVoiceOverService`) 출력 기준 통과와 구분. R5에 따른 R-2 수용 보류 유지 |

### 4. 미실행·유지 사항

- **전체 회귀 미실행 — 최소 step 마감(중간 step 끝에서 1회 일괄, 이번 최소 step에서는 실행하지 않음).**
- **실제 사람의 손 조작·음성 청취 미확인.** 개인 팀 실기 시험본은 `CODE_SIGN_ENTITLEMENTS=`로 **App Groups 제외** 빌드이며 위젯·공유 연동은 검증 제외.
- **유지:** R5에 따른 R-2 수용 보류, 일반 신규 표지 OFF, D2 개방은 WP-9-2 O1~O5 순서 유지, 12/14 사진 가로 이탈(`−0.159px`) 미수정, WP-8 미착수, 배포 금지.

### 5. 리뷰·CI

| 지적(링크) | 판단(반영/미반영/이미 해소/범위 밖) | 근거·검증 |
| --- | --- | --- |
| [`chatgpt-codex-connector[bot]`](https://github.com/choise-hun/dontcleanmydesk/pull/64#issuecomment-8304331232) (`2ba252d`) | 지적 없음 | `status: completed`, `has_any_findings: false`, `has_unresolved_findings: false`, 미해결 리뷰 스레드 0건 |

- 코드 head(`2ba252d`) CI ([PR #64](https://github.com/choise-hun/dontcleanmydesk/pull/64)): [Actions run #53281974284](https://github.com/choise-hun/dontcleanmydesk/actions/runs/53281974284) — 통과 (`CI ok`·`Detect code changes`·`app` SUCCESS, `server` SKIPPED; `app` 잡에서 `typecheck`·`lint`·`npm test`(`ios_voiceover.test.js` 포함)·`export:web`·`expo export --platform ios --platform android` 전부 통과).

## §8 R4 사람 실기 확인 및 R5 판정 (2027-01-02, PR #64 머지 후 main `5471099`)

[명세 §8.5](../명세/WP-7R-4_구현명세.md) · [진행 §12.9](../진행_WP-7R.md). 확인 대상은 §7의 iPhone 17 D3 한국어 보완 ON 시험본이다. 사용자가 네 표지의 손 조작과 한국어 VoiceOver 직접 청취·두 번 탭을 묻는 두 질문에 “둘 다 확인으로 체크하고 다음 작업 세션 멘트”라고 답했다. 아래는 이 일괄 확인을 표지별로 정리한 것이다.

| 표지 순서 | 손 조작으로 저장·완전 종료·재실행·같은 노트 재편집 후 선택과 표시 | 한국어 VoiceOver 직접 청취(이름·역할·상태) | 두 번 탭 후 재초점 시 새 선택·이전 선택 해제 |
| --- | --- | --- | --- |
| 콘크리트 | 유지 | 통과 | 새 항목 선택·이전 항목 해제 |
| 슬레이트 | 유지 | 통과 | 새 항목 선택·이전 항목 해제 |
| 먹 | 유지 | 통과 | 새 항목 선택·이전 항목 해제 |
| 백지 | 유지 | 통과 | 새 항목 선택·이전 항목 해제 |

- **D3 한국어 낭독 통과**. 네 표지의 이름·라디오 버튼 역할·선택 전후 상태와 일반 버튼·제목 비교를 포함한 사용자 확인이다. 표지별 실제 발화 원문은 별도로 제공되지 않았다. §7의 자동 출력 문구는 자동 검사 기록으로만 남긴다.
- **R4 손 조작과 VoiceOver 모두 통과. R5에 따라 R-2 수용 확정**. §6의 R1~R3 판정과 검증 한계는 그대로 유지한다. 일반 신규 표지 OFF 유지. D2 개방(WP-9-2 O1~O5)과 운영 배포는 별도 승인이 필요하다. 12/14 사진 가로 이탈(−0.159px) 미수정, WP-8 미착수.
- **4단계 문서 검증·미실행 범위 (`step/WP-7R-4-R5`, 최소 step):** 세 문서(`진행_WP-7R.md` §1·§12.9, `결과/WP-7R-4_새표지쓰기.md` §8, `인수인계_메모.md`)의 판정·상호참조·현재 상태 대조 완료, UTF-8(BOM 없음)·LF·`git diff --check` 통과. 제품 코드 변경 없는 문서 마감이므로 전체 회귀·빌드·실기 재실행은 미실행.
- **리뷰·CI ([PR #65](https://github.com/choise-hun/dontcleanmydesk/pull/65), head `7349151`):** [Actions run #53283169631](https://github.com/choise-hun/dontcleanmydesk/actions/runs/53283169631) 통과(`CI ok`·`Detect code changes` SUCCESS, `app`·`server` SKIPPED — 문서 전용 변경). [`chatgpt-codex-connector[bot]`](https://github.com/choise-hun/dontcleanmydesk/pull/65#issuecomment-8304517633) `status: completed`, `has_any_findings: false`, `has_unresolved_findings: false`, 미해결 스레드 0건.
