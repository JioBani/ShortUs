import { performance } from 'node:perf_hooks';
import { ApiError } from '../../controllers/api-error';
import type { LlmProvider } from '../providers/llm-provider';
import { ConnectFailure } from './codex-device';
import type { CliAuth, ConnectMethod, WaitingFields } from './provider-auth';

type SessionState = 'starting' | 'waiting' | 'verifying' | 'connected' | 'failed' | 'expired' | 'canceled';
type SessionError = ConnectFailure['code'] | 'expired';

export interface ConnectSession {
  provider: string;
  state: SessionState;
  method: ConnectMethod;
  verification_url: string | null;
  user_code: string | null;
  command: string | null;
  expires_at: string;
  error_code: SessionError | null;
}

type ActiveConnection = {
  provider: string;
  controller: AbortController;
  task: Promise<void>;
};
type AuthState = 'not_installed' | 'disconnected' | 'connecting' | 'connected' | 'failed';
type AuthMode = 'subscription' | 'api_key' | null;

export class LlmAuthService {
  private readonly sessions = new Map<string, ConnectSession>();
  private readonly statuses = new Map<string, { expires: number; result: ReturnType<LlmProvider['status']> }>();
  private readonly verified = new Map<string, string>();
  private readonly tests = new Set<string>();
  private active?: ActiveConnection;
  private closing = false;

  constructor(
    private readonly providers: LlmProvider[],
    private readonly auth: ReadonlyMap<string, CliAuth>,
    private readonly jobIsBusy: (provider: string) => boolean,
    private readonly signal: AbortSignal,
  ) {}

  health() {
    return Promise.all(this.providers.map(provider => this.healthFor(provider)));
  }

  async healthFor(provider: LlmProvider) {
    const auth = this.auth.get(provider.id);
    const info = await this.cachedStatus(provider);
    const session = this.sessions.get(provider.id);
    const apiKey = Boolean(auth?.profile.apiKey());
    const mode: AuthMode = !info.installed ? null : apiKey ? 'api_key' : info.logged_in ? 'subscription' : null;
    let state: AuthState;
    if (!info.installed) state = 'not_installed';
    else if (this.active?.provider === provider.id) state = 'connecting';
    else if (mode) state = 'connected';
    else if (session?.state === 'failed' || session?.state === 'expired') state = 'failed';
    else state = 'disconnected';
    return {
      ...info, state, logged_in: state === 'connected', auth_mode: state === 'connected' ? mode : null,
      error_code: state === 'connected' ? null : 'llm_unavailable',
      verified_at: state === 'connected' ? this.verified.get(provider.id) ?? null : null,
      profile: auth?.profile.mode ?? 'system',
      methods: auth?.profile.mode === 'app' ? auth.methods : [],
      setup_command: info.installed ? null : auth?.setupCommand() ?? null,
    };
  }

  async connect(id: string): Promise<ConnectSession> {
    const provider = this.provider(id);
    const auth = this.applicationAuth(id);
    this.assertNoConnection();
    this.assertIdle(id);
    const status = await this.healthFor(provider);
    this.assertNoConnection();
    this.assertIdle(id);
    if (!status.installed) throw new ApiError(409, 'cli_not_installed', 'CLI를 설치한 뒤 연결하세요.');
    if (status.logged_in) throw new ApiError(409, 'already_connected', '이미 연결된 공급자입니다.');

    const expires = new Date(Date.now() + auth.limitMs).toISOString();
    const session: ConnectSession = {
      provider: id, state: 'starting', method: auth.method,
      verification_url: null, user_code: null, command: null, expires_at: expires, error_code: null,
    };
    const candidate = auth.profile.begin(expires);
    const controller = new AbortController();
    this.sessions.set(id, session);
    const handle: ActiveConnection = { provider: id, controller, task: Promise.resolve() };
    this.active = handle;
    const timer = setTimeout(() => {
      this.transition(session, 'expired', 'expired');
      controller.abort();
    }, auth.limitMs);
    handle.task = this.finishConnection(handle, auth, session, candidate, timer);
    return { ...session };
  }

  session(id: string) {
    this.applicationAuth(id);
    const session = this.sessions.get(id);
    if (!session) throw new ApiError(404, 'no_connect_session', '연결 세션을 찾을 수 없습니다.');
    return { ...session };
  }

  async cancel(id: string) {
    this.session(id);
    const handle = this.active;
    if (handle?.provider !== id) return;
    this.transition(this.sessions.get(id)!, 'canceled');
    handle.controller.abort();
    await handle.task;
  }

  async disconnect(id: string) {
    const auth = this.applicationAuth(id);
    this.assertIdle(id);
    if (auth.profile.apiKey()) throw new ApiError(409, 'method_not_supported', 'API 키를 먼저 지우세요.');
    await auth.profile.unlink();
    this.sessions.delete(id);
    this.changed(id);
  }

  async test(id: string) {
    const provider = this.provider(id);
    this.assertIdle(id);
    const status = await this.healthFor(provider);
    this.assertIdle(id);
    if (!status.installed) throw new ApiError(409, 'cli_not_installed', 'CLI를 설치한 뒤 동작을 확인하세요.');
    if (!status.logged_in) throw new ApiError(409, 'llm_unavailable', '공급자를 연결한 뒤 동작을 확인하세요.');
    this.tests.add(id);
    const started = performance.now();
    try {
      const out = await provider.execute({
        jobId: '', callId: 'connection_test', provider: id, model: provider.defaultModel,
        prompt: 'Return the JSON object {"ok":true}.', effort: 'low', timeoutMs: 30_000,
        schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false },
      }, this.signal, 'test').catch(() => null);

      const ok = out?.callStatus === 'ok' && (out.parsed as { ok?: unknown } | null)?.ok === true;
      if (ok) this.verified.set(id, new Date().toISOString());
      else this.verified.delete(id);
      const errorCode = ok ? null : out?.callStatus === 'timeout' ? 'timeout'
        : out?.authenticationFailed ? 'llm_auth_failed' : 'process_error';
      return { ok, model: provider.defaultModel, latency_ms: Math.round(performance.now() - started), error_code: errorCode };
    } finally {
      this.tests.delete(id);
    }
  }

  setApiKey(id: string, key: string | null) {
    const auth = this.applicationAuth(id);
    if (!auth.methods.includes('api_key')) {
      throw new ApiError(409, 'method_not_supported', '이 공급자는 현재 API 키 연결을 지원하지 않습니다.');
    }
    this.assertIdle(id);
    auth.profile.setKey(key);
    this.sessions.delete(id);
    this.changed(id);
  }

  async stop() {
    this.closing = true;
    const handle = this.active;
    if (!handle) return;
    this.transition(this.sessions.get(handle.provider)!, 'canceled');
    handle.controller.abort();
    await handle.task;
  }

  private async finishConnection(
    handle: ActiveConnection, auth: CliAuth, session: ConnectSession, candidate: string, timer: NodeJS.Timeout,
  ) {
    const signal = handle.controller.signal;
    try {
      const saved = await auth.login(candidate, signal, (fields: WaitingFields) => {
        if (signal.aborted) return;
        this.transition(session, 'waiting');
        Object.assign(session, fields);
      });
      signal.throwIfAborted();
      this.transition(session, 'verifying');
      if (!saved) await auth.verify(candidate, signal);
      signal.throwIfAborted();
      auth.profile.promote(candidate);
      this.transition(session, 'connected');
    } catch (error) {
      if (!signal.aborted) this.transition(session, 'failed', error instanceof ConnectFailure ? error.code : 'process_error');
      await auth.profile.abandon(candidate).catch(() => {});
    } finally {
      clearTimeout(timer);
      this.changed(handle.provider);
      if (this.active === handle) this.active = undefined;
    }
  }

  private transition(session: ConnectSession, state: SessionState, code: SessionError | null = null) {
    session.state = state;
    session.error_code = code;
    session.verification_url = session.user_code = session.command = null;
  }

  private changed(id: string) {
    this.verified.delete(id);
    this.statuses.delete(id);
  }

  private cachedStatus(provider: LlmProvider) {
    const cached = this.statuses.get(provider.id);
    if (cached && cached.expires > Date.now()) return cached.result;
    const auth = this.auth.get(provider.id);
    const result = (auth ? auth.status(this.signal) : provider.status(this.signal)).catch(() => ({
      provider: provider.id, default_model: provider.defaultModel, installed: false,
      logged_in: false, version: null, error_code: 'llm_unavailable' as const,
    }));
    this.statuses.set(provider.id, { result, expires: Date.now() + 30_000 });
    return result;
  }

  private provider(id: string) {
    const selected = this.providers.find(provider => provider.id === id);
    if (!selected) throw new ApiError(404, 'provider_not_found', 'LLM 공급자를 찾을 수 없습니다.');
    return selected;
  }

  private applicationAuth(id: string) {
    this.provider(id);
    const auth = this.auth.get(id);
    if (!auth || auth.profile.mode === 'system') {
      throw new ApiError(409, 'profile_system', '이 PC의 기존 로그인을 사용 중입니다.');
    }
    return auth;
  }

  private assertNoConnection() {
    if (this.closing || this.active) throw new ApiError(409, 'connect_in_progress', '다른 연결이 진행 중입니다.');
  }

  private assertIdle(id: string) {
    if (this.active?.provider === id || this.tests.has(id) || this.jobIsBusy(id)) {
      throw new ApiError(409, 'provider_busy', '이 공급자를 사용하는 판정 또는 연결이 진행 중입니다.');
    }
  }
}
