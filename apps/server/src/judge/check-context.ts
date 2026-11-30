import type { JudgeInput } from '@shortus/contract';
import type { LlmPort } from '../llm/llm-types';
import type { CallInput, CallOutputs, LlmCall } from './calls/llm-call';
import type { JudgeOptions } from './judge.service';
import type { Policy } from './policy';

export class LlmCallFailed extends Error {
  constructor(readonly callId: string) {
    super(`LLM 호출 실패: ${callId}`);
  }
}

class SourceMissing extends Error {}

export class CheckContext {
  private readonly calls = new Map<string, Promise<unknown>>();

  constructor(
    readonly input: JudgeInput,
    private readonly policy: Policy,
    private readonly options: JudgeOptions,
    private readonly llm: LlmPort,
  ) {}

  paramsOf(id: string) {
    return Object.hasOwn(this.policy.params.checks, id) ? this.policy.params.checks[id] : {};
  }

  callLlm(call: LlmCall) {
    let pending = this.calls.get(call.id);
    if (!pending) {
      pending = this.runCall(call);
      this.calls.set(call.id, pending);
    }
    return pending;
  }

  private async runCall(call: LlmCall) {
    if (this.input.source === null && call.inputs.includes('source')) throw new SourceMissing();
    const outputs: CallOutputs = Object.create(null);
    const dependencies = await Promise.allSettled(call.after.map((dependency) => this.callLlm(dependency)));
    for (const [index, result] of dependencies.entries()) {
      if (result.status === 'fulfilled') {
        outputs[call.after[index].id] = result.value;
      } else if (!(result.reason instanceof LlmCallFailed || result.reason instanceof SourceMissing)) {
        throw result.reason;
      }
    }

    const visible: CallInput = {
      outputs,
      params: Object.hasOwn(this.policy.params.calls, call.id) ? this.policy.params.calls[call.id] : {},
    };
    if (call.inputs.includes('source')) visible.source = this.input.source;
    if (call.inputs.includes('script')) visible.script = this.input.script;
    if (call.inputs.includes('targetSec')) visible.targetSec = this.input.targetSec;

    const result = await this.llm.run({
      ...this.options,
      callId: call.id,
      prompt: call.buildPrompt(visible),
      schema: call.schema,
      effort: this.policy.llm.effort,
      timeoutMs: this.policy.llm.timeout_ms,
    });
    if (!result.ok) throw new LlmCallFailed(call.id);
    return result.output;
  }
}
