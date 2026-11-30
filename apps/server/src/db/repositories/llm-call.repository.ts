import type { DataSource } from 'typeorm';
import type { LlmRequest, LlmCallStatus, LlmUsage } from '../../llm/llm-types';

export interface CallRecord {
  attempt: number;
  rawOutput: string | null;
  parsed: unknown;
  status: LlmCallStatus;
  latencyMs: number;
  usage: LlmUsage | null;
}

export class LlmCallRepository {
  constructor(private readonly database: DataSource) {}

  async append(request: LlmRequest, record: CallRecord) {
    await this.database.query(`
      INSERT INTO llm_call (job_id, call_type, attempt, prompt, raw_output, parsed, call_status, latency_ms, usage)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `, [request.jobId, request.callId, record.attempt, request.prompt, record.rawOutput,
      record.parsed === null ? null : JSON.stringify(record.parsed), record.status, record.latencyMs,
      record.usage && JSON.stringify(record.usage)]);
  }
}
