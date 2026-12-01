import type { DataSource } from 'typeorm';
import type { LlmRequest, LlmCallStatus, LlmUsage } from '../../llm/llm-types';
import { LlmCall } from '../entities';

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
    await this.database.manager.save(LlmCall, {
      jobId: request.jobId, callType: request.callId, prompt: request.prompt,
      repetition: request.repetition ?? 1,
      attempt: record.attempt, rawOutput: record.rawOutput, parsed: record.parsed,
      callStatus: record.status, latencyMs: record.latencyMs, usage: record.usage,
    });
  }
}
