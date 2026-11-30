import assert from 'node:assert/strict';
import { writeFile,mkdir,readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { apiRequest,compareStored,finished,health,navigate,output,prepare,submit,web,withBrowser }
  from './e2e-support.mjs';

const origin = new URL(web).origin;
const server = new URL(origin);
assert.ok(['127.0.0.1','localhost'].includes(server.hostname));
assert.ok(server.port && !['4310','4311'].includes(server.port),'QA 전용 서버 포트가 필요함');
const tag = process.env.QA_RUN_TAG;
assert.ok(tag && /^[a-z0-9-]+$/u.test(tag),'QA_RUN_TAG에 고정 커밋을 지정해야 함');
assert.equal(process.env.LLM_PROFILE,'app');
assert.ok(process.env.QA_LLM_FIXTURE_SETTINGS);
const fixture = settings => writeFile(process.env.QA_LLM_FIXTURE_SETTINGS,JSON.stringify(settings));
const provider = (page,name) => page.getByRole('region',{name:name+' 연결 설정'});
const action = (card,name) => card.getByRole('button',{name,exact:true});
const test = process.argv[2] ?? 'browser';

async function shot(page,name,where) {
  await page.evaluate(() => document.fonts.ready);
  const visible = await page.locator('main').innerText();
  assert.doesNotMatch(visible,/FIXTURE-CODE|FIXTURE-BROWSER-CONFIDENTIAL|fixture-browser-sign-in|\/home\//u);
  assert.ok(!(await page.locator('input[type=password]').evaluateAll(fields => fields.some(field => field.value))));
  const positions = [];
  for (const selector of where) {
    const box = await page.locator(selector).first().boundingBox();
    assert.ok(box);
    positions.push([box.x,box.y,box.width,box.height].map(Math.round));
  }
  await mkdir(output,{recursive:true});
  await page.screenshot({path:fileURLToPath(new URL(tag+'-'+name+'.png',output)),animations:'disabled'});
  await writeFile(new URL(tag+'-'+name+'.json',output),JSON.stringify(positions));
}

async function authHistory(page) {
  const main = page.locator('main');
  const primary = main.locator('.su-btn--primary');
  const isPrimary = (loc) => loc.evaluate(element => element.classList.contains('su-btn--primary'));
  await fixture({claude:'wait'});
  await navigate(page,'설정');
  const codex = provider(page,'codex');
  const claude = provider(page,'claude-code');
  await action(claude,'구독 로그인 연결').waitFor();
  await action(codex,'구독 로그인 연결').waitFor();
  assert.equal(await primary.count(),1);
  assert.match(await primary.innerText(),/키 저장/u);

  for (const [id,card] of [['codex',codex],['claude-code',claude]]) {
    await prepare(page,{kind:'대본 JSON',provider:id,script:{sections:[{role:'hook',text:'QA 대본입니다.'}]}});
    await page.getByRole('link',{name:'LLM 연결 설정',exact:true}).click();
    const connect = action(card,'구독 로그인 연결');
    await connect.waitFor();
    assert.equal(await primary.count(),1);
    assert.equal(await isPrimary(connect),true);
    await connect.click();
    await action(card,'연결 취소').waitFor();
    if (id === 'codex') {
      const auth = card.getByRole('link',{name:'인증 페이지 열기',exact:true});
      await auth.waitFor();
      assert.equal(await isPrimary(auth),true);
      assert.equal(await primary.count(),1);
      await page.reload();
      await auth.waitFor();
    } else {
      await card.getByText(/브라우저에 로그인 창이 열렸습니다/u).waitFor();
      assert.equal(await primary.count(),0);
      const challenge = await apiRequest('/settings/llm/claude-code/connect');
      assert.equal(challenge.body.method,'browser');
      assert.equal(challenge.body.verification_url,null);
      assert.equal(challenge.body.user_code,null);
      // Profile contents here are only the fixture's PID markers and synthetic status.
      const directory = process.env.SHORTUS_JUDGE_DATA_DIR;
      const selection = JSON.parse(await readFile(join(directory,'current.json'),'utf8'));
      const pidFile = join(directory,'claude',selection.claude.pending.id,'pids.fixture.json');
      let pids;
      for (let attempt=0;attempt<30 && !pids;attempt++) {
        pids = await readFile(pidFile,'utf8').then(JSON.parse,error => {
          if (error.code !== 'ENOENT') throw error;
        });
        if (!pids) await wait(60);
      }
      assert.equal(pids?.length,2);
      await page.evaluate(() => scrollTo(0,Math.min(360,document.documentElement.scrollHeight-innerHeight)));
      await shot(page,'claude-browser-wait',['[aria-label="claude-code 연결 설정"]']);
      await action(card,'연결 취소').click();
      await card.getByText('진행 중인 인증을 취소했습니다.',{exact:true}).waitFor();
      const after = await apiRequest('/settings/llm/claude-code/connect');
      assert.equal(after.body.state,'canceled');
      assert.equal(after.body.verification_url,null);
      for (const pid of pids) {
        const proc = await readFile('/proc/'+pid+'/stat','utf8').catch(error => {
          if (error.code !== 'ENOENT') throw error;
          return null;
        });
        assert.ok(!proc || /\) Z /u.test(proc),'CLI subtree still running');
      }
      continue;
    }
    await action(card,'연결 취소').click();
    await card.getByText('진행 중인 인증을 취소했습니다.',{exact:true}).waitFor();
  }
  for (const [name,settings] of [['codex',{codex:'approve'}],['claude-code',{}]]) {
    await fixture(settings);
    const card = provider(page,name);
    await action(card,'구독 로그인 연결').click();
    await action(card,'동작 확인').click();
    await card.getByText(/동작을 확인했습니다/u).waitFor();
  }
  assert.ok((await health()).llm.every(cli => cli.logged_in && cli.verified_at));
  console.log(JSON.stringify({scenario:'QA-23·QA-31·QA-D03',mode:'cli-double',primary:[1,1,1,0],claudeTreeStopped:true}));
}

const quote = '새봄도서관이 주말에 수리 교실을 엽니다.';
async function reasons(page) {
  const source = {title:'사용자용 수정 근거',body:quote+' 참가비는 무료입니다.'};
  const script = {sections:[
    {role:'hook',text:'새봄도서관은 평일에만 짧게 운영합니다.'},
    {role:'point',text:'[테스트] 대본 문장입니다.'},
  ]};
  await fixture({verdict:{result:'unsupported',section:1,source_quote:quote,reason:'대본의 평일 운영은 원문의 주말과 다릅니다.'}});
  const id = await submit(page,{kind:'대본 JSON',source,script,provider:'codex'});
  const detail = await finished(page,id);
  await compareStored(detail,{inputType:'script_json',source,raw:script});
  assert.equal(detail.decision,'REVISE');
  const overview = page.locator('.summary-panel');
  assert.match(await overview.innerText(),/판정에 반영된 이유[\s\S]*평일 운영은 원문의 주말과 다릅니다/u);
  await overview.getByRole('button',{name:/요약에서 원문 인용 보기/u}).click();
  assert.equal(await page.locator('#source-prose mark').first().textContent(),quote);
  await overview.getByRole('button',{name:/요약에서 T2 인용 보기/u}).click();
  assert.equal(await page.locator('#section-2 mark').first().textContent(),'[테스트]');
  assert.doesNotMatch(await page.locator('main').innerText(),/게이트|example_code|example_call/u);
  await page.evaluate(() => scrollTo(0,0));
  await shot(page,'verdict-explanation',['.summary-panel','#section-2']);
  const diagnostics = page.getByText('판정 진단 정보',{exact:true});
  await diagnostics.click();
  assert.match(await page.locator('.version-details').innerText(),/example_call/u);
  await diagnostics.click();
  for (const width of [1280,1440]) {
    await page.setViewportSize({width,height:900});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
  }
  console.log(JSON.stringify({scenario:'QA-D02·QA-06·QA-18',mode:'cli-double',jobId:id,summaryEvidence:true,diagnosticsCollapsed:true}));
}

async function connectFixtures(page) {
  await navigate(page,'설정');
  for (const [name,options] of [['codex',{codex:'approve'}],['claude-code',{}]]) {
    await fixture(options);
    const card = provider(page,name);
    await action(card,'구독 로그인 연결').click();
    await action(card,'동작 확인').waitFor();
  }
  await fixture({verdict:{result:'supported',section:1,
    source_quote:'가상의 새봄도서관은 12월 12일 오후 2시에 생활용품 수리 교실을 연다.',
    reason:'예전 대본과 시험 원문을 비교했습니다.'}});
  assert.ok((await health()).llm.every(cli => cli.logged_in));
  console.log('혼합 시험용 두 CLI 대역 연결 완료');
}

await withBrowser(async browser => {
  const context = await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  await context.route('**/*',route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort('blockedbyclient'));
  const probe = await context.newPage();
  await assert.rejects(probe.goto('https://qa-egress-sentinel.invalid'),/ERR_BLOCKED_BY_CLIENT/);
  await probe.close();
  await assert.rejects(fetch('https://qa-egress-sentinel.invalid'),error => error.cause?.code === 'QA_LOOPBACK_ONLY');
  assert.ok((await health()).llm.every(cli => cli.version?.startsWith('shortus-connection-fixture ')),
    '두 공급자 모두 QA CLI 대역이어야 함');
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  if (test === 'browser') {
    await authHistory(page);
    await reasons(page);
  } else if (test === 'connect-only') await connectFixtures(page);
  else throw new Error('지원하지 않는 WSL 브라우저 시나리오');
});
