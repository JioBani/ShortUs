import type { JudgeInput } from '@shortus/contract';
import type { JsonSchema } from '../../llm/llm-types';

export type InputKey = 'source' | 'script' | 'targetSec';
export type CallOutputs = Record<string, unknown>;
export type CallInput = Partial<Pick<JudgeInput, InputKey>> & { outputs: CallOutputs; params: unknown };

export abstract class LlmCall {
  abstract readonly id: string;
  abstract readonly schema: JsonSchema;
  abstract readonly inputs: readonly InputKey[];
  abstract readonly files: readonly string[];
  readonly after: readonly LlmCall[] = [];
  abstract buildPrompt(visible: CallInput): string;
}
