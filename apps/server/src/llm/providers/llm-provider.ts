import type { LlmRequest, ProviderStatus, RawOutput } from '../llm-types';

export interface LlmProvider {
  id: string;
  defaultModel: string;
  execute(request: LlmRequest): Promise<RawOutput>;
  status(): Promise<ProviderStatus>;
}
