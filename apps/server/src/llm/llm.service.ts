import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { performance } from 'node:perf_hooks';
import type { CallRecord, LlmCallRepository } from '../db/repositories/llm-call.repository';
import type { LlmAttemptEvent, LlmPort, LlmRequest, LlmResult, RawOutput } from './llm-types';
import type { LlmProvider } from './providers/llm-provider';

function notifyAttempt(request: LlmRequest, event: LlmAttemptEvent) {
  try { request.onAttempt?.(event); } catch { /* Progress cannot interrupt a call. */ }
}

export class LlmService implements LlmPort {
  private active = 0;
  private readonly waiting: Array<() => void> = [];
  private readonly validator = addFormats(new Ajv({ strict: true }));

  constructor(
    private readonly providers: LlmProvider[],
    private readonly calls: Pick<LlmCallRepository, 'append'>,
    private readonly signal?: AbortSignal,
  ) {}

  getProvider(id: string) {
    return this.providers.find((provider) => provider.id === id);
  }

  status() {
    return Promise.all(this.providers.map((provider) => this.statusOf(provider)));
  }

  statusOf(provider: LlmProvider) {
    return provider.status(this.signal);
  }

  async run(request: LlmRequest): Promise<LlmResult> {
    const provider = this.getProvider(request.provider);
    if (!provider) throw new Error('Unknown LLM provider');
    const validate = this.validator.compile(request.schema);

    if (this.active < 4) this.active++;
    else await new Promise<void>((resolve) => this.waiting.push(resolve));

    try {
      let lastStatus: CallRecord['status'] = 'process_error';
      for (let attempt = 1; attempt <= 2; attempt++) {
        if (this.signal?.aborted) return { ok: false, callStatus: 'process_error' };
        notifyAttempt(request, { phase: 'started', attempt });
        const started = performance.now();
        try {
          let raw: RawOutput;
          try {
            raw = await provider.execute(request, this.signal);
          } catch {
            raw = { callStatus: 'process_error', text: null, usage: null };
          }
          if (this.signal?.aborted) return { ok: false, callStatus: 'process_error' };
          lastStatus = raw.callStatus;
          if (lastStatus === 'ok' && !validate(raw.parsed)) lastStatus = 'schema_error';
          await this.calls.append(request, {
            attempt,
            rawOutput: raw.text?.replaceAll('\0', '\uFFFD') ?? null,
            parsed: lastStatus === 'ok' ? raw.parsed : null,
            status: lastStatus,
            latencyMs: Math.round(performance.now() - started),
            usage: raw.usage,
          });
          if (lastStatus === 'ok') return { ok: true, output: raw.parsed };
        } finally {
          notifyAttempt(request, { phase: 'finished', attempt });
        }
      }
      return { ok: false, callStatus: lastStatus };
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }
}
