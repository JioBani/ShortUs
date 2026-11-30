const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { requireOfflineDocker } = require('./cli-network-guard.cjs');
const { LlmCallRepository } = require('../dist/db/repositories/llm-call.repository');
const { CliProfile, ProfileStore } = require('../dist/llm/auth/cli-profile');
const { CodexProvider } = require('../dist/llm/providers/codex.provider');
const { LlmService } = require('../dist/llm/llm.service');

async function run() {
  const scratch = await mkdtemp(join(tmpdir(), 'shortus-key-probe-'));
  const fixtureKey = 'synthetic-key-for-local-fixture';
  const schema = { type: 'object', properties: { message: { type: 'string' } }, required: ['message'], additionalProperties: false };
  const request = {
    jobId: 'fixture', callId: 'fixture', provider: 'codex', model: 'gpt-6.2-sol', effort: 'low',
    timeoutMs: 10000, prompt: 'Return the fixture JSON object.', schema,
  };
  let requests = 0;
  let authMatched = false;
  let schemaMatched = false;
  const headers = { 'Content-Type': 'text/event-stream' };
  const server = createServer(async (req, res) => {
    if (req.url !== '/v1/responses') { res.writeHead(404).end(); return; }
    let body = '';
    for await (const chunk of req) body += chunk;
    requests++;
    authMatched = req.headers.authorization === 'Bearer ' + fixtureKey;
    schemaMatched = JSON.parse(body).text?.format?.type === 'json_schema';
    const item = {
      type: 'message', id: 'msg_fixture', status: 'completed', role: 'assistant',
      content: [{ type: 'output_text', text: JSON.stringify({ message: fixtureKey }), annotations: [] }],
    };
    const response = { id: 'rs_fixture', status: 'completed', output: [item], usage: { input_tokens: 4, output_tokens: 4, total_tokens: 8 } };
    const events = [
      { type: 'response.created', response: { ...response, status: 'in_progress', output: [] } },
      { type: 'response.output_item.added', item, output_index: 0 },
      { type: 'response.output_item.done', item, output_index: 0 },
      { type: 'response.completed', response },
    ];
    res.writeHead(200, headers);
    res.end(events.map(event => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join(''));
  });

  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const endpoint = 'http://127.0.0.1:' + server.address().port + '/v1';
    class OfflineProfile extends CliProfile {
      environment(...args) {
        return {
          ...super.environment(...args),
          HTTP_PROXY: 'http://127.0.0.1:1', HTTPS_PROXY: 'http://127.0.0.1:1', NO_PROXY: '127.0.0.1',
        };
      }
    }
    const profile = new OfflineProfile('codex', 'app', new ProfileStore(join(scratch, 'profiles')), true);
    profile.setKey(fixtureKey);
    assert.equal(profile.environment('status').JUDGE_OPENAI_API_KEY, undefined);
    assert.equal(profile.environment('login').JUDGE_OPENAI_API_KEY, undefined);

    class OfflineCodex extends CodexProvider {
      apiBaseUrl = endpoint;
      async buildCommand(req, cwd) {
        const args = await super.buildCommand(req, cwd, true);
        assert.ok(args.some(arg => arg.includes(endpoint)));
        assert.ok(args.every(arg => !arg.includes(fixtureKey)));
        return args;
      }
    }
    const provider = new OfflineCodex(profile);
    const records = [];
    const repo = new LlmCallRepository({ manager: { save: async (_, row) => records.push(row) } });
    const service = new LlmService([provider], repo);
    const success = await service.run(request);
    assert.equal(success.ok, true);
    assert.equal(success.output.message, '[REDACTED]');
    assert.equal(requests, 1);
    assert.ok(authMatched && schemaMatched);
    assert.equal(records.length, 1);
    assert.ok(!JSON.stringify(records).includes(fixtureKey), 'Credential entered the database write');
    assert.equal(records[0].rawOutput.includes('[REDACTED]'), true);
    console.log(JSON.stringify({ scenario: 'Codex API key', target: '127.0.0.1', requests, status: 200, credentialInRecords: false }));

    profile.setKey(null);
    const missing = await provider.execute(request);
    assert.equal(missing.callStatus, 'process_error');
    assert.equal(requests, 1);
    assert.ok(!JSON.stringify(missing).includes(fixtureKey));
    console.log(JSON.stringify({ scenario: 'Codex missing key', target: '127.0.0.1', requests: 0, status: 'rejected before request' }));

    const subscriptionArgs = await new CodexProvider().buildCommand(request, scratch, false);
    assert.ok(subscriptionArgs.every(arg => !arg.includes('judge_openai') && !arg.includes('JUDGE_OPENAI_API_KEY')));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(scratch, { recursive: true, force: true });
  }
}

requireOfflineDocker().then(run).catch(error => { console.error(error.message); process.exitCode = 1; });
