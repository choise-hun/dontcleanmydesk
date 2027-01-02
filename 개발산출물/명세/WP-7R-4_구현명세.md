# WP-7R-4 새 표지 쓰기와 동기화 호환성 — PEND-09

2026-12-30 · 기준 main `e449750` · [진행 §12](../진행_WP-7R.md) · [상위 명세 §3.1](WP-7R_구현명세.md) · [계획 PEND-09](../../계획/상용_서비스_계획.md)

**2026-12-30 사용자 “A~D 승인.”** §7 계약·불변식 승인. 이번 구현은 4a 서버만이며 운영 전환은 미승인이다. §3.1의 기존 계약 유지 원칙 중 승인받은 차이만 대체한다. 증거가 하나라도 빠지면 새 선택·신규 쓰기 OFF, R-2 전체 수용 보류, WP-8 대기다.

**읽을 규칙 문서** — 공통 AGENTS.md, CLAUDE.md 프로젝트 불변식, .team_docs/문서_운영.md §2·4~6, 협업_시니어주니어.md §1.2·4.1, 프롬프트_템플릿_4단계.md §0·4, rules/testing-security.md. 4a는 rules/backend-kotlin.md, 4b·4c는 rules/frontend-state.md 및 화면 변경 시 DESIGN.md, rules/frontend-{design,layout,ux}.md, rules/ux-standards.md, rules/ui-preview.md, 프론트_정렬규격.md 추가. 미결 UI는 시안 승인 후 적용한다.

## 1. 목표와 배정

사용자가 새 표지를 저장한 뒤 구버전에서 이름만 고쳐도 새 표지는 유지되어야 한다. 업데이트 뒤에는 전송하지 못한 편집을 확인하고 필요한 변경만 반영할 수 있어야 한다. 새 기기에서 다시 편집하고 원 기기에서 결과를 확인할 때까지가 한 여정이다.

| 최소 step · 선행 | 목표와 담당 판정 ① DOM 변경 ② 공존 ③ 경합·암묵 계약 | 계약 / 불변식 / 실패·증거 |
| --- | --- | --- |
| WP-7R-4a · #57 머지 및 A~D 승인 | [시니어] 아니오/예/예. 인증 뒤 구 요청 차단, 계정 잠금 안에서 기준 검사. 서버·격리 DB만 | §3 / I1~3 / V1~3 |
| WP-7R-4b · 4a 머지 | [시니어] 예/예/예. 기존 큐 이관, 전송·재조정·계정 전환과 설정에서의 해결. 선택 OFF | §3~4 / I1~5 / V3~6 |
| WP-7R-4c · 4b 머지 | [시니어] 예/예/예. S-05와 저장소 동시 제어, 실제 구·신 조합과 복원 입증 | §5 / I1~5 / V1~9 통합 |

각각 독립적으로 거절, 무손실 복구, 실제 선택부터 왕복까지 판정한다. 테스트 포함 각 150줄 이상 예상. 4b는 저장소·전송·화면을 함께 바꾸므로 권장 파일 수를 넘을 수 있다. 보존과 해제 중 한쪽만 출시되는 상태를 피하려고 묶는다. 각 단계 시니어는 타깃 검증까지, 주니어 4단계는 게시·CI·리뷰·결과 기록, 전체 회귀는 4c 끝에서 한 번이다. 머지는 사용자 담당이다.

## 2. 전제와 근거

아래 S는 `server/src/main/kotlin/desk/room/`, C는 `app/src/`다. 줄 번호는 위 커밋 기준이다.

| 전제 | 확인한 사실과 설계 영향 | 근거 |
| --- | --- | --- |
| P1 | 인증 후 요청 본문을 받고 계정 잠금 아래 네 종류를 반영한 뒤 기본 책상을 정리한다. Book은 더 큰 updatedAt의 행 전체가 이긴다. 버전 검사 없음. 표지 열 추가 없이 payload에 저장한다. | S v1/V1SyncStore.kt:44–75,139–162,188–202,216–246,267–278 |
| P2 | coverPreset은 nullable String이다. push와 conflicts가 같은 DTO라 요청용 필드를 그대로 추가하면 응답도 바뀔 수 있다. 알 수 없는 JSON 필드는 무시한다. | S v1/V1SyncModels.kt:43–57,138–183, Application.kt:110–116,164 |
| P3 | 웹·앱 공용 전송은 로컬 URI를 제외한다. 현재 dirty는 ID 목록이며 push가 pull보다 먼저다. 일반 병합은 최신 원격 행으로 dirty를 제거할 수 있다. 전송 시각만 비교해도 같은 시각의 다른 편집을 구분하지 못한다. | C data/v1Client.ts:15–37,111–112, data/notes.ts:292–306,740–760,935–1006, data/syncEngine.ts:49–66,250–303 |
| P4 | 최초 연결은 전 행을 dirty 처리한다. 계정 교체는 새 계정 전체 pull 뒤 기존 행과 파일을 지울 수 있다. 로그아웃과 교체를 구분한다. | C data/notes.ts:880–934, data/syncEngine.ts:361–381,483–514 |
| P5 | SW는 열린 탭이 닫혀야 교체되며 /v1은 가로채지 않는다. 탭끼리 IndexedDB v3을 공유한다. 앱 SQLite v1은 상위 버전을 거부한다. 현재 구버전 실물·운영 프록시 헤더 전달은 미확인이다. | app/public/sw.js:1–20,57–68, C pwa.web.ts:19–20, data/localDb.web.ts:15–48,64, data/sqliteDb.ts:24–33,48–56,72–76,103 |
| P6 | §3.1의 인덱스 0 손실은 과거 구현 사례다. 현재 두 시트는 선택 여부로 미변경 필드를 생략한다. 읽기와 명시적 쓰기 허용 목록은 다르다. 부모는 useNotes와 60초 시계로 다시 렌더한다. | C features/books/BookSheet.web.tsx:80–106,146–149, BookSheet.tsx:37–74,93–96, cover.ts:5–24, data/notes.ts:576–581,1616–1657, app/index.web.tsx:41,118,331, app/index.tsx:53,86,220 |
| P7 | 웹·앱은 ZIP 내보내기를 제공한다. ZIP 가져오기 UI는 미확인·범위 밖이다. CSS 전역·계산 스타일, 추가 선택지 배치와 기기 판정은 미검증이다. | C app/settings.web.tsx:28–39,110–113, app/settings.tsx:44,74–75, data/exportZip.ts:88–96,102–125 |

## 3. 4a 서버 계약안 A

### 3.1 요청과 응답

- 인증된 `POST /v1/sync/push` 전 요청에 `X-Sync-Write-Version: 2`를 한 번 보낸다. 앱 배포 번호와 분리한 쓰기 프로토콜이다. 최소 2, 현재 지원 집합 {2}. HTTP 공백 정규화 뒤 ASCII 단일 값 `2`만 허용한다. 누락·빈값·1·0·부호·02·소수·중복·쉼표 목록·과대값·미지원 상위값 모두 거절한다. 본문·쿼리·UA로 대체하지 않는다. 호환성 표시이며 인증 수단으로 쓰지 않는다.
- 기존 인증·인프라 제한을 유지한다. 라우트에서 인증 → 버전 → 본문 파싱·검증 → 저장 순이다. 인증 실패는 401, 버전 실패는 본문을 읽거나 쓰기 트랜잭션을 열기 전 **412 validation_failed** (“동기화하려면 앱이나 웹을 업데이트해 주세요.”). 빈 배치·비노트 배치·삭제·재전송도 같다. 구버전은 계정 전체 push가 막힌다. pull·로그인·파일 API는 이 버전 검사 대상에서 제외한다.
- 요청 전용 DTO에 기존 네 배열과 필수 `bookBases: [{id:string, baseUpdatedAt:integer|null}]`을 둔다. 각 Book ID와 정확히 1:1, 순서 무관, Book이 없으면 []. null은 서버에 없는 새 행만 뜻한다. 누락과 null을 구분하고 중복 ID·초과·누락·잘못된 형식은 400 validation_failed. 기존 네 배열 합계 500 이하, ID·placement 검증 유지. 기준 배열은 행 수에 중복 합산하지 않는다. 기준·제출 시각은 JS 안전 정수로 제한하고 표현 불가 기존 행은 보류한다.
- **200** push 응답은 `{applied,conflicts,cursor}`. applied는 네 종류별 ID 배열, conflicts는 네 종류별 행 배열이다. bookBases는 응답·저장 payload에 넣지 않는다. `GET /v1/sync/pull?cursor=N`은 버전 없이도 인증 후 200, 생략 시 0, 음수·형식 오류 400. 네 배열과 nextCursor(Long), hasMore(Boolean)를 유지한다. 성공 pull에 `X-Sync-Write-Version: 2`를 추가해 해당 서버 지원을 표시한다. 웹 CORS는 이 헤더의 요청 허용·응답 노출을 추가한다. 구 서버가 추가 필드를 무시하므로 새 세션은 같은 인증 계정·서버에 대해 캐시 없는 pull로 지원을 확인하기 전 push 금지. 확인용 응답은 일반 병합·커서 갱신에 쓰지 않는다.
- 기준 DTO 원문은 S v1/V1SyncModels.kt:6–183이다. 아래 ?는 nullable이며 나머지는 필수다. 네 배열 키는 books, items, attachments, collageStates다. enum wire 값·숫자형·null 생략은 원문 유지. 로컬 파일 경로·소유자·보류 메타는 전송하지 않는다.
  - books — id, name, isDefault, lastView, createdAt, updatedAt, deletedAt?, period?, coverPreset?, coverRemoteKey?, themeId?.
  - items — id, bookId, type, typeLocked, content, thumbnailSource, tags, color, seenCount, createdAt, updatedAt, deletedAt?, title?, sourceUrl?, linkMeta?(title?, description?, siteName?, imageUrl?, fetchedAt?), thumbnailRemoteKey?, lastSeenAt?, embedding?.
  - attachments — id, itemId, kind, mimeType, bytes, uploadState, createdAt, updatedAt, deletedAt?, remoteKey?, width?, height?, durationMs?.
  - collageStates — bookId, placements, lastCycleAt, updatedAt, deletedAt?. 각 placement는 itemId, pageSide, x, y, rotation, z, scale, placedAt, touchedAt, updatedAt, removedAt?.
- H-ARCH-04 유지. `{"error":{"code":"validation_failed","message":"…"}}` 형태에서 위 412, 아래 409·403은 push 전용 상태와 validation_failed 조합으로 식별한다. 일반 unauthorized 401, forbidden 403, not_found 404, validation_failed 400, rate_limited 429, payload_too_large 413, internal 500 유지. 403 forbidden과 구별한다. 새 오류 코드·메시지 문자열 분기 없음. S v1/V1Errors.kt:11–42, C data/v1Client.ts:55–79의 V1ApiError(status,code,message,retryAfter), http_error 대체 처리 유지.

### 3.2 원자적 적용과 중단

1. 인증 토큰의 userId로 기존 계정 잠금을 잡고, **첫 write·nextval 전** 모든 Book의 현재 행을 같은 소유자 범위에서 읽는다. 기존 행은 baseUpdatedAt 일치와 submitted.updatedAt > stored.updatedAt 둘 다 필요하다. 없는 행은 null 기준만 허용한다. tombstone도 기존 행이다. 불일치는 **409 validation_failed** (“다른 기기에서 노트가 바뀌었어요.”). 서버 기준을 방금 읽은 값으로 바꿔 낡은 행을 통째로 다시 보내지 않는다.
2. 서버 설정 `ZINE_WRITE_ENABLED`은 기본 false, 명시적 true만 ON. OFF에서 서버 원값과 다른 zine-1~4 지정·신규 생성은 **403 validation_failed** (“새 표지 저장이 중단됐어요.”). 동일 zine을 가진 이름 변경·삭제, 기존 허용 표지로 명시적 변경, 읽기는 유지한다. ON도 새 zine은 네 값만, 기본 책상 신규 지정 금지. 알 수 없는 ID의 원값 유지 허용, 미지 ID 신규 지정은 400. 기존 null·cover-1~8·solid-1~8 지원. 버전·기준 검사는 ON/OFF 모두 강제한다.
3. 실패 시 해당 HTTP 배치 전체를 거절한다. 행·payload·seq·기본 책상·cursor 변경, applied/conflicts 성공 응답 모두 0이다. 앞서 성공한 별도 배치는 취소하지 않는다. 통과 시 기존 네 종류 병합·기본 책상 정리·commit을 계정 잠금 안에서 수행한다. 취소·예외는 rollback 후 재전파한다. 트랜잭션 안 외부 I/O 금지. 서버 테이블·열·경로·공개 범위 변경 없음.
4. 변경 접점은 S Application.kt CORS·설정 주입, v1/V1SyncModels.kt 요청 전용 DTO, V1SyncStore.kt 라우트·push(userId, 요청 전용 DTO) 및 설정 전달이다. 기존 conflicts 타입은 유지한다. 새 클라이언트 C data/v1Client.ts의 syncPush(rows, token, signal, bookBases)와 pull 헤더 판독을 함께 변경한다. 기존 서버에 신버전 헤더를 대신 붙이는 프록시는 허용하지 않는다. 응답 헤더 누락·프록시 제거·구 신 서버 혼재 시 개방 금지. 모든 쓰기 인스턴스 교체 및 기존 진행 요청 종료를 확인한 뒤에만 첫 zine을 허용한다.

## 4. 4b 대기 쓰기 보존·재조정안 B

### 4.1 이관과 전송

- 웹 `collage-notes` v3→4로 기존 연결을 닫고 구 탭의 v3 재개방을 차단한다. blocked면 DB 삭제·초기화 없이 다른 탭 종료 후 재시도한다. 앱 SQLite user_version 1→2는 기존 테이블 재생성 없이 버전만 이관한다. 신규 설치와 구 DB 경로를 나누고 실패 시 원복한다. 강등 설치로 복구하지 않는다. 구 클라이언트의 로컬 동작은 소급 제어할 수 없으므로 업데이트 전 앱·사이트 데이터 삭제나 계정 교체를 복구 절차로 안내하지 않는다.
- 기존 meta에 `syncWriteV2` 추가. 소유자(syncUserId 또는 미연결 로컬), 계정 세대, 프로토콜, 차단 사유, 종류+ID별 로컬 변경 세대, 마지막 확인 서버 행(base 또는 신규임이 확실한 absent 또는 unknown), 보류 당시 로컬 행·파일 참조, 원격 후보, 선택한 변경을 저장한다. 파일 바이트는 기존 파일 저장소에 유지한다. 보류 참조가 있는 파일은 교체·삭제·정리로 잃지 않도록 보호한다. 계정별 원본·후보는 ZIP의 일반 행과 분리한다. 보류 해제 후 다른 참조가 없는 사본만 정리하며 계정 교체 완료 시 이전 메타를 함께 비운다.
- 모든 로컬 쓰기에서 행·dirty·세대를 같은 트랜잭션으로 갱신한다. 최초 변경의 base를 후속 편집으로 바꾸지 않는다. 이관 시 dirty, 버전·기준 불명, 구버전 거절 표시가 없는 기존 큐, 첫 연결에서 넘어온 기존 행은 모두 unknown으로 분류한다. **거절 기록이 있어야만 보류하는 설계는 금지**한다. 기존 clean 행도 처음 보낼 때 기준을 증명할 수 없으면 확인한다. 새 버전이 직접 만든 새 ID만 absent로 시작한다.
- C data/notes.ts의 NotesRepo에 소유자·세대 조건부 보류/조회/해제와 전송 스냅샷 수집을 추가하고 markSynced·applyRemoteChanges·switchAccount에 세대 검사를 연결한다. C data/syncEngine.ts의 SyncStatus에 `writeBlock: null|'upgrade'|'review'|'paused'|'unsupported'` 추가, pending은 보류 포함 고유 행 수다. 전송 스냅샷은 네 배열·bookBases·로컬 세대다. 서버로는 §3 필드만 보낸다. 기존 collectDirty의 일반 행 반환과 백업 소비자는 유지한다.
- 정상 경로는 지원 확인 → 미해결 보류 검사 → 500행씩 전송 → 일치하는 응답만 적용 → 기존 pull cursor부터 페이지별 반영 → 미디어 처리다. push cursor로 pull을 건너뛰지 않는다. 성공 응답에서 요청 밖 ID, 누락, 모순된 확인은 완료 처리하지 않는다. 기본 책상 강등 등 서버 생성 conflict는 독립 원격 변경으로 확인한다. confirmed base는 실제 승인된 행으로만 전진한다. 전송 중 새 편집은 다음 dirty로 유지한다. 정상 pull도 dirty와 겹치는 행은 일반 병합 전에 분리해 §4.2로 보낸다. 원격 후보를 안전하게 저장하지 못하면 해당 페이지 cursor도 유지한다.
- 412는 upgrade, 확인 헤더 없음은 unsupported, 403 validation_failed는 paused, 409·unknown은 review다. 최초 거절에서 이후 배치와 계정 자동 push를 멈추고 실패 배치 및 미전송분을 보존한다. 이전 성공분만 유지한다. dirty·원본·파일·마지막 성공시각·pull cursor를 거절 때문에 변경하지 않는다. 동기화 성공으로 표시하지 않는다. 보류 저장 실패도 기존 dirty를 남기고 재진입 시 기준을 재확인한다. 5초 debounce·60초 주기·재연결·rerun·수동 동기화로 원문을 반복 전송하지 않는다(C data/syncEngine.ts:296–315,379–381,412–430).
- 일반 400·403 forbidden·413은 원인 표시와 보존, 401은 기존 인증 갱신/만료, 429는 Retry-After 존중, 5xx·타임아웃·응답 유실은 결과 미확정으로 보존 후 서버 재조회한다. 메시지에 의존하지 않는다. 버전 차단은 지원 버전 업데이트 후, 서버 미지원은 지원 확인 후, 중단은 재개 확인 또는 명시적 대체 후, 충돌은 아래 해결 후에만 재개한다. 같은 빌드에서 412 반복 재시도 금지. 구 앱이 자체 타이머로 재시도해도 매번 서버에서 거절해야 한다.
- **2026-12-31 사용자 결정(DEF-047):** 5xx는 검토로 잠그지 않는다. 다음 주기에 서버 행을 다시 조회하고, 기준과 같거나 자동으로 합칠 수 있으면 이어서 보낸다. 같은 필드가 양쪽에서 바뀐 행만 검토로 남긴다. 200 응답의 누락·모순은 기존대로 검토로 보낸다.

### 4.2 복구 절차와 사용자 결정

1. 같은 소유자로 다시 연결해 별도 버퍼에서 cursor 0부터 끝까지 pull한다(P3·P4). 페이지 실패·잘못된 cursor·취소는 버퍼만 버린다. 일반 applyRemoteChanges·switchAccount로 보류 원본을 덮지 않는다. 중복 ID는 마지막 서버 행을 쓰고 이 조회로 평상시 cursor를 전진시키지 않는다.
2. 각 행을 base B, 최신 로컬 L, 원격 R로 비교한다. wire 값 전체가 L=R이면 유실된 성공 응답으로 보고 같은 세대만 확인한다. B가 확실하고 R=B이면 L을 전송할 수 있다. B가 있고 양쪽이 바뀌면 필드별 L=B이면 R, R=B이면 L, L=R이면 공통값을 취한다. 같은 필드 양쪽 변경은 보류한다. 표지 ID·이미지 키·로컬 파일 의도는 한 묶음이다. 이미지 업로드 중 원격 키가 null이면 wire 일치만으로 파일 작업을 완료 처리하지 않는다.
3. B가 불명인 기존 Book은 **R을 기본**으로 둔다. 예를 들어 L이 새 이름과 cover-1, R이 이전 이름과 zine-3이면 이름만 사용자 선택으로 옮겨 zine-3·이미지·속지를 보존한다. L의 대체 표지·null을 사용자 의도로 추정하지 않는다. 표지를 바꾸려면 지원 버전에서 명시적으로 다시 선택한다. R 부재와 unknown 조합은 자동 생성하지 않고 새 행임을 확인받는다. 삭제·복원·기본 책상·동일 ID 충돌은 자동 부활·강등하지 않는다. 삭제 유지 또는 유효한 별도 신규 사본을 선택하고 종속 ID를 함께 확인한다.
4. 함께 거절된 Item·Attachment·CollageState도 원본·파일을 유지한다. 확인된 변경 없는 재전송은 기존 병합 규칙을 따른다. 불명·양쪽 변경·삭제 충돌은 원격 유지 또는 로컬 변경 반영을 명시적으로 선택한다. 부모가 사라졌거나 파일이 누락되면 관계 복원까지 대기한다. 보류분에 대한 일반 conflict 응답은 미확인 로컬 원본을 지우지 않는다. Book 외 행의 서버 병합 방식은 현행 유지한다.
   - **2026-12-31 사용자 결정(DEF-046):** CollageState의 양쪽 변경은 묻지 않고 조각별로 `updatedAt`이 큰 쪽을 취한다(FR-SYN-04·A-08). 시각이 같으면 서버 값을 쓴다. 한쪽만 삭제된 콜라주와 기준 불명(unknown) 콜라주는 기존대로 확인받는다.
5. 설정 동기화 영역에 이유·대기 수·해결 동작을 제공하는 안이다. 업데이트 필요, 서버 확인 불가, 쓰기 일시 중단, 변경 확인 필요를 구별한다. 검토 시 노트별 양쪽 값과 결과를 보여 주고 원격 유지·선택한 변경 반영·나중에 결정 중 선택한다. 로컬 변경 폐기는 대상·건수 재확인 후에만 허용한다. 취소·닫기·오프라인은 보류 그대로다. 구체 배치·문구는 시안 승인 대상이다. 기존 웹 syncHeading, settingsSyncNow, settingsSyncError와 앱 settingsSyncNow, settingsSyncError 유지(C app/settings.web.tsx:82–96, settings.tsx:57–64).
6. 사용자 확인 직전 로컬 세대와 원격 후보를 재조회한다. 바뀌면 다시 검토한다. 합성 Book은 R.updatedAt을 기준으로 보내고 updatedAt은 max(현재 시각, L.updatedAt+1, R.updatedAt+1)로 정한다. 신규는 null 기준이다. 일반 수정도 같은 단조 증가 규칙을 사용한다. 안전 정수 범위 초과는 보류한다. 전송 직전 다른 기기가 쓰면 §3의 409로 다시 검토한다. 같은 소유자·세션·로컬 세대에서 성공 또는 동일 값 확인, 명시적 원격 유지가 끝난 행만 원자적으로 해제한다. 전부 해결하면 정상 증분 pull과 대기 전송을 재개한다.
7. 로그아웃·인증 만료 때 요청 취소, 메모리·미리보기·표시 상태 초기화, 소유자 귀속 보류분은 같은 계정 재인증까지 유지한다. 다른 계정 교체로 보류분이 삭제될 경우 교체를 중단하고 원 계정 해결 또는 명시적 폐기를 먼저 요구한다. 전환 트랜잭션에서 소유자·세대·개수를 다시 검사한다. 다른 계정에 내용·건수·파일·검토 후보를 노출하지 않는다. 새 세션에서 이전 응답은 DB·화면 모두 폐기한다.

## 5. 4c 선택·저장·복원안 C

- 클라이언트 빌드 설정 `EXPO_PUBLIC_ZINE_WRITE_ENABLED`은 기본 OFF, 명시적 true만 ON. 격리 검증용 빌드에서 먼저 ON으로 실증한다. 일반 배포본은 §6 통과와 별도 개방 결정 전 OFF다. ON 빌드의 로컬 전용·오프라인 생성은 허용하되 서버 승인과 구분한다. 서버 중단을 받은 기기는 새 선택·저장을 즉시 닫는다. 오프라인 기기에 즉시 전파할 수 없으므로 미전송분은 보존한다. 재개 시 지원 확인 후 사용자 수동 재시도로 한 배치만 확인하며 다시 거절되면 계속 보류한다.
- OFF에서 선택지·자동 선택은 기존 그대로다. ON일 때 S-05 일반 노트의 기본 그룹에 기존 8개 뒤 zine-1 백지, zine-2 콘크리트, zine-3 슬레이트, zine-4 먹 순으로 추가하고 **신규 일반 노트 시트에서만** 백지를 기본으로 한다. 미지정 createBook의 자동 선택, 기본 책상, 기존 cover/solid 순번은 유지한다. 선택 ID를 기준으로 관리하고 12개에서 8개 그룹으로 바꿀 때 범위 밖 인덱스가 저장되지 않게 한다. 부모 갱신으로 미편집 상태·선택을 초기화하지 않는다. 열린 뒤 대상 행이 바뀌면 최신 행과 명시적 변경만 합성하고 겹치면 검토한다.
- C data/notes.ts:102–105,576–589,1616–1657 기준. 저장소에서도 쓰기 허용을 검사한다. updateBook의 coverPreset 생략/null은 유지, coverImage 생략은 유지·null은 제거·Blob은 교체, themeId 생략은 유지·null은 초기화다. 사용자 이미지 실패·미지 값 대체 표시·grid 표시로 원본을 바꾸지 않는다. OFF에서도 기존 zine 읽기·이름 편집·재동기화 가능. NotesError(code,message,cause), invalid/cover_invalid와 C features/books/cover.ts:26–38 기존 문구 유지.
- 컴포넌트 이동·교체 없음. 웹 BookSheet.web.tsx:19–30,211–332의 dialog#notebookDialog > form#bookForm, bookSheetTitle, nbDiscardWarn, coverPreview, bookFields, bookName, bookNameError, coverLabel, coverKind, coverKind-{solid,preset,image}, coverFile, coverPick, coverStack, bookPeriodLabel, bookPeriodToggle, bookPeriod, bookSheetError, bookDelete, bookCancel, bookSave 유지. radiogroup > radio, aria-checked, tabIndex·방향키, data-cover, data-paper, data-align-group, data-primary-cta 유지. 기존 sheet/sheetHead/warning/form/dialogBody/previewStage/preview/cover/art/coverImage/titleArea/fields/kinds/kind/swatches/swatch/paperRow/paperCard/sample/periodRow/error/actions/save 및 preset1~8·solid1~8·zine1~4, home.coverButton/coverTitle/details/issue 유지.
- 앱 BookSheet.tsx:153–217의 bookDiscard, bookSheetError, bookDelete, bookCancel, bookSave, bookName, coverPick, bookPeriodToggle, bookPeriod testID와 표지 미리보기, 표지 색·노트 속지 그룹, 기존 단색/기본 표지 번호·checked 상태 유지. 새 선택은 이름으로 구별한다. 배치 약속 → 실패 확인 → 구현 → 통과 → 화면 검토 순서와 상위 명세 §4 색·접근성 규격을 따른다.

## 6. 불변식과 실패 모드별 검증 증거

- I1 인증한 계정만 읽고 쓴다. 타 계정의 동일 ID·파일은 조회·변경·응답 대상에서 제외한다. remoteKey는 소유자 경계를 유지한다.
- I2 지원 버전과 서버 기준이 맞아야 Book을 쓸 수 있다. 거절 배치는 부분 반영하지 않는다. 구버전 차단은 중단 뒤에도 유지한다.
- I3 외부 I/O는 트랜잭션 밖, 취소는 전파한다. push의 cursor로 다른 기기의 변경을 건너뛰지 않는다.
- I4 원본·파일·dirty를 확인 전 지우지 않는다. 단순 버전 승격, 시각 증가, 앱 재시작, 사용자 전환은 확인이 아니다.
- I5 표지·속지의 표시 대체와 저장을 구분한다. 삭제·미지 값·기존 이미지·로컬 전용 데이터는 일괄 변환하지 않는다.

2026-12-30 **4a 서버 V1~3 타깃 통과**. [진행 §12.1](../진행_WP-7R.md)에 원본 증거·변이·한계를 기록했다. 4b·4c 클라이언트와 V4~9는 미실행이다. 각 행에 빌드 SHA·OS/브라우저·SW BUILD_ID·설정·격리 계정 별칭·시각·명령·종료 코드·기대/실제·원본 증거 경로를 남긴다. 토큰·실제 사용자 자료는 기록하지 않는다. Red→Green과 가드 제거 시 실패→복원 통과를 구분한다. 주니어 4단계 결과 파일에 V별 판정과 미실행을 기록한다.

| ID · 실패 조건 | 방어 위치와 판정할 증거 |
| --- | --- |
| V1 버전 누락·우회·오분류 | §3.1 실제 라우트에 누락 포함 모든 거절값, 유효 2, 인증 없음, 잘못된 본문, 빈 배열·항목만·혼합·삭제를 넣는다. 인증 우선, 412/400/401/200와 envelope, 실제 웹 OPTIONS·응답 헤더 노출을 대조한다. 누락 허용 변이에서 실패해야 한다. |
| V2 최신 시각의 낡은 행·부분 커밋 | 격리 PostgreSQL에 zine과 기본 책상을 준비한다. 더 큰 시각의 cover-1, 기준 불일치, 신규 위장, 기준 누락·중복, 500/501행, OFF 지정, 마지막 Book 오류를 보낸다. 네 테이블의 사용자별 payload·seq·기본값·pull cursor 전후 동일, 타 계정 동일 ID 불변을 단언한다. 정상 2와 일치 기준은 실제 변경을 확인한다. |
| V3 경합·취소·재전송 | 같은 기준의 두 기기 요청을 잠금 앞에서 교차시켜 한 건만 반영, 나머지 409를 증명한다. 기준 검사 제거 변이로 실패해야 한다. 커밋 전 취소·중간 예외는 행 rollback, 커밋 뒤 응답 유실은 재조회로 중복 없음, push 중 타 기기 변경은 후속 pull로 수신한다. |
| V4 구 탭·캐시·구 앱·오프라인 | 실제 버전 미표시 웹 탭 유지, 구 SW가 제어하는 캐시 셸 오프라인 재시작, 설치된 구 앱, 오프라인 대기 후 재접속을 각각 재현한다. A 신버전이 zine 저장 → B 구버전 이름 편집·재전송 → 서버 412와 A 재조회 원값·B dirty/파일 유지 → B 업데이트까지 추적한다. 같은 브라우저 v3 열린 연결과 v4 업그레이드·blocked·구 탭 재쓰기 실패도 별도 입증한다. 실제 빌드에서 cover-1이 나오지 않으면 강제 손실 요청 시험을 추가하고 실제 사례와 구분한다. |
| V5 대기 유실·재시도 폭주 | 웹 v3·앱 v1의 거절 표시 없는 dirty와 파일을 이관한다. 첫 연결·다중 배치 중간 거절·종료 후 재시작·오프라인·용량 부족·일반 400·429·5xx에 대해 전후 ID/세대/파일 해시/시각/cursor와 요청 횟수를 비교한다. 타이머·수동·재접속으로 낡은 본문이 나가지 않아야 한다. 일반 mergeRows로 우회하는 변이에서 원본 보존 단언이 실패해야 한다. |
| V6 잘못된 재조정·타 계정 노출 | §4.2의 이름만 반영, 명시적 재선택, 동시 양측 수정·동일 시각 재편집, 삭제·이미지·미지 값, 페이지 실패, 검토 취소, 계정 A→B→A와 지연 응답을 재현한다. 재전송 본문과 최종 pull, 보류 해제 시점, B의 화면·저장소 접근·ZIP·파일 다운로드 비노출을 확인한다. |
| V7 선택·저장·중단 | 웹·iOS·Android에서 OFF 직접 저장 거절, ON 일반 신규 기본값과 네 선택, 기존 16종·이미지·기본 책상·null·미지 값·속지·이름만 수정과 그룹 전환을 검사한다. ON→OFF 뒤 기존 zine 재편집·신규 거절·오프라인분 보존을 확인한다. 웹 320/390/768/1150/1280과 양 모드, 앱 양 모드 캡처·키보드·낭독·끝 항목 도달 증거를 남긴다. |
| V8 독립 기기 복원 | 같은 계정 기기 A에서 네 ID와 사용자 이미지 및 속지를 저장하고 업로드 완료를 확인한다. 로컬 데이터가 없는 B에서 cursor 0부터 마지막 페이지까지 pull, 이미지 실제 다운로드·표시와 원값 확인 → B 이름만 재편집·push → A 증분 pull → 재시작 후 두 기기 값과 서버 행 일치를 증명한다. 웹→앱, 앱→웹 모두 수행한다. |
| V9 내보내기와 격리 | 웹·앱에서 각각 ZIP을 실제 생성·해제한다. data.json의 Book별 ID·coverPreset·themeId·이미지 참조와 대응 파일의 크기·해시를 원본과 대조한다. 다른 계정 자료 0건을 확인한다. ZIP만으로 V8을 대체하거나 가져오기 성공을 선언하지 않는다. |

## 7. 승인표와 개방 순서

| 결정 | 권고안과 사용자 영향 | 상태 |
| --- | --- | --- |
| A 서버·API | §3 버전 2 전 push 강제, pull 확인 헤더·CORS, bookBases와 412/409/403 조합, 서버 OFF 설정. 구 앱은 노트 외 변경도 업데이트 전 전송 불가 | 승인 2026-12-30 |
| B 로컬 저장·복구 | §4 DB 버전·meta·저장소/전송 인터페이스, 미해결 계정 push·파괴적 교체 보류, 원격 기준 수동 선택과 폐기 확인. 구 버전으로 로컬 DB 재개방 불가 | 승인 2026-12-30 |
| C 개방·UX | §5 일반 신규 기본 백지, 기존 기본 그룹 뒤 네 선택, 설정의 해결 동작, 오프라인 허용과 중단 한계. 구체 시안은 별도 확인 | 승인 2026-12-30 |
| D 배정·관문 | 세 최소 step 시니어 직접 구현, I1~5·V1~9, 4단계 분담, 아래 개방 순서 | 승인 2026-12-30 |

격리 환경에서 서버 OFF와 거절을 먼저 확인하고 검증 전용 ON 조합으로 V1~9를 완성한다. 누락·실패 시 R-2 전체 수용을 보류한다. 승인 후 실제 전환은 호환 클라이언트 준비 → 전 서버 버전 강제·기존 요청 종료와 구 경로 차단 확인 → 서버 ON → 선택 ON 빌드 순이다. 운영 배포는 별도 승인이다. 장애 시 서버 OFF부터 적용하고 선택 OFF 빌드를 제공한다. 버전 강제·기준 검사·읽기·보류 복구는 유지하고 구 서버 복귀·DB 삭제·표지 일괄 치환은 하지 않는다. 2026-12-31 점검한 조건별 현재 상태는 [진행 §12.5](../진행_WP-7R.md)에 있다.

12/14 사진 가로 이탈 −0.159px은 [진행 §11.1](../진행_WP-7R.md)의 별도 사용자 결정이다. 이 작업의 수정·통과 조건에 넣지 않는다.

**§4.2.5 시안 확정 (2026-12-30)** [A 설정에서 펼치기](../시안/WP-7R-4b_시안.html) 사용자 결정. 차선 없음, B 순차·C 목록 미채택. iOS 설정 펼침 방식으로 한 건 비교 → 선택 → 결과 → 미선택 변경 폐기 재확인. 기본값(AI) 잉크/종이, 15px 본문, 직각, 44px 이상.

## 8. R5·D3·D2 결정과 WP-7R-4-D3 수정 명세

- **결정** 2027-01-02 15:34 KST 사용자 채팅 응답. R5는 아래 iPhone R4 두 항목 모두 통과 후 R-2 수용, D3는 별도 수정해 그 확인 빌드에 포함, D2는 첫 출시 준비 WP-9-2에서 [진행 §12.5](../진행_WP-7R.md)의 O1~O5 순으로 개방한다. 운영 배포 승인은 별도다.
- **담당 제안** 시니어 · 복잡도 중 · ① 아니오 ② 아니오 ③ 예. iOS 앱과 React Native 리소스의 언어 선택을 함께 확인해야 하므로 설정과 검증을 한 단위로 묶는다. 선행 PR #63 머지 완료. 이번 승인은 방향·명세까지이며 아래 계약·불변식·배정에 따른 구현 착수는 대기한다.
- **읽을 규칙 문서** AGENTS.md, CLAUDE.md 프로젝트 불변식, .team_docs/문서_운영.md §2·4~6, 협업_시니어주니어.md §1.2·4.1, 프롬프트_템플릿_4단계.md §0·4, rules/frontend-state.md, rules/testing-security.md.

### 8.1 목표

한국어 iPhone에서 표지 이름과 라디오 역할·선택 상태, 일반 버튼과 제목의 역할을 VoiceOver로 한국어로 듣는다. 앱 전체 기본 언어 설정의 효과와 표지 선택 동작을 구분해 판정한다.

### 8.2 계약과 전제

| 전제 | 현재 근거 | 변경 또는 유지 |
| --- | --- | --- |
| P1 | app/app.json:9–12에 iOS 언어 선언 없음. :40–43 확장 플러그인 사용. app/node_modules/@expo/config-types/build/ExpoConfig.d.ts:395에서 infoPlist 지원 | 본 앱의 expo.ios.infoPlist에 CFBundleDevelopmentRegion = "ko", CFBundleLocalizations = ["ko"] 지정안. 생성 파일 직접 편집 없이 새 산출물에서 확인. 기기 언어·음성은 강제 변경하지 않는다 |
| P2 | app/src/features/books/BookSheet.tsx:185–190 및 cover.ts:20–22의 표지 색 그룹, radio, checked, 이름, 선택 처리 | 모두 유지. 화면·컴포넌트 이동, CSS·DOM·셀렉터·부모 렌더 변경 없음. 서버 DTO·오류 구조 변경도 없어 해당 전제는 적용 대상 없음 |
| P3 | app/node_modules/react-native/React/ 아래 Fabric/Mounting/ComponentViews/View/RCTViewComponentView.mm:1587–1610 및 I18n/RCTLocalizedString.mm:71–78에서 번들 조회 실패 시 영어 기본값 사용 가능 | 설정만으로 낭독이 바뀌는지는 미확인. 이전 빌드의 영어 낭독은 진행 §12.5 참조 |

### 8.3 불변식

- 제품 변경은 app/app.json의 본 앱 iOS 언어 선언에 한정한다. 공유 확장·위젯 설정, 권한·식별자·서명, Android·웹, API·DB·동기화·복원, UI·테스트 식별자와 기존 오류를 유지한다.
- 일반 신규 표지 OFF. 격리 검증용 빌드에서만 EXPO_PUBLIC_ZINE_WRITE_ENABLED=true를 쓴다. app/src/data/notes.ts:620–630의 기본 책상·보류 차단과 cover_invalid 유지. 운영 연결 없이 로컬 시험 노트를 쓴다.

### 8.4 실패 모드

- 이전 네이티브 산출물 재사용, 설정 누락·덮어쓰기, 번역 리소스 누락, 일반 버튼만 한국어이고 radio·checked는 영어인 경우 D3 통과 처리하지 않는다. 남은 영어와 번들 상태를 기록하고 별도 코드·의존성 변경은 승인 범위에서 분리한다.
- 이미 선택된 항목 재탭, 초점 이동만 성공, 자막·자동 터치만 확인한 경우 선택 성공 증거에서 제외한다. 실기 설치 불가·미실행·실패는 R4 보류로 남긴다.

### 8.5 검증 증거와 iPhone 절차

1. **D3 전후** 기존 자막·설정(진행 §12.5)과 대조한다. Mac 격리 사본에서 Expo prebuild -p ios, pod install, Xcode 빌드(진행 §12의 기존 절차)를 거친다. 새 .app의 Info.plist 두 값과 번들 식별자, 확장·위젯 포함 여부, 언어 리소스를 확인한다. 기본 OFF에서 새 선택 미노출, 확인용 ON에서 네 항목 노출을 확인한다. 설치본의 빌드 식별값·기종·iOS·언어·실행 환경을 남긴다.
2. **R4 손 조작** 해당 ON 빌드에서 VoiceOver를 끄고 일반 시험 노트의 표지를 현재와 다른 값으로 바꾼다. 백지가 기본이면 콘크리트 → 슬레이트 → 먹 → 백지 순으로 각각 저장 → 앱 완전 종료 → 재실행 → 같은 노트 재편집에서 선택과 표시가 유지되는지 기록한다.
3. **R4 VoiceOver** 같은 iPhone에서 한국어 VoiceOver를 켜고 각 미선택 표지로 쓸어 이동한다. 이름·역할·상태를 직접 듣고 두 번 두드린 뒤 새 항목 선택과 이전 항목 해제를 다시 초점 이동해 확인한다. 네 이름별 실제 낭독과 선택 전후를 기록하고 일반 버튼·제목도 비교한다. 한국어 표현이 달라도 의미로 판정한다.
4. **판정** 표지별 손 조작과 VoiceOver 결과를 각각 남기고 두 항목 모두 통과하면 R5에 따라 R-2 수용을 기록한다. D3 한국어 낭독 결과도 별도 기록한다. 현재 새 빌드·실기·타깃 검사 모두 미실행. 수용만으로 일반 개방하거나 배포하지 않는다.

### 8.6 후속 승인 범위 보완 및 D3 판정 (2027-01-02)

- §8.4에서 분리한 React Native 0.88.0 `RCTI18nStrings.bundle/ko.lproj/Localizable.strings` 누락 키(`-klAA4UZ`, `fQm6AybK`, `pOmNq0xe`) 보완을 사용자 후속 승인으로 범위에 포함했다([진행 §12.8](../진행_WP-7R.md)). `app/app.json` 본 앱 `ko` 선언과 함께 Expo config plugin(`app/scripts/withKoreanVoiceOver.js`)·빌드 단계 스크립트(`app/scripts/ios/korean-voiceover.sh`)·타깃 테스트(`app/test/ios_voiceover.test.js`)를 추가했으며, `node_modules`·원본 Pods·서명 완료 파일·의존성 버전은 수정하지 않는다.
- 실제 iPhone 17(iOS 27.2.1 `ko-KR`, 개인 팀 개발 서명 시험본 · App Groups 제외) 자동 검증에서 **D3 실기 VoiceOver 출력 기준 통과**를 확인했다([결과 §7](../결과/WP-7R-4_새표지쓰기.md)). 실제 사람의 손 조작과 음성 청취는 미확인이므로 R5에 따른 R-2 수용 보류·일반 신규 표지 OFF·WP-9-2 O1~O5 개방 순서·12/14 사진 가로 이탈 미수정·WP-8 미착수를 유지한다.
