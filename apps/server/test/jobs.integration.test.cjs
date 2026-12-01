const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { DataSource } = require('typeorm');
const { createApp } = require('../dist/app');
const { makeDatabase } = require('../dist/db/database');
const { CodexProvider } = require('../dist/llm/providers/codex.provider');
const { DemoRepository } = require('../dist/demo/demo.repository');
const { runDemoCommand } = require('../dist/demo/cli');
const fixture = require('./fixtures/shortus-script.json');

test('API, queue and PostgreSQL with saved ShortUs and LLM responses', { timeout: 30_000 }, async () => {
  const name = 'shortus_test_' + randomUUID().replaceAll('-', '').slice(0, 20);
  const admin = new DataSource({ ...makeDatabase().options, database: 'postgres', migrationsRun: false });
  await admin.initialize();
  await admin.query('CREATE DATABASE ' + name);
  let app;
  let cliPids = [];
  const fixtureDir = await mkdtemp(join(tmpdir(), 'judge-cli-test-'));
  const pidsFile = join(fixtureDir, 'pids.json');
  const webDirectory = join(fixtureDir, 'web');
  const cliPath = process.env.CODEX_CLI_PATH;

  const createRequests = [];
  let polls = 0;
  let llmExecutions = 0;
  const fakeKey = 'shortus-key-fixture';
  const shortusFetch = async (url, req) => {
    assert.equal(url.origin, 'https://shortus.viewus.co.kr');
    assert.equal(req.redirect, 'error');
    if (req.headers.Authorization !== 'Bearer ' + fakeKey) {
      return Response.json({ error: { code: 401, message: req.headers.Authorization } }, { status: 401 });
    }
    if (url.pathname === '/v1/meta/quota-status') {
      return Response.json({ credits: { remaining: 50 }, daily_t2s_starts: { limit: 100, used: createRequests.length } });
    }
    if (url.pathname === '/v1/t2s/text-sources' && req.method === 'POST') {
      createRequests.push({ request: JSON.parse(req.body), key: req.headers['Idempotency-Key'] });
      return Response.json({ id: fixture.text_source_id, script_id: fixture.id }, { status: 201 });
    }
    if (url.pathname === '/v1/t2s/scripts/' + fixture.id) {
      if (++polls === 1) return Response.json({ id: fixture.id, status: 'queued', poll_after_seconds: 1 });
      return Response.json(fixture);
    }
    if (url.pathname === '/v1/t2s/text-sources/' + fixture.text_source_id) {
      return Response.json({ title: body.split('\n')[0], body });
    }
    return Response.json({ error: { code: 404, message: req.headers.Authorization } }, { status: 404 });
  };
  const body = fixture.sections.map(section => section.text).join('\n');
  const output = { result: 'supported', section: 1, source_quote: fixture.sections[0].text, reason: '저장 응답의 첫 섹션과 같습니다.' };
  const status = loggedIn => ({
    provider: 'codex', default_model: 'gpt-6.2-sol', installed: true, logged_in: loggedIn,
    version: 'fixture', error_code: loggedIn ? null : 'llm_unavailable',
  });
  const provider = {
    id: 'codex',
    defaultModel: 'gpt-6.2-sol',
    status: async () => status(true),
    execute: async () => {
      llmExecutions++;
      return {
        text: JSON.stringify({ structured_output: output }),
        parsed: output,
        callStatus: 'ok',
        usage: { input_tokens: 20, output_tokens: 10, cost_usd: null, model: null },
      };
    },
  };

  let base;
  let db;
  async function start(profile, overrides = {}) {
    db = makeDatabase(name);
    app = await createApp({ profile, database: db, shortusFetch, shortusKey: fakeKey, llmProviders: [provider], logger: false, webDirectory, ...overrides });
    await app.listen(0, '127.0.0.1');
    base = (await app.getUrl()) + '/api';
  }
  async function http(path, method = 'GET', body) {
    const res = await fetch(base + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, headers: res.headers, data: res.status === 204 ? null : await res.json() };
  }
  async function settled(id) {
    for (let step = 0; step < 200; step++) {
      const job = await http('/jobs/' + id);
      assert.equal(job.status, 200);
      if (['done', 'failed'].includes(job.data.status)) return job.data;
      await delay(30);
    }
    assert.fail('Job did not reach a terminal state');
  }

  async function waitForAttempt(jobId, attempt) {
    for (let step = 0; step < 160; step++) {
      const response = await http('/jobs/' + jobId);
      const progress = response.data.progress;
      if (progress?.running.some(call => call.attempt === attempt)) {
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.data.status, 'judging');
        return progress;
      }
      await delay(20);
    }
    assert.fail('Expected running attempt ' + attempt);
  }

  async function living(pid) {
    try {
      process.kill(pid, 0);
      if (process.platform === 'linux') {
        const status = await readFile('/proc/' + pid + '/stat', 'utf8');
        if (status.split(') ').at(-1).startsWith('Z ')) return false;
      }
      return true;
    } catch (error) {
      if (error.code === 'ESRCH' || error.code === 'ENOENT') return false;
      throw error;
    }
  }

  try {
    await start('dev');
    const pendingSchema = await db.driver.createSchemaBuilder().log();
    assert.deepEqual(pendingSchema.upQueries.map(query => query.query), [], 'entity metadata differs from the migrations');
    const web = base.slice(0, -4);
    assert.equal((await fetch(web)).status, 503);
    await mkdir(join(webDirectory, 'assets'), { recursive: true });
    await mkdir(join(webDirectory, 'api'));
    await writeFile(join(webDirectory, 'index.html'), '<title>ShortUs fixture</title>');
    await writeFile(join(webDirectory, 'assets', 'entry-12345678.js'), '/* fixture */');
    await writeFile(join(webDirectory, 'api', 'not-found'), 'asset cannot shadow an API');
    const home = await fetch(web + '/previous/screen', { headers: { Accept: 'text/html' } });
    assert.equal(home.status, 200);
    assert.equal(home.headers.get('cache-control'), 'no-cache');
    assert.equal(home.headers.get('x-frame-options'), 'DENY');
    assert.equal(home.headers.get('content-security-policy'), "frame-ancestors 'none'");
    assert.match(await home.text(), /ShortUs fixture/);
    assert.match((await fetch(web + '/assets/entry-12345678.js')).headers.get('cache-control'), /immutable/);
    assert.equal((await fetch(base + '/not-found', { headers: { Accept: 'text/html' } })).status, 404);
    const spec = await fetch(base + '/openapi.yaml');
    assert.match(spec.headers.get('content-type'), /^application\/yaml\b/);
    assert.equal(await spec.text(), await readFile(join(__dirname, '../../../design/openapi.yaml'), 'utf8'));
    const docs = await fetch(base + '/docs');
    assert.equal(docs.status, 200);
    assert.match(docs.headers.get('content-security-policy'), /connect-src 'self'/);
    assert.match(await docs.text(), /\/api\/docs\/swagger-ui-bundle\.js/);
    assert.match(await (await fetch(base + '/docs/init.js')).text(), /url: '\/api\/openapi\.yaml'/);
    assert.equal((await fetch(base + '/docs/swagger-ui.css')).status, 200);
    assert.equal((await fetch(base + '/docs/swagger-ui-bundle.js')).status, 200);
    for (const headers of [
      { 'Content-Type': 'text/plain' },
      { 'Content-Type': 'application/json', Origin: 'https://example.com' },
      { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
    ]) {
      const denied = await fetch(base + '/jobs', { method: 'POST', headers, body: '{}' });
      assert.equal(denied.status, 403);
      assert.equal((await denied.json()).error.code, 'forbidden_origin');
    }
    const health = await http('/health/integrations');
    assert.equal(health.data.llm_required, true);
    assert.equal(health.data.model_locked, false);
    assert.equal(health.data.resources[0].id, 'kiwi');
    assert.equal(health.data.shortus.credits, 50);
    assert.equal((await http('/settings/shortus-key', 'PUT', { api_key: 'bad-key' })).status, 422);
    assert.equal((await http('/settings/shortus-key', 'PUT', { api_key: fakeKey })).status, 204);
    assert.equal((await http('/jobs', 'POST', { input_type: 'script_json', script: { sections: [{}] } })).status, 422);

    const generation = await http('/jobs', 'POST', { input_type: 'source_text', source: { body }, source_type: 'product' });
    assert.equal(generation.status, 202);
    const id = generation.data.job_id;
    const json = await http('/jobs', 'POST', { input_type: 'script_json', script: fixture });
    const waitingJson = (await http('/jobs/' + json.data.job_id)).data;
    assert.equal(waitingJson.status, 'queued');
    assert.equal(waitingJson.progress, null);
    assert.equal((await http('/jobs/' + json.data.job_id + '/result')).data.error.code, 'job_not_done');
    assert.equal((await settled(id)).status, 'done');
    assert.equal((await settled(json.data.job_id)).status, 'done');
    const generated = (await http('/jobs/' + id + '/result')).data;
    assert.equal(generated.decision, 'PASS');
    assert.equal(generated.source.title, null);
    assert.equal(generated.source.body, body);
    assert.equal(generated.source.source_type, 'product');
    assert.equal(generated.script.shortus_script_id, fixture.id);
    assert.equal(generated.llm_calls.length, 1);
    assert.equal(generated.llm_calls[0].repetition, 1);
    assert.equal(generated.validation_scope, null);
    assert.equal(generated.llm_calls[0].usage.output_tokens, 10);
    const [record] = await db.query('SELECT raw_response, generation_params FROM script_snapshot WHERE id = $1', [generated.script.snapshot_id]);
    assert.deepEqual(record.raw_response, fixture);
    assert.deepEqual(record.generation_params, { script_mode: 'rewrite', target_sec: 35, hook_intensity: 'high', auto: { enabled: false } });
    assert.deepEqual(createRequests, [{
      key: id,
      request: { title: Array.from(fixture.sections[0].text).slice(0, 50).join(''), body, language: 'ko', start_params: record.generation_params },
    }]);
    assert.equal(polls, 2);

    const jsonResult = (await http('/jobs/' + json.data.job_id + '/result')).data;
    assert.deepEqual(jsonResult.reason_codes, ['gate_not_measured']);
    assert.equal(jsonResult.llm_calls.length, 0);
    const normalExecute = provider.execute;
    const firstAttempt = Promise.withResolvers();
    const secondAttempt = Promise.withResolvers();
    let startedAttempts = 0;
    provider.execute = async () => {
      if (++startedAttempts === 1) {
        await firstAttempt.promise;
        llmExecutions++;
        return { callStatus: 'timeout', text: null, usage: null };
      }
      await secondAttempt.promise;
      return normalExecute();
    };
    let lookedUp;
    try {
      lookedUp = await http('/jobs', 'POST', { input_type: 'shortus_script_id', shortus_script_id: fixture.id });
      assert.equal(lookedUp.status, 202);
      const first = await waitForAttempt(lookedUp.data.job_id, 1);
      assert.equal(first.total_repetitions, 1);
      assert.deepEqual(first.checks.map(check => [check.check_id, check.status]), [['example_llm', 'running']]);
      firstAttempt.resolve();
      const retry = await waitForAttempt(lookedUp.data.job_id, 2);
      assert.deepEqual([retry.total_repetitions, retry.succeeded_repetitions, retry.failed_repetitions], [1, 0, 0]);
      assert.equal(retry.running.length, 1);
      assert.equal(retry.running[0].repetition, 1);
      assert.ok(retry.elapsed_ms >= first.elapsed_ms && retry.running[0].elapsed_ms >= 0);
    } finally {
      firstAttempt.resolve();
      secondAttempt.resolve();
      provider.execute = normalExecute;
    }
    const completed = await settled(lookedUp.data.job_id);
    assert.equal(completed.status, 'done');
    assert.equal(completed.progress, null);
    assert.equal((await http('/jobs/' + lookedUp.data.job_id + '/result')).data.source.title, null);
    assert.equal(llmExecutions, 3);
    const listing = await http('/evaluations?decision=PASS&page_size=1');
    assert.equal(listing.data.total, 2);
    assert.equal(listing.data.items.length, 1);
    const secondPage = await http('/evaluations?decision=PASS&page_size=1&page=2');
    assert.deepEqual(
      new Set([listing.data.items[0].job_id, secondPage.data.items[0].job_id]),
      new Set([id, lookedUp.data.job_id]),
    );
    assert.equal((await http('/evaluations?from=2099-01-01T00:00:00Z')).data.total, 0);

    const missing = await http('/jobs', 'POST', { input_type: 'shortus_script_id', shortus_script_id: randomUUID() });
    const missingJob = await settled(missing.data.job_id);
    assert.equal(missingJob.failure_code, 'shortus_not_found');
    assert.equal(missingJob.failure_detail.http_status, 404);
    assert.equal(JSON.stringify(missingJob).includes(fakeKey), false);
    assert.equal((await http('/jobs/' + missingJob.job_id + '/result')).data.error.code, 'job_failed');
    const [queued] = await db.query(
      "INSERT INTO evaluation_job(input_type,status,llm_provider,llm_model) VALUES ('script_json','collecting','codex','test') RETURNING id",
    );
    await app.close();
    app = undefined;

    process.env.CODEX_CLI_PATH = join(fixtureDir, 'cli-wait.cjs');
    await copyFile(join(__dirname, 'fixtures/cli-wait.cjs'), process.env.CODEX_CLI_PATH);
    await start('dev', { llmProviders: [new CodexProvider()] });
    const active = await http('/jobs', 'POST', { input_type: 'script_json', script: fixture, source: { body } });
    assert.equal(active.status, 202);
    for (let i = 0; i < 50 && !cliPids.length; i++) {
      cliPids = await readFile(pidsFile, 'utf8').then(JSON.parse, error => {
        if (error.code === 'ENOENT') return [];
        throw error;
      });
      if (!cliPids.length) await delay(100);
    }
    assert.equal(cliPids.length, 2);
    assert.deepEqual(await Promise.all(cliPids.map(living)), [true, true]);
    assert.equal((await http('/jobs/' + active.data.job_id)).data.status, 'judging');
    await app.close();
    app = undefined;
    assert.deepEqual(await Promise.all(cliPids.map(living)), [false, false]);
    cliPids = [];

    await start('default', { shortusKey: '' });
    assert.equal((await http('/jobs/' + queued.id)).data.failure_code, 'interrupted');
    const stopped = (await http('/jobs/' + active.data.job_id)).data;
    assert.deepEqual([stopped.status, stopped.failure_code, stopped.evaluation_id], ['failed', 'interrupted', null]);
    assert.equal(stopped.progress, null);
    const locked = await http('/health/integrations');
    assert.equal(locked.data.model_locked, true);
    assert.equal(locked.data.llm[0].default_model, 'gpt-6.2-sol');
    const next = await http('/jobs', 'POST', { input_type: 'script_json', script: { sections: [] }, source: { body } });
    assert.equal(next.status, 202);
    assert.equal((await settled(next.data.job_id)).status, 'done');
    const blank = (await http('/jobs/' + next.data.job_id + '/result')).data;
    assert.equal(blank.decision, 'REVISE');
    assert.equal(blank.checks.length, 14);
    assert.equal(blank.checks.find(check => check.check_id === 'C1').reason_code, 'structure_invalid');
    assert.deepEqual(blank.llm_calls, []);
    assert.deepEqual(blank.validation_scope, ['source_title_missing']);
    const blankText = await http('/jobs', 'POST', { input_type: 'script_json', script: { sections: [{ role: 'hook', text: '' }] } });
    assert.equal(blankText.status, 202);
    assert.equal((await settled(blankText.data.job_id)).status, 'done');
    const blankTextResult = (await http('/jobs/' + blankText.data.job_id + '/result')).data;
    assert.equal(blankTextResult.checks.find(check => check.check_id === 'C1').reason_code, 'structure_invalid');
    assert.deepEqual(blankTextResult.validation_scope, []);
    assert.equal((await http('/jobs/' + id + '/result')).data.checks.length, 2);
    assert.equal((await http('/jobs', 'POST', { input_type: 'source_text', source: { body } })).data.error.code, 'shortus_key_missing');
    assert.equal(createRequests.length, 1);
    assert.equal(llmExecutions, 3);

    const demos = new DemoRepository(db);
    const seed = await demos.export(next.data.job_id);
    assert.deepEqual(Object.keys(seed.script).sort(), ['generation_params', 'sections']);
    assert.equal(await demos.load(seed), false);
    await assert.rejects(demos.export(id), /예시 검사/);
    const imported = {
      ...seed, job: { ...seed.job, id: randomUUID() }, evaluation: { ...seed.evaluation, id: randomUUID() },
      llm_calls: [
        { call_type: 'L2', repetition: 3, attempt: 1, call_status: 'ok', latency_ms: 2, usage: null },
        { call_type: 'L2', attempt: 1, call_status: 'ok', latency_ms: 2, usage: null },
      ],
    };
    await assert.rejects(demos.load({ ...imported, evaluation: { ...imported.evaluation, decision: 'PASS' } }), /일치하지/);
    assert.equal((await http('/jobs/' + imported.job.id)).status, 404);
    assert.equal(await demos.load(imported), true);
    assert.equal(await demos.load(imported), false);
    assert.equal((await http('/jobs/' + imported.job.id)).data.is_demo, true);
    const demoResult = (await http('/jobs/' + imported.job.id + '/result')).data;
    assert.equal(demoResult.is_demo, true);
    assert.deepEqual(demoResult.validation_scope, ['source_title_missing']);
    assert.deepEqual(demoResult.llm_calls.map(call => call.repetition), [1, 3]);
    assert.equal(demoResult.checks.filter(check => check.usage === 'measurement').length, 6);
    assert.deepEqual((await http('/evaluations?demo=only')).data.items.map(item => item.job_id), [imported.job.id]);
    assert.equal((await http('/evaluations?demo=exclude')).data.items.some(item => item.job_id === imported.job.id), false);
    assert.equal(await demos.clear(), 1);
    assert.equal((await http('/jobs/' + imported.job.id)).status, 404);
    assert.equal((await http('/jobs/' + next.data.job_id)).data.is_demo, false);

    const seedDirectory = join(fixtureDir, 'seed');
    assert.match(await runDemoCommand(demos, seedDirectory, ['load']), /0건/);
    await mkdir(seedDirectory);
    const legacy = { ...imported, evaluation: { ...imported.evaluation } };
    delete legacy.evaluation.validation_scope;
    await writeFile(join(seedDirectory, 'fixture.json'), JSON.stringify(legacy));
    assert.match(await runDemoCommand(demos, seedDirectory, ['load']), /1건/);
    assert.match(await runDemoCommand(demos, seedDirectory, ['load']), /0건/);
    assert.equal((await http('/jobs/' + legacy.job.id + '/result')).data.validation_scope, null);
    assert.equal((await http('/evaluations?demo=only')).data.total, 1);
    assert.match(await runDemoCommand(demos, seedDirectory, ['clear']), /1건/);
  } finally {
    if (app) await app.close();
    for (const pid of cliPids) if (await living(pid)) process.kill(pid, 'SIGKILL');
    if (cliPath === undefined) delete process.env.CODEX_CLI_PATH;
    else process.env.CODEX_CLI_PATH = cliPath;
    await rm(fixtureDir, { recursive: true, force: true });
    await admin.query('DROP DATABASE ' + name);
    await admin.destroy();
  }
});
