const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { chmod, copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { DataSource } = require('typeorm');
const { createApp } = require('../dist/app');
const { makeDatabase } = require('../dist/db/database');
const { CliProfile, ProfileStore } = require('../dist/llm/auth/cli-profile');
const { LlmAuthService } = require('../dist/llm/auth/llm-auth.service');
const { wslBrowserAvailable } = require('../dist/llm/auth/claude-browser');

async function processRunning(pid) {
  try {
    process.kill(pid, 0);
    if (process.platform === 'linux') {
      const stat = await readFile('/proc/' + pid + '/stat', 'utf8');
      if (stat.split(') ').at(-1).startsWith('Z ')) return false;
    }
    return true;
  } catch (error) {
    if (['ESRCH', 'ENOENT'].includes(error.code)) return false;
    throw error;
  }
}

test('profile removal checks ownership, path, links and active selection', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'judge-profile-owners-'));
  try {
    const store = new ProfileStore(join(scratch, 'app'));
    const release = store.acquire();
    try {
      assert.throws(() => store.acquire(), /already in use/);
      const profile = new CliProfile('codex', 'app', store);
      const owned = profile.begin(new Date(Date.now() + 10000).toISOString());
      const ownedPath = store.selectedPath('codex', owned);
      assert.equal(await store.remove('codex', owned), false);
      await profile.abandon(owned);
      await assert.rejects(readFile(join(ownedPath, '.shortus-judge-profile')), { code: 'ENOENT' });

      const outside = join(scratch, 'outside');
      await mkdir(outside);
      await writeFile(join(outside, '.shortus-judge-profile'), 'shortus-judge\n');
      await writeFile(join(outside, 'safe.txt'), 'fixture');
      const linkedId = randomUUID();
      await symlink(outside, join(store.directory, 'codex', linkedId), 'dir');
      const unmarkedId = randomUUID();
      await mkdir(join(store.directory, 'codex', unmarkedId));
      assert.equal(await store.remove('codex', unmarkedId), false);
      assert.equal(await store.remove('codex', linkedId), false);
      assert.equal(await store.remove('codex', '../../../outside'), false);
      assert.equal(await readFile(join(outside, 'safe.txt'), 'utf8'), 'fixture');
    } finally {
      release();
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

test('login API guards sessions and uses only controlled CLI doubles', { timeout: 40000 }, async () => {
  const database = 'shortus_test_' + randomUUID().replaceAll('-', '').slice(0, 20);
  const admin = new DataSource({ ...makeDatabase().options, database: 'postgres', migrationsRun: false });
  await admin.initialize();
  await admin.query('CREATE DATABASE ' + database);
  const scratch = await mkdtemp(join(tmpdir(), 'judge-auth-api-'));
  const data = join(scratch, 'profile');
  const binary = join(scratch, 'cli.cjs');
  const settings = join(scratch, 'llm-fixture.json');
  const openAiKey = 'fixture-openai-not-a-real-key';
  const claudeKey = 'fixture-claude-not-a-real-key';
  const overrides = {
    LLM_PROFILE: 'app', CODEX_CLI_PATH: binary, CLAUDE_CLI_PATH: binary,
    OPENAI_API_KEY: openAiKey, ANTHROPIC_API_KEY: claudeKey,
    PATH: process.env.PATH ?? '/usr/bin:/bin', BROWSER: 'untrusted-fixture-browser',
    CODEX_HOME: join(scratch, 'old-codex'), CLAUDE_CONFIG_DIR: join(scratch, 'old-claude'),
  };
  const original = Object.fromEntries(Object.keys(overrides).map(name => [name, process.env[name]]));
  let app, db, url;

  async function start(mode = 'app') {
    process.env.LLM_PROFILE = mode;
    db = makeDatabase(database);
    app = await createApp({ profile: 'dev', database: db, profileDirectory: data, shortusKey: '', logger: false });
    await app.listen(0, '127.0.0.1');
    url = (await app.getUrl()) + '/api';
  }

  async function call(path, method = 'GET', body) {
    const response = await fetch(url + path, { method,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json(),
      cache: response.headers.get('cache-control') };
  }

  async function lookup(provider) {
    return (await call('/health/integrations')).data.llm.find(row => row.provider === provider);
  }

  async function until(provider, state) {
    const path = '/settings/llm/' + provider + '/connect';
    for (let i = 0; i < 70; i++) {
      const response = await call(path);
      if (response.data.state === state) return response;
      await delay(80);
    }
    assert.fail('Auth fixture did not reach ' + state);
  }

  function store() {
    return new ProfileStore(data);
  }

  async function waitForClaudeCleanup() {
    for (let attempt = 0; attempt < 30; attempt++) {
      if ((await lookup('claude-code')).state !== 'connecting') return;
      await delay(50);
    }
    assert.fail('Claude connection did not finish cleaning up');
  }

  async function startClaudeWait() {
    assert.equal((await call(claude + '/connect', 'POST', {})).status, 202);
    const session = await until('claude-code', 'waiting');
    assert.equal(session.data.method, 'browser');
    assert.equal(Object.hasOwn(session.data, 'command'), false);
    assert.equal(session.data.verification_url, null);
    assert.equal(session.data.user_code, null);
    const { id } = store().select('claude').pending;
    const pidFile = join(data, 'claude', id, 'pids.fixture.json');
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        return JSON.parse(await readFile(pidFile, 'utf8'));
      } catch (error) {
        if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
        await delay(25);
      }
    }
    assert.fail('Claude child process did not start');
  }

  const codex = '/settings/llm/codex';
  const claude = '/settings/llm/claude-code';
  try {
    Object.assign(process.env, overrides);
    await copyFile(join(__dirname, 'fixtures/llm-connection.cjs'), binary);
    await start();
    assert.deepEqual((await lookup('codex')).methods, ['device_code']);
    assert.equal((await lookup('codex')).state, 'disconnected');
    assert.equal(Object.hasOwn(await lookup('codex'), 'auth_mode'), false);
    assert.deepEqual((await lookup('claude-code')).methods, ['browser']);
    assert.equal((await lookup('claude-code')).state, 'disconnected');
    for (const provider of [codex, claude]) {
      assert.equal((await call(provider + '/api-key', 'PUT', { api_key: 'fixture-only' })).status, 404);
      assert.equal((await call(provider + '/api-key', 'DELETE')).status, 404);
    }

    assert.equal((await call(codex + '/connect', 'POST', {})).status, 202);
    const waiting = await until('codex', 'waiting');
    assert.equal(waiting.cache, 'no-store');
    assert.equal(waiting.data.user_code, 'FIXTURE-CODE');
    assert.equal(waiting.data.verification_url, 'https://example.com/device');
    assert.equal(JSON.stringify(await lookup('codex')).includes('FIXTURE-CODE'), false);
    assert.equal((await call(claude + '/connect', 'POST', {})).data.error.code, 'connect_in_progress');
    const pending = store().select('codex').pending;
    const pids = JSON.parse(await readFile(join(data, 'codex', pending.id, 'pids.fixture.json'), 'utf8'));
    assert.deepEqual(await Promise.all(pids.map(processRunning)), [true, true]);
    assert.equal((await call(codex + '/connect', 'DELETE')).status, 204);
    assert.equal((await until('codex', 'canceled')).data.user_code, null);
    assert.equal(store().select('codex').pending, undefined);
    assert.deepEqual(await Promise.all(pids.map(processRunning)), [false, false]);

    for (const [scenario, reason] of [['disabled', 'device_code_disabled'], ['not_saved', 'login_not_saved'], ['reject', 'rejected']]) {
      await writeFile(settings, JSON.stringify({ codex: scenario, delay: 120 }));
      assert.equal((await call(codex + '/connect', 'POST', {})).status, 202);
      const failed = await until('codex', 'failed');
      assert.equal(failed.data.error_code, reason);
      assert.equal(failed.data.verification_url, null);
      await delay(200);
    }

    await writeFile(settings, '{"codex":"approve"}');
    assert.equal((await call(codex + '/connect', 'POST', {})).status, 202);
    const state = await until('codex', 'connected');
    assert.equal(state.data.user_code, null);
    assert.equal((await lookup('codex')).state, 'connected');
    const committed = store().select('codex').current;
    assert.ok(committed);
    await app.close();
    app = undefined;
    await start();
    assert.equal((await lookup('codex')).state, 'connected');
    assert.equal(store().select('codex').current, committed);
    assert.equal((await call(codex + '/test', 'POST', {})).data.ok, true);
    assert.ok((await lookup('codex')).verified_at);
    assert.equal((await call(codex + '/connection', 'DELETE')).status, 204);
    assert.equal(store().select('codex').current, undefined);
    await assert.rejects(readFile(join(data, 'codex', committed, 'connected.fixture')), { code: 'ENOENT' });

    process.env.PATH = '/usr/bin:/bin';
    assert.equal((await call(claude + '/connect', 'POST', {})).status, 202);
    assert.equal((await until('claude-code', 'failed')).data.error_code, 'browser_unavailable');
    await waitForClaudeCleanup();
    const fakeBridge = join(scratch, 'rundll32.exe');
    await writeFile(fakeBridge, '#!/bin/sh\nexit 99\n');
    await chmod(fakeBridge, 0o700);
    process.env.PATH = scratch + ':' + overrides.PATH;
    const browser = join(__dirname, '../../../tools/open-windows-browser.sh');
    if (!wslBrowserAvailable({ BROWSER: browser, PATH: process.env.PATH })) {
      if (/microsoft.*wsl2/i.test(require('node:os').release())) assert.fail('WSL browser prerequisites are missing');
      return;
    }
    for (const [scenario, reason] of [['reject', 'process_error'], ['not_saved', 'login_not_saved']]) {
      await writeFile(settings, JSON.stringify({ claude: scenario }));
      assert.equal((await call(claude + '/connect', 'POST', {})).status, 202);
      const failed = (await until('claude-code', 'failed')).data;
      assert.equal(failed.error_code, reason);
      assert.equal(failed.verification_url, null);
      assert.equal(failed.user_code, null);
      assert.equal(JSON.stringify(failed).includes('FIXTURE-BROWSER-CONFIDENTIAL'), false);
      await waitForClaudeCleanup();
    }
    await writeFile(settings, '{"claude":"approve"}');
    assert.equal((await call(claude + '/connect', 'POST', {})).status, 202);
    const claudeConnection = (await until('claude-code', 'connected')).data;
    assert.equal(claudeConnection.verification_url, null);
    assert.equal(claudeConnection.user_code, null);
    assert.ok(store().select('claude').current);
    assert.equal((await lookup('claude-code')).verified_at, null);
    assert.equal((await lookup('claude-code')).state, 'connected');
    assert.equal((await call(claude + '/test', 'POST', {})).data.ok, true);
    const request = await call('/jobs', 'POST', {
      input_type: 'script_json', llm_provider: 'claude-code', source: { body: 'This test source has enough characters.' },
      script: { sections: [{ role: 'hook', text: 'One fixture section.' }] },
    });
    assert.equal(request.status, 202);
    for (let i = 0; i < 60; i++) {
      if ((await call('/jobs/' + request.data.job_id)).data.status === 'done') break;
      await delay(80);
    }
    const stored = await db.query('SELECT raw_output, parsed FROM llm_call WHERE job_id = $1', [request.data.job_id]);
    assert.equal(stored.length, 1);
    assert.equal(stored[0].parsed.result, 'unclear');
    assert.ok(!JSON.stringify(stored).includes(claudeKey));
    assert.equal((await call(claude + '/connection', 'DELETE')).status, 204);
    assert.equal((await lookup('claude-code')).state, 'disconnected');

    await writeFile(settings, '{"claude":"wait"}');
    const cancelPids = await startClaudeWait();
    assert.deepEqual(await Promise.all(cancelPids.map(processRunning)), [true, true]);
    assert.equal((await call(claude + '/connect', 'DELETE')).status, 204);
    assert.equal((await until('claude-code', 'canceled')).data.user_code, null);
    assert.deepEqual(await Promise.all(cancelPids.map(processRunning)), [false, false]);

    const claudeAuth = app.get(LlmAuthService).auth.get('claude-code');
    const originalLimit = claudeAuth.limitMs;
    claudeAuth.limitMs = 1400;
    const expiringPids = await startClaudeWait();
    assert.equal((await until('claude-code', 'expired')).data.error_code, 'expired');
    await waitForClaudeCleanup();
    assert.equal(store().select('claude').pending, undefined);
    assert.deepEqual(await Promise.all(expiringPids.map(processRunning)), [false, false]);
    claudeAuth.limitMs = originalLimit;

    const shutdownPids = await startClaudeWait();
    await app.close();
    app = undefined;
    assert.equal(store().select('claude').pending, undefined);
    assert.deepEqual(await Promise.all(shutdownPids.map(processRunning)), [false, false]);
    await start('system');
    assert.deepEqual((await lookup('codex')).methods, []);
    assert.equal((await lookup('codex')).profile, 'system');
    assert.equal((await call(codex + '/connect', 'POST', {})).data.error.code, 'profile_system');
    assert.equal((await call(claude + '/connection', 'DELETE')).data.error.code, 'profile_system');
  } finally {
    if (app) await app.close();
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(scratch, { recursive: true, force: true });
    await admin.query('DROP DATABASE ' + database);
    await admin.destroy();
  }
});
