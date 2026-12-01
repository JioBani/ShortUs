import type { JudgeInput } from '@shortus/contract';
import { analyzeScript } from '../shared/kiwi';
import { MeasurementCheck } from './measurement-check';

export class AdnominalEndingCheck extends MeasurementCheck {
  readonly id = 'C13';
  readonly name = '관형절';
  readonly reasonCodes = [];

  protected async inspect({ script }: JudgeInput) {
    const analysis = await analyzeScript(script);
    const sentences = analysis.map(({ id, section, tokens }) => ({ id, section, count: tokens.filter(token => token.tag === 'ETM').length }));
    const max = sentences.reduce((best, sentence) => Math.max(best, sentence.count), 0);
    const evidence = max ? analysis.filter((_, index) => sentences[index].count === max).map(({ section, text }) => ({
      kind: 'script' as const, section,
      quote: script.sections.find(s => s.index === section)?.text.includes(text) ? text : null,
    })) : [];
    return {
      status: analysis.length ? 'pass' as const : 'not_applicable' as const, provenance: 'code' as const, reasonCode: null,
      summary: analysis.length ? `한 문장에 관형형 전성어미가 최대 ${max}개 있습니다.` : '관형형 전성어미를 셀 문장이 없습니다.',
      evidence, value: { max, sentences },
    };
  }
}
