import type { LlmRequest, ProviderStatus, RawOutput } from '../llm-types';

export interface LlmProvider {
  id: string;
  defaultModel: string;
  execute(request: LlmRequest, signal?: AbortSignal): Promise<RawOutput>;
  status(signal?: AbortSignal): Promise<ProviderStatus>;
}
