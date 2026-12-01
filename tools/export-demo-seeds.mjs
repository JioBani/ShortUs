import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const policyPath = 'apps/server/config/policy.json';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const sensitive = /(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b01[016789][ .-]?\d{3,4}[ .-]?\d{4}\b|\b\d{6}[ -]?\d{7}\b|(?:\bsk-(?:proj-|ant-)|Bearer\s+)[\w-]{16,}/i;

function localApi() {
  const url = new URL(process.env.DEMO_SOURCE_API ?? 'http://127.0.0.1:4310/api');
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.pathname !== '/api' ||
      url.username || url.password || url.search || url.hash) {
    throw new Error('DEMO_SOURCE_API must be a loopback HTTP URL ending in /api.');
  }
  return url.href;
}

function publicPolicies() {
  const git = (...args) => execFileSync('git', args, { cwd: project });
  const versions = git('log', '--format=%H', '--', policyPath).toString().trim().split(/\s+/);
  return new Map(versions.map(commit => {
    const bytes = git('show', `${commit}:${policyPath}`);
    return [createHash('sha256').update(bytes).digest('hex'), JSON.parse(bytes)];
  }));
}

async function get(api, path) {
  const response = await fetch(api + path, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`GET ${path} returned HTTP ${response.status}.`);
  return response.json();
}

function seedFromApi(id, job, result, policies) {
  if (job.job_id !== id || result.job_id !== id || job.evaluation_id !== result.evaluation_id ||
      job.status !== 'done' || job.is_demo || result.is_demo) {
    throw new Error(`${id}: expected a completed, real evaluation.`);
  }
  const versions = result.versions;
  const content = policies.get(versions.policy_version_id);
  if (content?.label !== versions.policy_label) {
    throw new Error(`${id}: no exact policy match in the repository history.`);
  }
  const expectedUsage = Object.entries(content.usage);
  if (expectedUsage.length !== 14 || result.checks.length !== 14 ||
      expectedUsage.some(([id, usage]) => !result.checks.some(check => check.check_id === id && check.usage === usage))) {
    throw new Error(`${id}: expected the complete 14-check judgement.`);
  }

  const source = result.source && {
    title: result.source.title, body: result.source.body, source_type: result.source.source_type,
  };
  const sections = result.script.sections.map(({ index, role, text }) => ({ index, role, text }));
  const checks = result.checks.map(({ check_id, check_name, usage, status, provenance, reason_code, summary, evidence, value }) => ({
    check_id, check_name, usage, status, provenance, reason_code, summary, evidence, value,
  }));
  if (sensitive.test(JSON.stringify({ source, sections, checks }))) {
    throw new Error(`${id}: text contains a URL or possible personal information. Review the case before exporting.`);
  }

  return {
    format: 1,
    job: {
      id, input_type: job.input_type, llm_provider: result.llm.provider,
      llm_model: result.llm.model, created_at: job.created_at,
    },
    source,
    script: { sections, generation_params: null },
    policy: { id: versions.policy_version_id, label: versions.policy_label, content },
    evaluation: {
      id: result.evaluation_id, decision: result.decision, reason_codes: result.reason_codes,
      validation_scope: result.validation_scope, prompt_version: versions.prompt_version,
      judge_version: versions.judge_version, created_at: result.created_at,
    },
    checks,
    llm_calls: result.llm_calls.map(({ call_type, repetition, attempt, call_status, latency_ms, usage }) => ({
      call_type, repetition, attempt, call_status, latency_ms, usage,
    })),
  };
}

async function main() {
  const [output, ...ids] = process.argv.slice(2);
  if (!output || !ids.length || ids.some(id => !uuid.test(id)) || new Set(ids).size !== ids.length) {
    throw new Error('Usage: node tools/export-demo-seeds.mjs <new-output-directory> <reviewed-job-uuid> [...]');
  }
  const api = localApi();
  const policies = publicPolicies();
  const seeds = [];
  for (const id of ids) {
    const path = '/jobs/' + id;
    const [job, result] = await Promise.all([get(api, path), get(api, path + '/result')]);
    seeds.push(seedFromApi(id, job, result, policies));
  }

  const directory = resolve(output);
  await mkdir(directory);
  for (const seed of seeds) {
    await writeFile(resolve(directory, seed.job.id + '.json'), JSON.stringify(seed, null, 2) + '\n', { flag: 'wx' });
    console.log([seed.job.id, seed.evaluation.decision, seed.job.llm_provider, seed.policy.label].join(' '));
  }
}

await main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
