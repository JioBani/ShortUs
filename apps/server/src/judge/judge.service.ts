import type { Check, CheckOutcome, CheckRow, JudgeInput } from '@shortus/contract';
import type { LlmPort } from '../llm/llm-types';
import { CheckContext } from './check-context';
import { LlmCheck } from './checks/llm-check';
import { decide, type Verdict } from './decide';
import type { JudgeProgressReporter } from './judge-progress';
import { compileParameters, enabledChecks, getPromptVersion, requiresLlm, type CompiledParameters, type PolicyVersion } from './policy';

export interface JudgeOptions { jobId: string; provider: string; model: string }
export interface Judgement extends Verdict {
  rows: CheckRow[];
  policyVersionId: string;
  promptVersion: string;
  judgeVersion: string;
  validationScope: string[] | null;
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
    const activeChecks = this.active.map(({ check }) => check);
    this.promptVersion = getPromptVersion(activeChecks);
    this.params = compileParameters(policy.content, activeChecks);
  }

  async judge(input: JudgeInput, options: JudgeOptions, onProgress?: JudgeProgressReporter): Promise<Judgement> {
    const reportProgress: JudgeProgressReporter | undefined = onProgress && (event => {
      try { onProgress(event); } catch { /* Progress observers cannot affect evaluation. */ }
    });
    const ctx = new CheckContext(input, this.policy.content.llm, this.params, options, this.llm, reportProgress);
    const prepared = new Map<string, PromiseSettledResult<CheckOutcome | undefined>>();
    if (reportProgress) {
      const llmChecks = this.active.map(({ check }) => check).filter(check => check instanceof LlmCheck);
      const results = await Promise.allSettled(llmChecks.map(check => check.prepareForRun(ctx)));
      const plan = [];
      for (const [index, check] of llmChecks.entries()) {
        const result = results[index];
        prepared.set(check.id, result);
        if (result.status === 'fulfilled' && result.value === undefined) {
          plan.push({ checkId: check.id, checkName: check.name, totalRounds: ctx.repetitions });
        }
      }
      reportProgress({ type: 'plan', checks: plan });
    }
    const rows = await Promise.all(this.active.map(async ({ check, usage }): Promise<CheckRow> => {
      const metadata = { checkId: check.id, checkName: check.name, usage };
      try {
        const readiness = prepared.get(check.id);
        if (readiness?.status === 'rejected') throw readiness.reason;
        const outcome = check instanceof LlmCheck && readiness
          ? readiness.value ?? await check.runPrepared(ctx)
          : await check.run(ctx);
        return { ...outcome, ...metadata };
      } catch {
        return {
          ...metadata, status: 'execution_failed', provenance: 'unmeasured',
          reasonCode: 'check_error', summary: '검사 실행 중 오류가 발생했습니다. 새 판정을 요청하세요.', evidence: [], value: null,
        };
      }
    }));
    return {
      ...decide(rows), rows, policyVersionId: this.policy.id,
      promptVersion: this.promptVersion, judgeVersion: this.judgeVersion,
      validationScope: this.validationScope(input, options),
    };
  }

  private validationScope(input: JudgeInput, options: JudgeOptions) {
    const { validated, effort, provider_models } = this.policy.content.llm;
    if (!validated) return null;
    const scope: string[] = [];
    if (this.llmRequired) {
      const model = provider_models?.[options.provider] ?? options.model;
      if (validated.provider !== options.provider || validated.model !== model || validated.effort !== effort) {
        scope.push('model_not_validated');
      }
      if (input.source && input.source.title === null) scope.push('source_title_missing');
    }
    return scope;
  }
}
