# WP-3 구현 명세 — 서버 1단계(`/v1` 인증·링크 미리보기·동기화·업로드) 및 클라이언트 연동

> 2026-12-11 · 시니어 1단계(Gemini) · 검토안. 기준선은 PR #16 머지 뒤 `main` `3a9084c`이다.
> 이 문서는 명세와 계약만 담는다. 소스·테스트 구현과 빌드·테스트 실행은 하지 않았다. 근거는 파일 열람·검색으로 확인한 `file:line`이다.
> §7의 사용자 결정 항목(`Q-25`~`Q-31`)은 **2026-12-11 확정**: `Q-30`만 B(S-06·S-07 HTML 시안 없이 `DESIGN.md` 기준 로컬 구현), 나머지는 추천안 A. 기록은 [진행_WP-3 §2](../진행_WP-3.md).

---

## 0. 전제와 설계 Pre-flight 5대 관문

### 0.1 확인한 전제 (`file:line` 근거)

| ID | 확인한 전제 | 근거 |
| --- | --- | --- |
| P1 | WP-3 요구사항 범위: `FR-THM-05`(서버 링크 미리보기), `FR-CAP-09`(북마클릿 `/capture`), `FR-SYN-03`~`08`(양방향 동기화, LWW+placement 병합, 사전 서명 업로드, 첫 로그인 전체 업로드, 동기화 상태·비로그인 안내, JSON+미디어 ZIP 내보내기), `S-06`(설정), `S-07`(로그인), 7장 `/v1/*` API 전체(P3). | `docs/requirements.md:175-182,215,250,324-329,555-581,644` |
| P2 | WP-2 관문 선행 조건 4건: ① **DEF-009** `navigator.storage.persist()` 거부 시 `FR-SYN-07` 조기 안내 ② **DEF-012** `updateEditorItem` 내부 `deps.now()` 호출 경계 일치 ③ **미푸시 tombstone 정리 금지** ④ **서버 링크 미리보기 SSRF(`H-ARCH-11`)**. | `개발산출물/결과/WP-2_관문.md:93,96,114`, `개발산출물/진행_WP-2.md:266` |
| P3 | 기존 서버(`server/`)는 Ktor 3.5.2, Kotlin 2.4.21, JVM 21, HikariCP + H2(기본)/PostgreSQL, Jsoup, kotlinx-serialization으로 구성돼 있다. JWT·비밀번호 해시·S3 의존성은 아직 `build.gradle.kts`에 없다. | `server/build.gradle.kts:1-36` |
| P4 | 기존 서버 `/api/*`(`GET /api/meta`, `/api/image`, `POST /api/accounts`, `/api/accounts/link`, `/api/sync`, `PUT/GET /api/files/{key}`)는 레거시 `어질러진 방` 호환 API이며 `ErrorBody(val error: String)`를 사용한다. `/v1/*` 추가 시 `/api/*` 응답 모양을 덮어쓰면 안 된다. | `server/src/main/kotlin/desk/room/Application.kt:38-39,90-99,111-164` |
| P5 | 기존 `SafeHttp.kt`는 타임아웃이 8초이고, `client.send(req, ...)` 블로킹 호출을 사용한다. `isInternal()`은 루프백·링크로컬·사이트로컬·멀티캐스트·CGNAT(`100.64.0.0/10`)·`0.0.0.0/8`·ULA(`fc00::/7`)를 막는다. `LinkMetaService`는 캐시 1시간·본문 1.5MB 상한이다. | `server/src/main/kotlin/desk/room/SafeHttp.kt:17-95`, `server/src/main/kotlin/desk/room/LinkMeta.kt:78-80` |
| P6 | `ArchitectureGuardrailTest`는 `newSuspendedTransaction(Dispatchers.*)`, `httpClient.send(`, 금지 식별자(`allowAllOrigins`, `publicFeed`)를 정적 검사한다. | `server/src/test/kotlin/desk/room/ArchitectureGuardrailTest.kt:24-75` |
| P7 | 클라이언트 `notes.ts`는 `Book`·`Item`·`Attachment` 타입과 `LocalDb`·`NotesRepo`를 정의한다. `updateEditorItem`은 `db.transact` 콜백 내부(`notes.ts:673`)에서 `deps.now()`를 호출한다(DEF-012). 다른 모든 쓰기 메서드(`notes.ts:525,572,792,854,900,935,975,1001,1023,1044,1067,1077`)는 `db.transact` 밖에서 `deps.now()`를 호출한다. | `app/src/data/notes.ts:12-74,116-180,673` |
| P8 | `localDb.web.ts:162-165`의 `requestPersist()`는 반환값이 `void`이고 `navigator.storage.persist()` 결과를 버린다(DEF-009). `notes.ts:510-514`의 `askPersist()`가 첫 저장 때 1회 호출한다. `localDb.ts:11`은 모바일 stub이다. | `app/src/data/localDb.web.ts:162-165`, `app/src/data/notes.ts:149,510-514`, `app/src/data/localDb.ts:1-12` |
| P9 | `decidePurge` (`notes.ts:462-490`)는 `deletedAt != null && now - deletedAt >= RETENTION_MS`인 행과 30일 지난 무참조 blob을 물리 삭제한다. 현재는 동기화 여부(`pending` tombstone)를 검사하지 않는다. | `app/src/data/notes.ts:462-490,1065-1074` |
| P10 | `_layout.tsx:11`에서 `LEGACY_ROUTES = new Set(['legacy', 'desk', 'list', 'settings'])`로 `/settings`가 레거시 어질러진 방 설정 화면(`app/src/app/settings.tsx`)에 점유돼 있다. 홈 헤더 `⋮` 메뉴(`#homeMenu`)에는 현재 `기존 자료`(`/legacy`) 링크 1개만 있다. | `app/src/app/_layout.tsx:11`, `app/src/app/settings.tsx:1-168`, `app/src/app/index.web.tsx:342-349` |
| P11 | 서비스 워커(`app/public/sw.js:61`)는 `GET` 외 메서드, 다른 출처, `/v1` 경로를 이미 가로채지 않는다. `docker-compose.yml`은 `server(8787)`와 `web(8081)` 2개 서비스와 `room-data:/data` 볼륨만 가진다. `app/src/api/client.ts:4`는 `EXPO_PUBLIC_API_URL ?? 'http://localhost:8787'`을 쓴다. | `app/public/sw.js:61`, `docker-compose.yml:1-11`, `app/src/api/client.ts:4` |
| P12 | 대기 목록 `PEND-03`(`CollageState` placement `removedAt` 검토)과 `PEND-04`(여러 기기 기본 노트 `isDefault` 계정당 1권 병합 규칙)는 WP-3 동기화 계약에 포함할 대상이다. | `계획/상용_서비스_계획.md:27-28` |

### 0.2 설계 Pre-flight 5대 관문

| 관문 | 확인 내용 및 강제 규칙 |
| --- | --- |
| ① 격리·호환 (`H-ARCH-02`, `04`, `10`) | • 모든 `/v1` 인증 경로의 `userId`는 검증된 JWT `sub` 클레임에서만 추출한다(요청 바디·쿼리의 `userId` 무시).<br>• `remoteKey`는 서버가 `users/{userId}/{purpose}/{uuidv7}.{ext}` 형식으로 생성하며, `GET /v1/files/{remoteKey}`는 토큰 `userId`와 키 접두사가 다르면 존재 여부와 무관하게 `403 forbidden`을 반환한다.<br>• `/v1/*` 에러는 `{"error":{"code","message"}}`와 지정 7개 코드(`unauthorized`, `forbidden`, `not_found`, `validation_failed`, `rate_limited`, `payload_too_large`, `internal`)만 사용한다. 기존 `/api/*`의 `ErrorBody(error: String)`는 그대로 보존한다.<br>• 미존재 `/v1/*` 경로는 인증 미들웨어보다 먼저 `404 not_found`를 반환한다.<br>• 클라이언트 번들에 서버 비밀 키(JWT secret, signing key)를 절대 포함하지 않는다. |
| ② 동시성·트랜잭션 (`H-ARCH-01`, `03`) | • 서버 `SafeHttp`는 블로킹 `HttpClient.send()`를 제거하고 `sendAsync().await()`로 비동기화한다. `catch` 블록에서 `CancellationException`을 반드시 재던진다.<br>• 외부 HTTP 요청·파일 디스크 쓰기는 DB 트랜잭션 밖에서 실행한다. DB 동기화 쓰기(`push`)는 단일 트랜잭션과 단조 시퀀스(`v1_sync_seq`)로 원자 처리한다.<br>• 클라이언트 `SyncEngine`은 직렬 실행(in-flight 중 새 트리거가 오면 1회 후속 실행 예약)하며, 로그아웃·언마운트 시 `AbortController` 취소 및 `sessionSeq` 대조로 늦은 응답이 로컬 DB를 오염시키지 않게 막는다.<br>• **DEF-012**: `updateEditorItem`의 `deps.now()`를 `db.transact` 호출 전으로 이동해 시계 호출 경계를 통일한다. |
| ③ 전제 실재성 | 위 §0.1 P1~P12의 모든 경로·심볼·행 번호를 직접 열람·검색해 확인했다. |
| ④ 작업 줄 충돌 | `main == origin/main == 3a9084c`, 열린 PR 0건(`gh pr list --state open` 빈 배열), 활성 진행 파일 충돌 없음(`WP-2` 관문 통과·PR #16 머지 완료). |
| ⑤ 메뉴얼 게이트 | 아래 §6의 DB 스키마(테이블 6종·시퀀스 1종), `/v1/*` HTTP 계약 9종, 클라이언트 공개 시그니처(`LocalDb`, `NotesSnapshot`, `NotesRepo`, `CollageState`), 라우트 변경(`/settings`, `/login`, `/capture`), 서버 의존성 추가(`java-jwt` 또는 경량 HMAC-JWT 자체 구현)는 §7 `Q-25`~`Q-31` 사용자 확정 후 구현에 착수한다. |

---

## 1. Step 분할 (`Q-25`)

협업 설명서 §1.2(대기능당 최대 4 Step, Step당 7파일·600~700줄 상한, 독립 사용자 여정 단위)를 기준으로 **4 Step**으로 나눈다. 서버 2 Step + 클라이언트 2 Step이다.

| Step | 여정 (사용자 가치) | 포함 FR · DEF · PEND | 예상 파일 (핵심/테스트) | 예상 diff | 담당 추천 (§1.2 ①②③) |
| --- | --- | --- | --- | --- | --- |
| **WP-3-1** 서버 `/v1` 공통·인증·링크 미리보기 | 비로그인/로그인 사용자가 링크 미리보기로 OG/oEmbed를 받고(사설 IP 차단·폴백), 이메일·비밀번호로 가입·로그인·갱신·로그아웃한다. | `FR-THM-05`, `H-ARCH-04`, `H-ARCH-11`, `A-15`, `Q-03` | `server/` 7파일 (신규 4 + 수정 1 + 테스트 2) | 580~680줄 | **[시니어]** 아니오·예(기존 `/api/*` 공존)·예(JWT·SSRF·비동기 HTTP·레이트 리밋) |
| **WP-3-2** 서버 `/v1` 동기화·파일 업로드 | 인증 사용자가 두 기기에서 `Book`·`Item`·`Attachment`·`CollageState`를 푸시/풀하고, 사전 서명 URL로 파일을 올리고 받는다(타인 키 403). | `FR-SYN-03`, `FR-SYN-04`, `FR-SYN-05`, `PEND-03`, `PEND-04`, `A-08` | `server/` 6파일 (신규 3 + 수정 1 + 테스트 2) | 580~680줄 | **[시니어]** 아니오·예·예(LWW·placement 병합·커서·소유권 격리·보상 경계) |
| **WP-3-3** 클라이언트 동기화 엔진·링크 썸네일·로컬 보호 | 링크 저장 시 서버 미리보기로 썸네일이 갱신되고, 로그인 계정의 변경·파일이 양방향 동기화된다. `persist()` 거부 시 조기 안내 상태가 켜지고, 미푸시 tombstone은 30일 정리에서 보호된다. | `FR-THM-05`, `FR-SYN-03`~`06`, **DEF-009**(저장소), **DEF-012**, **미푸시 tombstone** | `app/` 7파일 (신규 2 + 수정 3 + 테스트 2) | 600~700줄 | **[시니어]** 아니오·예(`notes.ts` 공유)·예(비동기 큐·토큰 갱신·충돌 병합·취소) |
| **WP-3-4** 클라이언트 화면: S-06·S-07·북마클릿·ZIP·안내 | 홈 `⋮` → S-06 설정에서 로그인(S-07)·동기화 상태·지금 동기화·로그아웃·북마클릿(`/capture`)·ZIP 내보내기를 수행하고, 비로그인 20개 또는 `persist()` 거부 시 안내를 본다. | `S-06`, `S-07`, `FR-CAP-09`, `FR-SYN-07`(**DEF-009** UI), `FR-SYN-08` | `app/` 8파일 (신규 4 + 수정 2 + 테스트 2) | 560~680줄 | **[시니어]** 예(홈 메뉴·`_layout.tsx` 라우트)·예(레거시 `/settings` 공존)·예(인증 상태 전파) |

- **순서:** `WP-3-1` → `WP-3-2` → `WP-3-3` → `WP-3-4` (직렬). 서버 `/v1` 계약과 테스트를 먼저 고정한 뒤 클라이언트 엔진(`WP-3-3`)과 화면(`WP-3-4`)을 붙인다.
- **크기 판정:** `WP-3-4`는 파일 수 8개로 상한(+1)이나 E2E·단위 테스트 2파일을 포함한 수치이며 비테스트 파일은 6개다.
- **상한 초과 시 빼는 순서:**
  - `WP-3-1`: oEmbed 자동 발견(`<link type="application/json+oembed">`)은 알려진 4개 도메인(YouTube/Spotify/Vimeo/SoundCloud) + OG HTML 파싱만 우선 구현.
  - `WP-3-3`: 링크 미리보기 오프라인 대기열 영속 재시도는 메모리 큐 + 온라인 복귀 재시도로 축소.
  - `WP-3-4`: `FR-CAP-09`(북마클릿 `/capture`)는 별도 소단계로 분리 가능(계획 대기 목록 등록).

---

## 2. `WP-3-1` — 서버 `/v1` 공통 규격·JWT 인증·링크 미리보기(SSRF)

### 2.1 파일 목록

| 경로 | 구분 | 하는 일 |
| --- | --- | --- |
| `server/src/main/kotlin/desk/room/v1/V1Errors.kt` | 신규 | `V1ErrorCode` 7종, `V1ErrorBody`, `V1ApiException`, `/v1` 전용 에러 응답 헬퍼 |
| `server/src/main/kotlin/desk/room/v1/V1Auth.kt` | 신규 | `users`/`refresh_tokens` DDL, PBKDF2-HMAC-SHA256 비밀번호 해시, HS256 JWT 발급·검증, `V1AuthService` (`register`/`login`/`refresh`/`logout`), 인증 헬퍼 |
| `server/src/main/kotlin/desk/room/v1/V1LinkPreview.kt` | 신규 | `GET /v1/link-preview` 서비스(24시간 캐시, oEmbed → `og:*`, 5초·2MB, 실패 200 폴백, URL 분류 `video`/`music`/`link`), 슬라이딩 윈도우 레이트 리미터(IP 10/분, 사용자 30/분) |
| `server/src/main/kotlin/desk/room/SafeHttp.kt` | 수정 | 블로킹 `client.send()` → 비동기 `suspend fun getAsync(...)` (`sendAsync().await()`, `CancellationException` 재던지기), 기본 타임아웃 5초, 2MB 상한 지원, IPv4-mapped IPv6(`::ffff:127.0.0.1` 등) 차단 보강 |
| `server/src/main/kotlin/desk/room/Application.kt` | 수정 | `/v1` 라우트 등록(`/v1/auth/*`, `/v1/link-preview`), `/v1` 전용 예외 매핑(기존 `/api/*` 유지), 404 우선순위, CORS `allowCredentials` 조건부 설정 |
| `server/src/test/kotlin/desk/room/V1AuthTest.kt` | 신규 | `S-01`~`S-05`: 회원가입·로그인·토큰 갱신·회전·로그아웃·JWT 위변조/만료/알고리즘 고정·404 우선순위 |
| `server/src/test/kotlin/desk/room/V1LinkPreviewTest.kt` | 신규 | `S-06`~`S-10`: SSRF(사설·루프백·링크로컬·IPv4-mapped IPv6·리다이렉트 홉·비http 스킴), 5초 타임아웃·2MB 절단, 실패 200 폴백, 24시간 캐시, 레이트 리밋(IP 10/분·사용자 30/분) |

### 2.2 DB 스키마 (`v1_users`, `v1_refresh_tokens`)

PostgreSQL 및 H2(`MODE=PostgreSQL`) 호환 DDL로 서버 기동 시 `CREATE TABLE IF NOT EXISTS`로 적용한다(기존 `accounts`/`tokens`/`docs` 테이블과 이름 충돌 없음).

```sql
CREATE TABLE IF NOT EXISTS v1_users (
    id VARCHAR(64) PRIMARY KEY,
    email VARCHAR(320) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    deleted_at BIGINT
);

CREATE TABLE IF NOT EXISTS v1_refresh_tokens (
    token_hash VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    expires_at BIGINT NOT NULL,
    revoked_at BIGINT,
    created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_v1_refresh_user ON v1_refresh_tokens (user_id);
```

### 2.3 API 계약 (`/v1/auth/*`, `/v1/link-preview`)

#### 공통 에러 규격 (`H-ARCH-04`)
```json
{ "error": { "code": "validation_failed", "message": "설명 문구" } }
```
허용 `code` 7종(이외 금지): `unauthorized`, `forbidden`, `not_found`, `validation_failed`, `rate_limited`, `payload_too_large`, `internal`.

#### 엔드포인트 전수 표

| 메서드·경로 | 인증 | 요청 | 성공 응답 | 실패 조건 → HTTP 상태 · `code` |
| --- | --- | --- | --- | --- |
| `POST /v1/auth/register` | 없음 | `{"email": string, "password": string}` | `201 Created`: `{"accessToken": string, "refreshToken": string, "user": {"id": string, "email": string}}` (+ `Q-31` A 채택 시 `Set-Cookie: dcmd_refresh=...; HttpOnly; SameSite=Lax; Path=/v1/auth`) | 이메일 형식 오류 또는 비밀번호 < 8자 / > 128자 → `400 validation_failed`; 이미 가입된 이메일 → `409 validation_failed` |
| `POST /v1/auth/login` | 없음 | `{"email": string, "password": string}` | `200 OK`: `{"accessToken": string, "refreshToken": string, "user": {"id": string, "email": string}}` | 이메일/비밀번호 누락 → `400 validation_failed`; 미존재·비밀번호 불일치·탈퇴 계정 → `401 unauthorized` (원인 구분 노출 금지) |
| `POST /v1/auth/refresh` | 없음 | `{"refreshToken": string}` (또는 `Q-31` A 쿠키 `dcmd_refresh`) | `200 OK`: `{"accessToken": string, "refreshToken": string}` (기존 refresh 토큰 즉시 폐기·회전) | 토큰 누락·미존재·만료·이미 폐기됨 → `401 unauthorized` |
| `POST /v1/auth/logout` | 필수 | 선택 바디 `{"refreshToken"?: string}` (또는 쿠키) | `204 No Content` (해당 토큰 폐기, 토큰 미지정 시 사용자의 모든 활성 refresh 토큰 폐기 + 쿠키 만료) | 유효하지 않은 Access JWT → `401 unauthorized` |
| `GET /v1/link-preview?url=` | 선택 | 쿼리 `url` (필수, 최대 2048자) | `200 OK`: `{"url": string, "type": "video"\|"music"\|"link", "title": string\|null, "description": string\|null, "siteName": string\|null, "imageUrl": string\|null}` | `url` 누락·2048자 초과·비`http(s)`·사설/루프백/링크로컬 IP·리다이렉트 중 사설 IP → `400 validation_failed`; 레이트 리밋 초과 → `429 rate_limited`; 외부 사이트 4xx/5xx/타임아웃(5초)/DNS 실패 → **`200 OK` 폴백** (`title: null, description: null, siteName: null, imageUrl: null`) |

#### JWT 및 보안 규칙
- **서명 알고리즘 고정:** `HMAC-SHA256` (`HS256`, `javax.crypto.Mac` 표준 JDK 구현 — 외부 JWT 라이브러리 불필요). 헤더의 `alg`가 `"HS256"`이 아니면 즉시 `401 unauthorized`.
- **필수 클레임 검증:** `iss == "dontcleanmydesk"`, `aud == "dontcleanmydesk-client"`, `sub == userId`, `exp > now`, `iat <= now + 60s`.
- **만료 시간:** Access Token 15분(`900s`), Refresh Token 30일(`2592000s`).
- **비밀 키 주입:** 환경변수 `JWT_SECRET`(최소 32바이트). 미설정 시 개발 모드에서만 프로세스 시작 시 랜덤 32바이트 생성 + `log.warn("JWT_SECRET not set; using ephemeral dev secret")`. 로그·`toString()`·에러 응답에 비밀 키·토큰·비밀번호 원문 절대 출력 금지.
- **비밀번호 해시:** `PBKDF2WithHmacSHA256` (솔트 16바이트 랜덤, 반복 210,000회, 출력 32바이트, 저장 형식 `pbkdf2_sha256$210000$<b64salt>$<b64hash>`), 상수 시간 비교(`MessageDigest.isEqual`).
- **SSRF(`H-ARCH-11`) 세부 규칙:**
  1. `http`·`https` 스킴만 허용, `userInfo`(예: `http://user@127.0.0.1`) 금지.
  2. 요청 전 및 매 리다이렉트(최대 5회)마다 `InetAddress.getAllByName(host)` 실행.
  3. 해석된 모든 IP에 대해 `isInternal(addr)` 검사: 루프백(`127.0.0.0/8`, `::1`), 사설(`10/8`, `172.16/12`, `192.168/16`), 링크로컬(`169.254/16`, `fe80::/10`), CGNAT(`100.64/10`), 미지정(`0/8`, `::`), ULA(`fc00::/7`), 멀티캐스트, **IPv4-mapped IPv6(`::ffff:0:0/96` 내부 IPv4 재검사)**. 하나라도 해당하면 `SafeHttp.Blocked` → `400 validation_failed`.
  4. `allowPrivate = true`는 테스트 생성자 주입으로만 허용하고, 운영 환경변수 fallback은 제거하거나 기본 `false` 고정(기존 `/api/*` 호환 유지 시 `v1`은 항상 `allowPrivate = false` 강제).
  5. 타임아웃 5초(`Duration.ofSeconds(5)`), 본문 최대 `2 * 1024 * 1024`(2MB)까지 읽고 즉시 스트림 종료.
  6. 24시간 URL 캐시(`86_400_000ms`, 최대 2,000개 LRU/FIFO). 실패 폴백 결과는 5분(`300_000ms`)만 짧게 캐시.
  7. 레이트 리밋(`A-15`): 비로그인 IP당 60초 10회, 유효 JWT 로그인 사용자당 60초 30회. 초과 시 `429 rate_limited` + `Retry-After` 헤더.

### 2.4 표적 테스트 (`WP-3-1`)

| ID | 대상 | 검증 내용 | 잡아야 할 버그 |
| --- | --- | --- | --- |
| S-01 | `V1AuthTest` | 회원가입(`201`) → 로그인(`200`) → 중복 이메일(`409 validation_failed`) → 잘못된 비밀번호(`401 unauthorized`) | 평문 저장, 이메일 대소문자 중복, 409 비지정 코드 |
| S-02 | `V1AuthTest` | `refresh` 회전(새 토큰 발급 + 구 토큰 재사용 시 `401`) → `logout`(`204`) 후 refresh `401` | 폐기된 refresh 토큰 재사용 허용 |
| S-03 | `V1AuthTest` | JWT 서명 변조·`alg: none`·만료(`exp` 과거)·잘못된 `iss`/`aud` → 모두 `401 unauthorized` | JWT 클레임·알고리즘 미검증 |
| S-04 | `V1AuthTest` | 미존재 `/v1/no-such-route` 요청(토큰 없음) → `404 not_found` (`401` 아님); 기존 `/api/meta` 에러 포맷 `{"error":"..."}` 유지 | 404가 인증 뒤에 가려짐, `/api/*` 하위 호환 파손 |
| S-05 | `V1AuthTest` | 로그·응답에 `password`, `passwordHash`, `JWT_SECRET` 미노출 | 민감정보 노출 |
| S-06 | `V1LinkPreviewTest` | `http://127.0.0.1`, `http://169.254.169.254`, `http://[::ffff:127.0.0.1]`, `file:///etc/passwd`, 공개 URL → 302 → `127.0.0.1` 리다이렉트 → 모두 `400 validation_failed` | SSRF 우회(리다이렉트 홉, IPv4-mapped IPv6, 비http 스킴) |
| S-07 | `V1LinkPreviewTest` | 로컬 테스트 HTTP 서버(주입 허용)에서 `og:title`/`og:image` 파싱, YouTube/Spotify URL 분류(`video`/`music`) 확인 | OG 파싱·상대 URL 해석·유형 분류 오류 |
| S-08 | `V1LinkPreviewTest` | 외부 서버 500 오류·타임아웃(5초 초과) → `200 OK` 폴백(`title: null, imageUrl: null`), 2MB 초과 본문 절단 | 외부 장애가 502로 전파되거나 OOM 발생 |
| S-09 | `V1LinkPreviewTest` | 동일 URL 재요청 시 외부 서버 호출 1회(24시간 캐시), 비로그인 11번째 요청 `429 rate_limited`, 로그인 31번째 요청 `429 rate_limited` | 캐시 미동작, 레이트 리밋 누락 |
| S-10 | `ArchitectureGuardrailTest` | 기존 가드레일 + `SafeHttp` 포함 전체 `server/src/main/kotlin`에 블로킹 `.send(` 호출 0건 | 코루틴 내 블로킹 HTTP 회귀 |

---

## 3. `WP-3-2` — 서버 `/v1` 동기화·파일 업로드 (`PEND-03`, `PEND-04`)

### 3.1 파일 목록

| 경로 | 구분 | 하는 일 |
| --- | --- | --- |
| `server/src/main/kotlin/desk/room/v1/V1SyncModels.kt` | 신규 | `BookDto`, `ItemDto`, `AttachmentDto`, `CollageStateDto`, `PlacementDto`, `SyncPushRequest`, `SyncPushResponse`, `SyncPullResponse`, `PresignRequest`, `PresignResponse` |
| `server/src/main/kotlin/desk/room/v1/V1SyncStore.kt` | 신규 | `v1_books`/`v1_items`/`v1_attachments`/`v1_collage_states`/`v1_sync_seq` DDL, `push()`(LWW + placement 병합 + `isDefault` 1권 규칙 + conflicts), `pull()`(cursor, 500행 제한) |
| `server/src/main/kotlin/desk/room/v1/V1ObjectStorage.kt` | 신규 | `ObjectStorage` 인터페이스 + `LocalSignedObjectStorage`(HMAC-SHA256 10분 만료 업로드/다운로드 토큰, `users/{userId}/{purpose}/{id}.{ext}` 격리, `mimeType`/`bytes` 재검증, 크기 초과 시 임시 파일 정리) |
| `server/src/main/kotlin/desk/room/Application.kt` | 수정 | `POST /v1/sync/push`, `GET /v1/sync/pull`, `POST /v1/uploads/presign`, `PUT /v1/uploads/direct/{token}`, `GET /v1/files/{remoteKey...}`, `GET /v1/files/direct/{token}` 라우트 등록 |
| `server/src/test/kotlin/desk/room/V1SyncTest.kt` | 신규 | `S-11`~`S-16`: push/pull 왕복, LWW 충돌(구형 거부→`conflicts` 반환), `CollageState` placement 병합 + `removedAt`, `isDefault` 중복 강등, 500행 커서 페이지네이션, 사용자 A↔B 격리 |
| `server/src/test/kotlin/desk/room/V1UploadTest.kt` | 신규 | `S-17`~`S-20`: presign→직접 업로드→`GET /v1/files/{remoteKey}` 302 다운로드, MIME/용량 서버 재검증(20MB/50MB/200MB 초과 `413 payload_too_large`), 만료 토큰 `401`, 타인 `remoteKey` 접근 `403 forbidden` |

### 3.2 DB 스키마 (`v1_books`, `v1_items`, `v1_attachments`, `v1_collage_states`)

```sql
CREATE SEQUENCE IF NOT EXISTS v1_sync_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS v1_books (
    user_id VARCHAR(64) NOT NULL,
    id VARCHAR(64) NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    deleted_at BIGINT,
    seq BIGINT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS idx_v1_books_seq ON v1_books (user_id, seq);

CREATE TABLE IF NOT EXISTS v1_items (
    user_id VARCHAR(64) NOT NULL,
    id VARCHAR(64) NOT NULL,
    book_id VARCHAR(64) NOT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    deleted_at BIGINT,
    seq BIGINT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS idx_v1_items_seq ON v1_items (user_id, seq);

CREATE TABLE IF NOT EXISTS v1_attachments (
    user_id VARCHAR(64) NOT NULL,
    id VARCHAR(64) NOT NULL,
    item_id VARCHAR(64) NOT NULL,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    deleted_at BIGINT,
    seq BIGINT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS idx_v1_attachments_seq ON v1_attachments (user_id, seq);

CREATE TABLE IF NOT EXISTS v1_collage_states (
    user_id VARCHAR(64) NOT NULL,
    book_id VARCHAR(64) NOT NULL,
    last_cycle_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    deleted_at BIGINT,
    seq BIGINT NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (user_id, book_id)
);
CREATE INDEX IF NOT EXISTS idx_v1_collage_seq ON v1_collage_states (user_id, seq);
```

### 3.3 API 계약 및 병합 규칙

| 메서드·경로 | 인증 | 요청 | 성공 응답 | 실패 조건 → HTTP 상태 · `code` |
| --- | --- | --- | --- | --- |
| `POST /v1/sync/push` | 필수 | `{"books": BookDto[], "items": ItemDto[], "attachments": AttachmentDto[], "collageStates": CollageStateDto[]}` (배치 총 500행 이하) | `200 OK`: `{"applied": {"books": string[], "items": string[], "attachments": string[], "collageStates": string[]}, "conflicts": {"books": BookDto[], "items": ItemDto[], "attachments": AttachmentDto[], "collageStates": CollageStateDto[]}, "cursor": number}` | 500행 초과·필수 필드 누락·잘못된 enum → `400 validation_failed`; 미인증 → `401 unauthorized` |
| `GET /v1/sync/pull?cursor=` | 필수 | 쿼리 `cursor` (선택, 기본 `0`, 0 이상 정수) | `200 OK`: `{"books": BookDto[], "items": ItemDto[], "attachments": AttachmentDto[], "collageStates": CollageStateDto[], "nextCursor": number, "hasMore": boolean}` | `cursor` 음수·비정수 → `400 validation_failed`; 미인증 → `401 unauthorized` |
| `POST /v1/uploads/presign` | 필수 | `{"purpose": "attachment"\|"thumbnail"\|"cover", "mimeType": string, "bytes": number}` | `200 OK`: `{"uploadUrl": string, "remoteKey": string, "expiresAt": number}` (유효 10분, `remoteKey = users/{userId}/{purpose}/{uuidv7}.{ext}`) | 허용 외 `purpose`·`mimeType`(`image/*`, `video/*`, `audio/*`, `cover`/`thumbnail`은 `image/*`만)·`bytes <= 0` → `400 validation_failed`; 크기 초과(image 20MB, audio 50MB, video 200MB, thumbnail 5MB, cover 20MB) → `413 payload_too_large` |
| `PUT /v1/uploads/direct/{token}` | 토큰 | 바이너리 바디 (`Content-Type` 일치) | `204 No Content` | 토큰 위변조·만료 → `401 unauthorized`; 실제 바이트 > 서명된 `bytes` 상한 → `413 payload_too_large`(임시 파일 즉시 삭제); `Content-Type` 불일치 → `400 validation_failed` |
| `GET /v1/files/{remoteKey...}` | 필수 | 경로 `remoteKey` (`users/{ownerId}/...`) | `302 Found` (`Location: <서명된 다운로드 URL>`, 10분 만료, `Cache-Control: private, no-store`) | `remoteKey` 형식 오류·경로 이탈(`..`) → `400 validation_failed`; `ownerId != token.userId` → **`403 forbidden`**; 파일 없음 → `404 not_found` |
| `GET /v1/files/direct/{token}` | 토큰 | — | `200 OK` (원본 바이트, `Content-Type`, `Cache-Control: private, max-age=600`, `X-Content-Type-Options: nosniff`) | 토큰 위변조·만료 → `401 unauthorized`; 파일 없음 → `404 not_found` |

#### 동기화 병합 상세 규칙
1. **엔티티 LWW (`Book`, `Item`, `Attachment`):**
   - 서버 행 없음 → `INSERT` + 새 `seq`, `applied`에 `id` 추가.
   - 서버 행 있음 & `incoming.updatedAt > server.updatedAt` → `UPDATE` + 새 `seq`, `applied`에 `id` 추가. (입력의 nullable 필드가 `null`이어도 기존 값을 남기지 않고 `null`로 덮어쓴다 — `backend-kotlin.md` §6).
   - 서버 행 있음 & `incoming.updatedAt <= server.updatedAt` → 쓰기 생략, `conflicts`에 **서버 최신 행** 추가.
   - 로컬 전용 URI(`localUri`, `thumbnailLocalUri`, `coverLocalUri`)는 서버에 저장하지 않거나 `null`로 정규화한다(기기 간 경로 무의미).
2. **`CollageState` placement 단위 병합 (`A-08`, `PEND-03`):**
   - `PlacementDto`: `{itemId, pageSide, x, y, rotation, z, scale, placedAt, touchedAt, updatedAt, removedAt?: number | null}`.
   - 서버 `CollageState`와 수신 `CollageState`의 `placements`를 `itemId` 키로 합집합 병합: 같은 `itemId`는 `placement.updatedAt`이 더 큰 쪽을 채택한다(동률이면 서버 유지).
   - `lastCycleAt`은 `max(server.lastCycleAt, incoming.lastCycleAt)`, `updatedAt`은 `max(server.updatedAt, incoming.updatedAt)`로 갱신.
   - 병합 결과가 서버 기존 상태와 달라졌으면 `UPDATE` + 새 `seq`. 서버 쪽에 클라이언트보다 최신인 placement가 하나라도 있었으면 `conflicts.collageStates`에 병합된 최종 `CollageStateDto`를 담아 클라이언트가 즉시 반영하게 한다.
3. **기본 노트 `isDefault` 1권 규칙 (`PEND-04`):**
   - `push` 트랜잭션 내 `v1_books` 반영 후, 해당 `userId`의 활성(`deleted_at IS NULL`) `is_default = TRUE` 행이 2건 이상인지 검사한다.
   - 2건 이상이면 `created_at ASC, id ASC`로 첫 번째 1권만 `is_default = TRUE`로 유지하고, 나머지 노트는 `is_default = FALSE`, `updated_at = max(updated_at + 1, serverNow)`, 새 `seq`로 강등 갱신한다. 강등된 행은 `conflicts.books`에 포함해 클라이언트에 즉시 전파한다.
4. **커서 페이지네이션 (`pull`):**
   - 4개 테이블에서 `user_id = ? AND seq > cursor` 행을 `seq ASC`로 합쳐 최대 500행을 반환한다(501행 조회로 `hasMore` 판정). `nextCursor`는 반환된 마지막 행의 `seq`(행이 없으면 요청 `cursor`).

### 3.4 표적 테스트 (`WP-3-2`)

| ID | 대상 | 검증 내용 | 잡아야 할 버그 |
| --- | --- | --- | --- |
| S-11 | `V1SyncTest` | 기기 A push → 기기 B `pull(cursor=0)` 수신 → 기기 B 수정 push → 기기 A `pull(cursor=nextCursor)` 증분 수신 | 커서 누락·중복, 필드 직렬화 유실 |
| S-12 | `V1SyncTest` | 구형 `updatedAt` push → DB 무변경 + `conflicts`에 서버 최신 행 반환; 최신 `updatedAt` + `deletedAt` tombstone push → 삭제 전파 | 구형 쓰기가 최신 덮어씀, 삭제 미전파 |
| S-13 | `V1SyncTest` | `CollageState` 병합: 기기 A가 조각 1 이동, 기기 B가 조각 2 이동·조각 3 `removedAt` 설정 → 병합 결과에 세 변경 모두 반영 | 전체 덮어쓰기로 타 기기 placement 유실 |
| S-14 | `V1SyncTest` | 서로 다른 두 기기의 `isDefault: true` 노트 2권 push → 가장 빠른 `createdAt` 1권만 `isDefault: true` 유지, 나머지 `isDefault: false` 강등 + `conflicts.books` 반환 | 계정당 기본 노트 2권 공존(`PEND-04`) |
| S-15 | `V1SyncTest` | 505행 push 후 `pull(cursor=0)` → 500행 + `hasMore=true` → `pull(nextCursor)` → 5행 + `hasMore=false` | 500행 페이지 경계 누락·무한 루프 |
| S-16 | `V1SyncTest` | 사용자 A 데이터 push 후 사용자 B 토큰으로 `pull` → 0건; 사용자 B가 A의 `id`로 push해도 A의 행 무변경 | 교차 사용자 데이터 오염(`H-ARCH-02`) |
| S-17 | `V1UploadTest` | `presign` → `PUT /v1/uploads/direct/{token}` → `GET /v1/files/{remoteKey}` `302` → 다운로드 바이트·`Content-Type` 일치 | 업로드/다운로드 파이프라인 불일치 |
| S-18 | `V1UploadTest` | `presign` 시 `application/pdf` 거부(`400`), 이미지 20MB+1B 거부(`413`); 서명된 바이트보다 큰 바디 `PUT` 거부(`413`) + 디스크 파일 0건 | 서버 측 MIME/용량 재검증 누락, 고아 파일 |
| S-19 | `V1UploadTest` | 사용자 A가 올린 `remoteKey`를 사용자 B 토큰으로 `GET /v1/files/{remoteKey}` → `403 forbidden` (404 아님); 경로 이탈 `../` → `400` | 타인 파일 접근·존재 여부 노출(`H-ARCH-02`) |
| S-20 | `V1UploadTest` | 만료된 업로드/다운로드 토큰 사용 → `401 unauthorized` | 10분 만료 미적용 |

---

## 4. `WP-3-3` — 클라이언트 동기화 엔진·링크 썸네일·로컬 보호 (`DEF-009`, `DEF-012`, 미푸시 tombstone)

### 4.1 파일 목록

| 경로 | 구분 | 하는 일 |
| --- | --- | --- |
| `app/src/data/notes.ts` | 수정 | **DEF-012** `updateEditorItem` `deps.now()` 호출 경계 이동; **DEF-009** `LocalDb.requestPersist(): Promise<boolean \| null>` 및 `NotesSnapshot.persistDenied`; **미푸시 tombstone 보호** `decidePurge` 개정; `applyLinkPreview`, `applyRemoteChanges`, `markAttachmentUpload`, `collectDirtyEntities`, `exportAllData`, `dismissStorageNotice` 추가 |
| `app/src/data/localDb.web.ts` | 수정 | `requestPersist()`가 `Promise<boolean \| null>` 반환(미지원 브라우저는 `null`, 거부 시 `false`, 허용 시 `true`); `files` 전체 읽기(`readAllFiles` 또는 `exportAll`) 지원 |
| `app/src/data/localDb.ts` | 수정 | 모바일 stub `requestPersist: () => Promise.resolve(null)` 시그니처 동기화 |
| `app/src/data/v1Client.ts` | 신규 | `/v1/*` 전용 HTTP 클라이언트(`register`, `login`, `refresh`, `logout`, `linkPreview`, `syncPush`, `syncPull`, `presignUpload`, `uploadBinary`, `fileDownloadUrl`), 공통 에러 `V1ApiError`, 401 시 `refresh` 1회 자동 재시도, `AbortSignal` 전달 |
| `app/src/data/syncEngine.ts` | 신규 | 양방향 동기화 스케줄러(변경 후 5초 디바운스 푸시, 60초·포커스 풀, 첫 로그인 전체 푸시 `FR-SYN-06`), 파일 업로드 큐(지수 백오프 2s→4s→8s→30s, 최대 5회 `FR-SYN-05`), 링크 미리보기 비동기 수집(`FR-THM-05`, `thumbnailSource=user`/`typeLocked` 보호), 인증 세션 상태(`useSyncStatus`) |
| `app/src/data/notes.test.ts` | 수정 | `U-50`~`U-54`: DEF-012 시계 경계, DEF-009 `persist()` 거부→`persistDenied`, 미푸시 tombstone 30일 정리 보호, `applyRemoteChanges` LWW·`isDefault` 강등, `applyLinkPreview` `user` 썸네일 보호 |
| `app/src/data/syncEngine.test.ts` | 신규 | `U-55`~`U-60`: 5초 디바운스 푸시, 60초/포커스 풀, 첫 로그인 전체 업로드(중복 없음), 업로드 지수 백오프, 401→refresh 1회 재시도, 로그아웃 시 진행 중 응답 폐기(`sessionSeq`) |

### 4.2 핵심 계약 및 시그니처 변경

#### 1) DEF-012 — `updateEditorItem` 시계 호출 경계
- `app/src/data/notes.ts:673`의 `const now = deps.now();`를 `db.transact(...)` 호출 직전으로 이동한다(다른 12개 메서드와 동일). `decide` 콜백 내부에서 `deps.now()` 호출 0건.

#### 2) DEF-009 — `requestPersist()` 반환 및 `persistDenied` 상태
```ts
// app/src/data/notes.ts
export interface LocalDb {
  // ...기존 유지...
  requestPersist(): Promise<boolean | null>; // true: 허용, false: 거부, null: API 미지원/예외
}
export interface NotesSnapshot {
  // ...기존 필드 유지...
  persistDenied: boolean;           // persist()가 false를 반환했으면 true
  storageNoticeDismissed: boolean;  // meta.storageNoticeDismissed 값
}
```
- `askPersist()`는 첫 쓰기 커밋 뒤 `db.requestPersist()`를 1회 호출한다. 반환값이 `false`이면 `snapshot.persistDenied = true`로 갱신하고 `emit()`한다(쓰기 성공 여부에 영향 없음, `meta`에 저장하지 않고 세션마다 재평가).

#### 3) 미푸시 tombstone 정리 금지 (`decidePurge` 개정)
```ts
// app/src/data/notes.ts
export interface PurgeOptions {
  /** 서버에 아직 푸시되지 않은 엔티티 ID 집합(로그인 계정 기준). 여기 속한 삭제 행은 30일이 지나도 물리 삭제하지 않는다. */
  protectedIds?: { books?: ReadonlySet<string>; items?: ReadonlySet<string>; attachments?: ReadonlySet<string> };
}
export function decidePurge(
  got: Pick<TxGot, 'books' | 'items' | 'attachments'> & { fileKeys?: string[] },
  now: number,
  options?: PurgeOptions,
): { rows: Required<RowDeletes>; files: string[]; counts: PurgeCounts }
```
- `meta.syncDirty` (객체 `{ books: string[], items: string[], attachments: string[] }`)에 로컬 쓰기·삭제가 일어날 때마다 해당 ID를 기록한다(비로그인 상태에서는 로그인 전까지 누적되고, 첫 로그인 전체 푸시 완료 시 비워진다).
- `purgeExpired()`는 `meta: ['syncDirty', 'syncUserId']`를 함께 읽는다.
- **보호 조건:** `syncUserId != null`(동기화 계정 연결 중)이면서 `syncDirty`에 남아 있는 ID는 `protectedIds`로 넘겨 `expired()` 판정에서 제외한다. 해당 행이 참조하는 blob도 `referenced`에 남아 함께 보호된다. (비로그인 순수 로컬 사용자는 기존 30일 정리 그대로 동작).

#### 4) `NotesRepo` 추가 메서드
```ts
// app/src/data/notes.ts — NotesRepo 확장
applyLinkPreview(itemId: string, sourceUrl: string, preview: {
  type: ItemType;
  title: string | null;
  description: string | null;
  siteName: string | null;
  imageUrl: string | null;
  thumbnailBlob?: Blob | null;
  thumbnailSource?: 'og' | 'oembed';
}): Promise<boolean>;
collectDirty(all?: boolean): Promise<{ books: Book[]; items: Item[]; attachments: Attachment[] }>;
markSynced(applied: { books: string[]; items: string[]; attachments: string[] }, cursor: number, syncedAt: number): Promise<void>;
applyRemoteChanges(changes: { books: Book[]; items: Item[]; attachments: Attachment[] }, cursor: number, syncedAt: number): Promise<void>;
markAttachmentUpload(attachmentId: string, state: Attachment['uploadState'], remoteKey?: string | null): Promise<void>;
dismissStorageNotice(): Promise<void>;
exportAllData(): Promise<{ books: Book[]; items: Item[]; attachments: Attachment[]; files: StoredFile[] }>;
```
- `applyLinkPreview`: 트랜잭션에서 `item`이 활성 상태이고 `item.sourceUrl === sourceUrl`일 때만 `linkMeta`를 갱신한다. `item.typeLocked === true`이면 `type` 변경 금지. `item.thumbnailSource === 'user'`이면 썸네일 교체 금지(`H-ARCH-08`).
- `applyRemoteChanges`: 단일 트랜잭션에서 행별 `updatedAt` 비교 후 최신 행만 반영하고, `defaultBookId`가 강등(`isDefault === false`)되었으면 활성 `isDefault === true` 노트로 `meta.defaultBookId`를 갱신한다. 커밋 뒤 `snapshot` 재계산·`emit()`.

#### 5) `SyncEngine` 동시성·취소 의사코드 (핵심 골격)
```ts
// app/src/data/syncEngine.ts (의사코드)
let sessionSeq = 0;
let inFlight: Promise<void> | null = null;
let rerunWanted = false;
let controller: AbortController | null = null;

async function syncOnce(reason: 'debounce' | 'focus' | 'interval' | 'manual' | 'first-login') {
  if (!auth.user) return;
  if (inFlight) { rerunWanted = true; return inFlight; }
  const mySeq = sessionSeq;
  controller = new AbortController();
  inFlight = (async () => {
    try {
      const dirty = await repo.collectDirty(reason === 'first-login');
      if (dirty.books.length + dirty.items.length + dirty.attachments.length > 0) {
        const res = await client.syncPush(dirty, controller.signal);
        if (mySeq !== sessionSeq) return; // 로그아웃/계정 전환 후 늦은 응답 폐기
        await repo.markSynced(res.applied, res.cursor, now());
        if (hasAny(res.conflicts)) await repo.applyRemoteChanges(res.conflicts, res.cursor, now());
      }
      let cursor = await getCursor();
      let hasMore = true;
      while (hasMore) {
        const pulled = await client.syncPull(cursor, controller.signal);
        if (mySeq !== sessionSeq) return;
        await repo.applyRemoteChanges(pulled, pulled.nextCursor, now());
        cursor = pulled.nextCursor;
        hasMore = pulled.hasMore;
      }
      enqueuePendingUploads(mySeq);
    } finally {
      inFlight = null;
      if (rerunWanted && mySeq === sessionSeq) { rerunWanted = false; void syncOnce('debounce'); }
    }
  })();
  return inFlight;
}
```

### 4.3 표적 테스트 (`WP-3-3`)

| ID | 대상 | 검증 내용 | 잡아야 할 버그 |
| --- | --- | --- | --- |
| U-50 | `notes.test.ts` | `updateEditorItem` 실행 시 `db.transact` 콜백 진입 전에 `deps.now()`가 이미 호출됨(주입 시계 호출 시점 단언) | DEF-012 시계 호출 경계 회귀 |
| U-51 | `notes.test.ts` | `requestPersist()`가 `false` 반환 → `snapshot.persistDenied === true`; `true`/`null` → `false` | DEF-009 거부 상태 누락 |
| U-52 | `notes.test.ts` | 30일 지난 삭제 행이 `syncDirty`(로그인 상태)에 있으면 `decidePurge`·`purgeExpired`에서 행·blob 모두 유지; 푸시 완료 후에는 정상 삭제 | 미푸시 tombstone 조기 물리 삭제 |
| U-53 | `notes.test.ts` | `applyRemoteChanges` LWW(구형 무시·최신 반영·`isDefault` 강등 시 `defaultBookId` 갱신) | 원격 병합 시 로컬 최신 덮어씀·기본 노트 포인터 깨짐 |
| U-54 | `notes.test.ts` | `applyLinkPreview`: `thumbnailSource='user'`·`typeLocked=true` 보존, 다른 URL로 바뀐 메모에는 쓰기 0 | 자동 미리보기가 사용자 지정 썸네일/유형 덮어씀(`H-ARCH-08`) |
| U-55 | `syncEngine.test.ts` | 로컬 변경 후 5초 디바운스 푸시, 60초 주기·포커스 풀 동작(가짜 타이머) | 타이머 중복·미실행 |
| U-56 | `syncEngine.test.ts` | 첫 로그인 시 기존 로컬 데이터 전체 푸시 + 재동기화 시 중복 행 0 | `FR-SYN-06` 누락·중복 생성 |
| U-57 | `syncEngine.test.ts` | 첨부 업로드 실패 시 지수 백오프(2s→4s→8s) 재시도, 성공 시 `uploadState='uploaded'` + `remoteKey` 기록 | 무한 즉시 재시도 폭주 |
| U-58 | `syncEngine.test.ts` | API `401` 수신 시 `refresh` 1회 호출 후 원 요청 재시도; `refresh`도 실패 시 로그아웃 상태로 전환 | 401 무한 루프 |
| U-59 | `syncEngine.test.ts` | 푸시/풀 진행 중 `logout()` 호출 → `AbortController.abort()` + 늦게 도착한 응답이 로컬 DB에 쓰이지 않음 | 로그아웃 후 이전 계정 데이터 오염 |
| U-60 | `syncEngine.test.ts` | 링크 아이템 저장 후 `GET /v1/link-preview` 호출 → OG 메타 적용; 오프라인/실패 시 절차적 썸네일 유지 | 링크 미리보기 실패 시 에러 크래시 |

---

## 5. `WP-3-4` — 클라이언트 화면 (`S-06` 설정 · `S-07` 로그인 · `/capture` 북마클릿 · ZIP 내보내기 · 저장소 안내)

### 5.1 파일 목록

| 경로 | 구분 | 하는 일 |
| --- | --- | --- |
| `app/src/data/exportZip.ts` | 신규 | 순수 TypeScript STORE(비압축) ZIP 빌더(`buildBackupZip`, CRC32 + Local/Central Header + EOCD, 외부 라이브러리 0개, 동적 import 대상) |
| `app/src/app/settings.web.tsx` | 신규 | **S-06 설정 화면** (`‹ 설정` 한 줄 헤더, 계정·로그인 이동/로그아웃, 동기화 상태·마지막 동기화 시각·대기 건수·`지금 동기화`, 움직임 줄이기 토글, 데이터 내보내기 ZIP, 북마클릿 드래그 링크) |
| `app/src/app/login.web.tsx` | 신규 | **S-07 로그인·회원가입 화면** (`‹ 로그인` 헤더, 이메일·비밀번호 입력, 로그인/가입 전환, 에러 안내, 성공 시 첫 동기화 시작 후 복귀) |
| `app/src/app/capture.web.tsx` | 신규 | **`FR-CAP-09` 북마클릿 수신 화면** (`/capture?url=&title=`: URL/제목 저장 → `저장했어요` 확인 표시 → 1.2초 뒤 `window.close()` 시도 + 실패 시 `홈으로 가기` 링크) |
| `app/src/features/settings/settings.module.css` | 신규 | S-06·S-07·`/capture` 공용 스타일(`tokens.css` 변수만 사용, DR-2 곡률, 44px 터치, 480px 중앙 정렬) |
| `app/src/app/index.web.tsx` & `app/src/app/_layout.tsx` | 수정 | 홈 `#homeMenu`에 `설정`(`/settings`) 항목 추가; 비로그인 시 `(items.length >= 20 \|\| persistDenied) && !storageNoticeDismissed` 조건으로 `#storageNotice` 1회 안내 배너 표시(**DEF-009**, `FR-SYN-07`); `_layout.tsx` 레거시 라우트 조정(`Q-27` 결과 반영) |
| `app/src/data/exportZip.test.ts` | 신규 | `U-61`~`U-62`: ZIP 시그니처(`PK\x03\x04`/`PK\x05\x06`)·CRC32·JSON/미디어 엔트리 무결성 검증 |
| `app/test/e2e/layout/sync-settings.spec.js` | 신규 | `E-54`~`E-62`: S-06/S-07 배치(4폭+다크 G0~G8·44px), 회원가입→로그인→두 브라우저 컨텍스트 양방향 동기화, 링크 저장→OG 미리보기, `persist()` 거부 조기 안내(**DEF-009**) & 20개 안내, `/capture` 북마클릿 저장, ZIP 다운로드, `W1-04` 초기 번들 ≤500KB 유지 |

### 5.2 화면 계약 (DOM ID · 문구 · 상태 · 에러)

#### S-01 저장소 보호 안내 배너 (`FR-SYN-07`, **DEF-009**)
- **표시 조건:** `!sync.user && !snapshot.storageNoticeDismissed && (snapshot.persistDenied || snapshot.items.length >= 20)`
- **DOM:** `<aside id="storageNotice" role="status" data-align-group="pane:left,right">`
  - 문구 (`persistDenied === true`일 때): `브라우저가 영구 저장을 허용하지 않아 데이터가 지워질 수 있어요. 로그인해 동기화하거나 백업해 두세요.`
  - 문구 (20개 도달일 때): `브라우저가 로컬 데이터를 지울 수 있어요. 로그인해 동기화하거나 설정에서 백업해 두세요.`
  - 행동 버튼: `#storageNoticeAction` (`설정으로 가기` → `/settings`), `#storageNoticeDismiss` (`닫기` → `notes.dismissStorageNotice()`, 이후 재표시 안 함).

#### S-06 설정 (`/settings`)
- **헤더 (`head:center-y`):** `‹` 뒤로(`#settingsBack`, 44×44) + `<h1>설정</h1>` (상자·필 없음, `frontend-ux.md` §3-4).
- **섹션 목록 (단일 열, 최대 폭 480px 중앙):**
  1. **계정**: 비로그인 시 `로그인하면 여러 기기에서 노트를 맞출 수 있어요.` + `#settingsLogin` (`로그인` → `/login`). 로그인 시 이메일 표시 + `#settingsLogout` (`로그아웃`).
  2. **동기화**: 로그인 시 `마지막 동기화: <시각 또는 아직 없음>`, `대기 중인 변경: <N>건`, `#settingsSyncNow` (`지금 동기화`, 진행 중 `aria-busy="true"`·`동기화하는 중…`), 오류 시 `#settingsSyncError` (`role="alert"`).
  3. **화면**: `움직임 줄이기` 체크 스위치 `#settingsReduceMotion` (기본값 `prefers-reduced-motion: reduce`, `meta.reduceMotion` 저장).
  4. **데이터**: `#settingsExport` (`데이터 내보내기 (ZIP)`, 클릭 시 `exportZip.ts` 동적 import → `dontcleanmydesk-backup-YYYYMMDD.zip` 다운로드: `data.json` + `files/<key>`).
  5. **웹 수집 (북마클릿)**: 드래그 가능한 `<a>` 링크 `#settingsBookmarklet` (`+ 내 노트에 저장`, `href="javascript:(()=>{window.open('<origin>/capture?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title),'_blank','width=420,height=320')})()"`).

#### S-07 로그인 (`/login`)
- **헤더 (`head:center-y`):** `‹` 뒤로(`#loginBack`, 44×44) + `<h1>로그인</h1>` (가입 모드 시 `계정 만들기`).
- **폼 (`#loginForm`):**
  - `#loginEmail` (`type="email"`, `autoComplete="email"`, 필수)
  - `#loginPassword` (`type="password"`, `autoComplete="current-password"` / 가입 시 `"new-password"`, 최소 8자)
  - `#loginSubmit` (제출 버튼, 처리 중 `aria-busy="true"`)
  - `#loginModeToggle` (`계정이 없으신가요? 만들기` ↔ `이미 계정이 있어요. 로그인`)
  - `#loginError` (`role="alert"`)
- **에러 문구 표:**
  - `401 unauthorized` → `이메일 또는 비밀번호가 맞지 않아요.`
  - `409 validation_failed` → `이미 사용 중인 이메일이에요.`
  - `400 validation_failed` → `이메일 형식과 비밀번호(8자 이상)를 확인해 주세요.`
  - 네트워크/5xx → `서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.`

#### `/capture` 북마클릿 (`FR-CAP-09`)
- 진입 시 쿼리 `url` 검증(`http:`/`https:`만 허용). 유효하면 기본 노트에 저장(제목이 있으면 `title` 설정 + `sourceUrl`·`content=url`), 성공 시 `#captureStatus`에 `저장했어요.` 표시 후 1.2초 뒤 `window.close()` 시도 + `홈으로 가기` 링크 제공.
- 유효하지 않은 URL이면 저장하지 않고 `저장할 수 있는 링크가 아니에요.` 안내.

#### 배치 약속 (`프론트_정렬규격.md` §1)
- 320·390·768·1150·1280px 모두 단일 열(최대 폭 480px 중앙 정렬), 헤더 `head:center-y`, 섹션 내부 버튼/입력 `settings-card:left,right`, 모든 인터랙티브 버튼 ≥44×44px, `DESIGN.md` 토큰만 사용.

### 5.3 표적 테스트 (`WP-3-4`)

| ID | 대상 | 검증 내용 | 잡아야 할 버그 |
| --- | --- | --- | --- |
| U-61 | `exportZip.test.ts` | `buildBackupZip`이 유효한 ZIP(PK 헤더·CRC32·EOCD)을 생성하고 `data.json`과 바이너리 파일 바이트가 원본과 100% 일치 | ZIP 포맷 오류·한글 파일명 인코딩 깨짐 |
| U-62 | `exportZip.test.ts` | 0건/대용량 버퍼 입력 시 정상 종료, 빈 파일 포함 무결성 | 빈 배열 예외·오프셋 누적 오류 |
| E-54 | `sync-settings.spec.js` | 브라우저 컨텍스트 A에서 가입·로그인 후 노트/메모 생성 → 컨텍스트 B에서 같은 계정 로그인 → A의 노트·메모 표시, B에서 수정 → A에 반영 | 양방향 동기화 end-to-end 단절 |
| E-55 | `sync-settings.spec.js` | 링크 저장 시 `/v1/link-preview` 응답의 OG 제목·이미지가 카드에 반영; 차단 사이트(실패 폴백)는 절차적 썸네일 유지 | 링크 미리보기 UI 미연결·폴백 깨짐 |
| E-56 | `sync-settings.spec.js` | `navigator.storage.persist`를 `false`로 주입 → 첫 메모 1건 저장 직후 `#storageNotice` 조기 노출(**DEF-009**) → 닫기 후 새로고침해도 미노출 | DEF-009 조기 안내 미동작·닫기 미저장 |
| E-57 | `sync-settings.spec.js` | `persist()` `true` 환경에서 비로그인 메모 19건 미노출 → 20건 저장 시 `#storageNotice` 1회 노출 | `FR-SYN-07` 20개 임계값 오류 |
| E-58 | `sync-settings.spec.js` | `/capture?url=https://example.com&title=테스트` 진입 → 저장 확인 → 홈 목록에 표시 | `FR-CAP-09` 북마클릿 저장 실패 |
| E-59 | `sync-settings.spec.js` | S-06 `데이터 내보내기 (ZIP)` 클릭 → `.zip` 파일 다운로드 및 `PK` 헤더 확인 | `FR-SYN-08` 내보내기 실패 |
| E-60 | `sync-settings.spec.js` | S-06·S-07 320/390/768/1150/1280px + 390 다크 G0~G8·44px 터치 통과 | 레이아웃 넘침·터치 영역 미달 |
| E-61 | `sync-settings.spec.js` | 홈 초기 JS gzip ≤ 500KB (`W1-04` 유지, `exportZip.ts` 동적 로딩 확인) | 초기 번들 용량 회귀(`NFR-02`) |
| E-62 | `sync-settings.spec.js` | 비로그인 상태에서 S-06 진입 → 로그인 링크 노출, 로그인 없이 로컬 기능 전체 정상 동작(`A-04`) | 비로그인 진입 차단 |

---

## 6. 메뉴얼 변경 요약 및 프로젝트 불변식 대조

### 6.1 승인 대상 메뉴얼 변경 요약
- **DB 스키마(신규):** `v1_users`, `v1_refresh_tokens`, `v1_books`, `v1_items`, `v1_attachments`, `v1_collage_states`, `v1_sync_seq` (기존 레거시 테이블 무변경).
- **서버 API(신규):** `POST /v1/auth/register`, `POST /v1/auth/login`, `POST /v1/auth/refresh`, `POST /v1/auth/logout`, `GET /v1/link-preview`, `POST /v1/sync/push`, `GET /v1/sync/pull`, `POST /v1/uploads/presign`, `PUT /v1/uploads/direct/{token}`, `GET /v1/files/{remoteKey...}`, `GET /v1/files/direct/{token}` (기존 `/api/*` 무변경).
- **클라이언트 시그니처:** `LocalDb.requestPersist(): Promise<boolean | null>`, `NotesSnapshot.persistDenied`·`storageNoticeDismissed`, `NotesRepo` 7개 메서드 추가, `decidePurge` 3번째 선택 인자 `options?: PurgeOptions`, `Placement.removedAt?: number | null`.
- **라우트:** `/settings` (`Q-27`), `/login`, `/capture`.

### 6.2 프로젝트 불변식 (`H-ARCH-01`~`12`) 대조
- `01·03`: `SafeHttp` 비동기화(`sendAsync().await()`), `CancellationException` 재던지기, 트랜잭션 밖 외부 HTTP/파일 I/O.
- `02·10`: JWT `sub`에서만 `userId` 추출, `remoteKey` `users/{userId}/…` 403 격리, 번들 비밀 키 0, 사용자 A↔B 교차 테스트(`S-16`, `S-19`).
- `04`: `/v1` 공통 에러 7종 엄수, `/api/*` 호환 유지, 404 우선순위.
- `05`: S-06·S-07 `tokens.css` 전용, 44px 터치, 4.5:1 대비, 헤더 한 줄(`‹ 설정`).
- `06`: `syncEngine.ts`·`v1Client.ts`·`exportZip.ts`에 `window`/`document`/`navigator` 직접 참조 금지(포커스/온라인 이벤트는 플랫폼 훅 또는 주입 콜백으로 분리).
- `07`: `exportZip.ts` 동적 import로 홈 초기 JS gzip ≤500KB 유지.
- `08`: 소프트 삭제(`deletedAt`), `thumbnailSource=user`·`typeLocked` 보존, 미푸시 tombstone 30일 정리 보호.
- `09`: `updateEditorItem` 시계 호출 경계 통일(DEF-012), `decidePurge` 순수성 유지.
- `11`: `http`/`https`만, 매 리다이렉트 사설/루프백/링크로컬/IPv4-mapped IPv6 차단, 5초·2MB 상한.
- `12`: 핵심 식별자 고정, 비목표(소셜·공유 피드·AI 분류·폴더 중첩) 추가 없음.

---

## 7. 사용자 결정 필요 항목 (`Q-25` ~ `Q-31`)

(확정 완료: Q-30=B, 나머지 A) 아래 7건을 확정해 주시면 `개발산출물/진행_WP-3.md` 생성 및 `WP-3-1` 구현부터 순차 착수합니다.

| ID | 결정 항목 | 추천안 (A) | 대안 (B) |
| --- | --- | --- | --- |
| **Q-25** | WP-3 Step 분할 (`계획/상용_서비스_계획.md` 갱신 포함) | **(A) 4 Step 분할** (`WP-3-1` 서버 인증·링크미리보기 → `WP-3-2` 서버 동기화·업로드 → `WP-3-3` 클라이언트 엔진·DEF-009/012·tombstone → `WP-3-4` 클라이언트 S-06/S-07/북마클릿/ZIP). 각 Step 6~8파일·560~700줄로 §1.2 상한 준수. | (B) 3 Step 유지하되 북마클릿(`/capture`)·ZIP 내보내기를 후속 대기로 분리. |
| **Q-26** | 로그인 수단 (`Q-03`) 및 회원가입 API | **(A) 이메일 + 비밀번호** (`POST /v1/auth/register` 추가, PBKDF2-HMAC-SHA256, 중복 이메일 `409 validation_failed`). 외부 SMTP/OAuth 없이 로컬·CI 완전 검증 가능. | (B) 매직 링크 또는 Google/Apple OAuth 도입(외부 계정·환경 설정 선행 필요). |
| **Q-27** | 레거시 `/settings`와 새 S-06 경로 충돌 (`_layout.tsx:11`) | **(A) 새 S-06을 `/settings`에 배치**하고 기존 레거시 설정은 `/legacy-settings`로 이동(레거시 `/legacy` 내부 링크만 갱신). 요구사항 §8 구조와 일치. | (B) 레거시 `/settings`를 그대로 두고 새 S-06을 `/account`로 분리. |
| **Q-28** | `PEND-03`(`removedAt`) 및 `PEND-04`(`isDefault` 1권 병합) | **(A) 둘 다 WP-3 동기화 계약에 반영**: `Placement.removedAt` 추가(삭제된 조각 부활 방지) + `isDefault: true` 중복 시 가장 빠른 `createdAt` 1권만 유지하고 나머지 일반 노트로 강등(데이터 손실 0). | (B) `PEND-03`은 WP-4로 미루고 `PEND-04`만 반영. |
| **Q-29** | 로컬/개발 환경 오브젝트 스토리지 방식 | **(A) `ObjectStorage` 인터페이스 + `LocalSignedObjectStorage`**(HMAC-SHA256 10분 만료 토큰으로 `PUT /v1/uploads/direct/{token}`·`GET /v1/files/direct/{token}` 처리). 운영 S3/R2는 추후 어댑터 교체. | (B) `docker-compose.yml`에 MinIO 컨테이너와 AWS SDK 의존성 추가. |
| **Q-30** | S-06·S-07 HTML 시안 선행 여부 (`CLAUDE.md` 시안 규칙) | **(A) `WP-3-1`~`3-3`은 UI가 없으므로 즉시 진행하고, `WP-3-4` 착수 전에만 S-06·S-07 간이 HTML 시안을 제시**해 확정. | (B) 표준 설정 목록·이메일 로그인 폼이므로 별도 HTML 시안 없이 `DESIGN.md` 기준으로 바로 로컬 구현 후 확인. |
| **Q-31** | 웹 클라이언트 JWT Refresh Token 저장 방식 | **(A) Access Token 메모리 보관 + Refresh Token `HttpOnly; SameSite=Lax` 쿠키**(CORS `allowCredentials=true` + 명시적 origin). 모바일(WP-7)을 위해 `/v1/auth/refresh`는 바디 `{refreshToken}`도 겸용. | (B) 웹에서도 `IndexedDB meta`에 `refreshToken` 저장(CORS 단순화, XSS 노출 위험 존재). |
