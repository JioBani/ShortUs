import type { Check, CheckOutcome } from '@shortus/contract';
import type { CallOutputs, LlmCall } from '../calls/llm-call';
import { LlmCallFailed, type CheckContext } from '../check-context';

export abstract class LlmCheck implements Check<CheckContext> {
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly reasonCodes: string[];
  abstract readonly calls: readonly LlmCall[];

  async run(ctx: CheckContext): Promise<CheckOutcome> {
    if (ctx.input.source === null && this.calls.some((call) => call.inputs.includes('source'))) {
      return {
        status: 'not_measured', provenance: 'unmeasured', reasonCode: 'source_missing',
        summary: '원문이 없어 검사하지 않았습니다.', evidence: [], value: null,
      };
    }

    let outputs: CallOutputs;
    try {
      outputs = Object.fromEntries(await Promise.all(this.calls.map(async (call) => [call.id, await ctx.callLlm(call)])));
    } catch (error) {
      if (!(error instanceof LlmCallFailed)) throw error;
      return {
        status: 'execution_failed', provenance: 'unmeasured', reasonCode: 'llm_call_failed',
        summary: error.message, evidence: [], value: null,
      };
    }
    return this.interpret(outputs, ctx);
  }

  protected abstract interpret(outputs: CallOutputs, ctx: CheckContext): CheckOutcome;
}
