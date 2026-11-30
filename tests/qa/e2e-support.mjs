import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { chromium } from 'playwright';

export const web = process.env.QA_WEB_URL ?? 'http://127.0.0.1:4311';
export const api = process.env.QA_API_URL ?? 'http://127.0.0.1:4310/api';
export const output = new URL('./test-results/', import.meta.url);
export const codex = 'codex';
export const claude = 'claude-code';

const localDb = {
  host: '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 55432),
  database: 'shortus_judge',
  user: 'shortus_judge',
  password: 'shortus_local',
};
const db = new pg.Pool(process.env.QA_DATABASE_URL ? { connectionString: process.env.QA_DATABASE_URL } : localDb);
const fixture = new URL('./fixtures/news-brief/', import.meta.url);

export function check(condition, message) {
  assert.ok(condition, message);
}

export function equal(actual, expected, message) {
  try {
    assert.deepStrictEqual(actual, expected);
  } catch {
    throw new Error(message);
  }
}

export async function savedInput() {
  const source = JSON.parse(await readFile(new URL('source.json', fixture), 'utf8'));
  const script = JSON.parse(await readFile(new URL('script.json', fixture), 'utf8'));
  return { source: { title: source.title, body: source.body }, script };
}

export async function withBrowser(run) {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.QA_CHROMIUM_PATH,
  });
  try {
    return await run(browser);
  } finally {
    await browser.close();
    await db.end();
  }
}

export async function apiRequest(path, options) {
  const response = await fetch(`${api}${path}`, options);
  const body = response.status === 204 ? null : await response.json();
  return { status: response.status, body };
}

export async function health() {
  const { status, body } = await apiRequest('/health/integrations');
  equal(status, 200, '연동 상태 응답이 200이 아님');
  return body;
}

export async function query(sql, params = []) {
  const { rows } = await db.query(sql, params);
  return rows;
}

export async function creditSnapshot() {
  const { shortus } = await health();
  check(shortus.key_valid === true, '쇼더스 키 유효성이 확인되지 않음');
  check(Number.isInteger(shortus.credits), '쇼더스 크레딧을 읽을 수 없음');
  check(Number.isInteger(shortus.daily_generation_remaining), '쇼더스 T2S 잔여량을 읽을 수 없음');
  return {
    credits: shortus.credits,
    t2sRemaining: shortus.daily_generation_remaining,
  };
}

export async function navigate(page, menu) {
  if (!page.url().startsWith(web)) await page.goto(web);
  await page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: menu, exact: true }).click();
}

export async function openListed(page, id) {
  await navigate(page, '판정 목록');
  await page.getByRole('table').getByRole('link').and(page.locator(`a[href="#/jobs/${id}/result"]`)).click();
}

export async function prepare(page, { kind, source, script, scriptId, provider = codex }) {
  await navigate(page, '새 판정');
  await page.getByRole('radio', { name: kind, exact: true }).check();
  if (script) await page.getByRole('textbox', { name: '대본 JSON', exact: true }).fill(JSON.stringify(script));
  if (scriptId) await page.getByRole('textbox', { name: '쇼더스 대본 ID', exact: true }).fill(scriptId);
  if (source) {
    if (source.title) await page.getByLabel('원문 제목', { exact: true }).fill(source.title);
    await page.getByLabel('원문', { exact: true }).fill(source.body);
  }
  await page.getByRole('combobox', { name: 'LLM 공급자', exact: true }).selectOption(provider);
}

export async function submitPrepared(page, duplicate = false) {
  const button = page.getByRole('button', { name: '판정 시작', exact: true });
  const [response] = await Promise.all([
    page.waitForResponse(response =>
      new URL(response.url()).pathname === '/api/jobs' && response.request().method() === 'POST'),
    duplicate ? button.dblclick() : button.click(),
  ]);
  const state = await response.json();
  equal(response.status(), 202, `판정 시작 실패 (HTTP ${response.status()}, ${state.error?.code ?? 'unknown'})`);
  equal(state.status, 'queued', 'POST 응답의 초기 상태가 queued가 아님');
  return state.job_id;
}

export async function submit(page, options) {
  await prepare(page, options);
  return submitPrepared(page);
}

export async function finished(page, id) {
  const deadline = Date.now() + 420_000;
  let job;
  do {
    job = (await apiRequest(`/jobs/${id}`)).body;
    if (job.status === 'done') break;
    check(job.status !== 'failed', `작업 실패 (${job.failure_code ?? 'unknown'})`);
    await delay(750);
  } while (Date.now() < deadline);
  equal(job.status, 'done', '작업이 API에서 완료되지 않음');
  await page.waitForURL(`**/#/jobs/${id}/result`, { timeout: 10_000 });
  const result = await apiRequest(`/jobs/${id}/result`);
  equal(result.status, 200, '결과 조회 응답이 200이 아님');
  equal(job.evaluation_id, result.body.evaluation_id, '작업과 평가의 식별자가 다름');
  await seeVerdict(page, result.body.decision);
  return result.body;
}

export async function seeVerdict(page, decision) {
  const verdict = page.locator(`[data-verdict="${decision}"]`).first();
  await verdict.waitFor({ state: 'visible' });
  check((await verdict.innerText()).trim().startsWith(decision), '화면 판정과 API 결정이 다름');
}

export async function seeText(page, text) {
  await page.getByText(text, { exact: true }).first().waitFor({ state: 'visible' });
}

export async function seeBody(page, body) {
  const text = await page.locator('body').innerText();
  const normal = value => value.replace(/\s+/gu, ' ').trim();
  check(normal(text).includes(normal(body)), '상세에 원문 또는 섹션이 없음');
}

export async function compareStored(result, { inputType, source, raw }) {
  const [row] = await query(`
    SELECT j.input_type, j.status, j.shortus_script_id, j.llm_provider, j.llm_model,
           s.id AS snapshot_id, s.sections, s.raw_response, s.generation_params,
           d.id AS document_id, d.title, d.body, d.source_type,
           e.id AS evaluation_id, e.decision, e.reason_codes, e.policy_version_id,
           e.prompt_version, e.judge_version, p.label AS policy_label
    FROM evaluation_job j
    JOIN script_snapshot s ON s.id = j.script_snapshot_id
    JOIN evaluation e ON e.job_id = j.id
    JOIN policy_version p ON p.id = e.policy_version_id
    LEFT JOIN source_document d ON d.id = j.source_document_id
    WHERE j.id = $1
  `, [result.job_id]);
  check(row, 'DB 작업·스냅샷·평가·정책 행을 찾을 수 없음');
  equal([row.input_type, row.status, row.evaluation_id, row.decision, row.reason_codes],
    [inputType, 'done', result.evaluation_id, result.decision, result.reason_codes],
    '작업 및 평가의 API와 DB 값이 다름');
  equal([row.snapshot_id, row.shortus_script_id, row.sections],
    [result.script.snapshot_id, result.script.shortus_script_id, result.script.sections],
    '대본 API와 DB 값이 다름');
  equal([row.llm_provider, row.llm_model], [result.llm.provider, result.llm.model],
    'LLM 공급자 또는 모델의 API와 DB 값이 다름');
  equal([row.policy_version_id, row.policy_label, row.prompt_version, row.judge_version],
    [result.versions.policy_version_id, result.versions.policy_label, result.versions.prompt_version, result.versions.judge_version],
    '버전의 API와 DB 값이 다름');
  if (source) {
    check(result.source, '결과 API에 원문이 없음');
    equal([row.document_id, row.title, row.body, row.source_type],
      [result.source.document_id, result.source.title, result.source.body, result.source.source_type],
      '원문의 API와 DB 값이 다름');
    equal([row.title, row.body], [source.title ?? null, source.body], '입력과 저장 원문이 다름');
  } else {
    equal([row.document_id, result.source], [null, null], '원문 없는 입력에 원문이 저장됨');
  }
  if (raw) equal(row.raw_response, raw, '저장 대본 JSON의 원본 필드가 변경됨');
  const checks = await query(`
    SELECT check_id, check_name, usage, status, provenance, reason_code, summary, evidence, value
    FROM check_result WHERE evaluation_id = $1 ORDER BY check_id
  `, [result.evaluation_id]);
  equal(checks, result.checks, '검사 결과의 API와 DB 값이 다름');
  const calls = await query(`
    SELECT call_type, attempt, call_status, latency_ms, usage
    FROM llm_call WHERE job_id = $1 ORDER BY call_type, attempt
  `, [result.job_id]);
  equal(calls, result.llm_calls, 'LLM 호출의 API와 DB 값이 다름');
  return { row, checks, calls };
}

export async function configuredKey() {
  return process.env.SHORTUS_API_KEY ??
    (await readFile(new URL('../../.env', import.meta.url), 'utf8').catch(() => ''))
      .match(/^SHORTUS_API_KEY\s*=\s*["']?([^"'\r\n]+)/mu)?.[1]?.trim();
}

export async function screenshot(page, name) {
  if (process.env.QA_SCREENSHOTS !== '1') return;
  const secret = await configuredKey();
  if (secret) {
    const documentContains = (await page.content()).includes(secret);
    const inputContains = await page.locator('input,textarea').evaluateAll(
      (fields, value) => fields.some(field => field.value.includes(value)), secret);
    check(!documentContains && !inputContains, '키가 화면에 노출됨. 캡처 중단');
  }
  await mkdir(output, { recursive: true });
  const tag = process.env.QA_RUN_TAG;
  const filename = tag ? `${tag}-${name}.png` : `${name}.png`;
  await page.screenshot({ path: fileURLToPath(new URL(filename, output)), fullPage: true });
}
