# 쇼츠 대본 품질 판정기

쇼더스(ShortUs)가 만든 쇼츠 대본을 **영상으로 만들기 전에 판정하는 API**입니다. 대본을 원문과 대조하여 그대로 써도 되는지, 고쳐야 하는지를 근거와 함께 알려 줍니다. 웹 화면에서도 같은 결과를 확인할 수 있습니다.

## 판정 결과

| 결과 | 의미 |
|---|---|
| **PASS** | 자동 판정 항목에서 문제를 찾지 못함. 영상 제작 진행 |
| **REVISE** | 자동 판정 항목에서 위반을 확인. 문제 문장과 근거를 확인하여 수정 |
| **REVIEW** | 자동 판정 항목을 확정하지 못함. 사람이 확인 |

14개 항목을 검사하며, 총점 대신 항목별 결과와 근거를 제공합니다.

| 구분 | 항목 | 결과에 반영 |
|---|---|---|
| 자동 판정 5개 | 구조 규격, 읽으면 안 되는 글자, 수치·대상·검산, 명시적 약속 이행, 대본 내부 일관성 | 반영 |
| 참고 지적 3개 | 길이 필드 일치, 훅의 기대 회수, 지시 대상 | 반영하지 않음 |
| 값 표시 6개 | 읽기 음절, 말투, 어휘 등급, 명사 연속, 문장 길이, 관형절 | 반영하지 않음 |

## 시연

미리 보기를 누르면 영상으로 재생됩니다. 대기 구간은 배속하였습니다.

### 커맨드라인 API (1분 4초)

대본의 '5년 이하의 징역'을 '15년 이하의 징역'으로 바꿔 원문과 다르게 만든 예시 1건을 Claude Code로 판정합니다.

[![커맨드라인 API (1분 4초) 시연](docs/media/demo-api.gif)](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo-api.mp4)

### 웹 UI (1분 39초)

원문 입력부터 쇼더스 대본 생성, Claude Code 판정, 결과 확인까지 진행합니다. 로그인과 키는 연결된 상태입니다.

[![웹 UI (1분 39초) 시연](docs/media/demo.gif)](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo.mp4)

### 수치 오류 검출 (28초)

위 API 판정 결과를 웹에서 열어 대본과 원문의 근거를 확인합니다.

[![수치 오류 검출 (28초) 시연](docs/media/demo-detect.gif)](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo-detect.mp4)

## 실행

WSL2(Ubuntu 22.04 이상), Node.js 22.13 이상, Docker가 필요합니다. 저장소는 WSL 안의 폴더에 복제합니다. `/mnt` 아래에서는 실행되지 않습니다.

```sh
git clone https://github.com/JioBani/ShortUs ~/shorts-judge
cd ~/shorts-judge
npm ci
```

| 목적 | 명령 | 필요한 것 |
|---|---|---|
| 예시 결과 보기 | `npm run demo` | 없음 |
| 직접 판정하기 | `npm run setup:claude` 또는 `npm run setup:codex` 후 `npm start` | 설정 화면에서 LLM 로그인. 원문이나 쇼더스 대본 ID로 판정하려면 쇼더스 API 키 |

실행 후 http://127.0.0.1:4310 에 접속합니다. 예시 결과는 판정 목록에서 **예시**를 선택합니다.

AI 에이전트에게 설치를 맡길 때는 저장소 폴더에서 아래와 같이 요청합니다.

```text
AGENTS.md를 참고해서 이 프로젝트를 설치하고 실행해 줘.
```

## 문서

| 문서 | 내용 |
|---|---|
| [시연 및 사용 안내](docs/usage.md) | 설치, API와 웹 화면 사용 방법 |
| [API 사용 안내](docs/api.md) | 요청, 진행률, 결과 조회, 오류 코드 |
| [시스템 아키텍처](design/architecture.md) | 구성 요소, 판정 흐름, 데이터 모델 |
| [개발 안내](docs/development.md) | 환경 변수, 검사 추가, 빌드와 시험 |
| [QA 결과](tests/qa/results.md) | 시험 시나리오와 실행 결과 |
