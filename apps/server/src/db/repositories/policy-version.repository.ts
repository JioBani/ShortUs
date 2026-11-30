import type { DataSource } from 'typeorm';
import type { PolicyVersion as PolicySnapshot } from '../../judge/policy';
import { PolicyVersion } from '../entities';

export class PolicyVersionRepository {
  constructor(private readonly database: DataSource) {}

  async register(policy: PolicySnapshot) {
    await this.database.manager.createQueryBuilder().insert().into(PolicyVersion)
      .values({ id: policy.id, label: policy.content.label, content: policy.content })
      .orIgnore().execute();
  }
}
