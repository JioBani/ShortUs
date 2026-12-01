import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const categories = {
  gate: ['C1', 'C4', 'L2', 'L4', 'L8'],
  diagnostic: ['C3', 'L5', 'L9'],
  measurement: ['C5', 'C6', 'C7', 'C8', 'C9', 'C13'],
};
const scopeCodes = ['model_not_validated', 'source_title_missing'];

export function verifyResult(result) {
  for (const [usage, ids] of Object.entries(categories)) {
    const checks = result.checks.filter(check => check.usage === usage);
    assert.deepEqual(checks.map(check => check.check_id).sort(), [...ids].sort());
  }
  const checksById = new Map(result.checks.map(check => [check.check_id, check]));
  assert.equal(checksById.size, 14);
  assert.equal(result.checks.length, 14);
  assert.ok(result.reason_codes.length > 0);
  for (const id of result.gate_check_ids) {
    assert.equal(checksById.get(id)?.usage, 'gate');
  }
  assert.ok(result.validation_scope === null ||
    (Array.isArray(result.validation_scope) && result.validation_scope.every(code => scopeCodes.includes(code))));
  for (const check of result.checks) {
    assert.ok(check.check_name?.trim(), check.check_id);
    assert.ok(Array.isArray(check.evidence), check.check_id);
    if (check.usage === 'measurement') assert.ok(!['violation', 'unresolved'].includes(check.status), check.check_id);
    for (const evidence of check.evidence) {
      if (evidence.kind === 'source') {
        assert.ok(result.source && evidence.quote?.trim() && evidence.section === null, check.check_id);
      } else {
        assert.equal(evidence.kind, 'script');
        assert.ok(result.script.sections.some(section => section.index === evidence.section), check.check_id);
      }
    }
  }
  const calls = new Set();
  for (const call of result.llm_calls) {
    assert.ok(call.call_type && !call.call_type.includes(':'));
    assert.ok([1, 2, 3].includes(call.repetition));
    assert.ok(Number.isInteger(call.attempt) && call.attempt >= 1);
    const key = JSON.stringify([call.call_type, call.repetition, call.attempt]);
    assert.ok(!calls.has(key), 'duplicated call record');
    calls.add(key);
  }
}

async function run() {
  assert.ok(process.env.QA_API_URL, 'Set QA_API_URL to the loopback /api address.');
  const server = new URL(process.env.QA_API_URL);
  assert.equal(server.protocol, 'http:');
  assert.ok(['127.0.0.1', 'localhost'].includes(server.hostname));
  assert.equal(server.pathname, '/api');
  assert.ok(!server.username && !server.password && !server.search && !server.hash);
  const load = async name => JSON.parse(await readFile(new URL('./fixtures/news-brief/' + name, import.meta.url), 'utf8'));
  const [source, script] = await Promise.all([load('source.json'), load('script.json')]);
  const input = { input_type:'script_json', source, script, llm_provider:process.env.QA_LLM_PROVIDER ?? 'codex' };
  const request = async (path, { expected = 200, ...options } = {}) => {
    const response = await fetch(server.href + path, { ...options, redirect:'error', signal:AbortSignal.timeout(15_000) });
    const body = await response.json();
    assert.equal(response.status, expected, path + ' (' + (body.error?.code ?? response.status) + ')');
    return body;
  };
  const started = await request('/jobs', {
    expected:202, method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(input),
  });
  assert.match(started.job_id, /^[0-9a-f-]{36}$/u);
  assert.equal(started.status, 'queued');
  const jobPath = '/jobs/' + started.job_id;
  console.log(JSON.stringify({ job_id:started.job_id, status:started.status }));
  const deadline = Date.now() + 20 * 60_000;
  let status;
  do {
    await wait(3000);
    status = await request(jobPath);
    assert.equal(status.job_id, started.job_id);
    assert.notEqual(status.status, 'failed', status.failure_code ?? 'job failed');
  } while (status.status !== 'done' && Date.now() < deadline);
  assert.equal(status.status, 'done', 'job did not complete within 20 minutes');
  const result = await request(jobPath + '/result');
  assert.equal(result.job_id, started.job_id);
  assert.equal(result.evaluation_id, status.evaluation_id);
  assert.equal(result.source.body, source.body);
  assert.equal(result.source.title, source.title);
  assert.deepEqual(result.script.sections.map(({role,text}) => ({role,text})),
    script.sections.map(({role,text}) => ({role,text})));
  assert.equal(result.llm.provider, input.llm_provider);
  verifyResult(result);
  console.log(JSON.stringify({
    job_id:result.job_id, decision:result.decision, reason_codes:result.reason_codes,
    gate_check_ids:result.gate_check_ids, validation_scope:result.validation_scope,
    checks:result.checks.map(({check_id,usage,status,summary,reason_code,evidence}) =>
      ({check_id,usage,status,summary,reason_code,evidence})),
    llm_calls:result.llm_calls.map(({call_type,repetition,attempt,call_status}) =>
      ({call_type,repetition,attempt,call_status})),
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();
