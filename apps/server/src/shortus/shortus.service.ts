import { setTimeout as delay } from 'node:timers/promises';
import type { Section } from '@shortus/contract';
import type { JobFailureCode, JobInput, SourceInput, SourceType } from '../job/job-types';
import { ShortusClient, ShortusHttpError, quotaExhausted } from './shortus.client';
import { asObject, toSections } from './script-formatter';

const generationParams = { script_mode: 'rewrite', target_sec: 35, hook_intensity: 'high', auto: { enabled: false } };
const pollingMs = 180_000;
type ShortusErrorCode = Extract<JobFailureCode, `shortus_${string}`>;

export interface Collected {
  source: { title: string | null; body: string; sourceType: SourceType | null; textSourceId: string | null } | null;
  script: { raw: unknown; sections: Section[]; generationParams: Record<string, unknown> | null; scriptId: string | null };
}

export class CollectionError extends Error {
  constructor(
    readonly code: ShortusErrorCode,
    message: string,
    readonly httpStatus: number | null = null,
    readonly upstream: unknown = null,
  ) {
    super(message);
  }
}

function autoTitle(body: string) {
  const line = body.split(/\r?\n/).map((part) => part.trim()).find(Boolean) ?? '';
  return Array.from(line).slice(0, 50).join('');
}

function asId(value: unknown) {
  return typeof value === 'string' && value.length > 0 && value.length <= 64 ? value : null;
}

function asCount(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function validKeyFormat(key: string) {
  return /^[!-~]+$/.test(key);
}

function formatError(error: ShortusHttpError): CollectionError {
  const wrap = (code: ShortusErrorCode, message: string) =>
    new CollectionError(code, message, error.status, error.upstream);
  if (error.timedOut) return wrap('shortus_timeout', '쇼더스 응답 시간이 초과됐습니다.');
  if (error.status === 401 || error.status === 403) return wrap('shortus_auth_failed', '쇼더스 API 키를 확인하세요.');
  if (error.status === 404) return wrap('shortus_not_found', '쇼더스에서 대본 또는 원문을 찾을 수 없습니다.');
  if (quotaExhausted(error)) return wrap('shortus_quota_exhausted', '오늘의 쇼더스 대본 생성 횟수를 모두 사용했습니다.');
  if (error.status === 409 || error.status === 429) return wrap('shortus_busy', '쇼더스가 바쁩니다. 잠시 후 다시 시도하세요.');
  return wrap('shortus_generation_failed', '쇼더스가 대본 수집 요청을 처리하지 못했습니다.');
}

export class ShortusService {
  constructor(private readonly client: ShortusClient, private key = '', private readonly signal?: AbortSignal) {}

  async status() {
    const key = this.key;
    const initial = {
      key_configured: Boolean(key),
      daily_generation_remaining: null,
      daily_generation_limit: null,
      credits: null,
    };
    if (!key) return { ...initial, key_valid: null, error_code: 'shortus_key_missing' };
    if (!validKeyFormat(key)) return { ...initial, key_valid: false, error_code: 'shortus_auth_failed' };

    try {
      return { key_configured: true, key_valid: true, error_code: null, ...await this.quota(key) };
    } catch (error) {
      const authFailed = error instanceof ShortusHttpError && (error.status === 401 || error.status === 403);
      return { ...initial, key_valid: authFailed ? false : null, error_code: authFailed ? 'shortus_auth_failed' : 'internal_error' };
    }
  }

  async setKey(key: string) {
    if (!validKeyFormat(key)) return false;
    try {
      await this.quota(key);
      this.key = key;
      return true;
    } catch {
      return false;
    }
  }

  async collect(input: JobInput, jobId: string, onScriptId: (id: string) => Promise<void>): Promise<Collected> {
    const sourceType = input.source_type ?? null;
    if (input.input_type === 'script_json') {
      const params = asObject(input.script.generation_params);
      return {
        source: input.source ? { ...input.source, sourceType, textSourceId: null } : null,
        script: { raw: input.script, sections: toSections(input.script)!, generationParams: Object.keys(params).length ? params : null, scriptId: null },
      };
    }

    const key = this.key;
    if (!key || !validKeyFormat(key)) throw new CollectionError('shortus_auth_failed', '쇼더스 API 키를 확인하세요.');

    try {
      if (input.input_type === 'shortus_script_id') {
        return await this.lookup(input.shortus_script_id, key, sourceType);
      }

      const created = await this.createScript(input.source, jobId, key);
      await onScriptId(created.scriptId);
      const raw = await this.poll(created.scriptId, key);
      return {
        source: { ...input.source, sourceType, textSourceId: created.textSourceId },
        script: { raw, sections: this.requireSections(raw), generationParams, scriptId: created.scriptId },
      };
    } catch (error) {
      if (error instanceof ShortusHttpError) throw formatError(error);
      throw error;
    }
  }

  private async quota(key: string) {
    const raw = asObject(await this.client.request('/v1/meta/quota-status', key));
    const daily = asObject(raw.daily_t2s_starts);
    const limit = asCount(daily.limit);
    const used = asCount(daily.used);
    if (limit === null || used === null) throw new ShortusHttpError(null, null);
    return {
      daily_generation_remaining: Math.max(0, limit - used),
      daily_generation_limit: limit,
      credits: asCount(asObject(raw.credits).remaining),
    };
  }

  private async createScript(source: SourceInput, jobId: string, key: string) {
    const body = {
      title: source.title ?? autoTitle(source.body),
      body: source.body,
      language: 'ko',
      start_params: generationParams,
    };
    const raw = await this.client.request('/v1/t2s/text-sources', key, { body, jobId });
    const created = asObject(raw);
    const scriptId = asId(created.script_id);
    if (!scriptId) {
      throw new CollectionError('shortus_generation_failed', '쇼더스에서 생성한 대본 ID를 받지 못했습니다.', null, raw);
    }
    return { textSourceId: asId(created.id), scriptId };
  }

  private async lookup(scriptId: string, key: string, sourceType: SourceType | null): Promise<Collected> {
    const raw = await this.getScript(scriptId, key);
    const sections = this.requireSections(raw);
    const result = asObject(raw);
    const textSourceId = asId(result.text_source_id);
    let source: Collected['source'] = null;
    if (textSourceId) {
      const data = asObject(await this.client.request(`/v1/t2s/text-sources/${encodeURIComponent(textSourceId)}`, key));
      if (typeof data.body === 'string') {
        const title = typeof data.title === 'string' && data.title.trim() && data.title !== autoTitle(data.body) ? data.title : null;
        source = { title, body: data.body, sourceType, textSourceId };
      }
    }
    return { source, script: { raw, sections, generationParams: null, scriptId } };
  }

  private getScript(scriptId: string, key: string, deadline?: number) {
    return this.client.request(`/v1/t2s/scripts/${encodeURIComponent(scriptId)}`, key, { deadline });
  }

  private async poll(scriptId: string, key: string) {
    const deadline = Date.now() + pollingMs;
    let latest: unknown = null;
    while (Date.now() < deadline) {
      latest = await this.getScript(scriptId, key, deadline);
      const result = asObject(latest);
      if (result.status === 'draft') {
        if (typeof result.full_text !== 'string' || !result.full_text.trim()) {
          throw new CollectionError('shortus_generation_failed', '완료된 대본의 본문이 비어 있습니다.', null, latest);
        }
        return latest;
      }
      if (result.status === 'failed' || result.status === 'error' || !result.status) {
        throw new CollectionError('shortus_generation_failed', '쇼더스 대본 생성이 실패했습니다.', null, latest);
      }
      const seconds = asCount(result.poll_after_seconds);
      await delay(Math.max(0, Math.min(deadline - Date.now(), 1000 * (seconds || 5))), undefined, { signal: this.signal });
    }
    throw new CollectionError('shortus_timeout', '3분 안에 대본 생성이 끝나지 않았습니다.', null, latest);
  }

  private requireSections(raw: unknown) {
    const sections = toSections(raw);
    if (!sections?.length || sections.some(({ text }) => !text.length)) {
      throw new CollectionError('shortus_generation_failed', '쇼더스 대본의 섹션이 비어 있거나 형식이 잘못됐습니다.', null, raw);
    }
    return sections;
  }
}
