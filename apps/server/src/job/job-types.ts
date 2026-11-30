export type InputType = 'source_text' | 'shortus_script_id' | 'script_json';
export type JobStatus = 'queued' | 'collecting' | 'judging' | 'done' | 'failed';
export type SourceType = 'news' | 'blog' | 'community' | 'product' | 'other';
export type JobFailureCode = 'shortus_quota_exhausted' | 'shortus_generation_failed' | 'shortus_timeout'
  | 'shortus_busy' | 'shortus_not_found' | 'shortus_auth_failed' | 'llm_unavailable' | 'interrupted' | 'internal_error';

export interface SourceInput {
  title: string | null;
  body: string;
}

interface JobOptions {
  llm_provider?: string | null;
  llm_model?: string | null;
  source_type?: SourceType | null;
}

export interface RawScript extends Record<string, unknown> {
  sections: Array<{ role: string; text: string }>;
}

export type JobInput = JobOptions & (
  | { input_type: 'source_text'; source: SourceInput }
  | { input_type: 'shortus_script_id'; shortus_script_id: string }
  | { input_type: 'script_json'; script: RawScript; source?: SourceInput | null }
);

export interface FailureDetail {
  stage: JobStatus;
  message: string;
  http_status: number | null;
  upstream: unknown;
}

export interface EvaluationQuery {
  decision?: import('@shortus/contract').Decision;
  from?: string;
  to?: string;
  page: number;
  page_size: number;
  demo: 'include' | 'only' | 'exclude';
}
