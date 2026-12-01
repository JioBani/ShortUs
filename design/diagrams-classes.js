// classes.md 의 classDiagram 을 React 로 그리기 위한 데이터. 원본은 md 이고, 클래스·멤버·관계가 다르면 build.py 가 실패한다.
// 형식은 diagrams_check.py 첫 설명 참고. 좌표는 카드의 줄바꿈 높이를 따른다. 고친 뒤 `python build.py classes.md`.
window.DIAGRAMS = {
  "s1": {
    "type": "class",
    "width": 1300,
    "height": 999,
    "minScale": 0.85,
    "caption": "Controller · Service · Repository",
    "classes": [
      {"id": "JobsController", "x": 335, "y": 0, "w": 300, "members": ["+create(dto: CreateJobDto) JobCreatedDto", "+get(jobId: string) JobDto", "+getResult(jobId: string) EvaluationDetailDto"]},
      {"id": "EvaluationsController", "x": 5, "y": 0, "w": 300, "members": ["+list(query: EvaluationQueryDto) EvaluationPageDto"]},
      {"id": "HealthController", "x": 995, "y": 0, "w": 300, "members": ["+integrations() IntegrationsDto"]},
      {"id": "SettingsController", "x": 665, "y": 0, "w": 300, "members": ["+setShortusKey(dto: ShortusKeyDto) void"]},
      {"id": "JobService", "x": 335, "y": 209, "w": 300, "members": ["+create(dto: CreateJobDto) EvaluationJob", "+get(jobId: string) EvaluationJob", "+getResult(jobId: string) EvaluationDetail", "+list(query: EvaluationQuery) EvaluationPage"]},
      {"id": "JobRunner", "x": 335, "y": 468, "w": 300, "members": ["-queue: QueuedJob[]", "+enqueue(jobId: string, input: JobInput) void", "-run(jobId: string) void"]},
      {"id": "ShortusService", "x": 665, "y": 209, "w": 300, "members": ["+collect(input: JobInput, jobId: string, onScriptId: OnScriptId) Collected", "+status() ShortusStatus", "+setKey(key: string) void"]},
      {"id": "JudgeService", "x": 665, "y": 468, "w": 300, "members": ["+judge(input: JudgeInput, options: JudgeOptions) Judgement"]},
      {"id": "LlmService", "x": 995, "y": 468, "w": 300, "members": ["+run(request: LlmRequest) LlmResult", "+status() ProviderStatus[]"]},
      {"id": "JobRepository", "x": 5, "y": 662, "w": 300, "members": ["+create(job: EvaluationJob) EvaluationJob", "+findById(id: string) EvaluationJob", "+updateStatus(id: string, status: JobStatus) void", "+saveScriptId(id: string, scriptId: string) void", "+fail(id: string, stage: JobStatus, failure: CollectionError) void", "+interruptUnfinished() void", "+saveCollected(id: string, collected: Collected) void"]},
      {"id": "EvaluationRepository", "x": 335, "y": 662, "w": 300, "members": ["+saveAndFinish(jobId: string, judgement: Judgement) void", "+findDetail(jobId: string) EvaluationDetail", "+findPage(query: EvaluationQuery) EvaluationPage"]},
      {"id": "LlmCallRepository", "x": 995, "y": 662, "w": 300, "members": ["+append(call: LlmCall) void"]},
      {"id": "PolicyVersionRepository", "x": 665, "y": 662, "w": 300, "members": ["+register(policy: PolicyVersion) void"]}
    ],
    "relations": [
      {"from": "JobsController", "to": "JobService", "type": "depends", "a": ["bottom", 150], "b": ["top", 150]},
      {"from": "EvaluationsController", "to": "JobService", "type": "depends", "a": ["bottom", 150], "b": ["top", 150], "via": [[155, 179], [485, 179]]},
      {"from": "HealthController", "to": "ShortusService", "type": "depends", "a": ["bottom", 60], "b": ["top", 220], "via": [[1055, 179], [885, 179]]},
      {"from": "HealthController", "to": "LlmService", "type": "depends", "a": ["bottom", 200], "b": ["top", 200]},
      {"from": "SettingsController", "to": "ShortusService", "type": "depends", "a": ["bottom", 100], "b": ["top", 100]},
      {"from": "JobService", "to": "JobRunner", "type": "depends", "a": ["bottom", 150], "b": ["top", 150]},
      {"from": "JobService", "to": "ShortusService", "type": "depends", "a": ["right", 50], "b": ["left", 50]},
      {"from": "JobService", "to": "LlmService", "type": "depends", "a": ["right", 171], "b": ["top", 80], "via": [[656, "sy"], [656, 444], ["ex", 444]]},
      {"from": "JobService", "to": "JobRepository", "type": "depends", "a": ["left", 159], "b": ["top", 150], "via": [[320, "sy"], [320, 622], ["ex", 622]]},
      {"from": "JobService", "to": "EvaluationRepository", "type": "depends", "a": ["left", 159], "b": ["top", 150], "via": [[320, "sy"], [320, 622], ["ex", 622]]},
      {"from": "JobRunner", "to": "ShortusService", "type": "depends", "a": ["right", 20], "b": ["left", 111], "via": [[644, "sy"], [644, "ey"]]},
      {"from": "JobRunner", "to": "JudgeService", "type": "depends", "a": ["right", 52], "b": ["left", 52]},
      {"from": "JobRunner", "to": "JobRepository", "type": "depends", "a": ["bottom", 150], "b": ["top", 150], "via": [["sx", 622], ["ex", 622]]},
      {"from": "JobRunner", "to": "EvaluationRepository", "type": "depends", "a": ["bottom", 150], "b": ["top", 150]},
      {"from": "JudgeService", "to": "LlmService", "type": "depends", "a": ["right", 20], "b": ["left", 20]},
      {"from": "JudgeService", "to": "PolicyVersionRepository", "type": "depends", "a": ["bottom", 150], "b": ["top", 150]},
      {"from": "LlmService", "to": "LlmCallRepository", "type": "depends", "a": ["bottom", 150], "b": ["top", 150]}
    ],
    "dots": [[320, 622], [485, 622]]
  },
  "s1-1": {
    "type": "class",
    "width": 1120,
    "height": 827,
    "minScale": 0.85,
    "caption": "Repository · Entity",
    "classes": [
      {"id": "JobRepository", "x": 0, "y": 253, "w": 260, "members": []},
      {"id": "EvaluationRepository", "x": 0, "y": 505, "w": 260, "members": []},
      {"id": "LlmCallRepository", "x": 0, "y": 20, "w": 260, "members": []},
      {"id": "PolicyVersionRepository", "x": 0, "y": 749, "w": 260, "members": []},
      {"id": "EvaluationJob", "x": 420, "y": 213, "w": 280, "members": ["+id: string", "+inputType: InputType", "+status: JobStatus", "+failureCode: string", "+failureDetail: FailureDetail"]},
      {"id": "SourceDocument", "x": 850, "y": 193, "w": 270, "members": ["+id: string", "+title: string", "+body: string"]},
      {"id": "ScriptSnapshot", "x": 850, "y": 330, "w": 270, "members": ["+id: string", "+rawResponse: object", "+sections: Section[]"]},
      {"id": "Evaluation", "x": 420, "y": 495, "w": 280, "members": ["+id: string", "+decision: Decision", "+reasonCodes: string[]"]},
      {"id": "CheckResult", "x": 420, "y": 660, "w": 280, "members": ["+id: string", "+checkId: string", "+usage: CheckUsage", "+status: CheckStatus"]},
      {"id": "LlmCall", "x": 420, "y": 0, "w": 280, "members": ["+id: string", "+callType: string", "+attempt: number", "+callStatus: CallStatus"]},
      {"id": "PolicyVersion", "x": 850, "y": 495, "w": 270, "members": ["+id: string", "+label: string", "+content: object"]}
    ],
    "relations": [
      {"from": "JobRepository", "to": "EvaluationJob", "type": "depends", "a": ["right", 17], "b": ["left", 57]},
      {"from": "JobRepository", "to": "SourceDocument", "type": "depends", "a": ["right", 8], "b": ["left", 60], "via": [[385, "sy"], [385, 173], [770, 173], [770, "ey"]]},
      {"from": "JobRepository", "to": "ScriptSnapshot", "type": "depends", "a": ["right", 8], "b": ["left", 60], "via": [[385, "sy"], [385, 173], [770, 173], [770, "ey"]]},
      {"from": "EvaluationRepository", "to": "Evaluation", "type": "depends", "a": ["right", 17], "b": ["left", 27]},
      {"from": "EvaluationRepository", "to": "CheckResult", "type": "depends", "a": ["right", 26], "b": ["left", 40], "via": [[350, "sy"], [350, "ey"]]},
      {"from": "LlmCallRepository", "to": "LlmCall", "type": "depends", "a": ["right", 17], "b": ["left", 37]},
      {"from": "PolicyVersionRepository", "to": "PolicyVersion", "type": "depends", "a": ["bottom", 130], "b": ["bottom", 135], "via": [["sx", 815], ["ex", 815]]},
      {"from": "EvaluationJob", "to": "SourceDocument", "type": "depends", "a": ["right", 40], "b": ["left", 60], "via": [[770, "sy"], [770, "ey"]]},
      {"from": "EvaluationJob", "to": "ScriptSnapshot", "type": "depends", "a": ["right", 40], "b": ["left", 60], "via": [[770, "sy"], [770, "ey"]]},
      {"from": "Evaluation", "to": "EvaluationJob", "type": "depends", "a": ["top", 140], "b": ["bottom", 140]},
      {"from": "Evaluation", "to": "CheckResult", "type": "composes", "a": ["bottom", 140], "b": ["top", 140]},
      {"from": "Evaluation", "to": "PolicyVersion", "type": "depends", "a": ["right", 27], "b": ["left", 27]},
      {"from": "LlmCall", "to": "EvaluationJob", "type": "depends", "a": ["bottom", 140], "b": ["top", 140]}
    ],
    "dots": [[770, 253]]
  },
  "s2": {
    "type": "class",
    "width": 1300,
    "height": 779,
    "minScale": 0.85,
    "caption": "JudgeService · 검사 모듈",
    "classes": [
      {"id": "JudgeService", "x": 410, "y": 0, "w": 360, "members": ["-checks: Check[]", "+judge(input: JudgeInput, options: JudgeOptions) Judgement"]},
      {"id": "Check", "x": 210, "y": 194, "w": 310, "stereotype": "interface", "members": ["+id: string", "+name: string", "+reasonCodes: string[]", "+run(ctx: CheckContext) CheckOutcome"]},
      {"id": "CodeCheck", "x": 0, "y": 424, "w": 340, "stereotype": "abstract", "members": ["+run(ctx: CheckContext) CheckOutcome", "#inspect(input: JudgeInput, params: object) CheckOutcome"]},
      {"id": "LlmCheck", "x": 390, "y": 424, "w": 350, "stereotype": "abstract", "members": ["#calls: LlmCall[]", "+run(ctx: CheckContext) CheckOutcome", "#interpret(outputs: CallOutputs, ctx: CheckContext) CheckOutcome"]},
      {"id": "ExampleCodeCheck", "x": 0, "y": 682, "w": 340, "members": ["#inspect(input: JudgeInput, params: object) CheckOutcome"]},
      {"id": "ExampleLlmCheck", "x": 390, "y": 682, "w": 350, "members": ["#interpret(outputs: CallOutputs, ctx: CheckContext) CheckOutcome"]},
      {"id": "CheckContext", "x": 640, "y": 194, "w": 320, "members": ["+input: JudgeInput", "+paramsOf(checkId: string) object", "+callLlm(call: LlmCall, repetition: number) object"]},
      {"id": "LlmCall", "x": 810, "y": 424, "w": 310, "stereotype": "abstract", "members": ["+id: string", "+schema: JsonSchema", "+inputs: InputKey[]", "+after: LlmCall[]", "+buildPrompt(visible: CallInput) string"]},
      {"id": "ExampleLlmCall", "x": 810, "y": 682, "w": 310, "members": ["+buildPrompt(visible: CallInput) string"]},
      {"id": "LlmPort", "x": 1040, "y": 194, "w": 260, "stereotype": "interface", "members": ["+run(request: LlmRequest) LlmResult"]}
    ],
    "relations": [
      {"from": "JudgeService", "to": "Check", "type": "composes", "a": ["bottom", 90], "b": ["top", 155], "via": [[500, 158], [365, 158]]},
      {"from": "JudgeService", "to": "CheckContext", "type": "depends", "a": ["bottom", 270], "b": ["top", 160], "via": [[680, 158], [800, 158]]},
      {"from": "CodeCheck", "to": "Check", "type": "implements", "a": ["top", 170], "b": ["bottom", 155], "via": [["sx", 388], ["ex", 388]]},
      {"from": "LlmCheck", "to": "Check", "type": "implements", "a": ["top", 175], "b": ["bottom", 155], "via": [["sx", 388], ["ex", 388]]},
      {"from": "Check", "to": "CheckContext", "type": "depends", "a": ["right", 25], "b": ["left", 25]},
      {"from": "ExampleCodeCheck", "to": "CodeCheck", "type": "extends", "a": ["top", 170], "b": ["bottom", 170]},
      {"from": "ExampleLlmCheck", "to": "LlmCheck", "type": "extends", "a": ["top", 175], "b": ["bottom", 175]},
      {"from": "LlmCheck", "to": "LlmCall", "type": "depends", "a": ["right", 27], "b": ["left", 27]},
      {"from": "ExampleLlmCall", "to": "LlmCall", "type": "extends", "a": ["top", 155], "b": ["bottom", 155]},
      {"from": "CheckContext", "to": "LlmCall", "type": "depends", "a": ["bottom", 260], "b": ["top", 90]},
      {"from": "CheckContext", "to": "LlmPort", "type": "depends", "a": ["right", 25], "b": ["left", 25]}
    ]
  },
  "s3": {
    "type": "class",
    "width": 1240,
    "height": 845,
    "minScale": 0.85,
    "caption": "LlmService · 공급자 모듈",
    "classes": [
      {"id": "LlmPort", "x": 50, "y": 0, "w": 310, "stereotype": "interface", "members": ["+run(request: LlmRequest) LlmResult"]},
      {"id": "LlmService", "x": 470, "y": 0, "w": 300, "members": ["-providers: LlmProvider[]", "-maxConcurrent: number", "+run(request: LlmRequest) LlmResult", "+status() ProviderStatus[]"]},
      {"id": "LlmRequest", "x": 85, "y": 202, "w": 240, "members": ["+jobId: string", "+callId: string", "+repetition: number", "+provider: string", "+model: string", "+prompt: string", "+schema: JsonSchema", "+effort: string", "+timeoutMs: number"]},
      {"id": "LlmCallRepository", "x": 870, "y": 0, "w": 200, "members": []},
      {"id": "LlmProvider", "x": 465, "y": 202, "w": 310, "stereotype": "interface", "members": ["+id: string", "+defaultModel: string", "+execute(request: LlmRequest) RawOutput", "+status() ProviderStatus"]},
      {"id": "CliLlmProvider", "x": 435, "y": 451, "w": 370, "stereotype": "abstract", "members": ["+execute(request: LlmRequest) RawOutput", "+status() ProviderStatus", "#buildCommand(request: LlmRequest) CliCommand", "#adaptSchema(schema: JsonSchema) JsonSchema", "#parseOutput(stdout: string) RawOutput", "#checkLogin() ProviderStatus"]},
      {"id": "ClaudeCodeProvider", "x": 0, "y": 708, "w": 380, "members": ["#buildCommand(request: LlmRequest) CliCommand", "#parseOutput(stdout: string) RawOutput", "#checkLogin() ProviderStatus"]},
      {"id": "CodexProvider", "x": 430, "y": 708, "w": 380, "members": ["#buildCommand(request: LlmRequest) CliCommand", "#adaptSchema(schema: JsonSchema) JsonSchema", "#parseOutput(stdout: string) RawOutput", "#checkLogin() ProviderStatus"]},
      {"id": "GeminiProvider", "x": 860, "y": 708, "w": 380, "stereotype": "추가 예시", "members": ["#buildCommand(request: LlmRequest) CliCommand", "#parseOutput(stdout: string) RawOutput", "#checkLogin() ProviderStatus"]}
    ],
    "relations": [
      {"from": "LlmService", "to": "LlmPort", "type": "implements", "a": ["left", 25], "b": ["right", 25]},
      {"from": "LlmPort", "to": "LlmRequest", "type": "depends", "a": ["bottom", 155], "b": ["top", 120]},
      {"from": "LlmService", "to": "LlmProvider", "type": "composes", "a": ["bottom", 150], "b": ["top", 155]},
      {"from": "LlmService", "to": "LlmCallRepository", "type": "depends", "a": ["right", 17], "b": ["left", 17]},
      {"from": "CliLlmProvider", "to": "LlmProvider", "type": "implements", "a": ["top", 185], "b": ["bottom", 155]},
      {"from": "ClaudeCodeProvider", "to": "CliLlmProvider", "type": "extends", "a": ["top", 190], "b": ["bottom", 185], "via": [["sx", 672], ["ex", 672]]},
      {"from": "CodexProvider", "to": "CliLlmProvider", "type": "extends", "a": ["top", 190], "b": ["bottom", 185], "via": [["sx", 672], ["ex", 672]]},
      {"from": "GeminiProvider", "to": "CliLlmProvider", "type": "extends", "a": ["top", 190], "b": ["bottom", 185], "via": [["sx", 672], ["ex", 672]]}
    ]
  },
  "s3-1": {
    "type": "class",
    "width": 1130,
    "height": 429,
    "minScale": 0.85,
    "caption": "ShortusService",
    "classes": [
      {"id": "ShortusService", "x": 380, "y": 0, "w": 340, "members": ["+collect(input: JobInput, jobId: string, onScriptId: OnScriptId) Collected", "+status() ShortusStatus", "+setKey(key: string) void"]},
      {"id": "ShortusClient", "x": 0, "y": 189, "w": 390, "members": ["-limits: RateLimits", "+createScript(source: SourceInput, jobId: string) CreatedScript", "+getScript(scriptId: string) RawScript", "+getTextSource(textSourceId: string) RawTextSource", "+getQuota() Quota"]},
      {"id": "ScriptFormatter", "x": 800, "y": 189, "w": 320, "members": ["+toSections(raw: RawScript) Section[]"]},
      {"id": "ApiKeyStore", "x": 480, "y": 189, "w": 240, "members": ["-key: string", "+get() string", "+set(key: string) void"]}
    ],
    "relations": [
      {"from": "ShortusService", "to": "ShortusClient", "type": "composes", "a": ["bottom", 170], "b": ["top", 195], "via": [[550, 159], [195, 159]]},
      {"from": "ShortusService", "to": "ScriptFormatter", "type": "composes", "a": ["bottom", 170], "b": ["top", 160], "via": [[550, 159], [960, 159]]},
      {"from": "ShortusService", "to": "ApiKeyStore", "type": "composes", "a": ["bottom", 170], "b": ["top", 120], "via": [[550, 159], [600, 159]]},
      {"from": "ShortusClient", "to": "ApiKeyStore", "type": "depends", "a": ["right", 40], "b": ["left", 40]}
    ]
  }
};
