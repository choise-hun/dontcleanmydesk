# 결과 — WP-2C-3 링크 카드·재생·확대

- **Step:** `WP-2C-3` (WP-2C-1~3 4단계 일괄 마무리)
- **기준 명세:** [WP-2C 구현 명세](../명세/WP-2C_구현명세.md) §4
- **진행 파일:** [진행_WP-2](../진행_WP-2.md) §4.19
- **브랜치 / 기준 커밋:** `step/WP-2C-3` (`cb717e8`·`2750354` 시니어 구현 포함, PR은 `step/WP-2C-3` 단일 PR)
- **상태:** **전체 회귀·E2E 검증 완료 (PR 머지 대기)** — macOS/iOS Safari 실기기 렌더링은 Windows 11 환경 제약으로 미실행

---

## 1. 시니어 구현 확인 및 4단계 보강

1. **시니어 커밋(`cb717e8`·`2750354`) 확인:**
   - 변경 파일 5개: `app/src/data/notes.ts`, `app/src/data/notes.test.ts`, `app/src/features/editor/MemoEditor.web.tsx`, `app/src/features/editor/editor.module.css`, `app/test/e2e/layout/memo-editor.spec.js`(E-24 D-V4 교체).
   - 계약 확인: `extractLinkCards`·`isValidLinkUrl`·`link_invalid`, 파일+카드 10개 상한, 첫 블록 카드 `type`/`sourceUrl` 갱신 및 `D-L5a` 되돌리기, `#editorLink` → `#editorLinkBar`, `<video>`·`<audio>` 내장 재생(하나만 재생), `#mediaViewer` 중첩 모달, 평상시 `원본 파일 열기` 제거(실패 때만 표시), 미리보기 블록 표시.
2. **4단계 보완 및 미해결(320px 도구 바 넘침) 해결:**
   - **320px 도구 바 넘침 해결 (`MemoEditor.web.tsx`, `editor.module.css`):** 전역 규칙(`~/config/claude/CLAUDE.md`, `~/config/rules/frontend-layout.md` §5)에 따라 기본 가로 스크롤바를 숨기고(`scrollbar-width: none`, `::-webkit-scrollbar { display: none }`), `.toolbarWrap` 내부 좌·우 끝에 이동 가능한 방향에만 뜨는 반투명 글래스모피즘 원형 `<` `>` 오버레이 버튼(`.toolbarNav`, 44×44)을 추가했다. 바깥 `.toolbarWrap`이 배경을 갖고 `#editorToolbar`는 `overflow-x: auto`를 유지해 `E-25 320px light` G1 넘침 실패를 해소했다.
   - **E-50~E-53 정식 E2E 작성 (`app/test/e2e/layout/memo-editor.spec.js`):** 링크 카드 입력·안내·`rel`·중복 숨김·빼기 후 미노출(E-50), webm 영상/음악 재생·하나만 재생·닫으면 멈춤(E-51), `#mediaViewer` Esc·포커스 복귀·깨진 blob 대체 문구(E-52), 미리보기 블록 표시 및 링크 바/카드/플레이어 4폭+다크 G0~G8·44px 배치(E-53) 추가.
3. **표적 검증 (U-49 · E-25 · E-50~53):**
   - `notes.test.ts`: `U-49a~f` 포함 55/55 통과.
   - `memo-editor.spec.js`: `E-25` 6개 뷰포트(320px 포함)·`E-25b`·`E-50`~`E-53` 전부 통과.

---

## 2. 검증 명령 및 실제 결과

| 항목 | 명령 / 대상 | 결과 | 비고 |
| --- | --- | --- | --- |
| 단위 + 가드레일 | `cd app; npm test` | **vitest 5 files 77 passed, node --test 10 passed (fail 0, skip 0)** | `U-49` 포함 |
| 타입 체크 / 린트 | `cd app; npm run typecheck && npm run lint` | **오류 0 / 오류 0** | — |
| 웹 export + Docker | `npm run export:web` → `docker compose up -d --build web` | **성공** | `http://localhost:8081` |
| 초기 번들 (W1-04 기준) | `E-25b` 및 `app/dist/index.html` JS gzip 합산 | **통과 (`293,805 B ≤ 500,000 B`)** | `skia: []`, `matter-js: []` |
| Playwright E2E 5종 | `memo-editor` + `home` + `capture` + `book-sheet` + `pwa` | **128 passed (128), skip 0 (58.1s)** | `E-25` 320px, `E-25b`, `E-50`~`E-53` 포함 |

---

## 3. 스크린샷 검토 (정렬규격 §6 Q1~Q9)

`LAYOUT_SHOTS=1`로 생성된 `memo-editor-320-light.png`, `memo-editor-390-light.png`, `memo-editor-390-dark.png`, `memo-editor-1280-light.png`를 직접 열람해 검토했다.

| 질문 | 320 | 390 | 768 / 1150 / 1280 | 다크 (390) | 판정 |
| --- | --- | --- | --- | --- | --- |
| **Q1** 헤더·제목·본문·태그·하단 도구 바가 한눈에 보임 | ○ | ○ | ○ | ○ | **○** |
| **Q2** 상·하단 바 및 본문 여백 균일, 빈 덩어리 없음 | ○ | ○ | ○ | ○ | **○** |
| **Q3** 헤더(`editor-head`)와 본문·태그·도구 바 기준선 일치 | ○ | ○ | ○ | ○ | **○** |
| **Q4** 날짜·제목·본문·안내 위계 명확 | ○ | ○ | ○ | ○ | **○** |
| **Q5** 한국어 placeholder·태그 안내 자연스러움 | ○ | ○ | ○ | ○ | **○** |
| **Q6** 320px 도구 바 `<` `>` 오버레이로 가로 넘침 없음, 390~1280px 한 줄 정렬 | ○ | ○ | ○ | ○ | **○** |
| **Q7** 무채색 토큰 색만 사용 | ○ | ○ | ○ | ○ | **○** |
| **Q8** DR-2 준수(본문/카드/칩 직각 0px, 버튼 필·원형) | ○ | ○ | ○ | ○ | **○** |
| **Q9** 다크 모드 경계(`--line`) 및 텍스트 대비 충분 | — | — | — | ○ | **○** |

---

## 4. 미실행 및 남은 제한

- macOS/iOS Safari 실기기 렌더링 및 오디오/비디오 코덱 재생은 Windows 11 환경 제약으로 미실행.
