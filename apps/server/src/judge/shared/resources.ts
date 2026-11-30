import type { CheckOutcome } from '@shortus/contract';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { serverDirectory } from '../../config';

export class ResourceMissingError extends Error {
  constructor(readonly resourceId: string, cause: unknown) {
    super('검사 자원을 불러올 수 없습니다.', { cause });
  }
}

export function lazyResource<T>(id: string, load: (directory: string) => T | Promise<T>): () => Promise<T> {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id)) throw new Error('Invalid resource identifier');

  const directory = join(serverDirectory, 'resources', id);
  let loading: Promise<T> | undefined;
  return () => loading ??= access(directory).then(() => load(directory))
    .catch((error: unknown) => { throw new ResourceMissingError(id, error); });
}

export function resourceMissingOutcome(error: ResourceMissingError): CheckOutcome {
  return {
    status: 'not_measured', provenance: 'unmeasured', reasonCode: 'resource_missing',
    summary: `검사 자원 ${error.resourceId}을 불러올 수 없습니다.`, evidence: [], value: null,
  };
}
