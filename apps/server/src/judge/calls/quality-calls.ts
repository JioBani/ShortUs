import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { JudgeInput } from '@shortus/contract';
import { serverDirectory } from '../../config';
import type { JsonSchema } from '../../llm/llm-types';
import { termCandidates } from '../shared/kiwi';
import { LlmCall, type CallInput, type InputKey } from './llm-call';

const directory = join(serverDirectory, 'src/judge/calls/resources');
const file = (name: string) => join(directory, name);
const call3System = file('prompt-system.txt');
const call3Prompt = file('prompt-call3.txt');
const call3Schema = file('llm-call3.schema.json');
const v2System = file('v2-system.txt');
const v2Rules = file('v2-rules.json');
const v2Schema = file('v2.schema.json');

function scriptText(script: JudgeInput['script']) {
  return script.sections.map(section => `T${section.index} [${section.role}]: ${section.text}`).join('\n');
}

export function sourceText({ title, body }: NonNullable<JudgeInput['source']>) {
  return (title === null ? '' : `제목: ${title}\n`) + `본문:\n${body}`;
}

export class ScriptPromiseCall extends LlmCall<undefined> {
  readonly id = 'call3';
  readonly inputs = ['script'] as const;
  readonly files = [call3System, call3Prompt, call3Schema];
  readonly schema: JsonSchema = JSON.parse(readFileSync(call3Schema, 'utf8'));
  private readonly system = readFileSync(call3System, 'utf8');
  private readonly template = readFileSync(call3Prompt, 'utf8');

  parseParams(raw: unknown) {
    if (raw !== undefined) throw new Error('call3 has no parameters');
    return undefined;
  }

  async buildPrompt({ script }: CallInput<undefined>) {
    if (!script) throw new Error('call3 requires a script');
    const replacements: Record<string, string> = {
      script_sections: scriptText(script),
      term_candidates: (await termCandidates(script)).join('\n') || '(없음)',
    };
    const prompt = this.template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
      if (!Object.hasOwn(replacements, key)) throw new Error(`Unknown call3 placeholder: ${key}`);
      return replacements[key];
    });
    return this.system + '\n\n' + prompt;
  }
}

export type V2Item = 'L2' | 'L5' | 'L8' | 'L9';
const rules: Record<V2Item, string> = JSON.parse(readFileSync(v2Rules, 'utf8'));
const system = readFileSync(v2System, 'utf8');
const schema: JsonSchema = JSON.parse(readFileSync(v2Schema, 'utf8'));

export class V2Call extends LlmCall<undefined> {
  readonly inputs: readonly InputKey[];
  readonly files = [v2System, v2Rules, v2Schema];
  readonly schema = schema;

  constructor(readonly id: V2Item) {
    super();
    this.inputs = id === 'L2' ? ['source', 'script'] : ['script'];
  }

  parseParams(raw: unknown) {
    if (raw !== undefined) throw new Error(`${this.id} has no parameters`);
    return undefined;
  }

  buildPrompt({ source, script }: CallInput<undefined>) {
    if (!script || (this.id === 'L2' && !source)) throw new Error(`Missing input for ${this.id}`);
    const context = this.id === 'L2' && source ? '\n원문\n' + sourceText(source) : '';
    const prompt = this.id + ' 검사\n' + rules[this.id] + '\n위반이면 실제 대본 구절과 구체 이유를 반환한다. 원문 대조 규칙은 실제 원문 인용을 포함한다. 통과이면 근거 배열은 비워도 된다.'
      + context + '\n대본\n' + scriptText(script);
    return system + '\n\n' + prompt;
  }
}
