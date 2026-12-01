import { performance } from 'node:perf_hooks';
import type { JudgeProgressEvent } from '../judge/judge-progress';

interface CheckProgress {
  name: string;
  total: number;
  started: boolean;
  rounds: Map<number, boolean>;
}

interface ActiveAttempt {
  checkId: string;
  repetition: number;
  attempt: number;
  startedAt: number;
}

export class JudgingProgress {
  private plannedAt?: number;
  private readonly checks = new Map<string, CheckProgress>();
  private readonly running = new Map<string, ActiveAttempt>();

  update(event: JudgeProgressEvent) {
    if (event.type === 'plan') {
      if (this.plannedAt !== undefined) return;
      this.plannedAt = performance.now();
      for (const { checkId, checkName, totalRounds } of event.checks) {
        this.checks.set(checkId, { name: checkName, total: totalRounds, started: false, rounds: new Map() });
      }
      return;
    }

    const check = this.checks.get(event.checkId);
    if (!check) return;
    if (event.type === 'round_finished') {
      check.rounds.set(event.repetition, event.ok);
      return;
    }

    const { checkId, callId, repetition, attempt } = event;
    const key = JSON.stringify([checkId, callId, repetition, attempt]);
    if (event.type === 'attempt_started') {
      check.started = true;
      this.running.set(key, { checkId, repetition, attempt, startedAt: performance.now() });
    } else {
      this.running.delete(key);
    }
  }

  snapshot() {
    if (this.plannedAt === undefined) return null;
    const now = performance.now();
    const checks = Array.from(this.checks, ([id, check]) => {
      const succeeded = Array.from(check.rounds.values()).filter(Boolean).length;
      const status = check.rounds.size === check.total ? 'done' : check.started ? 'running' : 'pending';
      return {
        check_id: id,
        check_name: check.name,
        status,
        total_repetitions: check.total,
        succeeded_repetitions: succeeded,
        failed_repetitions: check.rounds.size - succeeded,
      };
    });
    return {
      total_repetitions: checks.reduce((total, check) => total + check.total_repetitions, 0),
      succeeded_repetitions: checks.reduce((total, check) => total + check.succeeded_repetitions, 0),
      failed_repetitions: checks.reduce((total, check) => total + check.failed_repetitions, 0),
      elapsed_ms: Math.floor(now - this.plannedAt),
      checks,
      running: Array.from(this.running.values(), attempt => ({
        check_id: attempt.checkId,
        repetition: attempt.repetition,
        attempt: attempt.attempt,
        elapsed_ms: Math.floor(now - attempt.startedAt),
      })),
    };
  }
}
