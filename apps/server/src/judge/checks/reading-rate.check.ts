import type { JudgeInput } from '@shortus/contract';
import { hangulCount, measureSentences } from '../shared/read-syllables';
import { MeasurementCheck } from './measurement-check';

export class ReadingRateCheck extends MeasurementCheck {
  readonly id = 'C5';
  readonly name = '읽기 음절과 필요 발화율';
  readonly reasonCodes = ['target_default'];

  protected inspect({ script, targetSec }: JudgeInput) {
    const { sentences, unresolved_readings } = measureSentences(script.sections);
    const read_syllables = sentences.reduce((sum, s) => sum + s.syllables, 0);
    const raw_syllables = script.sections.reduce((sum, s) => sum + hangulCount(s.text.normalize('NFC')), 0);
    const target_sec = targetSec ?? 35;
    const est_sec = +(read_syllables / 4.2).toFixed(1);
    const required_rate = +(read_syllables / target_sec).toFixed(2);
    return {
      status: sentences.length ? 'pass' as const : 'not_applicable' as const, provenance: 'code' as const,
      reasonCode: sentences.length && targetSec === null ? 'target_default' : null,
      summary: sentences.length ? `읽기형 ${read_syllables}음절, 예상 ${est_sec}초입니다. ${target_sec}초에 읽으려면 초당 ${required_rate}음절이 필요합니다.` : '읽을 문장이 없습니다.',
      evidence: [],
      value: { read_syllables, raw_syllables, est_sec, target_sec, required_rate, unresolved_readings },
    };
  }
}
