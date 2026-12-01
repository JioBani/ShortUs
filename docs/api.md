# API 사용 안내

중간 서버가 판정 서버를 호출하는 방법을 설명하는 문서입니다.

기본 정책은 14개 항목을 검사합니다. 판정을 요청하기 전에 사용할 LLM CLI를 [연결](development.md#llm-연결)하세요. 원문이나 쇼더스 대본 ID를 쓰려면 대시보드 설정에서 쇼더스 API 키를 연결합니다. 키를 재시작 후에도 쓰려면 루트에 `.env.example`을 `.env`로 복사하고 `SHORTUS_API_KEY`를 채웁니다. 원문 입력은 쇼더스에 대본 초안만 요청합니다.

## 1. 작업 생성

아래 세 입력 중 하나를 보냅니다. 응답은 HTTP 202이며 `job_id`가 포함됩니다. `llm_provider`를 생략하면 정책의 기본 공급자를 사용합니다.

대본 JSON은 쇼더스 키 없이 요청할 수 있습니다. 원문 근거도 검사하려면 같은 요청에 `source`를 넣습니다.

```sh
API=http://127.0.0.1:4310/api
curl --fail-with-body -sS "$API/jobs" -H 'Content-Type: application/json' -d @- <<'JSON'
{
  "input_type": "script_json",
  "source": {
    "title": "새봄도서관 무료 수리 교실",
    "body": "새봄도서관이 이번 토요일 오전 10시에 무료 수리 교실을 엽니다."
  },
  "script": {
    "sections": [
      { "role": "hook", "text": "고장 난 물건이 있나요? 이번 주말에 도서관에 가 보세요." },
      { "role": "point", "text": "새봄도서관이 무료 수리 교실을 엽니다." },
      { "role": "stat", "text": "수리 교실은 토요일 오전 10시에 시작합니다." },
      { "role": "cta", "text": "방문하실 분은 토요일 오전 10시를 기억해 두세요." }
    ]
  }
}
JSON
```

원문에서 쇼더스 대본을 생성한 뒤 판정하려면 다음처럼 요청합니다.

```sh
curl --fail-with-body -sS "$API/jobs" -H 'Content-Type: application/json' -d @- <<'JSON'
{
  "input_type": "source_text",
  "source": {
    "title": "새봄도서관 무료 수리 교실",
    "body": "새봄도서관이 이번 토요일 오전 10시에 무료 수리 교실을 엽니다."
  }
}
JSON
```

이미 만든 쇼더스 대본은 응답에서 받았던 대본 ID를 사용합니다.

```sh
curl --fail-with-body -sS "$API/jobs" -H 'Content-Type: application/json' \
  -d '{"input_type":"shortus_script_id","shortus_script_id":"실제 쇼더스 대본 ID"}'
```

## 2. 상태 조회

```sh
JOB_ID='작업 생성 응답의 job_id'
curl --fail-with-body -sS "$API/jobs/$JOB_ID"
```

`status`가 `done` 또는 `failed`가 될 때까지 3초 간격으로 조회합니다. 작업은 한 번에 하나씩 실행되며 나머지 작업은 `queued`에서 기다립니다. `failed`면 `failure_code`와 `failure_detail`을 확인합니다. 재시작으로 중단된 작업의 코드는 `interrupted`입니다.

`judging`이고 예정 회차가 확정되면 같은 응답의 `progress`에서 LLM 검사 진행 상태를 읽을 수 있습니다. 대시보드는 이 단계에서 1초마다 갱신합니다. 다음은 개발용 LLM 예시 검사의 두 번째 시도가 실행 중인 경우입니다.

```json
{
  "total_repetitions": 1,
  "succeeded_repetitions": 0,
  "failed_repetitions": 0,
  "elapsed_ms": 3500,
  "checks": [
    { "check_id": "example_llm", "check_name": "예시 LLM 검사", "status": "running",
      "total_repetitions": 1, "succeeded_repetitions": 0, "failed_repetitions": 0 }
  ],
  "running": [
    { "check_id": "example_llm", "repetition": 1, "attempt": 2, "elapsed_ms": 430 }
  ]
}
```

완료 회차는 `succeeded_repetitions + failed_repetitions`입니다. 재시도는 같은 회차의 `attempt`를 늘립니다. 실행하지 않는 검사는 예정 회차에서 제외합니다. 진행 상태에는 실행 결과만 집계하며, 통과·위반은 완료 후 결과 API에서 확인합니다. 예정 회차가 확정되기 전과 `judging` 이외에는 `progress`가 `null`입니다.

## 3. 결과 조회

```sh
curl --fail-with-body -sS "$API/jobs/$JOB_ID/result"
```

`decision`은 `PASS`(제작 진행), `REVISE`(수정 요청), `REVIEW`(사람 확인 필요) 중 하나입니다. `reason_codes`와 `gate_check_ids`에서 결정 이유와 관련 항목을 확인합니다. `checks[]`에는 자동 판정(`gate`), 참고 지적(`diagnostic`), 값 표시(`measurement`)가 포함됩니다. 항목의 `reason_code`는 호출 측의 분기 조건에 쓸 수 있고, `summary`와 `evidence`에서 설명과 인용 구절을 읽을 수 있습니다. `validation_scope`에는 실험 조건과 다른 점이 기록됩니다. `null`은 범위를 기록하지 않은 판정입니다.

| HTTP | 오류 코드 | 확인할 값 |
| --- | --- | --- |
| 422 | `invalid_input` | `error.details.field`에 표시된 입력. 공급자별 고정 모델을 쓰므로 `llm_model`은 생략할 수 있습니다. |
| 409 | `llm_unavailable` | 선택한 공급자의 설치·로그인 상태 |
| 409 | `shortus_key_missing`, `shortus_auth_failed`, `shortus_quota_exhausted` | 쇼더스 키와 일일 생성 가능 횟수 |
| 409 | `job_not_done`, `job_failed` | 작업 상태 및 실패 코드 |
| 404 | `job_not_found` | 요청한 작업 ID |

API 스키마와 요청·응답 형식은 [로컬 API 문서](http://127.0.0.1:4310/api/docs)와 [OpenAPI YAML](http://127.0.0.1:4310/api/openapi.yaml)에서 확인할 수 있습니다. [대시보드](http://127.0.0.1:4310)는 같은 API 응답을 보여 줍니다.
