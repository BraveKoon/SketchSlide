# SketchSlide

템플릿으로 시작해 **발표 자료를 쉽고 빠르게 만드는 무료 프레젠테이션 앱**. Sketch 시리즈 앱 중 하나입니다.

- **iOS 앱** (`mobile/`, Expo/React Native) — GitHub Actions가 빌드해서 TestFlight로 올립니다 (EAS 미사용)
- **Windows `.exe` / macOS `.pkg`** (`desktop/`, Electron) — GitHub Actions가 설치 파일을 만들어 Release에 붙입니다
- **SketchTools 묶음 다운로드용** `sketchtool.json` — 고정된 다운로드 주소를 담은 매니페스트

디자인: Claude 톤의 베이지 배경 + 흰색 카드 + 오렌지 포인트. 처음 써도 헷갈리지 않는 UI가 최우선입니다.

## 전부 무료
유료 앱에서 흔히 잠가 두는 기능을 모두 열어 뒀습니다.

| 기능 | SketchSlide |
|---|---|
| 슬라이드 수 | 제한 없음 |
| 템플릿 | 표지·목차·본문·사진·마무리 15종, 전부 무료 |
| 워터마크 · 광고 · 로그인 · 구독 | 없음 |
| 글자 · 사진 · 도형 · 표 | ✅ 끌어서 이동, 모서리로 크기 조절, 정렬 가이드 |
| 테마 색 · 글꼴 | ✅ 한 번에 덱 전체 변경 (테마 8종, 글꼴 조합 5종) |
| 슬라이드 순서 변경 · 복제 · 숨기기 | ✅ |
| 되돌리기 / 다시 실행 | ✅ |
| 최근에 편집한 발표 | ✅ 편집하던 발표가 전부 목록에 남아 바로 이어서 작업 (저장을 누르지 않아도 자동 보관) |
| 한글 문서(hwp · hwpx) 열기 | ✅ 글자·표·그림을 슬라이드로 변환 |
| 발표 모드 | ✅ 전체 화면, 발표자 노트, 타이머 (데스크톱은 발표자 보기 분리 창) |
| 내보내기 | ✅ PPTX (글자 편집 가능) · PDF · 슬라이드별 PNG |
| 오프라인 · 개인정보 | 모든 처리는 기기 안에서만. 서버 전송 없음 |

## iOS 앱 화면
Sketch 시리즈 공통 구성입니다. 아래쪽에 떠 있는 탭 4개(홈 · 파일 · 검색 · 도구)로 이동하고, 도구·편집·발표는 탭바 없는 전체 화면으로 열립니다. 최근 작업을 누르면 바로 편집을 잇거나 발표·PPT·PDF·PNG 로 넘어갈 수 있습니다. 도구 목록은 `mobile/src/tools.ts` 한 곳에 있습니다.

## 구조
```
shared/    슬라이드 데이터 형식·편집 로직·템플릿·PPTX/PDF 조립 — 두 앱이 같은 코드를 씁니다 (원본)
mobile/    iOS 앱 (Expo SDK 58, TypeScript)
desktop/   Windows·macOS 앱 (Electron)
scripts/   sync-shared.sh — shared/ 를 mobile·desktop 으로 복사 (CI 가 동기화 여부를 검사)
docs/      TESTFLIGHT.md · SKETCHTOOLS.md
sketchtool.json   SketchTools 매니페스트
```

`shared/` 를 고쳤다면 `scripts/sync-shared.sh` 를 실행해 사본을 갱신하세요. 빠뜨리면 CI 가 실패합니다.

파일 형식(`.sketchslide`)은 JSON입니다. 슬라이드는 1280×720 좌표계이고, 색은 테마 토큰으로 저장되어 테마를 바꾸면 전체가 다시 칠해집니다.

## 개발
```bash
# 공유 로직 + 데스크톱
cd desktop && npm install && npm test && npm start

# iOS (macOS + Xcode 필요, 또는 Expo Go)
cd mobile && npm install && npm run typecheck && npm run ios
```

## 배포
| 대상 | 방법 | 문서 |
|---|---|---|
| iOS TestFlight | Actions → **TestFlight** → Run workflow (또는 `v*` 태그) | [docs/TESTFLIGHT.md](docs/TESTFLIGHT.md) |
| Windows `.exe` / macOS `.pkg` | Actions → **Desktop installers** (또는 `v*` 태그 → Release 에 자동 첨부) | [docs/SKETCHTOOLS.md](docs/SKETCHTOOLS.md) |

## 알려진 한계
- 한글 문서는 **가져오기만** 됩니다 (hwp·hwpx 로 저장하지는 않음). 원본의 쪽 모양 그대로가 아니라 제목·본문·표·그림을 뽑아 슬라이드로 새로 배치합니다. 머리말·꼬리말, 각주, 수식, 자동 문단 번호는 빠지고, WMF 같은 그림 형식은 건너뜁니다. 최대 500장까지 옮깁니다.
- 암호가 걸린 문서, 배포용 문서, DRM 문서, 한글 97 이전(HWP 3.x) 문서는 열 수 없습니다.
- 최근 목록은 그 기기에서 편집한 발표만 보여 줍니다 (기기 간 동기화 없음).
- iOS 앱은 **실기기·시뮬레이터에서 아직 실행해 보지 못했습니다** (개발 환경이 Linux). 타입 검사·JS 번들·네이티브 프로젝트 생성까지만 확인했고, 첫 TestFlight 빌드가 첫 실기기 테스트입니다.
- PDF 는 슬라이드를 이미지로 담기 때문에 글자를 선택·검색할 수 없습니다 (PPTX 는 글자가 편집 가능).
- 도형 회전과 여러 개 동시 선택은 아직 없습니다.
- iPhone 가로 화면에서는 편집 화면이 좁습니다. 모바일 발표 모드에는 별도 발표자 창이 없고 노트를 화면 아래에 띄웁니다.
- PPTX 는 PowerPoint 와 같은 글꼴이 없으면 글꼴이 대체되어 줄바꿈이 조금 달라질 수 있습니다.
- 데스크톱 설치 파일은 코드 서명이 되어 있지 않아 Windows SmartScreen / macOS Gatekeeper 경고가 뜹니다.
