# WP-7B-1 로그인·동기화·설정 결과

- **마감:** 중간 step 끝, 4단계. 기준 `b2f655e` (PR #43 머지), 작업 브랜치 `step/WP-7B-1-sync`.
- **명세:** [WP-7 구현명세 §8](../명세/WP-7_구현명세.md#8-wp-7b-1-인계물--로그인동기화설정), [앱 설정 화면 계약](../명세/화면계약_앱_설정.md). 구현 파일 목록과 의미·로직·문구 변경은 [진행 §4.16](../진행_WP-7.md#416-wp-7b-1-로그인동기화설정-2026-12-25-시니어-미커밋)에 있다.
- **게시 범위:** 사용자 4단계 지시에 따라 인계 변경과 마감 문서를 main 대상 단일 PR에 게시한다. 사용자 머지가 선행되어야 다음 step에 착수한다.

## 1. 승인 계약 대조

| 항목 | 구현 및 검증 |
| --- | --- |
| 인증·계정 | 네이티브는 SecureStore의 refresh와 메모리의 access를 사용한다. 웹은 쿠키를 유지한다. `v1Client` 테스트에서 refresh 저장 완료 후 응답 전달, 쿠키 제외, 토큰 없는 로그아웃의 통신 생략을 확인했다. `authSession`과 `syncEngine` 테스트는 저장 계정·SQLite 연결 불일치, 늦은 복원, 401과 일시적 연결 장애를 확인한다. |
| 동기화·첨부 | `syncEngine`에서 활성화·재연결 시 동기화하고 첨부 전송을 별도로 처리한다. 파일 조회의 302에 동일 출처 직접 다운로드 경로를 확인하고 파일 요청에서 인증 헤더를 생략한다. `v1Client`와 `syncEngine` 테스트에서 경로 거부, MIME 전달, 업로드 재시도, 계정 경계를 확인했다. |
| 설정·백업 | 홈 더 보기에서 설정으로 진입한다. 설정은 계정, 동기화 상태, 움직임 설정, ZIP 내보내기를 제공한다. iOS는 공유 창 종료 시, Android는 다음 시작 또는 내보내기 때 캐시를 정리한다. ZIP 단위 테스트는 웹과 네이티브 포맷과 실패 경로를 확인했다. |
| 배포 주소 | Metro의 iOS·Android 출시 번들은 HTTPS API 주소를 요구한다. 검사용 번들은 명시적으로 HTTP 예외를 사용한다. |

## 2. 전체 회귀와 빌드

| 명령 | 관찰한 결과 |
| --- | --- |
| `app: npm run typecheck`, `npm run lint`, `npm test` | 타입 검사 및 lint 통과. Vitest 22개 파일·253건, Node 16건 통과. |
| `server: bash ./gradlew test installDist --no-daemon --rerun-tasks` | JDK 21, 7개 작업 실행, 32건 통과(실패·스킵 0). |
| `expo export --platform web`, `node scripts/build-sw.mjs <격리 출력 경로>` | 웹 `index.html`, 서비스 워커 precache 54개 확인. E2E용 API URL은 `http://localhost:18787`. |
| `ALLOW_INSECURE_API_URL=1 npx expo export --platform ios --platform android --output-dir <격리 출력 경로>` | 두 플랫폼 Hermes 번들과 `metadata.json` 생성 확인. 두 플랫폼에서 예외 없이 HTTP URL을 넣은 별도 번들은 HTTPS 검사에서 실패했다. |
| `xcodebuild … -configuration Release -sdk iphonesimulator`, Android `bash ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --no-daemon` | 격리 Expo prebuild에서 arm64 시뮬레이터 앱·APK 생성. iOS 앱 번들에 Hermes JS와 arm64 실행 파일 확인, 임시 ad hoc 서명 검증 및 시뮬레이터 기동. Android APK 압축·서명 검사 및 에뮬레이터 설치 성공. Android HTTP 조작에는 격리 Manifest의 cleartext 예외만 사용. |
| Playwright layout spec 11개, `LAYOUT_STRICT=1` | 전체 회귀 1회에서 235/240 통과 기록 후 브라우저 실행 정지. 미기록 5건의 표적 재검증 후 240/240 확인. 양식 `example.spec.js` 제외. |

### 웹 후속 검증

- 미기록 5건은 `W1-04`, `W1-06` 두 건, `W1-07`, `E-34b`였다. 범위를 제한한 재실행에서 `W1-06` 두 건과 `W1-07` 통과. `W1-07`은 Apple M5 Pro/ANGLE Metal에서 두 fixture 모두 60.00fps, p95 16.7ms.
- `W1-04`는 기존 정적 서버에서 기준 `b2f655e`와 작업 버전 모두 시간 초과. WASM gzip을 적용한 정적 서버에서 작업 버전 재실행 통과. 홈 JS gzip 366,779B, Skia 미포함, 4G cold 8,615ms·warm 164ms. cold 목표 3,000ms는 미달이며 spec의 성공 기준은 warm 1,000ms다.
- `E-34b`는 작업 버전과 기준 `b2f655e`에서 새 버전의 정상 런타임 캐시를 예상하지 않아 동일하게 실패했다. `app/test/e2e/layout/pwa.spec.js`만 수정했다. 대기 중 구 버전 런타임 캐시 보존을 명시하고 활성화 뒤 새 버전 런타임 캐시만 허용하면서 구 셸·런타임과 레거시 캐시의 삭제 및 오프라인 재실행 단언을 유지했다. Playwright `pwa.spec.js` 7/7 통과.

## 3. 네이티브 검증 근거

- 시니어 기록에서 웹과 양쪽 앱의 노트·첨부 왕복, 계정 A↔B 연결 거절 및 타 계정 파일 403, 오프라인 복구, iOS 재설치와 ZIP CRC, Android 공유 창을 확인했다. 이 근거의 환경과 표본·한계는 [진행 §4.16](../진행_WP-7.md#416-wp-7b-1-로그인동기화설정-2026-12-25-시니어-미커밋)에 있다.
- **갱신 중 강제 종료:** Android의 연결을 끊고 합성 메모를 저장했다. 첫 재실행의 서버 refresh `200`을 중계기에서 보류한 상태로 Android 프로세스를 종료했다. 다시 실행한 기기의 예전 토큰은 `401`, 로컬 메모는 남았다. 같은 계정의 로그인 `200` 뒤 대기 메모 push `200`, 대기 0건을 확인했다.
- **대용량 업로드 단절:** Android에서 199,000,000바이트 무음 합성 MP4와 대조용 PNG를 같은 메모에 첨부했다. PNG PUT은 1회 `204`. 중계기가 MP4 PUT을 2,162,480바이트 수신 후 끊었고 MP4만 재시도하여 `204`. 서버에 저장한 MP4 페이로드는 원본과 바이트 단위로 일치했다. 첨부 메타데이터 push `200`을 확인했다.
- **Android ZIP 수신:** 기기에 설치한 별도 테스트 수신 앱에서 시스템 공유 URI를 열고 ZIP 4개 항목을 끝까지 읽어 CRC를 확인했다. 격리 계측용 Manifest의 디버그 설정으로 `adb shell run-as`를 사용했다. 내보내기 직후 199,004,437바이트 ZIP이 캐시에 있었고 앱 재시작 뒤 해당 디렉터리가 사라졌다.

- **다운로드 경로:** 같은 Android 에뮬레이터의 합성 데이터만 초기화한 뒤 다시 로그인했다. 이미지·영상·썸네일 3건의 인증 조회 `302`와 인증 헤더·쿠키 없는 동일 출처 direct 응답 `200`을 중계 로그로 확인했다. 199MB 영상은 원본과 바이트 단위로 일치했고 임시 다운로드 파일은 모두 정리됐다.

## 4. PR·CI·리뷰 판정

- [PR #44](https://github.com/choise-hun/dontcleanmydesk/pull/44) · `step/WP-7B-1-sync → main`. 구현 `47e5169`, PWA 테스트 정정 `4dd09b9`.
- [코드·테스트 head `4dd09b9` CI](https://github.com/choise-hun/dontcleanmydesk/actions/runs/51715327345)에서 변경 감지, 앱 typecheck·lint·test·웹 export, iOS·Android 번들, `CI ok` 통과. 서버 job은 서버 경로 변경이 없어 스킵됐고 로컬 Gradle 32건은 통과했다.
- `bash ~/config/bin/pr-wait.sh 44` 종료 0. [Codex 리뷰](https://github.com/choise-hun/dontcleanmydesk/pull/44#issuecomment-8054362672)는 앱·워크플로가 담긴 `47e5169`에서 지적 0건. 이후 `4dd09b9`의 diff는 PWA 테스트 1파일이며 타깃 테스트 7건과 CI로 확인했다. 이 커밋을 별도로 대상으로 한 자동 리뷰 기록은 없고, 미해결 스레드와 리뷰 본문도 없었다.
- 이 결과를 남기는 문서 커밋의 CI·리뷰 상태는 같은 명령으로 다시 확인한다. WP-7B-2 착수는 사용자 머지 확인과 `main` 안전 동기화 뒤에 한다.

## 5. 미실행 범위

- 실기기·운영 배포, iOS 강제 종료 경로, Android 다운로드 도중 단절 및 플랫폼·프록시 조합별 리다이렉트 전체 추적은 미실행. 실측은 로컬 격리 서버·기기별 단일 표본이다.
