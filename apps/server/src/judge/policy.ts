import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import type { Check, CheckUsage } from '@shortus/contract';
import type { CheckContext } from './check-context';
import { LlmCheck } from './checks/llm-check';
import { MeasurementCheck } from './checks/measurement-check';
import type { LlmCall } from './calls/llm-call';

export interface Policy {
  label: string;
  usage: Record<string, CheckUsage>;
  params: { checks: Record<string, unknown>; calls: Record<string, unknown> };
  llm: {
    provider: string;
    model: string;
    effort: string;
    timeout_ms: number;
    provider_models?: Record<string, string>;
    repeats?: 1 | 3;
    validated?: { provider: string; model: string; effort: string; timeout_ms?: number };
  };
}

export interface PolicyVersion {
  id: string;
  content: Policy;
}

export interface CompiledParameters {
  checks: ReadonlyMap<string, unknown>;
  calls: ReadonlyMap<string, unknown>;
}

const map = { type: 'object' };
const policyValidator = new Ajv().compile({
  type: 'object',
  required: ['label', 'usage', 'params', 'llm'],
  additionalProperties: false,
  properties: {
    label: { type: 'string', minLength: 1, maxLength: 40 },
    usage: { ...map, additionalProperties: { enum: ['gate', 'diagnostic', 'measurement'] } },
    params: { ...map, required: ['checks', 'calls'], properties: { checks: map, calls: map } },
    llm: {
      ...map,
      required: ['provider', 'model', 'effort', 'timeout_ms'],
      properties: {
        provider: { type: 'string', minLength: 1, maxLength: 20 },
        model: { type: 'string', pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,63}$' },
        provider_models: {
          type: 'object',
          required: ['codex', 'claude-code'],
          additionalProperties: false,
          properties: {
            codex: { const: 'gpt-6.2-sol' },
            'claude-code': { type: 'string', pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,63}$' },
          },
        },
        repeats: { enum: [1, 3] },
        validated: {
          ...map,
          required: ['provider', 'model', 'effort'],
          additionalProperties: false,
          properties: {
            provider: { const: 'codex' },
            model: { const: 'gpt-6.2-sol' },
            effort: { const: 'low' },
            timeout_ms: { const: 240000 },
          },
        },
        effort: { enum: ['low', 'medium', 'high', 'xhigh', 'max'] },
        timeout_ms: { type: 'integer', minimum: 1, maximum: 2_147_483_647 },
      },
    },
  },
  if: { properties: { llm: { type: 'object', required: ['provider_models'] } } },
  then: { properties: { llm: { type: 'object', properties: { model: { const: 'gpt-6.2-sol' }, effort: { const: 'low' } } } } },
});

export function loadPolicy(path: string, checks: Check<CheckContext>[]): PolicyVersion {
  const raw = readFileSync(path);
  const content: unknown = JSON.parse(raw.toString('utf8'));
  if (!policyValidator(content)) throw new Error('Invalid policy file');
  const policy = content as Policy;
  const { provider_models, provider, model } = policy.llm;
  if (provider_models && provider_models[provider] !== model) throw new Error('Default LLM model differs from provider_models');
  enabledChecks(policy, checks);
  return { id: createHash('sha256').update(raw).digest('hex'), content: policy };
}

export function enabledChecks(policy: Policy, checks: Check<CheckContext>[]) {
  const registered = new Map(checks.map((check) => [check.id, check]));
  if (registered.size !== checks.length) throw new Error('Duplicate check id');
  return Object.entries(policy.usage).map(([id, usage]) => {
    const check = registered.get(id);
    if (!check) throw new Error(`Unknown policy check: ${id}`);
    if ((usage === 'measurement') !== (check instanceof MeasurementCheck)) throw new Error(`Invalid measurement usage: ${id}`);
    return { check, usage };
  });
}

export function requiresLlm(policy: Policy, checks: Check<CheckContext>[]) {
  return enabledChecks(policy, checks).some(({ check }) => check instanceof LlmCheck);
}

function registeredCalls(checks: Check<CheckContext>[]) {
  const calls = new Map<string, LlmCall>();
  function visit(call: LlmCall, ancestors: Set<LlmCall>) {
    if (ancestors.has(call)) throw new Error(`Cyclic LLM call dependency: ${call.id}`);
    if (calls.has(call.id)) {
      if (calls.get(call.id) === call) return;
      throw new Error(`Duplicate LLM call id: ${call.id}`);
    }
    calls.set(call.id, call);
    const chain = new Set([...ancestors, call]);
    for (const previous of call.after) visit(previous, chain);
  }
  for (const check of checks) {
    if (check instanceof LlmCheck) {
      for (const call of check.calls) visit(call, new Set());
    }
  }
  return Array.from(calls.values());
}

export function compileParameters(policy: Policy, checks: Check<CheckContext>[]): CompiledParameters {
  const parse = (entries: { id: string; parseParams(raw: unknown): unknown }[], raw: Record<string, unknown>, kind: string) =>
    new Map(entries.map((entry) => {
      try {
        return [entry.id, entry.parseParams(Object.hasOwn(raw, entry.id) ? raw[entry.id] : undefined)];
      } catch (error) {
        throw new Error(`Invalid policy params.${kind}.${entry.id}`, { cause: error });
      }
    }));
  return {
    checks: parse(checks, policy.params.checks, 'checks'),
    calls: parse(registeredCalls(checks), policy.params.calls, 'calls'),
  };
}

export function getPromptVersion(checks: Check<CheckContext>[]) {
  const files = new Set(registeredCalls(checks).flatMap((call) => call.files));
  const hash = createHash('sha256');
  for (const path of Array.from(files).sort()) hash.update(readFileSync(path));
  return hash.digest('hex').slice(0, 12);
}
