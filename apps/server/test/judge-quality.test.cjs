const assert = require('node:assert/strict');
const { join } = require('node:path');
const test = require('node:test');
const { checks } = require('../dist/judge/check-list');
const { JudgeService } = require('../dist/judge/judge.service');
const { loadPolicy } = require('../dist/judge/policy');
const { measureSentences } = require('../dist/judge/shared/read-syllables');

const policy = loadPolicy(join(__dirname, '../config/policy.json'), checks);
const options = { jobId: 'test', provider: 'codex', model: 'gpt-6.2-sol' };
const source = { title: '모의 원문', body: '자료에는 [원문 표시]가 있다.', sourceType: 'other' };
const base = {
  sections: Array.from({ length: 4 }, () => ({ role: 'point', text: '이것은 충분한 문장입니다.' })),
  narration_sec: 35, narration_max_sec: 35,
};
const judgeInput = (raw = base, original = source) => ({
  source: original, targetSec: 35,
  script: { sections: raw.sections.map((section, i) => ({ ...section, index: i + 1 })), raw },
});
const defaultPort = { async run() { assert.fail('Unexpected LLM request'); } };
const makeJudge = (ids, llm = defaultPort) => new JudgeService({
  ...policy,
  content: { ...policy.content, usage: Object.fromEntries(ids.map(id => [id, policy.content.usage[id]])) },
}, checks, llm, 'test');

const originalCases = [
  ['C1', 'pass', s => { s.sections[0].text = '가나다라마'; }],
  ['C1', 'pass', s => { s.sections[0].text = '가'.repeat(300); }],
  ['C1', 'pass', s => { s.sections.pop(); }],
  ['C1', 'violation', s => { s.sections[0].role = 'invalid'; }],
  ['C1', 'violation', s => { s.sections[0].text = ''; }],
  ['C1', 'violation', s => { s.sections[0].text = '가나다라'; }],
  ['C1', 'violation', s => { s.sections[0].text = '가'.repeat(301); }],
  ['C3', 'pass', s => { s.narration_sec = 34.99; }],
  ['C3', 'pass', () => {}],
  ['C3', 'violation', s => { s.narration_sec = 35.01; }],
  ['C3', 'not_measured', s => { delete s.narration_sec; }],
  ['C4', 'pass', () => {}],
  ['C4', 'pass', s => { s.sections[0].text = '자료에는 [원문 표시]가 있다.'; }],
  ['C4', 'violation', s => { s.sections[0].text = '[장면 전환] 뒤에 내용을 읽습니다.'; }],
  ['C4', 'violation', s => { s.sections[0].text = '{placeholder} 자리 표시자입니다.'; }],
  ['C4', 'violation', s => { s.sections[0].text = '**강조 구문**이 포함되어 있습니다.'; }],
  ['C4', 'violation', s => { s.sections[0].text = '주소는 https://example.test 입니다.'; }],
];

for (const [i, [item, expected, change]] of originalCases.entries()) {
  test(`${item} real60 규격 ${i + 1}`, async () => {
    const script = structuredClone(base);
    change(script);
    const { rows } = await makeJudge([item]).judge(judgeInput(script), options);
    assert.equal(rows[0].status, expected);
  });
}

for (const [sectionCount, expected] of [[0, 'violation'], [1, 'pass'], [41, 'pass']]) {
  test(`C1 섹션 ${sectionCount}개는 ${expected}`, async () => {
    const raw = { sections: Array.from({ length: sectionCount }, () => ({ ...base.sections[0] })) };
    const { rows } = await makeJudge(['C1']).judge(judgeInput(raw), options);
    assert.equal(rows[0].status, expected);
  });
}

test('C3 요약의 시간은 소수 첫째 자리까지 표시한다', async () => {
  const raw = { ...base, narration_sec: 15.428571428571429 };
  const { rows } = await makeJudge(['C3']).judge(judgeInput(raw), options);
  assert.equal(rows[0].reasonCode, 'formula_mismatch');
  assert.match(rows[0].summary, /예상 15\.4초, 계산 \d+\.\d초/);
  assert.equal(rows[0].value.reported_sec, 15.43);
});

const success = (status, fields = {}) => ({ ok: true, output: { status, script_quotes: [], source_quotes: [], reason: '', ...fields } });
const failed = { ok: false, callStatus: 'process_error' };

test('진행률은 실행할 LLM 검사만 계획하고 재시도는 한 회차로 센다', async () => {
  const events = [];
  const judge = makeJudge(['C1', 'L2', 'L5'], { async run(request) {
    assert.equal(events[0].type, 'plan');
    const attempts = request.repetition === 2 ? [1] : [1, 2];
    for (const attempt of attempts) {
      request.onAttempt({ phase: 'started', attempt });
      request.onAttempt({ phase: 'finished', attempt });
    }
    return request.repetition === 3 ? failed : success('pass');
  } });
  const judgement = await judge.judge(judgeInput(base, null), options, event => {
    events.push(event);
    if (event.type === 'attempt_started') throw new Error('observer failure');
  });
  assert.deepEqual(events[0], {
    type: 'plan',
    checks: [{ checkId: 'L5', checkName: '훅의 기대 회수', totalRounds: 3 }],
  });
  assert.equal(events.filter(event => event.type === 'plan').length, 1);
  assert.deepEqual(events.filter(event => event.repetition === 1).map(({ type, attempt }) => [type, attempt]), [
    ['attempt_started', 1], ['attempt_finished', 1],
    ['attempt_started', 2], ['attempt_finished', 2], ['round_finished', undefined],
  ]);
  assert.deepEqual(events.filter(event => event.type === 'round_finished').map(({ repetition, ok }) => [repetition, ok]),
    [[1, true], [2, true], [3, false]]);
  assert.equal(judgement.rows.find(row => row.checkId === 'L5').status, 'pass');
});

test('빈 대본의 LLM 진행 계획에는 회차가 없다', async () => {
  const events = [];
  await makeJudge(['C1', 'L2', 'L4']).judge(judgeInput({ sections: [] }), options, event => events.push(event));
  assert.deepEqual(events, [{ type: 'plan', checks: [] }]);
});

test('검사 실행 실패는 실패 종류와 새 판정 요청 방법을 요약에 표시한다', async () => {
  for (const [callStatus, expected] of [
    ['timeout', /시간 초과/],
    ['parse_error', /JSON으로 읽을 수 없었습니다/],
    ['schema_error', /필요한 형식과 일치하지 않았습니다/],
    ['process_error', /로그인 상태와 사용 한도를 확인하세요/],
  ]) {
    const judge = makeJudge(['L2'], { async run() { return { ok: false, callStatus }; } });
    const { decision, reasonCodes, rows } = await judge.judge(judgeInput(), options);
    assert.equal(decision, 'REVIEW');
    assert.deepEqual(reasonCodes, ['gate_execution_failed']);
    assert.equal(rows[0].status, 'execution_failed');
    assert.equal(rows[0].reasonCode, 'llm_call_failed');
    assert.match(rows[0].summary, expected);
    assert.match(rows[0].summary, /새 판정을 요청하세요\.$/);
  }
});

for (const [results, status, code] of [
  [[failed, success('pass'), success('pass')], 'pass', null],
  [[failed, success('pass'), failed], 'execution_failed', 'llm_call_failed'],
  [[failed, success('pass'), success('not_applicable')], 'unresolved', 'no_majority'],
]) {
  test(`다수결에서 실행 실패가 포함될 때 ${status}`, async () => {
    const called = [];
    const judge = makeJudge(['L8'], { async run({ callId, repetition }) {
      called.push([callId, repetition]);
      return results[repetition - 1];
    } });
    const { rows } = await judge.judge(judgeInput(), options);
    assert.deepEqual(called, [['L8', 1], ['L8', 2], ['L8', 3]]);
    assert.equal(rows[0].status, status);
    assert.equal(rows[0].reasonCode, code);
    assert.deepEqual(rows[0].value.votes, results.map(result => result.output?.status ?? 'execution_failed'));
  });
}

test('무제목 원문은 본문만 비교하고 Claude 모델은 정책의 값을 쓴다', async () => {
  const calls = [];
  const judge = makeJudge(['L2'], { async run(request) {
    calls.push(request);
    return success('violation', {
      script_quotes: ['충분한 문장입니다.'], source_quotes: ['자료에는 [원문 표시]가 있다.'], reason: '수치가 다릅니다.',
    });
  } });
  const input = judgeInput(base, { ...source, title: null });
  const result = await judge.judge(input, { ...options, provider: 'claude-code', model: 'ignored' });
  assert.equal(result.rows[0].status, 'violation');
  assert.deepEqual(result.validationScope, ['model_not_validated', 'source_title_missing']);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.model === 'sonnet' && call.effort === 'low'
    && call.prompt.includes('\n원문\n본문:\n') && !call.prompt.includes('제목:')));
});

test('대본 전체가 비면 구조 위반을 내고 LLM 검사를 건너뛴다', async () => {
  const { decision, rows } = await makeJudge(['C1', 'L2', 'L4', 'L5', 'L8', 'L9'])
    .judge(judgeInput({ sections: [{ role: 'hook', text: ' ' }] }), options);
  assert.equal(decision, 'REVISE');
  assert.ok(rows.slice(1).every(row => row.status === 'not_applicable' && row.reasonCode === 'script_empty'));
});

test('값 표시의 결과는 결정에 영향이 없고 gate에 배정할 수 없다', async () => {
  const { decision, rows } = await makeJudge(['C1', 'C5', 'C6', 'C9']).judge(judgeInput(), options);
  assert.equal(decision, 'PASS');
  assert.ok(rows.slice(1).every(row => row.usage === 'measurement' && row.status === 'pass' && row.value));
  assert.throws(() => new JudgeService({
    ...policy, content: { ...policy.content, usage: { C6: 'gate' } },
  }, checks, defaultPort, 'test'), /Invalid measurement usage/);
});

test('읽기형 음절은 날짜·시각·수를 읽는 말로 세고 영문 독음을 기록한다', () => {
  const phrases = [
    ['12,480', '만이천사백팔십'], ['3개', '세개'], ['21명', '스물한명'], ['15%', '십오퍼센트'],
    ['7월 31일', '칠월삼십일일'], ['5시 10분', '다섯시십분'], ['NFC', '엔에프씨'],
    ['Project', '프로젝트코드말'],
  ];
  const sections = phrases.map(([text], i) => ({ index: i + 1, text, role: 'point' }));
  const result = measureSentences(sections);
  assert.deepEqual(result.sentences.map(s => s.syllables), phrases.map(([, text]) => text.length));
  assert.deepEqual(result.unresolved_readings, [{ span: 'Project', section: 8 }]);
});
