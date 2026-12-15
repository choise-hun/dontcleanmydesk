# WP-3 통합 관문 결과

- 2026-12-15, Windows, Codex. PR #20 머지 커밋 `68ebcd0`의 `origin/main` 포함을 확인하고 로컬 `main`을 fast-forward했다. 기준 확인 시 `step/WP-3-4`의 작업 트리와 인덱스가 깨끗했다. 작업 중 나타난 `README.md`의 별도 변경은 보존했다.
- **최종 판정: 통과 (PASS) — 2026-12-15, Gemini 교차 모델 관문 확인 완료.** 미해결 S1·S2 각 0건. WP-3-1(Claude)·WP-3-2~4 및 결함 수정(Codex) 구현에 대해 다른 회사 모델(Gemini)이 DEF-015·DEF-016 수정과 통합 증거를 교차 검토하고 독립 표적 검사·변이 검사를 실행했다.

## 1. 하네스 §5의 일곱 항목

| 항목 | 실행과 판단 |
| --- | --- |
| 1. 계약 | `git log --no-merges --stat 3a9084c..68ebcd0`으로 단계별 10개 커밋을 명세 §2.1·3.1·4.1·5.1과 대조했다. 명세 초안 목록 외 실제 변경은 WP-3-1의 `SyncStore.kt`·`ServerTest.kt`(기존 테스트 연결), WP-3-2의 `V1Auth.kt`·`V1AuthTest.kt`(서비스와 테스트 의존성), WP-3-3의 `_layout.tsx`·`pwa.web.ts`·`notes.testSupport.ts`, WP-3-4의 공통·레거시 라우트 및 움직임 설정 연결 파일이다. 신규 11개 경로의 메서드·오류 규격과 `v1Client.ts` ↔ 서버 DTO를 대조했다. S-01~S-20에서 상태 코드·오류 키·인증 쿠키·파일 경로를 다시 검증했다. |
| 2. 트랜잭션·동시성 | H2·PostgreSQL의 S-11~S-16에서 실패한 배치의 롤백, 재전송, 동일 계정 동시 push의 기본 노트 1권과 500+5 커서 페이지를 확인했다. 격리 PostgreSQL의 동일 이메일 동시 가입 4건은 201 한 건과 409 `validation_failed` 세 건으로 끝났다. S-18에서 중단·용량 초과 후 임시 파일 정리를 확인했다. U-56·U-59와 E-54로 전송 중 새 편집 보존, 로그아웃 지연 응답과 화면 이탈 취소를 확인했다. 같은 프로필의 두 탭 세션 갱신 경합은 DEF-016이다. |
| 3. 인증·격리 | S-02·S-03의 갱신 회전·만료·서명 검증, S-16·S-19의 계정 간 행·파일 격리, E-54의 별도 계정 프로필과 같은 프로필 계정 전환 차단을 재실행했다. DEF-015로 비활성 계정의 기존 Access JWT를 공통 인증 경로에서 거부하고 활성→비활성 HTTP 401 회귀를 추가했다. WP-3 계약에 별도 역할 모델이나 탈퇴 UI/API는 없다. |
| 4. 스키마 | 빈 H2와 로컬 Docker PostgreSQL 17.12에서 기동 DDL을 적용했다. 같은 PostgreSQL DB의 서버 재기동에도 성공했다. `pg_constraint`·`pg_indexes`로 사용자 이메일 UNIQUE, 토큰 PK, 동기화 복합 PK 및 보조 인덱스 5개를 확인했다. 명세 §2.2·§3.2는 FK·CHECK 및 역마이그레이션 없이 기동하는 DDL이다. 활성 기본 노트 제약은 계정 잠금 아래에서 병합한다. |
| 5. 테스트 무결성 | 기존 가드와 단언을 직접 대조하고 아래 네 군데를 한 번에 하나씩 변이했다. 브라우저 E-63은 다운로드 요청 성공 뒤 두 번째 기기 IndexedDB의 첨부를 원본과 비교한다. |
| 6. 문서 정합 | 계획·진행·실제 PR #17~20 머지 SHA와 DDL을 대조했다. 명세 §4.2의 메서드와 push/pull 커서 절차, WP-3-4 머지 상태를 갱신했다(DEF-017). |
| 7. 불변식·수용 기준 | 아래 표로 `CLAUDE.md` 불변식 및 `H-ARCH-01~12`를 확인했다. E-60 스크린샷과 E-54·E-56~E-63의 사용자 경로를 재검증했다. |

## 2. 검증 명령과 결과

| 명령·환경 | 실제 결과 |
| --- | --- |
| `server/gradlew.bat clean build` (기준) · `server/gradlew.bat build` (수정 후) | 기본 H2에서 31개 → 32개 통과, 실패·스킵 0. 추가 1건은 DEF-015 회귀. |
| `server/gradlew.bat test --tests '*V1SyncTest' --tests '*V1UploadTest'`와 `WP32_TEST_POSTGRES_URL` | 변경 전후 모두 12개 통과. 동기화 7개는 새 PostgreSQL DB, 업로드 5개는 기본 테스트 DB와 로컬 저장소를 사용했다. |
| `app/npm run typecheck`, `npm run lint`, `npm test`, `npm run export:web` | 모두 통과. Vitest 102개와 Node 15개. 웹 export는 `BUILD_ID=3fb8c98d74dc`. |
| `node node_modules/@playwright/test/cli.js test` + `home`, `capture`, `book-sheet`, `memo-editor`, `pwa`, `sync-settings`의 layout spec | Chromium + 새 웹 export + 로컬 Ktor/PostgreSQL에서 기존 144개, 인증 보완 및 E-63 추가 후 145개 통과. E-63은 오프라인 첨부 저장 → 온라인 복귀 → 서명 URL 전송 → 다른 기기의 원본 blob 저장을 확인했다. |
| `LAYOUT_STRICT=1` + `sync-settings.spec.js -g 'E-60|E-61'` | 7개 통과. 설정·로그인 5폭 및 390 다크, 최초 JS gzip 500KB 이내 및 ZIP 청크 지연 로딩. 기존 홈의 strict 전체 검증은 실행 범위 밖이었다. |

### 실제 변이

`node node_modules/vitest/vitest.mjs run <대상 파일> -t <테스트 이름>`으로 변이 상태에서 단언 실패(종료 코드 1), 바이트 원복 후 성공(종료 코드 0)을 각각 확인했다.

| 변이 | 반증 |
| --- | --- |
| `notes.ts` 미푸시 메모의 30일 정리 보호 제거 | U-52에서 보호 중인 행이 삭제됐다. |
| `notes.ts` 사용자 썸네일 보호 제거 | U-54에서 사용자 썸네일이 OG로 교체됐다. |
| `notes.ts` 수신 행 트랜잭션에서 취소 확인 제거 | U-59에서 늦은 행과 커서가 저장됐다. |
| `syncEngine.ts` pull 시작 커서를 0으로 고정 | U-56에서 재시도 요청 커서가 4 대신 0이었다. |

## 3. 불변식·수용 기준과 화면

| 범위 | 근거 |
| --- | --- |
| H-ARCH-01·03·09 | `SafeHttp.kt`의 코루틴·I/O 경계와 취소 전파, S-08·S-10·S-18, U-50의 저장 전 시계 호출을 확인했다. 콜라주 알고리즘은 기존 경로다. |
| H-ARCH-02·04·10 | S-01~S-05·S-16·S-19 및 DEF-015 회귀. Markdown·로컬 사용자 전환 경계와 웹 번들의 인증 키 설정 경로를 대조했다. |
| H-ARCH-05·06·07 | 설정·로그인 토큰 검사, 공용 파일의 DOM 직접 참조 여부, E-25b·E-60·E-61로 터치 크기·초기 번들 분리를 확인했다. |
| H-ARCH-08·FR-SYN-01~08 | E-02·E-31 오프라인, S-11~S-16 LWW·tombstone, U-52~U-59 소프트 삭제·타이머·첫 연결·파일 재시도·취소, E-54·E-56·E-57·E-59·E-63으로 양방향 동기화·저장소 안내·ZIP·파일 왕복을 확인했다. 클라이언트 콜라주 영속화는 WP-4 범위다. |
| H-ARCH-11·FR-THM-05 | S-06~S-09의 주소 검사·리다이렉트·상한·캐시·레이트 리밋과 E-55의 카드 반영·서버 차단 응답을 확인했다. E-55의 정상 OG 제목과 이미지는 고정 응답이고 서버 정상 응답 파싱은 로컬 테스트 서버로 검증했다. |
| H-ARCH-12·FR-CAP-09 | 핵심 식별자 유지와 비목표 변경 없음. E-58에서 북마클릿 팝업·저장·열린 홈 갱신·잘못된 주소를 확인했다. |

- 스크린샷은 `app/test-results/wp3-gate-final/*E-60*/*png`에 있다. 320·390·768·1150px와 390px 다크 화면을 직접 비교했다. Q1·Q4·Q5에서 로그인 화면의 주 동작과 가입 전환이 구분된다. 설정에는 계정·화면·데이터·웹 수집 섹션이 순서대로 보인다. Q2·Q3·Q6에서 섹션 기준선·한 열·좁은 폭 줄바꿈을 확인했다. Q7·Q8의 중립색과 곡률은 토큰 검사로도 확인했다. Q9는 다크 경계를 육안으로 검토하고 Chromium 계산 색상으로 설정 안내문·로그인 레이블 및 제출 버튼의 라이트·다크 대비를 측정했다. 측정 최솟값은 6.54:1이었다. Q10~Q13은 사용자 판정으로 남긴다.
- 실제 공개 사이트에서 OG 이미지까지 붙는 경로, Safari·네이티브, 운영 HTTPS 및 운영 스토리지, 배포 성능은 미검증이다. 미실행 범위는 통과 수에 포함하지 않았다.

## 4. 결함과 다음 관문

| ID | 등급 | 처리 |
| --- | --- | --- |
| DEF-015 | S1 | 비활성 계정의 기존 Access JWT가 서버 보호 경로에서 유효했다. `f35e186`으로 공통 인증과 push 잠금을 수정하고 H2·PostgreSQL·브라우저 경로를 재검증했다. |
| DEF-016 | S2 | 같은 프로필의 두 탭이 저장된 세션을 동시에 복원할 때, 로컬 Chromium에서 정상 갱신 요청 두 건의 응답이 200·401로 갈라지고 401 탭이 로그아웃 화면으로 돌아갔다. `367215a`에서 같은 출처의 인증 쿠키 작업을 Web Locks로 직렬화하고 로그아웃을 다른 탭에 전달했다. E-64로 수정 전 실패와 수정 후 성공을 확인했다. |
| DEF-017 | S3 | 명세의 옛 push 커서 의사코드와 진행 파일의 머지 상태를 갱신했다. |

PR #17의 DNS 조회 스레드·기한, #18의 동률 placement, #19의 썸네일·표지·시작 시 재시도, #20의 이미 열린 홈 탭 갱신 인라인 리뷰를 조회했다. 수정 커밋은 각각 `4fb2e8f`, `4d9e264`, `82a2d0e`, `db8eabe`이며 대응 경로를 현행 코드와 회귀로 대조했다. [PR #17](https://github.com/choise-hun/dontcleanmydesk/pull/17) [PR #18](https://github.com/choise-hun/dontcleanmydesk/pull/18) [PR #19](https://github.com/choise-hun/dontcleanmydesk/pull/19) [PR #20](https://github.com/choise-hun/dontcleanmydesk/pull/20)

## 5. DEF-016 수정과 독립 재실행 (2026-12-15 / Windows / Codex)

- `122578d`에서 시작해 `origin/main=68ebcd0`과 PR #20 머지 포함을 재확인했다. 작업 트리에 있던 `README.md` 변경은 유지했다.
- 인증 쿠키 작업은 [웹 연결](../../app/src/pwa.web.ts)에서 잠금을 얻고 [동기화 엔진](../../app/src/data/syncEngine.ts)이 세션 상태를 관리한다. 이미 전송한 refresh의 응답을 기다려 회전 쿠키를 받은 뒤 다음 인증 작업이 진행된다. 대기 중 취소는 잠금 요청을 중단하고 실행 중 취소는 세션 결과 적용을 차단한다. 새로고침 뒤에도 로그아웃 상태가 유지되고 로컬 노트는 보존된다.
- E-64를 수정 전 export에서 실행해 `[200, 401]`로 실패하는 것을 확인했다. 수정 후 두 탭 갱신 `[200, 200]`, 진행 중 갱신 뒤 로그아웃 `204`, 두 탭의 로그인 진입 표시와 refresh 쿠키 삭제가 통과했다. E-64와 E-54 로그인 화면 이탈 취소를 각각 3회 반복했다.
- DEF-015를 소스에서 다시 확인했다. 동기화 push/pull과 업로드 발급·파일 조회의 공통 인증은 JWT 검증 뒤 활성 계정을 조회한다. push 쓰기 직전에도 활성 계정 조건으로 잠근다. 비활성 계정의 기존 Access JWT가 `401 unauthorized`가 되는 서버 회귀를 H2 전체 빌드에서 다시 실행했다.
- 앱 typecheck·lint·Vitest 102개·Node 테스트 15개 및 웹 export(`BUILD_ID=88f04c63b0ab`)를 다시 통과했다. 서버 `gradlew.bat clean build`의 H2 전체 32개와 격리 PostgreSQL 동기화 7개·로컬 파일 5개도 통과했다.
- 새 export와 로컬 Ktor/PostgreSQL에 대해 `home`, `capture`, `book-sheet`, `memo-editor`, `pwa`, `sync-settings` Playwright spec 전체 146개를 다시 통과했다. `LAYOUT_STRICT=1`의 E-60·E-61 7개도 통과했다.
- Chromium의 로컬 HTTP 환경에서 확인했다. Web Locks가 없는 환경은 기존 탭별 쿠키 작업을 사용한다. Safari·네이티브와 운영 HTTPS 환경은 이번에도 실행하지 않았다.

## 6. 교차 모델 최종 판정 (2026-12-15 / Windows / Gemini)

- **선행 확인:** PR #21(`bfa63fa`)의 사용자 머지 및 `origin/main` 포함을 확인하고 로컬 `main`을 fast-forward했다. 워킹 트리의 기존 `README.md` 변경은 보존했다.
- **DEF-015 교차 검토 (`f35e186`):** `server/src/main/kotlin/desk/room/v1/*.kt` 전체에서 `jwt.verify`·`requireV1User`·`optionalV1User` 호출부를 전수 대조했다. 모든 보호 경로(`/v1/auth/logout`, `/v1/sync/push·pull`, `/v1/uploads/presign`, `/v1/files/{remoteKey...}`)와 선택 인증(`/v1/link-preview`)이 `V1AuthService.activeAccessUser`를 거쳐 `v1_users.deleted_at IS NULL`을 검사하며, `V1SyncStore.lockAccount`도 쓰기 잠금 직전 활성 조건을 재확인한다.
- **DEF-016 교차 검토 (`367215a`):** `app/src/pwa.web.ts`의 Web Locks(`collage-sync-auth`) 직렬화와 `storage` 이벤트 기반 탭 간 로그아웃 전파, `app/src/data/syncEngine.ts`의 `withAuthCookies`·`rotateRefresh`·락 획득 후 `readUser()` 재확인을 대조했다. `app/src/data/v1Client.ts`의 `AbortSignal.timeout(30_000)`으로 락 점유가 상한 내에 종료되고, `connect()`가 `syncOnce`를 비동기로 분리해 락 점유 구간이 최소화됨을 확인했다.
- **독립 실행 결과:**
  - `server/gradlew.bat test --rerun-tasks`: 전체 32개 통과, 실패·스킵 0 (H2).
  - `app/npm run typecheck`, `npm run lint`, `npm test`: 모두 통과 (Vitest 102개, Node 가드레일 15개).
  - **독립 변이 검사 2건:** (1) `V1Auth.kt:277`에서 `AND deleted_at IS NULL` 제거 → `V1AuthTest > DEF-015 deactivated accounts cannot use existing access tokens` 실패 확인, 원복 후 통과. (2) `V1SyncStore.kt:259` `pullSql`의 `user_id = ?` 격리 무력화 → `V1SyncTest > S-16 separates users even with identical IDs and forged owner fields` 실패 확인, 원복 후 통과.
- **관찰 사항 (S3, 차단 없음):**
  - `syncEngine.ts:148`·`351`의 `tokenUser(accessToken)` 계정 불일치 가드는 프로덕션에 존재하나 `syncEngine.test.ts` 단위 테스트의 직접 반증 케이스는 없다(계정 전환 차단은 `connectSync` 및 E-54로 커버됨).
  - `V1Auth.kt:218`(불필요한 `!!`)·`V1Auth.kt:402`(반복 `Json` 생성)에 Kotlin 컴파일러 경고 2건이 있다.
- **미실행 범위 (본 세션):** 로컬 Docker PostgreSQL 및 Chromium Playwright E2E(`E-54~E-64`)는 PR #21(Codex)의 실행 증거와 코드·diff 대조로 확인하고 본 세션에서 재기동하지 않았다. Safari·네이티브·운영 HTTPS·실제 외부 사이트 OG는 기존과 동일하게 미검증이다.
- **최종 판정:** **통과 (PASS)** — 미해결 S1 0건, 미해결 S2 0건. WP-4 착수 가능.
