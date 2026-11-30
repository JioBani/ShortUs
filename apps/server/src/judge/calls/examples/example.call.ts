import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serverDirectory } from '../../../config';
import { LlmCall, type CallInput } from '../llm-call';

const directory = join(serverDirectory, 'src/judge/calls/examples');
const promptFile = join(directory, 'prompt.txt');
const schemaFile = join(directory, 'schema.json');

export interface ExampleOutput {
  result: 'supported' | 'unsupported' | 'unclear';
  section: number;
  source_quote: string | null;
  reason: string;
}

export class ExampleCall extends LlmCall<undefined> {
  readonly id = 'example_call';
  readonly inputs = ['source', 'script'] as const;
  readonly files = [promptFile, schemaFile];
  readonly schema = JSON.parse(readFileSync(schemaFile, 'utf8'));
  private readonly prompt = readFileSync(promptFile, 'utf8').trim();

  parseParams(raw: unknown): undefined {
    if (raw !== undefined) throw new Error('example_call has no parameters');
  }

  buildPrompt(input: CallInput<undefined>) {
    const payload = { source: input.source, section: input.script?.sections[0] };
    return this.prompt + '\n\n입력 자료 (JSON)\n' + JSON.stringify(payload);
  }
}
