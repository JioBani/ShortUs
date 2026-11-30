import type { Check, CheckOutcome, JudgeInput } from '@shortus/contract';
import type { CheckContext } from '../check-context';

export abstract class CodeCheck implements Check<CheckContext> {
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly reasonCodes: string[];

  async run(ctx: CheckContext) {
    return this.inspect(ctx.input, ctx.paramsOf(this.id));
  }

  protected abstract inspect(input: JudgeInput, params: unknown): CheckOutcome | Promise<CheckOutcome>;
}
