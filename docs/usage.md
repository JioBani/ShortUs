# 시연 및 사용 안내

판정기의 시연 영상과 실행 및 사용 방법을 안내하는 문서입니다.

## 1. 시연

| 구분 | 내용 | 영상 |
|---|---|---|
| 커맨드라인 API | 판정을 요청하고 진행률과 결과를 JSON으로 조회 | [시연 영상 (1분 4초)](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo-api.mp4) |
| 웹 UI | 원문 입력부터 대본 생성, 판정, 결과 확인까지 진행 | [시연 영상 (1분 39초)](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo.mp4) |
| 수치 오류 검출 | 커맨드라인 API로 판정한 결과를 웹에서 열어 대본과 원문의 근거를 확인 | [시연 영상 (28초)](https://cdn.jsdelivr.net/gh/JioBani/ShortUs@51a04ea/docs/media/demo-detect.mp4) |

- 커맨드라인 API, 수치 오류 검출: 대본의 '5년 이하의 징역'을 '15년 이하의 징역'으로 바꿔 원문과 다르게 만든 예시 1건을 Claude Code로 판정. 타이핑은 재생 연출이며 명령과 출력은 실제 기록
- 웹 UI: 실제 쇼더스 대본 생성과 Claude Code 판정. 로그인과 키는 연결된 상태이며, 결과 장면은 같은 판정을 다시 촬영하여 연결
- 대기 구간은 배속

## 2. 설치

### 가. 저장소 복제

WSL 안의 폴더(홈 권장)에 복제합니다. `/mnt` 아래에서는 실행되지 않습니다.

```sh
git clone https://github.com/JioBani/ShortUs ~/shorts-judge
```

### 나. 에이전트에게 설치 요청

복제한 폴더에서 Claude Code 또는 Codex 등의 에이전트를 실행하고 아래와 같이 요청합니다.

```text
AGENTS.md를 참고해서 이 프로젝트를 설치하고 실행해 줘.
```

### 다. 접속

| 구분 | 방법 |
|---|---|
| 예시 결과 보기 | `http://127.0.0.1:4310`의 판정 목록에서 **예시**를 선택. 로그인과 API 키 불필요 |
| 직접 판정하기 | 설정 화면에서 LLM과 쇼더스 API 키를 연결한 후 판정 |

LLM 로그인은 시연과 테스트를 위한 방식이며, 실제 서비스에서는 LLM 공급자의 API를 사용합니다.

## 3. 커맨드라인 API

### 가. 판정 요청

| 입력 | `input_type` | 처리 |
|---|---|---|
| 원문 | `source_text` | 쇼더스 대본을 생성한 후 판정 |
| 쇼더스 대본 ID | `shortus_script_id` | 기존 대본을 조회하여 판정 |
| 대본 JSON | `script_json` | 전달한 대본을 판정 |

```sh
curl -sS http://127.0.0.1:4310/api/jobs -H 'Content-Type: application/json' -d @- <<'JSON'
{
  "input_type": "script_json",
  "source": {
    "title": "해봄센터 주말 공예 교실",
    "body": "해봄센터는 일요일 오후 2시에 무료 공예 교실을 엽니다. 정원은 20명이고 장소는 1층 마루방입니다."
  },
  "script": {
    "sections": [
      { "role": "hook", "text": "일요일에 공예를 배울 분은 해봄센터로 오세요." },
      { "role": "stat", "text": "정원은 80명입니다." }
    ]
  }
}
JSON
```

### 나. 결과 조회

작업 상태가 `done`이 되면 결과를 조회합니다.

```sh
curl -sS http://127.0.0.1:4310/api/jobs/{job_id}
curl -sS http://127.0.0.1:4310/api/jobs/{job_id}/result
```

예시 데이터 중 정원이 다른 대본의 판정 결과입니다(주요 항목만 표시).

```json
{
  "decision": "REVISE",
  "checks": [
    {
      "check_name": "수치·대상·검산",
      "status": "violation",
      "evidence": [
        { "kind": "script", "section": 3, "quote": "정원은 80명입니다." },
        { "kind": "source", "section": null, "quote": "정원은 20명이고 장소는 1층 마루방입니다." }
      ]
    }
  ]
}
```

전체 API는 서버 실행 후 `http://127.0.0.1:4310/api/docs`에서 확인할 수 있습니다.

## 4. 웹 UI

1. **새 판정**에서 원문, 대본 ID, 대본 JSON 중 하나를 입력하고 판정을 시작합니다.
2. 진행 상태에서 단계와 항목별 진행을 확인합니다.
3. 판정 상세에서 판정 결과와 항목별 이유, 원문과 대본의 근거를 확인합니다.
4. 판정 목록에서 지난 결과를 조회합니다.

## 5. 수동 설치

- 실행 환경: WSL2(Ubuntu 22.04 이상), Node.js 22.13 이상, Docker
- 저장소 위치: WSL 안의 폴더(홈 권장, `/mnt` 불가)

| 구분 | 명령 |
|---|---|
| 설치 | `npm ci` |
| 예시 결과 보기 | `npm run demo` |
| LLM CLI 설치 | `npm run setup:codex` 또는 `npm run setup:claude` |
| 실행 | `npm start` |
