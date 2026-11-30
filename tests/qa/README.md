# 독립 QA 실행

루트 README대로 서비스를 기동하고 빌드된 대시보드를 실행한 뒤 별도 PowerShell에서 QA를 실행한다.

```powershell
npm ci --prefix tests/qa
npx --prefix tests/qa playwright install chromium
npm run e2e --prefix tests/qa -- QA-04
```

QA-04는 기본 정책, 예시 검사 시험은 개발 정책에서 실행한다. 기본 연결은 웹 `http://127.0.0.1:4311`, API `http://127.0.0.1:4310/api`, PostgreSQL 55432다. 격리 환경에서는 `QA_WEB_URL`, `QA_API_URL`, `DB_PORT` 또는 `QA_DATABASE_URL`을 지정한다. Chromium은 자동으로 headless에서 실행하고 매 시나리오 새 브라우저 세션을 사용한다.

실제 대본 생성은 다른 생성 시험이 없는 시간에 한 번만 실행한다.

```powershell
$env:QA_ALLOW_ONE_GENERATION = '1'
npm run e2e --prefix tests/qa -- QA-01
Remove-Item Env:QA_ALLOW_ONE_GENERATION
```

QA-01의 결과에서 `scriptId`를 `QA_REUSE_SCRIPT_ID`로 공급해 QA-02와 QA-05를 실행한다. QA-13과 QA-20은 완료된 작업 ID를 `QA_DETAIL_JOB_ID`로 받는다. QA-13은 해당 작업을 실행한 QA 서버 로그의 경로를 `QA_SERVER_LOG`로 받는다.

실행 증거는 `test-results/run.jsonl`에 기록한다. `QA_SCREENSHOTS=1`은 키 확인을 통과한 결과 화면만 캡처한다. 대역 실행과 수동 검증 시나리오의 증거는 계획의 시나리오 ID를 붙여 별도 확인한다.
