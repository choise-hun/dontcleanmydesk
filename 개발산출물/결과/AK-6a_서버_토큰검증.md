# AK-6a 서버를 Supabase 토큰 검증으로 전환 — 결과

- 2026-12-26, macOS, Claude. 기준 `main` `0122306`, 브랜치 `step/AK-6a`.
- 명세: `choise-hun/auth-kit`의 `AK-6_구현명세.md` §3·§4·§8(6a)·§9(T1~T8)
- **AK-6b를 머지할 때까지 `main`의 로그인과 동기화는 동작하지 않는다.** 앱은 아직 없어진 `/v1/auth`를 부른다. 미배포라 사용자 영향은 없다.

## 1. 바뀐 것

| 영역 | 내용 |
| --- | --- |
| 토큰 검증 | `auth-kit-jvm` `0.1.0`으로 검증만 한다. jar는 GitHub Release에서 받고 SHA-256을 대조한다(`server/gradle/verification-metadata.xml`) |
| 계정 | 새 표 `v1_accounts`(이메일 없음). 첫 요청에서 행을 만들고 `deleted_at`이 있으면 401이다 |
| push 잠금 | 잠그는 행을 `v1_users`에서 `v1_accounts`로 바꿨다 |
| 없앤 것 | `/v1/auth/*`(이제 404), 비밀번호·refresh 토큰·HS256 코드, `dcmd_refresh` 쿠키, CORS `allowCredentials`, `COOKIE_SECURE` |
| 환경변수 | `SUPABASE_URL` 추가. `JWT_SECRET`은 `FILE_SIGNING_SECRET`으로 이름을 바꿨다(파일 주소 서명 전용) |

기존 DB의 `v1_users`와 `v1_refresh_tokens`는 지우지 않는다. 새로 만드는 코드만 없앴다. 앱(`app/`) 코드와 Kotlin·Ktor 버전은 바꾸지 않았다.

## 2. 검증

| ID | 결과 | 확인한 것 |
| --- | --- | --- |
| T1 | 통과 | 발급자만, 키만, 둘 다 다른 토큰이 push·pull·presign·files에서 401. 링크 미리보기는 비로그인 한도(분당 10회)를 쓴다 |
| T2 | 통과 | 토큰 없음, 변조, `alg: none`, 만료, 익명, 옛 HS256 등 14가지가 같은 401 본문 |
| T3 | 통과(H2, PostgreSQL 17) | 새 계정 10개에 각 16개 동시 요청. 모두 200이고 행은 하나 |
| T4 | 통과(H2, PostgreSQL 17) | 막은 계정은 새 토큰으로도 401이고 행이 그대로다 |
| T5 | 통과(H2, PostgreSQL 17) | 기존 `S-14`, 잠금 대기, 동시 push 24건을 커서로 따라 읽어 빠짐없음 |
| T6 | 통과 | 기존 `S-16`(H2, PostgreSQL 17), `S-19`(H2) |
| T7 | 통과 | `/v1/auth/*` 404. `SUPABASE_URL`이 없으면 경고 후 켜지고 인증 경로만 401. 31바이트 비밀값은 켜지지 않음 |
| T8 | 통과 | 실제 HTTP 키 조회를 거친 요청에서 토큰·이메일·비밀값이 응답과 로그에 없음. CI 결과는 PR에 있다 |

- 서버 전체 시험: H2 38개 통과(`./gradlew build`). PostgreSQL 17은 인증·동기화 18개 통과.
- **시험이 결함을 잡는지:** 잠금, `ON CONFLICT`, `deleted_at` 확인을 함께 뺀 사본에서 T3·T4·T5가 두 DB 모두 실패했다. 해시를 바꾸면 빌드가 실패한다.
- **실제 기동:** `installDist` 결과를 JDK 21로 켜서 `/health` 200, `/v1/auth/login` 404, `/v1/sync/pull` 401을 확인했다.
- PostgreSQL 시험은 `WP32_TEST_POSTGRES_URL`에 **빈 DB**를 넣어 돌린다. `S-12`가 행을 남겨 같은 DB에 두 번 돌리면 실패한다(전부터 있던 제약). CI는 H2만 돌린다.

## 3. 미검증

- 실제 Supabase 프로젝트의 토큰(AK-6d의 T20). 시험은 직접 만든 ES256 키로 했다.
- 앱과 연결한 로그인·동기화(AK-6b). 앱 검사와 E2E는 돌리지 않았다.
- 도커 이미지 빌드. 로컬 도커를 새로 빌드하지 않기로 했다. `Dockerfile`은 바꾸지 않았고, 이미지에 넣는 `installDist` 폴더에 kit jar가 있는 것까지 확인했다.
- 회사 Windows PC의 프록시 뒤에서 kit을 받는 것.
