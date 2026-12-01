import type { CheckOutcome, JudgeInput } from '@shortus/contract';
import { CodeCheck } from './code-check';

type Measurement = CheckOutcome & { status: 'pass' | 'not_applicable' | 'not_measured' | 'execution_failed' };

export abstract class MeasurementCheck extends CodeCheck<undefined> {
  parseParams(raw: unknown) {
    if (raw !== undefined) throw new Error(`${this.id} has no parameters`);
    return undefined;
  }

  protected abstract inspect(input: JudgeInput): Measurement | Promise<Measurement>;
}
