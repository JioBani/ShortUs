# 쇼츠 대본 품질 판정기

쇼더스 대본을 수집해 판정하고, 결과와 근거를 로컬 대시보드에서 조회합니다. 원문 입력, 쇼더스 대본 ID, 대본 JSON을 받을 수 있습니다.

## 실행

Windows에서는 WSL2 Ubuntu 22.04 이상에서 서버와 CLI를 실행합니다. Ubuntu에서 Node.js 22.13 이상과 npm을 사용하고, Docker Desktop의 WSL 연동 또는 Ubuntu에 설치한 Docker를 준비합니다. Windows 프로그램 실행(interop)과 로컬 포트 전달을 켜 두세요.

저장소는 Ubuntu 터미널에서 WSL 홈 폴더 아래에 복제합니다. `/mnt/c` 등 Windows 드라이브에 둔 저장소는 시작 단계에서 실행을 중지합니다. 이어서 저장소 루트에서 다음 두 명령을 실행합니다.

```sh
npm ci
npm start
```

`npm start`는 WSL에서 Docker Compose로 PostgreSQL을 준비한 뒤 서버와 대시보드를 빌드합니다. Windows 브라우저에서 [http://127.0.0.1:4310](http://127.0.0.1:4310)을 엽니다. 첫 부팅 때 PostgreSQL 스키마를 마이그레이션합니다.

새 판정에서 **대본 JSON**을 선택하면 쇼더스 키 없이 아래 입력으로 시작할 수 있습니다. 기본 정책은 켜진 검사가 없으므로 `REVIEW`와 이유 코드 `no_gate_passed`를 저장합니다.

```json
{
  "sections": [
    { "role": "hook", "text": "새봄도서관이 이번 주말에 무료 수리 교실을 엽니다." }
  ]
}
```

**원문 입력**과 **쇼더스 대본 ID**를 쓰려면 대시보드 설정에서 쇼더스 API 키를 검증해 연결합니다. 재시작 후에도 키를 사용하려면 `.env.example`을 루트의 `.env`로 복사한 뒤 `SHORTUS_API_KEY`를 채웁니다. 원문 입력은 쇼더스에 대본 초안만 요청하고 자동 영상 제작은 끕니다.

## 예시 데이터

`npm run demo`는 빌드 후 `demo/seed/*.json`을 적재하고 같은 주소에서 대시보드를 시작합니다. 예시 데이터가 있으면 판정 목록에서 **예시** 필터로 조회할 수 있습니다. 시드가 비어 있으면 0건을 적재한 뒤 서버가 정상 시작합니다.

빌드와 PostgreSQL 시작을 마쳤다면 `npm run demo:export -- <작업 UUID>`로 완료된 판정을 내보낼 수 있습니다. 직접 작성한 가상 원문을 쓴 완료 판정만 예시로 배포합니다. `npm run demo:load`를 다시 실행하면 같은 작업 ID를 건너뜁니다. `npm run demo:clear`는 DB에서 예시 판정만 지웁니다.

## LLM 연결

설정 화면에 표시된 설치 명령으로 사용할 CLI를 설치합니다. `npm run setup:codex`는 Codex 0.171.0, `npm run setup:claude`는 Claude Code 2.1.330을 설치합니다.

- Codex는 설정 화면의 연결 코드로 직접 승인합니다. ChatGPT 계정 설정에서 장치 코드 로그인을 활성화해야 할 수 있습니다.
- Claude Code는 설정에서 연결을 시작한 뒤 공식 CLI가 연 Windows 기본 브라우저에서 로그인합니다. 창이 열리지 않으면 WSL의 Windows 프로그램 실행(interop)과 기본 브라우저를 확인하세요.

연결하면 설정 화면에서 상태를 확인할 수 있습니다. **동작 확인**을 누르면 짧은 요청 한 번이 실행되며 구독 한도나 API 비용이 사용될 수 있습니다.

## 환경 변수

서버는 루트 `.env` 또는 터미널 환경 변수를 읽습니다. 웹 변수는 웹 서버를 시작하는 터미널에 설정합니다.

| 변수 | 기본값 | 용도 |
| --- | --- | --- |
| `SHORTUS_API_KEY` | 빈 값 | 쇼더스 API 키 |
| `SERVER_PORT` | `4310` | API 포트 |
| `DB_PORT` | `55432` | Docker Compose가 공개하는 PostgreSQL 포트와 서버 연결 포트 |
| `APP_PROFILE` | 기본 정책 | `dev`일 때 예시 코드·LLM 검사 두 개를 켭니다. |
| `LLM_PROFILE` | `app` | 앱 전용 연결. 개발용 `system`은 기존 CLI 로그인으로 실행 |
| `SHORTUS_JUDGE_DATA_DIR` | `${XDG_DATA_HOME:-~/.local/share}/shortus-judge` | 앱 전용 CLI 프로필의 WSL 절대 경로. 저장소, `/mnt`, 기존 CLI 프로필 밖의 폴더 |
| `CLAUDE_CLI_PATH` | `tools/claude` 설치본 | Claude Code 실행 파일 경로 |
| `CODEX_CLI_PATH` | `tools/codex` 설치본 | Codex 실행 파일 또는 npm의 `bin/codex.js` 경로 |
| `WEB_PORT` | `4311` | 웹 포트 |
| `API_PROXY_TARGET` | `http://127.0.0.1:4310` | 웹의 `/api` 요청이 전달되는 주소 |

개발 중 화면과 API를 별도로 실행하려면 `npm run db:start` 후 두 터미널에서 `npm run dev:server`와 `npm run dev:web`을 각각 실행합니다. API 포트를 `4320`으로 바꾸면 웹 터미널에도 `API_PROXY_TARGET=http://127.0.0.1:4320`을 설정합니다. 웹 포트를 바꾸면 두 터미널에 같은 `WEB_PORT`를 적용합니다. PostgreSQL 포트를 바꿀 때는 Docker Compose와 서버에 같은 `DB_PORT`를 적용합니다.

개발 정책은 `APP_PROFILE=dev`를 설정하고 API를 재시작하면 적용됩니다. 개발 정책의 검사 동작을 확인할 때 대시보드에서 Claude Code 또는 Codex를 선택합니다. 각 CLI의 설치 및 인증 상태는 설정에서 확인할 수 있습니다. 같은 대본을 다시 제출하면 새 작업과 판정이 생성됩니다.

## 개발 정책에서 검사 바꾸기

새 검사를 시험하려면 `CodeCheck` 또는 `LlmCheck`를 상속한 클래스에 고유한 검사 ID와 이름을 지정합니다. [예시 코드 검사](apps/server/src/judge/checks/examples/example-code.check.ts)와 [예시 LLM 검사](apps/server/src/judge/checks/examples/example-llm.check.ts)를 참고할 수 있습니다.

`apps/server/src/judge/checks/examples/example-sections.check.ts`에 아래처럼 파일을 추가하면, 개발 환경에서 섹션 수를 반환하는 검사 하나를 시험할 수 있습니다.

```ts
import type { CheckOutcome, JudgeInput } from '@shortus/contract';
import { CodeCheck } from '../code-check';

export class ExampleSectionsCheck extends CodeCheck<undefined> {
  readonly id = 'example_sections';
  readonly name = '예시 섹션 수';
  readonly reasonCodes = [];

  parseParams(raw: unknown): undefined {
    if (raw !== undefined) throw new Error('example_sections has no parameters');
  }

  protected inspect(input: JudgeInput): CheckOutcome {
    return {
      status: 'pass',
      provenance: 'code',
      reasonCode: null,
      summary: `대본 섹션 ${input.script.sections.length}개`,
      evidence: [],
      value: input.script.sections.length,
    };
  }
}
```

`apps/server/src/judge/dev-check-list.ts`에서 `ExampleSectionsCheck`를 가져와 검사 배열에 `new ExampleSectionsCheck()`를 추가합니다. `apps/server/config/policy.dev.json`의 `usage`에 `"example_sections": "diagnostic"`을 넣으면 결과 상세에 새 항목이 표시됩니다. 결정에 반영하는 검사는 `gate`로 등록합니다. 검사 설정은 `params.checks`의 해당 ID에 둡니다.

검사와 LLM 호출의 `parseParams`로 정책 설정을 검증합니다. 켜진 검사나 호출의 설정이 잘못되면 서버 시작 시 오류가 납니다. 기본 기준값은 정책 파일에 적고, 호출의 설정은 `params.calls`에 둡니다.

LLM 호출의 `prompt.txt`와 `schema.json`은 `apps/server/src/judge/calls/<호출 ID>/`에 둡니다. 사전처럼 파일을 읽는 자원은 `apps/server/resources/<자원 ID>/`에 두고, 같은 폴더의 `SOURCE.md`에 기관·제목·URL·이용 조건·받은 날짜를 적습니다. 자원은 `lazyResource`로 첫 사용 때 읽으며, 읽기에 실패한 항목은 `not_measured/resource_missing`이 됩니다.

검사별 시험은 `apps/server/test/judge/<검사 ID>.test.cjs`, 시험 자료는 `apps/server/test/fixtures/judge/<검사 ID>/`에 둡니다. LLM 검사 시험에서는 `LlmPort` 대역으로 결과를 고정할 수 있습니다.

검사를 교체할 때는 같은 ID를 가진 클래스의 인스턴스로 목록의 한 줄을 바꿉니다. 검사만 끄려면 정책의 `usage`에서 해당 ID를 지웁니다. API를 재시작하면 새 판정부터 바뀐 검사를 사용하고, 이전 판정에는 당시의 검사 이름과 결과가 표시됩니다.

## 빌드와 검증

```sh
npm run build
npm test
```

`npm test`는 판정 규칙과 검사 확장을 단위 시험하고, 임시 PostgreSQL 데이터베이스를 만들어 저장된 쇼더스 응답과 LLM 대역으로 API·작업 큐·저장을 통합 시험합니다. PostgreSQL이 실행 중이어야 하며 실제 쇼더스 생성과 LLM 과금·한도를 사용하지 않습니다. 쇼더스 시험 자료에서 대본·원문 ID는 가상 값으로 치환하고 영상 제작과 무관한 필드만 남겼습니다.

`npm run test:cli-isolation`은 별도 CLI 격리 시험 명령입니다. `.env`와 기존 CLI 인증 폴더가 없는 복제본에서 Linux용 의존성과 CLI를 설치하고 Docker 내부 네트워크(`docker network create --internal`)의 컨테이너에서 실행합니다. 시험은 외부 IPv4·IPv6 연결 실패를 먼저 확인한 뒤 임시 프로필과 루프백 모델을 사용해 도구 차단과 표식 파일 접근을 점검합니다. 246688c와 e296e8e 당시 점검에서는 외부 송신을 측정하지 않았습니다.

웹 빌드 결과는 `npm run preview -w @shortus/web`로 열 수 있습니다. API 계약이 바뀌면 `npm run api:generate -w @shortus/web`로 클라이언트를 다시 생성합니다.
