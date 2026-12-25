# WP-7B-3 iOS 공유 사본 소유권·삭제 (`DEF-040`) 결과

- **마감:** 중간 step 끝, 4단계(2026-12-25, macOS, Gemini 주니어). 기준 `main` `7a183d8`(PR #46 머지), 작업 브랜치 `step/WP-7B-3-share-inbox`.
- **명세:** [WP-7 구현명세 §9.6](../명세/WP-7_구현명세.md#96-wp-7b-3-인계물--ios-공유-사본의-소유권과-삭제-def-040). 시니어 구현·시뮬레이터 검증 기록은 [진행 §4.24](../진행_WP-7.md), 4단계 기록은 §4.25다.
- **DEF-040 상태:** **시뮬레이터 검증 완료, 실기기 대기** (Apple Developer 계정 등록 후 실기기 재확인 예정).
- **크기 예외:** `app/` 추가 748줄 / 삭제 24줄(그중 `expo-sharing` 58.0.19 확장 원본 296줄)은 `Q-65`(2026-12-25)로 한 PR 예외 승인됨.
- **게시 범위:** `app/`의 `app.json`, `scripts/withShareInbox.js`, `scripts/ios/ShareIntoViewController.swift`, `src/features/incoming/{inbox.ts,inbox.test.ts,native.ts,native.test.ts,session.ts}`, `test/quick_memo.test.js`와 `개발산출물/`의 `명세/WP-7_구현명세.md`, `진행_WP-7.md`, `인수인계_메모.md`, 이 결과 파일만 커밋한다. `WP-7R` 사전 명세 3개 파일과 `계획/상용_서비스_계획.md`는 커밋하지 않고 로컬에 보존한다.

## 1. 바뀐 것

| 영역 | 파일(`app/`) | 내용 |
| --- | --- | --- |
| iOS 공유 확장 교체 | `scripts/ios/ShareIntoViewController.swift`, `scripts/withShareInbox.js`, `app.json` | App Group `share-inbox/.w-<ID>/`에 번호 파일(`0`, `1`…)과 `manifest.json`을 쓰고 `<ID>`로 이름 바꾸기 확정(iCloud 백업 제외). `app.json`에서 `expo-sharing`보다 앞에 플러그인을 두어 SDK 템플릿 SHA-256(`c7c77563…`) 일치 시에만 교체 |
| iOS 수신함 관리 | `src/features/incoming/inbox.ts`, `src/features/incoming/native.ts`, `src/features/incoming/session.ts` | `Inbox`·`InboxIncoming`으로 내용 대신 ID 기준 수신·삭제(`.x-` 표시 후 삭제), 24시간 만료 정리(`abs(now - ts) >= 24h`), 계정 전환 시 전체 정리·목록 실패 시 cutoff 차단, iOS 재시작 시 미처리 최신 1건 재오픈(`Q-63`). Android는 기존 `Incoming` 경로 유지 |
| 테스트 | `src/features/incoming/inbox.test.ts`, `src/features/incoming/native.test.ts`, `test/quick_memo.test.js` | T1~T19 단위 검증(동명 파일·경합·DB 실패·계정 전환·만료 경계·손상 manifest·Android 수신함 미접근·플러그인 순서/해시 불일치 prebuild 차단) |

- 4단계 추가 코드 수정: 없음(시니어 구현 diff가 명세 §9.6·기존 계약과 일치하며 전체 회귀 전 항목 통과).

## 2. 전체 회귀 (중간 step 끝, 1회)

| 명령 | 결과 |
| --- | --- |
| `cd app && npm run typecheck` (`tsc --noEmit`) | 통과 (종료 0) |
| `cd app && npm run lint` (`expo lint`) | 통과 (종료 0) |
| `cd app && npm test` | 통과. Vitest 26개 파일 284건 통과(실패·스킵 0), Node 테스트 18건 통과(실패·스킵 0) |
| `cd app && npm run export:web` | 통과 (`Exported: dist`, `sw.js: BUILD_ID=18a6e821b5c5, precache 62개`) |
| `cd server && bash ./gradlew test --no-daemon --rerun-tasks` | 통과. 32건 통과(실패·오류·스킵 0) |

실행 출력 끝부분:
```text
Test Files  26 passed (26)
     Tests  284 passed (284)
ℹ tests 18 / pass 18 / fail 0
Exported: dist
sw.js: BUILD_ID=18a6e821b5c5, precache 62개
BUILD SUCCESSFUL in 17s (server tests=32 failures=0 errors=0 skipped=0)
```

## 3. 시니어 타깃·시뮬레이터·변이 검증 요약 (진행 §4.24)

- **단위·빌드:** `npx vitest run src/features/incoming`(3파일 29건), `node --test test/quick_memo.test.js`(2건), 격리 복사본 `expo prebuild` → `pod install` → `xcodebuild` Release arm64 Simulator 성공(생성 확장 파일 SHA-256 일치 `bbe0a247…`).
- **iOS 27.2 시뮬레이터(iPhone Duo):** T1(동명 2개 Red→Green), T2(대기 중 동명 교체), T5(`계속 담기`/`버리기`), T9(저장 전 강제 종료 재실행 일부), T10~T12(24시간 만료·`.w-`/`.x-` 정리·규칙 밖 폴더 보존), T14(손상 manifest 읽기 실패·`버리기` 삭제), T15(`Library`·`ExpoWidgets` Red→Green 및 한글 NFD), T16(같은 글 2회 공유), T17(파일 앱 원본 해시 동일), T18(순서 오류·해시 불일치 prebuild 종료 1).
- **변이 확인:** 복사본에서 `inbox.ts` 핵심 가드 13곳을 하나씩 무력화해 `inbox.test.ts`에서 모두 실패로 검출.

## 4. 미실행·미검증 범위

- **실기기(iPhone):** Apple Developer 계정 등록 전이라 서명된 확장·본 앱 App Group 쓰기/이름 바꾸기, 200MB 영상 공유, T1·T9 실기기 재확인은 미실행(**DEF-040: 시뮬레이터 검증 완료, 실기기 대기**).
- **시뮬레이터·기기 일부:** T6·T7 iOS 시뮬레이터 조작(서버 로그인 필요), T9 저장 실패 뒤 강제 종료 기기 재현, Android 기기 조작(번들 생성·단위 T19로 대체), 웹 Playwright E2E(웹 코드 미변경).
- **하네스 문서:** `~/config` 중앙 하네스의 DEF-040 상태 갱신은 기존 미커밋 변경 보존을 위해 이번에 수정하지 않음.

## 5. PR·CI·리뷰 판정

- `step/WP-7B-3-share-inbox → main` PR 생성 후 `bash ~/config/bin/pr-wait.sh <PR 번호>`로 최신 head CI와 리뷰 코멘트를 확인한다(최종 링크·건수는 완료 보고 및 PR 스레드에 기록).
