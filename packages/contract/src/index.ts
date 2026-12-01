export type CheckStatus = 'pass' | 'violation' | 'unresolved' | 'not_applicable' | 'not_measured' | 'execution_failed';
export type CheckUsage = 'gate' | 'diagnostic' | 'measurement';
export type Provenance = 'code' | 'model' | 'unmeasured';
export type Decision = 'PASS' | 'REVISE' | 'REVIEW';
export type DecisionReason = 'gate_violation' | 'gate_unresolved' | 'gate_not_measured' | 'gate_execution_failed' | 'no_gate_passed' | 'all_gates_passed';

export interface Check<Ctx> {
  id: string;
  name: string;
  reasonCodes: string[];
  parseParams(raw: unknown): unknown;
  run(ctx: Ctx): Promise<CheckOutcome>;
}

export interface CheckOutcome {
  status: CheckStatus;
  provenance: Provenance;
  reasonCode: string | null;
  summary: string | null;
  evidence: Evidence[];
  value: unknown;
}

export interface Evidence {
  kind: 'script' | 'source';
  section: number | null;
  quote: string | null;
}

export interface CheckRow extends CheckOutcome {
  checkId: string;
  checkName: string;
  usage: CheckUsage;
}

export interface Section {
  index: number;
  role: string;
  text: string;
}

export interface JudgeInput {
  source: { title: string | null; sourceType: string; body: string } | null;
  script: { sections: Section[]; raw: unknown };
  targetSec: number | null;
}
