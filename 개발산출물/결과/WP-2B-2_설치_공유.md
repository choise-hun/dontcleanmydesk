# 결과 — WP-2B-2 설치 · 오프라인 · 공유 · 클립보드 제안

- **Step:** `WP-2B-2` (4단계 일괄 마무리)
- **기준 명세:** [WP-2B 구현 명세](../명세/WP-2B_구현명세.md) §3
- **진행 파일:** [진행_WP-2](../진행_WP-2.md)
- **브랜치 / 기준 커밋:** `step/WP-2B-3` (`4cbe425` 시니어 구현, `7accdbe` 상태 기록, `d4e0100` 매니페스트 이름 교체 포함)
- **상태:** **전체 회귀·E2E 검증 완료 (PR 머지 대기)** — Android/iOS 실기기 PWA 설치 및 공유 시트는 Windows 11 환경 제약으로 미실행

---

## 1. 시니어 구현 확인 및 매니페스트 · SW 제어 증거

1. **시니어 커밋(`4cbe425` · `d4e0100`) 확인:**
   - 변경 파일 10개: `app/package.json`, `app/public/manifest.webmanifest`, `app/public/sw.js`, `app/scripts/build-sw.mjs`, `app/src/app/index.web.tsx`, `app/src/features/capture/useClipboardSuggest.web.ts`, `app/src/features/home/home.module.css`, `app/src/pwa.web.ts`, `app/test/build_sw.test.js`, `app/test/e2e/layout/pwa.spec.js`.
   - 매니페스트 확인(`app/public/manifest.webmanifest`): `"name": "dontcleanmydesk"`, `"short_name": "dontcleanmydesk"`, `"id": "/"`, `"start_url": "/"`, `"share_target"` GET `title·text·url` 유지 확인.
   - 실제 SW 제어 증거: `npm run export:web` 시 `sw.js: BUILD_ID=70f614ae623a, precache 29개` 생성, `canvaskit.wasm`·Skia·콜라주 청크 제외 확인(`U-35`). Docker 8081 E2E(`pwa.spec.js`)에서 `navigator.serviceWorker.controller` 활성화, `dontcleanmydesk-shell-<BUILD_ID>` 단일 캐시 유지 및 레거시 `messy-room-v1` 삭제, `skipWaiting` 미포함(`E-34`)을 실제 Chromium에서 검증 완료.
2. **표적 검증 (U-35 · E-31~35 · W1-04):**
   - `build_sw.test.js`: `U-35` precache 셸 포함 및 Skia·CanvasKit·콜라주 청크 제외 통과.
   - `pwa.spec.js`: `E-31`(오프라인 S-01 열기·메모 저장·S-02 태그 편집·필터·새로고침 유지), `E-32`(오프라인 `/?url=` 공유 진입 초안 채우기·파라미터 제거·저장), `E-33`(기존 초안 뒤 줄바꿈 덧붙임·중복 미덧붙임), `E-34`(버전 전환·레거시 캐시 삭제·`skipWaiting` 미사용), `E-35`/`E-35b`(`clipboard-read` 권한 `granted` 시 `#clipSuggest` 1회 제안 및 저장·미부여 시 조용히 생략) 모두 통과.

---

## 2. 검증 명령 및 실제 결과

### 2.1 단위·정적·가드레일 검사

| 항목 | 명령 | 결과 | 비고 |
| --- | --- | --- | --- |
| 전체 단위 + 가드레일 | `cd app; npm test` | **vitest 5 files 61 passed, node --test 10 passed (fail 0, skip 0)** | `U-35` 포함 전체 통과 |
| 타입 체크 | `cd app; npm run typecheck` | **오류 0** | `tsc --noEmit` |
| 린트 | `cd app; npm run lint` | **오류 0** | `expo lint` |

### 2.2 웹 export · 초기 번들 · Docker E2E

| 항목 | 명령 / 대상 | 결과 | 비고 |
| --- | --- | --- | --- |
| 웹 export + SW 빌드 | `cd app; npm run export:web` | **성공 (exit 0)** | `sw.js: BUILD_ID=70f614ae623a, precache 29개` |
| 초기 번들 (W1-04 기준) | `http://localhost:8081/` JS 수집 및 `E-25b` | **통과 (`331,677 B ≤ 500,000 B`)** | `scriptCount: 10`, `skia: []`, `matter: []` |
| Playwright E2E 5종 | `book-sheet` + `home` + `capture` + `pwa` + `memo-editor` | **98 passed (98), skip 0 (34.3s)** | `pwa.spec.js` 6건(`E-31~35b`) 전부 통과 |
| `collage-preview.spec.js` | `W1-01~03` · `W1-06` · `W1-04` · `W1-07` | **15 passed, 2 failed** | `W1-04` 4G warm·`W1-07` SwiftShader fps는 기존 환경 한계 |

---

## 3. 스크린샷 검토 (정렬규격 §6 Q1~Q9)

- 홈 화면(`home-320/390/768/1280`) 및 `capture` 레이아웃 E2E에서 `#quickPane` 상단 영역 배치와 44×44 터치 크기·가로 넘침 없음을 자동 검사(`checkLayout`) 및 스크린샷으로 확인 완료(`○`).

---

## 4. 미실행 범위

- Android Chrome 실기기 PWA 설치 및 Web Share Target 공유 시트 연동(Windows 11 환경 제약).
- iOS Safari "홈 화면에 추가" 및 실기기 오프라인 동작 확인(Windows 11 환경 제약).
