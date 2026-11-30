import type { Check, CheckOutcome, JudgeInput } from '@shortus/contract';
import type { CheckContext } from '../check-context';
import { ResourceMissingError, resourceMissingOutcome } from '../shared/resources';

export abstract class CodeCheck<P = unknown> implements Check<CheckContext> {
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly reasonCodes: string[];

  abstract parseParams(raw: unknown): P;

  async run(ctx: CheckContext): Promise<CheckOutcome> {
    try {
      return await this.inspect(ctx.input, ctx.paramsOf(this.id) as P);
    } catch (error) {
      if (error instanceof ResourceMissingError) return resourceMissingOutcome(error);
      throw error;
    }
  }

  protected abstract inspect(input: JudgeInput, params: P): CheckOutcome | Promise<CheckOutcome>;
}
