import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn, Unique,
} from 'typeorm';
import type { CheckStatus, CheckUsage, Decision, DecisionReason, Evidence, Provenance, Section } from '@shortus/contract';
import type { FailureDetail, InputType, JobFailureCode, JobStatus, SourceType } from '../../job/job-types';
import type { LlmCallStatus, LlmUsage } from '../../llm/llm-types';

@Entity('source_document')
export class SourceDocument {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column('varchar', { name: 'shortus_text_source_id', length: 64, nullable: true }) shortusTextSourceId!: string | null;
  @Column('varchar', { length: 500, nullable: true }) title!: string | null;
  @Column('text') body!: string;
  @Column('varchar', { name: 'source_type', length: 20, nullable: true }) sourceType!: SourceType | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

@Entity('script_snapshot')
export class ScriptSnapshot {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column('jsonb', { name: 'raw_response' }) rawResponse!: unknown;
  @Column('jsonb') sections!: Section[];
  @Column('jsonb', { name: 'generation_params', nullable: true }) generationParams!: Record<string, unknown> | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

@Entity('policy_version')
export class PolicyVersion {
  @PrimaryColumn('char', { length: 64 }) id!: string;
  @Column('varchar', { length: 40 }) label!: string;
  @Column('jsonb') content!: unknown;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}

@Entity('evaluation_job')
@Index('evaluation_job_status_idx', ['status'])
@Index('evaluation_job_created_at_idx', ['createdAt'])
export class EvaluationJob {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column('enum', { name: 'input_type', enumName: 'input_type', enum: ['source_text', 'shortus_script_id', 'script_json'] })
  inputType!: InputType;
  @Column('enum', { enumName: 'job_status', enum: ['queued', 'collecting', 'judging', 'done', 'failed'] })
  status!: JobStatus;
  @Column('varchar', { name: 'failure_code', length: 40, nullable: true }) failureCode!: JobFailureCode | null;
  @Column('jsonb', { name: 'failure_detail', nullable: true }) failureDetail!: FailureDetail | null;
  @Column('uuid', { name: 'source_document_id', nullable: true }) sourceDocumentId!: string | null;
  @Column('uuid', { name: 'script_snapshot_id', nullable: true }) scriptSnapshotId!: string | null;
  @Column('varchar', { name: 'shortus_script_id', length: 64, nullable: true }) shortusScriptId!: string | null;
  @Column('varchar', { name: 'llm_provider', length: 20 }) llmProvider!: string;
  @Column('varchar', { name: 'llm_model', length: 64 }) llmModel!: string;
  @Column('boolean', { name: 'is_demo', default: false }) isDemo!: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;

  @ManyToOne(() => SourceDocument)
  @JoinColumn({ name: 'source_document_id', foreignKeyConstraintName: 'evaluation_job_source_document_id_fkey' })
  sourceDocument?: SourceDocument | null;

  @ManyToOne(() => ScriptSnapshot)
  @JoinColumn({ name: 'script_snapshot_id', foreignKeyConstraintName: 'evaluation_job_script_snapshot_id_fkey' })
  scriptSnapshot?: ScriptSnapshot | null;
}

@Entity('evaluation')
@Unique('evaluation_job_id_key', ['jobId'])
@Index('evaluation_policy_version_idx', ['policyVersionId'])
export class Evaluation {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column('uuid', { name: 'job_id' }) jobId!: string;
  @Column('enum', { enumName: 'decision', enum: ['PASS', 'REVISE', 'REVIEW'] }) decision!: Decision;
  @Column('text', { name: 'reason_codes', array: true }) reasonCodes!: DecisionReason[];
  @Column('text', { name: 'validation_scope', array: true, nullable: true }) validationScope!: string[] | null;
  @Column('char', { name: 'policy_version_id', length: 64 }) policyVersionId!: string;
  @Column('char', { name: 'prompt_version', length: 12 }) promptVersion!: string;
  @Column('varchar', { name: 'judge_version', length: 40 }) judgeVersion!: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;

  @ManyToOne(() => EvaluationJob, { nullable: false })
  @JoinColumn({ name: 'job_id', foreignKeyConstraintName: 'evaluation_job_id_fkey' })
  job?: EvaluationJob;

  @ManyToOne(() => PolicyVersion, { nullable: false })
  @JoinColumn({ name: 'policy_version_id', foreignKeyConstraintName: 'evaluation_policy_version_id_fkey' })
  policyVersion?: PolicyVersion;
}

@Entity('check_result')
@Unique('check_result_evaluation_id_check_id_key', ['evaluationId', 'checkId'])
export class CheckResult {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column('uuid', { name: 'evaluation_id' }) evaluationId!: string;
  @Column('varchar', { name: 'check_id', length: 64 }) checkId!: string;
  @Column('varchar', { name: 'check_name', length: 100 }) checkName!: string;
  @Column('enum', { enumName: 'check_usage', enum: ['gate', 'diagnostic', 'measurement'] }) usage!: CheckUsage;
  @Column('enum', {
    enumName: 'check_status',
    enum: ['pass', 'violation', 'unresolved', 'not_applicable', 'not_measured', 'execution_failed'],
  }) status!: CheckStatus;
  @Column('enum', { enumName: 'provenance', enum: ['code', 'model', 'unmeasured'] }) provenance!: Provenance;
  @Column('varchar', { name: 'reason_code', length: 40, nullable: true }) reasonCode!: string | null;
  @Column('text', { nullable: true }) summary!: string | null;
  @Column('jsonb', { default: [] }) evidence!: Evidence[];
  @Column('jsonb', { nullable: true }) value!: unknown;

  @ManyToOne(() => Evaluation, { nullable: false })
  @JoinColumn({ name: 'evaluation_id', foreignKeyConstraintName: 'check_result_evaluation_id_fkey' })
  evaluation?: Evaluation;
}

@Entity('llm_call')
@Index('llm_call_job_id_idx', ['jobId'])
@Check('llm_call_attempt_check', '(attempt = ANY (ARRAY[1, 2]))')
@Check('llm_call_repetition_check', '(repetition = ANY (ARRAY[1, 2, 3]))')
export class LlmCall {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column('uuid', { name: 'job_id' }) jobId!: string;
  @Column('varchar', { name: 'call_type', length: 64 }) callType!: string;
  @Column('smallint', { default: 1 }) repetition!: number;
  @Column('smallint') attempt!: number;
  @Column('text') prompt!: string;
  @Column('text', { name: 'raw_output', nullable: true }) rawOutput!: string | null;
  @Column('jsonb', { nullable: true }) parsed!: unknown;
  @Column('enum', {
    name: 'call_status', enumName: 'llm_call_status', enum: ['ok', 'timeout', 'parse_error', 'schema_error', 'process_error'],
  }) callStatus!: LlmCallStatus;
  @Column('integer', { name: 'latency_ms' }) latencyMs!: number;
  @Column('jsonb', { nullable: true }) usage!: LlmUsage | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;

  @ManyToOne(() => EvaluationJob, { nullable: false })
  @JoinColumn({ name: 'job_id', foreignKeyConstraintName: 'llm_call_job_id_fkey' })
  job?: EvaluationJob;
}

export const entities = [SourceDocument, ScriptSnapshot, PolicyVersion, EvaluationJob, Evaluation, CheckResult, LlmCall];
