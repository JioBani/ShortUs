const assert = require('node:assert/strict');
const { test } = require('node:test');
const { JobService } = require('../dist/job/job.service');

test('stores and queues the policy model for the selected provider', async () => {
  const stored = [];
  const queued = [];
  const jobs = { create: async (...args) => { stored.push(args); return 'job-id'; } };
  const runner = { enqueue: (options) => queued.push(options) };
  const provider = { id: 'claude-code', defaultModel: 'provider-default' };
  const llm = { getProvider: (id) => id === provider.id ? provider : undefined };
  const defaults = {
    provider: 'codex',
    model: 'codex-default',
    provider_models: { codex: 'gpt-6.2-sol', 'claude-code': 'sonnet' },
  };
  const judge = { policy: { content: { llm: defaults } }, llmRequired: false };
  const service = new JobService(jobs, {}, runner, {}, llm, judge, {});
  const input = { input_type: 'script_json', llm_provider: 'claude-code', script: { sections: [] } };

  await assert.rejects(service.create({ ...input, llm_model: 'different-model' }), (error) => {
    assert.equal(error.getStatus(), 422);
    assert.equal(error.getResponse().error.details.field, 'llm_model');
    return true;
  });
  assert.deepEqual(stored, []);
  assert.deepEqual(queued, []);

  for (const llm_model of [undefined, null, 'sonnet']) {
    await service.create({ ...input, llm_model });
    assert.equal(stored.at(-1)[2], 'sonnet');
    assert.equal(queued.at(-1).model, 'sonnet');
  }

  delete defaults.provider_models;
  await service.create(input);
  assert.equal(stored.at(-1)[2], 'provider-default');
  await service.create({ ...input, llm_model: 'different-model' });
  assert.equal(queued.at(-1).model, 'different-model');
});
