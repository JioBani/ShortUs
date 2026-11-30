import type { LlmRequest, ProviderStatus, RawOutput } from '../llm-types';

export interface LlmProvider {
  id: string;
  defaultModel: string;
  execute(request: LlmRequest, signal?: AbortSignal, purpose?: 'judge' | 'test'): Promise<RawOutput>;
  status(signal?: AbortSignal): Promise<ProviderStatus>;
}
