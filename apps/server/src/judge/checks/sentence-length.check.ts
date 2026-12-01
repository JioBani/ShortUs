import type { JudgeInput } from '@shortus/contract';
import { measureSentences } from '../shared/read-syllables';
import { MeasurementCheck } from './measurement-check';

export class SentenceLengthCheck extends MeasurementCheck {
  readonly id = 'C9';
  readonly name = '문장 길이';
  readonly reasonCodes = [];

  protected inspect({ script }: JudgeInput) {
    const { sentences } = measureSentences(script.sections);
    if (!sentences.length) return {
      status: 'not_applicable' as const, provenance: 'code' as const, reasonCode: null,
      summary: '길이를 셀 문장이 없습니다.', evidence: [], value: { sentences },
    };
    const max = sentences.reduce((best, sentence) => sentence.eojeol > best.eojeol ? sentence : best);
    const mean = (key: 'eojeol' | 'syllables') => +(sentences.reduce((sum, s) => sum + s[key], 0) / sentences.length).toFixed(1);
    const mean_eojeol = mean('eojeol');
    const mean_syllables = mean('syllables');
    const max_syllables = sentences.reduce((best, s) => Math.max(best, s.syllables), 0);
    return {
      status: 'pass' as const, provenance: 'code' as const, reasonCode: null,
      summary: `${sentences.length}문장, 평균 ${mean_eojeol}어절(최대 ${max.eojeol}), 평균 ${mean_syllables}음절(최대 ${max_syllables})입니다.`,
      evidence: [],
      value: { sentences, mean_eojeol, max_eojeol: max.eojeol, max_id: max.id, mean_syllables, max_syllables },
    };
  }
}
