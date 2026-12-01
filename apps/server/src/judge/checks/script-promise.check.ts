import type { CheckOutcome } from '@shortus/contract';
import type { CallOutputs } from '../calls/llm-call';
import { ScriptPromiseCall } from '../calls/quality-calls';
import type { CheckContext } from '../check-context';
import { requireTermResources } from '../shared/kiwi';
import { LlmCheck } from './llm-check';

interface DeliveredUnit { text: string; sections: number[] }
interface PromiseOutput {
  promises: {
    promise_id: string;
    sections: number[];
    promise_text: string;
    promised_count: number | null;
    delivered_units: DeliveredUnit[];
    medium: 'script' | 'offscreen' | 'unclear';
    status: string;
  }[];
}

const squash = (text: string) => text.normalize('NFC').replace(/[\s\p{P}\p{S}]/gu, '');

export class ScriptPromiseCheck extends LlmCheck<undefined> {
  readonly id = 'L4';
  readonly name = '명시적 약속 이행';
  readonly reasonCodes = ['promise_unfulfilled', 'promise_unclear'];
  readonly calls = [new ScriptPromiseCall()];

  parseParams(raw: unknown) {
    if (raw !== undefined) throw new Error('L4 has no parameters');
    return undefined;
  }

  protected prepare() {
    return requireTermResources();
  }

  protected interpret({ call3 }: CallOutputs, { input }: CheckContext): CheckOutcome {
    const { promises: fromModel } = call3 as PromiseOutput;
    const n = input.script.sections.length;
    const validSection = (section: number) => Number.isInteger(section) && section >= 1 && section <= n;
    const promises = fromModel.map(promise => {
      const units: (DeliveredUnit & { key: string })[] = [];
      const sorted = promise.delivered_units.map(unit => ({ ...unit, key: squash(unit.text) }))
        .sort((a, b) => b.key.length - a.key.length);
      for (const unit of sorted) {
        if (!unit.key) continue;
        const longer = units.find(other => other.key.includes(unit.key));
        if (longer) longer.sections = [...new Set([...longer.sections, ...unit.sections])];
        else units.push(unit);
      }
      const result = !promise.sections.every(validSection) || promise.medium !== 'script' ? 'unclear'
        : units.length >= (promise.promised_count ?? 1) ? 'fulfilled' : 'unfulfilled';
      return {
        promise_id: promise.promise_id,
        sections: promise.sections,
        text: promise.promise_text,
        promised_count: promise.promised_count,
        delivered: units.length,
        units: units.map(({ key: _key, ...unit }) => unit),
        result,
        model_status: promise.status,
      };
    });
    const violations = promises.filter(promise => promise.result === 'unfulfilled');
    const unclear = promises.filter(promise => promise.result === 'unclear');
    const selected = violations.length ? violations : unclear;
    const sections = [...new Set(selected.flatMap(promise => promise.sections).filter(validSection))];
    const summary = violations.length ? violations.map(promise =>
      `섹션 ${promise.sections.join(', ')}에서 ‘${promise.text}’라고 약속했지만 필요한 답 ${promise.promised_count ?? 1}개 중 ${promise.delivered}개를 전달했습니다.`).join(' ')
      : unclear.length ? '약속의 답을 대본 안에서 전달했는지 확인하기 어렵습니다.'
        : promises.length ? '대본에서 약속한 답을 전달합니다.' : '명시적으로 답을 약속한 구절이 없습니다.';
    return {
      status: violations.length ? 'violation' : unclear.length ? 'unresolved' : promises.length ? 'pass' : 'not_applicable',
      provenance: 'model', reasonCode: violations.length ? 'promise_unfulfilled' : unclear.length ? 'promise_unclear' : null,
      summary, evidence: sections.map(section => ({ kind: 'script', section, quote: null })),
      value: { promises, issue_ids: violations.map(promise => `${promise.sections[0]}:${promise.promise_id}`) },
    };
  }
}
