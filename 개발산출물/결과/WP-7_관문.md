# WP-7 관문 리뷰

## 1. 테스트·결과 파일 열기 전 반례 (09:14 KST)

명세 §3과 각 목표·불변식, 화면 핵심 과업에서 도출. 명세 구간 조회 중 §6.5 과거 조작 표 일부도 노출됐다.

- A. 오프라인 빈 DB에서 저장 연타 → 파일 둘째 복사 실패 또는 두 번째 행 쓰기 실패 → 재시작. 반쪽 행·없는 파일 참조·입력 유실이 없어야 한다.
- B. 첨부 9개에서 두 개 선택, 권한 거부·취소, Android 자동 읽기와 iOS 동의 전 읽기, 사용자 썸네일 교체·삭제 뒤 늦은 후처리.
- C. 미지 토큰·줄바꿈·HTML 혼합 본문 무수정 저장, 비 HTTP 링크, 편집 중 노트 삭제·동시 수정, 재생 준비 중 이탈·백그라운드.
- D. 7→8→0 이동·취소, 필터 중 이동·섞기 후 해제, 연속 이동 직후 뒤로가기·계정 교체·저장 거부. 원 배치·마지막 위치·계정 격리 확인.
- E. 큰 글자·좁은 폭에서 목록 마지막 행과 삭제 취소 접근, 웹 경로에 네이티브 모듈·물리 엔진 유입.

## 2. 판정과 범위

**조건부 통과** · S1 0, S2 3(DEF-034 미커밋 수정, DEF-035·036 기한 지정), S3 1(DEF-037 기록). 하네스 §5.1에 따라 관문 변경 게시 가능. 미해결 두 건은 WP-7B-1 착수 전 해소한다. 수정 커밋 없음.

- 2026-12-25 09:13~09:22 KST, macOS, Codex GPT-6 독립 세션. 구현 Claude Opus 5.5·5.6, 웹 후속 Sonnet 5.6, Android 후속 Claude·Codex. 같은 계열이 참여한 부분도 반례와 실제 변이로 대조했다.
- 시작 시 `git status -sb` 깨끗함, `gh auth status` choise-hun 유지, `git pull --ff-only` Already up to date, `cfg` da47e81 최신·desk 링크 29개 정상. `git log --first-parent --oneline -8`로 main=origin/main=978d3e7 확인. #38 제외.
- 검증 임시 경로 `/tmp/wp7gate`. 원본 app에서 npm 검사, 별도 복사본에서 변이·빌드·Playwright·추가 공격 수행. 수정 후 src를 다시 맞춰 `diff -qr` 차이 없음. 로그·캡처는 임시 자료다.

## 3. 하네스 §5 직접 검증

1. **계약** — `for c in cf972dd 05460b1 e9291bd 64a08e0 5aad57d 978d3e7; do git show --stat $c; for s in $(git rev-list $c^1..$c^2); do git show --stat $s; done; done` 25개. #35 저장소·홈·Metro, #36 사진·노트·선택기, #37 편집·미디어, #39 웹 목록 커서, #40 노트·필터 공용화, #41 저장 정책 분리. CI·의존성·아이콘·명세·계획 포함. 명세는 파일별 폐쇄 목록이 없어 §4~7 계약 및 결과의 파일군으로 대조. 서버 라우트·응답 DTO 변경은 해당 없음. `git diff cf972dd^ HEAD -- app/test` 기존 목록 클릭 위치 변경과 케이스 추가, 기존 단언 삭제 없음.
2. **경합·원자성** — A의 SQLite 직렬 변경·INSERT 실패 후 행 0/복사본 0·ROLLBACK 실패 후 재연결은 sqliteDb.test.ts. 임시 복사본에서 device.save가 둘째 파일을 넣은 직후 throw하도록 주입, write_failed와 폴더 0·다시 연 books 0 확인. B의 9+2는 1개 수락·한도 문구, 빈 선택은 0개. notes.test.ts U-25·30·44로 삭제·사용자 썸네일·편집 충돌을 검증. C의 CRLF+미지 토큰+HTML+링크는 분해·재결합 바이트 동일, buildUpdate null, file URL 거부. D는 §4. 원격 보상은 해당 없음(로컬 저장). 네이티브 연타·권한 거부·실제 저장 공간 부족은 재조작하지 못했다.
3. **격리** — 미로그인 로컬 기능이라 만료·위조·탈퇴·서버 401/403/404는 해당 없음. A 첫 저장을 Promise로 막고 둘째를 대기시켜 B 전환 후 해제, 호출은 첫 건뿐. 시작한 요청의 취소나 실제 A/B 서버 왕복까지 증명하지 않는다. `useClipboardSuggest.ts:14-36` iOS에서만 유무 조회, read에서 내용 조회. Android 자동 제안 없음. Expo 58.0.16, expo-clipboard 58.0.3, expo-sqlite 58.0.13, expo-file-system 58.0.10 설치본과 SDK 58 [Clipboard](https://docs.expo.dev/versions/v58.0.0/sdk/clipboard/), [SQLite](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/), [FileSystem](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/) 참조. 권한 팝업 결과는 미검증.
4. **스키마** — `npx vitest run gate.test -t gate` 임시 2건 통과(필터 밖 26건은 npm test에서 실행). 빈 DB 생성 실패·재개와 6개 테이블 PK 1개씩·전체 NOT NULL 확인. 시뮬레이터 DB에 `sqlite3 -readonly <db> 'pragma user_version;pragma integrity_check;select sql from sqlite_master where type="table";'` → 1, ok. books/items/attachments는 id, collageStates는 bookId, meta/files는 key. files의 name·mimeType·bytes·createdAt과 나머지 json 확인. CHECK·FK 및 별도 down 명세 없음. 실패 후 재적용과 정상 재개방 확인. 임시 `npx vitest run src/gate.test.ts` B·C·대기 중 계정 교체 3건 통과.
5. **무결성** — 변경 시험에 `rg 'skip\(|\.only\(|\.todo\(|expect\(true\)|waitForTimeout\('` 일치 없음. SSR 훅은 effect·실제 손동작을 실행하지 않는다. §4 변이와 별도로 직접 검사했다.
6. **문서** — 계획 §WP-7, 진행 §3~6, 결과 1~4, 홈·편집·노트 화면 계약과 Git 대조. PR #41 머지 대기 문구 현행화. §4.12 등 당시 수행 이력 보존. 선행 Android APK 재포장 기록을 정식 빌드로 세지 않았다.
7. **불변식** — CLAUDE.md와 H-ARCH-01 파일 복사/삭제는 BEGIN 전/COMMIT 후, 02·04·11 서버 변경 해당 없음, 03 늦은 저장·재생 해제·후처리 검사, 05 토큰 시험과 화면 검사(DEF-035), 06 공용 훅과 플랫폼 정책 파일 분리·lint, 07 웹 index.html의 runtime·entry와 별도 CollageScene 청크 확인(첫 스크립트에서 Skia·matter-js·CanvasKit 문자열 미검출), 08 소프트 삭제·사용자 썸네일 보호 시험, 09 분류·배치 단위 시험, 10 HTML 텍스트 처리·URL 제한 확인(번들 전체 비밀 탐지는 미실행), 12 식별자·비목표 범위 유지. NFR-08 낭독·감소 동작 실기와 전 컨트롤 대비·크기 실측은 미검증.

## 4. 직접 변이와 결함

`python3 /tmp/wp7gate/mut.py`가 한 번에 한 곳만 바꾸고 `npx vitest run <이름>.test` 실행 뒤 finally에서 원바이트 복원·동일성 단언. 모두 **실제 실패**. 줄 번호는 변경 전 기준이다.

| 가드 | 변이 | 실패 단언 |
| --- | --- | --- |
| sqliteDb.ts:152 | taken.length → false | sqliteDb.test.ts:182 기존 abc 대신 undefined |
| collageWriter.ts:29 | 첫 !allowed() → false | collageWriter.test.ts:70 빈 배열 대신 [1] |
| useNotebookSpread.ts:105 | !filter → true | useNotebookSpread.test.js:83 저장 0회 기대, Android 2·웹/iOS 각 1회 |
| notebookMoveSave.native.ts:5 | 반환값 true 고정 | useNotebookSpread.test.js:62 Android 0ms 1회 기대, 0회 |

복원 후 `npx vitest run sqliteDb.test collageWriter.test useNotebookSpread.test` 38/38. 다음은 별도 반례다.

- **DEF-034 S2 수정** — §7.4. 시작 후 같은 조각의 회전과 updatedAt 변경 → 놓기. 기존 훅:134가 이동 폐기. `npx vitest run useNotebookSpread.test` 3 실패·7 통과 → 10 통과. useNotebookSpread.ts:133~139에서 itemId·활성·보유 조건 유지, updatedAt 동일성 대신 placedAt으로 재배치 구분. 현재 회전 보존, 좌표·z·시각 갱신. useNotebookSpread.test.js:24~30·86~104에 입력 시각 지정, 3플랫폼 저장 1회 및 재배치·소멸 시 0회 추가. 시각이 같은 재배치까지 식별하는 고유 세대 키는 없다. 실제 네트워크 동기화는 미검증.
- **DEF-035 S2 미해결** — §3 I-6. iPhone Duo에서 `simctl ui <id> content_size accessibility-extra-extra-extra-large` 후 재기동. 안내가 ‘아이디어를 적’에서 잘리고 키보드가 저장 하단을 덮는다. 기본 large 재기동은 정상. 임시본 TypingDock.tsx:214의 lineHeight 제거만으로 말줄임과 겹침 지속, 해당 실험 폐기. WP-7B-1 착수 전 입력창 높이와 키보드 회피를 함께 검증. 캡처 after.png·restart.png.
- **DEF-036 S2 미해결** — docs/requirements.md:248 FR-COL-07은 300ms 안에 저장. §7.5와 기존 테스트는 웹·iOS 300ms 지연 유지. 임시 `npx vitest run gateDelay.test`에서 이동 직전 save를 1ms 후 완료하는 Promise로 설정하고 300ms 전진 뒤 완료 여부 단언. 웹·iOS false, Android true(2 실패·11 통과). 호출 시한과 완료 시한이 다르며 실제 DB 시간은 미측정. 정책 변경 없이 WP-7B-1 착수 전 계약 정합화·DB 완료 검증을 시니어에 인계.
- **DEF-037 S3 기록** — §7.5의 추가 취소 직후 빈 자리. collageAlgo.ts:223~257의 새 항목 배치와 일반 재개방에서 밀려난 항목을 복원하지 않는 경로 확인. 이번 실기 재현 없음. 기존 정책 유지.

## 5. 실행 증거와 한계

- app에서 `npm test` 수정 전 225+15, 수정 후 229+15 통과. `npm run lint`, `npm run typecheck` 전후 종료 0. `npm run export:web` 최종 sw f7c58b8368a7, `npx expo export --platform android --output-dir ../android2` 및 ios/ios2 Hermes 4,927,377·4,945,516 bytes 확인.
- `NODE_PATH=~/code/doloop/node_modules WP2_BASE_URL=http://127.0.0.1:18973 LAYOUT_STRICT=1 LAYOUT_SHOTS=1 ~/code/doloop/node_modules/.bin/playwright test test/e2e/layout/{home,book-sheet,capture,memo-editor,memo-filter,notebook-view,collage-book,wp5r-2}.spec.js --workers=3 --max-failures=3` 198/198. 최종 웹 export 뒤 notebook-view·collage-book 재실행 37/37. 서버 전체 회귀 아님.
- 웹 207장 중 홈 5건·빈 상태, 편집, 펼침·목록을 390/768/1150/1280 및 390 다크로 축소 대조(grid.jpg·empty.jpg). Q1~Q8 네 폭 모두 주 행동·여백·기준선·위계·빈 화면·열 순서·강조색·카드 형태에서 뚜렷한 이탈 없음. Q9 390 다크 경계 구분 가능, 나머지 다크는 수동 판정 보류. 네이티브 4폭·시안 대조·사용자 Q10~13 판정으로 대체하지 않는다.
- 외장 /Volumes/External 없음. Android SDK·AVD 링크 단절 → 정식 APK·에뮬레이터 미실행. 기본 simctl은 Cannot allocate memory. 임시 복사본에서 `npx expo prebuild --platform ios --no-install`, `pod install`, `xcodebuild -workspace DONTCLEANMYDESK.xcworkspace -scheme DONTCLEANMYDESK -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/wp7gate/dd ARCHS=arm64 ONLY_ACTIVE_ARCH=YES CODE_SIGNING_ALLOWED=NO` 성공. 첫 기동 No script URL → `npx expo export:embed --platform ios --entry-file node_modules/expo-router/entry.js --dev false --bundle-output <app>/main.jsbundle --assets-dest <app>`로 최종 JS 포함 후 재설치. `xcrun simctl --set /tmp/wp7gate/dev` create·boot·install·launch·ui·io screenshot·terminate·재기동·shutdown. iOS 27.2 홈·글자·DB 확인, 없는 노트 딥링크는 OS 확인창까지만. 손 조작·끌기·낭독기·실기기·서명 IPA·실기 7/8 경계·실제 백그라운드 재생 해제 미검증. PR 게시·CI·배포 없음.

## 6. 주니어 4단계 — 회귀와 PR #42 (2026-12-25 / mac / Claude Sonnet 5.6)

- 브랜치 `step/WP-7-gate`(기준 main `978d3e7`). 제품·문서 커밋을 나눠 push했고 [PR #42](https://github.com/choise-hun/dontcleanmydesk/pull/42)를 main 대상으로 열었다. §2의 “수정 커밋 없음”과 §5의 “PR 게시·CI 없음”은 관문 세션 시점 기록이다.
- 전체 회귀: `npm run typecheck`·`npm run lint`·`npm test` 통과(Vitest 229건, Node 15건). `./gradlew test installDist --rerun-tasks` 32건 통과. 웹 layout spec 11개 `playwright test --workers=3 --grep-invert 'W1-04|W1-07'` 237건 통과. gzip 정적 서버 18763, 임시 H2 API 18787 사용. `example.spec.js`는 양식이라 제외.
- 성능: `--workers=1 --grep 'W1-04|W1-07'` 첫 실행은 W1-07 통과(10·15개 60fps, p95 16.8ms), W1-04 실패(warm 8,541ms). 임시 서버가 캐시 헤더를 보내지 않았고 이 계측은 서비스 워커를 차단한다. 단언 변경 없이 헤더를 추가해 W1-04만 재실행, 통과(홈 gzip 366,236B, Skia 없음, cold 8,616ms, warm 209ms).
- `expo export --platform ios --platform android` Hermes 번들 생성. `export:web` 상당 명령 뒤 `docker compose up -d --build web`, `localhost:8081`에서 1280×900으로 노트 생성 → 메모 작성 → 조각 끌기 → 새로고침. 위치 유지(x 동일, y는 저장 알림 바가 사라져 노트 높이가 늘어난 만큼 비례 이동), 페이지 오류 0. 확인용 노트 ‘관문 확인’은 로컬 브라우저 임시 프로필에만 있다.
- CI: 커밋 `ff613055ed922cedf9ee4d895e5a3e1a20e65043`에서 감지·app·`CI ok` 성공, server job은 경로 조건으로 생략. [CI](https://github.com/choise-hun/dontcleanmydesk/actions/runs/51694180463)
- 리뷰: `bash ~/config/bin/pr-wait.sh 42` 종료 0. Codex 코드 리뷰 `has_any_findings=false`, 미해결 스레드·리뷰 본문 0건. 보안 리뷰는 결과 없음. 수정할 지적 0건.
- 미실행: 실기기, iOS 시뮬레이터 재조작, Android 에뮬레이터·정식 APK/IPA, 낭독기, 실제 동기화 중 끌기, 저장 완료 시간 계측.
