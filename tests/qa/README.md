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

`QA_LLM_PROVIDER=codex` 또는 `claude-code`로 공급자를 선택한다. 새 설치의 키 없는 기본 정책 검증은 `QA_EXPECT_NO_KEY=1`과 `QA_README_SAMPLE=1`을 설정해 QA-04를 실행한다.

재시작, 정상 종료, 장애 대역은 별도 API·웹·DB 포트에서 실행한다. 최신 서버를 별도 경로에서 빌드한 경우 `QA_SERVER_CHECKOUT`에 경로를 두고 `QA_OWNED_SERVER=1`을 지정한다. 웹 preview가 해당 API로 전달하도록 `API_PROXY_TARGET`을 지정한다. QA-10과 QA-21은 실행기가 시작한 전용 서버에서만 동작한다. QA-13도 이 방식으로 실행하면 설정에서 키를 저장하고 판정 작업을 새로 만든다.

격리 CLI 대역은 `doubles/codex.mjs`를 테스트용 임시 폴더에 복사해 `CODEX_CLI_PATH`에 지정한다. 같은 폴더의 `qa-codex.json`에서 `mode`를 지정한다. QA-06-double은 같은 값을 `QA_CLI_MODE`로 받는다. QA-15-double은 `QA_FAILURE_MODE`로 실패 종류를 받는다. 쇼더스 대역이 필요한 경우 `QA_SHORTUS_MODE=exhausted` 또는 `poll-timeout`을 설정하면 실행기가 실제 쇼더스 호출을 가로채는 QA 코드로 전용 서버를 시작한다.

실행 증거는 `test-results/run.jsonl`에 기록한다. `QA_SCREENSHOTS=1`은 키 확인을 통과한 결과 화면만 캡처한다. 대역 실행과 수동 검증 시나리오의 증거는 계획의 시나리오 ID를 붙여 별도 확인한다.

## 단일 포트와 앱 전용 CLI 검증

새 커밋을 별도 복제본에서 빌드한다. `QA_WEB_URL`을 시험 포트의 대시보드 주소로, `QA_API_URL`을 그 주소의 `/api`로 지정한다. 대역 실행 전 Node TCP 루프백 가드를 서버와 시험 실행에 적용한다. Chromium 외부 차단도 브라우저 시험 시작 시 별도로 확인한다.

```powershell
node --require ./tests/qa/doubles/loopback-only.cjs tests/qa/stage2.mjs first
node --require ./tests/qa/doubles/loopback-only.cjs tests/qa/stage2.mjs contracts
```

`first`는 CLI 미설치·쇼더스 키 없는 기본 정책, `settings`는 두 CLI 미설치 화면, `demo`는 격리 시드 제목 `QA_DEMO_TITLE`을 요구한다. `8ba621e` Windows 연결 시험을 재현하려면 당시 QA 커밋 `1eb35ef`를 사용한다.

브라우저 방식의 Claude 연결은 WSL 홈의 격리 실행에서 `stage3.mjs browser`로 시험한다. 루프백 가드와 전용 포트·Compose 프로젝트·프로필을 사용한다. `QA_RUN_TAG`에는 제품 커밋을, `QA_LLM_FIXTURE_SETTINGS`에는 QA용 CLI 대역과 같은 폴더의 모드 파일을 지정한다. 서버가 제공하는 두 CLI의 버전이 대역인지 확인한 뒤 설정을 조작한다. 실제 승인에는 별도 사용자 시험을 사용한다.

## 판정 API 확인

고정한 14항목 서버에서 `QA_API_URL`을 해당 루프백 주소의 `/api`로 지정하고 `node tests/qa/api-judge.mjs`를 실행한다. 기본 공급자는 Codex이며, Claude를 확인할 때는 `QA_LLM_PROVIDER=claude-code`를 지정한다. 저장된 합성 대본 JSON으로 판정 1건을 시작하고, 작업 상태와 14항목·검증 범위·호출 회차를 응답에서 확인한다. 결과에 표시된 작업 ID로 같은 판정을 화면에서 대조한다.
