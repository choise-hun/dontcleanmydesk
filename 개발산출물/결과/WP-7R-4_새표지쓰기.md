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
