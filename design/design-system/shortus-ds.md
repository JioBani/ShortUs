# 쇼더스 Studio 디자인 시스템 추출 (대시보드용)

판정 대시보드(React)를 쇼더스 Studio와 같은 시각 언어로 만들기 위해 쇼더스 화면의 디자인 토큰과 컴포넌트 패턴을 정리한 문서다. 쇼더스에 없는 판정 전용 요소는 가장 가까운 쇼더스 패턴을 근거로 확장 규칙을 정했다(§7).

| 산출물 | 경로 |
|---|---|
| 토큰·최소 컴포넌트 CSS (대시보드 import) | `packages/ui-tokens/shortus.css` |
| 토큰·컴포넌트 미리보기, 판정 결과 화면 견본 | `design/design-system/preview.html` |
| 화면 캡처, `:root` 원본 값 | `design/design-system/captures/` |

## 1. 원칙

- 값과 패턴만 가져온다. 쇼더스 로고, 워드마크, 이미지, 아이콘 파일, 자체 호스팅 글꼴 파일은 쓰지 않는다.
- 화면 어디서나 "쇼더스 연동 판정 도구(과제 제출물)"임이 드러나게 한다. 사이드바 상단 제품명은 `대본 판정`, 보조 문구는 `쇼더스 연동 판정 도구 · 과제 제출물`로 쓴다. "ShortUs", "쇼더스 Studio"를 우리 제품명처럼 쓰지 않는다.
- 기준 화면은 Studio(밝은 면 + 어두운 사이드바)다. 랜딩은 마케팅용 어두운 테마라 대시보드에 쓰지 않고 참고값만 기록했다(§3.8).
- 변수는 `--su-`, 클래스는 `.su-` 접두사를 쓴다. 쇼더스 원래 변수명은 각 표의 출처 열에 적었다.

## 2. 추출 방법과 출처

2026-11-30, AI 공용 Chrome(CDP 9411)의 백그라운드 탭에서 읽기만 했다. 대본 생성, 영상 만들기, 결제 버튼은 누르지 않았다. 대본 검수 화면은 처음 한 번 결과 화면의 '대본 변경' 버튼을 눌러 들어갔고, URL(`#/shorts/{id}?step=2`)을 확인한 뒤에는 URL로 바로 열었다. 그 화면에서 편집·확정 버튼은 누르지 않았다. '대본 변경' 클릭이 서버 상태를 바꾸는지는 네트워크 기록으로 확인하지 않았다.

| 방법 | 내용 |
|---|---|
| `:root` 계산값 | `getComputedStyle(document.documentElement)`의 사용자 정의 속성 275개 (Tailwind 내부 `--tw-*` 제외 후 정리) |
| 스타일시트 | `studio/assets/index-DwBpaAPl.css`, `WizardScreen-BaVre_ZW.css`, `DashboardScreen-C1vFZ5-l.css` 규칙 |
| 컴포넌트 청크 | `button-Cwr25qlH.js`(변형·크기 cva), `badge-DuL4Bfu7.js`, `tabs-CbMC1Sir.js`, `skeleton-BrxuIL5q.js`, `progress-BaN8CqFL.js`, `StatusNotice-Bu8wuZ_j.js`, `StepNav-BIwM3Uzq.js`, `ChoiceChip-CNpuqs-h.js` 의 클래스 문자열 |
| 요소 계산값 | 화면마다 보이는 요소의 배경·글자·글꼴·모서리·여백·테두리·그림자·높이 |
| 글꼴 | `document.styleSheets`의 `@font-face` |

| 화면 | URL | 캡처 |
|---|---|---|
| Studio 홈(입력) | `studio/#/new` | `captures/studio-new.png` |
| 결과 화면 | `studio/#/shorts/{id}` | `captures/studio-result.png` |
| 대본 검수(2단계) | `studio/#/shorts/{id}?step=2` | `captures/studio-script-review.png` (백그라운드 탭 캡처가 시간 초과되어 `research/screenshots/16-script-review.png`를 복사), `captures/studio-script-review-stepper.json` |
| 라이브러리(탭·목록) | `studio/#/library` | `captures/studio-library.png` |
| 채널·발행(빈 상태·목록) | `studio/#/channels` | `captures/studio-channels.png` |
| 도움말 | `studio/#/help` | `captures/studio-help.png` |
| 구독/결제(요금제) | `studio/#/billing` | `captures/studio-billing.png` |
| 랜딩 | `landing/ko` | `captures/landing.png`, `captures/landing-root-vars.json` |
| Studio `:root` 원본 | | `captures/studio-root-vars.json` |

캡처의 계정 이메일은 캡처 전에 숨겼다.

## 3. 토큰

### 3.1 색: 표면·텍스트

| 토큰 | 값 | 쇼더스 원래 이름 | 쓰임(출처 요소) |
|---|---|---|---|
| `--su-bg` | `#f7f8fa` | `--bg`, `--color-background` | 본문 영역 배경, 버튼·메뉴 hover 배경 (`.script-sec-more-btn:hover`) |
| `--su-card` | `#ffffff` | `--card` | `.card`, 버튼 기본 배경, 하단 행동 막대 |
| `--su-fill-muted` | `#eef0f4` | `--fill-muted`, `--color-muted`, `--color-neutral` | 세그먼트 탭 바탕, 진행 막대 트랙, 중립 배지 |
| `--su-fill-soft` | `#f2f3f7` | `--b-100` | 보조 채움 |
| `--su-line` | `#e5e7eb` | `--line`, `--color-border`, `--color-input` | 카드·입력 테두리, 구분선, 단계 연결선(미완료) |
| `--su-ink` | `#1a1a1a` | `--ink`, `--color-foreground` | 본문, 제목, 완료 단계 원·선, 선택 테두리 |
| `--su-ink-600` | `#57606f` | `--ink-600` | 푸터 링크 |
| `--su-ink-500` | `#5f6673` | `--ink-500`, `--color-muted-foreground` | 보조 텍스트, `.hint`, `.label-caps`, 미완료 단계 글자 |
| `--su-ink-400` | `#9ca3af` | `--ink-400`, `--color-disabled-foreground` | 비활성 글자, 도움말 아이콘(`.help-inline`) |
| `--su-disabled` | `#d1d5db` | `--disabled`, `--color-disabled` | 비활성 주 버튼 배경 (라이브러리 '내 목소리 클론') |

### 3.2 색: 강조

| 토큰 | 값 | 쇼더스 원래 이름 | 쓰임 |
|---|---|---|---|
| `--su-accent` | `#e8112d` | `--accent`, `--color-primary`, `--color-ring`, `--color-destructive` | 주 버튼, 현재 단계 원, 포커스 링, eyebrow 막대, 진행 막대 |
| `--su-accent-deep` | `#c20e26` | `--accent-deep`, `--color-primary-deep` | 주 버튼 hover(어두운 면), 강조 배지 글자 |
| `--su-accent-tint` | `#fce8eb` | `--accent-tint`, `--color-accent` | 선택된 토글 카드 배경, 강조 배지, 실패 카드(`.l2s-fail-card`) 배경 |

강조색은 화면당 주 행동 1개와 현재 위치 표시에만 쓴다 [확장]. 쇼더스 제작 흐름 화면(결과 'PC에 저장', 검수 '디자인 단계로')은 주 버튼이 하나지만, 라이브러리는 3개('새로 만들기', '템플릿 둘러보기', '로고 올리기'), 구독/결제도 여러 개라 쇼더스 공통 규칙은 아니다.

### 3.3 색: 사이드바(어두운 면)

| 토큰 | 값 | 쇼더스 원래 이름 | 쓰임 |
|---|---|---|---|
| `--su-navy-900` | `#0f1117` | `--navy-900`, `--color-sidebar-deep` | `.app-sidebar` 배경, 선택된 칩(`.vp-chip.active`) |
| `--su-navy-800` | `#16181f` | `--navy-800`, `--color-sidebar` | 메뉴 활성·hover 행 |
| `--su-navy-750`~`500` | `#1a1d26` `#1e212b` `#23262f` `#30343f` | `--navy-*` | 편집기 면 단계 |
| `--su-sidebar-fg` | `#cbd2de` | `--ink-dark-100` | 사이드바 기본 글자 |
| `--su-sidebar-muted` | `#9aa1ae` | `--ink-dark-300` | 비활성 메뉴 글자 |
| `--su-sidebar-dim` | `#7f8898` | `--ink-dark-500` | 태그라인 |
| `--su-line-dark` | `#2a2e3a` | `--line-dark` | 사이드바 구분선 |

### 3.4 색: 상태

| 토큰 | 값 | 쇼더스 원래 이름 | 쓰임(출처) |
|---|---|---|---|
| `--su-success-bg` / `-text` | `#e3f4e9` / `#187534` | `--status-success-*`, `--color-success*` | '완성' 배지, 대본 점검 완료 막대·체크 아이콘, `StatusNotice` done |
| `--su-warn-bg` / `-text` | `#fef3c7` / `#92600a` | `--status-warn-*`, `--color-warn*` | `.judge-notice`, `.script-sec-mark`(근거 없는 수치), `StatusNotice` 기본 |
| `--su-warn-line` | `#f0dca3` | `--status-warn-line` | `.script-sec-mark[data-open=true]` |
| `--su-fail-bg` / `-text` | `#e8112d` / `#ffffff` | `--status-fail-*` | 배지 `fail` 변형 |
| `--su-fail-ink` | `#a63d3d` | `--status-fail-ink`, `--color-fail-ink` | 실패 글자색 |
| `--su-neutral-bg` / `-text` | `#eef0f4` / `#5f6673` | `--status-neutral-*` | 배지 `neutral`('유료 플랜 전용') |
| `--su-dark-warn-text` / `--su-dark-fail-text` | `#f4d58a` / `#f4b6bf` | `--status-dark-*` | 어두운 면의 경고·실패 글자 |

### 3.5 색: 대본 역할 칩

출처: `WizardScreen` CSS `.script-role-*`, 대본 검수 화면 섹션 카드.

| 역할 | 배경 | 글자 |
|---|---|---|
| 훅 `hook` | `#e1eafb` | `#2c4a8c` |
| 포인트 `point` | `#def3f0` | `#1f6f63` |
| 인용 `quote` | `#ece3fa` | `#5b3e96` |
| 수치 `stat` | `#fbeeda` | `#8a5a12` |
| 행동 유도 `cta` | `#e4f3e1` | `#2f6b2a` |

### 3.6 타이포

글꼴: **Pretendard**. Studio는 `Pretendard` 400·500·600·700·800 subset woff2를 자체 호스팅하고(600은 Bold 파일 재사용), 랜딩은 `Pretendard Variable` dynamic subset을 쓴다.

라이선스: Pretendard는 SIL Open Font License 1.1이라 재배포·임베드가 허용된다. 다만 쇼더스가 만든 subset 파일은 가져오지 않고, 대시보드는 `pretendard` npm 패키지(`import 'pretendard/dist/web/static/pretendard.css'`)나 공개 CDN 배포본을 쓴다. 저장소의 `research/report/fonts/Pretendard-*.otf`도 같은 OFL 배포본이다.

크기 단계 (출처: `--fs-*`, `--text-*`)

| 토큰 | 값 | 쓰임 |
|---|---|---|
| `--su-fs-tiny` | 9px | 사이드바 태그라인, 플랜 배지 |
| `--su-fs-nano` / `micro` | 10 / 11px | 편집기 배지, 푸터 버전 |
| `--su-fs-hint` | 12px | `.hint`, 배지, `.label-caps`, 단계 원 숫자 |
| `--su-fs-body` / `title` | 14px | 본문, 버튼, 카드 제목, 단계 이름 |
| `--su-fs-section` | 16px | 섹션 제목, 대본 섹션 본문(textarea) |
| `--su-fs-xl` | 18px | 소제목 |
| `--su-fs-hero-sm` | 24px | 압축 페이지 제목(라이브러리), 러닝타임 숫자 |
| `--su-fs-hero` | 30px | 페이지 제목(`.page-h1`, '대본과 나레이션') |

굵기: 400 normal · 500 medium · 600 semi · 700 bold · 800 black · 900 heavy (`--fw-*`).
행간: 1 · 1.2 tight · 1.4 snug · 1.5 · 1.55 prose · 1.625 · 1.7 doc (`--lh-*`). 본문 요소 계산값은 14px/19.6px(1.4), 대본 textarea는 16px/24.8px(1.55).
자간: 제목 `-0.025em`(`--ls-hero`), 배지 `0.02em`, eyebrow `0.04em`.

합성 글꼴 (`--type-*`. 쇼더스 원본은 행간 없이 `굵기 크기 글꼴`만 있어서 `shortus.css`는 행간을 덧붙였다)

| 토큰 | 값 |
|---|---|
| `--su-type-hero` | 700 30px |
| `--su-type-hero-sm` | 700 24px |
| `--su-type-subhead` | 700 18px |
| `--su-type-section-title`, `--su-type-dialog-title` | 700 16px |
| `--su-type-card-title`, `--su-type-body-strong` | 600 14px |
| `--su-type-body`, `--su-type-input` | 400 14px |
| `--su-type-btn` | 500 14px (주 버튼은 600) |
| `--su-type-caps`, `--su-type-badge` | 500 12px |
| `--su-type-hint` | 400 12px |
| `--su-type-script` | 400 16px / 1.55 (대본 섹션) |

숫자가 바뀌는 자리(시간, 개수, 러닝타임)는 `font-variant-numeric: tabular-nums`를 쓴다(`.script-runtime-total`, `.script-checklist-count`).

### 3.7 간격·레이아웃

| 토큰 | 값 | 출처 |
|---|---|---|
| 기본 단위 | 4px | `--spacing: .25rem` |
| `--su-field-gap` | 8px | `--field-gap` (라벨↔입력) |
| 카드 안쪽 여백 | 20px 24px (기본 20px) | `.card`, `.script-step .card` |
| 카드 안 요소 간격 | 10px | `.card { gap:10px }` |
| `--su-page-pad` | 28px 56px 72px | `.app-page-body` (1024px 미만 20px 16px 24px) |
| 페이지 머리 | 42px 56px 0 | `.app-page-header` |
| 본문 세로 간격 | 24px (대시보드형 16px) | `.app-page-body { gap }` |
| `--su-sidebar-w` | 184px | `.app-sidebar` |
| `--su-page-cap` | 1280px (대본 넓은 화면 1420px) | `.app-content { --page-cap }` |
| 2열 본문 | `minmax(0,1fr) 300px`, gap 24px, 오른쪽 열 sticky top 24px | `.script-step .script-cols`, `.app-page-body` grid |
| 하단 행동 막대 | 높이 65px, 위 테두리 1px line, 흰 배경 | `.step-fab-bar` |
| 토스트 폭 | `min(480px, 100vw - 32px)`, 오른쪽·아래 24px | `--container-toast`, 토스트 위치 |
| 시트 폭 | `clamp(360px, 26%, 520px)` | `--container-sheet` |
| 반응형 경계 | 1024px(`lg`). 아래에서는 사이드바가 서랍(264px)으로 바뀐다 | `.app-sidebar` 미디어 규칙 |

### 3.8 모서리

| 토큰 | 값 | 쓰임 |
|---|---|---|
| `--su-radius-xs` | 3px | 게이지, 하이라이트 |
| `--su-radius-sm` | 6px | 작은 도구 버튼, 메뉴 항목, `.script-runtime-seg` |
| `--su-radius-nested` | 10px | 카드 안 상자(`.script-sec-note`), 텍스트영역, 칩(`ChoiceChip`) |
| 12px | | 후보 카드(`.candidate-card`), 실패 카드 |
| `--su-radius-control` | 18px | 버튼(`rounded-md`), 입력, 사이드바 행, 세그먼트 탭 |
| `--su-radius-lg` | 24px | `.card`, 알림(`StatusNotice rounded-lg`), 검색 입력 |
| `--su-radius-pill` | 999px | 배지, 칩, 재생 버튼, 단계 원 |

참고(랜딩, 대시보드에 쓰지 않음): 배경 `#0C0A0D`, 패널 `#151117`/`#1D1720`, 글자 `#F7F1F3`, 보조 `#A89BA3`, 강조 `#FF2D55`, 그라데이션 `120deg #FF2D55 → #FF5A3C → #FFB23F`, 기본 모서리 14px, 폭 1180px.

### 3.9 그림자·포커스

| 토큰 | 값 | 출처 |
|---|---|---|
| `--su-shadow-card` | `0 0 0 1px #1011170a, 0 1px 3px #10111714, 0 1px 2px -1px #10111714` | `--shadow-card` (`.card`) |
| `--su-shadow-card-hover` | `0 4px 14px #0f111714` | `.candidate-card:hover` |
| `--su-shadow-modal` | `0 8px 28px #1011172e` | `--shadow-modal` (토스트, 메뉴, 선택된 목소리 행) |
| `--su-shadow-tip` | `0 4px 16px #0006` | `--tip-shadow` |
| `--su-shadow-seg-active` | `0 1px 3px #1011171a` | `.seg-tab.active` |
| `--su-shadow-cta` | `0 6px 16px -6px rgba(232,17,45,.6)` | 홈 '만들기' 버튼 (홈 입력 전용, 대시보드는 쓰지 않음) |
| 포커스 | `outline: 2px solid var(--accent); outline-offset: 2px` | 전역 `:focus-visible` |
| 입력 포커스 | 테두리 `--ink-500`, 배경 흰색 | `input[type=text]:focus` |

### 3.10 모션

| 토큰 | 값 | 출처 |
|---|---|---|
| `--su-dur` / `--su-ease` | 0.15s / `cubic-bezier(.4,0,.2,1)` | `--default-transition-*` (색 전환) |
| `--su-ease-out` | `cubic-bezier(0,0,.2,1)` | `--ease-out` |
| 시트 열기 / 닫기 | 0.28s `cubic-bezier(.22,1,.36,1)` / 0.2s `cubic-bezier(.4,0,1,1)` | `--sheet-*` |
| 토스트 등장 | 0.16s ease-out, 아래 8px에서 올라오며 투명도 0→1 | `@keyframes toast-in` |
| 스켈레톤 | 1.2s ease-in-out 반복, 투명도 .5↔1 | `design-skeleton-pulse` |
| 진행 점 | 1.2s 반복, 투명도 .25↔1 | `ring-dot` |
| 동작 줄이기 | `prefers-reduced-motion`에서 애니메이션 끄고 투명도 .7 고정 | `motion-reduce:animate-none` |

z-index: 토스트 2200, 대화상자 2300, 팝오버 2400.

## 4. 컴포넌트 규칙

`shortus.css`의 클래스 이름과 쇼더스 근거 요소를 함께 적는다.

### 4.1 버튼 `.su-btn`

출처: `button-Cwr25qlH.js` cva. 기본 `inline-flex gap-1.5 rounded-md(18px) border 1px font-medium`, 누르는 동안 `brightness(.95)`, 비활성 `cursor: not-allowed`.

| 변형 | 배경 / 테두리 / 글자 | 비활성 | 근거 화면 |
|---|---|---|---|
| `primary` | accent / accent / 흰색, 600 | 배경·테두리 `#d1d5db`, 글자 흰색 | '디자인 단계로', 'PC에 저장', '새로 만들기' |
| `plain`(기본) | 흰색 / line / ink | 흰색 / line / `#9ca3af` | '채널에 올리기', '폰트 올리기' |
| `ghost` | 투명 / 투명 / ink-500 | 같음 | 텍스트 버튼 |
| `danger` | 흰색 / line / accent | 같음 | 삭제류 |
| `dark` | navy-900 / navy-900 / 흰색 | 같음 | 어두운 강조 |

| 크기 | 높이 · 좌우 여백 · 글자 |
|---|---|
| `lg` (cva 복합 변형 `h-10 px-5`) | 40px · 20px · 14px — 페이지 주 행동 |
| `md`(기본) | 36px · 16px · 14px |
| `compact` | 32px · 12px · 14px |
| `tiny` | 24px · 8px · 12px |
| `icon` | 36×36 (1024px 미만 44×44) |

- 결과 화면의 보조 행동 묶음('디자인 변경', '대본 변경', '이전 버전')은 높이 44px 알약형(`--su-radius-pill`)이다 → `.su-btn--pill`.
- 진행 중에는 `aria-busy`와 회전 아이콘(`loader-circle`) + 진행 문구로 바꾸고 비활성으로 둔다(`pending`, `pendingLabel` 속성).
- hover: 쇼더스 밝은 면 버튼은 hover 색 변화가 없다(어두운 면만 primary → accent-deep). 대시보드는 primary hover를 accent-deep으로, plain hover를 `--su-bg`로 둔다 [확장].

### 4.2 입력 `.su-input` `.su-textarea`

| 요소 | 규칙 | 출처 |
|---|---|---|
| 한 줄 입력 | 높이 36px, 좌우 12px, 테두리 line, 모서리 18px, 14px | `.co-input` |
| 텍스트영역 | 여백 12px 14px, 모서리 10px, 행간 1.55, 최소 높이 120px(원문 입력 190px) | `.source-step textarea`, `.co-textarea` |
| 포커스 | 테두리 ink-500, 배경 흰색 | `input:focus` |
| 오류 | 테두리 accent + 아래 `.su-inline-note`(경고색 12px) | `.co-textarea-over`, `.judge-notice` |
| 라벨 | 500 12px ink-500, 아래 간격 8px | `.label-caps`, `--field-gap` |
| 도움말 | 400 12px ink-500 | `.hint` |
| 대본 섹션 편집 | 16px/1.55, 테두리 투명 → hover 시 line + bg, 포커스 ink-500 | `.script-section-row textarea` |

### 4.3 카드 `.su-card`

흰 배경, 1px line 테두리, 24px 모서리, `--shadow-card`, 세로 flex gap 10px, 여백 20px 24px(`.card`). 카드 안 상자는 10px 모서리 + 1px line(`.script-sec-note`). 선택 상태는 테두리를 ink로(`.voice-card.selected`, `.candidate-card.selected`), hover는 테두리 ink-400 + `--su-shadow-card-hover`.

### 4.4 배지·태그 `.su-badge` `.su-role` `.su-chip`

| 요소 | 규칙 | 출처 |
|---|---|---|
| 배지 | 알약형, 여백 2px 8px, 500 12px, 자간 .02em. 변형 `neutral` `success` `warn` `fail` `auto`(accent-tint/accent-deep) | `badge-DuL4Bfu7.js` |
| 역할 칩 | 알약형, 여백 2px 9px, 500 12px, 색은 §3.5 | `.script-role` |
| 필터 칩 | 알약형, 여백 6px 14px, 600 14px, 기본 흰색/line/ink-500, 선택 navy-900/흰 글자 | `.vp-chip` (라이브러리) |
| 사이드바 NEW | 알약형 accent 채움, 흰 글자 | `.app-nav-new` |

### 4.5 단계 표시 `.su-stepper`

출처: 대본 검수 화면 위저드 상단 `nav`(StepNav). 쇼더스 제작 흐름은 입력 → 대본과 나레이션 → 디자인 → 만들기 → 결과 5단계다.

| 부분 | 규칙 |
|---|---|
| 단계 버튼 | 최소 높이 44px, 좌우 6px, gap 8px, 600 14px ink-500 |
| 원 | 24px, 12px 숫자. 완료: ink 채움 + 흰 체크 / 현재: accent 채움 + 흰 숫자 700 / 미완료: 1px line 테두리 + ink-500 숫자 |
| 현재 단계 이름 | 700 14px ink |
| 연결선 | 높이 2px, 좌우 8px, 최소 16px, 남은 폭 채움. 완료 구간 ink, 나머지 line |
| 페이지 머리 | 단계 아래 eyebrow `2단계 · 대본과 나레이션`(앞에 34×5px accent 막대) + 30px 제목 + 14px 설명 |

### 4.6 탭

| 종류 | 규칙 | 출처 |
|---|---|---|
| 세그먼트 탭 `.su-seg` | 바탕 fill-muted, 여백 4px, 18px 모서리. 탭 7px 16px, 700 14px ink-500. 선택 탭 흰 배경 + ink + `--su-shadow-seg-active` | `.seg-tabs`, `.seg-tab` |
| 밑줄 탭 `.su-tabs` | 탭 8px 12px, 600 14px ink-500, 아래 2px. 선택 시 ink 글자 | `tabs-CbMC1Sir.js` |

밑줄 색: 기본 tabs 청크는 primary(빨강)이지만 라이브러리 화면은 ink 밑줄로 보인다. 대시보드는 빨강을 주 행동에만 남기려고 ink 밑줄을 쓴다.

### 4.7 표·목록

| 요소 | 규칙 | 출처 |
|---|---|---|
| 구분선 행 `.su-row` | grid `32px 1fr auto`, gap 4px 12px, 여백 14px 0, 행 사이 1px line | `.platform-card`(채널 목록) |
| 체크 목록 `.su-checks` | 세로 gap 7px, 행은 15px 아이콘 + 14px 글자(gap 7px) | `.script-checks`(대본 점검) |
| 분할 막대 `.su-meter` | 높이 4px 칸 여러 개, gap 4px, 2px 모서리. 완료 칸 success-text | `.script-checklist-meter` |
| 표 `.su-table` | 쇼더스 Studio에 데이터 표는 없다. 머리 칸은 `.label-caps`, 행은 구분선 행 규칙을 따른다 [확장] | |
| 상태 점 `.su-status` | 6px 점 + 600 12px. ok success-text, warn warn-text, busy accent 맥동 | `.script-sec-status` |

### 4.8 알림·토스트

| 요소 | 규칙 | 출처 |
|---|---|---|
| 상태 알림 `.su-notice` | gap 10px, 여백 12px 14px, 1px 테두리, 24px 모서리. done = success 배경·테두리·글자, 기본 = warn | `StatusNotice` |
| 실패 카드 `.su-notice--fail` | accent-tint 배경, accent 22% 테두리, 16px 모서리 | `.l2s-fail-card` |
| 줄 안내 `.su-inline-note` | warn-text 12px, 행간 1.45, 아이콘 + 문장 | `.judge-notice` |
| 토스트 `.su-toast` | 고정 위치 오른쪽·아래 24px, 폭 최대 480px, 여백 16px, gap 12px, 18px 모서리, `--shadow-modal`, 0.16s 등장 | StepNav 청크의 클립 설문 팝업 클래스(토스트 z-index·폭·등장 토큰 사용). 일반 토스트는 화면에서 직접 보지 못했다 |
| 툴팁 | 배경 `#1f2430`, 글자 `#e8eaed`, 테두리 `#ffffff1f`, `--tip-shadow`, 좁은 폭 190px | `--tip-*` |

### 4.9 로딩

| 요소 | 규칙 | 출처 |
|---|---|---|
| 스켈레톤 `.su-skeleton` | line 색 채움, 6px 모서리, 1.2s 맥동 | `skeleton` 청크, `.design-scene-skeleton` |
| 진행 막대 `.su-progress` | 높이 10px, 알약형, 트랙 fill-muted, 채움 accent | `progress` 청크, `--spacing-progress-h` |
| 버튼 진행 | 14px 회전 아이콘 + 진행 문구, 비활성 | `button` 청크 `pending` |

### 4.10 빈 상태 `.su-empty`

가운데 정렬, 세로 gap 16px, 여백 48px 16px, ink-500 글자(`.empty`). 쇼더스 빈 상태는 짧은 사실 문장 + 다음 행동 버튼 하나로 구성된다(채널: "연결된 채널이 없어 발행할 수 없습니다. 채널을 먼저 연결해 주세요.").

### 4.11 사이드바·하단 행동 막대

- 사이드바 `.su-sidebar`: navy-900, 폭 184px, 여백 24px 12px, sticky. 메뉴 행 높이 43px, 여백 8px, 18px 모서리, 600 14px, 아이콘 18px, 비활성 `#9aa1ae`, 활성·hover navy-800 + 흰 글자. 구분선 1px line-dark, 위 여백 14px.
- 하단 행동 막대 `.su-fab-bar`: 단계 화면 아래 고정, 흰 배경 + 위 테두리, 오른쪽 끝에 주 버튼 1개, 왼쪽에 상태 문장(12px ink-500).
- 아이콘: 쇼더스는 lucide(ISC 라이선스) 선 아이콘 18px(메뉴)·15~16px(본문), 선 굵기 2를 쓴다. 대시보드는 `lucide-react`를 직접 설치해 쓴다(쇼더스 파일 복사 아님).

## 5. 말투·문구

| 자리 | 쇼더스 패턴 | 예 (출처 화면) |
|---|---|---|
| 설명·도움말·상태 | 해요체 | "섹션마다 ▶로 들어보고 그 자리에서 고칠 수 있어요." (검수), "다 만들었어요" (결과), "모든 플랜에서 바로 쓸 수 있어요" (라이브러리) |
| 페이지 부제 | 하세요체 명령 | "플랜을 관리하고 결제 이력을 확인하세요." (결제), "채널 성과를 보고, 숏폼을 발행하고, 자동 발행을 설정하세요." (채널) |
| 막힘·오류 안내 | 합니다체 + "~해 주세요" | "연결된 채널이 없어 발행할 수 없습니다. 채널을 먼저 연결해 주세요." (채널) |
| 입력 안내(placeholder) | 하세요체 | "기사·유튜브 링크나 글을 붙여넣으세요" (홈), "무엇이 궁금하세요?" (도움말) |
| 버튼 | 마침표 없는 짧은 동사구. "~하기", 명사+조사(목적지), 명사 | "연결하기", "요금제 보기", "새로 만들기", "디자인 단계로", "PC에 저장", "채널에 올리기", "대본 변경", "되돌리기", "처음 상태로" |
| 점검 항목 | 조건을 명사구로 | "모든 섹션이 5~300자", "첫 섹션이 훅", "나레이션 100초 이내" |
| 수치 | "약" + 숫자 + 단위, 항목 사이 가운뎃점 ` · ` | "약 5.1초", "약 5크레딧 · 완성될 때 차감", "0:25 · 1080×1920 · 9:16" |
| 단계 머리 | "N단계 · 단계 이름" | "2단계 · 대본과 나레이션" |
| 버튼 이름 인용 | 낫표 「 」 | "「디자인 단계로」를 누르면 고친 섹션만 다시 만들어요." |
| 비용·조건 공지 | 사실 먼저, 조건 뒤 | "유료 플랜으로 바꾼 뒤 다시 만들면 워터마크 없이 저장돼요." |

대시보드 적용:

- 판정 이유: 해요체 한두 문장. 무엇이 어디서 틀렸는지 먼저, 할 일은 뒤에. 예: "섹션 3에 괄호 안 주소가 있어요. 나레이션으로 읽으면 어색하니 빼거나 자막으로 옮겨 주세요."
- 버튼: "판정 시작", "다시 판정", "JSON 내려받기", "판정 기준 보기", "새 판정".
- 실패(작업 `failed`): 합니다체 사실 + 해 주세요. 예: "쇼더스 하루 생성 한도를 다 썼습니다. 내일 다시 시도하거나 대본 ID로 판정해 주세요."
- 판정값 `PASS` `REVISE` `REVIEW`는 영문 그대로 두고 옆에 한국어 설명을 붙인다("REVISE · 수정 필요", "REVIEW · 확인 필요", "PASS · 통과").

## 6. 대시보드에 그대로 쓰는 패턴

| 대시보드 요소 | 쇼더스 근거 |
|---|---|
| 앱 틀 | 사이드바 184px + 본문 최대 1280px, 페이지 머리(eyebrow·제목·부제) |
| 판정 화면 2열 | 대본 검수 화면 `minmax(0,1fr) 300px`, 오른쪽 열 sticky |
| 판정 요약 카드 | 대본 검수 '대본 점검 3/3' 카드: `.label-caps` + 개수 + 분할 막대 + 체크 목록 |
| 작업 진행 단계 | 위저드 StepNav (입력 → 대본 수집 → 판정 → 결과) |
| 대본 섹션 표시 | `.script-section` 카드 + 역할 칩 + 섹션 본문 16px |
| 하단 행동 | `.step-fab-bar` + 주 버튼 1개 |

## 7. 확장 규칙 (쇼더스에 없는 판정 전용 요소)

### 7.1 판정 배지

쇼더스 배지 변형 4개(success · warn · fail · neutral)에 판정값을 대응시켰다. 판정 결정 규칙(`design/architecture.md` §5.1)의 심각도 순서를 따른다.

| 판정 | 의미 | 변형 | 색 | 근거 |
|---|---|---|---|---|
| `REVISE` | 게이트 항목 위반 확인. 제작 전 수정 필요 | `fail` | accent `#e8112d` 채움 / 흰 글자 | 배지 `fail` = 강조색 채움 |
| `REVIEW` | 위반은 없지만 미확정·미측정·실행 실패가 있음. 사람 확인 필요 | `warn` | `#fef3c7` / `#92600a` | 대본 검수의 근거 없는 수치 표시(`.script-sec-mark`), `.judge-notice`가 같은 경고색 |
| `PASS` | 게이트 항목 모두 통과 | `success` | `#e3f4e9` / `#187534` | '완성' 배지, 대본 점검 3/3 |

- 크기: 목록용 4px 12px · 700 14px, 머리용(`--lg`) 6px 16px · 16px. 앞에 16~18px 원형 아이콘(통과 체크 / 경고 느낌표 / 위반 X)을 붙여 색만으로 구분하지 않게 한다.
- 줄바꿈 [확장]: 판정 배지는 `white-space: nowrap; flex: none`으로 한 줄을 유지하고 옆의 긴 제목 때문에 줄어들지 않게 한다. 쇼더스 화면에서 긴 제목과 배지가 같은 행에 놓인 경우를 실측한 값이 아니다. `nowrap`은 쇼더스 공통 배지(`badge` 청크)의 `whitespace-nowrap`을 이은 것이고 `flex: none`은 우리 규칙이다.
- `REVISE` 채움 빨강은 주 버튼과 색이 같다. 한 화면에 채움 빨강 배지는 판정 머리 1곳과 게이트 위반 행에만 둔다.

### 7.2 항목별 결과 행

근거: `.platform-card` 구분선 행 + `.script-check` 아이콘 목록.

| 부분 | 규칙 |
|---|---|
| 배치 | grid `20px 1fr auto`, 여백 14px 0, 행 사이 1px line. 이유 문장은 둘째 줄에서 2~3열을 차지 |
| 아이콘 | 18px. pass success-text / violation accent(게이트) 또는 fail-ink(진단) / unresolved·not_measured·execution_failed warn-text / not_applicable ink-400 |
| 이름 | 600 14px. 앞에 항목 ID(C4, L2)를 mono 11px ink-400 |
| 상태 배지 | pass `success` '통과' / violation 게이트 `fail` '위반', 진단 `fail-soft` '위반' / unresolved `warn` '미확정' / not_measured `warn` '미측정' / execution_failed `warn` '실행 실패' / not_applicable `neutral` '해당 없음' |
| 진단 항목 | `outline` 배지 '진단'을 상태 배지 앞에 붙인다. 진단 위반은 결정에 반영되지 않으므로 채움 빨강 대신 `fail-soft`(accent-tint / fail-ink)를 쓴다 |
| 묶음 | 게이트 항목 카드와 진단 항목 카드를 나누고, 카드 머리 오른쪽에 "결정에 반영돼요" / "표시만 하고 결정에는 반영하지 않아요" |
| 이유 | 13~14px ink-500, 해요체 |
| 상호작용 | 행을 누르면(Enter·Space 포함) 해당 근거 구간을 `data-open`으로 강조, 행은 `aria-expanded` |

### 7.3 원문·대본 근거 하이라이트

근거: `.script-sec-mark` (warn-bg 배경, warn-text 점선 밑줄, 밑줄 간격 4px, 굵기 1.5px, 3px 모서리, 열림 상태 warn-line).

| 종류 | 배경 | 밑줄 | 쓰임 |
|---|---|---|---|
| 미확정 (기본) | warn-bg `#fef3c7` | 점선 warn-text | unresolved, 근거 없음 |
| 위반 | accent-tint `#fce8eb` | 실선 fail-ink `#a63d3d` | violation 근거 구간 (원문·대본 양쪽) |
| 근거 일치 | success-bg `#e3f4e9` | 점선 success-text | 대조해 맞은 구간 |
| 열림·hover | warn-line `#f0dca3` (위반은 accent 22% 혼합) | 같음 | 선택된 항목의 구간 |

- 원문과 대본을 나란히 두 상자(10px 모서리 박스)로 보여 주고, 같은 근거는 양쪽에 같은 종류로 표시한다.
- 대본 쪽은 섹션마다 역할 칩 + 본문 16px/1.55로 대본 검수 화면과 같은 모양을 유지한다.
- 하이라이트 범례를 카드 머리 오른쪽에 둔다.

### 7.4 판정 요약 카드

대본 검수 '대본 점검' 카드 구조를 그대로 쓴다: `label-caps` '판정' + 오른쪽 "게이트 N/M 통과"(600 12px, 전부 통과면 success-text, 아니면 accent) → 게이트 수만큼 4px 분할 막대(통과 success-text, 위반 accent, 미확정 warn-text) → 판정 배지 → 규칙 한 줄(`.hint`) → 게이트 항목 체크 목록.

### 7.5 작업 진행 단계

쇼더스 StepNav 모양으로 `job_status`를 표시한다: 입력 → 대본 수집(`collecting`) → 판정(`judging`) → 결과(`done`). `queued`는 대본 수집 단계에 진행 점(`.su-status[data-tone=busy]`) "대기 중"으로 표시한다. `failed`는 실패한 단계 원을 흰 배경 + accent 테두리·숫자로 바꾸고 [확장], 페이지 위에 실패 알림(`.su-notice--fail`)과 이유 코드 문장을 둔다.

## 8. 사용법

```css
/* 대시보드 진입 CSS */
@import "pretendard/dist/web/static/pretendard.css";
@import "../../packages/ui-tokens/shortus.css";
```

```jsx
<body className="su-root">
<span className="su-verdict" data-verdict={decision}>{decision}</span>
<mark className="su-mark" data-kind="violation" data-open={open}>하루 5권까지</mark>
```

컴포넌트 클래스는 `@layer su-components` 안에 있어 대시보드의 레이어 없는 스타일이 항상 이긴다. 토큰만 쓰고 컴포넌트를 직접 만들어도 된다.

## 9. 확인하지 못한 것

- 밝은 면 버튼 hover 색: 스타일시트에 규칙이 없어 §4.1처럼 정했다.
- 대본 검수 화면 캡처: 백그라운드 탭에서 화면 캡처가 시간 초과되어 기존 조사 캡처(2026-11-29)를 썼다. 값은 같은 화면의 계산값에서 읽었다.
- 디자인·만들기 단계(3·4단계) 화면과 모달 대화상자: 상태를 바꾸는 진입이 필요해 열지 않았다. 모달 값은 `ModalFrame`·`--shadow-modal`·`--type-dialog-title`에서만 확인했다.
- 데이터 표: Studio에 표 형태 화면이 없어 §4.7 표 규칙은 확장이다.
