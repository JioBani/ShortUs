import type { CheckOutcome, Evidence } from '@shortus/contract';
import { ExampleCall, type ExampleOutput } from '../../calls/examples/example.call';
import type { CallOutputs } from '../../calls/llm-call';
import type { CheckContext } from '../../check-context';
import { verifyScriptSection, verifySourceQuote } from '../../shared/evidence-verifier';
import { LlmCheck } from '../llm-check';

export class ExampleLlmCheck extends LlmCheck<undefined> {
  readonly id = 'example_llm';
  readonly name = '예시 LLM 검사';
  readonly reasonCodes = ['example_unsupported', 'example_unclear', 'evidence_not_found'];
  readonly calls = [new ExampleCall()];

  parseParams(raw: unknown): undefined {
    if (raw !== undefined) throw new Error('example_llm has no parameters');
  }

  protected interpret(outputs: CallOutputs, ctx: CheckContext): CheckOutcome {
    const output = outputs.example_call as ExampleOutput;
    const script = output.section === 1 ? verifyScriptSection(ctx.input.script, output.section) : null;
    const quote = verifySourceQuote(ctx.input.source?.body ?? '', output.source_quote);
    const evidence: Evidence[] = [];
    if (script) evidence.push({ kind: 'script', section: script.index, quote: null });
    if (quote) evidence.push({ kind: 'source', section: null, quote });
    const details = { provenance: 'model' as const, evidence, value: output };
    if (!script || (output.result === 'supported' && !quote) || (output.source_quote !== null && !quote)) {
      return { ...details, status: 'unresolved', reasonCode: 'evidence_not_found', summary: '응답이 인용한 원문 또는 대본 근거를 확인할 수 없습니다.' };
    }
    if (output.result === 'unsupported') {
      return { ...details, status: 'violation', reasonCode: 'example_unsupported', summary: output.reason };
    }
    if (output.result === 'unclear') {
      return { ...details, status: 'unresolved', reasonCode: 'example_unclear', summary: output.reason };
    }
    return { ...details, status: 'pass', reasonCode: null, summary: output.reason };
  }
}
