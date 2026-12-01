import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import type { CheckRow, Decision, DecisionReason, Section } from '@shortus/contract';
import type { InputType, SourceType } from '../job/job-types';
import type { LlmCallStatus, LlmUsage } from '../llm/llm-types';
import { decide } from '../judge/decide';

interface SeedCheck extends Omit<CheckRow, 'checkId' | 'checkName' | 'reasonCode'> {
  check_id: string;
  check_name: string;
  reason_code: string | null;
}

export interface DemoSeed {
  format: 1;
  job: { id: string; input_type: InputType; llm_provider: string; llm_model: string; created_at: string };
  source: { title: string | null; body: string; source_type: SourceType | null } | null;
  script: { sections: Section[]; generation_params: Record<string, unknown> | null };
  policy: { id: string; label: string; content: Record<string, unknown> };
  evaluation: {
    id: string; decision: Decision; reason_codes: DecisionReason[]; validation_scope?: string[] | null;
    prompt_version: string; judge_version: string; created_at: string;
  };
  checks: SeedCheck[];
  llm_calls: {
    call_type: string; repetition?: number; attempt: number; call_status: LlmCallStatus; latency_ms: number; usage: LlmUsage | null;
  }[];
}

const object = (properties: Record<string, unknown>, optional: string[] = []) => ({
  type: 'object', additionalProperties: false, required: Object.keys(properties).filter(key => !optional.includes(key)), properties,
});
const string = { type: 'string' };
const text = (maxLength: number) => ({ ...string, minLength: 1, maxLength });
const uuid = { ...string, format: 'uuid' };
const date = { ...string, format: 'date-time' };
const nullable = (schema: object) => ({ anyOf: [schema, { type: 'null' }] });
const array = (items: object) => ({ type: 'array', items });
const integer = { type: 'integer', minimum: 0, maximum: 2_147_483_647 };
const checkSeed = addFormats(new Ajv()).compile<DemoSeed>(object({
  format: { const: 1 },
  job: object({
    id: uuid, input_type: { enum: ['source_text', 'shortus_script_id', 'script_json'] },
    llm_provider: text(20), llm_model: text(64), created_at: date,
  }),
  source: nullable(object({
    title: nullable({ ...string, maxLength: 500 }), body: string,
    source_type: { enum: ['news', 'blog', 'community', 'product', 'other', null] },
  })),
  script: object({
    sections: array(object({ index: { type: 'integer', minimum: 1 }, role: string, text: string })),
    generation_params: nullable({ type: 'object' }),
  }),
  policy: object({ id: { ...string, pattern: '^[a-f0-9]{64}$' }, label: text(40), content: { type: 'object' } }),
  evaluation: object({
    id: uuid, decision: { enum: ['PASS', 'REVISE', 'REVIEW'] },
    reason_codes: array({ enum: ['gate_violation', 'gate_unresolved', 'gate_not_measured', 'gate_execution_failed', 'no_gate_passed', 'all_gates_passed'] }),
    validation_scope: nullable(array({ enum: ['model_not_validated', 'source_title_missing'] })),
    prompt_version: { ...string, pattern: '^[a-f0-9]{12}$' }, judge_version: text(40), created_at: date,
  }, ['validation_scope']),
  checks: array(object({
    check_id: text(64), check_name: text(100), usage: { enum: ['gate', 'diagnostic', 'measurement'] },
    status: { enum: ['pass', 'violation', 'unresolved', 'not_applicable', 'not_measured', 'execution_failed'] },
    provenance: { enum: ['code', 'model', 'unmeasured'] }, reason_code: nullable(text(40)), summary: nullable(string),
    evidence: array(object({ kind: { enum: ['script', 'source'] }, section: nullable({ type: 'integer', minimum: 1 }), quote: nullable(string) })),
    value: {},
  })),
  llm_calls: array(object({
    call_type: text(64), repetition: { enum: [1, 2, 3] }, attempt: { enum: [1, 2] },
    call_status: { enum: ['ok', 'timeout', 'parse_error', 'schema_error', 'process_error'] }, latency_ms: integer,
    usage: nullable(object({
      input_tokens: nullable(integer), output_tokens: nullable(integer),
      cost_usd: nullable({ type: 'number', minimum: 0 }), model: nullable(string),
    })),
  }, ['repetition'])),
}));

export function parseSeed(input: unknown): DemoSeed {
  if (!checkSeed(input)) throw new Error('예시 데이터 형식이 올바르지 않습니다.');
  const seed = input;
  if (seed.script.sections.some((section, index) => section.index !== index + 1)) {
    throw new Error('예시 대본 섹션 번호가 순서와 다릅니다.');
  }
  const ids = new Set<string>();
  for (const check of seed.checks) {
    if (ids.has(check.check_id) || check.check_id.startsWith('example_')) throw new Error('예시 검사 또는 중복 검사 ID를 저장할 수 없습니다.');
    ids.add(check.check_id);
  }

  const result = decide(seed.checks.map(check => ({
    ...check, checkId: check.check_id, checkName: check.check_name, reasonCode: check.reason_code,
  })));
  if (result.decision !== seed.evaluation.decision ||
    JSON.stringify(result.reasonCodes) !== JSON.stringify(seed.evaluation.reason_codes)) {
    throw new Error('예시 데이터의 결정과 검사 결과가 일치하지 않습니다.');
  }
  return seed;
}
