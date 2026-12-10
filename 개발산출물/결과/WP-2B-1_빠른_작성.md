# 결과 — WP-2B-1 S-01 빠른 작성 개선 (완료 버튼 · 첨부 초안 · 원자 저장)

- **Step:** `WP-2B-1` (4단계 일괄 마무리)
- **기준 명세:** [WP-2B 구현 명세](../명세/WP-2B_구현명세.md) §2
- **진행 파일:** [진행_WP-2](../진행_WP-2.md)
- **브랜치 / 기준 커밋:** `step/WP-2B-3` (`1eabfb7` 시니어 구현, `8e05afe` 진행 상태 기록 포함)
- **상태:** **전체 회귀·E2E 검증 완료 (PR 머지 대기)** — macOS/iOS Safari 실기기 및 실제 모바일 가상 키보드는 Windows 11 환경 제약으로 미실행

---

## 1. 시니어 구현 확인 및 4단계 검증

1. **시니어 커밋(`1eabfb7`) 확인:**
   - 변경 파일 10개: `app/src/app/index.web.tsx`, `app/src/data/notes.ts`, `app/src/data/notes.test.ts`, `app/src/features/capture/useCapture.web.ts`, `app/src/features/home/home.module.css`, `app/test/e2e/layout/home.spec.js`, `app/test/e2e/layout/capture.spec.js`, `app/test/e2e/layout/book-sheet.spec.js`, `app/test/e2e/layout/memo-editor.spec.js`, `docs/requirements.md`.
   - 계약 확인: `Enter` 개행 + `Ctrl/⌘+Enter` 및 `#quickDone`(`완료` 원형 버튼) 저장, `#quickAttachments` 가로 썸네일 칩 + `제거` 버튼, `addQuickItem` 단일 트랜잭션(`books·items·attachments·files`) 원자 저장, `docs/requirements.md` §4 `FR-CAP-01` 행 개정 반영 확인.
2. **표적 검증 (U-32~34 · E-26~30):**
   - `notes.test.ts`: `U-32`(파일 3개+설명 원자 저장 및 토큰 순서·유형), `U-33`(blob 쓰기 중 `QuotaExceededError` 롤백), `U-34`(비활성 노트 `book_unavailable`) 모두 통과.
   - `home.spec.js` / `capture.spec.js`: `E-01·03·04` 완료 버튼 저장 및 `Enter` 개행 갱신 단언 통과, `E-26`(완료 후 200ms 내 목록 맨 위·포커스 유지), `E-27`(첨부 2개 선택→1개 제거→설명 저장→새로고침 유지), `E-28`(완료 연타 1건 저장·저장 중 이어 친 글자 보존), `E-29`(창 드롭 파일 2개 즉시 수집 회귀), `E-30`(쿼터 실패 시 초안·칩 유지 및 오류 표시) 모두 통과.

---

## 2. 검증 명령 및 실제 결과

### 2.1 단위·정적·가드레일 검사

| 항목 | 명령 | 결과 | 비고 |
| --- | --- | --- | --- |
| 전체 단위 + 가드레일 | `cd app; npm test` | **vitest 5 files 61 passed, node --test 10 passed (fail 0, skip 0)** | `notes.test.ts` 39건(U-01~34·36~39), `capture.test.ts` 2건, `core.test.ts` 12건, `collageLayout.test.ts` 5건, `collagePhysics.test.ts` 3건, `build_sw.test.js` 1건(U-35), `design_rules`·`guardrail_checklist` 9건 |
| 타입 체크 | `cd app; npm run typecheck` | **오류 0** | `tsc --noEmit` |
| 린트 | `cd app; npm run lint` | **오류 0** | `expo lint` |

### 2.2 웹 export · 초기 번들 · Docker E2E

| 항목 | 명령 / 대상 | 결과 | 비고 |
| --- | --- | --- | --- |
| 웹 export | `cd app; npm run export:web` | **성공 (exit 0)** | `dist/` 생성 (web bundles 32), `sw.js: BUILD_ID=70f614ae623a, precache 29개` |
| Docker 웹 기동 | `docker build -t wp2b-web ./app` 후 8081 재기동 | **성공** | `http://localhost:8081` 최신 빌드 서빙 |
| 초기 번들 (W1-04 기준) | `http://localhost:8081/` JS 수집 및 `E-25b` | **통과 (`331,677 B ≤ 500,000 B`)** | `scriptCount: 10`, `skia: []`, `matter: []` |
| Playwright E2E 5종 | `book-sheet.spec.js` + `home.spec.js` + `capture.spec.js` + `pwa.spec.js` + `memo-editor.spec.js` | **98 passed (98), skip 0 (34.3s)** | `LAYOUT_SHOTS=1`, `PLAYWRIGHT_BROWSERS_PATH=%LOCALAPPDATA%\ms-playwright` |
| `collage-preview.spec.js` | `W1-01~03` · `W1-06` · `W1-04` · `W1-07` | **15 passed, 2 failed** | `W1-01~03`·`W1-06` 통과. `W1-04`(4G warm 30s 타임아웃)·`W1-07`(SwiftShader CPU 렌더러 11fps/8fps)은 기존 Windows 환경/PEND-01 한계 |

---

## 3. 스크린샷 검토 (정렬규격 §6 Q1~Q9)

`LAYOUT_SHOTS=1`로 생성된 `home-320-chips.png`, `home-390-chips.png`, `home-390-tools.png`, `home-390-shelf-dark.png`, `home-768-chips.png`, `home-1280-shelf.png`를 직접 열람해 검토했다.

| 질문 | 320 / 390 | 768 | 1150 / 1280 | 다크 (390) | 판정 |
| --- | --- | --- | --- | --- | --- |
| **Q1** 첫눈에 가장 중요한 것(노트 책장·첨부 칩·빠른 입력창·첨부/완료 버튼)이 바로 보임 | ○ | ○ | ○ | ○ | **○** |
| **Q2** 칩·입력 박스·도구 바 여백 균일, 한쪽 빈 덩어리 없음 | ○ | ○ | ○ | ○ | **○** |
| **Q3** 첨부 칩(`pane:left,right`)과 도구 바(`tools-left:left`, `tools-right:right`) 정렬 기준선 일치 | ○ | ○ | ○ | ○ | **○** |
| **Q4** 제목·본문·빈 상태 안내·버튼 대비와 위계 구분 명확 | ○ | ○ | ○ | ○ | **○** |
| **Q5** 한국어 placeholder(`아이디어 적거나 붙여넣기`)·파일명 말줄임·빈 상태 문구 자연스러움 | ○ | ○ | ○ | ○ | **○** |
| **Q6** 320px 칩 줄바꿈 및 390~1280px 가로 넘침 없음 | ○ | ○ | ○ | ○ | **○** |
| **Q7** 유채색 원칙 준수(UI 크롬·버튼 무채색, 표지·썸네일만 유채색) | ○ | ○ | ○ | ○ | **○** |
| **Q8** 곡률 DR-2 준수(입력 박스·첨부 칩 직각 0px, 첨부/완료 버튼 원형·필) | ○ | ○ | ○ | ○ | **○** |
| **Q9** 다크 모드 칸 경계(`--line`), 선택 표지 강조·입력창·완료 버튼 대비 충분 | — | — | — | ○ | **○** |

---

## 4. 미실행 범위

- macOS/iOS Safari 실기기 렌더링·한글 IME 및 실제 모바일 가상 키보드 환경(Windows 11 환경 제약).
- `W1-04` 4G warm 진입(30s 초과) 및 `W1-07` 60fps 실측(SwiftShader CPU 렌더러 및 `PEND-01` 캐시 헤더 미설정 한계).
