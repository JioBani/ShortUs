export type JsonSchema = Record<string, unknown>;
export type LlmCallStatus = 'ok' | 'timeout' | 'parse_error' | 'schema_error' | 'process_error';
export type LlmResult = { ok: true; output: unknown } | { ok: false; callStatus: LlmCallStatus };
export type LlmUsage = {
  input_tokens: number | null;
  output_tokens: number | null;
  cost_usd: number | null;
  model: string | null;
};

export interface LlmAttemptEvent {
  phase: 'started' | 'finished';
  attempt: number;
}

export interface LlmRequest {
  jobId: string;
  callId: string;
  repetition?: number;
  provider: string;
  model: string;
  prompt: string;
  schema: JsonSchema;
  effort: string;
  timeoutMs: number;
  onAttempt?: (event: LlmAttemptEvent) => void;
}

export interface RawOutput {
  text: string | null;
  usage: LlmUsage | null;
  callStatus: 'ok' | 'timeout' | 'parse_error' | 'process_error';
  parsed?: unknown;
  authenticationFailed?: boolean;
}

export interface ProviderStatus {
  provider: string;
  default_model: string;
  installed: boolean;
  logged_in: boolean;
  version: string | null;
  error_code: 'llm_unavailable' | null;
}

export interface LlmPort {
  run(request: LlmRequest): Promise<LlmResult>;
}
