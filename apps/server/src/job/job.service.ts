import { ApiError } from '../controllers/api-error';
import type { EvaluationRepository } from '../db/repositories/evaluation.repository';
import type { JobRepository } from '../db/repositories/job.repository';
import type { JudgeService } from '../judge/judge.service';
import type { LlmService } from '../llm/llm.service';
import type { LlmAuthService } from '../llm/auth/llm-auth.service';
import type { ShortusService } from '../shortus/shortus.service';
import type { JobRunner } from './job-runner';
import type { EvaluationQuery, JobInput } from './job-types';

export class JobService {
  constructor(
    private readonly jobs: JobRepository,
    private readonly evaluations: EvaluationRepository,
    private readonly runner: JobRunner,
    private readonly shortus: ShortusService,
    private readonly llm: LlmService,
    private readonly judge: JudgeService,
    private readonly auth: LlmAuthService,
  ) {}

  async create(input: JobInput) {
    const defaults = this.judge.policy.content.llm;
    const provider = input.llm_provider || defaults.provider;
    const configured = this.llm.getProvider(provider);
    if (!configured) throw new ApiError(422, 'invalid_input', '등록된 LLM 공급자를 선택하세요.', { field: 'llm_provider' });
    const requestedModel = input.llm_model;
    const fixedModel = defaults.provider_models?.[provider];
    if (defaults.provider_models && !fixedModel) {
      throw new ApiError(422, 'invalid_input', '현재 정책에서 사용할 수 있는 LLM 공급자를 선택하세요.', { field: 'llm_provider' });
    }
    if (fixedModel && requestedModel != null && requestedModel !== fixedModel) {
      throw new ApiError(422, 'invalid_input', '현재 정책에서 설정한 LLM 모델을 사용하세요.', { field: 'llm_model' });
    }
    const model = fixedModel ?? (requestedModel || (provider === defaults.provider ? defaults.model : configured.defaultModel));
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,63}$/.test(model)) {
      throw new ApiError(422, 'invalid_input', 'LLM 모델 식별자를 확인하세요.', { field: 'llm_model' });
    }

    if (input.input_type === 'source_text') await this.requireGenerationQuota();
    if (this.judge.llmRequired && !(await this.auth.healthFor(configured)).logged_in) {
      throw new ApiError(409, 'llm_unavailable', '선택한 LLM CLI의 설치 및 로그인 상태를 확인하세요.', { provider });
    }

    const scriptId = input.input_type === 'shortus_script_id' ? input.shortus_script_id : null;
    const jobId = await this.jobs.create(input.input_type, provider, model, scriptId);
    this.runner.enqueue({ jobId, provider, model }, input);
    return { job_id: jobId, status: 'queued' as const };
  }

  async get(jobId: string) {
    const job = await this.jobs.findById(jobId);
    if (!job) throw new ApiError(404, 'job_not_found', '작업을 찾을 수 없습니다.');
    return {
      ...job,
      progress: job.status === 'judging' ? this.runner.progressFor(job.job_id) : null,
    };
  }

  async getResult(jobId: string) {
    const job = await this.get(jobId);
    if (job.status === 'failed') {
      throw new ApiError(409, 'job_failed', '작업이 실패했습니다.', { failure_code: job.failure_code });
    }
    if (job.status !== 'done') {
      throw new ApiError(409, 'job_not_done', '작업이 아직 진행 중입니다.', { status: job.status });
    }
    const result = await this.evaluations.findDetail(jobId);
    if (!result) throw new ApiError(500, 'internal_error', '완료된 작업의 판정을 찾을 수 없습니다.');
    return result;
  }

  list(query: EvaluationQuery) {
    return this.evaluations.findPage(query);
  }

  private async requireGenerationQuota() {
    const status = await this.shortus.status();
    if (!status.key_configured) throw new ApiError(409, 'shortus_key_missing', '쇼더스 API 키가 설정되지 않았습니다.');
    if (status.key_valid === false) throw new ApiError(409, 'shortus_auth_failed', '쇼더스 API 키를 확인하세요.');
    if (status.error_code) throw new ApiError(503, 'internal_error', '쇼더스 생성 한도를 확인할 수 없습니다.');
    if (status.daily_generation_remaining === 0) {
      throw new ApiError(409, 'shortus_quota_exhausted', '오늘의 쇼더스 대본 생성 횟수를 모두 사용했습니다.');
    }
  }
}
