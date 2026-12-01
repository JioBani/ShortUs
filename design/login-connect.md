# LLM 로그인 연결 설계

대시보드에서 Claude Code와 Codex를 연결한다. CLI가 이미 로그인돼 있다고 가정하지 않는다. 조사 근거는 `research/api/cli_login.md`, API 스키마는 `design/openapi.yaml`에 있다.

## 1. 연결 방식

| 공급자 | 연결 방식 |
|---|---|
| Codex | 대시보드가 `codex app-server`의 device code를 보여 주고 승인을 감지 |
| Claude Code | 대시보드에서 연결을 누르면 서버가 공식 CLI의 `auth login`을 실행하고, CLI가 기본 브라우저에 로그인 창을 연다. 로그인하면 감지 |

구독 로그인만 지원한다. LLM API 키 입력은 사용자 결정(2026-12-01)으로 제외했다.

**이 연결은 과제 시연·테스트용이다. 실제 서비스에서는 LLM 공급자의 API를 써야 한다.**

Claude는 수정하지 않은 CLI가 브라우저 열기, 콜백, 토큰 저장을 모두 스스로 한다. 앱은 로그인 URL, 코드, 토큰을 받거나 전달하지 않는다. Anthropic 약관은 다른 제품이 claude.ai 로그인을 제공하는 것을 제한하며, 앱이 CLI 로그인을 실행하는 이 방식이 허용되는지는 문서로 판단할 수 없다. 사용자가 테스트용으로 감수하기로 정했다(2026-12-01).

## 2. 화면 흐름

| 상태 | 화면 | 다음 행동 |
|---|---|---|
| `not_installed` | 설치 명령 `npm --prefix "<저장소 경로>" run setup:codex` 또는 `setup:claude` | 설치 후 다시 확인 |
| `disconnected` | 연결 버튼 | 연결 시작 |
| `connecting` (Codex) | 코드, 열기 버튼, 남은 시간 | 열린 사이트에 코드 입력, 취소 |
| `connecting` (Claude) | "브라우저에 로그인 창이 열렸습니다", 남은 시간 | 열린 창에서 로그인, 취소 |
| `connected` | 확인 여부("설정됨" / "동작 확인됨"), 버전 | 동작 확인, 연결 해제 |
| `failed` | 이유와 다음 행동(아래 표) | 다시 시도 |

| 실패 이유 | 다음 행동 |
|---|---|
| `device_code_disabled` | ChatGPT 보안 설정에서 device code 로그인을 켠 뒤 다시 시도 |
| `browser_unavailable` | WSL에서 Windows 프로그램 실행(interop)이 켜져 있는지 확인 |
| `expired` | 창이 열리지 않았다면 기본 브라우저를 확인한 뒤 다시 연결 시작 |
| `rejected` | 승인 화면에서 거부됨. 계정을 확인하고 다시 시도 |
| `login_not_saved` | 승인됐지만 저장이 확인되지 않음. 다시 연결 |
| `process_error` | CLI 버전과 설치 상태 확인 |

- 새 판정 화면은 고른 공급자가 `connected`가 아니고 LLM이 필요하면 시작을 막고 설정 화면으로 가는 링크를 보여 준다.
- "동작 확인"은 사용자가 누를 때만 짧은 호출 1회를 실행한다. 구독 한도를 쓴다고 버튼 옆에 표시한다.

## 3. 프로필과 환경 변수

| 모드 | 설정 | 프로필 |
|---|---|---|
| 앱 전용(기본) | `LLM_PROFILE=app` | 저장소 밖 앱 데이터 폴더. 기존 CLI 로그인을 읽거나 바꾸지 않음 |
| 이 PC의 로그인(개발용) | `LLM_PROFILE=system` | 기존 CLI 로그인을 그대로 사용. 연결·해제를 숨기고(API는 409 `profile_system`) "이 PC의 기존 로그인 사용 중"으로 표시. 동작 확인은 가능 |

앱 데이터 폴더는 WSL의 `${XDG_DATA_HOME:-~/.local/share}/shortus-judge`다. `/mnt/` 아래(Windows 드라이브)와 OS 임시 폴더는 쓰지 않는다. 폴더 권한은 0700이다.

```text
shortus-judge/
├─ .shortus-judge-profile      앱이 만든 폴더라는 표시
├─ claude/<임의 id>/           CLAUDE_CONFIG_DIR
├─ codex/<임의 id>/            CODEX_HOME
└─ current.json                공급자별 current(연결됨)와 pending(연결 중, 만료 시각) 프로필 id
```

- 데이터 폴더 하나에 서버 하나만 쓴다. 시험할 때는 `SHORTUS_JUDGE_DATA_DIR`로 다른 폴더를 지정한다.
- 서버는 시작할 때 이전 실행의 `pending`과, `current.json`이 가리키지 않는 프로필 폴더를 §4의 3단계 조건으로 정리한다.
- 자식 프로세스 환경은 지금의 허용 목록만 쓴다. 앱 전용 모드에서는 부모의 `CLAUDE_CONFIG_DIR`·`CODEX_HOME`을 넘기지 않고 위 경로로 정한다. 두 변수가 없거나 앱 데이터 폴더 밖이면 실행하지 않는다.
- 인증 관련 환경 변수(`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `OPENAI_API_KEY`, `CODEX_API_KEY`와 주소를 바꾸는 변수)는 허용 목록에 없으므로 자식 프로세스에 전달되지 않는다.
- Codex 명령에는 모두 `-c cli_auth_credentials_store="file"`을 넘긴다. Claude에는 `DISABLE_UPDATES=1`을 넣는다.
- 인증 파일은 앱이 열거나 복사하지 않는다. 상태는 `codex login status`, `claude auth status`로만 확인한다.
- 상태 확인은 30초 동안 결과를 재사용하고, 연결 중일 때만 3초 간격으로 확인한다. `auth status` 실행만으로 토큰 갱신이 시작될 수 있다는 보고가 있어 횟수를 줄인다.

## 4. 연결 해제

CLI의 `logout`은 부르지 않는다. Codex는 서버에 토큰 폐기를 요청하고, Claude는 폐기 여부가 확인되지 않았다.

| 단계 | 동작 |
|---|---|
| 1 | 실행 중인 판정이나 연결이 있으면 409(`provider_busy`) |
| 2 | `current.json`의 `current`에서 프로필 id를 지움 |
| 3 | 그 프로필 폴더를 삭제. 경로가 앱 데이터 폴더 안이고, 표시 파일이 있고, 링크가 아닐 때만 |

다음 연결은 새 id의 빈 프로필에서 시작한다. 화면에는 "이 앱에서만 연결을 끊었습니다. 계정의 로그인 기록은 각 서비스의 계정 설정에서 끊을 수 있습니다"라고 표시한다.

## 5. CLI 설치

CLI는 `tools/codex`와 `tools/claude`의 `package.json`에 정확한 버전으로 고정하고 lockfile을 둔다(Codex 0.171.0, Claude Code 2.1.330). `npm run setup:codex`와 `npm run setup:claude`가 해당 폴더에서 `npm ci`를 실행한다.

루트 의존성에 넣지 않는 이유는 두 가지다. 두 CLI의 설치 크기가 합쳐 약 825MB(Linux x64)라 데모만 볼 사람에게 부담이고, Claude Code를 제품에 미리 설치하면 Commercial Terms 동의 조건이 붙는다. 쓰는 사람이 하나를 골라 설치한다.

실행 파일은 `CLAUDE_CLI_PATH`·`CODEX_CLI_PATH`, `tools/`의 설치본 순서로 찾는다. Claude는 postinstall이 실행되지 않을 수 있어 플랫폼 패키지의 바이너리를 직접 찾는다. `LLM_PROFILE=system`에서는 지금처럼 PATH도 찾는다.

## 6. API

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/settings/llm/{provider}/connect` | 연결 시작. 202와 연결 세션 |
| GET | `/api/settings/llm/{provider}/connect` | 진행 중이거나 마지막 연결 세션 |
| DELETE | `/api/settings/llm/{provider}/connect` | 진행 중인 연결 취소 |
| DELETE | `/api/settings/llm/{provider}/connection` | 연결 해제(§4) |
| POST | `/api/settings/llm/{provider}/test` | 동작 확인 1회 |

`GET /api/health/integrations`의 공급자 항목에 `state`, `verified_at`, `profile`, `methods`, `setup_command`를 더한다. `logged_in`은 `state = connected`와 같다.

연결 세션 상태:

| 상태 | 의미 |
|---|---|
| `starting` | CLI를 시작하는 중 |
| `waiting` | 사용자 승인을 기다림. `verification_url`·`user_code`는 Codex만 있음 |
| `verifying` | 승인됨. 별도 프로세스로 저장 여부 확인 중 |
| `connected` / `failed` / `expired` / `canceled` | 끝남. URL과 코드는 null로 지움 |

- Codex의 완료는 `account/login/completed`의 `success`로 판단한다. 취소 때도 이 알림이 온다. 그 뒤 app-server를 끝내고 `codex login status`로 저장을 확인한다.
- 연결은 전체에서 1건만 한다. 다른 연결이 있으면 409(`connect_in_progress`), 이미 연결돼 있으면 409(`already_connected`)다.
- 제한 시간은 Codex 15분, Claude 10분이다. 취소·만료·서버 정상 종료 때 Codex app-server는 트리째 종료한다. 실패하거나 취소된 프로필 폴더는 §4의 3단계로 지운다.
- Claude는 서버가 앱 전용 프로필로 `claude auth login --claudeai`를 자식 프로세스로 실행한다. stdin은 열어 두되 쓰지 않고, stdout·stderr는 읽거나 저장하지 않는다. 종료 코드가 0이면 `auth status`로 저장을 확인해 `connected`로 바꾼다. 취소·만료·서버 정상 종료 때 이 프로세스를 트리째 종료한다. 0이 아닌 코드로 끝나면 `failed`(`process_error`)다.
- WSL에는 브라우저가 없으므로 로그인 프로세스의 `BROWSER`를 저장소의 `tools/open-windows-browser.sh`로 정한다. 이 스크립트는 CLI가 넘긴 주소를 `rundll32.exe url.dll,FileProtocolHandler`로 Windows 기본 브라우저에 전달하고, 주소를 출력하거나 저장하지 않는다. Windows 실행 파일을 부를 수 없으면(`/proc/sys/fs/binfmt_misc/WSLInterop` 없음, 또는 `rundll32.exe` 없음) CLI를 실행하지 않고 `failed`(`browser_unavailable`)다.
- 로그인 콜백은 CLI가 WSL의 127.0.0.1에서 받는다. Windows 브라우저가 WSL의 127.0.0.1 포트에 닿는지는 이 PC(NAT 모드)에서 확인했다. `.wslconfig`에서 `localhostForwarding`을 껐으면 되지 않는다.
- 취소 직후 로그인이 완료돼도 그 프로필은 쓰지 않고 지운다.

## 7. 보안

| 위협 | 대응 |
|---|---|
| 다른 사이트가 로컬 서버를 호출(CSRF) | GET이 아닌 요청은 `Content-Type: application/json`만 받고, `Origin`이 있으면 서버 자신 또는 개발 웹 주소와 같아야 하며, `Sec-Fetch-Site`가 있으면 `same-origin`이나 `none`이어야 한다. 아니면 403. 본문 없는 DELETE는 Content-Type 검사에서 뺀다. CORS 허용 헤더는 내지 않는다 |
| DNS rebinding | 지금처럼 `Host`가 `127.0.0.1`·`localhost`가 아니면 403 |
| 다른 사이트의 화면 안에 넣기 | `frame-ancestors 'none'`과 `X-Frame-Options: DENY` |
| LAN 접근 | `127.0.0.1`에만 바인딩 |
| 코드·URL 노출 | 연결이 `waiting`인 동안 연결 세션 응답에만 담고 `Cache-Control: no-store`. 로그, DB, 다른 응답, 브라우저 저장소에는 두지 않는다 |
| 키·토큰 노출 | 응답·로그·DB·오류 상세에 담지 않는다. CLI의 stdout·stderr를 연결 과정에서 저장하지 않고, 오류는 정해진 코드로만 바꾼다 |

같은 PC에서 실행되는 다른 프로그램은 로컬 서버를 호출할 수 있다. 이는 막지 않는다.

## 8. 클래스

```mermaid
classDiagram
  direction TB
  class LlmSettingsController {
    +connect(provider: string) ConnectSession
    +session(provider: string) ConnectSession
    +cancel(provider: string) void
    +disconnect(provider: string) void
    +test(provider: string) TestResult
  }
  class LlmAuthService {
    -current: ConnectSession
    +connect(provider: string) ConnectSession
    +cancel(provider: string) void
    +disconnect(provider: string) void
    +test(provider: string) TestResult
  }
  class LlmProvider {
    <<interface>>
    +auth: ProviderAuth
  }
  class ProviderAuth {
    <<interface>>
    +methods: AuthMethod[]
    +status() AuthStatus
    +start(signal: AbortSignal) ConnectStep
    +disconnect() void
  }
  class CliAuth {
    <<abstract>>
    #profile: CliProfile
    +status() AuthStatus
    +disconnect() void
  }
  class CodexAuth {
    +start(signal: AbortSignal) ConnectStep
  }
  class ClaudeCodeAuth {
    +start(signal: AbortSignal) ConnectStep
  }
  class CliProfile {
    +directory() string
    +environment(purpose: CliPurpose) object
    +create() string
    +remove() void
  }

  LlmSettingsController ..> LlmAuthService
  LlmAuthService ..> LlmProvider
  LlmProvider *-- ProviderAuth
  ProviderAuth <|.. CliAuth
  CliAuth <|-- CodexAuth
  CliAuth <|-- ClaudeCodeAuth
  CliAuth *-- CliProfile
```

- `LlmAuthService`는 공급자를 구별하지 않는다. 동시 1건, 제한 시간, 취소, 세션 상태만 맡는다.
- 공급자마다 지원하는 연결 방법을 `methods`(`device_code`, `browser`)로 알리고, 화면은 `methods`만 보고 그린다. Gemini CLI를 추가하면 `CliAuth`를 상속해 `start`를 구현한다.
- `CliLlmProvider`의 환경 구성은 `CliProfile.environment(purpose)`로 옮긴다. `purpose`는 `judge`, `test`, `status`, `login`이다.

## 9. 승인 시험 절차 (QA-22)

실제 로그인은 사용자가 직접 승인하고, `main`이 시작을 알릴 때만 한다. 새 로그인이 기존 로그인을 끊는지는 확인되지 않았다. 이 PC의 파티 멤버도 기존 로그인을 쓰므로, 기존 로그인이 끊기면 작업 중인 멤버가 멈출 수 있다. 공급자를 하나씩, Codex부터 시험한다.

### 9.1 시작 전

| 하는 사람 | 할 일 |
|---|---|
| QA | `LLM_PROFILE=app`, 빈 앱 데이터 폴더, QA 전용 DB와 포트로 시작. 실제 로그인 없이 연결 시작 → 취소를 1회 해서 CLI 프로세스의 프로필 경로가 앱 데이터 폴더 안인지 확인 |
| QA | 기존 프로필 인증 파일의 존재·크기·수정 시각만 기록. 내용은 열지 않고 `auth status`도 실행하지 않음 |
| 사용자 | 기존 CLI가 평소처럼 되는지 확인. 멈춰도 되는 시간인지 확인 |

### 9.2 진행

| 순서 | 사용자 | QA가 확인 |
|---|---|---|
| 1 | 설정에서 Codex 연결을 누름 | 코드·URL 표시, 로그·DB에 없음 |
| 2 | 열린 사이트에서 주소가 OpenAI인지 확인하고 코드를 입력해 승인 | `verifying` → `connected`, 응답에서 코드가 사라짐 |
| 3 | 동작 확인을 누르고, 개발 정책에서 판정 1건 실행 | 호출 성공, 판정 완료, 사용한 프로필이 앱 전용 |
| 4 | 기존 CLI를 평소처럼 사용 | 기존 로그인이 유지되는지 사용자가 확인 |
| 5 | 서버를 다시 시작 | 연결 유지 |
| 6 | 연결 해제 | `disconnected`, 앱 프로필 폴더 없음, 사용자가 기존 CLI를 다시 확인 |
| 7 | Claude로 1~6 반복(1~2는 열린 브라우저 창에서 로그인) | 같음 |

기존 인증 파일의 수정 시각은 다른 작업이 정상 사용해도 바뀐다. 그래서 변화만으로 영향이 있다고 판단하지 않고, 4·6단계의 사용자 확인을 기준으로 한다.

### 9.3 중단 조건

- CLI 프로세스의 프로필 경로가 앱 데이터 폴더 밖이다.
- 승인 화면이 다른 기기나 세션의 로그아웃을 요구한다.
- 코드·URL·키가 로그, DB, 화면 캡처에 남았다.
- 사용자의 기존 CLI가 로그아웃됐거나 오류를 낸다. 이때는 재시도하거나 해제하지 않고, 사용자에게 알린 뒤 사용자가 다시 로그인할지 정한다.
