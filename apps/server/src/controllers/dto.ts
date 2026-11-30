import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import type { EvaluationQuery, JobInput } from '../job/job-types';
import { ApiError } from './api-error';

const ajv = addFormats(new Ajv({ strict: true }));
const string = { type: 'string' };
const optionalText = (maxLength: number) => ({ anyOf: [{ ...string, maxLength }, { type: 'null' }] });
const source = {
  type: 'object',
  properties: { title: optionalText(500), body: { ...string, minLength: 20, maxLength: 20000, pattern: '\\S' } },
  required: ['body'],
};
const base = {
  llm_provider: optionalText(20),
  llm_model: optionalText(64),
  source_type: { enum: ['news', 'blog', 'community', 'product', 'other', null] },
};

const checkJob = ajv.compile({
  type: 'object',
  required: ['input_type'],
  properties: { input_type: { enum: ['source_text', 'shortus_script_id', 'script_json'] }, ...base },
  allOf: [
    {
      if: { properties: { input_type: { const: 'source_text' } } },
      then: { properties: { source }, required: ['source'] },
    },
    {
      if: { properties: { input_type: { const: 'shortus_script_id' } } },
      then: {
        properties: { shortus_script_id: { ...string, minLength: 1, maxLength: 64, pattern: '\\S', not: { enum: ['.', '..'] } } },
        required: ['shortus_script_id'],
      },
    },
    {
      if: { properties: { input_type: { const: 'script_json' } } },
      then: {
        required: ['script'],
        properties: {
          source: { anyOf: [source, { type: 'null' }] },
          script: {
            type: 'object',
            properties: {
              sections: {
                type: 'array',
                minItems: 1,
                items: {
                  type: 'object',
                  properties: { role: string, text: { ...string, minLength: 1 } },
                  required: ['role', 'text'],
                },
              },
            },
            required: ['sections'],
          },
        },
      },
    },
  ],
});

const checkQuery = ajv.compile({
  type: 'object',
  properties: {
    decision: { enum: ['PASS', 'REVISE', 'REVIEW'] },
    demo: { enum: ['include', 'only', 'exclude'] },
    from: { ...string, format: 'date-time' },
    to: { ...string, format: 'date-time' },
    page: { ...string, pattern: '^[0-9]+$' },
    page_size: { ...string, pattern: '^[0-9]+$' },
  },
});
const checkKey = ajv.compile({
  type: 'object',
  properties: { api_key: { ...string, minLength: 1 } },
  required: ['api_key'],
});
const checkId = ajv.compile({ ...string, format: 'uuid' });

function invalid(field: string): never {
  throw new ApiError(422, 'invalid_input', '요청 입력을 확인하세요.', { field });
}

function canStore(value: unknown): boolean {
  if (typeof value === 'string') {
    return value.isWellFormed() && !value.includes('\0');
  }
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).every(([key, item]) => canStore(key) && canStore(item));
  }
  return true;
}

export function readJob(value: unknown): JobInput {
  if (!checkJob(value)) {
    const error = checkJob.errors?.[0];
    invalid(error?.instancePath.slice(1).replaceAll('/', '.') || error?.params.missingProperty || 'input_type');
  }
  if (!canStore(value)) invalid('body');
  const input = value as JobInput;
  if ('source' in input && input.source) {
    input.source.title = input.source.title?.trim() ? input.source.title : null;
  }
  return input;
}

export function readEvaluationQuery(value: unknown): EvaluationQuery {
  if (!checkQuery(value)) invalid(checkQuery.errors?.[0]?.instancePath.slice(1) || 'query');
  const query = value as Record<string, string | undefined> & { demo?: EvaluationQuery['demo'] };
  const page = Number(query.page ?? 1);
  const pageSize = Number(query.page_size ?? 20);
  if (!Number.isSafeInteger(page * pageSize) || page < 1) invalid('page');
  if (pageSize < 1 || pageSize > 100) invalid('page_size');
  return { ...query, page, page_size: pageSize, demo: query.demo ?? 'include' };
}

export function readKey(value: unknown) {
  if (!checkKey(value)) invalid('api_key');
  const key = (value as { api_key: string }).api_key.trim();
  if (!key) invalid('api_key');
  return key;
}

export function requireJobId(id: string) {
  if (!checkId(id)) throw new ApiError(404, 'job_not_found', '작업을 찾을 수 없습니다.');
  return id;
}
