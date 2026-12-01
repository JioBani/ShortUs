import assert from 'node:assert/strict';
import { request } from 'node:http';
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  api, apiRequest, compareStored, finished, health, navigate, output, query,
  screenshot, seeText, submit, web, withBrowser,
} from './e2e-support.mjs';

const origin = new URL(web).origin;
const sentinel = 'https://qa-egress-sentinel.invalid/probe';
assert.equal(new URL(api).origin, origin, '2차 QA는 화면과 API의 같은 출처를 요구함');
assert.ok(['localhost', '127.0.0.1'].includes(new URL(origin).hostname));

async function checkTcpGuard() {
  await assert.rejects(fetch(sentinel), error => error.cause?.code === 'QA_LOOPBACK_ONLY');
  assert.equal((await fetch(origin)).status, 200);
}

async function withLoopbackBrowser(browser, run) {
  const context = await browser.newContext({serviceWorkers:'block', viewport:{width:1440,height:810}});
  const blocked = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    blocked.push(url.hostname);
    return route.abort('blockedbyclient');
  });
  try {
    const probe = await context.newPage();
    await assert.rejects(probe.goto(sentinel), /ERR_BLOCKED_BY_CLIENT/);
    await probe.close();
    assert.deepEqual(blocked.splice(0), ['qa-egress-sentinel.invalid']);
    await checkTcpGuard();
    console.log('QA preflight: 외부 주소는 Chromium 및 Node TCP에서 차단, 루프백은 허용');
    const page = await context.newPage();
    await page.goto(origin);
    await run(page);
    assert.deepEqual(blocked, [], '시험 중 브라우저 외부 요청 시도가 관찰됨');
  } finally {
    await context.close();
  }
}

async function first(page) {
  const { llm, shortus } = await health();
  assert.ok(!shortus.key_valid);
  assert.ok(llm.every(provider => provider.state === 'not_installed'));
  const script = {sections:[{role:'hook',text:'새봄도서관이 이번 주말에 무료 수리 교실을 엽니다.'}]};
  const id = await submit(page, {kind:'대본 JSON',script});
  const result = await finished(page,id);
  assert.equal(result.is_demo,false);
  assert.equal(result.decision,'REVIEW');
  assert.deepEqual(result.reason_codes,['no_gate_passed']);
  assert.deepEqual(result.llm_calls,[]);
  assert.deepEqual(result.checks,[]);
  await compareStored(result,{inputType:'script_json',raw:script});
  await page.reload();
  await seeText(page,'현재 정책에 설정된 검사가 없어 사람이 확인해야 해요.');
  await screenshot(page,'QA-27-first');
  const asset = await page.locator('script[type=module][src]').first().getAttribute('src');
  assert.ok(asset);
  const response = await fetch(new URL(asset,origin));
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control') ?? '',/immutable/);
  console.log(JSON.stringify({scenario:'QA-27',jobId:id,defaultChecks:0,llmCalls:0,completedAt:new Date().toISOString()}));
}

function card(page, provider) {
  return page.getByRole('region',{name:provider+' 연결 설정'});
}

async function verifySettings(page) {
  await navigate(page,'설정');
  await card(page,'codex').waitFor();
  await card(page,'claude-code').waitFor();
  const password = page.locator('input[type=password]');
  assert.equal(await password.count(),1);
  assert.equal(await password.first().getAttribute('name'),'shortus-key');
  assert.equal(await password.first().inputValue(),'');
  assert.equal(await page.getByRole('button',{name:/API 키 (저장|지우기)/}).count(),0);
}

async function settings(page) {
  await page.setViewportSize({width:1440,height:900});
  await verifySettings(page);
  assert.equal(await page.locator('.command-line code').count(),2);
  await page.evaluate(() => document.fonts.ready);
  const selectors = ['form','[aria-label="claude-code 연결 설정"]','[aria-label="codex 연결 설정"]'];
  const boxes = await page.evaluate(list => list.map(selector => {
    const element = document.querySelector(selector);
    const {x,y,width,height} = element.getBoundingClientRect();
    return [x,y,width,height].map(Math.round);
  }),selectors);
  await mkdir(output,{recursive:true});
  const tag = process.env.QA_RUN_TAG ?? '8ba621e';
  await page.screenshot({
    path:fileURLToPath(new URL(tag+'-settings-sample.png',output)),
    mask:[page.locator('.command-line code')],
    maskColor:'#e5e7eb',
  });
  await writeFile(new URL(tag+'-settings-layout.json',output),JSON.stringify(boxes));
  console.log('QA-24: 쇼더스 키 입력 1개, LLM 키 입력 0개; 설치 명령의 로컬 경로 가림');
}

async function rowCounts() {
  const [row] = await query(
    'SELECT count(*) FILTER (WHERE is_demo) AS demo, count(*) FILTER (WHERE NOT is_demo) AS personal, '+
    '(SELECT count(*) FROM llm_call) AS calls FROM evaluation_job');
  return row;
}

async function demo(page) {
  const before = await rowCounts();
  assert.ok(Number(before.demo) > 0);
  await navigate(page,'새 판정');
  await page.getByRole('link',{name:'예시 판정 보기',exact:true}).click();
  const filter = page.getByRole('combobox',{name:'데이터 유형',exact:true});
  assert.equal(await filter.inputValue(),'only');
  const title = process.env.QA_DEMO_TITLE;
  assert.ok(title);
  const example = page.getByRole('table').getByRole('link',{name:title,exact:true});
  const id = (await example.getAttribute('href')).split('/')[2];
  await screenshot(page,'QA-25-demo-list-qa-seed');
  await example.click();
  await page.getByRole('region',{name:'예시 데이터',exact:true}).waitFor();
  const {status,body} = await apiRequest('/jobs/'+id+'/result');
  assert.equal(status,200);
  assert.equal(body.is_demo,true);
  await screenshot(page,'QA-25-demo-result-qa-seed');
  await navigate(page,'판정 목록');
  await filter.selectOption('exclude');
  await example.waitFor({state:'hidden'});
  assert.deepEqual(await rowCounts(),before);
  console.log(JSON.stringify({scenario:'QA-25',jobId:id}));
}

async function localRequest(path,method = 'GET',headers = {},body) {
  return new Promise((ok,fail) => {
    const req = request(new URL(path,origin),{method,headers},response => {
      response.resume();
      response.once('end',() => ok(response));
    });
    req.once('error',fail);
    req.end(body);
  });
}

async function contracts() {
  await checkTcpGuard();
  const page = await localRequest('/');
  assert.equal(page.statusCode,200);
  assert.equal(page.headers['x-frame-options'],'DENY');
  assert.match(page.headers['content-security-policy'] ?? '',/frame-ancestors 'none'/);
  assert.equal(page.headers['cache-control'],'no-cache');
  const nonexisting = await localRequest('/api/qa-nonexistent');
  assert.equal(nonexisting.statusCode,404);
  assert.match(nonexisting.headers['content-type'] ?? '',/application\/json/);
  const directlyOpened = await localRequest('/qa-screen','GET',{Accept:'text/html'});
  assert.equal(directlyOpened.statusCode,200);
  assert.match(directlyOpened.headers['content-type'] ?? '',/text\/html/);
  const change = '/api/settings/llm/codex/connect';
  const json = {'Content-Type':'application/json'};
  for (const headers of [
    {...json,Origin:'https://qa-cross-origin.invalid'},
    {...json,'Sec-Fetch-Site':'cross-site'},
    {...json,Host:'qa-local-host-contract.invalid'},
    {'Content-Type':'text/plain'},
  ]) {
    const response = await localRequest(change,'POST',headers,'{}');
    assert.equal(response.statusCode,403);
    assert.ok(!response.headers['access-control-allow-origin']);
  }
  assert.equal((await localRequest(change)).headers['cache-control'],'no-store');
  for (const provider of ['codex','claude-code']) {
    const removed = '/api/settings/llm/'+provider+'/api-key';
    assert.equal((await localRequest(removed,'PUT',json,'{}')).statusCode,404);
    assert.equal((await localRequest(removed,'DELETE')).statusCode,404);
  }
  console.log(JSON.stringify({scenario:'QA-29',mode:'contract',llmKeyRoutes:404}));
}

const cases = {first,settings,demo};
const selected = process.argv[2];
if (selected === 'contracts') await contracts();
else {
  assert.ok(Object.hasOwn(cases,selected),'first, settings, demo, contracts ? ??? ??');
  await withBrowser(browser => withLoopbackBrowser(browser,cases[selected]));
}
