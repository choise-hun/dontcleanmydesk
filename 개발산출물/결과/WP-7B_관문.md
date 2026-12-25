# WP-7B 독립 관문

## 구현 테스트·진행 기록 열람 전 고정한 반례 (§8·§9, 불변식 2·5·7)
1. A 표시 + SecureStore 읽기 예외 또는 깨진 사용자 JSON 뒤 B 로그인. 앱이 열려도 A 자료를 B가 업로드하면 실패. 재설치 후 토큰만 남아도 자동 연결 금지.
2. 401 두 건 → 회전 저장을 지연 → 로그아웃 → 늦은 응답. 갱신 한 번, 세션 부활·후속 동기화 금지. ZIP 공유 취소 시 파일·토큰 잔류 검사.
3. iOS 동명 파일 A를 준비하고 DB 실패 뒤 B 수신. 재시도할 A 복사본 보존, 성공·폐기 시 B 원본 삭제 금지.
4. 저장 연타 → B·C 교체 → A 실패 → 재시도 또는 소유자 변경. 성공 행 하나, 최신 C만 보류, 이전 계정 입력 노출 금지.
5. Android 시작 공유와 missedShare가 겹치면 중복 표시 금지. 실제 다음 공유는 수신해야 한다. 위젯 반복 탭은 초안 유지.
6. native/web 각각 DB부터 로드하고 반대 순서도 검사. 역방향 의존 또는 NotesError 생성자 분리로 instanceof가 깨지면 실패.

## 판정과 결함

**조건부 통과** · 2026-12-25 KST, 독립 Codex GPT-6 세션. 시니어 구현 담당 Claude(배정 기준, 실제 세부 모델 미확인), 4단계 §4.17 Codex·§4.20 Claude Opus 5.6. #44 5652b2c와 #45 107c919 모두 MERGED. fetch 후 origin/main=107c919. c76e95e 유지, 39badf3 수정. 미해결 S1 0, S2 1.

| ID | 일시 | 분류 | 재현 | 조치 |
|---|---|---|---|---|
| DEF-038 | 2026-12-25 WP-7B 관문 | 격리 · S1 | 계정 변경 중 OS clear 예외 뒤 같은 입력이 새 계정에 ready | 39badf3 수정. H-ARCH-02·03, 이전 수신·보류 키 차단, 재전달 시 표시·저장 0건 검사 |
| DEF-039 | 2026-12-25 WP-7B 관문 | 중복 · S2 | Android missedShare가 이미 받은 입력을 다시 /capture로 라우팅 | 39badf3 수정. H-ARCH-03, 현재·보류·격리 건 제외, 새 B 수신 검증 |
| DEF-040 | 2026-12-25 WP-7B 관문 | App Group · S2 | expo-sharing 58.0.19 원본 사본에 24시간 만료 보장 없음. 동명 재사용 | WP-8 착수 전 시니어가 수신별 경로·소유 확인과 성공·폐기·만료 정리 계약 확정 및 구현·검증. H-ARCH-02·10, B와 외부 원본 보존 |
| DEF-041 | 2026-12-25 WP-7B 관문 | 문서 · S3 | P25의 ShareIntoFileStore.swift 근거가 설치 버전과 다름 | 관문에서 P25 정정. H-DOC-06, SDK 변경 시 실제 확장 코드 재대조 |

수정 전 incoming 11건 통과. 반례 2건 추가 후 2실패(ready ≠ idle, /capture ≠ 기존 홈 경로), 수정 후 13건 통과. DEF-038은 프로세스 내 방어다. 정리 실패 시 같은 내용의 새 전송과 구분할 수 없어 재전달을 차단한다. 앱 강제 종료 뒤까지 보장하지 않는다. DEF-039는 시작 보충 경로에 한정하며 저장 중복 자체는 기존 잠금이 막았다.

### iOS 사본 수명

- 원본 앱 파일, 확장이 만든 App Group 전달 사본, 앱 cache/share-* 작업본을 구분한다. 외부 원본은 삭제 금지. 작업본은 교체·폐기·실패한 이전 세대에서 정리하고 재시도 중 보존한다. 성공 후 미디어 후처리에 넘긴다.
- 설치한 SDK의 동명 삭제·복사 부분을 추출해 Mac의 격리 폴더와 UserDefaults 임시 suite로 실행했다(`swift probe.swift <임시폴더>`). 목록 키 삭제 후 A 파일이 남고 같은 경로가 B 바이트로 바뀌었다. 실제 공유 확장 실행과 구분한다. 성공·취소·로그아웃만으로 즉시 삭제되거나 24시간 뒤 만료된다는 근거가 없다.
- DEF-040 수용 조건은 수신별 소유권을 증명한 사본만 성공·명시적 폐기·계정 전환 후 정리하고 실패·재시도 중에는 보존하는 것이다. 24시간 만료 누락, 재시작, 동명 교체, 정리 실패도 검사한다. 기존 경로 즉시 삭제는 B 유실 위험 때문에 도입하지 않았다. 확장과 앱 간 경로 계약 변경은 별도 결정이 필요하다.

## 하네스 §5 재실행

1. **계약** · `git log --format=%h 5652b2c^1..HEAD | xargs -n1 git show --stat` 및 diff. 47e5169 인증·설정·전송, 4dd09b9 PWA 검사, 628746e 기록, 2b8aac7 공유·위젯, 31ad737 명세, f60f3e0 경합·위젯, 6299176 기록, 두 merge 및 c76e95e DB 분리. §8·9에 전 파일 허용표는 없어 기능 단위 대조. 서버 변경 없음. v1Client.ts:92–165 ↔ V1Auth.kt:44–47,225, V1SyncModels.kt:173 이하, V1SyncStore.kt:268, V1ObjectStorage.kt:234–254. accessToken·refreshToken·user, applied/conflicts/cursor, nextCursor/hasMore, 업로드·파일 경로 대조. 쿠키·본문 분기, 401, 비401, 파일·ZIP 테스트. 운영 API의 모든 오류 문구·상태 실측은 하지 않았다.
2. **동시성** · session.test.ts:63–130 저장 연타, A 중 B→C, 삭제된 노트·쓰기 실패 후 메모/첨부/파일 0→재시도 각 1, 늦은 A 후처리 0. 별도 임시 Vitest에서 실제 pwa.ts 큐와 syncEngine·v1Client에 모의 전송을 연결했다. 401 후 회전 토큰 저장을 보류하고 syncNow·logout 호출, 해제 뒤 refresh 1회·새 토큰 logout·사용자 null 확인. 동시 독립 HTTP 401 두 건은 미검증.
3. **격리** · authSession 저장소 읽기 실패·재시도·깨진 값·재설치 검사. notes.ts:861 A 연결 후 B 거절, 복원 토큰 주체 불일치 로그아웃. native.ts:62의 같은 로컬 ID 예외는 최초 로그인·타 ID를 허용하지 않았다. 서버 역할·탈퇴·위조 토큰 재시험 미실행. 백업 공유 reject/resolve를 양 OS 모의 포트로 검사해 실패·iOS 완료 즉시 정리, Android 완료 후 다음 정리까지 유지 확인.
4. **스키마** · sqliteDb.ts:24–36 v1의 4개 행 테이블·meta·files PK/NOT NULL 유지. sqliteDb.test.ts 실제 임시 SQLite 생성·재개방·쓰기 실패 검증. 신규 FK·CHECK·서버 마이그레이션 및 역방향 변경 없음.
5. **테스트** · 대상 Vitest skip/only/todo 검색, 수량·저장 잔여·후처리 단언과 아래 변이 대조. 별도 임시 검사에서 native/web 각각 DB 우선·notes 우선 import, 재수출 생성자 동일성·instanceof·code/message/cause 확인. localDb.test.ts는 notes 런타임 역참조를 throw로 차단한다.
6. **문서** · 진행 §4.16~21과 git log 대조. #45 대기 상태와 P25 근거 정정. 설정 계약의 로그인·동기화·ZIP 및 공유 계약의 노트 선택·저장·편집 보류·위젯 진입을 settings/login/capture/entry/+native-intent와 대조. 기기 수용 범위는 아래와 같다.
7. **불변식** · H-ARCH-01·03 저장과 외부 전송 분리·응답 폐기, 02·10 소유자·토큰 분리, 04 오류 형식, 05 설정 화면, 06 플랫폼 파일 분리, 07 초기 Skia 추가 없음, 08 로컬 저장·삭제 필터, 09 분류·콜라주 알고리즘 변경 없음, 11 링크 미리보기 서버 경유, 12 QuickMemo는 열기·포커스만. SSRF 서버 동작·전체 번들 분석·4폭 layout spec과 Q1~Q9·F1~F5 실측은 미검증.

### 실제 변이

app에서 각 행의 가드 하나만 무력화 후 `./node_modules/.bin/vitest run src/<대상>.test.ts` 실행, 매번 종료 1, finally에서 원문 복원. 아래 줄은 최종 소스 및 대응 테스트 시작 위치다.

| 대상 | 변형 | 실패한 단언 |
|---|---|---|
| platform/authSession:44 | 로컬 ID 불일치 조건 false | :27 재설치·타인에서 null 대신 owner |
| features/incoming/native:62 | next 비교 true | :64 최초·타인에서 idle 대신 ready |
| features/incoming/session:156 | 지연 완료 가드 false | :114 after 0 대신 1 |
| features/incoming/session:110 | 이전 입력 차단 false | :153 전환 후 idle 대신 ready |
| data/syncEngine:152 | 갱신 주체 검사 false | :321 null 대신 owner |

## 복구·빌드 증거

- app에서 `./node_modules/.bin/vitest run src/data/{localDb,notes,sqliteDb,exportZip,syncEngine,v1Client}.test.ts src/features/incoming src/platform/authSession.test.ts` 156 통과, `node --test test/api_url_guard.test.js test/quick_memo.test.js` 2 통과, npm run typecheck·lint 종료 0. 별도 임시 Vitest 5건(경합 1·로드 순서 2·공유 백업 2) 통과. 임시 검사는 저장소에 포함하지 않았다.
- `~/Documents/RemoteBuild/desk verify` 종료 0, 소스 239개 확인, Vitest 268·Node 17+1, x86_64 debug APK SHA-256 `86173cfc856aaeabec49b14168146cf32fd592c40f32c75eff7522a32bd6840f`. 설치 후 API 35 홈→더 보기→설정→홈 통과. `~/Documents/RemoteBuild/evidence/20261225-190053/`의 apk.sha256·ui.log·PNG·XML 대조. Gradle 폐기 예정 기능 경고. `desk web` 종료 0, dist/index.html 및 sw.js 57dcc5de2383, precache 62.
- Mac 격리 복사본에서 `npx expo prebuild --platform ios --no-install`, `pod install`, `xcodebuild -workspace DONTCLEANMYDESK.xcworkspace -scheme DONTCLEANMYDESK -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' ARCHS=arm64 CODE_SIGNING_ALLOWED=NO build`(별도 DerivedData) 종료 0. 본 앱·ExpoWidgetsTarget·expo-sharing-extension의 Info.plist와 arm64 실행 파일 확인. Expo CoreModule·CKShareMetadata 및 빌드 스크립트 경고가 남았다.
- 미실행 범위는 실기기, 서명·App Group 권한, 공유 확장·런처 위젯 실제 반복 조작, 대용량·강제 종료, 웹 브라우저·실서버 왕복, 화면 낭독·4폭 회귀다. 선행 세션의 실측을 이번 통과 수에 합산하지 않았다.
- iOS 27.2 임시 iPhone Duo에 simctl install·launch 성공. localhost:8187 Metro 첫 번들 2094개 모듈, SQLite·SecureStore 로드 및 홈 입력창·키보드 안내 화면 캡처. 이번 시작의 Metro 로그 및 앱 로그 검색에서 Require cycle 경고 0건.
