import { setTimeout as delay } from 'node:timers/promises';
import { asObject } from './script-formatter';

const origin = 'https://shortus.viewus.co.kr';
const windowMs = 60_000;
const requestTimeout = 15_000;
const maxRetries = 3;

class RateLimits {
  private readonly all: number[] = [];
  private readonly create: number[] = [];

  async acquire(isCreate: boolean, deadline: number, signal?: AbortSignal) {
    for (;;) {
      signal?.throwIfAborted();
      const now = Date.now();
      for (const timestamps of [this.all, this.create]) {
        while (timestamps.length && timestamps[0] <= now - windowMs) timestamps.shift();
      }
      const allowedAt = Math.max(this.all[49] === undefined ? now : this.all[0] + windowMs,
        !isCreate || this.create[9] === undefined ? now : this.create[0] + windowMs);
      if (now >= deadline || allowedAt >= deadline) throw new ShortusHttpError(null, null, true);
      if (allowedAt === now) {
        this.all.push(now);
        if (isCreate) this.create.push(now);
        return;
      }
      await delay(allowedAt - now, undefined, { signal });
    }
  }
}

export class ShortusHttpError extends Error {
  constructor(readonly status: number | null, readonly upstream: unknown, readonly timedOut = false) {
    super('쇼더스 요청에 실패했습니다.');
  }
}

function safeResponse(body: string, key: string): unknown {
  const clean = (text: string) => text.replaceAll(key, '[REDACTED]').toWellFormed().replaceAll('\0', '');
  try {
    const value: unknown = JSON.parse(body, (_, item: unknown) => {
      if (typeof item === 'string') return clean(item);
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        return Object.fromEntries(Object.entries(item).map(([name, value]) => [clean(name), value]));
      }
      return item;
    });
    return value;
  } catch {
    return clean(body) || null;
  }
}

function retryDelay(header: string | null, attempt: number) {
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  }
  return 1000 * 2 ** attempt;
}

export function quotaExhausted(error: ShortusHttpError) {
  const response = asObject(error.upstream);
  const details = asObject(response.error ?? response.detail);
  const signals = [response.code, response.message, response.detail, details.code, details.message];
  return signals.some((value) => typeof value === 'string'
    && /daily.{0,30}(limit|quota|exceed|exhaust)|하루.{0,20}한도|일일.{0,20}한도/i.test(value));
}

export class ShortusClient {
  private readonly limits = new RateLimits();

  constructor(private readonly fetchImpl: typeof fetch = fetch, private readonly signal?: AbortSignal) {}

  async request(path: string, key: string, options: { body?: unknown; jobId?: string; deadline?: number } = {}) {
    const isCreate = options.body !== undefined;
    const deadline = options.deadline ?? Date.now() + 90_000;
    for (let attempt = 0; ; attempt++) {
      await this.limits.acquire(isCreate, deadline, this.signal);
      const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
      if (isCreate) {
        headers['Content-Type'] = 'application/json';
        headers['Idempotency-Key'] = options.jobId!;
      }

      let retryAfter: string | null = null;
      let error: ShortusHttpError;
      try {
        const timeout = AbortSignal.timeout(Math.max(1, Math.min(requestTimeout, deadline - Date.now())));
        const response = await this.fetchImpl(new URL(path, origin), {
          method: isCreate ? 'POST' : 'GET',
          headers,
          body: isCreate ? JSON.stringify(options.body) : undefined,
          redirect: 'error',
          signal: this.signal ? AbortSignal.any([timeout, this.signal]) : timeout,
        });
        const upstream = safeResponse(await response.text(), key);
        if (response.ok) return upstream;
        error = new ShortusHttpError(response.status, upstream);
        retryAfter = response.headers.get('Retry-After');
      } catch (cause) {
        this.signal?.throwIfAborted();
        error = new ShortusHttpError(null, null, cause instanceof Error && cause.name === 'TimeoutError');
      }

      const transient = error.status === null || error.status === 429
        || (isCreate && (error.status === 409 || error.status >= 500));
      if (!transient || quotaExhausted(error) || attempt >= maxRetries) throw error;
      const wait = retryDelay(retryAfter, attempt);
      if (Date.now() + wait >= deadline) {
        if (options.deadline) throw new ShortusHttpError(error.status, error.upstream, true);
        throw error;
      }
      await delay(wait, undefined, { signal: this.signal });
    }
  }
}
