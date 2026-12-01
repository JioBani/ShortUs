import type { JudgeInput } from '@shortus/contract';
import { analyzeScript } from '../shared/kiwi';
import { MeasurementCheck } from './measurement-check';

const nounTags = new Set(['NNG', 'NNP', 'NNB', 'NR', 'SN']);

export class NounRunCheck extends MeasurementCheck {
  readonly id = 'C8';
  readonly name = '명사 최대 연속';
  readonly reasonCodes = [];

  protected async inspect({ script }: JudgeInput) {
    const analysis = await analyzeScript(script);
    const runs: { span: string; length: number; section: number }[] = [];
    let nominal_endings = 0;
    for (const { text, section, tokens } of analysis) {
      let start = 0, end = 0, length = 0;
      const finish = () => {
        if (length) runs.push({ span: text.slice(start, end), length, section });
        length = 0;
      };
      for (const token of tokens) {
        if (nounTags.has(token.tag)) {
          if (!length) start = token.position;
          end = token.position + token.length;
          length++;
        } else if (token.tag === 'XSN' && length) {
          end = token.position + token.length;
        } else {
          finish();
        }
        if (token.tag === 'ETN') nominal_endings++;
      }
      finish();
    }
    const longest = runs.reduce((best, run) => run.length > best.length ? run : best, { span: '', length: 0, section: 0 });
    const runs_ge_4 = runs.filter(run => run.length >= 4);
    const evidence = (runs_ge_4.length ? runs_ge_4 : longest.length ? [longest] : []).map(run => ({
      kind: 'script' as const, section: run.section,
      quote: script.sections.find(s => s.index === run.section)?.text.includes(run.span) ? run.span : null,
    }));
    return {
      status: analysis.length ? 'pass' as const : 'not_applicable' as const, provenance: 'code' as const, reasonCode: null,
      summary: analysis.length ? `명사는 최대 ${longest.length}개 연속으로 나오고, 명사형 전성어미는 ${nominal_endings}개입니다.` : '명사 연속을 셀 문장이 없습니다.',
      evidence, value: { max_run: longest.length, max_run_span: longest.span, max_run_section: longest.section, runs_ge_4, nominal_endings },
    };
  }
}
