# WP-7B-2 공유로 담기·QuickMemo 위젯 결과

- **마감:** 중간 step 끝, 4단계(2026-12-25, macOS, Claude Opus 5.6). 기준 `5652b2c`(PR #44 머지), 작업 브랜치 `step/WP-7B-2-share-widget`.
- **명세:** [WP-7 구현명세 §9](../명세/WP-7_구현명세.md#9-wp-7b-2-인계물--공유로-담기홈-화면-위젯), [화면 계약](../명세/화면계약_앱_공유_위젯.md), [시안](../시안/WP-7B-2_시안.html). 시니어 구현 기록은 [진행 §4.19](../진행_WP-7.md), 4단계 기록은 §4.20이다.
- **게시 범위:** WP-7B-2 코드·테스트·문서만. WP-7R 사전 명세 3개 파일과 계획·인수인계의 WP-7R 줄은 커밋하지 않고 로컬에 남겼다.

## 1. 바뀐 것

| 영역 | 파일(`app/`) | 내용 |
| --- | --- | --- |
| 공유 저장 화면 | `src/app/capture.tsx`, `src/app/+native-intent.ts`, `src/features/incoming/{entry,native,session}.ts` | 공유 신호만 받아 저장 화면을 연다. 검사 → 앱 캐시로 복사 → 사용자가 저장. 저장 잠금, 새 공유 보류·교체, 계정 전환 때 폐기 |
| 편집 중 보호 | `src/features/editor/MemoEditor.tsx`, `src/app/book/[id].tsx` | 공유·위젯으로 들어와도 버림 확인을 먼저 거친다 |
| 위젯 | `src/widgets/QuickMemo.{ios,android}.tsx`, `src/app/index.tsx`, `src/features/capture/TypingDock.tsx` | `＋ 메모 쓰기` 고정 위젯. 홈 연습장 끝에 커서와 키보드 |
| 설정·의존성 | `app.json`, `package.json`, `package-lock.json`, `scripts/withExtensionPlists.js` | `expo-widgets` 58.0.34, `@expo/ui` 58.2.1, 공유 필터, App Group, iOS 확장 두 개의 Info.plist 참조 분리 |
| 테스트 | `src/features/incoming/{session,native}.test.ts`, `test/quick_memo.test.js` | 수신 경계·경합·계정, 위젯 고정 계약 |

## 2. 4단계에서 고친 결함

| 결함 | 원인 | 수정·확인 |
| --- | --- | --- |
| 로그인한 사용자가 앱이 꺼진 상태에서 공유하면 받은 내용이 사라지고 OS 원본도 지워짐 | 로그인 복원은 서버 응답 뒤에 끝나는데, `native.ts`가 이 `없음 → 사용자` 변화를 계정 전환으로 봄 | 로컬 자료의 계정과 같은 복원은 전환에서 제외. 처음 로그인·다른 계정·로그아웃은 전처럼 폐기. `native.test.ts` 실패 → 3건 통과. iOS에서 공유 화면이 떠 있는 동안 `auth/refresh 200`이 와도 내용 유지 |
| iOS 다크 모드에서 위젯의 `메모 쓰기`가 보이지 않음 | 글자색은 고정인데 배경(`#F1F4F7`)이 iOS에만 빠짐 | `containerBackground` 지정. 테스트 실패 → 통과, 다크·라이트 화면 확인 |
| Android가 백그라운드 앱을 회수한 뒤 공유하면 저장 화면이 열리지 않고 내용이 유실됨 | JS가 뜨기 전에 공유 알림이 지나감. 받은 내용은 네이티브에 남아 있음 | 첫 진입 때 남은 내용이 있으면 저장 화면을 연다(Android만). 단위 실패 → 통과, 에뮬레이터 확인 |
| 공유로 켜진 첫 화면에서 Android 뒤로가기가 버림 확인 없이 앱을 닫음(리뷰 지적) | 라우트 이탈 방지는 앱 종료를 막지 못함 | `BackHandler`로 같은 확인을 거친다. 에뮬레이터 확인 |
| 전체 목록·메뉴가 열린 채 위젯을 누르면 연습장이 열리지 않음(리뷰 지적) | 창이 열려 있으면 요청이 계속 대기 | 두 창을 닫고 포커스. 메뉴로 재현·확인했고 전체 목록은 같은 조건으로 처리 |
| iOS에서 공유한 영상·음악의 길이·장면이 비어 있음(리뷰 지적) | 임시본 이름에 확장자가 없음 | 확장자를 남김. 단위 실패 → 통과, iOS 영상에서 160×120·2,000ms 저장 확인 |
| 위젯 계약 테스트가 CI에서 실행되지 않음 | `npm test` 목록에 `quick_memo.test.js`가 없음 | 목록에 추가 |

## 3. 전체 회귀 (중간 step 끝, 1회)

| 명령 | 결과 |
| --- | --- |
| `app: npm run typecheck`, `npm run lint`, `npm test` | 통과. Vitest 24개 파일·262건, Node 17건 |
| `server: bash ./gradlew test installDist --no-daemon --rerun-tasks` (JDK 21) | 32건 통과, 실패·스킵 0 |
| `expo export --platform web` + `build-sw.mjs`, `expo export --platform ios --platform android` | 웹 산출물·precache 60개, 두 플랫폼 Hermes 번들 생성 |
| Playwright layout spec 11개, `LAYOUT_STRICT=1` | 첫 실행 239/240. `W1-04`는 임시 정적 서버가 `no-cache`를 붙인 탓이었고, 제품 nginx와 같은 헤더로 다시 실행해 통과(홈 JS gzip 367,646B, warm 151ms, cold 8,610ms로 목표 3,000ms는 전과 같이 미달) |
| `xcodebuild … -configuration Release -sdk iphonesimulator` (Xcode 27.2, ad hoc 서명) | 성공. 앱과 공유·위젯 확장 포함 |
| `~/Documents/RemoteBuild/desk verify` | 종료 0. 마지막 실행은 리뷰 반영 코드(Vitest 264건)이며 홈 → 더 보기 → 설정 → 홈 통과(증거 `RemoteBuild/evidence/20261225-180849`). 앞선 실행에서 소스 237개 해시와 APK SHA-256 `86173cfc…6840f` 대조 |

전체 회귀 뒤에 iOS 위젯 배경과 리뷰 반영 수정이 들어갔다. 모두 네이티브 전용 파일이라 웹 E2E와 서버는 다시 돌리지 않았고, typecheck·lint·`npm test`(Vitest 264건·Node 17건)·iOS Release 재빌드·`desk verify`와 해당 기기 조작을 다시 했다.

## 4. 기기에서 직접 확인한 것

**Android 35 에뮬레이터** (`desk verify`가 설치한 앱)

- 위젯: 런처에서 2×2로 배치. 프로세스 종료 뒤 탭, 웜 탭 반복, 키보드만 닫은 뒤 탭 모두 커서와 키보드가 나오고 초안이 남는다. `adb input text`로 글을 넣은 직후에는 키보드가 열리지 않는 때가 있었으나, 터치만 쓴 비교에서는 매번 열려 시험 도구의 영향으로 판정했다.
- 공유: 파일 앱에서 6개 혼합 공유 → 4개 담김, PDF·0바이트 제외와 이유 표시 → 고른 노트(Trip)에 저장. 저장 버튼 연타에도 메모 1개.
- 한도: PNG 11개는 거부하고 나눠 공유하라고 안내. 208,000,000바이트 영상은 저장, 211,000,000바이트는 제외.
- 교체·정리: 새 공유가 오면 앞 내용이 바뀌고 임시 파일이 지워진다. 저장·취소 뒤 `share-` 임시 파일 0개.
- 편집 중: `계속 편집`이면 저장하고 나온 뒤 공유가 열린다. 위젯은 `버리기` 뒤에만 홈으로 간다.
- 잘못된 주소 3종과 내용 없는 공유 신호는 홈에 머문다. 앱 재시작 뒤 메모가 그대로 남는다. 글자 2배에서도 제목·버튼이 화면 안에 있다.

**iOS 27.2 iPhone Duo 시뮬레이터** (Release 앱)

- Safari 공유 창에 앱이 보이고, 앱이 꺼진 상태에서 주소를 받아 저장했다. 로그인 상태에서도 같다(§2 첫 결함).
- 사진 앱에서 사진 2장·영상 1개를 함께 공유해 메모 1개로 저장. 앱 임시 파일 0개, 서버에 첨부 업로드 요청 3건.
- 홈에 위젯을 추가하고 탭. 콜드·웜 모두 커서와 키보드가 나오고 초안 `Draft` 뒤에 이어 써졌다.

**리뷰 반영 뒤 다시 확인**

- Android: 앱 회수 뒤 공유, 완전 종료 뒤 공유와 저장, 첫 화면에서 뒤로 → 확인 → 계속·버리기, 메뉴가 열린 채 위젯 탭 모두 통과.
- iOS: 사진 앱 영상 공유 저장. 길이·크기가 기록되고 앱 임시 파일 0개.

## 5. 관문에서 판단할 것

- **iOS App Group에 공유 사본이 남는다.** 저장·취소 뒤에도 확장이 복사한 파일(`clip.MP4` 등)이 공용 폴더에 남아 용량이 쌓이고, 로그아웃해도 지워지지 않는다. 명세 §9.2의 "원본은 건드리지 않는다"와 같은 이름 교체 경합이 걸려 있어 이번에 고치지 않았다. 삭제 시점과 계약을 시니어가 정해야 한다.
- 로그인 복원 예외(§2 첫 결함)가 계정 격리를 깨지 않는지 독립 검토가 필요하다.
- Android 첫 진입 때 남은 공유를 여는 처리(`missedShare`)가 이미 처리한 공유를 다시 여는 경우가 없는지 확인이 필요하다.

## 6. 경고와 미검증

- 경고: 개발 빌드의 순환 참조 `notes.ts → localDb.ts → sqliteDb.ts`(이번 변경 밖). 화면 밀도를 실행 중에 바꾸면 expo-router의 `linking in multiple places` 개발용 알림이 뜬다. 앱은 계속 동작했다.
- 실기기: Android·iPhone 모두 미실행. iPhone은 Apple Developer 등록 뒤 서명·App Group 권한·공유 목록 노출·연속 공유·같은 이름 충돌·잠금 해제 뒤 위젯을 확인한다.
- iOS 16.4~16.x 위젯 배경: `containerBackground`가 iOS 17부터라 다크 모드 가독성을 확인하지 못했다(설치된 런타임 없음).
- iOS의 한도 초과·편집 중 공유·위젯 버림 확인·파일 앱·한글 파일 이름, 화면 낭독기 실제 조작, Android 브라우저(에뮬레이터에 없음), 저장 도중 강제 종료, 백업 ZIP 재확인, 전체 목록이 열린 채 위젯 탭은 미실행. 앱은 세로 고정이라 가로 배치는 대상이 아니다.

## 7. PR·CI·리뷰 판정

- [PR #45](https://github.com/choise-hun/dontcleanmydesk/pull/45) · `step/WP-7B-2-share-widget → main`. 구현 `2b8aac7`, 명세·시안 `31ad737`, 리뷰 반영 `f60f3e0`.
- 첫 head `31ad737` CI 통과(서버 job은 서버 변경이 없어 스킵), Codex 지적 3건(모두 P2).

| 지적 | 판정 |
| --- | --- |
| [공유 임시본 확장자](https://github.com/choise-hun/dontcleanmydesk/pull/45#discussion_r5053964146) | 반영 |
| [위젯 요청 때 홈의 창 닫기](https://github.com/choise-hun/dontcleanmydesk/pull/45#discussion_r5053964150) | 반영. 노트 만들기 창은 입력을 잃지 않도록 닫지 않고, 사용자가 끝낸 뒤 포커스한다 |
| [첫 화면의 Android 뒤로가기](https://github.com/choise-hun/dontcleanmydesk/pull/45#discussion_r5053964157) | 반영 |

- 세 스레드 모두 답글을 달고 resolve했다. 리뷰 반영 커밋 `f60f3e0`의 [CI](https://github.com/choise-hun/dontcleanmydesk/actions/runs/51760840479)도 통과했다(서버 job 스킵).
- Codex는 첫 head만 리뷰했고 `f60f3e0`은 다시 리뷰하지 않았다. 이 수정분은 WP-7B 관문에서 함께 본다.
