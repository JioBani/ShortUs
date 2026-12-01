import type { CheckOutcome, Evidence } from '@shortus/contract';
import type { CallOutputs } from '../calls/llm-call';
import { sourceText, V2Call, type V2Item } from '../calls/quality-calls';
import type { CheckContext } from '../check-context';
import { LlmCheck } from './llm-check';

interface Output {
  status: 'pass' | 'violation' | 'unresolved' | 'not_applicable';
  script_quotes: string[];
  source_quotes: string[];
  reason: string;
}

const normalize = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim();
const contains = (text: string, quote: string) => normalize(quote).length > 0 && normalize(text).includes(normalize(quote));

const metadata = {
  L2: { name: '수치·대상·검산', violation: 'number_mismatch' },
  L5: { name: '훅의 기대 회수', violation: 'hook_unanswered' },
  L8: { name: '대본 내부 일관성', violation: 'internal_conflict' },
  L9: { name: '지시 대상', violation: 'reference_unresolved' },
};

export class V2Check extends LlmCheck<undefined> {
  readonly name: string;
  readonly calls: [V2Call];
  readonly reasonCodes: string[];

  constructor(readonly id: V2Item) {
    super();
    this.name = metadata[id].name;
    this.calls = [new V2Call(id)];
    this.reasonCodes = [metadata[id].violation, 'evidence_not_found', 'reason_missing', 'model_uncertain'];
  }

  parseParams(raw: unknown) {
    if (raw !== undefined) throw new Error(`${this.id} has no parameters`);
    return undefined;
  }

  protected interpret(outputs: CallOutputs, { input }: CheckContext): CheckOutcome {
    const output = outputs[this.id] as Output;
    const evidence: Evidence[] = [];
    let validScriptQuotes = 0;
    for (const quote of output.script_quotes) {
      const section = input.script.sections.find(section => contains(section.text, quote));
      if (!section) continue;
      validScriptQuotes++;
      evidence.push({ kind: 'script', section: section.index, quote: section.text.includes(quote) ? quote : null });
    }
    const source = input.source;
    const original = source && sourceText(source);
    const sourceQuotes = this.id === 'L2' && original ? output.source_quotes.filter(quote => contains(original, quote)) : [];
    evidence.push(...sourceQuotes.map(quote => ({ kind: 'source' as const, section: null, quote })));

    const result = { provenance: 'model' as const, evidence, value: output };
    if (output.status === 'violation') {
      const scriptOk = output.script_quotes.length >= (this.id === 'L8' ? 2 : 1) && validScriptQuotes === output.script_quotes.length;
      const sourceOk = this.id !== 'L2' || (sourceQuotes.length > 0 && sourceQuotes.length === output.source_quotes.length);
      if (!scriptOk || !sourceOk) {
        return { ...result, status: 'unresolved', reasonCode: 'evidence_not_found', summary: '위반을 확정하는 데 필요한 인용을 입력에서 확인할 수 없습니다.' };
      }
      if (!output.reason.trim()) {
        return { ...result, status: 'unresolved', reasonCode: 'reason_missing', summary: '위반의 구체적인 이유가 응답에 없습니다.' };
      }
      return { ...result, status: 'violation', reasonCode: metadata[this.id].violation, summary: output.reason };
    }
    return {
      ...result,
      status: output.status,
      reasonCode: output.status === 'unresolved' ? 'model_uncertain' : null,
      summary: output.reason.trim() || (output.status === 'pass' ? '확인된 위반이 없습니다.'
        : output.status === 'not_applicable' ? '이 검사에 해당하는 내용이 없습니다.' : '판정을 확정하기 어렵습니다.'),
    };
  }
}
