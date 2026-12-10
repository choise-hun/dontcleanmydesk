# WP-2C 구현 명세 — 메모 삭제·복구·30일 정리, S-02 첨부 편집·재생

> 2026-12-10 · 시니어 1단계(Claude) · 검토안. 기준선은 PR #13 머지 뒤 `main` `6c00386`이다. Q-19 A(관문 전 WP-2C)를 반영한다. §8의 Q-20~Q-24를 결정한 뒤 Step별로 착수한다. 이 문서는 명세만 담는다. 소스·테스트 구현과 빌드·테스트 실행은 하지 않았다. 근거는 파일 열람·검색으로 확인한 file:line이다.

## 0. 전제와 원천 대조

| ID | 확인한 전제 | 근거 |
| --- | --- | --- |
| P1 | 요구사항: FR-EDT-03(이미지·영상·음악 파일과 링크를 본문 원하는 위치에 블록으로, 아이템당 10개), FR-EDT-04(첫 첨부가 유형, 수동 지정은 유지), FR-EDT-05(파일은 내장 플레이어, 스트리밍 링크는 카드 → 외부), FR-EDT-06(`⋮` → 삭제 → 5초 실행 취소 토스트, 소프트 삭제, 30일 뒤 영구 삭제). A-18 "소프트 삭제는 30일 뒤 영구 삭제". WP-2 완료 기준에 FR-EDT-01~06이 들어 있다. | `docs/requirements.md:272-275,643,686` |
| P2 | S-02 화면 정의: 헤더 `⋮` → 썸네일 지정·삭제, 본문 미디어 탭 → 재생·확대, 하단 툴바 왼쪽 첨부·링크. 확정 시안 S-02 A의 도구 바 순서는 ① 가가·체크리스트·표·**첨부**·마크업 ② B·I·U·S·형광펜·**링크** ③ 목록류다. 전역 규칙은 `⋯` 기호를 쓴다. | `docs/requirements.md:114-127`, `개발산출물/진행_WP-2.md` §2 S-02 A, 전역 `CLAUDE.md` 화면 노출 기준 |
| P3 | 현재 S-02 헤더는 뒤로·노트 선택·저장 상태뿐이고 `⋯`가 없다. 도구 바는 굵게·기울임·글머리·번호·미리보기 5개다. 본문은 첨부 토큰으로 나눈 textarea 조각들 사이에 `MediaBlock`을 끼운다. `MediaBlock`은 이미지 미리보기 + `원본 파일 열기` 링크만 있고 영상·음악 재생이 없다. | `app/src/features/editor/MemoEditor.web.tsx:46-66,132-153,526-542,573-590,649-678` |
| P4 | `updateEditorItem`은 저장 전후 파일 토큰 집합이 다르면 `invalid / attachment_token_invalid`로 거부한다. 그래서 지금은 S-02에서 첨부를 넣거나 뺄 수 없다. 첨부가 있으면 유형·`sourceUrl`을 보존하고, 없으면 단독 URL 분류를 한다. | `app/src/data/notes.ts:506-558` |
| P5 | `extractAttachmentTokens`는 `![[…]]`를 모두 토큰으로 본다. 링크 카드 문법은 아직 없다. Q-04 A 확정: 파일과 명시적 링크 카드 합계 10개, `Attachment` 행은 파일만 만든다. 첫 유효 블록으로 유형을 정한다. | `app/src/data/notes.ts:254-256`, `개발산출물/명세/WP-2-3_구현명세.md:58` |
| P6 | 저장소에는 메모 삭제 연산이 없다. 소프트 삭제는 `deleteBook(…, 'delete')`에서만 연쇄로 일어난다. 이때 메모·첨부에 같은 `deletedAt=now`를 쓰고 blob은 남긴다. 조회 snapshot은 활성 행만 담는다. 목록 정렬은 `createdAt` 내림차순이다. | `app/src/data/notes.ts:208-213,416-423,767-804` |
| P7 | `LocalDb` 트랜잭션은 행 `put`, `files` 키 `delete`(`deleteFiles`, 표지 교체용)만 지원한다. 행 물리 삭제와 `files` 키 열거는 없다. 여러 store를 하나의 readwrite 트랜잭션으로 묶으므로, 범위가 겹치는 다른 쓰기와 순서대로 처리된다. 모바일 `localDb.ts`는 `TODO(stub)`다. | `app/src/data/notes.ts:113-137`, `app/src/data/localDb.web.ts:55-62,64-137`, `app/src/data/localDb.ts:1-12` |
| P8 | `files` 키 형식: 첨부 원본·썸네일은 `uuidv7`, 표지는 `cover:<bookId>:<uuidv7>`이다. UUID v7 앞 48비트가 생성 시각(ms)이므로 blob 값을 읽지 않고 키만으로 생성 시각을 알 수 있다. 참조 필드는 `Item.thumbnailLocalUri`, `Attachment.localUri`, `Book.coverLocalUri`(모두 `idb-file:` 접두) 세 가지다. | `app/src/data/notes.ts:57,163-174,324-334,603-610,684-700` |
| P9 | `applyMedia`는 메모의 `thumbnailSource==='procedural'`일 때만 썸네일을 쓴다. 그래서 첨부를 여러 개 넣으면 먼저 처리를 끝낸 파일이 썸네일이 된다. 삭제·불일치는 쓰기 0(부활 방지)이다. | `app/src/data/notes.ts:681-712` |
| P10 | 홈 토스트 `#captureToast`는 글자만 보이는 `role=status` 영역이고 5초 뒤 사라진다. 버튼이 없다. 에디터는 `dialog#memoEditor` 모달(top layer)이라, 열려 있는 동안 홈 토스트는 배경에 가려진다. 에디터를 닫으면 `onClose`가 트리거나 `#quickInput`으로 포커스를 돌린다. 홈 `⋯` 메뉴 패턴(`aria-haspopup=menu`, `role=menu`)이 이미 있다. | `app/src/app/index.web.tsx:277-280,441,449-462`, `app/src/features/capture/useCapture.web.ts:7,74-75` |
| P11 | 미디어 후처리: `useCapture`의 `enqueueMedia(itemId, files, attachments)` → `inspectMedia` → `applyMedia`. 저장된 파일 표시는 `useFileUrl`이다(객체 URL을 만들고 언마운트 때 해제, 늦은 결과 폐기). | `app/src/features/capture/useCapture.web.ts:49,79`, `app/src/platform/media.web.ts:126,171` |

원천 우선순위는 요구사항·확정 시안(S-02 A) → 현재 코드다. S-02는 로컬 구현이 끝난 화면이므로, WP-2B와 같이 별도 HTML 시안 없이 로컬에 반영하고 조작해 확인한다(`CLAUDE.md` 시안 규칙). 처음 보이는 요소의 추가·삭제와 되돌릴 수 없는 동작은 §8에서 묻는다. 나머지 빈칸은 `~/config/rules/ux-standards.md`의 S-ID를 근거로 `기본값(AI)`으로 채운다.

## 1. Step 분할 (Q-20)

| Step | 여정 | FR | 핵심 파일(예상) | 예상 diff | 담당 추천(§1.2 ①②③) |
| --- | --- | --- | --- | --- | --- |
| **WP-2C-1** 메모 삭제·되살리기·30일 정리 | S-02 `⋯` → 삭제 → 홈에서 5초 안에 `실행 취소`, 30일 지난 삭제분은 다음 실행 때 사라짐 | FR-EDT-06, FR-SYN-02, WP-2-3 D2(무참조 blob), WP-2B D-B6 | `notes.ts`, `localDb.web.ts`, `MemoEditor.web.tsx`, `editor.module.css`, `index.web.tsx`, `home.module.css`, `notes.test.ts`, `memo-editor.spec.js` | 560~700줄 / 8파일 | [시니어] 아니오·예(에디터 헤더 셀렉터)·예(삭제와 자동 저장·후처리 경합, 물리 삭제) |
| **WP-2C-2** S-02 파일 첨부 편집 | S-02에서 커서 위치에 사진·영상·음악을 넣고, 빼고(되돌리기), 순서를 바꾼 뒤 새로고침해도 그대로 | FR-EDT-03(파일)·04 | `notes.ts`, `MemoEditor.web.tsx`, `editor.module.css`, `index.web.tsx`(후처리 연결), `notes.test.ts`, `memo-editor.spec.js` | 560~700줄 / 6파일 | [시니어] 아니오·예·예(토큰↔행 원자성, 대기 중 저장과 삽입 경합) |
| **WP-2C-3** 링크 카드·재생·확대 | S-02에서 링크 카드를 넣고 탭해 외부로 열기, 영상·음악을 에디터 안에서 재생, 이미지를 크게 보기 | FR-EDT-03(링크)·05 | `notes.ts`, `MemoEditor.web.tsx`, `editor.module.css`, `notes.test.ts`, `memo-editor.spec.js` | 420~560줄 / 5파일 | [시니어] 아니오·예·아니오 → 주니어 구현도 가능(사용자 지정 시) |

- **순서(추천):** 2C-1 → 2C-2 → 2C-3. 2C-1에서 만드는 S-02 `⋯` 메뉴와 블록 메뉴 패턴을 2C-2가 그대로 쓴다. 2C-2의 블록 구조(토큰 규칙·10개 집계)를 2C-3의 링크 카드가 이어 쓴다. 세 Step 모두 `MemoEditor.web.tsx`를 고치므로 병행하지 않는다.
- **3 Step인 이유:** 2C-2와 2C-3을 합치면 6파일이지만 약 1,000~1,200줄이 되어 상한(700줄)을 넘는다. 여정도 "편집"과 "보기·재생"으로 갈린다. 2C-1은 독립 여정이다. 대기능당 Step 수는 권장 상한인 3개다.
- **크기 판정:** 2C-1은 **파일 수가 8개로 상한을 1개 넘는다.** WP-2B-2·2B-3과 같은 경우다. 스낵바를 홈에 두므로 `home.module.css`가 빠지지 않는다. 승인 여부는 Q-20에서 묻는다. 2C-2·2C-3은 상한 안이다.
- **상한 초과 시 빼는 순서(빼면 진행 파일에 적고 계획 대기 목록 `PEND-09`로 넘긴다):**
  - 2C-1: ① 스낵바에 포인터를 올리거나 포커스가 있으면 타이머 멈춤(D-U4) → 고정 5초 ② 재시작 정리 E2E(E-42) → 단위 U-42·U-43만
  - 2C-2: ① 블록 재배치(위로·아래로, D-M5) → 커서 위치 삽입만으로 FR-EDT-03 "원하는 위치" 충족
  - 2C-3: ① 하나만 재생(D-V2) → 브라우저 기본 동작

## 2. WP-2C-1 — 메모 삭제·되살리기·30일 정리

### 2.1 화면 계약

| ID | 계약 | 근거 |
| --- | --- | --- |
| D-U1 | S-02 헤더 오른쪽 끝에 `⋯` 버튼 `#editorMore`를 둔다(44×44, 테두리 없는 기호, `aria-label="더 보기"`, `aria-haspopup="menu"`, `aria-expanded`, `aria-controls="editorMenu"`). 메뉴 `#editorMenu role="menu"` 안에는 `#editorDelete role="menuitem"` `삭제` 한 개만 둔다. 썸네일 바꾸기(FR-THM-06, P4)와 유형 바꾸기(FR-CLS-04, P5)는 동작하는 Step에서 추가한다. 메뉴는 Enter·Space로 열고, Esc·바깥 클릭으로 닫으며, 닫히면 `#editorMore`로 포커스가 돌아간다. 메뉴의 Esc는 에디터 닫기보다 먼저 처리한다. | S-09, S-29, S-31, 요구사항 S-02 헤더, 원칙 "동작하는 Step에서 노출" |
| D-U2 | 아직 한 번도 저장되지 않은 새 메모(`committedId === null`)에서는 `#editorDelete`를 `aria-disabled="true"`로 둔다. 설명 `저장된 메모만 삭제할 수 있어요`를 `aria-describedby`로 연결한다. 이 상태에서 뒤로를 누르면 빈 메모는 저장되지 않는다(`createEditorItem`의 `empty` 거부). | 되살릴 데이터가 없음, S-13 |
| D-U3 | `삭제`를 누르면 확인 대화상자 없이 바로 실행한다. 순서: 자동 저장 타이머를 멈춘다 → 진행 중이거나 대기 중인 변경을 한 번 저장한다(`flush`). 저장에 실패해도 삭제는 계속한다(삭제 의도가 우선이고, 실행 취소는 마지막 저장본을 되살린다). → `deleteItem`을 호출한다. 처리 중에는 메뉴 항목에 `aria-busy`를 두고 두 번째 누름은 무시한다. 성공하면 에디터를 닫는다. 트리거 행이 사라졌으므로 포커스는 `#quickInput`으로 간다. | S-13(되돌릴 수 있으면 바로 실행 + 되돌리기), S-14, S-03 |
| D-U4 | 홈 하단 가운데 스낵바 `#itemUndo`(`role="status"`, `aria-live="polite"`): `메모를 삭제했어요` + 버튼 `#itemUndoAction` `실행 취소`(44px 높이). **삭제 커밋 시점**부터 5,000ms 동안 보인다. 포인터가 위에 있거나 안에 포커스가 있는 동안에는 타이머를 멈추고, 벗어나면 남은 시간부터 다시 센다(WCAG 2.2.1 시간 조절). 포커스를 빼앗지 않는다. 새 삭제가 일어나면 내용을 바꾸고 타이머를 다시 시작한다. 이때 이전 삭제의 실행 취소 기회는 끝난다. `#captureToast`와 겹치지 않게 그 위에 쌓는다. 바탕 `--ink`, 글자 `--accent-ink`, 곡률 0(D22와 같은 모양). | FR-EDT-06, S-15(스낵바는 짧은 확인과 행동 1개), M3 snackbar(한 번에 하나), WCAG 2.2.1 |
| D-U5 | `실행 취소` → `restoreItem`. 처리 중에는 버튼을 비활성으로 둔다. 성공하면 스낵바를 닫는다. 메모는 원래 자리(`createdAt` 순서)에 다시 나타나고, 지금 걸린 노트·태그 필터를 따른다. 실패하면 스낵바 글자를 바꾸고 2초 뒤 닫는다. `book_unavailable`이면 `노트가 삭제되어 되살릴 수 없어요`, 그 밖의 경우는 `되살리지 못했어요`. | S-16, S-14 |
| D-U6 | 실패: `deleteItem`이 실패하면 에디터를 닫지 않는다. `#editorError`에 `삭제하지 못했어요. 다시 시도해 주세요.`와 `재시도` 버튼을 둔다. `item_unavailable`(다른 탭에서 이미 삭제)이면 기존 `찾을 수 없어요` 화면으로 바꾼다. | S-16, WP-2-4 `item_unavailable` 처리 |

### 2.2 저장소 계약(Q-21 승인 대상)

```ts
// app/src/data/notes.ts — NotesRepo에 3개 추가
deleteItem(id: string): Promise<{ item: Item; revision: number }>;      // revision = 이번 삭제의 deletedAt
restoreItem(id: string, revision: number): Promise<Item>;
purgeExpired(): Promise<{ items: number; attachments: number; books: number; files: number }>;
export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
```

- **`deleteItem`**: 트랜잭션 `['items','attachments']`, 읽기 `items:[id]`, `attachments:'all'`. 행이 없거나 이미 삭제됐으면 `invalid / item_unavailable`(쓰기 0). 그렇지 않으면 메모와, 그 메모가 소유한 활성 첨부(`itemId === id`)에 같은 `deletedAt = updatedAt = now`를 쓴다. 커밋 뒤 snapshot에서 메모와 그 첨부를 뺀다. blob은 지우지 않는다(30일 복구 보호).
- **`restoreItem`**: 트랜잭션 `['books','items','attachments']`, 읽기 `books:'all'`, `items:[id]`, `attachments:'all'`. 다음 경우는 모두 `invalid / item_unavailable`이다: 행 없음(이미 영구 삭제), 활성 상태, `deletedAt !== revision`(다른 삭제, 예를 들어 노트 연쇄 삭제이거나 이미 되살린 뒤 다시 삭제). 소속 노트가 비활성이면 `book_unavailable`이다. 통과하면 메모의 `deletedAt=null`, `updatedAt=now`로 쓰고, `itemId===id && deletedAt===revision`인 첨부만 함께 되살린다. 이 메모에서 따로 빼 둔 첨부(2C-2)는 다른 시각이 찍혀 있으므로 되살리지 않는다. 커밋 뒤 snapshot에 다시 넣는다. 정렬은 `createdAt` 기준이라 원래 자리로 간다.
- **5초 규칙은 화면이 지킨다:** 저장소는 같은 리비전이고 영구 삭제 전이면 시간과 상관없이 되살린다. 다른 화면(휴지통 등)은 만들지 않는다(비목표 아님, 요구 없음).
- **`purgeExpired`**: 트랜잭션 `['books','items','attachments','files']` 하나. 읽기는 행 3종 `'all'`과 `files` **키 목록만**이다(blob 값은 읽지 않는다). 판정은 순수 함수 `decidePurge(got, now)`가 한다.
  - 행: `deletedAt != null && now - deletedAt >= RETENTION_MS`인 메모·첨부·노트. 영구 삭제되는 메모의 첨부는 첨부 자체의 `deletedAt`과 상관없이 함께 지운다. 기본 노트는 삭제될 수 없으므로 대상이 아니다.
  - blob: 정리 뒤 **남는 행**(활성 행 + 30일 안의 삭제 행)의 `thumbnailLocalUri`·`localUri`·`coverLocalUri`가 가리키지 않는 키 가운데, 키에서 읽은 생성 시각이 `now - t >= RETENTION_MS`인 것만 지운다(30일 유예). 시각을 읽을 수 없는 키는 지우지 않는다. 표지 키는 마지막 `:` 뒤를 UUID v7로 읽는다.
  - 한 트랜잭션이므로 하나라도 실패하면 아무것도 지우지 않는다. snapshot은 바꾸지 않는다(대상 행은 이미 snapshot에 없다).
- **`LocalDb` 내부 계약 확장(공개 export 타입 변경):** `TxRead.fileKeys?: boolean` → `TxGot.fileKeys?: string[]`(`files` store `getAllKeys`). `TxWrite.deleteRows?: { books?: string[]; items?: string[]; attachments?: string[] }` → 각 store `delete`. `deleteFiles` 주석은 "표지 교체·제거와 30일 정리"로 고친다. 모바일 stub은 그대로 둔다(`transact`가 거부한다).
- **호출 시점:** 홈이 `status === 'ready'`가 된 뒤 페이지 로드당 1회 호출한다(`index.web.tsx`, 다음 이벤트 루프로 미뤄 첫 화면을 막지 않음). 실패는 사용자에게 보이지 않고 다음 실행 때 다시 시도한다. 빈 catch를 쓰지 말고, 이유 주석과 `console.warn('purge_failed', code)`를 둔다.
- **오류 코드:** 기존 `NotesErrorCode`를 그대로 쓰고 새 코드는 없다. `invalid`의 메시지 `item_unavailable`을 재사용한다.

### 2.3 경합·불변식

| 경우 | 기대 |
| --- | --- |
| 삭제 직후 늦게 도착한 `updateEditorItem` 저장 | 기존 `item_unavailable`, 쓰기 0. snapshot에 행이 없으므로 되살아나지 않는다(`notes.ts:518,586`) |
| 삭제 직후 `applyMedia` 완료 | 기존 활성 검사로 쓰기 0, `false`(`notes.ts:690`) |
| 메모 삭제 후 그 노트를 `delete` 모드로 삭제하고 `실행 취소` | 메모의 `deletedAt`은 그대로 맞지만 노트가 비활성이라 `book_unavailable` |
| 노트 연쇄 삭제된 메모의 리비전으로 `restoreItem` | 리비전이 노트 삭제 시각과 다르면 `item_unavailable`. 화면은 노트 삭제에 실행 취소를 주지 않는다 |
| 다른 탭이 같은 메모를 열고 있음 | 그 탭의 다음 저장이 `item_unavailable` → 기존 "찾을 수 없어요" 화면 |
| 동기화(WP-3) | 지금은 로컬 전용이라 물리 삭제해도 된다. WP-3에서는 "서버에 올리지 않은 tombstone은 정리하지 않는다" 조건을 추가해야 한다 → 진행 파일 §5와 `PEND-03` 근처 대기 목록에 메모한다 |
| 불변식 7 | 조회는 계속 삭제 행을 뺀다. `thumbnailSource=user`·`typeLocked`는 삭제·복구로 바뀌지 않는다 |

### 2.4 표적 검증(완료 기준)

| ID | 확인 | 종류 |
| --- | --- | --- |
| U-40 | `deleteItem` → 메모·소유 첨부에 같은 `deletedAt`, blob 유지, snapshot 제외, 두 번째 호출은 `item_unavailable`, 남의 첨부는 그대로 | 단위 |
| U-41 | `restoreItem` 같은 리비전 → 메모·같은 시각 첨부만 되살림, 위치 유지. 리비전이 다르거나 이미 되살렸거나 노트 연쇄 삭제면 `item_unavailable`. 노트가 비활성이면 `book_unavailable`. 모두 쓰기 0 | 단위 |
| U-42 | 정리 경계: `deletedAt = now - RETENTION_MS + 1`은 남고, `= now - RETENTION_MS`는 행·첨부·blob이 지워진다. 30일 안의 삭제 행이 가리키는 blob은 남는다. 소프트 삭제된 노트의 표지 blob은 30일 안이면 남고 지나면 지워진다 | 단위(주입 시계) |
| U-43 | 무참조 blob: 생성 29일은 남고 30일은 지워진다. 시각을 읽을 수 없는 키는 남는다. 활성 행이 가리키는 blob은 시각과 상관없이 남는다. 쓰기 실패를 주입하면 아무것도 지워지지 않는다(원자성) | 단위 |
| U-44 | 삭제 뒤 늦은 `updateEditorItem`·`applyMedia`는 쓰기 0, snapshot에서 되살아나지 않음 | 단위 |
| E-39 | S-02 `⋯` → `삭제` → 에디터 닫힘, 행 사라짐, `#itemUndo` 보임, 포커스 `#quickInput`. 제어 시계로 4,999ms에 `실행 취소` → 행이 원래 자리로 돌아오고 새로고침 뒤에도 유지 | E2E |
| E-40 | 5,000ms에 스낵바 사라짐 → 새로고침 뒤에도 행 없음. 스낵바에 포인터를 올린 동안에는 시간이 지나도 남아 있음. 연속 두 번 삭제하면 마지막 것만 되살릴 수 있음 | E2E |
| E-41 | 저장 전 새 메모는 `삭제` 비활성. 입력 직후(500ms 전) 삭제 → `실행 취소` 하면 마지막 입력까지 되살아남(flush 확인). 메뉴 키보드(Enter 열기·Esc 닫기·포커스 복귀) | E2E |
| E-42 | 만료 행·blob을 IndexedDB에 직접 심은 뒤 새로고침하면 사라지고, 29일짜리는 남음 | E2E(제어 시계) |
| E-43 | 헤더 `#editorMore`가 `editor-head:center-y` 그룹, `#itemUndo`가 `#captureToast`와 겹치지 않음. 320/390/768/1150/1280 + 390 다크 G0~G8, 44px 터치 | E2E 배치 |

배치 약속은 구현 전에 `memo-editor.spec.js`·`home.spec.js`에 먼저 실패 단언으로 넣는다(`.team_docs/프론트_정렬규격.md`).

## 3. WP-2C-2 — S-02 파일 첨부 편집

### 3.1 화면 계약

| ID | 계약 | 근거 |
| --- | --- | --- |
| D-M1 | 도구 바 맨 앞에 `#editorAttach`(클립 선형 25px, `aria-label="첨부"`)를 둔다. S-02 A ①구간 순서다. 누르면 숨긴 `input#editorFile type=file multiple accept="image/*,video/*,audio/*"`가 열린다. 선택이 끝나면 값을 비운다. 미리보기 모드에서는 비활성이다. | 확정 시안 S-02 A, WP-2-3 D21 |
| D-M2 | 삽입 위치는 **마지막으로 포커스가 있던 본문 조각의 커서 위치**다. 포커스가 한 번도 없었으면 본문 끝이다. 고른 파일은 선택 순서대로 줄마다 블록 하나씩 들어간다. 삽입하는 동안 본문·도구 바는 `aria-busy`·읽기 전용이고, 1초가 넘으면 `#editorStatus`에 `첨부하는 중…`을 보인다. | FR-EDT-03, S-10, S-14 |
| D-M3 | 10개 상한: 파일 블록과 링크 카드(2C-3)를 합쳐 10개다. 남은 칸보다 많이 고르면 앞에서부터 남은 칸만 넣는다. 나머지는 `#editorNotice role="status"`에 `첨부는 10개까지예요 (N개 제외)`로 알린다. 이미 10개면 아무것도 바꾸지 않고 같은 안내만 한다. 파일 종류·크기 거부는 WP-2-3 `checkFile` 문구를 그대로 쓴다. | Q-04 A, FR-CAP-06·07 문구 재사용 |
| D-M4 | 블록마다 오른쪽 위에 `⋯`(`aria-label="첨부 더 보기"`, 44×44, `data-block-more`)를 두고 메뉴에 `위로`·`아래로`·`빼기`를 둔다. 첫 블록에서는 `위로`, 마지막 블록에서는 `아래로`가 비활성이다. 블록 밖의 상시 버튼은 늘리지 않는다. | S-09, 화면 노출 기준(부가 기능은 `⋯`) |
| D-M5 | `위로`·`아래로`는 **첨부 블록끼리** 순서를 바꾼다. 앞뒤 블록과 자리를 바꾸고 글 조각은 그대로 둔다. 글 중간으로 옮기려면 커서 위치 삽입(D-M2)을 쓴다. 바뀐 뒤 포커스는 옮겨진 블록의 `⋯`에 둔다. | 예측 가능한 순서 규칙, S-03 포커스 유지 |
| D-M6 | `빼기`는 확인 없이 바로 블록을 뺀다. 그 자리에 한 줄짜리 자리표시 `첨부를 뺐어요` + `되돌리기` 버튼(`data-removed-token`)이 남고, **에디터를 닫을 때까지** 유지된다(시간 제한 없음). `되돌리기`는 같은 자리에 토큰을 다시 넣는다. 저장은 기존 500ms 자동 저장 흐름을 탄다. 그사이 빈 칸을 다른 첨부가 채워 이미 10개면, 에디터는 토큰을 넣지 않는다. 자리표시를 그대로 두고 `#editorNotice`에 `첨부는 10개까지예요. 다른 첨부를 뺀 뒤 되돌려 주세요.`를 보인다. 저장소도 같은 경우를 `too_many_attachments`로 거부한다(§3.2). | S-13(되돌릴 수 있으면 바로 실행 + 되돌리기), 모달 안이라 홈 스낵바를 쓸 수 없음(P10) |
| D-M7 | 대표 썸네일은 **첫 유효 블록**을 자동으로 따른다. 첫 블록이 바뀌어 다른 파일이 되면 자동 썸네일(`resize`·`frame`·`cover`)을 비우고 `procedural`로 되돌린다. 그런 다음 에디터가 새 첫 파일의 blob을 읽어 `inspectMedia` → `applyMedia`로 다시 만든다. `thumbnailSource=user`는 건드리지 않는다. "썸네일 바꾸기"(FR-THM-06)는 P4라 만들지 않는다. | FR-EDT-04, 불변식 7 |

### 3.2 저장소 계약(Q-23 승인 대상)

```ts
// app/src/data/notes.ts — NotesRepo에 1개 추가
insertAttachments(id: string, input: { baseContent: string; at: number; files: readonly (Blob & { name?: string })[] }): Promise<{
  item: Item;
  attachments: Attachment[];   // files 순서와 같다
}>;
```

- **선행:** 에디터는 대기 중 변경을 먼저 저장(`flush`)하고, 성공한 뒤의 저장 본문을 `baseContent`로, 그 본문 안의 문자 오프셋을 `at`으로 넘긴다. 실패하면 삽입하지 않고 기존 오류 줄을 보인다.
- **검사(트랜잭션 전):** `checkFile` 각 파일, 0개면 `empty`.
- **트랜잭션 `['books','items','attachments','files']`:** 메모 활성 확인(`item_unavailable`) → `current.content !== normalize(baseContent)`면 `editor_conflict` → 현재 블록 수 + 새 파일 수 > 10이면 `invalid / too_many_attachments` → `at`을 `[0, len]`으로 자르고, 토큰 안을 가리키면 그 토큰 끝으로 옮긴다 → 토큰을 줄바꿈으로 이어 넣는다. 앞 글자가 줄바꿈이 아니면 앞에 `\n`, 뒤 글자가 있고 줄바꿈이 아니면 뒤에 `\n`을 붙인다 → `Attachment` N행 + blob N개 + 메모 갱신을 함께 쓴다. 하나라도 실패하면 전부 쓰지 않는다.
- **재분류(D-M7, `typeLocked`면 유형 유지):** 첫 유효 블록이 파일이면 `type = kind`이고, 첫 블록이 바뀌었으면 자동 썸네일을 초기화한다. 블록이 없으면 기존 텍스트 규칙을 쓴다.
- **`updateEditorItem` 토큰 규칙 개정(시그니처 동일, 동작 계약 변경):** 지금의 "토큰 집합이 같아야 함"(`notes.ts:540-541`)을 다음으로 바꾼다.
  - 순서 변경은 허용한다.
  - 파일 토큰을 빼면, 그 메모가 소유한 활성 첨부를 같은 트랜잭션에서 소프트 삭제한다(`deletedAt=updatedAt=now`). blob은 30일 정리(2C-1)에 맡긴다.
  - 파일 토큰을 다시 넣으면(되돌리기), 그 메모가 소유하고 소프트 삭제됐으며 아직 영구 삭제되지 않은 첨부만 되살린다(`deletedAt=null`).
  - 처음 보는 토큰, 남의 첨부 토큰, 중복 토큰은 기존 `attachment_token_invalid`로 거부한다. 새 파일은 `insertAttachments`로만 들어온다.
  - **상한 재검사(2C-2부터):** 바뀐 뒤 블록 수(파일 토큰 + 링크 카드)가 10을 넘으면 `invalid / too_many_attachments`로 거부하고 쓰지 않는다. 예를 들어 10개에서 하나를 빼고 다른 파일을 넣은 뒤, 뺀 블록을 `되돌리기`하면 11개가 되므로 거부된다. 2C-3의 D-L3은 이 검사에 링크 카드를 더할 뿐이다.
  - 바뀐 뒤 첫 블록 기준으로 재분류하고 썸네일을 초기화한다(위와 같음). 읽기 범위는 `attachments:'all'`로 넓힌다(되살릴 후보 확인).
- **`applyMedia` 조건 추가:** 썸네일은 `attachmentId`가 현재 본문의 **첫 파일 블록**이고 `thumbnailSource==='procedural'`일 때만 쓴다. 첨부 치수는 지금처럼 항상 쓴다. 이렇게 하면 P9의 "먼저 끝난 파일이 썸네일이 되는" 경합이 없어진다.
- **오류 메시지 추가(코드는 `invalid` 재사용):** `too_many_attachments`. 에디터 `errorMessage`에 `첨부는 10개까지예요.`를 추가한다.
- **후처리 연결:** `MemoEditor`에 `onAttachmentsInserted(itemId, files, attachments)` prop을 추가하고, 홈이 `capture.enqueueMedia`로 넘긴다(트랜잭션 밖, 불변식 1).

### 3.3 표적 검증(완료 기준)

| ID | 확인 | 종류 |
| --- | --- | --- |
| U-45 | `insertAttachments` 글 중간 삽입 → 줄바꿈 규칙대로 토큰이 들어감, 토큰 안 오프셋은 토큰 끝으로 옮김, 메모·첨부·blob 한 트랜잭션, 첫 블록이면 유형 갱신, `typeLocked`면 유지 | 단위 |
| U-46 | 블록 9개 + 파일 2개 → `too_many_attachments`·쓰기 0. 기준 본문 불일치 → `editor_conflict`. blob 쿼터 실패 → 0건 | 단위 |
| U-47 | `updateEditorItem`: 순서 변경 허용, 토큰 빼기 → 첨부 소프트 삭제(blob 유지), 다시 넣기 → 같은 첨부 되살림, 남의·처음 보는·중복 토큰 → `attachment_token_invalid`. 10개 → 1개 빼기 → 1개 삽입 → 뺀 토큰 다시 넣기 → `too_many_attachments`·쓰기 0 | 단위 |
| U-48 | 첫 블록이 바뀌면 자동 썸네일이 `procedural`로 돌아가고 `user`는 유지. 첫 파일이 아닌 첨부의 `applyMedia`는 썸네일을 쓰지 않음(치수만) | 단위 |
| E-44 | 글 두 줄 사이에 커서 → `첨부`로 이미지 → 그 자리에 블록, 새로고침 뒤 순서 유지, S-01 목록 썸네일 생성 | E2E |
| E-45 | 블록 `⋯` → `빼기` → 자리표시 `되돌리기` → 같은 자리 복원. 빼고 닫은 뒤 새로고침 → 블록 없음, 첫 블록이 바뀌어 S-01 썸네일이 새 첫 파일로 바뀜 | E2E |
| E-46 | `위로`·`아래로`로 두 블록 교환 → 새로고침 뒤 유지, 첫 블록 종류가 바뀌면 유형도 바뀜(`typeLocked` 아닌 경우) | E2E |
| E-47 | 9개 상태에서 3개 선택 → 1개만 들어가고 `2개 제외` 안내. 10개에서 선택 → 변화 없음. 10개에서 1개 빼기 → 다른 파일 넣기 → `되돌리기` → 블록 10개 유지, 자리표시와 안내 남음 | E2E |
| E-48 | 삽입 중 연타·입력 → 블록 중복 없음, 입력 보존. 쿼터 실패 모의 → 본문·첨부 그대로, 오류 글자 | E2E |
| E-49 | 도구 바 `#editorAttach` 위치(①구간 첫 버튼), 블록 `⋯`·자리표시 4폭+다크 G0~G8, 44px | E2E 배치 |

## 4. WP-2C-3 — 링크 카드·재생·확대

### 4.1 링크 카드 계약(Q-22)

| ID | 계약 |
| --- | --- |
| D-L1 | 문법: 본문 안 `![[link:<url>]]`. `<url>`은 `new URL()`로 정규화한 `http:`/`https:` 주소이며, 공백·`[`·`]`를 포함하면 안 된다. 그 밖은 `invalid / link_invalid`. `Attachment` 행은 만들지 않는다(Q-04 A). `extractAttachmentTokens`는 `link:` 토큰을 빼고 파일 토큰만 돌려준다. 새 `extractLinkCards(content): string[]`를 추가한다. |
| D-L2 | 넣기: 도구 바 `#editorLink`(링크 선형 25px, `aria-label="링크"`, S-02 A ②구간이라 `기울임` 다음 자리). 누르면 도구 바 자리가 한 줄 입력 `#editorLinkBar`로 바뀐다: `input#editorLinkInput type=url`(라벨 `링크 주소`), `추가`, `취소`. 입력을 열 때 클립보드는 읽지 않는다. `추가`를 누르면 마지막 커서 위치에 카드 토큰을 넣고 기존 `updateEditorItem` 자동 저장으로 저장한다(새 연산 없음). 주소가 잘못됐으면 입력을 지우지 않고 아래에 `http 또는 https 주소를 넣어 주세요`를 보인다. Esc·`취소`면 도구 바로 돌아가고 포커스는 `#editorLink`로 간다. |
| D-L3 | 상한은 D-M3과 같다(파일 + 카드 10개). 저장소 `updateEditorItem`·`insertAttachments`가 함께 센다. |
| D-L4 | 재분류: 첫 유효 블록이 카드면 `type = classifyUrl(url)`(`video`/`music`/`link`)이고 `sourceUrl`도 그 주소가 된다. 주소가 바뀌면 `linkMeta = null`이다. `typeLocked`면 유형은 유지한다. 첫 블록이 파일이면 기존처럼 `sourceUrl`을 보존한다. 에디터 위쪽의 `sourceUrl` 링크 줄은, 같은 주소의 카드가 본문에 있으면 숨긴다(중복 표시 방지). |
| D-L5a | **카드에서 온 `sourceUrl` 되돌리기:** 저장 전 현재 본문의 카드 목록에 `current.sourceUrl`이 있었는데 새 본문의 카드 목록에는 없으면, 그 `sourceUrl`은 카드에서 온 값으로 본다. 이때 `sourceUrl`·`linkMeta`를 비우고 새 본문으로 다시 판정한다. 남은 첫 블록이 카드면 D-L4를 따른다. 첫 블록이 파일이면 그 파일 종류가 유형이 되고 `sourceUrl=null`이다. 블록이 없으면 `classifyText(새 본문)`으로 판정한다(단독 URL이면 그 주소, 아니면 `text`). `typeLocked`면 유형만 유지한다. 카드 목록에 없던 기존 `sourceUrl`(단독 URL로 저장된 예전 메모)은 지금 규칙(`notes.ts:547-558`)대로 보존한다. |
| D-L5 | 카드 모양: 블록 안 `a[data-block-kind="link"]`(`href`, `target="_blank"`, `rel="noopener noreferrer"`). 도메인을 굵게, 전체 주소를 한 줄 말줄임으로 보이고, `linkMeta.title`이 있으면 그것을 먼저 보인다. 썸네일 이미지는 WP-3(`og:image`) 전까지 없다. 블록 `⋯`(빼기·위로·아래로)는 파일 블록과 같다. |

### 4.2 재생·확대 계약(Q-24)

| ID | 계약 | 근거 |
| --- | --- | --- |
| D-V1 | 영상: `<video controls preload="metadata" playsinline>`, 폭 100%, 높이는 `min(60vh, 첨부 비율)`. 음악: `<audio controls preload="metadata">` 위에 메모 제목 또는 `음악`과 길이(`durationMs`)를 보인다. 둘 다 객체 URL(`useFileUrl`)을 쓴다. 에디터를 닫으면 멈추고 URL을 해제한다. | FR-EDT-05, P11 |
| D-V2 | 한 번에 하나만 재생한다. 에디터 안에서 어떤 미디어가 `play`되면 다른 미디어는 `pause`한다. | 기본값(AI) — 모바일 메모·메신저 앱 일반 동작 |
| D-V3 | 이미지는 `<button aria-label="이미지 크게 보기">`로 감싼다. 누르면 중첩 `dialog#mediaViewer`(`showModal`)에 `object-fit: contain`으로 보이고, 닫기 `#mediaViewerClose`(44×44)를 둔다. Esc는 보기 창만 닫고 에디터는 그대로 둔다. 닫히면 포커스가 그 이미지 버튼으로 돌아간다. 확대·축소는 브라우저 기본 핀치에 맡긴다. | S-03, S-01(짧은 보기는 모달) |
| D-V4 | 평상시 블록의 `원본 파일 열기` 링크는 없앤다. 재생·표시에 실패하면(`error` 이벤트, 코덱 미지원) `이 기기에서 재생할 수 없어요` + `원본 파일 열기`만 보인다. blob이 없으면 기존 `첨부를 찾을 수 없어요 (원본 참조 유지)`를 그대로 둔다. | Q-24(보이는 요소 삭제라 묻기) |
| D-V5 | 미리보기 모드(`aria-pressed` 미리보기)에서도 블록을 같은 자리에 그린다(지금은 Markdown만 그린다). | 일관성 S-20 |

### 4.3 표적 검증(완료 기준)

| ID | 확인 | 종류 |
| --- | --- | --- |
| U-49 | `extractLinkCards`·`extractAttachmentTokens` 분리, `link_invalid`(ftp·공백·`]` 포함), 파일 9 + 카드 2 → `too_many_attachments`, 첫 블록 카드 → `type`/`sourceUrl` 갱신·`linkMeta` 초기화, `typeLocked` 유지. 텍스트 메모에 카드 추가 후 빼기 → `sourceUrl=null`·`type='text'`. 카드 2개 중 첫 카드 빼기 → 둘째 카드 주소로 바뀜. 단독 URL로 저장된 예전 메모의 `sourceUrl`은 글을 덧붙여도 유지 | 단위 |
| E-50 | `링크` → 주소 → `추가` → 커서 자리에 카드, 새로고침 뒤 유지, 카드 `target=_blank`·`rel` 확인, 잘못된 주소는 입력 유지 + 안내, 위쪽 `sourceUrl` 줄 중복 없음. 카드를 빼고 새로고침하면 위쪽 링크 줄도 다시 나타나지 않음 | E2E |
| E-51 | webm 영상·ogg/webm 음악 픽스처: 재생 → `paused=false`·`currentTime` 증가, 하나를 재생하면 다른 것이 멈춤, 닫으면 멈춤 | E2E |
| E-52 | 이미지 → `#mediaViewer` 열림, Esc → 보기 창만 닫히고 에디터 유지, 포커스 복귀. 재생 실패(깨진 blob) → 대체 문구 + `원본 파일 열기` | E2E |
| E-53 | 미리보기 모드에서 블록 표시, `#editorLinkBar`·카드·플레이어 4폭+다크 G0~G8, 44px, W1-04(홈 초기 JS ≤ 500KB) 유지 | E2E 배치 |

기존 E-24의 `원본 파일 열기` 단언은 D-V4에 맞춰 바꾼다. 계약 변경이므로 단언 완화가 아니다. Playwright Chromium에는 H.264/AAC 코덱이 없으므로, 픽스처는 WP-2 P9처럼 `MediaRecorder`가 만든 webm(및 ogg)을 쓴다.

## 5. 공통 불변식 대조

| 불변식 | 이번 범위에서 지킬 것 |
| --- | --- |
| 1 트랜잭션 밖 외부 I/O | `inspectMedia`·썸네일 생성은 트랜잭션 밖이다. 트랜잭션 안에서는 이미 가진 Blob을 `put`만 한다. 정리는 키만 읽는다 |
| 2 데이터 격리·비밀 | 링크 카드는 `http(s)`만, `rel="noopener noreferrer"`. Markdown은 계속 HTML을 허용하지 않는다. 남의 첨부 토큰은 거부한다 |
| 4 디자인 토큰 | 스낵바·메뉴·자리표시·링크 입력 줄·보기 창은 토큰 색만 쓴다. 곡률은 DR-2(0px, 버튼 필·원형만 예외). 44px, 대비 4.5:1 |
| 5 플랫폼 경계 | `video`·`audio`·`dialog`·`requestAnimationFrame`는 `*.web.tsx` 안에서만 쓴다. 저장소(`notes.ts`)는 DOM을 참조하지 않는다 |
| 6 초기 번들 | 새 의존성이 없다. 플레이어는 브라우저 내장이다. W1-04를 유지한다 |
| 7 소프트 삭제·순수 데이터 | 조회는 삭제 행을 뺀다. 복구는 같은 리비전만 한다. 30일 경계는 `>=`이다. `thumbnailSource=user`·`typeLocked`를 보호한다 |
| 8 순수성 | `decidePurge(got, now)`는 시계를 주입받는 순수 함수다. 분류는 기존 `classifyText`/`classifyUrl`을 재사용하며 네트워크를 쓰지 않는다 |
| 10 비목표 | 휴지통 화면·공유·소셜을 만들지 않는다 |

## 6. 담당·Git 처리

- 2C-1·2C-2는 [시니어] 직접 구현을 추천한다(§1 표). 시니어는 핵심 구현 + 표적 테스트 1~2개 + 커밋·`step/WP-2C-<n>` push까지 하고, 전체 회귀·E2E 보강·`main` 대상 PR·CI·결과 파일은 Gemini 주니어 4단계가 맡는다(`.team_docs/문서_운영.md` §6). 2C-3은 경합 위험이 낮아 사용자가 지정하면 주니어 구현도 가능하다(기본은 시니어).
- 4단계 인계는 WP-2B처럼 2C-1~3을 끝낸 뒤 한 번에 할지, Step마다 할지를 Q-20에서 함께 정한다.
- 결과 파일: `개발산출물/결과/WP-2C-1_메모_삭제.md`, `WP-2C-2_첨부_편집.md`, `WP-2C-3_링크_재생.md`.
- WP-2C가 끝나면 WP-2 관문(교차 모델 적대적 리뷰 + 오프라인 여정 E2E + NFR-01·02)으로 넘어간다.

## 7. 미확인(착수 전 공식 문서로 확인)

| 항목 | 확인할 곳 | 영향 |
| --- | --- | --- |
| `IDBObjectStore.getAllKeys` 지원과, 같은 readwrite 트랜잭션 안의 `delete` 순서 보장 | MDN `IDBObjectStore.getAllKeys`·`delete`, W3C IndexedDB 3.0 트랜잭션 순서 | D-2.2 정리 |
| 중첩 `dialog.showModal()`(dialog 안의 dialog)의 top layer 순서와 Esc 전달 | HTML 표준 `showModal`·top layer, MDN `<dialog>` | D-V3 |
| 메뉴 버튼 키보드 패턴(Enter/Space/화살표/Esc) | WAI-ARIA APG Menu Button | D-U1·D-M4 |
| Playwright `page.clock`으로 `setTimeout` 5,000ms 경계를 제어하는 방법(`runFor`/`fastForward`)과 IndexedDB 커밋 대기의 조합 | Playwright `Clock` 문서 | E-39·E-40 |
| Chromium의 `<video>` webm·`<audio>` ogg 재생과 `play()` 자동재생 정책(사용자 동작 없는 `play()`) | MDN Autoplay guide, Playwright `launchOptions` | E-51 |
| Snackbar 타이머 일시정지 관례 | M3 Snackbar guidelines, WCAG 2.2.1 | D-U4 |

## 8. 사용자 결정

| ID | 결정할 것 | 선택지 | 추천 |
| --- | --- | --- | --- |
| **Q-20** | WP-2C Step 분할·순서·크기 | (a) §1처럼 3 Step(2C-1 삭제·정리 / 2C-2 파일 첨부 편집 / 2C-3 링크 카드·재생), 2C-1은 8파일(상한 +1)로 진행, 4단계 인계는 2C-1~3 완료 뒤 한 번에 (b) 같은 3 Step이되 Step마다 4단계 인계 (c) 2 Step(삭제 / 첨부 편집+재생, 2C-2가 상한 초과) | **(a)** — WP-2B와 같은 운용으로 왕복을 줄인다. 2C-1의 8번째 파일은 스낵바 CSS라 빼기 어렵다. 구현 중 700줄을 넘을 근거가 생기면 §1의 ①부터 뺀다 |
| **Q-21** | 2C-1 삭제·복구·정리 계약 | §2 전체: `⋯` → `삭제` 바로 실행(확인창 없음), 홈 스낵바 `메모를 삭제했어요 · 실행 취소` 5초(포인터·포커스 중 멈춤, 새 삭제가 이전 것을 대체), 저장 전 새 메모는 삭제 비활성, `deleteItem`·`restoreItem(id, revision)`·`purgeExpired` 추가, `LocalDb`에 `fileKeys`·`deleteRows` 추가 | **§2대로 승인** |
| Q-21-b | 30일 정리 대상에 **노트 행**(과 그 표지 blob)을 포함할지 | (A) 포함: A-18 "소프트 삭제는 30일 뒤 영구 삭제"를 모든 엔티티에 적용 (B) 메모·첨부만, 노트 행은 남김 | **(A)** — WP-2B D-B6에서 표지 blob 정리를 이 Step으로 넘겼다. 노트 복구 화면은 없으므로 남길 이유가 없다 |
| Q-21-c | 무참조 blob 유예 | (A) 키 생성 시각 기준 30일 유예 (B) 유예 없이 즉시(같은 트랜잭션 직렬화로 경합은 없음) | **(A)** — WP-2-4 §6 추천. 앞으로 트랜잭션 밖에서 blob을 쓰는 경로(WP-3 다운로드 캐시 등)가 생겨도 안전하다 |
| **Q-22** | 링크 카드 문법·넣는 방법(FR-EDT-03 링크) | (A) `![[link:<url>]]` 토큰 + 도구 바 `링크` → 주소 한 칸 입력(`iOS 기본 메모앱 링크 추가` 입력 UI 기반, 팝업 대신 도구 바 자리 한 줄) (B) 본문에서 주소만 있는 줄을 자동으로 카드로 바꿈(기존 메모의 주소 줄도 갑자기 카드가 됨) (C) 링크 카드 없이 파일만(Q-04 A 변경) | **(A)** — 파일 토큰과 같은 블록 모델이라 위치·순서·상한 규칙을 하나로 쓴다. 기존 메모의 표시가 바뀌지 않는다 |
| **Q-23** | 2C-2 첨부 편집 동작 | §3 전체: 커서 위치 삽입, 블록 `⋯`(위로·아래로·빼기), `빼기`는 바로 실행 + 그 자리 `되돌리기`(에디터를 닫을 때까지), 대표 썸네일은 첫 블록 자동 추종(직접 지정은 P4), 10개 초과분 제외 안내, `insertAttachments` 추가와 `updateEditorItem`·`applyMedia` 규칙 개정 | **§3대로 승인** |
| **Q-24** | 2C-3 재생·확대에서 보이는 요소 변경 | (A) 영상·음악 내장 플레이어 + 하나만 재생 + 이미지 탭 확대, 평상시 `원본 파일 열기` 링크 제거(재생 실패 때만 보임) (B) (A)와 같되 `원본 파일 열기`를 블록 `⋯` 메뉴로 옮겨 유지 (C) 지금 링크를 그대로 두고 플레이어만 추가 | **(A)** — 플레이어가 생기면 같은 파일을 여는 링크가 겹친다(화면 노출 기준). 내려받기가 필요하면 (B) |

결정 뒤 착수 순서: Q-20·Q-21 확정 → 2C-1 구현 승인 → 시니어 0단계(템플릿 §0) 구현·표적 테스트·`step/WP-2C-1` push → 2C-2(Q-23) → 2C-3(Q-22·Q-24). Q-22·Q-24는 2C-3 착수 전까지만 정하면 된다.
