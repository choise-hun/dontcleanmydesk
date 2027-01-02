# 진행 — WP-7R 리소 진 개편

- 2026-12-25 19:54 KST · 사용자 채팅 6개 응답으로 1단계 계약·불변식·배정 승인 완료. 당시에는 로컬 명세만 보완했다. 당시 승인은 R-1~3에 한한다. R-4는 2026-12-30 A~D 승인 완료(§12).
- 기준 [상용 서비스 계획](../계획/상용_서비스_계획.md) · [세부 명세](명세/WP-7R_구현명세.md) · [영향 목록](명세/WP-7R_영향목록.md)
- 명세 §1·§3~6을 따른다. WP-7B 실기기 잔여 조건을 승계하고 WP-8 전에 진행한다.

## 1. Step과 증거

| Step | 담당·근거 | 다음 수용 증거 | 상태 |
| --- | --- | --- | --- |
| WP-7R-1 홈·빠른 작성·공통 토큰 | 시니어 · 네이티브 외관 전파와 초안 유지 | 홈·실제 저장·키보드·셸·다크·미지 표지 무손실 편집 | PR #48 머지 ([결과](결과/WP-7R-1_홈_빠른작성.md)) |
| WP-7R-2 노트 생성·표지 편집 | 시니어 · 영속 값과 구버전 호환 | 새 표지·기존 이미지·동기화·복원 왕복 | PR #49 머지 ([결과](결과/WP-7R-2_노트_생성_표지_편집.md)). 당시 §3.1 미충족 보류 → §12.9 R-2 수용 확정(일반 신규 표지 OFF 유지) |
| WP-7R-3 펼침·상세·나머지 디자인 통일 | 시니어 · 좌표·노출·미디어·필터 | 흑백→원색·이동·목록·전 화면 대조 | PR #50 머지(`0122306`), 독립 관문 조건부 통과(§10) ([결과](결과/WP-7R-3_펼침_상세_디자인통일.md)) |
| WP-7R-4 새 표지 쓰기 | 시니어 · §12의 4a~4c | [계약·증거 V1~9](명세/WP-7R-4_구현명세.md) | 4a~4c 머지 완료(PR #58~#60, `main` `e0b7eac`). 독립 관문 **조건부 통과**(§12.4), `DEF-044`~`DEF-048` 수정분 PR #61 머지. 수용 실증 PR #63·D3 한국어 낭독 PR #64 머지 및 R4/R5 수용 확정(§12.5~12.9, [결과 §5~8](결과/WP-7R-4_새표지쓰기.md)) |
| WP-7R 관문 | 독립 적대적 리뷰 | 회귀·실기·시각 차이·미확인·결함 판정 | R-3 범위 조건부 통과(§10). R1~R3 기존 통과 및 R4 두 항목 사용자 확인으로 R5에 따라 R-2 수용 확정(§12.9). 일반 신규 표지 OFF 유지 |

각 중간 Step마다 시니어 타깃 검증 후 주니어 4단계에서 전체 회귀와 승인된 Git 게시·CI·리뷰를 맡는다. 1단계에서는 구현·게시·배포를 제외했다. R-4의 전체 회귀는 4c 마감에서만 실행한다.

## 2. 사전 검토 당시 기록(5652b2c)

- 5652b2c에서 첨부 HTML 642행과 웹·앱·서버 DTO·기존 검사·중앙 규칙을 읽고 48파일 7,840행을 정적 집계했다. 이 수치는 수정 행 수가 아니다.
- 신규 명세·영향 목록·진행과 계획·인수인계만 변경했다. 기존 WP-7B-2 미커밋 변경을 보존했다. 앱 빌드·테스트·렌더링 및 시안과의 기기별 일치 검증은 미실행이다.
- 착수 전 중앙 규칙의 기존 미커밋 변경 재확인, 원본 해시 확인, WP-7B-2 병합 후 범위 재산정. 순백 예외·네이티브 다크·최근 표시 수명·번호 정책·표지 값 호환성은 승인 없이 확정하지 않는다.

## 3. 1단계 결정과 근거

- gh pr view 47에서 main 대상 MERGED(2026-12-25 19:50:13 KST) 확인. git switch main 후 git pull --ff-only로 7a183d8 → 5940045. 열린 PR 없음. 인수인계 메모의 머지 대기는 이 확인으로 해소됐다.
- 전환 전후 WP-7R 문서 3개·계획 파일과 중앙 config diff 해시 일치. 이후 진행·구현명세·영향목록만 미커밋 보완. 계획과 중앙 설정은 그대로 둔다. 시안 SHA-256 일치, 공유·위젯 포함 50파일 8,047행 재집계. 코드·빌드·테스트·렌더링·게시·배포 미실행.
- **표지** · zine-1 백지 기본, zine-2 콘크리트, zine-3 슬레이트, zine-4 먹. 기존 16종·이미지 유지. 읽기 우선. 구버전 덮어쓰기 차단과 동기화·복원 확인 전 신규 쓰기 금지. 최소 버전 강제 방식은 미확인이고 서버 계약 변경은 승인 범위 밖이다.
- **표현·모드** · #FFFFFF는 백지 표지와 배지 글자 두 토큰만 허용. 홈 격자·가로 제목, 띠지·우측 탭 제거, 직각 종이·버튼, 잉크 주 행동과 코발트 최근 배지, 제호·번호 전용 크기, 최소 12px·터치 44 이상. 네이티브 OS 자동 전환, 새 설정 없음. 후속 구현에서 디자인 문서·화면 계약·검사 동시 반영.
- **표시 정보** · 세션 내 마지막 일반 노트 한 권. No.는 생성순으로 삭제·복원 시 재계산, p.는 소속 노트 전체 순번, fig.는 펼침 순번.
- **순서** · 세 중간 Step 모두 시니어 0단계 → 주니어 4단계. WP-7B 조건부 통과와 [DEF-040 잔여 검증](결과/WP-7B-3_공유_사본.md) 승계. 실기 통과로 처리하지 않는다. R-3 후 독립 관문.

## 4. WP-7R-1 시니어 0단계 · 2026-12-25 Mac

- 사용자 승인 범위는 §3~7의 R-1. `git status -sb`, `gh pr view 47`, `gh pr list`, `git rev-parse HEAD origin/main`, `git ls-remote origin refs/heads/main` 대조. #47 MERGED, 열린 PR 없음. main·origin/main·서버 main 모두 594004508de081adeb388abb277f749739d62bb9. 동기화 작업 불필요. staging·브랜치 생성·게시·CI 대기·머지·배포·결과 파일 작성·전체 회귀 없음.
- 선행 미커밋 `계획/상용_서비스_계획.md`, `개발산출물/명세/WP-7R_{구현명세,영향목록}.md` 원문 보존. 기존 진행 파일 §1~3은 상태만 현행화. 중앙 설정의 기존 AGENTS·CLAUDE·하네스 등 변경 보존. 앱 PR에 중앙 저장소나 기존 사용자 변경을 일괄 포함하지 않는다.
- 읽은 규칙과 근거 — 루트와 app의 AGENTS.md, CLAUDE.md 불변식, DESIGN.md, .team_docs의 협업_시니어주니어·프롬프트_템플릿_4단계 §0/4·문서_운영 §2/4~6·프론트_정렬규격·하네스_엔지니어링_규칙 H-ARCH-05, rules의 frontend-design·frontend-layout·frontend-state·frontend-ux·ux-standards·ui-preview·testing-security·backend-kotlin 관련 절. 인수인계, 계획 WP-7R, 양 요구사항·상세명세·영향목록 및 아래 다섯 화면 계약과 코드 대조. 원안 `~/Downloads/DON'T CLEAN MY DESK 시안.html` SHA-256 `5f7904b632b12104cb2fc0b3182c340c460c84aaec6549715b755c7e33289c41`.
- 한 여정에서 웹·앱 토큰, 소비 화면, 표지 읽기, 검사와 요구사항이 동시에 바뀌므로 한 중간 step으로 유지했다. R-2 선택기·새 기본값·쓰기, R-3 펼침/목차 개편·사진 흑백 처리 제외. DB·동기화·API·오류·권한·라우트 변경 없음.

### 4.1 변경 파일과 의미·로직·문구

desk 작업 트리 69개 경로(기존 진행 파일 포함). 아래 목록은 Git 명령의 인자 목록이 아니다.

```text
app/app.json
app/assets/fonts/InstrumentSerif.ttf
app/assets/fonts/NotoSerifKR.ttf
app/assets/fonts/Pretendard-LICENSE.txt
app/assets/fonts/Pretendard.ttf
app/assets/fonts/instrumentserif-OFL.txt
app/assets/fonts/notoserifkr-OFL.txt
app/package-lock.json
app/package.json
app/public/fonts/InstrumentSerif.woff2
app/public/fonts/NotoSerifKR.woff2
app/public/fonts/Pretendard-LICENSE.txt
app/public/fonts/Pretendard.woff2
app/public/fonts/instrumentserif-OFL.txt
app/public/fonts/notoserifkr-OFL.txt
app/public/manifest.webmanifest
app/scripts/build-sw.mjs
app/src/app/_layout.tsx
app/src/app/book/[id].tsx
app/src/app/book/[id].web.tsx
app/src/app/capture.tsx
app/src/app/index.tsx
app/src/app/index.web.tsx
app/src/app/login.tsx
app/src/app/settings.tsx
app/src/features/books/BookSheet.tsx
app/src/features/books/BookSheet.web.tsx
app/src/features/books/CoverFace.tsx
app/src/features/books/books.module.css
app/src/features/books/cover.ts
app/src/features/capture/TypingDock.tsx
app/src/features/capture/TypingDock.web.tsx
app/src/features/collage/NotebookSpread2D.tsx
app/src/features/collage/collage2d.module.css
app/src/features/editor/EditorBlocks.tsx
app/src/features/editor/MemoEditor.tsx
app/src/features/filter/MemoFilterBar.tsx
app/src/features/home/AllMemos.tsx
app/src/features/home/home.module.css
app/src/features/home/recent.ts
app/src/features/home/zine.test.ts
app/src/features/home/zine.ts
app/src/features/settings/SettingsScreen.tsx
app/src/styles/tokens.css
app/src/styles/tokens.test.ts
app/src/styles/tokens.ts
app/src/styles/useLocalFonts.ts
app/src/styles/useLocalFonts.web.ts
app/src/styles/usePalette.ts
app/src/ui/BottomSheet.tsx
app/src/ui/IconButton.tsx
app/src/ui/MenuRow.tsx
app/src/ui/PressBox.tsx
app/src/ui/useUndoNotice.tsx
app/src/widgets/QuickMemo.android.tsx
app/src/widgets/QuickMemo.ios.tsx
app/test/design_rules.test.js
app/test/e2e/layout/book-sheet.spec.js
app/test/e2e/layout/home.spec.js
app/test/quick_memo.test.js
docs/requirements.md
개발산출물/명세/화면계약_앱_공유_위젯.md
개발산출물/명세/화면계약_앱_노트.md
개발산출물/명세/화면계약_앱_메모편집.md
개발산출물/명세/화면계약_앱_설정.md
개발산출물/명세/화면계약_앱_홈.md
개발산출물/인수인계_메모.md
개발산출물/진행_WP-7R.md
계획/요구사항_정의서.md
```

- `~/config/dontcleanmydesk/` 별도 5개 — DESIGN.md §1~5·7(§6 오답 이력 보존), docs/rules/frontend-design.md, 개발산출물/프론트_정렬규격.md, CLAUDE.md 불변식 4, 계획/하네스_엔지니어링_규칙.md H-ARCH-05. 쿨 라이트·주황·고정 비율·곡면 규칙을 리소 진 양 모드·잉크 행동·최근 한 권 코발트·직각·제호/번호 역할로 바꾸고 순백 2용도만 허용. 좌측 띠·과잉 3D 금지 유지. 기존 변경과 분리해 취급한다.
- 요구사항 2개는 S-01과 입력·테마·표지·성능 기준을 정렬하고 구 계획을 구분했다. 홈·노트·메모편집·설정·공유/위젯 계약에는 R-1 동선, 문구, 예외, 배치·낭독 식별자와 후속 경계를 명시했다. 인수인계와 이 파일은 #47 머지·증거·다음 담당 갱신.
- app.json·package/lock·manifest·build-sw — automatic, 아이콘 바탕 및 PWA theme/background #E7E8E9, expo-font 58.0.9·expo-system-ui 58.0.6, 로컬 woff2 선캐시. 아이콘 이미지·공유 대상 유지. Pretendard 1.3.9 Variable(npm), Instrument Serif Regular와 Noto Serif KR 가변(Google Fonts ofl), 각 OFL 1.1 동봉. Noto 700~900, U+0000–00FF/1100–11FF/2000–206F/3000–318F/AC00–D7A3 부분집합, fonttools 4.69.1. TTF 22,605,620 B, woff2 4,813,372 B. 웹 swap, 앱 로딩 중/실패 시 시스템 글꼴로 입력 가능.
- tokens.css/ts·useLocalFonts 양쪽·usePalette·_layout.tsx:26–37,63–76 — §4 배경/종이/본문/보조/선/모눈/오류/그림자/기존 8색·새 4색, 0 곡률, 3px 윤곽, 잉크 주 행동. OS 및 명시 다크 CSS, 네이티브 OS 구독·상태 표시줄·내비게이션·폰트 준비별 스타일 캐시. iOS 기존 입력에는 DynamicColorIOS. 별도 설정이나 테마 저장 없음.
- index 양쪽·home.module.css·zine.ts:7–34 — 상단 +와 빈 책장 안내, 가로 끌기·띠지를 대체. ‘편집부 // 연도 계절’, ‘권 · 조각’, 두 줄 “Don't clean / my desk”, NOTES, 3:4 격자, ‘+ 새 호’·‘노트 만들기’, 편집 ⋯. 기본 책상 제외. 진열과 별도로 생성시각→ID 순 No.01, 메모는 소속 전체 p.001, 삭제·이동·복원 시 재계산. ‘조각 · 무지/모눈/줄 · 월.일’은 마지막 생성 메모 또는 노트 생성일 기준. RECENT·목차 4행과 초과 시 ‘전체 보기 (N) →’, 행 편집·저장 후 목차 스크롤·되돌리기 유지.
- recent.ts:19–47, book/[id].tsx:208·web:321 — 준비된 일반 노트에 포커스가 온 경우에만 ‘최근에 열었음’ 표시·낭독. 세션 메모리 한 권, 삭제·계정 변경·새로고침 시 비우고 복구만으로 부활하지 않음. 계정/현재 목록 재확인. 표시를 위해 저장·동기화하지 않는다.
- cover.ts·books.module.css·CoverFace.tsx·BookSheet 양쪽 — zine-1~4 백지/콘크리트/슬레이트/먹 읽기·칩·미리보기, 기존 16종과 이미지 위 가독성 보강, 로드 실패 시 대체 표시. 웹 CoverArtwork 분리. 앱 내부 표지의 count MEMOS 대신 issue·caption·recent·wide로 표시, small은 기존 선택기. BookSheet.tsx:65–92, web:95–141에서 변경 의사와 실제 값 차이를 구분. 미변경 coverPreset·themeId 생략, 기존 이미지 유지/제거/교체 구분. notes.ts:558–563,1553–1556,1578–1589의 검증·생성 정책 그대로. 새 ID는 테스트용 IndexedDB에서만 주입.
- TypingDock 양쪽 — ‘책상 위’ 또는 ‘투고처 No.N · 이름’, 홈 ‘떠오른 걸 바로 적기’, 노트 ‘이름에 적기’, ‘저장’→‘넣기’. 고정 도크·760 상한, 칩·첨부 메뉴·키보드·붙여넣기·드롭·IME 가드 보존. 공유 저장 문구 유지.
- capture·login·settings·SettingsScreen·MemoFilterBar·AllMemos·EditorBlocks·MemoEditor·NotebookSpread2D·collage2d·BottomSheet·IconButton·MenuRow·PressBox·useUndoNotice — 공통 색/본문/입력/선·버튼, 속지 grid 전용 색, iOS 전체 화면 모달 3곳 overFullScreen으로 외관 반영. 공유 사본·필터·좌표·첨부 처리 그대로. QuickMemo 양쪽은 고정 종이/잉크 쌍, ‘＋ 메모 쓰기’와 compose=1 유지.
- 검사 — 디자인 DR-2/3/5/6/8 허용·거부, 양 모드 토큰 동등성·대비, 위젯 색, 번호·이동·삭제, 홈 열 수와 초안, 실제 브라우저 표지/이미지 보존 및 배지 수명, 긴 제목·대체 서체 추가. 진행·인수인계 외 결과 파일은 주니어 담당.

### 4.2 배치 약속과 검증 증거

증거 기준 경로는 이 Mac의 `/tmp/r1desk/`다. 임시 경로여서 다른 PC에서는 재생성해야 한다. 기기 화면·XML은 로컬 확인용이다. 결과 파일이나 PR에 사용자 데이터를 올리지 않는다.

1. 홈·노트 계약과 영향목록의 동적 선택자 대조. homeHead/notesHead/recentHead 중앙, covers-{행} 위·아래, recentRow-/allRow- 뒤에 ID, destinations/dockFoot 중앙 약속. #notesStrip > ul > li[data-book-id] > button[data-book-id]와 별도 #homeAddNbBtn, #memoList·#allMemoList·#typingForm 유지. 기존 빌드에서 home.spec의 R1을 먼저 실행해 #notesStrip ul 없음으로 실패(`red.log`, `red/*/home.png`).
2. 첫 원격 웹에서 입력 최소 높이 98→56, 단독 칩 정렬 그룹 오류를 확인하고 98 복구·복수 칩에만 그룹 지정. 둘째 빌드 122건 통과. 40자+배지 1150에서 scrollHeight가 5px 초과(`longred.log`), 글꼴 차단 시 320에서 No.04 배지 하단 428.875 > 표지 357.594(`fontred.log`)를 추가 재현했다. 번호 줄높이 .9, 숫자 0 폭 .46em 조정과 긴 번호 축소를 적용했다.
3. app에서 `npm run typecheck`, `npm run lint`, `npx vitest run src/styles/tokens.test.ts src/data/{notes,capture}.test.ts src/features/{home/zine,filter/memoFilter,capture/inputMetrics,incoming/session}.test.ts` 7파일 108건, `node --test test/{design_rules,build_sw,quick_memo}.test.js` 15건 통과. 로그 type·lint·unit·design. 4.5:1 하한은 양 모드 본문/보조/주 행동/배지/표지 4색 쌍을 수치로 확인했다.
4. 웹 — `~/Documents/RemoteBuild/desk web` exit 0, 소스 261개 확인. 원격 export를 dist/로 복사해 index.html·manifest·로컬 폰트 및 sw.js BUILD_ID=c9fcb8db2d1d(67개, woff2 세 개 포함) 확인. app에서 `bash /tmp/r1desk/pw third home.spec book-sheet.spec capture.spec memo-filter.spec pwa.spec`(Playwright 3 workers, LAYOUT_SHOTS=1, 127.0.0.1:18748) 125/125 통과. web.log·third.log·matrix3.log 참조. 추가한 긴 제목·대체 글꼴·이미지 해시 사례, 오프라인 재방문과 구 SW→대기→탭 종료→활성화 포함.
5. iOS — Mac의 격리 사본에서 `npx expo prebuild -p ios --no-install`, `pod install`, Expo SDK 58 버전 정렬 후 `pod update ExpoFont ExpoSystemUI --no-repo-update`, `bash /tmp/r1desk/ios`(app 기준 xcodebuild workspace/scheme DONTCLEANMYDESK Debug, arm64, CODE_SIGNING_ALLOWED=NO) 성공. `dd/Build/Products/Debug-iphonesimulator/DONTCLEANMYDESK.app` arm64 실행 파일과 PlugIns의 ExpoWidgetsTarget.appex·expo-sharing-extension.appex 확인. simctl install, iPhone Duo iOS 27.2 DeskR1, Metro 18752. 독립 XCUITest `harness/run` 2경로 성공(`probe6.log`·`probe.log`, `ios6/`·`ios7/`). 홈/생성/노트/노트 안 작성 × 양 모드, 키보드 R1 입력→외관 전환→값 확인→넣기, 설정 왕복, 노트 생성·복귀·최근 행 편집·compose=1 키보드 확인. 이후 src 차이는 웹 전용 index.web.tsx와 CSS 및 tokens.test.ts뿐이다.
6. Android — `~/Documents/RemoteBuild/desk android` exit 0. 최종 Gradle 13m52s, 376 tasks, apksigner 검증 후 전용 emulator-5564에 x86_64 debug 설치. `~/Documents/RemoteBuild/evidence/20261225-211045/`의 android.log·ui.log·PNG와 XML 대조, home→more→menu→settings→back→return PASS(pid 1695). inputs.json 261개와 최종 트리의 차이는 웹 전용 index.web.tsx·home.module.css와 tokens.test.ts·book-sheet.spec.js뿐이다. `~/Documents/RemoteBuild/desk apk`로 받은 `~/Documents/RemoteBuild/artifacts/20261225-211059/desk-debug.apk` unzip -tq 정상, 빌드/다운로드/설치 base.apk SHA-256 모두 3641b08ac1cf1a25bbc3cb09de9dc86950f2ebcec0c42e167679b158c3c84944. 자동 검사 종료 후 droid.py로 compose=1 VIEW 진입·입력 포커스·소프트 키보드·R1Winter 초안의 외관 전환 전후 값·저장 직후 최근 행을 확인했다. 홈·생성·노트·노트 안 작성 양 모드 8장, 실제 노트 생성·열기·뒤로·최근 낭독 레이블 확인 후 야간 모드를 원래 no로 복귀했다(droid.log 및 droid/ PNG·XML). 전용 에뮬레이터에 합성 R1Winter 노트와 메모가 남는다. Mac 임시 서버와 DeskR1은 검증 후 종료했다. 화면 모음 review.html은 이미지 64개 디코딩을 확인했다.

**수정·경고 기록** — 첫 iOS 시도에서 expo-font 58.0.12와 ExpoModulesCore 심볼 불일치로 DYLD 종료, SDK 동봉 버전으로 맞춰 해결. 기존 시뮬레이터의 외관 전환 실패는 통과에서 제외하고 새 전용 기기에서 검증했다. 기존 입력색 유지와 전체 화면 편집 배경 미전환은 값 단언만으로 놓쳐 캡처로 확인 후 각각 수정했다. iOS 시뮬레이터 최초 부팅 Data Migration Failed 뒤 재부팅 확인, Xcode Expo CoreModule/시뮬레이터 접근성 번들 경고, Android 의존성 deprecated 경고, Playwright NO_COLOR 경고 있음. npm 설치 시 의존성 경고 20건(moderate 14, high 4, critical 2) 보고. 기원·영향도 미판정, 일괄 audit fix 미실행.

### 4.3 화면 대조와 흐름

원안은 네트워크를 막고 동일 로컬 서체로도 렌더링했다. `refwidth-{m,d}{light,dark}{home,form,open}.png`와 동일 폭 구현 `aligned/`, 좌 원안·우 구현 `pairs/`를 대조한다. 390×844와 1280×800은 시안 크기, 나머지 폭은 반응형 계약 기준이다. `shots/`는 320·390·768·1150·1280 × light/dark × home/form/open/compose 총 40장이다. 생성/펼침은 R-1 공통 스타일과 기존 기능만 확인한다. 아래는 관찰 기록이며 Q1~Q13 최종 판정은 사용자에게 남긴다.

| 요소 | 시안 | 구현 | 일치 여부·이유 |
| --- | --- | --- | --- |
| 헤더·제호 | 편집부, 계절·수량, 두 줄 | 실계수·두 줄 60/118, 더 보기 | 메뉴는 설정·기존 기능 진입을 위해 유지 |
| 표지 | 3:4 가로 제목과 큰 No., 상단 배지 | 19px 두 줄, 76/96 번호, 배지는 정보 아래, 별도 ⋯ | 배지와 제목 겹침 방지, 정보성 번호는 고대비. No. 접두 32, 웹 3자리 이상 32, 앱은 한 줄 자동 맞춤. 이 위치·보조 크기는 구현 선택 |
| 격자·목차 | 모바일 2열, 데스크톱 4열과 오른쪽 목차 | 320/390 2열·12, 768 3열, 1150/1280 4열·18과 우측 340, 최대 폭 1160 | 최근 4행, 초과 시 검색 가능한 전체 보기. 마지막 행은 내부 스크롤 |
| 빠른 작성 | 하단 칩, 입력, 미디어와 넣기 | 하단 고정, 종이클립 메뉴, 노트 안 + 시트 | 복수 첨부·실제 소스 경로와 Enter 개행 유지. 시안 Enter 저장 안내 제외 |
| 생성·펼침 | 인쇄·새 표지, 흑백 사진·펼침 | 기존 생성·속지·원색 자료와 노트 기능 | R-2·3까지 보류. 원본·저장 좌표를 변환하지 않음 |

- Q1~4·6 — 320/390은 제호→NOTES→목차, 768은 3열 아래 목차, 1150/1280은 두 제목이 나란하고 목차와 격자 분리. 320에서 칩은 가로로 더 보이고 글 긴 표지는 두 줄 말줄임, 접근성 이름은 전체. 동적 이름 길이와 배지에 따라 번호 시작선 차이가 있다. 웹 768 간격 18, 앱 768 간격 12. 앱 좁은 폭 글자 배율 1.5 초과 시 한 열로 재배치한다.
- Q5·7~9 — 0권은 새 호, 0행은 입력 안내. 잉크 기본 행동과 배지·테두리·문구를 분리했다. 표지/사진 원색과 오류 색 유지, 직각·어긋난 윤곽. 양 모드 키보드와 시트·편집기 이미지 대조. 고정 도크가 첫 화면의 아래 행을 일부 가리므로 스크롤해서 접근한다.
- Q10~13·F1~5 — 위 표와 흐름이 근거다. 처음 온 사용자 5초 관찰은 하지 않았다. 웹 입력칸→넣기 2회, 가장 최근 행→편집 1회, 전체 보기→필터 2회, 새 호→이름→만들기 3회, 표지→+ 2회. 설정은 ⋯ 안. 저장 직후 행/되돌리기, 시트 Esc, 삭제 후 복구, 열기 실패 재시도, quota 초안·칩 유지, 권한 없는 클립보드 생략, 키보드 이동·44px 배치·조합 중 단축키 거부·연타·저장 중 추가 입력 확인. reducedMotion=reduce로 화면 수집, 모든 애니메이션 시간 검증은 아님.
- 보존 증거 — 웹에서 zine 4종·미지 값·null과 미지/빈 속지를 심어 이름만 편집한 뒤 직접 읽었다. 사용자 이미지 포함 시 모드 변경·취소 전후 책 행 전체 동일, 이름 변경·재진입 뒤 같은 ID·이미지 URI·SHA-256·zine-3·null 유지. 최근 한 권, 전환·삭제·복구·새로고침 검사 포함. 동기화 송수신이나 ZIP 복원 증거로 간주하지 않는다.

**성능 표본** — Chromium 134.0.6998.35, 기존 로컬 app/dist와 이번 원격 export를 동일 조건에서 각각 측정했다. 기존 dist는 이 세션에서 다시 빌드한 main이 아니다. `node perf.cjs`(perf4, 390×844·SW 차단) 초기 요청 JS 개별 gzip 합 21개 368,952 B → 23개 372,095 B, Skia·CanvasKit·matter.js 검색 일치 없음. 비어 있는 홈에서 직접 요청한 Pretendard·Instrument Serif 2,085,848 B, SW 선캐시까지 합치면 폰트 4,813,372 B. 저장 클릭→새 행 DOM 삽입 5회 1.2~2.3 → 1.2~2.8 ms. 물리 화면 표시 지연은 별도다. `node four.cjs`(four2.log, 1280×900, SW 차단, 로컬 gzip·HTTP 캐시, CDP 50 ms 4/1 Mbit/s) 실제 S-03 텍스트 1개 직접 탐색→첫 조각 표시 cold/warm 1597/101 → 1580/104 ms. 새 글꼴 준비까지 cold 5612 ms. 대용량·실제 통신망·실기 일반화 불가.

### 4.4 남은 범위

- 사용자 시각 판정과 실제 로컬 조작, 실기기 서명·설치·실물 위젯 배치/탭과 OS 색조, VoiceOver/TalkBack, 실기 한글 조합·회전·큰 글자 전 범위, 네이티브 공유 원본·대용량/권한 거절 및 WP-7B 조건부 통과·DEF-040 잔여 실기(T1/T9·200MB 등)는 미확인이다. 에뮬레이터·시뮬레이터와 딥 링크 증거로 대체하지 않는다.
- 두 기기 pull→재편집·재동기화, 구버전/오프라인 대기 쓰기 차단·계정 A↔B, ZIP 원본/내보내기, 전체 첨부·대기열 비교, 모든 표지·속지 조합·실제 장문/오류 조합, 회전·재실행 좌표 왕복 미검증. R-2 새 ID 쓰기 차단 유지. R-3·운영·전체 회귀·PR·CI·독립 관문 미실행.
- 중앙 config는 별도 변경으로 남긴다. 계획의 기존 ‘구현 전’ 문구는 사용자 변경 보존을 위해 이번에 수정하지 않았다. 최신 단계는 이 진행 파일이다.

## 5. 이전 인계(R-1, #48 머지로 종료)

```text
4단계 — 주니어 Gemini: 문서·PR/CI 마무리 (중간 step 끝이면 전체 회귀 포함) 템플릿을 사용한다.
이번 목표: WP-7R-1 최종 검증·문서·PR 마무리. 마감 종류는 중간 step 끝.
작업 범위: WP-7R_구현명세.md §3~7의 R-1, 영향목록, 진행_WP-7R.md §4.1의 desk 69개 경로와 검증 근거. 충돌·staged/unstaged·미추적을 확인하고 전체 회귀 1회, 결과/WP-7R-1_홈_빠른작성.md·진행·인수인계 갱신. 새 표지 쓰기·R-2·3 제외.
Git 처리: main 5940045와 PR #47 머지 상태 재확인 후 step/WP-7R-1-home에서 인계 변경만 커밋·push, main 대상 PR 생성/갱신. 기존 계획·명세·영향목록 원문과 중앙 config·다른 작업 보존. 머지·배포 금지.
완료 기준: 최신 head에서 bash ~/config/bin/pr-wait.sh <PR 번호>로 CI 종료와 리뷰까지 확인·판정하고 PR diff와 기록을 맞춘다. 사용자 머지 후 main 안전 동기화를 포함한 다음 시니어 시작 멘트를 제공한다.
권장 effort / 추천 모델: 중간 / Gemini
인수인계_메모.md에서 현재 상태와 작업 충돌을 확인한다.
신규 착수는 계획/상용_서비스_계획.md의 해당 ID를,
재개는 개발산출물/진행_WP-7R.md의 다음 행동을 따른다.
해당 요구사항·상세 명세를 실제 코드와 대조하고,
실행 결과와 미실행 범위를 구분해 기록한다.
```

## 6. WP-7R-2 시니어 착수

- #48 MERGED 확인 후 main 5940045 → 9e3dd87 (git fetch origin main, git switch main, git merge --ff-only origin/main). 계획·명세 2개·중앙 config diff 해시 불변. 시안 SHA-256 §4와 일치. 인수인계의 R-1 대기 해소, 다른 작업과 충돌 없음.
- 코드 전 읽을 규칙 목록 — AGENTS.md, app/AGENTS.md, CLAUDE.md 불변식, DESIGN.md, .team_docs의 협업_시니어주니어, 프롬프트_템플릿_4단계 §0·4, 문서_운영 §2·4~6, 프론트_정렬규격, rules/{frontend-design,frontend-layout,frontend-state,frontend-ux,ux-standards,ui-preview,testing-security}.md. S-05 요구사항·화면 계약·영향목록과 시안 H512–532 대조.
- §3.1 미충족. 구 클라이언트·SW·대기 쓰기 차단과 기기 간 복원 증거 없음. notes.ts:558–564,1581–1589 및 V1SyncModels.kt:52–54 확인. 기존 생성 정책·16종 유지, 미변경 표지·속지·이미지 생략, 제거만 null, 교체만 Blob. 신규 zine 선택·쓰기와 서버 변경 제외.

### 6.1 2026-12-25 변경 파일과 의미

현재 main 9e3dd87 기준 아래 19개만 미커밋 인계한다. staged 없음. 기존 계획·구현명세·영향목록과 중앙 config는 제외한다.

```text
app/src/data/exportZip.test.ts
app/src/data/notes.test.ts
app/src/data/syncEngine.test.ts
app/src/features/books/BookSheet.tsx
app/src/features/books/BookSheet.web.tsx
app/src/features/books/CoverFace.tsx
app/src/features/books/books.module.css
app/src/features/books/cover.ts
app/src/styles/tokens.css
app/src/styles/tokens.test.ts
app/src/styles/tokens.ts
app/src/styles/usePalette.ts
app/src/ui/BottomSheet.tsx
app/test/e2e/layout/book-sheet.spec.js
docs/requirements.md
개발산출물/명세/화면계약_앱_홈.md
개발산출물/인수인계_메모.md
개발산출물/진행_WP-7R.md
계획/요구사항_정의서.md
```

- BookSheet.tsx:35–218, BookSheet.web.tsx:75–337, books.module.css, BottomSheet.tsx — 홈 + 새 호·표지 편집과 펼침 ⋯ → 노트 정보·속지 변경의 기존 진입점 유지. S-05 전용 printLayout 옵션으로 뒤로·직각 시트·제목 적용. 다른 시트는 기존 닫기. ‘새 노트 만들기/노트 정보 변경’ → ‘새 노트/노트 편집’, ‘만들기/저장’ → ‘새 호 인쇄하기/다시 인쇄하기’, ‘취소’ 추가, ‘예: 겨울 산책’, 이름 없는 노트는 미리보기만. 이름 밑줄·사각 색상표·‘속지’와 무지/모눈/줄 견본. 시기 설명은 접기, 이미지 선택/교체는 표지 안, 삭제는 기존 홈 편집에 유지. 취소·뒤로·Esc의 버림 확인과 저장 잠금 유지. 시스템 인쇄나 더미 메모 없음.
- cover.ts:10,40–50 — 줄노트 → 줄, 공용 printProof로 일반 노트 생성순 No., 기존 생성일/새 시트 진입일의 ‘발행 YYYY.MM.DD’, ‘표지 … · 속지 …’, ‘DON'T CLEAN MY DESK 편집부’. 새 번호는 일반 권수+1 예상치. 기존 번호는 home/zine.ts:7, 웹 색은 coverClass/coverColor, 앱은 usePalette.ts:13–16 coverTint와 CoverFace 재사용. zine-1~4는 백지·콘크리트·슬레이트·먹, 그 외 미지/빈 값은 대체 표시. CoverFace.tsx는 캡션 없는 번호 아래 빈 배경 제거. 표지 이미지에 필터·원본 변환 추가 없음.
- 양 BookSheet의 초기 자동 표지 고정, 원격 키만 있어도 기존 이미지로 인식. 이름만 변경 시 원본 보존, 다른 종류로 명시 전환 시 이미지 null, 교체 시 새 Blob. 종류 전환·시트 해제·다음 요청 시 이전 요청의 성공·오류·로딩 갱신 폐기. 앱 지연 결과와 임시 파일 정리, 웹 새 URL 생성 성공 후 기존 URL 해제. DB·API·동기화·저장소 제품 코드 불변.
- notes.test.ts:872 기존 16종과 신규 4종 생성·수정 차단. syncEngine.test.ts:78 두 메모리 저장소와 모의 HTTP pull→이름 변경→push→다른 저장소 pull. exportZip.test.ts:121 합성 파일과 표지·속지·시기 data.json, 웹·앱 작성기 바이트 비교. book-sheet.spec.js는 문구·폭·footer 3개·색 일치·새 값 선택 차단, 이미지 지연/취소/20 MiB 초과/원격 키, 실제 펼침 편집 복귀 검사.
- 두 요구사항의 S-05와 화면계약_앱_홈 최신 절은 위 선택·경계·셀렉터·동선 반영. 인수인계와 진행은 #48 및 보류 조건·담당 갱신.

### 6.2 타깃 검증과 관찰

증거는 Mac `/tmp/desk7r2/` 임시 경로. app 기준. 새 검사 선실행(red.log)에서 기존 제목 불일치 확인. 첫 웹 G6 10건은 제목 영역 분리, 발행일 이동 후 G1 6건은 No. 1px 넘침에 상하 여백 추가로 해결. 린트의 아포스트로피 JSX 이스케이프 수정. 펼침 h1은 숨은 홈까지 두 건이어서 nbHead로 한정했다.

- `npm run typecheck`, `npm run lint`, `node --test test/design_rules.test.js` 12/12, `npx vitest run src/data/{notes,exportZip,syncEngine}.test.ts src/platform/media.test.ts src/features/home/zine.test.ts src/styles/tokens.test.ts` 6파일 116/116 통과(check4, lint-final, unit4). git diff --check 통과.
- `~/Documents/RemoteBuild/desk web` 성공(web4). 원격 runs/check/dist → app/dist, index.html·manifest·sw.js BUILD_ID=a5e8e3811d48, 선캐시 67경로와 세 woff2 확인. `bash /tmp/desk7r2/pw final4 book-sheet.spec` 32/32, 이후 추가한 `bash /tmp/desk7r2/pw entry2 book-sheet.spec -g 'R2 펼침'` 1/1 통과(Chromium, 127.0.0.1:18749, LAYOUT_SHOTS=1). 33건 단일 실행은 아님. `NODE_PATH=/tmp/r1desk/node_modules node matrix.cjs`로 5폭 × 양 모드 × 홈·생성·펼침·작성 40장(shots), zine은 격리 IndexedDB 시드뿐이다.
- H246–250·512–532 및 R-1 보관 시안과 S-05 캡처 대조. Q1~9 관찰은 320/390/768 세로 200, 1150/1280 표지 320+56+입력, 전체 1000 이하. 웹 편집 10장 검토. 짧은 화면은 입력 포커스·스크롤로 표지 일부가 위로 나가며 속지와 시기는 본문 스크롤, 버튼은 하단 고정. 원안의 백지 기본·4색은 §3.1로 제외. 이미지·무늬 가독성을 위해 글자 뒤 종이색 유지. Q10~13/F1~5 관련 생성→편집→취소·삭제 복구·오류 보존 확인. 최종 사용자 시각 판정은 남는다.
- iOS는 lock 일치하는 R-1 격리 workspace에 src 동기화, `bash /tmp/desk7r2/ios` xcodebuild Debug arm64 CODE_SIGNING_ALLOWED=NO 성공(xcode.log). /tmp/r1desk/dd/Build/Products/Debug-iphonesimulator/DONTCLEANMYDESK.app 실행 파일과 ExpoWidgetsTarget·expo-sharing-extension.appex 확인. simctl install, DeskR1 iOS 27.2, Metro 18752. XCUITest probe.log 생성·외관 전환·저장·편집·취소 성공. 빈 캡션 제거 후 재빌드·재설치, probe2.log 편집 양 모드·줄 선택·취소·버리기 성공(iosshots2). 합성 R2 Winter 노트가 시뮬레이터에 남음. Metro 자동 tsconfig 변경만 원복, 임시 Mac 서버와 기기 종료.
- Android `~/Documents/RemoteBuild/desk android` exit 0(android3), 18s 376 tasks, 전용 API 35 x86_64 설치. ~/Documents/RemoteBuild/evidence/20261225-214350/ ui.log·PNG·XML home→more→menu→settings→back→return PASS pid 1673. `~/Documents/RemoteBuild/desk apk` artifacts/20261225-214351/desk-debug.apk unzip -tq 정상. 빌드·다운로드·설치 base.apk SHA-256 5d97fb0e296c87d69cb3e7be6129cc7d05ff610c99c9466cdcd00474d089be72 일치. 첫 자동 조작은 타일이 화면 아래라 실패, 스크롤 방향 수정 후 `python3 android_ui.py` 입력 R2Winter·외관 유지·키보드·속지·취소/버리기 PASS, 야간 no 원복(droid2.log, droid/). 최종 제품 소스 일치, 빌드 뒤 추가한 파일 차이는 syncEngine.test.ts와 book-sheet.spec.js 검사뿐.
- 경고는 Expo CoreModule·시뮬레이터 접근성 번들, Android Gradle deprecated 옵션, NO_COLOR. 실제 서명 기기·네이티브 사진 권한/교체 경합·실기 IME/회전/큰 글자/스크린리더·기기 16장 전체·전체 대비 재측정·WP-7B/DEF-040 잔여 실기 미검증. 실제 동일 계정 두 기기·A/B 격리·구 탭/SW/구 앱/오프라인 큐 차단·실제 ZIP 복원은 확인하지 못했다. 모의 동기화·ZIP 작성기 통과만으로 §3.1을 열지 않는다. 최소 버전 강제 등 별도 서버 계약은 사용자 결정. R-2 전체 수용 보류. R-3·전체 회귀·결과 파일·커밋·push·PR 생성·CI 대기·머지·배포 미실행.

## 7. 다음 행동

```text
# Gemini(주니어) — WP-7R-2 최종 검증·문서·PR 마무리

마감 종류: 중간 step 끝
.team_docs/협업_시니어주니어.md와 .team_docs/프롬프트_템플릿_4단계.md의 4단계를 따른다.
목표: 시니어의 검증 결과와 수정을 확인하고 최종 테스트·문서·PR/CI 상태를 일치시킨다.
입력: 개발산출물/명세/WP-7R_구현명세.md §3~7, 개발산출물/진행_WP-7R.md §6.1의 19개 파일과 §6.2·§8, 개발산출물/결과/WP-7R-2_노트_생성_표지_편집.md(신규), step/WP-7R-2-book-sheet, main 9e3dd87
선행 조건: AGENTS.md와 개발산출물/인수인계_메모.md에서 현재 상태와 충돌을 확인한다. PR #48 머지 및 main 9e3dd87 동기화 완료. 현재 브랜치·HEAD·staged/unstaged·미추적을 재확인하고 다른 변경을 보존한다.

사용자 최종 결정(진행 §8 및 화면계약_앱_홈.md 우선)
- 기존 노트의 표시색도 변경한다. 기존 색상 보존 규칙의 예외는 cover-1~8·solid-1~8의 표시색뿐이다. 이전 팔레트로 되돌리지 않는다.
- 1~3은 #D8D6C9 #CDCDCB #303236, 4는 단색 #1E223D / 기본 무늬 #EF8E01, 5~8은 #E65416 #FA2D1A #0032AC #015551. 양 모드에서 선택기·미리보기·홈·칩이 일치해야 한다.
- 저장 ID·이미지·시기·속지·기본 노트 보호와 이미지 지연 응답 폐기를 유지한다. 데이터 일괄 변경 금지.
- §3.1 미충족. zine-1~4는 기존 값 읽기·무손실 편집만 유지하고 신규 선택·쓰기 금지. 모의 동기화·ZIP 작성기 통과는 구버전 덮어쓰기 차단·실기 복원 증거가 아니다. 서버 계약 변경은 사용자 결정으로 분리하고 R-3은 구현하지 않는다.

시니어 검증 기준
- §8 팔레트 반영 후 book-sheet 34/34, tokens·notes 84/84, 디자인 12/12, typecheck·lint 및 웹·iOS·Android 빌드 통과. 웹 SW 038a1350e123. 근거는 /tmp/desk7r2/palette/와 진행 §8.
- §6.2는 팔레트 변경 전 기록이다. 앞선 116건과 후속 84건은 중복되므로 합산하지 않는다. 실제 두 기기·구 탭·SW 캐시·구 앱·오프라인 대기 쓰기·계정 격리·복원 미검증을 명시한다.

시니어 미커밋 인계 19개
app/src/data/exportZip.test.ts
app/src/data/notes.test.ts
app/src/data/syncEngine.test.ts
app/src/features/books/BookSheet.tsx
app/src/features/books/BookSheet.web.tsx
app/src/features/books/CoverFace.tsx
app/src/features/books/books.module.css
app/src/features/books/cover.ts
app/src/styles/tokens.css
app/src/styles/tokens.test.ts
app/src/styles/tokens.ts
app/src/styles/usePalette.ts
app/src/ui/BottomSheet.tsx
app/test/e2e/layout/book-sheet.spec.js
docs/requirements.md
개발산출물/명세/화면계약_앱_홈.md
개발산출물/인수인계_메모.md
개발산출물/진행_WP-7R.md
계획/요구사항_정의서.md

범위: 승인 명세에 따른 시니어 수정 검토, 필요한 타깃 테스트(중간 step 끝이면 전체 회귀 1회), 해당 작업 결과/진행 문서 및 인수인계_메모.md, 기존 PR 갱신 또는 신규 PR 생성.
Git 처리: step/WP-7R-2-book-sheet에서 §6.1과 4단계 산출물만 커밋·push·main 대상 PR 생성/갱신·CI와 리뷰 확인. 계획/요구사항_정의서.md는 포함한다. 계획/상용_서비스_계획.md, 개발산출물/명세/WP-7R_구현명세.md, 개발산출물/명세/WP-7R_영향목록.md, 중앙 config와 타 작업은 제외한다. 머지와 배포는 하지 않는다.

진행 방법:
1. 시니어 수정이 문제 재현을 해결하고 승인 명세·기존 계약과 맞는지 확인한다. 추가 설계 판단은 하지 않는다.
2. 시니어의 타깃 테스트 결과가 현재 코드에 대응하는지 확인하고, 빠졌거나 그 뒤 코드가 바뀐 부분만 타깃 테스트를 실행한다. 이미 통과한 검사를 반복하지 않는다. `마감 종류`가 중간 step 끝이면 전체 회귀를 한 번 일괄 실행하고, 아니면 "전체 회귀 미실행 — 중간 step 끝에서 일괄"로 적는다. 실행 중 발견된 단순 에러·결함(기존 계약·설계를 바꾸지 않는 테스트 기대값 갱신·오타·단순 버그·누락 가드 등 — 줄 개수와 무관하게 수정 내용의 복잡함으로 판단)은 시니어로 넘기지 않고 주니어가 바로 수정·재검증한다. **계약을 바꾸는 경우(크기와 무관) 또는 파일 수정 범위가 넓은 경우**(또는 동시성·트랜잭션·보안 설계 판단이 필요한 경우)만 시니어(3단계/3-P)로 인계한다. 모든 결과가 최종 코드와 최신 head에 대응하는지 확인한다.
3. 진행/결과 파일의 파일 목록·명령·실제 결과·미실행 범위·시니어 리뷰 판단을 갱신한다. 시니어의 근거와 불일치하면 차이를 기록한다.
4. 시니어가 작업 트리에 남긴 변경 중 인계 목록의 파일을 작업 브랜치(없으면 생성)에 커밋·push한다. 승인된 변경을 담을 열린 PR이 있으면 갱신하고, 없으면 해당 변경의 main 대상 PR을 생성한다. 이미 게시한 소단계 PR은 재생성하지 않는다. 다른 작업·사용자 변경은 커밋에서 제외한다.
5. `bash ~/config/bin/pr-wait.sh <PR 번호>`로 최신 head의 CI 종료와 뒤늦게 붙은 리뷰까지 확인한다. CI Completed만 보고 끝내지 않는다. 종료 코드 3이면 출력된 지적을 하나씩 판정해 결과 파일에 적는다. 리뷰 코멘트나 CI 실패는 **줄 개수가 아니라 수정 내용의 복잡함**으로 판단한다: 단순 수정(기존 계약·설계를 바꾸지 않는 버그·테스트 기대값 갱신·오타·문구·누락 가드·문서 보완 등)은 주니어가 바로 수정·검증·push 후 최신 CI를 다시 확인하고, **계약을 바꾸는 경우(크기와 무관) 또는 파일 수정 범위가 넓은 경우**(또는 동시성·트랜잭션·보안 설계 판단이 필요한 경우)만 시니어(3단계/3-P)에게 넘긴다. 코드가 바뀌면 이전 head의 CI를 최종 근거로 쓰지 않는다.
6. PR 머지는 사용자가 한다. CI나 필수 리뷰가 미완료면 차단/대기로 표시하고 완료라고 보고하지 않는다.

완료 기준: 최종 코드·검증 기록·PR diff가 일치하고 최신 head CI와 리뷰 확인 결과가 기록된다.
최종 보고: PR 링크·최신 커밋·CI 결과·리뷰 판정·전체 회귀 1회 결과·미실행 범위를 기록한다. 게시·검증 상태와 §3.1에 따른 R-2 전체 수용 보류를 구분한다. 다음 세션 시작 멘트에 사용자 머지 확인과 main 안전 동기화, §3.1 잔여 결정과 검증을 명시한다.
권장 effort / 추천 모델: 중간 / Gemini
```

## 8. WP-7R-2 팔레트 후속 변경

사용자 채팅에서 기존 노트도 새 표시색으로 바꾸고 9색을 단색 8종과 무늬 8종에 배분하도록 확정. §6의 사전 규칙 목록 및 UI 시안 규칙의 구현된 화면 직접 개선 절차 적용. 기존 색상 보존의 예외는 cover/solid 표시색에 한정. 배치·저장 ID·이미지·서버·§3.1 경계 유지.

- app/src/styles/tokens.css·tokens.ts의 기존 8색과 다크 전용 감색을 교체. 1 아이보리 #D8D6C9, 2 회색 #CDCDCB, 3 차콜 #303236, 4 무늬 앰버 #EF8E01/단색 네이비 #1E223D, 5 주황 #E65416, 6 빨강 #FA2D1A, 7 코발트 #0032AC, 8 딥 틸 #015551. CSS 표지색 별칭 이름을 실제 색에 맞추고 --cover-base 기본 참조는 차콜, 두 모드 coverNavy 추가. 최근 배지 #2A2C9C 유지.
- app/src/features/books/books.module.css·cover.ts와 app/src/styles/usePalette.ts는 solid-4를 별도 네이비로 연결해 홈·미리보기·칩 일치. 원본 이미지·DB·저장 번호·동기화·레이아웃·UI 문구 변경 없음. 기존 설치본은 같은 ID를 구 색으로 표시할 수 있다. 화면계약_앱_홈.md에 사용자 결정, 진행과 인수인계에 파일 추가. 중앙 설정과 사용자 계획·명세·영향목록 그대로 유지.
- app/src/styles/tokens.test.ts는 두 모드 네이티브 16개 매핑, app/test/e2e/layout/book-sheet.spec.js는 양 모드 웹 16개 선택지·미리보기와 4번 저장·재방문·홈·칩 일치를 검사. 기존 빌드에서 새 검사 실패(red.log), 수정 후 app에서 npm run typecheck, npm run lint, node --test test/design_rules.test.js 12/12, npx vitest run src/styles/tokens.test.ts src/data/notes.test.ts 84/84 통과. 증거 /tmp/desk7r2/palette/.
- ~/Documents/RemoteBuild/desk web 성공. 원격 dist 복사 후 SW 038a1350e123·선캐시 67개 존재 확인. bash /tmp/desk7r2/pw palette/full book-sheet.spec 34/34 통과. 1280 양 모드 단색·무늬와 390 다크 코발트 캡처 확인. bash /tmp/desk7r2/palette/ios 빌드 성공, Debug arm64 앱·위젯·공유 확장 확인.
- iOS DeskR1 시뮬레이터 설치·XCUITest(harness/run) 통과. 기존 R2 Winter 5번 주황 무늬가 양 모드에서 표시됨. 기본·단색 전환과 4번 선택 후 취소/버리기. Android ~/Documents/RemoteBuild/desk android exit 0(28s), evidence/20261225-215333/ui.log·XML·PNG 대조, 홈→설정→복귀 PASS. desk apk의 artifacts/20261225-215335/desk-debug.apk unzip 정상, 빌드·다운로드·설치 SHA-256 3c2af5d2b69d876d15c40c3d6512d3acd5689cac2842e47e16821884037849a4 일치. ui.py로 에뮬레이터의 기본·단색 4열 두 줄과 취소 확인. 제품 소스 일치, 빌드 시작 뒤 tokens.test.ts만 보완. Expo·Gradle·NO_COLOR 경고와 §6.2 실기·호환성 미검증 범위 승계. git diff --check 통과, 전체 회귀·Git 게시 없음. 다음 담당은 §7의 주니어 4단계.

## 9. WP-7R-3 시니어 구현
- gh pr view 49 MERGED → git switch main && git pull --ff-only → b51fe12 → step/WP-7R-3-spread. 사용자 요청은 구현·타깃·빌드까지. 계획·명세 2개·중앙 변경 보존.
- §3.1 별도 사용자 결정 대기. 구 클라이언트의 변경 의도를 구분할 수 없으므로 최소 쓰기 버전 강제(버전 누락 포함)와 거절된 대기 쓰기의 보존·재조정 계약을 별도 서버 작업으로 승인할지 결정한다. 그때까지 읽기·미변경 보존만, 신규 선택·쓰기 금지. R-2 수용 보류.
- 검증안은 격리 계정 A의 실기 2대에서 4종 및 기존 표지·이미지 pull→이름만 편집→push→상호 재수신, 구 탭·이전 SW 캐시·구 앱·오프라인 선취 큐를 각각 재연결해 원격 원값 및 대기 수정 보존 확인. B로 전환해 A의 지연 응답·파일·큐 비노출 확인 후 A 재진입. 웹·앱 ZIP data.json과 이미지 해시 비교, 격리 복원 후 재대조. ZIP 가져오기 경로 미확인, 새 기기 pull과 구분. 이번 세션 실행 제외.

### 9.1 변경 파일과 동작 (2026-12-25, 미커밋)

- 개발산출물/명세/화면계약_앱_노트.md에 선택·배치·접근성·예외와 셀렉터를 먼저 추가. 개발산출물/진행_WP-7R.md의 상태·근거·인계 갱신. 아래 11개는 app/ 기준(+233/−52).
- src/app/book/[id].tsx:93 및 [id].web.tsx:86. home/zine.ts:7–28의 issueNumbers·contents로 기본 책상 외 No.와 필터 전 p. 계산, 목차 행 및 펼침에 전달. 전환 아이콘을 선택 상태가 있는 ‘스프레드’·‘목차’로 교체. ‘편집’은 기존 정보 시트에 직결, 더 보기 유지. 웹 포커스는 진입 버튼으로 복귀.
- src/features/collage/NotebookSpread2D.tsx:46,151 및 NotebookSpread2D.web.tsx:59,174, collage2d.module.css. 표시 props issue·pages와 내부 행·조각 page 추가. fig. 표시순, p. 소속순, 하단 DON’T CLEAN MY DESK와 면 번호 01·02. 화면 폭 960부터 두 면으로 정하고 중앙선은 단일 판 뒤에 표시. ‘↻ 다른 조각 섞기’ → ‘다음 장 넘기기’와 먹색 채움. 사진(image) 미리보기만 grayscale(1), 로드 오류 URI는 대체 문구와 편집 버튼 유지. 노트 양옆 안쪽 여백 18. 앱 조각 선은 seamHairline.
- src/features/collage/pieceLayout.ts:9–30과 웹 표시 경계에서 캡션 포함 세로 여백을 글 39→46, 링크 39→58, 미디어 68→90으로 조정. pieceLayout.test.ts 경계 기대값 갱신. 정규화 변환·저장·노출·필터·셔플 알고리즘과 원본 바이트 불변.
- src/features/editor/MemoEditor.tsx 및 editor.module.css 날짜는 모노 12, 앱 편집 머리도 모노 12. src/app/capture.tsx 공유 제목 19→16, 저장 15→14. 공유 B·위젯 A·저장 문구 유지. 전체 메모·필터·설정·로그인·백업·오류는 기존 공통 테마 사용. 서버·DB·API·표지 쓰기 변경 없음.
- test/e2e/layout/notebook-view.spec.js. 실제 파일·첨부 시드, 링크 색 유지, 320 양 모드 추가, 면·캡션·사진 필터·원색 상세·제목 저장·열람 횟수·폭 변경 전후 저장 상태·편집 포커스·사진 실패 후 Enter 검증.

### 9.2 명령과 증거

증거 D=/tmp/desk7r3. app/에서 실행. 사용자 파일 3개 shasum -c 및 중앙 git diff 해시 전후 일치. git diff --check 통과.
- 기존 038a1350e123에서 bash $D/pw red notebook-view.spec -g R3 실패(바다만 표시, fig. 01 누락). G8 보기 버튼 묶음·각주 간격 조정. E-78의 기존 첫 div 선택자가 접힘을 가리켜 x=0 발생, 장식을 span으로 변경해 원래 좌표 단언 통과. 첫 동기화 실행은 기본 접속 설정에서 실패(당시 8787은 기존 SSH 포워딩, 해당 서버의 처리 여부 미확인). 격리 서버 기본 CORS에서도 실패해 명시 origin 적용.
- npm run typecheck, npm run lint 성공. node_modules/.bin/vitest run src/features/{collage,editor,filter,home,incoming} src/styles/tokens.test.ts 96/96. node --test test/design_rules.test.js test/build_sw.test.js 13/13. type2·lint2·unit2·design2.
- ~/Documents/RemoteBuild/desk web 성공. runs/check/dist를 app/dist로 복사, index.html·manifest·SW 2294cd4b8d4e와 선캐시 67개 경로·woff2 3개 확인. Chromium localhost:18749, remote-docker desk-server:latest 임시 /data, CORS_ORIGINS=http://localhost:18749, Chromium에서 localhost:8787을 격리 포트 18784로 연결. bash $D/pwc accepted --config=$D/cors.cjs notebook-view.spec collage-book.spec memo-editor.spec memo-filter.spec pwa.spec sync-settings.spec 119/119 (36+8+38+13+7+17, accepted.log). JS gzip 한도·SW 교체·오프라인·계정 격리·ZIP 내보내기 포함. 임시 컨테이너·터널·웹 서버 종료.
- LAYOUT_SHOTS=1과 last/에서 NODE_PATH=/tmp/r1desk/node_modules node ../matrix.cjs. 320/390/768/1150/1280 양 모드 4장면 40장(last/shots). 합성 표지는 격리 IndexedDB에만 주입. 좁은 폭 각주 줄바꿈, 기존 조각 간 부분 겹침, 넓은 폭 중앙선 뒤로 통과, 앱 목차·편집·설정 등을 표본 대조. 전체 시각 수용은 독립 관문에 남김.
- bash $D/ios (lock 일치 격리 workspace 소스 동기화, xcodebuild Debug arm64 CODE_SIGNING_ALLOWED=NO), simctl install DeskR1 iOS 27.2. 앱·ExpoWidgetsTarget·expo-sharing-extension 실행 파일 cmp 일치. Metro 18752, harness/run과 run2 XCUITest 작성·열기·저장·양 모드·목차·편집 취소·복귀 성공(probe.log, probe2.log, iosshots2). 시뮬레이터·Metro 종료.
- ~/Documents/RemoteBuild/desk android와 apk 성공(android2, apk2). evidence/20261225-222211 PNG·XML·ui.log 홈→설정→복귀 PASS. artifacts/20261225-222212/desk-debug.apk unzip 정상, 빌드·다운로드·설치 SHA-256 5d97fb0e296c87d69cb3e7be6129cc7d05ff610c99c9466cdcd00474d089be72 일치. Debug JS는 Metro 제공. 최초 작성 직후 탭은 안내 소멸로 위치가 달라져 실패, 재측정 뒤 편집·저장·다크·목차·편집 취소 통과(ui2.log). 하단 면 번호 반영 후 재설치해 펼침·목차·홈 확인(lastAndroid.log, droid/last.png). 각 가상 기기에 합성 R3 메모 남음.
- 경고는 Expo CoreModule, 시뮬레이터 접근성 번들, Gradle deprecated, NO_COLOR. 실제 서명 기기·네이티브 사진 색/권한·실기 회전/큰 글자/스크린리더·공유/위젯 실조작·16장 전체·대비 전수·4G 성능·§3.1 실기 및 복원 미검증. WP-7B 잔여 조건 승계. 전체 회귀·결과 파일·커밋·push·PR·CI 대기·머지·배포 미실행.

## 10. WP-7R-3 독립 관문 (2026-12-25, macOS)

- **수행:** 구현하지 않은 새 세션, Claude Opus 5.6. 구현 Claude, 4단계 Gemini, 리뷰 수정 `9a6442d` Claude Opus 5.6. 같은 회사 모델이라 하네스 §5.1의 새 세션·7항목·실제 변이 조건으로 진행했다.
- **대상:** PR #50 MERGED 확인 후 `main` `0122306`으로 fast-forward. `b51fe12..0122306`의 `app/` 11개 파일.
- **판정:** **조건부 통과.** S1 0건, S2 2건(`DEF-042`·`DEF-043`, 기한 WP-8 착수 전). 둘 다 현재 동작은 정상이고 검사가 빠진 결함이다. 제품 코드와 검사는 고치지 않았다.

| ID | 등급 | 발견 | 조치 |
| --- | --- | --- | --- |
| DEF-042 | 테스트 · S2 | 필터 결과로 `p.`를 다시 계산하도록 바꿔도 `notebook-view.spec` 36건이 모두 통과한다. 명세 §3은 검색만으로 `p.`가 바뀌지 않는다고 정한다. 현재 코드는 필터 전후 `p.003` 유지, 변이본은 `p.001` | 필터 중 펼침 조각의 `p.` 단언 추가 |
| DEF-043 | 테스트 · S2 | 웹 미디어 `verticalMargin` 90을 0으로 바꿔도 같은 36건이 통과한다. 변이본은 사진을 모서리로 끌면 판 위아래로 60px 나간다. 현재 코드는 30px 안쪽. 앱 `pieceLayout.ts`는 단위 검사가 잡는다 | 사진 조각을 네 모서리로 끄는 단언 추가 |
| (기록) | S3 | 메모가 1000개를 넘는 노트는 폭 108 미디어 조각에서 `fig. 05 p.1004`가 두 줄이 된다. 잘림이나 판 밖 이탈은 없다 | 수정하지 않음 |

### 10.1 하네스 §5 재실행

1. **계약:** 커밋별 파일이 §9.1과 일치. `server/`·`src/data/`·의존성 변경 없음, `zine-1~4` 신규 쓰기 추가 없음.
2. **동시성·상태:** 폭과 모드를 바꾸는 동안 배치·열람 횟수가 유지되는 기존 E2E 재통과. 새 비동기 쓰기 없음.
3. **인증·격리:** 이번 변경에 해당 코드 없음. `sync-settings` 17건(계정 격리 포함)만 재실행.
4. **스키마:** 해당 없음(변경 없음).
5. **테스트 무결성:** 아래 변이 9건.
6. **문서:** 결과 파일과 인수인계 메모의 머지 대기 문구 정정. 이전 화면 대조 40장의 펼침은 빈 노트였으므로 조각이 있는 화면을 새로 찍었다.
7. **불변식:** 4·5·6·7·8 대조, 위반 없음. 외부 요청 0건, JS gzip 한도 검사 통과.

### 10.2 명령과 증거

- `npm run typecheck`·`npm run lint` 성공. `npx vitest run src/features src/styles` 103/103, `node --test test/design_rules.test.js test/guardrail_checklist.test.js test/build_sw.test.js` 16/16.
- `~/Documents/RemoteBuild/desk web` 성공, SW `2294cd4b8d4e`로 이전 기록과 일치. 이 산출물과 격리 동기화 서버로 E2E 6개 spec **119/119**(`notebook-view` 36, `collage-book`·`memo-editor`·`memo-filter` 59, `pwa`·`sync-settings` 24).
- 5유형·메모 1005개 노트를 320/390/768/1150/1280 × 양 모드에서 열고 12번씩 넘김. 가로 넘침, 판 밖 조각, 면 번호와 겹침, 44px 미만 버튼, 페이지 오류 모두 0건.
- iOS 27.2 시뮬레이터(DeskR1, `0122306` 소스 Debug 빌드)에서 색상표 사진으로 XCUITest 통과. 펼침 사진의 유채색 픽셀은 양 모드와 편집 후 복귀에서 0, 편집 화면은 양 모드 원색. 시험 자료는 원래 DB로 되돌렸다.
- Android `grayscale`은 RN 0.88 소스에서 색 행렬 경로라 API 31 미만도 지원함을 확인했다(소스 대조, 기기 실행 아님).

| 변이 | 결과 |
| --- | --- |
| 웹 펼침 사진 흑백 제거 / 흑백을 모든 이미지로 확대 / 이미지 오류 처리 제거 | 3건 모두 R3 E2E 실패(검출) |
| `pieceLayout` 미디어 90→0 / 글 46→39 / `issueNumbers` 기본 책상 제외 조건 제거 | 3건 모두 단위 검사 실패(검출) |
| 정보 시트 닫을 때 포커스 복귀 코드 제거 | 통과. `<dialog>`가 스스로 되돌려 동작이 같음(실측, 결함 아님) |
| 필터 결과로 `p.` 재계산 | 통과 → `DEF-042` |
| 웹 미디어 세로 여백 제거 | 통과 → `DEF-043` |

### 10.3 미검증

- **iPhone 실기기의 사진 흑백·원색은 확인됨(2026-12-30).** 사용자가 서명 없는 Release IPA(`0122306`, SHA-256 `08750bb4…`)를 LiveContainer에서 실행했다. 화면 캡처 2장에서 펼침 사진은 흑백, 편집 화면은 원색이다. 다크 모드만 확인했고 라이트 모드는 시뮬레이터 근거뿐이다. 이 IPA는 서버 주소가 `localhost:8787`이라 동기화·링크 미리보기는 확인할 수 없다.
- iOS 흑백 처리(`desaturate`)를 지키는 자동 검사는 없다. 위 시뮬레이터 확인이 유일한 근거다.
- 이번 관문에서 Android 앱 조작, 전체 회귀, 레거시 `W1-04` 실패 원인은 다시 확인하지 않았다. 실기 회전·큰 글자·스크린리더 등 §9.2의 미검증 항목은 그대로다.
- §3.1 두 기기·구버전·복원 실증 미실행. R-2 전체 수용은 `WP-7R-4` 실증 전까지 보류(2026-12-30 쓰기 개방 결정).
- 중앙 하네스 §6 등록은 그 파일의 기존 미커밋 변경을 보존하려고 하지 않았다. `DEF-042`·`DEF-043`은 이 문서가 원본이다.

## 11. 다음 행동

1. `DEF-042`·`DEF-043` 검사 추가·타깃 검증(§11.1) 및 주니어 4단계 문서·PR 게시 정리 완료(PR #57 머지로 종결). 별도 가로 이탈(12/14 배치 `−0.159px`)은 사용자 결정 전 수정 금지.
2. ~~iPhone LiveContainer에서 펼침 사진 흑백, 편집 화면 원색 확인~~ 사용자 확인 완료(2026-12-30, 다크 모드).
3. `WP-7R-4` 새 표지 쓰기(2026-12-30 사용자 결정: 연다). 1단계 세부 명세 작성 완료, §12의 A~D 사용자 승인 완료. §3.1 증거 전까지 신규 쓰기는 막아 둔다.

### 11.1 DEF-042·043 시니어 검증 (2026-12-30, 최소 step 후속 검사)

- 사용자 요청에 따라 인수인계, §10~11, 구현명세 §3:52, testing-security, CLAUDE.md 불변식, 문서 운영·협업·4단계 템플릿 해당 절 확인. `git status -sb`, `git rev-parse HEAD origin/main`, `git ls-remote origin refs/heads/main` 모두 main 기준 `edf528e` 확인 후 `git switch -c step/WP-7R-def-042-043`. 기존 미커밋 문서·미추적 명세·server/bin/ 보존.
- 코드 변경은 `app/test/e2e/layout/notebook-view.spec.js`만. 기존 36건에 없던 검색 중 동일 ID 쪽수(:696)와 사진 네 모서리 이동(:716)을 추가했다. 검색 전·중·해제 후 3→1→3개에서 수박은 p.003. 사진은 390×844, 일별 배치(collageAlgo.ts:57)를 2026-12-30 09:00 UTC로 고정해 각 드래그 종료 후 회전 외곽 네 변의 여백 ≥ 0과 목적지 도달을 검사한다. 기록은 이 파일과 인수인계만 갱신. 모두 미커밋.
- `~/Documents/RemoteBuild/desk web` 종료 0, index.html·SW `f3f0e9a86e4b` 확인. 원격 runs/check/dist를 저장소 밖 `/private/tmp/desk-def.nohuoB/clean`으로 받아 SPA 정적 서버로 제공. 아래 명령은 app 기준, 임시 폴더의 run.sh에서 실행했다(색상 환경변수 경고).
- `NODE_PATH=~/code/doloop/node_modules WP2_BASE_URL=http://127.0.0.1:18742 ~/code/doloop/node_modules/.bin/playwright test test/e2e/layout/notebook-view.spec.js --reporter=list` 38/38 통과.
- 임시 폴더의 app 사본에서 `bash ../mutate.sh`로 하나씩 변경하고 매번 `npm run export:web` 후 소스 복원. 위 명령에 각 포트와 `-g DEF-042` 또는 `-g DEF-043` 적용.
  - 18743, `src/app/book/[id].web.tsx:87,270`의 펼침 전달값을 `pages={contents(memoFilter.matched).pages}`로 변경. :710에서 p.003 대신 p.001로 실패(종료 1).
  - 18744, `src/features/collage/NotebookSpread2D.web.tsx:16,71,104` 미디어 verticalMargin 90→0. :743 왼쪽 위 최소 여백 −57.219px로 실패(종료 1). 웹과 앱 `pieceLayout.ts:11–15` 원래 여백은 글 46·링크 58·미디어 90, 비미디어 이미지 추가 45.
  - `diff -qr src ~/code/desk/app/src` 차이 없음. 복원 후 `npm run export:web`, 18745에서 `-g DEF-04` 2/2 통과.
- **별도 제품 결함, 사용자 통지·미수정.** 현재 웹 빌드에서 사본의 DEF-043 시각만 2026-12-14T09:00:00Z로 바꾸면 −5.57953° 회전에서 왼쪽 위 이동 후 왼쪽 −0.15926px, 위 +29.31828px. :103 가로 여백 5px보다 회전 외곽이 더 넓다. `bash ../probe.sh 18742 -g 'day 14 DEF'` 재현. 12/1~13 통과, 14 실패 후 15~31 일괄 탐색 중단. 세로 변이와 구분하며 모든 각도의 경계 보장을 선언하지 않는다.
- 미실행은 전체 회귀·기기·서버·§3.1·커밋·push·PR·CI·리뷰·결과 파일·WP-7R-4·WP-8. 제품·신규 표지 쓰기 변경 없음. 다음은 인수인계 §6 주니어 4단계로 이번 검사와 관련 문서 변경분만 선별한다. 게시 권한은 다음 지시 기준.

## 12. WP-7R-4 새 표지 쓰기 1단계 (2026-12-30)

- PR [#57](https://github.com/choise-hun/dontcleanmydesk/pull/57) MERGED 확인. git fetch origin main 후 변경 경로 대조, git switch main 및 git merge --ff-only origin/main으로 edf528e → e449750. DEF-042·043 종결. 12/14 사진 가로 이탈 수정 여부는 별도 결정 대기.
- [세부 명세](명세/WP-7R-4_구현명세.md) §2 실제 코드 대조, §3~5 계약안, §6 불변식·실패·증거, §7 승인표 작성. 기존 계획·상위 미추적 명세 2개·server/bin/·중앙 config 보존. 이번 변경은 새 명세와 이 진행 파일, 인수인계 메모뿐이며 미커밋이다.
- 기존 §3.1의 손실 사례와 현재 시트의 생략 처리 차이를 반영했다. 구 대기 행에 버전만 추가해도 서버 최신 시각 우선 처리로 표지를 잃을 수 있다. 운영·구 빌드 동작은 미확인이다.
- **1단계 종료 시점** 다음 행동은 사용자 승인 후 4a §0이었다. 구현·빌드·테스트·실증·커밋·push·PR·CI·머지·배포 미실행. 신규 쓰기와 R-2 전체 수용은 V1~9 증거 전 보류한다.

| 최소 step | 입력 → 결과(각 주니어 4단계에서 작성) | 완료 기준 | 담당·effort |
| --- | --- | --- | --- |
| WP-7R-4a | 세부 명세 §2~3·6, V1SyncModels·V1SyncStore·Application → 결과/WP-7R-4_새표지쓰기.md §4a | V1~3 서버 거절·원자성 | 시니어 높음 |
| WP-7R-4b | §3~4·6, 4a 결과, v1Client·syncEngine·notes·localDb.web·sqliteDb·settings → 같은 결과 §4b | V3~6 보존·해제·계정 경계 | 시니어 높음 |
| WP-7R-4c | §5~7, 4b 결과, 상위 §3.1·BookSheet 양쪽·cover·exportZip → 같은 결과 §4c | V1~9 실제 차단·복원과 중간 step 전체 회귀 1회 | 시니어 높음 |

각 최소 step의 타깃 검증 후 주니어 4단계로 인계한다. 선행 PR 사용자 머지와 main 안전 동기화 후 다음 최소 step에 착수한다. 인계문 자체는 구현·게시 승인이 아니다.

### 12.1 WP-7R-4a 서버 최소 쓰기 버전 강제 · 시니어 §0 (2026-12-30)

- 사용자 원문 “A~D 승인.”으로 §7 계약 및 I1~5 승인. 이번 실행은 4a I1~3·V1~3 서버만. gh pr view 57 MERGED, git rev-parse HEAD origin/main 및 git ls-remote origin refs/heads/main 모두 e44975056894ee8f56d12d682244087d2c99a0e4, gh pr list 열린 PR 없음. main 미커밋·스테이징 없음.
- 확인 문서 AGENTS.md, CLAUDE.md 불변식, 인수인계_메모.md, 진행 §12, 세부 명세 §2~3·6~7, .team_docs/문서_운영.md §2·4~6, 협업_시니어주니어.md §1.2·4.1, 프롬프트_템플릿_4단계.md §0·4, rules/backend-kotlin.md·testing-security.md.
- 변경 파일은 server/src/main/kotlin/desk/room/ 아래 Application.kt:116(CORS), v1/V1Auth.kt:101(기존 V1Services.create에서 환경값 true만 ON), v1/V1SyncModels.kt:160–203(요청 전용 SyncWriteRequest·필수 기준·안전 정수, conflicts 유지), v1/V1SyncStore.kt:53–79,135–200,345–360(인증→버전→파싱, 계정 잠금 후 기준·표지·기본 책상 강등 시각 검사, 쓰기·취소·pull 헤더). 테이블·경로 불변.
- server/src/test/kotlin/desk/room/V1AuthTest.kt:113–121 정상 대조군에 필수 헤더와 배열 추가. V1SyncTest.kt:60–86,103–151,314 이하 기존 요청 변환·새 증거. 문서는 이 파일·인수인계_메모.md·명세/WP-7R-4_구현명세.md에 승인·진행 반영. 기존 사용자 변경, 계획/상용_서비스_계획.md, 상위 미추적 명세 2개, server/bin/, 중앙 config 보존.
- 원본 증거 E = ~/Documents/RemoteBuild/evidence/20261230-173237-WP-7R-4a/ (각 이름.log·.xml, green-auth.xml·h2-auth.xml, artifacts.txt, sources.sha256). 기준 e449750 + 미커밋 6파일 SHA 원격 일치. Linux 6.8.0-155-generic, 17:28~17:32 KST, 전용 loopback PostgreSQL 17.12 컨테이너 및 별도 H2 메모리, 합성 UUID 계정 A/B. 기본 OFF, 시험 store에서만 ON. Ktor testApplication 사용, 브라우저·SW BUILD_ID 해당 없음.
- 공통 명령 ~/Documents/RemoteBuild/desk backend → bash gradlew build --no-daemon --max-workers=2 -Pkotlin.compiler.execution.strategy=in-process --console=plain. 전체 회귀 방지를 위해 실행 중에만 tasks.test.filter.includeTestsMatching("desk.room.V1SyncTest") 및 "desk.room.V1AuthTest.T1*" 지정, PostgreSQL은 WP32_TEST_POSTGRES_URL 주입. build.gradle.kts 로컬·원격 두 사본 원복 SHA 63411128… 확인, 격리 컨테이너·임시 접속 파일 정리.
- Red(red, V1SyncTest.V*만, rc 1) 기존 코드 412→400, 409→200. first(rc 0) 동기화 11 + 인증 1. full(rc 1) 전 실행의 성공 재시도 행이 S-12 고정 CHECK와 충돌. 시험 ID를 계정별로 분리하고 500·전체 rollback·재시도 성공 단언 유지.
- V1 :314 인증 401 우선, 잘못된 버전·중복·누락·대체 시도와 깨진 본문 412, 유효 버전 본문 오류 400, 정상 200·OPTIONS·pull 노출 확인. 누락 허용 변이(version, V1* + T1, rc 1) 412 대신 400으로 실패.
- V2 :354–483 마지막 Book 오류·낡은 기준·tombstone·누락/중복·500/501·미지 값·안전 정수·OFF 403·기본 책상·ON 제한 검증. 거절 전후 A/B 네 테이블 payload·seq·기본값, 시퀀스 및 pull 불변. 정상 변경·삭제·복원 확인.
- V3 :486 이하 PostgreSQL pg_blocking_pids로 잠금 대기 1→2 확인, 200/409 한 건씩. 기준 비교 제거 변이(base, V3* + T1, rc 1) 200/200으로 실패. 두 변이 원복. 네 종류 쓰기 후 커밋 전 취소 전파·행 rollback, S-12 중간 SQL 예외 rollback, 응답 본문을 버린 뒤 이전 커서 재조회·재전송 중복 없음, S-11·T5 타 기기 변경 수신 확인. 실제망 응답 단절은 모사. PostgreSQL nextval은 트랜잭션 취소 시 번호 공백이 가능하며 사전 거절은 할당 자체가 없음.
- 최종 h2(17:32:22)·green(PostgreSQL 17:32:37) 각각 rc 0, 동기화 15 + 인증 T1 1, 실패·skip 0. 원격 runs/server/build/libs/messy-room-server-0.1.0.jar SHA256 1e621439c721d3ecb9dcf78dc01bea70b6060cf46dbef6c052c7a08f4d7acda6. 원격 셸 jar·unzip 미설치로 Python zipfile·tarfile로 신규 클래스·CRC·distributions ZIP/TAR 내부 JAR 바이트 일치 확인. git diff --check 통과.
- **다음 행동** 주니어 4단계 최소 step 마감 완료(`step/WP-7R-4a`, [PR #58](https://github.com/choise-hun/dontcleanmydesk/pull/58), 코드 head `cb40ff0` CI 4/4 통과·자동 리뷰 지적 0건, [결과 §4a](결과/WP-7R-4_새표지쓰기.md)). 전체 회귀는 4c 끝 1회. 4b·4c, 실기·운영 프록시, V4~9, 12/14 이탈 수정 미실행. 신규 표지 쓰기 OFF·R-2 전체 수용 보류. 다음은 사용자 PR #58 머지 확인 및 `main` 안전 동기화 뒤 `WP-7R-4b` 시니어 §0 별도 세션.

### 12.2 WP-7R-4b 대기 쓰기 보존·재조정 B · 시니어 §0 (2026-12-30)

- gh pr view 58 → MERGED, step/WP-7R-4a → main. git fetch origin main, merge-base --is-ancestor b7e06cee origin/main, switch main, merge --ff-only origin/main (e449750 → b7e06ce), switch -c step/WP-7R-4b. 계획·상위 명세 2개·server/bin/·중앙 config 변경 보존.
- 작성 전 열람 AGENTS.md, app/AGENTS.md, CLAUDE.md 프로젝트 불변식, DESIGN.md, .team_docs/문서_운영.md §2·4~6, 협업_시니어주니어.md §1.2·4.1, 프롬프트_템플릿_4단계.md §0·4, 프론트_정렬규격.md, rules/{frontend-state,frontend-design,frontend-layout,frontend-ux,ux-standards,ui-preview,testing-security}.md, 세부 명세 §1~7(A~D 승인 확인), 진행 §12, 결과 §4a, 인수인계_메모.md. 신규 선택 OFF.
- [시안](시안/WP-7R-4b_시안.html) 사용자 A 확정. 배치 약속은 다음과 같다.

|상태|390·768·1150·1280|맞춤|
|---|---|---|
|비로그인·정상·업데이트·서버 미지원·중단·검토·확인·처리 중·실패|모두 설정 1열, 로그인 동기화 카드 안 대기 수 아래 펼침. 두 값→선택→결과→대상 1건 폐기 재확인, 나중에 결정|settings-card:left,right 기존 버튼 유지, sync-review:left,right 검토 행동|

#### 변경 경계와 근거

- app/src/data/localDb.web.ts(v4, versionchange 닫기, blocked 시 기존 DB 보존), sqliteDb.ts(v1→2는 PRAGMA만, 신규 설치만 CREATE, 실패 연결 폐기). 구 DB의 메타 이관은 notes.ts init에서 기본 노트 확인과 같은 트랜잭션으로 재진입할 수 있다.
- app/src/data/syncWrite.ts:87·98·171·199·242(신규) 및 notes.ts:911·982·1004·1070·1125. syncWriteV2에 소유자·계정 세대·기준·로컬 세대·원본 URI·후보·선택·전송 번호를 저장한다. 미확정 송신 전 기록, 확인과 dirty 해제를 함께 처리한다. 기존 clean/dirty의 미확인 기준은 unknown, 직접 생성 ID만 absent. 교체·정리 시 보류 참조 보호, ZIP은 현재 행의 파일만 포함한다. 동일 시각·다른 세대 취소, 보류 중 교체 거부, 확인한 개수·소유자·세대 재검사. 열람 전용 seenCount는 DEF-018대로 단독 전송하지 않는다.
- app/src/data/v1Client.ts 및 syncEngine.ts:350·371. 인증 후 별도 no-store pull, 단일 버전 2 헤더·bookBases, 500행별 전송과 응답 집합 검사, push cursor 무시, 거절별 보류·Retry-After, 별도 cursor 0 전체 조회와 확인 직전 재조회. app/src/pwa.web.ts는 Web Locks 지원 브라우저에서 탭 간 복구와 송신을 직렬화하고 인증 계정 변경을 감지한다.
- app/src/app/{settings,settings.web}.tsx, app/src/features/settings/{useWriteReview.ts(신규),settings.module.css,useLoginFlow.ts}. A안 동기화 카드, 기존 식별자 유지, 원격 기본 비교·필드 선택·결과·대상 1건 재확인·나중에 결정, 교체 전 기존 계정 검토 안내. 명세/WP-7R-4_구현명세.md에 A 선택 기록, 시안/WP-7R-4b_시안.html 후보 유지. 삭제 충돌의 별도 사본은 연결된 활성 항목이 없고 신규 저장 가능한 일반 노트만 허용한다. 연결 항목은 임의로 이동·복제하지 않고 관계를 정리할 때까지 보류한다.
- app/src/data/{notes,sqliteDb,syncEngine,v1Client}.test.ts, app/test/e2e/layout/write-review.spec.js(신규). 기존 자동 덮어쓰기 기대를 보존 단언으로 교체, v2 생성 fixture와 unknown 분리, U-81 충돌은 후속 배치 중단 → 명시적 배치 병합 → 재전송으로 확인한다.

#### 타깃 증거

2026-12-30 17:45~18시대 KST, Mac Darwin 27.2.0 arm64, Node v24.16.0, main b7e06cee210b56dbd73edde583d8075e71477ac9 + 미커밋. 계정은 합성 A/B·owner/other. 선택 OFF, 운영 접속 없음. 아래 D=/tmp/wp74b, 빌드 도구 R=~/Documents/RemoteBuild/desk. D의 파일은 이 Mac의 일시 증거이며 Git에 넣지 않는다.

|검사|명령·종료·관찰|
|---|---|
|Red|app에서 node_modules/.bin/vitest run src/data/{sqliteDb,syncEngine}.test.ts -t 'V[3456] ' → 1, 8 실패(D/red). 배치 약속 후 bash $D/e2e → 1(D/redUI), v3 기존 코드 설정에서 대기 0건·검토 버튼 없음.|
|Green|app에서 bash $D/run green10 = node_modules/.bin/vitest run src/data/{sqliteDb,syncEngine,notes,localDb,v1Client,exportZip}.test.ts → 0, 6파일 167 통과. 누락된 로컬 의존성은 npm install --ignore-scripts --no-audit --no-fund --no-save로 복구, package와 lock 변경 없음. npm run typecheck / npm run lint 각각 0(typefinal·lintfinal).|
|V3·V5·V6|응답 유실 후 재조회와 증분 pull, 지연 응답 무효화, 1001건 중 두 번째 409 뒤 미확인 501건 유지, 재접속·타이머·재로그인 추가 push 0, 400/403/412/429/503·확인 누락/초과/중복·페이지 오류·동일 시각 재편집·quota·표지 재선택·삭제 사본·A→B→A 확인. 별도 복사본에서 실제 ZIP 생성·해제와 같은 ID 계정 교체 후 A 파일·후보·이름 비노출 확인(vitest run src/data/exportZip.test.ts -t 'V6 owner' → 0, D/ziptest).|
|실제 변이|D/mutation에 app/src 복사, python3 ../mut.py. 0 로컬 세대 비교 제거, 1 지원 헤더 무조건 true, 2 dirty 격리 우회 → 일반 mergeRows로 원본 소실, 3 계정 교체 차단 제거, 4 후보 재확인 제거, 5 기존 Book 기준 null. 각 타깃 종료 1(D/mutation0~5), 매번 finally 원복. bash ../run restored → 0, 167 통과, diff -qr app/src $D/mutation/src 일치 확인 후 별도 ZIP 시험만 사본에 추가.|
|V4 웹|Chromium 161.0.8219.4. 기존 로컬 export SW 2294cd4b8d4e · IndexedDB v3. node $D/old.js → 0, 캐시 셸 오프라인 재시작→이름 편집→재연결, 헤더 미표시 push에 합성 412·dirty 유지, v4 승격 뒤 실제 구 탭 저장 거부(oldlog). node $D/round.js → 0, 같은 origin에서 구 셸→4b export 교체, 합성 서버의 zine-3에 이름만 전송 1회, 재시작 후 대기 0. A.zip CRC 및 data.json의 새 이름·zine-3 확인. 구 앱용 인증·서버 응답은 로컬 대역.|
|웹 표준 빌드·A안|$R web → 0, 274개 소스 검증 SHA-256 07427df4133139646489003dc928a6873ce6533115182524f7256e6b78b37a76, SW 7bc26b15c696 precache 67, runs/check/dist를 D/dist에 복사. index.html SHA-256 7b0e4bbfce4dc53ee0b96f0449a01bfff79489e16c4f4eeec73a70f8cd76605e. bash $D/e2eprod → 0, Playwright v3 연결 유지·blocked·닫기·재시도·파일 abc 유지·검토 취소/재시도·결과·재확인·v3 VersionError. D/screens-prod/.../review-{390,768,1150,1280}.png에서 한 열·카드 좌우·한 개 주 행동·대기 1건·양쪽 값 확인. 개발 Metro의 기존 SettingsScreen.web.tsx:24 이벤트 핸들러 경고는 배포본 캡처에 없음. 사용자 조작용 격리 Chromium에서 A안 열어 둠(D/demo.js).|
|V4·5 iOS|/tmp 별칭으로 위젯 모듈 경로 불일치 후 ~/Library/Caches/desk4b.ChB42Y/iosapp 격리 사본에서 npm ci 의존성, expo prebuild -p ios --no-install, pod install, bash $D/ios → 0. xcodebuild Debug iphonesimulator arm64 CODE_SIGNING_ALLOWED=NO, dd/Build/Products/Debug-iphonesimulator/DONTCLEANMYDESK.app 및 debug.dylib·위젯·공유 확장 설치본 cmp 일치. xcode2.log CoreModule internal 경고. 기본 simctl device set 초기화 오류로 별도 --set $D/sim, iPhone Duo 27.2 사용. 초기 bootstatus Data Migration Failed 기록이 있어 이후 실행·화면·실제 DB를 별도 확인. 동일 Debug 네이티브 셸에 4a HEAD JS로 구동해 v1 생성(old1.png), 종료 뒤 합성 dirty와 파일 주입, 4b 재빌드·설치 후 새 JS 구동. D/before·after에서 v1→2, issue·cursor 42·SHA-256 239a491255aee4a6fa0dd2359376023b1893026a53180a798b842b2c1c8666f0 유지, unknown·held·review 확인. 실제 배포 구 앱의 인증 왕복과 구분한다.|
|추가 경합·오류|격리 복사본에서 vitest run src/data/syncEngine.test.ts -t '4b supplemental' → 0, 5 통과(D/extra). 양쪽 다른 필드 자동 합성·같은 필드 명시 선택, 합성 기준 R.updatedAt에 +1, 일반 403 forbidden과 413, 거절 상태 기록 실패 후 재조회·원문 자동 재전송 0. D/new.png에서 업데이트 후 합성 노트가 보이는 것까지 확인하고 격리 iOS 시뮬레이터 종료.|
|Android 표준 빌드·설치|$R android → 0, 웹과 동일한 274파일 SHA, assembleDebug x86_64 BUILD SUCCESSFUL 376 tasks. $R apk → 0, ~/Documents/RemoteBuild/artifacts/20261230-181443/desk-debug.apk, evidence/20261230-181433/apk.sha256, emulator-5564 설치 base.apk의 adb shell sha256sum 모두 2564d3ca328d7cb59cd70f5a7eee4ce8491feb4c752f6843fbfb0dcddb24f1c0 일치(D/installsha). 같은 실행 ui.log·PNG·XML에서 홈→더 보기→설정(비로그인)→홈 PASS, pid 1639. uuid·eslint 폐기 예정, Gradle 10 비호환 예정 경고. D/android.|

#### 판정·인계

- 4b 클라이언트 V3~6 타깃 및 웹·앱 표준 빌드 통과. 4a 서버 결과를 이번 실행으로 계산하지 않았다. 운영 프록시, 배포 구 앱과 실제 서버·독립 두 기기 왕복, 로그인된 네이티브 검토 화면 직접 조작, 실기기, R-2 전체 수용은 미검증이다. 사용자 A안 선택 확인, 적용 후 사용자 조작 판정은 별도다. 4c·새 표지 선택 개방·12/14 사진 가로 이탈 수정·전체 회귀·결과 파일·커밋·push·PR·CI·머지·배포 미실행.
- git diff --check 통과. step/WP-7R-4b HEAD b7e06ce 미커밋, staged 0. 이번 대상은 위 app 17개와 이 진행 파일·세부 명세·시안 3개. 기존 사용자 변경(계획/상용_서비스_계획.md, 상위 명세/영향목록, server/bin/, 중앙 config) 제외.
- **주니어 4단계 대조·추가 검증 (2026-12-30):** `~/Documents/RemoteBuild/evidence/20261230-181433/inputs.json` 기준 `app/` 274개 파일 SHA-256 0건 불일치, 대상 20개 파일 UTF-8/LF·비밀값 부재·`git diff --check` 통과, `cd app && node --test test/design_rules.test.js test/guardrail_checklist.test.js` 15/15 통과 확인. 결과 §4b·인수인계 메모 작성 후 PR 게시 및 CI·리뷰 대기 진행. 전체 회귀 미실행 — 중간 step 끝(`WP-7R-4c` 4단계)에서 1회 일괄. 머지는 사용자.

#### 2026-12-31 PR #59 시니어 3-P · P2 네 건

- 마감 종류는 WP-7R-4b 최소 step 보완. 시작 시 `gh pr view 59 --json headRefName,headRefOid`와 로컬 모두 `step/WP-7R-4b` · `ec61636f52b60acf02e766e66e60862ed709e86c`. [기존 CI](https://github.com/choise-hun/dontcleanmydesk/actions/runs/52742758172) 통과는 사용자 제공 정보이며 이번 수정 검증과 분리한다.
- 미커밋 4파일은 `app/src/data/{syncEngine.ts,notes.ts,syncEngine.test.ts}`와 이 진행 파일. 기존 계획/상용_서비스_계획.md, 미추적 WP-7R_{구현명세,영향목록}.md, server/bin/, 중앙 config 보존. 서버 API·DB 변경 없음.

| PR #59 지적 | 판정·근거·수정 | Red → Green (syncEngine.test.ts) |
| --- | --- | --- |
| [5097680649](https://github.com/choise-hun/dontcleanmydesk/pull/59#discussion_r5097680649) | 반영. V1SyncStore.kt:216–261에서 저장 행 불변·배치 충돌 없음이면 두 목록 모두 비어 있다. syncEngine.ts:89–117,415–438에서 누락 collage만 기존 pullAll로 재확인한다. 해당 배치당 cursor 0부터 계정 전 페이지 추가 조회 비용이 있다. notes.ts:383,1097–1118에서 markSynced 선택 인자 noOps로 받은 서버 행과 배치·삭제 상태 일치, 두 시각 비감소, 세대·전송본을 검사하고 서버 base와 로컬 openedAt을 보존한다. | :689 동일값과 시각만 전진한 경우 missing_ack → 대기 0. 배치 변경·삭제 차이·행 부재는 보류, 증분 cursor 유지. 중간 구현에서 삭제 차이를 허용하던 실패도 수정. |
| [5097680662](https://github.com/choise-hun/dontcleanmydesk/pull/59#discussion_r5097680662) | 반영. syncWrite.ts:365의 compare 결과를 받는 notes.ts:955에서 같은 트랜잭션의 쓰기·삭제를 합산한다. :446,1135,1215에서 활성 기본 책상 선택 규칙을 공유한다. | :717 서버 강등 수락 직후 default → other. 후속 pull 없이 확인. |
| [5097680664](https://github.com/choise-hun/dontcleanmydesk/pull/59#discussion_r5097680664) | 반영. syncEngine.ts:591에서 countUnsynced로 미업로드까지 확인하고 차단 시 새 세션을 종료한다. | :736 unsupported, pending 0, 업로드 1에서 blocked false → true. 외부 노출 건수 0, 원본 대기 1 유지. |
| [5097680667](https://github.com/choise-hun/dontcleanmydesk/pull/59#discussion_r5097680667) | 반영. notes.ts:1106에서 동일 세대 항목 승인 비교에만 DEF-018의 seenCount·lastSeenAt 차이를 제외한다. 전송 원본 base와 현재 열람값을 각각 보존한다. | :754 push 중 열람 후 dirty 잔류 → 해제. 다음 동기화 포함 push 1회. |

- macOS Node v24.16.0 · 합성 owner/other, 메모리 DB·HTTP 대역. 증거 D=`/tmp/desk59.V9rU1y`. app에서 `node_modules/.bin/vitest run src/data/syncEngine.test.ts -t P2` 수정 전 4실패·대조 1통과(rc 1, red), 추가 경계 redNewer·redDeleted 각각 rc 1, 최종 8/8(rc 0, finalP2). `node_modules/.bin/vitest run src/data/{syncEngine,notes}.test.ts` 134/134(rc 0, finalSuites, P2 포함). `npm run typecheck`, `node_modules/.bin/eslint src/data/{syncEngine,syncEngine.test,notes}.ts` 각각 rc 0(typesFinal, lintFinal).
- 표준 빌드 `~/Documents/RemoteBuild/desk web`·`android` 각각 rc 0(D/web, D/android). 274개 입력 검증 SHA-256 0ab1a7b8775788132c268d32b731846f85b00e1dd60dad5993cd79fea4c3c16c. dist/index.html·sw.js BUILD_ID 0c2a163178fa, precache 67. Android Gradle 폐기 예정 옵션·API 경고, 376 tasks 성공. `desk apk`로 받은 ~/Documents/RemoteBuild/artifacts/20261231-091944/desk-debug.apk와 evidence/20261231-091939/apk.sha256 일치(2564d3ca328d7cb59cd70f5a7eee4ce8491feb4c752f6843fbfb0dcddb24f1c0). API 35 설치 성공, Metro 실행, ui.log·PNG·XML 홈→더 보기→설정→홈 PASS(pid 1654). 비로그인 기본 동선만 확인.
- **읽지 않은 범위 = 미검증.** PR 전체·전체 회귀·별도 변이·실서버/실기기 동기화·iOS·로그인 UI·배포 미실행. git diff --check 통과, staged 0. 주니어 4단계는 위 4파일 검토와 누락 표적 검사만 보완하고 결과 §4b 갱신, 커밋·push·기존 PR #59 갱신, 네 스레드 답글/해결 판정, `bash ~/config/bin/pr-wait.sh 59`로 최신 head CI·새 리뷰 확인 후 인계한다. 전체 회귀는 4c 4단계, 머지는 사용자 담당.
- **주니어 4단계 3-P 마무리 대조 (2026-12-31):** `evidence/20261231-091939/inputs.json` 기준 `app/` 274개 파일 SHA-256 0건 불일치, `apk.sha256` 일치(`2564d3ca...`), `ui.log` PASS(`pid 1654`), `/tmp/desk59.V9rU1y/` Red→Green·134/134·typecheck·eslint·웹 빌드(`0c2a163178fa`) 대조 및 `node --test test/design_rules.test.js test/guardrail_checklist.test.js` 15/15 통과 확인. 결과 §4b·인수인계 갱신 후 기존 PR #59 갱신, P2 4스레드 답글·resolve, `pr-wait.sh 59` 확인 진행. 전체 회귀 미실행 — `WP-7R-4c` 4단계에서 1회 일괄. 머지는 사용자.

### 12.3 WP-7R-4c 시니어 (2026-12-31, 중간 step 끝)

- 착수 전 gh pr view 59 --json state MERGED, git fetch origin main, main ff-only b7e06ce → 39270e0, step/WP-7R-4c 분기. 인수인계_메모와 §12·결과/WP-7R-4_새표지쓰기 §4a~4b 대조, 충돌 없음. 기존 계획·미추적 상위 명세/영향목록·server/bin/·중앙 config 보존. WP-7R-4_구현명세 §5~7 A~D 승인 확인. 일반 OFF·R-2 보류.
- 사전 열람 AGENTS.md, app/AGENTS.md, CLAUDE.md, DESIGN.md, .team_docs/{문서_운영,협업_시니어주니어,프롬프트_템플릿_4단계,프론트_정렬규격}.md, .team_docs/rules/{backend-kotlin,frontend-design,frontend-layout,frontend-state,frontend-ux,testing-security,ui-preview,ux-standards}.md, Expo SDK 58·llms.txt·environment-variables. 상위 명세 §4와 확정 S-05 적용.
- 배치 약속 BookSheet.web.tsx:286–301 / BookSheet.tsx:194–200 기존 표지 색 그룹에 일반 ON만 8개 뒤 백지·콘크리트·슬레이트·먹 순으로 이어 붙인다. 기존 열·줄바꿈·미리보기·CTA 유지, 마지막까지 방향키·터치 도달. notes.ts:781,1837–1891에서 로컬 BookInput에 선택적 원본 행을 받아 같은 트랜잭션에서 필드 경합 검사. exportZip.ts:91 이후 양 경로는 행 전체 직렬화, 변경 필요성 검증.

#### 구현·검증 기록 (시니어, 미커밋)

- 기준 SHA 39270e0080e4e0ff95bb72878fd901d5d2879769 + 작업 트리. 이하 D=/tmp/wp74c, 2026-12-31 KST, macOS 27.2.1 Node 24.16.0 / Chromium 161.0.8219.4 Playwright 1.66.1 / iOS 27.2 Duo 시뮬레이터 / 원격 Android API 35. 합성 계정만 사용. 명시한 초기 실패·변이 외 최종 명령 rc 0. D는 로컬 임시 증거이며 Git에 포함하지 않는다.
- app/src/data/notes.ts:125,206,619–645,786,988,1873–1908 · EXPO_PUBLIC_ZINE_WRITE_ENABLED 문자열 true만 허용. 기본 책상·중단은 최신 meta와 행을 읽는 트랜잭션에서 거절. 재기동 시 zinePaused 복원. 선택적 original과 현재 필드 비교로 동일 시각에도 비중복 편집만 합성, 충돌은 book_changed로 입력 유지. DB·서버 계약 변경 없음.
- app/src/features/books/{BookSheet.web.tsx,BookSheet.tsx,cover.ts,useCoverSelection.ts(신규)} · 시트 최초 대상과 선택 ID 고정, 12→8 전환 시 대응 순번이 없으면 첫 단색, 미선택 표지·이미지·속지는 원값 보존. 새 4종 이름과 방향키 포커스. app/src/data/{syncWrite.ts:160–198,syncEngine.ts:362–378,465}, app/src/features/settings/useWriteReview.ts:27–37 · 4b의 16종 한정 가드로 재시도 불가했던 보관 zine에 대해 검토 UI·저장소 허용 기준 일치, 기준 불명 재선택 가드 유지. 중단 검토 완료 후 첫 재시도 한 배치. exportZip.ts:91–130의 두 경로는 원값을 그대로 내보내므로 제품 변경 불필요.
- 타깃 변경 app/src/data/{notes.test.ts,syncEngine.test.ts}, app/test/e2e/layout/zine-write.spec.js(신규). 12:25–12:34 Red D/red 2실패, redUI 8≠12(4b 출력), redretry sync_reselect_cover. 초기 타입 firstKind 참조, E2E li 대신 실제 표지 button 지정 수정. app에서 node_modules/.bin/vitest run src/data/{sqliteDb,syncEngine,notes,localDb,v1Client,exportZip}.test.ts 178/178 (g2), npm run typecheck·npm run lint (types2,lint2). D/client 격리 사본 python3 ../mut.py 로 중단·최신 이름 보존·명시 true·중복 편집 검사 각각 제거 → mut0~3 모두 rc 1, 복원 후 notes.test.ts -t V7 2/2 (restored). 기존 단언 완화 없음.

| ID | 시각·설정·계정·명령과 실제 결과 (상대 증거 경로 D) |
| --- | --- |
| V1 | 12:24 Linux PostgreSQL 17 격리, 합성 A/B, OFF 먼저. 이전 임시 DB 설정 부재로 첫 backend rc 1(server.log, 이전 XML 제외), 전용 DB 생성 후 bash D/run pg '' → ~/Documents/RemoteBuild/desk backend 임시 Gradle 필터 V1SyncTest 15/15 + V1AuthTest.T1* 1/1, 빌드 파일 원복(pg.log,pg.xml,pg-auth.xml). 인증·버전·본문·OPTIONS 확인. Chromium 실제 OPTIONS·pull 헤더·push 200(probe.log), 무버전 412. 4a 변이 결과는 §12.1 참조. |
| V2 | 같은 실행. 새 시각·잘못된 기준·부분 반영·상한·다른 소유자·기본 책상·OFF/ON store, 네 테이블 불변 단언 통과. 12:36–37 delta, 별도 Ktor OFF→ON 실증은 V7. |
| V3 | 같은 실행 잠금 경합·취소·rollback·재전송 통과. g2 응답 유실·추가 기기 pull 검증. Ktor 시험 서버는 D/Probe.kt, startserver, 4a 코드의 testDeps와 격리 PG·파일 저장소, 합성 JWT, loopback 전용. |
| V4 | 12:32–38 구 웹 SW 2294cd4b8d4e IDB v3, node /tmp/wp74b/old.js 및 node round.js(HTTP 대역, oldlog·roundlog, 오프라인 캐시 재실행·구 탭 저장 거부·v4 교체·이름 반영 1회). node realold.js는 실제 gamma 행과 파일을 v3에 넣고 오프라인 이름 변경 후 실제 Ktor 412 두 번, dirty 1·28,156 B 유지, 서버 불변(realold.log). 설치된 iOS Debug에서 git archive b7e06ce app/src 구 JS와 oldapp.tsx → gamma 이름 수정·전송 412 두 번 → 같은 컨테이너 4c JS 교체, user_version 1→2, pending 1·cursor 1317·파일 SHA 동일·review 보류(old-ios.json,new-ios.json,prevdb,afterdb). 실제 구버전은 zine-3 유지. cover-1 강제 손실은 별도 verify.py OFF/ON 412. |
| V5 | 12:32 g2 및 review.log, owner. v3/v1 이관·두 번째 배치 실패 501건 잔류·재시작·400/403/412/429/5xx·quota·연결/타이머 중복 방지 통과. mergeRows 우회 변이는 §12.2 증거이며 이번에 반복하지 않음. |
| V6 | 12:32–38 owner/other. g2 동일 시각·계정 전환·후보 교체·업로드 보호와 격리. WP2_BASE_URL=http://127.0.0.1:18089 playwright test test/e2e/layout/write-review.spec.js 1/1(v3 blocked·검토 취소·선택 반영, review.log, review/). 설정 로그인 UI는 웹 대역, 실제 타 계정 파일 요청은 V9. |
| V7 | 12:33–39 bash D/ui 18135 false finalOff 및 18136 true finalOn 각각 10/10(320/390/768/1150/1280 양 모드, finalOn/ 하위 choices.png·정렬·방향키·접근성 이름·그룹 전환·저장 후 재실행), 같은 OFF에서 book-sheet.spec.js -g R2 6/6(R2.log). D/direct.tsx 및 directIOS·directAndroid 격리 SQLite, ON 20종·기본 책상 거절 → OFF 4개 거절·기존 이름 변경과 속지 보존(ios/ android 각각 -true.json·-false.json). sheet.tsx에서 실제 BookSheet 렌더, iOS는 시험용 스크롤·키보드 닫기, Android ADB 조작. iosKeyboard/iosLight/iosDark.png, and0/andLight/andDark.png·xml 확인. Android 백지 checked→먹 checked, 네 이름 노출. D/retry.sh, SW 번들 c75d55184025, delta OFF 403 5건 보존·직접 추가 cover_invalid → 검토 재시도 403 5건 유지 → ON 수동 확인 후 pending 0, cursor 1323 재기동 유지(delta.log, delta-*.json, probe.log). |
| V8 | 12:39–40 최종 소스, bash D/last 및 python3 verify.py omega sigma (last.log,lastrc,finalverify, {omega,sigma}-{A,B,check,restart}.json, control2.log). 검증 ON, 웹 전용 진입 번들 c75d55184025·iOS Debug Metro, 실제 IndexedDB·SQLite·syncEngine·v1Client·Ktor·격리 PostgreSQL·서명 파일 전송. A 네 ID + 속지 3종 + zine-3 이미지 업로드 → B 빈 저장소 cursor 0부터 hasMore=false, 다운로드와 Image onLoad → 네 이름만 변경·push → A 증분 수신과 B 재시작 후 서버 재조회 대조. omega iOS→웹 1329→1335, sigma 웹→iOS 1341→1347, 각 pending 0. 초기 브라우저 storageState 방식에서 Blob 소실로 폐기, 영속 프로필로 재실증. 일반 로그인 화면을 거치지 않고 별도 시험 진입점으로 합성 세션과 동작 주입. |
| V9 | V8 동일 시각·명령, {omega,sigma}-{ios,web}.zip 네 개 실제 해제, data.json 서버 전체 Book ID 집합 및 네 행 ID·이름·coverPreset·themeId·coverRemoteKey·updatedAt 일치. coverLocalUri 대응 파일 1개씩 28,156 B, 원본 SHA-256 fe6d86497bb454914911ea9f43740ce3d003a3c18c134ab879f58d5d39e79dc2 일치. 교차 계정 자료 0, 타 소유 파일 GET 403. iOS는 시험 사본에서 공유 창·완료 직후 삭제만 제외하고 생성 파일 직접 회수. ZIP 가져오기·시스템 공유 성공을 뜻하지 않음. |

#### 표준 빌드와 다음 행동

- 12:33–35 ~/Documents/RemoteBuild/desk web → android → apk (D/web,android,apk, 모두 rc 0). 웹 기본 OFF dist/index.html·sw.js BUILD_ID 9e18fc6bb402, 격리 runs/check에서 EXPO_PUBLIC_ZINE_WRITE_ENABLED=true npm run export:web d444ba0fe6a6, 각각 precache 67. Android 376 tasks 성공, Gradle 폐기 예정 옵션 경고. ~/Documents/RemoteBuild/evidence/20261231-123512/{inputs.json,apk.sha256,ui.log,*.png,*.xml}, artifacts/20261231-123513/desk-debug.apk SHA-256 8be4bebd9011def7be8c1809b59ff325486a0a29a2cdb516b521e9bf56020a5a 일치. 입력 276개 SHA 불일치 0, 입력 목록 SHA-256 85e44a50263266612294d4e7ac4e5f7fd735bf5bc2abb6b28f572ff54a032793. 설치 후 홈→더 보기→설정→홈 PASS pid 1656. 추가 시험 후 ADB reverse·라이트 모드·기본 앱 복구.
- iOS 네이티브 변경 없음. 기존 격리 생성 워크스페이스 ~/Library/Caches/desk4b.ChB42Y/iosapp/ios에서 xcodebuild -workspace DONTCLEANMYDESK.xcworkspace -scheme DONTCLEANMYDESK -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath ~/Library/Caches/desk4b.ChB42Y/dd ARCHS=arm64 CODE_SIGNING_ALLOWED=NO 성공, Debug-iphonesimulator/DONTCLEANMYDESK.app 실행 파일 확인(D/xcode.log,xrc, Expo RCTHostDelegate 경고). 현재 JS는 별도 Metro 시험 사본으로 제공. 임시 시험 서버·DB·시뮬레이터 종료.
- **미검증·보류** V7 웹 접근성 이름·방향키 및 Android XML checked·터치, iOS 화면 확인과 실제 VoiceOver/TalkBack 음성 낭독은 구분한다. 실제 음성 낭독·iOS 손 조작·물리 기기·운영 로그인/배포 미실행. 신규 표지 일반 OFF 및 R-2 전체 수용 보류 유지. 12/14 사진 가로 이탈·WP-8 무변경. 전체 회귀·커밋·push·PR·CI·머지·결과 파일 갱신 미실행. git diff --check 통과, staged 0, 앱 11파일과 이 진행 파일 미커밋.
- 다음 행동: 주니어 §4, 마감 종류 중간 step 끝. 위 12파일만 검토해 V7 미확인 범위를 가능한 환경에서 보완, 전체 회귀 1회와 문서·PR·CI/리뷰 마감. 미확인 상태를 통과 처리하거나 일반 개방하지 않는다. 원래 사용자 변경·별도 결정 보존. 사용자 머지.
- **주니어 4단계 대조·전체 회귀·마감 (2026-12-31, 중간 step 끝):**
  - `~/Documents/RemoteBuild/evidence/20261231-123512/inputs.json` 기준 `app/` 276개 파일 SHA-256 0건 불일치, `desk-debug.apk`·`apk.sha256` 일치(`8be4bebd...`), `ui.log` PASS(`pid 1656`), `/tmp/wp74c/` 로그·스크린샷 대조 완료. 실제 VoiceOver/TalkBack 음성 낭독·iOS 직접 손 조작(`idb` 미설치)·물리 기기는 환경 제약으로 미검증 유지.
  - 전체 회귀 1회: `app/` `typecheck`·`lint`·`vitest run`(28파일 379/379)·`node --test`(18/18) 통과, `server/` `~/Documents/RemoteBuild/desk backend` BUILD SUCCESSFUL(46파일). 웹 E2E(표준 OFF `/tmp/wp74c/off`, SW `9e18fc6bb402`) 11개 spec 236건 중 발견한 `capture.spec.js` E-16(IDB v3→v4 기대값, 2건)과 `book-sheet.spec.js` R1(`reload` 전 `/` URL 복귀 대기, 1건)을 수정해 오프라인/비로그인 대상 228/228 통과. `wp5r-2.spec.js` 로그인 구간 8건(Supabase env 미주입)·`sync-settings.spec.js`·`collage-preview.spec.js`·`example.spec.js`는 환경/대상 분리로 미실행 기록.
  - 결과 §4c·인수인계 메모 갱신 후 `step/WP-7R-4c` [PR #60](https://github.com/choise-hun/dontcleanmydesk/pull/60) 생성 및 `pr-wait.sh 60` 완료(코드 head `b603eee` CI 통과·자동 리뷰 지적 0건). 일반 신규 표지 OFF·R-2 전체 수용 보류·12/14 사진 가로 이탈 미수정 유지. 머지는 사용자.

### 12.4 WP-7R-4 독립 적대적 관문 (2026-12-31)

- **판정: 조건부 통과.** S1 0건. S2 4건(`DEF-044`~`DEF-047`)은 모두 이 세션에서 수정했고 **미커밋**이다. `DEF-046`·`DEF-047`은 2026-12-31 사용자 결정으로 고쳤다. 수정은 리뷰한 세션이 했으므로 수정분 확인은 자체 점검이다. 이 관문만으로 개방하지 않는다.
- **수행:** Claude Opus 5.6(`claude-opus-5-6`), 구현하지 않은 새 세션. 구현도 Claude(시니어)라 같은 회사 모델이다. 하네스 §5.1의 새 세션·7항목 재실행·실제 변이 3곳 이상을 채웠다.
- **기준:** 사용자가 PR #60을 머지했다(`e0b7eac`, `723360e`와 파일 차이 0). `main`에 ff-only로 동기화했고 기존 미커밋 파일은 해시가 그대로다.
- **증거:** `~/Documents/RemoteBuild/evidence/20261231-WP-7R-4-gate/`(반례 목록·공격 시험·변이 로그·화면). 명령과 결과는 [결과 §5](결과/WP-7R-4_새표지쓰기.md)에 있다.

| ID | 등급 | 내용 | 처리 |
| --- | --- | --- | --- |
| DEF-044 | 동기화 · S2 | 요청이 서버에 닿지 못한 경우(오프라인 편집, 전송 중 앱 종료)에도 `review`로 잠겼다. 온라인이 되어도 설정에서 풀기 전까지 이후 편집까지 전부 전송되지 않았다. 데이터는 남는다. `e449750`에서는 같은 시험이 통과하므로 WP-7R-4의 회귀다. FR-SYN-03·NFR-05, 명세 §4.1 재조회·§4.2-2 | 수정(미커밋). `syncWrite.ts`·`syncEngine.ts`에서 응답을 받지 못한 전송을 구분하고, 재조회한 서버 행이 기준과 같으면 이어서 보낸다. 다른 필드 변경은 합치고 같은 필드는 검토로 남긴다. 회귀 시험 4건(수정 전 3건 실패) |
| DEF-045 | 테스트 · S2 | 가드 3곳을 지워도 시험이 통과했다. ① 전송 중 다시 고친 행에 다른 기기 변경이 겹칠 때 검토로 보내기 ② 다른 계정 경로의 파일 거절 ③ 저장된 새 표지 노트의 기본 책상 승격 거절 | 수정(미커밋). `syncEngine.test.ts` 2건, `V1SyncTest.kt` 1건. 제품 코드는 정상이었다 |
| DEF-046 | 요구 충돌 · S2 | 두 기기가 같은 노트의 서로 다른 조각을 **열람만** 해도 콜라주 충돌로 `review`가 걸려 계정 전체 전송이 멈춘다. 요구사항 FR-SYN-04·A-08은 조각 단위 자동 병합이고, 승인된 명세 §4.2-4는 양쪽 변경의 명시적 선택이다 | 사용자 승인 후 수정(미커밋). `syncWrite.ts`·`notes.ts`에서 콜라주를 조각별 최신 값으로 합친다. 시각이 같으면 서버 값, 한쪽만 삭제됐으면 검토. 시험 5건 추가, `U-81` 기대값 변경. 명세 §4.2-4에 결정 기록 |
| DEF-047 | 요구 충돌 · S2 | 서버가 503을 한 번만 돌려줘도 `review`로 잠겨 서버가 복구된 뒤에도 자동 재개되지 않는다. 서버를 재배포할 때마다 그 순간 전송하던 기기가 멈춘다. 기존 V5 시험이 5xx 뒤 재전송 0을 요구한다 | 사용자 승인 후 수정(미커밋). `syncEngine.ts`에서 5xx를 응답 유실과 같이 다룬다. 장애가 이어지면 약 60초마다 한 번 다시 보낸다. 시험 1건 추가, V5의 5xx 기대값 변경. 명세 §4.1에 결정 기록 |
| DEF-048 | 문서 · S3 | 요구사항 7장의 `/v1/sync/push`·`pull`에 `X-Sync-Write-Version`·`bookBases`·412/409/403이 없다(H-DOC-01). `계획/요구사항_정의서.md`·`docs/requirements.md` | 주니어 4단계에서 두 문서에 반영 |

- 중앙 하네스 §6 등록은 그 파일의 기존 미커밋 변경을 보존하려고 하지 않았다. `DEF-044`~`DEF-048`은 이 문서가 원본이다.
- **미커밋 파일(이 세션):** `app/src/data/{syncWrite,syncEngine,notes,syncEngine.test}.ts`, `server/src/test/kotlin/desk/room/V1SyncTest.kt`, 명세 `WP-7R-4_구현명세.md`, 이 문서, 결과, 인수인계 메모.
- **유지:** 일반 신규 표지 OFF, R-2 전체 수용 보류, 12/14 사진 가로 이탈(−0.159px) 미수정, WP-8 미착수, 배포 없음.
- **남는 동작:** 업데이트 전부터 있던 콜라주는 기준이 불명이라 처음 한 번은 설정에서 확인해야 한다. 오프라인·5xx로 재조회를 기다리는 동안 설정에 “변경 확인 필요”가 잠시 보인다.
- **주니어 4단계 전체 회귀·게시 (2026-12-31, `step/WP-7R-4-gate`):**
  - `DEF-048` 반영: `계획/요구사항_정의서.md`·`docs/requirements.md` 7장에 `X-Sync-Write-Version: 2`·`bookBases`·`412/409/403` 및 `collageStates` 동일 시각 서버 우선 규칙 추가.
  - 전체 회귀 1회: `app/` `typecheck`·`lint`·`vitest run`(28파일 391/391)·`node --test`(19/19), `server/` `desk backend`(46파일 BUILD SUCCESSFUL), 웹 `desk web` + 로컬 OFF `export:web`(SW `9b440e0aaa0d`) + Playwright 11개 spec 오프라인/비로그인 대상 228/228, Android `desk verify`→`desk android`→`desk smoke`(`evidence/20261231-151446/` `ui.log` PASS pid 2776, 부팅 직후 `System UI isn't responding` 팝업 닫고 재확인) 통과.
  - 수정·시험과 문서를 분리 커밋해 `main` 대상 PR 생성 후 `pr-wait.sh`로 CI·리뷰 확인. 상세는 [결과 §5](결과/WP-7R-4_새표지쓰기.md).
- **다음 행동:** 사용자가 `step/WP-7R-4-gate` PR을 머지하고 `main`을 안전 동기화한 뒤, 개방 순서(명세 §7) 및 다음 작업(`WP-9-1` 레거시 제거 우선 여부 포함)을 결정한다.

### 12.5 개방 순서·R-2 전체 수용 점검 (2026-12-31, `main` `5b70885`)

**판정: R-2 전체 수용 보류 유지, 일반 신규 표지 OFF 유지.** 사용자가 D1을 권고안(보류 유지, R1~R4 뒤 판정)으로 정했고, 같은 날 R1~R4를 실증했다. R1~R3은 통과했다. R4는 네 표지의 낭독까지 확인했고, iPhone에서 손으로 조작하는 확인이 남았다. 표지·동기화의 새 결함은 없다. 앱 전체에서 VoiceOver가 역할과 상태를 영어로 읽는 문제를 새로 찾았다(아래 "새로 찾은 문제").

R-2 전체 수용과 일반 개방은 다른 결정이다. 수용은 아래 1번(격리 환경 증거)으로 판정하고, 개방은 수용 뒤 2번(운영 준비)과 배포 승인까지 있어야 한다.

| 증거 | 현재 `main`에서의 효력 |
| --- | --- |
| V1·V2, V3 서버 | 유효. 4c(`b603eee`) 이후 `server/src/main` 변경 0건, WP-9-1에서 서버 시험 45건 재통과 |
| V3 클라이언트·V5·V6 | 유효. 이번에 데이터 계층 타깃 6파일 192/192 통과. `write-review`는 WP-9-1 E2E에 포함 |
| V4 구 웹·구 iOS → 412 → 교체 | 유효. 동기화 코드 수정(DEF-044·046·047, PR #61 P1) 뒤 `5b70885`에서 재확인했다(R2). iOS의 보류 해결은 화면이 아니라 엔진 호출로 했다 |
| V7 선택·저장·중단 | **부분.** ON·OFF 빌드 E2E와 VoiceOver·TalkBack 낭독은 확인했다(R3·R4). iPhone에서 손으로 하는 조작과 VoiceOver 두 번 두드리기 선택이 남았다 |
| V8 두 기기 복원 | 유효. `5b70885`에서 iOS↔웹 양방향을 재확인했다(R1). Android 로그인·동기화는 미확인이다 |
| V9 ZIP | 유효. `exportZip.ts` 변경 0건 |

**1. R-2 전체 수용 조건 (격리 환경, 배포 없음)**

- [x] R1 · 현재 `main`의 ON 빌드로 V8 iOS↔웹 양방향 왕복 재실행
- [x] R2 · 현재 `main`으로 V4 구 웹·구 iOS의 412 → 교체 → 보류 해결 재실행
- [x] R3 · ON 빌드 `zine-write.spec.js` 10건 재실행
- [ ] R4 · V7 네 표지의 실제 음성 낭독(iOS·Android)과 iOS 손 조작 — 낭독 확인, iPhone 손 조작 남음
- [ ] R5 · 사용자 수용 결정

**R1~R4 실증 결과 (2026-12-31, `5b70885`, 합성 계정·격리 서버)**

| 항목 | 판정 | 확인한 내용 |
| --- | --- | --- |
| R1 | 통과 | iOS→웹(cursor 18→24)과 웹→iOS(30→36). 네 표지·속지·이미지·이름 변경이 재시작 뒤에도 서버와 같고 대기 0건. ZIP 4개의 이미지 크기·해시 일치, 다른 계정 파일 403, 버전 없는 `cover-1` push는 OFF·ON 서버 모두 412 |
| R2 웹 | 통과 | 구 빌드(`b7e06ce`) 오프라인 재시작 → 412, 서버 불변·미전송분과 파일 유지 → 같은 주소에서 새 빌드로 교체(IndexedDB v3→v4) → 설정 화면에서 "이 기기 이름 반영" → 이름만 바뀌고 표지·사진·속지 유지 |
| R2 iOS | 통과(한계 있음) | 구 앱 코드 412 → 같은 앱 데이터에 새 코드 → 확인 전 push 0 → 보류 해결 뒤 push 1회·대기 0, 표지·속지·이미지 유지. 보류 해결은 **설정 화면이 아니라 엔진 API 호출**로 했다 |
| R3 | 통과 | `zine-write.spec.js` ON 10/10, OFF 10/10. `write-review` ON 1/1 |
| R4 iOS 터치 | 자동 터치 통과 | 시뮬레이터 XCUITest로 네 표지 각각 선택 → 저장 → 앱 재시작 → 재편집 유지. 터치 영역 87×44. **사람 손 조작이 아니다** |
| R4 iOS VoiceOver | 낭독 확인, 선택 미확인 | 쓸기로 초점을 옮기면 백지·콘크리트·슬레이트·먹과 선택 여부를 읽는다(VoiceOver 자막으로 확인). 두 번 두드리기 선택은 시험 도구가 VoiceOver에 전달하지 못했다. iOS 설정 앱에서도 똑같이 반응이 없어 앱 결함의 증거가 아니다 |
| R4 Android TalkBack | 통과 | API 35, TalkBack 15. 한 번 만지면 이름과 선택 여부를 읽고, 두 번 두드리면 선택된다. 네 표지 모두 확인. `먹` 선택 직후 "선택 안됨"이 한 번 표시됐으나 8회 반복에서 재현되지 않았다 |

- 낭독은 자막과 음성 출력 기록으로 확인했고 사람이 소리를 듣지는 않았다. 빌드한 웹은 네 종류(ON, OFF, 시험용 ON, 구버전)다.
- **새로 찾은 문제(수정하지 않음):** iOS VoiceOver가 표지 이름은 한국어로, 역할과 상태는 `radio button, checked`·`Button`·`Heading`처럼 영어로 읽는다. 같은 기기의 설정 앱은 "버튼"으로 읽는다. 앱 묶음에 `ko.lproj`가 없고 `CFBundleDevelopmentRegion`이 `en`이며 `CFBundleLocalizations`가 없어서로 보인다(수정해서 확인한 것은 아니다). 새 표지와 무관하게 앱 전체에 해당한다. `app.json` 변경이 필요해 당시 D3 결정을 요청했다(후속 §12.6).
- **증거:** `~/Documents/RemoteBuild/evidence/20261231-WP-7R-4-accept/`(64MB, 읽는 순서와 무효 자료는 그 안의 `README.md`).
- **남은 R4 확인(iPhone, 표지 ON 빌드):** ① 네 표지를 손으로 골라 저장하고 앱을 다시 켠 뒤 유지되는지 ② VoiceOver를 켜고 표지마다 쓸어서 이름을 듣고 두 번 두드려 "선택됨" 상태로 바뀌는지.

**2. 일반 개방 조건 (R-2 수용 뒤, 순서대로)**

| 순서 | 할 일 | 지금 상태 |
| --- | --- | --- |
| O1 | 운영 배포 별도 승인 | 배포 금지 |
| O2 | 호환 클라이언트를 선택 OFF로 준비 | 코드 준비됨. `EXPO_PUBLIC_ZINE_WRITE_ENABLED`는 빌드할 때 고정되며 `true`만 ON |
| O3 | 전 서버 인스턴스를 버전 강제본으로 교체(표지 OFF), 기존 요청 종료 확인. 운영 주소에서 버전 없는 push 412, pull 응답 헤더, 웹 OPTIONS 확인 | 코드 준비됨, 운영 프록시 미확인. 구 `/api/sync`는 별도 테이블(`docs`)만 써서 `v1_books`를 바꾸지 못한다 |
| O4 | 서버 `ZINE_WRITE_ENABLED=true` | **배선 없음.** `docker-compose.yml`이 이 값을 서버에 넘기지 않아 `.env`에 적어도 OFF다. 개방 작업에서 추가한다 |
| O5 | 선택 ON 빌드 제공 | 서버보다 먼저 내면 새 표지 전송이 403으로 거절되어 동기화가 멈춘다 |

**중단:** 서버 OFF → 선택 OFF 빌드 순이다. 버전 강제·기준 검사·읽기·보류 복구는 유지한다. 서버 OFF는 로그인하지 않은 기기와 오프라인 기기에 닿지 않고, 설치된 앱은 새 빌드로 바꿔야 선택지가 사라진다. 웹 OFF 빌드가 퍼지는 시간은 `PEND-01`(nginx 캐시 헤더, 현재 설정 없음)에 달려 있어 O5 전에 처리한다.

**사용자 결정** (D1은 2026-12-31 확정: 보류 유지, R1~R4 뒤 판정. 당시 대기한 세 항목은 §12.6에서 확정)

| 결정 | 권고 | 대안 |
| --- | --- | --- |
| R5 R-2 수용 | iPhone에서 남은 R4 두 항목을 확인한 뒤 수용 | 두 항목을 `WP-9-2` 실기기 확인으로 넘기고 지금 수용. 빠르지만 실기기에서 문제가 나오면 수용을 되돌려야 한다 |
| D3 iOS 낭독 언어 | 앱의 기본 언어를 한국어로 지정하는 작은 수정을 별도 작업으로 진행하고, iPhone 확인 빌드에 함께 넣는다 | `WP-9-2` 출시 준비에서 처리 |
| D2 개방 시점 | 첫 출시 준비(`WP-9-2`) 안에서 O1~O5를 차례로 진행. 운영에 구버전 사용자가 없어 혼재 기간이 가장 짧다 | OFF로 먼저 출시하고 안정된 뒤 개방. 첫 출시 위험은 줄지만 앱을 한 번 더 배포하고 구버전 혼재를 겪는다 |

- **증거 보관 주의:** V1~V9 원본은 `/tmp/wp74c`(2.2GB)에만 있어 재부팅이나 정리로 사라질 수 있다.
- **점검 때 실행:** PR #62 MERGED 확인, `git pull --ff-only`로 `5b70885` 동기화(기존 미커밋 파일 21개 해시 동일), `node_modules/.bin/vitest run src/data/{sqliteDb,syncEngine,notes,localDb,v1Client,exportZip}.test.ts` 192/192(rc 0). 빌드·E2E·기기 확인은 위 R1~R4 실증에서 했다. 서버 시험 전체와 앱 전체 회귀는 실행하지 않았다.
- **유지:** 12/14 사진 가로 이탈(−0.159px) 미수정, WP-8 미착수, 배포 금지. 제품 코드·설정 변경 없음.

### 12.6 PR #63 이후 결정과 다음 행동 (2027-01-02)

**시니어 · 복잡도 중 · 1단계** 15:34 KST 사용자 채팅 응답으로 세 항목 확정. [수정 명세 §8](명세/WP-7R-4_구현명세.md)이 후속 기준이다.

| 결정 | 확정 내용 | 현재 상태 |
| --- | --- | --- |
| R5 | iPhone에서 네 표지 각각 손 조작·저장·재실행 유지와 VoiceOver 쓸기·두 번 두드려 선택을 모두 확인한 뒤 수용 | R1~R3 기존 증거 유지. R4 두 항목 미확인, R-2 보류 |
| D3 | iOS 기본 언어 한국어 지정을 별도 수정해 R4 빌드에 포함 | WP-7R-4-D3 시니어 · 복잡도 중 제안. 명세 완료, 구현 승인 대기 |
| D2 | 첫 출시 준비 WP-9-2에서 §12.5 O1~O5 순서대로 처리 | 일반 신규 표지 OFF. R-2 수용과 운영 배포 별도 승인 필요 |

- **확인** gh pr view 63에서 step/WP-7R-4-accept → main MERGED(2027-01-01 09:09 KST). git fetch origin main 및 병합 커밋 포함·변경 경로 확인 후 git switch main, git pull --ff-only로 5b70885 → 081afae. 기존 계획·미추적 상위 명세 2개·server/bin/ 총 21파일 SHA-256 일치. 활성 진행 파일과 편집 충돌 없음. 계획:20–25의 이전 진행 상태는 PR #57~63과 차이가 있어 보존하고 현재 판정은 이 절을 따른다.
- **명세 자체 검토** 상위 명세 §3.1과 4 명세 §7의 쓰기 경계 유지. 기본 선택인 백지 재탭과 영어 상태 낭독이 남는 반례를 §8.4~5에 반영했다. 서버는 server/src/main/kotlin/desk/room/v1/V1Auth.kt:101에서 true만 허용하며 docker-compose.yml:8–10에 전달 설정이 없다. O4 배선과 O5 전 PEND-01은 WP-9-2에서 처리한다.
- **변경·미실행** 진행·인수인계·WP-7R-4 구현명세만 로컬 미커밋. 코드·설정 변경, 빌드·시험·실기·전체 회귀·독립 리뷰·게시·배포 미실행. 12/14 사진 가로 이탈(−0.159px) 미수정, WP-8 미착수.
- **다음 행동** §8 계약·불변식·배정에 대한 구현 승인 후 시니어 0단계에서 D3와 타깃 검증을 수행한다. iPhone 직접 조작 결과는 §8.5대로 별도 기록한다. 주니어 4단계 게시 권한은 이번 결정에 포함되지 않는다.

### 12.7 WP-7R-4-D3 구현 · 시니어 · 복잡도 중 · 0단계 (2027-01-02 KST)

- 사용자 채팅으로 [§8](명세/WP-7R-4_구현명세.md) 계약·불변식·배정·구현 승인(15:39 작업 시 확인). §12.6의 구현 대기 해제. 로컬 구현·타깃 검증·진행 기록만 허용. 마감 종류는 WP-7R-4의 최소 step 보완. gh pr view 63 MERGED, git rev-parse HEAD origin/main 및 git ls-remote origin refs/heads/main 모두 081afae5677150b4351d1f97381bc932078f962f. 열린 PR 없음. 인수인계와 활성 작업 대조, 충돌 없음. 기존 변경·미추적 24파일 해시 대조 후 이 파일 끝에만 기록 추가. 결정 문서의 승인 대기 표시는 당시 기록으로 보존.
- 열람한 규칙은 AGENTS.md, app/AGENTS.md, ~/config/rules/execution-principles.md, CLAUDE.md 프로젝트 불변식, .team_docs/ 문서_운영 §2·4~6, 협업_시니어주니어 §1.2·4.1, 프롬프트_템플릿_4단계 §0·4, rules/frontend-state.md, rules/testing-security.md. 상위 명세 §3.1:59–60 및 4 명세 §8 대조.
- 제품 변경은 app/app.json:9–16 본 앱 ios.infoPlist 두 키만. 변경 전 한국어 선언 없음, 변경 후 HEAD JSON에 CFBundleDevelopmentRegion=ko, CFBundleLocalizations=["ko"]만 더한 객체와 Node deepStrictEqual 일치. @expo/config-types/build/ExpoConfig.d.ts:395. src/features/books/{BookSheet.tsx:185–190,cover.ts:20–22,useCoverSelection.ts:9–15}, src/data/notes.ts:620–630의 이름·radio·checked·기본 OFF·기본 책상/보류 차단·cover_invalid 유지. 권한·서명·확장 설정·UI·서버 변경 없음.
- app에서 node_modules/.bin/vitest run src/data/notes.test.ts 85/85, npm run typecheck, npm run lint 모두 rc 0. D=~/Library/Caches/deskD3.mqquwR (Mac 로컬 임시 증거). 추적 앱 파일과 설치 의존성 복제, 기존 ios·DerivedData 재사용 없이 EXPO_NO_DOTENV=1, node_modules/.bin/expo prebuild -p ios --no-install, cd ios && pod install 성공. Xcode 27.3, DONTCLEANMYDESK.xcworkspace / DONTCLEANMYDESK, Release arm64 CODE_SIGNING_ALLOWED=NO. 첫 동시 빌드는 RNDeps 교체 경합으로 양쪽 실패(D/initial), 이후 의존성 교체를 순차 실행하고 로컬 주소 검사 실패 뒤 두 SDK의 재빌드는 일부 동시 진행. 위젯 기본 식별자 안내와 Pods 스크립트·RNReanimated 변환·ExpoAudio Sendable 경고 확인.
- 로컬 주소 Release 보호 검사(app/scripts/api-url-guard.js:3–10)가 두 SDK에서 의도대로 차단(initial/guard-*.log). 로컬 시험 옵션 ALLOW_INSECURE_API_URL=1 추가, API 기본 http://localhost:8787 유지. D/build iphoneos(표지 true), D/build iphonesimulator(미설정), D/onbuild iphonesimulator(true) 각각 bash로 실행, **BUILD SUCCEEDED**(iphoneos.log, off.log, iphonesimulator.log). Hermes 전역 변수 경고 포함. D/verify.py 확인 결과 세 .app 모두 com.choisehun.dontcleanmydesk 1.0.0(1), ko·["ko"], ExpoWidgetsTarget 및 expo-sharing-extension 실행 파일 포함. RCTI18nStrings.bundle/ko.lproj 안 fbt_language_pack.bin 1784 B, Localizable.strings 64 B(사전 항목 0). 언어 폴더만으로 통과 판정하지 않음.
- iPhone용 무서명 Release ON은 ~/Downloads/Desk-WP-7R-4-D3-081afae-ko-ON-mqquwR.ipa, UUID 8DED4305-109D-3ECB-92ED-4EA4C4DE7508, SHA-256 c7212bb7fa9420ce5d241c5dec58ba8d2e4e6c54ecc74f6392e955b9df206bff. D/package로 ditto 압축·unzip -tq·추출 후 diff -qr 원본 일치. 시뮬레이터 ON과 IPA main.jsbundle 전체 cmp는 다름. D/bundlediff에서 경로 길이 14 B 차이 관련 3바이트, 내장 빌드 경로, 마지막 20 B 외 동일. 앞 32 B는 ON끼리 일치하고 OFF와 다름. 실제 iPhone 실행 증거로 사용하지 않음.
- 격리 DeskD3 iPhone Duo iOS 27.2(24B91016s), AppleLanguages ko-KR. 최초 bootstatus Data Migration Failed 표시 후 홈·설정·앱 기동과 설치본을 직접 확인. simctl install, get_app_container 후 D/offinstalled.verify와 off.verify 일치. ON UUID 37FC16BC-08DD-3FCE-BBAB-B55A9683710B, D/compare에서 설치본 본체·JS·plist·두 확장 실행 파일 cmp 일치. 실기기용 IPA와 별개의 시뮬레이터 빌드.
- 기존 R4 uit 재사용. D/uit/run으로 xcodebuild test-without-building U/T/testOff rc 0(일반 신규 노트 기본 표지 8 확인, 네 이름 모두 없음). testOn 첫 실행은 키보드 위 스크롤 실패(onview.png). 격리 시험 도구에서 스크롤 위치만 바꿔 testOn 재실행 rc 0(on2.log). 백지 기본 선택, 콘크리트 → 슬레이트 → 먹 → 백지 자동 탭. 로그 16개 값에서 매번 해당 항목만 checked, 나머지 3개 unchecked 확인. 87×44. 자동 탭을 R4 실기 증거로 세지 않음.

#### R4 실기 기록지 · 두 항목 모두 미실행

- Mac에서 iPhone 17 iOS 27.2.1 페어링 확인. 로컬 Xcode 프로비저닝 프로파일 없음. 서명·등록·기존 설치본 변경 없이 이전 §12의 iPhone 확인 방식인 LiveContainer용 무서명 IPA 준비까지 수행했다. 일반 iOS 직접 설치용 서명본이 아니다. 실기에서는 별도 로컬 시험 컨테이너에서 위 IPA 식별값, 기종·iOS·언어·실행 방식·일시를 기록한다. 운영 로그인·동기화 없이 일반 시험 노트 하나를 만든다. 기존 노트나 기본 책상은 사용하지 않는다.
- VoiceOver OFF에서 초기 백지를 확인한 뒤 아래 순서대로 같은 노트의 표지를 바꾼다. 매번 저장 → 앱 완전 종료 → 재실행 → 같은 노트 재편집 후 표시와 선택을 각각 기록한다. 초기값이 다르면 첫 대상과 겹치지 않게 순서를 바꾼다.
- 같은 iPhone의 한국어 VoiceOver에서 각 미선택 항목으로 쓸어 이동하고 실제 이름·역할·상태를 듣는다. 두 번 두드리고 이전 항목과 새 항목에 다시 초점을 보내 두 상태를 기록한다. 일반 버튼·제목 실제 낭독도 별도 기입한다. 한국어 표현은 의미로 판단한다. 재탭·초점만 이동·자막·자동 터치는 실기 선택 증거에서 제외한다.

| 대상 | 손 조작·저장·재실행 표시/선택 | 실제 낭독 전→후·이전 항목 해제 |
| --- | --- | --- |
| 콘크리트 | 미확인 | 미확인 |
| 슬레이트 | 미확인 | 미확인 |
| 먹 | 미확인 | 미확인 |
| 백지 | 미확인 | 미확인 |

#### D3 판정과 재개

- **D3 부분 개선, 한국어 낭독 기준 미통과.** §12.5의 Button·Heading이 이번 시뮬레이터 VoiceOver 자막에서 ‘뒤로, 버튼’·‘새 노트, 머리말’로 바뀌었다. 백지는 ‘백지, radio button, checked’, 콘크리트·슬레이트·먹은 각 이름 뒤 ‘radio button, unchecked’가 남았다. 실제 음성 직접 청취·실기 선택은 미검증이다. D/uit에서 설정 스위치 위치·화면 재진입 보정(caption·enable 실패 → caption2·enable2 성공), 최초 제스처 알림이 가린 flick2 등은 제외. 알림 해제 후 bash run back Reader/testForward(왼쪽 쓸기 24회) rc 0. 자막 f02~05, f22~23 확인. 시뮬레이터 종료. 보존한 증거 ~/Documents/RemoteBuild/evidence/20270102-WP-7R-4-D3-mqquwR/uit/back/captions.png 및 같은 폴더의 원본 24장.
- **반례 자체 점검 1회.** 일반 컨트롤 한국어만으로 통과시키면 위 영어 상태가 누락된다. react-native/React/Fabric/Mounting/ComponentViews/View/RCTViewComponentView.mm:1587–1610이 역할·상태 문구를 별도로 조합하고 I18n/RCTLocalizedString.mm:71–78은 조회 실패 시 기본값을 쓸 수 있다. 한국어 strings가 비어 있는 것과 실제 영어 출력을 확인했으나 런타임의 구체적 실패 지점은 미확정. RN 번역 리소스·코드 보완은 §8.4에 따라 별도 승인 범위다.
- 변경은 app/app.json, 이 진행 파일만 미커밋. 기존 23파일 해시 및 이 파일 기존 본문 일치. git diff --check 통과. 전체 회귀·독립 리뷰·결과 파일·커밋·push·PR 생성·CI·머지·배포 미실행. R1~R3 유지, R4 두 항목 모두 통과 전 R-2 보류. 일반 신규 표지 OFF, WP-9-2 O1~O5 개방 순서 유지. 12/14 사진 가로 이탈(−0.159px) 미수정, WP-8 미착수.
- **다음 행동** 위 IPA로 R4 기록지 확인, D3 잔여 영어 별도 판단. 주니어 4단계는 게시 승인 후 step/WP-7R-4-D3에서 이번 두 파일과 §12.6 결정 문서의 게시 범위를 대조한다. 기존 계획·상위 명세·server/bin/ 제외. D3 미통과와 R4 미확인을 완료로 바꾸지 않는다.

#### 2027-01-02 18:27 KST 이후 · iPhone 직접 설치 추가 요청

- 사용자 채팅으로 Xcode 직접 설치·조작 앱 설치 및 직접 검증 승인. iPhone 17 iOS 27.2.1 개발자 모드 활성, 기존 동일 번들 ID 앱 없음. D/phone에서 Xcode 개인 팀 자동 개발 서명. 생성된 프로파일 3개 모두 App Groups 배열이 비어 원본 서명은 application-groups 불일치로 실패(sign.log). 저장소·기존 무서명 IPA 유지. 격리 시험용에 한해 bash sign <기기> CODE_SIGN_ENTITLEMENTS= 로 빌드 성공(local.log). 본 앱과 확장 2개 App Groups 권한 미포함으로 위젯·공유 연동 검증 제외. codesign --verify --deep --strict 통과. phone.verify에서 UUID·ko 선언 동일, 표지 ON JS는 기존 IPA와 cmp 일치. 프로파일 만료 2027-01-09 UTC.
- 조작용 XCUITest U-Runner(local.wp74r.U.xctrunner) 서명·설치·프로세스 실행 확인. D/phone/T.swift에 새 시험 노트 하나로 네 선택 각각 저장·재실행·재편집·이전 상태 해제 검사 준비, build-for-testing 성공. 첫 testReady는 Timed out while enabling automation mode. 본 앱 devicectl install은 무료 개발 프로파일 앱 3개 한도(MIInstallerErrorDomain 13, install.log)로 차단. 기존 앱 삭제 없이 사용자에게 자리 확보 방법 확인 요청.
- 18:30 재시도도 testReady rc 65, 동일 자동화 활성화 시간 초과(ready.log, ready2.log). 기기 앱 목록에서 러너 포함 3개 유지, 본 앱 미설치. 실기 조작·VoiceOver·직접 청취 미실행. 자리 확보와 기기 UI 자동화 승인 후 D/phone에서 bash install <기기>, bash run <기기> phone testPhone으로 재개. R4·R-2 보류 유지.

#### 2027-01-02 18:32 KST 이후 · iPhone 17 재개 결과 (위 설치 차단 해소)

- 사용자 삭제 및 UI 자동화 활성화 완료 통지 후 진행. D/phone에서 bash install <기기> 성공(install2.log). devicectl로 실기 설치·프로세스 실행과 앱 목록 DON'T CLEAN MY DESK 1.0.0(1) 확인. Xcode 27.3, iOS 27.2.1 ko-KR, 다크, 개인 팀 개발 서명 Release 표지 ON, App Groups 제외. 위 phone.verify와 동일. U-Runner와 본 앱 모두 기기에 설치. 로컬 시험 노트만 사용.
- bash runner <기기> 및 bash run <기기> phone testPhone으로 백지 → 콘크리트 자동 탭·저장·완전 종료. 첫 실행에서 요청한 숫자 74082328이 실제 입력란에는 7082328로 표시돼 재진입 탐색 실패(첫 검사 실패, 별도 홈 검사와 실행 겹침). home/testHome에서 실제 이름 확인. 기존 시험 노트 7082328만 대상으로 resume/testResume rc 0. 콘크리트 재편집부터 슬레이트 → 먹 → 백지 각각 다른 값으로 선택·저장·terminate → launch → 같은 노트 재편집 성공. python3 check.py로 두 로그의 선택 전·후·재시작 9묶음 36개 checked/unchecked 확인. 재실행 스크린샷 4장 모두 미리보기·표지 이름·선택 테두리 일치. 실기 자동 조작 결과이며 §8.5의 손 조작과 구분한다.
- 입력 별도 대조 typing/testTyping rc 0. 새 노트에 같은 74082328을 typeText 후 값 74082328 확인, 저장 없이 종료. 최초 누락은 재현되지 않아 원인 미확정. 사용자가 직접 입력한 결과로 해석하지 않는다.
- 실기 VoiceOver는 Xcode 27.3 XCUIVoiceOverService의 currentSpeech·moveForward·moveBackward가 반환한 utterance로 확인했다. 최초 speech는 이름 뒤 쉼표를 예상한 검사 코드가 실제 공백과 달라 실패. 재시도 speech2는 편집 진입 지연으로 중단하고 testRestore로 초기 OFF 복구. 임시 러너의 구분자 처리와 종료 시 복원 절차를 보완했다. act/testActivateVO rc 0. 표지와 떨어진 동일 좌표 (115,130)에서 초점별 두 번 탭으로 선택 전환. python3 voVerify.py act에서 네 선택·이전 해제·종료 시 OFF 확인. 일반 역할은 ‘뒤로 버튼’, ‘노트 편집 머리말’. 네 표지는 이름 뒤 radio button, checked 또는 radio button, unchecked가 영어로 남아 **D3 한국어 기준 미통과**. 시스템의 낭독 문자열 확인이며 사람의 음성 청취와 구분한다.
- **실기 쓸기·두 번 탭 자동 검사 통과**. swipe/testSwipe rc 0. VoiceOver에서 백지까지 이동한 뒤 실제 좌우 쓸기 이벤트와 동일한 표지 밖 좌표의 두 번 탭으로 콘크리트 → 슬레이트 → 먹 → 백지를 각각 선택했다. 네 번 모두 탭 직후 접근성 값은 checked이나 currentSpeech는 직전 unchecked였다. 화면 캡처 후 1.3초 추가 대기한 재조회에서는 모두 checked. 이 값으로 실제 음성 지연 시간을 추정하지 않는다. 좌우로 다시 쓸어 백지→콘크리트, 콘크리트→슬레이트, 슬레이트→먹, 먹→백지 각각 이전 항목 unchecked·새 항목 checked 확인. python3 voVerify.py swipe 통과. VO 종료·teardown·restore3/testRestore rc 0에서 초기 OFF 복귀 확인. 기기 언어·음성 변경 없음.
- 실기 증거 ~/Documents/RemoteBuild/evidence/20270102-WP-7R-4-D3-mqquwR/iphone/에 reopened.png, swipe-compare.png(위 선택 전·아래 선택 후), 원본과 요약 로그, 러너 소스 보관. 기기에 시험 노트 7082328(백지)과 두 앱 유지. 원본 Xcode 로그·xcresult는 D/phone. R4 두 항목의 **실기 자동 검사**를 마쳤으며 §8.4~5의 사람 손 조작과 직접 청취는 미확인. R5에 따른 R-2 수용 보류, 일반 신규 표지 OFF. 제품 추가 변경·전체 회귀·Git 게시·CI·배포 없음. 12/14 사진 이탈 미수정, WP-8 미착수.

### 12.8 WP-7R-4-D3 잔여 영어 수정 · 시니어 · 복잡도 중 · 0단계 (2027-01-02 KST)

- §12.7 후 사용자 채팅 “권고대로 하고 주니어 4단계 멘트 다시 줘”로 §8.4에서 분리한 RN 낭독 보완과 실기 재검증 승인. §8.3의 app.json 단독 제한에서 아래 iOS 빌드 보완·타깃 테스트로 범위를 확장했다. 기존 §12.6 결정 문서는 그대로 보존. PR #63 머지 기준 main=origin/main 081afae, 열린 PR 없음. §12.7의 규칙·진행·인수인계 재대조. 커밋·게시·배포 권한 없음.
- 원인: app/node_modules/react-native/React/Fabric/Mounting/ComponentViews/View/RCTViewComponentView.mm:1587–1610이 radio와 checked를 직접 문구로 만들고 I18n/RCTLocalizedString.h:20–28, RCTLocalizedString.mm:26–38,51–78이 프레임워크 안 RCTI18nStrings.bundle에서 키를 조회한다. 기존 한국어 Localizable.strings 사전은 비어 있음. JS accessibilityValue만 더하면 기존 문구에 합쳐진다(:1626–1636). RN 0.88.0의 FBXXHashUtils.h와 원문·설명으로 세 키 산출(K/keys.mm). JS·접근성 role/checked·UI·식별자·권한·서버·Android·웹·의존성 버전은 변경하지 않았다.
- app/app.json 본 앱 ko 설정 및 플러그인 등록, app/scripts/withKoreanVoiceOver.js가 본 앱에 한 번만 [CP] Embed Pods Frameworks 전 단계를 배치. app/scripts/ios/korean-voiceover.sh는 CocoaPods가 복사한 XCFrameworkIntermediates의 한국어 사전에서 누락된 -klAA4UZ / fQm6AybK / pOmNq0xe만 라디오 버튼 / 선택됨 / 선택 안 됨으로 보완한다. node_modules·원본 Pods·서명 완료 파일은 수정하지 않는다. RN 버전 변경 시 키·경로와 실기 낭독 재대조 필요.
- K=~/Library/Caches/deskD3.mqquwR/phone/ko. app/test/ios_voiceover.test.js 등록 전 검사 실패(red.log), cd app && node --test test/ios_voiceover.test.js test/quick_memo.test.js 4/4 성공, npm run typecheck·npm run lint rc 0. 자체 반례 점검 1회: K/check에서 빈 사전 → 키 3개, 재실행 바이트 동일, 기존 번역·다른 키 보존, 경로 누락 시 실패. 생성 프로젝트 재적용 시 중복 없이 1개. Xcode는 출력 미지정으로 매 빌드 실행 경고(중간 사전이 재생성될 수 있어 매번 확인). 위젯 기본 식별자 안내·기존 Pods/Swift/Hermes 경고 유지.
- K/rebuild에서 격리 사본의 EXPO_NO_DOTENV=1 expo prebuild -p ios --no-install --clean → pod install → Xcode 27.3 xcodebuild Release arm64 iphoneos 표지 ON 및 별도 K/off iphonesimulator 기본 OFF 성공. 로컬 ALLOW_INSECURE_API_URL=1, 운영 연결 없음. 양쪽 CFBundleDevelopmentRegion=ko, CFBundleLocalizations=["ko"], 본 앱·두 확장 확인. 이전 대응 ON/OFF JS와 각각 cmp 동일. 새 ko.lproj/Localizable.strings 347 B SHA-256 a077070a53345be04a361f8943aa1abd65828d1e9944c471d811de1f45cea84f. 이전의 64 B 빈 파일과 구분. 시뮬레이터 DeskD3 iOS 27.2 bootstatus에 Data Migration Failed 표시가 있었으나 실제 설치 후 koOff/testOff rc 0, 신규 노트 기존 8번 표지 존재·네 신규 이름 미노출, 종료 확인.
- K/install: 개인 팀 서명용 CODE_SIGN_ENTITLEMENTS= 시험본은 §12.7과 같이 App Groups 제외. codesign --verify --deep --strict, 실기 재설치·실행 성공. iPhone 17 iOS 27.2.1 ko-KR, com.choisehun.dontcleanmydesk 1.0.0(1), UUID 8DED4305-109D-3ECB-92ED-4EA4C4DE7508 유지. 서명본 K/signed.app. 별도 무서명 확인용 IPA ~/Downloads/Desk-WP-7R-4-D3-ko-radio-ON-mqquwR.ipa (SHA-256 d1c572d5ce58f81f04e7bcdd22bcef921fcde4921074d882fdc605f5998deaa7) 새로 생성. JS·한국어 파일 서명본과 동일, unzip -tq·추출 diff -qr·SHA-256 확인. §12.7의 기존 IPA는 수정 전 자료.
- **D3 실기 VoiceOver 출력 기준 통과**. K/tool에서 bash runner <기기>, bash run <기기> koSwipe testSwipe rc 0, K/checkVO.py 4/4. ‘뒤로 버튼’, ‘노트 편집 머리말’ 유지. 콘크리트 → 슬레이트 → 먹 → 백지 순으로 각 미선택 항목에 쓸어 이동했을 때 ‘이름 라디오 버튼, 선택 안 됨’, 표지 밖 (115,130) 두 번 탭 후 재초점 시 ‘이름 라디오 버튼, 선택됨’, 이전 항목은 ‘선택 안 됨’으로 확인했다. 영어 radio button/checked 잔존 없음. 즉시 currentSpeech 조회는 네 번 모두 직전 미선택 문구, 접근성 값은 이미 선택됨. 캡처 및 추가 1.3초 후 조회와 재초점은 모두 선택됨. 실제 발화 지연·음성 청취로 해석하지 않는다. 종료·teardown·restore/testRestore rc 0에서 VO 원래 OFF 확인.
- 변경 후 실기 persist/testResume rc 0. 시험 노트 7082328의 백지에서 시작해 콘크리트 → 슬레이트 → 먹 → 백지 각각 저장 → 완전 종료 → 재실행 → 재편집. 선택 직후와 재실행 후 32개 값 및 네 미리보기·표지명·테두리 모두 일치. 실기 자동 조작 4/4. 기기에 표지 ON 확인본·러너·시험 노트(백지) 유지. 증거 ~/Documents/RemoteBuild/evidence/20270102-WP-7R-4-D3-mqquwR/iphone-ko/ (koSwipe.txt, koSwipe-compare.png, persist.txt, reopened.png, 원본·요약). 서명·무서명 검사, git diff --check 통과.
- **다음 행동** 주니어 4단계 · 복잡도 중 · WP-7R-4 최소 step 보완. 게시 승인 시 step/WP-7R-4-D3에서 위 네 앱 파일과 이 진행 파일, §12.6 결정 문서·결과/인수인계 갱신분 대조. 계획·미추적 상위 명세 2개·server/bin/ 제외. 이전 §12.7 D3 영어 판정을 이 절로 갱신한다. 사람의 직접 손 조작·음성 청취는 미확인으로 R5에 따른 R-2 보류. 일반 신규 OFF·12/14 사진 이탈 미수정·WP-8 미착수 유지. 별도 독립 리뷰·전체 회귀·결과 파일 갱신·Git 게시·CI·머지·배포 미실행. 제품·진행 변경 미커밋.
- **주니어 4단계 대조·보완·마감 (2027-01-02, 최소 step, `step/WP-7R-4-D3`):**
  - 시니어 변경 5파일(`app/app.json`, `app/scripts/withKoreanVoiceOver.js`, `app/scripts/ios/korean-voiceover.sh`, `app/test/ios_voiceover.test.js`, `진행_WP-7R.md`)과 `~/Documents/RemoteBuild/evidence/20270102-WP-7R-4-D3-mqquwR/iphone-ko/` 증거(`koSwipe.txt`, `koSwipe-compare.png`, `persist.txt`, `reopened.png`, `phone.verify`, `unsigned.verify`, `off.verify`, `ipa.sha256`, `restore.txt`, `node2.log`) 대조 완료.
  - 누락 보완: `app/package.json`의 `scripts.test`에 `test/ios_voiceover.test.js`가 빠져 있어 CI `npm test`에 포함되도록 1줄 연결(의존성 변경 없음).
  - 독립 타깃 검증: `cd app && node --test test/ios_voiceover.test.js test/quick_memo.test.js && npm run typecheck && npm run lint` rc 0(4/4 통과). 임시 디렉터리에서 `korean-voiceover.sh` 5종 시나리오(빈 plist 3키 추가 SHA-256 `a077070a...` 일치, 재실행 바이트 동일, 기존 번역·타 키 보존, 경로/환경 누락 실패) 통과. `sh -n`·UTF-8/LF·`git diff --check` 통과. 전체 회귀 미실행 — 최소 step 마감.
  - 결과 §7·명세 §8.6·인수인계 메모 갱신 후 `step/WP-7R-4-D3` 브랜치에 승인 파일 9개만 커밋(`2ba252d`)·push·[PR #64](https://github.com/choise-hun/dontcleanmydesk/pull/64) 생성 및 `pr-wait.sh 64` 완료(코드 head `2ba252d` CI 통과 [Actions #53281974284](https://github.com/choise-hun/dontcleanmydesk/actions/runs/53281974284), 자동 리뷰 지적 0건, 미해결 스레드 0건). `계획/상용_서비스_계획.md`, 미추적 상위 명세 2개, `server/bin/` 제외. 머지·배포 금지.

### 12.9 WP-7R-4 R4 사람 실기 확인 및 R5 판정 · 시니어 · 복잡도 중 (2027-01-02 KST)

- `gh pr view 64` 재확인 결과 19:08:09 KST에 [PR #64](https://github.com/choise-hun/dontcleanmydesk/pull/64)가 main에 머지됐다. `git switch main` 후 `git pull --ff-only`로 081afae → 5471099 동기화. 계획·상위 명세 2개·server/bin/ 총 21파일의 전후 SHA-256 일치.
- [명세 §8.5](명세/WP-7R-4_구현명세.md)와 [결과 §6~8](결과/WP-7R-4_새표지쓰기.md) 대조. R1~R3 기존 판정과 §12.8 D3 자동 출력 통과 유지. 사용자가 iPhone 17에서 콘크리트 → 슬레이트 → 먹 → 백지 네 표지의 직접 저장·완전 종료·재실행·같은 노트 재편집 후 선택과 표시 유지, 한국어 VoiceOver 직접 청취·두 번 탭 후 선택 전환과 이전 선택 해제를 일괄 확인했다. **R4 두 항목 통과, R5에 따라 R-2 수용 확정**. 실제 발화 원문은 별도 제공되지 않았다.
- 다음 행동은 게시 승인 시 주니어 4단계에서 아래 세 문서만 검토·게시하는 것이다. 일반 신규 표지 OFF 유지. D2 개방(WP-9-2 O1~O5)과 운영 배포는 별도 승인 대상이다. 12/14 사진 가로 이탈(−0.159px) 미수정, WP-8 미착수.
- 변경은 이 진행 파일·결과 §8·인수인계 메모에 한정하며 미커밋이다. 앱 변경·빌드·실기 재실행·전체 회귀·게시·배포 없음.
- **주니어 4단계 검토·문서 마감 (2027-01-02, 최소 step, `step/WP-7R-4-R5`):** [명세 §8.5](명세/WP-7R-4_구현명세.md)·진행 §1/§12.9·[결과 §8](결과/WP-7R-4_새표지쓰기.md)·[인수인계 메모](인수인계_메모.md)의 판정·상호참조·현재 상태 대조 및 §1 상태표·인수인계 현행화 완료. UTF-8(BOM 없음)·LF·`git diff --check` 통과. 제품 코드 변경 없는 문서 마감이므로 전체 회귀·빌드·실기 재실행 미실행. 일반 신규 표지 OFF·D2 개방(`WP-9-2` O1~O5)·운영 배포 금지·12/14 사진 가로 이탈(`−0.159px`) 미수정·`WP-8` 미착수 유지. `계획/상용_서비스_계획.md`, 미추적 `개발산출물/명세/WP-7R_{구현명세,영향목록}.md`, `server/bin/` 보존·제외 후 승인 세 문서만 게시([PR #65](https://github.com/choise-hun/dontcleanmydesk/pull/65), head `7349151`, [Actions #53283169631](https://github.com/choise-hun/dontcleanmydesk/actions/runs/53283169631) 통과, 자동 리뷰 지적 0건·미해결 스레드 0건). 머지·배포 금지.
