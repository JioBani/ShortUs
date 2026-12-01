import { Body, Controller, Get, Header, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { JobService } from '../job/job.service';
import { JudgeService } from '../judge/judge.service';
import { kiwiResourceStatus } from '../judge/shared/kiwi';
import { LlmAuthService } from '../llm/auth/llm-auth.service';
import { ShortusService } from '../shortus/shortus.service';
import { ApiError } from './api-error';
import { readEvaluationQuery, readJob, readKey, requireJobId } from './dto';

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobService) {}

  @Post()
  @HttpCode(202)
  create(@Body() body: unknown) {
    return this.jobs.create(readJob(body));
  }

  @Get(':jobId')
  @Header('Cache-Control', 'no-store')
  get(@Param('jobId') id: string) {
    return this.jobs.get(requireJobId(id));
  }

  @Get(':jobId/result')
  getResult(@Param('jobId') id: string) {
    return this.jobs.getResult(requireJobId(id));
  }
}

@Controller('evaluations')
export class EvaluationsController {
  constructor(private readonly jobs: JobService) {}

  @Get()
  list(@Query() query: unknown) {
    return this.jobs.list(readEvaluationQuery(query));
  }
}

@Controller('health')
export class HealthController {
  constructor(private readonly shortus: ShortusService, private readonly auth: LlmAuthService, private readonly judge: JudgeService) {}

  @Get('integrations')
  async integrations() {
    const [shortus, llm] = await Promise.all([this.shortus.status(), this.auth.health()]);
    const { provider, provider_models: fixedModels } = this.judge.policy.content.llm;
    return {
      shortus,
      llm: llm.map(status => ({
        ...status, default_model: fixedModels?.[status.provider] ?? status.default_model,
      })),
      default_provider: provider, model_locked: Boolean(fixedModels), resources: [kiwiResourceStatus()],
      llm_required: this.judge.llmRequired, checked_at: new Date().toISOString(),
    };
  }
}

@Controller('settings')
export class SettingsController {
  constructor(private readonly shortus: ShortusService) {}

  @Put('shortus-key')
  @HttpCode(204)
  async setShortusKey(@Body() body: unknown) {
    if (!await this.shortus.setKey(readKey(body))) {
      throw new ApiError(422, 'shortus_auth_failed', '쇼더스 API 키를 검증할 수 없습니다.');
    }
  }
}
