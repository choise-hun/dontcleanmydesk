# 결과 — WP-2C-1 메모 삭제·되살리기·30일 정리

- **Step:** `WP-2C-1` (WP-2C-1~3 4단계 일괄 마무리)
- **기준 명세:** [WP-2C 구현 명세](../명세/WP-2C_구현명세.md) §2
- **진행 파일:** [진행_WP-2](../진행_WP-2.md) §4.17
- **브랜치 / 기준 커밋:** `step/WP-2C-3` (`f421dbd` 시니어 구현 포함, PR은 `step/WP-2C-3` 단일 PR)
- **상태:** **전체 회귀·E2E 검증 완료 (PR 머지 대기)** — macOS/iOS Safari 실기기 렌더링·한글 IME는 Windows 11 환경 제약으로 미실행

---

## 1. 시니어 구현 확인 및 4단계 보강

1. **시니어 커밋(`f421dbd`) 확인:**
   - 변경 파일 8개: `app/src/data/notes.ts`, `app/src/data/localDb.web.ts`, `app/src/features/editor/MemoEditor.web.tsx`, `app/src/features/editor/editor.module.css`, `app/src/app/index.web.tsx`, `app/src/features/home/home.module.css`, `app/src/data/notes.test.ts`, `app/test/e2e/layout/memo-editor.spec.js`.
   - 계약 확인: S-02 `#editorMore`(`⋯`) → `#editorMenu` → `#editorDelete`(새 메모 `aria-disabled`), `deleteItem`·`restoreItem`·`purgeExpired`·`decidePurge`·`RETENTION_MS`, `LocalDb` `fileKeys`·`deleteRows`, 홈 `#itemUndo` 5초 스낵바(포인터·포커스 일시 정지, 연속 삭제 시 최신 대체).
2. **4단계 보완 및 결함 수정:**
   - **E-43 보강 (`app/test/e2e/layout/home.spec.js`):** `#itemUndo`와 `#captureToast` 동시 노출 상태에서 4폭(320/390/768/1150/1280) + 390 다크 비중첩 배치(`overlaps === false`), `#itemUndoAction` 44px 이상, `checkLayout` G0~G8 통과 검증.
   - **320px 2줄 토스트 겹침 해소 (`index.web.tsx`, `home.module.css`):** 기존 `.undo`가 `bottom: 72px` 고정이라 320px에서 `#captureToast`가 2줄로 줄바꿈되면 겹치는 결함이 E-43에서 발견됨 → `.toastStack` 플렉스 컨테이너(`gap: 8px`)로 묶어 계약 변경 없이 2줄 토스트에서도 비중첩 보장.
3. **표적 검증 (U-40~44 · E-39~43):**
   - `notes.test.ts`: `U-40`~`U-44`(삭제·복구·30일 경계·무참조 blob·원자성·삭제 후 늦은 저장/후처리 차단) 통과.
   - `memo-editor.spec.js` / `home.spec.js`: `E-39`~`E-42`(4초 실행 취소·5초 만료·호버 멈춤·연속 삭제·새 메모 비활성·flush·키보드·30일 정리) 및 `E-43`(6개 뷰포트·다크 비중첩 배치) 모두 통과.

---

## 2. 검증 명령 및 실제 결과

### 2.1 단위·정적·가드레일 검사

| 항목 | 명령 | 결과 | 비고 |
| --- | --- | --- | --- |
| 전체 단위 + 가드레일 | `cd app; npm test` | **vitest 5 files 77 passed, node --test 10 passed (fail 0, skip 0)** | `notes.test.ts` 55건(U-01~49 포함), `design_rules`·`guardrail_checklist`·`build_sw` 10건 |
| 타입 체크 | `cd app; npm run typecheck` | **오류 0** | `tsc --noEmit` |
| 린트 | `cd app; npm run lint` | **오류 0** | `expo lint` |

### 2.2 웹 export · 초기 번들 · Docker E2E

| 항목 | 명령 / 대상 | 결과 | 비고 |
| --- | --- | --- | --- |
| 웹 export | `cd app; npm run export:web` | **성공 (exit 0)** | `dist/` 생성 (web bundles 32), `sw.js: BUILD_ID=ffdb20514bd3, precache 29개` |
| Docker 웹 기동 | `docker compose up -d --build web` | **성공** | `http://localhost:8081` 최신 빌드 서빙 |
| 초기 번들 (W1-04 기준) | `E-25b` 및 `app/dist/index.html` JS gzip 합산 | **통과 (`293,805 B ≤ 500,000 B`)** | `__expo-metro-runtime` 3,896 B + `entry` 289,909 B, `skia: []`, `matter-js: []` |
| Playwright E2E 5종 | `memo-editor` + `home` + `capture` + `book-sheet` + `pwa` | **128 passed (128), skip 0 (58.1s)** | `LAYOUT_SHOTS=1`, `PLAYWRIGHT_BROWSERS_PATH=%LOCALAPPDATA%\ms-playwright` |
| `collage-preview.spec.js` | `W1-01~03` · `W1-06` · `W1-04` | **15 passed, 1 failed** | `W1-01~03`·`W1-06` 통과. `W1-04`(4G warm 30s 타임아웃)는 기존 Windows 환경/PEND-01 한계 |

---

## 3. 미실행 및 남은 제한

- macOS/iOS Safari 실기기 렌더링 및 한글 IME 입력은 Windows 11 환경 제약으로 미실행.
- WP-3 동기화 도입 시 미푸시 tombstone 30일 정리 금지 조건 추가 필요(명세 §2.3 · 진행 파일 §5 기록).
