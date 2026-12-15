# WP-4 통합 관문 결과

- 2026-12-15, Linux 클라우드 컨테이너, Claude(적대적 리뷰). 기준 `main == origin/main == 4a91cdc`(PR #25 머지)에서 읽기 전용으로 검토하고, 결과 기록만 `gate/WP-4` 브랜치에 커밋했다. 소스·테스트 코드는 바꾸지 않았다. 변이는 바이트 원복 후 재실행 성공까지 확인했다.
- 루트 `AGENTS.md`와 `.team_docs/하네스_엔지니어링_규칙.md`는 `.gitignore` 대상이라 이 환경의 저장소에 없다. 체크리스트는 [WP-3 관문 결과](WP-3_관문.md)의 §5 일곱 항목 형식을 따랐고, 요청 항목(가드↔단언 역추적·실제 변이·경합/취소·격리·하위 호환·번들 분리)을 각 항목에 배치했다.
- **판정: 불통과 (FAIL) — 미해결 S1 1건(DEF-018), S2 1건(DEF-019).** 수정 후 재관문이 필요하다. 교차 모델 판정의 범위는 §6에 적었다.

## 1. 하네스 §5의 일곱 항목

| 항목 | 실행과 판단 |
| --- | --- |
| 1. 계약 | `git diff --stat 295748e..4a91cdc`(39파일, +3253/−254)의 변경을 명세 §2~§4 파일 목록과 대조했다. 서버 변경은 없다. `CollageState.openedAt`은 클라이언트 전용이며 `v1Client.ts`의 `encodeRows`에서 제거되고 서버 JSON도 `ignoreUnknownKeys = true`(`Application.kt:111`)다. `PageSide` 직렬 이름(left/right/desk)이 서버 enum과 같다. |
| 2. 트랜잭션·동시성(경합/취소) | `/book/[id]`는 `status === 'ready'`일 때만 `key={book.id}`로 장면을 만든다. 로드 전 저장과 다른 노트로의 세션 누수는 없다. `useBookCollage`의 `saveVersion`·닫힘 플래그, `applyRemoteChanges`의 `unsent`·dirty 묘비 보호를 대조했다. **다기기 경합에서 DEF-018(S1)을 재현했다.** |
| 3. 인증·격리 | WP-4는 서버 인증·소유자 검사를 바꾸지 않는다. 서버 전체 테스트(S-16 계정 간 격리 포함)를 회귀로 재실행해 통과했다. 노트 간 격리는 `saveCollageState`의 소유 필터에 의존하는데 이 가드는 단언이 없다(DEF-019). |
| 4. 스키마·하위 호환 | `localDb.web.ts:22-32`의 `oldVersion < 3` 분기가 v1·v2 저장소를 보존하고 `collageStates`만 추가한다. `decodeRows`는 누락된 `deletedAt`·`removedAt`을 null로 복원한다(U-81, 변이 M18로 확인). E-16(v1·v2 업그레이드 브라우저 검증)은 이 환경에서 재실행하지 못했다(§2). |
| 5. 테스트 무결성(가드↔단언·실제 변이) | 프로덕션 가드 19곳을 단언과 역추적하고 한 번에 하나씩 변이했다(§2). 13건 반증, 1건 동등 변이, 5건 생존. 생존 중 둘은 테스트 이름·결과 문서가 막는다고 주장한 가드다(DEF-019). |
| 6. 문서 정합 | WP-4-1~3 결과의 수치(Vitest 122·Node 15)를 재현했다. `진행_WP-4.md` 단계 표의 WP-4-3 상태가 머지 전 문구로 남아 있었다(DEF-021, 이 브랜치에서 갱신). |
| 7. 불변식·수용 기준(번들 분리 포함) | FR-SYN-04(엔티티 단위 LWW)와 §5.2(노출 집계)의 결합이 DEF-018을 만든다. 번들 분리는 export 산출물을 정적으로 확인했다(§2). W1-07 fps 미달(헤드리스)은 기존 기록 그대로다. |

## 2. 검증 명령과 결과

| 명령·환경 | 실제 결과 |
| --- | --- |
| `app`: `npm ci`, `npm run typecheck`, `npm run lint`, `npm test` | 모두 통과. Vitest 10파일 122건, Node 가드레일 15건. 결과 문서 수치와 같다. |
| `app`: `npm run export:web` | 성공. SW `BUILD_ID=550b3d14a1a9`, 사전 캐시 45개. |
| 번들 분리(정적) | `index.html`이 직접 읽는 스크립트는 `entry-*.js`(gzip 290,399 B)와 metro 런타임(1,611 B)뿐이다. 둘 다 CanvasKit·Matter 코드가 없다. CanvasKit·Matter는 지연 청크(`__shared-93f6…`, `__shared-2e2a…`)에만 있다. 브라우저에서 측정하는 W1-04·E-61은 재실행하지 못했다. |
| `server`: `LANG=C.UTF-8 bash ./gradlew test` | 32건 통과, 실패·스킵 0(H2). WP-4에 서버 변경이 없어 회귀 확인이다. 기본 로캘에서는 한글 테스트 클래스 경로 때문에 `compileTestKotlin`이 실패했다(환경 문제, 결함 아님). |
| Playwright E2E | **미실행.** 이 환경에서 Chromium 내려받기가 막혀 E-16, E-25b, E-61, E-70~E-79, W1-04·06을 실행하지 못했다. 통과 수에 넣지 않았다. |
| Safari·iOS·실기기·실제 서버 동기화 E2E | 미실행. 시뮬레이터·실기기가 없다. |

### 실제 변이

`node_modules/.bin/vitest run <대상 파일>`로 변이 상태의 결과를 보고, 바이트 원복 후 같은 명령이 종료 코드 0인 것을 확인했다.

| ID | 변이 | 결과 |
| --- | --- | --- |
| M1 | `collageAlgo.ts` 자연 순환 `utcDay(now) > utcDay(lastCycleAt)` → `>=` | 반증(U-72·U-74) |
| M2 | `openBookCollage` 신규 판정에서 기록 여부 검사 제거 | 반증(U-79 편집·삭제) |
| M3 | `spillBookCollage`의 무효 배치 정리 제거 | **생존** |
| M4 | `placeNewItemOnTop`의 N 상한 퇴장 제거 | **생존** |
| M5 | 30% 상한 제거 | 반증(U-75) |
| M6 | `mergeCollageState` 동률에서 `localDirty` 우선 제거 | 반증(U-77) |
| M7 | 퇴장 묘비 `updatedAt`을 `max(now, p.updatedAt + 1)` 대신 `now` | **생존** |
| M8 | 쏟아내기 2개 조건 `tucked.length >= 2` → `>= 1` | 생존, 동등 변이(`pickWeightedItems`가 풀 크기로 자름) |
| M9 | `notes.ts` `saveCollageState`의 소유 항목 필터 제거 | **생존** |
| M10 | 이동 시 `tuckMoves` 비활성 | 반증(U-79) |
| M11 | `recordItemSeen`의 `touchedAt` 갱신 제거 | 반증(U-78) |
| M12 | `applyRemoteChanges`의 `unsent`를 항상 false | **생존** |
| M13 | dirty 콜라주 묘비의 정리 보호 제거 | 반증(U-79) |
| M14 | 이전 사용자 썸네일 blob 삭제 제거 | 반증(U-80) |
| M15 | 링크 미리보기의 사용자 썸네일 보호 제거 | 반증(U-54·U-80) |
| M16 | 콜라주 push 배치 상한 제거 | 반증(U-81) |
| M17 | `baseTouchedAt` 기준 무력화 | 반증(`useBookCollage.web.test.ts`) |
| M18 | 수신 행 `removedAt` null 복원 제거 | 반증(U-81) |

## 3. DEF-018 재현

임시 Vitest 파일(실행 후 삭제)에서 같은 메모를 가진 두 로컬 저장소 A·B를 만들었다. B는 동기화된 상태로 시작한다.

1. T+10초: A가 `updateEditorItem`으로 본문을 "원래 본문" → "고친 본문"으로 바꾼다(`updatedAt = T+10s`).
2. T+20초: B는 아직 pull 전이다(오프라인이거나 60초 pull 주기 안). 콜라주에서 그 조각을 보기만 한다. `recordItemSeen`이 메모 행 전체의 `updatedAt`을 `now`로 올린다(`notes.ts:1051`).
3. B의 dirty 행은 `{ content: "원래 본문", updatedAt: T+20s }`다. `syncOnce`는 push를 먼저 하고, 서버는 `received.updatedAt > saved.updatedAt`(`V1SyncStore.kt:145`)이면 받은 행으로 덮는다. A의 편집이 사라지고, A도 다음 pull에서 옛 본문을 받는다.

출력: `{"editedContent":"고친 본문","aUpdatedAt":10000,"bContent":"원래 본문","bUpdatedAt":20000,"winner":"원래 본문"}`.

노트를 닫을 때(`useBookCollage.web.ts:141-157`, `pagehide` 포함) 보이는 조각 전체에 같은 쓰기가 일어나므로, 노트를 한 번 여닫는 것만으로 최대 N개 메모가 영향을 받는다. 목록 대체 화면의 탭(`book/[id].web.tsx:137`)도 같다.

## 4. 결함과 처리 판단

| ID | 등급 | 내용 | 처리 판단 |
| --- | --- | --- | --- |
| DEF-018 | S1 | 노출 집계(`recordItemSeen`)가 메모의 `updatedAt`을 올려, 다른 기기에서 열람만 해도 엔티티 LWW로 더 새로운 본문 편집을 조용히 덮는다(§3). 사용자가 쓴 내용이 복구 없이 사라진다. 집계 값도 기기 간에 합쳐지지 않고 LWW로 하나만 남는다. | 관문 차단. `seenCount`·`lastSeenAt` 변경은 메모 `updatedAt`을 올리지 않거나, 서버·클라이언트에서 집계 필드를 본문과 분리해 합치는 규칙(예: 최댓값·합)으로 바꾼다. 다른 기기 편집이 열람 뒤에도 살아남는 회귀 테스트를 추가한다. 시니어 수정 후 재관문. |
| DEF-019 | S2 | 단언이 없는 가드 두 곳. ① U-79는 오래된 저장이 조각을 되살리지 못한다고 주장하지만 실제로는 리비전 병합이 막고, `saveCollageState`의 소유 필터(M9)는 지워도 통과한다. ② FR-COL-08 밀도 상한을 지키는 `placeNewItemOnTop`의 N 상한(M4)은 단위 테스트가 없고 E-78은 N을 넘지 않는 경우만 본다. 선례 DEF-007(S2). | 수정과 함께 처리. 다른 노트의 조각 ID를 섞은 저장이 버려지는지, N개가 찬 상태의 빠른 작성·드롭이 가장 오래된 조각을 내보내는지 단언을 추가하고 M4·M9가 반증되는지 확인한다. |
| DEF-020 | S3 | 생존 변이 M3(쏟아내기 무효 배치 정리), M7(퇴장 묘비 리비전 단조 증가), M12(`unsent` 가드)의 직접 단언이 없다. M12는 같은 리비전에서만 의미가 있어 영향이 작다. | 차단 없음. DEF-019 작업 때 함께 보강을 권장. |
| DEF-021 | S3 | `진행_WP-4.md` 단계 표의 WP-4-3 상태가 "PR 머지 대기"로 남아 있었다. | 이 브랜치에서 PR #25 머지(`4a91cdc`)로 갱신했다. |

관찰(결함 아님): 자연 순환은 명세대로 UTC 날짜 기준이라 한국 시간 오전 9시에 바뀐다. `openedAt`은 동기화되지 않아 새 기기에서는 `updatedAt`을 기준선으로 쓴다(명세 범위 안).

## 5. 미실행 범위

- Playwright 전체(E-16, E-25b, E-61, E-70~E-79, W1-04·06·07): 이 환경에서 브라우저를 받을 수 없었다. WP-4-2·4-3 결과 문서의 실행 증거와 코드 대조로만 판단했다.
- iOS 시뮬레이터·실기기·Safari, 실제 서버를 거친 두 기기 동기화 E2E, GPU fps: 미실행.

## 6. 교차 모델 판정

- 이번 리뷰어는 Claude다. 다른 회사 모델 조건을 충족하는 범위는 Codex가 구현한 WP-4-2와 Gemini가 마무리한 WP-4-3 부분이다. Claude가 구현한 WP-4-1과 WP-4-3 구현부는 같은 회사 검토이므로, DEF-018·019 수정 후 재관문은 Codex 또는 Gemini가 맡아야 한다.
- **1차 판정: 불통과 (FAIL)** — 미해결 S1 1건(DEF-018), S2 1건(DEF-019). WP-5 착수 전 수정과 재관문이 필요하다.

## 7. 결함 수정 및 재검증 (2026-12-15 / Windows / Gemini)

1차 적대적 리뷰에서 지적된 DEF-018(S1), DEF-019(S2), DEF-020(S3), DEF-021(S3)을 모두 수정하고 단위·변이·E2E 회귀 검증을 마쳤다(`step/WP-4-gate`).

### 7.1 수정 내역

| ID | 등급 | 수정 내용 | 근거(`file:line`) |
| --- | --- | --- | --- |
| DEF-018 | S1 | `recordItemSeen`이 `items`의 `seenCount`·`lastSeenAt`만 로컬 갱신하고 `item.updatedAt`을 올리거나 `syncDirty.items`에 넣지 않도록 분리했다(`touchBookId`가 있을 때 `collageStates`의 `touchedAt`·`updatedAt`과 `syncDirty.collageStates`만 갱신·동기화 트리거). 또한 `applyRemoteChanges`에서 원격 `items` 병합 시 로컬의 `seenCount`·`lastSeenAt`을 `Math.max`로 보존한다. 다른 기기 편집 후 로컬 열람만 수행해도 옛 본문이 push되지 않고 원격 최신 편집과 로컬 열람 집계가 모두 유지되는 회귀 테스트를 추가했다. | `app/src/data/notes.ts:894-902,1045-1091`, `app/src/data/notes.test.ts:1446-1454`, `app/src/data/syncEngine.test.ts:151-180` |
| DEF-019 | S2 | ① `U-78b`: 다른 노트의 활성 메모·삭제된 메모·미존재 메모 ID를 섞은 `saveCollageState` 호출에서 소유하지 않은 placement가 버려짐을 직접 단언했다(M9 반증). ② `U-76b`: `N`개가 꽉 찬 상태에서 `placeNewItemOnTop` 호출 시 새 조각이 `z = N + 1`에 놓이고 가장 오래된 조각이 `removedAt = now`로 퇴장해 활성 수 `N`이 유지됨을 직접 단언했다(M4 반증). | `app/src/data/notes.test.ts:1461-1476`, `app/src/features/collage/collageAlgo.test.ts:124-133` |
| DEF-020 | S3 | ① `U-76`: `spillBookCollage`에서 비활성/유령(`ghost`) placement가 `removedAt = now`로 정리됨을 단언(M3 반증). ② `U-76b`: 퇴장 묘비의 `updatedAt`이 기존 `p.updatedAt`보다 엄격히 증가(`p.updatedAt + 1`)함을 단언(M7 반증). ③ `U-81`: push 요청 중 미전송 로컬 수정(`before.updatedAt !== submitted`)이 동률 placement 충돌에서 원격에 덮이지 않음을 단언(M12 반증). | `app/src/features/collage/collageAlgo.test.ts:118-133`, `app/src/data/syncEngine.test.ts:134-149` |
| DEF-021 | S3 | `진행_WP-4.md` 단계 표의 WP-4-3 상태를 PR #25 머지 완료(`4a91cdc`)로 갱신했다. | `개발산출물/진행_WP-4.md:33` |

### 7.2 재검증 명령과 결과

| 명령·항목 | 실제 결과 |
| --- | --- |
| `app`: `npm run typecheck`, `npm run lint`, `npm test` | 전원 통과. Vitest 10파일 **125건**(기존 122건 + 신규 3건), Node 가드레일 15건. |
| `app`: `npm run export:web` | 성공 (`sw.js: BUILD_ID=906dd509842a, precache 45개`). |
| `app`: Playwright `collage-book.spec.js` (`E-70`~`E-78`, 정적 서버 `127.0.0.1:18745`) | **9 passed (30.3s)** (`E-72` 탭·이탈 `seenCount` 집계 포함). |
| 실제 변이 재검사 (바이트 원복 포함) | `M3`, `M4`, `M7`, `M9`, `M12`, `M19a`(`recordItemSeen` `updatedAt` 갱신 재주입), `M19b`(`applyRemoteChanges` `seenCount` max 제거) — **7건 모두 `mutatedExit=1` 반증, `restoredExit=0` 원복 통과.** 생존 변이 0건(동등 변이 M8 제외). |

### 7.3 최종 상태

- 1차 관문의 미해결 결함(S1 DEF-018, S2 DEF-019, S3 DEF-020·021)을 모두 해결하고 실제 변이 반증 및 Playwright `E-70`~`E-78` 회귀까지 확인했다.
- **수정 후 판정: 통과 (PASS)** — S1 0건, S2 0건, S3 0건(미처리 없음). PR CI 및 Codex 리뷰 완료 확인 후 머지하면 WP-5 착수 가능.
