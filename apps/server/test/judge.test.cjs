const assert = require('node:assert/strict');
const { test } = require('node:test');
const { decide } = require('../dist/judge/decide');
const { devChecks } = require('../dist/judge/dev-check-list');
const { JudgeService } = require('../dist/judge/judge.service');
const { CodeCheck } = require('../dist/judge/checks/code-check');
const { LlmCheck } = require('../dist/judge/checks/llm-check');
const { CheckContext } = require('../dist/judge/check-context');
const { LlmService } = require('../dist/llm/llm.service');
const { lazyResource } = require('../dist/judge/shared/resources');

const input = {
  source: { title: null, sourceType: 'other', body: '새봄도서관이 주말에 무료 수리 교실을 엽니다.' },
  script: { sections: [{ index: 1, role: 'hook', text: '새봄도서관에서 주말에 무료 수리 교실을 열어요.' }], raw: { private_field: 'raw-only' } },
  targetSec: 35,
};
const options = { jobId: 'job-1', provider: 'codex', model: 'gpt-6.2-sol' };
const policy = {
  id: 'policy-hash',
  content: {
    label: 'test', usage: { example_code: 'gate', example_llm: 'gate' },
    params: { checks: { example_code: { token: '[테스트]' } }, calls: {} },
    llm: { provider: 'codex', model: 'gpt-6.2-sol', effort: 'low', timeout_ms: 1000 },
  },
};
const response = { result: 'supported', section: 1, source_quote: input.source.body, reason: '원문에서 확인됩니다.' };

test('decision prioritizes gate violations and keeps diagnostics out', () => {
  const gate = status => ({ usage: 'gate', status });
  assert.deepEqual(decide([]), { decision: 'REVIEW', reasonCodes: ['no_gate_passed'] });
  assert.deepEqual(decide([gate('not_applicable')]), { decision: 'REVIEW', reasonCodes: ['no_gate_passed'] });
  assert.deepEqual(decide([gate('pass'), { usage: 'diagnostic', status: 'violation' }]),
    { decision: 'PASS', reasonCodes: ['all_gates_passed'] });
  assert.deepEqual(decide([gate('unresolved'), gate('execution_failed'), gate('not_measured')]),
    { decision: 'REVIEW', reasonCodes: ['gate_unresolved', 'gate_not_measured', 'gate_execution_failed'] });
  assert.deepEqual(decide([gate('unresolved'), gate('violation')]), { decision: 'REVISE', reasonCodes: ['gate_violation'] });
});

test('example checks are configurable and validate evidence', async () => {
  const seen = [];
  let output = response;
  const llm = { run: async request => { seen.push(request); return { ok: true, output }; } };
  const judge = new JudgeService(policy, devChecks, llm, 'test');
  const success = await judge.judge(input, options);
  assert.equal(success.decision, 'PASS');
  assert.equal(success.rows[1].evidence[1].quote, input.source.body);
  assert.equal(seen[0].prompt.includes('raw-only'), false);
  assert.equal(seen[0].prompt.includes('targetSec'), false);

  output = { ...response, source_quote: '새봄도서관이 주말에, 무료 수리 교실을 엽니다' };
  assert.equal((await judge.judge(input, options)).rows[1].status, 'pass');
  output = { ...response, source_quote: '존재하지 않는 근거' };
  assert.equal((await judge.judge(input, options)).rows[1].reasonCode, 'evidence_not_found');
  output = { ...response, result: 'unsupported', source_quote: null };
  assert.equal((await judge.judge(input, options)).decision, 'REVISE');
  output = { ...response, result: 'unclear', source_quote: null };
  assert.equal((await judge.judge(input, options)).rows[1].reasonCode, 'example_unclear');

  const noSource = await judge.judge({ ...input, source: null }, options);
  assert.equal(noSource.rows[1].reasonCode, 'source_missing');
  assert.equal(seen.length, 5);
});

test('check registration supports addition, same-ID replacement, and removal via policy', async () => {
  class Sample extends CodeCheck {
    constructor(id, status) {
      super();
      this.id = id;
      this.name = id;
      this.status = status;
      this.reasonCodes = [];
    }
    parseParams() {}
    inspect() {
      return { status: this.status, provenance: 'code', reasonCode: null, summary: null, evidence: [], value: null };
    }
  }
  const llm = { run: async () => { throw new Error('unexpected LLM execution'); } };
  const version = usage => ({ ...policy, content: { ...policy.content, usage } });
  const initial = new JudgeService(version({ a: 'gate' }), [new Sample('a', 'pass')], llm, 'test');
  const added = new JudgeService(version({ a: 'gate', b: 'gate' }),
    [new Sample('a', 'pass'), new Sample('b', 'violation')], llm, 'test');
  const replaced = new JudgeService(version({ a: 'gate', b: 'gate' }),
    [new Sample('a', 'pass'), new Sample('b', 'pass')], llm, 'test');
  const disabled = new JudgeService(version({ a: 'gate' }),
    [new Sample('a', 'pass'), new Sample('b', 'violation')], llm, 'test');
  assert.deepEqual(await Promise.all([initial, added, replaced, disabled].map(async judge =>
    (await judge.judge(input, options)).decision)), ['PASS', 'REVISE', 'PASS', 'PASS']);
  assert.throws(() => new JudgeService(version({ missing: 'gate' }), [], llm, 'test'), /Unknown policy check/);
});

test('concurrent checks share a call only inside a judgement', async () => {
  const calls = devChecks.find(check => check.id === 'example_llm').calls;
  let invocations = 0;
  class AnotherCheck extends LlmCheck {
    id = 'another';
    name = 'another';
    reasonCodes = [];
    calls = calls;
    parseParams() {}
    interpret() { return { status: 'pass', provenance: 'model', evidence: [], reasonCode: null, value: null, summary: null }; }
  }
  const selection = { ...policy, content: { ...policy.content, usage: { example_llm: 'gate', another: 'diagnostic' } } };
  const llm = { run: async () => { invocations++; return { ok: true, output: response }; } };
  const judge = new JudgeService(selection, [...devChecks, new AnotherCheck()], llm, 'test');
  await judge.judge(input, options);
  assert.equal(invocations, 1);
  await judge.judge(input, { ...options, jobId: 'job-2' });
  assert.equal(invocations, 2);
});

test('declared predecessor runs first and missing or failed output stays out of the next request', async () => {
  const first = { id: 'first', inputs: ['source'], after: [], schema: {}, buildPrompt: visible => JSON.stringify(visible) };
  const last = { id: 'last', inputs: ['targetSec'], after: [first], schema: {}, buildPrompt: visible => JSON.stringify(visible) };
  const sent = [];
  const llm = { run: async request => {
    sent.push(request);
    return request.callId === 'first' ? { ok: false, callStatus: 'timeout' } : { ok: true, output: 'last' };
  } };
  const emptyParams = { checks: new Map(), calls: new Map([['last', {}]]) };
  assert.equal(await new CheckContext(input, policy.content.llm, emptyParams, options, llm).callLlm(last), 'last');
  assert.deepEqual(sent.map(request => request.callId), ['first', 'last']);
  assert.deepEqual(JSON.parse(sent[1].prompt), { targetSec: 35, outputs: {}, params: {} });
  sent.length = 0;
  await new CheckContext({ ...input, source: null }, policy.content.llm, emptyParams, options, llm).callLlm(last);
  assert.deepEqual(sent.map(request => request.callId), ['last']);
});

test('validates model output and records each retry', async () => {
  const attempts = [];
  const provider = {
    id: 'codex',
    async execute() {
      return { text: 'raw', usage: null, callStatus: 'ok', parsed: attempts.length ? response : { result: 'unknown' } };
    },
  };
  const service = new LlmService([provider], { append: async (_, record) => attempts.push(record) });
  const [call] = devChecks.find(check => check.id === 'example_llm').calls;
  const result = await service.run({ ...options, callId: call.id, prompt: 'prompt', schema: call.schema });
  assert.deepEqual(result, { ok: true, output: response });
  assert.deepEqual(attempts.map(record => [record.attempt, record.status]), [[1, 'schema_error'], [2, 'ok']]);
  assert.equal(attempts[0].parsed, null);
  assert.equal(attempts[1].rawOutput, 'raw');
});

test('a failed call does not finish its judgement before sibling calls are recorded', async () => {
  const { setTimeout: delay } = require('node:timers/promises');
  const recorded = [];
  const calls = ['failed', 'sibling'].map(id => ({
    id, inputs: [], after: [], files: [], schema: {}, parseParams() {}, buildPrompt: () => 'test',
  }));
  class MultiCallCheck extends LlmCheck {
    id = 'multiple';
    name = 'multiple';
    reasonCodes = [];
    calls = calls;
    parseParams() {}
    interpret() { assert.fail('interpret should not be called'); }
  }
  const llm = { run: async ({ callId }) => {
    if (callId === 'failed') return { ok: false, callStatus: 'timeout' };
    await delay(30);
    recorded.push(callId);
    return { ok: true, output: {} };
  } };
  const selection = { ...policy, content: { ...policy.content, usage: { multiple: 'gate' } } };
  const judge = new JudgeService(selection, [new MultiCallCheck()], llm, 'test');
  const judgement = await judge.judge(input, options);
  assert.deepEqual(judgement.reasonCodes, ['gate_execution_failed']);
  assert.deepEqual(recorded, ['sibling']);
});

test('invalid enabled check and call parameters fail policy startup', () => {
  const llm = { run: async () => assert.fail('unexpected LLM execution') };
  const invalidCheck = { ...policy, content: { ...policy.content, params: { checks: {}, calls: {} } } };
  const invalidCall = { ...policy, content: {
    ...policy.content, params: { ...policy.content.params, calls: { example_call: { unknown: true } } },
  } };
  assert.throws(() => new JudgeService(invalidCheck, devChecks, llm, 'test'), /params.checks.example_code/);
  assert.throws(() => new JudgeService(invalidCall, devChecks, llm, 'test'), /params.calls.example_call/);
});

test('code and LLM checks report missing lazy resources without calling a model', async () => {
  const missing = lazyResource('absent-test-resource', () => assert.fail('resource fixture should be absent'));
  class MissingCode extends CodeCheck {
    id = 'missing_code';
    name = 'missing code';
    reasonCodes = [];
    parseParams() {}
    async inspect() { await missing(); }
  }
  class MissingLlm extends LlmCheck {
    id = 'missing_llm';
    name = 'missing llm';
    reasonCodes = [];
    calls = [{ id: 'missing_call', inputs: [], after: [], files: [], schema: {},
      parseParams() {}, async buildPrompt() { await missing(); } }];
    parseParams() {}
    interpret() { assert.fail('unexpected interpretation'); }
  }
  const selection = { ...policy, content: { ...policy.content, usage: { missing_code: 'gate', missing_llm: 'gate' } } };
  const llm = { run: async () => assert.fail('unexpected LLM execution') };
  const judge = new JudgeService(selection, [new MissingCode(), new MissingLlm()], llm, 'test');
  const result = await judge.judge(input, options);
  assert.deepEqual(result.rows.map(row => [row.status, row.reasonCode]), [
    ['not_measured', 'resource_missing'], ['not_measured', 'resource_missing'],
  ]);
});

test('preflight excludes unavailable LLM checks before publishing the plan', async () => {
  const call = { id: 'shared', inputs: [], after: [], files: [], schema: {},
    parseParams() {}, buildPrompt() { return 'test'; } };
  class TestCheck extends LlmCheck {
    reasonCodes = [];
    calls = [call];
    constructor(id, prepare) {
      super();
      this.id = this.name = id;
      this.prepare = prepare;
    }
    parseParams() {}
    interpret() { return { status: 'pass', reasonCode: null, provenance: 'model', summary: null, value: null, evidence: [] }; }
  }
  const unavailable = lazyResource('absent-test-resource', () => assert.fail('resource fixture should be absent'));
  const selection = { ...policy, content: { ...policy.content, usage: { missing: 'diagnostic', broken: 'diagnostic', ready: 'gate' } } };
  const events = [];
  let executions = 0;
  const judge = new JudgeService(selection, [
    new TestCheck('missing', unavailable),
    new TestCheck('broken', () => { throw new Error('broken preflight'); }),
    new TestCheck('ready', () => {}),
  ], { async run() { executions++; return { ok: true, output: {} }; } }, 'test');
  const result = await judge.judge(input, options, event => events.push(event));
  assert.equal(executions, 1);
  assert.equal(result.decision, 'PASS');
  assert.deepEqual(result.rows.map(row => row.reasonCode), ['resource_missing', 'check_error', null]);
  assert.deepEqual(events, [
    { type: 'plan', checks: [{ checkId: 'ready', checkName: 'ready', totalRounds: 1 }] },
    { type: 'round_finished', checkId: 'ready', repetition: 1, ok: true },
  ]);
});
