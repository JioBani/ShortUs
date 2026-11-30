const assert = require('node:assert/strict');
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { CliLlmProvider } = require('../dist/llm/providers/cli-llm-provider');
const { CodexProvider } = require('../dist/llm/providers/codex.provider');

test('CLI version, auth probes and judgement receive only runtime variables and their own profile', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'judge-cli-env-'));
  const path = join(directory, 'environment.cjs');
  const blocked = [
    'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_BASE_URL',
    'ANTHROPIC_CUSTOM_HEADERS', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'CODEX_API_KEY', 'SHORTUS_API_KEY',
    'DATABASE_URL', 'DB_PORT', 'PGHOST', 'PGUSER', 'PGPASSWORD', 'POSTGRES_USER', 'POSTGRES_PASSWORD',
    'NODE_OPTIONS', 'CI_JOB_TOKEN', 'QA_CLI_MODE',
  ];
  const overrides = Object.fromEntries(blocked.map(name => [name, 'synthetic-value']));
  Object.assign(overrides, {
    CLAUDE_CLI_PATH: path,
    CODEX_CLI_PATH: path,
    CLAUDE_CONFIG_DIR: join(directory, 'claude'),
    CODEX_HOME: join(directory, 'codex'),
  });
  const saved = Object.fromEntries(Object.keys(overrides).map(key => [key, process.env[key]]));
  try {
    await writeFile(path, 'console.log(JSON.stringify(Object.keys(process.env).map(x => x.toUpperCase())));');
    const envFile = join(directory, '.env');
    await writeFile(envFile, Object.entries(overrides).map(([name, value]) => name + '=' + value).join('\n'));
    for (const name of Object.keys(overrides)) delete process.env[name];
    process.loadEnvFile(envFile);
    for (const name of ['claude', 'codex']) {
      const expectedProfile = name === 'claude' ? 'CLAUDE_CONFIG_DIR' : 'CODEX_HOME';
      const otherProfile = name === 'claude' ? 'CODEX_HOME' : 'CLAUDE_CONFIG_DIR';
      function validate(keys) {
        assert.ok(keys.includes('PATH'));
        assert.ok(keys.includes(expectedProfile));
        assert.ok(!keys.includes(otherProfile));
        assert.deepEqual(keys.filter(key => blocked.includes(key)), []);
      }

      class FixtureProvider extends CliLlmProvider {
        id = name;
        name = name;
        defaultModel = 'fixture-model';
        loginArgs = ['test-auth-status'];
        buildCommand() { return ['test-judgement']; }
        checkLogin({ stdout }) { validate(JSON.parse(stdout)); return true; }
        parseOutput({ stdout }) { validate(JSON.parse(stdout)); return { callStatus: 'ok' }; }
      }
      const provider = new FixtureProvider();
      const status = await provider.status();
      assert.equal(status.logged_in, true);
      validate(JSON.parse(status.version));
      const result = await provider.execute({ timeoutMs: 3000, prompt: 'fixture prompt' });
      assert.equal(result.callStatus, 'ok');
    }
    const args = await new CodexProvider().buildCommand({
      model: 'gpt-6.2-sol', effort: 'low',
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
    }, directory);
    assert.ok(args.includes('cli_auth_credentials_store="file"'));
    assert.ok(args.includes('read-only') && args.includes('agents.enabled=false') && args.includes('code_mode_host'));
    assert.equal(args.some(arg => /^model_providers?[.=]/.test(arg)), false);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(directory, { recursive: true, force: true });
  }
});
