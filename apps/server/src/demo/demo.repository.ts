import type { DataSource } from 'typeorm';
import { CheckResult, Evaluation, EvaluationJob, LlmCall, PolicyVersion, ScriptSnapshot, SourceDocument } from '../db/entities';
import { parseSeed, type DemoSeed } from './seed';

export class DemoRepository {
  constructor(private readonly database: DataSource) {}

  async export(jobId: string): Promise<DemoSeed> {
    const [row] = await this.database.query<{ seed: unknown }[]>(`
      SELECT jsonb_build_object(
        'format', 1,
        'job', jsonb_build_object('id', j.id, 'input_type', j.input_type, 'llm_provider', j.llm_provider,
          'llm_model', j.llm_model, 'created_at', j.created_at),
        'source', CASE WHEN d.id IS NOT NULL THEN jsonb_build_object(
          'title', d.title, 'body', d.body, 'source_type', d.source_type) END,
        'script', jsonb_build_object('sections', s.sections, 'generation_params', s.generation_params),
        'policy', jsonb_build_object('id', p.id, 'label', p.label, 'content', p.content),
        'evaluation', jsonb_build_object('id', e.id, 'decision', e.decision, 'reason_codes', e.reason_codes,
          'validation_scope', e.validation_scope, 'prompt_version', e.prompt_version,
          'judge_version', e.judge_version, 'created_at', e.created_at),
        'checks', COALESCE((SELECT jsonb_agg(to_jsonb(c) - 'id' - 'evaluation_id' ORDER BY c.check_id)
          FROM check_result c WHERE c.evaluation_id = e.id), '[]'::jsonb),
        'llm_calls', COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.call_type, l.repetition, l.attempt)
          FROM (SELECT call_type, repetition, attempt, call_status, latency_ms, usage FROM llm_call WHERE job_id = j.id) l), '[]'::jsonb)
      ) AS seed
      FROM evaluation e JOIN evaluation_job j ON j.id = e.job_id
        JOIN policy_version p ON p.id = e.policy_version_id
        JOIN script_snapshot s ON s.id = j.script_snapshot_id
        LEFT JOIN source_document d ON d.id = j.source_document_id
      WHERE j.id = $1 AND j.status = 'done' AND NOT j.is_demo
    `, [jobId]);
    if (!row) throw new Error('내보낼 수 있는 완료 판정을 찾을 수 없습니다.');
    return parseSeed(row.seed);
  }

  async load(input: unknown) {
    const seed = parseSeed(input);
    const { job, policy, source, script, evaluation } = seed;
    return this.database.transaction(async (manager) => {
      const inserted = await manager.createQueryBuilder().insert().into(EvaluationJob).values({
        id: job.id, inputType: job.input_type, llmProvider: job.llm_provider,
        llmModel: job.llm_model, createdAt: new Date(job.created_at), isDemo: true, status: 'done',
      }).orIgnore().returning('id').execute();
      if (!inserted.raw.length) return false;

      await manager.createQueryBuilder().insert().into(PolicyVersion)
        .values({ ...policy }).orIgnore().execute();
      const document = source && await manager.save(SourceDocument, {
        title: source.title, body: source.body, sourceType: source.source_type,
      });
      const snapshot = await manager.save(ScriptSnapshot, {
        sections: script.sections, rawResponse: { sections: script.sections }, generationParams: script.generation_params,
      });
      await manager.update(EvaluationJob, job.id, { sourceDocumentId: document?.id ?? null, scriptSnapshotId: snapshot.id });
      await manager.insert(Evaluation, {
        id: evaluation.id, jobId: job.id, decision: evaluation.decision, reasonCodes: evaluation.reason_codes,
        validationScope: evaluation.validation_scope ?? null,
        promptVersion: evaluation.prompt_version, judgeVersion: evaluation.judge_version,
        policyVersionId: policy.id, createdAt: new Date(evaluation.created_at),
      });
      await manager.save(CheckResult, seed.checks.map(check => ({
        evaluationId: evaluation.id, checkId: check.check_id, checkName: check.check_name,
        usage: check.usage, status: check.status, provenance: check.provenance, reasonCode: check.reason_code,
        summary: check.summary, evidence: check.evidence, value: check.value,
      })));
      await manager.save(LlmCall, seed.llm_calls.map(call => ({
        jobId: job.id, callType: call.call_type, attempt: call.attempt, callStatus: call.call_status,
        repetition: call.repetition ?? 1,
        latencyMs: call.latency_ms, usage: call.usage, prompt: '', rawOutput: null, parsed: null,
      })));
      return true;
    });
  }

  clear() {
    return this.database.transaction(async (manager) => {
      const jobs: { id: string; source_document_id: string | null; script_snapshot_id: string | null }[] =
        await manager.query('SELECT id, source_document_id, script_snapshot_id FROM evaluation_job WHERE is_demo FOR UPDATE');
      const ids = jobs.map(job => job.id);
      if (!ids.length) return 0;
      await manager.query('DELETE FROM check_result WHERE evaluation_id IN (SELECT id FROM evaluation WHERE job_id = ANY($1::uuid[]))', [ids]);
      await manager.query('DELETE FROM evaluation WHERE job_id = ANY($1::uuid[])', [ids]);
      await manager.query('DELETE FROM llm_call WHERE job_id = ANY($1::uuid[])', [ids]);
      await manager.query('DELETE FROM evaluation_job WHERE is_demo AND id = ANY($1::uuid[])', [ids]);
      await manager.query(`DELETE FROM source_document d WHERE id = ANY($1::uuid[])
        AND NOT EXISTS (SELECT FROM evaluation_job j WHERE j.source_document_id = d.id)`,
      [jobs.map(job => job.source_document_id).filter(Boolean)]);
      await manager.query(`DELETE FROM script_snapshot s WHERE id = ANY($1::uuid[])
        AND NOT EXISTS (SELECT FROM evaluation_job j WHERE j.script_snapshot_id = s.id)`,
      [jobs.map(job => job.script_snapshot_id).filter(Boolean)]);
      return ids.length;
    });
  }
}
