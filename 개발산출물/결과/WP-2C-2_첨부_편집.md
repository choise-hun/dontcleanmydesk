# 결과 — WP-2C-2 S-02 파일 첨부 편집

- **Step:** `WP-2C-2` (WP-2C-1~3 4단계 일괄 마무리)
- **기준 명세:** [WP-2C 구현 명세](../명세/WP-2C_구현명세.md) §3
- **진행 파일:** [진행_WP-2](../진행_WP-2.md) §4.18
- **브랜치 / 기준 커밋:** `step/WP-2C-3` (`06a0c77` 시니어 구현 포함, PR은 `step/WP-2C-3` 단일 PR)
- **상태:** **전체 회귀·E2E 검증 완료 (PR 머지 대기)** — macOS/iOS Safari 실기기 렌더링은 Windows 11 환경 제약으로 미실행

---

## 1. 시니어 구현 확인 및 4단계 보강

1. **시니어 커밋(`06a0c77`) 확인:**
   - 변경 파일 5개: `app/src/data/notes.ts`, `app/src/data/notes.test.ts`, `app/src/features/editor/MemoEditor.web.tsx`, `app/src/features/editor/editor.module.css`, `app/src/app/index.web.tsx`.
   - 계약 확인: `#editorAttach` 커서 위치 삽입(`insertAttachments`), `updateEditorItem` 토큰 규칙 개정(순서 변경·빼기 소프트 삭제·되돌리기 복원·남의/처음 보는/중복 토큰 거부·상한 재검사 `too_many_attachments`), `applyMedia` 첫 파일 블록 조건, 블록 `⋯` 메뉴(`위로`·`아래로`·`빼기`), 자리표시 `되돌리기`, 10개 초과 안내(`#editorNotice`).
2. **4단계 보완 및 결함 수정:**
   - **E-44~E-49 정식 E2E 작성 (`app/test/e2e/layout/memo-editor.spec.js`):** 커서 위치 삽입·새로고침·S-01 썸네일(E-44), 빼기·되돌리기·빼고 닫기 후 새 첫 파일 썸네일 갱신(E-45), 위로·아래로 순서 교환 및 첫 블록 종류 변화(E-46), 9+3/10/빼기+삽입+되돌리기 상한(E-47), 쿼터 실패 모의·연속 삽입(E-48), `#editorAttach` 1번 위치 및 4폭+다크 G0~G8 44px 배치(E-49) 추가.
   - **`rethumb` 썸네일 누락 버그 수정 (`MemoEditor.web.tsx`):** `insertFiles` 직후 `thumbRef.current`가 `null`인 상태에서 첫 블록을 빼면 `rethumb`의 `if (!previous || ...)` 가드가 후처리를 건너뛰어 S-01 새 첫 파일 썸네일이 생성되지 않는 결함이 E-45에서 발견됨 → `!previous ||` 조건을 제거해 `saved.thumbnailLocalUri === null && saved.thumbnailSource === 'procedural'`이고 첫 파일이 존재할 때 항상 후처리를 재호출하도록 1줄 수정(계약 변경 없음).
3. **표적 검증 (U-45~48 · E-44~49):**
   - `notes.test.ts`: `U-45`~`U-48` 통과.
   - `memo-editor.spec.js`: `E-44`~`E-49`(6개 뷰포트 배치 포함) 전부 통과.

---

## 2. 검증 명령 및 실제 결과

| 항목 | 명령 / 대상 | 결과 | 비고 |
| --- | --- | --- | --- |
| 단위 + 가드레일 | `cd app; npm test` | **vitest 5 files 77 passed, node --test 10 passed (fail 0, skip 0)** | `U-45`~`U-48` 포함 |
| 타입 체크 / 린트 | `cd app; npm run typecheck && npm run lint` | **오류 0 / 오류 0** | — |
| 웹 export + Docker | `npm run export:web` → `docker compose up -d --build web` | **성공** | `http://localhost:8081` |
| Playwright E2E 5종 | `memo-editor` + `home` + `capture` + `book-sheet` + `pwa` | **128 passed (128), skip 0 (58.1s)** | `E-44`~`E-49` 포함 |

---

## 3. 미실행 및 남은 제한

- macOS/iOS Safari 실기기 렌더링 및 파일 선택기 동작은 Windows 11 환경 제약으로 미실행.
