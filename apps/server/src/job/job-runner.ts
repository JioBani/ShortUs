import type { JudgeInput } from '@shortus/contract';
import type { EvaluationRepository } from '../db/repositories/evaluation.repository';
import type { JobRepository } from '../db/repositories/job.repository';
import type { JudgeOptions, JudgeService } from '../judge/judge.service';
import { CollectionError, type ShortusService } from '../shortus/shortus.service';
import { JudgingProgress } from './judging-progress';
import type { JobInput, JobStatus } from './job-types';

interface QueuedJob { options: JudgeOptions; input: JobInput }

export class JobRunner {
  private readonly queue: QueuedJob[] = [];
  private readonly progress = new Map<string, JudgingProgress>();
  private draining?: Promise<void>;
  private runningProvider?: string;
  private stopping = false;

  constructor(
    private readonly jobs: JobRepository,
    private readonly evaluations: EvaluationRepository,
    private readonly shortus: ShortusService,
    private readonly judge: JudgeService,
  ) {}

  enqueue(options: JudgeOptions, input: JobInput) {
    if (this.stopping) return;
    this.queue.push({ options, input });
    this.draining ??= this.drain();
  }

  async waitForIdle() {
    await this.draining;
  }

  isBusy(provider: string) {
    return this.runningProvider === provider || this.queue.some(job => job.options.provider === provider);
  }

  progressFor(jobId: string) {
    return this.progress.get(jobId)?.snapshot() ?? null;
  }

  stop() {
    this.stopping = true;
    this.queue.length = 0;
    this.progress.clear();
  }

  private async drain() {
    try {
      let next: QueuedJob | undefined;
      while ((next = this.queue.shift())) await this.run(next);
    } finally {
      this.draining = undefined;
    }
  }

  private async run({ options, input }: QueuedJob) {
    const { jobId } = options;
    this.runningProvider = options.provider;
    let stage: JobStatus = 'queued';
    try {
      await this.jobs.updateStatus(jobId, 'collecting');
      stage = 'collecting';
      const { source, script } = await this.shortus.collect(input, jobId, (id) => this.jobs.saveScriptId(jobId, id));
      if (this.stopping) return;
      await this.jobs.saveCollected(jobId, { source, script });
      stage = 'judging';
      if (this.stopping) return;

      const targetSec = script.generationParams?.target_sec;
      const judgeInput: JudgeInput = {
        source: source && { title: source.title, body: source.body, sourceType: source.sourceType ?? 'other' },
        script: { raw: script.raw, sections: script.sections },
        targetSec: typeof targetSec === 'number' ? targetSec : null,
      };
      const progress = new JudgingProgress();
      this.progress.set(jobId, progress);
      const judgement = await this.judge.judge(judgeInput, options, event => progress.update(event));
      if (!this.stopping) await this.evaluations.saveAndFinish(jobId, judgement);
    } catch (error) {
      if (this.stopping) return;
      try {
        await this.jobs.fail(jobId, stage, error instanceof CollectionError ? error : undefined);
      } catch {
        console.error(`작업 ${jobId}의 실패 상태를 저장할 수 없습니다.`);
      }
    } finally {
      this.progress.delete(jobId);
      this.runningProvider = undefined;
    }
  }
}
