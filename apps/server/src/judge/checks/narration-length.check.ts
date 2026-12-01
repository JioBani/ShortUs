import type { CheckOutcome, JudgeInput } from '@shortus/contract';
import { asObject } from '../../shortus/script-formatter';
import { CodeCheck } from './code-check';

export class NarrationLengthCheck extends CodeCheck<undefined> {
  readonly id = 'C3';
  readonly name = '길이 필드 일치';
  readonly reasonCodes = ['field_missing', 'formula_mismatch', 'over_max'];

  parseParams(raw: unknown) {
    if (raw !== undefined) throw new Error('C3 has no parameters');
    return undefined;
  }

  protected inspect({ script, targetSec }: JudgeInput): CheckOutcome {
    const computed = script.sections.reduce((sum, s) => sum + s.text.length, 0) / 7;
    const { narration_sec: reported, narration_max_sec: max } = asObject(script.raw);
    if (typeof reported !== 'number' || !Number.isFinite(reported) || typeof max !== 'number' || !Number.isFinite(max)) {
      return {
        status: 'not_measured', provenance: 'unmeasured', reasonCode: 'field_missing',
        summary: '대본에 예상 길이 또는 최대 길이 값이 없습니다.', evidence: [], value: { computed_sec: computed },
      };
    }
    const formula_match = Math.abs(computed - reported) < 0.01;
    const over = reported > max;
    const computed_sec = +computed.toFixed(2);
    return {
      status: over ? 'violation' : 'pass', provenance: 'code',
      reasonCode: over ? 'over_max' : formula_match ? null : 'formula_mismatch',
      summary: over ? `예상 길이 ${reported}초가 최대 ${max}초를 초과합니다.`
        : formula_match ? `예상 길이 ${reported}초와 계산값이 일치합니다.`
          : `예상 길이 ${reported}초와 대본에서 계산한 ${computed_sec}초가 다릅니다.`,
      evidence: [], value: { computed_sec, reported_sec: +reported.toFixed(2), max_sec: max, target_sec: targetSec ?? 35, formula_match },
    };
  }
}
