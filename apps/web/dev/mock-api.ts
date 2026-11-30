import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { parse } from 'yaml';
import type { Schema } from '../src/api/client';

type MockJob = { created: number; input: Schema['JobCreateRequest'] };

function send(response: ServerResponse, status: number, body?: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(body === undefined ? undefined : JSON.stringify(body));
}

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function mockApi(contractPath: URL): Plugin {
  const contract = parse(readFileSync(contractPath, 'utf8'));
  const example = (path: string) => contract.paths[path].get.responses['200'].content['application/json'].example;
  const health: Schema['IntegrationHealth'] = example('/health/integrations');
  const connectExample: Schema['ConnectSession'] = example('/settings/llm/{provider}/connect');
  const sample: Schema['EvaluationDetail'] = example('/jobs/{jobId}/result');
  const page: Schema['EvaluationPage'] = example('/evaluations');
  const jobs = new Map<string, MockJob>();
  const sessions = new Map<string, Schema['ConnectSession']>();
  const subscriptionProviders = new Set(health.llm.filter((provider) => provider.auth_mode === 'subscription').map(({ provider }) => provider));

  function detail(jobId: string, job: MockJob): Schema['EvaluationDetail'] {
    const source = job.input.input_type !== 'shortus_script_id' && job.input.source
      ? { ...sample.source!, ...job.input.source, title: job.input.source.title ?? null, source_type: job.input.source_type ?? null }
      : null;
    const script = job.input.input_type === 'script_json' ? {
      ...sample.script, shortus_script_id: null,
      sections: job.input.script.sections.map((section, index) => ({ ...section, index: index + 1 })),
    } : sample.script;

    return {
      ...sample, source, script, job_id: jobId, evaluation_id: jobId,
      decision: 'REVIEW', reason_codes: ['no_gate_passed'], checks: [], gate_check_ids: [], llm_calls: [],
      llm: { provider: job.input.llm_provider ?? sample.llm.provider, model: sample.llm.model },
      created_at: new Date(job.created).toISOString(),
    };
  }

  return {
    name: 'development-mock-api',
    configureServer(server) {
      server.middlewares.use('/api', async (request, response) => {
        const url = new URL(request.url ?? '/', 'http://localhost');
        const path = url.pathname;
        try {
          if (path === '/health/integrations') return send(response, 200, { ...health, checked_at: new Date().toISOString() });
          const llmPath = /^\/settings\/llm\/([^/]+)\/(connect|connection|test|api-key)$/.exec(path);
          if (llmPath) {
            const provider = health.llm.find((item) => item.provider === decodeURIComponent(llmPath[1]));
            if (!provider) return send(response, 404, { error: { code: 'provider_not_found', message: '공급자를 찾을 수 없습니다.' } });
            const id = provider.provider;
            const command = llmPath[2];
            const session = sessions.get(id);
            if (command === 'connect' && request.method === 'GET') {
              response.setHeader('Cache-Control', 'no-store');
              return session ? send(response, 200, session) : send(response, 404, { error: { code: 'no_connect_session', message: '연결 세션이 없습니다.' } });
            }
            if (command === 'connect' && request.method === 'POST') {
              if (health.llm.some((item) => item.state === 'connecting')) {
                return send(response, 409, { error: { code: 'connect_in_progress', message: '다른 연결이 진행 중입니다.' } });
              }
              const next: Schema['ConnectSession'] = {
                ...connectExample, provider: id, expires_at: new Date(Date.now() + 900_000).toISOString(),
              };
              if (provider.methods.includes('terminal')) {
                Object.assign(next, {
                  method: 'terminal', verification_url: null, user_code: null,
                  command: 'node -e "console.log(\'Development mock login\')"',
                });
              }
              sessions.set(id, next);
              provider.state = 'connecting';
              response.setHeader('Cache-Control', 'no-store');
              return send(response, 202, next);
            }
            if (command === 'connect' && request.method === 'DELETE' && session) {
              sessions.set(id, { ...session, state: 'canceled', verification_url: null, user_code: null, command: null });
              provider.state = 'disconnected';
              return send(response, 204);
            }
            if (command === 'test' && request.method === 'POST') {
              provider.verified_at = new Date().toISOString();
              return send(response, 200, { ok: true, model: provider.default_model, latency_ms: 250, error_code: null });
            }
            if (command === 'api-key' && request.method === 'PUT') {
              await readBody(request);
              Object.assign(provider, { auth_mode: 'api_key', state: 'connected', logged_in: true, verified_at: null });
              return send(response, 204);
            }
            if (request.method === 'DELETE' && (command === 'connection' || command === 'api-key')) {
              if (command === 'connection') subscriptionProviders.delete(id);
              const hasSubscription = subscriptionProviders.has(id);
              Object.assign(provider, {
                auth_mode: hasSubscription ? 'subscription' : null, state: hasSubscription ? 'connected' : 'disconnected',
                logged_in: hasSubscription, verified_at: null,
              });
              sessions.delete(id);
              return send(response, 204);
            }
          }
          if (path === '/settings/shortus-key' && request.method === 'PUT') {
            await readBody(request);
            return send(response, 204);
          }
          if (path === '/jobs' && request.method === 'POST') {
            const input = await readBody(request) as Schema['JobCreateRequest'];
            const job_id = randomUUID();
            jobs.set(job_id, { created: Date.now(), input });
            return send(response, 202, { job_id, status: 'queued' });
          }
          if (path === '/evaluations') {
            const decision = url.searchParams.get('decision');
            const from = url.searchParams.get('from');
            const to = url.searchParams.get('to');
            const demo = url.searchParams.get('demo') ?? 'include';
            const current = Number(url.searchParams.get('page') ?? 1);
            const generated = Array.from(jobs).filter(([, job]) => Date.now() - job.created >= 5000).reverse()
              .map(([id, job]) => {
                const result = detail(id, job);
                return {
                  evaluation_id: result.evaluation_id, job_id: id, decision: result.decision, reason_codes: result.reason_codes,
                  shortus_script_id: result.script.shortus_script_id, source_title: result.source?.title ?? null,
                  source_type: result.source?.source_type ?? null, policy_label: result.versions.policy_label,
                  llm_provider: result.llm.provider, is_demo: result.is_demo, created_at: result.created_at,
                };
              });
            const items = [...generated, ...page.items].filter((item) => (demo === 'include' || item.is_demo === (demo === 'only'))
              && (!decision || item.decision === decision)
              && (!from || item.created_at >= from) && (!to || item.created_at < to));
            return send(response, 200, {
              page: current, page_size: page.page_size, total: items.length,
              items: items.slice((current - 1) * page.page_size, current * page.page_size),
            });
          }
          const match = /^\/jobs\/([\w-]+)(\/result)?$/.exec(path);
          if (match) {
            if (match[2] && match[1] === sample.job_id) return send(response, 200, sample);
            const job = jobs.get(match[1]);
            if (job) {
              const elapsed = Date.now() - job.created;
              const status = elapsed < 1000 ? 'queued' : elapsed < 3000 ? 'collecting' : elapsed < 5000 ? 'judging' : 'done';
              if (match[2]) {
                return status === 'done' ? send(response, 200, detail(match[1], job)) :
                  send(response, 409, { error: { code: 'job_not_done', message: '작업이 아직 진행 중입니다.' } });
              }
              return send(response, 200, {
                job_id: match[1], input_type: job.input.input_type, status, failure_code: null, failure_detail: null,
                shortus_script_id: null, evaluation_id: status === 'done' ? match[1] : null,
                is_demo: false, created_at: new Date(job.created).toISOString(),
              });
            }
          }
          send(response, 404, { error: { code: 'job_not_found', message: '작업을 찾을 수 없습니다.' } });
        } catch {
          send(response, 422, { error: { code: 'invalid_input', message: '요청 내용을 확인해 주세요.' } });
        }
      });
    },
  };
}
