# 판정 서버 클래스 설계

`modules.md`의 판정 서버를 클래스 단위로 내린 그림이다.

그림 읽는 법: 속 빈 세모와 실선 = 상속, 속 빈 세모와 점선 = 인터페이스 구현, 점선 화살표 = 의존, 채운 마름모 = 합성. 비동기 메서드의 `Promise`는 생략했다. 속성은 주요한 것만 적고, 전체 컬럼은 `architecture.md` §7에 있다.

## 1. Controller · Service · Repository

```mermaid
classDiagram
  direction TB
  class JobsController {
    +create(dto: CreateJobDto) JobCreatedDto
    +get(jobId: string) JobDto
    +getResult(jobId: string) EvaluationDetailDto
  }
  class EvaluationsController {
    +list(query: EvaluationQueryDto) EvaluationPageDto
  }
  class HealthController {
    +integrations() IntegrationsDto
  }
  class SettingsController {
    +setShortusKey(dto: ShortusKeyDto) void
  }
  class JobService {
    +create(dto: CreateJobDto) EvaluationJob
    +get(jobId: string) EvaluationJob
    +getResult(jobId: string) EvaluationDetail
    +list(query: EvaluationQuery) EvaluationPage
  }
  class JobRunner {
    -queue: QueuedJob[]
    +enqueue(jobId: string, input: JobInput) void
    -run(jobId: string) void
  }
  class ShortusService {
    +collect(input: JobInput, jobId: string, onScriptId: OnScriptId) Collected
    +status() ShortusStatus
    +setKey(key: string) void
  }
  class JudgeService {
    +judge(input: JudgeInput, options: JudgeOptions) Judgement
  }
  class LlmService {
    +run(request: LlmRequest) LlmResult
    +status() ProviderStatus[]
  }
  class JobRepository {
    +create(job: EvaluationJob) EvaluationJob
    +findById(id: string) EvaluationJob
    +updateStatus(id: string, status: JobStatus) void
    +saveScriptId(id: string, scriptId: string) void
    +fail(id: string, stage: JobStatus, failure: CollectionError) void
    +interruptUnfinished() void
    +saveCollected(id: string, collected: Collected) void
  }
  class EvaluationRepository {
    +saveAndFinish(jobId: string, judgement: Judgement) void
    +findDetail(jobId: string) EvaluationDetail
    +findPage(query: EvaluationQuery) EvaluationPage
  }
  class LlmCallRepository {
    +append(call: LlmCall) void
  }
  class PolicyVersionRepository {
    +register(policy: PolicyVersion) void
  }

  JobsController ..> JobService
  EvaluationsController ..> JobService
  HealthController ..> ShortusService
  HealthController ..> LlmService
  SettingsController ..> ShortusService
  JobService ..> JobRunner
  JobService ..> ShortusService
  JobService ..> LlmService
  JobService ..> JobRepository
  JobService ..> EvaluationRepository
  JobRunner ..> ShortusService
  JobRunner ..> JudgeService
  JobRunner ..> JobRepository
  JobRunner ..> EvaluationRepository
  JudgeService ..> LlmService
  JudgeService ..> PolicyVersionRepository
  LlmService ..> LlmCallRepository
```

- `JobService`는 작업을 만들기 전에 `ShortusService.status()`로 쿼터를, 켜진 LLM 검사가 1개 이상이면 `LlmService.status()`로 로그인을 확인한다. 켜진 LLM 검사가 있는지는 `judge/policy.ts`의 함수가 정책과 검사 목록으로 계산한다.
- `JobRunner`는 작업을 한 번에 하나씩 실행한다. 대기열은 메모리에 있어서, 서버가 시작할 때 끝나지 않은 작업을 `failed`(`interrupted`)로 바꾼다.
- `JobRunner`가 `JudgeInput`을 만든다. `target_sec`은 `generation_params`에서, 나머지는 원문과 대본 응답에서 꺼낸다.
- 쇼더스 대본 ID는 받는 즉시 `saveScriptId`로 저장해, 수집이 실패해도 대본 ID 입력으로 이어서 판정할 수 있다.
- `saveAndFinish`는 판정, 항목 결과, 작업 상태 `done`을 한 트랜잭션으로 저장한다.

### 1.1 Repository · Entity

```mermaid
classDiagram
  direction LR
  class JobRepository
  class EvaluationRepository
  class LlmCallRepository
  class PolicyVersionRepository
  class EvaluationJob {
    +id: string
    +inputType: InputType
    +status: JobStatus
    +failureCode: string
    +failureDetail: FailureDetail
  }
  class SourceDocument {
    +id: string
    +title: string
    +body: string
  }
  class ScriptSnapshot {
    +id: string
    +rawResponse: object
    +sections: Section[]
  }
  class Evaluation {
    +id: string
    +decision: Decision
    +reasonCodes: string[]
  }
  class CheckResult {
    +id: string
    +checkId: string
    +usage: CheckUsage
    +status: CheckStatus
  }
  class LlmCall {
    +id: string
    +callType: string
    +attempt: number
    +callStatus: CallStatus
  }
  class PolicyVersion {
    +id: string
    +label: string
    +content: object
  }

  JobRepository ..> EvaluationJob
  JobRepository ..> SourceDocument
  JobRepository ..> ScriptSnapshot
  EvaluationRepository ..> Evaluation
  EvaluationRepository ..> CheckResult
  LlmCallRepository ..> LlmCall
  PolicyVersionRepository ..> PolicyVersion
  EvaluationJob ..> SourceDocument
  EvaluationJob ..> ScriptSnapshot
  Evaluation ..> EvaluationJob
  Evaluation *-- CheckResult
  Evaluation ..> PolicyVersion
  LlmCall ..> EvaluationJob
```

Repository는 테이블마다가 아니라 함께 저장되는 단위로 나눈다. 상세 조회는 `EvaluationRepository.findDetail`이 관련 테이블을 조인해 읽는다.

## 2. JudgeService: 검사 모듈

`JudgeService`는 `Check` 인터페이스만 안다. 검사는 하나하나가 독립 클래스이고 서로를 참조하지 않는다.

```mermaid
classDiagram
  direction TB
  class JudgeService {
    -checks: Check[]
    +judge(input: JudgeInput, options: JudgeOptions) Judgement
  }
  class Check {
    <<interface>>
    +id: string
    +name: string
    +reasonCodes: string[]
    +run(ctx: CheckContext) CheckOutcome
  }
  class CodeCheck {
    <<abstract>>
    +run(ctx: CheckContext) CheckOutcome
    #inspect(input: JudgeInput, params: object) CheckOutcome
  }
  class LlmCheck {
    <<abstract>>
    #calls: LlmCall[]
    +run(ctx: CheckContext) CheckOutcome
    #interpret(outputs: CallOutputs, ctx: CheckContext) CheckOutcome
  }
  class ExampleCodeCheck {
    #inspect(input: JudgeInput, params: object) CheckOutcome
  }
  class ExampleLlmCheck {
    #interpret(outputs: CallOutputs, ctx: CheckContext) CheckOutcome
  }
  class CheckContext {
    +input: JudgeInput
    +paramsOf(checkId: string) object
    +callLlm(call: LlmCall, repetition: number) object
  }
  class LlmCall {
    <<abstract>>
    +id: string
    +schema: JsonSchema
    +inputs: InputKey[]
    +after: LlmCall[]
    +buildPrompt(visible: CallInput) string
  }
  class ExampleLlmCall {
    +buildPrompt(visible: CallInput) string
  }
  class LlmPort {
    <<interface>>
    +run(request: LlmRequest) LlmResult
  }

  JudgeService *-- Check
  JudgeService ..> CheckContext
  Check <|.. CodeCheck
  Check <|.. LlmCheck
  Check ..> CheckContext
  CodeCheck <|-- ExampleCodeCheck
  LlmCheck <|-- ExampleLlmCheck
  LlmCheck ..> LlmCall
  LlmCall <|-- ExampleLlmCall
  CheckContext ..> LlmCall
  CheckContext ..> LlmPort
```

| 하려는 일 | 고치는 곳 | 고치지 않는 곳 |
|---|---|---|
| 검사 추가 | 검사 클래스 1개, 검사 목록 1줄, 정책 1줄. 기존 호출로 부족할 때만 `LlmCall` 1개 | `JudgeService`, 다른 검사 |
| 검사 교체 | 검사 목록에서 같은 id의 다른 클래스로 1줄 교체 | `JudgeService`, 다른 검사 |
| 검사 끄기 | 정책에서 1줄 삭제 | 코드 전부 |
| 검사 삭제 | 검사 클래스와 목록·정책 줄 | `JudgeService`, 다른 검사 |

- **검사 실행**: `JudgeService`는 정책이 켠 검사를 동시에 실행하고 결과를 `decide()`에 넘긴다. 검사 하나의 예외는 그 검사의 `execution_failed`(`check_error`)가 되고 나머지는 계속 실행한다. 정책이 목록에 없는 검사를 켜면 서버가 시작하지 않는다.
- **공통 동작은 추상 클래스**: `CodeCheck`는 입력과 정책의 설정값을 꺼내 `inspect`에 넘긴다. `LlmCheck`는 `calls`의 출력을 `interpret`에 넘긴다. 호출이 하나라도 실패한 회차는 `execution_failed`(`llm_call_failed`)다. `interpret`는 원문 인용을 검증하는 공통 함수를 쓴다.
- **값 표시 검사**: `MeasurementCheck`는 `CodeCheck`를 상속한 추상 클래스다. 상태는 `pass`(값을 계산함), `not_applicable`, `not_measured`, `execution_failed`만 낸다. 정책의 `measurement`와 이 클래스가 서로 맞지 않으면 서버가 시작하지 않는다.
- **3회 다수결**: `LlmCheck.run`이 정책의 `repeats`만큼 회차를 실행한다. 회차마다 호출 출력을 `interpret`에 넘겨 상태를 정하고, 호출이 실패한 회차는 `execution_failed`다. 2회 이상 같은 상태를 쓰고, 없으면 `unresolved`(`no_majority`)다. 이유 코드·요약·근거는 그 상태를 낸 가장 앞 회차의 것이다. 만장일치가 아니면 요약에 "(3회 중 2회)"를 붙인다. `value`에는 회차별 상태와 값을 남긴다.
- **빈 대본**: 글자가 있는 섹션이 없으면 LLM 검사는 호출 없이 `not_applicable`(`script_empty`)이다.
- **LLM 호출 공유**: 검사는 `ctx.callLlm(call, 회차)`로 호출을 요청한다. 같은 호출을 여러 검사가 요청해도 회차마다 한 번만 실행한다. 아무도 요청하지 않은 호출은 실행되지 않는다.
- **호출 순서**: `callLlm`은 같은 회차의 `after` 호출을 먼저 실행한다. 선행 호출이 실패하거나 원문이 없어 실행할 수 없으면 그 출력 없이 실행한다.
- **원문이 없을 때**: `LlmCheck.run`이 호출 전에 판정한다. `calls` 중 하나라도 `inputs`에 `source`를 선언했는데 원문이 null이면 `not_measured`(`source_missing`)로 끝내고 `callLlm`을 부르지 않는다. `callLlm`도 원문이 없으면 `source`를 선언한 호출을 실행하지 않는다. 원문이 필요한 코드 검사는 `inspect`에서 같은 결과를 낸다.
- **입력 제한**: `inputs`는 `source`(원문과 유형), `script`(대본), `targetSec`(목표 시간) 중에서 고른다. `CallInput`에는 선언한 입력과 `after`의 출력만 담기고 `buildPrompt`는 `JudgeInput`을 받지 않는다. 그래서 보면 안 되는 입력은 프롬프트에 들어갈 수 없다. 수치 목록 같은 파생 값은 `buildPrompt` 안에서 계산한다.
- **공통 결과 형식**: 모든 검사가 상태, 이유 코드, 요약, 근거 목록(대본 섹션 또는 원문 인용)을 낸다. 대시보드는 이것과 검사 이름만으로 그리므로, 보여 줄 측정값은 요약에 넣는다.

## 3. LlmService: 공급자 모듈

`LlmService`는 `LlmProvider` 인터페이스만 안다. Claude Code, Codex, Gemini의 차이는 공급자 클래스 안에만 있다.

```mermaid
classDiagram
  direction TB
  class LlmPort {
    <<interface>>
    +run(request: LlmRequest) LlmResult
  }
  class LlmService {
    -providers: LlmProvider[]
    -maxConcurrent: number
    +run(request: LlmRequest) LlmResult
    +status() ProviderStatus[]
  }
  class LlmRequest {
    +jobId: string
    +callId: string
    +repetition: number
    +provider: string
    +model: string
    +prompt: string
    +schema: JsonSchema
    +effort: string
    +timeoutMs: number
  }
  class LlmCallRepository
  class LlmProvider {
    <<interface>>
    +id: string
    +defaultModel: string
    +execute(request: LlmRequest) RawOutput
    +status() ProviderStatus
  }
  class CliLlmProvider {
    <<abstract>>
    +execute(request: LlmRequest) RawOutput
    +status() ProviderStatus
    #buildCommand(request: LlmRequest) CliCommand
    #adaptSchema(schema: JsonSchema) JsonSchema
    #parseOutput(stdout: string) RawOutput
    #checkLogin() ProviderStatus
  }
  class ClaudeCodeProvider {
    #buildCommand(request: LlmRequest) CliCommand
    #parseOutput(stdout: string) RawOutput
    #checkLogin() ProviderStatus
  }
  class CodexProvider {
    #buildCommand(request: LlmRequest) CliCommand
    #adaptSchema(schema: JsonSchema) JsonSchema
    #parseOutput(stdout: string) RawOutput
    #checkLogin() ProviderStatus
  }
  class GeminiProvider {
    <<추가 예시>>
    #buildCommand(request: LlmRequest) CliCommand
    #parseOutput(stdout: string) RawOutput
    #checkLogin() ProviderStatus
  }

  LlmPort <|.. LlmService
  LlmPort ..> LlmRequest
  LlmService *-- LlmProvider
  LlmService ..> LlmCallRepository
  LlmProvider <|.. CliLlmProvider
  CliLlmProvider <|-- ClaudeCodeProvider
  CliLlmProvider <|-- CodexProvider
  CliLlmProvider <|-- GeminiProvider
```

- **공급자 선택**: `JobRunner`가 작업의 `llm_provider`와 `llm_model`을 `JudgeOptions`로 넘기고, `JudgeService`가 호출마다 `LlmRequest`에 옮겨 담는다. `LlmService`는 `providers` 목록에서 `request.provider`와 id가 같은 공급자를 고른다. `effort`와 `timeoutMs`는 정책에서 온다. 요청에 없는 값은 `JobService.create`가 채워 저장한다. 공급자는 정책의 `llm.provider`다. 모델은 정책의 `provider_models`에 고정한 값이고, 요청의 값이 다르면 422다. `provider_models`가 없는 개발 정책에서는 공급자가 `llm.provider`와 같으면 `llm.model`, 다르면 그 공급자의 `defaultModel`이다. 공급자가 실제로 응답한 모델을 알려 주면 `llm_call.usage.model`에 남긴다.
- **공급자 추가**: 공급자 클래스 1개와 공급자 목록 1줄이다. `LlmService`와 검사는 고치지 않는다. DB와 API의 공급자 값은 문자열이라 그대로이고, 등록되지 않은 값은 422로 거절한다. CLI면 `CliLlmProvider`를 상속하고, HTTP API면 `LlmProvider`를 직접 구현한다.
- **공급자 공통 동작**: 동시 실행 제한, 1회 재시도, 응답 스키마 재검증, `llm_call` 기록은 `LlmService`가 맡는다. 프로세스 실행과 시간 초과는 `CliLlmProvider`가 맡는다. 시간 초과와 서버 정상 종료 때 실행 중인 CLI를 프로세스 트리째 종료한다.
- **공급자별 차이**: 실행 명령, 스키마 규칙(`adaptSchema`, 기본은 그대로), 출력 형식, 로그인 확인만 각 클래스가 구현한다.
- **화면**: 공급자 선택 목록은 `GET /health/integrations` 응답으로 그린다.

### 3.1 ShortusService

```mermaid
classDiagram
  direction LR
  class ShortusService {
    +collect(input: JobInput, jobId: string, onScriptId: OnScriptId) Collected
    +status() ShortusStatus
    +setKey(key: string) void
  }
  class ShortusClient {
    -limits: RateLimits
    +createScript(source: SourceInput, jobId: string) CreatedScript
    +getScript(scriptId: string) RawScript
    +getTextSource(textSourceId: string) RawTextSource
    +getQuota() Quota
  }
  class ScriptFormatter {
    +toSections(raw: RawScript) Section[]
  }
  class ApiKeyStore {
    -key: string
    +get() string
    +set(key: string) void
  }

  ShortusService *-- ShortusClient
  ShortusService *-- ScriptFormatter
  ShortusService *-- ApiKeyStore
  ShortusClient ..> ApiKeyStore
```

- 원문 입력은 `POST /v1/t2s/text-sources`에 `script_mode=rewrite`, `target_sec=35`, `hook_intensity=high`, `auto.enabled=false`로 보낸다. `auto.enabled=false`는 대본 이후의 자동 제작을 막는다. `jobId`를 Idempotency-Key로 쓴다. 보낸 옵션은 `generation_params`에 저장한다. 쇼더스는 제목이 필수라, 제목이 비었으면 본문에서 비어 있지 않은 첫 줄의 앞 50자를 보낸다. 이 제목은 쇼더스 요청에만 쓴다. `source_document.title`과 `JudgeInput.source.title`은 사용자가 입력한 값이고, 비웠으면 null이다. 대본 ID로 조회한 제목이 같은 규칙으로 본문에서 만든 제목과 같으면 null로 바꾼다.
- 폴링 간격은 응답의 `poll_after_seconds`(없으면 5초), 상한은 3분이다. `status=draft`이고 `sections`와 `full_text`가 비어 있지 않으면 완료다.
- 요청은 전체 분당 50회, 생성 POST는 분당 10회로 제한한다. 429가 오면 `Retry-After`만큼 기다리고, 없으면 간격을 늘려 다시 요청한다. 엔드포인트와 응답 실측은 `research/api/shortus_api.md`에 있다.

## 4. 결정과 값 타입

```ts
function decide(rows: CheckRow[]): Verdict {
  const gates = rows.filter((r) => r.usage === 'gate');
  const has = (s: CheckStatus) => gates.some((r) => r.status === s);
  if (has('violation')) return { decision: 'REVISE', reasonCodes: ['gate_violation'] };
  const reasons: DecisionReason[] = [];
  if (has('unresolved')) reasons.push('gate_unresolved');
  if (has('not_measured')) reasons.push('gate_not_measured');
  if (has('execution_failed')) reasons.push('gate_execution_failed');
  if (reasons.length === 0 && !has('pass')) reasons.push('no_gate_passed');
  if (reasons.length > 0) return { decision: 'REVIEW', reasonCodes: reasons };
  return { decision: 'PASS', reasonCodes: ['all_gates_passed'] };
}
```

게이트가 0개이거나 모두 `not_applicable`이면 REVIEW(`no_gate_passed`)다.

공통 타입(`packages/contract`):

```ts
interface Check<Ctx> {
  id: string;
  name: string;
  reasonCodes: string[];
  parseParams(raw: unknown): unknown;
  run(ctx: Ctx): Promise<CheckOutcome>;
}
interface CheckOutcome {
  status: CheckStatus;
  provenance: Provenance;
  reasonCode: string | null;
  summary: string | null;
  evidence: Evidence[];
  value: unknown;
}
interface Evidence { kind: 'script' | 'source'; section: number | null; quote: string | null }
interface CheckRow extends CheckOutcome { checkId: string; checkName: string; usage: CheckUsage }
interface Section { index: number; role: string; text: string }
interface JudgeInput {
  source: { title: string | null; sourceType: string; body: string } | null;
  script: { sections: Section[]; raw: unknown };
  targetSec: number | null;
}
```

`script.raw`는 쇼더스 응답 원본이다. 특정 검사만 쓰는 길이 추정치 같은 필드는 그 검사가 `raw`에서 꺼내므로 공통 타입을 늘리지 않는다.

서버 타입:

```ts
interface JudgeOptions { jobId: string; provider: string; model: string }
interface Verdict { decision: Decision; reasonCodes: DecisionReason[] }
interface Judgement extends Verdict {
  rows: CheckRow[];
  validationScope: ValidationScopeCode[] | null;
  policyVersionId: string;
  promptVersion: string;
  judgeVersion: string;
}
type CallInput = { source?: JudgeInput['source']; script?: JudgeInput['script']; targetSec?: number | null; outputs: Record<string, unknown>; params: unknown }
type CallOutputs = Record<string, unknown>
type LlmResult = { ok: true; output: unknown } | { ok: false; callStatus: LlmCallStatus }
interface RawOutput { text: string; usage: LlmUsage | null; callStatus: 'ok' | 'timeout' | 'process_error' }
interface ProviderStatus { provider: string; defaultModel: string; installed: boolean; loggedIn: boolean; version: string | null; errorCode: string | null }
type OnScriptId = (scriptId: string) => Promise<void>
class CollectionError extends Error { code: JobFailureCode; httpStatus: number | null; upstream: unknown }
interface QueuedJob { jobId: string; input: JobInput }
interface RateLimits { allPerMinute: number; createPerMinute: number }
interface LlmUsage { inputTokens: number | null; outputTokens: number | null; costUsd: number | null; model: string | null }
interface CreatedScript { textSourceId: string; shortusJobId: string; scriptId: string }
interface Collected {
  source: { title: string | null; body: string; sourceType: string | null; textSourceId: string | null } | null;
  script: { raw: unknown; sections: Section[]; generationParams: unknown; scriptId: string | null };
}
```

`callLlm`은 `LlmResult`의 `output`을 돌려주고, 실패하면 예외를 던진다. `CallInput.outputs`의 키는 `after` 호출의 id다.

정책 파일(`apps/server/config/policy.json`):

```ts
const policy = {
  label: 'shorts-quality-1.3',
  usage: { C1: 'gate', C4: 'gate', L2: 'gate', L4: 'gate', L8: 'gate',
    C3: 'diagnostic', L5: 'diagnostic', L9: 'diagnostic',
    C5: 'measurement', C6: 'measurement', C7: 'measurement', C8: 'measurement', C9: 'measurement', C13: 'measurement' },
  params: { checks: { C1: { sections_min: 1, chars_min: 5, chars_max: 300, roles: ['hook', 'point', 'quote', 'stat', 'cta'] } }, calls: {} },
  llm: { provider: 'codex', model: 'gpt-6.2-sol', effort: 'low', timeout_ms: 120000,
    provider_models: { codex: 'gpt-6.2-sol', 'claude-code': 'sonnet' },
    repeats: 3,
    validated: { provider: 'codex', model: 'gpt-6.2-sol', effort: 'low', timeout_ms: 240000 } },
};
```

`provider_models`, `repeats`, `validated`는 선택이다. `validated.timeout_ms`는 실험의 제한 시간을 적어 둔 값이고 범위 판정에는 쓰지 않는다. 없으면 모델을 고정하지 않고, 1회 실행하고, 검증 범위를 기록하지 않는다.

`usage`는 `검사 id: gate, diagnostic, measurement 중 하나`이고 없는 검사는 꺼진다. `params.checks`와 `params.calls`는 id별 설정값이다. 검사와 호출은 각자의 `parseParams`로 설정값을 검증하고, 서버는 시작할 때 켜진 검사와 그 호출의 `parseParams`를 실행해 잘못된 정책이면 시작하지 않는다. 기준값의 기본값을 코드에 두지 않는다. C1의 `sections_max`는 선택이고 없으면 상한이 없다.

- **자원 파일**: `apps/server/resources/<자원 id>/`에 파일과 `SOURCE.md`(기관, 제목, URL, 이용 조건, 받은 날짜)를 둔다. 처음 쓸 때 한 번 읽고, 실패하면 `CodeCheck`와 `LlmCheck`가 `not_measured`(`resource_missing`)로 바꾼다.
- **프롬프트·스키마 파일**: `apps/server/src/judge/calls/<id>/`에서 읽는다. 파일이 없으면 서버가 시작하지 않는다.
- **시험**: `apps/server/test/judge/<검사 id>.test.cjs`, 입력은 `apps/server/test/fixtures/judge/<검사 id>/`.

### 4.1 개발용 예시 검사

`APP_PROFILE=dev`로 시작하면 `dev-check-list.ts`와 `config/policy.dev.json`을 쓰고, 아니면 `check-list.ts`(14개)와 `config/policy.json`을 쓴다. 정책은 시작할 때만 읽는다. 예시 두 개는 개발 정책에서 게이트다.

| id | 종류 | 결과 |
|---|---|---|
| `example_code` | `CodeCheck` | 설정값 `token`(기본 `[테스트]`)이 섹션에 있으면 `violation`(`example_token_found`), 없으면 `pass` |
| `example_llm` | `LlmCheck`, 호출 `example_call`(`inputs`: `source`, `script`) | 1번 섹션이 원문에 근거가 있는지 묻는다. `supported` → `pass`, `unsupported` → `violation`(`example_unsupported`), `unclear` → `unresolved`(`example_unclear`). `supported`인데 인용이 없거나 원문에 없으면 `unresolved`(`evidence_not_found`) |
