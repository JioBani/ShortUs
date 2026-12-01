import type { JudgeInput } from '@shortus/contract';
import type { LlmCallStatus, LlmPort, LlmRequest } from '../llm/llm-types';
import type { CallInput, CallOutputs, LlmCall } from './calls/llm-call';
import type { JudgeOptions } from './judge.service';
import type { JudgeProgressReporter } from './judge-progress';
import type { CompiledParameters, Policy } from './policy';

export class LlmCallFailed extends Error {
  constructor(readonly callId: string, readonly callStatus: LlmCallStatus) {
    super(`LLM 호출 실패: ${callId}`);
  }
}

class SourceMissing extends Error {}

export class CheckContext {
  private readonly calls = new Map<string, Promise<unknown>>();

  constructor(
    readonly input: JudgeInput,
    private readonly llmSettings: Policy['llm'],
    private readonly params: CompiledParameters,
    private readonly options: JudgeOptions,
    private readonly llm: LlmPort,
    readonly reportProgress?: JudgeProgressReporter,
  ) {}

  paramsOf(id: string) {
    return this.params.checks.get(id);
  }

  get repetitions() {
    return this.llmSettings.repeats ?? 1;
  }

  callLlm(call: LlmCall, repetition = 1, checkId?: string) {
    const key = JSON.stringify([call.id, repetition]);
    let pending = this.calls.get(key);
    if (!pending) {
      pending = this.runCall(call, repetition, checkId);
      this.calls.set(key, pending);
    }
    return pending;
  }

  private async runCall(call: LlmCall, repetition: number, checkId?: string) {
    if (this.input.source === null && call.inputs.includes('source')) throw new SourceMissing();
    const outputs: CallOutputs = Object.create(null);
    const dependencies = await Promise.allSettled(call.after.map((dependency) => this.callLlm(dependency, repetition, checkId)));
    for (const [index, result] of dependencies.entries()) {
      if (result.status === 'fulfilled') {
        outputs[call.after[index].id] = result.value;
      } else if (!(result.reason instanceof LlmCallFailed || result.reason instanceof SourceMissing)) {
        throw result.reason;
      }
    }

    const visible: CallInput = {
      outputs,
      params: this.params.calls.get(call.id),
    };
    if (call.inputs.includes('source')) visible.source = this.input.source;
    if (call.inputs.includes('script')) visible.script = this.input.script;
    if (call.inputs.includes('targetSec')) visible.targetSec = this.input.targetSec;

    const onAttempt: LlmRequest['onAttempt'] = checkId && this.reportProgress ? ({ phase, attempt }) => {
      this.reportProgress?.({
        type: phase === 'started' ? 'attempt_started' : 'attempt_finished',
        checkId, callId: call.id, repetition, attempt,
      });
    } : undefined;
    const result = await this.llm.run({
      ...this.options,
      model: this.llmSettings.provider_models?.[this.options.provider] ?? this.options.model,
      callId: call.id,
      repetition,
      prompt: await call.buildPrompt(visible),
      schema: call.schema,
      effort: this.llmSettings.effort,
      timeoutMs: this.llmSettings.timeout_ms,
      ...(onAttempt && { onAttempt }),
    });
    if (!result.ok) throw new LlmCallFailed(call.id, result.callStatus);
    return result.output;
  }
}
