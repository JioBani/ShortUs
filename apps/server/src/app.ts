import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DataSource } from 'typeorm';
import { projectDirectory, serverDirectory } from './config';
import { configureHttp } from './http';
import { ApiErrorFilter } from './controllers/api-error';
import { EvaluationsController, HealthController, JobsController, SettingsController } from './controllers/controllers';
import { LlmSettingsController } from './controllers/llm-settings.controller';
import { makeDatabase } from './db/database';
import { EvaluationRepository } from './db/repositories/evaluation.repository';
import { JobRepository } from './db/repositories/job.repository';
import { LlmCallRepository } from './db/repositories/llm-call.repository';
import { PolicyVersionRepository } from './db/repositories/policy-version.repository';
import { JobRunner } from './job/job-runner';
import { JobService } from './job/job.service';
import { checks } from './judge/check-list';
import { JudgeService } from './judge/judge.service';
import { loadPolicy } from './judge/policy';
import { LlmService } from './llm/llm.service';
import type { LlmProvider } from './llm/providers/llm-provider';
import { makeProviders } from './llm/providers/provider-list';
import { ProfileStore } from './llm/auth/cli-profile';
import { LlmAuthService } from './llm/auth/llm-auth.service';
import { cliEnvironment } from './llm/providers/cli-llm-provider';
import { ShortusClient } from './shortus/shortus.client';
import { ShortusService } from './shortus/shortus.service';

interface AppOptions {
  profile?: 'dev' | 'default';
  database?: DataSource;
  shortusFetch?: typeof fetch;
  shortusKey?: string;
  llmProviders?: LlmProvider[];
  logger?: false;
  webDirectory?: string;
  profileDirectory?: string;
}

function judgeVersion() {
  const metadata = JSON.parse(readFileSync(join(serverDirectory, 'package.json'), 'utf8'));
  const result = spawnSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: projectDirectory, timeout: 2000, windowsHide: true, encoding: 'utf8', env: cliEnvironment('codex', false),
  });
  const commit = result.status === 0 ? result.stdout.trim() : 'unknown';
  return `${metadata.version}+${commit}`;
}

export async function createApp(options: AppOptions = {}) {
  const isDev = (options.profile ?? process.env.APP_PROFILE) === 'dev';
  const registered = isDev ? (await import('./judge/dev-check-list.js')).devChecks : checks;
  const policy = loadPolicy(join(serverDirectory, 'config', isDev ? 'policy.dev.json' : 'policy.json'), registered);

  const database = options.database ?? makeDatabase();
  const shutdown = new AbortController();
  const client = new ShortusClient(options.shortusFetch, shutdown.signal);
  const shortus = new ShortusService(client, options.shortusKey ?? process.env.SHORTUS_API_KEY, shutdown.signal);
  const mode = process.env.LLM_PROFILE ?? 'app';
  if (mode !== 'app' && mode !== 'system') throw new Error('Invalid LLM_PROFILE');
  const profileStore = !options.llmProviders && mode === 'app' ? new ProfileStore(options.profileDirectory) : undefined;
  const { providers, auth } = options.llmProviders
    ? { providers: options.llmProviders, auth: new Map() }
    : makeProviders(mode, profileStore);
  const llm = new LlmService(providers, new LlmCallRepository(database), shutdown.signal);
  if (!llm.getProvider(policy.content.llm.provider)) throw new Error('Unknown policy LLM provider');
  const judge = new JudgeService(policy, registered, llm, judgeVersion());
  const jobs = new JobRepository(database);
  const evaluations = new EvaluationRepository(database);
  const runner = new JobRunner(jobs, evaluations, shortus, judge);
  const llmAuth = new LlmAuthService(providers, auth, provider => runner.isBusy(provider), shutdown.signal);
  const jobService = new JobService(jobs, evaluations, runner, shortus, llm, judge, llmAuth);
  let releaseProfile: (() => void) | undefined;

  @Module({
    controllers: [JobsController, EvaluationsController, HealthController, SettingsController, LlmSettingsController],
    providers: [
      { provide: JobService, useValue: jobService },
      { provide: ShortusService, useValue: shortus },
      { provide: LlmService, useValue: llm },
      { provide: LlmAuthService, useValue: llmAuth },
      { provide: JudgeService, useValue: judge },
      { provide: 'databaseShutdown', useValue: {
        onModuleDestroy: async () => {
          runner.stop();
          shutdown.abort();
          await llmAuth.stop();
        },
        onApplicationShutdown: async () => {
          try {
            await runner.waitForIdle();
            await database.destroy();
          } finally {
            releaseProfile?.();
          }
        },
      } },
    ],
  })
  class AppModule {}

  try {
    releaseProfile = profileStore?.acquire();
    await profileStore?.cleanUnselected();
    if (!database.isInitialized) await database.initialize();
    await jobs.interruptUnfinished();
    await new PolicyVersionRepository(database).register(policy);
    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
      abortOnError: false, logger: options.logger, bodyParser: false,
    });
    configureHttp(app, options.webDirectory ?? join(projectDirectory, 'apps/web/dist'));
    app.useBodyParser('json', { limit: '2mb' });
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new ApiErrorFilter());
    return app;
  } catch (error) {
    releaseProfile?.();
    if (database.isInitialized) await database.destroy();
    throw error;
  }
}
