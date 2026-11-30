import type { LlmRequest, RawOutput } from '../llm-types';
import { CliLlmProvider, systemInstruction, type ProcessResult } from './cli-llm-provider';

export class ClaudeCodeProvider extends CliLlmProvider {
  readonly id = 'claude-code';
  readonly defaultModel = 'sonnet';
  protected readonly name = 'claude';
  protected readonly loginArgs = ['auth', 'status'];

  protected buildCommand(request: LlmRequest) {
    return [
      '-p', '--output-format', 'json', '--json-schema', JSON.stringify(request.schema),
      '--tools', '', '--safe-mode', '--strict-mcp-config', '--no-session-persistence',
      '--model', request.model, '--effort', request.effort, '--system-prompt', systemInstruction,
    ];
  }

  protected parseOutput({ stdout }: ProcessResult): RawOutput {
    try {
      const result = JSON.parse(stdout);
      if (result.is_error || !Object.hasOwn(result, 'structured_output')) {
        return { text: stdout, usage: null, callStatus: 'parse_error' };
      }
      const modelNames = Object.keys(result.modelUsage ?? {});
      return {
        text: stdout,
        usage: {
          input_tokens: result.usage?.input_tokens ?? null,
          output_tokens: result.usage?.output_tokens ?? null,
          cost_usd: result.total_cost_usd ?? null,
          model: modelNames.length === 1 ? modelNames[0] : null,
        },
        callStatus: 'ok',
        parsed: result.structured_output,
      };
    } catch {
      return { text: stdout, usage: null, callStatus: 'parse_error' };
    }
  }

  protected checkLogin({ code, stdout }: ProcessResult) {
    try { return code === 0 && JSON.parse(stdout).loggedIn === true; } catch { return false; }
  }
}
