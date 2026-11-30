import type { Check, CheckOutcome } from '@shortus/contract';
import type { CallOutputs, LlmCall } from '../calls/llm-call';
import { LlmCallFailed, type CheckContext } from '../check-context';
import { ResourceMissingError, resourceMissingOutcome } from '../shared/resources';

export abstract class LlmCheck<P = unknown> implements Check<CheckContext> {
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly reasonCodes: string[];
  abstract readonly calls: readonly LlmCall[];
  abstract parseParams(raw: unknown): P;

  async run(ctx: CheckContext): Promise<CheckOutcome> {
    if (ctx.input.source === null && this.calls.some((call) => call.inputs.includes('source'))) {
      return {
        status: 'not_measured', provenance: 'unmeasured', reasonCode: 'source_missing',
        summary: '원문이 없어 검사하지 않았습니다.', evidence: [], value: null,
      };
    }

    const results = await Promise.allSettled(this.calls.map((call) => ctx.callLlm(call)));
    const outputs: CallOutputs = Object.create(null);
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') {
        if (result.reason instanceof ResourceMissingError) return resourceMissingOutcome(result.reason);
        if (!(result.reason instanceof LlmCallFailed)) throw result.reason;
        return {
          status: 'execution_failed', provenance: 'unmeasured', reasonCode: 'llm_call_failed',
          summary: result.reason.message, evidence: [], value: null,
        };
      }
      outputs[this.calls[index].id] = result.value;
    }
    try {
      return await this.interpret(outputs, ctx, ctx.paramsOf(this.id) as P);
    } catch (error) {
      if (error instanceof ResourceMissingError) return resourceMissingOutcome(error);
      throw error;
    }
  }

  protected abstract interpret(outputs: CallOutputs, ctx: CheckContext, params: P): CheckOutcome | Promise<CheckOutcome>;
}
