// Load only in the QA server process with node --require. Every ShortUs request
// is handled here, preventing test scenarios from reaching the real account.
const { randomUUID } = require('node:crypto');
const originalFetch = globalThis.fetch;
const scriptId = randomUUID();
const textSourceId = randomUUID();
const mode = process.env.QA_SHORTUS_MODE ?? 'exhausted';
let starts = 0;

globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== 'https://shortus.viewus.co.kr') return originalFetch(input, options);
  if (url.pathname === '/v1/meta/quota-status') {
    return Response.json({
      daily_t2s_starts: { limit: 73, used: mode === 'exhausted' ? 73 : starts },
      credits: { remaining: 50 },
    });
  }
  if (url.pathname === '/v1/t2s/text-sources' && options?.method === 'POST') {
    if (mode === 'exhausted') return Response.json({ error: 'quota' }, { status: 429 });
    const request = JSON.parse(options.body);
    if (request.start_params?.auto?.enabled !== false) {
      return Response.json({ error: 'QA rejected automatic video production' }, { status: 422 });
    }
    starts += 1;
    return Response.json({ id: textSourceId, script_id: scriptId }, { status: 201 });
  }
  if (url.pathname === `/v1/t2s/scripts/${scriptId}`) {
    return Response.json({ id: scriptId, status: 'queued', poll_after_seconds: 5 });
  }
  return Response.json({ error: 'QA stub has no matching route' }, { status: 404 });
};
