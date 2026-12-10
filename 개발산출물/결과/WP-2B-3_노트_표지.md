# 결과 — WP-2B-3 노트 표지 개선 (단색 · 기본 · 이미지 · 스택 버튼 · 시기 접기)

- **Step:** `WP-2B-3` (4단계 일괄 마무리)
- **기준 명세:** [WP-2B 구현 명세](../명세/WP-2B_구현명세.md) §4
- **진행 파일:** [진행_WP-2](../진행_WP-2.md)
- **브랜치 / 기준 커밋:** `step/WP-2B-3` (`1bb14a0` 시니어 구현, `edb987e` 인계 기록 포함)
- **상태:** **전체 회귀·E2E 검증 완료 (PR 머지 대기)** — macOS/iOS Safari 실기기 `OffscreenCanvas` WebP/JPEG 인코딩은 Windows 11 환경 제약으로 미실행

---

## 1. 시니어 구현 확인 및 4단계 검증

1. **시니어 커밋(`1bb14a0`) 확인:**
   - 변경 파일 8개: `app/src/app/index.web.tsx`, `app/src/data/localDb.web.ts`, `app/src/data/notes.ts`, `app/src/data/notes.test.ts`, `app/src/features/books/BookSheet.web.tsx`, `app/src/features/books/books.module.css`, `app/src/platform/media.web.ts`, `app/test/e2e/layout/book-sheet.spec.js`.
   - 계약 확인: `단색 / 기본 / 이미지` 세그먼트(`solid-1~8`, `cover-1~8`, `idb-file:cover:<bookId>:<uuidv7>`), `cropCover` 3:4 가운데 자동 자르기, `TxWrite.deleteFiles` 동일 트랜잭션 내 이전 표지 blob 물리 삭제, `#coverStack` 스크롤바 숨김 + 좌우 글래스 `<` `>` 버튼 + 좌우 화살표 키, `시기 설명 (선택)` 하단 접힘 토글 확인.
2. **표적 검증 (U-36~39 · E-36~38):**
   - `notes.test.ts`: `U-36`(`createBook({coverImage})` `idb-file:cover:<bookId>:` URI 및 `readFile` 반환), `U-37`(이미지 교체 시 새 blob 저장·이전 blob 삭제 원자성 및 쓰기 실패 롤백), `U-38`(`solid-3` 저장·재읽기, `cover-9`·`solid-0` `cover_invalid`), `U-39`(기존 v2 `cover-*` 행 이관 없이 `기본` 호환) 모두 통과.
   - `book-sheet.spec.js`: `E-36`(단색·기본·이미지 전환, 3:4 이미지 저장·책장·새로고침 유지·재편집 시 이미지 선택 상태), `E-37`(4폭 모두 `#coverStack` 가로 스크롤바 없음·끝 방향 `<`/`>` 버튼 숨김·클릭 및 화살표 이동), `E-38`(시기 설명 토글 열기/닫기 값 유지 및 값 있는 노트 편집 시 열린 채 시작) 모두 통과.

---

## 2. 검증 명령 및 실제 결과

### 2.1 단위·정적·가드레일 검사

| 항목 | 명령 | 결과 | 비고 |
| --- | --- | --- | --- |
| 전체 단위 + 가드레일 | `cd app; npm test` | **vitest 5 files 61 passed, node --test 10 passed (fail 0, skip 0)** | `U-36~39` 포함 전체 통과 |
| 타입 체크 | `cd app; npm run typecheck` | **오류 0** | `tsc --noEmit` |
| 린트 | `cd app; npm run lint` | **오류 0** | `expo lint` |

### 2.2 웹 export · 초기 번들 · Docker E2E

| 항목 | 명령 / 대상 | 결과 | 비고 |
| --- | --- | --- | --- |
| 웹 export | `cd app; npm run export:web` | **성공 (exit 0)** | `dist/` 생성 (web bundles 32) |
| 초기 번들 (W1-04 기준) | `http://localhost:8081/` JS 수집 및 `E-25b` | **통과 (`331,677 B ≤ 500,000 B`)** | `scriptCount: 10`, `skia: []`, `matter: []` |
| Playwright E2E 5종 | `book-sheet` + `home` + `capture` + `pwa` + `memo-editor` | **98 passed (98), skip 0 (34.3s)** | `book-sheet.spec.js` `E-09~15`·`E-36~38` 전부 통과 |
| `collage-preview.spec.js` | `W1-01~03` · `W1-06` · `W1-04` · `W1-07` | **15 passed, 2 failed** | `W1-04` 4G warm·`W1-07` SwiftShader fps는 기존 환경 한계 |

---

## 3. 스크린샷 검토 (정렬규격 §6 Q1~Q9)

`LAYOUT_SHOTS=1`로 생성된 `book-sheet-320-light-1.png`, `book-sheet-390-light-1.png`, `book-sheet-390-dark-1.png`, `book-sheet-768-light-1.png`, `book-sheet-1150-light-1.png`, `book-sheet-1280-light-1.png`를 직접 열람해 검토했다.

| 질문 | 320 / 390 | 768 | 1150 / 1280 | 다크 (390) | 판정 |
| --- | --- | --- | --- | --- | --- |
| **Q1** 시트 상단·세그먼트(`단색/기본/이미지`)·큰 3:4 표지·스택·시기 설명·완료 버튼 한눈에 보임 | ○ | ○ | ○ | ○ | **○** |
| **Q2** 세그먼트·미리보기·스택·구분선 아래 시기 설명 여백 균일 | ○ | ○ | ○ | ○ | **○** |
| **Q3** 라벨·입력창·세그먼트·구분선 좌우 기준선 일치 | ○ | ○ | ○ | ○ | **○** |
| **Q4** 시트 제목·필드 라벨·세그먼트 선택/미선택·주 버튼 위계 명확 | ○ | ○ | ○ | ○ | **○** |
| **Q5** 한국어 라벨(`단색`, `기본`, `이미지`, `시기 설명 (선택)`, `+ 시기 설명`, `노트 만들기`) 자연스러움 | ○ | ○ | ○ | ○ | **○** |
| **Q6** 320~1280px 전 폭에서 `#coverStack` 가로 스크롤바 미노출 및 시트 가로 넘침 없음 | ○ | ○ | ○ | ○ | **○** |
| **Q7** 유채색 원칙 준수(UI 크롬 무채색, 표지 미리보기·스택만 저채도 8색) | ○ | ○ | ○ | ○ | **○** |
| **Q8** 곡률 DR-2 준수(입력창·세그먼트·표지 직각 0px, 닫기/`<`/`>`/완료 버튼 원형·필) | ○ | ○ | ○ | ○ | **○** |
| **Q9** 다크 모드 세그먼트 선택 대비·글래스 `>` 버튼·구분선·입력창 경계 충분 | — | — | — | ○ | **○** |

---

## 4. 미실행 범위

- macOS/iOS Safari 실기기 렌더링 및 `cropCover` WebP/JPEG 변환 동작(Windows 11 환경 제약).
