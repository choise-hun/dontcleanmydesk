# 진행 — WP-7 모바일 앱화 (iOS·Android)

- **계획 ID:** [상용 서비스 계획](../계획/상용_서비스_계획.md)의 `WP-7` (선행 `WP-6` 관문 PR #34 머지 확인)
- **근거:** [WP-7 구현 명세](명세/WP-7_구현명세.md), [요구사항](../docs/requirements.md) FR-CAP-10·11·NFR-08·09·12, [DESIGN.md](../DESIGN.md), [완료/진행_WP-6](완료/진행_WP-6.md)
- **승인 범위:** 2026-12-19 사용자가 명세·진행 파일·인수인계 현행화만 요청했다. 같은 날 `Q-45`~`Q-51`을 추천안대로 확정하고 모든 Step의 계약·불변식·새 의존성을 승인했다. 구현은 `WP-7-1` 세션부터 시작하고, 커밋·push·PR은 주니어 4단계 몫이다.
- **현재 상태:** WP-7-4 PR #40 머지 완료. Android 후속 [PR #41](https://github.com/choise-hun/dontcleanmydesk/pull/41)의 플랫폼 분리와 전체 회귀 결과는 §4.12에 있다. PR #41 머지 확인(978d3e7). [WP-7 관문](결과/WP-7_관문.md) 조건부 통과(§4.13), [PR #42](https://github.com/choise-hun/dontcleanmydesk/pull/42) 머지 확인(f75d2b6). 관문이 기한을 정한 DEF-035·036을 수정했다(§4.15). [PR #43](https://github.com/choise-hun/dontcleanmydesk/pull/43) 머지 확인(b2f655e). WP-7B-1 PR #44 머지 확인(5652b2c). WP-7B-2 구현(§4.19)과 주니어 4단계(§4.20) 완료, [PR #45](https://github.com/choise-hun/dontcleanmydesk/pull/45) 머지 확인(107c919). [WP-7B 관문](결과/WP-7B_관문.md) 조건부 통과(§4.22), [PR #46](https://github.com/choise-hun/dontcleanmydesk/pull/46) 머지 확인(7a183d8). DEF-040 계약 확정(`Q-60`~`Q-64`, §4.23), `WP-7B-3` 시니어 구현·시뮬레이터 검증(§4.24) 및 주니어 4단계 전체 회귀·문서·PR 마무리 완료(§4.25). 사용자 PR 머지 대기(DEF-040: 시뮬레이터 검증 완료, 실기기 대기).
- **담당·충돌 파일:** `진행_레거시제거.md` 및 `server/bin/`의 기존 로컬 변경은 별도 작업으로 보존한다.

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
| `Q-58` | DEF-036: 웹·iOS의 300ms 저장 지연을 어떻게 할까 | 즉시 저장(대안: 100ms로 단축, FR-COL-07 완화) | 확정 2026-12-25(§7.5 지연 정책 변경) |
| `Q-60`~`Q-64` | DEF-040: 공유 사본 구분 방식·계정 전환·만료·iOS 재시작·착수 시점 | [명세 §9.6](명세/WP-7_구현명세.md) 사용자 결정 표의 추천 열 | 확정 2026-12-25(모두 추천대로) |
| `Q-65` | `WP-7B-3`이 700줄을 넘었는데(추가 748줄, 그중 SDK 확장 원본 296줄) 나눌까 | 한 PR 예외. 원본 모양을 유지해야 SDK를 올릴 때 대조하기 쉽다 | 확정 2026-12-25(이 Step만의 예외) |

## 3. 단계 표

`Q-45` 확정안이다. 계획 문서에도 반영했다.

| step | 내용 | 담당 | 입력 파일 | 결과 파일 | 완료 기준 | 권장 effort / 모델 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `WP-7` 명세 | 세부 명세·Step·담당 판정 | [시니어] | 계획, 요구사항, 실제 코드 | [명세](명세/WP-7_구현명세.md) | 결정·계약 승인 | 높음 / Claude | 완료(2026-12-19 승인) |
| `WP-7-1` | 앱 골격·SQLite·홈 빠른 메모 | **[시니어]** + [주니어] 4단계 | 명세 §0~§4 | [결과](결과/WP-7-1_앱골격_저장소.md) | 강제 종료 뒤 메모 유지, 어댑터 계약 시험 | 높음 / Claude | 완료(PR #35 머지 2026-12-19) |
| `WP-7-2` | 노트·첨부·썸네일 | **[시니어]** + [주니어] 4단계 | 명세 §3·§5 | [결과](결과/WP-7-2_노트_첨부.md) | 노트 생성, 사진·영상·음악 저장 | 높음 / Claude | 완료(PR #36 머지 2026-12-19) |
| `WP-7-3` | 메모 편집 | **[시니어]** + [주니어] 4단계 | 명세 §3·§6 | [결과](결과/WP-7-3_메모_편집.md) | 웹 본문 무손실, 버림 확인, 되돌리기 | 높음 / Claude | 완료(PR #37, 후속 웹 수정 PR #39 머지 2026-12-23) |
| `WP-7-4` | 노트 펼침·목록·검색 | **[시니어]** + [주니어] 4단계 | 명세 §3·§7 | [결과](결과/WP-7-4_노트_펼침.md) | 배치 유지, 기존 웹 E2E 단언 유지 | 높음 / Claude | 완료(PR #40·#41 머지, 978d3e7) |
| `WP-7` 관문 | 적대적 리뷰(하네스 §5) | 다른 회사 모델 | 위 결과·PR | `결과/WP-7_관문.md` | S1 0건, S2 처리 | 높음 / Codex·GPT | 조건부 통과(§4.13, PR #42 머지). DEF-035·036 수정(§4.15) |
| `WP-7B-1` | 로그인·동기화·설정 | **[시니어]** + [주니어] 4단계 | 명세 §3·§8 | `결과/WP-7B-1_동기화_설정.md` | 실제 서버로 웹↔앱 왕복, A↔B 격리 | 높음 / Claude | 완료(PR #44 머지 2026-12-25) |
| `WP-7B-2` | 공유·위젯(시안 먼저) | **[시니어]** + [주니어] 4단계 | 명세 §3·§9, 시안 | `결과/WP-7B-2_공유_위젯.md` | 공유한 링크가 고른 노트에 저장, 위젯 탭으로 포커스 | 높음 / Claude | 완료(PR #45 머지) |
| `WP-7B` 관문 | 적대적 리뷰 | 다른 회사 모델 | 위 결과·PR | `결과/WP-7B_관문.md` | S1 0건, S2 처리 | 높음 / Codex·GPT | 조건부 통과(§4.22, PR #46 머지) |
| `WP-7B-3` | DEF-040 iOS 공유 사본 소유권·삭제 | **[시니어]** + [주니어] 4단계 | 명세 §9.6 | [결과](결과/WP-7B-3_공유_사본.md) | T1~T19, 동명 유실 0, 다른 수신 건·원본 무변경 | 높음 / Claude | 4단계 완료·PR 머지 대기(§4.25). DEF-040 시뮬레이터 검증 완료, 실기기 대기 |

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

### 4.10 WP-7-4 Android 후속 수정 (2026-12-23 / Windows / Claude → Codex)

- 시니어 인계 당시 main·origin/main·작업 기준은 PR #40 머지 커밋 `5aad57d`였고 `step/WP-7-4-android`에는 미커밋 변경이 있었다. 서버·WP-7B·기존 `진행_레거시제거.md` 및 `server/bin/` 변경은 제외했다.
- `app/src/features/collage/NotebookSpread2D.tsx:168`에서 빈 헤더의 줄 정렬을 가운데로 맞췄다. `app/src/features/collage/useNotebookSpread.ts:138`에서 Android 이동 완료 시 지연 없이 저장한다. 계약·스키마 변경 없음.
- 작업 폴더에서 `npm exec -- vitest run src/features/collage --maxWorkers=1` 4파일 26건 통과. `npm exec -- eslint src/features/collage/useNotebookSpread.ts src/features/collage/NotebookSpread2D.tsx` 진단 없음. `npm run typecheck`는 로컬 expo-audio·expo-video·expo-image-manipulator 미설치로 실패. 동일 package-lock.json과 수정 소스를 갖춘 C:\dmd\app에서 통과.
- 임시 Windows 빌드 사본에만 Metro worker 1개, CMake 경로·동시성 조정, DB 확인용 debuggable=true 적용. `gradlew.bat -I C:\dmd\tools\limit.gradle :app:assembleRelease -PreactNativeArchitectures=x86_64 -x lintVitalRelease -x lintVitalAnalyzeRelease -x lintVitalReportRelease --max-workers=1 --no-parallel --no-daemon` 성공(397 tasks). 배포용 서명·lintVital 검증 아님.
- 재현 절차는 노트 조각이 보일 때까지 기다린 후 중심에서 300ms swipe → KEYCODE_HOME → sleep 0.3 → am force-stop → SQLite collageStates에서 같은 itemId의 x/y·z 비교. 재진입 시 로딩 화면에 보낸 자동 입력은 제외했다. 명세 §7.5에 조작별 증거 및 한계를 기록했다.
- 에뮬레이터 종료 확인. 자동 승인 검토가 작업 폴더 밖 임시 경로 삭제를 정책으로 차단해 C:\dmd\avd의 wp74_tmp·wp74_a14와 C:\dmd\app\android는 남았다. 생성한 ios/ 없음. 저장소 app/ 아래 생성물 없음.
- 이번 수정 후 전체 회귀·iOS·실기기·Git 게시·CI·리뷰는 미실행. 주니어 4단계에 인계한다.
- 사용자 지시로 명세 §7.5·결과 §7·이 진행 파일·인수인계 메모를 갱신했다.
- 4단계 게시 승인 근거는 2026-12-23 사용자 지시다. `step/WP-7-4-android`의 앱 두 파일과 이 작업의 문서 네 파일만 커밋·push하고 `main` 대상 PR의 CI·리뷰를 확인한다. 머지·배포, 서버·WP-7B 변경은 제외한다.
- 4단계 명령·결과·미실행 범위는 [결과 §7.1](결과/WP-7-4_노트_펼침.md#71-주니어-4단계-검증)에 집계했다. `C:\dmd\avd`의 임시 AVD 두 개와 `C:\dmd\app\android`가 남아 있고 실행 중인 에뮬레이터는 없었다.
- Draft PR #41의 제품 커밋 `27a50da`는 CI 통과, 자동 리뷰 없음이다. [결과 §7.2](결과/WP-7-4_노트_펼침.md#72-android-후속-pr의-ci리뷰)에 확인 기록을 남겼다.
- 공용 훅의 `EXPO_OS` 분기가 `CLAUDE.md` 불변식 5와 충돌한다. 기존 저장 정책을 플랫폼 파일로 옮기는 계약 또는 파일 범위 판단은 3-P로 넘긴다. Android 후속 PR이 머지되면 §6의 WP-7 관문을 진행한다.

### 4.11 WP-7-4 Android 후속 3-P 판정 (2026-12-23 / Windows / Codex)

- **기준:** PR #41의 최신 HEAD와 로컬 HEAD는 `cda1c9a6a986d426d6307afd973bd282f2345c2d`로 일치한다. 원격 `main`은 선행 PR #40 머지 커밋 `5aad57d`다. 제품 커밋 `27a50da`에서 [앱 CI 통과](https://github.com/choise-hun/dontcleanmydesk/actions/runs/51289384389), 문서 HEAD에서는 [감지·CI ok 통과, 앱·서버 job 생략](https://github.com/choise-hun/dontcleanmydesk/actions/runs/51290236528)을 확인했다.
- **판정:** 공용 훅의 `EXPO_OS` 분기가 `CLAUDE.md` 불변식 5와 충돌해 수정했다. `notebookMoveSave.native.ts`에서 Android 즉시 저장·iOS 지연 저장을 정한다. `NotebookSpread2D.web.tsx`는 지연 저장을 지정하고, 공용 훅은 두 화면이 넘기는 내부 인자 `debounceMoveSave`를 사용한다. 명세 §7.3~§7.5의 좌표·저장 큐·필터·취소·화면 이탈 동작과 저장소 계약을 유지한다.
- **Red/Green:** `npm exec -- vitest run src/features/collage/useNotebookSpread.test.ts --maxWorkers=1`으로 기존 훅에서 Android 0ms 저장 호출이 0건이라 실패하는 것을 확인했다(1 실패·5 통과). 수정 후 `npm exec -- vitest run src/features/collage --maxWorkers=1`에서 5파일 32건 통과. 새 6건은 Android 큐 즉시 진입, 웹·iOS 299ms까지 0건·300ms에 1건, 세 플랫폼의 필터 이동·섞기 저장 0건을 확인한다.
- **빌드·웹:** `npm run typecheck`와 변경 소스·단위 테스트의 `npm exec -- eslint …` 종료 0. `expo export --platform web` 및 `node scripts/build-sw.mjs` 성공. `expo export --platform ios --platform android --dump-sourcemap` 성공, 양쪽 번들 소스맵에 네이티브 정책 포함. Chromium의 `notebook-view.spec.js` 타깃 6건 통과(E-5R-06·09·드래그 직후 같은 조각 열기, E-6-06, `pointercancel`, `lostpointercapture`). 취소 뒤 표시 위치 복귀와 IndexedDB 배치 불변을 새 두 케이스로 확인했다.
- **Android API 34 AVD:** 새 Android Hermes 번들을 기존 검증용 Release APK에 넣고 테스트 키로 다시 서명한 뒤 읽기 전용 AVD에서 설치·조작했다. 이동 뒤 HOME → 0.3초 뒤 강제 종료에서 같은 조각의 좌표·z 갱신 3/3. 끄는 중 시스템 설정으로 전환하면 원위치로 돌아갔고 SQLite 배치는 그대로였다. 글 필터에서 이동·섞기 후 SQLite 행이 같았고 필터를 풀자 원위치로 복원됐다. 정식 APK 빌드·DB 쓰기 지연 계측·iOS 시뮬레이터 조작은 미실행이다.
- **미커밋 파일:** `app/src/features/collage/`의 `useNotebookSpread.ts`, `NotebookSpread2D.tsx`, `NotebookSpread2D.web.tsx`, `notebookMoveSave.native.ts`, `useNotebookSpread.test.js`와 `app/test/e2e/layout/notebook-view.spec.js`, 이 진행 파일. 기존 `진행_레거시제거.md`와 `server/bin/` 변경을 보존했다.
- **4단계 범위:** 이번 사용자 요청의 4단계 인계에 따라 위 파일과 해당 작업 결과·인수인계 문서를 정리해 기존 PR #41에 게시한다. 전체 회귀는 `WP-7-4` 마감에서 최종 제품 코드 기준으로 한 번 실행하고 최신 HEAD의 CI·리뷰를 확인한다. 3-P에서는 그 검증과 WP-7-4의 나머지 경로, WP-7B, 서버, 실기기를 검증하지 않았다.

### 4.12 WP-7-4 Android 후속 4단계 마무리 (2026-12-23 / Windows)

- 사용자가 이 세션에서 §4.11 변경과 진행·결과·인수인계 문서를 커밋·push하여 기존 main 대상 PR #41을 갱신하도록 승인했다. `진행_레거시제거.md`와 `server/bin/`은 게시에서 제외했다.
- 최종 제품 커밋 `d8d225276c480847c92e1520fdcbe87db9200002`에 앱 소스 4개와 테스트 2개를 반영했다. 앱 타입·린트·Vitest 225건·Node 15건, 서버 32건, 웹 E2E 239건과 웹·Android·iOS 번들 생성을 통과했다. 명령·계측·미실행 범위와 CI·리뷰 판정은 [결과 §7.3](결과/WP-7-4_노트_펼침.md)에 기록했다.
- 3-P 판정 반영 후 PR #41을 리뷰 가능 상태로 전환했다. 이후 사용자 머지와 main 안전 동기화를 확인했다(§4.13).

### 4.13 WP-7 관문 (2026-12-25 09:13~09:22 KST / mac / Codex GPT-6)

- **조건부 통과**, 수정 커밋 없음. [관문 결과](결과/WP-7_관문.md) §3~5에 반례·명령·미실행 범위. git pull --ff-only로 main=origin/main 978d3e7, cfg da47e81 확인.
- DEF-034 S2. app/src/features/collage/useNotebookSpread.ts에서 끄는 중 갱신된 동일 조각의 이동을 최신 배치에 반영하고 새로 배치된 조각은 제외. useNotebookSpread.test.js에 3플랫폼과 재배치·소멸 반례 추가. npx vitest run useNotebookSpread.test 3 실패 → 10 통과.
- npm test 229+15, npm run lint·typecheck 통과. 가드 4곳 변이 후 복원 38 통과. 웹 E2E 수정 전 198, 수정 후 관련 37 통과. 웹·Android·iOS export 및 iOS Debug 시뮬레이터 빌드·홈 확인. 정식 APK·실기기·낭독기·실제 저장 시간 미검증.
- DEF-035 S2 최대 글자 잘림·키보드 겹침, DEF-036 S2 웹·iOS 300ms 완료 기준은 WP-7B-1 착수 전 해결. DEF-037 S3 되돌린 뒤 빈 자리 기록.
- **전부 미커밋**. 위 코드·테스트, 결과/WP-7_관문.md, 진행_WP-7.md, 인수인계_메모.md 및 별도 ~/config/dontcleanmydesk/계획/하네스_엔지니어링_규칙.md §6. 이번 관문은 게시 금지. 중앙 원본은 desk PR에 넣지 않는다.

### 4.14 WP-7 관문 주니어 4단계 (2026-12-25 / mac / Claude Sonnet 5.6)

- 사용자 지시로 §4.13의 desk 5개 파일을 `step/WP-7-gate`에 커밋·push, [PR #42](https://github.com/choise-hun/dontcleanmydesk/pull/42) 생성. 중앙 config 하네스 원본은 미커밋 그대로.
- 전체 회귀·CI 통과, 자동 리뷰 지적 0건. 명령·계측·미실행은 [관문 결과 §6](결과/WP-7_관문.md).

### 4.15 DEF-035·036 해결 (2026-12-25 / mac / Claude Opus 5.6)

- **승인:** 사용자가 `Q-58`(즉시 저장)을 확정했고, 이 세션의 커밋·push·PR을 직접 지시했다. 브랜치 `step/WP-7-def-035-036`(기준 main `f75d2b6`).
- **DEF-036 저장 시한:** 웹·iOS의 300ms 지연을 없애 세 플랫폼이 같은 즉시 저장을 쓴다. `collageWriter.ts`·`useNotebookSpread.ts`에서 지연 인자를, 플랫폼 정책 파일 `notebookMoveSave.native.ts`를 지웠다. 순서·실패 보관·계정 가드·필터 중 비저장은 그대로다.

| 측정 | 수정 전 | 수정 후 |
| --- | --- | --- |
| 웹: 손을 놓은 뒤 IndexedDB 커밋까지(20회) | 301.6~303.4ms | 0.8~3.1ms |
| iOS 시뮬레이터: 손을 놓은 뒤 저장 시작까지(실제 끌기 4회, DB의 `touchedAt`·`updatedAt` 차이) | 314~316ms | 2~5ms |
| iOS 시뮬레이터: 저장 요청부터 SQLite 커밋·화면 갱신까지(40회, 메모 12개) | — | 3.9~9.8ms |

- **DEF-035 큰 글자·키보드:** `TypingDock.tsx`에서 자리가 모자라면 입력창 → 첨부·주소 칸·오류 묶음 순서로 줄고 `저장` 줄은 남는다. 입력창 높이는 새 `inputMetrics.ts`가 글자 배율로 정한다(기본 글자에서는 98~150 그대로). 앱 이름 1.5배, 칩·`저장`·저장 안내·오류 2배로 확대 상한을 두고 본문 입력 글자는 제한하지 않는다. 목록이 가려진 상태에서도 키보드를 닫을 수 있게 헤더를 누르면 닫힌다(`index.tsx`). 새 의존성 없음.
- **공식 문서:** Expo 키보드 안내는 양쪽 플랫폼에 `behavior` 지정을 권하고 iOS는 `padding`을 권한다(기존 코드와 같음). React Native `Text`·`TextInput`의 `maxFontSizeMultiplier`, `useWindowDimensions().fontScale`을 썼다. iOS 최대 배율 3.571은 설치된 `RCTAccessibilityManager.mm`에서 확인했다.
- **iOS 조작(iPhone Duo, iOS 27.2, Release 빌드):** 수정 전 최대 글자에서 문구 잘림·`저장` 가림 재현. 수정 후 기본·접근성 중간·XL·최대에서 문구 전체와 `저장`이 보임. 최대 글자에서 키보드 닫기·다시 열기, 입력·저장, 링크 추가 오류 표시, 노트 작성 시트의 `저장` 표시를 확인했다.
- **Android 조작(API 35 임시 AVD, 정식 Release APK):** 글자 2배에서 키보드 표시, 세 줄 입력, 헤더로 키보드 닫기 통과.
- **타깃 테스트:** `npm run typecheck`·`npm run lint` 종료 0, `npm test` Vitest 230건·Node 15건 통과. 웹 E2E `notebook-view`·`collage-book`·`wp5r-2` 48건 통과(`LAYOUT_STRICT=1`). 새 E2E `FR-COL-07`은 수정 전 302ms로 실패, 수정 후 통과. 도커 웹(8081)에도 반영해 통과했다.
- **한계:** 최대 글자에서 저장 직후 `되돌리기`가 보이는 5초 동안은 입력창이 한 줄로 줄어 안내 문구 둘째 줄이 가려진다. 그 상태에서 첨부 링크·주소 칸·오류까지 모두 있으면 오류는 묶음 안에서 밀어야 보일 수 있다. iOS 끌기 직후 강제 종료 시험은 도구 지연이 300ms보다 길어 전후를 구별하지 못했다(유실 0건).
- **미실행:** 전체 회귀(나머지 E2E spec, 서버 테스트), 실기기, 화면 낭독기, 가로 화면, 실제 동기화 중 끌기.
- **게시:** [PR #43](https://github.com/choise-hun/dontcleanmydesk/pull/43). 커밋 `cebb7a9`에서 CI 통과, `pr-wait.sh` 종료 0, Codex 코드 리뷰 지적 0건(보안 리뷰 결과 없음).
- **중앙 config:** 하네스 `DEF-035`·`036` 기록의 상태는 고치지 않았다(미커밋 변경 보존).

### 4.16 WP-7B-1 로그인·동기화·설정 (2026-12-25, 시니어, 미커밋)

- Claude 최초 요청과 후속 “한 PR로 전체 범위 구현해”에 따라 700줄 초과 승인. PR #43 머지 뒤 main·origin/main·작업 기준 b2f655e. 중앙 config 하네스 변경 보존. 서버 API·DB·WP-7B-2 제외. 게시 및 전체 회귀는 주니어 4단계.
- Expo SDK 58 권장판과 키체인 잔존 확인 후 구현. 서버에서 토큰 없는 로그아웃이 다른 기기까지 끊으므로 앱은 토큰 없이는 요청을 보내지 않는다.

#### 변경 목록 (앱 경로는 app/ 기준)

- `package.json`, `package-lock.json`, `app.json` — expo-secure-store 58.0.2(얼굴 인증 권한 제외·Android 백업 제외), expo-network 58.0.3, expo-sharing 58.0.19 고정.
- `metro.config.js`, `scripts/api-url-guard.js`, 루트 `.github/workflows/ci.yml` — iOS·Android 배포 번들에서 EXPO_PUBLIC_API_URL 누락·비HTTPS 차단. 로컬·검사용 ALLOW_INSECURE_API_URL=1 예외. 웹·플랫폼 미지정 모듈 제외.
- `src/platform/authSession.ts`, `src/pwa.ts` — SecureStore 사용자·refresh 직렬 저장, access 메모리 한정. SQLite 계정과 불일치·손상 시 폐기, 읽기 실패 재시도, 늦은 복원 무시. 활성화·연결 복구 구독, 인증 직렬화, 백업 정리 및 움직임 설정 시작·구독 해제.
- `src/data/v1Client.ts`, `src/platform/transport.ts`, `src/platform/transport.web.ts` — 선택적 NativeTransport 주입. 앱 인증 쿠키 제외, refresh·logout 본문 토큰, 회전 저장 대기. 웹 쿠키 유지. 파일 PUT은 foreground, 내려받기는 302의 동일 출처 direct 경로 확인 후 인증 헤더 없이 임시 파일에 저장.
- `src/data/syncEngine.ts` — 비동기 사용자 저장, 복원 전 로그아웃과 만료 시 재갱신, 401·타 계정 시 세션 제거, 통신 장애 시 유지. 첨부 MIME 전달 및 반영 후 임시 파일 정리.
- `src/data/exportZip.ts`, `src/data/exportFile.ts` — 웹 Blob과 앱 파일의 ZIP 구조 공유, 512 KiB 단위 읽기·크기 변경 감지, 공유 실패 시 정리. iOS는 창 종료 시, Android는 수신 앱 읽기를 위해 다음 시작·내보내기 시 삭제.
- `src/app/index.tsx`, `src/app/settings.tsx`, `src/features/settings/SettingsScreen.tsx` — 더 보기 → 설정, 뒤로가기·키보드 회피, 계정·마지막 동기화·대기 건수·오프라인 복구·지금 동기화·움직임 줄이기·데이터 내보내기 (ZIP), 처리 중 중복 방지와 실패 안내.
- `src/app/login.tsx`, `src/app/login.web.tsx`, `src/features/settings/authMessage.ts` — 로그인·계정 만들기 전환, 이메일·비밀번호 8자 검사, 포커스 이동, 이탈 시 취소, 공통 오류 매핑. 앱에 “이 기기의 노트는 다른 계정에 연결되어 있어요. 처음 연결한 계정으로 로그인해 주세요.” 표시. 웹 프로필 문구 유지.
- `src/features/settings/reduceMotion.ts`, `src/app/_layout.tsx`, `src/ui/useStackAnimation.ts`, `src/ui/useStackAnimation.web.ts`, `src/ui/BottomSheet.tsx`, `src/features/collage/NotebookSpread2D.tsx`, `src/features/editor/EditorBlocks.tsx`, `src/features/editor/MemoEditor.tsx`, `src/features/home/AllMemos.tsx` — 사용자 선택 전 시스템 설정 사용, 로컬 저장·구독. 전환·시트·모달·조각 섞기 효과 억제. 웹 초기 모듈 분리.
- `src/data/{exportZip,syncEngine,v1Client}.test.ts`, `src/platform/authSession.test.ts`, `test/api_url_guard.test.js` — ZIP·인증 회전/경합·오프라인·계정 변경·파일 오류·주소 제한 검증.
- 개발산출물의 명세/화면계약_앱_홈.md, 명세/화면계약_앱_설정.md, 명세/WP-7_구현명세.md §8, 진행_WP-7.md, 인수인계_메모.md — 화면 진입·동작과 증거·인계 갱신.

#### 검증

- Claude 세션 7252e95b 기록에서 복원 전 로그아웃·저장 계정 삭제 알림 단언 실패 후 수정 확인. npm test Vitest 253·Node 16, 격리 서버 Playwright layout 104 통과. 시니어 재개 후 app에서 npx vitest run src/data/{syncEngine,v1Client,exportZip}.test.ts src/platform/authSession.test.ts 37건, node --test test/api_url_guard.test.js 1건, npm run typecheck·lint 통과.
- 격리 복사본 src·Metro 일치 확인. xcodebuild Release 시뮬레이터·Gradle assembleRelease arm64 성공 기록, 재개 후 codesign --verify와 APK unzip -tq 통과. npm run export:web 재실행, index.html·sw.js(54개) 확인. 시험용 HTTP 허용 빌드.
- 전용 Docker 서버 desk-wp7b1-test에서 웹 노트·사진 → 두 앱, 앱 사진 → 웹, 콜라주 이동 왕복. 오프라인 재시작 후 Android 자동·iOS 수동 동기화 대기 0. iOS 재설치 시 자동 로그인 없음. 양쪽 움직임 설정 재시작 유지. iOS ZIP CRC 정상·토큰 표식 없음·닫은 뒤 삭제. Android 공유 창 확인.
- Android A→B 연결 거부. 재개 후 새 Chromium에서 B 메모 0개, B→A 연결 거부, 별도 A 프로필 메모 13개(오프라인 메모·iPhone 링크·영상 포함). A의 두 OG 파일 55,946·365,858바이트, B 접근 각각 403. A의 동명 첫 노트 4권 중 isDefault 한 권. WP-3 규칙대로 나머지는 일반 노트로 보존.
- 199,283,666바이트 영상 Android 업로드 PSS 최대 약 119 MiB, iOS 수신 5.9초·RSS 399 MiB(비전송 397). 한 표본. iOS idb 포커스 0.1초 뒤 일괄 입력 2회 중 1회 이메일 일부 누락, 0.6·1.5초 뒤 4/4 및 한 글자씩 4/4 정상. 실제 키보드 원인 미확정.
- 미검증: 실기기·배포, 갱신 응답 직전 강제 종료, 대용량 전송 중 단절·개별 재시도, Android 수신 앱의 ZIP 열기·캐시 삭제, 모든 리다이렉트의 패킷 추적. 전체 회귀·결과 파일·커밋·push·PR·CI·리뷰는 4단계에서 수행.

### 4.17 WP-7B-1 주니어 4단계 (2026-12-25, macOS, Codex)

- **승인 근거:** 사용자 4단계 지시에 따라 중간 step 끝의 전체 회귀 1회, 결과 파일 작성, `step/WP-7B-1-sync → main` 단일 PR의 커밋·push·CI·리뷰 확인을 진행한다. 선행 PR #43의 원격 머지와 로컬·원격 main 기준 `b2f655e`를 확인했다.
- §4.16 앱·워크플로·명세 원본은 인계 당시 임시 인덱스와 내용이 일치한다. 마감 증거는 [WP-7B-1 결과](결과/WP-7B-1_동기화_설정.md)에 모았다. 중앙 config 하네스의 기존 diff를 보존했다.

- 전체 회귀 1회와 누락 재검증의 합산 기준으로 웹 layout 240/240을 확인했다. `app/test/e2e/layout/pwa.spec.js`에서 기존 `E-34b`의 현재 런타임 캐시 오탐만 수정하고 PWA 7/7 재검증했다. 제품 코드와 앱 문구 변경은 §4.16의 인계분이다.
- Android refresh 응답 보류 중 강제 종료 후 로컬 메모 보존·재로그인·대기 0건, 199MB 합성 첨부 단절 후 해당 파일만 재시도·서버 파일 일치, 신규 로컬 프로필의 인증 없는 direct 다운로드, 별도 수신 앱 ZIP CRC와 재시작 후 ZIP 캐시 정리를 확인했다.

- [PR #44](https://github.com/choise-hun/dontcleanmydesk/pull/44)에 `47e5169`·`4dd09b9`를 게시했다. [코드·테스트 CI](https://github.com/choise-hun/dontcleanmydesk/actions/runs/51715327345) 통과, 제품 변경 `47e5169` Codex 지적 0건. 마감 문서 커밋은 동일 PR에서 재확인한다.

### 4.18 WP-7B-2 시니어 1단계 (2026-12-25)

- gh pr view 44에서 main 대상 MERGED(03:28:01 UTC) 확인. 변경 없는 step/WP-7B-1-sync에서 git fetch origin main, git switch main, git merge --ff-only origin/main으로 b2f655e → 5652b2c. 중앙 설정 등 별도 작업 미변경.
- 사용자 채팅으로 [시안](시안/WP-7B-2_시안.html) 공유 B·위젯 A(차선 없음), 일부만 저장·10개 초과·취소·편집 중 보류·중복 보장 한계를 확정했다. 선택을 반영해 다시 열었다. [화면 계약](명세/화면계약_앱_공유_위젯.md)과 [명세 §9](명세/WP-7_구현명세.md), 진행·인수인계·계획 현행화. 미커밋.
- 기존 WP-7B 두 Step 유지. 수신 수명·저장 경합과 플랫폼 연동은 시니어가 구현하고 타깃 검증한다. 이후 별도 게시 승인 시 주니어 4단계에서 전체 회귀·PR·CI·리뷰를 맡는다. 이번에는 제품 코드·테스트·빌드·기기 검증·게시·배포 미실행.

### 4.19 WP-7B-2 시니어 구현·타깃 검증 (2026-12-25, 미커밋)

- 사용자 승인으로 Mac main 5652b2c에서 원본 백업 후 격리 구현·빌드, 검증한 소스만 반영. 기존 미커밋 4개·신규 5개 보존, 명세 §9.5와 이 진행 파일에만 증거 추가. WP-7R 구현·서버 API·DB·웹 경로 변경 없음. 전체 회귀·커밋·push·PR·CI·배포 없음. 인수인계 메모의 ‘구현 미착수’와 §6의 이전 시작 지시는 작업 전 기록이다.
- 확인 문서 · AGENTS.md, app/AGENTS.md, CLAUDE.md 불변식, DESIGN.md, 인수인계, §4.18, 명세 §9, 화면계약_앱_공유_위젯, 시안, .team_docs의 문서_운영·협업_시니어주니어·프롬프트_템플릿_4단계·프론트_정렬규격, rules의 frontend-state/design/layout/ux, ux-standards, ui-preview, testing-security. Expo SDK 58 문서·설치 모듈 대조.
- 변경 파일 · ‘app/app.json’、‘app/package.json’、‘app/package-lock.json’、‘app/src/app/index.tsx’、‘app/src/app/capture.tsx’、‘app/src/app/book/[id].tsx’、‘app/src/features/capture/TypingDock.tsx’、‘app/src/features/editor/MemoEditor.tsx’、‘app/src/app/+native-intent.ts’、‘app/scripts/withExtensionPlists.js’、‘app/test/quick_memo.test.js’、‘app/src/features/incoming/entry.ts’、‘app/src/features/incoming/native.ts’、‘app/src/features/incoming/session.ts’、‘app/src/features/incoming/session.test.ts’、‘app/src/widgets/QuickMemo.ios.tsx’、‘app/src/widgets/QuickMemo.android.tsx’ 및 명세 §9.5·이 파일.
- app.json·의존성 · expo-widgets 58.0.34와 해당 모듈이 요구하는 @expo/ui 58.2.1 고정. Android 공유 단일·복수 필터, iOS 본 앱·확장 2개에 동일 App Group. Xcode가 공유와 위젯 Info.plist를 같은 참조로 처리해 실패하여 withExtensionPlists에서 중복 참조만 분리했다. 생성 프로젝트는 이관하지 않는다.
- QuickMemo · 고정 ＋ 메모 쓰기, compose=1 소비·포커스. 공유 B · 저장할 노트(기본 책상 위), 받은 내용, 취소·저장, 제외 수와 이유·다시 시도·버림 확인. getSharedPayloads → 검사·개별 캐시 복사 → 사용자 선택 시 notes.addQuickItem → enqueueMedia. 저장 잠금·세대·최신 보류, 원본 대조 후 clear, 계정 전환 시 폐기·늦은 완료 무시. 편집기·노트 작성의 기존 버림 확인을 재사용.
- 격리 위치 /private/tmp/desk7.rqbP4xK4/dev/app. npx expo prebuild --no-install, ./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a 성공, APK 설치. pod install 및 xcodebuild Debug arm64 Simulator 성공(PROJECT_ROOT에 실제 /private/tmp 경로 지정, 서명 제외). 본 앱과 PlugIns/ExpoWidgetsTarget.appex·expo-sharing-extension.appex 실행 파일 확인. npm run export:web → dist/index.html·sw.js, ALLOW_INSECURE_API_URL=1 npx expo export --platform ios --platform android --output-dir dist-native → 두 hbc 확인. 기존 Mac·서버 node_modules 및 네이티브 생성 디렉터리는 갱신하지 않음.
- node --test test/quick_memo.test.js 초기 미등록 실패 → 1 통과. npx vitest run src/features/incoming/session.test.ts src/data/sqliteDb.test.ts src/data/notes.test.ts 신규 모듈 미구현 실패 → 110 통과. npm run typecheck·npm run lint 통과. 크기 0/한도/+1, 9/10/11, 잘못된 MIME·URL·토큰, 동명, 접근 실패, 역순 복사, 중복 저장, 노트 삭제, DB 실패(메모·첨부·파일 0 → 재시도 각 1), clear 실패, 계정 변경·지연 응답, 수신 fetch 0 단언.
- Android 35 격리 AVD emulator-5584 · 공유 구현 전 런처에서 2×2 위젯을 추가하고 직접 탭. 개발 서버 연결 조정 후 콜드·웜 typingInput focused=true 및 mInputShown=true, WP7Draft 유지. 이후 텍스트 SEND A→B 교체, 기본 저장 B 1개, 편집 중 계속 편집 → 종료 후 공유, 공유 중 위젯 버림 확인 → 홈, 권한 없는 URI 오류, Google Photos에서 테스트 PNG 공유 → 저장 후 share- 캐시 1→0. 앱 재시작 뒤 B와 IMG 각 1개. 제공자에 따라 표시명은 숫자 ID가 된다. 강제 중지 직후 Android가 위젯을 비활성화해 앱 아이콘으로 재시작한 뒤 탭 재확인. 화면 증거는 격리 상위 폴더의 widget-clean.png, warm-clean.png, share-clean.png, cold.xml, warm.xml.
- iOS 27.2 iPhone Duo 신규 시뮬레이터 · bootstatus에 Data Migration Failed가 있었으나 설치·실행과 홈 화면 캡처 성공. iOS 공유·위젯 직접 조작 미검증. Android 브라우저·파일 앱·다중 혼합 실조작·대용량·회전·선택 노트 저장·접근성·F1~F5·백업 회귀 미검증. 양쪽 실기기 미사용, iPhone 서명·권한·확장 노출·연속 공유와 잠금 해제는 별도 확인. OS의 전달 누락·동명 교체·동일 원본 재전달·커밋 직후 종료는 §9의 보장 한계. 시니어 타깃 검증 범위만 완료.
- 다음 · 서버 통합은 별도 승인 후 수행. 제품 게시는 미승인. 후속 주니어 4단계에서 WP-7R 문서를 분리하고 WP-7B-2 중간 step 끝 전체 회귀와 미검증 범위를 인수한다.

### 4.20 WP-7B-2 주니어 4단계 (2026-12-25, macOS, Claude Opus 5.6)

- 마감 종류는 중간 step 끝이다. 전체 회귀·기기 조작·미검증 범위는 [결과](결과/WP-7B-2_공유_위젯.md)에 있다.
- 마감 중 결함을 고쳤다(전체 목록은 결과 §2). 로그인 사용자의 콜드 공유가 로그인 복원 때 버려지던 것, Android가 앱을 회수한 뒤의 공유 유실, iOS 다크 모드 위젯 글자는 직접 찾았고, 나머지 3건은 Codex 리뷰(P2) 지적이다. `quick_memo.test.js`를 `npm test`에 넣었다.
- Android `adb input text` 뒤 위젯 탭에서 키보드가 열리지 않아 `TypingDock.tsx`를 고쳐 봤으나, 터치만 쓴 비교에서 시니어 원본도 정상이라 되돌렸다.
- iOS App Group에 공유 사본이 남는 문제는 계약 판단이라 관문으로 넘겼다(결과 §5).
- WP-7R 문서와 계획·인수인계의 WP-7R 줄은 커밋에서 뺐다. §4.18·4.19의 '미커밋'은 작성 당시 상태다.

### 4.21 WP-7B 관문 전 Metro 순환 참조 제거 (2026-12-25)

- PR #45 머지 확인 후 origin/main 107c919에서 step/WP-7B-gate 분기. 사용자 지시로 이번 수정·검증 기록만 로컬 커밋한다. 관문 세션에서 같은 브랜치에 관문 변경을 추가해 PR 하나로 게시할 예정. 기존 WP-7R 관련 변경은 제외한다.
- app/src/data/notes.ts:8 → localDb.ts:1 → sqliteDb.ts:1 → notes.ts 순환과 웹 localDb.web.ts:1 → notes.ts 역참조를 확인했다. notesError.ts에 NotesError·NotesErrorCode 정의를 그대로 옮기고 notes.ts에서 재수출했다. sqliteDb.ts·localDb.web.ts는 notes.ts에서 타입만 가져온다. 오류 코드·메시지·생성자·DB 동작은 유지했다.
- app/src/data/localDb.test.ts에서 notes 모듈 로드를 차단하고 네이티브·웹 DB 초기화를 각각 검사했다. 수정 전 각 경로의 런타임 import에서 실패했다. 수정 후 app에서 ./node_modules/.bin/vitest run src/data/{localDb,notes,sqliteDb}.test.ts 3파일 106개, npm run typecheck, npm run lint 통과.
- ~/Documents/RemoteBuild/desk android 종료 0. x86_64 debug 빌드 10분 15초, 서버 APK와 설치본 SHA-256 일치(86173cfc…6840f). evidence/20261225-185346의 android.log·ui.log·PNG·XML 확인. 콜드 시작 → 홈 → 더 보기 → 설정 → 홈 통과. 새 logs/metro에서 expo-sqlite 번들 로드 및 Require cycle 0건 확인. Android 전송 뒤 변경된 두 파일은 웹 전용 localDb.web.ts와 localDb.test.ts뿐이다.
- 최종 소스로 ~/Documents/RemoteBuild/desk web 종료 0. dist/index.html·sw.js 확인(BUILD_ID=29c462f2ed7b). uuid·eslint 지원 종료, Expo userInterfaceStyle·네이티브 의존성 경고는 남음. iOS·실기기·웹 브라우저 조작·전체 회귀·관문·게시 미실행.

### 4.22 WP-7B 독립 관문 (2026-12-25 KST, Codex GPT-6)

- 사용자 채팅에서 c76e95e 유지 및 관문 수정·테스트·기록을 step/WP-7B-gate 한 PR로 main에 게시하고 CI·리뷰 처리하도록 승인. 머지·배포 제외. 기존 계획·WP-7R·메모의 사전 명세 변경 제외.
- [결과·반례·명령 및 변이 세부](결과/WP-7B_관문.md). DEF-038(S1 계정 변경 후 공유 재노출)·039(S2 Android 중복 진입) 39badf3 수정. DEF-040(S2 App Group 만료·동명 교체) WP-8 착수 전까지 해결, DEF-041(S3 P25 근거) 정정. 미해결 S1 0, 조건부 통과.
- app에서 vitest run 대상 156건, node --test API URL·QuickMemo 2건, 임시 공격 5건, npm run typecheck·lint 통과. 가드 5곳 각각 실패 및 복원 통과. ~/Documents/RemoteBuild/desk verify·web 종료 0, Mac expo prebuild·pod install·xcodebuild Debug Simulator 종료 0. 실기기·서명·실서버·4폭 및 OS 공유/위젯 전체 시나리오는 미검증.
- 게시 후 bash ~/config/bin/pr-wait.sh로 최신 CI와 리뷰를 판정한다. 중앙 하네스 §6은 별도 config 저장소에 추가만 하고 게시하지 않는다.

### 4.23 DEF-040 계약 검토 (2026-12-25, macOS, Claude Opus 5.6, 명세만)

- PR #46 `MERGED`(7a183d8) 확인. 로컬 `main`을 fast-forward로 맞추고 전환했다. WP-7R 문서 3개와 인수인계·계획의 미커밋 변경은 전환 전후 SHA-256이 같다.
- [명세 §9.6](명세/WP-7_구현명세.md)에 전제 P37~P45, 방식 비교, 소유권·삭제 시점, 불변식 I6~I10, 수용 테스트 T1~T19, 결정 `Q-60`~`Q-64`를 적었다. 같은 날 사용자가 모두 추천대로 확정했다. §9.2·§9.3의 기존 문구는 두고 §9.3에 §9.6 우선 안내만 넣었다.
- 관문 기록보다 넓은 결함을 찾았다. 확장은 한 번의 공유 안에서도 동명 파일 중 앞의 것을 잃고(P37), 이름이 `Library`인 파일을 받으면 App Group 설정 폴더를 지운다(P38). 원인과 해결이 같아 DEF-040에 묶었다.
- 실행한 것: 레포 밖 임시 폴더에서 Swift 시험(SDK 복사 규칙 재현, 이름 바꾸기 동시 실행 2,000건), 격리 `npx expo prebuild --platform ios --no-install` 2회(플러그인 앞·뒤 순서). 제품 코드·시험·의존성 변경 없음.
- 미실행: iOS 시뮬레이터·실기기에서의 재현, 앱의 App Group 이름 바꾸기·삭제, xcodebuild, 타깃 테스트. 커밋·push·PR·배포 없음.

### 4.24 WP-7B-3 시니어 구현·타깃 검증 (2026-12-25, macOS, Claude Opus 5.6, 미커밋)

**시작 전 확인**

- expo-sharing 58.0.19 템플릿 SHA-256이 명세와 같다(`c7c77563…`).
- P41: 격리 빌드에 시험용 진입 파일을 넣어 iOS 27.2 시뮬레이터에서 실행했다. App Group 안에서 `.w-` 폴더 조회, 확정, 읽기, `.x-` 표시, 삭제가 모두 성공했다.
- 브랜치 `step/WP-7B-3-share-inbox`(기준 main `7a183d8`). WP-7R 문서와 기존 미커밋 문서는 보존했다.

**변경 파일** (`app/` 기준, 추가 748 / 삭제 24)

- 새 파일: `scripts/ios/ShareIntoViewController.swift`, `scripts/withShareInbox.js`, `src/features/incoming/inbox.ts`, `src/features/incoming/inbox.test.ts`
- 고친 파일: `app.json`(플러그인 1줄), `src/features/incoming/session.ts`, `src/features/incoming/native.ts`, `src/features/incoming/native.test.ts`, `test/quick_memo.test.js`(T18)
- `src/app/+native-intent.ts`는 고치지 않았다. iOS 재시작(`Q-63`)은 `native.ts`의 `missedShare`만 바꿔 해결됐다. `capture.tsx`·서버·DB·웹·의존성도 그대로다.

**구현 요점**

- Android는 기존 `Incoming`을 그대로 쓴다. iOS는 이를 상속한 `InboxIncoming`이 내용 대신 ID로 수신 건을 구분한다.
- 새 건인지는 시각이 아니라 '화면이 잡고 있는 ID인가'로 판정한다. 기기 시계를 되돌린 뒤 받은 공유도 새 건으로 열린다.
- 계정 전환 때 목록 읽기 자체가 실패하면, 전환 시각까지 받은 건을 모두 이전 계정 것으로 보고 차단한다.

**수용 테스트 결과**

| # | 단위 | iOS 27.2 시뮬레이터(iPhone Duo) |
| --- | --- | --- |
| T1 | 통과 | 통과. SDK 원본(Red): 두 항목이 같은 경로를 가리키고 앞 사진이 사라짐. 바꾼 뒤: 첨부 2개의 바이트가 원본 해시와 각각 일치 |
| T2 | 통과 | 통과. 동명 B로 교체한 뒤 B의 바이트가 원본과 일치 |
| T3 | 통과(DB 실패 주입) | — |
| T4 | 통과(삭제 순간 B 추가) | — |
| T5 | 통과 | 통과. `계속 담기` 뒤 1건, `버리기` 뒤 0건 |
| T6·T7 | 통과(이름 바꾸기 실패, 목록 실패 각각) | 미실행(서버 로그인 필요) |
| T8 | 기존 `native.test.ts` 통과 | — |
| T9 | 통과 | 일부 통과. 저장 전에 강제 종료하고 다시 켜면 열리고, 저장하면 1건 늘어남. '저장 실패 뒤' 종료는 기기에서 만들지 않았다 |
| T10 | 통과(경계·시계 되돌림·잡고 있는 건) | 24시간 지난 폴더 주입 → 표시 0건·삭제 |
| T11·T12 | 통과 | 폴더 주입 → 표시 0건, 만료된 `.w-`와 `.x-` 삭제, 새 `.w-`와 규칙 밖 폴더 보존 |
| T13 | 통과 | — |
| T14 | 통과(7종) | 깨진 manifest → 읽기 실패 안내, `버리기`로 삭제 |
| T15 | — | 통과. SDK 원본(Red): `Library`·`ExpoWidgets` 폴더가 받은 파일로 바뀜. 바꾼 뒤: 두 폴더 유지, 한글(NFD) 이름 표시 |
| T16 | 통과 | 통과. 같은 글을 저장한 뒤 다시 공유해도 열림 |
| T17 | — | 통과. 파일 앱에서 사진 1장 공유·저장, 원본 해시 동일 |
| T18 | `node --test` 통과 | 실제 `expo prebuild`도 순서 오류·해시 불일치에서 각각 종료 코드 1 |
| T19 | 기존 시험 단언 그대로 통과, 수신함 접근 0건 | Android 번들 생성 성공. Android 기기 조작은 미실행 |

T1·T2·T5·T15·T16의 공유는 파일 앱이 아니라 직접 만든 시험용 앱으로 보냈다. 파일 앱은 한 폴더에서 동명 파일 두 개를 고를 수 없기 때문이다. 공유 시트·확장·본 앱은 실제 것을 썼다.

**변이** (복사본에서 `inbox.ts`를 하나씩 바꿔 `inbox.test.ts` 실행, 13개 모두 실패로 검출)

| 무력화한 것 | 실패한 시험 |
| --- | --- |
| 끝난 ID 대신 최신 건 삭제 | T1·T2, T3 |
| 새 건 판정을 시각 비교로 | T4 |
| `.w-`·`.x-` 제외 / `.x-` 정리 | T9~T12 묶음 |
| 전환 때 전체 정리 | T6 |
| 실패한 ID 차단 / 목록 실패 기준 시각 | T7·T13 / T7 |
| 만료 경계 / 절댓값 / 화면이 잡은 건 보호 | T9~T12 묶음 |
| 번호 검사 / 버전 검사 | T14 |
| 정리 실패 안내 | T13 외 |

**실행한 명령**

- `npx vitest run src/features/incoming` → 3파일 29건 통과
- `node --test test/quick_memo.test.js` → 2건 통과
- `npm run typecheck`·`npm run lint` 상당 명령 통과
- 격리 복사본에서 `expo prebuild` → `pod install` → `xcodebuild` Release arm64 Simulator 성공. 생성된 확장 파일의 SHA-256이 레포 파일과 같다(`bbe0a247…`)

**미실행:** 전체 회귀, 실기기(서명된 확장, 200MB 영상, T1·T9 재확인), iOS의 계정 전환 조작, Android 기기 조작, 커밋·push·PR. DEF-040은 '시뮬레이터 검증 완료, 실기기 대기'다. 중앙 하네스의 DEF-040 상태는 `~/config`의 기존 미커밋 변경을 보존하려고 건드리지 않았다.

### 4.25 WP-7B-3 주니어 4단계 (2026-12-25, macOS, Gemini 주니어)

- 마감 종류는 중간 step 끝이다. 시니어 변경(`app/` 9개 파일, +748/-24, `Q-65` 승인 예외)이 명세 §9.6 및 기존 계약과 일치함을 확인했다. 추가 코드 수정 없음.
- 전체 회귀 1회 완료: `app` (`npm run typecheck`, `npm run lint`, `npm test` Vitest 26개 파일 284건·Node 18건, `npm run export:web` precache 62개) 및 `server` (`./gradlew test --no-daemon --rerun-tasks` 32건) 모두 통과. 상세는 [결과](결과/WP-7B-3_공유_사본.md)에 기록했다.
- DEF-040 상태는 '시뮬레이터 검증 완료, 실기기 대기'로 기록했다.
- `WP-7R` 사전 명세 3개 파일(`개발산출물/명세/WP-7R_구현명세.md`, `개발산출물/명세/WP-7R_영향목록.md`, `개발산출물/진행_WP-7R.md`)과 `계획/상용_서비스_계획.md`는 커밋에서 제외하고 로컬에 보존했다. §4.24의 '미커밋'은 시니어 작성 당시 상태다.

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
| 2026-12-23 | 큰 글자에서 홈 입력창 안내 문구 아래쪽이 잘림(iOS) | 입력창 높이 상한 150이 글자 배율을 따르지 않음 | 2026-12-25 DEF-035로 수정 | §4.15 |
| 2026-12-25 | iOS 최대 글자에서 노트 화면의 `6 / 12 IN VIEW` 줄이 한 글자씩 세로로 꺾여 콜라주를 밀어냄 | `다른 조각 섞기` 글자가 폭을 다 차지함(`NotebookSpread2D.tsx`의 제목 줄) | 이번 범위(홈 입력창) 밖이라 고치지 않음. 별도 결함 등록 여부는 사용자 결정 | §4.15 |

## 6. 다음 세션 시작 지시

`WP-7B-3` PR 사용자 머지 후, 다음 작업(`WP-7R` 착수 전 미확정 검토 또는 `WP-8` 1단계 세부 명세)은 사용자 선택에 따라 진행한다. `WP-7R` 사전 명세를 확정·착수할 경우 아래 멘트를 쓴다.

```text
# Claude (시니어) — WP-7R 1단계 세부 명세 확정 (미확정 검토)
.team_docs/협업_시니어주니어.md와 .team_docs/프롬프트_템플릿_4단계.md의 1단계를 따른다.
선행 조건: WP-7B-3 PR의 실제 머지 확인 후 main을 안전 동기화(`git pull --ff-only`)한다. 로컬 미커밋 파일(WP-7R 사전 명세 3개, 계획/상용_서비스_계획.md)과 중앙 config 변경을 보존한다.
목표: 개발산출물/진행_WP-7R.md와 명세/WP-7R_구현명세.md의 미확정 항목(새 표지 값, 디자인 규칙 변경 등)을 실제 코드·DESIGN.md와 대조해 사용자 결정을 받고 WP-7R 계약을 확정한다.
범위: 명세 검토·보완과 근거 조사만. 구현·테스트·커밋·push·PR·배포는 하지 않는다.
권장 effort / 추천 모델: 높음 / Claude
```
