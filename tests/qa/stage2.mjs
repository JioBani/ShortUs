import assert from 'node:assert/strict';
import { request } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import {
  api, apiRequest, compareStored, finished, health, navigate, output, query,
  savedInput, screenshot, seeText, submit, web, withBrowser,
} from './e2e-support.mjs';
import { closeOwnedServer, startOwnedServer, stopOwnedServer } from './owned-server.mjs';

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

function startClaude(command, stdio = 'ignore', environment = process.env) {
  const fixtureSettings = process.env.QA_LLM_FIXTURE_SETTINGS;
  const match = /^npm --prefix "([^"]+)" run login:claude$/.exec(command);
  assert.ok(match,'Claude 안내 명령 형식');
  assert.equal(resolve(match[1]),resolve(process.env.QA_SERVER_CHECKOUT ?? ''),'QA 복제본 경로');
  const fixture = resolve(dirname(fixtureSettings),'llm-connection.cjs');
  assert.equal(resolve(process.env.CLAUDE_CLI_PATH ?? ''),fixture,'분리된 QA CLI가 필요함');
  return spawn(process.execPath,[resolve(match[1],'apps/server/dist/llm/auth/claude-login.js')],
    {cwd:dirname(fixtureSettings),env:environment,stdio,windowsHide:true});
}

function exitOf(cli) {
  return new Promise((ok,fail) => {
    cli.once('error',fail);
    cli.once('exit',(code,signal) => ok([code,signal]));
  });
}

async function runClaude(command) {
  const cli = startClaude(command);
  const exit = await exitOf(cli);
  assert.deepEqual(exit,[0,null]);
}

async function claudeCancel(page, shutdown) {
  assert.equal(process.env.LLM_PROFILE,'app');
  const directory = resolve(process.env.SHORTUS_JUDGE_DATA_DIR ?? '');
  const checkout = resolve(process.env.QA_SERVER_CHECKOUT ?? '');
  assert.notEqual(directory,checkout);
  assert.ok(!directory.startsWith(checkout));
  const marker = await readFile(join(directory,'.shortus-judge-profile'),'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  assert.ok(marker === 'shortus-judge\n' || (shutdown && marker === null),'QA 앱 소유 폴더만 시험');
  const absent = startClaude('npm --prefix "'+checkout+'" run login:claude',['ignore','ignore','pipe']);
  let message = '';
  absent.stderr.setEncoding('utf8').on('data',part => {message += part;});
  assert.deepEqual(await exitOf(absent),[1,null]);
  assert.match(message,/대시보드에서 연결을 먼저 시작하세요/);
  await writeFile(process.env.QA_LLM_FIXTURE_SETTINGS,JSON.stringify({claude:'wait'}));
  await verifySettings(page);
  const provider = card(page,'claude-code');
  await provider.getByRole('button',{name:'구독 로그인 연결',exact:true}).click();
  const command = provider.locator('.command-line code');
  await command.waitFor();
  const wrapper = startClaude(await command.innerText());
  const wrapperExit = exitOf(wrapper);
  let pids = [];
  const readState = async () => JSON.parse(await readFile(join(directory,'current.json'),'utf8'));
  try {
    const pending = (await readState()).claude.pending.id;
    assert.match(pending,/^[\da-f-]{36}$/);
    const locations = join(directory,'claude',pending,'pids.fixture.json');
    for (let attempt = 0; attempt < 40 && !pids.length; attempt++) {
      pids = await readFile(locations,'utf8').then(JSON.parse,error => {
        if (error.code !== 'ENOENT') throw error;
        return [];
      });
      if (!pids.length) await wait(125);
    }
    assert.equal(pids.length,2);
    const occupied = await apiRequest('/settings/llm/claude-code/connection',{method:'DELETE'});
    assert.deepEqual([occupied.status,occupied.body.error?.code],[409,'provider_busy']);
    const manifest = join(directory,'current.json');
    const stateBeforeFault = await readFile(manifest,'utf8');
    try {
      await writeFile(manifest,'{');
      await wait(1250);
      for (const pid of pids) process.kill(pid,0);
    } finally {
      await writeFile(manifest,stateBeforeFault);
    }
    if (shutdown) {
      await shutdown();
    } else {
      await provider.getByRole('button',{name:'연결 취소',exact:true}).click();
      await seeText(page,'진행 중인 인증을 취소했습니다.');
    }
    const gone = await Promise.race([wrapperExit,wait(12_000,null,{ref:false})]);
    assert.ok(gone,'대역 래퍼가 끝나야 함');
    for (const pid of pids) assert.throws(() => process.kill(pid,0),{code:'ESRCH'});
    const stateAfter = await readState();
    assert.ok(!stateAfter.claude?.pending && !stateAfter.claude?.current);
    const requireFromQa = createRequire(import.meta.url);
    const {CliProfile,ProfileStore} = requireFromQa(join(checkout,'apps/server/dist/llm/auth/cli-profile.js'));
    const profile = new CliProfile('claude','app',new ProfileStore(directory));
    assert.throws(() => profile.promote(pending),/canceled/);
    console.log(JSON.stringify({scenario:'QA-31',mode:'double',noPendingRefused:true,
      temporaryReadFailureTolerated:true,activeDisconnectRefused:true,
      latePromotionRefused:true,completion:shutdown ? 'shutdown' : 'cancel',stoppedChildren:pids.length}));
  } finally {
    if (wrapper.exitCode === null && wrapper.signalCode === null) wrapper.kill('SIGTERM');
  }
}

async function claudeBoundaries() {
  assert.equal(process.env.LLM_PROFILE,'app');
  const checkout = resolve(process.env.QA_SERVER_CHECKOUT ?? '');
  const fixtureSettings = process.env.QA_LLM_FIXTURE_SETTINGS;
  const fixtureDir = dirname(fixtureSettings);
  const load = createRequire(import.meta.url);
  const {CliProfile,ProfileStore} = load(join(checkout,'apps/server/dist/llm/auth/cli-profile.js'));
  await writeFile(fixtureSettings,JSON.stringify({claude:'wait'}));
  for (const kind of ['expired','promoted']) {
    const directory = join(fixtureDir,'wrapper-'+randomUUID());
    const profile = new CliProfile('claude','app',new ProfileStore(directory));
    const pending = profile.begin(new Date(Date.now()+ (kind === 'expired' ? 3200 : 30_000)).toISOString());
    const child = startClaude('npm --prefix "'+checkout+'" run login:claude','ignore',
      {...process.env,SHORTUS_JUDGE_DATA_DIR:directory});
    const ended = exitOf(child);
    const location = join(directory,'claude',pending,'pids.fixture.json');
    let pids = [];
    try {
      for (let attempt = 0; attempt < 24 && !pids.length; attempt++) {
        pids = await readFile(location,'utf8').then(JSON.parse,error => {
          if (error.code !== 'ENOENT') throw error;
          return [];
        });
        if (!pids.length) await wait(125);
      }
      assert.equal(pids.length,2);
      if (kind === 'expired') {
        assert.ok(await Promise.race([ended,wait(10_000,null,{ref:false})]));
        for (const pid of pids) assert.throws(() => process.kill(pid,0),{code:'ESRCH'});
      } else {
        profile.promote(pending);
        await wait(1700);
        assert.equal(profile.current(),pending);
        assert.equal(child.exitCode,null);
        for (const pid of pids) process.kill(pid,0);
      }
      console.log(JSON.stringify({scenario:'QA-31',mode:'double',boundary:kind,pidsChecked:pids.length}));
    } finally {
      if (child.exitCode === null && child.signalCode === null) {
        for (const pid of [...pids].reverse()) {
          try { process.kill(pid,'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
        }
        await Promise.race([ended,wait(7000,null,{ref:false})]);
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      }
    }
  }
}

async function login(page) {
  assert.equal(process.env.LLM_PROFILE,'app');
  assert.ok(process.env.SHORTUS_JUDGE_DATA_DIR && process.env.QA_LLM_FIXTURE_SETTINGS);
  await verifySettings(page);
  for (const provider of (await health()).llm) assert.ok(!Object.hasOwn(provider,'auth_mode'));
  const codex = card(page,'codex');
  const claude = card(page,'claude-code');
  const button = (group,name) => group.getByRole('button',{name,exact:true});
  const fixture = mode => writeFile(process.env.QA_LLM_FIXTURE_SETTINGS,JSON.stringify(mode));
  const waiting = codex.getByRole('link',{name:'인증 페이지 열기',exact:true});
  const connect = group => button(group,'구독 로그인 연결').click();
  const verify = async group => {
    await button(group,'동작 확인').click();
    await group.getByText(/동작을 확인했습니다/).waitFor();
  };

  await fixture({});
  await connect(codex);
  await waiting.waitFor();
  await page.reload();
  await waiting.waitFor();
  await button(codex,'연결 취소').click();
  await seeText(page,'진행 중인 인증을 취소했습니다.');
  await waiting.waitFor({state:'hidden'});
  await screenshot(page,'QA-23-canceled-double');

  await fixture({codex:'disabled'});
  await connect(codex);
  await seeText(page,'ChatGPT 보안 설정에서 기기 코드 로그인을 켠 뒤 다시 연결해 주세요.');
  await screenshot(page,'QA-23-error-double');

  await fixture({codex:'approve'});
  await connect(codex);
  await verify(codex);
  await connect(claude);
  const command = claude.locator('.command-line code');
  await command.waitFor();
  await runClaude(await command.innerText());
  await verify(claude);
  await screenshot(page,'QA-23-connected-double');
  const verified = (await health()).llm;
  assert.ok(verified.every(provider => provider.verified_at));

  const {source,script} = await savedInput();
  const jobs = [];
  for (const provider of ['claude-code','codex']) {
    const id = await submit(page,{kind:'대본 JSON',source,script,provider});
    const result = await finished(page,id);
    const {calls} = await compareStored(result,{inputType:'script_json',source,raw:script});
    assert.equal(calls.filter(call => call.call_status === 'ok').length,1);
    jobs.push(id);
  }
  await navigate(page,'설정');
  for (const group of [claude,codex]) {
    await button(group,'연결 해제').click();
    await button(group,'구독 로그인 연결').waitFor();
  }
  for (const provider of ['codex','claude-code']) {
    const {body} = await apiRequest('/settings/llm/'+provider+'/connect');
    assert.equal(body?.verification_url ?? null,null);
    assert.equal(body?.user_code ?? null,null);
  }
  const leaks = await page.evaluate(() =>
    JSON.stringify([localStorage,sessionStorage,document.cookie]).includes('FIXTURE-CODE'));
  assert.equal(leaks,false);
  console.log(JSON.stringify({scenario:'QA-23',mode:'double',jobs}));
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

const cases = {first,settings,login,demo,claudeCancel,claudeBoundaries};
const selected = process.argv[2];
if (selected === 'contracts') await contracts();
else if (selected === 'claudeShutdown') {
  const server = await startOwnedServer({graceful:true});
  try {
    await withBrowser(browser => withLoopbackBrowser(browser,
      page => claudeCancel(page,() => closeOwnedServer(server))));
  } finally {
    await stopOwnedServer(server);
  }
}
else {
  assert.ok(Object.hasOwn(cases,selected),'first, settings, login, demo, claudeCancel, claudeBoundaries, claudeShutdown, contracts 중 하나를 선택');
  await withBrowser(browser => withLoopbackBrowser(browser,cases[selected]));
}
