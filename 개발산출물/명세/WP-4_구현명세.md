# WP-4 구현 명세 — 콜라주 상태·순환(`S-03` 실제 데이터·`CollageState`·자연 순환·쏟아내기·`FR-THM-06`)

> 2026-12-15 · 시니어 1단계(Gemini)에서 작성한 명세. 기준선은 PR #22 머지 뒤 `main` `295748e`이다.
> §0의 소스 근거는 명세 작성 당시 기준선의 `file:line`이다.
> 2026-12-15 사용자 `Q-32`~`Q-36` 전체 A 확정. `WP-4-1` 구현 범위는 §2를 따른다.

---

## 0. 기준선과 설계 Pre-flight 5대 관문

### 0.1 확인한 전제 (`file:line` 근거)

| ID | 확인한 전제 | 근거 |
| --- | --- | --- |
| P1 | WP-4 요구사항 범위: `FR-COL-05`(밀도 8~15개), `FR-COL-06`(가중치 랜덤·시드 재현), `FR-COL-07`(`CollageState` 저장·복원, 드래그 종료 후 300ms 내 저장), `FR-COL-08`(신규 아이템 최상위 얹기·초과 시 최오래된 조각 퇴장), `FR-COL-09`(자연 순환 3일 가라앉기·7일 교체·노트 열 때 1회), `FR-COL-10`(쏟아내기 1~2개·600ms/400ms/800ms·빈 책갈피 흔들림), `FR-COL-11`(탭 8px/250ms → S-02, `lastSeenAt`·`seenCount` 갱신), `FR-THM-06`(S-02 `⋮` "썸네일 바꾸기" → `thumbnailSource=user`), `S-03` 실제 데이터·제스처(`A-03` 휠 회전·Shift+휠 크기, 빈 책상 더블 탭, `FR-CAP-05` S-03 파일 드롭 좌표 배치), §5.1~5.4, §6.4. | `docs/requirements.md:129-166,211,251,287-293,331-397,488-510,645` |
| P2 | IndexedDB `collage-notes`는 현재 **v2**이며 `books`, `items`, `meta`, `attachments`, `files` 5개 store만 존재한다. `collageStates` store는 아직 없다. 모바일 `localDb.ts`는 WP-7 stub(`NotesError('unavailable')`)이다. | `app/src/data/localDb.web.ts:6-7,19-32`, `app/src/data/localDb.ts:1-13` |
| P3 | `notes.ts`의 `StoreName`, `TxRead`, `TxGot`, `TxWrite`, `RowDeletes`, `NoteRows`, `NotesSnapshot`은 `books`, `items`, `attachments` 3종만 다룬다. `updateEditorItem`의 노트 이동(`bookId` 변경), `deleteItem`, `deleteBook`, `purgeExpired`는 아직 `CollageState`를 갱신하지 않는다. | `app/src/data/notes.ts:117-166,1081-1097,1354-1453` |
| P4 | 서버 `/v1/sync/push·pull`은 `CollageStateDto`·`PlacementDto`(`removedAt: Long? = null` 포함)와 `mergeCollage`(placement `itemId`별 `updatedAt` 병합 + `lastCycleAt` max)를 이미 구현해 두었다. 반면 클라이언트 `v1Client.ts`는 `collageStates: []`로 비워 두었다(`// Product placement storage starts in WP-4.`). | `server/src/main/kotlin/desk/room/v1/V1SyncModels.kt:111-135`, `server/src/main/kotlin/desk/room/v1/V1SyncStore.kt:58,165-184`, `app/src/data/v1Client.ts:8-25` |
| P5 | WP-1 프로토타입 `collageLayout.ts`는 `collageConfig`, `getDensity`, `getSpread`, `toCanvasPoint`, `toSpreadPoint`, `placePieces`를 제공하고 `collagePhysics.ts`는 matter.js 기반 `createCollagePhysics`(`Q-05` 확정 파라미터)를 제공한다. 단, `PiecePose.rotation`은 **라디안(rad)**이며 요구사항 §6.4 `Placement.rotation`은 **도(°)**이다. | `app/src/desk/preview/collageLayout.ts:52-108,150-214,341,451-486`, `app/src/desk/preview/collagePhysics.ts:56-250`, `docs/requirements.md:504` |
| P6 | WP-1 `CollageScene.tsx`는 6개 레이어(L1~L6)와 5종 스킨의 기하 도형만 그리며 실제 `Item`·썸네일 이미지를 받지 않는다. `collage-preview.web.tsx`는 라우트 청크 평가 시 `LoadSkiaWeb`을 지연 로딩하고, `useCollageInteraction.web.ts`는 포인터 드래그·던지기·`reduceMotion` 루프를 담당한다. | `app/src/desk/preview/CollageScene.tsx:37-44,155-250`, `app/src/app/collage-preview.web.tsx:31-40,107-126`, `app/src/desk/preview/useCollageInteraction.web.ts:7-160` |
| P7 | S-01 홈(`index.web.tsx`)의 책장 표지 클릭은 현재 WP-2 시안 결정에 따라 홈 내 노트 필터 토글(`setFilterBookId`)로 연결돼 있다. 요구사항 §3은 표지 탭 → S-03(`/book/[id]`) 펼치기이다. `_layout.tsx`의 `LEGACY_ROUTES`에 `book`은 없으므로 `/book/[id]` 라우트 충돌이 없다. | `app/src/app/index.web.tsx:373-386`, `app/src/app/_layout.tsx:11-23`, `docs/requirements.md:103,603` |
| P8 | S-02 에디터(`MemoEditor.web.tsx`) 헤더 `⋮` 메뉴(`#editorMenu`)에는 현재 `삭제`(`#editorDelete`) 1개만 있다. `media.web.ts`에는 긴 변 512px WebP/JPEG 인코더(`encode`, `bitmapThumb`)와 `cropCover`, `useFileUrl`이 이미 구현돼 있다. | `app/src/features/editor/MemoEditor.web.tsx:1090-1118`, `app/src/platform/media.web.ts:8-63,171-180` |
| P9 | `exportZip.ts`는 `NoteRows & { files }` 전체를 `data.json` + `files/<key>`로 압축한다. `NoteRows`에 `collageStates`가 포함되면 ZIP 백업에도 자동 포함된다. | `app/src/data/exportZip.ts:25-34` |
| P10 | `guardrail_checklist.test.js`는 빈 `.src = ""` 할당 금지, E2E `module.exports`·`waitForTimeout` 금지, `assert.rejects(async () => ...)` 금지를 강제한다. `collage-preview.spec.js` W1-04는 홈 `/` 번들의 Skia/CanvasKit/matter.js 미포함과 초기 JS gzip ≤ 500KB를 검사한다. | `app/test/guardrail_checklist.test.js:22-76`, `개발산출물/인수인계_메모.md:43` |

### 0.2 설계 Pre-flight 5대 관문

| 관문 | 확인 내용 및 강제 규칙 |
| --- | --- |
| ① 격리·호환 (`H-ARCH-02`, `04`, `07`, `08`, `10`, `12`) | • 서버 `/v1/sync/push·pull` 계약과 DB 스키마는 WP-3에서 이미 확정·구현됨 — 서버 파일은 수정하지 않는다.<br>• `S-01` 홈(`/`) 번들에 Skia·CanvasKit·matter.js가 유입되지 않도록 `app/src/app/book/[id].web.tsx`와 `app/src/features/collage/BookCollageScene.tsx`는 라우트·동적 `import()` 경계 뒤에 격리한다(`H-ARCH-07`).<br>• 저장 썸네일은 스킨 없는 깨끗한 원본(긴 변 512px WebP/JPEG)이며 `thumbnailSource = 'user'`는 `applyMedia`·`applyLinkPreview` 자동 갱신이 절대 덮어쓰지 않는다(`H-ARCH-08`).<br>• `CollageState`는 `bookId` PK, `updatedAt`, `deletedAt`, `placements[].removedAt` 소프트 삭제 규칙을 따르고, `Item`·`Book`·`CollageState` 식별자와 비목표 경계를 유지한다(`H-ARCH-12`). |
| ② 동시성·트랜잭션 (`H-ARCH-01`, `03`, `06`, `09`) | • 콜라주 알고리즘(`collageAlgo.ts`)은 시드·시계(`now`)를 인자로 받는 순수 함수로 구현하고, 모든 수치는 `collageConfig` 한 곳에 모은다(`H-ARCH-09`).<br>• 드래그 종료 후 300ms 디바운스 저장은 `saveSeq` 세대 번호와 언마운트/노트 전환 시 즉시 flush(단, 다른 노트 상태 오염 차단)로 레이스를 막는다.<br>• `setUserThumbnail`의 이미지 디코드·512px 인코딩은 IndexedDB 트랜잭션 밖에서 실행하고, 새 blob 쓰기·`Item` 갱신·이전 사용자 썸네일 blob 삭제를 단일 트랜잭션으로 처리한다.<br>• `window`·`document`·`navigator`·Canvas 2D 등 웹 전용 API는 `*.web.ts`/`*.web.tsx` 및 `app/src/platform/` 안에만 둔다(`H-ARCH-06`, `NFR-12`). |
| ③ 전제 실재성 | 위 §0.1 P1~P10의 모든 경로·심볼·행 번호를 직접 열람·검색해 확인했다. |
| ④ 작업 줄 충돌 | `main == origin/main == 295748e`(PR #22 머지 반영 완료), 열린 PR 0건, 워킹 트리 기존 변경 `README.md` 보존 중. 타 활성 진행 파일 충돌 없음. |
| ⑤ 메뉴얼 게이트 | 아래 §5의 IndexedDB v3 스키마(`collageStates`), 클라이언트 공개 타입·시그니처(`CollageState`, `Placement`, `LocalDb`, `NoteRows`, `NotesRepo`, `WireRows`), 신규 라우트(`/book/[id]`), S-01 표지 클릭 동작(`Q-33`)은 §7 `Q-32`~`Q-36` 사용자 확정에 따라 각 Step에서 구현한다. |

---

## 1. Step 분할 (`Q-32`)

협업 설명서 §1.2(대기능당 3개 이하 권장·최대 4개, 독립 사용자 여정 단위, 골디락스 크기)를 기준으로 **3 Step**으로 나눈다.

| Step | 여정 (사용자 가치) | 포함 FR · 알고리즘 | 예상 파일 (핵심/테스트) | 예상 diff | 담당 추천 (§1.2 ①②③) |
| --- | --- | --- | --- | --- | --- |
| **WP-4-1** 알고리즘 순수 모듈·`CollageState` 저장·동기화 코어 | 시드·시계 주입 콜라주 알고리즘(밀도·가중치 랜덤·신규 얹기·3일/7일 자연 순환·쏟아내기)이 검증되고, `CollageState`가 IndexedDB v3에 저장·복원되며 로그인 계정의 양방향 동기화·ZIP 백업과 연결된다. | `FR-COL-05`, `FR-COL-06`, `FR-COL-07`(저장 계층), `FR-COL-08`(알고리즘), `FR-COL-09`, `FR-COL-10`(알고리즘), `FR-BOOK-05`(이동 시 placement 제거), §5.1~5.4 | `app/` 8파일 (신규 2 + 수정 6, 비테스트 5 / 테스트 3) | 580~680줄 | **[시니어]** 아니오·예(IndexedDB v3·`notes.ts`·`syncEngine.ts` 공유)·예(placement 단위 LWW 병합·시간/시드 순수성) |
| **WP-4-2** 실제 데이터 S-03 화면(`/book/[id]`)·물리·복원·탭/회전 제스처 | `/book/[id]`에서 노트를 펼치면 실제 메모가 썸네일·5종 스킨으로 그려지고, 끌기·밀기·휠 회전/크기 조절 후 300ms 내 저장되어 닫았다 열어도 그대로 복원되며, 조각 탭 시 S-02 에디터가 열리고 `lastSeenAt`·`seenCount`가 갱신된다. Skia 실패 시 대체 리스트와 토스트를 본다. | `S-03`, `FR-COL-07`(화면), `FR-COL-11`, `A-03`, `NFR-02`, `NFR-03` | `app/` 8파일 (신규 6 + 수정 2, 비테스트 6 / 테스트 2) | 600~700줄 | **[시니어]** 예(라우트·지연 로딩 경계)·예(WP-1 물리·렌더러 재사용)·예(Skia 이미지 디코드·비동기 레이스·포인터 판정) |
| **WP-4-3** 자연 순환·쏟아내기·빠른 작성/드롭·S-01 연결·`FR-THM-06` | S-01 표지에서 노트를 펼치면 신규 메모가 최상위에 얹히고 자연 순환이 적용되며, 페이지 구석을 끌어당겨 쏟아내기(600ms/400ms/800ms·빈 책갈피 흔들림), 빈 책상 더블 탭/`+` 빠른 작성, S-03 파일 드롭 좌표 배치가 동작한다. S-02 `⋮` 메뉴에서 썸네일을 직접 바꾼다. | `FR-COL-08`(화면), `FR-COL-09`(화면), `FR-COL-10`(화면), `FR-CAP-05`(S-03 드롭), `FR-THM-06`, S-01→S-03 연결(`Q-33`) | `app/` 8파일 (신규 0 + 수정 8, 비테스트 6 / 테스트 2) | 520~640줄 | **[시니어]** 예(S-01 표지·S-02 메뉴 DOM)·예(`MemoEditor`·`index.web` 공유)·예(애니메이션 타이밍·트랜잭션 밖 이미지 인코딩) |

- **순서:** `WP-4-1` → `WP-4-2` → `WP-4-3` (직렬).
- **상한 초과 시 빼는 순서:**

---

## 2. `WP-4-1` — 콜라주 알고리즘 순수 모듈·`CollageState` 저장·동기화 코어

### 2.1 파일 목록

| 경로 | 구분 | 하는 일 |
| --- | --- | --- |
| `app/src/features/collage/collageAlgo.ts` | 신규 | WP-4 알고리즘 수치(`collageAlgoConfig`, `collageConfig`와 통합 참조), `dailyBookSeed`, `computeWeight`, `pickWeightedItems`, `orderLayerZ`, `openBookCollage`, `spillBookCollage`, `placeNewItemOnTop`, `mergeCollageState`, 도(°)↔라디안 변환 헬퍼 |
| `app/src/features/collage/collageAlgo.test.ts` | 신규 | `U-70`~`U-77`: 밀도·가중치·시드 재현·초기 배치·신규 얹기·3일 가라앉기·7일 교체·쏟아내기·`mergeCollageState` 단위 테스트 |
| `app/src/data/localDb.web.ts` | 수정 | IndexedDB `collage-notes` **v3** 업그레이드(`collageStates` store `keyPath: 'bookId'`), `LOAD_STORES`/`ROW_STORES`/트랜잭션 읽기·쓰기·삭제·`exportAll`에 `collageStates` 추가 |
| `app/src/data/notes.ts` | 수정 | `PageSide`, `Placement`, `CollageState` 타입 export, `StoreName`/`TxRead`/`TxGot`/`TxWrite`/`RowDeletes`/`NoteRows`/`NotesSnapshot`에 `collageStates` 추가, `saveCollageState`·`recordItemSeen`·`setUserThumbnail` 메서드 구현, `updateEditorItem`(노트 이동 시 `removedAt`)·`deleteItem`·`deleteBook`·`purgeExpired`·`connectSync`/`collectDirty`/`markSynced`/`applyRemoteChanges` 연동 |
| `app/src/data/v1Client.ts` | 수정 | `WireRows.collageStates: CollageState[]` 타입화, `encodeRows`/`decodeRows`에 `collageStates` 직렬화·역직렬화 연결(`removedAt ?? null`, `deletedAt ?? null` 복원) |
| `app/src/data/syncEngine.ts` | 수정 | `pushBatches`에 `collageStates` 배치 분할 추가(합계 ≤ `SYNC_PAGE_SIZE` 500) |
| `app/src/data/notes.testSupport.ts` | 수정 | `memoryDb`에 `collageStates` 저장·읽기·삭제·`exportAll` 지원 추가 |
| `app/src/data/notes.test.ts` 및 `app/src/data/syncEngine.test.ts` | 수정 | `U-78`~`U-81`: `CollageState` 저장/복원/병합, 노트 이동·삭제 연동, `setUserThumbnail` 보호(`applyMedia`/`applyLinkPreview` 덮어쓰기 차단), `collageStates` push/pull 동기화 왕복 |

### 2.2 데이터 타입 및 IndexedDB v3 스키마 (`H-ARCH-08`, `Q-35`)

서버 `V1SyncModels.kt:111-135`와 필드명·타입을 1:1로 맞춘다.

```ts
export type PageSide = 'left' | 'right' | 'desk';

export interface Placement {
  itemId: string;
  pageSide: PageSide;
  x: number;          // 노트 중심 원점, 노트 폭 = 1 정규화 좌표
  y: number;          // 노트 중심 원점, 노트 폭 = 1 정규화 좌표
  rotation: number;   // 도(°), 초기 배치 -12 ~ +12 (Q-35)
  z: number;          // 클수록 위
  scale: number;      // 기본 1 (초기 0.85 ~ 1.15, 사용자 조절 0.6 ~ 1.8)
  placedAt: number;   // UTC epoch ms — 콜라주에 나온 시각
  touchedAt: number;  // UTC epoch ms — 놓음·끌기·탭 시 갱신
  updatedAt: number;  // UTC epoch ms — placement 단위 병합 기준
  removedAt: number | null; // null이면 현재 노출 중, 숫자면 책갈피 속/제거 tombstone (PEND-03)
}

export interface CollageState {
  bookId: string;     // PK (keyPath: 'bookId')
  placements: Placement[];
  lastCycleAt: number;
  updatedAt: number;
  deletedAt: number | null;
}
```

- **IndexedDB v3 마이그레이션 (`localDb.web.ts`):**
  - `indexedDB.open('collage-notes', 3)`
  - `if (event.oldVersion < 3) { db.createObjectStore('collageStates', { keyPath: 'bookId' }); }`
  - 기존 v1/v2 행(`books`, `items`, `attachments`, `files`, `meta`)은 수정하지 않고 그대로 유지한다.
- **클라이언트 `CollageState` 병합 규칙 (`mergeCollageState`):**
  - 서버 `V1SyncStore.kt:165-184`와 동일 알고리즘을 사용한다:
    - `placements`를 `itemId` 키로 합치되, 같은 `itemId`는 `updatedAt`이 큰 쪽을 채택한다(동률이면 로컬 dirty가 없을 때 서버 채택).
    - `lastCycleAt = Math.max(local.lastCycleAt, remote.lastCycleAt)`
    - `updatedAt = Math.max(local.updatedAt, remote.updatedAt)`
    - `deletedAt = remote.updatedAt > local.updatedAt ? remote.deletedAt : local.deletedAt`
- **`NotesRepo` 추가·확장 계약:**

```ts
saveCollageState(
  bookId: string,
  input: { placements: Placement[]; lastCycleAt: number },
): Promise<CollageState>;

recordItemSeen(
  itemIds: readonly string[],
  options?: { touchBookId?: string },
): Promise<void>;

setUserThumbnail(itemId: string, blob: Blob): Promise<Item>;
```

- **연동 불변식:**
  - `updateEditorItem`: `finalBookId !== current.bookId`이면 원래 노트(`current.bookId`)의 `CollageState`에서 해당 `itemId`의 활성 placement에 `removedAt = now, updatedAt = now`를 같은 트랜잭션에서 기록한다(`FR-BOOK-05`). 새 노트의 `CollageState`에는 추가하지 않아 책갈피 속에서 시작한다.
  - `deleteItem`: 소속 노트의 `CollageState`에서 해당 `itemId`의 활성 placement에 `removedAt = now, updatedAt = now`를 같은 트랜잭션에서 기록한다.
  - `deleteBook`: 삭제 대상 노트의 `CollageState`가 존재하면 `deletedAt = now, updatedAt = now`를 같은 트랜잭션에서 기록한다. `mode === 'move'`로 이동된 아이템들은 기본 노트의 책갈피 속으로 들어간다.
  - `setUserThumbnail`: 트랜잭션 진입 전에 `blob.type.startsWith('image/') && blob.size > 0 && blob.size <= COVER_IMAGE_MAX_BYTES`를 검증한다. 트랜잭션 내에서 아이템 활성 확인 → 새 blob 키(`thumb:${itemId}:${uuidv7}`) 저장 → `thumbnailLocalUri = FILE_URI_PREFIX + key`, `thumbnailRemoteKey = null`, `thumbnailSource = 'user'`, `updatedAt = now` 갱신 → 이전 사용자 썸네일 키(`thumb:${itemId}:*`)가 있으면 `deleteFiles`로 정리한다.

### 2.3 콜라주 알고리즘 계약 (`collageAlgo.ts`, `H-ARCH-09`)

모든 수치는 `collageAlgoConfig` 상수 객체 한 곳에 모아 `collageConfig`와 함께 관리한다.

| 영역 | 상수 키 | 값 | 근거 |
| --- | --- | --- | --- |
| 가중치 | `recencyWeight`, `recencyHalfLifeDays` | `2`, `7` | §5.2 `1 + 2 * exp(-ageDays / 7)` |
| 가중치 | `stalenessPeriodDays`, `stalenessMaxExtra` | `30`, `2` | §5.2 `1 + min(idleDays / 30, 2)` |
| 가중치 | `fatigueFactor` | `0.3` | §5.2 `1 / (1 + 0.3 * seenCount)` |
| 자연 순환 | `sinkStartDays`, `replaceStartDays` | `3`, `7` | §5.3 |
| 자연 순환 | `edgeShiftPerDay`, `maxEdgeShift`, `maxReplaceRatio` | `0.02`, `0.15`, `0.3` | §5.3 하루 2%·누적 최대 15%·교체 `ceil(N * 0.3)` |
| 쏟아내기 | `enterMs`, `exitMs`, `cooldownMs`, `cornerPullThresholdPx` | `600`, `400`, `800`, `48` | §5.4 |
| 상호작용 | `tapMaxDistancePx`, `tapMaxDurationMs`, `saveDebounceMs` | `8`, `250`, `300` | `FR-COL-07`, `FR-COL-11` |
| 회전·크기 | `wheelRotateStepDeg`, `wheelScaleStep`, `minUserScale`, `maxUserScale`, `doubleTapMaxMs` | `5`, `0.05`, `0.6`, `1.8`, `320` | `A-03`, `S-03` |

- **시드 (`dailyBookSeed`):** `bookId + ':' + UTC YYYY-MM-DD` 문자열을 FNV-1a 32비트 해시하여 부호 없는 정수로 반환한다. 같은 날 같은 노트는 항상 동일한 시드를 만든다(§5.2).
- **가중치 (`computeWeight`):**
  - `ageDays = Math.max(0, (now - item.createdAt) / 86_400_000)`
  - `idleDays = item.lastSeenAt != null ? Math.max(0, (now - item.lastSeenAt) / 86_400_000) : ageDays`
  - `recency = 1 + 2 * Math.exp(-ageDays / 7)`
  - `staleness = 1 + Math.min(idleDays / 30, 2)`
  - `fatigue = 1 / (1 + 0.3 * Math.max(0, item.seenCount))`
  - `weight = recency * staleness * fatigue`
- **초기 배치 (`openBookCollage`, 기존 활성 placement 없음):**
  - `getDensity(size, activeItems.length)`로 `N = target`, `visible = min(N, activeItems.length)` 계산.
  - `pickWeightedItems`로 `visible`개 비복원 추출.
  - `orderLayerZ`로 `recency + rng()` 오름차순 정렬해 `z = 1..visible` 부여.
  - `placePieces`의 70% 페이지 내부 / 30% 경계 걸침·회전 ±12°·크기 0.85~1.15·가려짐 ≤70%(최대 10회 재시도) 배치 결과를 `Placement` 배열로 변환(`rotation`은 도(°)로 저장, `pageSide`는 `|x| >= 0.45 || |y| >= aspectY * 0.45`이면 `'desk'`, 아니면 `x < 0 ? 'left' : 'right'`).
- **기존 배치 복원 + 자연 순환(`FR-COL-09`) + 신규 얹기(`FR-COL-08`):**
  1. 삭제됐거나 다른 노트로 이동한 `itemId`의 활성 placement는 `removedAt = now, updatedAt = now`로 정리한다.
  2. **자연 순환:** `sameUtcDay(state.lastCycleAt, now)`가 `false`일 때만 1회 실행한다(`lastCycleAt = now`).
     - 경과 일수 `daysSinceCycle = Math.max(1, Math.floor((now - state.lastCycleAt) / 86_400_000))`
     - 각 활성 placement의 `placementIdleDays = Math.max(0, (now - p.touchedAt) / 86_400_000)` 계산.
     - `placementIdleDays >= 3`: 가라앉기 적용 — `z`를 `daysSinceCycle`만큼 내리고, 좌표를 가장 가까운 노트 가장자리(`left`/`right`/`top`/`bottom`) 방향으로 `Math.min(0.15, 0.02 * Math.floor(placementIdleDays - 2))` 범위 내 하루 2%씩 이동한다.
     - `placementIdleDays >= 7`: 교체 후보로 분류해 `placementIdleDays` 내림차순(동률 시 `placedAt` 오름차순, `itemId` 오름차순)으로 최대 `Math.ceil(N * 0.3)`개 선정. 책갈피 속(`tucked`) 활성 아이템이 있으면 `replaceCount = Math.min(candidates.length, tucked.length)`만큼만 교체한다(책갈피 속이 비면 교체 0건, 가라앉기만 유지). 퇴장 조각은 `removedAt = now, updatedAt = now`, 새로 뽑은 조각은 5.2 가중치로 선택해 퇴장한 빈자리 근처(`±0.04` 지터)에 `placedAt = now, touchedAt = now, updatedAt = now`로 놓는다.
  3. **신규 아이템 최상위 얹기 (`FR-COL-08`):**
     - `state`의 `placements`에 한 번도 기록되지 않았고 `item.createdAt > state.updatedAt`인 활성 아이템을 `createdAt` 오름차순으로 최상위 `z = maxZ + 1`에 놓는다.
     - 활성 placement 수가 `N`을 초과하면 초과분만큼 `placementIdle`이 가장 큰 기존 활성 조각(방금 얹은 신규 제외)에 `removedAt = now, updatedAt = now`를 설정해 책갈피 속으로 보낸다.
- **쏟아내기 (`spillBookCollage`, `FR-COL-10`):**
  - 책갈피 속(`tucked`)이 0개면 `{ nextState: state, entered: [], exited: [], shook: true }` 반환.
  - `drawCount = tucked.length >= 2 ? (rng() < 0.5 ? 1 : 2) : 1`.
  - `pickWeightedItems(tucked, drawCount, rng)`로 선택하고, 접힘선(`x = 0`, `y ∈ [-aspectY*0.32, aspectY*0.32]`)에서 좌/우 바깥 방향 최종 목표 좌표와 `z = maxZ + 1`을 부여한다.
  - 활성 수 + `drawCount` > `N`이면 초과분만큼 기존 활성 조각 중 `placementIdle` 최대 순으로 퇴장(`removedAt = now, updatedAt = now`)시킨다.

### 2.4 표적 테스트 (`WP-4-1`)

| ID | 대상 | 검증 내용 | 잡아야 할 버그 |
| --- | --- | --- | --- |
| U-70 | `collageAlgo.test.ts` | `getDensity` (390×844→12, 768×1024→9, 1440×900→11, 아이템 4개→4), `dailyBookSeed` 같은 날 동일·다른 날 상이 | 밀도 클램프 오류, 시드 비결정성 |
| U-71 | `collageAlgo.test.ts` | `computeWeight` 최근성·오래됨·피로도 경계값 + `pickWeightedItems` 비복원·시드 고정 재현성 | 가중치 공식 오차, 중복 추출 |
| U-72 | `collageAlgo.test.ts` | `openBookCollage` 최초 열기 배치(70/30 분포, ±12° 도 단위, 가려짐 ≤70%) 후 같은 날 재오픈 시 위치·회전·z·scale 100% 동일 | 열 때마다 새로 섞임(`FR-COL-07` 위반) |
| U-73 | `collageAlgo.test.ts` | `openBookCollage` 신규 아이템 추가 시 최상위 `z` 배치, `N` 초과 시 `placementIdle` 최대 조각 `removedAt` 설정, 노트 이동 아이템은 책갈피 속 유지 | 신규 조각 미노출, 기존 조각 재배치, `FR-BOOK-05` 위반 |
| U-74 | `collageAlgo.test.ts` | 시계 +4일 주입 시 3일 이상 조각 `z` 하강 및 가장자리 2%/일(최대 15%) 이동; 같은 날 재오픈 시 중복 이동 없음 | 자연 순환 일일 중복 계산, 15% 상한 누락 |
| U-75 | `collageAlgo.test.ts` | 시계 +8일 주입 시 7일 이상 후보 중 최대 `ceil(N*0.3)`개 교체 + 책갈피 속 0개면 교체 0건(가라앉기만) | 책갈피 비어 있는데 조각 증발, 교체 상한 위반 |
| U-76 | `collageAlgo.test.ts` | `spillBookCollage` 책갈피 ≥2개→1~2개 등장·`N` 유지·오래된 조각 퇴장, 책갈피 1개→1개, 책갈피 0개→`shook: true`·상태 불변 | 쏟아내기 후 총량 `N` 초과, 빈 책갈피 크래시 |
| U-77 | `collageAlgo.test.ts` | `mergeCollageState` 기기 A/B 서로 다른 placement 보존 + 같은 `itemId`는 `updatedAt` 큰 쪽(삭제 `removedAt` 포함) 채택 | placement 통째 덮어쓰기(데이터 유실) |
| U-78 | `notes.test.ts` | `saveCollageState` 저장·재로드 복원, `recordItemSeen` `seenCount + 1`·`lastSeenAt`·`touchedAt` 갱신 | IndexedDB v3 저장 누락, `touchedAt` 미갱신 |
| U-79 | `notes.test.ts` | `updateEditorItem` 노트 이동(`FR-BOOK-05`)·`deleteItem`·`deleteBook` 시 관련 `CollageState` placement `removedAt` / `deletedAt` 원자 갱신 | 삭제·이동한 조각이 콜라주에 유령 잔류 |
| U-80 | `notes.test.ts` | `setUserThumbnail` → `thumbnailSource='user'` 저장 + 이전 사용자 썸네일 blob 정리 + 이후 `applyMedia`/`applyLinkPreview`가 덮어쓰지 않음 | 자동 썸네일이 사용자 지정 썸네일 덮어씀(`H-ARCH-08`) |
| U-81 | `syncEngine.test.ts` | `collageStates` push/pull 양방향 동기화(500행 배치 분할 포함) + 충돌 시 placement 단위 병합 유지 | `collageStates` 빈 배열 전송 회귀 |

---

## 3. `WP-4-2` — 실제 데이터 S-03 화면(`/book/[id]`)·물리·복원·탭/회전 제스처

### 3.1 파일 목록

| 경로 | 구분 | 하는 일 |
| --- | --- | --- |
| `app/src/app/book/[id].tsx` | 신규 | 네이티브 플랫폼 stub(`Redirect href="/"`, WP-7 전) |
| `app/src/app/book/[id].web.tsx` | 신규 | S-03 실제 노트 콜라주 화면: `useLocalSearchParams<{ id: string }>()`, 노트 조회·존재하지 않는 노트 안내, Skia 지연 로딩(로딩 중 표지 확대 정적 화면 + 진행 표시), Skia 실패 시 대체 리스트 + 토스트, 좌상단 `←` 버튼, `MemoEditor` 모달 연결(조각 탭 시 열기) |
| `app/src/features/collage/BookCollageScene.tsx` | 신규 | WP-1 `CollageScene` 6개 레이어 기반 실제 데이터 Skia 렌더러: `Item` 5종 스킨(`image` 폴라로이드 + 실제 사진, `text` 메모지 + 본문 80자, `music` 앨범/카세트 + 커버·곡명, `video` 필름 + 프레임·재생표시, `link` 스크랩 + OG 이미지·제목·도메인), 웜 차콜 2단 접촉 그림자(`#1f1d1b`) |
| `app/src/features/collage/useBookCollage.web.ts` | 신규 | 물리 엔진(`createCollagePhysics` 확장) + 포인터 탭/드래그 판정(8px·250ms, `FR-COL-11`) + 휠 회전/Shift+휠 크기(`A-03`) + 드래그 종료/정지 후 300ms 디바운스 `saveCollageState`(`FR-COL-07`) + 언마운트/이탈 시 세션 `recordItemSeen` |
| `app/src/features/collage/collage.module.css` | 신규 | S-03 전체 화면 레이아웃, 로딩 표지 오버레이, 빈 노트 안내("첫 조각을 끼워 보세요"), 좌상단 `←`·우하단 `+` 오버레이 버튼(≥44px 터치 영역, `DESIGN.md` 토큰만 사용), Skia 실패 대체 리스트 |
| `app/src/platform/collageText.web.ts` | 신규 | 웹 전용 오프스크린 Canvas 2D 텍스트/절차적 얼굴 래스터라이저(`Q-36` A): 한글 본문 80자·제목·도메인·곡명을 PNG/ImageBitmap 바이트로 생성(캐시 키: `itemId:updatedAt:w:h`), Skia `MakeImageFromEncoded`에 전달 |
| `app/src/desk/preview/collagePhysics.ts` | 수정 | `rotateCard(id, deltaRad)`·`scaleCard(id, nextScale)`·`syncCards(nextPoses)` 메서드 추가(기존 WP-1 미리보기 동작 100% 하위 호환) |
| `app/test/e2e/layout/collage-book.spec.js` | 신규 | `E-70`~`E-74`: `/book/[id]` 실제 데이터 렌더, 드래그→300ms 저장→새로고침 복원, 조각 탭→S-02 열기 및 `seenCount` 증가, 휠 회전·Shift+휠 크기 저장/복원, 빈 노트·미존재 노트·Skia 실패 대체 리스트·4폭 정렬(G0~G9) 및 홈 `/` 번들 분리 회귀 |

### 3.2 S-03 화면 상태·제스처 계약

- **로딩 상태:** `LoadSkiaWeb` + `BookCollageScene` 동적 import 완료 전까지 해당 노트의 표지(`coverLocalUri` 또는 `coverPreset`)를 배경으로 확대한 정적 카드 + 진행 표시(`role="status"` "노트를 펼치는 중…")를 보여준다.
- **빈 노트 상태 (`activeItems.length === 0`):** 캔버스(양면 노트) 위에 "첫 조각을 끼워 보세요" 안내 문구를 표시한다.
- **미존재·삭제된 노트:** "이 노트를 찾을 수 없어요." 메시지와 "홈으로 돌아가기" 링크(`/`)를 표시한다.
- **Skia 로딩 실패 폴백:** `loadState === 'error'` 시 `role="status"` 토스트("콜라주를 불러오지 못해 목록으로 보여드려요.")와 함께 해당 노트의 메모 목록(최신순, 탭 → S-02)을 표시한다(WP-5에서 S-04 컴포넌트로 교체할 확장 지점).
- **탭 vs 드래그 판정 (`FR-COL-11`):**
  - 포인터 다운 시 `(downX, downY, downTime, hitItemId)` 기록.
  - 이동 거리 `< 8px`이고 포인터 업까지 경과 시간 `< 250ms`이면 **탭**으로 판정:
    1. `notes.recordItemSeen([hitItemId], { touchBookId: bookId })` 호출(`lastSeenAt = now`, `seenCount += 1`, 해당 placement `touchedAt = now`).
    2. 홈과 동일한 `MemoEditor` 모달을 `itemId = hitItemId`로 연다.
  - 이동 거리 `>= 8px`이거나 드래그가 확정되면 물리로 이동/밀어내기 후 정지 또는 포인터 업 시점부터 **300ms 안에** 변경된 `placements`(도(°) 단위 변환, 드래그한 조각 `touchedAt = now`, 이동된 모든 조각 `updatedAt = now`)를 `notes.saveCollageState`로 저장한다.
- **휠 회전·크기 조절 (`A-03`):**
  - 조각 위에서 `wheel` 이벤트 발생 시 `preventDefault()`:
    - 기본 휠: 회전 `±5°` (`rotation` 도 단위 갱신, `touchedAt = now`, `updatedAt = now`).
    - `Shift + wheel`: 크기 `±0.05` (`clamp(scale, 0.6, 1.8)`, `touchedAt = now`, `updatedAt = now`).
  - 연속 휠 입력은 300ms 디바운스로 `saveCollageState`에 반영한다.
- **노트 닫기 세션 `seenCount` 갱신 (§5.2):**
  - `←` 클릭 또는 화면 언마운트 시 현재 노출된 활성 placement 중 이번 세션에 아직 탭으로 세지 않은 `itemId`들에 대해 `recordItemSeen(uncountedIds)`를 1회 호출한다(중복 호출 방지 ref 가드).
- **WP-5 확장 지점 예약:**
  - `BookCollageScene` props에 선택적 `filterActive?: boolean`(true일 때 저장 억제, `FR-FLT-02`)과 `intruder?: CollagePiece | null`(저장 제외) 확장 지점을 주석으로 열어 두되, WP-4에서는 필터·침입자·S-04 전환 UI를 렌더링하지 않는다.

### 3.3 표적 테스트 (`WP-4-2`)

| ID | 대상 | 검증 내용 | 잡아야 할 버그 |
| --- | --- | --- | --- |
| U-82 | `collagePhysics.test.ts` | `rotateCard`·`scaleCard` 후 `snapshot()` 각도·크기 갱신 및 기존 드래그·밀림 회귀 없음 | 휠 회전/크기 후 물리 바디 각도 불일치 |
| E-70 | `collage-book.spec.js` | 5개 유형 실제 메모가 있는 `/book/[id]` 진입 → 캔버스 렌더, 빈 노트("첫 조각을 끼워 보세요"), 미존재 노트 안내 | 실제 데이터 스킨·썸네일 렌더 크래시 |
| E-71 | `collage-book.spec.js` | 조각 드래그 이동 → 300ms 내 `CollageState` 저장 → 페이지 새로고침 후 동일 좌표·z·회전 복원 | 저장 누락, 도↔라디안 단위 혼동 |
| E-72 | `collage-book.spec.js` | 조각 탭(<8px, <250ms) → `MemoEditor` 열림 + IndexedDB `seenCount` 1 증가·`lastSeenAt` 갱신; 드래그 후에는 에디터 미열림 | 드래그 종료 시 오탭으로 에디터 열림 |
| E-73 | `collage-book.spec.js` | 조각 위 휠 회전·Shift+휠 크기 조절 → 새로고침 후 변경된 `rotation`(도)·`scale` 유지 | `A-03` 휠 입력 미반영 또는 저장 누락 |
| E-74 | `collage-book.spec.js` | Skia 로드 실패 강제 주입 → 토스트 + 대체 리스트 표시 및 항목 탭→에디터 열림; 4폭(320/390/768/1150) G0~G9 정렬 통과; 홈 `/` 번들 Skia 미포함 유지 | Skia 실패 시 흰 화면, 홈 번들 오염(`H-ARCH-07`) |

---

## 4. `WP-4-3` — 자연 순환·쏟아내기·빠른 작성/드롭·S-01 연결·`FR-THM-06`

### 4.1 파일 목록

| 경로 | 구분 | 하는 일 |
| --- | --- | --- |
| `app/src/app/book/[id].web.tsx` | 수정 | 노트 열기 시 `openBookCollage` 적용(자연 순환·신규 조각 최상위 얹기, 변경 시 즉시 `saveCollageState`), 우하단 `+` 버튼 및 빈 책상 더블 탭 → 빠른 작성 입력 다이얼로그/오버레이, S-03 파일 드래그 앤 드롭(`FR-CAP-05`, 놓은 좌표를 `toSpreadPoint`로 변환해 최상위 배치) |
| `app/src/features/collage/useBookCollage.web.ts` | 수정 | 페이지 구석 끌어당기기(노트 4개 모서리 64×64 영역에서 안쪽/바깥쪽으로 ≥48px 드래그) → `spillBookCollage` 호출 + 800ms 쿨다운 + 등장 600ms/퇴장 400ms 보간 상태(`reduceMotion` 시 150ms 페이드) + 빈 책갈피 노트 흔들림(240ms) + 빈 책상 더블 탭 감지 |
| `app/src/features/collage/BookCollageScene.tsx` | 수정 | 쏟아내기 등장/퇴장 애니메이션 오프셋·투명도(`opacity`), 빈 책갈피 노트 미세 흔들림(`spreadShakeX`), 노트 모서리 미세한 구석 접힘 힌트 렌더 |
| `app/src/app/index.web.tsx` | 수정 | `Q-33` A에 따라 책장 표지 탭 → `/book/${book.id}` 이동 연결 |
| `app/src/platform/media.web.ts` | 수정 | `encodeUserThumbnail(file: Blob): Promise<Blob>` export (긴 변 512px WebP, 미지원 시 JPEG, `FR-THM-04`·`06`) |
| `app/src/features/editor/MemoEditor.web.tsx` | 수정 | 헤더 `⋮` 메뉴(`#editorMenu`)에 "썸네일 바꾸기"(`#editorThumb`) 항목 + 숨김 `<input type="file" accept="image/*">` 추가. 선택 시 `encodeUserThumbnail` → `notes.setUserThumbnail` 호출, 상태 문구("썸네일을 바꿨어요")·실패 안내 |
| `app/test/e2e/layout/collage-book.spec.js` | 수정 | `E-75`~`E-78`: S-01 표지 탭 → S-03 진입, 신규 메모 추가 후 재진입 시 최상위 얹기, 시계 +8일 주입 후 자연 순환 교체 확인, 페이지 구석 끌어당기기 쏟아내기(조각 수 ≤ N, 빈 책갈피 흔들림), 빈 책상 더블 탭/`+` 빠른 작성 및 파일 드롭 좌표 배치 |
| `app/test/e2e/layout/memo-editor.spec.js` 및 `home.spec.js` | 수정 | `E-79`: S-02 `⋮` → "썸네일 바꾸기" → `thumbnailSource='user'` 저장 및 홈/콜라주 반영 확인; `home.spec.js` 표지 탭 기대값 `Q-33` 기준 갱신 |

### 4.2 세부 동작 규칙

- **쏟아내기 구석 판정 (`FR-COL-10`):**
  - 노트 양면(`spread`) 4개 모서리 각 `64 × 64 CSS px` 영역에서 조각이 히트되지 않고 포인터가 눌렸을 때, 이동 거리가 `48px` 이상이면 쏟아내기를 발동한다.
  - 쿨다운 `800ms` 동안 추가 발동을 무시한다.
  - 책갈피 속이 비어 있으면(`shook: true`) `CollageState`를 변경하지 않고 양면 노트만 240ms 동안 `±6px` 감쇠 진동한다(`reduceMotion` 시 150ms 테두리 강조).
  - 키보드·보조기기 접근을 위해 캔버스에 포커스 시 `Shift+S` 단축키로도 동일 쏟아내기를 발동할 수 있게 둔다(표준 UI 버튼은 요구사항 §3의 3종만 유지하므로 별도 버튼은 추가하지 않음).
- **S-03 빠른 작성 (`+` 버튼 / 빈 책상 더블 탭):**
  - 우하단 `+` 버튼(44×44px 이상) 또는 조각이 없는 빈 영역 더블 탭(320ms 이내, 이동 < 8px)으로 현재 노트(`bookId`) 대상의 간단한 빠른 작성 시트를 연다.
  - 저장 성공 시 `notes.addQuickItem` 결과 `item`을 즉시 현재 콜라주 최상위(`z = maxZ + 1`)에 배치하고(밀도 `N` 초과 시 최오래된 조각 퇴장) `saveCollageState`로 저장한다.
- **S-03 파일 드래그 앤 드롭 (`FR-CAP-05`):**
  - 파일 N개를 캔버스 `(clientX, clientY)`에 놓으면 `notes.addFileItem`으로 저장하고(파일 검증·상한 20/50/200MB 실패 시 토스트), 놓인 지점의 `toSpreadPoint(spread, dropPoint)` 근처(여러 개면 `±0.03` 미세 오프셋)에 최상위 조각으로 배치·저장한다.
- **S-02 "썸네일 바꾸기" (`FR-THM-06`):**
  - `#editorMenu`에 `삭제` 위에 `썸네일 바꾸기`(`#editorThumb`) 메뉴 항목을 둔다. 미저장 새 메모(`committedId === null`)에서는 `삭제`와 동일하게 `aria-disabled="true"` 처리한다.
  - 이미지 외 파일·20MB 초과·디코드 실패 시 에디터 오류 문구로 알리고 기존 썸네일을 유지한다.

### 4.3 표적 테스트 (`WP-4-3`)

| ID | 대상 | 검증 내용 | 잡아야 할 버그 |
| --- | --- | --- | --- |
| E-75 | `collage-book.spec.js` | S-01 표지 탭 → `/book/[id]` 이동 + 홈에서 새 메모 저장 후 다시 펼치면 신규 조각 최상위 얹기·기존 조각 위치 유지 | S-01→S-03 미연결, 신규 조각 미반영 |
| E-76 | `collage-book.spec.js` | 테스트 시계(+8일)로 `/book/[id]` 재진입 → 7일 이상 조각 교체 발생 + 같은 날 재진입 시 재순환 없음 | 자연 순환 미실행 또는 매번 재순환 |
| E-77 | `collage-book.spec.js` | 페이지 구석 끌어당기기 → 책갈피 속 조각 등장·총 조각 수 ≤ N·800ms 연타 방어; 책갈피 비었을 때 조각 수 불변 | 쏟아내기 후 총량 초과, 연타 중복 발동 |
| E-78 | `collage-book.spec.js` | 빈 책상 더블 탭/`+` 빠른 작성 → 최상위 조각 즉시 추가; S-03 파일 드롭 → 놓은 좌표 근처 배치·저장 | 드롭 좌표 무시, 현재 노트 대신 기본 노트 저장 |
| E-79 | `memo-editor.spec.js` | S-02 `⋮` → "썸네일 바꾸기" 이미지 선택 → `thumbnailSource='user'` 저장, 새로고침 후 홈·콜라주에 사용자 썸네일 표시 | `FR-THM-06` 미반영, 512px 초과 원본 저장 |

---

## 5. 메뉴얼 게이트 변경 요약

| 구분 | 변경 항목 | 이유 | 검증 방법 |
| --- | --- | --- | --- |
| IndexedDB 스키마 | `collage-notes` v2 → **v3** (`collageStates` store, `keyPath: 'bookId'`) | 노트별 `CollageState` 로컬 영속화(`FR-COL-07`) | `notes.test.ts` (U-78), E-71 새로고침 복원 |
| 공개 타입·시그니처 | `notes.ts`: `PageSide`, `Placement`, `CollageState`, `StoreName`/`TxRead`/`TxGot`/`TxWrite`/`NoteRows`/`NotesSnapshot` 확장, `NotesRepo` 3개 메서드 추가(`saveCollageState`, `recordItemSeen`, `setUserThumbnail`); `v1Client.ts`: `WireRows.collageStates` 타입화 | `CollageState` 저장·동기화·ZIP 백업·`FR-THM-06` 연결 | `npm run typecheck`, U-78~U-81 |
| 신규 라우트 | `app/src/app/book/[id].web.tsx`, `app/src/app/book/[id].tsx` | 요구사항 §8 저장소 구조(`/book/[id]`) 준수 및 S-01 번들 분리(`NFR-02`) | E-70~E-78, W1-04 초기 JS ≤500KB |
| 화면 동작 변경 | `index.web.tsx` 책장 표지 클릭 동작 (`Q-33`) | S-01 표지 탭 → S-03 펼치기 연결 | `home.spec.js`, E-75 |
| 에디터 메뉴 추가 | `MemoEditor.web.tsx` `#editorMenu`에 `#editorThumb`("썸네일 바꾸기") 추가 | `FR-THM-06` 사용자 썸네일 직접 지정 | `memo-editor.spec.js` (E-79) |

---

## 6. 이후 패키지 확장 지점 (WP-5 ~ WP-7)

- **WP-5 (필터·침입자·S-04):** `BookCollageScene`·`useBookCollage`에 `filterActive`(저장 억제, `FR-FLT-02`)와 `intruder`(저장 제외, `FR-FLT-03`) props 경계를 유지한다. Skia 실패 폴백 리스트는 WP-5에서 `S-04` 컴포넌트로 교체한다.
- **WP-6 (테마 시스템):** `collageConfig.palette`·스킨 매핑(`SKIN_BY_TYPE`)을 테마 매니페스트에서 주입할 수 있도록 `BookCollageScene`의 색·그림자 값을 상수 객체 참조로 유지한다.
- **WP-7 (모바일 앱화):** `collageAlgo.ts`는 DOM/웹 API를 전혀 쓰지 않는 순수 TypeScript로 두고, `app/src/app/book/[id].tsx`와 `app/src/platform/collageText.web.ts`로 플랫폼 분기를 격리한다(`H-ARCH-06`).

---

## 7. 사용자 확정안 (`Q-32` ~ `Q-36`)

2026-12-15 사용자 응답으로 전체 A안을 확정했다.

| ID | 확정 내용 |
| --- | --- |
| Q-32 | 시니어가 `WP-4-1`~`WP-4-3` 3개 Step을 맡는다. `FR-THM-06` 화면 연결은 `WP-4-3`에 포함한다. |
| Q-33 | 홈 표지 탭에서 S-03(`/book/[id]`)으로 바로 이동한다. 홈 목록 필터는 전체·태그 탭에서 제공한다. |
| Q-34 | WP-1 확정 디자인을 계승해 별도 HTML 시안 없이 로컬에서 구현·조작 검증한다. |
| Q-35 | 회전은 도(°)로 저장하고 물리·렌더 경계에서 라디안으로 변환한다. `WP-4-1`에서 `/v1/sync` 양방향 동기화를 연결한다. |
| Q-36 | 웹 전용 오프스크린 Canvas 2D에서 한글 텍스트를 비트맵으로 만들어 Skia에 합성한다. |
