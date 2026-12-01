# 실행과 예시 데이터 설계

## 1. 실행

**지원 환경은 Windows의 WSL2(Ubuntu)뿐이다.** 판정 서버, CLI, Docker 명령은 WSL 안에서 실행하고, 대시보드는 Windows 브라우저에서 `http://127.0.0.1:4310`으로 연다. Windows에서 직접 실행하거나 macOS·일반 Linux에서 실행하는 것은 지원하지 않는다.

| 준비 | 내용 |
|---|---|
| WSL2 | Ubuntu 22.04 이상, `localhostForwarding` 기본값(켜짐), Windows 프로그램 실행(interop) 켜짐 |
| WSL 안 | Node.js 22.13 이상, npm, Docker(Docker Desktop의 WSL 연동 또는 WSL에 설치한 Docker) |
| 저장소 위치 | WSL 홈 폴더 아래. `/mnt/c` 같은 Windows 드라이브에서는 실행하지 않음 |

- 서버는 시작할 때 환경을 확인한다. Windows이거나 저장소가 `/mnt/` 아래면 이유와 WSL 실행 방법을 출력하고 종료한다. 그 밖의 비 WSL 환경(자동 시험용 Linux 컨테이너 등)은 "지원하지 않는 환경" 경고만 출력한다.

판정 서버가 빌드된 대시보드를 같은 포트로 제공한다.

| 명령 | 하는 일 |
|---|---|
| `npm ci` | 의존성 설치. LLM CLI는 포함하지 않음 |
| `npm start` | PostgreSQL 컨테이너 시작(준비될 때까지 대기) → 빌드 → 서버 시작. `http://127.0.0.1:4310` |
| `npm run demo` | `npm start`와 같고, 서버 시작 전에 예시 데이터를 적재 |

- 개발할 때는 지금처럼 `npm run dev:server`와 `npm run dev:web`을 따로 쓴다.
- LLM 설치·로그인 명령은 `login-connect.md`에 있다.
- `npm start`와 `npm run demo`는 형태소 모델(Kiwi, 105MB)이 없으면 고정 버전을 내려받아 SHA-256을 확인한다(`npm run setup:kiwi`와 같음). 실패하면 원인과 명령을 출력하고 서버는 시작한다. 이때 L4가 미측정이라 다른 위반이 없으면 REVIEW가 되며, 상태 API와 화면에 "형태소 자원 미설치"를 보인다.

| 요청 | 응답 |
|---|---|
| `/api/openapi.yaml`, `/api/docs` | API 명세와 보기 화면 |
| 그 밖의 `/api/*` | API. 없는 경로는 JSON 404 |
| 대시보드 빌드에 있는 파일 | 파일. 이름에 해시가 있는 파일은 오래 캐시, `index.html`은 `no-cache` |
| 그 밖의 GET(`Accept`에 `text/html`) | `index.html`(화면 주소로 직접 들어오는 경우) |
| 그 밖 | 404 |
| 빌드가 없을 때의 화면 요청 | 503과 `npm run build` 안내 |

대시보드는 같은 주소의 `/api`를 부르므로 CORS 설정이 없다. `Host` 검사와 `login-connect.md` §7의 응답 헤더는 화면 응답에도 적용한다.

## 2. 예시 데이터

쇼더스 키와 LLM이 없어도 미리 저장한 판정 결과를 화면에서 볼 수 있게 한다. 예시는 실제 판정에서 내보낸 결과만 쓰고 손으로 고치지 않는다. 시드는 14개 항목 판정 5건(PASS 2, REVISE 2, REVIEW 1, 이 중 Claude 1건)이다. REVIEW는 공급자 지연으로 L5·L9가 실행 실패한 결과를 그대로 담았다.

| 명령 | 하는 일 |
|---|---|
| `npm run demo:export -- <작업 id>` | 완료된 판정 1건을 `demo/seed/<작업 id>.json`으로 내보냄 |
| `npm run demo:load` | `demo/seed/*.json`을 DB에 적재. 같은 id는 건너뜀. 시드가 없으면 "예시 데이터 0건"을 출력하고 정상 종료 |
| `npm run demo:clear` | 예시 데이터만 DB에서 삭제 |

### 2.1 시드 형식

```text
{
  "format": 1,
  "job":        evaluation_job (id, input_type, llm_provider, llm_model, created_at)
  "source":     source_document (title, body, source_type) 또는 null
  "script":     script_snapshot (sections, generation_params)
  "policy":     policy_version (id, label, content)
  "evaluation": evaluation (id, decision, reason_codes, prompt_version, judge_version, validation_scope?, created_at)
  "checks":     check_result 목록
  "llm_calls":  llm_call 목록 (call_type, repetition?, attempt, call_status, latency_ms, usage)
}
```

| 항목 | 규칙 |
|---|---|
| 내보낼 수 있는 작업 | `done`이고 예시가 아니며, 예시 검사(`example_*`)가 없는 판정 |
| 빼는 값 | 쇼더스 대본·원문 ID, 쇼더스 응답 원본, LLM 프롬프트와 원본 출력 |
| 적재할 때 채우는 값 | `raw_response`는 `{sections}`만, `prompt`는 빈 문자열, `raw_output`·`parsed`는 null |
| 검증 | 형식 번호, 필수 필드, enum, 결정이 `decide()`를 다시 계산한 값과 같은지. 하나라도 틀리면 그 파일 전체를 적재하지 않고 0이 아닌 값으로 종료 |
| 선택 필드 | `?`가 붙은 값이 없으면 `validation_scope`는 null, `repetition`은 1 |
| 적재 | 파일마다 한 트랜잭션 |
| 원문 | 우리가 쓴 가상 원문만 시드에 넣는다 |

`decide()`를 다시 계산하는 검증은 결정과 항목 결과가 서로 맞는지만 확인한다. 실제로 실행한 판정인지는 내보내기 명령만 쓰는 것으로 지킨다.

### 2.2 저장과 표시

`evaluation_job`에 `is_demo boolean not null default false`를 더한다(새 마이그레이션). `job`, `result`, `evaluations` 응답에 `is_demo`를 넣고, `GET /api/evaluations`에 `demo=include|only|exclude`(기본 `include`)를 더한다.

| 화면 | 표시 |
|---|---|
| 판정 목록 | 행마다 "예시 데이터" 배지, 전체/예시/내 판정 필터 |
| 판정 상세 | 맨 위에 "미리 저장한 판정 결과입니다. 이 PC에서 실행한 판정이 아닙니다"와 판정 시각, 판정기 버전, LLM 모델 |
| 새 판정 | 키나 LLM이 없어서 시작할 수 없을 때, 예시가 1건 이상이면(`GET /api/evaluations?demo=only&page_size=1`의 `total`) 예시 목록으로 가는 링크. 없거나 조회에 실패하면 링크를 보이지 않음 |
