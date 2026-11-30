import type { DataSource } from 'typeorm';
import type { Collected, CollectionError } from '../../shortus/shortus.service';
import type { FailureDetail, InputType, JobFailureCode, JobStatus } from '../../job/job-types';
import { EvaluationJob, ScriptSnapshot, SourceDocument } from '../entities';

export interface JobView {
  job_id: string;
  input_type: InputType;
  is_demo: boolean;
  status: JobStatus;
  failure_code: JobFailureCode | null;
  failure_detail: FailureDetail | null;
  shortus_script_id: string | null;
  evaluation_id: string | null;
  created_at: Date;
}

export class JobRepository {
  constructor(private readonly database: DataSource) {}

  async create(inputType: InputType, provider: string, model: string, scriptId: string | null) {
    const row = await this.database.manager.save(EvaluationJob, {
      inputType, status: 'queued', llmProvider: provider, llmModel: model, shortusScriptId: scriptId,
    });
    return row.id;
  }

  async findById(id: string): Promise<JobView | undefined> {
    const [job] = await this.database.query<JobView[]>(`
      SELECT j.id AS job_id, j.input_type, j.status, j.failure_code, j.failure_detail,
             j.shortus_script_id, e.id AS evaluation_id, j.is_demo, j.created_at
      FROM evaluation_job j LEFT JOIN evaluation e ON e.job_id = j.id
      WHERE j.id = $1
    `, [id]);
    return job;
  }

  async updateStatus(id: string, status: JobStatus) {
    await this.database.manager.update(EvaluationJob, id, { status });
  }

  async saveScriptId(id: string, scriptId: string) {
    await this.database.manager.update(EvaluationJob, id, { shortusScriptId: scriptId });
  }

  async fail(id: string, stage: JobStatus, failure?: CollectionError) {
    const detail: FailureDetail = {
      stage,
      message: failure?.message ?? '판정 중 서버 오류가 발생했습니다.',
      http_status: failure?.httpStatus ?? null,
      upstream: failure?.upstream ?? null,
    };
    await this.database.query(`
      UPDATE evaluation_job SET status = 'failed', failure_code = $2, failure_detail = $3
      WHERE id = $1 AND status IN ('queued', 'collecting', 'judging')
    `, [id, failure?.code ?? 'internal_error', JSON.stringify(detail)]);
  }

  async interruptUnfinished() {
    await this.database.query(`
      UPDATE evaluation_job SET status = 'failed', failure_code = 'interrupted',
        failure_detail = jsonb_build_object(
          'stage', status, 'message', '서버가 재시작되어 작업이 중단되었습니다.',
          'http_status', NULL::integer, 'upstream', NULL::jsonb)
      WHERE status IN ('queued', 'collecting', 'judging')
    `);
  }

  async saveCollected(id: string, { source, script }: Collected) {
    await this.database.transaction(async (manager) => {
      const document = source && await manager.save(SourceDocument, {
        shortusTextSourceId: source.textSourceId, title: source.title, body: source.body, sourceType: source.sourceType,
      });
      const snapshot = await manager.save(ScriptSnapshot, {
        rawResponse: script.raw, sections: script.sections, generationParams: script.generationParams,
      });
      await manager.update(EvaluationJob, id, {
        sourceDocumentId: document?.id ?? null, scriptSnapshotId: snapshot.id,
        shortusScriptId: script.scriptId, status: 'judging',
      });
    });
  }
}
