import type { DataSource } from 'typeorm';
import type { Collected, CollectionError } from '../../shortus/shortus.service';
import type { FailureDetail, InputType, JobFailureCode, JobStatus } from '../../job/job-types';

export interface EvaluationJob {
  job_id: string;
  input_type: InputType;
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
    const [row] = await this.database.query<{ id: string }[]>(`
      INSERT INTO evaluation_job (input_type, status, llm_provider, llm_model, shortus_script_id)
      VALUES ($1, 'queued', $2, $3, $4) RETURNING id
    `, [inputType, provider, model, scriptId]);
    return row.id;
  }

  async findById(id: string): Promise<EvaluationJob | undefined> {
    const [job] = await this.database.query<EvaluationJob[]>(`
      SELECT j.id AS job_id, j.input_type, j.status, j.failure_code, j.failure_detail,
             j.shortus_script_id, e.id AS evaluation_id, j.created_at
      FROM evaluation_job j LEFT JOIN evaluation e ON e.job_id = j.id
      WHERE j.id = $1
    `, [id]);
    return job;
  }

  async updateStatus(id: string, status: JobStatus) {
    await this.database.query('UPDATE evaluation_job SET status = $2 WHERE id = $1', [id, status]);
  }

  async saveScriptId(id: string, scriptId: string) {
    await this.database.query('UPDATE evaluation_job SET shortus_script_id = $2 WHERE id = $1', [id, scriptId]);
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
      let sourceId: string | null = null;
      if (source) {
        const [row] = await manager.query(
          'INSERT INTO source_document (shortus_text_source_id, title, body, source_type) VALUES ($1, $2, $3, $4) RETURNING id',
          [source.textSourceId, source.title, source.body, source.sourceType],
        );
        sourceId = row.id;
      }
      const [snapshot] = await manager.query(
        'INSERT INTO script_snapshot (raw_response, sections, generation_params) VALUES ($1, $2, $3) RETURNING id',
        [JSON.stringify(script.raw), JSON.stringify(script.sections), script.generationParams && JSON.stringify(script.generationParams)],
      );
      await manager.query(`
        UPDATE evaluation_job SET source_document_id = $2, script_snapshot_id = $3,
          shortus_script_id = $4, status = 'judging'
        WHERE id = $1
      `, [id, sourceId, snapshot.id, script.scriptId]);
    });
  }
}
