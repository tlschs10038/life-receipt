# 인생 영수증 · Life Receipt

> 오늘 하루, 계산해 드립니다. — 쓴 시간과 쓴 돈을 감열지 영수증 한 장으로 정산해 주는 무료 브라우저 웹앱.

- 라이브: https://tlschs10038.github.io/life-receipt/
- 저장소: https://github.com/tlschs10038/life-receipt
- 개인정보 처리방침: https://tlschs10038.github.io/life-receipt/privacy.html

## 무엇인가요

하루에 무엇을 얼마나 했는지(수면·출퇴근·일·공부·식사·커피·간식·폰·숏폼·운동·휴식…)를 고르면, 편의점 영수증처럼 생긴 **「오늘의 영수증」**이 실시간으로 찍힙니다. 프리셋 5종으로 바로 시작하고, 항목의 시간과 금액을 고치면 합계·비율·한 줄 평이 즉시 다시 계산됩니다.

- **프리셋 5종** — 직장인 월요일 / 인턴의 하루 / 야근 풀코스 / 시험기간 밤샘 / 완벽한 주말 집콕 (항목은 최대 60개까지, 초과 추가 시 안내 토스트)
- **실시간 영수증** — 톱니 톱니 절취선, 감열지 타이포그래피, 점선 리더, Code 39 바코드, 2중 실선
- **지표** — 총 소요시간 / 24h, 기록 안 된 시간, 지출 합계, 시간당 체감가치(지출 합계 ÷ 깨어 있던 시간), 회복 vs 소모 비율(회복 = 수면·식사·운동·휴식 / 소모 = 출퇴근·일·공부·폰·숏폼)
- **오늘의 한 줄 평** — 하루 상태를 14개 규칙으로 읽어 고르는 위트 문장. 한국어 43개, 영어 43개. '다른 한 줄'로 같은 상황의 다른 문장을 돌려 볼 수 있습니다.
- **소장하기**
  - **PNG 저장** — HTML5 Canvas 2D로 직접 그리는 2× 해상도(840px 폭) 이미지. 한글·영문 모두 자체 호스팅 폰트로 선명하게.
  - **텍스트 복사** — 38칸 고정폭 텍스트 영수증(카톡·메모·SNS 붙여넣기용). 줄바꿈은 낱말(공백) 경계를 우선해 구두점이나 시간값이 홀로 남지 않고, 회복·소모·중립 범례는 항목 단위로 묶어 줄을 나눕니다.
  - **링크 복사** — 영수증 내용을 URL의 `#r=` 조각에 담아 친구가 열면 같은 영수증이 찍힘
- **감열지 3종** — 클래식(흰 감열지) / 크림 / 야간(짙은 감열지)
- **한국어·영어** — 오른쪽 위 토글. 영수증 문구·한 줄 평·프리셋 이름까지 모두 번역

## 프라이버시

- 광고 없음, 분석 없음, 추적 픽셀 없음, 외부 요청 없음. 폰트·스크립트·이미지는 모두 이 저장소에서 제공합니다.
- `localStorage`·`sessionStorage`·`IndexedDB`·쿠키를 **쓰지 않습니다.** 입력값은 페이지 메모리에만 있습니다.
- 서버가 없습니다(정적 GitHub Pages). 링크를 복사할 때만 영수증이 URL 조각에 인코딩되며, 조각은 보통 서버로 전송되지 않습니다.
- 자세한 내용: [privacy.html](privacy.html)

## 구조

```
index.html                  메인 앱
privacy.html                개인정보 처리방침 (한/영)
404.html                    없는 페이지
favicon.svg                 영수증 모양 파비콘
assets/
  css/style.css             전체 스타일 (감열지 3테마, 반응형, 접근성)
  js/core.js                순수 로직: 프리셋·계산·한 줄 평·Code 39·텍스트 영수증·공유 코덱 (브라우저/Node 겸용)
  js/receipt-canvas.js      PNG용 Canvas 2D 렌더러
  js/app.js                 DOM 바인딩·이벤트·클립보드·PNG 저장
  img/og-cover.png          1200×630 OG 커버
  fonts/                    Nanum Gothic Coding, Nanum Myeongjo (woff2 서브셋) + OFL 라이선스
scripts/
  og-cover.html             OG 커버 원본
  render-og.js              OG 커버 렌더 스크립트 (Chrome headless)
tests/
  run-tests.js              단위 테스트 (계산·프리셋·한 줄 평·바코드·공유·텍스트 영수증)
  check-static.js           정적 규칙 검사 (SEO·프라이버시·외부 리소스·광고 금지·접근성)
  e2e.js                    브라우저 QA (PC 1280 · 모바일 390 · 320, 상호작용·PNG·클립보드)
sitemap.xml · robots.txt · llms.txt
```

## 로컬에서 실행

빌드 도구도 의존성도 없습니다. 정적 서버로 열기만 하면 됩니다.

```bash
python3 -m http.server 8080
# http://localhost:8080/
```

## 테스트

Node 22+ (내장 테스트 없이 `node`만으로 동작):

```bash
node tests/run-tests.js        # 단위 테스트
node tests/check-static.js     # 정적 규칙 검사
```

브라우저 E2E는 Puppeteer가 설치된 환경에서:

```bash
node tests/e2e.js                                        # 로컬 서버 자동 기동
BASE_URL=https://tlschs10038.github.io/life-receipt/ node tests/e2e.js   # 라이브 검증
SHOTS=downloads/life-receipt-shots node tests/e2e.js     # 스크린샷 저장
```

## OG 커버 다시 만들기

```bash
node scripts/render-og.js      # assets/img/og-cover.png (1200×630)
```

## 배포

GitHub Pages — `main` 브랜치 루트(`/`)에서 정적 파일을 그대로 제공합니다.

## 글꼴

- **Nanum Gothic Coding** (Regular/Bold) — Naver, SIL Open Font License 1.1
- **Nanum Myeongjo** (Regular/Bold) — Naver, SIL Open Font License 1.1
- 라이선스 전문: `assets/fonts/OFL-NanumGothicCoding.txt`

글꼴은 한글 음절(U+AC00–D7A3)과 라틴·기호를 담아 woff2로 서브셋했습니다.

## 라이선스

사이트 코드와 디자인 © 2026 Life Receipt. 글꼴은 각 OFL 1.1을 따릅니다.
