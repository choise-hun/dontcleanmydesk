# dontcleanmydesk

아이디어(글·사진·음악·영상·링크)를 3초 안에 노트에 끼워 넣고, 노트를 펼치면 조각들이 콜라주로 겹쳐 나타나 우연한 마주침을 주는 **아이디어 콜라주 노트 앱**.

로컬 우선(Local-First) 아키텍처로 서버 없이도 동작하며, 서버를 연결하면 계정 인증·링크 미리보기·양방향 동기화·파일 백업이 붙는다. 기획 및 설계 기준은 [`docs/requirements.md`](docs/requirements.md)(`P1`~`P8`)에 정의되어 있다.

```text
app/                Expo(React Native) + Expo Router — 웹·모바일 공용 클라이언트
server/             Kotlin(Ktor) — /v1 Supabase 토큰 검증, 링크 미리보기(SSRF 방어), LWW 동기화, 파일 저장소
docs/               요구사항 정의서(requirements.md) 및 UI 레퍼런스(references/)
계획/               상용 서비스 로드맵 및 단계별 계획(상용_서비스_계획.md)
개발산출물/         단계별 구현 명세·진행·결과·시안 문서
docker-compose.yml  server(8787) + web(8081) 컨테이너 실행 구성
.github/workflows/  GitHub Actions CI (app: typecheck·lint·test·export, server: gradle build)
```

## 실행

```bash
# 서버 (기본 포트 8787, 데이터는 server/data/)
cd server
./gradlew run            # Windows: gradlew.bat run

# 웹 앱 (개발 서버)
cd app
npm install              # 또는 npm ci
npm run web
```

Docker Compose로 서버와 웹 빌드를 한 번에 실행할 수도 있다.

```bash
docker compose up --build
# 웹: http://localhost:8081 / 서버: http://localhost:8787
```

서버 없이도 앱은 로컬 저장소(웹 IndexedDB `collage-notes`)와 절차적 썸네일로 동작한다.

### 앱 환경 변수 (빌드할 때 넣는다)

| 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | `http://localhost:8787` | 앱이 바라보는 서버 주소. iOS·Android 빌드는 HTTPS 주소가 필요하다 |
| `EXPO_PUBLIC_SUPABASE_URL` | 없음 | desk 전용 Supabase 프로젝트 주소. 서버의 `SUPABASE_URL`과 같은 프로젝트여야 한다. iOS·Android 빌드는 HTTPS 주소가 필요하다 |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 없음 | 공개용 키(`sb_publishable_…`). secret 키와 `service_role` 키는 넣지 않는다 |

Supabase 값이 하나라도 없으면 로그인만 꺼지고 나머지는 그대로 동작한다.

### 서버 환경 변수

| 변수 | 기본값 | 설명 |
| --- | --- | --- |
| `PORT` / `HOST` | `8787` / `0.0.0.0` | 서버 바인딩 포트 및 호스트 |
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | H2 파일(`./data/messy-room`, PostgreSQL 모드) | PostgreSQL 연결 시 `jdbc:postgresql://…` |
| `FILES_DIR` | `./data/files` | 미디어 원본 및 `/v1` 사전 서명 객체(`.v1-objects`) 저장 경로 |
| `CORS_ORIGINS` | `*` | 쉼표 구분 허용 출처 |
| `SUPABASE_URL` | 없음 | desk 전용 Supabase 프로젝트 주소. 없으면 경고를 남기고 켜지며, 로그인이 필요한 `/v1` 경로는 모두 401 |
| `FILE_SIGNING_SECRET` | 미설정 시 개발용 임시 키 생성 | **비밀값.** 파일 업로드·다운로드 주소의 서명 키(32바이트 이상, 짧으면 켜지지 않음) |
| `TRUST_FORWARDED_FOR` | `false` | 리버스 프록시 뒤에서 `X-Forwarded-For` 헤더 신뢰 시 `true` |
| `ALLOW_PRIVATE_FETCH` | `false` | 내부망 URL 가져오기 허용 (개발용) |

사내망 등 TLS를 검사하는 프록시 뒤에서는 JVM이 외부 HTTPS를 신뢰하지 못해 링크 미리보기가 실패할 수 있다.
Windows 환경이라면 `JAVA_OPTS=-Djavax.net.ssl.trustStoreType=Windows-ROOT`로 OS 인증서 저장소를 사용하도록 설정한다.

## 검사

```bash
# 앱: 타입체크 · 린트 · 단위/가드레일 테스트 · 웹 정적 빌드
cd app && npm run typecheck && npm run lint && npm test
cd app && npm run export:web

# 서버: /v1 토큰 검증, SSRF 차단 링크 미리보기, LWW 동기화, 파일 업로드, 레거시 호환 테스트
cd server && ./gradlew test        # Windows: gradlew.bat test
```

## 구조 한눈에

- `app/src/app/` — Expo Router 기반 화면 라우트 (`/` 홈 책장+메모 칸, `/capture` 수집·공유 수신, `/collage-preview`·`/desk` 콜라주, `/settings` 설정, `/login` 로그인 등)
- `app/src/features/` — 화면별 기능 모듈 (`home/`, `books/`, `capture/`, `editor/`, `settings/`)
- `app/src/data/` — 로컬 우선 저장소 (`localDb.web.ts` IndexedDB, `notes.ts`, `capture.ts`, `exportZip.ts`) 및 `/v1` 서버 클라이언트·양방향 LWW 동기화 엔진 (`v1Client.ts`, `syncEngine.ts`)
- `app/src/platform/auth*` — Supabase 이메일·Google 로그인(`authPort`)과 세션 저장(`authSession`). SDK는 로그인할 때만 받는다
- `app/src/core/` · `app/src/desk/` · `app/src/thumbs/` · `app/src/themes/` — 분류 규칙, Skia 콜라주(지연 로딩), 절차적 썸네일 파이프라인, 테마 매니페스트
- `server/src/main/kotlin/desk/room/v1/` — `/v1` API (`V1Auth.kt` [auth-kit](https://github.com/choise-hun/auth-kit)으로 Supabase 토큰 검증·`v1_accounts` 계정 확인, `V1LinkPreview.kt` SSRF 차단 링크 미리보기, `V1SyncModels.kt`·`V1SyncStore.kt` LWW 동기화, `V1ObjectStorage.kt` HMAC 사전 서명 업로드/다운로드, `V1Errors.kt` 공통 에러 규격)
- `server/src/main/kotlin/desk/room/` — Ktor 서버 진입점(`Application.kt`), 비동기 HTTP·SSRF 방어(`SafeHttp.kt`), 메타데이터 파서(`LinkMeta.kt`) 및 하위 호환 `/api/*` 레이어
- `docs/requirements.md` — 아이디어 콜라주 노트 앱 요구사항 정의서 (`P1`~`P8` 단계별 범위, 용어·데이터·API 계약)

## 현재 상태 및 로드맵

- **완료 (`WP-1` · `WP-2` · `WP-2B`):**
  - `WP-1`: 웹 콜라주 분위기 프로토타입 (6개 레이어, 더미 조각 10개, 끌기·밀어내기 물리)
  - `WP-2`·`WP-2B`: 홈 책장(`S-01`)·빠른 메모·노트 표지(`S-05`)·메모 에디터(`S-02`)·다중 입력·자동 분류·절차적 썸네일·로컬 IndexedDB 저장소·PWA 설치/공유 수신·사용자 표지 이미지
- **진행 중 (`WP-3` 서버 1단계 및 클라이언트 연동):**
  - `WP-3-1`~`WP-3-4` 구현 완료 (`/v1` 인증·로그인 `S-07`, SSRF 차단 링크 미리보기, LWW 양방향 동기화, 사전 서명 파일 업로드, 설정 `S-06`·북마클릿·ZIP 백업) — 통합 검증 관문 대기 중
- **예정 (`WP-4` ~ `WP-8`):**
  - `WP-4`: 콜라주 상태(`CollageState`) 저장·복원, 자연 순환, 쏟아내기·들춰보기
  - `WP-5`: 태그·유형 필터, 침입자 스케줄러, 순서 보기(`S-04`)
  - `WP-6`: 테마 시스템(매니페스트 검증, 셰이더/마스크, 기본 테마 3종)
  - `WP-7`: 모바일 앱화(iOS·Android 네이티브 빌드, 공유 시트, 홈 위젯)
  - `WP-8`: 영상 시점 스냅샷, 생성형 표지/썸네일, 임베딩 추천, 테마 팩 스토어
