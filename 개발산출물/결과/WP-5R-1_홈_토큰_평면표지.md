# WP-5R-1 홈·토큰·평면 표지 구현 결과

2026-12-15 · `step/WP-5R-1` · 기준 `origin/main@6ee6cc9` · [구현 명세](../명세/WP-5R_구현명세.md) · [시안](../시안/WP-5R_노트화면_모눈_시안.html)

## 변경 근거와 범위

- `app/src/styles/tokens.css:1`에서 시안의 라이트·다크 값과 기존 프리셋 8종을 연결했다. `test/design_rules.test.js:50,87,187`에서 표지 곡률 허용, 채움색 글자 금지, 세 블록의 키와 다크 값 일치를 검사한다. `src/ui/IconButton.web.tsx:5`에 단일 선형 맵을 두고 접근 이름과 툴팁을 함께 지정했다. 터치 영역은 44px이다.
- `app/src/app/index.web.tsx:220,252,288`에서 기본 노트를 제외한 가로 표지, 최신 4행, 목적지 선택을 연결했다. 표지는 180×232, 768px부터 200×256이며 편집은 표지 아래 ⋯로 연다. 책상 위는 기존 기본 노트 ID다. `_layout.tsx`의 웹 홈 배경도 같은 토큰을 사용한다.
- `app/src/features/capture/TypingDock.web.tsx:150`과 `app/src/data/notes.ts:1422`에서 링크 카드·파일·본문을 함께 저장한다. 저장 중 잠금, 새 입력 보존, IME 조합, 용량 실패, 5초 되돌리기와 호버·포커스 타이머 정지를 유지한다.
- `app/src/features/books/BookSheet.web.tsx:207,296`에서 취소 버블링과 이탈을 방어한다. `app/src/data/notes.ts:1524,1548,1624`에서 속지를 기존 themeId에 쓰고 삭제 시 메모를 이동한다. 되돌리기는 삭제 리비전과 이동한 메모의 최신 수정 시각을 대조한다. 서버·DB 스키마·동기화 형식·WP-4 격리 모듈 변경 없음.

## 검증

구현 전 DR-8은 기존 배경색에서, E-5R-01과 E-5R-03은 기존 빌드의 새 버튼·스트립 부재로 실패했다. 첫 화면 검사에서 확인한 내비게이터 기본색, 유동 간격, 좁은 모달 폭, 링크 색과 버튼 배경 덮어쓰기를 수정했다.

`app/`에서 다음 명령을 실행했다. 로컬 Playwright 실행 파일 연결이 없어 설치된 CLI를 직접 호출했다.

```powershell
npm run typecheck
npm run lint
npm test
npm run export:web
# 별도 터미널
python -m http.server 18751 --bind 127.0.0.1 --directory dist
$env:WP2_BASE_URL='http://127.0.0.1:18751'
$env:LAYOUT_SHOTS='1'
$env:LAYOUT_STRICT='1'
node node_modules/@playwright/test/cli.js test test/e2e/layout/home.spec.js test/e2e/layout/book-sheet.spec.js --workers=4 --reporter=list --timeout=25000
```

| 검사 | 실제 결과 |
| --- | --- |
| 타입·린트·웹 빌드 | 통과, SW 빌드 6d8aae44763b |
| npm test | Vitest 10파일 127건, Node 15건 통과. DR-1~11 포함 |
| Chromium 홈·노트 모달 | 81건 통과. 320 추가, 390·768·1150·1280 라이트·다크 G0~G10 및 A1 실패·경고 0건. 편집 모달 768×600 푸터 확인 |
| E-5R-01~03 | 6개 중 4행과 전체 개수, 목적지와 링크·이미지 동시 저장 후 취소, 저장 연타와 이어쓰기, 속지 재로딩·파일 취소·Esc와 포커스 복귀 통과 |
| 추가 조작 | 노트 4권과 메모 6개를 생성하고 4폭×2테마에서 홈·생성 모달 16개 상태를 checkLayout으로 재검사. 실패·경고 0건 |

## 같은 폭의 시안과 구현 비교

시안은 Q-37 구성 요소 예시다. 전체 홈은 명세 §3.3·4를 따랐다. 시안의 4색 견본을 기존 데이터 호환용 8색으로 확장했고, 입력창은 백지로 고정했다. 원형 견본과 검은색 계열 선택 강조, 목적지 점을 캡처 대조 후 반영했다.

| 폭·테마 | 시안 | 홈 | 노트 생성 |
| --- | --- | --- | --- |
| 390 light | ![spec 390 light](WP-5R-1/spec-390-light.png) | ![home 390 light](WP-5R-1/home-390-light.png) | ![sheet 390 light](WP-5R-1/sheet-390-light.png) |
| 390 dark | ![spec 390 dark](WP-5R-1/spec-390-dark.png) | ![home 390 dark](WP-5R-1/home-390-dark.png) | ![sheet 390 dark](WP-5R-1/sheet-390-dark.png) |
| 768 light | ![spec 768 light](WP-5R-1/spec-768-light.png) | ![home 768 light](WP-5R-1/home-768-light.png) | ![sheet 768 light](WP-5R-1/sheet-768-light.png) |
| 768 dark | ![spec 768 dark](WP-5R-1/spec-768-dark.png) | ![home 768 dark](WP-5R-1/home-768-dark.png) | ![sheet 768 dark](WP-5R-1/sheet-768-dark.png) |
| 1150 light | ![spec 1150 light](WP-5R-1/spec-1150-light.png) | ![home 1150 light](WP-5R-1/home-1150-light.png) | ![sheet 1150 light](WP-5R-1/sheet-1150-light.png) |
| 1150 dark | ![spec 1150 dark](WP-5R-1/spec-1150-dark.png) | ![home 1150 dark](WP-5R-1/home-1150-dark.png) | ![sheet 1150 dark](WP-5R-1/sheet-1150-dark.png) |
| 1280 light | ![spec 1280 light](WP-5R-1/spec-1280-light.png) | ![home 1280 light](WP-5R-1/home-1280-light.png) | ![sheet 1280 light](WP-5R-1/sheet-1280-light.png) |
| 1280 dark | ![spec 1280 dark](WP-5R-1/spec-1280-dark.png) | ![home 1280 dark](WP-5R-1/home-1280-dark.png) | ![sheet 1280 dark](WP-5R-1/sheet-1280-dark.png) |

구현자가 캡처를 대조했다. Q1~Q13과 F1~F5의 최종 사용성 판정은 사용자에게 남긴다.

| 검토 항목 | 확인할 근거 | 판정 |
| --- | --- | --- |
| Q1~Q4 | 헤더와 행 중심, 여백·계층, 12px 모노와 본문 | 사용자 대기 |
| Q5~Q9 | 빈 상태, 단일 열, 표지와 대표 행동, 곡률·다크 대비 | 사용자 대기 |
| Q10~Q13 | 위 비교표, 첫 행동, 안내 접힘, 헤더와 편집 진입점 | 사용자 대기 |

| 과업 | 조작 경로 | 누름 수(텍스트 입력 제외) | F1~F5 |
| --- | --- | --- | --- |
| 메모 작성 | 첫 입력 → 저장 → 필요 시 되돌리기 | 저장 1, 복귀 1 | 사용자 대기 |
| 속지 선택 | + → 이름 입력 → 줄노트 → 만들기 | 3 | 사용자 대기 |
| 변경 취소 | 노트 ⋯ → 무지 → Esc → 버리기 | 4, 미저장 변경 확인 포함 | 사용자 대기 |

## 경계와 후속 작업

- 전체 보기는 기존 목록·태그 필터를 펼쳐 연결했다. 전용 모달·메모 편집 개편과 설정·로그인은 WP-5R-2, 노트 내부 속지 표시와 2D 콜라주는 WP-5R-3에서 진행한다.
- 나머지 E2E 파일에는 구 홈 선택자가 남아 있다. 후속 단계에서 해당 진입 경로를 맞춰야 한다. 전체 E2E·실물 모바일·실계정 동기화·배포 환경은 미검증이다. 소단계 CI 종료 확인과 머지는 사용자 담당이다.
