import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDemoFlag1795900000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE evaluation_job ADD COLUMN is_demo boolean NOT NULL DEFAULT false');
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE evaluation_job DROP COLUMN is_demo');
  }
}
