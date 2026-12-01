# 쇼츠 대본 품질 판정 서비스 설계

## 1. 개요

쇼더스(ShortUs)가 만든 대본을 렌더링 전에 자동 판정하는 API 서비스다. 중간 서버가 판정을 요청하면 항목별로 검사해 PASS / REVISE / REVIEW와 그 이유를 JSON으로 돌려준다. 대본이 아직 없으면 원문으로 쇼더스 생성까지 이어서 한다. 대시보드는 같은 API를 쓰는 확인용 화면이다.

| 원칙 | 내용 |
|---|---|
| 점수 합산 없음 | 결정 + 이유 코드 + 항목별 결과로 낸다 |
| 근거 표시 | 항목 값마다 출처(코드 계산 / 모델 추정 / 미측정)와 근거(대본 섹션 번호, 원문 인용)를 남긴다 |
| 설정으로 조정 | 검사 항목과 기준값은 정책 파일 하나로 바꾸고, 판정마다 정책 버전을 기록한다 |
| 실패 분석 | 어떤 항목이 왜 실패했는지 판정 상세에서 근거와 함께 본다 |

## 2. System Context (C4 Level 1)

```mermaid
flowchart LR
  CS["중간 서버<br/>(API 호출)"]
  EV["평가자<br/>(브라우저)"]
  subgraph SYS["판정 서비스"]
    J["판정 서버 + DB"]
  end
  SH["쇼더스 외부 API"]
  LP["LLM 공급자<br/>(Anthropic / OpenAI)"]
  CS -- "판정 요청, 상태·결과 조회" --> J
  EV -- "대시보드에서 확인" --> J
  J -- "대본 생성 요청 · 완료 조회" --> SH
  J -- "CLI 경유 호출 (평가자 로그인)" --> LP
```

쇼더스가 원문과 대본을 소유하고, 판정 서비스는 받은 대본의 사본과 판정 결과만 저장한다.

## 3. Container (C4 Level 2)

```mermaid
flowchart LR
  subgraph PC["평가자 PC (WSL2)"]
    BR["대시보드<br/>React SPA"]
    SV["판정 서버<br/>NestJS"]
    subgraph CLI["LLM CLI (자식 프로세스)"]
      CC["Claude Code"]
      CX["Codex"]
    end
    FS[("저장소 파일<br/>정책 · 프롬프트")]
    subgraph DK["Docker"]
      DB[("PostgreSQL")]
    end
  end
  subgraph NET["외부"]
    SH["쇼더스 API"]
    AN["Anthropic"]
    OA["OpenAI"]
  end

  BR -- "REST/JSON" --> SV
  SV -- "TypeORM" --> DB
  SV -- "HTTPS + API 키" --> SH
  SV -- "stdin/stdout JSON" --> CC
  SV -- "stdin/stdout JSON" --> CX
  CC --> AN
  CX --> OA
  SV -- "정책·프롬프트 읽기" --> FS
```

판정 서버, CLI, Docker는 WSL2에서 실행하고 대시보드는 Windows 브라우저에서 연다. 지원 환경은 WSL2뿐이다(`run-and-demo.md` §1).

| 컨테이너 | 책임 |
|---|---|
| 대시보드 | 입력, 진행 상태, 판정 상세, 판정 목록 |
| 판정 서버 | 수집, 평가, 저장, 조회 API. 빌드된 대시보드도 같은 포트로 제공(`run-and-demo.md`). 내부 모듈은 `design/modules.md` |
| PostgreSQL | 원문, 대본, 판정, 항목별 결과, LLM 응답 |
| LLM CLI | Claude Code / Codex를 자식 프로세스로 호출해 JSON 응답을 받음 |
| 저장소 파일 | 정책 파일, 프롬프트 |

## 4. 데이터 흐름 (C4 Dynamic)

```mermaid
flowchart LR
  EV["중간 서버"]
  subgraph P1["1 수집"]
    A1["대본 수집<br/>쇼더스 생성 또는 조회"]
    A2["공통 형식 변환<br/>sections → 역할 · 문장"]
  end
  subgraph P2["2 평가"]
    LC["LLM 호출<br/>선언한 입력만"]
    LK["LLM 검사"]
    CK["코드 검사"]
    C5["결정"]
  end
  subgraph P3["3 저장·조회"]
    D1["저장"]
    DB[("PostgreSQL")]
    D2["조회<br/>결과 API"]
  end

  EV -- "원문 또는 대본 ID" --> A1
  A1 -- "쇼더스 대본 JSON + 원문" --> A2
  A2 -- "원문 · 대본" --> LC
  A2 -- "원문 · 대본" --> CK
  LC -- "호출 출력" --> LK
  LK -- "항목 결과" --> C5
  CK -- "항목 결과" --> C5
  C5 -- "결정 + 항목 결과" --> D1
  D1 -- "판정 기록" --> DB
  DB -- "판정 기록" --> D2
```

| 단계 | 처리 | 작업 상태 |
|---|---|---|
| 1 수집 | 원문이면 쇼더스에 대본 생성 요청 후 완료까지 폴링, 대본 ID면 조회, JSON이면 그대로 사용. 쇼더스 응답 원본을 보관하고 `sections`에서 역할·문장만 꺼낸다 | `collecting` |
| 2 평가 | 정책이 켠 검사를 실행하고 결정. LLM 호출은 켜진 검사가 요구하는 것만 실행 | `judging` |
| 3 저장·조회 | 판정과 항목 결과 저장, 결과 API로 제공 | `done` |

한 번의 판정 요청으로 세 단계가 비동기 작업 하나로 이어지고, 호출자는 작업 상태로 진행 단계를 안다.

## 5. 평가

### 5.1 결정 규칙

| 조건 | 결정 |
|---|---|
| 게이트 항목 중 위반이 확인됨 | REVISE |
| 위반은 없지만 게이트 항목 중 미확정·실행 실패·미측정이 있음 | REVIEW |
| 위 둘이 없지만 통과한 게이트 항목이 하나도 없음(게이트가 0개이거나 모두 해당 없음) | REVIEW |
| 그 밖(통과한 게이트 항목이 1개 이상) | PASS |

위에서부터 차례로 적용한다.

가중 합산이 아닌 비보상형 규칙이다. 게이트 항목 하나라도 위반이면 다른 항목이 좋아도 REVISE다. 수치 오류 같은 치명 결함이 다른 점수에 묻히지 않는 대신, 게이트 항목 하나의 오탐이 바로 REVISE가 되므로 게이트 권한을 좁게 준다.

### 5.2 게이트 권한을 주는 기준

세 질문을 모두 통과한 항목만 결정에 반영한다.

| 질문 | 못 미칠 때 |
|---|---|
| 제작 전 수정을 요구할 만큼 결함 정의가 명확하고 오판 비용이 큰가 | 진단 |
| 지금 받은 입력으로 확인할 수 있는가 | 미측정 |
| 정상과 결함을 구별한다는 것을 검증으로 확인했는가 | 진단. 검증 후 게이트로 올림 |

항목은 14개다. 규칙의 출처와 실험 결과는 `research/evaluation/final-items-handoff.md`에 있다.

| 쓰임 | 항목 | 결정 반영 |
|---|---|---|
| 자동 판정(`gate`) | C1 구조 규격, C4 읽으면 안 되는 글자, L2 수치·대상·검산, L4 명시적 약속 이행, L8 대본 내부 일관성 | §5.1 |
| 참고 지적(`diagnostic`) | C3 길이 필드 일치, L5 훅의 기대 회수, L9 지시 대상 | 없음 |
| 값 표시(`measurement`) | C5 읽기 음절·시간, C6 말투, C7 어휘 등급, C8 명사 연속, C9 문장 길이, C13 관형절 | 없음. 합격선을 두지 않음 |

C1은 섹션 1개 이상, 역할 5종(`hook`·`point`·`quote`·`stat`·`cta`), 섹션당 5~300자를 본다. 역할과 글자 수는 쇼더스 API의 대본 수정(PATCH) 입력 규격이다. 생성 응답이 이 규격을 따른다는 보장과 어겼을 때 렌더가 실패하는지는 확인하지 않았다. 섹션 수의 최소 4·최대 7 같은 범위는 규격에 없어 기준에 넣지 않는다.

LLM 항목의 근거는 실제 글 60편을 원문으로 규칙을 동결하고 한 번 채점한 시험이다. 자동 판정 세 항목의 결함 검출은 L2 22/24, L4 20/24, L8 23/23, 정상 오판은 2/40, 0/41, 0/41이었다. 라벨은 모델이 만든 것이고 사람 라벨이 아니며, 정상 사례가 60건 미만이라 오판율 5% 이하를 입증한 것은 아니다.

**검증 범위.** 이 수치는 Codex `gpt-6.2-sol` low, 제목 있는 원문, 3회 다수결의 값이다. 실험의 호출 제한 시간은 240초였고 서비스는 120초다. 실험에서 소요 시간이 남은 1,866회의 최대는 34.4초였다. 다른 조건의 판정도 같은 규칙으로 결정하되, 다른 점을 `validation_scope`에 남긴다(§7.3).

### 5.3 LLM 호출

LLM이 보면 안 되는 입력이 검사마다 달라서, 호출마다 볼 수 있는 입력을 선언하고 선언한 입력만 프롬프트에 넣는다. 같은 입력을 보는 검사는 호출 하나를 같이 쓴다.

| 호출 | LLM이 보는 입력 | 검사 |
|---|---|---|
| L4 | 대본, 코드가 뽑은 용어 후보 | L4 |
| L2 | 원문, 대본 | L2 |
| L5, L8, L9(각 1개) | 대본 | L5, L8, L9 |

- **3회 다수결**: 호출마다 3회 실행하고, 회차마다 검사 상태를 정한 뒤 2회 이상 같은 상태를 쓴다. 실패한 회차도 `execution_failed` 한 표다. 같은 상태가 2회가 안 되면 `unresolved`(`no_majority`)다.
- **프롬프트**: 검증에 쓴 문구를 그대로 쓴다. 제목이 없는 원문은 제목 줄만 뺀다.
- **실패**: 호출은 1회 재시도한다. 원문이 없으면 L2는 미측정이다.

검사 모듈과 LLM 공급자의 클래스 구조는 `classes.md`에 있다.

## 6. 결과 조회

결과는 JSON(`GET /api/jobs/{jobId}/result`)만으로 결정·이유·항목·근거·검증 범위를 알 수 있다. 화면은 같은 값을 보여 준다.

| 화면 | 보여 주는 것 |
|---|---|
| 판정 상세 | 결정과 이유, 결정을 만든 게이트 항목, 자동 판정 / 참고 지적 / 값 표시로 나눈 항목별 이름·상태·요약, 표시용 점수(통과 2 / 미확정 1 / 위반 0, 합산하지 않고 값 표시에는 없음), 근거(대본 섹션 T#, 원문 인용) 하이라이트, 검증 범위 안내 |
| 판정 목록 | 결정·기간 필터 |

## 7. 데이터 모델

```mermaid
erDiagram
  source_document |o--o| evaluation_job : "입력 원문"
  script_snapshot |o--o| evaluation_job : "판정 대상"
  evaluation_job ||--o| evaluation : "완료 시 1건"
  evaluation_job ||--o{ llm_call : "호출 기록"
  evaluation ||--o{ check_result : "항목 결과"
  policy_version ||--o{ evaluation : "적용 정책"
```

| 원칙 | 내용 |
|---|---|
| 캐시 없음 | 같은 입력도 매번 새로 판정한다. 같은 대본을 여러 번 판정해 결과가 일관적인지 재야 하기 때문이다 |
| 완료 후 불변 | `evaluation`, `check_result`, `llm_call`은 한 번 쓰면 수정하지 않는다. `evaluation_job`만 진행 중에 상태가 바뀐다 |
| 원본 보관 | 원문, 쇼더스 응답, LLM 응답은 받은 그대로 저장한다. 문장 분할·수치 추출 같은 가공은 저장하지 않고, 필요한 검사가 실행할 때 한다 |

### 7.1 테이블

모든 `id`는 `uuid`(기본값 `gen_random_uuid()`), 시각은 `timestamptz`(기본값 `now()`)다.

`source_document`: 원문

| 컬럼 | 타입 | 제약 | 설명 |
|---|---|---|---|
| id | uuid | PK | |
| shortus_text_source_id | varchar(64) | null | 쇼더스 원문 ID. JSON 입력이면 null |
| title | varchar(500) | null | 사용자가 입력한 제목. 비웠거나 본문에서 만든 제목이면 null |
| body | text | not null | 원문 본문. 받은 그대로 |
| source_type | varchar(20) | null | 원문 유형(뉴스·블로그·커뮤니티·제품 소개·기타). LLM 호출 입력과 목록에 씀. null이면 기타로 취급 |
| created_at | timestamptz | not null | |

`script_snapshot`: 대본

| 컬럼 | 타입 | 제약 | 설명 |
|---|---|---|---|
| id | uuid | PK | |
| raw_response | jsonb | not null | 쇼더스 응답 또는 입력 JSON 원본 |
| sections | jsonb | not null | `[{index, role, text}]`. index는 1부터, 화면에는 T1, T2…로 표시 |
| generation_params | jsonb | null | 쇼더스 생성 옵션(`script_mode`, `hook_intensity`, `target_sec`). `target_sec`은 검사의 목표 시간으로 씀 |
| created_at | timestamptz | not null | |

`evaluation_job`: 판정 작업

| 컬럼 | 타입 | 제약 | 설명 |
|---|---|---|---|
| id | uuid | PK | 작업 ID. 쇼더스 생성 요청의 Idempotency-Key로도 씀 |
| input_type | enum `input_type` | not null | 입력 종류 |
| status | enum `job_status` | not null, index | 작업 진행 단계 |
| failure_code | varchar(40) | null | `failed`일 때 이유 코드 |
| failure_detail | jsonb | null | 실패 상세 `{stage, message, http_status, upstream}`. `upstream`은 쇼더스·CLI 오류 응답 원본 |
| source_document_id | uuid | FK → source_document, null | 원문 없는 JSON 입력이면 null |
| script_snapshot_id | uuid | FK → script_snapshot, null | 수집이 끝나면 채움 |
| shortus_script_id | varchar(64) | null | 쇼더스 대본 ID. 생성이 실패해도 남겨 대본 ID 입력으로 이어서 판정 |
| llm_provider | varchar(20) | not null | 등록된 공급자 id(`codex`, `claude-code`) |
| llm_model | varchar(64) | not null | 요청에 없으면 정책의 모델(정책과 같은 공급자일 때) 또는 공급자 기본 모델 |
| is_demo | boolean | not null, 기본 false | 미리 저장한 예시 데이터인지 |
| created_at | timestamptz | not null, index | |

`evaluation`: 판정 결과. 작업이 `done`이 될 때 `check_result`와 한 트랜잭션으로 생성

| 컬럼 | 타입 | 제약 | 설명 |
|---|---|---|---|
| id | uuid | PK | |
| job_id | uuid | FK → evaluation_job, unique | 작업당 1건 |
| decision | enum `decision` | not null | |
| reason_codes | text[] | not null | 결정 이유 코드 |
| policy_version_id | char(64) | FK → policy_version, not null, index | |
| prompt_version | char(12) | not null | 전체 LLM 호출의 프롬프트·스키마 파일을 경로순으로 이어 만든 SHA-256의 앞 12자 |
| judge_version | varchar(40) | not null | 앱 버전 + git 커밋 |
| validation_scope | text[] | null | 검증한 조건과 다른 점(§7.3). null이면 기록하지 않음 |
| created_at | timestamptz | not null | |

`check_result`: 항목 결과. 항목 ID는 문자열이라 항목 목록이 바뀌어도 스키마는 그대로다

| 컬럼 | 타입 | 제약 | 설명 |
|---|---|---|---|
| id | uuid | PK | |
| evaluation_id | uuid | FK → evaluation, not null | |
| check_id | varchar(64) | not null | 정책 파일의 항목 ID |
| check_name | varchar(100) | not null | 판정 당시 항목 이름. 항목을 지워도 과거 판정에 표시됨 |
| usage | enum `check_usage` | not null | 판정 당시 용도 |
| status | enum `check_status` | not null | |
| provenance | enum `provenance` | not null | 값의 출처 |
| reason_code | varchar(40) | null | 항목 이유 코드 |
| summary | text | null | 화면에 보일 요약. 보여 줄 측정값도 여기에 넣음 |
| evidence | jsonb | not null, 기본 `[]` | 근거 `[{kind, section, quote}]` |
| value | jsonb | null | 항목별 값. 화면에는 쓰지 않음 |

`evidence`의 `kind`는 `script`(`section`은 대본 섹션 번호, `quote`는 대본 구절 또는 null) 또는 `source`(`section`은 null, `quote`는 원문 그대로의 구절)다. 제약: unique `(evaluation_id, check_id)`. LLM 검사는 원문 인용이 원문 본문에 있는지(공백·문장부호를 정규화한 뒤 부분 문자열 비교), 섹션 번호가 범위 안인지 확인한 뒤 결과를 낸다. 어긋난 근거에 기댄 판정만 미확정으로 낮추고, 항목 상태는 나머지 판정과 함께 정한다. 다른 판정에서 위반이 확인되면 `violation`을 유지하고, 남은 판정이 미확정뿐이면 `unresolved`(`evidence_not_found`)가 된다.

`llm_call`: LLM 호출 기록(재시도도 1행씩)

| 컬럼 | 타입 | 제약 | 설명 |
|---|---|---|---|
| id | uuid | PK | |
| job_id | uuid | FK → evaluation_job, not null, index | |
| call_type | varchar(64) | not null | 호출 id(`LlmCall.id`) |
| repetition | smallint | not null, 기본 1 | 다수결 회차 |
| attempt | smallint | not null | 1 또는 2(같은 회차의 재시도) |
| prompt | text | not null | 실제 보낸 프롬프트 |
| raw_output | text | null | CLI 원본 출력 |
| parsed | jsonb | null | 스키마 검증을 통과한 결과 |
| call_status | enum `llm_call_status` | not null | |
| latency_ms | integer | not null | 호출 소요 시간 |
| usage | jsonb | null | `{input_tokens, output_tokens, cost_usd, model}`. 비용과 실제 응답 모델은 공급자가 줄 때만. effort는 정책 버전에 있음 |
| created_at | timestamptz | not null | |

`policy_version`: 정책 파일 스냅샷

| 컬럼 | 타입 | 제약 | 설명 |
|---|---|---|---|
| id | char(64) | PK | 정책 파일 내용 SHA-256 |
| label | varchar(40) | not null | 파일 안의 버전 이름 |
| content | jsonb | not null | 파싱한 정책 파일 전체 |
| created_at | timestamptz | not null | 처음 쓰인 시각 |

서버가 시작할 때 정책 파일 해시를 계산해 없으면 한 행을 추가한다.

### 7.2 enum

| enum | 값 | 의미 |
|---|---|---|
| `input_type` | `source_text` / `shortus_script_id` / `script_json` | 원문 입력 / 쇼더스 대본 ID / 대본 JSON |
| `job_status` | `queued` → `collecting` → `judging` → `done`, 또는 `failed` | §4의 작업 단계 |
| `decision` | `PASS` / `REVISE` / `REVIEW` | §5.1 |
| `check_usage` | `gate` / `diagnostic` / `measurement` | 자동 판정(결정 반영) / 참고 지적 / 값 표시 |
| `provenance` | `code` / `model` / `unmeasured` | 코드 검사 / LLM 검사 / 값 없음(`not_measured`, `execution_failed`) |
| `llm_call_status` | `ok` / `timeout` / `parse_error` / `schema_error` / `process_error` | |

`check_status`와 결정의 관계:

| 값 | 의미 | 게이트 항목일 때 |
|---|---|---|
| `pass` | 통과. 값 표시 항목은 값을 계산했다는 뜻 | 영향 없음 |
| `violation` | 위반 확인 | REVISE |
| `unresolved` | 판단할 근거가 모호해 확정 못 함 | REVIEW |
| `not_applicable` | 검사 대상이 없음(예: 열거 약속이 없는 대본) | 영향 없음 |
| `not_measured` | 필요한 입력이 없음(예: 원문 없음) | REVIEW |
| `execution_failed` | 검사 실행 실패(LLM 시간 초과 등) | REVIEW |

### 7.3 이유 코드

`evaluation_job.failure_code`

| 코드 | 상황 |
|---|---|
| `shortus_quota_exhausted` | 하루 생성 한도 소진 |
| `shortus_generation_failed` | 쇼더스가 생성 실패 응답, 또는 응답에 `sections`가 없음 |
| `shortus_timeout` | 생성 완료 폴링 3분 초과 |
| `shortus_busy` | 동시 작업 제한으로 재시도 3회 실패 |
| `shortus_not_found` | 대본 ID 조회 결과 없음 |
| `shortus_auth_failed` | 쇼더스 API 키 오류 |
| `llm_unavailable` | 판정을 시작할 때 CLI 미설치 또는 로그인 안 됨 |
| `interrupted` | 서버 재시작으로 중단 |
| `internal_error` | 그 밖의 서버 오류 |

`evaluation.reason_codes`: 결정을 만든 이유. 어느 항목이 원인인지는 `check_result`의 게이트 행 중 REVISE면 `violation`, REVIEW면 `unresolved`·`not_measured`·`execution_failed`인 행으로 찾는다.

| 코드 | 결정 |
|---|---|
| `gate_violation` | REVISE |
| `gate_unresolved` | REVIEW |
| `gate_not_measured` | REVIEW |
| `gate_execution_failed` | REVIEW |
| `no_gate_passed` | REVIEW |
| `all_gates_passed` | PASS |

REVISE에는 `gate_violation`만, REVIEW에는 해당하는 코드를 모두 넣는다. `all_gates_passed`는 해당 없음을 뺀 게이트 항목이 모두 통과했다는 뜻이다.

`check_result.reason_code`: 항목별 코드는 검사 클래스의 `reasonCodes`에서 정한다. 여러 항목에 공통인 코드는 다음과 같다.

| 코드 | check_status | 상황 |
|---|---|---|
| `source_missing` | `not_measured` | 원문이 없어 원문 대조 불가 |
| `llm_call_failed` | `execution_failed` | 필요한 LLM 호출이 재시도 후에도 실패. 호출 id는 `summary`에, 원인은 `llm_call.call_status`에 남음 |
| `check_error` | `execution_failed` | 검사 실행 중 예외 |
| `resource_missing` | `not_measured` | 검사에 필요한 사전 파일 없음(어휘 목록 등) |
| `source_truncated` | `unresolved` | 원문이 너무 길어 잘라야 했음 |
| `no_majority` | `unresolved` | 3회 판정에서 2회 이상 같은 상태가 없음 |
| `script_empty` | `not_applicable` | 대본에 글자가 없어 LLM 호출을 하지 않음 |
| `evidence_not_found` | `unresolved` | LLM이 인용한 원문 구절이 원문에 없거나 섹션 번호가 범위 밖 |

`evaluation.validation_scope`: 검증한 조건과 다른 점. 결정에는 영향이 없다.

| 코드 | 상황 |
|---|---|
| `model_not_validated` | 공급자·모델·effort가 검증한 조합과 다름 |
| `source_title_missing` | 원문은 있으나 제목이 없음 |

## 8. API

이 서비스의 사용 방식은 API다. 중간 서버가 `POST /api/jobs`로 작업을 만들고, `GET /api/jobs/{jobId}`를 3초 간격으로 폴링하다가, `done`이 되면 `GET /api/jobs/{jobId}/result`로 결과를 받는다. 대시보드도 같은 API를 쓴다. 인증이 없으므로 127.0.0.1에서만 받고, 호출자는 같은 PC에 있어야 한다. 요청·응답 스키마, 예시, 오류 코드는 `design/openapi.yaml`(OpenAPI 3.1)에 있고, 서버가 `/api/docs`에서 보여 준다.

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/jobs` | 판정 작업 생성. 입력 3종(원문 / 쇼더스 대본 ID / 대본 JSON + 원문)과 LLM 공급자 선택. 작업 ID를 바로 반환 |
| GET | `/api/jobs/{jobId}` | 작업 상태와 실패 이유 코드. 대시보드 폴링용 |
| GET | `/api/jobs/{jobId}/result` | 결정, 이유 코드, 항목별 결과, 원문·대본, 버전 정보 |
| GET | `/api/evaluations` | 판정 목록. 결정·기간 필터, 페이지네이션 |
| GET | `/api/health/integrations` | 쇼더스 키 유효성·남은 생성 횟수·크레딧, Claude Code·Codex 설치·로그인 상태 |
| PUT | `/api/settings/shortus-key` | 쇼더스 API 키 설정. 응답에 키를 내보내지 않음 |
| POST·GET·DELETE | `/api/settings/llm/{provider}/…` | LLM 로그인 연결, 해제, 동작 확인. `login-connect.md` §6 |

오류 응답은 `{ error: { code, message, details } }` 한 형식이다. 원문 입력에서 쇼더스 키가 없거나 남은 생성 횟수가 없으면 작업을 만들지 않고 409를 돌려준다. 켜진 LLM 검사가 있는데 고른 LLM CLI를 쓸 수 없을 때도 409다.

## 9. 외부 연동

| 대상 | 제약 | 대응 |
|---|---|---|
| 쇼더스 API | 하루 생성 100회, 무료 계정 동시 작업 1개, 생성 실패·지연 가능 | 시작 전 쿼터 확인, 생성 요청 직렬화, 3분 초과 시 실패 처리 후 대본 ID로 이어서 판정 |
| LLM CLI | 판정 1건에 호출 15회(5개 × 3회). 걸리는 시간은 공급자 상태에 좌우된다(실측은 아래 표). 로그인 연결 필요 | 비동기 작업으로 실행, 동시 4개 제한, 호출 제한 시간 120초와 1회 재시도, 시작 전 로그인 확인. 실패한 회차는 다수결의 한 표로 남고 결정 규칙은 그대로 |

판정 시간 실측(2026-12-01, 이 PC, Codex 9건):

| 상황 | 표본 | 판정 1건 |
|---|---|---|
| 호출 지연 없음 | 3건 | 27~30초 |
| 시간 초과 1회(제한 240초) | 3건 | 247~262초 |
| 시간 초과 1회(제한 60초) | 1건 | 약 85초 |
| 쇼더스 생성을 포함한 전 과정 | 1건 | 120초 |
| 공급자 지연이 심한 때(원문 없음, 호출 12회, 제한 120초) | 1건 | 약 8.4분. 시도 20회 중 13회가 시간 초과했고 12회차 중 5회차가 최종 실패 |

첫 시도 132회 중 12회가 시간 초과했다. 그중 7회차는 재시도로 성공했고 5회차는 최종 실패했다. 첫 시도 12회에 기록된 이유는 공급자의 모델 용량 부족 1회, 요청 제한(429) 3회이고, 나머지 8회는 응답 이벤트가 없어 원인을 확정하지 못했다.

판정 LLM은 평가자 PC의 CLI를 대시보드에서 로그인해 부른다(`login-connect.md`). **이 방식은 과제 시연·테스트용이다. 실제 서비스에서는 구독 로그인 대신 LLM 공급자의 API를 써야 한다.** 두 공급자의 약관은 다른 제품이 구독 로그인을 제공하거나 사용자 요청을 구독 계정으로 처리하는 것을 제한하며, 이 과제의 사용이 허용되는지는 확인하지 않았다. 기본값은 Codex `gpt-6.2-sol`(reasoning low)이고, 공급자별 모델은 정책으로 고정해 요청으로 바꿀 수 없다. 공급자는 인터페이스 뒤에 있어 API 공급자로 교체·추가할 수 있다.
