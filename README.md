<div align="center">
  <h1>쇼츠 대본 품질 판정기</h1>
  <p>쇼더스(ShortUs) 대본을 영상으로 만들기 전에 판정하는 API</p>
  <p>
    <img alt="WSL2 Ubuntu 22.04 이상" src="https://img.shields.io/badge/WSL2-Ubuntu%2022.04%2B-E95420?style=flat-square&logo=ubuntu&logoColor=white">
    <img alt="Node.js 22.13 이상" src="https://img.shields.io/badge/Node.js-22.13%2B-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white">
    <img alt="NestJS" src="https://img.shields.io/badge/NestJS-API-E0234E?style=flat-square&logo=nestjs&logoColor=white">
    <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-Docker-4169E1?style=flat-square&logo=postgresql&logoColor=white">
  </p>
  <p>
    <a href="#설치"><b>설치</b></a>
    ·
    <a href="docs/api.md">API 안내</a>
    ·
    <a href="https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo.mp4">시연 영상</a>
  </p>
</div>

쇼츠 대본 품질 판정기는 생성된 대본을 원문과 대조하여 그대로 제작해도 되는지, 고쳐야 하는지를 근거와 함께 알려 주는 API 서버입니다. 웹 화면에서도 같은 결과를 확인할 수 있습니다.

![원문과 다른 수치를 찾아 대본과 원문 문장을 강조한 판정 화면](docs/media/result.png)

## 할 수 있는 일

### 대본 판정

14개 항목을 검사하여 세 가지 중 하나로 판정합니다. 총점 대신 항목별 결과와 근거를 제공합니다.

| 결과 | 의미 |
| --- | --- |
| **PASS** | 자동 판정 항목에서 문제를 찾지 못함. 영상 제작 진행 |
| **REVISE** | 자동 판정 항목에서 위반을 확인. 문제 문장을 확인하여 수정 |
| **REVIEW** | 자동 판정 항목을 확정하지 못함. 사람이 확인 |

### API로 판정 요청

대본을 보내면 작업 번호를 바로 돌려주고, 진행률과 결과를 JSON으로 조회할 수 있습니다. 아래는 대본의 '5년 이하의 징역'을 '15년 이하의 징역'으로 바꿔 보낸 예시입니다. 미리 보기를 누르면 [영상](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo-api.mp4)(1분 4초)이 열립니다.

[![커맨드라인에서 판정을 요청하고 결과를 조회하는 화면](docs/media/demo-api.gif)](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo-api.mp4)

### 문제 문장과 근거 확인

위반한 항목을 누르면 대본의 문제 문장과 원문의 근거 문장을 함께 강조합니다. [영상](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo-detect.mp4)(28초)

[![판정 이유와 근거 문장을 확인하는 화면](docs/media/demo-detect.gif)](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo-detect.mp4)

### 원문에서 판정까지

원문을 넣으면 쇼더스에서 대본을 생성하고, 이어서 판정합니다. 판정하는 동안 어떤 항목을 검사하는지 실시간으로 표시합니다. [영상](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo.mp4)(1분 39초)

[![원문 입력부터 판정 결과까지 진행하는 화면](docs/media/demo.gif)](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo.mp4)

시연은 Claude Code로 판정한 실제 화면이며 대기 구간은 배속하였습니다.

### 그 밖의 기능

| 기능 | 설명 |
| --- | --- |
| 예시 결과 | 로그인과 API 키 없이 실제 판정 결과 5건을 조회합니다 |
| 세 가지 입력 | 원문, 쇼더스 대본 ID, 대본 JSON으로 판정을 요청합니다 |
| 3회 다수결 | LLM 항목은 3회 실행하여 다수결로 판정합니다 |
| 판정 기록 | 원문, 대본, 항목별 결과, 판정 기준의 버전을 함께 저장합니다 |
| 검사 추가 | 검사 클래스와 설정을 추가하여 항목을 늘릴 수 있습니다 |

## 검사 항목

| 구분 | 항목 | 판정 결과에 반영 |
| --- | --- | --- |
| 자동 판정 5개 | 구조 규격, 읽으면 안 되는 글자, 수치·대상·검산, 명시적 약속 이행, 대본 내부 일관성 | 반영 |
| 참고 지적 3개 | 길이 필드 일치, 훅의 기대 회수, 지시 대상 | 반영하지 않음 |
| 값 표시 6개 | 읽기 음절, 말투, 어휘 등급, 명사 연속, 문장 길이, 관형절 | 반영하지 않음 |

## 설치

WSL2(Ubuntu 22.04 이상), Node.js 22.13 이상, Docker가 필요합니다.

```sh
git clone https://github.com/JioBani/ShortUs ~/shorts-judge
cd ~/shorts-judge
npm ci
```

| 목적 | 명령 | 준비할 것 |
| --- | --- | --- |
| 예시 결과 보기 | `npm run demo` | 없음 |
| 직접 판정하기 | `npm run setup:claude` 또는 `npm run setup:codex` 후 `npm start` | LLM 로그인. 원문이나 쇼더스 대본 ID로 판정하려면 쇼더스 API 키 |

실행 후 http://127.0.0.1:4310 에 접속합니다.

### AI 에이전트에게 설치 맡기기

저장소 폴더에서 Claude Code, Codex 등의 에이전트를 실행하고 아래와 같이 요청합니다.

```text
AGENTS.md를 참고해서 이 프로젝트를 설치하고 실행해 줘.
```

## 처음 사용하기

1. 설정 화면에서 Claude 또는 Codex에 로그인합니다.
2. 설정 화면에서 쇼더스 API 키를 입력합니다.
3. **새 판정**에서 원문을 입력하고 판정을 시작합니다.
4. 판정이 끝나면 결과와 근거를 확인합니다.

예시 결과는 판정 목록에서 **예시**를 선택하면 볼 수 있습니다.

## 지원하는 LLM

| LLM | 모델 | 필요 조건 |
| --- | --- | --- |
| Codex (기본) | gpt-6.2-sol | ChatGPT 구독 |
| Claude Code | Sonnet | Claude 구독 |

검증 수치는 Codex 조건에서 측정하였습니다. 다른 모델로 판정하면 결과에 표시합니다. LLM 로그인은 시연과 테스트를 위한 방식이며, 실제 서비스에서는 LLM 공급자의 API를 사용합니다.

## 제한 사항

- WSL에서만 실행할 수 있으며, `/mnt` 아래의 Windows 드라이브에서는 실행되지 않습니다.
- API는 같은 PC에서만 호출할 수 있습니다.
- 작업은 한 번에 하나씩 처리합니다.
- 판정 시간은 LLM 상태에 따라 달라집니다.

## 데이터

판정 기록은 사용자 PC의 PostgreSQL에 저장합니다. 원문은 쇼더스에, 원문과 대본은 선택한 LLM에 전달합니다. 화면에서 입력한 쇼더스 API 키는 서버 메모리에만 보관합니다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [시연 및 사용 안내](docs/usage.md) | 설치, API와 웹 화면 사용 방법 |
| [API 안내](docs/api.md) | 요청, 진행률, 결과 조회, 오류 코드 |
| [시스템 아키텍처](design/architecture.md) | 구성 요소, 판정 흐름, 데이터 모델 |
| [개발 안내](docs/development.md) | 환경 변수, 검사 추가, 빌드와 시험 |
| [QA 결과](tests/qa/results.md) | 시험 시나리오와 실행 결과 |
