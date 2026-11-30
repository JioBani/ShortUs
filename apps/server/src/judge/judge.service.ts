import type { Check, CheckRow, JudgeInput } from '@shortus/contract';
import type { LlmPort } from '../llm/llm-types';
import { CheckContext } from './check-context';
import { decide, type Verdict } from './decide';
import { compileParameters, enabledChecks, getPromptVersion, requiresLlm, type CompiledParameters, type PolicyVersion } from './policy';

export interface JudgeOptions { jobId: string; provider: string; model: string }
export interface Judgement extends Verdict {
  rows: CheckRow[];
  policyVersionId: string;
  promptVersion: string;
  judgeVersion: string;
}

export class JudgeService {
  private readonly active: ReturnType<typeof enabledChecks>;
  private readonly promptVersion: string;
  private readonly params: CompiledParameters;
  readonly llmRequired: boolean;

  constructor(
    readonly policy: PolicyVersion,
    checks: Check<CheckContext>[],
    private readonly llm: LlmPort,
    private readonly judgeVersion: string,
  ) {
    this.active = enabledChecks(policy.content, checks);
    this.llmRequired = requiresLlm(policy.content, checks);
    this.promptVersion = getPromptVersion(checks);
    this.params = compileParameters(policy.content, this.active.map(({ check }) => check));
  }

  async judge(input: JudgeInput, options: JudgeOptions): Promise<Judgement> {
    const ctx = new CheckContext(input, this.policy.content.llm, this.params, options, this.llm);
    const rows = await Promise.all(this.active.map(async ({ check, usage }): Promise<CheckRow> => {
      const metadata = { checkId: check.id, checkName: check.name, usage };
      try {
        return { ...await check.run(ctx), ...metadata };
      } catch {
        return {
          ...metadata, status: 'execution_failed', provenance: 'unmeasured',
          reasonCode: 'check_error', summary: '검사 실행 중 오류가 발생했습니다.', evidence: [], value: null,
        };
      }
    }));
    return {
      ...decide(rows), rows, policyVersionId: this.policy.id,
      promptVersion: this.promptVersion, judgeVersion: this.judgeVersion,
    };
  }
}
