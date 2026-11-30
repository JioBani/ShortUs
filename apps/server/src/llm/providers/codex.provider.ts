import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { JsonSchema, LlmRequest, RawOutput } from '../llm-types';
import { CliLlmProvider, systemInstruction, type ProcessResult } from './cli-llm-provider';

const disabled = [
  'shell_tool', 'unified_exec', 'view_image', 'apps', 'plugins', 'hooks', 'browser_use', 'computer_use',
  'image_generation', 'goals', 'sleep_tool', 'multi_agent', 'multi_agent_v2', 'code_mode', 'code_mode_host',
];

function strictSchema(schema: JsonSchema): JsonSchema {
  const result = { ...schema };
  if (schema.type === 'object' || schema.properties) {
    const properties = schema.properties as Record<string, JsonSchema> | undefined;
    if (properties) {
      result.properties = Object.fromEntries(Object.entries(properties)
        .map(([name, property]) => [name, strictSchema(property)]));
    }
    result.additionalProperties = false;
    result.required = Object.keys(properties ?? {});
  }
  for (const key of ['$defs', 'definitions']) {
    if (!schema[key]) continue;
    result[key] = Object.fromEntries(Object.entries(schema[key] as Record<string, JsonSchema>)
      .map(([name, value]) => [name, strictSchema(value)]));
  }
  for (const key of ['anyOf', 'oneOf', 'allOf', 'prefixItems']) {
    if (Array.isArray(schema[key])) result[key] = schema[key].map(strictSchema);
  }
  if (schema.items && typeof schema.items === 'object' && !Array.isArray(schema.items)) {
    result.items = strictSchema(schema.items as JsonSchema);
  }
  return result;
}

export class CodexProvider extends CliLlmProvider {
  readonly id = 'codex';
  readonly defaultModel = 'gpt-6.2-sol';
  protected readonly name = 'codex';
  protected readonly loginArgs = ['-c', 'cli_auth_credentials_store="file"', 'login', 'status'];

  protected apiBaseUrl = 'https://api.openai.com/v1';

  protected async buildCommand(request: LlmRequest, cwd: string, apiKeyMode = false) {
    const schema = join(cwd, 'schema.json');
    await writeFile(schema, JSON.stringify(strictSchema(request.schema)), { encoding: 'utf8', mode: 0o600 });
    return [
      '--ask-for-approval', 'never', '-c', 'cli_auth_credentials_store="file"',
      'exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only',
      '--ignore-user-config', '--ignore-rules', '-c', 'mcp_servers={}', '-c', 'web_search="disabled"', '-c', 'agents.enabled=false',
      ...disabled.flatMap((flag) => ['--disable', flag]),
      ...(apiKeyMode ? [
        '-c', 'model_provider="judge_openai"', '-c', 'model_providers.judge_openai.name="OpenAI API key"',
        '-c', `model_providers.judge_openai.base_url=${JSON.stringify(this.apiBaseUrl)}`,
        '-c', 'model_providers.judge_openai.env_key="JUDGE_OPENAI_API_KEY"',
        '-c', 'model_providers.judge_openai.wire_api="responses"',
      ] : []),
      '-m', request.model, '-c', `model_reasoning_effort=${JSON.stringify(request.effort)}`,
      '-c', `developer_instructions=${JSON.stringify(systemInstruction)}`,
      '--color', 'never', '--json', '--output-schema', schema, '-o', join(cwd, 'last.json'), '-',
    ];
  }

  protected async parseOutput({ stdout }: ProcessResult, cwd: string): Promise<RawOutput> {
    try {
      const events = stdout.split(/\r?\n/).filter((line) => line.trim()).map((line) => JSON.parse(line));
      const failure = events.find((event) => event.type === 'error' || event.type === 'turn.failed');
      if (failure) return { text: stdout, usage: null, callStatus: 'process_error' };
      const completed = events.find((event) => event.type === 'turn.completed');
      const parsed: unknown = JSON.parse(await readFile(join(cwd, 'last.json'), 'utf8'));
      return {
        text: stdout,
        usage: completed?.usage ? {
          input_tokens: completed.usage.input_tokens ?? null,
          output_tokens: completed.usage.output_tokens ?? null,
          cost_usd: null,
          model: typeof completed.model === 'string' ? completed.model : null,
        } : null,
        callStatus: 'ok',
        parsed,
      };
    } catch {
      return { text: stdout || null, usage: null, callStatus: 'parse_error' };
    }
  }

  protected checkLogin({ code, stdout, stderr }: ProcessResult) {
    return code === 0 && /\blogged in\b/i.test(stdout + stderr) && !/\bnot logged in\b/i.test(stdout + stderr);
  }
}
