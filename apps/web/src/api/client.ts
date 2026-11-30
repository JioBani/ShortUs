import { createApiClient } from './client.generated';
import type { components, paths } from './schema.generated';

export type Schema = components['schemas'];
type EvaluationQuery = NonNullable<paths['/evaluations']['get']['parameters']['query']>;
export type DemoFilter = NonNullable<EvaluationQuery['demo']>;

class ApiProblem extends Error {
  constructor(message: string, readonly status?: number, readonly code?: Schema['ApiErrorCode']) {
    super(message);
  }
}

const client = createApiClient({
  baseUrl: '/api',
  async fetch(request) {
    try {
      return await fetch(request);
    } catch (error) {
      if (request.signal.aborted) throw error;
      throw new ApiProblem('판정 서버에 연결할 수 없습니다. 서버가 실행 중인지 확인해 주세요.');
    }
  },
});

function unwrap<T>({ data, error, response }: { data?: T; error?: Schema['ErrorResponse']; response: Response }): T {
  if (response.ok) return data as T;
  if (!error && (response.status === 500 || response.status === 502 || response.status === 503)) {
    throw new ApiProblem('판정 서버에 연결할 수 없습니다. 서버가 실행 중인지 확인해 주세요.', response.status);
  }
  throw new ApiProblem(error?.error?.message ?? `서버 요청이 실패했습니다. (HTTP ${response.status})`, response.status, error?.error?.code);
}

export function errorMessage(error: unknown) {
  if (error instanceof ApiProblem) return error.message;
  return '요청을 처리할 수 없습니다. 잠시 후 다시 시도해 주세요.';
}

const llmProblems: Partial<Record<Schema['ApiErrorCode'], string>> = {
  provider_not_found: '등록된 공급자를 찾을 수 없습니다.',
  cli_not_installed: 'CLI를 설치한 뒤 다시 시도해 주세요.',
  profile_system: '이 PC의 기존 로그인을 사용하는 동안에는 설정을 변경할 수 없습니다.',
  connect_in_progress: '진행 중인 연결을 마치거나 취소한 뒤 다시 시도해 주세요.',
  already_connected: '이미 연결되어 있습니다. 연동 상태를 다시 확인해 주세요.',
  no_connect_session: '진행 중인 연결을 찾을 수 없습니다.',
  provider_busy: '실행 중인 판정 또는 연결이 끝난 뒤 다시 시도해 주세요.',
  method_not_supported: '이 공급자는 해당 연결 방식을 지원하지 않습니다.',
  llm_auth_failed: '연결에 사용한 로그인이나 API 키를 확인해 주세요.',
};

export function llmErrorMessage(error: unknown) {
  if (error instanceof ApiProblem) {
    if (error.code && llmProblems[error.code]) return llmProblems[error.code]!;
    if (!error.status) return error.message;
  }
  return 'LLM 설정 요청을 처리할 수 없습니다. 잠시 후 다시 시도해 주세요.';
}

function llmParams(provider: string) {
  return { path: { provider } };
}

export const api = {
  health: async (signal?: AbortSignal) => unwrap(await client.getIntegrationHealth({ signal })),
  create: async (body: Schema['JobCreateRequest']) => unwrap(await client.createJob({ body })),
  job: async (jobId: string, signal?: AbortSignal) =>
    unwrap(await client.getJob({ params: { path: { jobId } }, signal })),
  result: async (jobId: string, signal?: AbortSignal) =>
    unwrap(await client.getJobResult({ params: { path: { jobId } }, signal })),
  evaluations: async (query: EvaluationQuery, signal?: AbortSignal) =>
    unwrap(await client.listEvaluations({ params: { query }, signal })),
  saveKey: async (api_key: string) => {
    unwrap(await client.setShortusKey({ body: { api_key } }));
  },
  startLlmConnect: async (provider: string) =>
    unwrap(await client.startLlmConnect({ params: llmParams(provider), body: {}, cache: 'no-store' })),
  getLlmConnect: async (provider: string, signal: AbortSignal) => {
    try {
      return unwrap(await client.getLlmConnect({ params: llmParams(provider), signal, cache: 'no-store' }));
    } catch (error) {
      if (error instanceof ApiProblem && error.code === 'no_connect_session') return null;
      throw error;
    }
  },
  cancelLlmConnect: async (provider: string) =>
    unwrap(await client.cancelLlmConnect({ params: llmParams(provider) })),
  disconnectLlm: async (provider: string) =>
    unwrap(await client.disconnectLlm({ params: llmParams(provider) })),
  testLlm: async (provider: string) =>
    unwrap(await client.testLlm({ params: llmParams(provider), body: {} })),
  setLlmApiKey: async (provider: string, api_key: string) =>
    unwrap(await client.setLlmApiKey({ params: llmParams(provider), body: { api_key } })),
  clearLlmApiKey: async (provider: string) =>
    unwrap(await client.clearLlmApiKey({ params: llmParams(provider) })),
};
