import type { JudgeInput } from '@shortus/contract';
import type { JsonSchema } from '../../llm/llm-types';

export type InputKey = 'source' | 'script' | 'targetSec';
export type CallOutputs = Record<string, unknown>;
export type CallInput<P = unknown> = Partial<Pick<JudgeInput, InputKey>> & { outputs: CallOutputs; params: P };

export abstract class LlmCall<P = unknown> {
  abstract readonly id: string;
  abstract readonly schema: JsonSchema;
  abstract readonly inputs: readonly InputKey[];
  abstract readonly files: readonly string[];
  readonly after: readonly LlmCall[] = [];
  abstract parseParams(raw: unknown): P;
  abstract buildPrompt(visible: CallInput<P>): string | Promise<string>;
}
