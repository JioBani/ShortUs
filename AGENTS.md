# 에이전트용 설치 안내

이 문서는 AI 에이전트(Claude Code, Codex 등)가 이 프로젝트의 **설치 또는 실행을 요청받았을 때** 따르는 절차입니다. 그 밖의 작업에는 적용하지 않습니다. 제품 설명과 API 사용법은 `README.md`에 있습니다.

## 1. 기본 흐름

질문 없이 아래 순서대로 끝까지 진행합니다.

1. 시작 환경 확인, 필요하면 WSL 안의 폴더로 복제 (2장)
2. 없는 프로그램 설치 (3장)
3. 실행 설정 결정 (4장)
4. 설치와 실행 (5장)
5. 예시 결과 5건 적재와 확인 (6장)
6. 완료 보고 (7장)

사용자에게 묻는 경우는 다음뿐입니다. 필요한 것을 한 번에 모아 묻습니다.

- 관리자 권한(`sudo` 암호, Windows 관리자 승인)이 필요한 설치
- 재부팅이 필요한 설치
- Docker Desktop 설정처럼 사용자가 화면에서 해야 하는 일

### 지켜야 할 것

- 저장소는 **WSL 안의 폴더(홈 권장)** 에 둡니다. `/mnt` 아래에서는 실행되지 않습니다.
- LLM 로그인과 쇼더스 API 키는 **사용자가 설정 화면에서 직접** 입력합니다. 대화로 요청하지 않습니다. 인증 파일을 열지 않고 `.env`에서는 4장에 지정한 실행 설정만 확인합니다.
- 예시 결과를 보는 데에는 로그인과 키가 필요하지 않습니다. 판정 요청은 LLM 사용량과 쇼더스 생성 횟수를 사용하므로 실행하지 않습니다.
- 다른 폴더에서 만든 컨테이너, 볼륨, 프로세스, 앱 데이터 폴더를 재생성·중지·삭제하지 않습니다. `docker compose down`, `docker volume rm`, `--force-recreate`를 사용하지 않습니다. 이름이나 포트가 겹치면 4장에 따라 다른 값을 사용합니다.
- 실패하면 로그에서 확인한 원인을 알립니다. 확인하지 않은 성공을 보고하지 않습니다.

## 2. 시작 환경

먼저 현재 위치를 확인합니다.

| 환경 | 확인 방법 | 진행 |
|---|---|---|
| Windows | PowerShell, cmd, Git Bash 등에서 실행 중 | 2-가 |
| WSL의 `/mnt` 아래 | `uname -r`에 `microsoft`가 있고 `pwd -P`가 `/mnt/`로 시작 | 2-나 |
| WSL 안의 폴더 | `uname -r`에 `microsoft`가 있고 `pwd -P`가 `/mnt/` 밖 | 3장 |
| 그 밖의 Linux, macOS | 위에 해당하지 않음 | 지원하지 않는 환경임을 알리고 중단 |

원격 저장소는 `https://github.com/JioBani/ShortUs`이고, 복제할 폴더는 `~/shorts-judge`입니다. 이미 있으면 같은 이름 뒤에 `-2`, `-3`을 붙입니다. 단, 이전에 이 절차로 복제한 같은 저장소이면 그 폴더를 그대로 사용합니다.

### 가. Windows에서 시작

```powershell
wsl.exe -l -v
```

- 버전 2의 Ubuntu 22.04 이상이 있으면 그 배포판을 사용합니다. 없으면 사용자 승인을 받아 `wsl --install -d Ubuntu-22.04`를 실행합니다(관리자 권한과 재부팅이 필요할 수 있고, 첫 실행에서 사용자가 Linux 계정을 만듭니다).
- WSL의 홈 폴더에 복제합니다.

```powershell
$Distro = 'Ubuntu-22.04'                       # wsl -l -v 에서 확인한 이름
wsl.exe -d $Distro --cd '~' -- git clone https://github.com/JioBani/ShortUs shorts-judge
```

이후 3~6장의 명령은 모두 WSL에서 실행합니다.

```powershell
wsl.exe -d $Distro --cd '~/shorts-judge' -- bash -lc '명령'
```

여러 줄 스크립트는 따옴표가 바뀌지 않도록 WSL 안의 파일로 저장한 뒤 `bash 파일`로 실행합니다.

### 나. WSL의 /mnt 아래에서 시작

```bash
git clone https://github.com/JioBani/ShortUs ~/shorts-judge
cd ~/shorts-judge
```

원래 폴더에서 바꾼 내용은 복제되지 않습니다. `git status --short`에 변경이 있으면 완료 보고에 적습니다.

## 3. 없는 프로그램 설치

| 프로그램 | 확인 | 없을 때 |
|---|---|---|
| Node.js 22.13 이상 | `node -v` | 아래 nvm 설치. 사용자 권한으로 설치되며 승인 불필요 |
| Docker | `docker info`와 `docker compose version` | 아래 Docker |
| git, curl, tar | `command -v git curl tar` | 사용자 승인 후 `sudo apt-get install -y git curl tar` |

```bash
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] || curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
. "$NVM_DIR/nvm.sh"
nvm install 22
nvm use 22
```

비대화형 셸에서는 nvm이 자동으로 적용되지 않습니다. 새 셸마다 `. "$HOME/.nvm/nvm.sh" && nvm use 22`를 먼저 실행합니다.

Docker:

1. `docker info`가 실패하고 Windows에 Docker Desktop이 있으면 실행합니다: `powershell.exe -NoProfile -Command "Start-Process 'C:\Program Files\Docker\Docker\Docker Desktop.exe'"`. 최대 2분 동안 `docker info`를 다시 확인합니다.
2. Docker Desktop은 실행 중이나 WSL에서 `docker`를 찾을 수 없으면, 사용자에게 Settings → Resources → WSL integration에서 해당 배포판을 켜 달라고 요청합니다.
3. Docker Desktop이 없으면 사용자 승인을 받아 WSL에 Docker Engine을 공식 문서(https://docs.docker.com/engine/install/ubuntu/)의 apt 저장소 방식으로 설치하고, `sudo usermod -aG docker "$USER"`와 `sudo service docker start`를 실행한 뒤 WSL 세션을 다시 시작합니다.

## 4. 실행 설정 결정

서버와 Docker Compose는 환경 변수와 저장소의 `.env`를 읽습니다. 환경 변수가 `.env`보다 우선합니다. 이미 지정된 환경 변수는 바꾸지 않습니다.

| 변수 | 기본값 | 용도 |
|---|---|---|
| `SERVER_PORT` | 4310 | API와 대시보드 포트 |
| `DB_PORT` | 55432 | PostgreSQL 포트 |
| `COMPOSE_PROJECT_NAME` | `shortus-judge` | 컨테이너와 볼륨 이름의 앞부분 |
| `SHORTUS_JUDGE_DATA_DIR` | `~/.local/share/shortus-judge` | LLM 로그인 프로필. 저장소와 `/mnt` 밖의 절대 경로를 지정하고 서버마다 폴더를 분리 |

저장소 폴더에서 아래 스크립트를 실행합니다. 처음에는 기본값을 쓰되, 다른 설치와 겹치는 값만 바꿔 저장합니다. 다시 실행하면 저장한 값을 그대로 사용합니다.

```bash
mkdir -p ~/.local/state/shorts-judge
cat > ~/.local/state/shorts-judge/settings.sh <<'EOF'
REPO=$(pwd -P)
ID=$(printf %s "$REPO" | sha256sum | cut -c1-8)
STATE="${XDG_STATE_HOME:-$HOME/.local/state}/shorts-judge/$ID"
mkdir -p "$STATE"
if [ -f "$STATE/run.env" ]; then
  set -a; . "$STATE/run.env"; set +a
else
  # .env에서 아래 네 변수만 꺼낸다. 다른 값은 출력하지 않는다.
  for NAME in SERVER_PORT DB_PORT COMPOSE_PROJECT_NAME SHORTUS_JUDGE_DATA_DIR; do
    if [ -z "${!NAME:-}" ] && [ -f .env ]; then
      VALUE=$(NAME="$NAME" node -e 'const n=process.env.NAME;delete process.env[n];process.loadEnvFile(".env");process.stdout.write(process.env[n]??"")')
      [ -n "$VALUE" ] && printf -v "$NAME" %s "$VALUE"
    fi
  done
  busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null || docker ps --format '{{.Ports}}' | grep -q ":$1->"; }
  pick() { local P=$1; while busy "$P"; do P=$((P + 1)); done; echo "$P"; }
  : "${SERVER_PORT:=$(pick 4310)}"
  : "${DB_PORT:=$(pick 55432)}"
  if [ -z "${COMPOSE_PROJECT_NAME:-}" ]; then
    COMPOSE_PROJECT_NAME=shortus-judge
    if docker ps -aq --filter "label=com.docker.compose.project=shortus-judge" | grep -q . ||
       docker volume ls -q --filter "label=com.docker.compose.project=shortus-judge" | grep -q .; then
      COMPOSE_PROJECT_NAME="shortus-judge-$ID"
    fi
  fi
  if [ -z "${SHORTUS_JUDGE_DATA_DIR:-}" ]; then
    SHORTUS_JUDGE_DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/shortus-judge"
    [ -e "$SHORTUS_JUDGE_DATA_DIR" ] && SHORTUS_JUDGE_DATA_DIR="$SHORTUS_JUDGE_DATA_DIR-$ID"
  fi
  for NAME in SERVER_PORT DB_PORT COMPOSE_PROJECT_NAME SHORTUS_JUDGE_DATA_DIR; do
    printf '%s=%q\n' "$NAME" "${!NAME}"
  done > "$STATE/run.env"
  export SERVER_PORT DB_PORT COMPOSE_PROJECT_NAME SHORTUS_JUDGE_DATA_DIR
fi
URL="http://127.0.0.1:$SERVER_PORT"
LOG="$STATE/server.log"
PIDFILE="$STATE/server.pid"
server_pid() {
  local PID
  [ -s "$PIDFILE" ] || return 1
  PID=$(cat "$PIDFILE")
  [[ "$PID" =~ ^[1-9][0-9]*$ ]] || return 1
  [ "$(readlink -e "/proc/$PID/cwd")" = "$REPO" ] || return 1
  [ "$(ps -p "$PID" -o pgid= 2>/dev/null | tr -d ' ')" = "$PID" ] || return 1
  [ "$(ps -p "$PID" -o args= 2>/dev/null)" = 'npm start' ] || return 1
  printf '%s\n' "$PID"
}
running() { server_pid >/dev/null && curl -fsS -o /dev/null "$URL/api/evaluations?page_size=1"; }
EOF
. ~/.local/state/shorts-judge/settings.sh
echo "주소 $URL / DB 포트 $DB_PORT / Compose $COMPOSE_PROJECT_NAME / 로그 $LOG"
```

이후 명령은 이 설정을 불러온 셸에서 실행합니다. 새 셸에서는 저장소 폴더에서 nvm과 `. ~/.local/state/shorts-judge/settings.sh`를 다시 실행합니다.

Compose 프로젝트 이름을 미리 지정했다면, `docker ps -a --filter "label=com.docker.compose.project=$COMPOSE_PROJECT_NAME" --format '{{.Label "com.docker.compose.project.working_dir"}}'`로 소유 폴더를 확인합니다. 다른 폴더가 나오면 실행 전에 겹치지 않는 이름을 골라 `run.env`를 갱신합니다.

## 5. 설치와 실행

```bash
running && echo "이미 실행 중: $URL"
```

이미 실행 중이면 다시 시작하지 않고 6장으로 갑니다. `server_pid`는 성공하지만 `running`은 실패하면 이미 시작 중인 서버를 기다립니다. 둘 다 실패하면 설치합니다.

```bash
npm ci
npm run setup:codex  || echo "Codex CLI 설치 실패(예시 조회에는 영향 없음)"
npm run setup:claude || echo "Claude Code CLI 설치 실패(예시 조회에는 영향 없음)"
```

`npm start`는 PostgreSQL 시작, 형태소 모델 설치, 빌드, 서버 실행을 차례로 합니다. 세션이 끝나도 유지되도록 백그라운드로 실행합니다.

먼저 실행 파일을 만듭니다.

```bash
cat > "$STATE/start.sh" <<EOF
#!/usr/bin/env bash
cd "$REPO"
[ -s "\$HOME/.nvm/nvm.sh" ] && . "\$HOME/.nvm/nvm.sh" && nvm use 22 > /dev/null
set -a; . "$STATE/run.env"; set +a
echo \$\$ > "$PIDFILE"
exec npm start > "$LOG" 2>&1 < /dev/null
EOF
echo "$STATE/start.sh"
```

WSL에서 시작한 경우:

```bash
setsid bash "$STATE/start.sh" > /dev/null 2>&1 < /dev/null &
sleep 2
```

Windows에서 시작한 경우에는 숨은 `wsl.exe` 프로세스로 실행해 WSL이 자동 종료되지 않게 합니다.

```powershell
$StartPath = '위에서 출력한 start.sh 경로'
Start-Process -WindowStyle Hidden wsl.exe -ArgumentList '-d', $Distro, '--', 'setsid', '--wait', 'bash', ('"{0}"' -f $StartPath)
```

준비될 때까지 기다립니다. 첫 실행은 모델 다운로드(약 105MB)와 빌드 때문에 시간이 걸립니다.

```bash
READY=
for _ in $(seq 1 200); do
  curl -fsS -o /dev/null "$URL/api/health/integrations" 2>/dev/null && { READY=1; break; }
  kill -0 "$(cat "$PIDFILE")" 2>/dev/null || break
  sleep 3
done
[ -n "$READY" ] && echo "서버 준비 완료" || { echo "서버가 준비되지 않음"; tail -n 40 "$LOG"; false; }
```

실패하면 6장으로 가지 않고, 로그에서 확인한 원인에 따라 8장을 봅니다.

## 6. 예시 적재와 확인

서버가 준비된 뒤 같은 데이터베이스에 예시 판정 5건을 적재합니다. 이미 있으면 건너뜁니다.

```bash
npm run demo:load
curl -fsS -o /dev/null "$URL/" && echo "대시보드 응답 확인"
curl -fsS "$URL/api/evaluations?demo=only&page_size=1" | grep -o '"total":[0-9]*'
curl -fsS "$URL/api/health/integrations"
```

- `total`이 5여야 합니다.
- Windows에서 시작했으면 Windows에서도 접속되는지 `curl.exe -fsS -o NUL http://127.0.0.1:<포트>/`로 확인합니다.
- LLM이 연결되지 않은 것은 정상입니다.

### 다시 실행

WSL이나 PC를 다시 시작하면 서버가 종료됩니다. 저장소 폴더에서 4장의 설정을 불러오고 5장의 실행 파일로 다시 시작합니다(`npm ci`와 CLI 설치는 생략). 컨테이너와 데이터는 유지됩니다. 서버를 멈출 때는 이 절차로 실행한 프로세스만 멈춥니다.

```bash
PID=$(server_pid) && kill -TERM -- "-$PID"
```

## 7. 완료 보고

아래 형식으로 알립니다.

```text
설치와 실행이 끝났습니다.
- 대시보드: <URL>  (판정 목록에서 "예시"를 선택하면 실제 판정 결과 5건을 볼 수 있습니다)
- API 문서: <URL>/api/docs
- 저장소: <WSL 경로>
- 로그: <LOG>   중지: 6장의 종료 명령
- 기본값과 다르게 설정한 것: <포트·프로젝트 이름·데이터 폴더, 없으면 "없음">
- 설치한 프로그램: <목록, 없으면 "없음">

직접 판정하려면 <URL>의 설정 화면에서 다음을 입력해 주세요.
- LLM 연결: Codex 또는 Claude Code 로그인
- 쇼더스 API 키: 원문 또는 쇼더스 대본 ID로 판정할 때만 필요
```

확인하지 못했거나 실패한 단계가 있으면 첫 줄에 함께 적습니다.

## 8. 문제 해결

| 증상 | 조치 |
|---|---|
| "Windows 네이티브 환경에서는 실행할 수 없습니다" | WSL에서 실행 (2-가) |
| "Windows 드라이브(/mnt)에서 실행할 수 없습니다" | WSL 안의 폴더로 복제 (2-나) |
| `Cannot connect to the Docker daemon` | 3장의 Docker |
| `all predefined address pools have been fully subnetted` | Docker가 새 네트워크를 만들 주소 범위가 없음. 아래 방법으로 새 설치만 다시 시작 |
| 포트 사용 중 | 사용 중인 프로그램을 종료하지 말고 `run.env`의 포트를 바꿔 다시 실행 |
| "판정 서버를 시작할 수 없습니다" | `$LOG`와 `docker compose ps` 확인. 포트와 PostgreSQL 상태 확인 |
| `Application profiles are already in use` | 다른 서버가 같은 데이터 폴더를 사용 중. `run.env`의 `SHORTUS_JUDGE_DATA_DIR`을 다른 폴더로 변경 |
| 형태소 모델 설치 실패 | `npm run setup:kiwi` 실행 후 서버를 다시 시작. 모델이 없어도 예시는 볼 수 있음 |
| 브라우저 로그인 창이 열리지 않음 | WSL의 Windows 프로그램 실행(interop)과 Windows 기본 브라우저 확인 |

주소 범위 오류가 발생했고 현재 Compose 프로젝트에 컨테이너가 하나도 없으면, 저장소에 `docker-compose.override.yml`을 아래 내용으로 만들어 PostgreSQL이 Docker 기본 브리지를 쓰게 합니다. 기존 오버라이드가 있으면 덮어쓰지 않습니다. 기존 네트워크 삭제 없이 5장의 실행 명령으로 다시 시작합니다.

```yaml
services:
  postgres:
    network_mode: bridge
```
