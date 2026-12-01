// Opt-in replay against the locally retained official score run. It never starts a CLI.
const { readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const Ajv = require('ajv');
const { checks } = require('../dist/judge/check-list');
const { JudgeService } = require('../dist/judge/judge.service');
const { loadPolicy } = require('../dist/judge/policy');

const root = resolve(process.argv[2] ?? join(__dirname, '../../../research/evaluation/validation/real60'));
const read = path => JSON.parse(readFileSync(join(root, path), 'utf8'));
const text = path => readFileSync(join(root, path), 'utf8');
const options = { jobId: 'replay', provider: 'codex', model: 'gpt-6.2-sol' };
const originalSystem = text('judge/contract/prompt-system.txt');
const v2System = text('v2.mjs').match(/const system='([^']+)';/)[1];

function decodeRaw(path, attempt) {
  const suffix = attempt ? '.retry.raw.json' : '.raw.json';
  const events = text(path + suffix).trim().split(/\r?\n/).map(line => {
    try { return JSON.parse(line); } catch { return null; }
  });
  const last = events.findLast(event => event?.type === 'item.completed' && event.item?.type === 'agent_message');
  try { return JSON.parse(last.item.text); } catch { return null; }
}

async function replay() {
  const { sources, cases } = read('cases/score.json');
  const sourcesById = new Map(sources.map(source => [source.id, source]));
  const casesById = new Map(cases.map(fixture => [fixture.id, fixture]));
  const official = read('out/score/official-summary.json');
  const policy = loadPolicy(join(__dirname, '../config/policy.json'), checks);
  const ajv = new Ajv({ strict: true });
  const discrepancies = [];
  const report = {};
  for (const id of ['L2', 'L4', 'L5', 'L8', 'L9']) {
    const v1 = id === 'L4';
    const groups = Object.values(official.items[id][v1 ? 'v1' : 'v2'].groups).flat();
    const stat = report[id] = { cases: 0, officialVotes: 0, roundStatuses: 0, prompts: 0, schema: 0, raw: 0 };
    let active;
    const service = new JudgeService({
      ...policy, content: { ...policy.content, usage: { [id]: policy.content.usage[id] } },
    }, checks, {
      async run(request) {
        const rep = request.repetition;
        const prefix = v1 ? `out/score/scripts/${active.id}/rep${rep}/call3` : `out/score/v2/${id}/${active.id}/rep${rep}/v2`;
        const expected = (v1 ? originalSystem : v2System) + '\n\n' + text(prefix + '.prompt.txt');
        const call = read(prefix + '.json');
        const raw = call.data === null ? null : decodeRaw(prefix, call.attempt);
        for (const [ok, statKey] of [
          [request.prompt === expected, 'prompts'],
          [JSON.stringify(raw) === JSON.stringify(call.data), 'raw'],
          [raw === null || ajv.compile(request.schema)(raw), 'schema'],
        ]) {
          if (ok) stat[statKey]++;
          else discrepancies.push({ item: id, case: active.id, repetition: rep, check: statKey });
        }
        return raw && ajv.compile(request.schema)(raw) ? { ok: true, output: raw } : { ok: false, callStatus: 'schema_error' };
      },
    }, 'replay');
    for (active of groups) {
      const fixture = casesById.get(active.id);
      const { title, body, target_sec } = sourcesById.get(fixture.source_id);
      const row = (await service.judge({
        source: { title, body, sourceType: 'other' },
        script: { raw: fixture.script, sections: fixture.script.sections.map((s, index) => ({ ...s, index: index + 1 })) },
        targetSec: target_sec,
      }, options)).rows[0];
      stat.cases++;
      const vote = row.reasonCode === 'no_majority' ? 'no_majority' : row.status;
      if (vote === active.vote) stat.officialVotes++;
      else discrepancies.push({ item: id, case: active.id, check: 'vote', expected: active.vote, actual: vote });
      for (const [index, expected] of active.states.entries()) {
        const actual = row.value?.votes?.[index];
        if (actual === expected) stat.roundStatuses++;
        else discrepancies.push({ item: id, case: active.id, repetition: index + 1, check: 'round', expected, actual });
      }
    }
  }
  console.log(JSON.stringify({ report, discrepancies }, null, 2));
  if (discrepancies.length) process.exitCode = 1;
}

replay().catch(error => {
  // A JSON parsing error can include source text, so report filesystem codes only.
  console.error('Unable to complete local replay.', error.code ?? error.name);
  process.exitCode = 1;
});
