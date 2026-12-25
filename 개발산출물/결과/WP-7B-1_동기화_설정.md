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
| Playwright layout spec 11개, `LAYOUT_STRICT=1` | 전체 회귀 1회 240건 중 235건 통과 기록 후 실행 정지. 결과가 없던 5건을 대상으로 추가 확인하며, 최종 결과는 아래에 기록한다. 양식 `example.spec.js` 제외. |

## 3. 네이티브 검증 근거

- 시니어 기록에서 웹과 양쪽 앱의 노트·첨부 왕복, 계정 A↔B 연결 거절 및 타 계정 파일 403, 오프라인 복구, iOS 재설치와 ZIP CRC, Android 공유 창을 확인했다. 이 근거의 환경과 표본·한계는 [진행 §4.16](../진행_WP-7.md#416-wp-7b-1-로그인동기화설정-2026-12-25-시니어-미커밋)에 있다.
- 4단계 추가 조작 결과와 PR의 CI·리뷰 판정은 마감 문서 커밋에 기록한다.
