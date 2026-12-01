import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddJudgeContract1796000000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query("ALTER TYPE check_usage ADD VALUE 'measurement'");
    await runner.query('ALTER TABLE evaluation ADD COLUMN validation_scope text[]');
    await runner.query('ALTER TABLE llm_call ADD COLUMN repetition smallint NOT NULL DEFAULT 1 CHECK (repetition IN (1, 2, 3))');
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE llm_call DROP COLUMN repetition');
    await runner.query('ALTER TABLE evaluation DROP COLUMN validation_scope');
    await runner.query('ALTER TYPE check_usage RENAME TO check_usage_with_measurement');
    await runner.query("CREATE TYPE check_usage AS ENUM ('gate', 'diagnostic')");
    await runner.query('ALTER TABLE check_result ALTER COLUMN usage TYPE check_usage USING usage::text::check_usage');
    await runner.query('DROP TYPE check_usage_with_measurement');
  }
}
