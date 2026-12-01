interface Attempt {
  checkId: string;
  callId: string;
  repetition: number;
  attempt: number;
}

export type JudgeProgressEvent =
  | { type: 'plan'; checks: { checkId: string; checkName: string; totalRounds: number }[] }
  | ({ type: 'attempt_started' | 'attempt_finished' } & Attempt)
  | { type: 'round_finished'; checkId: string; repetition: number; ok: boolean };

export type JudgeProgressReporter = (event: JudgeProgressEvent) => void;
