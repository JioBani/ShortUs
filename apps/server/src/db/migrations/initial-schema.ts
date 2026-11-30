import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1795883200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TYPE input_type AS ENUM ('source_text', 'shortus_script_id', 'script_json');
      CREATE TYPE job_status AS ENUM ('queued', 'collecting', 'judging', 'done', 'failed');
      CREATE TYPE decision AS ENUM ('PASS', 'REVISE', 'REVIEW');
      CREATE TYPE check_usage AS ENUM ('gate', 'diagnostic');
      CREATE TYPE check_status AS ENUM ('pass', 'violation', 'unresolved', 'not_applicable', 'not_measured', 'execution_failed');
      CREATE TYPE provenance AS ENUM ('code', 'model', 'unmeasured');
      CREATE TYPE llm_call_status AS ENUM ('ok', 'timeout', 'parse_error', 'schema_error', 'process_error');

      CREATE TABLE source_document (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        shortus_text_source_id varchar(64),
        title varchar(500),
        body text NOT NULL,
        source_type varchar(20),
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE script_snapshot (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        raw_response jsonb NOT NULL,
        sections jsonb NOT NULL,
        generation_params jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE evaluation_job (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        input_type input_type NOT NULL,
        status job_status NOT NULL,
        failure_code varchar(40),
        failure_detail jsonb,
        source_document_id uuid REFERENCES source_document(id),
        script_snapshot_id uuid REFERENCES script_snapshot(id),
        shortus_script_id varchar(64),
        llm_provider varchar(20) NOT NULL,
        llm_model varchar(64) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX evaluation_job_status_idx ON evaluation_job (status);
      CREATE INDEX evaluation_job_created_at_idx ON evaluation_job (created_at);

      CREATE TABLE policy_version (
        id char(64) PRIMARY KEY,
        label varchar(40) NOT NULL,
        content jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE evaluation (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        job_id uuid UNIQUE NOT NULL REFERENCES evaluation_job(id),
        decision decision NOT NULL,
        reason_codes text[] NOT NULL,
        policy_version_id char(64) NOT NULL REFERENCES policy_version(id),
        prompt_version char(12) NOT NULL,
        judge_version varchar(40) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX evaluation_policy_version_idx ON evaluation (policy_version_id);
      CREATE TABLE check_result (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        evaluation_id uuid NOT NULL REFERENCES evaluation(id),
        check_id varchar(64) NOT NULL,
        check_name varchar(100) NOT NULL,
        usage check_usage NOT NULL,
        status check_status NOT NULL,
        provenance provenance NOT NULL,
        reason_code varchar(40),
        summary text,
        evidence jsonb NOT NULL DEFAULT '[]',
        value jsonb,
        UNIQUE (evaluation_id, check_id)
      );
      CREATE TABLE llm_call (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        job_id uuid NOT NULL REFERENCES evaluation_job(id),
        call_type varchar(64) NOT NULL,
        attempt smallint NOT NULL CHECK (attempt IN (1, 2)),
        prompt text NOT NULL,
        raw_output text,
        parsed jsonb,
        call_status llm_call_status NOT NULL,
        latency_ms integer NOT NULL,
        usage jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX llm_call_job_id_idx ON llm_call (job_id);
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP TABLE llm_call, check_result, evaluation, policy_version, evaluation_job, script_snapshot, source_document;
      DROP TYPE input_type, job_status, decision, check_usage, check_status, provenance, llm_call_status;
    `);
  }
}
