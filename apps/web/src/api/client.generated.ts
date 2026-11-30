// Generated from design/openapi.yaml. Run npm run api:generate to update.
import { createPathBasedClient, type ClientOptions } from 'openapi-fetch';
import type { paths } from './schema.generated';

export function createApiClient(options: ClientOptions) {
  const client = createPathBasedClient<paths>(options);
  return {
    "createJob": client["/jobs"].POST,
    "getJob": client["/jobs/{jobId}"].GET,
    "getJobResult": client["/jobs/{jobId}/result"].GET,
    "listEvaluations": client["/evaluations"].GET,
    "getIntegrationHealth": client["/health/integrations"].GET,
    "setShortusKey": client["/settings/shortus-key"].PUT,
  };
}
