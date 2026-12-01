# 판정 서비스 모듈 설계

`architecture.md`의 Container 중 판정 서버와 대시보드의 내부 구조(C4 Level 3 Component)다. 흐름은 한 줄(작업 생성 → 수집 → 검사 → 결정 → 저장 → 조회)이고, 플러그인 시스템과 캐시는 없다.

## 1. 판정 서버 Component (C4 Level 3)

```mermaid
flowchart TB
  DASH["중간 서버 · 대시보드"]
  subgraph SRV["판정 서버 (NestJS)"]
    CTL["Controller<br/>jobs · evaluations · health · settings"]
    JOB["JobService<br/>작업 생성 · 실행 · 조회"]
    SHS["ShortusService<br/>대본 생성 · 조회 · 쿼터 · 키"]
    JDG["JudgeService<br/>검사 실행 · 결정"]
    LLS["LlmService<br/>공급자 선택 · 실행 제한"]
    RJ["JobRepository<br/>evaluation_job<br/>source_document<br/>script_snapshot"]
    RE["EvaluationRepository<br/>evaluation<br/>check_result"]
    RP["PolicyVersionRepository<br/>policy_version"]
    RL["LlmCallRepository<br/>llm_call"]
  end
  SH["쇼더스 API"]
  CLI["Claude Code · Codex CLI"]
  DB[("PostgreSQL")]

  DASH -- "HTTP 요청" --> CTL
  CTL -- "요청 DTO" --> JOB
  JOB -- "원문 · 대본 ID" --> SHS
  JOB -- "JudgeInput" --> JDG
  JOB -- "작업 · 원문 · 대본" --> RJ
  JOB -- "판정 · 항목 결과" --> RE
  JDG -- "프롬프트 + 스키마" --> LLS
  SHS -- "HTTPS" --> SH
  LLS -- "stdin/stdout" --> CLI
  JDG -- "정책" --> RP
  LLS -- "호출 기록" --> RL
  RJ -- "SQL" --> DB
  RE -- "SQL" --> DB
  RP -- "SQL" --> DB
  RL -- "SQL" --> DB
```

그림 읽는 법: 상자는 처리 계층, 화살표는 호출 방향, 화살표 위 글자는 넘기는 데이터다. DB는 Repository만 접근한다. Repository는 함께 저장되는 단위로 나눴고, 이름 아래에 담당 테이블을 적었다. 의존은 위에서 아래로만 흐른다. 클래스는 `classes.md`에 있다.

| 서비스 | 책임 | 주요 메서드 | 계약 파일 |
|---|---|---|---|
| Controller | HTTP 입출력, 요청 검증, 오류 형식 통일. `health`는 `ShortusService.status()`와 `LlmService.status()`를 모아 돌려주고, `settings`는 `ShortusService.setKey()`를 부른다 | `openapi.yaml`의 경로 그대로 | — |
| JobService | 작업 생성(시작 전 쿼터 확인, 켜진 LLM 검사가 있으면 로그인 확인), 프로세스 안 작업 큐, 상태 전이 `queued → collecting → judging → done/failed`, 판정과 항목 결과를 한 트랜잭션으로 저장 | `create(req)`, `get(id)`, `getResult(id)`, 내부 `run(jobId)` | `Decision`, `JudgeInput` |
| ShortusService | 쇼더스와 관련된 일 전부: 생성 요청·폴링·조회·쿼터, 분당 호출 제한, 생성 요청 직렬화, 응답을 `sections[{index, role, text}]`로 변환, API 키 보관 | `collect(input, jobId): Collected`, `status(): ShortusStatus`, `setKey(key)` | `Section` |
| JudgeService | 정책 로드(시작 시, 해시를 `policy_version`에 등록), 켜진 검사 선택, 필요한 LLM 호출 실행, 검사 실행, `decide()`. 검사는 `Check` 인터페이스로만 부른다 | `judge(input: JudgeInput, options: JudgeOptions): Judgement` | `Check`, `CheckOutcome`, `Decision` |
| LlmService | 공급자 선택, 동시 실행 4개 제한, 1회 재시도, 응답 스키마 재검증, 호출마다 `llm_call` 기록, 설치·로그인 상태. 공급자는 `LlmProvider` 인터페이스로만 부른다 | `run(request: LlmRequest): LlmResult`, `status(): ProviderStatus[]` | — |

검사 클래스와 `decide`는 NestJS·TypeORM에 의존하지 않고, LLM은 `LlmPort` 인터페이스로만 부른다. 그래서 실제 대본 결과 파일을 기대값으로 DB·CLI 없이 단위 시험할 수 있다.

### 1.1 JudgeService 내부

```mermaid
flowchart LR
  IN["JudgeInput"]
  POL["정책 파일"]
  subgraph JDG["JudgeService"]
    SEL["켜진 검사 선택"]
    RUN["검사 실행<br/>Check.run"]
    CTX["CheckContext<br/>LLM 호출 · 결과 공유"]
    DEC["decide"]
  end
  LLS["LlmService"]

  POL -- "켜진 검사 id" --> SEL
  SEL -- "Check 목록" --> RUN
  IN -- "원문 · 대본" --> CTX
  RUN -- "필요한 호출" --> CTX
  CTX -- "원문 · 대본 · 호출 출력" --> RUN
  CTX -- "프롬프트 + 스키마" --> LLS
  RUN -- "검사 결과" --> DEC
```

- `JudgeService`는 어떤 검사가 있는지 모른다. 검사를 추가·교체·삭제해도 이 그림은 바뀌지 않는다. 검사와 LLM 공급자의 클래스 구조는 `classes.md` §2, §3에 있다.
- 검사 하나가 실패하면 그 검사만 `execution_failed`이고 나머지는 계속 실행한다.
- 형태소 분석(C7·C8·C13, L4의 용어 후보)은 서버 안에서 `kiwi-nlp` 0.25.0을 쓴다. 모델 파일(105MB)은 저장소에 넣지 않고 `npm start`가 없을 때 받는다(`run-and-demo.md` §1). 국립국어원 어휘 목록(공공누리 제1유형)은 출처를 표시해 저장소에 넣는다. 자원이 없으면 해당 검사는 `not_measured`(`resource_missing`)다.

## 2. 판정 1건 처리 순서

```mermaid
sequenceDiagram
  participant D as 중간 서버
  participant C as Controller
  participant J as JobService
  participant S as ShortusService
  participant G as JudgeService
  participant L as LlmService
  participant R as PostgreSQL

  D->>C: POST /api/jobs (원문)
  C->>J: create(req)
  J->>S: status() (남은 생성 횟수)
  J->>L: status() (켜진 LLM 검사가 있을 때, CLI 로그인)
  J->>R: evaluation_job 저장 (queued)
  C-->>D: 202 job_id
  J->>R: status = collecting
  J->>S: collect(input, jobId)
  S->>S: 쇼더스 생성 요청 → 완료까지 폴링 (상한 3분)
  S-->>J: 원문 + 쇼더스 응답 + sections
  J->>R: source_document, script_snapshot 저장
  J->>R: status = judging
  J->>G: judge(JudgeInput, 공급자 · 모델)
  loop 켜진 검사마다 (동시)
    G->>G: Check.run
    opt 처음 요청된 LLM 호출(회차마다)
      G->>L: run(LlmRequest)
      L->>R: llm_call 행 (호출·재시도마다)
      L-->>G: LlmResult
    end
  end
  G->>G: decide
  G-->>J: Judgement
  J->>R: evaluation + check_result 저장, status = done (한 트랜잭션)
  loop 3초마다
    D->>C: GET /api/jobs/{id}
  end
  D->>C: GET /api/jobs/{id}/result
  C->>J: getResult(id)
  J->>R: 조회
  C-->>D: EvaluationDetail
```

판정 중 진행률은 `JudgeService`가 회차의 시작·시도·종료를 알리고 `JobRunner`가 작업별로 메모리에 두어 `GET /api/jobs/{id}`의 `progress`로 준다. DB에 저장하지 않고, 작업이 끝나거나 서버를 재시작하면 사라진다. 다수결 전이므로 항목별 통과·위반은 담지 않는다.

대본 ID 입력은 `ShortusService`가 생성·폴링 대신 대본·원문을 조회하고, JSON 입력은 쇼더스 호출 없이 형식 변환만 한다. 어느 단계든 막히면 `JobService`가 `failed`와 `failure_code`·`failure_detail`을 저장하고 멈춘다.

## 3. 대시보드 Component (C4 Level 3)

```mermaid
flowchart LR
  subgraph WEB["대시보드 (React)"]
    NEW["새 판정<br/>입력 3종 · 사전 상태 배지"]
    PRG["진행 상태<br/>단계 표시줄"]
    DET["판정 상세<br/>결정 · 항목 표 · 근거 하이라이트"]
    LST["판정 목록"]
    SET["설정<br/>쇼더스 키 · LLM 공급자"]
    CLI["API 클라이언트<br/>openapi.yaml에서 생성"]
  end
  SRV["판정 서버 API"]

  NEW -- "작업 입력" --> CLI
  NEW -- "job_id" --> PRG
  PRG -- "완료된 job_id" --> DET
  LST -- "선택한 job_id" --> DET
  PRG -- "상태 폴링" --> CLI
  DET -- "결과 요청" --> CLI
  LST -- "목록 조건" --> CLI
  SET -- "키 · 공급자" --> CLI
  CLI -- "REST/JSON" --> SRV
```

| 화면 | 쓰는 API | 보여 주는 것 |
|---|---|---|
| 새 판정 | `GET /health/integrations`, `POST /jobs` | 원문 / 대본 ID / JSON 입력, LLM 공급자 선택, 쇼더스 남은 횟수와 CLI 로그인 상태(막힘이 있으면 시작 버튼 옆에 이유) |
| 진행 상태 | `GET /jobs/{id}` | `queued → collecting → judging → done` 단계 표시줄, 판정 중에는 진행 바(끝난 회차/예정 회차)와 검사별 상태·실행 중인 호출(재시도 표시), 실패 시 이유와 다음 행동 |
| 판정 상세 | `GET /jobs/{id}/result` | 결정과 이유, 결정을 만든 게이트 항목, 자동 판정 / 참고 지적 / 값 표시 3구분(상태·점수·요약·근거), 검증 범위 안내, 대본 섹션(T#)과 원문 인용 하이라이트, LLM 호출별 시간·토큰 |
| 판정 목록 | `GET /evaluations` | 결정·기간 필터, 페이지 |
| 설정 | `PUT /settings/shortus-key`, `/settings/llm/*` | 쇼더스 키 입력, LLM 로그인 연결·해제(`login-connect.md`) |

대시보드는 쇼더스 공개 화면에서 추출한 디자인 시스템을 쓰고, 토큰은 CSS 변수 파일 하나(`packages/ui-tokens/shortus.css`)로 둔다.

## 4. 디렉터리 구조

```text
/
├─ packages/contract/src/       공통 타입만. 항목별 타입·프롬프트는 넣지 않음
│   └─ index.ts                  Check, CheckOutcome, Evidence, CheckRow, Decision, CheckStatus, CheckUsage, Provenance, JudgeInput, Section
├─ apps/server/config/          policy.json(14개 항목), policy.dev.json(예시 검사)
├─ apps/server/resources/        어휘 목록과 출처, 내려받은 Kiwi 모델(커밋하지 않음)
├─ apps/server/src/
│   ├─ controllers/              jobs, evaluations, health, settings, dto
│   ├─ job/                      job.service.ts(생성·조회), job-runner.ts(수집 → 판정 → 저장)
│   ├─ shortus/                  shortus.service.ts, shortus.client.ts(HTTP·호출 제한), script-formatter.ts
│   ├─ judge/
│   │   ├─ judge.service.ts, check-context.ts, decide.ts, policy.ts
│   │   ├─ checks/               code-check.ts, measurement-check.ts, llm-check.ts(추상 클래스), 검사마다 폴더 하나(클래스, 항목별 타입)
│   │   ├─ calls/                llm-call.ts(추상 클래스), 호출마다 폴더 하나(클래스, 프롬프트, 스키마)
│   │   ├─ shared/               evidence-verifier.ts, 수치 추출, 형태소 분석(kiwi-nlp)
│   │   └─ check-list.ts, dev-check-list.ts  검사 목록(14개), 예시를 더한 개발용 목록
│   ├─ llm/
│   │   ├─ llm.service.ts
│   │   └─ providers/            llm-provider.ts(인터페이스), cli-llm-provider.ts(추상 클래스), claude-code, codex, provider-list.ts
│   └─ db/                       repositories/, entities/, migrations/
├─ apps/web/src/
│   ├─ api/                      openapi.yaml로 생성한 클라이언트
│   └─ pages/                    new-job, job-progress, evaluation-detail, evaluations, settings
├─ packages/ui-tokens/shortus.css  쇼더스 공개 화면에서 추출한 디자인 토큰(CSS 변수)
├─ tools/codex, tools/claude     버전을 고정한 LLM CLI(`npm run setup:*`로 골라 설치)
├─ demo/seed/                   예시 데이터 시드
├─ design/openapi.yaml
└─ docker-compose.yml            PostgreSQL
```

`packages/contract`는 서버와 대시보드가 직접 import한다(npm workspaces). 항목별 코드는 `judge/checks`와 `judge/calls`에만 있다. 예시 검사 2개와 예시 호출 1개는 `checks/examples`와 `calls/examples`에 두고 개발용 목록에만 등록한다(`classes.md` §4.1).
