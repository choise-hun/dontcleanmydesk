# 진행 — WP-3 서버 1단계(`/v1` 인증·링크 미리보기·동기화·업로드)와 클라이언트 연동

> 새 세션은 **이 파일 + §3 표의 입력 파일**만 읽고 이어 간다.
> WP-3 관문을 마치면 이 파일을 `완료/`로 옮기고 제목 아래 완료 날짜와 마지막 PR을 기록한다.

- **계획 ID:** `계획/상용_서비스_계획.md`의 `WP-3`
- **근거:** 요구사항 `docs/requirements.md` §3(S-06·S-07)·§4(THM-05·CAP-09·SYN-03~08)·§7, 명세 [WP-3 구현 명세](명세/WP-3_구현명세.md), 선행 [WP-2 관문 결과](결과/WP-2_관문.md)
- **승인 범위:** 2026-12-11 사용자 결정 Q-25~Q-31 확정(Q-30만 B, 나머지 A). 2026-12-14 각 구현 세션 지시로 WP-3-2·WP-3-3·WP-3-4 구현·검증·기록·커밋·push·main PR 게시 승인. WP-3-4 세션 금지 범위는 WP-4 구현, 기존 `/api/*` 호환 응답 변경, 직접 머지·배포다.
- **담당·기준:** `[시니어]` 전 Step. WP-3-4는 PR #19가 머지된 `main` `877a0af`에서 시작했다.

## 1. 공식 문서·전제 확인

| 항목 | 확인 결과 | 근거 | 날짜 |
| --- | --- | --- | --- |
| 서버 스택·기존 `/api/*`·SafeHttp 현황 | 명세 §0.1 P3~P6 | `server/src/main/kotlin/desk/room/*` | 2026-12-11 |
| `HttpClient.sendAsync` + `kotlinx.coroutines.future.await` | 비동기 전환(블로킹 `send` 제거) | `H-ARCH-03` | 2026-12-11 |

## 2. 범위와 결정

| ID | 결정 | 이유 | 상태 |
| --- | --- | --- | --- |
| Q-25 | 4 Step 분할(3-1 서버 인증·링크 미리보기 → 3-2 서버 동기화·업로드 → 3-3 클라이언트 엔진 → 3-4 클라이언트 화면) | §1.2 상한 준수 | 확정 A |
| Q-26 | 로그인 = 이메일+비밀번호(`/v1/auth/register`, PBKDF2) | 외부 환경 없이 검증 가능 | 확정 A |
| Q-27 | 새 S-06을 `/settings`에 두고 레거시 설정은 `/legacy-settings`로 이동 | 요구사항 §8 구조 | 확정 A |
| Q-28 | `PEND-03`(`removedAt`)·`PEND-04`(`isDefault` 1권)를 동기화 계약에 반영 | 데이터 손실 0 | 확정 A |
| Q-29 | `ObjectStorage` + `LocalSignedObjectStorage`(HMAC 10분 토큰) | MinIO·AWS SDK 불필요 | 확정 A |
| Q-30 | S-06·S-07 HTML 시안 없이 `DESIGN.md` 기준으로 바로 로컬 구현 후 확인 | 표준 설정 목록·이메일 폼 | 확정 **B** |
| Q-31 | Access 메모리 + Refresh `HttpOnly; SameSite=Lax` 쿠키(바디 겸용) | XSS 노출 최소화 | 확정 A |

## 3. 단계 표

| step | 내용 | 담당 | 입력 파일 | 결과 파일 | 완료 기준 | 권장 effort / 모델 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| WP-3-1 | 서버 `/v1` 공통 에러·JWT 인증·링크 미리보기(SSRF) | [시니어] | 명세 §0~§2, §6~§7 | `개발산출물/결과/WP-3-1_서버_인증_링크미리보기.md` | `./gradlew test`(S-01~S-10·가드레일) 통과, PR | 높음 / Claude | PR #17 머지 완료 (`5617aa5`) |
| WP-3-2 | 서버 동기화·파일 업로드 | [시니어] | 명세 §3 | [결과](결과/WP-3-2_서버_동기화_업로드.md) | 서버 전체 테스트 및 S-11~S-20 통과, PR | 높음 / Codex | PR #18 머지 완료 (`5526145`) |
| WP-3-3 | 클라이언트 동기화 엔진·DEF-009/012·tombstone | [시니어] | 명세 §4 | [결과](결과/WP-3-3_클라이언트_동기화.md) | U-50~U-60, 앱 검증, PR | 높음 / Codex | PR #19 머지 완료 (`877a0af`) |
| WP-3-4 | S-06·S-07·북마클릿·ZIP·안내 | [시니어] | 명세 §5 | [결과](결과/WP-3-4_설정_로그인.md) | U-61~62, E-54~62 | 높음 / Claude | 구현·로컬 검증 완료. CI 종료 확인·머지는 사용자 담당 |
| WP-3 관문 | 대기능 적대적 리뷰(하네스 §5) | 리뷰어(다른 회사 모델) | 위 step 결과·PR | `개발산출물/결과/WP-3_관문.md` | S1 0건·S2 처리 | 높음 / Claude 또는 Gemini | 대기 |

## 4. 실행·검증 기록

### 4.1 WP-3-1 (2026-12-11 / win / Claude)

- 한 일: 서버 `/v1` 공통 에러·JWT 인증·`GET /v1/link-preview`(SSRF·비동기 `SafeHttp`) 구현, S-01~S-10 작성.
- 검증: `cd server && ./gradlew.bat test` → BUILD SUCCESSFUL(가드레일 4, ServerTest 5, V1AuthTest 5, V1LinkPreviewTest 5, 실패 0). 변이 3종(mapped IPv6·리다이렉트 홉·JWT alg)이 S-06·S-03에서 실패함을 확인.
- 미실행: 도커 서버 수동 호출·실제 외부 사이트. 자세한 편차는 [결과 §3~§4](결과/WP-3-1_서버_인증_링크미리보기.md).

### 4.2 WP-3-2 (2026-12-14 / Windows / Codex)

- PR #17 머지 확인, 기존 작업 트리 clean 확인, `main` fast-forward 후 `step/WP-3-2`를 생성했다.
- `/v1/sync/push·pull` 및 사전 서명 파일 경로 4개를 구현했다. `server/gradlew.bat clean build`로 전체 31개, 격리 PostgreSQL 17.12에서 동기화 표적 7개를 확인했다. 세부 동작과 미실행 범위는 [결과](결과/WP-3-2_서버_동기화_업로드.md)에 기록했다.

### 4.3 WP-3-3 (2026-12-14 / Windows / Codex)

- `gh pr view 18`의 머지 상태와 `origin/main` 포함 여부를 확인했다. 기존 `step/WP-3-2` `4d9e264`는 깨끗했고, `main`을 fast-forward한 뒤 `step/WP-3-3`을 생성했다.
- 클라이언트 `/v1` 동기화·링크 미리보기·파일 전송, DEF-009·DEF-012, 미푸시 tombstone 보호를 구현했다. 다음 pull은 마지막으로 적용한 `pull.nextCursor`에서 재개한다.
- 앱 typecheck·lint·export와 U-50~U-60 포함 Vitest 95개, Node 테스트 15개, 로컬 UI 회귀 122개를 확인했다. 두 Chrome 컨텍스트의 Ktor·H2 동기화와 파일 왕복도 확인했다. [WP-3-3 결과](결과/WP-3-3_클라이언트_동기화.md)

### 4.4 WP-3-4 (2026-12-14 / Windows / Codex)

- `gh pr view 19`와 `git merge-base --is-ancestor`로 PR #19의 머지와 `origin/main` 포함 여부를 확인했다. 기존 `step/WP-3-3` `82a2d0e`의 작업 트리와 스테이징 영역이 깨끗했다. `main`을 `877a0af`로 fast-forward한 뒤 `step/WP-3-4`를 생성했다.
- Q-30=B에 따라 S-06·S-07과 저장소 보호 안내를 적용하고 계정·양방향 동기화·브라우저 수집·로컬 백업을 연결했다. 실행 명령과 검증 범위는 [WP-3-4 결과](결과/WP-3-4_설정_로그인.md)에 기록했다.

## 5. 겪은 문제

| 날짜 | 문제 | 원인 | 처리 | DEF·H-ENV 연결 |
| --- | --- | --- | --- | --- |

## 6. 다음 세션 시작 지시

```text
# 시니어 (Claude 또는 Gemini) - WP-3 마무리
AGENTS.md, 개발산출물/진행_WP-3.md, 개발산출물/명세/WP-3_구현명세.md, 개발산출물/결과/WP-3-*.md, .team_docs/하네스_엔지니어링_규칙.md §5를 읽고 WP-3 관문을 진행한다.
- 선행 조건: WP-3-4 PR의 사용자 머지와 origin/main 포함을 확인한다. 브랜치·HEAD·status·diff를 확인해 기존 변경을 보존하고, main을 origin/main과 fast-forward로 동기화한다.
- 이번 세션 범위: 적대적 리뷰어로 WP-3 통합 경로를 재현하고 하네스 §5의 7항목과 필요한 변이 검사를 수행한다.
- 금지 범위: WP-4 구현, 직접 머지·배포.
- 완료 조건: S1 0건과 S2 처리, DEF 등록 및 관문 결과·계획·진행 기록 갱신. 이후 사용자 판단에 따라 WP-4 착수 여부를 정한다.
- 권장 effort / 추천 모델: 높음 / Claude 또는 Gemini
```
