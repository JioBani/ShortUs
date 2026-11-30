# 쇼츠 대본 품질 판정기

쇼더스 대본을 수집해 판정하고, 결과와 근거를 로컬 대시보드에서 조회합니다. 원문 입력, 쇼더스 대본 ID, 대본 JSON을 받을 수 있습니다.

## 실행

Node.js 22.13 이상, npm, Docker Compose가 필요합니다. 저장소 루트에서 실행합니다.

```sh
npm ci
docker compose up -d --wait
npm run dev:server
```

다른 터미널에서 같은 폴더를 열고 웹을 시작합니다.

```sh
npm run dev:web
```

브라우저에서 [http://127.0.0.1:4311](http://127.0.0.1:4311)을 엽니다. API는 `http://127.0.0.1:4310/api`에서 실행되고 첫 부팅 때 PostgreSQL 스키마를 마이그레이션합니다.

새 판정에서 **대본 JSON**을 선택하면 쇼더스 키 없이 아래 입력으로 시작할 수 있습니다. 기본 정책은 켜진 검사가 없으므로 `REVIEW`와 이유 코드 `no_gate_passed`를 저장합니다.

```json
{
  "sections": [
    { "role": "hook", "text": "새봄도서관이 이번 주말에 무료 수리 교실을 엽니다." }
  ]
}
```

**원문 입력**과 **쇼더스 대본 ID**를 쓰려면 대시보드 설정에서 쇼더스 API 키를 검증해 연결합니다. 재시작 후에도 키를 사용하려면 `.env.example`을 루트의 `.env`로 복사한 뒤 `SHORTUS_API_KEY`를 채웁니다. 원문 입력은 쇼더스에 대본 초안만 요청하고 자동 영상 제작은 끕니다.

## 환경 변수

서버는 루트 `.env` 또는 터미널 환경 변수를 읽습니다. 웹 변수는 웹 서버를 시작하는 터미널에 설정합니다.

| 변수 | 기본값 | 용도 |
| --- | --- | --- |
| `SHORTUS_API_KEY` | 빈 값 | 쇼더스 API 키 |
| `SERVER_PORT` | `4310` | API 포트 |
| `DB_PORT` | `55432` | Docker Compose가 공개하는 PostgreSQL 포트와 서버 연결 포트 |
| `APP_PROFILE` | 기본 정책 | `dev`일 때 예시 코드·LLM 검사 두 개를 켭니다. |
| `CLAUDE_CLI_PATH` | 자동 탐색 | Claude Code 실행 파일 경로 |
| `CODEX_CLI_PATH` | 자동 탐색 | Codex 실행 파일 또는 npm의 `bin/codex.js` 경로 |
| `WEB_PORT` | `4311` | 웹 포트 |
| `API_PROXY_TARGET` | `http://127.0.0.1:4310` | 웹의 `/api` 요청이 전달되는 주소 |

API 포트를 `4320`으로 바꾸면 웹 터미널에 `API_PROXY_TARGET=http://127.0.0.1:4320`도 설정합니다. PostgreSQL 포트를 바꿀 때는 Docker Compose와 서버에 같은 `DB_PORT`를 적용합니다. PowerShell에서는 `$env:WEB_PORT = '4321'`처럼 설정합니다.

개발 정책은 `APP_PROFILE=dev`를 설정하고 API를 재시작하면 적용됩니다. 개발 정책의 검사 동작을 확인할 때 대시보드에서 Claude Code 또는 Codex를 선택합니다. 각 CLI의 설치 및 인증 상태는 설정에서 확인할 수 있습니다. 같은 대본을 다시 제출하면 새 작업과 판정이 생성됩니다.

## 개발 정책에서 검사 바꾸기

예시 검사는 `apps/server/src/judge/checks/examples`에 있습니다. 새 검사를 시험하려면 `CodeCheck` 또는 `LlmCheck`를 상속한 클래스에 고유한 검사 ID와 이름을 지정하고, `apps/server/src/judge/dev-check-list.ts`에 그 클래스의 인스턴스를 추가합니다. `apps/server/config/policy.dev.json`의 `usage`에 같은 ID를 `gate` 또는 `diagnostic`으로 등록합니다. 검사 설정은 `params.checks`의 해당 ID에 둡니다.

검사를 교체할 때는 같은 ID를 가진 클래스의 인스턴스로 목록의 한 줄을 바꿉니다. 검사만 끄려면 정책의 `usage`에서 해당 ID를 지웁니다. API를 재시작하면 새 판정부터 바뀐 검사를 사용하고, 이전 판정에는 당시의 검사 이름과 결과가 표시됩니다.

## 빌드와 검증

```sh
npm run build
npm test
```

`npm test`는 판정 규칙과 검사 확장을 단위 시험하고, 임시 PostgreSQL 데이터베이스를 만들어 저장된 쇼더스 응답과 LLM 대역으로 API·작업 큐·저장을 통합 시험합니다. PostgreSQL이 실행 중이어야 하며 실제 쇼더스 생성과 LLM 과금·한도를 사용하지 않습니다. 쇼더스 시험 자료에서 대본·원문 ID는 가상 값으로 치환하고 영상 제작과 무관한 필드만 남겼습니다.

웹 빌드 결과는 `npm run preview -w @shortus/web`로 열 수 있습니다. API 계약이 바뀌면 `npm run api:generate -w @shortus/web`로 클라이언트를 다시 생성합니다.
