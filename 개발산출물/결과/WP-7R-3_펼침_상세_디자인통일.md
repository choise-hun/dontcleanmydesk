# WP-7R-3 펼침·상세·나머지 디자인 통일 결과

- **마감:** 중간 step 끝, 4단계(2026-12-25, macOS, Gemini 주니어). 기준 `main` `b51fe12` (PR #49 머지 확인), 작업 브랜치 `step/WP-7R-3-spread`.
- **명세:** [WP-7R 구현명세](../명세/WP-7R_구현명세.md) §3~7 · [화면계약_앱_노트](../명세/화면계약_앱_노트.md) · [진행 §9~10](../진행_WP-7R.md).
- **상태 구분:** **게시·검증 완료(PR 머지 대기)** / **§3.1 R-2 전체 수용 보류** (`zine-1~4`는 읽기·무손실 편집만 유지, 신규 선택·쓰기 금지. 서버 계약 변경 없음).
- **제외 범위:** `계획/상용_서비스_계획.md`, `개발산출물/명세/WP-7R_{구현명세,영향목록}.md`, 중앙 config(`~/config/dontcleanmydesk/`), 서버 계약 변경, `zine-1~4` 신규 쓰기.

## 1. 바뀐 파일 (시니어 인계 13개 + 문서 갱신)

| 영역 | 파일 |
| --- | --- |
| 노트 화면 | `app/src/app/book/[id].tsx`, `app/src/app/book/[id].web.tsx` |
| 펼침·레이아웃 | `app/src/features/collage/{NotebookSpread2D.tsx,NotebookSpread2D.web.tsx,collage2d.module.css,pieceLayout.ts,pieceLayout.test.ts}` |
| 상세·공유 시트 | `app/src/features/editor/{MemoEditor.tsx,editor.module.css}`, `app/src/app/capture.tsx` |
| E2E 테스트 | `app/test/e2e/layout/notebook-view.spec.js` |
| 문서 | `개발산출물/명세/화면계약_앱_노트.md`, `개발산출물/진행_WP-7R.md`, `개발산출물/인수인계_메모.md`, `개발산출물/결과/WP-7R-3_펼침_상세_디자인통일.md` |

## 2. 시니어 구현 검토 및 §3.1 준수 확인

- **노트 도구·번호:** `issueNumbers`·`contents`로 기본 책상 외 `No.`와 필터 전 `p.`를 계산해 제목·목차·펼침에 전달. `스프레드`/`목차` 선택 상태(`accessibilityState`/`aria-pressed`), `편집` 직결 및 웹 `sheetTrigger` 포커스 복귀 확인.
- **펼침·흑백 미리보기:** `fig. 01 p.001` 캡션, 960px 이상 두 면과 중앙 접힘선(단일 판 뒤), 하단 `DON’T CLEAN MY DESK`·면 번호 `01`/`02`, `다음 장 넘기기` 먹색 채움, `item.type === 'image'` 미리보기에만 `grayscale(1)` 적용 및 오류 시 대체 문구·편집 버튼 유지 확인. iOS는 RN 0.88 Stable 빌드에서 `grayscale` 필터가 꺼져 있어(`enableSwiftUIBasedFilters=false`) `mixBlendMode: 'saturation'` 판을 겹쳐 처리하며, DeskR1 시뮬레이터(iOS 27.2) 양 모드에서 흑백 펼침·원색 편집을 확인했다.
- **여백·서체:** `pieceLayout.ts` 및 웹 표시 경계 세로 여백(글 39→46, 링크 39→58, 미디어 68→90), `MemoEditor` 날짜/앱 머리 모노 12, `capture.tsx` 공유 제목 19→16·저장 15→14 확인.
- **계약·불변식:** 서버·DB·API 변경 없음, 신규 `zine-1~4` 쓰기 없음(§3.1 유지), 사용자 파일 3개 및 중앙 config 변경 미포함.
- **시니어 검증 근거 일치 확인:** `app/dist/sw.js` `BUILD_ID = "2294cd4b8d4e"`, `/tmp/desk7r3/accepted.log` (119/119 passed) 및 [진행 §9.2](../진행_WP-7R.md#92-명령과-증거) 참조.

## 3. 전체 회귀 (중간 step 끝, 1회)

| 명령 | 결과 |
| --- | --- |
| `cd app && npm test` (Vitest 27파일 + Node 테스트 5파일) | 통과. Vitest **292/292**, Node **19/19** (실패·스킵 0) |
| 시니어 실행 E2E 6개 spec (`/tmp/desk7r3/accepted.log`, SW `2294cd4b8d4e`, 격리 서버 포함) | **119 passed** (1.3m): `notebook-view`, `collage-book`, `memo-editor`, `memo-filter`, `pwa`, `sync-settings` |
| 주니어 실행 나머지 E2E 5개 spec (`app/dist`, SW `2294cd4b8d4e`, 3 workers, gzip 정적 서버) | **137 passed, 1 failed** (1.8m): `book-sheet`, `capture`, `home`, `wp5r-2` 전건 통과, 레거시 `W1-04`만 타임아웃 |

실행 출력 끝부분:
```text
Test Files  27 passed (27)
     Tests  292 passed (292)
   Duration  960ms
ℹ tests 19 / pass 19 / fail 0
E2E (accepted.log): 119 passed (1.3m)
E2E (remaining 5 specs): 1 failed (collage-preview.spec.js:302 W1-04) / 137 passed (1.8m)
```

- **`W1-04` 실패 판정:** `app/test/e2e/layout/collage-preview.spec.js:302` (`W1-04`)에서 레거시 `/collage-preview`(`WP-9-1` 제거 예정)가 CDP 4G 스로틀링 조건 하에 `canvas` 마운트 20s 대기를 초과(30s timeout). `WP-7R-3` 변경 범위와 무관하며 단언 완화 없이 기존 레거시 미통과로 기록한다.

## 4. 미실행·미검증 범위

- `server/` Gradle 테스트: 백엔드 변경 없음(미실행).
- `example.spec.js`(양식): 미실행.
- **§3.1 잔여 미검증 (R-2 전체 수용 보류 사유):** 실제 동일 계정 두 기기, 구 웹 탭, SW 캐시, 구 앱, 오프라인 대기 쓰기 덮어쓰기 차단, 계정 A↔B 격리, 실제 ZIP 백업 복원 왕복.
- **실기기 잔여 미검증:** 서명된 iPhone·Android의 사진 색, 사진 권한, 실기 회전/큰 글자/스크린리더, 공유/위젯 실조작, 16장 전체, 대비 전수, 4G 성능, WP-7B/DEF-040 실기기 잔여 조건 승계.

## 5. PR·CI·리뷰 판정

- `step/WP-7R-3-spread → main` PR 생성 및 `bash ~/config/bin/pr-wait.sh <PR 번호>` 결과는 PR 등록 후 완료 보고에 기록한다.
