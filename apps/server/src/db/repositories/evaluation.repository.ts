import type { CheckStatus, CheckUsage, Decision } from '@shortus/contract';
import type { DataSource } from 'typeorm';
import type { EvaluationQuery } from '../../job/job-types';
import type { Judgement } from '../../judge/judge.service';
import { CheckResult, Evaluation, EvaluationJob } from '../entities';

export class EvaluationRepository {
  constructor(private readonly database: DataSource) {}

  async saveAndFinish(jobId: string, judgement: Judgement) {
    await this.database.transaction(async (manager) => {
      const evaluation = await manager.save(Evaluation, {
        jobId, decision: judgement.decision, reasonCodes: judgement.reasonCodes,
        validationScope: judgement.validationScope,
        policyVersionId: judgement.policyVersionId, promptVersion: judgement.promptVersion, judgeVersion: judgement.judgeVersion,
      });
      await manager.save(CheckResult, judgement.rows.map((row) => ({
        ...row, evaluationId: evaluation.id, value: row.value ?? null,
      })));
      await manager.update(EvaluationJob, jobId, { status: 'done' });
    });
  }

  async findDetail(jobId: string) {
    const [result] = await this.database.query<{
      decision: Decision;
      checks: Array<{ check_id: string; status: CheckStatus; usage: CheckUsage }>;
    }[]>(`
      SELECT e.id AS evaluation_id, e.job_id, e.decision, e.reason_codes, e.validation_scope, e.created_at, j.is_demo,
        CASE WHEN d.id IS NOT NULL THEN jsonb_build_object(
          'document_id', d.id, 'title', d.title, 'body', d.body, 'source_type', d.source_type) END AS source,
        jsonb_build_object('snapshot_id', s.id, 'shortus_script_id', j.shortus_script_id, 'sections', s.sections) AS script,
        jsonb_build_object('policy_version_id', e.policy_version_id, 'policy_label', p.label,
          'prompt_version', e.prompt_version, 'judge_version', e.judge_version) AS versions,
        jsonb_build_object('provider', j.llm_provider, 'model', j.llm_model) AS llm,
        COALESCE((SELECT jsonb_agg(to_jsonb(c) - 'evaluation_id' - 'id' ORDER BY c.check_id)
          FROM check_result c WHERE c.evaluation_id = e.id), '[]'::jsonb) AS checks,
        COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.call_type, l.repetition, l.attempt)
          FROM (SELECT call_type, repetition, attempt, call_status, latency_ms, usage FROM llm_call WHERE job_id = j.id) l), '[]'::jsonb) AS llm_calls
      FROM evaluation e JOIN evaluation_job j ON j.id = e.job_id
        JOIN policy_version p ON p.id = e.policy_version_id
        JOIN script_snapshot s ON s.id = j.script_snapshot_id
        LEFT JOIN source_document d ON d.id = j.source_document_id
      WHERE e.job_id = $1
    `, [jobId]);
    if (!result) return undefined;

    const relevant: Record<Decision, CheckStatus[]> = {
      PASS: [],
      REVISE: ['violation'],
      REVIEW: ['unresolved', 'not_measured', 'execution_failed'],
    };
    const gateCheckIds = result.checks
      .filter((check) => check.usage === 'gate' && relevant[result.decision].includes(check.status))
      .map((check) => check.check_id);
    return { ...result, gate_check_ids: gateCheckIds };
  }

  async findPage(query: EvaluationQuery) {
    const [result] = await this.database.query(`
      WITH matching AS (
        SELECT e.id AS evaluation_id, e.job_id, e.decision, e.reason_codes,
          j.shortus_script_id, d.title AS source_title, d.source_type,
          p.label AS policy_label, j.llm_provider, e.created_at, j.is_demo
        FROM evaluation e JOIN evaluation_job j ON j.id = e.job_id
          JOIN policy_version p ON p.id = e.policy_version_id
          LEFT JOIN source_document d ON d.id = j.source_document_id
        WHERE ($1::decision IS NULL OR e.decision = $1)
          AND ($2::timestamptz IS NULL OR e.created_at >= $2)
          AND ($3::timestamptz IS NULL OR e.created_at < $3)
          AND ($6 = 'include' OR j.is_demo = ($6 = 'only'))
      )
      SELECT (SELECT COUNT(*)::integer FROM matching) AS total,
        COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.created_at DESC, m.evaluation_id DESC)
          FROM (SELECT * FROM matching ORDER BY created_at DESC, evaluation_id DESC LIMIT $4 OFFSET $5) m), '[]'::jsonb) AS items
    `, [query.decision ?? null, query.from ?? null, query.to ?? null, query.page_size, (query.page - 1) * query.page_size, query.demo]);
    return { ...result, page: query.page, page_size: query.page_size };
  }
}
