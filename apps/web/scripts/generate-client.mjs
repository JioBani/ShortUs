import { readFile, writeFile } from 'node:fs/promises';
import { parse } from 'yaml';

const spec = parse(await readFile(new URL('../../../design/openapi.yaml', import.meta.url), 'utf8'));
const operations = Object.entries(spec.paths).flatMap(([path, methods]) =>
  Object.entries(methods).flatMap(([method, operation]) =>
    operation.operationId ? [`    ${JSON.stringify(operation.operationId)}: client[${JSON.stringify(path)}].${method.toUpperCase()},`] : [],
  ),
);

const code = [
  '// Generated from design/openapi.yaml. Run npm run api:generate to update.',
  "import { createPathBasedClient, type ClientOptions } from 'openapi-fetch';",
  "import type { paths } from './schema.generated';",
  '',
  'export function createApiClient(options: ClientOptions) {',
  '  const client = createPathBasedClient<paths>(options);',
  '  return {',
  ...operations,
  '  };',
  '}',
  '',
].join('\n');

await writeFile(new URL('../src/api/client.generated.ts', import.meta.url), code);
