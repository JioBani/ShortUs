import type { CheckOutcome, JudgeInput } from '@shortus/contract';
import { CodeCheck } from '../code-check';

export class ExampleCodeCheck extends CodeCheck<{ token: string }> {
  readonly id = 'example_code';
  readonly name = '예시 코드 검사';
  readonly reasonCodes = ['example_token_found'];

  parseParams(raw: unknown) {
    const token = (raw as { token?: unknown } | null)?.token;
    if (typeof token !== 'string' || !token.length) throw new Error('example_code requires a nonempty token');
    return { token };
  }

  protected inspect(input: JudgeInput, { token }: { token: string }): CheckOutcome {
    const evidence = input.script.sections.filter((section) => section.text.includes(token))
      .map((section) => ({ kind: 'script' as const, section: section.index, quote: token }));
    return {
      status: evidence.length ? 'violation' : 'pass', provenance: 'code',
      reasonCode: evidence.length ? 'example_token_found' : null,
      summary: evidence.length ? `${evidence.length}개 섹션에 테스트 문자열이 있습니다.` : '테스트 문자열이 없습니다.',
      evidence, value: { matched_sections: evidence.length },
    };
  }
}
