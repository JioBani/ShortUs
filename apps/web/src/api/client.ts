import { createApiClient } from './client.generated';
import type { components, paths } from './schema.generated';

export type Schema = components['schemas'];

class ApiProblem extends Error {
  constructor(message: string, readonly status?: number) {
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
  throw new ApiProblem(error?.error?.message ?? `서버 요청이 실패했습니다. (HTTP ${response.status})`, response.status);
}

export function errorMessage(error: unknown) {
  if (error instanceof ApiProblem) return error.message;
  return '요청을 처리할 수 없습니다. 잠시 후 다시 시도해 주세요.';
}

export const api = {
  health: async (signal?: AbortSignal) => unwrap(await client.getIntegrationHealth({ signal })),
  create: async (body: Schema['JobCreateRequest']) => unwrap(await client.createJob({ body })),
  job: async (jobId: string, signal?: AbortSignal) =>
    unwrap(await client.getJob({ params: { path: { jobId } }, signal })),
  result: async (jobId: string, signal?: AbortSignal) =>
    unwrap(await client.getJobResult({ params: { path: { jobId } }, signal })),
  evaluations: async (query: NonNullable<paths['/evaluations']['get']['parameters']['query']>, signal?: AbortSignal) =>
    unwrap(await client.listEvaluations({ params: { query }, signal })),
  saveKey: async (api_key: string) => {
    unwrap(await client.setShortusKey({ body: { api_key } }));
  },
};
