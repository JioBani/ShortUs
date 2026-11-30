import type { DataSource } from 'typeorm';
import type { PolicyVersion } from '../../judge/policy';

export class PolicyVersionRepository {
  constructor(private readonly database: DataSource) {}

  async register(policy: PolicyVersion) {
    await this.database.query(`
      INSERT INTO policy_version (id, label, content) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING
    `, [policy.id, policy.content.label, JSON.stringify(policy.content)]);
  }
}
