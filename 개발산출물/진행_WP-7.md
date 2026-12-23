# 진행 — WP-7 모바일 앱화 (iOS·Android)

- **계획 ID:** [상용 서비스 계획](../계획/상용_서비스_계획.md)의 `WP-7` (선행 `WP-6` 관문 PR #34 머지 확인)
- **근거:** [WP-7 구현 명세](명세/WP-7_구현명세.md), [요구사항](../docs/requirements.md) FR-CAP-10·11·NFR-08·09·12, [DESIGN.md](../DESIGN.md), [완료/진행_WP-6](완료/진행_WP-6.md)
- **승인 범위:** 2026-12-19 사용자가 명세·진행 파일·인수인계 현행화만 요청했다. 같은 날 `Q-45`~`Q-51`을 추천안대로 확정하고 모든 Step의 계약·불변식·새 의존성을 승인했다. 구현은 `WP-7-1` 세션부터 시작하고, 커밋·push·PR은 주니어 4단계 몫이다.
- **현재 상태:** `WP-7-1`(PR #35)·`WP-7-2`(PR #36, `05460b1`) 머지. `WP-7-3` PR #37·웹 목록 서식 수정 PR #39 머지(`64a08e0`). `WP-7-4`는 구현·iOS 조작 확인·전체 회귀를 마치고 PR #40(`step/WP-7-4`)은 CI 통과, 사용자 머지를 기다린다(자동 리뷰는 Codex 한도로 미실행). **Android 조작 확인은 못 했다**(§4.8).
- **담당·충돌 파일:** 열린 PR 0건, 다른 활성 진행 파일 없음(2026-12-23 확인)

## 1. 전제 확인

| 항목 | 확인 결과 | 근거 | 날짜 |
| --- | --- | --- | --- |
| 선행 PR | PR #34 `MERGED`(2026-12-19 08:58 UTC). `main`을 fast-forward로 동기화 | `gh pr view 34`, `git pull --ff-only` | 2026-12-19 |
| 사용자 파일 | `Step_기록.md` 해시가 동기화 전후 같다. `~/config`의 하네스 문서 변경도 그대로다 | `shasum`, `git status` | 2026-12-19 |
| 코드·SDK 근거 | 명세 §0의 P1~P32 | 명세 | 2026-12-19 |

## 2. 사용자 결정

내용과 대안은 [명세 §2](명세/WP-7_구현명세.md)에 있다.

| ID | 결정할 것 | 추천 | 상태 |
| --- | --- | --- | --- |
| `Q-45` | 대기능 분리 | `WP-7` 4 Step + `WP-7B` 2 Step | 확정 2026-12-19 |
| `Q-46` | 공유할 때 앱이 열려도 되나 | 열린다(`expo-sharing`) | 확정 2026-12-19 |
| `Q-47` | 앱 이름·식별자 | `DON'T CLEAN MY DESK` / `com.choisehun.dontcleanmydesk` / `dontcleanmydesk` | 확정 2026-12-19 |
| `Q-48` | iOS 하한 | 16.4 | 확정 2026-12-19 |
| `Q-49` | 로그인 유지 | SecureStore + 요청 본문, 서버 변경 없음 | 확정 2026-12-19 |
| `Q-50` | 앱의 구 화면 | 들어갈 길 제거 | 확정 2026-12-19 |
| `Q-51` | 검증 범위 | CI 네이티브 번들 + 시뮬레이터·에뮬레이터 | 확정 2026-12-19 |
| `Q-52` | `WP-7-1`이 700줄을 넘었는데 PR을 나눌까 | 하나로 올린다. 저장소와 홈이 함께 있어야 "다시 열어도 남는다"를 확인할 수 있다 | 확정 2026-12-19(추가 902줄, 이 Step만의 예외) |
| `Q-53` | `WP-7-2`가 700줄을 넘을 것 같은데(구현 전 어림 1,000~1,100줄) 나눌까 | 추천은 노트/첨부 둘로 나누기였으나 **한 PR 예외를 택함** | 확정 2026-12-19(이 Step만의 예외) |
| `Q-54` | 앱 첨부 메뉴 이름. 폰은 동영상(사진 보관함)과 음성(파일 앱)의 선택기가 다르다 | `링크 추가`·`사진·동영상 추가`·`음성 추가` | 확정 2026-12-19 |
| `Q-55` | 명세 §5.1의 "썸네일이 보인다"와 웹 `RECENT`(썸네일 없음)가 다르다 | 웹과 같게. 홈은 `IMG`·`VID`·`AUD` 글자만, 썸네일은 만들어 저장하고 `WP-7-4`에서 보인다 | 확정 2026-12-19 |
| `Q-56` | `WP-7-3`이 700줄을 넘을 것 같은데(구현 전 어림 약 1,000줄) 나눌까 | 웹과 같은 기능 전부를 한 PR로 | 확정 2026-12-19(이 Step만의 예외) |
| `Q-57` | `WP-7-4`가 700줄을 넘을 것 같은데(어림 약 1,250줄) 나눌까 | 한 PR로 | 확정 2026-12-23(이 Step만의 예외) |

## 3. 단계 표

`Q-45` 확정안이다. 계획 문서에도 반영했다.

| step | 내용 | 담당 | 입력 파일 | 결과 파일 | 완료 기준 | 권장 effort / 모델 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `WP-7` 명세 | 세부 명세·Step·담당 판정 | [시니어] | 계획, 요구사항, 실제 코드 | [명세](명세/WP-7_구현명세.md) | 결정·계약 승인 | 높음 / Claude | 완료(2026-12-19 승인) |
| `WP-7-1` | 앱 골격·SQLite·홈 빠른 메모 | **[시니어]** + [주니어] 4단계 | 명세 §0~§4 | [결과](결과/WP-7-1_앱골격_저장소.md) | 강제 종료 뒤 메모 유지, 어댑터 계약 시험 | 높음 / Claude | 완료(PR #35 머지 2026-12-19) |
| `WP-7-2` | 노트·첨부·썸네일 | **[시니어]** + [주니어] 4단계 | 명세 §3·§5 | [결과](결과/WP-7-2_노트_첨부.md) | 노트 생성, 사진·영상·음악 저장 | 높음 / Claude | 완료(PR #36 머지 2026-12-19) |
| `WP-7-3` | 메모 편집 | **[시니어]** + [주니어] 4단계 | 명세 §3·§6 | [결과](결과/WP-7-3_메모_편집.md) | 웹 본문 무손실, 버림 확인, 되돌리기 | 높음 / Claude | 완료(PR #37, 후속 웹 수정 PR #39 머지 2026-12-23) |
| `WP-7-4` | 노트 펼침·목록·검색 | **[시니어]** + [주니어] 4단계 | 명세 §3·§7 | [결과](결과/WP-7-4_노트_펼침.md) | 배치 유지, 웹 E2E 단언 무변경 | 높음 / Claude | 리뷰 대기 — PR #40, CI 통과; 머지 시 구현 완료. Android 조작 미확인 |
| `WP-7` 관문 | 적대적 리뷰(하네스 §5) | 다른 회사 모델 | 위 결과·PR | `결과/WP-7_관문.md` | S1 0건, S2 처리 | 높음 / Codex·GPT | 대기 |
| `WP-7B-1` | 로그인·동기화·설정 | **[시니어]** + [주니어] 4단계 | 명세 §3·§8 | `결과/WP-7B-1_동기화_설정.md` | 실제 서버로 웹↔앱 왕복, A↔B 격리 | 높음 / Claude | 대기 |
| `WP-7B-2` | 공유·위젯(시안 먼저) | **[시니어]** + [주니어] 4단계 | 명세 §3·§9, 시안 | `결과/WP-7B-2_공유_위젯.md` | 공유한 링크가 고른 노트에 저장, 위젯 탭으로 포커스 | 높음 / Claude | 대기 |
| `WP-7B` 관문 | 적대적 리뷰 | 다른 회사 모델 | 위 결과·PR | `결과/WP-7B_관문.md` | S1 0건, S2 처리 | 높음 / Codex·GPT | 대기 |

**담당 판정 근거:** 여섯 Step 모두 웹과 같은 저장소 계약을 공유하고(②), 동시성·파일 수명·토큰 회전처럼 표로 다 적기 어려운 계약에 기댄다(③).

## 4. 실행·검증 기록

### 4.1 명세 작성 (2026-12-19 / mac / Claude Opus 5.5)

- 만든 파일: `명세/WP-7_구현명세.md`, 이 파일. 고친 파일: `인수인계_메모.md`, `계획/상용_서비스_계획.md`, `docs/requirements.md`.
- 실행: Git·PR 조회, 파일 열람, Expo SDK 58 공식 문서 확인. `expo-sharing`·`expo-widgets`는 레포 밖 임시 폴더에 받아 소스만 읽었다.
- 미실행: 빌드·테스트·앱 실행(범위 밖). iOS 시뮬레이터 목록은 `simctl` 오류로 확인하지 못했다.
- Git: 커밋·push 없음. 위 파일은 `main` 작업 트리에 미커밋 상태다.
- 승인 뒤 계획(`WP-7`·`WP-7B`)과 요구사항(FR-CAP-10, NFR-09, A-17, Q-10, `WP-7` 행)을 맞췄다.

### 4.2 WP-7-1 구현 (2026-12-19 / mac / Claude Opus 5.5)

- **새 파일(`app/`):** `metro.config.js`, `src/data/sqliteDb.ts`·`sqliteDb.test.ts`, `src/platform/random.ts`·`random.web.ts`, `src/styles/tokens.ts`·`tokens.test.ts`, `src/ui/useUndoNotice.tsx`·`PressBox.tsx`, `src/features/capture/TypingDock.tsx`·`saveMessage.ts`, `src/features/home/relativeTime.ts`
- **고친 파일:** `app.json`, `src/app/_layout.tsx`·`index.tsx`·`settings.tsx`·`index.web.tsx`, `src/data/localDb.ts`·`notes.ts`, `src/features/capture/TypingDock.web.tsx`, `.github/workflows/ci.yml`. 웹 두 파일은 `relative`·`saveMessage`를 공용 파일로 옮기기만 했다.
- **실행 결과:** `npx tsc --noEmit`·`npx expo lint` 종료 0, `npx vitest run src` 166건, `node --test test/*.test.js` 15건, `npm run export:web` 성공, 웹 E2E `home`·`capture` 76건(`LAYOUT_STRICT=1`, 단언 무변경), `npx expo export --platform ios --platform android` 성공, iOS·Android Release 빌드와 조작 확인([명세 §4.5](명세/WP-7_구현명세.md)).
- **미실행:** 나머지 E2E spec, 서버 테스트, CI. 실기 미검증 범위는 명세 §4.5.
- **크기:** +902/−43(시험 250줄 포함). 상한 700줄을 넘었고 미리 묻지 못했다. 사용자가 한 PR로 확정했다(`Q-52`).
- **Git:** 커밋·push 없음. 생성한 `ios/`·`android/`는 지웠다(`npx expo prebuild`로 다시 만든다).

### 4.3 규칙 문서 대조 (2026-12-19 / mac / Claude Opus 5.5, 자체 점검)

구현 때 열지 않은 `frontend-state`·`design`·`layout`·`ux`, `ux-standards`, `프론트_정렬규격`(§1~§5-1·질문표), `testing-security`를 읽고 대조했다.

| 어긋난 곳 | 규칙 | 처리 |
| --- | --- | --- |
| 방금 저장한 행의 `LINK`·시각이 선택 면 위에서 회색 | 디자인 §1(`--select-bg` 위 글자는 `--ink`) | 먹색으로 수정 |
| 외부 키보드 포커스가 보이지 않음 | 디자인 §3, `S-23` | 공용 `PressBox`에 2px 먹색 외곽선. Android에서 Tab 이동으로 확인 |
| `되돌리기` 처리 중 표시 없음 | 디자인 §3(비활성 0.4), `S-14` | 흐리게 + busy 상태 |
| DB 열기 실패를 Android 낭독기가 알리지 않음 | `S-15` | live region 추가(낭독기 실제 조작은 미확인) |
| 저장 실패 시험이 파일만 확인 | testing §1(DB 행 무변경 단언) | DB 행 0건 단언 추가 |
| 화면 계약 없음 | UX §3 | [화면계약_앱_홈](명세/화면계약_앱_홈.md) 작성(구현 뒤 작성임을 명시) |

- **그대로 둔 것:** `data-align-group`·4개 폭 Playwright 검사는 웹 DOM용이라 앱에 적용할 수 없다. 넓은 화면 여백은 웹(28)과 달리 18이다. 앱은 `app.json`대로 라이트만 지원한다.
- **흐름 점검 자료(판정은 구현자가 아닌 사람):** 첫 메모 1번, 이어 적기 2번, 되돌리기 1번 누름. 저장 실패·열기 실패 화면은 실제로 띄워 보지 못했다.
- **재확인:** typecheck·lint 종료 0, Vitest 166건, Node 15건, iOS·Android Release 빌드에서 저장·되돌리기·강제 종료 뒤 유지 통과. 이번 수정은 앱 전용 파일이라 웹 E2E는 다시 돌리지 않았다.

### 4.4 WP-7-2 구현 (2026-12-19 / mac / Claude Opus 5.5)

- **선행:** PR #35 `MERGED` 확인 → `main`을 `cf972dd`로 fast-forward → `step/WP-7-2` 생성.
- **새 파일(`app/`):** `assets/icons/`(4개), `assets/covers/`(4개, 웹 표지 무늬를 그림으로 옮김), `src/assets.d.ts`, `src/features/books/cover.ts`·`CoverFace.tsx`·`BookSheet.tsx`, `src/features/capture/mediaQueue.ts`·`useClipboardSuggest.ts`, `src/platform/media.ts`·`media.test.ts`·`pickFiles.ts`, `src/ui/BottomSheet.tsx`·`IconButton.tsx`·`useLateFocus.ts`
- **고친 파일(`app/`):** `app.json`, `package.json`·`package-lock.json`, `src/app/index.tsx`, `src/data/capture.ts`·`capture.test.ts`, `src/features/capture/TypingDock.tsx`·`TypingDock.web.tsx`·`saveMessage.ts`·`useCapture.web.ts`, `src/features/books/BookSheet.web.tsx`, `src/styles/tokens.ts`·`tokens.test.ts`, `src/ui/useUndoNotice.tsx`. 웹 세 파일은 표지 색·오류 문구·파일 검사를 공용 파일로 옮기기만 했다.
- **실행 결과(최종 코드):** `npx tsc --noEmit`·`npx expo lint` 종료 0, `npx vitest run src` 178건, `node --test test/*.test.js` 15건, `npm run export:web` 성공, 웹 E2E `home`·`capture`·`book-sheet` 100건(`LAYOUT_STRICT=1`, 단언 무변경), `npx expo export --platform ios --platform android` 성공, iOS·Android Release 빌드와 조작 확인([명세 §5.5](명세/WP-7_구현명세.md)).
- **권한:** iOS는 사진 문구만 있고 카메라·마이크가 없다. Android 설치본에도 카메라·녹음·저장소 권한이 없다.
- **미실행:** 나머지 E2E spec, 서버 테스트, CI, 다른 회사 모델 리뷰. 조작하지 못한 항목은 명세 §5.5.
- **크기:** `src`·`app.json`·`package.json` +1,210/−95(시험 제외 +1,008/−91). `Q-53` 때 말한 어림 1,000~1,100줄보다 시험 코드만큼 크다.
- **Git:** 커밋·push 없음. `ios/`·`android/`, 임시 에뮬레이터, 시뮬레이터에 설치한 앱은 지웠다. 사용자 파일 `Step_기록.md`는 건드리지 않았다.

### 4.5 WP-7-3 구현 (2026-12-19 / mac / Claude Opus 5.5)

- **선행:** PR #36 `MERGED` 확인 → `main`을 `05460b1`로 fast-forward → `step/WP-7-3` 생성.
- **새 파일(`app/`):** `src/features/editor/MemoEditor.tsx`·`EditorBlocks.tsx`·`editorText.ts`·`editorText.test.ts`·`queueThumbnails.ts`, `src/platform/playback.ts`·`playback.test.ts`, `src/ui/MenuRow.tsx`, `assets/icons/`의 `bold`·`italic`·`link`·`ol`·`ul`.png(웹 아이콘과 같은 모양)
- **고친 파일(`app/`):** `src/features/editor/MemoEditor.web.tsx`(순수 함수를 공용 모듈로 옮김, DOM 그대로), `src/data/notes.ts`(`draftFiles` 타입), `src/data/capture.ts`(재생용 확장자), `src/app/index.tsx`(`RECENT` 행 누르기), `src/features/capture/TypingDock.tsx`, `src/ui/IconButton.tsx`·`useUndoNotice.tsx`
- **새 문서:** [화면계약_앱_메모편집](명세/화면계약_앱_메모편집.md)(구현 전 작성). 고친 문서: 명세 §6.5, 화면계약_앱_홈, 인수인계 메모, 이 파일.
- **실행 결과(최종 코드):** `npx tsc --noEmit`·`npx expo lint` 종료 0, `npx vitest run src` 209건, `node --test test/*.test.js` 15건, `npx expo export --platform ios --platform android` 성공, iOS·Android Release 빌드와 조작 확인([명세 §6.5](명세/WP-7_구현명세.md)).
- **웹 확인:** `npm run export:web` 성공, E2E `memo-editor`·`home`·`capture`·`notebook-view`·`wp5r-2` 150건(`LAYOUT_STRICT=1`, 단언 무변경). 이 뒤의 수정은 앱 전용 파일과 시험뿐이라 다시 돌리지 않았다.
- **미실행:** 나머지 E2E spec, 서버 테스트, CI, 다른 회사 모델 리뷰. 조작하지 못한 항목은 명세 §6.5.
- **크기:** `app/` +1,348/−269(시험 제외 +1,131/−269). `Q-56` 때 말한 약 1,000줄보다 크다.
- **Git:** 커밋·push 없음. `ios/`·`android/`, 임시 에뮬레이터, 시뮬레이터에 설치한 앱은 지웠다. `package.json`은 그대로다. 사용자 파일 `Step_기록.md`는 건드리지 않았다.

### 4.6 WP-7-3 주니어 4단계 전체 회귀 (2026-12-19 / mac / Gemini)

- **마감 종류:** 중간 step 끝(전체 회귀 1회).
- **전체 회귀 결과:**
  - `app`: `npm run typecheck`·`npm run lint` 종료 0, Vitest 16파일 209건, `node --test` 15건, `npm run export:web`(`BUILD_ID=a83f8448a5af`, precache 51개) 통과.
  - `server`: `bash ./gradlew test --no-daemon` `BUILD SUCCESSFUL in 5s` (5 up-to-date).
  - 웹 E2E (`LAYOUT_STRICT=1`, `http://127.0.0.1:18761`, 9개 spec): **202 passed (46.6s)**, 단언 무변경.
- **미실행:** `sync-settings.spec.js`(8787 서버 미기동), `collage-preview.spec.js`(레거시 WP-1 프리뷰), `example.spec.js`.
- **결과 파일:** [결과/WP-7-3_메모_편집.md](결과/WP-7-3_메모_편집.md) 작성.
- **PR·CI·리뷰:** [PR #37](https://github.com/choise-hun/dontcleanmydesk/pull/37) (`eb56f45`·`d148138`), `pr-wait.sh 37` 종료 코드 `0`. `CI/app`(iOS·Android 번들 포함)·`Detect code changes`·`CI ok` 통과, `server` 건너뜀. 미해결 스레드·리뷰 본문 0건(`chatgpt-codex-connector[bot]` Codex 사용량 한도로 자동 리뷰 미실행).

### 4.7 웹 목록 서식 커서 수정 (2026-12-23 / mac / Claude Sonnet 5.6)

- **선행:** PR #37 `MERGED` 확인 → `main`을 `77fd047`로 fast-forward → `step/WP-7-3-web-list` 생성.
- **재현:** 새 시험 `E-24b`가 수정 전 코드에서 실패(글머리 적용 뒤 선택이 `[0, 9]`로 줄 전체가 남음).
- **수정:** `app/src/features/editor/MemoEditor.web.tsx` — 목록 서식 뒤 커서를 고친 줄 끝에 둔다. 굵게·기울임은 그대로.
- **시험:** `app/test/e2e/layout/memo-editor.spec.js` — `E-24b` 추가. 서식 클릭 뒤 두 프레임을 기다리는 `clickFormat`을 `E-24`의 글머리 클릭에도 적용(늦게 실행된 커서 이동이 다음 `fill`·전체 선택을 접어 실패했다). 기존 단언은 무변경.
- **실행 결과:** `npm run typecheck`·`npm run lint` 통과, `npm test` 실패 0, `npm run export:web` 성공, `memo-editor.spec.js` 38건 통과(`LAYOUT_STRICT=1`, `http://127.0.0.1:18766` 정적 서버), `-g "E-24" --repeat-each=5` 15건 통과, 390px 화면 캡처 확인.
- **미실행:** 다른 E2E spec, 서버 테스트, Safari·실제 모바일 브라우저.
- **PR·CI·리뷰(주니어 4단계, Claude Sonnet 5.6):** [PR #39](https://github.com/choise-hun/dontcleanmydesk/pull/39), `5eba95f` CI 통과, 리뷰 지적 0건(Codex 사용량 한도로 자동 리뷰 미실행).

### 4.8 WP-7-4 구현 (2026-12-23 / mac / Claude Opus 5.6)

- **선행:** PR #39 `MERGED` 확인 → `main`을 `64a08e0`로 fast-forward → `step/WP-7-4` 생성.
- **새 파일(`app/`):** `src/features/collage/`의 `NotebookSpread2D.tsx`·`useNotebookSpread.ts`·`collageWriter.ts`·`collageWriter.test.ts`·`pieceLayout.ts`·`pieceLayout.test.ts`, `src/features/filter/`의 `MemoFilterBar.tsx`·`useMemoFilter.ts`, `src/features/home/AllMemos.tsx`, `assets/icons/`의 `back`·`grid`·`list`·`search.png`
- **고친 파일(`app/src/`):** `app/book/[id].tsx`·`[id].web.tsx`, `app/index.tsx`, `features/books/BookSheet.tsx`, `features/capture/TypingDock.tsx`, `features/collage/NotebookSpread2D.web.tsx`, `features/filter/MemoFilterBar.web.tsx`·`memoFilter.ts`, `styles/tokens.ts`, `ui/IconButton.tsx`·`useUndoNotice.tsx`. 웹 파일은 저장·필터 로직을 공용 파일로 옮기기만 했고 화면 구조는 그대로다.
- **문서:** 새 [화면계약_앱_노트](명세/화면계약_앱_노트.md)(코드보다 먼저 작성), [화면계약_앱_홈](명세/화면계약_앱_홈.md), [명세 §7.5](명세/WP-7_구현명세.md).
- **실행 결과(최종 코드):** `npx tsc --noEmit` 0, `npx expo lint` 통과, `npx vitest run src` 219건, `node --test test/*.test.js` 15건, `npx expo export --platform ios --platform android` 성공.
- **웹:** `npm run export:web` 성공, E2E `notebook-view`·`memo-filter`·`collage-book`·`wp5r-2`·`home`·`capture` 134건 통과(`LAYOUT_STRICT=1`, 정적 서버, 단언 무변경). 그 뒤에 고친 것은 앱 전용 화면·시험과 앱만 쓰는 색 토큰 1개 제거다.
- **iOS:** Release 빌드를 iPhone Duo 시뮬레이터에서 조작했다. 표는 명세 §7.5. 조작 뒤 화면 제목 글꼴·자리표시 글자색·토큰만 고쳤고, 최종 코드로 다시 빌드해 노트 화면과 `전체 메모` 표시를 확인했다(나머지 조작은 반복하지 않았고, 자리표시 글자색은 화면으로 보지 않았다).
- **규칙 문서:** `frontend-ux`는 코드 전에, `frontend-state`·`frontend-design`·`frontend-layout`은 코드 뒤에 읽고 대조했다(자체 점검). 어긋난 화면 제목 글꼴(12px 고정폭), 미디어 자리표시 글자색, 쓰지 않는 토큰을 고쳤다.
- **미실행:** Android 조작 전부(외장 디스크 미연결), 실기기, 화면 낭독기, 나머지 E2E spec, 서버 테스트, CI, 다른 회사 모델 리뷰. F1~F5·Q1~Q13 판정은 하지 않았다.
- **크기:** 약 +1,190/−275(시험 149줄 포함, 문서·아이콘 제외). `Q-57`로 한 PR.
- **Git:** 커밋·push 없음. `package.json`은 바뀌지 않았고 `ios/`·`android/`는 레포에 만들지 않았다.

### 4.9 WP-7-4 주니어 4단계 전체 회귀 (2026-12-23 / mac / Claude Sonnet 5.6)

- **마감 종류:** 중간 step 끝(전체 회귀 1회). 상세와 명령은 [결과 파일 §2](결과/WP-7-4_노트_펼침.md).
- **결과:** typecheck·lint 종료 0, Vitest 219건, Node 15건, `export:web` 성공, 서버 32건(`--rerun-tasks`). 웹 E2E 12개 spec은 첫 실행 232 통과·14 실패였고, 실패는 모두 실행 조건(양식 파일 9, 무압축 서버 1, CORS 4)이었다. 조건을 맞춘 재실행에서 `W1-04`와 `sync-settings.spec.js` 17건이 통과했다. 단언 무변경.
- **에뮬레이터 정리(사용자 지시):** 켜져 있는 iOS 시뮬레이터·Android 에뮬레이터는 없었다. 직전 세션이 남긴 임시 기기 폴더·`idb` 도구·캡처와 빈 `DerivedData/DONTCLEANMYDESK-*`를 지웠다. 외장 디스크 안은 확인하지 못했다.
- **Git:** 기능 커밋 `722155a`, 문서 커밋 분리.

## 5. 겪은 문제

| 날짜 | 문제 | 원인 | 처리 | 연결 |
| --- | --- | --- | --- | --- |
| 2026-12-19 | 계획의 2 Step으로는 크기 상한을 지킬 수 없다 | `WP-5R` 뒤 화면이 모두 웹 전용 DOM으로 다시 만들어졌다 | 대기능 정식 분리를 `Q-45`로 제안 | 협업 설명서 §1.2 |
| 2026-12-19 | `FR-CAP-10`이 공식 라이브러리 동작과 맞지 않는다 | `expo-sharing`의 iOS 확장은 본 앱을 연다 | `Q-46`으로 분리 | `H-DOC-06` |
| 2026-12-19 | 네이티브 번들이 `main`에서도 실패 | Expo Router가 앱 번들에 `*.web.tsx` 라우트를 포함 | `metro.config.js`에서 앱만 제외, CI에 번들 생성 추가 | `Q-51` |
| 2026-12-19 | `WP-7-1`이 700줄을 넘음(875줄) | 어댑터 시험과 번들 수정이 예상보다 큼. 중간 집계를 하지 않음 | 사용자가 한 PR로 확정(`Q-52`) | 명세 §1 |
| 2026-12-19 | iOS Release 앱이 실행 즉시 종료 | `npm install`이 Expo 권장판보다 높은 패치를 골랐고, 그 iOS 바이너리가 설치된 `expo-modules-core`와 맞지 않음 | 새 패키지 3개를 권장판(`expo/bundledNativeModules.json`)으로 정확히 고정 | 명세 §5.2·§5.5 |
| 2026-12-19 | 첨부가 여러 종류인 메모의 `IMG`·`VID`·`AUD` 순서가 다시 실행하면 바뀜 | 같은 순간에 만든 첨부를 id 순으로 읽음. 코드상 웹도 같은 방식 | 고치지 않음(`Q-55` 웹과 같게). 고치려면 웹과 함께 | — |
| 2026-12-19 | iOS에서 저장한 영상·음성이 열리지 않음 | 저장 이름에 확장자가 없고 iOS는 확장자로 형식을 정한다 | 재생할 때만 확장자를 붙인 캐시 사본을 만들고 끝나면 지움 | 명세 §6.5 |
| 2026-12-19 | 깨진 음악을 재생해도 안내가 없음 | `expo-audio`는 오류를 이벤트 한 번으로만 알리고 상태에 남기지 않는다. 듣기 전에 지나가면 놓친다 | 빈 플레이어를 만들고 듣기 시작한 뒤 파일을 넣음. 양쪽 기기에서 확인 | `EditorBlocks.tsx` |
| 2026-12-19 | 웹에서 글머리 목록을 누르고 이어 치면 고른 줄이 지워질 수 있음 | 서식 뒤 줄 전체가 선택된 채 남는다(코드로만 확인) | 앱만 고침. 웹은 `WP-7-3` 머지 뒤 별도 작업으로 고친다(사용자 확정 2026-12-19). 2026-12-23 재현 후 수정 | §4.7 |
| 2026-12-23 | Android 에뮬레이터를 쓸 수 없음 | SDK·AVD·시뮬레이터 기기 폴더가 외장 디스크 `/Volumes/External`을 가리키는 링크인데 디스크가 연결돼 있지 않음 | iOS는 임시 기기 폴더로 진행. Android는 디스크 연결 뒤 확인 | 인수인계 §5 |
| 2026-12-23 | 새 메모를 저장했다 되돌리면 콜라주 조각이 하나 적게 보임 | 새 메모에 밀려난 조각을 바로 되돌리지 않음. 웹과 같은 공용 로직(웹에서 직접 확인은 안 함) | 고치지 않음. `다른 조각 섞기`로 채워진다. 고치려면 웹과 함께 | 명세 §7.5 |
| 2026-12-23 | 큰 글자에서 홈 입력창 안내 문구 아래쪽이 잘림(iOS) | `WP-7-1`의 고정 줄 높이 | 범위 밖이라 고치지 않음 | `TypingDock.tsx` |

## 6. 다음 세션 시작 지시

```text
# 시니어 (Claude) — WP-7-4 Android 조작 확인
먼저 읽어: 개발산출물/인수인계_메모.md, 개발산출물/결과/WP-7-4_노트_펼침.md, 개발산출물/명세/WP-7_구현명세.md §7.5.
- 선행 조건: WP-7-4 PR이 머지된 뒤 main을 pull한다. 외장 디스크(/Volumes/External)를 연결한다.
- 범위: Android Release 빌드에서 명세 §7.5 표의 조작을 확인한다. 결함은 새 브랜치 step/WP-7-4-android에서 고친다. 서버·WP-7B 코드는 건드리지 않는다.
- 시작하기 전에 확인: 시험용 AVD는 새로 만든다(기존 UXN_Native_API_35는 adb unauthorized).
- 끝나면: 명세 §7.5·결과 파일·진행 파일·인수인계 메모를 맞추고, 만든 AVD·ios/·android/를 지운다.
- 아직 하지 말 것: WP-7B 착수, PR 머지.
```

Android 조작 확인까지 끝나면 `WP-7` 관문(다른 회사 모델의 적대적 리뷰)을 시작한다.
