# WP-7R-2 노트 생성·표지 편집 결과

- **마감:** 중간 step 끝, 4단계(2026-12-25, macOS, Gemini 주니어). 기준 `main` `9e3dd87` (PR #48 머지 확인), 작업 브랜치 `step/WP-7R-2-book-sheet`.
- **명세:** [WP-7R 구현명세](../명세/WP-7R_구현명세.md) §3~7 · [화면계약_앱_홈](../명세/화면계약_앱_홈.md) · [진행 §6~8](../진행_WP-7R.md).
- **상태 구분:** **게시·검증 완료(PR 머지 대기)** / **§3.1 R-2 전체 수용 보류** (`zine-1~4`는 읽기·무손실 편집만 유지, 신규 선택·쓰기 금지. 모의 동기화·ZIP 작성기 통과는 구버전 덮어쓰기 차단·실기 복원 증거가 아니다).
- **제외 범위:** `계획/상용_서비스_계획.md`, `개발산출물/명세/WP-7R_{구현명세,영향목록}.md`, 중앙 config(`~/config/dontcleanmydesk/`), 서버 계약 변경, R-3 구현.

## 1. 바뀐 파일 (시니어 인계 19개 + 결과 파일 1개 = 20개)

| 영역 | 파일 |
| --- | --- |
| 표지·시트 UI | `app/src/features/books/{BookSheet.tsx,BookSheet.web.tsx,CoverFace.tsx,books.module.css,cover.ts}`, `app/src/ui/BottomSheet.tsx` |
| 토큰·팔레트 | `app/src/styles/{tokens.css,tokens.ts,tokens.test.ts,usePalette.ts}` |
| 테스트 | `app/src/data/{exportZip.test.ts,notes.test.ts,syncEngine.test.ts}`, `app/test/e2e/layout/book-sheet.spec.js` |
| 문서 | `docs/requirements.md`, `계획/요구사항_정의서.md`, `개발산출물/명세/화면계약_앱_홈.md`, `개발산출물/진행_WP-7R.md`, `개발산출물/인수인계_메모.md`, `개발산출물/결과/WP-7R-2_노트_생성_표지_편집.md` |

## 2. 사용자 최종 결정 및 시니어 수정 검토

- **9색 팔레트 반영 확인:** 기존 노트의 표시색도 변경한다(기존 색상 보존 규칙의 예외는 `cover-1~8`·`solid-1~8` 표시색뿐). `tokens.css`(라이트·명시 다크·OS 다크 3블록)·`tokens.ts`·`usePalette.ts`·`books.module.css` 대조 결과 모두 일치:
  - 1~3: `#D8D6C9` / `#CDCDCB` / `#303236`
  - 4: 단색 `solid-4` `#1E223D`(`--cover-navy`/`coverNavy`) / 기본 무늬 `cover-4` `#EF8E01`
  - 5~8: `#E65416` / `#FA2D1A` / `#0032AC` / `#015551`
- **불변식·호환성 확인:** 저장 ID·이미지·시기·속지·기본 노트 보호, `coverPreset`/`themeId` 미변경 시 생략, `coverRemoteKey` 기존 이미지 인식, `cropToken`을 통한 이미지 지연 응답·종류 전환·해제 시 갱신 폐기를 diff로 확인. 데이터 일괄 변경 및 서버·DB 변경 없음.
- **시니어 검증 근거 일치 확인:** `/tmp/desk7r2/palette/`의 `check`·`unit`·`full.log`와 `app/dist/sw.js` 확인 완료.
  - `typecheck` / `lint`: 종료 0
  - `design_rules.test.js`: 12/12 통과
  - `vitest run src/styles/tokens.test.ts src/data/notes.test.ts`: 2파일 84/84 통과 (§6.2 팔레트 변경 전 116건과 중복되므로 합산하지 않는다)
  - `book-sheet.spec.js`: 34/34 통과
  - `app/dist/sw.js`: `BUILD_ID = "038a1350e123"`
  - iOS/Android 빌드·설치·조작 근거는 [진행 §8](../진행_WP-7R.md#8-wp-7r-2-팔레트-후속-변경) 참조. (§6.2는 팔레트 변경 전 기록으로 구분)

## 3. 전체 회귀 (중간 step 끝, 1회)

| 명령 | 결과 |
| --- | --- |
| `cd app && npm test` (Vitest 27파일 + Node 테스트 5파일) | 통과. Vitest **292/292**, Node **19/19** (실패·스킵 0) |
| Playwright E2E 10개 spec (`app/dist`, SW `038a1350e123`, 3 workers, gzip 정적 서버) | **233 passed, 1 failed** (2.1m). `book-sheet.spec.js` 포함 9개 spec 전건 통과, 레거시 `W1-04`만 타임아웃 |

실행 출력 끝부분:
```text
Test Files  27 passed (27)
     Tests  292 passed (292)
   Duration  960ms
ℹ tests 19 / pass 19 / fail 0
E2E: 1 failed (collage-preview.spec.js:302 W1-04) / 233 passed (2.1m)
```

- **`W1-04` 실패 판정:** `app/test/e2e/layout/collage-preview.spec.js:302` (`W1-04`)에서 레거시 `/collage-preview`(`WP-9-1` 제거 예정)가 CDP 4G 스로틀링 조건 하에 `canvas` 마운트 20s 대기를 초과(30s timeout). `WP-7R-2` 변경 범위와 무관하며 단언 완화 없이 기존 레거시 미통과로 기록한다.

## 4. 미실행·미검증 범위

- `server/` Gradle 테스트: 백엔드 변경 없음(미실행).
- `sync-settings.spec.js`(로컬 8787 서버·`CORS_ORIGINS` 필요), `example.spec.js`(양식): 미실행.
- **§3.1 잔여 미검증 (R-2 전체 수용 보류 사유):** 실제 동일 계정 두 기기, 구 웹 탭, 서비스 워커(SW) 캐시, 구 앱, 오프라인 대기 쓰기 덮어쓰기 차단, 계정 A↔B 격리, 실제 ZIP 백업 복원 왕복. (모의 동기화·ZIP 작성기 통과는 증거로 간주하지 않는다.)
- **실기기 잔여 미검증:** 서명된 iPhone App Group·`DEF-040` 잔여(T1/T9/200MB), 실물 위젯·OS 색조, VoiceOver/TalkBack, 실기 한글 조합·회전·큰 글자 전 범위, 사용자 시각 판정(`Q1~Q13`).

## 5. PR·CI·리뷰 판정

- `step/WP-7R-2-book-sheet → main` PR 생성 및 `bash ~/config/bin/pr-wait.sh <PR 번호>` 결과는 PR 등록 후 완료 보고에 기록한다.
