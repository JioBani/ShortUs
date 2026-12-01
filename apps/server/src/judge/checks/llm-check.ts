import type { Check, CheckOutcome } from '@shortus/contract';
import type { LlmCallStatus } from '../../llm/llm-types';
import type { CallOutputs, LlmCall } from '../calls/llm-call';
import { LlmCallFailed, type CheckContext } from '../check-context';
import { ResourceMissingError, resourceMissingOutcome } from '../shared/resources';

const failureCause: Partial<Record<LlmCallStatus, string>> = {
  timeout: 'LLM 호출이 시간 초과되었습니다.',
  parse_error: 'LLM 응답을 JSON으로 읽을 수 없었습니다.',
  schema_error: 'LLM 응답이 검사에 필요한 형식과 일치하지 않았습니다.',
};

export abstract class LlmCheck<P = unknown> implements Check<CheckContext> {
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly reasonCodes: string[];
  abstract readonly calls: readonly LlmCall[];
  abstract parseParams(raw: unknown): P;

  async run(ctx: CheckContext): Promise<CheckOutcome> {
    return await this.prepareForRun(ctx) ?? this.runPrepared(ctx);
  }

  async prepareForRun(ctx: CheckContext): Promise<CheckOutcome | undefined> {
    if (!ctx.input.script.sections.some(section => section.text.trim())) {
      return {
        status: 'not_applicable', provenance: 'unmeasured', reasonCode: 'script_empty',
        summary: '판정할 대본 문장이 없습니다.', evidence: [], value: null,
      };
    }
    if (ctx.input.source === null && this.calls.some((call) => call.inputs.includes('source'))) {
      return {
        status: 'not_measured', provenance: 'unmeasured', reasonCode: 'source_missing',
        summary: '원문이 없어 검사하지 않았습니다.', evidence: [], value: null,
      };
    }

    try {
      await this.prepare(ctx);
    } catch (error) {
      if (error instanceof ResourceMissingError) return resourceMissingOutcome(error);
      throw error;
    }
  }

  async runPrepared(ctx: CheckContext): Promise<CheckOutcome> {
    try {
      const results = await Promise.allSettled(Array.from({ length: ctx.repetitions }, async (_, index) => {
        const repetition = index + 1;
        let ok = false;
        try {
          const outcome = await this.runOnce(ctx, repetition);
          ok = outcome.status !== 'execution_failed';
          return outcome;
        } finally {
          ctx.reportProgress?.({ type: 'round_finished', checkId: this.id, repetition, ok });
        }
      }));
      const outcomes = results.map(result => {
        if (result.status === 'rejected') throw result.reason;
        return result.value;
      });
      if (ctx.repetitions === 1) return outcomes[0];

      const votes = outcomes.map(outcome => outcome.status);
      const majority = outcomes.find(outcome => votes.filter(status => status === outcome.status).length >= 2);
      const value = { votes, repetitions: outcomes.map(outcome => outcome.value) };
      if (!majority) {
        return {
          status: 'unresolved', provenance: 'model', reasonCode: 'no_majority',
          summary: '세 번의 검사 결과 중 같은 상태가 두 번 이상 나오지 않았습니다.', evidence: [], value,
        };
      }
      const summary = votes.every(vote => vote === majority.status) ? majority.summary
        : [majority.summary, '(3회 중 2회)'].filter(Boolean).join(' ');
      return { ...majority, value, summary };
    } catch (error) {
      if (error instanceof ResourceMissingError) return resourceMissingOutcome(error);
      throw error;
    }
  }

  protected prepare(_ctx: CheckContext): void | Promise<void> {}

  private async runOnce(ctx: CheckContext, repetition: number): Promise<CheckOutcome> {
    const results = await Promise.allSettled(this.calls.map((call) => ctx.callLlm(call, repetition, this.id)));
    const outputs: CallOutputs = Object.create(null);
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') {
        if (!(result.reason instanceof LlmCallFailed)) throw result.reason;
        const cause = failureCause[result.reason.callStatus] ??
          'LLM 실행에 실패했습니다. LLM 로그인 상태와 사용 한도를 확인하세요.';
        return {
          status: 'execution_failed', provenance: 'unmeasured', reasonCode: 'llm_call_failed',
          summary: `${cause} 새 판정을 요청하세요.`, evidence: [], value: null,
        };
      }
      outputs[this.calls[index].id] = result.value;
    }
    return this.interpret(outputs, ctx, ctx.paramsOf(this.id) as P);
  }

  protected abstract interpret(outputs: CallOutputs, ctx: CheckContext, params: P): CheckOutcome | Promise<CheckOutcome>;
}
