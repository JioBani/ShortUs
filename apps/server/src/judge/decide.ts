import type { CheckRow, CheckStatus, Decision, DecisionReason } from '@shortus/contract';

export interface Verdict {
  decision: Decision;
  reasonCodes: DecisionReason[];
}

export function decide(rows: CheckRow[]): Verdict {
  const gates = rows.filter((row) => row.usage === 'gate');
  const has = (status: CheckStatus) => gates.some((row) => row.status === status);
  if (has('violation')) return { decision: 'REVISE', reasonCodes: ['gate_violation'] };

  const reasons: DecisionReason[] = [];
  if (has('unresolved')) reasons.push('gate_unresolved');
  if (has('not_measured')) reasons.push('gate_not_measured');
  if (has('execution_failed')) reasons.push('gate_execution_failed');
  if (reasons.length === 0 && !has('pass')) reasons.push('no_gate_passed');
  if (reasons.length) return { decision: 'REVIEW', reasonCodes: reasons };
  return { decision: 'PASS', reasonCodes: ['all_gates_passed'] };
}
